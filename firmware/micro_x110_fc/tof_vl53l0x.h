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
// Shares I2C Bus (D0=SDA / D5=SCL) with MPU6050 — Address 0x29 (zero conflict!)
// - Non-blocking data-ready check (RESULT_INTERRUPT_STATUS) prevents 50ms stalls
// - Vertical velocity D-term computed ONLY on fresh sensor samples (real tofDt)
// Compiles cleanly with ZERO extra libraries when ENABLE_VL53L0X_ALTHOLD is off.
// ============================================================================

class ToFAltitudeHold {
public:
  bool  available   = false;
  float altitudeMm  = -1.0f; // Tilt-compensated vertical height above floor (mm), -1 if unavailable

  bool begin() {
#ifdef ENABLE_VL53L0X_ALTHOLD
    sensor_.setTimeout(10); // Short 10ms cap (combined with non-blocking readiness check)
    if (!sensor_.init()) {
      available = false;
      altitudeMm = -1.0f;
      return false;
    }
    // 33ms fast ranging (~28-30 Hz updates) ideal for indoor hover up to 1.2m
    sensor_.setMeasurementTimingBudget(33000);
    sensor_.startContinuous(35);
    available = true;
    altitudeMm = -1.0f;
    velMmPerSec_ = 0.0f;
    iTerm_ = 0.0f;
    lastPollMs_ = millis();
    lastSampleMs_ = lastPollMs_;
    consecutiveFaults_ = 0;
    return true;
#else
    available = false;
    altitudeMm = -1.0f;
    return false;
#endif
  }

  void resetPID() {
    iTerm_ = 0.0f;
    velMmPerSec_ = 0.0f;
  }

  // Non-blocking periodic update called from 250Hz flight loop
  void update(float rollDeg, float pitchDeg) {
#ifdef ENABLE_VL53L0X_ALTHOLD
    if (!available) return;
    uint32_t nowMs = millis();
    // Poll readiness flag at ~80Hz (<0.15ms I2C read) so new 35ms samples are caught promptly
    if (nowMs - lastPollMs_ < 12) return;
    lastPollMs_ = nowMs;

    uint8_t intStatus = sensor_.readReg(VL53L0X::RESULT_INTERRUPT_STATUS);
    if (sensor_.last_status != 0) {
      if (++consecutiveFaults_ >= 6) {
        available = false;
        altitudeMm = -1.0f;
        velMmPerSec_ = 0.0f;
      }
      return;
    }

    if ((intStatus & 0x07) == 0) {
      // Sample still integrating — return immediately without blocking flight loop!
      if (nowMs - lastSampleMs_ > 250) {
        if (++consecutiveFaults_ >= 4) {
          available = false;
          altitudeMm = -1.0f;
          velMmPerSec_ = 0.0f;
        }
      }
      return;
    }

    // Data-ready bit is set -> readRangeContinuousMillimeters() returns immediately with 0 wait
    uint16_t rawMm = sensor_.readRangeContinuousMillimeters();
    if (sensor_.timeoutOccurred() || sensor_.last_status != 0) {
      if (++consecutiveFaults_ >= 5) {
        available = false;
        altitudeMm = -1.0f;
        velMmPerSec_ = 0.0f;
      }
      return;
    }
    consecutiveFaults_ = 0;

    float tofDt = (nowMs - lastSampleMs_) * 0.001f;
    lastSampleMs_ = nowMs;

    if (rawMm < 20 || rawMm > 1400) {
      return; // Ignore out-of-range spikes
    }

    // Cosine tilt compensation so banking/pitching doesn't spoof higher altitude
    float cosTilt = cosf(rollDeg * 0.0174533f) * cosf(pitchDeg * 0.0174533f);
    float vertMm  = (float)rawMm * fmaxf(0.5f, cosTilt);

    if (altitudeMm < 0.0f) {
      altitudeMm = vertMm;
      velMmPerSec_ = 0.0f;
    } else {
      float prevAlt = altitudeMm;
      altitudeMm = altitudeMm * 0.72f + vertMm * 0.28f;
      // Compute vertical velocity using real inter-sample ToF dt (~35ms), NOT 4ms flight dt!
      float clampedDt = constrain(tofDt, 0.020f, 0.200f);
      float rawVel = (altitudeMm - prevAlt) / clampedDt;
      velMmPerSec_ = velMmPerSec_ * 0.65f + rawVel * 0.35f;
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
    iTerm_ = constrain(iTerm_ + ALT_PID_KI * err * dt, -0.10f, 0.10f);

    float out = ALT_PID_KP * err + iTerm_ - ALT_PID_KD * velMmPerSec_;
    return constrain(out, -ALT_THROTTLE_CLAMP, ALT_THROTTLE_CLAMP);
  }

private:
#ifdef ENABLE_VL53L0X_ALTHOLD
  VL53L0X  sensor_;
  uint32_t lastPollMs_        = 0;
  uint32_t lastSampleMs_      = 0;
  uint8_t  consecutiveFaults_ = 0;
#endif
  float iTerm_       = 0.0f;
  float velMmPerSec_ = 0.0f;
};
