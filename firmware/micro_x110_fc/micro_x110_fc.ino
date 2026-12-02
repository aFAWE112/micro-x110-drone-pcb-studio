// ============================================================================
// MICRO-X110 DIY Micro Drone — Seeed Studio XIAO ESP32-C3 Flight Controller
// Features:
//  - 250 Hz deterministic Angle-Mode PID Stabilization Loop
//  - Bare-metal MPU6050 I2C (400 kHz, D4/D5) + 42 Hz DLPF + Complementary Filter
//  - 20 kHz 10-bit Ultrasonic LEDC PWM (D1, D2, D3, D10 — 100% Boot-Safe!)
//  - Real-Time 1S LiPo Battery Telemetry & Low-Voltage Warning (D0 / GPIO 2 ADC)
//  - Ready-to-Enable VL53L0X ToF Laser Altitude Hold (shared I2C bus 0x29)
//  - Built-in Wi-Fi Access Point + Mobile Web Controller & Live PID Oscilloscope
//  - Safety Fail-Safes: 48° Crash Auto-Kill + 1.2s Wi-Fi Watchdog + NVS Flash Save
// ============================================================================

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <Preferences.h>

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
bool       isArmed          = false;
FlightMode flightMode       = MODE_MANUAL_STABILIZE;
float      cmdThrottle      = 0.0f; // 0.0 .. 1.0
float      cmdRollNorm      = 0.0f; // -1.0 .. +1.0
float      cmdPitchNorm     = 0.0f; // -1.0 .. +1.0
float      cmdYawNorm       = 0.0f; // -1.0 .. +1.0
uint32_t   lastCmdMs        = 0;
uint32_t   modeStartMs      = 0;

// Real-Time Battery Voltage Telemetry (via D0 / GPIO 2 100kΩ/100kΩ Divider)
float      vbatVolts        = 0.0f;
uint8_t    vbatPercent      = 0;
bool       vbatConnected    = false;
bool       isLowBattery     = false;
uint32_t   lastVbatMs       = 0;

// Bench Single-Motor Test (only runs when DISARMED!)
uint8_t    testMotorId      = 0; // 1..4, 0 = off
uint32_t   testMotorUntilMs = 0;

uint16_t   motorPWM[4]      = {0, 0, 0, 0};
uint32_t   lastLoopUs       = 0;
uint16_t   measuredLoopHz   = 250;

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
    // Divider not yet wired or bench-testing via USB only
    vbatConnected = false;
    vbatVolts = 0.0f;
    vbatPercent = 0;
    isLowBattery = false;
    return;
  }

  if (!vbatConnected) {
    vbatVolts = rawVolts;
    vbatConnected = true;
  } else {
    // Smooth out PWM switching ripple
    vbatVolts = vbatVolts * 0.88f + rawVolts * 0.12f;
  }

  float pct = (vbatVolts - VBAT_EMPTY_VOLTS) / (VBAT_FULL_VOLTS - VBAT_EMPTY_VOLTS) * 100.0f;
  vbatPercent = (uint8_t)constrain((int)lroundf(pct), 0, 100);
  isLowBattery = (vbatVolts < VBAT_WARN_VOLTS);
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

