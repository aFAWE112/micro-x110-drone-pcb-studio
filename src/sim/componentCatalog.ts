import type {
  BatteryPresetId,
  BatteryPresetSpec,
  CustomBatteryConfig,
  CustomPropSpec,
  EffectivePropSpec,
  FilamentPresetId,
  FilamentPresetSpec,
  MotorPresetId,
  MotorPresetSpec,
  PropBladeCount,
  PropPresetId,
  PropPresetSpec,
  PropProfile,
} from './types.ts';

// ============================================================================
// Parametric Component Modification Workbench Catalogs
// ============================================================================

export const MOTOR_CATALOG: Record<MotorPresetId, MotorPresetSpec> = {
  '716_coreless': {
    id: '716_coreless',
    labelTh: '716 Coreless Brushed (7×16mm • สายเบาประหยัดไฟ)',
    labelEn: '7×16mm Brushed Light',
    descTh: 'มอเตอร์แปรงถ่านขนาดจิ๋ว 2.9g/ตัว กินกระแสต่ำ บินนุ่มนานขึ้น แต่แบก Payload หนักไม่ได้',
    massGramsEach: 2.9,
    escDeltaGrams: 0.0,
    maxThrustGramsAt4v2: 21.0,
    maxAmpsEach: 0.95,
    maxRpm: 39000,
    spoolTauSec: 0.019,
    costThb: 95,
    canDiaMm: 7.0,
    canHeightMm: 16.0,
  },
  '8520_coreless': {
    id: '8520_coreless',
    labelTh: '8520 Coreless Stock (8.5×20mm • มาตรฐานแนะนำ)',
    labelEn: '8.5×20mm Stock Brushed',
    descTh: 'มอเตอร์มาตรฐานของ MICRO-X110 แรงยก 31g/ตัว (รวม 124g) สมดุลทั้งราคา น้ำหนัก และ TWR 1.92:1',
    massGramsEach: 5.0,
    escDeltaGrams: 0.0,
    maxThrustGramsAt4v2: 31.0,
    maxAmpsEach: 1.45,
    maxRpm: 36000,
    spoolTauSec: 0.022,
    costThb: 120,
    canDiaMm: 8.5,
    canHeightMm: 20.0,
  },
  '8520_race_kv': {
    id: '8520_race_kv',
    labelTh: '8520 High-KV Race (8.5×20mm • รอบจัดสายซิ่ง)',
    labelEn: '8.5×20mm High-KV Race',
    descTh: 'พันขดลวด KV สูงขึ้น ดันแรงยกแตะ 36.5g/ตัว (รวม 146g) ตอบสนองไว 17ms แต่ดึงกระแสแบตหนักขึ้น',
    massGramsEach: 5.1,
    escDeltaGrams: 0.0,
    maxThrustGramsAt4v2: 36.5,
    maxAmpsEach: 1.95,
    maxRpm: 42000,
    spoolTauSec: 0.017,
    costThb: 165,
    canDiaMm: 8.5,
    canHeightMm: 20.0,
  },
  '1020_coreless': {
    id: '1020_coreless',
    labelTh: '1020 Heavy-Lift Brushed (10×20mm • แบกของหนัก)',
    labelEn: '10×20mm Heavy-Lift Brushed',
    descTh: 'มอเตอร์แปรงถ่านขนาดใหญ่ แรงบิดสูง 46g/ตัว (รวม 184g) แบก TF-Luna + กล้องสบาย แต่ตัวมอเตอร์หนัก 7.4g',
    massGramsEach: 7.4,
    escDeltaGrams: 0.0,
    maxThrustGramsAt4v2: 46.0,
    maxAmpsEach: 2.45,
    maxRpm: 33500,
    spoolTauSec: 0.026,
    costThb: 210,
    canDiaMm: 10.0,
    canHeightMm: 20.0,
  },
  '1103_brushless': {
    id: '1103_brushless',
    labelTh: '1103 8000KV Brushless 3 สาย + 4-in-1 ESC (ไร้แปรงถ่าน)',
    labelEn: '1103 8000KV 3-Phase Brushless + 4-in-1 ESC',
    descTh: 'มอเตอร์ไร้แปรงถ่าน 3 เฟส (3 สาย U/V/W ต่อตัว • ไม่ใช้ MOSFET SI2302/1N5819) คู่ 4-in-1 ESC 12A BLHeli_S/Bluejay แรงยกพุ่ง 54g/ตัว (รวม 216g) ตอบสนองเฉียบคม 11ms',
    massGramsEach: 4.3,
    escDeltaGrams: 3.5,
    maxThrustGramsAt4v2: 54.0,
    maxAmpsEach: 2.65,
    maxRpm: 46000,
    spoolTauSec: 0.011,
    costThb: 580,
    canDiaMm: 14.0,
    canHeightMm: 11.5,
    isBrushless: true,
  },
};

