#pragma once
#include <Arduino.h>

// ============================================================================
// MICRO-X110 DIY Drone — Hardware Pinout & Safety Configuration
// Default Target: Seeed Studio XIAO ESP32-C3 (RISC-V 160MHz + U.FL Antenna)
// Matches exact 3D Manifold CAD & schematic in d:\Drone-Project
// ============================================================================

#if defined(BOARD_ESP32_S2_MINI)
  // Legacy fallback pinout for Wemos LOLIN S2 Mini
  constexpr uint8_t PIN_MOTOR_M1  = 3;
  constexpr uint8_t PIN_MOTOR_M2  = 5;
  constexpr uint8_t PIN_MOTOR_M3  = 7;
  constexpr uint8_t PIN_MOTOR_M4  = 9;
  constexpr uint8_t PIN_I2C_SDA   = 8;
  constexpr uint8_t PIN_I2C_SCL   = 11;
  constexpr uint8_t PIN_NAV_LED   = 12;
  constexpr uint8_t PIN_VBAT_ADC  = 1;
  constexpr uint8_t PIN_EXP_TX    = 17;
  constexpr uint8_t PIN_EXP_RX    = 18;
  constexpr uint8_t PIN_AUX_SERVO = 17;
#else
  // Seeed Studio XIAO ESP32-C3 100% Boot-Safe Pinout
  // - Avoids pulling Strapping Pins LOW at boot:
  //     * D0 (GPIO 2) is I2C SDA -> pulled HIGH to 3.3V at every boot by GY-521's 4.7kΩ pull-up!
  //     * D8 (GPIO 8) & D9 (GPIO 9 / BOOT) remain completely free/untouched!
  // - All 4 Motor MOSFETs (with 10kΩ pull-downs) & VBAT ADC sit on non-strapping GPIOs!
  constexpr uint8_t PIN_MOTOR_M1  = 6;   // D4  — Front-Left  (CW)  [non-strapping]
  constexpr uint8_t PIN_MOTOR_M2  = 4;   // D2  — Front-Right (CCW) [non-strapping]
  constexpr uint8_t PIN_MOTOR_M3  = 5;   // D3  — Rear-Left   (CCW) [non-strapping]
  constexpr uint8_t PIN_MOTOR_M4  = 10;  // D10 — Rear-Right  (CW)  [non-strapping]

  // Hardware I2C Bus (shared by MPU6050 @ 0x68 and optional VL53L0X ToF @ 0x29)
  // D0 (GPIO 2) strapping pin is held solidly HIGH (3.3V) on boot by GY-521's 4.7kΩ SDA pull-up!
  constexpr uint8_t PIN_I2C_SDA   = 2;   // D0 (Yellow Wire — GY-521 4.7kΩ pull-up keeps boot safe)
  constexpr uint8_t PIN_I2C_SCL   = 7;   // D5 (Green Wire  — non-strapping)

  // Real-Time 1S LiPo Battery Voltage Sense (100kΩ / 100kΩ Voltage Divider + 0.1µF cap)
  // Non-strapping ADC1_CH3 (safe with Wi-Fi active; ESP32-C3 ADC_11db calibrated linear range: 0..2.50V)
  constexpr uint8_t PIN_VBAT_ADC  = 3;   // D1 (ADC1_CH3)

  // Navigation & Low-Battery Strobe LEDs (3x LED via 3x separate 220Ω resistors -> GND)
  // Mutually exclusive with ENABLE_TFLUNA_LIDAR & ENABLE_OMNI_LIDAR (D7 is shared with UART1 RX)
  constexpr uint8_t PIN_NAV_LED   = 20;  // D7

  // Modular UART / Aux Servo Expansion Port (UART/AUX-EXP: +3.7V / GND / D6 / D7)
  // CAVEAT: D6 (GPIO 21) is ESP32-C3's ROM bootloader UART0 TX pin and emits brief
  // 115200-baud debug pulses (~30-150ms) on reset before setup() initializes 50Hz PWM.
  // Do NOT arm a mechanical payload dropper until boot finishes!
  constexpr uint8_t PIN_EXP_TX    = 21;  // D6 (UART1 TX -> TF-Luna RX, or 50Hz Aux Servo)
  constexpr uint8_t PIN_EXP_RX    = 20;  // D7 (UART1 RX <- TF-Luna TX or LD19 360° TX; disables Nav LED)
  constexpr uint8_t PIN_AUX_SERVO = 21;  // D6 (50Hz Servo PWM when TF-Luna LiDAR is disabled)
