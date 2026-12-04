import {
  createDefaultSimConfig,
  DEFAULT_PID_CONFIG,
  type DronePhysicsEngine,
} from './physicsEngine';
import type {
  BatteryPresetId,
  ScenarioId,
  SimCameraMode,
  SimChartMode,
  SimConfig,
  SimState,
  SimStickInputs,
} from './types';

// ============================================================================
// Experiment Scenario Specification & Catalog (6 Interactive Engineering Labs)
// ============================================================================

export interface ScenarioSpec {
  id: ScenarioId;
  titleTh: string;
  subtitleEn: string;
  badgeTh: string;
  descTh: string;
  learningGoalTh: string;
  comparisonNoteTh?: string;
  recommendedChart: SimChartMode;
  recommendedCamera: SimCameraMode;
  closeWallMode: boolean;
  autoArm: boolean;
  hasAutopilot: boolean;
  spawnPosMm: [number, number, number];
  spawnYawDeg: number;
  buildConfig: () => SimConfig;
}

export const SCENARIO_CATALOG: ScenarioSpec[] = [
  {
    id: 'free_flight',
    titleTh: '1. บินอิสระ Mode-2 (Free Flight Lab)',
    subtitleEn: 'Manual Mode-2 Stabilize & FPV Gate Park',
    badgeTh: 'ฝึกบินจริง',
    descTh:
      'ทดลองบินโดรน MICRO-X110 ในสนามกลางแจ้ง 20×20 ม. (เพดาน 8 ม.) ลอดห่วงนีออน 6 จุด ลงจอดลานสำรอง และสลับมุมกล้อง Chase / FPV ได้อิสระ',
    learningGoalTh:
      'เข้าใจการตอบสนองคันบังคับ Mode-2 (ซ้าย: คันเร่งค้าง + Yaw, ขวา: Roll + Pitch กดหน้า = ก้มหัวพุ่งไปข้างหน้าสูงสุด 22°)',
    comparisonNoteTh:
      'ลองเปิดสวิตช์ VL53L0X Altitude Hold หรือ TF-Luna LiDAR ด้านข้างเพื่อเปรียบเทียบการบินมือล้วนกับโหมดช่วยบินอัจฉริยะ',
    recommendedChart: 'attitude',
    recommendedCamera: 'chase',
    closeWallMode: false,
    autoArm: false,
    hasAutopilot: false,
    spawnPosMm: [0, 0, 0],
    spawnYawDeg: 0,
    buildConfig: () => ({
      ...createDefaultSimConfig(),
      batteryId: 'lipo_550mah_30c',
      initialSocPct: 95,
      enableVl53l0x: false,
      enableTfLuna: false,
    }),
  },
  {
    id: 'pid_step_10deg',
    titleTh: '2. จูน PID ด้วยสัญญาณขั้นบันได +10° (Step Response)',
    subtitleEn: 'Automated +10° Roll Step-Response & Overshoot Analyzer',
    badgeTh: 'จูนเนอร์ PID',
    descTh:
      'ระบบนำเครื่องขึ้นลอยนิ่งที่ความสูง 600 mm แล้วป้อนคำสั่งเอียง Roll +10° ซ้ำทุกๆ 2.8 วินาที พร้อมคำนวณค่า Overshoot %, Rise Time และ Settling Time สดบนกราฟ',
    learningGoalTh:
      'สังเกตผลของ Kp (ความไวการตั้งลำ), Kd (แรงหน่วงกันสะบัด) และ Ki (แก้เอียงค้าง): ลองดัน Kp=6 เพื่อดูอาการสั่นแกว่ง หรือลด Kd=0 เพื่อดู Overshoot พุ่งสูง!',
    comparisonNoteTh:
      'เมื่อได้กราฟที่ขึ้นไวและนิ่งสนิท (Overshoot ~5–12%, Settle < 350ms) สามารถคัดลอกโค้ด C++ ไปวางใน firmware/micro_x110_fc/pid.h ได้ทันที',
    recommendedChart: 'attitude',
    recommendedCamera: 'chase',
    closeWallMode: false,
    autoArm: true,
    hasAutopilot: true,
    spawnPosMm: [0, 0, 0],
    spawnYawDeg: 0,
    buildConfig: () => ({
      ...createDefaultSimConfig(),
      batteryId: 'lipo_550mah_30c',
      initialSocPct: 95,
      pid: {
        rollPitch: { ...DEFAULT_PID_CONFIG.rollPitch },
        yaw: { ...DEFAULT_PID_CONFIG.yaw },
        altKp: DEFAULT_PID_CONFIG.altKp,
        altKi: DEFAULT_PID_CONFIG.altKi,
        altKd: DEFAULT_PID_CONFIG.altKd,
      },
      enableVl53l0x: true,
      altTargetMm: 600,
    }),
  },
  {
    id: 'vl53l0x_terrain',
    titleTh: '3. เลเซอร์ไต่ระดับพื้นต่างระดับ (VL53L0X Terrain Hold)',
    subtitleEn: '30Hz ToF Downward Laser Step-Platform Climb',
    badgeTh: 'VL53L0X ToF',
    descTh:
      'เปิดเซนเซอร์เลเซอร์ชี้พื้น VL53L0X ล็อกความสูงเหนือพื้น (AGL = 500 mm) แล้วบินเดินหน้า (-Z) ข้ามแท่นทดสอบสูง +400 mm ที่ระยะ z = -1100 mm',
    learningGoalTh:
      'พิสูจน์การทำงานของ Altitude PID (30Hz + Tilt Cosine Compensation): เมื่อลำแสงเลเซอร์เจอแท่นยกระดับ โดรนจะเร่งไต่ขึ้นสู่ความสูง 900 mm โดยอัตโนมัติ!',
    comparisonNoteTh:
      'ลองปิดสวิตช์ VL53L0X กลางอากาศเพื่อเปรียบเทียบว่าหากไม่มีเลเซอร์วัดระยะพื้น โดรนจะบินระดับเดิมเกือบเฉี่ยวแท่น',
    recommendedChart: 'sensors',
    recommendedCamera: 'orbit',
    closeWallMode: false,
    autoArm: true,
    hasAutopilot: true,
    spawnPosMm: [0, 0, 0],
    spawnYawDeg: 0,
    buildConfig: () => ({
      ...createDefaultSimConfig(),
      batteryId: 'lipo_550mah_30c',
      initialSocPct: 95,
      enableVl53l0x: true,
      altTargetMm: 500,
      enableTfLuna: false,
    }),
  },
  {
    id: 'tfluna_wall_brake',
    titleTh: '4. ระบบเบรกกันชนกำแพงอัตโนมัติ (TF-Luna LiDAR Brake)',
    subtitleEn: 'Forward UART LiDAR < 65cm Auto Pitch-Back Repulsion',
    badgeTh: 'TF-Luna LiDAR',
    descTh:
      'เปิด Part 5B (TF-Luna LiDAR) ลอยตัวที่ความสูง 550 mm แล้วกดหัวพุ่งเข้าหากำแพงด้วยมุม Pitch -10° เพื่อทดสอบระบบเบรกเงยหัวอัตโนมัติก่อนชน!',
    learningGoalTh:
      'เข้าใจอัลกอริทึม Obstacle Repulsion ใน payload_bus.h: ทันทีที่ระยะ < 65 cm ระบบจะตัดคำสั่งพุ่งหน้าของนักบินและสั่งเชิดหัว (+Pitch) เพื่อหยุดนิ่งหน้ากำแพงอย่างนุ่มนวล',
    comparisonNoteTh:
      'ลองปิดสวิตช์ TF-Luna LiDAR ขณะกำลังพุ่งเข้าหากำแพงเพื่อดูผลเมื่อไม่มีระบบเบรกอัตโนมัติ (การ์ดกันใบพัดจะช่วยซับแรงกระแทกเบาๆ)',
    recommendedChart: 'sensors',
    recommendedCamera: 'chase',
    closeWallMode: true,
    autoArm: true,
    hasAutopilot: true,
    spawnPosMm: [0, 0, 0],
    spawnYawDeg: 0,
    buildConfig: () => ({
      ...createDefaultSimConfig(),
      batteryId: 'lipo_550mah_30c',
      initialSocPct: 95,
      enableVl53l0x: true,
      altTargetMm: 550,
      enableTfLuna: true,
      payloadMode: 'lidar',
      obstacleBrakeCm: 65,
    }),
  },
  {
    id: 'battery_shootout',
    titleTh: '5. พิสูจน์ไฟตกแบตจิ๋ว 402030 vs 550mAh 30C (Battery Shootout)',
    subtitleEn: '1S LiPo Internal Resistance Voltage-Sag & Cutoff Test',
    badgeTh: 'ทดสอบแบตตก',
    descTh:
      'จำลองการดันคันเร่ง 70% เพื่อทะยานขึ้นด้วยแบตเล็ก 402030 (250mAh 1C, R_int = 0.58Ω) เทียบกับแบตโดรน 550mAh 30C (R_int = 0.095Ω)',
    learningGoalTh:
      'เห็นภาพจริงว่าทำไมแบต 402030 ถึงใช้บินไม่ได้: ทันทีที่มอเตอร์ทั้ง 4 ดึงกระแส แรงดันขั้วแบตจะร่วงทะลุ 3.15V จนแรงยกหายและระบบตัดไฟฉุกเฉินใน 2 วินาที!',
    comparisonNoteTh:
      'คลิกสลับแบตเตอรี่เป็น "1S 550mAh 30C LiPo" แล้วกดรีเซ็ต (R) เพื่อดูคันเร่ง 70% เดียวกันพุ่งทะยานขึ้นฟ้าที่แรงดันนิ่ง ~3.8V!',
    recommendedChart: 'battery',
    recommendedCamera: 'chase',
    closeWallMode: false,
    autoArm: true,
    hasAutopilot: true,
    spawnPosMm: [0, 0, 0],
    spawnYawDeg: 0,
    buildConfig: () => ({
      ...createDefaultSimConfig(),
      batteryId: 'cell_402030_250mah',
      initialSocPct: 90,
      enableVl53l0x: false,
      enableTfLuna: false,
    }),
  },
  {
    id: 'wind_and_faults',
    titleTh: '6. ทดสอบต้านลมกรรโชก น้ำหนักเกิน & มอเตอร์ล้า (Wind & Faults)',
    subtitleEn: '2.6 m/s Gusty Crosswind, MTOW Overload & Fault Injection',
    badgeTh: 'ทดสอบวิกฤต',
    descTh:
      'เปิดพัดลมอุโมงค์ลมด้านข้าง 2.6 m/s (2600 mm/s) ผสมลมกรรโชก (Gust 0.55) ขณะลอยตัวรักษาระดับ เพื่อทดสอบความอึดของระบบควบคุมและความปลอดภัย',
    learningGoalTh:
      'ทดลองกดปุ่ม Poke กระแทกโดรน (G), เพิ่มน้ำหนักบรรทุกเกิน MTOW (>80g), ลดกำลังมอเตอร์ M1 เหลือ 70% หรือจำลองสาย I2C ของ MPU6050 หลุดกลางอากาศ!',
    comparisonNoteTh:
      'สังเกตว่าโดรนต้องเอียงสู้ลม ~12° ตลอดเวลา และเมื่อฉีด IMU Fault ระบบนิรภัยของ XIAO จะสั่งตัดมอเตอร์ทันทีภายใน 40ms',
    recommendedChart: 'attitude',
    recommendedCamera: 'chase',
    closeWallMode: false,
    autoArm: true,
    hasAutopilot: true,
    spawnPosMm: [0, 0, 0],
    spawnYawDeg: 0,
    buildConfig: () => ({
      ...createDefaultSimConfig(),
      batteryId: 'lipo_550mah_30c',
      initialSocPct: 95,
      enableVl53l0x: true,
      altTargetMm: 600,
      windWorldMmS: [2600, 0, 450],
      windGustLevel: 0.55,
    }),
  },
  {
    id: 'omni_360_avoidance',
    titleTh: '7. โล่กันชนรอบทิศทาง 360° (LD19 Omni LiDAR + 1103 Brushless)',
    subtitleEn: 'LDROBOT LD19 360° DToF Turret + 2D Potential-Field Repulsion & Polar Radar',
    badgeTh: '360° LD19 LiDAR',
    descTh:
      'ติดตั้ง Part 5D + LDROBOT LD19 360° (47g) คู่กับมอเตอร์บรัชเลส 1103 8000KV และแบต 650mAh LiHV (TWR ~2.05:1) บินเข้าทดสอบชนกำแพงด้านหน้าและเสาห่วง GATE ซ้าย-ขวาเพื่อดูโล่กันชน 360° ผลักลำหลบอัตโนมัติ!',
    learningGoalTh:
      'สังเกตลำแสงเลเซอร์สแกน 360° รอบตัวโดรนและจอเรดาร์ 2 มิติ (Polar Radar) ด้านขวา: เมื่อวัตถุเข้าใกล้กว่า 85 cm จากทิศใดก็ตาม ระบบจะคำนวณแรงผลัก 2 แกน (Roll+Pitch) สะท้อนออกทันที!',
    comparisonNoteTh:
      'หมายเหตุวิศวกรรม: โมดูล LD19 หนัก 47g เกินพิกัด MTOW ของมอเตอร์แปรงถ่าน 8520 สถานการณ์นี้จึงอัปเกรดเป็น 1103 Brushless ให้อัตโนมัติ (ลองสลับเป็น 8520 ในแท็บแต่งชิ้นส่วนเพื่อพิสูจน์ข้อจำกัด TWR ได้เลย)',
    recommendedChart: 'radar',
    recommendedCamera: 'chase',
    closeWallMode: true,
    autoArm: true,
    hasAutopilot: true,
    spawnPosMm: [0, 0, 0],
    spawnYawDeg: 0,
    buildConfig: () => ({
      ...createDefaultSimConfig(),
      motorId: '1103_brushless',
      propId: '55mm_2blade',
      batteryId: 'lihv_650mah_45c',
      initialSocPct: 95,
      hasPropGuards: false,
      payloadMode: 'omniLidar',
      enableOmniLidar: true,
      omniBrakeCm: 85,
      enableVl53l0x: true,
      altTargetMm: 650,
      enableTfLuna: false,
    }),
  },
];