// ----------------------------------------------------------------------------
// Wi-Fi HTTP API Endpoints
// ----------------------------------------------------------------------------
void setupWebServer() {
  server.on("/", HTTP_GET, []() {
    server.send_P(200, "text/html", WEB_UI_HTML);
  });

  server.on("/api/state", HTTP_GET, []() {
    char buf[320];
    snprintf(buf, sizeof(buf),
             "{\"arm\":%s,\"r\":%.2f,\"p\":%.2f,\"m\":%u,\"hz\":%u,\"pwm\":[%u,%u,%u,%u],\"vb\":%.2f,\"bp\":%u,\"lb\":%s,\"alt\":%.0f,\"obs\":%d,\"aux\":%u}",
             isArmed ? "true" : "false",
             imu.rollDeg, imu.pitchDeg,
             (uint8_t)flightMode, measuredLoopHz,
             motorPWM[0], motorPWM[1], motorPWM[2], motorPWM[3],
             vbatVolts, vbatPercent,
             isLowBattery ? "true" : "false",
             tof.altitudeMm,
             (int)payloadBus.frontLidarCm,
             (unsigned)payloadBus.auxServoDeg);
    server.send(200, "application/json", buf);
  });

  server.on("/api/i2c", HTTP_GET, []() {
    String list = payloadBus.scanI2CBus();
    server.send(200, "text/plain", list);
  });

  server.on("/api/aux", HTTP_GET, []() {
    if (server.hasArg("deg")) {
      payloadBus.setAuxServo((uint8_t)server.arg("deg").toInt());
    }
    server.send(200, "text/plain", "OK");
  });

  server.on("/api/cmd", HTTP_GET, []() {
    lastCmdMs = millis();
    if (server.hasArg("arm")) {
      bool wantArm = server.arg("arm").toInt() == 1;
      // Refuse arming if IMU is unhealthy or drone is tilted > 20 deg!
      if (wantArm && (!imu.healthy || fabsf(imu.rollDeg) > 20.0f || fabsf(imu.pitchDeg) > 20.0f)) {
        isArmed = false;
      } else {
        if (!wantArm && isArmed) stopAllMotors();
        isArmed = wantArm;
      }
    }
    if (server.hasArg("thr")) cmdThrottle  = constrain(server.arg("thr").toFloat(), 0.0f, 0.92f);
    if (server.hasArg("r"))   cmdRollNorm  = constrain(server.arg("r").toFloat(), -1.0f, 1.0f);
    if (server.hasArg("p"))   cmdPitchNorm = constrain(server.arg("p").toFloat(), -1.0f, 1.0f);
    if (server.hasArg("y"))   cmdYawNorm   = constrain(server.arg("y").toFloat(), -1.0f, 1.0f);
    server.send(200, "text/plain", "OK");
  });

  server.on("/api/mode", HTTP_GET, []() {
    if (server.hasArg("m")) {
      uint8_t m = server.arg("m").toInt();
      if (m <= 2) {
        flightMode = (FlightMode)m;
        modeStartMs = millis();
        tof.resetPID();
      }
    }
    server.send(200, "text/plain", "OK");
  });

  server.on("/api/pid", HTTP_GET, []() {
    if (server.hasArg("kp"))  gains.rp_kp         = constrain(server.arg("kp").toFloat(), 0.0f, 6.0f);
    if (server.hasArg("ki"))  gains.rp_ki         = constrain(server.arg("ki").toFloat(), 0.0f, 1.0f);
    if (server.hasArg("kd"))  gains.rp_kd         = constrain(server.arg("kd").toFloat(), 0.0f, 2.0f);
    if (server.hasArg("hov")) gains.hoverThrottle = constrain(server.arg("hov").toFloat(), 0.2f, 0.78f);
    if (server.hasArg("save") && server.arg("save").toInt() == 1) saveGains();
    server.send(200, "text/plain", "OK");
  });

  server.on("/api/cal", HTTP_GET, []() {
    if (!isArmed) {
      stopAllMotors();
      imu.calibrate(450);
    }
    server.send(200, "text/plain", "OK");
  });

  server.on("/api/motortest", HTTP_GET, []() {
    if (!isArmed && server.hasArg("m")) {
      uint8_t m = server.arg("m").toInt();
      if (m >= 1 && m <= 4) {
        testMotorId = m;
        testMotorUntilMs = millis() + 1500; // Safe 1.5s pulse at 18% PWM
      }
    }
    server.send(200, "text/plain", "OK");
  });

  server.begin();
}

