import {
  DEFAULT_CAD_PARAMS,
  type CadDesignParams,
  type CadHardwareParams,
  type GeneratedCadSuite,
} from '../cad/manifoldParts.ts';
import type { PayloadMode } from '../models/payloadsBuilder.ts';
import {
  getFilamentPreset,
  getMotorPreset,
  getPropPreset,
  resolveBatteryPreset,
  resolveEffectivePropSpec,
} from '../sim/componentCatalog.ts';
import { BATTERY_PRESETS } from '../sim/physicsEngine.ts';
import type { CustomPropSpec } from '../sim/types.ts';
import { PARTS_CATALOG } from './partsData.ts';

export type BomCategoryId = 'printed' | 'propulsion' | 'electronics' | 'payload';
export type BomFilterId = 'active' | 'custom' | 'printed' | 'all';

export interface BomCategoryMeta {
  id: BomCategoryId;
  icon: string;
  labelTh: string;
  accent: string;
}

export const BOM_CATEGORIES: readonly BomCategoryMeta[] = [
  { id: 'printed', icon: '🖨', labelTh: 'โครงสร้างพิมพ์ 3D', accent: '#38bdf8' },
  { id: 'propulsion', icon: '⚡', labelTh: 'ชุดขับเคลื่อน & พลังงาน', accent: '#f97316' },
  { id: 'electronics', icon: '🔌', labelTh: 'อิเล็กทรอนิกส์ & ฮาร์ดแวร์', accent: '#22c55e' },
  { id: 'payload', icon: '📡', labelTh: 'โมดูลเสริมบนลำ', accent: '#a78bfa' },
] as const;

export interface LiveBomItem {
  id: string;
  group: BomCategoryId;
  titleTh: string;
  specLine: string;
  categoryBadge: string;
  costThb: number;
  weightG: number;
  isActive: boolean;
  isCustom: boolean;
  isOwned: boolean;
  isVirtual?: boolean;
  statusTag?: string;
  qty: string;
  spec: string;
  pinout: string;
  tips: string;
  cadBadge?: string;
  stlExportMode?: string;
  cameraTarget?: [number, number, number];
  cameraPos?: [number, number, number];
}

export interface LiveBomContext {
  cadParams: CadDesignParams;
  cadHardware: CadHardwareParams;
  suite: GeneratedCadSuite;
  stockPrintedMassById: Record<string, number>;
  guardsEnabled: boolean;
  canopyEnabled: boolean;
  tofEnabled: boolean;
  payloadMode: PayloadMode;
}

const stockMotorSpec = getMotorPreset('8520_coreless');
const stockPropSpec = getPropPreset('55mm_2blade');
const stockFilamentSpec = getFilamentPreset('hyper_pla');
const stockBatterySpec = BATTERY_PRESETS.lipo_550mah_30c;

const near = (a: number, b: number, eps = 1e-2): boolean => Math.abs(a - b) <= eps;

export function getEffectiveCustomProp(p: CadDesignParams): CustomPropSpec {
  return {
    profile: p.propProfile,
    blades: p.propBladeCount,
    diameterMm: p.propDiameterMm,
    pitchDeg: p.propPitchDeg,
    chordScale: p.propChordScale,
    hubBoreMm: p.propHubBoreMm,
  };
}

export function computeLivePartWeightG(partId: string, ctx: LiveBomContext): number {
  if (partId === 'extraPayload') {
    return Number(Math.max(0, ctx.cadHardware.extraPayloadGrams).toFixed(1));
  }
  const base = PARTS_CATALOG[partId]?.weightG ?? 0;
  const stockMass = ctx.stockPrintedMassById[partId];
  const curMetric = ctx.suite.metrics[partId];
  if (stockMass !== undefined && curMetric) {
    const filament = getFilamentPreset(ctx.cadHardware.filamentId);
    const curPrintedMass = curMetric.estimatedMassG * filament.massScale;
    return Math.max(0.2, Number((base + (curPrintedMass - stockMass)).toFixed(1)));
  }
  if (partId === 'motors') {
    const motor = getMotorPreset(ctx.cadHardware.motorId);
    const delta =
      4 * motor.massGramsEach +
      motor.escDeltaGrams -
      (4 * stockMotorSpec.massGramsEach + stockMotorSpec.escDeltaGrams);
    return Math.max(1.0, Number((base + delta).toFixed(1)));
  }
  if (partId === 'propellers') {
    const effProp = resolveEffectivePropSpec(
      ctx.cadHardware.propId,
      getEffectiveCustomProp(ctx.cadParams),
    );
    const delta = effProp.massSetGrams - 4 * stockPropSpec.massGramsEach;
    return Math.max(0.4, Number((base + delta).toFixed(1)));
  }
  if (partId === 'battery') {
    const bat = resolveBatteryPreset(
      ctx.cadHardware.batteryId,
      BATTERY_PRESETS,
      ctx.cadHardware.customBattery,
    );
    if (bat.isBenchSupply) return 0;
    const delta = bat.massGrams - stockBatterySpec.massGrams;
    return Math.max(1.0, Number((base + delta).toFixed(1)));
  }
  return base;
}

export function computeLivePartCostThb(partId: string, ctx: LiveBomContext): number {
  if (partId === 'extraPayload') return 0;
  const base = PARTS_CATALOG[partId]?.priceThb ?? 0;
  if (partId === 'frame') {
    const filament = getFilamentPreset(ctx.cadHardware.filamentId);
    return Math.max(
      0,
      Math.round(base + ((filament.costThb ?? 30) - (stockFilamentSpec.costThb ?? 30))),
    );
  }
  if (partId === 'motors') {
    const motor = getMotorPreset(ctx.cadHardware.motorId);
    return Math.max(0, Math.round(base + (motor.costThb - stockMotorSpec.costThb)));
  }
  if (partId === 'propellers') {
    const effProp = resolveEffectivePropSpec(
      ctx.cadHardware.propId,
      getEffectiveCustomProp(ctx.cadParams),
    );
    return Math.max(0, Math.round(base + (effProp.costThb - stockPropSpec.costThb)));
  }
  if (partId === 'battery') {
    const bat = resolveBatteryPreset(
      ctx.cadHardware.batteryId,
      BATTERY_PRESETS,
      ctx.cadHardware.customBattery,
    );
    if (bat.isBenchSupply) return 0;
    return Math.max(
      0,
      Math.round(base + ((bat.costThb ?? 100) - (stockBatterySpec.costThb ?? 100))),
    );
  }
  return base;
}