export const MOTOR_PRESET_LIST: MotorPresetSpec[] = [
  MOTOR_CATALOG['716_coreless'],
  MOTOR_CATALOG['8520_coreless'],
  MOTOR_CATALOG['8520_race_kv'],
  MOTOR_CATALOG['1020_coreless'],
  MOTOR_CATALOG['1103_brushless'],
];

export const DEFAULT_CUSTOM_PROP: CustomPropSpec = {
  profile: 'standard',
  blades: 2,
  diameterMm: 55,
  pitchDeg: 22,
  chordScale: 1.0,
  hubBoreMm: 1.0,
};

export const PROP_CATALOG: Record<PropPresetId, PropPresetSpec> = {
  '45mm_2blade': {
    id: '45mm_2blade',
    labelTh: '45mm 2-Blade (ใบสั้นคล่องตัว • ประหยัดไฟ)',
    labelEn: '45mm Bi-Blade',
    descTh: 'ใบพัด 2 แฉกขนาด 45 มม. ลดโมเมนต์ความเฉื่อย กินกระแสน้อยลง 20% แต่แรงยกลดลงเหลือ 84%',
    diameterMm: 45,
    blades: 2,
    profile: 'standard',
    noiseDeltaDbA: 0.3,
    massGramsEach: 0.28,
    thrustMult: 0.84,
    currentMult: 0.80,
    dragMult: 0.88,
    costThb: 35,
  },
  '55mm_2blade': {
    id: '55mm_2blade',
    labelTh: '55mm 2-Blade Stock (มาตรฐาน • สมดุลที่สุด)',
    labelEn: '55mm Bi-Blade Stock',
    descTh: 'ใบพัดมาตรฐานของ MICRO-X110 ขนาด 55 มม. พอดีการ์ดกันใบพัด 360° (ระยะห่างปลายใบ 2.0 มม.)',
    diameterMm: 55,
    blades: 2,
    profile: 'standard',
    noiseDeltaDbA: 0.0,
    massGramsEach: 0.40,
    thrustMult: 1.00,
    currentMult: 1.00,
    dragMult: 1.00,
    costThb: 45,
  },
  '55mm_2blade_lownoise': {
    id: '55mm_2blade_lownoise',
    labelTh: '55mm 2-Blade Low-Noise 🔇 (ปลายโค้ง Scimitar • เสียงเบา -5.2 dBA)',
    labelEn: '55mm Bi-Blade Stealth Low-Noise',
    descTh: 'ใบพัด 2 แฉกปลายโค้ง Scimitar + ขอบหยักลดลมวน เสียงเบากว่าปกติ -5.2 dBA และประหยัดไฟ ~6% พอดีการ์ดเดิม 55 มม.',
    diameterMm: 55,
    blades: 2,
    profile: 'low_noise',
    noiseDeltaDbA: -5.2,
    massGramsEach: 0.42,
    thrustMult: 0.97,
    currentMult: 0.94,
    dragMult: 0.96,
    costThb: 60,
  },
  '55mm_3blade': {
    id: '55mm_3blade',
    labelTh: '55mm 3-Blade Grip (ใบ 3 แฉก • เกาะโค้งหนึบ)',
    labelEn: '55mm Tri-Blade Grip',
    descTh: 'ใบพัด 3 แฉกขนาด 55 มม. เพิ่มแรงยก +9% และเข้าโค้งเกาะอากาศดีขึ้น ใส่การ์ดเดิมได้แต่กินไฟเพิ่ม +15%',
    diameterMm: 55,
    blades: 3,
    profile: 'standard',
    noiseDeltaDbA: 0.6,
    massGramsEach: 0.55,
    thrustMult: 1.09,
    currentMult: 1.15,
    dragMult: 1.08,
    costThb: 65,
  },
  '55mm_3blade_lownoise': {
    id: '55mm_3blade_lownoise',
    labelTh: '55mm 3-Blade Low-Noise 🔇 (3 แฉกเสียงเบา -4.6 dBA • ลอยนิ่งหนึบ)',
    labelEn: '55mm Tri-Blade Stealth Low-Noise',
    descTh: 'ใบพัด 3 แฉกปลายโค้ง Scimitar เสียงเบาลง -4.6 dBA แรงยกลอยตัวสมูท +6% กินไฟต่ำกว่าใบ 3 แฉกมาตรฐาน เหมาะบินในอาคาร',
    diameterMm: 55,
    blades: 3,
    profile: 'low_noise',
    noiseDeltaDbA: -4.6,
    massGramsEach: 0.57,
    thrustMult: 1.06,
    currentMult: 1.06,
    dragMult: 1.04,
    costThb: 80,
  },
  '65mm_2blade': {
    id: '65mm_2blade',
    labelTh: '65mm 2-Blade Long-Range (ใบใหญ่แรงยกสูง • ต้องถอดการ์ด!)',
    labelEn: '65mm Long-Range Bi-Blade',
    descTh: 'ใบพัดใหญ่ 65 มม. รีดแรงยกเพิ่ม +18% สำหรับเฟรมขยายหรือถอดการ์ด (ชนการ์ด 55 มม. หากไม่ถอดออก!)',
    diameterMm: 65,
    blades: 2,
    profile: 'standard',
    noiseDeltaDbA: -0.3,
    massGramsEach: 0.58,
    thrustMult: 1.18,
    currentMult: 1.14,
    dragMult: 1.12,
    costThb: 55,
  },
  '65mm_2blade_lownoise': {
    id: '65mm_2blade_lownoise',
    labelTh: '65mm 2-Blade Long-Range Low-Noise 🔇 (ใบใหญ่บินอึด • เสียงเบา -5.5 dBA)',
    labelEn: '65mm Long-Range Stealth Low-Noise',
    descTh: 'ใบพัดใหญ่ 65 มม. ทรง Scimitar ประสิทธิภาพสูงสุด กินกระแสน้อยลง 9% แรงยก +15% เสียงเงียบ -5.5 dBA (ต้องขยาย/ถอดการ์ด)',
    diameterMm: 65,
    blades: 2,
    profile: 'low_noise',
    noiseDeltaDbA: -5.5,
    massGramsEach: 0.60,
    thrustMult: 1.15,
    currentMult: 0.91,
    dragMult: 1.07,
    costThb: 70,
  },
};

