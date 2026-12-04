// ============================================================================
// MICRO-X110 DIY Micro Drone — Seeed Studio XIAO ESP32-C3 Flight Controller
// Features:
//  - 250 Hz deterministic Angle-Mode PID Stabilization + Airmode-Lite Mixer
//  - Bare-metal MPU6050 I2C (400 kHz, D0=SDA / D5=SCL, 5ms timeout + failsafe)
//  - 20 kHz 10-bit Ultrasonic LEDC PWM (D4, D2, D3, D10 — 100% Boot-Safe!)
//  - Real-Time 1S LiPo Telemetry, Hysteresis, Critical Cutoff & VBAT Thrust Comp (D1/GPIO3)
//  - Non-Blocking VL53L0X ToF Laser Altitude Hold (shared I2C bus 0x29)
//  - Built-in Wi-Fi AP (low-latency, 15 dBm) + Dual-Stick Mobile Web Flight Deck
//  - Dedicated /api/arm & /api/disarm Interlocks (zero auto-rearm race!)
// ============================================================================

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <Preferences.h>
#include <math.h>

#include "config.h"
#include "imu.h"
#include "pid.h"
#include "tof_vl53l0x.h"
#include "payload_bus.h"
#include "web_ui.h"

enum FlightMode : uint8_t {
  MODE_MANUAL_STABILIZE = 0,
  MODE_AUTO_HOVER       = 1,
  MODE_PID_STEP_TEST    = 2
};

WebServer         server(80);
Preferences       prefs;
IMU6050           imu;
ToFAltitudeHold   tof;
ModularPayloadBus payloadBus;
PIDGains          gains;
PIDController     pidRoll, pidPitch, pidYaw;

// Flight State
bool        isArmed            = false;
FlightMode  flightMode         = MODE_MANUAL_STABILIZE;
float       cmdThrottle        = 0.0f; // 0.0 .. 0.92
float       cmdRollNorm        = 0.0f; // -1.0 .. +1.0
float       cmdPitchNorm       = 0.0f; // -1.0 .. +1.0
float       cmdYawNorm         = 0.0f; // -1.0 .. +1.0
uint32_t    lastCmdMs          = 0;
uint32_t    modeStartMs        = 0;
float       lastHoverThrottle  = 0.48f;
const char* lastFailsafeReason = "";

// Real-Time Battery Voltage Telemetry (via D1 / GPIO 3 100kΩ/100kΩ Divider)
float      vbatVolts           = 0.0f;
uint8_t    vbatPercent         = 0;
bool       vbatConnected       = false;
bool       isLowBattery        = false;
bool       isCriticalBattery   = false;
uint32_t   lastVbatMs          = 0;
uint32_t   criticalVbatSinceMs = 0;

// Bench Single-Motor Test (only runs when DISARMED!)
uint8_t    testMotorId         = 0; // 1..4, 0 = off
uint32_t   testMotorUntilMs    = 0;

uint16_t   motorPWM[4]         = {0, 0, 0, 0};
uint32_t   lastLoopUs          = 0;
uint16_t   measuredLoopHz      = 250;

