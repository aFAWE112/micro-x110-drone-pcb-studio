// ============================================================================
// MICRO-X110 DIY Micro Drone — ESP32-S2 Mini Flight Controller Firmware
// Features:
//  - 250 Hz deterministic Angle-Mode PID Stabilization Loop
//  - Bare-metal MPU6050 I2C (400 kHz) + 42 Hz Hardware DLPF + Complementary Filter
//  - 20 kHz 10-bit Ultrasonic LEDC PWM for 4x 8520 Coreless Brushed Motors
//  - Autonomous Modes: Auto-Hover Test + PID +10° Step Response Experiment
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
#include "web_ui.h"

enum FlightMode : uint8_t {
  MODE_MANUAL_STABILIZE = 0,
  MODE_AUTO_HOVER       = 1,
  MODE_PID_STEP_TEST    = 2
};

WebServer   server(80);
Preferences prefs;
IMU6050     imu;
PIDGains    gains;
PIDController pidRoll, pidPitch, pidYaw;

// Flight State
bool       isArmed          = false;
FlightMode flightMode       = MODE_MANUAL_STABILIZE;
float      cmdThrottle      = 0.0f; // 0.0 .. 1.0
float      cmdRollNorm      = 0.0f; // -1.0 .. +1.0
float      cmdPitchNorm     = 0.0f; // -1.0 .. +1.0
float      cmdYawNorm       = 0.0f; // -1.0 .. +1.0
uint32_t   lastCmdMs        = 0;
uint32_t   modeStartMs      = 0;

// Bench Single-Motor Test (only runs when DISARMED!)
uint8_t    testMotorId      = 0; // 1..4, 0 = off
uint32_t   testMotorUntilMs = 0;

uint16_t   motorPWM[4]      = {0, 0, 0, 0};
uint32_t   lastLoopUs       = 0;
uint16_t   measuredLoopHz   = 250;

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
}

// ----------------------------------------------------------------------------
// Wi-Fi HTTP API Endpoints
// ----------------------------------------------------------------------------
void setupWebServer() {
  server.on("/", HTTP_GET, []() {
    server.send_P(200, "text/html", WEB_UI_HTML);
  });

  server.on("/api/state", HTTP_GET, []() {
    char buf[220];
    snprintf(buf, sizeof(buf),
             "{\"arm\":%s,\"r\":%.2f,\"p\":%.2f,\"m\":%u,\"hz\":%u,\"pwm\":[%u,%u,%u,%u]}",
             isArmed ? "true" : "false",
             imu.rollDeg, imu.pitchDeg,
             (uint8_t)flightMode, measuredLoopHz,
             motorPWM[0], motorPWM[1], motorPWM[2], motorPWM[3]);
    server.send(200, "application/json", buf);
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

  // Immediately pull all 4 MOSFET PWM outputs LOW on boot
  setupMotorPWM(PIN_MOTOR_M1, 0);
  setupMotorPWM(PIN_MOTOR_M2, 1);
  setupMotorPWM(PIN_MOTOR_M3, 2);
  setupMotorPWM(PIN_MOTOR_M4, 3);
  stopAllMotors();

  loadGains();

  // Initialize & calibrate MPU6050 IMU (keep drone flat on desk!)
  if (!imu.begin()) {
    Serial.println("[ERROR] MPU6050 not detected! Check SDA=GPIO8, SCL=GPIO11, 3V3, GND.");
  } else {
    Serial.println("[OK] MPU6050 initialized & calibrated.");
  }

  // Start Wi-Fi Access Point for mobile flight controller & live PID tuner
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

  // 1. Update Navigation Strobe LED (fast blink when Armed, slow heartbeat when Disarmed)
  uint32_t blinkPeriod = isArmed ? 250 : 1200;
  digitalWrite(PIN_NAV_LED, (nowMs % blinkPeriod) < 90 ? HIGH : LOW);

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

  // 4. Compute Effective Setpoints by Flight Mode
  float effThrottle = cmdThrottle;
  float targetRoll  = cmdRollNorm  * MAX_TILT_ANGLE_DEG;
  float targetPitch = cmdPitchNorm * MAX_TILT_ANGLE_DEG;
  float targetYaw   = cmdYawNorm   * 90.0f; // deg/s

  if (flightMode == MODE_AUTO_HOVER) {
    // Autonomous Tethered Hover Test: 1s soft ramp -> 3.5s level hold -> 1.5s soft land
    float elapsed = (nowMs - modeStartMs) * 0.001f;
    targetRoll  = 0.0f;
    targetPitch = 0.0f;
    targetYaw   = 0.0f;
    if (elapsed < 1.0f) {
      effThrottle = gains.hoverThrottle * elapsed;
    } else if (elapsed < 4.5f) {
      effThrottle = gains.hoverThrottle;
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
    // Autonomous PID Step Response Experiment: holds hover throttle & injects +10 deg Roll step!
    float elapsed = (nowMs - modeStartMs) * 0.001f;
    effThrottle = gains.hoverThrottle;
    targetPitch = 0.0f;
    targetYaw   = 0.0f;
    if (elapsed < 1.0f) {
      targetRoll = 0.0f;
    } else if (elapsed < 1.7f) {
      targetRoll = 10.0f; // +10 deg clean step impulse!
    } else if (elapsed < 3.0f) {
      targetRoll = 0.0f;  // Watch overshoot & settling back to 0 deg!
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

  // 6. Physically Verified Quad-X Motor Mixer (Right-wing down = +Roll, Nose up = +Pitch, CW = +Yaw)
  //   M1 (FL, CW)  = Base + Roll + Pitch - Yaw
  //   M2 (FR, CCW) = Base - Roll + Pitch + Yaw
  //   M3 (RL, CCW) = Base + Roll - Pitch + Yaw
  //   M4 (RR, CW)  = Base - Roll - Pitch - Yaw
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

  uint32_t nowUs = micros();
  uint32_t dtUs  = nowUs - lastLoopUs;
  if (dtUs >= LOOP_PERIOD_US) {
    lastLoopUs = nowUs;
    float dt = dtUs * 1e-6f;
    if (dt > 0.02f) dt = LOOP_DT_SEC; // Clamp after long Wi-Fi pauses
    measuredLoopHz = (uint16_t)(1.0f / dt);

    imu.update(dt);
    updateFlightControl(dt);
  }
}
