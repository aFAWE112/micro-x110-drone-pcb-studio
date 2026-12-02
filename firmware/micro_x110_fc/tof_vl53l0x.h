#pragma once
#include <Arduino.h>
#include <Wire.h>
#include <math.h>
#include "config.h"

#ifdef ENABLE_VL53L0X_ALTHOLD
#include <VL53L0X.h>
#endif

// ============================================================================
// Optional Downward-Facing VL53L0X ToF Laser Altitude Sensor & Altitude PID
// Shares I2C Bus (D4=SDA / D5=SCL) with MPU6050 — Address 0x29 (zero conflict!)
// Compiles cleanly with ZERO extra libraries when ENABLE_VL53L0X_ALTHOLD is off.
// ============================================================================

class ToFAltitudeHold {
public:
  bool  available   = false;
  float altitudeMm  = -1.0f; // Tilt-compensated vertical height above floor (mm), -1 if unavailable

  bool begin() {
#ifdef ENABLE_VL53L0X_ALTHOLD
    sensor_.setTimeout(50);
    if (!sensor_.init()) {
      available = false;
      return false;
    }
    // 33ms fast ranging (~30 Hz updates) ideal for indoor hover up to 1.2m
    sensor_.setMeasurementTimingBudget(33000);
    sensor_.startContinuous(35);
    available = true;
    return true;
#else
    available = false;
    altitudeMm = -1.0f;
    return false;
#endif
  }

  void resetPID() {
    integral_ = 0.0f;
    prevAltMm_ = altitudeMm > 0 ? altitudeMm : 0.0f;
  }

  // Non-blocking periodic update (~25-30 Hz) called from flight loop
  void update(float rollDeg, float pitchDeg) {
#ifdef ENABLE_VL53L0X_ALTHOLD
    if (!available) return;
    uint32_t nowMs = millis();
    if (nowMs - lastReadMs_ < 36) return;
    lastReadMs_ = nowMs;

    uint16_t rawMm = sensor_.readRangeContinuousMillimeters();
    if (sensor_.timeoutOccurred() || rawMm < 20 || rawMm > 1400) {
      return; // Ignore out-of-range spikes
    }

    // Cosine tilt compensation so banking/pitching doesn't spoof higher altitude!
    float cosTilt = cosf(rollDeg * 0.0174533f) * cosf(pitchDeg * 0.0174533f);
    float vertMm  = rawMm * max(0.5f, cosTilt);

    if (altitudeMm < 0.0f) {
      altitudeMm = vertMm;
    } else {
      altitudeMm = altitudeMm * 0.72f + vertMm * 0.28f;
    }
#else
    (void)rollDeg;
    (void)pitchDeg;
#endif
  }

  // Returns safe bounded throttle delta (-ALT_THROTTLE_CLAMP .. +ALT_THROTTLE_CLAMP)
  float computeThrottleTrim(float targetMm, float dt) {
    if (!available || altitudeMm < 0.0f) return 0.0f;

    float err = targetMm - altitudeMm; // Positive if too low -> add throttle
    integral_ = constrain(integral_ + err * dt, -350.0f, 350.0f);
    float velMmPerSec = (altitudeMm - prevAltMm_) / max(dt, 0.001f);
    prevAltMm_ = altitudeMm;

    float out = ALT_PID_KP * err + ALT_PID_KI * integral_ - ALT_PID_KD * velMmPerSec;
    return constrain(out, -ALT_THROTTLE_CLAMP, ALT_THROTTLE_CLAMP);
  }

private:
#ifdef ENABLE_VL53L0X_ALTHOLD
  VL53L0X  sensor_;
  uint32_t lastReadMs_ = 0;
#endif
  float integral_  = 0.0f;
  float prevAltMm_ = 0.0f;
};
