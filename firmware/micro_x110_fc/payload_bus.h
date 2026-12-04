#pragma once
#include <Arduino.h>
#include <Wire.h>
#include "config.h"

// ============================================================================
// MICRO-X110 Modular Payload Expansion Bus (I2C-EXP + UART/AUX-EXP)
// Supports plug-and-play expansion on Seeed Studio XIAO ESP32-C3:
//  1. Live I2C Bus Auto-Scanner (D0=SDA / D5=SCL: MPU6050, VL53L0X/L5CX, BMP280, OLED)
//  2. Non-blocking TF-Luna / TFmini-S 8m UART LiDAR Parser + Stale Timeout + Pitch Brake
//  3. Non-blocking LDROBOT LD19 / D300 360° Spinning DToF LiDAR (230400 bps, 47-byte CRC-8, 8 sectors)
//  4. 50 Hz Aux Servo / Camera Tilt / Payload Dropper PWM on D6 (GPIO 21, LEDC ch 4 / Timer 2)
// ============================================================================

class ModularPayloadBus {
public:
  static constexpr uint32_t LIDAR_TIMEOUT_MS = 350;
  static constexpr uint32_t OMNI_TIMEOUT_MS  = 500;
  static constexpr int16_t  OMNI_MAX_CM      = 1200;

  int16_t frontLidarCm     = -1;    // -1 = not attached/timed out; 11..800 cm when TF-Luna active
  int16_t omniSectorCm[8]  = {1200, 1200, 1200, 1200, 1200, 1200, 1200, 1200}; // 0=Front,2=Right,4=Rear,6=Left
  int16_t omniMinCm        = -1;    // -1 = not attached/timed out; else closest 360° obstacle in cm
  int16_t omniMinAngleDeg  = 0;     // Sector center angle (0..315 deg) of closest obstacle
  bool    omniBraking      = false; // True when 360° safety bubble is actively repelling Roll/Pitch
  uint8_t auxServoDeg      = 90;    // 0..180 deg for Camera Tilt / Payload Dropper
  String  i2cSummary       = "Not scanned";