export const SCENARIO_MAP: Record<ScenarioId, ScenarioSpec> = {
  free_flight: SCENARIO_CATALOG[0],
  pid_step_10deg: SCENARIO_CATALOG[1],
  vl53l0x_terrain: SCENARIO_CATALOG[2],
  tfluna_wall_brake: SCENARIO_CATALOG[3],
  battery_shootout: SCENARIO_CATALOG[4],
  wind_and_faults: SCENARIO_CATALOG[5],
  omni_360_avoidance: SCENARIO_CATALOG[6],
};

export function getScenarioSpec(id: ScenarioId): ScenarioSpec {
  return SCENARIO_MAP[id];
}

// ============================================================================
// ScenarioRunner — Auto-Setup & Optional Scripted Experiment Autopilot
// ============================================================================

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class ScenarioRunner {
  private activeScenarioId: ScenarioId = 'free_flight';
  private elapsedSec = 0;
  private autopilotYielded = false;
  private autoArmedOnce = false;
  private phaseLabelTh = 'พร้อมบินแบบ Manual';

  getScenarioId(): ScenarioId {
    return this.activeScenarioId;
  }

  getSpec(): ScenarioSpec {
    return SCENARIO_MAP[this.activeScenarioId];
  }

  getPhaseLabelTh(): string {
    return this.phaseLabelTh;
  }

  isAutopilotActive(): boolean {
    const spec = this.getSpec();
    return spec.hasAutopilot && !this.autopilotYielded;
  }

  hasYieldedToManual(): boolean {
    return this.autopilotYielded;
  }

  resumeAutopilot(): void {
    if (this.getSpec().hasAutopilot) {
      this.autopilotYielded = false;
    }
  }

  /**
   * Loads a scenario into `engine` (applies preset `SimConfig` and resets drone at spawn).
   * Pass `{ preserveHardware: true }` to keep the user's custom motor/prop/frame/filament selection!
   */
  loadScenario(
    id: ScenarioId,
    engine: DronePhysicsEngine,
    options?: { preserveHardware?: boolean },
  ): ScenarioSpec {
    const spec = SCENARIO_MAP[id];
    this.activeScenarioId = id;
    this.elapsedSec = 0;
    this.autopilotYielded = false;
    this.autoArmedOnce = false;
    this.phaseLabelTh = spec.hasAutopilot
      ? 'กำลังเริ่มต้นการทดลองอัตโนมัติ...'
      : 'โหมดบังคับด้วยตัวเอง (Manual Mode-2)';

    const prevCfg = engine.getConfig();
    const nextCfg = spec.buildConfig();
    if (options?.preserveHardware) {
      nextCfg.motorId = prevCfg.motorId;
      nextCfg.thrustTrimScale = prevCfg.thrustTrimScale;
      nextCfg.propId = prevCfg.propId;
      nextCfg.wheelbaseMm = prevCfg.wheelbaseMm;
      nextCfg.filamentId = prevCfg.filamentId;
      nextCfg.hasPropGuards = prevCfg.hasPropGuards;
      nextCfg.fpvCameraTiltDeg = prevCfg.fpvCameraTiltDeg;
      if (id !== 'battery_shootout') {
        nextCfg.batteryId = prevCfg.batteryId;
        nextCfg.customBattery = { ...prevCfg.customBattery };
      }
    }

    engine.setConfig(nextCfg);
    engine.reset(spec.spawnPosMm, spec.spawnYawDeg);
    return spec;
  }

  /**
   * Restarts the currently selected scenario without losing user-tuned PID gains if `keepPid` is true.
   */
  restartCurrent(engine: DronePhysicsEngine, keepUserConfig = false): ScenarioSpec {
    const spec = this.getSpec();
    this.elapsedSec = 0;
    this.autopilotYielded = false;
    this.autoArmedOnce = false;

    if (!keepUserConfig) {
      engine.setConfig(spec.buildConfig());
    }
    engine.reset(spec.spawnPosMm, spec.spawnYawDeg);
    return spec;
  }

  /**
   * 1-Click Battery Shootout comparison helper: toggles between `cell_402030_250mah`
   * and `lipo_550mah_30c` and restarts the shootout launch cleanly!
   */
  toggleBatteryShootoutPack(engine: DronePhysicsEngine): BatteryPresetId {
    const current = engine.getConfig().batteryId;
    const next: BatteryPresetId =
      current === 'cell_402030_250mah' ? 'lipo_550mah_30c' : 'cell_402030_250mah';
    engine.setBatteryPreset(next, next === 'cell_402030_250mah' ? 90 : 95);
    this.elapsedSec = 0;
    this.autopilotYielded = false;
    this.autoArmedOnce = false;
    engine.reset([0, 0, 0], 0);
    return next;
  }

  /**
   * Computes the effective stick inputs for this frame/substep:
   * - Yields immediately to `manualSticks` if `manualOverride` is true or user deflects sticks!
   * - Otherwise runs the scenario's deterministic experiment autopilot.
   */
  update(
    dt: number,
    engine: DronePhysicsEngine,
    manualSticks: SimStickInputs,
    manualOverride = false,
  ): SimStickInputs {
    const spec = this.getSpec();
    this.elapsedSec += Math.max(0, dt);

    if (!spec.hasAutopilot) {
      this.phaseLabelTh = engine.getState().isArmed
        ? 'กำลังบิน Manual Mode-2'
        : 'พร้อมบิน — กด ARM MOTORS หรือ Space';
      return manualSticks;
    }

    // Yield immediately to pilot if they move Roll/Pitch/Yaw sticks or trigger manual override
    const stickMoved =
      Math.abs(manualSticks.roll) > 0.08 ||
      Math.abs(manualSticks.pitch) > 0.08 ||
      Math.abs(manualSticks.yaw) > 0.08;
    if (manualOverride || (this.elapsedSec > 0.35 && stickMoved)) {
      this.autopilotYielded = true;
    }

    if (this.autopilotYielded) {
      this.phaseLabelTh = 'นักบินเข้าควบคุมเอง (Manual Override)';
      return manualSticks;
    }

    const state = engine.getState();

    // Auto-arm cleanly after brief settle on launch pad (passes throttle=0 interlock!)
    if (spec.autoArm && !this.autoArmedOnce && this.elapsedSec >= 0.10) {
      this.autoArmedOnce = true;
      engine.arm({ throttle: 0, roll: 0, pitch: 0, yaw: 0 });
      return { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
    }

    if (!state.isArmed) {
      if (state.failsafeReason) {
        this.phaseLabelTh = `ตัดมอเตอร์นิรภัย (${state.failsafeReason}) — กด Reset เพื่อเริ่มใหม่`;
      } else {
        this.phaseLabelTh = 'กำลังเตรียม Arm มอเตอร์บนแท่นปล่อย...';
      }
      return { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
    }

    switch (this.activeScenarioId) {
      case 'pid_step_10deg':
        return this.runPidStepAutopilot(state);
      case 'vl53l0x_terrain':
        return this.runVl53l0xTerrainAutopilot(state);
      case 'tfluna_wall_brake':
        return this.runTfLunaWallBrakeAutopilot(state);
      case 'battery_shootout':
        return this.runBatteryShootoutAutopilot(state, engine);
      case 'wind_and_faults':
        return this.runWindAndFaultsAutopilot(state, engine);
      case 'omni_360_avoidance':
        return this.runOmni360AvoidanceAutopilot(state);
      default:
        return manualSticks;
    }
  }

  // --------------------------------------------------------------------------
  // Individual Experiment Autopilots
  // --------------------------------------------------------------------------

  private computePilotAltitudeThrottle(state: SimState, targetYmm: number): number {
    const errY = targetYmm - state.positionMm[1];
    const velY = state.velocityMmS[1];
    const baseHover = clamp((state.hoverThrottlePct || 50) / 100, 0.20, 0.78);
    return clamp(baseHover + 0.00055 * errY - 0.00032 * velY, 0.18, 0.88);
  }

  private runPidStepAutopilot(state: SimState): SimStickInputs {
    const t = this.elapsedSec;
    const thr = this.computePilotAltitudeThrottle(state, 600);
    // Gentle Z station-keeping around z = 0
    const pitchHold = clamp(
      0.00035 * state.positionMm[2] + 0.00028 * state.velocityMmS[2],
      -0.25,
      0.25,
    );
    const yawHold = clamp(-0.015 * state.yawDeg, -0.25, 0.25);

    if (t < 2.1) {
      this.phaseLabelTh = 'ไต่ระดับสู่ความสูงคงที่ 600 mm...';
      const rollCenter = clamp(
        -0.00035 * state.positionMm[0] - 0.00028 * state.velocityMmS[0],
        -0.25,
        0.25,
      );
      return { throttle: thr, roll: rollCenter, pitch: pitchHold, yaw: yawHold };
    }

    // Repeatable 2.8s step cycle:
    //   0.00 .. 1.25s -> pure +10.0 deg Roll step (sticks.roll = 10 / 22)
    //   1.25 .. 2.30s -> smooth return toward x = 0 so drone stays centered over H-pad
    //   2.30 .. 2.80s -> pure 0.0 deg Roll settle before next +10 deg step!
    const cycleT = (t - 2.1) % 2.8;
    const stepNum = Math.floor((t - 2.1) / 2.8) + 1;

    if (cycleT < 1.25) {
      this.phaseLabelTh = `ป้อนสัญญาณขั้นบันได Roll +10° (รอบที่ #${stepNum})`;
      return {
        throttle: thr,
        roll: 10.0 / 22.0,
        pitch: pitchHold,
        yaw: yawHold,
      };
    }

    if (cycleT < 2.30) {
      this.phaseLabelTh = `ดึงลำกลับจุดศูนย์กลางแท่นปล่อย (รอบที่ #${stepNum})`;
      const rollRecenter = clamp(
        -0.00048 * state.positionMm[0] - 0.00032 * state.velocityMmS[0],
        -0.42,
        0.42,
      );
      return { throttle: thr, roll: rollRecenter, pitch: pitchHold, yaw: yawHold };
    }

    this.phaseLabelTh = 'รักษาระดับ Roll 0.0° ก่อนเริ่ม Step ถัดไป';
    return { throttle: thr, roll: 0, pitch: pitchHold, yaw: yawHold };
  }

  private runVl53l0xTerrainAutopilot(state: SimState): SimStickInputs {
    const t = this.elapsedSec;
    // Constant nominal hover stick throttle (0.525) — lets the real VL53L0X ToF PID
    // inside DronePhysicsEngine perform 100% of the 500mm AGL hold & +400mm step climb!
    const nominalHoverStick = clamp((state.hoverThrottlePct || 50) / 100, 0.22, 0.76);
    const rollCenter = clamp(
      -0.00042 * state.positionMm[0] - 0.00030 * state.velocityMmS[0],
      -0.30,
      0.30,
    );
    const yawHold = clamp(-0.015 * state.yawDeg, -0.25, 0.25);

    // 14.0s shuttle loop across the z = -1100mm (+400mm tall) Step Platform
    if (t < 2.2) {
      this.phaseLabelTh = 'VL53L0X ยกตัวล็อกความสูงเริ่มต้น 500 mm เหนือพื้น...';
      const pitchHold = clamp(
        0.00035 * state.positionMm[2] + 0.00028 * state.velocityMmS[2],
        -0.22,
        0.22,
      );
      return { throttle: nominalHoverStick, roll: rollCenter, pitch: pitchHold, yaw: yawHold };
    }

    const loopT = (t - 2.2) % 13.0;
    let targetZ = 0;
    if (loopT < 5.0) {
      // Smooth cruise from z = 0 -> z = -1800 across the +40cm platform (z = -650..-1550)
      const u = loopT / 5.0;
      targetZ = -1800 * (u * u * (3 - 2 * u));
      this.phaseLabelTh =
        state.groundHeightMm > 100
          ? 'กำลังบินเหนือแท่น +40cm — VL53L0X ไต่ขึ้นสู่ ~900 mm อัตโนมัติ!'
          : 'กำลังบินเดินหน้า (-Z) มุ่งหน้าสู่แท่นต่างระดับ +40cm...';
    } else if (loopT < 6.5) {
      targetZ = -1800;
      this.phaseLabelTh = 'ลอยตัวฝั่งเหนือแท่น (ลดระดับกลับสู่ 500 mm เหนือพื้นหลัก)';
    } else if (loopT < 11.5) {
      const u = (loopT - 6.5) / 5.0;
      targetZ = -1800 * (1 - u * u * (3 - 2 * u));
      this.phaseLabelTh =
        state.groundHeightMm > 100
          ? 'บินย้อนกลับข้ามแท่น +40cm — รักษาระยะห่างพื้น 500 mm!'
          : 'กำลังบินกลับสู่จุดปล่อยตัว H-Pad...';
    } else {
      targetZ = 0;
      this.phaseLabelTh = 'ลอยตัวนิ่งเหนือจุดปล่อย H-Pad (AGL 500 mm)';
    }

    // sticks.pitch > 0 pitches nose down toward -Z, so errZ < 0 (target more negative Z) => +pitch
    const errZ = targetZ - state.positionMm[2];
    const pitchCmd = clamp(-0.00048 * errZ + 0.00034 * state.velocityMmS[2], -0.26, 0.26);

    return {
      throttle: nominalHoverStick,
      roll: rollCenter,
      pitch: pitchCmd,
      yaw: yawHold,
    };
  }

  private runTfLunaWallBrakeAutopilot(state: SimState): SimStickInputs {
    const t = this.elapsedSec;
    const thr = this.computePilotAltitudeThrottle(state, 550);
    const rollCenter = clamp(
      -0.00042 * state.positionMm[0] - 0.00030 * state.velocityMmS[0],
      -0.30,
      0.30,
    );
    const yawHold = clamp(-0.018 * state.yawDeg, -0.25, 0.25);

    if (t < 2.0) {
      this.phaseLabelTh = 'ไต่ระดับสู่ความสูง 550 mm หันหน้าเข้าหากำแพงทดสอบ...';
      const pitchHold = clamp(
        0.00035 * state.positionMm[2] + 0.00028 * state.velocityMmS[2],
        -0.25,
        0.25,
      );
      return { throttle: thr, roll: rollCenter, pitch: pitchHold, yaw: yawHold };
    }

    // 8.5s cycle:
    //   0.0 .. 4.5s -> Pilot pushes constant -10 deg forward pitch (+10/22 stick) into wall!
    //                  TF-Luna automatically overrides & pitches nose UP to halt < 65 cm!
    //   4.5 .. 7.2s -> Retreats back to z = 0 for another demonstration run
    //   7.2 .. 8.5s -> Settle at z = 0
    const cycleT = (t - 2.0) % 8.5;
    if (cycleT < 4.5) {
      this.phaseLabelTh = state.tfLunaBraking
        ? `⚠ TF-Luna ตรวจพบกำแพง (${Math.round(state.tfLunaDistCm ?? 0)} cm < 65 cm) — เบรกเชิดหัวอัตโนมัติ!`
        : 'นักบินดันคันโยกหน้าค้าง Pitch -10° พุ่งเข้าหากำแพง...';
      return {
        throttle: thr,
        roll: rollCenter,
        pitch: 10.0 / 22.0, // Commands -10 deg nose-down forward flight!
        yaw: yawHold,
      };
    }

    this.phaseLabelTh = 'ถอยกลับสู่ระยะตั้งต้นเพื่อทดสอบการเบรกรอบถัดไป...';
    const errZ = 0 - state.positionMm[2];
    const pitchRetreat = clamp(-0.00050 * errZ + 0.00035 * state.velocityMmS[2], -0.32, 0.20);
    return {
      throttle: thr,
      roll: rollCenter,
      pitch: pitchRetreat,
      yaw: yawHold,
    };
  }

  private runBatteryShootoutAutopilot(
    state: SimState,
    engine: DronePhysicsEngine,
  ): SimStickInputs {
    const t = this.elapsedSec;
    const batId = engine.getConfig().batteryId;
    const rollCenter = clamp(
      -0.00040 * state.positionMm[0] - 0.00028 * state.velocityMmS[0],
      -0.25,
      0.25,
    );
    const pitchCenter = clamp(
      0.00040 * state.positionMm[2] + 0.00028 * state.velocityMmS[2],
      -0.25,
      0.25,
    );

    if (t < 0.75) {
      this.phaseLabelTh = 'เดินเบามอเตอร์ (Idle 6%) — สังเกตแรงดันเริ่มต้นก่อนโหลด...';
      return { throttle: 0.04, roll: 0, pitch: 0, yaw: 0 };
    }

    if (batId === 'cell_402030_250mah') {
      this.phaseLabelTh =
        state.vbatLoadedVolts < 3.15
          ? `ไฟตกวิกฤต ${state.vbatLoadedVolts.toFixed(2)}V (< 3.15V)! แรงยกหาย — กำลังนับเวลาตัดไฟ 2.0s...`
          : 'ดันคันเร่ง 70% บนแบตจิ๋ว 402030 — ดูกราฟแรงดันตกวูบ!';
      return { throttle: 0.70, roll: rollCenter, pitch: pitchCenter, yaw: 0 };
    }

    // With 550mAh / 380mAh / Bench: launch briskly at 70% throttle up to ~950mm, then hold steady hover!
    if (t < 2.2 && state.positionMm[1] < 900) {
      this.phaseLabelTh = `ดันคันเร่ง 70% ทะยานขึ้นฟ้า! แรงดันนิ่ง ${state.vbatLoadedVolts.toFixed(2)}V`;
      return { throttle: 0.70, roll: rollCenter, pitch: pitchCenter, yaw: 0 };
    }

    this.phaseLabelTh = `ลอยตัวมั่นคงที่ 950 mm • แรงดันแบตแข็งแรง ${state.vbatLoadedVolts.toFixed(2)}V`;
    const thr = this.computePilotAltitudeThrottle(state, 950);
    return { throttle: thr, roll: rollCenter, pitch: pitchCenter, yaw: 0 };
  }

  private runWindAndFaultsAutopilot(
    state: SimState,
    engine: DronePhysicsEngine,
  ): SimStickInputs {
    const cfg = engine.getConfig();
    const thr = this.computePilotAltitudeThrottle(state, cfg.altTargetMm || 600);

    // Position-hold outer pilot loop leaning into the 2.6 m/s crosswind + gusts around (0, 600, 0)
    const rollHold = clamp(
      -0.00058 * state.positionMm[0] - 0.00036 * state.velocityMmS[0],
      -0.78,
      0.78,
    );
    const pitchHold = clamp(
      0.00058 * state.positionMm[2] + 0.00036 * state.velocityMmS[2],
      -0.78,
      0.78,
    );
    const yawHold = clamp(-0.018 * state.yawDeg, -0.35, 0.35);

    const windSpeedMS = Math.hypot(cfg.windWorldMmS[0], cfg.windWorldMmS[2]) * 0.001;
    this.phaseLabelTh = `ลอยตัวสู้ลม ${windSpeedMS.toFixed(1)} m/s (เอียงสู้ลม ${Math.abs(state.rollDeg).toFixed(1)}°) — ลองกด G เพื่อผลักโดรน!`;

    return {
      throttle: thr,
      roll: rollHold,
      pitch: pitchHold,
      yaw: yawHold,
    };
  }

  private runOmni360AvoidanceAutopilot(state: SimState): SimStickInputs {
    const t = this.elapsedSec;
    const thr = this.computePilotAltitudeThrottle(state, 650);
    const yawHold = clamp(-0.018 * state.yawDeg, -0.25, 0.25);

    if (t < 2.0) {
      this.phaseLabelTh = 'LD19 360° หมุนสแกน 10Hz — กำลังยกตัว 1103 Brushless สู่ 650 mm...';
      const rollCenter = clamp(-0.0004 * state.positionMm[0] - 0.00028 * state.velocityMmS[0], -0.25, 0.25);
      const pitchCenter = clamp(0.0004 * state.positionMm[2] + 0.00028 * state.velocityMmS[2], -0.25, 0.25);
      return { throttle: thr, roll: rollCenter, pitch: pitchCenter, yaw: yawHold };
    }

    // 14.0s multi-directional 360° obstacle probe cycle around Wall (z=-1150) & Altitude Tower (-680,-560):
    //   0.0 .. 4.0s -> Probe FORWARD toward Wall (-Z) => Front sector (<85cm) repels +Pitch cleanly!
    //   4.0 .. 7.8s -> Probe LEFT toward Altitude Tower (-680, -560) & GATE 01 => Left sector repels +Roll!
    //   7.8 .. 11.4s -> Cruise RIGHT past wall edge & back toward open east side
    //  11.4 .. 14.0s -> Return smoothly over H-Pad (0, 0)
    const cycleT = (t - 2.0) % 14.0;
    const minStr =
      state.omniMinDistCm !== null && state.omniMinAngleDeg !== null
        ? `${Math.round(state.omniMinDistCm)} cm @ ${Math.round(state.omniMinAngleDeg)}°`
        : 'โล่ง';

    if (cycleT < 4.0) {
      const rollCenter = clamp(-0.00045 * state.positionMm[0] - 0.0003 * state.velocityMmS[0], -0.28, 0.28);
      this.phaseLabelTh = state.omniBraking
        ? `◎ 360° โล่กันชนทำงาน! ใกล้สุด ${minStr} — ผลักเบรกอัตโนมัติ!`
        : `ทดสอบพุ่งหน้าเข้าหากำแพง (ใกล้สุด ${minStr})...`;
      return { throttle: thr, roll: rollCenter, pitch: 8.5 / 22.0, yaw: yawHold };
    }

    if (cycleT < 7.8) {
      const errZ = -560 - state.positionMm[2];
      const pitchHold = clamp(-0.00045 * errZ + 0.00032 * state.velocityMmS[2], -0.28, 0.28);
      this.phaseLabelTh = state.omniBraking
        ? `◎ 360° ตรวจจับเสาด้านซ้าย (${minStr}) — ผลัก Roll ขวาอัตโนมัติ!`
        : `ทดสอบสไลด์ซ้ายเข้าหาเสาหอคอย / GATE 01 (ใกล้สุด ${minStr})...`;
      return { throttle: thr, roll: -8.5 / 22.0, pitch: pitchHold, yaw: yawHold };
    }

    if (cycleT < 11.4) {
      const errZ = -400 - state.positionMm[2];
      const pitchHold = clamp(-0.00045 * errZ + 0.00032 * state.velocityMmS[2], -0.28, 0.28);
      this.phaseLabelTh = state.omniBraking
        ? `◎ 360° ตรวจจับสิ่งกีดขวางรอบตัว (${minStr}) — ผลักหลบอัตโนมัติ!`
        : `ทดสอบสไลด์ขวาสำรวจรอบสนาม (ใกล้สุด ${minStr})...`;
      return { throttle: thr, roll: 7.5 / 22.0, pitch: pitchHold, yaw: yawHold };
    }

    this.phaseLabelTh = `บินกลับจุดศูนย์กลาง H-Pad เพื่อเริ่มรอบสแกน 360° ใหม่ (${minStr})`;
    const rollHome = clamp(-0.0005 * state.positionMm[0] - 0.00034 * state.velocityMmS[0], -0.36, 0.36);
    const pitchHome = clamp(0.0005 * state.positionMm[2] + 0.00034 * state.velocityMmS[2], -0.36, 0.36);
    return { throttle: thr, roll: rollHome, pitch: pitchHome, yaw: yawHold };
  }
}