// ----------------------------------------------------------------------------
// Real-Time 1S LiPo Battery Voltage Reader (Non-blocking 20 Hz)
// ----------------------------------------------------------------------------
void updateBatteryMonitor() {
  uint32_t nowMs = millis();
  if (nowMs - lastVbatMs < 50) return;
  lastVbatMs = nowMs;

  uint32_t pinMv = analogReadMilliVolts(PIN_VBAT_ADC);
  float rawVolts = (pinMv * 0.001f) * VBAT_DIVIDER_RATIO * VBAT_CAL_FACTOR;

  if (rawVolts < VBAT_MIN_DETECT) {
    // Divider not yet wired or USB-only bench test without BAT+ rail connected
    vbatConnected       = false;
    vbatVolts           = 0.0f;
    vbatPercent         = 0;
    isLowBattery        = false;
    isCriticalBattery   = false;
    criticalVbatSinceMs = 0;
    return;
  }

  if (!vbatConnected) {
    vbatVolts     = rawVolts;
    vbatConnected = true;
  } else {
    // Smooth out 20 kHz PWM switching ripple
    vbatVolts = vbatVolts * 0.88f + rawVolts * 0.12f;
  }

  float pct = (vbatVolts - VBAT_EMPTY_VOLTS) / (VBAT_FULL_VOLTS - VBAT_EMPTY_VOLTS) * 100.0f;
  vbatPercent = (uint8_t)constrain((int)lroundf(pct), 0, 100);

  // Hysteresis prevents alarm flicker around VBAT_WARN_VOLTS under load ripple
  if (!isLowBattery && vbatVolts < VBAT_WARN_VOLTS) {
    isLowBattery = true;
  } else if (isLowBattery && vbatVolts > VBAT_WARN_CLEAR_VOLTS) {
    isLowBattery = false;
  }

  // Sustained critical under-voltage timer (>2.0s below 3.15V) -> auto-disarm cutoff
  if (vbatVolts < VBAT_CRITICAL_VOLTS) {
    if (criticalVbatSinceMs == 0) {
      criticalVbatSinceMs = nowMs;
    } else if ((nowMs - criticalVbatSinceMs) >= VBAT_CRITICAL_HOLD_MS) {
      isCriticalBattery = true;
    }
  } else {
    criticalVbatSinceMs = 0;
    isCriticalBattery   = false;
  }
}

// Smooth bounded thrust voltage compensation normalized to 3.85V nominal 1S LiPo
float computeVbatScale() {
  if (!vbatConnected || vbatVolts < 3.20f || vbatVolts > 4.35f) {
    return 1.0f;
  }
  return constrain(VBAT_NOMINAL_VOLTS / vbatVolts, 0.90f, 1.15f);
}

// ----------------------------------------------------------------------------
// Helpers: Persist & Load PID Gains from ESP32 NVS Flash
// ----------------------------------------------------------------------------
void loadGains() {
  prefs.begin("x110_pid", true);
  gains.rp_kp         = prefs.getFloat("kp", gains.rp_kp);
  gains.rp_ki         = prefs.getFloat("ki", gains.rp_ki);
  gains.rp_kd         = prefs.getFloat("kd", gains.rp_kd);
  gains.hoverThrottle = prefs.getFloat("hov", gains.hoverThrottle);
  prefs.end();
}

void saveGains() {
  prefs.begin("x110_pid", false);
  prefs.putFloat("kp", gains.rp_kp);
  prefs.putFloat("ki", gains.rp_ki);
  prefs.putFloat("kd", gains.rp_kd);
  prefs.putFloat("hov", gains.hoverThrottle);
  prefs.end();
}

void stopAllMotors() {
  for (int i = 0; i < 4; i++) motorPWM[i] = 0;
  writeMotorPWM(PIN_MOTOR_M1, 0, 0);
  writeMotorPWM(PIN_MOTOR_M2, 1, 0);
  writeMotorPWM(PIN_MOTOR_M3, 2, 0);
  writeMotorPWM(PIN_MOTOR_M4, 3, 0);
  pidRoll.reset();
  pidPitch.reset();
  pidYaw.reset();
  tof.resetPID();
}

void disarmSafe(const char* reason) {
  isArmed            = false;
  flightMode         = MODE_MANUAL_STABILIZE;
  cmdThrottle        = 0.0f;
  cmdRollNorm        = 0.0f;
  cmdPitchNorm       = 0.0f;
  cmdYawNorm         = 0.0f;
  testMotorId        = 0;
  lastFailsafeReason = reason;
  stopAllMotors();
}

