#pragma once
#include <Arduino.h>
#include <Wire.h>
#include <math.h>
#include "config.h"

// ============================================================================
// Bare-Metal MPU6050 (GY-521) 6-DOF IMU Driver + Complementary Attitude Filter
// Zero external library dependencies! Runs cleanly at 400 kHz I2C.
// Orientation: GY-521 +Y arrow points Forward (-Z), +X points Right (+X).
// ============================================================================

class IMU6050 {
public:
  static constexpr uint8_t ADDR = 0x68;

  // Filtered outputs (degrees and degrees/sec)
  float rollDeg   = 0.0f; // Right wing down = +Roll
  float pitchDeg  = 0.0f; // Nose up = +Pitch
  float gyroRoll  = 0.0f; // deg/s
  float gyroPitch = 0.0f; // deg/s
  float gyroYaw   = 0.0f; // deg/s (CW viewed from top = +Yaw)

  bool healthy = false;

  bool begin() {
    Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
    Wire.setClock(400000); // 400 kHz Fast I2C
    delay(40);

    // Verify WHO_AM_I register (0x75 should return 0x68 or 0x70 on clones)
    Wire.beginTransmission(ADDR);
    Wire.write(0x75);
    if (Wire.endTransmission(false) != 0) {
      healthy = false;
      return false;
    }
    Wire.requestFrom(ADDR, (uint8_t)1);
    uint8_t who = Wire.available() ? Wire.read() : 0;
    if (who == 0 || who == 0xFF) {
      healthy = false;
      return false;
    }

    // Wake up MPU6050 (PWR_MGMT_1 = 0x00, internal 8MHz / PLL X-gyro clock = 0x01)
    writeReg(0x6B, 0x01);
    delay(20);

    // Hardware Digital Low-Pass Filter (DLPF_CFG = 3 => 44Hz Accel / 42Hz Gyro)
    // Crucial to reject high-frequency brushed 8520 motor vibrations!
    writeReg(0x1A, 0x03);

    // Gyro Full Scale = ±500 deg/s (FS_SEL = 1 => 65.5 LSB / (deg/s))
    writeReg(0x1B, 0x08);

    // Accel Full Scale = ±4g (AFS_SEL = 1 => 8192 LSB / g)
    writeReg(0x1C, 0x08);

    healthy = true;
    calibrate(450);
    return true;
  }

  void calibrate(int samples = 450) {
    if (!healthy) return;
    double gxSum = 0, gySum = 0, gzSum = 0;
    double rSum = 0, pSum = 0;

    for (int i = 0; i < samples; i++) {
      int16_t ax, ay, az, gx, gy, gz;
      if (readRaw(ax, ay, az, gx, gy, gz)) {
        gxSum += gx;
        gySum += gy;
        gzSum += gz;
        float fax = ax / 8192.0f;
        float fay = ay / 8192.0f;
        float faz = az / 8192.0f;
        // Right-hand rule: Right wing (+X) down => ax < 0 => rollDeg > 0; Nose (+Y) up => ay > 0 => pitchDeg > 0
        rSum += atan2f(-fax, sqrtf(fay * fay + faz * faz)) * 57.29578f;
        pSum += atan2f(fay, sqrtf(fax * fax + faz * faz)) * 57.29578f;
      }
      delay(3);
    }

    gxBias_ = (float)(gxSum / samples);
    gyBias_ = (float)(gySum / samples);
    gzBias_ = (float)(gzSum / samples);
    rollOffset_  = (float)(rSum / samples);
    pitchOffset_ = (float)(pSum / samples);

    rollDeg  = 0.0f;
    pitchDeg = 0.0f;
  }

  void update(float dt) {
    if (!healthy) return;
    int16_t ax, ay, az, gx, gy, gz;
    if (!readRaw(ax, ay, az, gx, gy, gz)) return;

    // Convert raw gyro to deg/s (65.5 LSB per deg/s @ ±500 dps)
    // With GY-521 +Y forward and +X right:
    // Rotation around Y-axis = Roll rate, around X-axis = Pitch rate, around Z-axis = Yaw rate
    float rawRollRate  = (gy - gyBias_) / 65.5f;
    float rawPitchRate = (gx - gxBias_) / 65.5f;
    float rawYawRate   = -(gz - gzBias_) / 65.5f;

    // First-order software LPF on gyro rates for silky-smooth D-term
    constexpr float lpf = 0.65f;
    gyroRoll  = gyroRoll  * (1.0f - lpf) + rawRollRate  * lpf;
    gyroPitch = gyroPitch * (1.0f - lpf) + rawPitchRate * lpf;
    gyroYaw   = gyroYaw   * (1.0f - lpf) + rawYawRate   * lpf;

    // Accelerometer tilt angle in degrees
    float fax = ax / 8192.0f;
    float fay = ay / 8192.0f;
    float faz = az / 8192.0f;

    float accRoll  = atan2f(-fax, sqrtf(fay * fay + faz * faz)) * 57.29578f - rollOffset_;
    float accPitch = atan2f(fay, sqrtf(fax * fax + faz * faz)) * 57.29578f - pitchOffset_;

    // Complementary Filter: 98.5% Gyro integration (fast, vibration-immune) + 1.5% Accel (drift-free)
    constexpr float alpha = 0.985f;
    rollDeg  = alpha * (rollDeg  + gyroRoll  * dt) + (1.0f - alpha) * accRoll;
    pitchDeg = alpha * (pitchDeg + gyroPitch * dt) + (1.0f - alpha) * accPitch;
  }

private:
  float gxBias_ = 0, gyBias_ = 0, gzBias_ = 0;
  float rollOffset_ = 0, pitchOffset_ = 0;

  void writeReg(uint8_t reg, uint8_t val) {
    Wire.beginTransmission(ADDR);
    Wire.write(reg);
    Wire.write(val);
    Wire.endTransmission(true);
  }

  bool readRaw(int16_t& ax, int16_t& ay, int16_t& az, int16_t& gx, int16_t& gy, int16_t& gz) {
    Wire.beginTransmission(ADDR);
    Wire.write(0x3B); // ACCEL_XOUT_H
    if (Wire.endTransmission(false) != 0) return false;
    if (Wire.requestFrom(ADDR, (uint8_t)14) != 14) return false;

    ax = (Wire.read() << 8) | Wire.read();
    ay = (Wire.read() << 8) | Wire.read();
    az = (Wire.read() << 8) | Wire.read();
    Wire.read(); Wire.read(); // Skip temperature registers
    gx = (Wire.read() << 8) | Wire.read();
    gy = (Wire.read() << 8) | Wire.read();
    gz = (Wire.read() << 8) | Wire.read();
    return true;
  }
};