// ----------------------------------------------------------------------------
// Setup
// ----------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  pinMode(PIN_NAV_LED, OUTPUT);
  digitalWrite(PIN_NAV_LED, LOW);

  // Configure 12-bit ADC attenuation for D0 (GPIO 2) up to ~2.5V–3.1V full-scale
  analogReadResolution(12);
  analogSetPinAttenuation(PIN_VBAT_ADC, ADC_11db);

  // Immediately pull all 4 MOSFET PWM outputs LOW on boot
  setupMotorPWM(PIN_MOTOR_M1, 0);
  setupMotorPWM(PIN_MOTOR_M2, 1);
  setupMotorPWM(PIN_MOTOR_M3, 2);
  setupMotorPWM(PIN_MOTOR_M4, 3);
  stopAllMotors();

  loadGains();

  // Initialize & calibrate MPU6050 IMU on D4(GPIO6)=SDA, D5(GPIO7)=SCL
  if (!imu.begin()) {
    Serial.println("[ERROR] MPU6050 not detected! Check D4(SDA), D5(SCL), 3V3, GND.");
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
#ifndef ENABLE_TFLUNA_LIDAR
  if (isLowBattery) {
    // Urgent rapid double/triple blink warning when 1S LiPo < 3.45V!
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

  // 3. Safety Fail-Safes: Crash Tilt Cutoff & Wi-Fi Watchdog
  bool crashTilted = (fabsf(imu.rollDeg) > FAILSAFE_CRASH_DEG) || (fabsf(imu.pitchDeg) > FAILSAFE_CRASH_DEG);
  bool wifiLost    = (nowMs - lastCmdMs) > WIFI_WATCHDOG_MS;
  if (!imu.healthy || crashTilted || wifiLost) {
    isArmed = false;
    flightMode = MODE_MANUAL_STABILIZE;
    stopAllMotors();
    return;
  }

  // 4. Compute Effective Setpoints by Flight Mode (+ Automatic Forward LiDAR Obstacle Brake!)
  float effThrottle = cmdThrottle;
  float targetRoll  = cmdRollNorm  * MAX_TILT_ANGLE_DEG;
  float targetPitch = cmdPitchNorm * MAX_TILT_ANGLE_DEG + payloadBus.computeObstaclePitchRepulsionDeg();
  float targetYaw   = cmdYawNorm   * 90.0f; // deg/s

  if (flightMode == MODE_AUTO_HOVER) {
    float elapsed = (nowMs - modeStartMs) * 0.001f;
    targetRoll  = 0.0f;
    targetPitch = 0.0f;
    targetYaw   = 0.0f;

    if (elapsed < 1.0f) {
      effThrottle = gains.hoverThrottle * elapsed;
    } else if (elapsed < 4.5f) {
      // If optional VL53L0X laser sensor is enabled & healthy, actively hold ALT_HOLD_TARGET_MM!
      float altTrim = tof.available ? tof.computeThrottleTrim(ALT_HOLD_TARGET_MM, dt) : 0.0f;
      effThrottle = constrain(gains.hoverThrottle + altTrim, 0.15f, 0.85f);
    } else if (elapsed < 6.0f) {
      effThrottle = gains.hoverThrottle * (1.0f - (elapsed - 4.5f) / 1.5f);
    } else {
      effThrottle = 0.0f;
      flightMode = MODE_MANUAL_STABILIZE;
      isArmed = false;
      stopAllMotors();
      return;
    }
  } else if (flightMode == MODE_PID_STEP_TEST) {
    float elapsed = (nowMs - modeStartMs) * 0.001f;
    effThrottle = gains.hoverThrottle;
    targetPitch = 0.0f;
    targetYaw   = 0.0f;
    if (elapsed < 1.0f) {
      targetRoll = 0.0f;
    } else if (elapsed < 1.7f) {
      targetRoll = 10.0f;
    } else if (elapsed < 3.0f) {
      targetRoll = 0.0f;
    } else {
      flightMode = MODE_MANUAL_STABILIZE;
    }
  }

  // 5. Compute Angle-Mode PID Outputs
  bool allowI = effThrottle > 0.14f;
  float rollCorr  = pidRoll.computeAngle(targetRoll, imu.rollDeg, imu.gyroRoll,
                                         gains.rp_kp, gains.rp_ki, gains.rp_kd, dt, allowI);
  float pitchCorr = pidPitch.computeAngle(targetPitch, imu.pitchDeg, imu.gyroPitch,
                                          gains.rp_kp, gains.rp_ki, gains.rp_kd, dt, allowI);
  float yawCorr   = pidYaw.computeRate(targetYaw, imu.gyroYaw,
                                       gains.yaw_kp, gains.yaw_ki, dt, allowI);

  // 6. Physically Verified Quad-X Motor Mixer
  //   M1 (D1/GPIO3, FL, CW)  = Base + Roll + Pitch - Yaw
  //   M2 (D2/GPIO4, FR, CCW) = Base - Roll + Pitch + Yaw
  //   M3 (D3/GPIO5, RL, CCW) = Base + Roll - Pitch + Yaw
  //   M4 (D10/GPIO10, RR, CW)= Base - Roll - Pitch - Yaw
  float basePwm = max(effThrottle, IDLE_SPIN_THROTTLE) * PWM_MAX_DUTY;
  float m[4] = {
    basePwm + rollCorr + pitchCorr - yawCorr,
    basePwm - rollCorr + pitchCorr + yawCorr,
    basePwm + rollCorr - pitchCorr + yawCorr,
    basePwm - rollCorr - pitchCorr - yawCorr
  };

  for (int i = 0; i < 4; i++) {
    motorPWM[i] = (uint16_t)constrain((int)m[i], 0, (int)PWM_MAX_DUTY);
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
    float dt = dtUs * 1e-6f;
    if (dt > 0.02f) dt = LOOP_DT_SEC;
    measuredLoopHz = (uint16_t)(1.0f / dt);

    imu.update(dt);
    tof.update(imu.rollDeg, imu.pitchDeg);
    updateFlightControl(dt);
  }
}