void formatStateJson(char* buf, size_t len) {
  snprintf(
      buf, len,
      "{\"arm\":%s,\"r\":%.2f,\"p\":%.2f,\"m\":%u,\"hz\":%u,\"pwm\":[%u,%u,%u,%u],"
      "\"vb\":%.2f,\"bp\":%u,\"lb\":%s,\"cb\":%s,\"alt\":%.0f,\"obs\":%d,\"aux\":%u,"
      "\"omini\":%d,\"oang\":%d,\"obrk\":%s,\"osec\":[%d,%d,%d,%d,%d,%d,%d,%d],"
      "\"imu\":%s,\"fs\":\"%s\"}",
      isArmed ? "true" : "false",
      imu.rollDeg, imu.pitchDeg,
      (uint8_t)flightMode, measuredLoopHz,
      motorPWM[0], motorPWM[1], motorPWM[2], motorPWM[3],
      vbatVolts, vbatPercent,
      isLowBattery ? "true" : "false",
      isCriticalBattery ? "true" : "false",
      tof.altitudeMm,
      (int)payloadBus.frontLidarCm,
      (unsigned)payloadBus.auxServoDeg,
      (int)payloadBus.omniMinCm,
      (int)payloadBus.omniMinAngleDeg,
      payloadBus.omniBraking ? "true" : "false",
      (int)payloadBus.omniSectorCm[0], (int)payloadBus.omniSectorCm[1],
      (int)payloadBus.omniSectorCm[2], (int)payloadBus.omniSectorCm[3],
      (int)payloadBus.omniSectorCm[4], (int)payloadBus.omniSectorCm[5],
      (int)payloadBus.omniSectorCm[6], (int)payloadBus.omniSectorCm[7],
      imu.healthy ? "true" : "false",
      lastFailsafeReason);
}

void formatPidJson(char* buf, size_t len, bool saved) {
  snprintf(
      buf, len,
      "{\"ok\":true,\"kp\":%.2f,\"ki\":%.2f,\"kd\":%.2f,\"hov\":%.2f,\"saved\":%s}",
      gains.rp_kp, gains.rp_ki, gains.rp_kd, gains.hoverThrottle,
      saved ? "true" : "false");
}

