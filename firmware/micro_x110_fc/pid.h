#pragma once
#include <Arduino.h>

// ============================================================================
// Stabilized Attitude PID Controller with Anti-Windup & Gyro-Rate Damping
// Uses direct gyro rate for the D-term (Derivative-on-Measurement) to prevent
// derivative kick during stick movements or Autonomous Step-Response tests!
// ============================================================================

struct PIDGains {
  float rp_kp = 1.65f;  // Roll & Pitch Proportional (default safe starting value)
  float rp_ki = 0.04f;  // Roll & Pitch Integral
  float rp_kd = 0.24f;  // Roll & Pitch Derivative (applied to gyro rate deg/s)
  float yaw_kp = 1.40f; // Yaw Rate Proportional
  float yaw_ki = 0.02f; // Yaw Rate Integral
  float hoverThrottle = 0.48f; // Nominal hover throttle for Auto-Hover / Step tests
};

class PIDController {
public:
  float integral = 0.0f;
  float maxIntegral = 120.0f;
  float maxOutput   = 320.0f; // PWM correction cap (out of 1023)

  void reset() {
    integral = 0.0f;
  }

  /**
   * Computes Angle-Mode PID correction for Roll or Pitch:
   *  - error = targetAngleDeg - measuredAngleDeg
   *  - D-term damps angular velocity directly using measuredGyroRateDps
   */
  float computeAngle(float targetDeg, float measuredDeg, float gyroRateDps,
                     float kp, float ki, float kd, float dt, bool allowIntegral) {
    float error = targetDeg - measuredDeg;

    if (allowIntegral) {
      integral += error * dt * 100.0f; // scaled for convenient human-readable Ki (0.01..0.20)
      if (integral > maxIntegral)  integral = maxIntegral;
      if (integral < -maxIntegral) integral = -maxIntegral;
    } else {
      integral = 0.0f;
    }

    float pTerm = kp * error * 4.5f;
    float iTerm = ki * integral;
    float dTerm = -kd * gyroRateDps * 2.2f; // Opposes angular rate smoothly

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
    if (allowIntegral) {
      integral += error * dt * 20.0f;
      if (integral > 80.0f)  integral = 80.0f;
      if (integral < -80.0f) integral = -80.0f;
    } else {
      integral = 0.0f;
    }
    float out = kp * error * 2.0f + ki * integral;
    if (out > 240.0f)  out = 240.0f;
    if (out < -240.0f) out = -240.0f;
    return out;
  }
};
