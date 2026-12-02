#pragma once
#include <Arduino.h>
#include <Wire.h>
#include "config.h"

// ============================================================================
// MICRO-X110 Modular Payload Expansion Bus (I2C-EXP + UART/AUX-EXP)
// Supports plug-and-play expansion on Seeed Studio XIAO ESP32-C3:
//  1. Live I2C Bus Auto-Scanner (detects MPU6050, VL53L0X/L5CX, BMP280, OLED, GPS/Compass)
//  2. Non-blocking TF-Luna / TFmini-S 8m UART LiDAR Parser + Auto Obstacle-Avoidance Brake
//  3. 50 Hz Aux Servo / Camera Tilt / Payload Dropper PWM on D6 (GPIO 21)
// ============================================================================

class ModularPayloadBus {
public:
  int16_t frontLidarCm   = -1; // -1 = not attached; 20..800 cm when TF-Luna UART LiDAR active
  uint8_t auxServoDeg    = 90; // 0..180 deg for Camera Tilt / Payload Dropper
  String  i2cSummary     = "Not scanned";

  void begin() {
#ifdef ENABLE_TFLUNA_LIDAR
    Serial1.begin(115200, SERIAL_8N1, PIN_EXP_RX, PIN_EXP_TX);
    Serial.println("[EXP] TF-Luna / TFmini-S UART LiDAR listening on D6(TX)/D7(RX) @ 115200");
#endif

#if defined(ENABLE_AUX_SERVO) && !defined(ENABLE_TFLUNA_LIDAR)
    setupServoPWM(PIN_AUX_SERVO, 4);
    setAuxServo(90);
    Serial.println("[EXP] 50Hz Aux Servo / Camera Tilt enabled on D6 (GPIO 21)");
#endif

    scanI2CBus();
  }

  /**
   * Scans the shared I2C-EXP bus (D4=SDA / D5=SCL) and returns a human-readable list of detected modules.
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
   */
  void update() {
#ifdef ENABLE_TFLUNA_LIDAR
    while (Serial1.available() > 0) {
      uint8_t b = (uint8_t)Serial1.read();
      if (rxIdx_ == 0 && b != 0x59) continue;
      if (rxIdx_ == 1 && b != 0x59) { rxIdx_ = 0; continue; }
      rxBuf_[rxIdx_++] = b;
      if (rxIdx_ >= 9) {
        uint8_t sum = 0;
        for (int i = 0; i < 8; i++) sum += rxBuf_[i];
        if (sum == rxBuf_[8]) {
          uint16_t dist = (uint16_t)rxBuf_[2] | ((uint16_t)rxBuf_[3] << 8);
          uint16_t strength = (uint16_t)rxBuf_[4] | ((uint16_t)rxBuf_[5] << 8);
          if (strength >= 100 && dist > 10 && dist <= 800) {
            frontLidarCm = (int16_t)dist;
          }
        }
        rxIdx_ = 0;
      }
    }
#endif
  }

  /**
   * Computes gentle repulsive backward pitch correction (+deg nose-up) when an obstacle
   * enters within OBSTACLE_BRAKE_CM ahead of the forward LiDAR!
   */
  float computeObstaclePitchRepulsionDeg() const {
#ifdef ENABLE_TFLUNA_LIDAR
    if (frontLidarCm > 10 && frontLidarCm < (int16_t)OBSTACLE_BRAKE_CM) {
      float ratio = (OBSTACLE_BRAKE_CM - (float)frontLidarCm) / OBSTACLE_BRAKE_CM;
      return constrain(ratio * 12.0f, 0.0f, 12.0f); // Smooth nose-up brake up to +12 deg!
    }
#endif
    return 0.0f;
  }

  /**
   * Commands 50 Hz Aux Servo (1000..2000 us pulse width) for Camera Tilt or Payload Dropper.
   */
  void setAuxServo(uint8_t deg) {
    auxServoDeg = constrain(deg, 0, 180);
#if defined(ENABLE_AUX_SERVO) && !defined(ENABLE_TFLUNA_LIDAR)
    // 50 Hz period = 20,000 us. At 12-bit resolution (0..4095): 1000us = 205, 2000us = 410
    uint32_t us = map(auxServoDeg, 0, 180, 1000, 2000);
    uint32_t duty = (us * 4095UL) / 20000UL;
#if defined(ESP_ARDUINO_VERSION) && ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
    ledcWrite(PIN_AUX_SERVO, duty);
#else
    ledcWrite(4, duty);
#endif
#endif
  }

private:
#ifdef ENABLE_TFLUNA_LIDAR
  uint8_t rxBuf_[9] = {0};
  uint8_t rxIdx_    = 0;
#endif

  static void setupServoPWM(uint8_t pin, uint8_t ch) {
#if defined(ESP_ARDUINO_VERSION) && ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
    (void)ch;
    ledcAttach(pin, 50, 12);
#else
    ledcSetup(ch, 50, 12);
    ledcAttachPin(pin, ch);
#endif
  }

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