#endif

// ============================================================================
// Modular Expansion Feature Toggles (Uncomment the module you bolt onto the drone!)
//  1. ENABLE_VL53L0X_ALTHOLD : Downward I2C Laser Altitude Hold (shared D0/D5 @ 0x29)
//  2. ENABLE_TFLUNA_LIDAR    : Forward 8m UART LiDAR Obstacle Avoidance (D6 TX / D7 RX @ 115200)
//  3. ENABLE_OMNI_LIDAR      : LDROBOT LD19 / D300 360° Spinning DToF LiDAR (D7 RX @ 230400; requires 1103 Brushless!)
//  4. ENABLE_AUX_SERVO       : 50Hz Micro Servo / Camera Tilt / Payload Dropper (D6)
// ============================================================================
// #define ENABLE_VL53L0X_ALTHOLD
// #define ENABLE_TFLUNA_LIDAR
// #define ENABLE_OMNI_LIDAR
// #define ENABLE_AUX_SERVO

#if defined(ENABLE_TFLUNA_LIDAR) && defined(ENABLE_AUX_SERVO)
  #error "Hardware pin conflict on D6 (GPIO 21): ENABLE_TFLUNA_LIDAR and ENABLE_AUX_SERVO are mutually exclusive. Enable only one in config.h."
#endif
#if defined(ENABLE_TFLUNA_LIDAR) && defined(ENABLE_OMNI_LIDAR)
  #error "Hardware pin conflict on D7 (GPIO 20 / UART1 RX): ENABLE_TFLUNA_LIDAR and ENABLE_OMNI_LIDAR are mutually exclusive. Enable only one in config.h."
#endif

// ============================================================================
// Battery Voltage Monitor Calibration (100kΩ + 100kΩ => exact 2.00x divider ratio)
// NOTE: When XIAO BAT+ is jumpered to the perfboard +3.7V rail, plugging USB-C
// without a LiPo causes XIAO's onboard 350mA charger IC to float +3.7V at ~4.15V.
// NEVER run motor tests or arm on USB power without a real 1S LiPo plugged in!
// Adjust VBAT_CAL_FACTOR slightly (e.g. 0.98..1.02) to match your multimeter reading.
// ============================================================================
constexpr float    VBAT_DIVIDER_RATIO    = 2.00f;
constexpr float    VBAT_CAL_FACTOR       = 1.00f;
constexpr float    VBAT_NOMINAL_VOLTS    = 3.85f; // Nominal cell voltage for VBAT thrust compensation
constexpr float    VBAT_FULL_VOLTS       = 4.20f;
constexpr float    VBAT_WARN_VOLTS       = 3.45f; // Low-battery warning + blocks new arming
constexpr float    VBAT_WARN_CLEAR_VOLTS = 3.55f; // Hysteresis release to prevent alarm flicker
constexpr float    VBAT_CRITICAL_VOLTS   = 3.15f; // Critical under-voltage cutoff threshold
constexpr uint32_t VBAT_CRITICAL_HOLD_MS = 2000;  // Sustained below critical threshold -> auto-disarm
constexpr float    VBAT_EMPTY_VOLTS      = 3.30f; // 0% fuel gauge floor
constexpr float    VBAT_MIN_DETECT       = 1.50f; // Below 1.5V means divider not wired / USB-only bench

// PWM Settings: 20 kHz ultrasonic (zero audible motor whine) at 10-bit (0..1023)
constexpr uint32_t PWM_FREQ_HZ       = 20000;
constexpr uint8_t  PWM_RES_BITS      = 10;
constexpr uint16_t PWM_MAX_DUTY      = (1U << PWM_RES_BITS) - 1; // 1023