export const PROP_PRESETS: Record<PropPresetId, PropPresetSpec> = PROP_CATALOG;

export const PROP_PRESET_LIST: PropPresetSpec[] = [
  PROP_CATALOG['45mm_2blade'],
  PROP_CATALOG['55mm_2blade'],
  PROP_CATALOG['55mm_2blade_lownoise'],
  PROP_CATALOG['55mm_3blade'],
  PROP_CATALOG['55mm_3blade_lownoise'],
  PROP_CATALOG['65mm_2blade'],
  PROP_CATALOG['65mm_2blade_lownoise'],
];

export const FILAMENT_CATALOG: Record<FilamentPresetId, FilamentPresetSpec> = {
  hyper_pla: {
    id: 'hyper_pla',
    labelTh: 'Hyper PLA (1.24 g/cm³ • แข็งพิมพ์ง่าย มาตรฐาน)',
    labelEn: 'Hyper PLA',
    descTh: 'เส้นพลาสติกมาตรฐานความแข็งตึงสูง พิมพ์หัวฉีด 0.2mm คมกริบแบบไร้ Support น้ำหนักโครงอ้างอิง 100%',
    densityGcm3: 1.24,
    massScale: 1.00,
    colorHex: 0x06b6d4,
    roughness: 0.34,
    metalness: 0.06,
    costThb: 30,
  },
  lw_pla: {
    id: 'lw_pla',
    labelTh: 'LW-PLA Foaming (0.68 g/cm³ • โฟมเบาพิเศษ -45%)',
    labelEn: 'LW-PLA Foaming',
    descTh: 'เส้นพลาสติกขยายตัวแบบโฟมสำหรับอากาศยาน ลดน้ำหนักชิ้นงานพิมพ์ลงถึง 45% เพิ่มเวลาบินและ TWR ทันที',
    densityGcm3: 0.68,
    massScale: 0.55,
    colorHex: 0xf1f5f9,
    roughness: 0.72,
    metalness: 0.02,
    costThb: 55,
  },
  petg: {
    id: 'petg',
    labelTh: 'PETG Tough (1.27 g/cm³ • เหนียวทนแรงกระแทก)',
    labelEn: 'PETG Tough',
    descTh: 'เหนียวให้ตัวได้ดีกว่า PLA ทนแดดและความร้อนมอเตอร์ได้ดีเยี่ยม น้ำหนักเพิ่มขึ้นเล็กน้อย +2.4%',
    densityGcm3: 1.27,
    massScale: 1.024,
    colorHex: 0x3b82f6,
    roughness: 0.22,
    metalness: 0.08,
    costThb: 32,
  },
  abs_asa: {
    id: 'abs_asa',
    labelTh: 'ABS / ASA Light (1.04 g/cm³ • เบาและทนความร้อนสูง)',
    labelEn: 'ABS / ASA Light',
    descTh: 'ความหนาแน่นต่ำกว่า PLA ช่วยลดน้ำหนักโครงสร้างลง ~16% พร้อมทนความร้อนเบ้ามอเตอร์ 8520 สบาย',
    densityGcm3: 1.04,
    massScale: 0.839,
    colorHex: 0xf59e0b,
    roughness: 0.44,
    metalness: 0.04,
    costThb: 38,
  },
  pa_cf: {
    id: 'pa_cf',
    labelTh: 'PA-CF Carbon Nylon (1.15 g/cm³ • ไนลอนผสมคาร์บอนไฟเบอร์)',
    labelEn: 'PA-CF Carbon Nylon',
    descTh: 'เกรดวิศวกรรมผสมเส้นใยคาร์บอน แข็งแกร่งซับแรงสั่นสะเทือนเข้า MPU6050 ได้ดีที่สุด เบากว่า PLA ~7.3%',
    densityGcm3: 1.15,
    massScale: 0.927,
    colorHex: 0x334155,
    roughness: 0.52,
    metalness: 0.18,
    costThb: 85,
  },
};

