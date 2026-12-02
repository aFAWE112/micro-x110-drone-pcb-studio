#pragma once
#include <Arduino.h>
#include <Wire.h>
#include "config.h"

// ============================================================================
// MICRO-X110 Modular Payload Expansion Bus (I2C-EXP + UART/AUX-EXP)
// Supports plug-and-play expansion on Seeed Studio XIAO ESP32-C3:
//  1. Live I2C Bus Auto-Scanner (D0=SDA / D5=SCL: MPU6050, VL53L0X/L5CX, BMP280, OLED)
//  2. Non-blocking TF-Luna / TFmini-S 8m UART LiDAR Parser + Stale Timeout + Pitch Brake
//  3. 50 Hz Aux Servo / Camera Tilt / Payload Dropper PWM on D6 (GPIO 21, LEDC ch 4 / Timer 2)
// ============================================================================

class ModularPayloadBus {
public:
  static constexpr uint32_t LIDAR_TIMEOUT_MS = 350;

  int16_t frontLidarCm = -1; // -1 = not attached/timed out; 11..800 cm when TF-Luna active
  uint8_t auxServoDeg  = 90; // 0..180 deg for Camera Tilt / Payload Dropper
  String  i2cSummary   = "Not scanned";

  void begin() {
#ifdef ENABLE_TFLUNA_LIDAR
    Serial1.begin(115200, SERIAL_8N1, PIN_EXP_RX, PIN_EXP_TX);
    Serial.println("[EXP] TF-Luna / TFmini-S UART LiDAR listening on D6(TX)/D7(RX) @ 115200");
#endif

#if defined(ENABLE_AUX_SERVO) && !defined(ENABLE_TFLUNA_LIDAR)
    if (setupServoPWM(PIN_AUX_SERVO, SERVO_PWM_CHANNEL)) {
      setAuxServo(90);
      Serial.println("[EXP] 50Hz Aux Servo enabled on D6 (GPIO 21, LEDC ch 4 / Timer 2)");
    } else {
      Serial.println("[ERROR] Failed to attach 50Hz Aux Servo LEDC channel!");
    }
#endif

    scanI2CBus();
  }

  /**
   * Scans the shared I2C-EXP bus (D0=SDA / D5=SCL) and returns detected modules.
   * NOTE: Only call when DISARMED (takes ~30-60ms synchronously).
   */
  String scanI2CBus() {
    String out = "";
    int found = 0;
    for (uint8_t addr = 0x08; addr < 0x78; addr++) {
      Wire.beginTransmission(addr);
      if (Wire.endTransmission() == 0) {
        if (found > 0) out += ", ";
        char hexBuf[8];
        snprintf(hexBuf, sizeof(hexBuf), "0x%02X", addr);
        out += hexBuf;
        out += "(";
        out += identifyI2CAddress(addr);
        out += ")";
        found++;
      }
    }
    i2cSummary = (found == 0) ? "None" : out;
    Serial.print("[I2C-EXP] Detected: ");
    Serial.println(i2cSummary);
    return i2cSummary;
  }

  /**
   * Non-blocking byte-by-byte TF-Luna / TFmini-S 9-byte checksummed frame parser.
   * Frame: [0x59][0x59][Dist_L][Dist_H][Str_L][Str_H][Temp_L][Temp_H][Checksum]
   * Clears stale readings after LIDAR_TIMEOUT_MS or when target moves out of range.
   */
  void update() {
#ifdef ENABLE_TFLUNA_LIDAR
    uint32_t nowMs = millis();
    while (Serial1.available() > 0) {
      uint8_t b = (uint8_t)Serial1.read();
      if (rxIdx_ == 0 && b != 0x59) continue;
      if (rxIdx_ == 1 && b != 0x59) { rxIdx_ = 0; continue; }
      rxBuf_[rxIdx_++] = b;
      if (rxIdx_ >= 9) {
        uint8_t sum = 0;
        for (int i = 0; i < 8; i++) sum += rxBuf_[i];
        if (sum == rxBuf_[8]) {
          lastLidarMs_ = nowMs;
          uint16_t dist     = (uint16_t)rxBuf_[2] | ((uint16_t)rxBuf_[3] << 8);
          uint16_t strength = (uint16_t)rxBuf_[4] | ((uint16_t)rxBuf_[5] << 8);
          if (strength >= 100 && dist > 10 && dist <= 800) {
            frontLidarCm = (int16_t)dist;
          } else {
            // Valid frame with clear sky / beyond 8m / low return -> clear obstacle state
            frontLidarCm = 800;
          }
        }
        rxIdx_ = 0;
      }
    }
    // Clear stale obstacle reading if UART stream goes silent (>350ms)
    if (frontLidarCm >= 0 && (nowMs - lastLidarMs_) > LIDAR_TIMEOUT_MS) {
      frontLidarCm = -1;
    }
#endif
  }

