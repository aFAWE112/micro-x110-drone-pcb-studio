import {
  buildCustomBatterySpec,
  DEFAULT_CUSTOM_PROP,
  FILAMENT_CATALOG,
  getFilamentPreset,
  getMotorPreset,
  getPropPreset,
  MOTOR_CATALOG,
  PROP_CATALOG,
  PROP_PRESETS,
  resolveBatteryPreset,
  resolveEffectivePropSpec,
} from './componentCatalog.ts';
import type {
  ArenaWorldQuery,
  BatteryPresetId,
  BatteryPresetSpec,
  DroneBuildSummary,
  SimConfig,
  SimPayloadMode,
  SimPidConfig,
  SimState,
  SimStickInputs,
  StepResponseMetrics,
} from './types.ts';

export {
  buildCustomBatterySpec,
  DEFAULT_CUSTOM_PROP,
  FILAMENT_CATALOG,
  getFilamentPreset,
  getMotorPreset,
  getPropPreset,
  MOTOR_CATALOG,
  PROP_CATALOG,
  PROP_PRESETS,
  resolveBatteryPreset,
  resolveEffectivePropSpec,
};

// ============================================================================
// Physical & Firmware Ground-Truth Constants (Matches XIAO ESP32-C3 Firmware)
// ============================================================================

export const LOOP_DT_SEC = 0.004; // 250 Hz deterministic flight control loop (4000 us)
export const MAX_SUBSTEPS_PER_FRAME = 12;

const GRAVITY_M_S2 = 9.80665;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

// Reference 110mm Quad-X CAD geometry
const REF_WHEELBASE_MM = 110.0;
const REF_ARM_HALF_SPAN_M = 0.03889087; // 55mm * cos(45 deg)
const YAW_TORQUE_COEFF_M = 0.0072; // Effective aerodynamic reaction torque arm C_Q / C_T (m)

// Stock reference mass breakdown (exact 64.70g w/ guards, 58.30g w/o guards):
//   Fixed electronics & hardware (XIAO C3 + U.FL + MPU6050 + Perfboard + M2/PH2.0) = 9.30g
//   4x 8520 motors (4 * 5.00g)                                                    = 20.00g
//   4x 55mm 2-blade props (4 * 0.40g)                                             = 1.60g
//   Printed core airframe (MainFrame + SkidCradle + AeroCanopy @ Hyper PLA 110mm) = 11.90g
//   -> Stock dry mass w/o guards & battery                                        = 42.80g
//   + 4x Prop Guards (Hyper PLA)                                                  = +6.40g
//   + 1S 550mAh 30C LiPo                                                          = +15.50g
//   -> Stock Ready-to-Fly mass                                                    = 64.70g
const REF_DRY_MASS_G = 42.8;
const BASE_ELECTRONICS_MASS_G = 9.3;
const PRINTED_CORE_AIRFRAME_G = 11.9;
const PRINTED_PROP_GUARDS_G = 6.4;
const VL53L0X_MASS_G = 0.8;
const REF_TOTAL_MASS_G = 64.7;

// Acoustic baseline: stock 55mm standard 2-blade @ 1m hover (~67.0 dBA on 8520 coreless @ 64.7g)
export const STOCK_HOVER_NOISE_DBA = 67.0;
const REF_STOCK_TIP_SPEED_MS =
  (Math.PI * 0.055 * (36000 * Math.sqrt(REF_TOTAL_MASS_G / 4 / 31.0))) / 60;

// Rotational inertia in Y-up body frame (X=Pitch, Y=Yaw, Z=Roll) at 64.7g & 110mm reference
const REF_IXX_KG_M2 = 3.5e-5; // Pitch axis (+X right wing)
const REF_IYY_KG_M2 = 6.4e-5; // Vertical Yaw axis (+Y up)
const REF_IZZ_KG_M2 = 3.5e-5; // Roll axis (+Z rear / -Z nose)

// Firmware constants from firmware/micro_x110_fc/config.h & pid.h
const PWM_MAX_DUTY = 1023.0;
const VBAT_NOMINAL_VOLTS = 3.85;
const VBAT_REF_THRUST_VOLTS = 4.20;
const VBAT_WARN_VOLTS = 3.45;
const VBAT_WARN_CLEAR_VOLTS = 3.55;
const VBAT_CRITICAL_VOLTS = 3.15;
const VBAT_CRITICAL_HOLD_SEC = 2.0;
const MAX_TILT_ANGLE_DEG = 22.0;
const ARM_MAX_TILT_DEG = 20.0;
const ARM_MAX_THROTTLE = 0.02;
const PID_ACTIVE_THROTTLE = 0.08;
const IDLE_SPIN_THROTTLE = 0.06;
const FAILSAFE_CRASH_DEG = 48.0;
const FAILSAFE_MIN_UP_Y = 0.35;
const ALT_THROTTLE_CLAMP = 0.16;

// Sensor body-frame mounting offsets in mm (matches CAD_LAYOUT & SimArena 1:1)
const VL53L0X_OFFSET_BODY_MM: readonly [number, number, number] = [0, 15.9, -23.2];
const TFLUNA_OFFSET_BODY_MM: readonly [number, number, number] = [0, 47.5, -12.8];
const OMNI_LIDAR_OFFSET_BODY_MM: readonly [number, number, number] = [0, 63.4, 0];
export const OMNI_LIDAR_RAY_COUNT = 36; // 10° angular bins around full 360° horizon
export const OMNI_LIDAR_MAX_RANGE_CM = 1200; // LDROBOT LD19 / D300 12.0 m rated range

// ============================================================================
// 1S LiPo, LiHV, Bench & Custom Battery Presets
// ============================================================================

const DEFAULT_CUSTOM_BATTERY = {
  capacityMah: 500,
  cRating: 35,
  fullVolts: 4.20,
} as const;

export const BATTERY_PRESETS: Record<BatteryPresetId, BatteryPresetSpec> = {
  lipo_550mah_30c: {
    id: 'lipo_550mah_30c',
    labelTh: '1S 550mAh 30C LiPo (4.20V • แนะนำบินจริง)',
    descTh: 'แบตมาตรฐานก้อนหลัก จ่ายกระแสต่อเนื่อง 16.5A แรงดันนิ่ง ~3.82V ขณะลอยตัว (TWR ~1.92:1)',
    capacityMah: 550,
    massGrams: 15.5,
    internalResOhm: 0.095,
    maxContAmps: 16.5,
    fullVolts: 4.20,
    costThb: 100,
  },
  cell_402030_250mah: {
    id: 'cell_402030_250mah',
    labelTh: '402030 250mAh 1C–2C (แบตเล็กที่มีอยู่ • ห้ามบินจริง)',
    descTh: 'ความต้านทานภายในสูงมาก (0.58Ω) เร่งเกิน 45% แรงดันตกวูบต่ำกว่า 3.15V จนตัดไฟฉุกเฉิน!',
    capacityMah: 250,
    massGrams: 5.2,
    internalResOhm: 0.58,
    maxContAmps: 0.5,
    fullVolts: 4.20,
    costThb: 45,
  },
  lipo_380mah_25c: {
    id: 'lipo_380mah_25c',
    labelTh: '1S 380mAh 25C LiPo (4.20V • สายเบาคล่องตัว)',
    descTh: 'น้ำหนักเบาเพียง 10.2g เพิ่มอัตราส่วนแรงยก TWR พุ่งไว เหมาะบินลอดห่วงในร่ม 5–6 นาที',
    capacityMah: 380,
    massGrams: 10.2,
    internalResOhm: 0.135,
    maxContAmps: 9.5,
    fullVolts: 4.20,
    costThb: 85,
  },
  lihv_650mah_45c: {
    id: 'lihv_650mah_45c',
    labelTh: '1S 650mAh 45C LiHV (4.35V • แรงดันสูงบินอึด)',
    descTh: 'เซลล์ LiHV ชาร์จเต็ม 4.35V ความต้านทานต่ำเพียง 68mΩ รีดแรงยกเพิ่ม ~6% และบินนานสูงสุด ~9–10 นาที',
    capacityMah: 650,
    massGrams: 17.2,
    internalResOhm: 0.068,
    maxContAmps: 29.25,
    fullVolts: 4.35,
    costThb: 145,
  },
  bench_4v0: {
    id: 'bench_4v0',
    labelTh: 'DC Bench Supply 4.00V (สายไฟโต๊ะแล็บ • 0g)',
    descTh: 'จำลองแหล่งจ่ายไฟคงที่ 4.00V ไร้น้ำหนักแบตและไฟไม่ตก สำหรับจูนค่า PID เพียวๆ บนแท่นทดสอบ',
    capacityMah: 9999,
    massGrams: 0.0,
    internalResOhm: 0.01,
    maxContAmps: 20.0,
    fullVolts: 4.00,
    costThb: 0,
    isBenchSupply: true,
  },
  custom_pack: buildCustomBatterySpec(DEFAULT_CUSTOM_BATTERY),
};

export const BATTERY_PRESET_LIST: BatteryPresetSpec[] = [
  BATTERY_PRESETS.lipo_550mah_30c,
  BATTERY_PRESETS.lihv_650mah_45c,
  BATTERY_PRESETS.lipo_380mah_25c,
  BATTERY_PRESETS.cell_402030_250mah,
  BATTERY_PRESETS.bench_4v0,
  BATTERY_PRESETS.custom_pack,
];

// ============================================================================
// Default Firmware PID & Simulator Configuration
// Matches firmware/micro_x110_fc/pid.h & config.h 1:1!
// ============================================================================

export const DEFAULT_PID_CONFIG: SimPidConfig = {
  rollPitch: {
    kp: 1.65,
    ki: 0.04,
    kd: 0.24,
  },
  yaw: {
    kp: 1.40,
    ki: 0.02,
    kd: 0.0,
  },
  altKp: 0.00055,
  altKi: 0.00008,
  altKd: 0.00028,
};

export const DEFAULT_SIM_CONFIG: SimConfig = {
  dryMassGrams: REF_DRY_MASS_G,
  hasPropGuards: true,
  extraPayloadGrams: 0.0,
  batteryId: 'lipo_550mah_30c',
  initialSocPct: 92,
  pid: {
    rollPitch: { ...DEFAULT_PID_CONFIG.rollPitch },
    yaw: { ...DEFAULT_PID_CONFIG.yaw },
    altKp: DEFAULT_PID_CONFIG.altKp,
    altKi: DEFAULT_PID_CONFIG.altKi,
    altKd: DEFAULT_PID_CONFIG.altKd,
  },
  enableAirmode: true,
  enableVbatComp: true,
  enableVl53l0x: false,
  altTargetMm: 500,
  enableTfLuna: false,
  obstacleBrakeCm: 65,
  enableOmniLidar: false,
  omniBrakeCm: 85,
  windWorldMmS: [0, 0, 0],
  windGustLevel: 0,
  motorHealth: [1, 1, 1, 1],
  imuFaultInjected: false,

  // Parametric Component Workbench stock defaults
  motorId: '8520_coreless',
  thrustTrimScale: 1.0,
  propId: '55mm_2blade',
  wheelbaseMm: 110,
  filamentId: 'hyper_pla',
  payloadMode: 'none',
  fpvCameraTiltDeg: 12,
  customBattery: { ...DEFAULT_CUSTOM_BATTERY },
};

export function createDefaultSimConfig(): SimConfig {
  return {
    ...DEFAULT_SIM_CONFIG,
    pid: {
      rollPitch: { ...DEFAULT_PID_CONFIG.rollPitch },
      yaw: { ...DEFAULT_PID_CONFIG.yaw },
      altKp: DEFAULT_PID_CONFIG.altKp,
      altKi: DEFAULT_PID_CONFIG.altKi,
      altKd: DEFAULT_PID_CONFIG.altKd,
    },
    windWorldMmS: [...DEFAULT_SIM_CONFIG.windWorldMmS],
    motorHealth: [...DEFAULT_SIM_CONFIG.motorHealth],
    customBattery: { ...DEFAULT_SIM_CONFIG.customBattery },
  };
}

// ============================================================================
// Parametric Build Mass, Clearance, Endurance & Export Calculators
// ============================================================================

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function resolveEffectivePayloadMode(cfg: SimConfig): SimPayloadMode {
  if (cfg.payloadMode !== 'none') return cfg.payloadMode;
  if (cfg.enableOmniLidar) return 'omniLidar';
  if (cfg.enableTfLuna) return 'lidar';
  return 'none';
}