export const FILAMENT_PRESET_LIST: FilamentPresetSpec[] = [
  FILAMENT_CATALOG.hyper_pla,
  FILAMENT_CATALOG.lw_pla,
  FILAMENT_CATALOG.petg,
  FILAMENT_CATALOG.abs_asa,
  FILAMENT_CATALOG.pa_cf,
];

/**
 * Computes realistic mass, internal resistance (Ohm), and continuous current rating
 * for a user-configured 1S LiPo / LiHV pack (`batteryId === 'custom_pack'`).
 */
export function buildCustomBatterySpec(custom: CustomBatteryConfig): BatteryPresetSpec {
  const capMah = Math.max(100, Math.min(2000, custom.capacityMah || 500));
  const cRate = Math.max(1, Math.min(90, custom.cRating || 30));
  const fullV = custom.fullVolts >= 4.30 ? 4.35 : 4.20;
  const ah = capMah / 1000;

  // Pouch cell mass model: ~1.4g leads/wrap + ~25g/Ah scaled gently by high-C tab thickness
  const cMassFactor = 1 + Math.max(0, cRate - 25) * 0.0028;
  const liHvFactor = fullV > 4.25 ? 1.02 : 1.0;
  const massGrams = Math.round((1.4 + capMah * 0.0252 * cMassFactor * liHvFactor) * 10) / 10;

  // Internal resistance model: IR ~= 1.60 / (Ah * C), clamped to realistic 1S range
  const rawIr = 1.60 / Math.max(0.25, ah * cRate);
  const internalResOhm = Math.round(Math.max(0.028, Math.min(1.15, rawIr)) * 1000) / 1000;
  const maxContAmps = Math.round(ah * cRate * 10) / 10;
  const chemLabel = fullV > 4.25 ? 'LiHV 4.35V' : 'LiPo 4.20V';
  const costThb = Math.round(55 + capMah * 0.11 + cRate * 0.8 + (fullV > 4.25 ? 25 : 0));

  return {
    id: 'custom_pack',
    labelTh: `Custom 1S ${Math.round(capMah)}mAh ${Math.round(cRate)}C (${chemLabel})`,
    descTh: `แบตกำหนดเอง น้ำหนัก ~${massGrams.toFixed(1)}g • ความต้านทานภายใน ${(internalResOhm * 1000).toFixed(0)} mΩ • จ่ายไฟต่อเนื่อง ${maxContAmps.toFixed(1)}A`,
    capacityMah: capMah,
    massGrams,
    internalResOhm,
    maxContAmps,
    fullVolts: fullV,
    costThb,
    isCustom: true,
  };
}