  /**
   * Computes gentle repulsive backward pitch correction (+deg nose-up) when an obstacle
   * enters within OBSTACLE_BRAKE_CM ahead of the forward LiDAR.
   */
  float computeObstaclePitchRepulsionDeg() const {
#ifdef ENABLE_TFLUNA_LIDAR
    if (frontLidarCm > 10 && frontLidarCm < (int16_t)OBSTACLE_BRAKE_CM) {
      float ratio = (OBSTACLE_BRAKE_CM - (float)frontLidarCm) / OBSTACLE_BRAKE_CM;
      return constrain(ratio * 12.0f, 0.0f, 12.0f); // Smooth nose-up brake up to +12 deg
    }
#endif
    return 0.0f;
  }

  /**
   * Safely blends pilot commanded pitch (-MAX..+MAX deg; negative = forward nose-down)
   * with forward LiDAR obstacle avoidance:
   *  - Attenuates/blocks forward pitch toward an active obstacle so stick cannot override brake
   *  - Clamps final targetPitch strictly within [-MAX_TILT_ANGLE_DEG, +MAX_TILT_ANGLE_DEG]
   */
  float applyObstacleAvoidancePitch(float cmdPitchDeg) const {
#ifdef ENABLE_TFLUNA_LIDAR
    if (frontLidarCm > 10 && frontLidarCm < (int16_t)OBSTACLE_BRAKE_CM) {
      float ratio     = constrain((OBSTACLE_BRAKE_CM - (float)frontLidarCm) / OBSTACLE_BRAKE_CM, 0.0f, 1.0f);
      float repulsion = ratio * 12.0f; // +deg nose-up backward brake
      float safeCmd   = cmdPitchDeg;
      if (safeCmd < 0.0f) {
        // Progressively block forward pitch as obstacle gets closer; fully blocked below 50% range
        float fwdScale = constrain(1.0f - ratio * 2.0f, 0.0f, 1.0f);
        safeCmd *= fwdScale;
      }
      return constrain(safeCmd + repulsion, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG);
    }
#endif
    return constrain(cmdPitchDeg, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG);
  }

  /**
   * Commands 50 Hz Aux Servo (1000..2000 us pulse width) for Camera Tilt or Payload Dropper.
   * Accepts signed int to prevent negative-to-uint8_t wraparound bugs.
   */
  void setAuxServo(int deg) {
    int clamped = constrain(deg, 0, 180);
    auxServoDeg = (uint8_t)clamped;
#if defined(ENABLE_AUX_SERVO) && !defined(ENABLE_TFLUNA_LIDAR)
    // 50 Hz period = 20,000 us. At 12-bit resolution (4096 ticks): 1000us ~ 205, 2000us ~ 410
    uint32_t us   = (uint32_t)map(clamped, 0, 180, 1000, 2000);
    uint32_t duty = (us * (1UL << SERVO_PWM_RES_BITS)) / 20000UL;
#if defined(ESP_ARDUINO_VERSION) && ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
    ledcWrite(PIN_AUX_SERVO, duty);
#else
    ledcWrite(SERVO_PWM_CHANNEL, duty);
#endif
#endif
  }

private:
#ifdef ENABLE_TFLUNA_LIDAR
  uint8_t  rxBuf_[9]    = {0};
  uint8_t  rxIdx_       = 0;
  uint32_t lastLidarMs_ = 0;
#endif

#if defined(ENABLE_AUX_SERVO) && !defined(ENABLE_TFLUNA_LIDAR)
  static bool setupServoPWM(uint8_t pin, uint8_t ch) {
#if defined(ESP_ARDUINO_VERSION) && ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
    // Explicit channel 4 (Timer 2) stays completely isolated from motor channels 0..3 (Timers 0..1)
    return ledcAttachChannel(pin, SERVO_PWM_FREQ_HZ, SERVO_PWM_RES_BITS, ch);
#else
    double actualFreq = ledcSetup(ch, SERVO_PWM_FREQ_HZ, SERVO_PWM_RES_BITS);
    ledcAttachPin(pin, ch);
    return actualFreq > 0.0;
#endif
  }
#endif

  static const char* identifyI2CAddress(uint8_t addr) {
    switch (addr) {
      case 0x68: case 0x69: return "MPU6050 IMU";
      case 0x29: return "VL53L0X/L1X/L5CX LiDAR";
      case 0x76: case 0x77: return "BMP280/BME280 Baro";
      case 0x0D: return "QMC5883L Compass";
      case 0x1E: return "HMC5883L Compass";
      case 0x3C: case 0x3D: return "OLED Display";
      case 0x40: return "INA219 Power";
      default:   return "I2C Device";
    }
  }
};