function computePayloadModuleMassGrams(
  payloadMode: SimPayloadMode,
  filamentMassScale: number,
): number {
  switch (payloadMode) {
    case 'camera':
      // Part 5A printed pod (1.48g @ Hyper PLA) + 14x14mm micro FPV camera (3.72g) = 5.20g
      return 1.48 * filamentMassScale + 3.72;
    case 'lidar':
      // Part 5B printed pod (2.85g @ Hyper PLA) + Benewake TF-Luna LiDAR (5.05g) = 7.90g
      return 2.85 * filamentMassScale + 5.05;
    case 'deck':
      // Part 5C Universal Expansion Deck (1.04g @ Hyper PLA)
      return 1.04 * filamentMassScale;
    case 'omniLidar':
      // Part 5D printed pedestal (2.93g @ Hyper PLA) + LDROBOT LD19 / D300 360° DToF Turret (47.0g) = 49.93g
      return 2.93 * filamentMassScale + 47.0;
    case 'none':
    default:
      return 0;
  }
}

/**
 * Computes exact total mass (grams) from parametric components, guaranteeing stock = 64.7g
 * with guards (1.92:1 TWR) and 58.3g without guards (2.13:1 TWR).
 */
export function computeParametricMassGrams(cfg: SimConfig): number {
  const motor = getMotorPreset(cfg.motorId);
  const effProp = resolveEffectivePropSpec(cfg.propId, cfg.customProp);
  const filament = getFilamentPreset(cfg.filamentId);
  const battery = resolveBatteryPreset(cfg.batteryId, BATTERY_PRESETS, cfg.customBattery);

  const wbClamped = clamp(cfg.wheelbaseMm || REF_WHEELBASE_MM, 80, 180);
  // Center fuselage (~53%) is fixed; 4 arms (~47%) scale linearly with wheelbaseMm / 110
  const wheelbaseArmFactor = 0.53 + 0.47 * (wbClamped / REF_WHEELBASE_MM);

  const dryTrimDeltaG = (cfg.dryMassGrams ?? REF_DRY_MASS_G) - REF_DRY_MASS_G;
  const motorsAndEscG = 4 * motor.massGramsEach + motor.escDeltaGrams;
  const propsG = effProp.massSetGrams;
  const hasCustomCoreMass =
    typeof cfg.customPrintedCoreMassGrams === 'number' &&
    Number.isFinite(cfg.customPrintedCoreMassGrams) &&
    cfg.customPrintedCoreMassGrams > 0;
  const printedAirframeG = hasCustomCoreMass
    ? (cfg.customPrintedCoreMassGrams as number) * filament.massScale
    : PRINTED_CORE_AIRFRAME_G * filament.massScale * wheelbaseArmFactor;
  const hasCustomGuardsMass =
    typeof cfg.customPrintedGuardsMassGrams === 'number' &&
    Number.isFinite(cfg.customPrintedGuardsMassGrams) &&
    cfg.customPrintedGuardsMassGrams > 0;
  const guardsBaseG = hasCustomGuardsMass
    ? (cfg.customPrintedGuardsMassGrams as number)
    : PRINTED_PROP_GUARDS_G;
  const guardsG = cfg.hasPropGuards ? guardsBaseG * filament.massScale : 0;

  const effPayload = resolveEffectivePayloadMode(cfg);
  const payloadModG = computePayloadModuleMassGrams(effPayload, filament.massScale);
  const tofG = cfg.enableVl53l0x ? VL53L0X_MASS_G : 0;

  const rawTotal =
    BASE_ELECTRONICS_MASS_G +
    dryTrimDeltaG +
    motorsAndEscG +
    propsG +
    printedAirframeG +
    guardsG +
    payloadModG +
    tofG +
    battery.massGrams +
    Math.max(0, cfg.extraPayloadGrams);

  return Math.max(18.0, Math.round(rawTotal * 100) / 100);
}

/**
 * Computes full parametric engineering summary (mass, max thrust, TWR, hover throttle %,
 * estimated hover flight time in minutes, prop tip gap, interference flags, and THB cost).
 */
export function computeBuildSummary(cfg: SimConfig): DroneBuildSummary {
  const motor = getMotorPreset(cfg.motorId);
  const effProp = resolveEffectivePropSpec(cfg.propId, cfg.customProp);
  const filament = getFilamentPreset(cfg.filamentId);
  const battery = resolveBatteryPreset(cfg.batteryId, BATTERY_PRESETS, cfg.customBattery);

  const totalMassGrams = computeParametricMassGrams(cfg);
  const trim = clamp(cfg.thrustTrimScale ?? 1.0, 0.7, 1.4);
  const fullV = battery.fullVolts ?? 4.20;
  // Bench 4.00V scales down slightly; 4.20V LiPo = 1.000x; 4.35V LiHV = ~1.060x
  const fullVoltThrustBoost = Math.pow(fullV / VBAT_REF_THRUST_VOLTS, 1.65);

  const h = cfg.motorHealth;
  const sumHealth =
    clamp(h[0], 0, 1.2) +
    clamp(h[1], 0, 1.2) +
    clamp(h[2], 0, 1.2) +
    clamp(h[3], 0, 1.2);

  const perMotorMaxAtFullG =
    motor.maxThrustGramsAt4v2 * effProp.thrustScale * trim * fullVoltThrustBoost;
  const maxThrustGrams = Math.round(perMotorMaxAtFullG * sumHealth * 10) / 10;
  const twrMax = maxThrustGrams / totalMassGrams;

  // Estimate steady hover throttle % and hover endurance at nominal mid-pack voltage
  const vOpenMid = battery.isBenchSupply
    ? 4.00
    : fullV > 4.25
      ? 3.98
      : 3.88;
  const iQuiescent =
    0.11 +
    (cfg.enableVl53l0x ? 0.018 : 0) +
    (cfg.enableTfLuna ? 0.065 : 0) +
    (cfg.enableOmniLidar ? 0.18 : 0);

  // Two-step self-consistent Kirchhoff + thrust hover solve
  let vHoverEst = Math.max(2.6, vOpenMid - 2.5 * battery.internalResOhm);
  let hoverSpool = 0.5;
  for (let iter = 0; iter < 3; iter++) {
    const vFactor = Math.pow(vHoverEst / VBAT_REF_THRUST_VOLTS, 1.65);
    const availG =
      motor.maxThrustGramsAt4v2 * effProp.thrustScale * trim * vFactor * Math.max(0.2, sumHealth);
    const neededRatio = totalMassGrams / Math.max(1, availG);
    hoverSpool = Math.pow(clamp(neededRatio, 0.04, 1.35), 1 / 0.80);

    const iMotors4V =
      motor.maxAmpsEach *
      effProp.currentScale *
      Math.pow(Math.min(1.0, hoverSpool), 1.05) *
      sumHealth;
    vHoverEst = clamp(
      (vOpenMid - battery.internalResOhm * iQuiescent) /
        (1 + (battery.internalResOhm * iMotors4V) / 4.0),
      2.50,
      4.40,
    );
  }

  const hoverThrottlePct = Math.round(clamp(hoverSpool * 100, 5, 100) * 10) / 10;
  const iMotors4VFinal =
    motor.maxAmpsEach *
    effProp.currentScale *
    Math.pow(Math.min(1.0, hoverSpool), 1.05) *
    sumHealth;
  const hoverAmps = iQuiescent + iMotors4VFinal * (vHoverEst / 4.0);

  let estHoverFlightMin = 0;
  if (battery.isBenchSupply) {
    estHoverFlightMin = 99.9;
  } else if (hoverSpool >= 1.0 || vHoverEst < VBAT_CRITICAL_VOLTS) {
    estHoverFlightMin = 0.2;
  } else {
    const usableMah =
      battery.capacityMah * 0.80 * (clamp(cfg.initialSocPct, 5, 100) / 100);
    estHoverFlightMin =
      Math.round((((usableMah / 1000) / Math.max(0.15, hoverAmps)) * 60) * 10) / 10;
  }

  // Hover acoustic SPL estimate @ 1m (dBA): tip-speed loading + blade/pitch/chord/low-noise profile + shroud turbulence
  const perMotorNomMaxG = motor.maxThrustGramsAt4v2 * effProp.thrustScale * trim;
  const perMotorHoverG = totalMassGrams / Math.max(0.2, sumHealth);
  const hoverThrustFrac = clamp(perMotorHoverG / Math.max(5, perMotorNomMaxG), 0.08, 1.45);
  const effMaxRpm = motor.maxRpm / Math.sqrt(effProp.diameterMm / 55);
  const hoverRpm = effMaxRpm * Math.sqrt(hoverThrustFrac);
  const hoverTipSpeedMs = (Math.PI * (effProp.diameterMm / 1000) * hoverRpm) / 60;
  const tipSpeedDbDelta =
    18.0 * Math.log10(Math.max(0.25, hoverTipSpeedMs / REF_STOCK_TIP_SPEED_MS));
  const shroudNoiseDelta = cfg.hasPropGuards ? 0.0 : -0.8;
  const rawHoverNoiseDbA =
    STOCK_HOVER_NOISE_DBA + tipSpeedDbDelta + effProp.noiseDeltaDbA + shroudNoiseDelta;
  const estHoverNoiseDbA = Math.round(clamp(rawHoverNoiseDbA, 48.0, 92.0) * 10) / 10;
  const noiseDeltaDbA = Number((estHoverNoiseDbA - STOCK_HOVER_NOISE_DBA).toFixed(1));

  // Mechanical propeller clearance geometry
  const wbMm = clamp(cfg.wheelbaseMm || REF_WHEELBASE_MM, 70, 200);
  const propTipGapMm = Math.round((wbMm * Math.SQRT1_2 - effProp.diameterMm) * 100) / 100;
  const hasCustomGuardInnerDia =
    typeof cfg.customGuardInnerDiaMm === 'number' &&
    Number.isFinite(cfg.customGuardInnerDiaMm) &&
    cfg.customGuardInnerDiaMm > 0;
  const guardInterference =
    cfg.hasPropGuards &&
    (hasCustomGuardInnerDia
      ? effProp.diameterMm > (cfg.customGuardInnerDiaMm as number) - 1.0
      : effProp.diameterMm > 59);
  const propOverlap = propTipGapMm < 0;

  // Estimated DIY build cost (THB)
  const effPayload = resolveEffectivePayloadMode(cfg);
  const payloadCostThb =
    effPayload === 'camera'
      ? 320
      : effPayload === 'lidar'
        ? 690
        : effPayload === 'omniLidar'
          ? 890
          : effPayload === 'deck'
            ? 15
            : 0;
  const estCostThb = Math.round(
    185 +
      motor.costThb +
      effProp.costThb +
      (filament.costThb ?? 30) +
      (battery.costThb ?? 100) +
      (cfg.enableVl53l0x ? 75 : 0) +
      payloadCostThb,
  );

  return {
    totalMassGrams,
    maxThrustGrams,
    twrMax: Math.round(twrMax * 100) / 100,
    hoverThrottlePct,
    estHoverFlightMin,
    estHoverNoiseDbA,
    noiseDeltaDbA,
    propTipGapMm,
    guardInterference,
    propOverlap,
    estCostThb,
  };
}

/**
 * Generates ready-to-paste C++ firmware snippets for `firmware/micro_x110_fc/pid.h`
 * and `firmware/micro_x110_fc/config.h` matching the user's tuned SITL gains & custom hardware.
 */
