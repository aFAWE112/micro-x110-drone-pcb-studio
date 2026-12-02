#pragma once
#include <Arduino.h>

// ============================================================================
// Stabilized Attitude PID Controller with Anti-Windup & Gyro-Rate Damping
// - Derivative-on-Measurement (gyroRateDps) prevents derivative kick on stick steps
// - Integral stored pre-scaled in PWM control units (iTerm) so:
//     1. Integral clamp has meaningful trim authority (±100 PWM RP / ±80 PWM Yaw)
//     2. Live Ki slider adjustments never cause step jumps in motor output
//     3. Conditional anti-windup freezes integration while output is saturated
// ============================================================================

struct PIDGains {
  float rp_kp         = 1.65f; // Roll & Pitch Proportional (safe starting value)
  float rp_ki         = 0.04f; // Roll & Pitch Integral
  float rp_kd         = 0.24f; // Roll & Pitch Derivative (applied to gyro rate deg/s)
  float yaw_kp        = 1.40f; // Yaw Rate Proportional
  float yaw_ki        = 0.02f; // Yaw Rate Integral
  float hoverThrottle = 0.48f; // Nominal hover throttle for Auto-Hover / Step tests

  static PIDGains defaults() { return PIDGains{}; }
};

class PIDController {
public:
  float iTerm        = 0.0f;   // Accumulated integral contribution in PWM counts
  float maxITerm     = 100.0f; // Roll/Pitch I-term authority cap (out of 1023 PWM)
  float maxOutput    = 320.0f; // Roll/Pitch total PWM correction cap
  float maxYawITerm  = 80.0f;  // Yaw I-term authority cap
  float maxYawOutput = 240.0f; // Yaw total PWM correction cap

  void reset() {
    iTerm = 0.0f;
  }

  /**
   * Computes Angle-Mode PID correction for Roll or Pitch:
   *  - error = targetAngleDeg - measuredAngleDeg
   *  - D-term damps angular velocity directly using measuredGyroRateDps
   */
  float computeAngle(float targetDeg, float measuredDeg, float gyroRateDps,
                     float kp, float ki, float kd, float dt, bool allowIntegral) {
    float error = targetDeg - measuredDeg;

    float pTerm = kp * error * 4.5f;
    float dTerm = -kd * gyroRateDps * 2.2f; // Opposes angular rate smoothly

    if (allowIntegral && ki > 0.0f) {
      float preOut = pTerm + iTerm + dTerm;
      bool satHigh = (preOut >= maxOutput)  && (error > 0.0f);
      bool satLow  = (preOut <= -maxOutput) && (error < 0.0f);
      if (!satHigh && !satLow) {
        // Scaled for human-readable Ki (0.01..0.20) in direct PWM control units
        iTerm += ki * error * dt * 100.0f;
        if (iTerm > maxITerm)  iTerm = maxITerm;
        if (iTerm < -maxITerm) iTerm = -maxITerm;
      }
    } else {
      iTerm = 0.0f;
    }

    float out = pTerm + iTerm + dTerm;
    if (out > maxOutput)  out = maxOutput;
    if (out < -maxOutput) out = -maxOutput;
    return out;
  }

  /**
   * Computes Rate-Mode PI correction for Yaw (deg/s)
   */
  float computeRate(float targetDps, float measuredDps,
                    float kp, float ki, float dt, bool allowIntegral) {
    float error = targetDps - measuredDps;
    float pTerm = kp * error * 2.0f;

    if (allowIntegral && ki > 0.0f) {
      float preOut = pTerm + iTerm;
      bool satHigh = (preOut >= maxYawOutput)  && (error > 0.0f);
      bool satLow  = (preOut <= -maxYawOutput) && (error < 0.0f);
      if (!satHigh && !satLow) {
        iTerm += ki * error * dt * 40.0f;
        if (iTerm > maxYawITerm)  iTerm = maxYawITerm;
        if (iTerm < -maxYawITerm) iTerm = -maxYawITerm;
      }
    } else {
      iTerm = 0.0f;
    }

    float out = pTerm + iTerm;
    if (out > maxYawOutput)  out = maxYawOutput;
    if (out < -maxYawOutput) out = -maxYawOutput;
    return out;
  }
};
