#pragma once
#include <Arduino.h>
#include <Wire.h>
#include <math.h>
#include "config.h"

// ============================================================================
// Bare-Metal MPU6050 (GY-521) 6-DOF IMU Driver + Vibration-Guarded Filter
// Zero external library dependencies! Runs cleanly at 400 kHz I2C (5ms timeout).
// Orientation: GY-521 +Y arrow points Forward (-Z), +X points Right (+X), +Z Up.
// ============================================================================

class IMU6050 {
public:
  static constexpr uint8_t ADDR                 = 0x68;
  static constexpr uint8_t MAX_CONSECUTIVE_FAIL = 10; // ~40ms at 250Hz -> trigger IMU failsafe

  // Filtered outputs (degrees, degrees/sec, and g)
  float rollDeg   = 0.0f; // Right wing down = +Roll
  float pitchDeg  = 0.0f; // Nose up = +Pitch
  float gyroRoll  = 0.0f; // deg/s
  float gyroPitch = 0.0f; // deg/s
  float gyroYaw   = 0.0f; // deg/s (CW viewed from top = +Yaw)
  float lastAzG   = 1.0f; // Filtered +Z proper acceleration (+1.0g upright, -1.0g upside-down)

  bool healthy = false;

  bool isInverted() const {
    return lastAzG < FAILSAFE_MIN_AZ_G;
  }

  bool begin() {
    Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
    Wire.setClock(400000); // 400 kHz Fast I2C
    Wire.setTimeOut(5);    // 5ms strict bus timeout so I2C glitches never stall the 250Hz loop
    delay(40);

    // Verify WHO_AM_I register (0x75 returns 0x68 on MPU6050, 0x70/0x71/0x98 on clones)
    Wire.beginTransmission(ADDR);
    Wire.write(0x75);
    if (Wire.endTransmission(false) != 0) {
      healthy = false;
      return false;
    }
    if (Wire.requestFrom(ADDR, (uint8_t)1) != 1) {
      healthy = false;
      return false;
    }
    uint8_t who = Wire.read();
    if (who == 0x00 || who == 0xFF) {
      healthy = false;
      return false;
    }

    // Wake up MPU6050 (PWR_MGMT_1 = 0x01 -> PLL with X-axis gyro reference)
    if (!writeReg(0x6B, 0x01)) {
      healthy = false;
      return false;
    }
    delay(20);

    // Hardware Digital Low-Pass Filter (DLPF_CFG = 3 => 44Hz Accel / 42Hz Gyro)
    // Crucial to reject high-frequency brushed 8520 motor vibrations
    if (!writeReg(0x1A, 0x03)) { healthy = false; return false; }

    // Gyro Full Scale = ±500 deg/s (FS_SEL = 1 => 65.5 LSB / (deg/s))
    if (!writeReg(0x1B, 0x08)) { healthy = false; return false; }

    // Accel Full Scale = ±4g (AFS_SEL = 1 => 8192 LSB / g)
    if (!writeReg(0x1C, 0x08)) { healthy = false; return false; }

    healthy = true;
    consecutiveFails_ = 0;
    return calibrate(450);
  }

  bool calibrate(int samples = 450) {
    if (!healthy || samples <= 0) return false;
    double gxSum = 0.0, gySum = 0.0, gzSum = 0.0;
    double rSum = 0.0, pSum = 0.0, azSum = 0.0;
    int validSamples = 0;

    for (int i = 0; i < samples; i++) {
      int16_t ax, ay, az, gx, gy, gz;
      if (readRaw(ax, ay, az, gx, gy, gz)) {
        gxSum += gx;
        gySum += gy;
        gzSum += gz;
        float fax = ax / 8192.0f;
        float fay = ay / 8192.0f;
        float faz = az / 8192.0f;
        azSum += faz;
        // Right-hand rule: Right wing (+X) down => ax < 0 => rollDeg > 0; Nose (+Y) up => ay > 0 => pitchDeg > 0
        rSum += atan2f(-fax, sqrtf(fay * fay + faz * faz)) * 57.29578f;
        pSum += atan2f(fay, sqrtf(fax * fax + faz * faz)) * 57.29578f;
        validSamples++;
      }
      delay(3);
    }

    if (validSamples < (samples / 2)) {
      healthy = false;
      return false;
    }

    float invN = 1.0f / (float)validSamples;
    gxBias_      = (float)(gxSum * invN);
    gyBias_      = (float)(gySum * invN);
    gzBias_      = (float)(gzSum * invN);
    rollOffset_  = (float)(rSum  * invN);
    pitchOffset_ = (float)(pSum  * invN);
    lastAzG      = (float)(azSum * invN);

    rollDeg   = 0.0f;
    pitchDeg  = 0.0f;
    gyroRoll  = 0.0f;
    gyroPitch = 0.0f;
    gyroYaw   = 0.0f;
    consecutiveFails_ = 0;
    return true;
  }