// Aux Servo PWM Settings: 50 Hz at 12-bit (0..4095) on LEDC channel 4 (Timer 2 — isolated from motors ch 0..3!)
constexpr uint32_t SERVO_PWM_FREQ_HZ  = 50;
constexpr uint8_t  SERVO_PWM_RES_BITS = 12;
constexpr uint8_t  SERVO_PWM_CHANNEL  = 4;

// Flight Control Loop Timing (250 Hz = 4000 us per iteration)
constexpr uint32_t LOOP_PERIOD_US = 4000;
constexpr float    LOOP_DT_SEC    = 0.004f;

// Safety Limits & Interlocks
constexpr float    MAX_TILT_ANGLE_DEG  = 22.0f;  // Max commanded Roll/Pitch tilt
constexpr float    ARM_MAX_TILT_DEG    = 20.0f;  // Refuse arming if tilted beyond 20 deg
constexpr float    ARM_MAX_THROTTLE    = 0.02f;  // Throttle-zero interlock before arming
constexpr float    PID_ACTIVE_THROTTLE = 0.08f;  // Disable PID torque below 8% stick (no tabletop flips!)
constexpr float    FAILSAFE_CRASH_DEG  = 48.0f;  // Auto-kill motors if flipped > 48 deg
constexpr float    FAILSAFE_MIN_AZ_G   = 0.35f;  // Auto-kill & refuse arming if inverted (Az < 0.35g)
constexpr uint32_t WIFI_WATCHDOG_MS    = 1200;   // Auto-disarm if phone stops sending heartbeats
constexpr float    IDLE_SPIN_THROTTLE  = 0.06f;  // Gentle spin when armed at 0% stick

// Wi-Fi Access Point Credentials
constexpr const char* AP_SSID = "MICRO-X110-DRONE";
constexpr const char* AP_PASS = "12345678";

// Autonomous Expansion Tuning Constants
constexpr float OBSTACLE_BRAKE_CM  = 65.0f;  // Auto backward pitch repulsion when TF-Luna < 65 cm
constexpr float OMNI_BRAKE_CM      = 85.0f;  // 360° LD19 2D Roll/Pitch safety-bubble repulsion radius
constexpr float ALT_HOLD_TARGET_MM = 500.0f; // 50 cm smooth indoor hover target
constexpr float ALT_PID_KP         = 0.00055f;
constexpr float ALT_PID_KI         = 0.00008f;
constexpr float ALT_PID_KD         = 0.00028f;
constexpr float ALT_THROTTLE_CLAMP = 0.16f;  // Max ±16% throttle trim authority for safety

// ============================================================================
// Arduino-ESP32 v2.x & v3.x Compatible LEDC PWM Helpers
// ESP32-C3 has 6 LEDC channels (0..5) and 4 timers (0..3) sharing ONE global
// clock source. Explicitly locking XTAL_CLK (40 MHz) cleanly divides to both:
//   - 20 kHz @ 10-bit (div = 1.953125) on channels 0..3 (Timers 0..1)
//   - 50 Hz  @ 12-bit (div = 195.3125) on channel 4     (Timer 2)
// ============================================================================
inline void initPWMClock() {
#if defined(ESP_ARDUINO_VERSION) && ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
  #ifdef SOC_LEDC_SUPPORT_XTAL_CLOCK
    ledcSetClockSource(LEDC_USE_XTAL_CLK);
  #endif
#endif
}

inline bool setupMotorPWM(uint8_t pin, uint8_t channel) {
#if defined(ESP_ARDUINO_VERSION) && ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
  bool ok = ledcAttachChannel(pin, PWM_FREQ_HZ, PWM_RES_BITS, channel);
  if (ok) ledcWrite(pin, 0);
  return ok;
#else
  double actualFreq = ledcSetup(channel, PWM_FREQ_HZ, PWM_RES_BITS);
  ledcAttachPin(pin, channel);
  ledcWrite(channel, 0);
  return actualFreq > 0.0;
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