export function formatPidHeaderSnippet(pid: SimPidConfig, cfg?: SimConfig): string {
  const f2 = (n: number) => n.toFixed(2);
  const f5 = (n: number) => n.toFixed(5);
  const summary = cfg ? computeBuildSummary(cfg) : null;
  const hoverThr = summary
    ? clamp(summary.hoverThrottlePct / 100, 0.22, 0.78).toFixed(2)
    : '0.48';

  const hwBanner: string[] = [];
  if (cfg && summary) {
    const motor = getMotorPreset(cfg.motorId);
    const effProp = resolveEffectivePropSpec(cfg.propId, cfg.customProp);
    const filament = getFilamentPreset(cfg.filamentId);
    const bat = resolveBatteryPreset(cfg.batteryId, BATTERY_PRESETS, cfg.customBattery);
    const propTag = `${Math.round(effProp.diameterMm)}mm ${effProp.blades}B ${effProp.profile === 'low_noise' ? 'Low-Noise' : 'Standard'} (${Math.round(effProp.pitchDeg)}deg)`;
    hwBanner.push(
      `// Custom Build: ${cfg.wheelbaseMm}mm Frame (${filament.labelEn}) | ${motor.labelEn} | ${propTag}`,
      `// Battery: ${bat.labelTh} | Mass: ${summary.totalMassGrams.toFixed(1)}g | TWR: ${summary.twrMax.toFixed(2)}:1 | Est. Hover: ~${summary.estHoverFlightMin.toFixed(1)} min | Noise: ${summary.estHoverNoiseDbA.toFixed(1)} dBA`,
    );
    if (motor.isBrushless) {
      hwBanner.push(
        '// NOTE: Brushless 1103 selected -> switch D4/D2/D3/D10 output stage to 400Hz ESC PWM / DShot!',
      );
    }
  }

  const yawKdNote =
    pid.yaw.kd > 0.001
      ? `  // Optional Yaw D-term tuned in SITL: yaw_kd = ${f2(pid.yaw.kd)}f`
      : null;

  const sensorDefines: string[] = [];
  if (cfg) {
    sensorDefines.push(
      cfg.enableVl53l0x
        ? '#define ENABLE_VL53L0X_ALTHOLD'
        : '// #define ENABLE_VL53L0X_ALTHOLD',
      cfg.enableTfLuna
        ? '#define ENABLE_TFLUNA_LIDAR'
        : '// #define ENABLE_TFLUNA_LIDAR',
      cfg.enableOmniLidar
        ? '#define ENABLE_OMNI_LIDAR'
        : '// #define ENABLE_OMNI_LIDAR',
    );
  }

  return [
    ...hwBanner,
    '// ============================================================================',
    '// 1) Paste into firmware/micro_x110_fc/pid.h (struct PIDGains)',
    '// ============================================================================',
    'struct PIDGains {',
    `  float rp_kp         = ${f2(pid.rollPitch.kp)}f; // Roll & Pitch Proportional`,
    `  float rp_ki         = ${f2(pid.rollPitch.ki)}f; // Roll & Pitch Integral`,
    `  float rp_kd         = ${f2(pid.rollPitch.kd)}f; // Roll & Pitch Derivative (gyro rate deg/s)`,
    `  float yaw_kp        = ${f2(pid.yaw.kp)}f; // Yaw Rate Proportional`,
    `  float yaw_ki        = ${f2(pid.yaw.ki)}f; // Yaw Rate Integral`,
    yawKdNote,
    `  float hoverThrottle = ${hoverThr}f; // Nominal hover throttle for Auto-Hover / Step tests`,
    '',
    '  static PIDGains defaults() { return PIDGains{}; }',
    '};',
    '',
    '// ============================================================================',
    '// 2) Paste into firmware/micro_x110_fc/config.h (Sensors & Altitude Hold PID)',
    '// ============================================================================',
    ...sensorDefines,
    `constexpr float ALT_PID_KP = ${f5(pid.altKp)}f;`,
    `constexpr float ALT_PID_KI = ${f5(pid.altKi)}f;`,
    `constexpr float ALT_PID_KD = ${f5(pid.altKd)}f;`,
    ...(cfg
      ? [
          `constexpr float ALT_HOLD_TARGET_MM = ${cfg.altTargetMm.toFixed(1)}f;`,
          `constexpr float OBSTACLE_BRAKE_CM  = ${cfg.obstacleBrakeCm.toFixed(1)}f;`,
          `constexpr float OMNI_BRAKE_CM      = ${(cfg.omniBrakeCm ?? 85).toFixed(1)}f;`,
        ]
      : []),
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

/**
 * Exports a complete serialized JSON specification of the user's parametric custom drone build.
 */
export function exportCustomBuildJson(cfg: SimConfig): string {
  const motor = getMotorPreset(cfg.motorId);
  const prop = getPropPreset(cfg.propId);
  const effProp = resolveEffectivePropSpec(cfg.propId, cfg.customProp);
  const filament = getFilamentPreset(cfg.filamentId);
  const battery = resolveBatteryPreset(cfg.batteryId, BATTERY_PRESETS, cfg.customBattery);
  const summary = computeBuildSummary(cfg);

  const payload = {
    schema: 'micro-x110-custom-build/v1',
    exportedAt: new Date().toISOString(),
    components: {
      wheelbaseMm: cfg.wheelbaseMm,
      hasPropGuards: cfg.hasPropGuards,
      filament: {
        id: filament.id,
        name: filament.labelEn,
        densityGcm3: filament.densityGcm3,
        massScale: filament.massScale,
      },
      motor: {
        id: motor.id,
        name: motor.labelEn,
        isBrushless: !!motor.isBrushless,
        massGramsEach: motor.massGramsEach,
        maxThrustGramsAt4v2: motor.maxThrustGramsAt4v2,
        thrustTrimScale: cfg.thrustTrimScale,
      },
      propeller: {
        id: prop.id,
        name: prop.labelEn,
        profile: effProp.profile,
        diameterMm: effProp.diameterMm,
        blades: effProp.blades,
        pitchDeg: effProp.pitchDeg,
        chordScale: effProp.chordScale,
        hubBoreMm: effProp.hubBoreMm,
        noiseDeltaDbA: effProp.noiseDeltaDbA,
      },
      battery: {
        id: battery.id,
        capacityMah: battery.capacityMah,
        fullVolts: battery.fullVolts ?? 4.2,
        massGrams: battery.massGrams,
        internalResOhm: battery.internalResOhm,
      },
      sensorsAndPayloads: {
        payloadMode: cfg.payloadMode,
        fpvCameraTiltDeg: cfg.fpvCameraTiltDeg,
        enableVl53l0x: cfg.enableVl53l0x,
        altTargetMm: cfg.altTargetMm,
        enableTfLuna: cfg.enableTfLuna,
        obstacleBrakeCm: cfg.obstacleBrakeCm,
        enableOmniLidar: cfg.enableOmniLidar,
        omniBrakeCm: cfg.omniBrakeCm,
        extraPayloadGrams: cfg.extraPayloadGrams,
      },
    },
    buildSummary: summary,
    pid: cfg.pid,
    simConfig: cfg,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Minimal flat-floor ArenaWorldQuery fallback (useful for headless tests or standalone stepping).
 */
export function createFlatWorldQuery(): ArenaWorldQuery {
  return {
    getFloorHeightMm: () => 0,
    raycastDownMm: (originMm, downDir, maxMm) => {
      if (downDir[1] >= -1e-5) return null;
      const t = -originMm[1] / downDir[1];
      return t >= 0 && t <= maxMm ? t : null;
    },
    raycastForwardCm: () => null,
    resolveHorizontalCollisions: () => ({ collided: false, impactSpeedMmS: 0 }),
  };
}

// ============================================================================
// Internal Math & Firmware SITL Helpers
// ============================================================================

function wrapDeg180(deg: number): number {
  let d = (((deg + 180) % 360) + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

function eulerAttitudeToQuat(
  rollDeg: number,
  pitchDeg: number,
  yawDeg: number,
): [number, number, number, number] {
  const hy = -0.5 * yawDeg * DEG2RAD;
  const hx = 0.5 * pitchDeg * DEG2RAD;
  const hz = -0.5 * rollDeg * DEG2RAD;

  const cy = Math.cos(hy);
  const sy = Math.sin(hy);
  const cx = Math.cos(hx);
  const sx = Math.sin(hx);
  const cz = Math.cos(hz);
  const sz = Math.sin(hz);

  const x = cy * sx * cz + sy * cx * sz;
  const y = sy * cx * cz - cy * sx * sz;
  const z = cy * cx * sz - sy * sx * cz;
  const w = cy * cx * cz + sy * sx * sz;
  return normalizeQuat([x, y, z, w]);
}

function normalizeQuat(q: [number, number, number, number]): [number, number, number, number] {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (n < 1e-12 || !Number.isFinite(n)) return [0, 0, 0, 1];
  const inv = 1 / n;
  return [q[0] * inv, q[1] * inv, q[2] * inv, q[3] * inv];
}

function quatMultiply(
  a: [number, number, number, number],
  b: [number, number, number, number],
): [number, number, number, number] {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

function rotateVecByQuat(
  v: readonly [number, number, number],
  q: readonly [number, number, number, number],
): [number, number, number] {
  const [vx, vy, vz] = v;
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

function quatToAttitude(q: readonly [number, number, number, number]): {
  rollDeg: number;
  pitchDeg: number;
  yawDeg: number;
  upY: number;
} {
  const [x, y, z, w] = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const yy = y * y2;
  const zz = z * z2;
  const xy = x * y2;
  const xz = x * z2;
  const yz = y * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;

  const r02 = xz + wy;
  const r10 = xy + wz;
  const r11 = 1 - (xx + zz);
  const r12 = yz - wx;
  const r22 = 1 - (xx + yy);
  const r00 = 1 - (yy + zz);
  const r20 = xz - wy;

  const sinPitch = clamp(-r12, -1, 1);
  const pitchDeg = Math.asin(sinPitch) * RAD2DEG;

  let rollDeg = 0;
  let yawDeg = 0;
  if (Math.abs(r12) < 0.99999) {
    rollDeg = Math.atan2(-r10, r11) * RAD2DEG;
    yawDeg = wrapDeg180(Math.atan2(-r02, r22) * RAD2DEG);
  } else {
    rollDeg = 0;
    yawDeg = wrapDeg180(Math.atan2(r20, r00) * RAD2DEG);
  }

  return { rollDeg, pitchDeg, yawDeg, upY: r11 };
}

/**
 * Exact 1:1 port of `PIDController` in `firmware/micro_x110_fc/pid.h`.
 */
class FirmwareAxisPid {
  iTerm = 0;
  readonly maxITerm = 100.0;
  readonly maxOutput = 320.0;
  readonly maxYawITerm = 80.0;
  readonly maxYawOutput = 240.0;

  reset(): void {
    this.iTerm = 0;
  }

  computeAngle(
    targetDeg: number,
    measuredDeg: number,
    gyroRateDps: number,
    kp: number,
    ki: number,
    kd: number,
    dt: number,
    allowIntegral: boolean,
  ): number {
    const error = targetDeg - measuredDeg;
    const pTerm = kp * error * 4.5;
    const dTerm = -kd * gyroRateDps * 2.2;

    if (allowIntegral && ki > 0) {
      const preOut = pTerm + this.iTerm + dTerm;
      const satHigh = preOut >= this.maxOutput && error > 0;
      const satLow = preOut <= -this.maxOutput && error < 0;
      if (!satHigh && !satLow) {
        this.iTerm = clamp(this.iTerm + ki * error * dt * 100.0, -this.maxITerm, this.maxITerm);
      }
    } else {
      this.iTerm = 0;
    }

    return clamp(pTerm + this.iTerm + dTerm, -this.maxOutput, this.maxOutput);
  }

  computeRate(
    targetDps: number,
    measuredDps: number,
    kp: number,
    ki: number,
    kd: number,
    dt: number,
    allowIntegral: boolean,
  ): number {
    const error = targetDps - measuredDps;
    const pTerm = kp * error * 2.0;
    const dTerm = -kd * measuredDps * 1.2;

    if (allowIntegral && ki > 0) {
      const preOut = pTerm + this.iTerm + dTerm;
      const satHigh = preOut >= this.maxYawOutput && error > 0;
      const satLow = preOut <= -this.maxYawOutput && error < 0;
      if (!satHigh && !satLow) {
        this.iTerm = clamp(
          this.iTerm + ki * error * dt * 40.0,
          -this.maxYawITerm,
          this.maxYawITerm,
        );
      }
    } else {
      this.iTerm = 0;
    }

    return clamp(pTerm + this.iTerm + dTerm, -this.maxYawOutput, this.maxYawOutput);
  }
}

/**
 * Realistic 1S LiPo / LiHV Open-Circuit Voltage curve (3.30V @ 0% .. fullVolts @ 100% SoC).
 */
function computeCellOpenCircuitVolts(socPct: number, fullVolts = 4.20): number {
  const s = clamp(socPct / 100, 0, 1);
  const base4v2 = 3.30 + 0.38 * (1 - Math.exp(-s * 8.0)) + 0.34 * s + 0.18 * Math.pow(s, 3.2);
  const scale = (fullVolts - 3.30) / (4.20 - 3.30);
  const v = 3.30 + (base4v2 - 3.30) * scale;
  return clamp(v, 3.30, Math.max(4.20, fullVolts));
}

// ============================================================================
// 6-DOF SITL DronePhysicsEngine (with Parametric Component Support)
// ============================================================================

export class DronePhysicsEngine {
  private config: SimConfig;
  private readonly defaultWorldQuery: ArenaWorldQuery = createFlatWorldQuery();
  private cachedSummary: DroneBuildSummary;

  // Fixed-substep timing
  private accumulatorSec = 0;
  private timeSec = 0;
  private loopHz = 250;

  // 6-DOF rigid-body state
  private posMm: [number, number, number] = [0, 0, 0];
  private velMmS: [number, number, number] = [0, 0, 0];
  private quat: [number, number, number, number] = [0, 0, 0, 1];
  private omegaBodyRadS: [number, number, number] = [0, 0, 0];

  // Derived attitude & IMU filtered rates
  private rollDeg = 0;
  private pitchDeg = 0;
  private yawDeg = 0;
  private upY = 1;
  private gyroRollDps = 0;
  private gyroPitchDps = 0;
  private gyroYawDps = 0;
  private imuFaultCounter = 0;

  // Flight controller state
  private isArmed = false;
  private failsafeReason: string | null = null;
  private lastArmRejectReason: string | null = null;
  private targetRollDeg = 0;
  private targetPitchDeg = 0;

  private readonly pidRoll = new FirmwareAxisPid();
  private readonly pidPitch = new FirmwareAxisPid();
  private readonly pidYaw = new FirmwareAxisPid();

  // Propulsion state
  private motorOutputs: [number, number, number, number] = [0, 0, 0, 0];
  private motorSpool: [number, number, number, number] = [0, 0, 0, 0];
  private motorThrustGrams: [number, number, number, number] = [0, 0, 0, 0];
  private motorRpm: [number, number, number, number] = [0, 0, 0, 0];

  // Battery & power state
  private mahUsed = 0;
  private socPct = 92;
  private vbatOpenVolts = 4.12;
  private vbatLoadedVolts = 4.11;
  private vbatFilteredVolts = 4.11;
  private currentAmps = 0;
  private lowBatWarn = false;
  private criticalBelowSec = 0;

  // VL53L0X downward ToF state (30 Hz sample rate)
  private tofTimerSec = 0;
  private vl53l0xRangeMm: number | null = null;
  private vl53l0xValid = false;
  private tofFilteredAltMm = -1;
  private tofVertVelMmS = 0;
  private tofITerm = 0;

  // TF-Luna forward LiDAR state (100 Hz sample rate)
  private tfLunaTimerSec = 0;
  private tfLunaDistCm: number | null = null;
  private tfLunaPrevDistCm: number | null = null;
  private tfLunaClosingRateCmS = 0;
  private tfLunaBraking = false;
  private tfLunaHitPointMm: [number, number, number] | null = null;

  // LDROBOT LD19 / D300 360° Spinning DToF LiDAR state (10 Hz full 36-ray scan, 1200 cm max range)
  private omniTimerSec = 0;
  private omniScanCm: number[] = Array(OMNI_LIDAR_RAY_COUNT).fill(OMNI_LIDAR_MAX_RANGE_CM);
  private omniMinDistCm: number | null = null;
  private omniMinAngleDeg: number | null = null;
  private omniRepulseRollDeg = 0;
  private omniRepulsePitchDeg = 0;
  private omniBraking = false;

  // Ground height cache
  private groundHeightMm = 0;
  private altitudeAglMm = 0;

  // External disturbance impulse pulse (80ms physical finger-tap window)
  private impulseForceWorldN: [number, number, number] = [0, 0, 0];
  private impulseTorqueBodyNm: [number, number, number] = [0, 0, 0];
  private impulseRemainingSec = 0;

  // Step response analyzer state
  private stepMetrics: StepResponseMetrics = {
    active: false,
    targetDeg: 0,
    peakDeg: 0,
    overshootPct: 0,
    riseTimeMs: null,
    settlingTimeMs: null,
    steadyErrorDeg: 0,
  };
  private stepTrackingLive = false;
  private stepStartSec = 0;
  private stepInitialDeg = 0;
  private stepTargetDeg = 0;
  private stepPrevMeasDeg = 0;
  private stepT10Sec: number | null = null;
  private stepT90Sec: number | null = null;
  private stepEnterBandSec: number | null = null;
  private prevCmdTargetRollDeg = 0;

  constructor(initialConfig?: Partial<SimConfig>) {
    this.config = createDefaultSimConfig();
    if (initialConfig) {
      this.setConfig(initialConfig);
    }
    this.cachedSummary = computeBuildSummary(this.config);
    this.reset([0, 0, 0], 0);
  }

  getConfig(): SimConfig {
    return {
      ...this.config,
      pid: {
        rollPitch: { ...this.config.pid.rollPitch },
        yaw: { ...this.config.pid.yaw },
        altKp: this.config.pid.altKp,
        altKi: this.config.pid.altKi,
        altKd: this.config.pid.altKd,
      },
      windWorldMmS: [...this.config.windWorldMmS],
      motorHealth: [...this.config.motorHealth],
      customBattery: { ...this.config.customBattery },
      customProp: this.config.customProp ? { ...this.config.customProp } : undefined,
    };
  }

  setConfig(patch: Partial<SimConfig>): void {
    const prevBatteryId = this.config.batteryId;
    const prevInitialSoc = this.config.initialSocPct;
    const prevCustomCap = this.config.customBattery.capacityMah;
    const prevCustomC = this.config.customBattery.cRating;
    const prevCustomV = this.config.customBattery.fullVolts;

    if (patch.pid) {
      this.config.pid = {
        rollPitch: { ...this.config.pid.rollPitch, ...patch.pid.rollPitch },
        yaw: { ...this.config.pid.yaw, ...patch.pid.yaw },
        altKp: patch.pid.altKp ?? this.config.pid.altKp,
        altKi: patch.pid.altKi ?? this.config.pid.altKi,
        altKd: patch.pid.altKd ?? this.config.pid.altKd,
      };
    }

    if (patch.customBattery) {
      this.config.customBattery = {
        ...this.config.customBattery,
        ...patch.customBattery,
      };
    }

    if ('customProp' in patch) {
      this.config.customProp = patch.customProp ? { ...patch.customProp } : undefined;
    }

    const {
      pid: _ignoredPid,
      customBattery: _ignoredCustomBat,
      customProp: _ignoredCustomProp,
      windWorldMmS,
      motorHealth,
      ...scalarPatch
    } = patch;
    Object.assign(this.config, scalarPatch);

    this.config.thrustTrimScale = clamp(this.config.thrustTrimScale ?? 1.0, 0.7, 1.4);
    this.config.wheelbaseMm = clamp(this.config.wheelbaseMm ?? 110, 90, 160);
    this.config.fpvCameraTiltDeg = clamp(this.config.fpvCameraTiltDeg ?? 12, 0, 30);

    if (windWorldMmS) {
      this.config.windWorldMmS = [windWorldMmS[0], windWorldMmS[1], windWorldMmS[2]];
    }
    if (motorHealth) {
      this.config.motorHealth = [
        clamp(motorHealth[0], 0, 1.2),
        clamp(motorHealth[1], 0, 1.2),
        clamp(motorHealth[2], 0, 1.2),
        clamp(motorHealth[3], 0, 1.2),
      ];
    }

    this.cachedSummary = computeBuildSummary(this.config);

    // Disarm immediately if mechanical prop collision is introduced while armed!
    if (
      this.isArmed &&
      (this.cachedSummary.propTipGapMm < -1.0 || this.cachedSummary.guardInterference)
    ) {
      this.disarm('prop_overlap');
    }

    const customChanged =
      this.config.batteryId === 'custom_pack' &&
      (this.config.customBattery.capacityMah !== prevCustomCap ||
        this.config.customBattery.cRating !== prevCustomC ||
        this.config.customBattery.fullVolts !== prevCustomV);

    if (
      (patch.batteryId !== undefined && patch.batteryId !== prevBatteryId) ||
      (patch.initialSocPct !== undefined && patch.initialSocPct !== prevInitialSoc) ||
      customChanged
    ) {
      this.mahUsed = 0;
      this.criticalBelowSec = 0;
      this.lowBatWarn = false;
      this.refreshBatteryIdleState();
    }

    if (!this.config.enableVl53l0x) {
      this.vl53l0xRangeMm = null;
      this.vl53l0xValid = false;
      this.tofFilteredAltMm = -1;
      this.tofVertVelMmS = 0;
      this.tofITerm = 0;
    }
    if (!this.config.enableTfLuna) {
      this.tfLunaDistCm = null;
      this.tfLunaPrevDistCm = null;
      this.tfLunaClosingRateCmS = 0;
      this.tfLunaBraking = false;
      this.tfLunaHitPointMm = null;
    }
    if (!this.config.enableOmniLidar) {
      this.omniScanCm.fill(OMNI_LIDAR_MAX_RANGE_CM);
      this.omniMinDistCm = null;
      this.omniMinAngleDeg = null;
      this.omniRepulseRollDeg = 0;
      this.omniRepulsePitchDeg = 0;
      this.omniBraking = false;
    } else if (patch.enableOmniLidar) {
      // Force immediate scan on next substep when enabled!
      this.omniTimerSec = 0.11;
    }
    if (!this.config.imuFaultInjected) {
      this.imuFaultCounter = 0;
    }
  }

  setPidConfig(pid: SimPidConfig): void {
    this.setConfig({ pid });
  }

  setBatteryPreset(batteryId: BatteryPresetId, initialSocPct?: number): void {
    this.setConfig({
      batteryId,
      initialSocPct: initialSocPct ?? this.config.initialSocPct,
    });
  }

  computeTotalMassGrams(): number {
    return computeParametricMassGrams(this.config);
  }

  computeBuildSummary(): DroneBuildSummary {
    this.cachedSummary = computeBuildSummary(this.config);
    return { ...this.cachedSummary };
  }

  computeTwrMax(totalMassGrams?: number): number {
    const summary = computeBuildSummary(this.config);
    if (typeof totalMassGrams === 'number' && totalMassGrams > 0) {
      return summary.maxThrustGrams / totalMassGrams;
    }
    return summary.twrMax;
  }

  /**
   * Attempts to arm the flight controller with XIAO ESP32-C3 `/api/arm` + prop clearance interlocks.
   */
  arm(sticks?: SimStickInputs): { ok: boolean; reason: string | null } {
    const preset = this.getActiveBatterySpec();
    const summary = computeBuildSummary(this.config);
    this.cachedSummary = summary;

    let rejectReason: string | null = null;

    if (summary.propTipGapMm < -1.0 || summary.guardInterference) {
      rejectReason = 'prop_overlap';
    } else if (this.config.imuFaultInjected) {
      rejectReason = 'imu_fault';
    } else if (
      this.upY < FAILSAFE_MIN_UP_Y ||
      Math.abs(this.rollDeg) > ARM_MAX_TILT_DEG ||
      Math.abs(this.pitchDeg) > ARM_MAX_TILT_DEG
    ) {
      rejectReason = 'tilt_or_inverted';
    } else if (sticks && sticks.throttle > ARM_MAX_THROTTLE) {
      rejectReason = 'throttle_high';
    } else if (
      !preset.isBenchSupply &&
      (this.lowBatWarn || this.vbatLoadedVolts < VBAT_WARN_VOLTS)
    ) {
      rejectReason = 'low_battery';
    }

    if (rejectReason !== null) {
      this.isArmed = false;
      this.lastArmRejectReason = rejectReason;
      return { ok: false, reason: rejectReason };
    }

    this.pidRoll.reset();
    this.pidPitch.reset();
    this.pidYaw.reset();
    this.tofITerm = 0;
    this.tofVertVelMmS = 0;
    this.criticalBelowSec = 0;
    this.imuFaultCounter = 0;
    this.failsafeReason = null;
    this.lastArmRejectReason = null;
    this.isArmed = true;
    return { ok: true, reason: null };
  }

  /**
   * Unconditional disarm / emergency motor kill (matches `/api/disarm` & `disarmSafe`).
   */
  disarm(reason: string | null = null): void {
    this.isArmed = false;
    this.failsafeReason = reason && reason.length > 0 ? reason : null;
    this.motorOutputs = [0, 0, 0, 0];
    this.targetRollDeg = 0;
    this.targetPitchDeg = 0;
    this.pidRoll.reset();
    this.pidPitch.reset();
    this.pidYaw.reset();
    this.tofITerm = 0;
  }

  /**
   * Resets the 6-DOF drone cleanly at `spawnPosMm` (default `[0, 0, 0]`) and heading `yawDeg`.
   */
  reset(spawnPosMm: [number, number, number] = [0, 0, 0], yawDeg = 0): SimState {
    this.accumulatorSec = 0;
    this.timeSec = 0;
    this.loopHz = 250;

    this.posMm = [spawnPosMm[0], spawnPosMm[1], spawnPosMm[2]];
    this.velMmS = [0, 0, 0];
    this.quat = eulerAttitudeToQuat(0, 0, yawDeg);
    this.omegaBodyRadS = [0, 0, 0];

    const att = quatToAttitude(this.quat);
    this.rollDeg = att.rollDeg;
    this.pitchDeg = att.pitchDeg;
    this.yawDeg = att.yawDeg;
    this.upY = att.upY;
    this.gyroRollDps = 0;
    this.gyroPitchDps = 0;
    this.gyroYawDps = 0;
    this.imuFaultCounter = 0;

    this.isArmed = false;
    this.failsafeReason = null;
    this.lastArmRejectReason = null;
    this.targetRollDeg = 0;
    this.targetPitchDeg = 0;
    this.pidRoll.reset();
    this.pidPitch.reset();
    this.pidYaw.reset();

    this.motorOutputs = [0, 0, 0, 0];
    this.motorSpool = [0, 0, 0, 0];
    this.motorThrustGrams = [0, 0, 0, 0];
    this.motorRpm = [0, 0, 0, 0];

    this.mahUsed = 0;
    this.lowBatWarn = false;
    this.criticalBelowSec = 0;
    this.refreshBatteryIdleState();
    this.cachedSummary = computeBuildSummary(this.config);

    this.tofTimerSec = 0.04;
    this.vl53l0xRangeMm = null;
    this.vl53l0xValid = false;
    this.tofFilteredAltMm = -1;
    this.tofVertVelMmS = 0;
    this.tofITerm = 0;

    this.tfLunaTimerSec = 0.02;
    this.tfLunaDistCm = null;
    this.tfLunaPrevDistCm = null;
    this.tfLunaClosingRateCmS = 0;
    this.tfLunaBraking = false;
    this.tfLunaHitPointMm = null;

    this.omniTimerSec = 0.11;
    this.omniScanCm.fill(OMNI_LIDAR_MAX_RANGE_CM);
    this.omniMinDistCm = null;
    this.omniMinAngleDeg = null;
    this.omniRepulseRollDeg = 0;
    this.omniRepulsePitchDeg = 0;
    this.omniBraking = false;

    this.groundHeightMm = 0;
    this.altitudeAglMm = Math.max(0, spawnPosMm[1]);

    this.impulseForceWorldN = [0, 0, 0];
    this.impulseTorqueBodyNm = [0, 0, 0];
    this.impulseRemainingSec = 0;

    this.stepMetrics = {
      active: false,
      targetDeg: 0,
      peakDeg: 0,
      overshootPct: 0,
      riseTimeMs: null,
      settlingTimeMs: null,
      steadyErrorDeg: 0,
    };
    this.stepTrackingLive = false;
    this.prevCmdTargetRollDeg = 0;

    return this.getState();
  }

  /**
   * Injects a transient external force (World N) & torque (Body N·m) over an 80ms tap window.
   */
  applyImpulse(
    forceWorldN: [number, number, number],
    torqueBodyNm: [number, number, number],
  ): void {
    this.impulseForceWorldN = [forceWorldN[0], forceWorldN[1], forceWorldN[2]];
    this.impulseTorqueBodyNm = [torqueBodyNm[0], torqueBodyNm[1], torqueBodyNm[2]];
    this.impulseRemainingSec = 0.08;
  }

  /**
   * Convenience finger-poke disturbance (~14–18 deg roll/pitch kick) for interactive testing.
   */
  pokeDisturbance(): void {
    const signR = Math.random() < 0.5 ? -1 : 1;
    const signP = Math.random() < 0.5 ? -1 : 1;
    this.applyImpulse(
      [signR * 0.22, -0.06, signP * 0.18],
      [signP * 0.0024, signR * 0.0008, -signR * 0.0032],
    );
  }

  triggerStepMeasurement(targetRollDeg: number): void {
    this.startRollStepTracking(targetRollDeg);
  }

  stepFrame(
    realDtSec: number,
    sticks: SimStickInputs,
    worldQuery: ArenaWorldQuery = this.defaultWorldQuery,
  ): SimState {
    if (!Number.isFinite(realDtSec) || realDtSec <= 0) {
      return this.getState();
    }

    const clampedFrameDt = Math.min(realDtSec, MAX_SUBSTEPS_PER_FRAME * LOOP_DT_SEC);
    this.accumulatorSec += clampedFrameDt;

    let steps = 0;
    while (this.accumulatorSec >= LOOP_DT_SEC && steps < MAX_SUBSTEPS_PER_FRAME) {
      this.stepSubstep(LOOP_DT_SEC, sticks, worldQuery);
      this.accumulatorSec -= LOOP_DT_SEC;
      steps++;
    }
    if (steps === MAX_SUBSTEPS_PER_FRAME && this.accumulatorSec > LOOP_DT_SEC) {
      this.accumulatorSec = 0;
    }

    this.loopHz = 250;
    return this.getState();
  }

  /**
   * Single deterministic 250 Hz (4 ms) physics + firmware SITL iteration.
   */
  stepSubstep(
    dt: number,
    rawSticks: SimStickInputs,
    worldQuery: ArenaWorldQuery = this.defaultWorldQuery,
  ): void {
    this.timeSec += dt;

    const sticks: SimStickInputs = {
      throttle: clamp(rawSticks.throttle, 0, 1),
      roll: clamp(rawSticks.roll, -1, 1),
      pitch: clamp(rawSticks.pitch, -1, 1),
      yaw: clamp(rawSticks.yaw, -1, 1),
    };

    const totalMassG = this.cachedSummary.totalMassGrams;
    const massKg = totalMassG * 0.001;

    // 1. Update Sensor Raycasts (VL53L0X @ 30 Hz, TF-Luna @ 100 Hz)
    this.updateSensors(dt, worldQuery);

    // 2. Update IMU Attitude & Filtered Gyro Rates (deg/s)
    if (!this.config.imuFaultInjected) {
      this.imuFaultCounter = 0;
      const att = quatToAttitude(this.quat);
      this.rollDeg = att.rollDeg;
      this.pitchDeg = att.pitchDeg;
      this.yawDeg = att.yawDeg;
      this.upY = att.upY;

      const rawRollRateDps = -this.omegaBodyRadS[2] * RAD2DEG;
      const rawPitchRateDps = this.omegaBodyRadS[0] * RAD2DEG;
      const rawYawRateDps = -this.omegaBodyRadS[1] * RAD2DEG;

      const lpf = 0.65;
      this.gyroRollDps = this.gyroRollDps * (1 - lpf) + rawRollRateDps * lpf;
      this.gyroPitchDps = this.gyroPitchDps * (1 - lpf) + rawPitchRateDps * lpf;
      this.gyroYawDps = this.gyroYawDps * (1 - lpf) + rawYawRateDps * lpf;
    } else {
      this.imuFaultCounter++;
    }

    // 3. Run XIAO ESP32-C3 250 Hz Flight Controller Control Laws
    this.updateFirmwareControlLoop(dt, sticks);

    // 4. Update Motor Spool, 1S LiPo/LiHV Sag, Current, mAh & Thrust
    this.updatePropulsionAndBattery(dt);

    // 5. Integrate 6-DOF Rigid-Body Forces, Torques & Collisions
    this.integrateRigidBody6Dof(dt, massKg, totalMassG, worldQuery);

    // 6. Update Step-Response Analyzer Metrics
    this.updateStepResponseMetrics(dt);
  }

  getState(): SimState {
    const summary = this.cachedSummary;
    // Scale remaining hover flight endurance dynamically by live remaining SoC fraction
    const initSoc = Math.max(5, this.config.initialSocPct);
    const liveEnduranceMin = summary.estHoverFlightMin >= 99
      ? 99.9
      : Math.round(summary.estHoverFlightMin * clamp(this.socPct / initSoc, 0, 1.2) * 10) / 10;

    return {
      timeSec: this.timeSec,
      isArmed: this.isArmed,
      failsafeReason: this.failsafeReason,
      lastArmRejectReason: this.lastArmRejectReason,
      positionMm: [this.posMm[0], this.posMm[1], this.posMm[2]],
      velocityMmS: [this.velMmS[0], this.velMmS[1], this.velMmS[2]],
      quaternion: [this.quat[0], this.quat[1], this.quat[2], this.quat[3]],
      rollDeg: this.rollDeg,
      pitchDeg: this.pitchDeg,
      yawDeg: this.yawDeg,
      targetRollDeg: this.targetRollDeg,
      targetPitchDeg: this.targetPitchDeg,
      yawRateDegS: this.gyroYawDps,
      altitudeAglMm: this.altitudeAglMm,
      groundHeightMm: this.groundHeightMm,
      motorOutputs: [
        this.motorOutputs[0],
        this.motorOutputs[1],
        this.motorOutputs[2],
        this.motorOutputs[3],
      ],
      motorThrustGrams: [
        this.motorThrustGrams[0],
        this.motorThrustGrams[1],
        this.motorThrustGrams[2],
        this.motorThrustGrams[3],
      ],
      motorRpm: [
        this.motorRpm[0],
        this.motorRpm[1],
        this.motorRpm[2],
        this.motorRpm[3],
      ],
      totalMassGrams: summary.totalMassGrams,
      twrMax: summary.twrMax,
      hoverThrottlePct: summary.hoverThrottlePct,
      estHoverFlightMin: liveEnduranceMin,
      vbatOpenVolts: this.vbatOpenVolts,
      vbatLoadedVolts: this.vbatLoadedVolts,
      currentAmps: this.currentAmps,
      mahUsed: this.mahUsed,
      socPct: this.socPct,
      lowBatWarn: this.lowBatWarn,
      vl53l0xRangeMm: this.vl53l0xRangeMm,
      vl53l0xValid: this.vl53l0xValid,
      tfLunaDistCm: this.tfLunaDistCm,
      tfLunaBraking: this.tfLunaBraking,
      tfLunaHitPointMm: this.tfLunaHitPointMm
        ? [this.tfLunaHitPointMm[0], this.tfLunaHitPointMm[1], this.tfLunaHitPointMm[2]]
        : null,
      omniScanCm: [...this.omniScanCm],
      omniMinDistCm: this.omniMinDistCm,
      omniMinAngleDeg: this.omniMinAngleDeg,
      omniRepulseRollDeg: this.omniRepulseRollDeg,
      omniRepulsePitchDeg: this.omniRepulsePitchDeg,
      omniBraking: this.omniBraking,
      stepMetrics: { ...this.stepMetrics },
      loopHz: this.loopHz,
    };
  }

  // --------------------------------------------------------------------------
  // Private Subsystems
  // --------------------------------------------------------------------------

  private getActiveBatterySpec(): BatteryPresetSpec {
    return resolveBatteryPreset(
      this.config.batteryId,
      BATTERY_PRESETS,
      this.config.customBattery,
    );
  }

  private refreshBatteryIdleState(): void {
    const preset = this.getActiveBatterySpec();
    const fullV = preset.fullVolts ?? 4.20;
    this.socPct = preset.isBenchSupply ? 100 : clamp(this.config.initialSocPct, 0, 100);
    this.vbatOpenVolts = preset.isBenchSupply
      ? 4.00
      : computeCellOpenCircuitVolts(this.socPct, fullV);
    const iQuiescent = this.computeQuiescentAmps();
    this.currentAmps = iQuiescent;
    this.vbatLoadedVolts = Math.max(2.5, this.vbatOpenVolts - iQuiescent * preset.internalResOhm);
    this.vbatFilteredVolts = this.vbatLoadedVolts;
    if (!preset.isBenchSupply && this.vbatFilteredVolts < VBAT_WARN_VOLTS) {
      this.lowBatWarn = true;
    } else if (this.vbatFilteredVolts > VBAT_WARN_CLEAR_VOLTS || preset.isBenchSupply) {
      this.lowBatWarn = false;
    }
  }

  private computeQuiescentAmps(): number {
    return (
      0.11 +
      (this.config.enableVl53l0x ? 0.018 : 0) +
      (this.config.enableTfLuna ? 0.065 : 0) +
      (this.config.enableOmniLidar ? 0.18 : 0)
    );
  }

  private updateSensors(dt: number, worldQuery: ArenaWorldQuery): void {
    this.groundHeightMm = worldQuery.getFloorHeightMm(this.posMm[0], this.posMm[2]);
    this.altitudeAglMm = Math.max(0, this.posMm[1] - this.groundHeightMm);

    // 1) VL53L0X Downward Laser Altitude Sensor (30 Hz = 33.3ms timing budget)
    if (this.config.enableVl53l0x) {
      this.tofTimerSec += dt;
      const samplePeriodSec = 1 / 30;
      if (this.tofTimerSec >= samplePeriodSec) {
        const tofDt = this.tofTimerSec;
        this.tofTimerSec = 0;

        const offsetWorld = rotateVecByQuat(VL53L0X_OFFSET_BODY_MM, this.quat);
        const originWorld: [number, number, number] = [
          this.posMm[0] + offsetWorld[0],
          this.posMm[1] + offsetWorld[1],
          this.posMm[2] + offsetWorld[2],
        ];
        const downDirWorld = rotateVecByQuat([0, -1, 0], this.quat);
        const rawMm = worldQuery.raycastDownMm(originWorld, downDirWorld, 2200);

        this.vl53l0xRangeMm = rawMm;
        if (rawMm !== null && rawMm >= 15 && rawMm <= 1800) {
          this.vl53l0xValid = true;
          const cosTilt =
            Math.cos(this.rollDeg * DEG2RAD) * Math.cos(this.pitchDeg * DEG2RAD);
          const vertMm = Math.max(
            0,
            (rawMm - VL53L0X_OFFSET_BODY_MM[1]) * Math.max(0.5, cosTilt),
          );

          if (this.tofFilteredAltMm < 0) {
            this.tofFilteredAltMm = vertMm;
            this.tofVertVelMmS = 0;
          } else {
            const prevAlt = this.tofFilteredAltMm;
            this.tofFilteredAltMm = prevAlt * 0.72 + vertMm * 0.28;
            const clampedDt = clamp(tofDt, 0.02, 0.2);
            const rawVel = clamp((this.tofFilteredAltMm - prevAlt) / clampedDt, -1500, 1500);
            this.tofVertVelMmS = this.tofVertVelMmS * 0.65 + rawVel * 0.35;
          }
        } else {
          this.vl53l0xValid = false;
        }
      }
    }

    // 2) TF-Luna Forward UART LiDAR (100 Hz = 10ms frame rate, 800 cm max range)
    if (this.config.enableTfLuna) {
      this.tfLunaTimerSec += dt;
      const lidarPeriodSec = 0.01;
      if (this.tfLunaTimerSec >= lidarPeriodSec) {
        const lidarDt = this.tfLunaTimerSec;
        this.tfLunaTimerSec = 0;

        const offsetWorld = rotateVecByQuat(TFLUNA_OFFSET_BODY_MM, this.quat);
        const originWorld: [number, number, number] = [
          this.posMm[0] + offsetWorld[0],
          this.posMm[1] + offsetWorld[1],
          this.posMm[2] + offsetWorld[2],
        ];
        const bodyFwdWorld = rotateVecByQuat([0, 0, -1], this.quat);
        const hit = worldQuery.raycastForwardCm(originWorld, bodyFwdWorld, 800);

        if (hit && hit.distCm >= 10 && hit.distCm <= 800) {
          if (this.tfLunaPrevDistCm !== null) {
            const rawClosing = (this.tfLunaPrevDistCm - hit.distCm) / Math.max(0.008, lidarDt);
            this.tfLunaClosingRateCmS =
              this.tfLunaClosingRateCmS * 0.6 + clamp(rawClosing, -600, 600) * 0.4;
          } else {
            this.tfLunaClosingRateCmS = 0;
          }
          this.tfLunaPrevDistCm = hit.distCm;
          this.tfLunaDistCm = hit.distCm;
          this.tfLunaHitPointMm = [hit.hitPointMm[0], hit.hitPointMm[1], hit.hitPointMm[2]];
        } else {
          this.tfLunaPrevDistCm = null;
          this.tfLunaClosingRateCmS = 0;
          this.tfLunaDistCm = null;
          this.tfLunaHitPointMm = null;
        }
      }
    }

    // 3) LDROBOT LD19 / D300 360° Spinning DToF LiDAR (10 Hz full 36-ray scan, 1200 cm max range)
    if (this.config.enableOmniLidar) {
      this.omniTimerSec += dt;
      const omniPeriodSec = 0.10; // 10 Hz revolution rate
      if (this.omniTimerSec >= omniPeriodSec) {
        this.omniTimerSec = 0;

        const offsetWorld = rotateVecByQuat(OMNI_LIDAR_OFFSET_BODY_MM, this.quat);
        const originWorld: [number, number, number] = [
          this.posMm[0] + offsetWorld[0],
          this.posMm[1] + offsetWorld[1],
          this.posMm[2] + offsetWorld[2],
        ];

        let minDist = Infinity;
        let minAngle: number | null = null;
        const stepDeg = 360 / OMNI_LIDAR_RAY_COUNT;

        for (let k = 0; k < OMNI_LIDAR_RAY_COUNT; k++) {
          const angleDeg = k * stepDeg;
          const rad = angleDeg * DEG2RAD;
          // 0° = Nose (-Z), 90° = Right (+X), 180° = Rear (+Z), 270° = Left (-X)
          const dirWorld = rotateVecByQuat([Math.sin(rad), 0, -Math.cos(rad)], this.quat);
          const hit = worldQuery.raycastForwardCm(
            originWorld,
            dirWorld,
            OMNI_LIDAR_MAX_RANGE_CM,
          );
          const distCm =
            hit && hit.distCm >= 12 && hit.distCm <= OMNI_LIDAR_MAX_RANGE_CM
              ? hit.distCm
              : OMNI_LIDAR_MAX_RANGE_CM;
          this.omniScanCm[k] = distCm;
          if (distCm < OMNI_LIDAR_MAX_RANGE_CM && distCm < minDist) {
            minDist = distCm;
            minAngle = angleDeg;
          }
        }

        this.omniMinDistCm = Number.isFinite(minDist) ? minDist : null;
        this.omniMinAngleDeg = minAngle;
      }
    }
  }

  private updateFirmwareControlLoop(dt: number, sticks: SimStickInputs): void {
    const preset = this.getActiveBatterySpec();

    if (!this.isArmed) {
      this.motorOutputs = [0, 0, 0, 0];
      this.targetRollDeg = 0;
      this.targetPitchDeg = 0;
      this.tfLunaBraking = false;
      this.omniBraking = false;
      this.omniRepulseRollDeg = 0;
      this.omniRepulsePitchDeg = 0;
      return;
    }

    // Safety Failsafes
    if (
      this.cachedSummary.propTipGapMm < -1.0 ||
      this.cachedSummary.guardInterference
    ) {
      this.disarm('prop_overlap');
      return;
    }
    if (this.imuFaultCounter >= 10) {
      this.disarm('imu_fault');
      return;
    }
    if (this.upY < FAILSAFE_MIN_UP_Y) {
      this.disarm('inverted');
      return;
    }
    if (
      Math.abs(this.rollDeg) > FAILSAFE_CRASH_DEG ||
      Math.abs(this.pitchDeg) > FAILSAFE_CRASH_DEG
    ) {
      this.disarm('crash_tilt');
      return;
    }
    if (!preset.isBenchSupply && this.criticalBelowSec >= VBAT_CRITICAL_HOLD_SEC) {
      this.disarm('low_battery_cutoff');
      return;
    }

    let effThrottle = clamp(sticks.throttle, 0, 0.94);
    let targetRoll = sticks.roll * MAX_TILT_ANGLE_DEG;
    const rawCmdPitch = -sticks.pitch * MAX_TILT_ANGLE_DEG;
    let targetPitch = this.applyObstacleAvoidancePitch(rawCmdPitch);
    const omniOut = this.applyOmniAvoidanceRollPitch(targetRoll, targetPitch);
    targetRoll = omniOut.rollDeg;
    targetPitch = omniOut.pitchDeg;
    const targetYawDps = sticks.yaw * 120.0;

    if (
      this.config.enableVl53l0x &&
      this.vl53l0xValid &&
      this.tofFilteredAltMm >= 0 &&
      effThrottle >= PID_ACTIVE_THROTTLE
    ) {
      const errMm = this.config.altTargetMm - this.tofFilteredAltMm;
      this.tofITerm = clamp(
        this.tofITerm + this.config.pid.altKi * errMm * dt,
        -0.10,
        0.10,
      );
      const altTrim = clamp(
        this.config.pid.altKp * errMm +
          this.tofITerm -
          this.config.pid.altKd * this.tofVertVelMmS,
        -ALT_THROTTLE_CLAMP,
        ALT_THROTTLE_CLAMP,
      );
      effThrottle = clamp(effThrottle + altTrim, 0.12, 0.92);
    } else if (effThrottle < PID_ACTIVE_THROTTLE) {
      this.tofITerm = 0;
    }

    this.targetRollDeg = targetRoll;
    this.targetPitchDeg = targetPitch;

    if (
      Math.abs(targetRoll - this.prevCmdTargetRollDeg) >= 5.0 &&
      Math.abs(targetRoll) >= 5.0
    ) {
      this.startRollStepTracking(targetRoll);
    }
    this.prevCmdTargetRollDeg = targetRoll;

    if (effThrottle < PID_ACTIVE_THROTTLE) {
      this.pidRoll.reset();
      this.pidPitch.reset();
      this.pidYaw.reset();
      this.motorOutputs = [
        IDLE_SPIN_THROTTLE,
        IDLE_SPIN_THROTTLE,
        IDLE_SPIN_THROTTLE,
        IDLE_SPIN_THROTTLE,
      ];
      return;
    }

    const allowI = effThrottle > 0.14;
    const { rollPitch, yaw } = this.config.pid;
    const rollCorr = this.pidRoll.computeAngle(
      targetRoll,
      this.rollDeg,
      this.gyroRollDps,
      rollPitch.kp,
      rollPitch.ki,
      rollPitch.kd,
      dt,
      allowI,
    );
    const pitchCorr = this.pidPitch.computeAngle(
      targetPitch,
      this.pitchDeg,
      this.gyroPitchDps,
      rollPitch.kp,
      rollPitch.ki,
      rollPitch.kd,
      dt,
      allowI,
    );
    const yawCorr = this.pidYaw.computeRate(
      targetYawDps,
      this.gyroYawDps,
      yaw.kp,
      yaw.ki,
      yaw.kd,
      dt,
      allowI,
    );

    let vbatScale = 1.0;
    if (
      this.config.enableVbatComp &&
      this.vbatFilteredVolts >= 2.5 &&
      this.vbatFilteredVolts <= 4.50
    ) {
      vbatScale = clamp(VBAT_NOMINAL_VOLTS / this.vbatFilteredVolts, 0.90, 1.15);
    }

    const minIdlePwm = IDLE_SPIN_THROTTLE * PWM_MAX_DUTY;
    const basePwm = Math.max(effThrottle, IDLE_SPIN_THROTTLE) * PWM_MAX_DUTY * vbatScale;
    const rC = rollCorr * vbatScale;
    const pC = pitchCorr * vbatScale;
    const yC = yawCorr * vbatScale;

    const m: [number, number, number, number] = [
      basePwm + rC + pC - yC,
      basePwm - rC + pC + yC,
      basePwm + rC - pC + yC,
      basePwm - rC - pC - yC,
    ];

    if (this.config.enableAirmode) {
      let mMin = Math.min(m[0], m[1], m[2], m[3]);
      let mMax = Math.max(m[0], m[1], m[2], m[3]);
      const span = mMax - mMin;
      const availSpan = PWM_MAX_DUTY - minIdlePwm;
      if (span > availSpan && span > 1.0) {
        const scale = availSpan / span;
        const mean = 0.25 * (m[0] + m[1] + m[2] + m[3]);
        for (let i = 0; i < 4; i++) {
          m[i] = mean + (m[i] - mean) * scale;
        }
        mMin = Math.min(m[0], m[1], m[2], m[3]);
        mMax = Math.max(m[0], m[1], m[2], m[3]);
      }
      if (mMax > PWM_MAX_DUTY) {
        const shift = mMax - PWM_MAX_DUTY;
        for (let i = 0; i < 4; i++) m[i] -= shift;
      } else if (mMin < minIdlePwm) {
        const shift = minIdlePwm - mMin;
        for (let i = 0; i < 4; i++) m[i] += shift;
      }
    }

    for (let i = 0; i < 4; i++) {
      const pwm = clamp(Math.round(m[i]), 0, PWM_MAX_DUTY);
      this.motorOutputs[i] = pwm / PWM_MAX_DUTY;
    }
  }

  private applyObstacleAvoidancePitch(cmdPitchDeg: number): number {
    const brakeCm = Math.max(20, this.config.obstacleBrakeCm);
    if (
      this.config.enableTfLuna &&
      this.tfLunaDistCm !== null &&
      this.tfLunaDistCm > 5 &&
      this.tfLunaDistCm < brakeCm
    ) {
      this.tfLunaBraking = true;
      const ratio = clamp((brakeCm - this.tfLunaDistCm) / brakeCm, 0, 1);
      const closingCmS = Math.max(0, this.tfLunaClosingRateCmS);
      const repulsionDeg = clamp(
        ratio * 16.0 + Math.sqrt(ratio) * 4.5 + closingCmS * 0.11,
        1.5,
        MAX_TILT_ANGLE_DEG,
      );
      const safePilotPitch = Math.max(0, cmdPitchDeg);
      return clamp(safePilotPitch + repulsionDeg, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG);
    }

    this.tfLunaBraking = false;
    return clamp(cmdPitchDeg, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG);
  }

  /**
   * 360° Omnidirectional 2D Potential-Field Obstacle Avoidance (matches `applyOmniAvoidance()` in `payload_bus.h`):
   * Aggregates all 36 LD19 rays closer than `omniBrakeCm`, cancels the pilot stick component pushing into the obstacle,
   * and applies smooth repulsive Roll/Pitch tilt (up to ±16.5°) away from walls, gates, and poles from any angle!
   */
  private applyOmniAvoidanceRollPitch(
    cmdRollDeg: number,
    cmdPitchDeg: number,
  ): { rollDeg: number; pitchDeg: number } {
    if (!this.config.enableOmniLidar) {
      this.omniBraking = false;
      this.omniRepulseRollDeg = 0;
      this.omniRepulsePitchDeg = 0;
      return {
        rollDeg: clamp(cmdRollDeg, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG),
        pitchDeg: clamp(cmdPitchDeg, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG),
      };
    }

    const brakeCm = Math.max(30, this.config.omniBrakeCm || 85);
    const stepDeg = 360 / OMNI_LIDAR_RAY_COUNT;

    let sumRoll = 0;
    let sumPitch = 0;
    let sumWeight = 0;
    let maxProx = 0;

    for (let k = 0; k < OMNI_LIDAR_RAY_COUNT; k++) {
      const d = this.omniScanCm[k];
      if (d >= 12 && d < brakeCm) {
        const prox = clamp((brakeCm - d) / brakeCm, 0, 1);
        const w = prox * prox + 0.35 * prox;
        const rad = k * stepDeg * DEG2RAD;
        // 0° (Nose -Z) -> repel backward (+Pitch); 90° (Right +X) -> repel left (-Roll)
        sumPitch += w * Math.cos(rad);
        sumRoll += -w * Math.sin(rad);
        sumWeight += w;
        if (prox > maxProx) maxProx = prox;
      }
    }

    const vecLen = Math.hypot(sumRoll, sumPitch);
    if (sumWeight > 1e-4 && vecLen > 1e-5) {
      const uRoll = sumRoll / vecLen;
      const uPitch = sumPitch / vecLen;

      // Project body-frame horizontal velocity toward the obstacle (-uRoll, -uPitch) for closing-speed damping
      const qConj: [number, number, number, number] = [
        -this.quat[0],
        -this.quat[1],
        -this.quat[2],
        this.quat[3],
      ];
      const vBodyMmS = rotateVecByQuat(this.velMmS, qConj);
      const vRightCmS = vBodyMmS[0] * 0.1; // +X right matches +Roll
      const vBackCmS = vBodyMmS[2] * 0.1;  // +Z back matches +Pitch
      const closingCmS = Math.max(0, -(vRightCmS * uRoll + vBackCmS * uPitch));

      const magDeg = clamp(
        maxProx * 16.5 + Math.sqrt(maxProx) * 4.5 + closingCmS * 0.12,
        2.0,
        MAX_TILT_ANGLE_DEG,
      );
      const repRoll = uRoll * magDeg;
      const repPitch = uPitch * magDeg;

      // Cancel pilot stick component pushing directly toward the obstacle (along -uRoll, -uPitch)
      const intoObstacleDot = -(cmdRollDeg * uRoll + cmdPitchDeg * uPitch);
      let safeRoll = cmdRollDeg;
      let safePitch = cmdPitchDeg;
      if (intoObstacleDot > 0) {
        safeRoll += intoObstacleDot * uRoll;
        safePitch += intoObstacleDot * uPitch;
      }

      this.omniBraking = true;
      this.omniRepulseRollDeg = repRoll;
      this.omniRepulsePitchDeg = repPitch;

      return {
        rollDeg: clamp(safeRoll + repRoll, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG),
        pitchDeg: clamp(safePitch + repPitch, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG),
      };
    }

    this.omniBraking = false;
    this.omniRepulseRollDeg = 0;
    this.omniRepulsePitchDeg = 0;
    return {
      rollDeg: clamp(cmdRollDeg, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG),
      pitchDeg: clamp(cmdPitchDeg, -MAX_TILT_ANGLE_DEG, MAX_TILT_ANGLE_DEG),
    };
  }

  private updatePropulsionAndBattery(dt: number): void {
    const preset = this.getActiveBatterySpec();
    const motor = getMotorPreset(this.config.motorId);
    const effProp = resolveEffectivePropSpec(this.config.propId, this.config.customProp);
    const trim = clamp(this.config.thrustTrimScale ?? 1.0, 0.7, 1.4);
    const fullVolts = preset.fullVolts ?? 4.20;

    // 1. Motor spool dynamics driven by selected motor's spoolTauSec (11ms brushless .. 26ms 1020)
    const tauSec = Math.max(0.006, motor.spoolTauSec);
    const alphaSpool = 1 - Math.exp(-dt / tauSec);

    for (let i = 0; i < 4; i++) {
      const target = this.motorOutputs[i];
      this.motorSpool[i] += (target - this.motorSpool[i]) * alphaSpool;
      if (this.motorSpool[i] < 1e-4 && target === 0) {
        this.motorSpool[i] = 0;
      }
    }

    // 2. Open-circuit LiPo / LiHV voltage from State of Charge
    if (preset.isBenchSupply) {
      this.socPct = 100;
      this.vbatOpenVolts = 4.00;
    } else {
      const remainingMah = Math.max(
        0,
        preset.capacityMah * (this.config.initialSocPct / 100) - this.mahUsed,
      );
      this.socPct = clamp((remainingMah / preset.capacityMah) * 100, 0, 100);
      this.vbatOpenVolts = computeCellOpenCircuitVolts(this.socPct, fullVolts);
    }

    // 3. Exact algebraic Kirchhoff loop for loaded terminal voltage & current
    const iQuiescent = this.computeQuiescentAmps();
    const maxAmpsPerMotor = motor.maxAmpsEach * effProp.currentScale;
    let motorAmpsAt4V = 0;
    for (let i = 0; i < 4; i++) {
      const s = this.motorSpool[i];
      if (s > 0) {
        motorAmpsAt4V +=
          maxAmpsPerMotor * Math.pow(s, 1.05) * Math.max(0.2, this.config.motorHealth[i]);
      }
    }

    const rInt = preset.internalResOhm;
    const unClampedV =
      (this.vbatOpenVolts - rInt * iQuiescent) / (1 + (rInt * motorAmpsAt4V) / 4.0);
    this.vbatLoadedVolts = clamp(unClampedV, 2.50, 4.45);
    this.currentAmps = iQuiescent + motorAmpsAt4V * (this.vbatLoadedVolts / 4.0);

    if (!preset.isBenchSupply) {
      this.mahUsed += (this.currentAmps * 1000 * dt) / 3600;
    }

    const adcAlpha = 1 - Math.exp(-dt / 0.045);
    this.vbatFilteredVolts += (this.vbatLoadedVolts - this.vbatFilteredVolts) * adcAlpha;

    if (preset.isBenchSupply) {
      this.lowBatWarn = false;
      this.criticalBelowSec = 0;
    } else {
      if (!this.lowBatWarn && this.vbatFilteredVolts < VBAT_WARN_VOLTS) {
        this.lowBatWarn = true;
      } else if (this.lowBatWarn && this.vbatFilteredVolts > VBAT_WARN_CLEAR_VOLTS) {
        this.lowBatWarn = false;
      }

      if (this.vbatFilteredVolts < VBAT_CRITICAL_VOLTS) {
        this.criticalBelowSec += dt;
      } else {
        this.criticalBelowSec = 0;
      }
    }

    // 4. Per-motor thrust (grams) & RPM with motor/prop/trim/LiHV scaling + ground-effect boost
    const voltageThrustFactor = Math.pow(this.vbatLoadedVolts / VBAT_REF_THRUST_VOLTS, 1.65);
    const geWindowMm = Math.max(60, effProp.diameterMm * 1.55);
    const geRatio = this.altitudeAglMm < geWindowMm ? 1 - this.altitudeAglMm / geWindowMm : 0;
    const groundEffectMult = 1 + 0.12 * geRatio * geRatio;
    const perMotorNomMaxG = motor.maxThrustGramsAt4v2 * effProp.thrustScale * trim;
    const effMaxRpm = motor.maxRpm / Math.sqrt(effProp.diameterMm / 55);

    for (let i = 0; i < 4; i++) {
      const s = this.motorSpool[i];
      const health = clamp(this.config.motorHealth[i], 0, 1.2);
      if (s <= 0 || health <= 0) {
        this.motorThrustGrams[i] = 0;
        this.motorRpm[i] = 0;
      } else {
        const baseThrustG =
          perMotorNomMaxG * Math.pow(s, 0.80) * voltageThrustFactor * health;
        this.motorThrustGrams[i] = baseThrustG * groundEffectMult;
        this.motorRpm[i] = Math.round(
          effMaxRpm * Math.sqrt(clamp(baseThrustG / Math.max(5, perMotorNomMaxG), 0, 1.35)),
        );
      }
    }
  }

  private integrateRigidBody6Dof(
    dt: number,
    massKg: number,
    totalMassG: number,
    worldQuery: ArenaWorldQuery,
  ): void {
    const effProp = resolveEffectivePropSpec(this.config.propId, this.config.customProp);
    const wbMm = clamp(this.config.wheelbaseMm || REF_WHEELBASE_MM, 70, 180);
    const wbRatio = wbMm / REF_WHEELBASE_MM;

    // 1. Convert motor thrusts from grams-force to SI Newtons
    const f0 = this.motorThrustGrams[0] * 0.001 * GRAVITY_M_S2;
    const f1 = this.motorThrustGrams[1] * 0.001 * GRAVITY_M_S2;
    const f2 = this.motorThrustGrams[2] * 0.001 * GRAVITY_M_S2;
    const f3 = this.motorThrustGrams[3] * 0.001 * GRAVITY_M_S2;
    const totalThrustN = f0 + f1 + f2 + f3;

    const thrustWorldN = rotateVecByQuat([0, totalThrustN, 0], this.quat);

    // 2. Smooth multi-harmonic wind gusts + aerodynamic linear/quadratic drag (scaled by effProp.dragScale)
    const t = this.timeSec;
    const gustLvl = clamp(this.config.windGustLevel, 0, 2);
    const gustMmS: [number, number, number] =
      gustLvl > 0.001
        ? [
            gustLvl *
              1350 *
              (0.55 * Math.sin(t * 1.7 + 0.3) +
                0.30 * Math.sin(t * 4.1 + 1.9) +
                0.15 * Math.cos(t * 7.3)),
            gustLvl *
              380 *
              (0.60 * Math.sin(t * 2.3 + 1.1) + 0.40 * Math.cos(t * 5.3 + 0.7)),
            gustLvl *
              1350 *
              (0.55 * Math.cos(t * 1.3 + 2.2) +
                0.30 * Math.sin(t * 3.7 + 0.5) +
                0.15 * Math.sin(t * 6.7)),
          ]
        : [0, 0, 0];

    const relAirVelMS: [number, number, number] = [
      (this.velMmS[0] - (this.config.windWorldMmS[0] + gustMmS[0])) * 0.001,
      (this.velMmS[1] - (this.config.windWorldMmS[1] + gustMmS[1])) * 0.001,
      (this.velMmS[2] - (this.config.windWorldMmS[2] + gustMmS[2])) * 0.001,
    ];
    const relSpeedMS = Math.hypot(relAirVelMS[0], relAirVelMS[1], relAirVelMS[2]);
    const guardDragMult = (this.config.hasPropGuards ? 1.25 : 1.0) * effProp.dragScale;
    const kLin = 0.032 * guardDragMult;
    const kQuad = 0.0055 * guardDragMult;
    const dragCoeff = kLin + kQuad * relSpeedMS;

    const dragWorldN: [number, number, number] = [
      -dragCoeff * relAirVelMS[0],
      -dragCoeff * 1.35 * relAirVelMS[1],
      -dragCoeff * relAirVelMS[2],
    ];

    // 3. External finger-tap / disturbance impulse window
    let extForceN: [number, number, number] = [0, 0, 0];
    let extTorqueBodyNm: [number, number, number] = [0, 0, 0];
    if (this.impulseRemainingSec > 0) {
      extForceN = this.impulseForceWorldN;
      extTorqueBodyNm = this.impulseTorqueBodyNm;
      this.impulseRemainingSec = Math.max(0, this.impulseRemainingSec - dt);
    }

    // 4. Translational Semi-Implicit Euler Integration
    const fxN = thrustWorldN[0] + dragWorldN[0] + extForceN[0];
    const fyN = thrustWorldN[1] - massKg * GRAVITY_M_S2 + dragWorldN[1] + extForceN[1];
    const fzN = thrustWorldN[2] + dragWorldN[2] + extForceN[2];

    this.velMmS[0] += (fxN / massKg) * 1000 * dt;
    this.velMmS[1] += (fyN / massKg) * 1000 * dt;
    this.velMmS[2] += (fzN / massKg) * 1000 * dt;

    this.posMm[0] += this.velMmS[0] * dt;
    this.posMm[1] += this.velMmS[1] * dt;
    this.posMm[2] += this.velMmS[2] * dt;

    // 5. Rotational Torques & Inertia scaled by wheelbaseMm / 110 and (wheelbaseMm / 110)^2
    const armHalfSpanM = REF_ARM_HALF_SPAN_M * wbRatio;
    const bladeYawMult = effProp.blades === 4 ? 1.15 : effProp.blades === 3 ? 1.08 : 1.0;
    const pitchYawMult = 1 + 0.012 * (effProp.pitchDeg - 22);
    const yawCoeffM =
      YAW_TORQUE_COEFF_M * (effProp.diameterMm / 55) * bladeYawMult * pitchYawMult;
    const tauPitch = armHalfSpanM * (f0 + f1 - f2 - f3);
    const tauRollZ = armHalfSpanM * (-f0 + f1 - f2 + f3);
    const tauYawY = yawCoeffM * (f0 - f1 - f2 + f3);

    const airborneBlend = clamp(this.altitudeAglMm / 80, 0, 1);
    const gustBuffetX =
      airborneBlend * gustLvl * 0.00038 * Math.sin(t * 5.9 + 0.8);
    const gustBuffetZ =
      airborneBlend * gustLvl * 0.00038 * Math.cos(t * 6.4 + 1.7);

    const aeroRotDamp = 3.8e-5 * effProp.dragScale;
    const aeroRotQuad = 3.5e-6 * effProp.dragScale;
    const massScale = Math.max(0.45, totalMassG / REF_TOTAL_MASS_G);
    const wbInertiaScale = wbRatio * wbRatio;
    const Ixx = REF_IXX_KG_M2 * massScale * wbInertiaScale;
    const Iyy = REF_IYY_KG_M2 * massScale * wbInertiaScale;
    const Izz = REF_IZZ_KG_M2 * massScale * wbInertiaScale;

    const [wx, wy, wz] = this.omegaBodyRadS;
    const gyroCrossX = wy * (Izz * wz) - wz * (Iyy * wy);
    const gyroCrossY = wz * (Ixx * wx) - wx * (Izz * wz);
    const gyroCrossZ = wx * (Iyy * wy) - wy * (Ixx * wx);

    const dampX = (aeroRotDamp + aeroRotQuad * Math.abs(wx)) * wx;
    const dampY = (aeroRotDamp * 1.4 + aeroRotQuad * Math.abs(wy)) * wy;
    const dampZ = (aeroRotDamp + aeroRotQuad * Math.abs(wz)) * wz;

    const netTauX = tauPitch + gustBuffetX + extTorqueBodyNm[0] - dampX - gyroCrossX;
    const netTauY = tauYawY + extTorqueBodyNm[1] - dampY - gyroCrossY;
    const netTauZ = tauRollZ + gustBuffetZ + extTorqueBodyNm[2] - dampZ - gyroCrossZ;

    this.omegaBodyRadS[0] = clamp(wx + (netTauX / Ixx) * dt, -35, 35);
    this.omegaBodyRadS[1] = clamp(wy + (netTauY / Iyy) * dt, -35, 35);
    this.omegaBodyRadS[2] = clamp(wz + (netTauZ / Izz) * dt, -35, 35);

    const omegaMag = Math.hypot(
      this.omegaBodyRadS[0],
      this.omegaBodyRadS[1],
      this.omegaBodyRadS[2],
    );
    if (omegaMag > 1e-8) {
      const halfAngle = 0.5 * omegaMag * dt;
      const s = Math.sin(halfAngle) / omegaMag;
      const dq: [number, number, number, number] = [
        this.omegaBodyRadS[0] * s,
        this.omegaBodyRadS[1] * s,
        this.omegaBodyRadS[2] * s,
        Math.cos(halfAngle),
      ];
      this.quat = normalizeQuat(quatMultiply(this.quat, dq));
    }

    // 6. Horizontal Wall / Stand / Boundary Collisions (scales with wheelbase & prop diameter)
    const armHalfSpanMm = wbMm * 0.5 * Math.SQRT1_2;
    const collisionRadiusMm = Math.round(
      armHalfSpanMm + effProp.diameterMm * 0.5 + (this.config.hasPropGuards ? 5.6 : -4.4),
    );
    const hCol = worldQuery.resolveHorizontalCollisions(
      this.posMm,
      this.velMmS,
      collisionRadiusMm,
    );
    if (hCol.collided) {
      const crashImpactThresholdMmS = this.config.hasPropGuards ? 2700 : 1750;
      if (this.isArmed && hCol.impactSpeedMmS > crashImpactThresholdMmS) {
        this.disarm('wall_impact');
      } else {
        this.omegaBodyRadS[0] *= 0.75;
        this.omegaBodyRadS[2] *= 0.75;
      }
    }

    // Outdoor 20m×20m test field airspace ceiling (8.0m AGL)
    if (this.posMm[1] > 8000) {
      this.posMm[1] = 8000;
      if (this.velMmS[1] > 0) this.velMmS[1] = -this.velMmS[1] * 0.2;
    }

    // 7. Floor / Platform Contact, Friction & Skid Leveling
    const floorY = worldQuery.getFloorHeightMm(this.posMm[0], this.posMm[2]);
    this.groundHeightMm = floorY;

    if (this.posMm[1] <= floorY) {
      const impactDownSpeed = -this.velMmS[1];
      this.posMm[1] = floorY;

      if (this.isArmed && impactDownSpeed > 3200) {
        this.velMmS[1] = 0;
        this.disarm('hard_landing');
      } else if (this.velMmS[1] < 0) {
        this.velMmS[1] = 0;
      }

      if (fyN <= 0.05) {
        const padFriction = Math.exp(-dt * 14.0);
        this.velMmS[0] *= padFriction;
        this.velMmS[2] *= padFriction;
        if (Math.hypot(this.velMmS[0], this.velMmS[2]) < 1.5) {
          this.velMmS[0] = 0;
          this.velMmS[2] = 0;
        }

        const att = quatToAttitude(this.quat);
        if (att.upY > 0.5) {
          const settle = Math.exp(-dt * 18.0);
          this.omegaBodyRadS[0] *= settle;
          this.omegaBodyRadS[1] *= settle;
          this.omegaBodyRadS[2] *= settle;
          const newRoll = Math.abs(att.rollDeg) < 0.02 ? 0 : att.rollDeg * settle;
          const newPitch = Math.abs(att.pitchDeg) < 0.02 ? 0 : att.pitchDeg * settle;
          this.quat = eulerAttitudeToQuat(newRoll, newPitch, att.yawDeg);
        }
      }
    }

    this.altitudeAglMm = Math.max(0, this.posMm[1] - this.groundHeightMm);

    if (
      !Number.isFinite(this.posMm[0]) ||
      !Number.isFinite(this.posMm[1]) ||
      !Number.isFinite(this.posMm[2])
    ) {
      this.posMm = [0, 0, 0];
      this.velMmS = [0, 0, 0];
      this.quat = [0, 0, 0, 1];
      this.omegaBodyRadS = [0, 0, 0];
      this.disarm('numerical_reset');
    }
  }

  private startRollStepTracking(targetDeg: number): void {
    this.stepTrackingLive = true;
    this.stepStartSec = this.timeSec;
    this.stepInitialDeg = this.rollDeg;
    this.stepTargetDeg = targetDeg;
    this.stepPrevMeasDeg = this.rollDeg;
    this.stepT10Sec = null;
    this.stepT90Sec = null;
    this.stepEnterBandSec = null;

    this.stepMetrics = {
      active: true,
      targetDeg,
      peakDeg: this.rollDeg,
      overshootPct: 0,
      riseTimeMs: null,
      settlingTimeMs: null,
      steadyErrorDeg: Math.abs(targetDeg - this.rollDeg),
    };
  }

  private updateStepResponseMetrics(dt: number): void {
    if (!this.stepTrackingLive || !this.isArmed) return;

    if (Math.abs(this.targetRollDeg - this.stepTargetDeg) > 1.0) {
      this.stepTrackingLive = false;
      return;
    }

    const delta = this.stepTargetDeg - this.stepInitialDeg;
    const absDelta = Math.abs(delta);
    if (absDelta < 2.0) {
      this.stepTrackingLive = false;
      return;
    }

    const sign = Math.sign(delta);
    const prevProg = ((this.stepPrevMeasDeg - this.stepInitialDeg) * sign) / absDelta;
    const currProg = ((this.rollDeg - this.stepInitialDeg) * sign) / absDelta;
    const prevSec = this.timeSec - dt;

    if (this.stepT10Sec === null && currProg >= 0.10) {
      const frac =
        currProg > prevProg ? clamp((0.10 - prevProg) / (currProg - prevProg), 0, 1) : 1;
      this.stepT10Sec = prevSec + frac * dt;
    }
    if (this.stepT90Sec === null && this.stepT10Sec !== null && currProg >= 0.90) {
      const frac =
        currProg > prevProg ? clamp((0.90 - prevProg) / (currProg - prevProg), 0, 1) : 1;
      this.stepT90Sec = prevSec + frac * dt;
      this.stepMetrics.riseTimeMs = Math.max(
        1,
        Math.round((this.stepT90Sec - this.stepT10Sec) * 1000),
      );
    }

    const prevPeakProg =
      ((this.stepMetrics.peakDeg - this.stepInitialDeg) * sign) / absDelta;
    if (currProg > prevPeakProg) {
      this.stepMetrics.peakDeg = this.rollDeg;
      this.stepMetrics.overshootPct = Math.max(0, (currProg - 1.0) * 100);
    }

    const bandDeg = Math.max(0.40, 0.05 * absDelta);
    const absErr = Math.abs(this.stepTargetDeg - this.rollDeg);
    this.stepMetrics.steadyErrorDeg = absErr;

    if (absErr <= bandDeg) {
      if (this.stepEnterBandSec === null) {
        this.stepEnterBandSec = this.timeSec;
      } else if (this.timeSec - this.stepEnterBandSec >= 0.12) {
        this.stepMetrics.settlingTimeMs = Math.max(
          1,
          Math.round((this.stepEnterBandSec - this.stepStartSec) * 1000),
        );
      }
    } else {
      this.stepEnterBandSec = null;
      this.stepMetrics.settlingTimeMs = null;
    }

    this.stepPrevMeasDeg = this.rollDeg;
  }
}
