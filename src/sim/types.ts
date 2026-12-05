/**
 * MICRO-X110 6-DOF Software-in-the-Loop (SITL) Simulator & Parametric Component Workbench Contract
 *
 * World & Body Frame Convention (Three.js 1 unit = 1 mm, right-handed Y-up):
 * - World: +X = Right/East, +Y = Altitude Up (0 = main floor), -Z = Forward/North, +Z = Rear/South.
 * - Drone local body frame (matches DroneAssembly 1:1):
 *     local +X = Right wing
 *     local +Y = Top / Thrust up
 *     local -Z = Nose forward (VL53L0X & TF-Luna sit on nose)
 *     local +Z = USB-C rear
 * - Motors ([M1, M2, M3, M4]):
 *     M1 Front-Left  (-X, -Z, CW)
 *     M2 Front-Right (+X, -Z, CCW)
 *     M3 Rear-Left   (-X, +Z, CCW)
 *     M4 Rear-Right  (+X, +Z, CW)
 * - Attitude angles:
 *     rollDeg  (+ = right wing down)
 *     pitchDeg (+ = nose UP, - = nose DOWN / forward flight)
 *     yawDeg   (+ = CW viewed from above / nose right)
 */

export type BatteryPresetId =
  | 'lipo_550mah_30c'
  | 'cell_402030_250mah'
  | 'lipo_380mah_25c'
  | 'lihv_650mah_45c'
  | 'bench_4v0'
  | 'custom_pack';

export type MotorPresetId =
  | '716_coreless'
  | '8520_coreless'
  | '8520_race_kv'
  | '1020_coreless'
  | '1103_brushless';

export type PropPresetId =
  | '45mm_2blade'
  | '55mm_2blade'
  | '55mm_3blade'
  | '65mm_2blade';

export type FilamentPresetId =
  | 'hyper_pla'
  | 'lw_pla'
  | 'petg'
  | 'abs_asa'
  | 'pa_cf';

export type SimPayloadMode = 'none' | 'camera' | 'lidar' | 'deck' | 'omniLidar';

export type ScenarioId =
  | 'free_flight'
  | 'pid_step_10deg'
  | 'vl53l0x_terrain'
  | 'tfluna_wall_brake'
  | 'battery_shootout'
  | 'wind_and_faults'
  | 'omni_360_avoidance';

export type SimCameraMode = 'chase' | 'fpv' | 'tripod' | 'orbit';

export type SimChartMode = 'attitude' | 'battery' | 'sensors' | 'radar';

export interface CustomBatteryConfig {
  capacityMah: number;
  cRating: number;
  fullVolts: number;
}

export type CustomBatterySpec = CustomBatteryConfig;

export interface BatteryPresetSpec {
  id: BatteryPresetId;
  labelTh: string;
  descTh: string;
  capacityMah: number;
  massGrams: number;
  internalResOhm: number;
  maxContAmps: number;
  fullVolts?: number;
  costThb?: number;
  isBenchSupply?: boolean;
  isCustom?: boolean;
}

export interface MotorPresetSpec {
  id: MotorPresetId;
  labelTh: string;
  labelEn: string;
  descTh: string;
  massGramsEach: number;
  escDeltaGrams: number;
  maxThrustGramsAt4v2: number;
  maxAmpsEach: number;
  maxRpm: number;
  spoolTauSec: number;
  costThb: number;
  canDiaMm: number;
  canHeightMm: number;
  isBrushless?: boolean;
}

export interface PropPresetSpec {
  id: PropPresetId;
  labelTh: string;
  labelEn: string;
  descTh: string;
  diameterMm: number;
  blades: 2 | 3;
  massGramsEach: number;
  thrustMult: number;
  currentMult: number;
  dragMult: number;
  costThb: number;
}

export interface FilamentPresetSpec {
  id: FilamentPresetId;
  labelTh: string;
  labelEn: string;
  descTh: string;
  densityGcm3: number;
  massScale: number;
  colorHex: number;
  roughness: number;
  metalness: number;
  costThb?: number;
}

export interface DroneBuildSummary {
  totalMassGrams: number;
  maxThrustGrams: number;
  twrMax: number;
  hoverThrottlePct: number;
  estHoverFlightMin: number;
  propTipGapMm: number;
  guardInterference: boolean;
  propOverlap: boolean;
  estCostThb: number;
}

export interface PidAxisGains {
  kp: number;
  ki: number;
  kd: number;
}