// ----------------------------------------------------------------------------
// Wi-Fi HTTP API Endpoints
// ----------------------------------------------------------------------------
void setupWebServer() {
  server.on("/", HTTP_GET, []() {
    server.send_P(200, "text/html", WEB_UI_HTML);
  });

  server.on("/api/state", HTTP_GET, []() {
    char buf[512];
    formatStateJson(buf, sizeof(buf));
    server.send(200, "application/json", buf);
  });

  // Dedicated one-shot ARM endpoint with strict safety interlocks
  server.on("/api/arm", HTTP_GET, []() {
    lastCmdMs = millis();
    if (server.hasArg("thr")) {
      cmdThrottle = constrain(server.arg("thr").toFloat(), 0.0f, 0.92f);
    }

    const char* rejectReason = nullptr;
    if (!imu.healthy) {
      rejectReason = "imu_fault";
    } else if (imu.isInverted() || fabsf(imu.rollDeg) > ARM_MAX_TILT_DEG || fabsf(imu.pitchDeg) > ARM_MAX_TILT_DEG) {
      rejectReason = "tilt_or_inverted";
    } else if (cmdThrottle > ARM_MAX_THROTTLE) {
      rejectReason = "throttle_high";
    } else if (vbatConnected && (isLowBattery || vbatVolts < VBAT_WARN_VOLTS)) {
      rejectReason = "low_battery";
    }

    if (rejectReason != nullptr) {
      isArmed = false;
      char errBuf[96];
      snprintf(errBuf, sizeof(errBuf), "{\"ok\":false,\"arm\":false,\"reason\":\"%s\"}", rejectReason);
      server.send(409, "application/json", errBuf);
      return;
    }

    // Clean arming transition: reset flight mode, bench test, and PIDs
    testMotorId        = 0;
    flightMode         = MODE_MANUAL_STABILIZE;
    cmdThrottle        = 0.0f;
    cmdRollNorm        = 0.0f;
    cmdPitchNorm       = 0.0f;
    cmdYawNorm         = 0.0f;
    lastFailsafeReason = "";
    pidRoll.reset();
    pidPitch.reset();
    pidYaw.reset();
    tof.resetPID();
    isArmed = true;

    server.send(200, "application/json", "{\"ok\":true,\"arm\":true,\"reason\":\"\"}");
  });

  // Dedicated unconditional DISARM / Emergency Stop endpoint
  server.on("/api/disarm", HTTP_GET, []() {
    disarmSafe("");
    server.send(200, "application/json", "{\"ok\":true,\"arm\":false}");
  });

  // Combined stick heartbeat + telemetry JSON reply (NEVER modifies isArmed!)
  server.on("/api/cmd", HTTP_GET, []() {
    lastCmdMs = millis();
    if (server.hasArg("thr")) cmdThrottle  = constrain(server.arg("thr").toFloat(), 0.0f, 0.92f);
    if (server.hasArg("r"))   cmdRollNorm  = constrain(server.arg("r").toFloat(), -1.0f, 1.0f);
    if (server.hasArg("p"))   cmdPitchNorm = constrain(server.arg("p").toFloat(), -1.0f, 1.0f);
    if (server.hasArg("y"))   cmdYawNorm   = constrain(server.arg("y").toFloat(), -1.0f, 1.0f);

    char buf[512];
    formatStateJson(buf, sizeof(buf));
    server.send(200, "application/json", buf);
  });

  server.on("/api/mode", HTTP_GET, []() {
    if (!server.hasArg("m")) {
      server.send(400, "application/json", "{\"ok\":false,\"reason\":\"missing_mode\"}");
      return;
    }
    int m = server.arg("m").toInt();
    if (m < 0 || m > 2) {
      server.send(400, "application/json", "{\"ok\":false,\"reason\":\"invalid_mode\"}");
      return;
    }
    if (m != 0 && !isArmed) {
      server.send(409, "application/json", "{\"ok\":false,\"reason\":\"must_arm_first\"}");
      return;
    }
    flightMode        = (FlightMode)m;
    modeStartMs       = millis();
    lastHoverThrottle = gains.hoverThrottle;
    tof.resetPID();

    char buf[64];
    snprintf(buf, sizeof(buf), "{\"ok\":true,\"m\":%d}", m);
    server.send(200, "application/json", buf);
  });

  // Live PID readback, live tuning, NVS save, and factory defaults reset
  server.on("/api/pid", HTTP_GET, []() {
    bool wantSave  = server.hasArg("save")  && server.arg("save").toInt() == 1;
    bool wantReset = server.hasArg("reset") && server.arg("reset").toInt() == 1;

    if ((wantSave || wantReset) && isArmed) {
      server.send(409, "application/json", "{\"ok\":false,\"reason\":\"disarm_first\"}");
      return;
    }

    if (wantReset) {
      gains = PIDGains::defaults();
      saveGains();
      char buf[128];
      formatPidJson(buf, sizeof(buf), true);
      server.send(200, "application/json", buf);
      return;
    }

    if (server.hasArg("kp"))  gains.rp_kp         = constrain(server.arg("kp").toFloat(), 0.0f, 6.0f);
    if (server.hasArg("ki"))  gains.rp_ki         = constrain(server.arg("ki").toFloat(), 0.0f, 1.0f);
    if (server.hasArg("kd"))  gains.rp_kd         = constrain(server.arg("kd").toFloat(), 0.0f, 2.0f);
    if (server.hasArg("hov")) gains.hoverThrottle = constrain(server.arg("hov").toFloat(), 0.20f, 0.78f);

    if (wantSave) {
      saveGains();
    }

    char buf[128];
    formatPidJson(buf, sizeof(buf), wantSave);
    server.send(200, "application/json", buf);
  });

  server.on("/api/i2c", HTTP_GET, []() {
    if (isArmed) {
      server.send(409, "application/json", "{\"ok\":false,\"reason\":\"disarm_first\"}");
      return;
    }
    String list = payloadBus.scanI2CBus();
    String json = "{\"ok\":true,\"list\":\"" + list + "\"}";
    server.send(200, "application/json", json);
  });

  server.on("/api/aux", HTTP_GET, []() {
    if (server.hasArg("deg")) {
      int deg = constrain(server.arg("deg").toInt(), 0, 180);
      payloadBus.setAuxServo(deg);
    }
    char buf[64];
    snprintf(buf, sizeof(buf), "{\"ok\":true,\"aux\":%u}", (unsigned)payloadBus.auxServoDeg);
    server.send(200, "application/json", buf);
  });

  server.on("/api/cal", HTTP_GET, []() {
    if (isArmed) {
      server.send(409, "application/json", "{\"ok\":false,\"reason\":\"disarm_first\"}");
      return;
    }
    stopAllMotors();
    bool ok = imu.healthy ? imu.calibrate(450) : imu.begin();
    if (ok) {
      lastFailsafeReason = "";
      server.send(200, "application/json", "{\"ok\":true}");
    } else {
      server.send(500, "application/json", "{\"ok\":false,\"reason\":\"imu_fault\"}");
    }
  });

  server.on("/api/motortest", HTTP_GET, []() {
    if (isArmed) {
      server.send(409, "application/json", "{\"ok\":false,\"reason\":\"disarm_first\"}");
      return;
    }
    if (server.hasArg("m")) {
      int m = server.arg("m").toInt();
      if (m >= 1 && m <= 4) {
        testMotorId      = (uint8_t)m;
        testMotorUntilMs = millis() + 1500; // Safe 1.5s pulse at 18% PWM
        char buf[64];
        snprintf(buf, sizeof(buf), "{\"ok\":true,\"m\":%d}", m);
        server.send(200, "application/json", buf);
        return;
      }
    }
    server.send(400, "application/json", "{\"ok\":false,\"reason\":\"invalid_motor\"}");
  });

  server.begin();
}

