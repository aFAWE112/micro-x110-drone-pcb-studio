#pragma once
#include <Arduino.h>

// ============================================================================
// MICRO-X110 DIY Drone — Hardware Pinout & Safety Configuration
// Board: Wemos LOLIN S2 Mini (ESP32-S2FN4R2)
// Matches exact 3D CAD model & schematic in d:\Drone-Project
// ============================================================================

// 4x Coreless 8520 Brushed Motor PWM Pins (to SI2302 MOSFET Gates + 10k Pull-down)
constexpr uint8_t PIN_MOTOR_M1 = 3;   // Front-Left  (CW)
constexpr uint8_t PIN_MOTOR_M2 = 5;   // Front-Right (CCW)
constexpr uint8_t PIN_MOTOR_M3 = 7;   // Rear-Left   (CCW)
constexpr uint8_t PIN_MOTOR_M4 = 9;   // Rear-Right  (CW)

// MPU6050 (GY-521) I2C Bus Pins
constexpr uint8_t PIN_I2C_SDA  = 8;   // Yellow Wire
constexpr uint8_t PIN_I2C_SCL  = 11;  // Green Wire

// Navigation & Status LED Pin (3x LED via 220 Ohm resistors)
constexpr uint8_t PIN_NAV_LED  = 12;

// PWM Settings: 20 kHz ultrasonic (zero audible motor whine) at 10-bit (0..1023)
constexpr uint32_t PWM_FREQ_HZ = 20000;
constexpr uint8_t  PWM_RES_BITS = 10;
constexpr uint16_t PWM_MAX_DUTY = (1 << PWM_RES_BITS) - 1; // 1023

// Flight Control Loop Timing (250 Hz = 4000 us per iteration)
constexpr uint32_t LOOP_PERIOD_US = 4000;
constexpr float    LOOP_DT_SEC    = 0.004f;

// Safety Limits
constexpr float    MAX_TILT_ANGLE_DEG  = 22.0f;  // Max commanded Roll/Pitch tilt
constexpr float    FAILSAFE_CRASH_DEG  = 48.0f;  // Auto-kill motors if flipped > 48 deg
constexpr uint32_t WIFI_WATCHDOG_MS    = 1200;   // Auto-disarm if phone stops sending heartbeats
constexpr float    IDLE_SPIN_THROTTLE  = 0.06f;  // Gentle spin when armed at 0% stick

// Wi-Fi Access Point Credentials
constexpr const char* AP_SSID = "MICRO-X110-DRONE";
constexpr const char* AP_PASS = "12345678";

// Optional Future Upgrade Hook: VL53L0X ToF Laser Altitude Sensor on same I2C bus
// #define ENABLE_VL53L0X_ALTHOLD

// Arduino-ESP32 v2.x & v3.x compatible LEDC PWM helpers
inline void setupMotorPWM(uint8_t pin, uint8_t channel) {
#if defined(ESP_ARDUINO_VERSION) && ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
  (void)channel;
  ledcAttach(pin, PWM_FREQ_HZ, PWM_RES_BITS);
  ledcWrite(pin, 0);
#else
  ledcSetup(channel, PWM_FREQ_HZ, PWM_RES_BITS);
  ledcAttachPin(pin, channel);
  ledcWrite(channel, 0);
#endif
}

inline void writeMotorPWM(uint8_t pin, uint8_t channel, uint16_t duty) {
  if (duty > PWM_MAX_DUTY) duty = PWM_MAX_DUTY;
#if defined(ESP_ARDUINO_VERSION) && ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
  (void)channel;
  ledcWrite(pin, duty);
#else
  ledcWrite(channel, duty);
#endif
}