export interface SimPidConfig {
  rollPitch: PidAxisGains;
  yaw: PidAxisGains;
  altKp: number;
  altKi: number;
  altKd: number;
}

export interface SimConfig {
  dryMassGrams: number;
  hasPropGuards: boolean;
  extraPayloadGrams: number;
  batteryId: BatteryPresetId;
  initialSocPct: number;
  pid: SimPidConfig;
  enableAirmode: boolean;
  enableVbatComp: boolean;
  enableVl53l0x: boolean;
  altTargetMm: number;
  enableTfLuna: boolean;
  obstacleBrakeCm: number;
  enableOmniLidar: boolean;
  omniBrakeCm: number;
  windWorldMmS: [number, number, number];
  windGustLevel: number;
  motorHealth: [number, number, number, number];
  imuFaultInjected: boolean;

  // Parametric Component Modification Workbench fields
  motorId: MotorPresetId;
  thrustTrimScale: number;
  propId: PropPresetId;
  wheelbaseMm: number;
  filamentId: FilamentPresetId;
  payloadMode: SimPayloadMode;
  fpvCameraTiltDeg: number;
  customBattery: CustomBatteryConfig;

  // Optional live Manifold CAD printed mass & guard clearance overrides (undefined = stock reference behavior)
  customPrintedCoreMassGrams?: number;
  customPrintedGuardsMassGrams?: number;
  customGuardInnerDiaMm?: number;
}

/**
 * Pilot stick commands:
 * - throttle: 0..1
 * - roll:     -1..1 (+1 = right wing down)
 * - pitch:    -1..1 (+1 = stick pushed forward -> nose-down forward flight targetPitchDeg = -22°)
 * - yaw:      -1..1 (+1 = CW viewed from above / nose right)
 */
export interface SimStickInputs {
  throttle: number;
  roll: number;
  pitch: number;
  yaw: number;
}

export interface StepResponseMetrics {
  active: boolean;
  targetDeg: number;
  peakDeg: number;
  overshootPct: number;
  riseTimeMs: number | null;
  settlingTimeMs: number | null;
  steadyErrorDeg: number;
}

export interface SimState {
  timeSec: number;
  isArmed: boolean;
  failsafeReason: string | null;
  lastArmRejectReason: string | null;
  positionMm: [number, number, number];
  velocityMmS: [number, number, number];
  quaternion: [number, number, number, number];
  rollDeg: number;
  pitchDeg: number;
  yawDeg: number;
  targetRollDeg: number;
  targetPitchDeg: number;
  yawRateDegS: number;
  altitudeAglMm: number;
  groundHeightMm: number;
  motorOutputs: [number, number, number, number];
  motorThrustGrams: [number, number, number, number];
  motorRpm: [number, number, number, number];
  totalMassGrams: number;
  twrMax: number;
  hoverThrottlePct: number;
  estHoverFlightMin: number;
  vbatOpenVolts: number;
  vbatLoadedVolts: number;
  currentAmps: number;
  mahUsed: number;
  socPct: number;
  lowBatWarn: boolean;
  vl53l0xRangeMm: number | null;
  vl53l0xValid: boolean;
  tfLunaDistCm: number | null;
  tfLunaBraking: boolean;
  tfLunaHitPointMm: [number, number, number] | null;
  /** LDROBOT LD19 / D300 360° 10 Hz scan (36 sectors @ 10°: 0°=Nose, 90°=Right, 180°=Rear, 270°=Left; 1200cm=clear) */
  omniScanCm: number[];
  omniMinDistCm: number | null;
  omniMinAngleDeg: number | null;
  omniRepulseRollDeg: number;
  omniRepulsePitchDeg: number;
  omniBraking: boolean;
  stepMetrics: StepResponseMetrics;
  loopHz: number;
}

export interface ArenaWorldQuery {
  getFloorHeightMm(xMm: number, zMm: number): number;
  raycastDownMm(
    originMm: [number, number, number],
    downDir: [number, number, number],
    maxMm: number,
  ): number | null;
  raycastForwardCm(
    originMm: [number, number, number],
    forwardDir: [number, number, number],
    maxCm: number,
  ): { distCm: number; hitPointMm: [number, number, number] } | null;
  resolveHorizontalCollisions(
    posMm: [number, number, number],
    velMmS: [number, number, number],
    radiusMm: number,
  ): { collided: boolean; impactSpeedMmS: number };
}