  void update(float dt) {
    if (!healthy) return;
    int16_t ax, ay, az, gx, gy, gz;
    if (!readRaw(ax, ay, az, gx, gy, gz)) {
      if (++consecutiveFails_ >= MAX_CONSECUTIVE_FAIL) {
        healthy = false; // Trigger immediate flight controller failsafe!
      }
      return;
    }
    consecutiveFails_ = 0;

    // Convert raw gyro to deg/s (65.5 LSB per deg/s @ ±500 dps)
    // With GY-521 +Y forward, +X right, +Z up:
    //   +gy = right wing down (+Roll), +gx = nose up (+Pitch), -gz = CW top-down (+Yaw)
    float rawRollRate  =  (gy - gyBias_) / 65.5f;
    float rawPitchRate =  (gx - gxBias_) / 65.5f;
    float rawYawRate   = -(gz - gzBias_) / 65.5f;

    // First-order software LPF on gyro rates for clean D-term damping
    constexpr float lpf = 0.65f;
    gyroRoll  = gyroRoll  * (1.0f - lpf) + rawRollRate  * lpf;
    gyroPitch = gyroPitch * (1.0f - lpf) + rawPitchRate * lpf;
    gyroYaw   = gyroYaw   * (1.0f - lpf) + rawYawRate   * lpf;

    // Accelerometer vector in g
    float fax = ax / 8192.0f;
    float fay = ay / 8192.0f;
    float faz = az / 8192.0f;

    // Track filtered vertical acceleration to reliably detect upside-down orientation
    lastAzG = lastAzG * 0.85f + faz * 0.15f;

    float accRoll  = atan2f(-fax, sqrtf(fay * fay + faz * faz)) * 57.29578f - rollOffset_;
    float accPitch = atan2f(fay, sqrtf(fax * fax + faz * faz)) * 57.29578f - pitchOffset_;

    // dt-normalized Complementary Filter (tau = 1.0s => alpha ~ 0.996 at 250Hz)
    // + Accel magnitude vibration guard: full trust in 0.85g..1.15g, smooth fade to 0 beyond ±0.35g
    constexpr float tau = 1.0f;
    float alpha = tau / (tau + dt);

    float accelMag = sqrtf(fax * fax + fay * fay + faz * faz);
    float magDev   = fabsf(accelMag - 1.0f);
    float accTrust = 1.0f;
    if (magDev > 0.15f) {
      accTrust = 1.0f - (magDev - 0.15f) / 0.20f;
      if (accTrust < 0.0f) accTrust = 0.0f;
    }

    float effAccWeight  = (1.0f - alpha) * accTrust;
    float gyroPredRoll  = rollDeg  + gyroRoll  * dt;
    float gyroPredPitch = pitchDeg + gyroPitch * dt;

    rollDeg  = gyroPredRoll  + effAccWeight * (accRoll  - gyroPredRoll);
    pitchDeg = gyroPredPitch + effAccWeight * (accPitch - gyroPredPitch);
  }

private:
  float   gxBias_ = 0.0f, gyBias_ = 0.0f, gzBias_ = 0.0f;
  float   rollOffset_ = 0.0f, pitchOffset_ = 0.0f;
  uint8_t consecutiveFails_ = 0;

  bool writeReg(uint8_t reg, uint8_t val) {
    Wire.beginTransmission(ADDR);
    Wire.write(reg);
    Wire.write(val);
    return Wire.endTransmission(true) == 0;
  }

  bool readRaw(int16_t& ax, int16_t& ay, int16_t& az, int16_t& gx, int16_t& gy, int16_t& gz) {
    Wire.beginTransmission(ADDR);
    Wire.write(0x3B); // ACCEL_XOUT_H
    if (Wire.endTransmission(false) != 0) return false;
    if (Wire.requestFrom(ADDR, (uint8_t)14) != 14) return false;

    auto readS16 = []() -> int16_t {
      uint8_t hi = (uint8_t)Wire.read();
      uint8_t lo = (uint8_t)Wire.read();
      return (int16_t)(((uint16_t)hi << 8) | (uint16_t)lo);
    };

    ax = readS16();
    ay = readS16();
    az = readS16();
    (void)readS16(); // Skip temperature registers
    gx = readS16();
    gy = readS16();
    gz = readS16();
    return true;
  }
};