export function getMotorPreset(id: MotorPresetId): MotorPresetSpec {
  return MOTOR_CATALOG[id] ?? MOTOR_CATALOG['8520_coreless'];
}

export function getPropPreset(id: PropPresetId): PropPresetSpec {
  return PROP_CATALOG[id] ?? PROP_CATALOG['55mm_2blade'];
}

function clampPropNum(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return v < min ? min : v > max ? max : v;
}

/**
 * Resolves effective propeller aerodynamic, mass, and acoustic parameters from either
 * a catalog preset (`propId`) or a fully customized parametric `CustomPropSpec`.
 *
 * Guarantees exact stock `55mm_2blade` parity (1.60g/set, 1.00x thrust/current/drag, 0.0 dBA)
 * when `customProp` matches stock defaults (`standard`, 2 blades, 55mm, 22°, chord 1.00).
 */
export function resolveEffectivePropSpec(
  propId: PropPresetId,
  customProp?: CustomPropSpec,
): EffectivePropSpec {
  const preset = getPropPreset(propId);
  if (!customProp) {
    const massSetGrams = Math.round(4 * preset.massGramsEach * 1000) / 1000;
    return {
      diameterMm: preset.diameterMm,
      blades: preset.blades,
      profile: preset.profile,
      pitchDeg: DEFAULT_CUSTOM_PROP.pitchDeg,
      chordScale: DEFAULT_CUSTOM_PROP.chordScale,
      hubBoreMm: DEFAULT_CUSTOM_PROP.hubBoreMm,
      thrustScale: preset.thrustMult,
      currentScale: preset.currentMult,
      dragScale: preset.dragMult,
      massSetGrams,
      massGramsEach: preset.massGramsEach,
      noiseDeltaDbA: preset.noiseDeltaDbA,
      costThb: preset.costThb,
    };
  }

  const profile: PropProfile = customProp.profile === 'low_noise' ? 'low_noise' : 'standard';
  const blades: PropBladeCount =
    customProp.blades === 3 || customProp.blades === 4 ? customProp.blades : 2;
  const diameterMm = clampPropNum(customProp.diameterMm, 40, 76, 55);
  const pitchDeg = clampPropNum(customProp.pitchDeg, 12, 32, 22);
  const chordScale = clampPropNum(customProp.chordScale, 0.75, 1.35, 1.0);
  const rawBore = Number.isFinite(customProp.hubBoreMm) ? customProp.hubBoreMm : 1.0;
  const hubBoreMm = rawBore <= 0.9 ? 0.8 : rawBore >= 1.25 ? 1.5 : 1.0;

  // Diameter scaling relative to stock 55mm reference
  const dRatio = diameterMm / 55;
  const diaThrust = Math.pow(dRatio, 1.35);
  const diaCurrent = Math.pow(dRatio, 1.15);
  const diaMass = Math.pow(dRatio, 1.55);
  const diaDrag = Math.pow(dRatio, 0.70);

  // Blade count scaling (2=baseline, 3=+9% thrust/+12% current/+32% mass, 4=+15%/+24%/+62%)
  const bladeThrust = blades === 4 ? 1.15 : blades === 3 ? 1.09 : 1.0;
  const bladeCurrent = blades === 4 ? 1.24 : blades === 3 ? 1.12 : 1.0;
  const bladeMass = blades === 4 ? 1.62 : blades === 3 ? 1.32 : 1.0;
  const bladeDrag = blades === 4 ? 1.16 : blades === 3 ? 1.08 : 1.0;
  const bladeNoise = blades === 4 ? 1.1 : blades === 3 ? 0.6 : 0.0;

  // Pitch scaling (12..32 deg, ref 22 deg): +1.6%/deg thrust, +2.2%/deg current, +0.28 dBA/deg
  const dPitch = pitchDeg - 22;
  const pitchThrust = 1 + 0.016 * dPitch;
  const pitchCurrent = 1 + 0.022 * dPitch;
  const pitchDrag = 1 + 0.008 * dPitch;
  const pitchNoise = 0.28 * dPitch;

  // Chord scaling (0.75..1.35, ref 1.00): +22%*(c-1) thrust, +26%*(c-1) current, +mass
  const dChord = chordScale - 1.0;
  const chordThrust = 1 + 0.22 * dChord;
  const chordCurrent = 1 + 0.26 * dChord;
  const chordMass = 1 + 0.55 * dChord;
  const chordDrag = 1 + 0.18 * dChord;
  const chordNoise = 1.6 * dChord;

  // Profile scaling: low-noise scimitar serrated tip (-5.2 dBA, 0.94x current, 0.97x peak thrust, +0.08g/set @ 55mm)
  const profileThrust = profile === 'low_noise' ? 0.97 : 1.0;
  const profileCurrent = profile === 'low_noise' ? 0.94 : 1.0;
  const profileDrag = profile === 'low_noise' ? 0.96 : 1.0;
  const profileMass = profile === 'low_noise' ? 1.05 : 1.0;
  const profileNoise = profile === 'low_noise' ? -5.2 : 0.0;

  const thrustScale = diaThrust * bladeThrust * pitchThrust * chordThrust * profileThrust;
  const currentScale = diaCurrent * bladeCurrent * pitchCurrent * chordCurrent * profileCurrent;
  const dragScale = diaDrag * bladeDrag * pitchDrag * chordDrag * profileDrag;

  // Stock 55mm 2-blade set mass = 4 * 0.40g = 1.60g
  const massSetGrams =
    Math.round(1.6 * diaMass * bladeMass * chordMass * profileMass * 1000) / 1000;
  const massGramsEach = Math.round((massSetGrams / 4) * 1000) / 1000;

  // Diameter frequency shift (-0.03 dBA/mm vs 55mm) + blade/pitch/chord/profile acoustics
  const diaNoise = -0.03 * (diameterMm - 55);
  const noiseDeltaDbA = Number(
    (diaNoise + bladeNoise + pitchNoise + chordNoise + profileNoise).toFixed(2),
  );

  const bladeCostDelta = blades === 4 ? 35 : blades === 3 ? 20 : 0;
  const profileCostDelta = profile === 'low_noise' ? 15 : 0;
  const costThb = Math.max(
    30,
    Math.round(45 + (diameterMm - 55) + bladeCostDelta + profileCostDelta),
  );

  return {
    diameterMm,
    blades,
    profile,
    pitchDeg,
    chordScale,
    hubBoreMm,
    thrustScale,
    currentScale,
    dragScale,
    massSetGrams,
    massGramsEach,
    noiseDeltaDbA,
    costThb,
  };
}

export function getFilamentPreset(id: FilamentPresetId): FilamentPresetSpec {
  return FILAMENT_CATALOG[id] ?? FILAMENT_CATALOG.hyper_pla;
}

export function resolveBatteryPreset(
  batteryId: BatteryPresetId,
  presets: Record<BatteryPresetId, BatteryPresetSpec>,
  customBattery?: CustomBatteryConfig,
): BatteryPresetSpec {
  if (batteryId === 'custom_pack' && customBattery) {
    return buildCustomBatterySpec(customBattery);
  }
  return presets[batteryId] ?? presets.lipo_550mah_30c;
}