  void begin() {
#ifdef ENABLE_TFLUNA_LIDAR
    Serial1.begin(115200, SERIAL_8N1, PIN_EXP_RX, PIN_EXP_TX);
    Serial.println("[EXP] TF-Luna / TFmini-S UART LiDAR listening on D6(TX)/D7(RX) @ 115200");
#elif defined(ENABLE_OMNI_LIDAR)
    Serial1.setRxBufferSize(512);
    Serial1.begin(230400, SERIAL_8N1, PIN_EXP_RX, -1); // RX-only on D7 (leaves D6 free!)
    Serial.println("[EXP] LDROBOT LD19 / D300 360° Omni LiDAR listening on D7(RX) @ 230400 bps");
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
#elif defined(ENABLE_OMNI_LIDAR)
    // Non-blocking LDROBOT LD19 / D300 47-byte packet parser (Header=0x54, VerLen=0x2C, CRC-8 poly 0x4D)
    uint32_t nowMs = millis();
    int budget = 192; // Bound per-loop byte budget to preserve deterministic 250 Hz control loop!
    while (Serial1.available() > 0 && budget-- > 0) {
      uint8_t b = (uint8_t)Serial1.read();
      if (omniIdx_ == 0) {
        if (b != 0x54) continue;
        omniBuf_[omniIdx_++] = b;
      } else if (omniIdx_ == 1) {
        if (b == 0x2C) {
          omniBuf_[omniIdx_++] = b;
        } else {
          omniIdx_ = (b == 0x54) ? 1 : 0;
          if (omniIdx_ == 1) omniBuf_[0] = 0x54;
        }
      } else {
        omniBuf_[omniIdx_++] = b;
        if (omniIdx_ >= 47) {
          if (computeLd19Crc8(omniBuf_, 46) == omniBuf_[46]) {
            parseLd19Packet(nowMs);
          }
          omniIdx_ = 0;
        }
      }
    }

    // Clear stale 360° scan if LD19 UART stream goes silent (>500ms)
    if (omniMinCm >= 0 && (nowMs - lastOmniMs_) > OMNI_TIMEOUT_MS) {
      omniMinCm = -1;
      omniBraking = false;
      for (int s = 0; s < 8; s++) {
        omniSectorCm[s] = OMNI_MAX_CM;
        omniAccumCm_[s] = OMNI_MAX_CM;
      }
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
   * 360° Omnidirectional 2D Potential-Field Obstacle Avoidance (LDROBOT LD19 / D300).
   * Aggregates all 8 horizontal sectors closer than OMNI_BRAKE_CM, cancels pilot stick push
   * directed into the obstacle, and applies smooth repulsive Roll/Pitch tilt up to ±16.0°.
   */
  void applyOmniAvoidance(float& targetRollDeg, float& targetPitchDeg) {
#ifdef ENABLE_OMNI_LIDAR
    if (omniMinCm > 12 && omniMinCm < (int16_t)OMNI_BRAKE_CM) {
      static constexpr float COS_SEC[8] = {
        1.0f, 0.70710678f, 0.0f, -0.70710678f, -1.0f, -0.70710678f, 0.0f, 0.70710678f
      };
      static constexpr float SIN_SEC[8] = {
        0.0f, 0.70710678f, 1.0f, 0.70710678f, 0.0f, -0.70710678f, -1.0f, -0.70710678f
      };

      float sumRoll   = 0.0f;
      float sumPitch  = 0.0f;
      float sumWeight = 0.0f;
      float maxProx   = 0.0f;

      for (int s = 0; s < 8; s++) {
        int16_t d = omniSectorCm[s];
        if (d >= 12 && d < (int16_t)OMNI_BRAKE_CM) {
          float prox = constrain((OMNI_BRAKE_CM - (float)d) / OMNI_BRAKE_CM, 0.0f, 1.0f);
          float w    = prox * prox + 0.35f * prox;
          // Sector 0 (0° Front) -> +Pitch (nose-up retreat); Sector 2 (90° Right) -> -Roll (left retreat)
          sumPitch  += w * COS_SEC[s];
          sumRoll   += -w * SIN_SEC[s];
          sumWeight += w;
          if (prox > maxProx) maxProx = prox;
        }
      }

      float vecLen = hypotf(sumRoll, sumPitch);
      if (sumWeight > 1e-4f && vecLen > 1e-5f) {
        float uRoll  = sumRoll / vecLen;
        float uPitch = sumPitch / vecLen;
        float magDeg = constrain(maxProx * 14.0f + sqrtf(maxProx) * 3.5f, 2.0f, 16.0f);

        // Cancel pilot stick component pushing directly into the obstacle
        float intoDot = -(targetRollDeg * uRoll + targetPitchDeg * uPitch);
        if (intoDot > 0.0f) {
          targetRollDeg  += intoDot * uRoll;
          targetPitchDeg += intoDot * uPitch;
        }

        targetRollDeg  = constrain(targetRollDeg  + uRoll  * magDeg, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG);
        targetPitchDeg = constrain(targetPitchDeg + uPitch * magDeg, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG);
        omniBraking    = true;
        return;
      }
    }
    omniBraking = false;
#else
    (void)targetRollDeg;
    (void)targetPitchDeg;
    omniBraking = false;
#endif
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
#elif defined(ENABLE_OMNI_LIDAR)
  uint8_t  omniBuf_[47]     = {0};
  uint8_t  omniIdx_         = 0;
  uint32_t lastOmniMs_      = 0;
  uint32_t lastSweepCommit_ = 0;
  uint16_t prevEndAngle_    = 0;
  int16_t  omniAccumCm_[8]  = {1200, 1200, 1200, 1200, 1200, 1200, 1200, 1200};

  // Official LDROBOT LD19 / D300 CRC-8 (MSB-first, polynomial 0x4D, init 0x00)
  static uint8_t computeLd19Crc8(const uint8_t* data, size_t len) {
    uint8_t crc = 0x00;
    for (size_t i = 0; i < len; i++) {
      crc ^= data[i];
      for (uint8_t bit = 0; bit < 8; bit++) {
        crc = (crc & 0x80) ? (uint8_t)((crc << 1) ^ 0x4D) : (uint8_t)(crc << 1);
      }
    }
    return crc;
  }

  void parseLd19Packet(uint32_t nowMs) {
    lastOmniMs_ = nowMs;
    uint16_t startAng = (uint16_t)omniBuf_[4] | ((uint16_t)omniBuf_[5] << 8);
    uint16_t endAng   = (uint16_t)omniBuf_[42] | ((uint16_t)omniBuf_[43] << 8);
    uint16_t diff     = (endAng >= startAng) ? (endAng - startAng) : (uint16_t)(endAng + 36000U - startAng);
    float    step     = (float)diff / 11.0f;

    for (int i = 0; i < 12; i++) {
      int base = 6 + i * 3;
      uint16_t distMm    = (uint16_t)omniBuf_[base] | ((uint16_t)omniBuf_[base + 1] << 8);
      uint8_t  intensity = omniBuf_[base + 2];
      if (intensity < 15 || distMm < 120 || distMm > 12000) continue;

      float deg = fmodf(((float)startAng + step * (float)i) * 0.01f, 360.0f);
      if (deg < 0.0f) deg += 360.0f;
      int sec = ((int)floorf((deg + 22.5f) / 45.0f)) & 7;
      int16_t distCm = (int16_t)(distMm / 10U);
      if (distCm < omniAccumCm_[sec]) {
        omniAccumCm_[sec] = distCm;
      }
    }

    // Commit full 360° scan snapshot once per revolution (angle wrap or 120ms safety cadence)
    if (endAng < prevEndAngle_ || (nowMs - lastSweepCommit_) >= 120) {
      int16_t bestCm  = OMNI_MAX_CM;
      int16_t bestDeg = 0;
      for (int s = 0; s < 8; s++) {
        omniSectorCm[s] = omniAccumCm_[s];
        if (omniSectorCm[s] < bestCm) {
          bestCm  = omniSectorCm[s];
          bestDeg = (int16_t)(s * 45);
        }
        omniAccumCm_[s] = OMNI_MAX_CM;
      }
      omniMinCm        = bestCm;
      omniMinAngleDeg  = bestDeg;
      frontLidarCm     = (omniSectorCm[0] < OMNI_MAX_CM) ? omniSectorCm[0] : OMNI_MAX_CM;
      lastSweepCommit_ = nowMs;
    }
    prevEndAngle_ = endAng;
  }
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