// ----------------------------------------------------------------------------
// Setup
// ----------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);

  // Guard Nav LED init when TF-Luna or LD19 360° LiDAR owns D7 (GPIO 20) as UART1 RX!
#if !defined(ENABLE_TFLUNA_LIDAR) && !defined(ENABLE_OMNI_LIDAR)
  pinMode(PIN_NAV_LED, OUTPUT);
  digitalWrite(PIN_NAV_LED, LOW);
#endif

  // Configure 12-bit ADC attenuation for D1 (GPIO 3, ADC1_CH3)
  // ESP32-C3 ADC_11db calibrated linear full-scale range is 0..~2.50V (4.20V LiPo / 2 = 2.10V safe!)
  analogReadResolution(12);
  analogSetPinAttenuation(PIN_VBAT_ADC, ADC_11db);

  // Lock global LEDC clock to XTAL_CLK (40 MHz) BEFORE attaching any PWM channel
  // so 20kHz 10-bit motors (ch 0..3) and optional 50Hz 12-bit servo (ch 4) never conflict!
  initPWMClock();

  // Immediately pull all 4 MOSFET PWM outputs LOW on boot
  bool pwmOk = setupMotorPWM(PIN_MOTOR_M1, 0)
            && setupMotorPWM(PIN_MOTOR_M2, 1)
            && setupMotorPWM(PIN_MOTOR_M3, 2)
            && setupMotorPWM(PIN_MOTOR_M4, 3);
  if (!pwmOk) {
    Serial.println("[ERROR] Failed to initialize one or more Motor LEDC PWM channels!");
  }
  stopAllMotors();

  loadGains();

  // Initialize & calibrate MPU6050 IMU on D0(GPIO2)=SDA, D5(GPIO7)=SCL
  if (!imu.begin()) {
    Serial.println("[ERROR] MPU6050 not detected! Check D0(SDA), D5(SCL), 3V3, GND.");
  } else {
    Serial.println("[OK] MPU6050 initialized & calibrated.");
  }

  // Optional VL53L0X ToF Laser Altitude Sensor (shares same I2C bus @ 0x29)
  if (tof.begin()) {
    Serial.println("[OK] VL53L0X ToF Altitude Hold Sensor active!");
  }

  // Initialize Modular Expansion Bus (I2C Auto-Scanner + optional TF-Luna LiDAR / Aux Servo)
  payloadBus.begin();

  // Start Wi-Fi Access Point (ensure XIAO U.FL 2.4GHz antenna is plugged in!)
  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID, AP_PASS);
  WiFi.setSleep(false);                 // Low-latency Wi-Fi for deterministic 250Hz flight loop
  WiFi.setTxPower(WIFI_POWER_15dBm);    // Cuts peak RF current spikes on 1S LiPo (~180mA vs 350mA)
  Serial.print("[Wi-Fi AP] SSID: "); Serial.print(AP_SSID);
  Serial.print(" | Open: http://"); Serial.println(WiFi.softAPIP());

  setupWebServer();
  lastLoopUs = micros();
}

