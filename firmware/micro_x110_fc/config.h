#pragma once
#include <Arduino.h>

// ============================================================================
// MICRO-X110 DIY Drone — Hardware Pinout & Safety Configuration
// Default Target: Seeed Studio XIAO ESP32-C3 (RISC-V 160MHz + U.FL Antenna)
// Matches exact 3D Manifold CAD & schematic in d:\Drone-Project
// ============================================================================

#if defined(BOARD_ESP32_S2_MINI)
  // Legacy fallback pinout for Wemos LOLIN S2 Mini
  constexpr uint8_t PIN_MOTOR_M1 = 3;
  constexpr uint8_t PIN_MOTOR_M2 = 5;
  constexpr uint8_t PIN_MOTOR_M3 = 7;
  constexpr uint8_t PIN_MOTOR_M4 = 9;
  constexpr uint8_t PIN_I2C_SDA  = 8;
  constexpr uint8_t PIN_I2C_SCL  = 11;
  constexpr uint8_t PIN_NAV_LED  = 12;
  constexpr uint8_t PIN_VBAT_ADC = 1;
#else
  // Seeed Studio XIAO ESP32-C3 Boot-Safe Pinout
  // Deliberately avoids Strapping Pins (GPIO 8, GPIO 9) & UART0 TX boot-glitch (GPIO 21) for MOSFETs!
  constexpr uint8_t PIN_MOTOR_M1 = 3;   // D1 — Front-Left  (CW)
  constexpr uint8_t PIN_MOTOR_M2 = 4;   // D2 — Front-Right (CCW)
  constexpr uint8_t PIN_MOTOR_M3 = 5;   // D3 — Rear-Left   (CCW)
  constexpr uint8_t PIN_MOTOR_M4 = 10;  // D10 — Rear-Right (CW)

  // Hardware I2C Bus (shared by MPU6050 @ 0x68 and optional VL53L0X ToF @ 0x29)
  constexpr uint8_t PIN_I2C_SDA  = 6;   // D4 (Yellow Wire)
  constexpr uint8_t PIN_I2C_SCL  = 7;   // D5 (Green Wire)

  // Navigation & Low-Battery Strobe LEDs (3x LED via 220 Ohm resistors)
  // Note: If ENABLE_TFLUNA_LIDAR is enabled, D7 becomes UART1 RX and Nav LED can be omitted or moved!
  constexpr uint8_t PIN_NAV_LED  = 20;  // D7

  // Modular UART / Aux Servo Expansion Port (UART/AUX-EXP: +3.7V / GND / D6 / D7)
  constexpr uint8_t PIN_EXP_TX    = 21; // D6 (UART1 TX or 50Hz Aux Servo / Camera Tilt!)
  constexpr uint8_t PIN_EXP_RX    = 20; // D7 (UART1 RX for TF-Luna LiDAR / Optical Flow / GPS)
  constexpr uint8_t PIN_AUX_SERVO = 21; // D6 (50Hz Servo PWM when UART LiDAR is disabled)

  // Real-Time 1S LiPo Battery Voltage Sense (100kΩ / 100kΩ Voltage Divider + 0.1µF cap)
  constexpr uint8_t PIN_VBAT_ADC = 2;   // D0 (ADC1_CH2)
#endif

// Battery Voltage Monitor Calibration (100kΩ + 100kΩ => exact 2.00x divider ratio)
// Adjust VBAT_CAL_FACTOR slightly (e.g. 0.98..1.02) to match your multimeter reading!
constexpr float VBAT_DIVIDER_RATIO = 2.00f;
constexpr float VBAT_CAL_FACTOR    = 1.00f;
constexpr float VBAT_FULL_VOLTS    = 4.20f;
constexpr float VBAT_WARN_VOLTS    = 3.45f; // Phone warning banner + triple-blink Nav LED
constexpr float VBAT_EMPTY_VOLTS   = 3.30f; // 0% scale floor
constexpr float VBAT_MIN_DETECT    = 1.50f; // Below 1.5V means divider not wired / USB bench test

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

// ============================================================================
// Modular Expansion Feature Toggles (Uncomment the module you bolt onto the drone!)
//  1. ENABLE_VL53L0X_ALTHOLD : Downward I2C Laser Altitude Hold (shared D4/D5 @ 0x29)
//  2. ENABLE_TFLUNA_LIDAR    : Forward 8m UART LiDAR Obstacle Avoidance (D6 TX / D7 RX)
//  3. ENABLE_AUX_SERVO       : 50Hz Micro Servo / Camera Tilt / Payload Dropper (D6)
// ============================================================================
// #define ENABLE_VL53L0X_ALTHOLD
// #define ENABLE_TFLUNA_LIDAR
// #define ENABLE_AUX_SERVO

constexpr float OBSTACLE_BRAKE_CM  = 65.0f;  // Auto backward pitch repulsion when obstacle < 65 cm!
constexpr float ALT_HOLD_TARGET_MM = 500.0f; // 50 cm smooth indoor hover target
constexpr float ALT_PID_KP         = 0.00055f;
constexpr float ALT_PID_KI         = 0.00008f;
constexpr float ALT_PID_KD         = 0.00028f;
constexpr float ALT_THROTTLE_CLAMP = 0.16f;  // Max ±16% throttle trim authority for safety

// Arduino-ESP32 v2.x & v3.x compatible LEDC PWM helpers (ESP32-C3 has 6 LEDC channels 0..5)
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