/**
 * Resolves a single BOM part entry so its title, concise spec line, custom badge,
 * price, weight, qty, spec, pinout, and print tips ALWAYS mirror the live customized CAD build.
 */
export function resolveLiveBomItem(partId: string, ctx: LiveBomContext): LiveBomItem | null {
  const p = ctx.cadParams;
  const hw = ctx.cadHardware;
  const L = ctx.suite.layout;
  const D = DEFAULT_CAD_PARAMS;
  const filament = getFilamentPreset(hw.filamentId);
  const filShort = filament.labelEn.replace(' Foaming', '').replace(' Carbon Nylon', '');
  const isCustomFil = hw.filamentId !== 'hyper_pla';
  const isBrushlessMotor = hw.motorId === '1103_brushless';
  const isBrushlessMount = p.motorMountType === 'brushless';

  if (partId === 'extraPayload') {
    const g = Number(Math.max(0, hw.extraPayloadGrams).toFixed(1));
    return {
      id: 'extraPayload',
      group: 'payload',
      titleTh: 'น้ำหนักบรรทุกเสริม (Extra Payload)',
      specLine: `น้ำหนักจำลองเพิ่มเองใน CAD • +${g.toFixed(1)} g`,
      categoryBadge: 'Custom Payload',
      costThb: 0,
      weightG: g,
      isActive: g > 0,
      isCustom: g > 0,
      isOwned: true,
      isVirtual: true,
      qty: '1 รายการ (จำลองน้ำหนัก)',
      spec: `น้ำหนักบรรทุกเพิ่มเติม +${g.toFixed(1)} g จากแถบปรับแต่งน้ำหนักเสริมในโหมด CAD 3D นำไปคำนวณ MTOW, TWR และฟิสิกส์การบินจริงใน Simulator`,
      pinout: 'ไม่มีการต่อสาย (ใช้สำหรับจำลองน้ำหนักกล้องเสริม / Buzzer / GPS / แบตเสริม)',
      tips: 'วางตำแหน่งศูนย์ถ่วง (CG) ให้อยู่ใกล้กึ่งกลางลำมากที่สุดเพื่อให้ PID ทำงานนิ่งและไม่กินไฟข้างเดียว',
    };
  }

  const base = PARTS_CATALOG[partId];
  if (!base) return null;

  const weightG = computeLivePartWeightG(partId, ctx);
  const costThb = computeLivePartCostThb(partId, ctx);
  const metric = ctx.suite.metrics[partId];
  const printedMassG = metric ? metric.estimatedMassG * filament.massScale : 0;
  const makeCadBadge = (): string | undefined => {
    if (!metric) return base.cadBadge;
    return `Watertight • ${metric.triangles.toLocaleString()} Tris • ${printedMassG.toFixed(2)}g ${filShort} • 0 Open Edges`;
  };

  switch (partId) {
    case 'frame': {
      const frameCustom =
        isCustomFil ||
        !near(p.wheelbaseMm, D.wheelbaseMm) ||
        !near(p.armWidthMm, D.armWidthMm) ||
        !near(p.plateThicknessMm, D.plateThicknessMm) ||
        !near(p.standoffGapMm, D.standoffGapMm) ||
        !near(p.armFilletMm, D.armFilletMm) ||
        p.frameStyle !== D.frameStyle ||
        p.includeVl53l0xProw !== D.includeVl53l0xProw ||
        p.motorMountType !== D.motorMountType ||
        (isBrushlessMount
          ? !near(p.brushlessBcdMm, D.brushlessBcdMm)
          : !near(p.motorBoreDiaMm, D.motorBoreDiaMm) ||
            !near(p.motorPodWallMm, D.motorPodWallMm) ||
            !near(p.motorPodHeightMm, D.motorPodHeightMm));
      const styleTh = p.frameStyle === 'solid' ? 'ทึบแกร่ง' : 'ลายรังผึ้ง';
      const mountShort = isBrushlessMount
        ? `4×M2 BCD ${p.brushlessBcdMm}mm`
        : `เบ้า Ø${p.motorBoreDiaMm.toFixed(1)}mm`;
      const prowTag = p.includeVl53l0xProw ? ' + แท่น VL53L0X' : '';
      const blTrenchW = Math.min(2.25, Math.max(1.65, p.armWidthMm - 3.6));
      const blSlotW = Math.min(2.35, Math.max(1.75, blTrenchW + 0.10));
      return {
        id: 'frame',
        group: 'printed',
        titleTh: `โครงหลัก X${Math.round(p.wheelbaseMm)} ${styleTh}${isBrushlessMount ? ' (BL)' : ''}`,
        specLine: `${Math.round(p.wheelbaseMm)}mm • แขน ${p.armWidthMm.toFixed(1)}×${p.plateThicknessMm.toFixed(1)}mm • ${mountShort} • ${filShort}`,
        categoryBadge: '3D Print • Part 1/4',
        costThb,
        weightG,
        isActive: true,
        isCustom: frameCustom,
        isOwned: false,
        qty: `1 ชิ้น (${printedMassG.toFixed(2)}g ${filShort} • ${metric?.volumeCm3.toFixed(2) ?? '6.84'} cm³)`,
        spec: `ฐานล้อทแยง ${p.wheelbaseMm.toFixed(1)}mm • โครง${styleTh}${prowTag} • แขนกว้าง ${p.armWidthMm.toFixed(1)}mm • ฐานหนา ${p.plateThicknessMm.toFixed(1)}mm • เสา PCB ${p.standoffGapMm.toFixed(1)}mm • โค้งโคนแขน R${p.armFilletMm.toFixed(1)}mm • ${
          isBrushlessMount
            ? `ฐานแฟลงจ์ Brushless 4×M2 (BCD ${p.brushlessBcdMm.toFixed(1)}mm, รู C-Clip Ø4.2mm) • ร่องสาย 3 เฟสกว้าง ${blTrenchW.toFixed(2)}mm + ช่องโคนแขน ${blSlotW.toFixed(2)}mm`
            : `เบ้าบีบ Split-Clamp Ø${p.motorBoreDiaMm.toFixed(2)}mm (ผนัง ${p.motorPodWallMm.toFixed(2)}mm • สูง ${p.motorPodHeightMm.toFixed(1)}mm) • ร่องสาย 2 เส้นกว้าง 1.30mm`
        } • วัสดุ ${filament.labelEn}`,
        pinout: isBrushlessMount
          ? `เรียงสายมอเตอร์ 3 เฟส (U/V/W • 3 เส้น/แขน) ขนานลงร่องแขนกว้าง ${blTrenchW.toFixed(2)}mm ลอดช่องโคนแขน ${blSlotW.toFixed(2)}mm ขึ้นแพด 4-in-1 ESC • ช่องสายรัดแบต ±16.0mm • รูเสา M2 ทะลุ Ø2.20mm 4 มุม`
          : base.pinout,
        tips: `วางหงายปกติบนฐานพิมพ์ (Z=0) เป็นเนื้อเดียวแบบ Watertight (${metric?.triangles.toLocaleString() ?? '15,002'} Tris • Support: OFF) • วัสดุแนะนำ: ${filament.labelEn} (${filament.densityGcm3.toFixed(2)} g/cm³)`,
        cadBadge: makeCadBadge(),
        stlExportMode: 'frame',
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'skidCradle': {
      const skidCustom =
        isCustomFil ||
        !near(p.skidHeightMm, D.skidHeightMm) ||
        !near(p.batteryBayWidthMm, D.batteryBayWidthMm) ||
        !near(p.batteryBayLengthMm, D.batteryBayLengthMm);
      const bayHeightMm = Number((L.lipoCavity.maxZ - L.lipoCavity.minZ).toFixed(1));
      return {
        id: 'skidCradle',
        group: 'printed',
        titleTh: 'ขาตั้ง A-Frame & รังแบต M2 Nut',
        specLine: `สูง ${p.skidHeightMm.toFixed(1)}mm • ช่องแบต ${p.batteryBayWidthMm.toFixed(1)}×${p.batteryBayLengthMm.toFixed(0)}mm • ${filShort}`,
        categoryBadge: '3D Print • Part 2/4',
        costThb,
        weightG,
        isActive: true,
        isCustom: skidCustom,
        isOwned: false,
        qty: `1 ชิ้น (${printedMassG.toFixed(2)}g ${filShort} • ${metric?.volumeCm3.toFixed(2) ?? '2.23'} cm³)`,
        spec: `ความสูงขาตั้ง ${p.skidHeightMm.toFixed(1)}mm (A-Frame ≤42.8° ไร้คานลอย) • ช่องแบต ${p.batteryBayWidthMm.toFixed(1)}×${p.batteryBayLengthMm.toFixed(0)}×${bayHeightMm.toFixed(1)}mm • ฝังน็อตหกเหลี่ยม DIN 934 M2 (AF 4.28mm) 4 มุม • วัสดุ ${filament.labelEn}`,
        pinout: base.pinout,
        tips: `ไฟล์ STL พลิกคว่ำหน้าแปลนเรียบติดฐาน Z=0 ให้แล้ว พิมพ์ Support: OFF (${metric?.triangles.toLocaleString() ?? '4,310'} Tris)`,
        cadBadge: makeCadBadge(),
        stlExportMode: 'skidCradle',
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'canopy': {
      const canopyCustom = isCustomFil || !near(p.canopyClearanceMm, D.canopyClearanceMm);
      return {
        id: 'canopy',
        group: 'printed',
        titleTh: 'ฝาครอบ Wishbone + 3× LED',
        specLine: `ห้องบอร์ดสูง ${p.canopyClearanceMm.toFixed(1)}mm • สูงรวม ${L.overallHeightMm.toFixed(1)}mm • ${filShort}`,
        categoryBadge: '3D Print • Part 3/4',
        costThb,
        weightG,
        isActive: ctx.canopyEnabled,
        isCustom: canopyCustom,
        isOwned: false,
        statusTag: ctx.canopyEnabled ? undefined : 'ปิดอยู่',
        qty: `1 ชิ้น (${printedMassG.toFixed(2)}g ${filShort}) + 3× LED & R220Ω`,
        spec: `สูงรวม ${L.overallHeightMm.toFixed(2)}mm (ช่องว่างภายในเหนือ PCB ${p.canopyClearanceMm.toFixed(1)}mm) • หลุมเสา U.FL 20.0×7.4mm + ร่อง Coax ซ้าย • จุดยึดหลังคา 4× M2 (±10.8, +7.0/-6.2) • วัสดุ ${filament.labelEn}`,
        pinout: base.pinout,
        tips: `ไฟล์ STL วางคว่ำบนหลังคาเรียบ Z=0 พิมพ์ Support: OFF 100% (${metric?.triangles.toLocaleString() ?? '8,562'} Tris)`,
        cadBadge: makeCadBadge(),
        stlExportMode: 'canopy',
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'guards': {
      const guardsCustom =
        isCustomFil ||
        !near(p.propDiameterMm, D.propDiameterMm) ||
        !near(p.guardClearanceMm, D.guardClearanceMm) ||
        !near(p.guardHeightMm, D.guardHeightMm) ||
        !near(p.guardWallMm, D.guardWallMm) ||
        p.guardArchCount !== D.guardArchCount ||
        p.motorMountType !== D.motorMountType;
      const innerDia = (L.guardInnerR * 2).toFixed(1);
      const mountTh = isBrushlessMount ? 'ยึดน็อต 4×M2' : 'สแน็ป C-Clip';
      return {
        id: 'guards',
        group: 'printed',
        titleTh: `การ์ดใบพัด 360° (${p.guardArchCount} ซุ้ม • 4 วง)`,
        specLine: `วงใน Ø${innerDia}mm (เผื่อ ${p.guardClearanceMm.toFixed(1)}mm) • สูง ${p.guardHeightMm.toFixed(1)}mm • ${mountTh}`,
        categoryBadge: '3D Print • Part 4/4',
        costThb,
        weightG,
        isActive: ctx.guardsEnabled,
        isCustom: guardsCustom,
        isOwned: false,
        statusTag: ctx.guardsEnabled ? undefined : 'ถอดออก',
        qty: `1 ชุด 4 วง (${printedMassG.toFixed(2)}g ${filShort})`,
        spec: `รองรับใบพัด Ø${p.propDiameterMm.toFixed(0)}mm (ระยะห่างปลายใบ ${p.guardClearanceMm.toFixed(1)}mm • วงใน Ø${innerDia}mm) • สูง ${p.guardHeightMm.toFixed(1)}mm • ผนัง ${p.guardWallMm.toFixed(2)}mm • โครงโค้ง ${p.guardArchCount}-Arch Gothic ≤43° • ${mountTh} • ${filament.labelEn}`,
        pinout: isBrushlessMount
          ? `วางประกบบนฐานมอเตอร์ Brushless แล้วขันน็อต M2 ยึดพร้อมมอเตอร์ 4 ตัว (BCD ${p.brushlessBcdMm.toFixed(1)}mm)`
          : `กดสแน็ปเข้ากับสันล็อก (Snap Bead) บนเบ้ามอเตอร์ Ø${p.motorBoreDiaMm.toFixed(1)}mm ทั้ง 4 มุม ถอดใส่ได้ไม่ใช้เครื่องมือ`,
        tips: `วางหงายฐานเรียบติดแผ่นพิมพ์ Z=0 เต็มหน้า พิมพ์ Support: OFF (${metric?.triangles.toLocaleString() ?? '12,496'} Tris)`,
        cadBadge: makeCadBadge(),
        stlExportMode: 'guards',
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'motors': {
      const motor = getMotorPreset(hw.motorId);
      const trimPct = Math.round(hw.thrustTrimScale * 100);
      const isTrimmed = trimPct !== 100;
      const motorsCustom = hw.motorId !== '8520_coreless' || isTrimmed;
      const totalThrustG = Math.round(4 * motor.maxThrustGramsAt4v2 * hw.thrustTrimScale);

      const titleMap: Record<typeof motor.id, string> = {
        '716_coreless': 'มอเตอร์ 716 Coreless (2 CW + 2 CCW)',
        '8520_coreless': 'มอเตอร์ 8520 Coreless (2 CW + 2 CCW)',
        '8520_race_kv': 'มอเตอร์ 8520 High-KV Race (4 ตัว)',
        '1020_coreless': 'มอเตอร์ 1020 Heavy-Lift (4 ตัว)',
        '1103_brushless': 'มอเตอร์ 1103 8000KV (BL + ESC)',
      };
      const trimTag = isTrimmed ? ` • Trim ${trimPct}%` : '';
      const specLine = motor.isBrushless
        ? `4× 1103 (3 สาย U/V/W) + ESC 12A • BCD ${p.brushlessBcdMm}mm • ยก ${totalThrustG}g${trimTag}`
        : `4× Ø${motor.canDiaMm}×${motor.canHeightMm}mm • 2 สาย • ${motor.massGramsEach.toFixed(1)}g/ตัว • ยก ${totalThrustG}g${trimTag}`;
      return {
        id: 'motors',
        group: 'propulsion',
        titleTh: titleMap[motor.id],
        specLine,
        categoryBadge: motor.isBrushless ? 'Propulsion • 3-Phase BLDC' : 'Propulsion • Coreless 2-Wire',
        costThb,
        weightG,
        isActive: true,
        isCustom: motorsCustom,
        isOwned: false,
        qty: motor.isBrushless
          ? `4 มอเตอร์ (3 สาย/ตัว = 12 เส้น • ${motor.massGramsEach.toFixed(1)}g/ตัว) + 4-in-1 ESC (${motor.escDeltaGrams.toFixed(1)}g)`
          : `4 ตัว (2 สาย/ตัว • ${motor.massGramsEach.toFixed(1)}g/ตัว • 2 CW + 2 CCW)`,
        spec: motor.isBrushless
          ? `มอเตอร์ 3 เฟส BLDC 9N12P (ทั้ง 4 ตัวเหมือนกัน ไม่มีแยกสีสาย CW/CCW) + 4-in-1 ESC 12A 1S–2S (BLHeli_S/Bluejay) • แรงยกสูงสุด ${totalThrustG}g @4.2V${trimTag} • กระแสสูงสุด ${motor.maxAmpsEach.toFixed(2)}A/ตัว (รวม ${(4 * motor.maxAmpsEach).toFixed(1)}A) • ${motor.maxRpm.toLocaleString()} RPM • Spool ${Math.round(motor.spoolTauSec * 1000)}ms`
          : `${motor.descTh} • แรงยกสูงสุด ${totalThrustG}g @4.2V${trimTag} • กระแสสูงสุด ${motor.maxAmpsEach.toFixed(2)}A/ตัว • ${motor.maxRpm.toLocaleString()} RPM • Spool ${Math.round(motor.spoolTauSec * 1000)}ms`,
        pinout: motor.isBrushless
          ? `บัดกรีสาย 3 เฟส U(ส้ม)/V(ฟ้า)/W(เงิน) ตัวละ 3 เส้น (รวม 12 เส้น) เข้าแพดทอง 4-in-1 ESC ทั้ง 4 มุม • สัญญาณ DShot300/OneShot125/PWM จาก XIAO: D4→S1(M1), D2→S2(M2), D3→S3(M3), D10→S4(M4) • กลับทิศหมุน CW/CCW โดยสลับสายเฟสคู่ใดก็ได้ 2 จาก 3 เส้น หรือตั้งค่าใน BLHeli_S/Bluejay`
          : base.pinout,
        tips: motor.isBrushless
          ? `ขันสกรูยึดฐาน 16× M2×3–4mm (BCD ${p.brushlessBcdMm.toFixed(1)}mm) — ⚠ ห้ามใช้สกรูยาวเกินไปเดี๋ยวปลายชนขดลวดทองแดงสเตเตอร์ช็อต! • ใช้ใบพัดรูแกน Ø1.5mm`
          : `สวมลงเบ้า Ø${p.motorBoreDiaMm.toFixed(2)}mm ที่มีปากกรวยนำร่องด้านบนและลบคมกันตีนช้างด้านล่าง แน่นพอดีมือ`,
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'propellers': {
      const eff = resolveEffectivePropSpec(hw.propId, getEffectiveCustomProp(p));
      const isLowNoise = p.propProfile === 'low_noise';
      const propCustom =
        isLowNoise ||
        p.propBladeCount !== D.propBladeCount ||
        !near(p.propDiameterMm, D.propDiameterMm) ||
        !near(p.propPitchDeg, D.propPitchDeg) ||
        !near(p.propChordScale, D.propChordScale) ||
        !near(p.propHubBoreMm, D.propHubBoreMm);
      const chordPct = Math.round(p.propChordScale * 100);
      const noiseTag =
        eff.noiseDeltaDbA <= -0.5
          ? ` • ${eff.noiseDeltaDbA.toFixed(1)} dBA`
          : eff.noiseDeltaDbA >= 0.5
            ? ` • +${eff.noiseDeltaDbA.toFixed(1)} dBA`
            : '';
      return {
        id: 'propellers',
        group: 'propulsion',
        titleTh: `ใบพัด Ø${Math.round(p.propDiameterMm)}mm • ${p.propBladeCount} แฉก${isLowNoise ? ' Low-Noise' : ''}`,
        specLine: `${isLowNoise ? '🔇 Scimitar เสียงเบา' : 'Standard'} • Pitch ${Math.round(p.propPitchDeg)}° • กว้าง ${chordPct}% • แกน Ø${p.propHubBoreMm.toFixed(1)}mm${noiseTag}`,
        categoryBadge: isLowNoise ? 'Propulsion • Low-Noise' : 'Propulsion • Standard',
        costThb,
        weightG,
        isActive: true,
        isCustom: propCustom,
        isOwned: false,
        qty: `4 ใบ (2 CW + 2 CCW • ${eff.massGramsEach.toFixed(2)}g/ใบ)`,
        spec: `Ø ${p.propDiameterMm.toFixed(1)}mm • ${p.propBladeCount} แฉก • โปรไฟล์ ${
          isLowNoise
            ? 'Stealth Low-Noise (ปลายโค้ง Scimitar + Winglet + ขอบหยักลดลมวน ประหยัดไฟ ~6%)'
            : 'Standard Airfoil (แรงดีดคม ตอบสนองคันเร่งไว)'
        } • มุมบิด Pitch ${Math.round(p.propPitchDeg)}° • ความกว้างใบ ${chordPct}% • รูแกน Ø${p.propHubBoreMm.toFixed(1)}mm • ตัวคูณแรงยก ${eff.thrustScale.toFixed(2)}× • กระแส ${eff.currentScale.toFixed(2)}× • ระยะห่างปลายใบ ${L.propTipGapMm.toFixed(1)}mm`,
        pinout: base.pinout,
        tips: `สามารถกดดาวน์โหลดไฟล์ .STL ชุดใบพัด 4 ใบที่ปรับแต่งได้ทันที • ตรวจขอบใบด้านยกสูง (Leading Edge) ให้หันเข้าทิศหมุนเสมอ`,
        cadBadge: `Manifold Printable • Ø${Math.round(p.propDiameterMm)}mm ${p.propBladeCount}B ${isLowNoise ? 'Low-Noise' : 'Standard'}`,
        stlExportMode: 'propellers',
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'battery': {
      const bat = resolveBatteryPreset(hw.batteryId, BATTERY_PRESETS, hw.customBattery);
      const batCustom = hw.batteryId !== 'lipo_550mah_30c';
      const isLiHv = (bat.fullVolts ?? 4.2) >= 4.3;
      const chem = bat.isBenchSupply ? 'DC Bench' : isLiHv ? 'LiHV 4.35V' : 'LiPo 4.20V';
      const titleMap: Record<typeof hw.batteryId, string> = {
        lipo_550mah_30c: 'แบต LiPo 1S 550mAh 30C',
        cell_402030_250mah: 'แบต 402030 250mAh (กระแสต่ำ)',
        lipo_380mah_25c: 'แบต LiPo 1S 380mAh 25C (เบา)',
        lihv_650mah_45c: 'แบต LiHV 1S 650mAh 45C',
        bench_4v0: 'แหล่งจ่ายไฟ DC Bench 4.0V',
        custom_pack: `แบต Custom 1S ${Math.round(hw.customBattery.capacityMah)}mAh ${Math.round(hw.customBattery.cRating)}C`,
      };
      const specLine = bat.isBenchSupply
        ? 'จ่ายไฟตรง 4.0V (ทดสอบบนโต๊ะ • ไม่นับน้ำหนักบิน)'
        : `${chem} • IR ${(bat.internalResOhm * 1000).toFixed(0)}mΩ • จ่าย ${bat.maxContAmps.toFixed(1)}A • ช่อง ${p.batteryBayWidthMm.toFixed(0)}×${p.batteryBayLengthMm.toFixed(0)}mm`;
      const activeMotor = getMotorPreset(hw.motorId);
      const activeProp = resolveEffectivePropSpec(hw.propId, getEffectiveCustomProp(p));
      const peakDrawAmps = 4 * activeMotor.maxAmpsEach * activeProp.currentScale;
      const underRated = !bat.isBenchSupply && peakDrawAmps > bat.maxContAmps * 0.92;
      const plugLabel = isBrushlessMotor ? 'BT2.0 / A30' : 'PH2.0';
      const batTipsBase = isLiHv
        ? 'แบต LiHV ชาร์จเต็ม 4.35V ต้องใช้เครื่องชาร์จที่รองรับโหมด LiHV (วงจรชาร์จ XIAO ชาร์จเต็มที่ 4.20V ได้อย่างปลอดภัย)'
        : base.tips;
      const batWarnTip = underRated
        ? `⚠ กระแสพีคชุดมอเตอร์ ~${peakDrawAmps.toFixed(1)}A สูงกว่าพิกัดจ่ายแบต (${bat.maxContAmps.toFixed(1)}A) แนะนำเปลี่ยนเป็น 550–650mAh 30–45C • `
        : '';
      return {
        id: 'battery',
        group: 'propulsion',
        titleTh: titleMap[hw.batteryId],
        specLine,
        categoryBadge: bat.isBenchSupply ? 'Power • Bench' : `Power • 1S ${plugLabel}`,
        costThb,
        weightG,
        isActive: true,
        isCustom: batCustom,
        isOwned: Boolean(bat.isBenchSupply),
        qty: bat.isBenchSupply ? '1 แหล่งจ่ายไฟ (ทดสอบ)' : `1 ก้อน (${chem} • ${plugLabel})`,
        spec: `${bat.descTh} • ความจุ ${Math.round(bat.capacityMah)}mAh • แรงดันชาร์จเต็ม ${(bat.fullVolts ?? 4.2).toFixed(2)}V • พิกัดจ่ายต่อเนื่อง ${bat.maxContAmps.toFixed(1)}A (พีคระบบ ~${peakDrawAmps.toFixed(1)}A) • ขนาดช่องรังแบต CAD ${p.batteryBayWidthMm.toFixed(1)}×${p.batteryBayLengthMm.toFixed(0)}mm`,
        pinout: isBrushlessMotor
          ? 'เสียบขั้ว BT2.0 / A30 (รองรับ 15A+ แทน PH2.0 ที่ทนแค่ ~4.5–5A ลดไฟตกวูบ) เข้าแพด BAT+/GND ของ 4-in-1 ESC (⚠ หากใช้แบต 2S ต้องต่อ 5V BEC เลี้ยง XIAO ห้ามต่อตรง!)'
          : base.pinout,
        tips: `${batWarnTip}${batTipsBase}`,
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'perfboard': {
      return {
        id: 'perfboard',
        group: 'electronics',
        titleTh: isBrushlessMotor
          ? 'ฐาน PDB & 4-in-1 ESC + วัดแบต D1'
          : 'แผงขับ MOSFET 4 ช่อง + วัดแบต D1',
        specLine: isBrushlessMotor
          ? 'ไม่ใช้ SI2302/1N5819 • 12 แพด U/V/W • VBAT D1'
          : '4× SI2302 + 1N5819 + 470µF • VBAT D1 • พอร์ตขยาย',
        categoryBadge: isBrushlessMotor ? 'PDB & 4-in-1 ESC' : 'Power & Driver',
        costThb,
        weightG,
        isActive: true,
        isCustom: isBrushlessMotor,
        isOwned: false,
        qty: isBrushlessMotor
          ? '1 แผ่น PDB (32×34mm) + 4-in-1 ESC (รวมในชุด 1103)'
          : base.qty,
        spec: isBrushlessMotor
          ? 'โหมด Brushless: ไม่ต้องบัดกรี SI2302 MOSFET, ไดโอด 1N5819 และ R 10kΩ! ใช้แผ่น Perfboard เป็นฐาน PDB วาง 4-in-1 ESC 12A (4 มุม × 3 แพดทอง U/V/W = 12 แพด) + Low-ESR Cap 330–470µF + วงจรวัดแบต VBAT Divider → D1 + พอร์ตขยาย I2C/UART'
          : base.spec,
        pinout: isBrushlessMotor
          ? 'ไฟหลัก BT2.0/A30 → ราง BAT+/GND ของ 4-in-1 ESC + Cap • แท็ปสายเล็ก BAT+/BAT- เข้า XIAO • สัญญาณ DShot/PWM: D4→S1, D2→S2, D3→S3, D10→S4 • VBAT Divider → D1'
          : base.pinout,
        tips: isBrushlessMotor
          ? '⚠ ห้ามบัดกรีไดโอด 1N5819 คร่อมสายมอเตอร์ 3 เฟสเด็ดขาด! เพราะเอาต์พุต ESC เป็นไฟสลับ 3 เฟส จะทำให้ ESC ช็อตพังทันที • เชื่อม Cap Low-ESR ให้ชิดแพด BAT+/GND ที่สุด'
          : base.tips,
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'esp32':
      return {
        id: 'esp32',
        group: 'electronics',
        titleTh: 'XIAO ESP32-C3 + เสา U.FL',
        specLine: 'RISC-V 160MHz • Wi-Fi Web PID • มีแล้ว',
        categoryBadge: 'Controller (Owned)',
        costThb,
        weightG,
        isActive: true,
        isCustom: false,
        isOwned: true,
        qty: base.qty,
        spec: base.spec,
        pinout: base.pinout,
        tips: base.tips,
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };

    case 'mpu6050':
      return {
        id: 'mpu6050',
        group: 'electronics',
        titleTh: 'IMU MPU6050 + โฟมซับสั่น 3M',
        specLine: 'Gyro+Accel 6 แกน • I2C D0/D5 • มีแล้ว',
        categoryBadge: 'Sensor (Owned)',
        costThb,
        weightG,
        isActive: true,
        isCustom: false,
        isOwned: true,
        qty: base.qty,
        spec: base.spec,
        pinout: base.pinout,
        tips: base.tips,
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };

    case 'wiring': {
      const rawScrewMm = L.canopyScrewSeatZ - L.skidNutSeatZ + 1.55;
      const screwLen = rawScrewMm <= 10.05 ? 10 : Math.ceil((rawScrewMm - 1e-4) / 2) * 2;
      const isBlWiring = isBrushlessMotor || isBrushlessMount;
      const blTrenchW = Math.min(2.25, Math.max(1.65, p.armWidthMm - 3.6));
      const wiringCustom = screwLen !== 10 || isBlWiring;
      return {
        id: 'wiring',
        group: 'electronics',
        titleTh: isBlWiring
          ? `ปลั๊ก BT2.0/A30 + สาย 3 เฟส (×12) & น็อต M2`
          : `ปลั๊ก PH2.0 + น็อต M2×${screwLen}mm & สายไฟ`,
        specLine: isBlWiring
          ? `4×3 สาย U/V/W (26–28AWG) • 16× M2×3–4mm • 4× M2×${screwLen}mm`
          : `4×2 สายมอเตอร์ • 4× M2×${screwLen}mm + หกเหลี่ยม M2`,
        categoryBadge: isBlWiring ? 'Wiring • 3-Phase & BT2.0' : 'Wiring & Hardware',
        costThb,
        weightG,
        isActive: true,
        isCustom: wiringCustom,
        isOwned: false,
        qty: isBlWiring
          ? `1 ชุด (12 สาย 3 เฟส + 4 สาย Signal + 16× M2×3–4mm + 4× M2×${screwLen}mm)`
          : `1 ชุด (8 สายมอเตอร์ + 4× M2×${screwLen}mm + 4× DIN 934 M2 Nut)`,
        spec: isBlWiring
          ? `ปลั๊กแบตกระแสสูง BT2.0 / A30 (ทน 15A+ แทน PH2.0) + สายแบตซิลิโคน 18–20AWG • สายมอเตอร์ 3 เฟส 26–28AWG รวม 12 เส้น (4 ตัว × 3 สาย: U ส้ม / V ฟ้า / W เงิน) • สายสัญญาณ DShot/PWM 30AWG ×4 เส้น • สกรูยึดมอเตอร์ 16× M2×3–4mm • สกรูโครงหลัก 4× M2×${screwLen}mm + 4× น็อตหกเหลี่ยม DIN 934 M2`
          : `ความยาวสกรูแนะนำ M2×${screwLen}mm (คำนวณจากความหนาฐาน ${p.plateThicknessMm.toFixed(1)}mm + เสา ${p.standoffGapMm.toFixed(1)}mm) • น็อตหกเหลี่ยม DIN 934 M2 4 ตัว • ปลั๊ก PH2.0 • สายมอเตอร์ 2 เส้น/ตัว (รวม 8 เส้น) ซิลิโคน 28–30AWG`,
        pinout: isBlWiring
          ? `เรียงสาย 3 เฟส U/V/W ขนานกันลงร่องแขนกว้าง ${blTrenchW.toFixed(2)}mm → ลอดช่องโคนแขน → บัดกรีเข้า 12 แพดทองบน 4-in-1 ESC • สลับคู่สายใดก็ได้ 2 เส้นเพื่อกลับทิศหมุน CW/CCW`
          : base.pinout,
        tips: isBlWiring
          ? 'ตรวจมัลติมิเตอร์ขั้ว BT2.0 (+/-) ต้องไม่ช็อต และวัดความต้านทานระหว่างสกรูยึดมอเตอร์กับสายเฟส (ต้องเป็น OL = ไม่ชนขดลวด!) แนะนำใช้ Smoke Stopper ก่อนเสียบแบตครั้งแรก'
          : base.tips,
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'vl53l0x': {
      const isActive = ctx.tofEnabled && p.includeVl53l0xProw;
      return {
        id: 'vl53l0x',
        group: 'payload',
        titleTh: 'เลเซอร์วัดความสูง VL53L0X',
        specLine: p.includeVl53l0xProw
          ? 'ToF 30–1200mm • I2C D0/D5 (0x29) • บนหัวจมูก'
          : '⚠ ปิดแท่นจมูก Prow อยู่ (เปิดใน Part 1)',
        categoryBadge: 'Optional Sensor',
        costThb,
        weightG,
        isActive,
        isCustom: false,
        isOwned: false,
        statusTag: isActive ? undefined : p.includeVl53l0xProw ? 'ยังไม่ติด' : 'ไม่มีแท่น',
        qty: base.qty,
        spec: base.spec,
        pinout: base.pinout,
        tips: base.tips,
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'camPod': {
      const isActive = ctx.payloadMode === 'camera';
      const camCustom =
        isCustomFil || !near(p.camWidthMm, D.camWidthMm) || !near(p.camTiltDeg, D.camTiltDeg);
      return {
        id: 'camPod',
        group: 'payload',
        titleTh: `5A • เมาท์กล้อง FPV/AI (${p.camWidthMm.toFixed(0)}mm)`,
        specLine: `มุมเงย ${Math.round(p.camTiltDeg)}° • ${p.camWidthMm > 14.4 ? 'V-Flare 38° Micro' : '14×14mm Nano'} • Pod ${printedMassG.toFixed(1)}g + กล้อง 3.7g`,
        categoryBadge: 'Payload • Part 5A',
        costThb,
        weightG,
        isActive,
        isCustom: camCustom,
        isOwned: false,
        statusTag: isActive ? undefined : 'ยังไม่ติด',
        qty: `1 Pod (${printedMassG.toFixed(2)}g ${filShort}) + กล้อง ${p.camWidthMm.toFixed(0)}mm ~3.7g`,
        spec: `รองรับกล้องกว้าง ${p.camWidthMm.toFixed(1)}mm (ช่องใน ${L.part5A.innerWidthX.toFixed(1)}mm) • พรีวิวมุมเงย ${Math.round(p.camTiltDeg)}° (ปรับได้ 0–30°) • ${
          p.camWidthMm > 14.4 ? 'แก้ม V-Flare 38° เว้นช่องขันน็อตหลังคา' : 'แก้มตรง 14×14mm เว้นช่องเสา U.FL 100%'
        } • ยึด M2×4mm 4 มุม`,
        pinout: base.pinout,
        tips: `พิมพ์หงายหน้าฐานเรียบ Z=0 แบบ Support: OFF (${metric?.triangles.toLocaleString() ?? '976'} Tris • ${filShort})`,
        cadBadge: makeCadBadge(),
        stlExportMode: 'camPod',
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'lidarPod': {
      const isActive = ctx.payloadMode === 'lidar';
      return {
        id: 'lidarPod',
        group: 'payload',
        titleTh: '5B • เมาท์ LiDAR หน้า (TF-Luna)',
        specLine: `35×21mm Dual-Optic • UART D7/D6 • Pod ${printedMassG.toFixed(1)}g + โมดูล 5.0g`,
        categoryBadge: 'Payload • Part 5B',
        costThb,
        weightG,
        isActive,
        isCustom: isCustomFil,
        isOwned: false,
        statusTag: isActive ? undefined : 'ยังไม่ติด',
        qty: `1 Pod (${printedMassG.toFixed(2)}g ${filShort}) + TF-Luna ~5.0g`,
        spec: base.spec,
        pinout: base.pinout,
        tips: `พิมพ์หงายฐานเรียบ Z=0 Support: OFF (${metric?.triangles.toLocaleString() ?? '1,318'} Tris • ${filShort})`,
        cadBadge: makeCadBadge(),
        stlExportMode: 'lidarPod',
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'universalDeck': {
      const isActive = ctx.payloadMode === 'deck';
      const deckCustom = isCustomFil || !near(p.universalDeckSizeMm, D.universalDeckSizeMm);
      return {
        id: 'universalDeck',
        group: 'payload',
        titleTh: `5C • ฐานอเนกประสงค์ (${Math.round(p.universalDeckSizeMm)}mm)`,
        specLine: `${L.part5C.deckWidthMm.toFixed(1)}×${L.part5C.deckDepthMm.toFixed(1)}mm • ตาราง M2 5/10mm • ${filShort}`,
        categoryBadge: 'Payload • Part 5C',
        costThb,
        weightG,
        isActive,
        isCustom: deckCustom,
        isOwned: false,
        statusTag: isActive ? undefined : 'ยังไม่ติด',
        qty: `1 ชิ้น (${printedMassG.toFixed(2)}g ${filShort})`,
        spec: `แผ่นอเนกประสงค์ ${L.part5C.deckWidthMm.toFixed(1)}×${L.part5C.deckDepthMm.toFixed(1)}mm ยกสูง 2.5mm พ้นเสา U.FL • เจาะรู M2 ตาราง 5/10mm + ช่องรัดเคเบิลไทร์ 4 ด้าน • วัสดุ ${filament.labelEn}`,
        pinout: base.pinout,
        tips: `ไฟล์ STL พลิกคว่ำแผ่นเรียบลง Z=0 พิมพ์ Support: OFF (${metric?.triangles.toLocaleString() ?? '2,832'} Tris)`,
        cadBadge: makeCadBadge(),
        stlExportMode: 'universalDeck',
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    case 'omniLidarPod': {
      const isActive = ctx.payloadMode === 'omniLidar';
      const omniCustom =
        isCustomFil ||
        !near(p.omniLidarSpanMm, D.omniLidarSpanMm) ||
        !near(p.omniPedestalLiftMm, D.omniPedestalLiftMm);
      return {
        id: 'omniLidarPod',
        group: 'payload',
        titleTh: '5D • แท่น LiDAR 360° (LD19 / D300)',
        specLine: `ฐาน ${L.part5D.ld19BaseWidthMm.toFixed(1)}mm • รู ${p.omniLidarSpanMm.toFixed(0)}mm • ยก ${p.omniPedestalLiftMm.toFixed(1)}mm • +LD19 47g`,
        categoryBadge: 'Payload • Part 5D',
        costThb,
        weightG,
        isActive,
        isCustom: omniCustom,
        isOwned: false,
        statusTag: isActive ? undefined : 'ยังไม่ติด',
        qty: `1 Pod (${printedMassG.toFixed(2)}g ${filShort}) + โมดูล LD19 47.0g`,
        spec: `แท่น ${L.part5D.ld19BaseWidthMm.toFixed(1)}×${L.part5D.ld19BaseWidthMm.toFixed(1)}×${p.omniPedestalLiftMm.toFixed(1)}mm • รูยึด 4× M2.5 ระยะ ${p.omniLidarSpanMm.toFixed(0)}×${p.omniLidarSpanMm.toFixed(0)}mm • แนวเลเซอร์ 360° สูง z=${L.part5D.ld19OpticalPlaneZ.toFixed(1)}mm พ้นใบพัดรอบทิศ • ${filament.labelEn}`,
        pinout: base.pinout,
        tips: `ไฟล์ STL คว่ำหน้าแปลนลง Z=0 พิมพ์ Support: OFF (${metric?.triangles.toLocaleString() ?? '2,724'} Tris • ${printedMassG.toFixed(2)}g) • แนะนำใช้กับมอเตอร์ 1103 Brushless + แบต 650mAh LiHV`,
        cadBadge: makeCadBadge(),
        stlExportMode: 'omniLidarPod',
        cameraTarget: base.cameraTarget,
        cameraPos: base.cameraPos,
      };
    }

    default:
      return null;
  }
}

const ORDERED_PART_IDS: readonly string[] = [
  'frame',
  'skidCradle',
  'canopy',
  'guards',
  'motors',
  'propellers',
  'battery',
  'perfboard',
  'esp32',
  'mpu6050',
  'wiring',
  'vl53l0x',
  'camPod',
  'lidarPod',
  'universalDeck',
  'omniLidarPod',
];

export function resolveAllLiveBomItems(ctx: LiveBomContext): LiveBomItem[] {
  const items: LiveBomItem[] = [];
  for (const id of ORDERED_PART_IDS) {
    const resolved = resolveLiveBomItem(id, ctx);
    if (resolved) items.push(resolved);
  }
  if (ctx.cadHardware.extraPayloadGrams > 0.01) {
    const extra = resolveLiveBomItem('extraPayload', ctx);
    if (extra) items.push(extra);
  }
  return items;
}

export function formatBomChecklistText(
  items: LiveBomItem[],
  ctx: LiveBomContext,
  totalCostThb: number,
  totalWeightG: number,
  mtowLimitG: number,
): string {
  const active = items.filter((it) => it.isActive);
  const customCnt = active.filter((it) => it.isCustom).length;
  const header = `MICRO-X${Math.round(ctx.cadParams.wheelbaseMm)} • รายการชิ้นส่วน (BOM) — ${active.length} รายการ${customCnt > 0 ? ` (ปรับแต่ง ${customCnt} ชิ้น)` : ' (Stock)'}`;
  const lines: string[] = [header, '='.repeat(52)];
  for (const cat of BOM_CATEGORIES) {
    const catItems = active.filter((it) => it.group === cat.id);
    if (catItems.length === 0) continue;
    const subCost = catItems.reduce((s, it) => s + it.costThb, 0);
    const subW = catItems.reduce((s, it) => s + it.weightG, 0);
    lines.push(`\n${cat.icon} ${cat.labelTh} (฿${subCost} • ${subW.toFixed(1)}g)`);
    for (const it of catItems) {
      const tag = it.isCustom ? ' [CUSTOM]' : it.isOwned ? ' [มีแล้ว]' : '';
      lines.push(`  - ${it.titleTh}${tag}: ฿${it.costThb} | ${it.weightG.toFixed(1)}g`);
      lines.push(`    ${it.specLine}`);
    }
  }
  lines.push('\n' + '-'.repeat(52));
  lines.push(`รวมทั้งหมด: ฿${totalCostThb} | น้ำหนักบินรวม: ${totalWeightG.toFixed(1)}g / ${mtowLimitG}g MTOW`);
  return lines.join('\n');
}