// ----------------------------------------------------------------------------
// Deterministic 250 Hz Flight Stabilization Loop
// ----------------------------------------------------------------------------
void updateFlightControl(float dt) {
  uint32_t nowMs = millis();

  // 1. Update Navigation & Low-Battery Strobe LED (skipped if D7 is used by UART LiDAR RX)
#if !defined(ENABLE_TFLUNA_LIDAR) && !defined(ENABLE_OMNI_LIDAR)
  if (isLowBattery || isCriticalBattery) {
    // Urgent rapid triple-blink warning when 1S LiPo < 3.45V
    uint32_t phase = nowMs % 600;
    bool on = (phase < 70) || (phase >= 140 && phase < 210) || (phase >= 280 && phase < 350);
    digitalWrite(PIN_NAV_LED, on ? HIGH : LOW);
  } else {
    uint32_t blinkPeriod = isArmed ? 250 : 1200;
    digitalWrite(PIN_NAV_LED, (nowMs % blinkPeriod) < 90 ? HIGH : LOW);
  }
#endif

  // 2. Single-Motor Bench Test (Disarmed Only)
  if (!isArmed) {
    if (testMotorId >= 1 && testMotorId <= 4 && nowMs < testMotorUntilMs) {
      uint16_t testDuty = (uint16_t)(PWM_MAX_DUTY * 0.18f);
      for (int i = 0; i < 4; i++) motorPWM[i] = (i == (testMotorId - 1)) ? testDuty : 0;
      writeMotorPWM(PIN_MOTOR_M1, 0, motorPWM[0]);
      writeMotorPWM(PIN_MOTOR_M2, 1, motorPWM[1]);
      writeMotorPWM(PIN_MOTOR_M3, 2, motorPWM[2]);
      writeMotorPWM(PIN_MOTOR_M4, 3, motorPWM[3]);
    } else {
      testMotorId = 0;
      stopAllMotors();
    }
    return;
  }

  // 3. Safety Fail-Safes: IMU Fault, Upside-Down, Crash Tilt, Wi-Fi Watchdog, Critical Battery
  if (!imu.healthy) {
    disarmSafe("imu_fault");
    return;
  }
  if (imu.isInverted()) {
    disarmSafe("inverted");
    return;
  }
  if ((fabsf(imu.rollDeg) > FAILSAFE_CRASH_DEG) || (fabsf(imu.pitchDeg) > FAILSAFE_CRASH_DEG)) {
    disarmSafe("crash_tilt");
    return;
  }
  if ((nowMs - lastCmdMs) > WIFI_WATCHDOG_MS) {
    disarmSafe("wifi_lost");
    return;
  }
  if (vbatConnected && isCriticalBattery) {
    disarmSafe("low_battery_cutoff");
    return;
  }

  // 4. Compute Effective Setpoints by Flight Mode (+ Forward TF-Luna or 360° LD19 LiDAR Avoidance)
  float effThrottle = cmdThrottle;
  float targetRoll  = cmdRollNorm * MAX_TILT_ANGLE_DEG;
  float targetPitch = payloadBus.applyObstacleAvoidancePitch(cmdPitchNorm * MAX_TILT_ANGLE_DEG);
  payloadBus.applyOmniAvoidance(targetRoll, targetPitch);
  float targetYaw   = cmdYawNorm * 90.0f; // deg/s

  if (flightMode == MODE_AUTO_HOVER) {
    float elapsed = (nowMs - modeStartMs) * 0.001f;
    targetRoll  = 0.0f;
    targetPitch = payloadBus.applyObstacleAvoidancePitch(0.0f);
    payloadBus.applyOmniAvoidance(targetRoll, targetPitch);
    targetYaw   = 0.0f;

    if (elapsed < 1.0f) {
      effThrottle       = gains.hoverThrottle * elapsed;
      lastHoverThrottle = effThrottle;
    } else if (elapsed < 4.5f) {
      float altTrim     = tof.available ? tof.computeThrottleTrim(ALT_HOLD_TARGET_MM, dt) : 0.0f;
      effThrottle       = constrain(gains.hoverThrottle + altTrim, 0.15f, 0.85f);
      lastHoverThrottle = effThrottle; // Track exact hover throttle for bumpless descent handoff
    } else if (elapsed < 6.0f) {
      effThrottle       = lastHoverThrottle * (1.0f - (elapsed - 4.5f) / 1.5f);
    } else {
      disarmSafe("auto_hover_done");
      return;
    }
  } else if (flightMode == MODE_PID_STEP_TEST) {
    // Safe smooth profile: 0.8s ramp up -> 0.7s settle -> 0.8s +10° Roll step -> 1.2s settle -> 1.2s ramp down
    float elapsed = (nowMs - modeStartMs) * 0.001f;
    targetPitch   = 0.0f;
    targetYaw     = 0.0f;

    if (elapsed < 0.8f) {
      effThrottle = gains.hoverThrottle * (elapsed / 0.8f);
      targetRoll  = 0.0f;
    } else if (elapsed < 1.5f) {
      effThrottle = gains.hoverThrottle;
      targetRoll  = 0.0f;
    } else if (elapsed < 2.3f) {
      effThrottle = gains.hoverThrottle;
      targetRoll  = 10.0f;
    } else if (elapsed < 3.5f) {
      effThrottle = gains.hoverThrottle;
      targetRoll  = 0.0f;
    } else if (elapsed < 4.7f) {
      effThrottle = gains.hoverThrottle * (1.0f - (elapsed - 3.5f) / 1.2f);
      targetRoll  = 0.0f;
    } else {
      disarmSafe("step_test_done");
      return;
    }
  }

  // 5. Idle PID Gate: below 8% stick output uniform gentle idle spin (prevents tabletop flips!)
  if (effThrottle < PID_ACTIVE_THROTTLE) {
    pidRoll.reset();
    pidPitch.reset();
    pidYaw.reset();
    uint16_t idleDuty = (uint16_t)(IDLE_SPIN_THROTTLE * PWM_MAX_DUTY);
    for (int i = 0; i < 4; i++) motorPWM[i] = idleDuty;
    writeMotorPWM(PIN_MOTOR_M1, 0, idleDuty);
    writeMotorPWM(PIN_MOTOR_M2, 1, idleDuty);
    writeMotorPWM(PIN_MOTOR_M3, 2, idleDuty);
    writeMotorPWM(PIN_MOTOR_M4, 3, idleDuty);
    return;
  }

  // 6. Compute Angle-Mode PID Outputs
  bool allowI     = effThrottle > 0.14f;
  float rollCorr  = pidRoll.computeAngle(targetRoll, imu.rollDeg, imu.gyroRoll,
                                         gains.rp_kp, gains.rp_ki, gains.rp_kd, dt, allowI);
  float pitchCorr = pidPitch.computeAngle(targetPitch, imu.pitchDeg, imu.gyroPitch,
                                          gains.rp_kp, gains.rp_ki, gains.rp_kd, dt, allowI);
  float yawCorr   = pidYaw.computeRate(targetYaw, imu.gyroYaw,
                                       gains.yaw_kp, gains.yaw_ki, dt, allowI);

  // 7. VBAT Thrust Voltage Compensation + Airmode-Lite Quad-X Motor Mixer
  //   M1 (D4/GPIO6,  FL, CW)  = Base + Roll + Pitch - Yaw
  //   M2 (D2/GPIO4,  FR, CCW) = Base - Roll + Pitch + Yaw
  //   M3 (D3/GPIO5,  RL, CCW) = Base + Roll - Pitch + Yaw
  //   M4 (D10/GPIO10,RR, CW)  = Base - Roll - Pitch - Yaw
  float vbatScale  = computeVbatScale();
  float minIdlePwm = IDLE_SPIN_THROTTLE * PWM_MAX_DUTY;
  float basePwm    = fmaxf(effThrottle, IDLE_SPIN_THROTTLE) * PWM_MAX_DUTY * vbatScale;
  float rC         = rollCorr  * vbatScale;
  float pC         = pitchCorr * vbatScale;
  float yC         = yawCorr   * vbatScale;

  float m[4] = {
    basePwm + rC + pC - yC,
    basePwm - rC + pC + yC,
    basePwm + rC - pC + yC,
    basePwm - rC - pC - yC
  };

  // Airmode-Lite Anti-Saturation Rescaling: preserves Roll/Pitch/Yaw differential torque
  float mMin = m[0], mMax = m[0];
  for (int i = 1; i < 4; i++) {
    if (m[i] < mMin) mMin = m[i];
    if (m[i] > mMax) mMax = m[i];
  }
  float span      = mMax - mMin;
  float availSpan = (float)PWM_MAX_DUTY - minIdlePwm;
  if (span > availSpan && span > 1.0f) {
    float scale = availSpan / span;
    float mean  = 0.25f * (m[0] + m[1] + m[2] + m[3]);
    for (int i = 0; i < 4; i++) m[i] = mean + (m[i] - mean) * scale;
    mMin = m[0]; mMax = m[0];
    for (int i = 1; i < 4; i++) {
      if (m[i] < mMin) mMin = m[i];
      if (m[i] > mMax) mMax = m[i];
    }
  }
  if (mMax > (float)PWM_MAX_DUTY) {
    float shift = mMax - (float)PWM_MAX_DUTY;
    for (int i = 0; i < 4; i++) m[i] -= shift;
  } else if (mMin < minIdlePwm) {
    float shift = minIdlePwm - mMin;
    for (int i = 0; i < 4; i++) m[i] += shift;
  }

  for (int i = 0; i < 4; i++) {
    motorPWM[i] = (uint16_t)constrain((int)lroundf(m[i]), 0, (int)PWM_MAX_DUTY);
  }

  writeMotorPWM(PIN_MOTOR_M1, 0, motorPWM[0]);
  writeMotorPWM(PIN_MOTOR_M2, 1, motorPWM[1]);
  writeMotorPWM(PIN_MOTOR_M3, 2, motorPWM[2]);
  writeMotorPWM(PIN_MOTOR_M4, 3, motorPWM[3]);
}

void loop() {
  server.handleClient();
  updateBatteryMonitor();
  payloadBus.update();

  uint32_t nowUs = micros();
  uint32_t dtUs  = nowUs - lastLoopUs;
  if (dtUs >= LOOP_PERIOD_US) {
    lastLoopUs = nowUs;
    float rawDt = dtUs * 1e-6f;

    // Report TRUE measured loop rate from unclamped elapsed time
    float hz = (rawDt > 0.0001f) ? (1.0f / rawDt) : 250.0f;
    measuredLoopHz = (uint16_t)constrain((int)lroundf(hz), 1, 1000);

    // Clamp dt for PID/IMU numerical safety during momentary Wi-Fi stalls
    float dt = (rawDt > 0.02f) ? LOOP_DT_SEC : rawDt;

    imu.update(dt);
    tof.update(imu.rollDeg, imu.pitchDeg);
    updateFlightControl(dt);
  }
}
