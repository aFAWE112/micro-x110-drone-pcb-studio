import {
  sanitizeCadHardware,
  sanitizeCadParams,
  type CadDesignParams,
  type CadHardwareParams,
} from '../cad/cadParams.ts';
import type { PayloadMode } from '../models/payloadsBuilder.ts';
import { getFilamentPreset, resolveBatteryPreset } from '../sim/componentCatalog.ts';
import { BATTERY_PRESETS } from '../sim/physicsEngine.ts';

export const SAVED_BUILD_SLOT_COUNT = 5;
export const SAVED_BUILDS_STORAGE_KEY = 'micro-x110-saved-builds/v1';

const VALID_PAYLOAD_MODES = new Set<PayloadMode>([
  'none',
  'camera',
  'lidar',
  'deck',
  'omniLidar',
]);

export interface SavedBuildMetricsSnapshot {
  totalMassG: number;
  twrMax: number;
  estFlightMin: number;
  costThb: number;
  isBench: boolean;
}

export interface CurrentBuildSnapshot {
  params: CadDesignParams;
  hardware: CadHardwareParams;
  payloadMode: PayloadMode;
  guardsEnabled: boolean;
  canopyEnabled: boolean;
  tofEnabled: boolean;
  filamentColorId: string;
}

export interface SavedBuildSlot extends CurrentBuildSnapshot {
  slot: number;
  name: string;
  customNamed: boolean;
  savedAt: number;
  summaryLine: string;
  metrics: SavedBuildMetricsSnapshot;
}

function shortMotorTag(hw: CadHardwareParams): string {
  switch (hw.motorId) {
    case '1103_brushless':
      return '1103 BL';
    case '8520_race_kv':
      return '8520 KV+';
    case '1020_coreless':
      return '1020';
    case '716_coreless':
      return '716';
    default:
      return '8520';
  }
}

function shortPayloadTag(mode: PayloadMode): string {
  switch (mode) {
    case 'camera':
      return 'Cam';
    case 'lidar':
      return 'TF-Luna';
    case 'deck':
      return 'Deck';
    case 'omniLidar':
      return 'LD19';
    default:
      return '';
  }
}

export function buildDefaultSlotName(
  slotIndex: number,
  params: CadDesignParams,
  hardware: CadHardwareParams,
  payloadMode: PayloadMode
): string {
  const wb = Math.round(params.wheelbaseMm);
  const mTag = shortMotorTag(hardware);
  const pTag = shortPayloadTag(payloadMode);
  const quiet = params.propProfile === 'low_noise' ? ' 🔇' : '';
  return pTag
    ? `แบบ ${slotIndex + 1} • X${wb} ${mTag} ${pTag}`
    : `แบบ ${slotIndex + 1} • X${wb} ${mTag}${quiet}`;
}

export function buildSlotSummaryLine(
  params: CadDesignParams,
  hardware: CadHardwareParams,
  payloadMode: PayloadMode
): string {
  const wb = `${Math.round(params.wheelbaseMm)}mm`;
  const mTag = shortMotorTag(hardware);
  const propTag = `${Math.round(params.propDiameterMm)}×${params.propBladeCount}B${params.propProfile === 'low_noise' ? ' 🔇' : ''}`;
  const bat = resolveBatteryPreset(hardware.batteryId, BATTERY_PRESETS, hardware.customBattery);
  const batTag = bat.isBenchSupply ? 'Bench' : `${Math.round(bat.capacityMah)}mAh`;
  const fil = getFilamentPreset(hardware.filamentId);
  const filTag = hardware.filamentId === 'hyper_pla' ? '' : fil.labelEn.split(' ')[0];
  const pTag = shortPayloadTag(payloadMode);
  return [wb, mTag, propTag, batTag, filTag, pTag].filter(Boolean).join(' • ');
}

export function sanitizeSlotName(raw: string, fallback: string): string {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, 32);
}

export function createSavedBuildSlot(
  slotIndex: number,
  snapshot: CurrentBuildSnapshot,
  metrics: SavedBuildMetricsSnapshot,
  existing?: SavedBuildSlot | null
): SavedBuildSlot {
  const params = sanitizeCadParams(snapshot.params);
  const hardware = sanitizeCadHardware(snapshot.hardware);
  const payloadMode: PayloadMode = VALID_PAYLOAD_MODES.has(snapshot.payloadMode)
    ? snapshot.payloadMode
    : 'none';
  const defaultName = buildDefaultSlotName(slotIndex, params, hardware, payloadMode);
  const keepCustom = Boolean(existing?.customNamed && existing.name.trim().length > 0);
  return {
    slot: slotIndex,
    name: keepCustom ? sanitizeSlotName(existing!.name, defaultName) : defaultName,
    customNamed: keepCustom,
    savedAt: Date.now(),
    params,
    hardware,
    payloadMode,
    guardsEnabled: Boolean(snapshot.guardsEnabled),
    canopyEnabled: Boolean(snapshot.canopyEnabled),
    tofEnabled: Boolean(snapshot.tofEnabled),
    filamentColorId: String(snapshot.filamentColorId || 'carbon'),
    summaryLine: buildSlotSummaryLine(params, hardware, payloadMode),
    metrics: {
      totalMassG: Number(metrics.totalMassG.toFixed(1)),
      twrMax: Number(metrics.twrMax.toFixed(2)),
      estFlightMin: Number(metrics.estFlightMin.toFixed(1)),
      costThb: Math.round(metrics.costThb),
      isBench: Boolean(metrics.isBench),
    },
  };
}

function emptySlotArray(): (SavedBuildSlot | null)[] {
  return Array.from({ length: SAVED_BUILD_SLOT_COUNT }, () => null);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function loadSavedBuildSlots(): (SavedBuildSlot | null)[] {
  const out = emptySlotArray();
  try {
    const raw = window.localStorage.getItem(SAVED_BUILDS_STORAGE_KEY);
    if (!raw) return out;
    const parsed: unknown = JSON.parse(raw);
    const list: unknown[] = Array.isArray(parsed)
      ? parsed
      : isRecord(parsed) && Array.isArray(parsed.slots)
        ? parsed.slots
        : [];
    for (let i = 0; i < SAVED_BUILD_SLOT_COUNT; i++) {
      const entry = list[i];
      if (!isRecord(entry) || !isRecord(entry.params)) continue;
      const params = sanitizeCadParams(entry.params as Partial<CadDesignParams>);
      const hardware = sanitizeCadHardware(
        (isRecord(entry.hardware) ? entry.hardware : {}) as Partial<CadHardwareParams>
      );
      const rawPayload = String(entry.payloadMode ?? 'none') as PayloadMode;
      const payloadMode: PayloadMode = VALID_PAYLOAD_MODES.has(rawPayload) ? rawPayload : 'none';
      const fallbackName = buildDefaultSlotName(i, params, hardware, payloadMode);
      const name = typeof entry.name === 'string' ? sanitizeSlotName(entry.name, fallbackName) : fallbackName;
      const mRec = isRecord(entry.metrics) ? entry.metrics : {};
      const numOr = (val: unknown, fb: number): number =>
        typeof val === 'number' && Number.isFinite(val) ? val : fb;
      out[i] = {
        slot: i,
        name,
        customNamed: Boolean(entry.customNamed),
        savedAt: numOr(entry.savedAt, Date.now()),
        params,
        hardware,
        payloadMode,
        guardsEnabled: typeof entry.guardsEnabled === 'boolean' ? entry.guardsEnabled : true,
        canopyEnabled: typeof entry.canopyEnabled === 'boolean' ? entry.canopyEnabled : true,
        tofEnabled: typeof entry.tofEnabled === 'boolean' ? entry.tofEnabled : false,
        filamentColorId: typeof entry.filamentColorId === 'string' && entry.filamentColorId ? entry.filamentColorId : 'carbon',
        summaryLine: buildSlotSummaryLine(params, hardware, payloadMode),
        metrics: {
          totalMassG: numOr(mRec.totalMassG, 64.7),
          twrMax: numOr(mRec.twrMax, 1.92),
          estFlightMin: numOr(mRec.estFlightMin, 7.5),
          costThb: Math.round(numOr(mRec.costThb, 375)),
          isBench: Boolean(mRec.isBench),
        },
      };
    }
  } catch {
    return emptySlotArray();
  }
  return out;
}

export function persistSavedBuildSlots(slots: readonly (SavedBuildSlot | null)[]): boolean {
  try {
    const normalized = Array.from({ length: SAVED_BUILD_SLOT_COUNT }, (_, i) => slots[i] ?? null);
    window.localStorage.setItem(
      SAVED_BUILDS_STORAGE_KEY,
      JSON.stringify({ schema: 'micro-x110-saved-builds/v1', slots: normalized })
    );
    return true;
  } catch {
    return false;
  }
}

export function isBuildMatchingSlot(
  slot: SavedBuildSlot | null,
  cur: CurrentBuildSnapshot
): boolean {
  if (!slot) return false;
  if (
    slot.payloadMode !== cur.payloadMode ||
    slot.guardsEnabled !== cur.guardsEnabled ||
    slot.canopyEnabled !== cur.canopyEnabled ||
    slot.tofEnabled !== cur.tofEnabled
  ) {
    return false;
  }
  if (
    slot.hardware.motorId !== cur.hardware.motorId ||
    slot.hardware.propId !== cur.hardware.propId ||
    slot.hardware.filamentId !== cur.hardware.filamentId ||
    slot.hardware.batteryId !== cur.hardware.batteryId ||
    Math.abs(slot.hardware.thrustTrimScale - cur.hardware.thrustTrimScale) > 1e-3 ||
    Math.abs(slot.hardware.extraPayloadGrams - cur.hardware.extraPayloadGrams) > 0.05
  ) {
    return false;
  }
  if (cur.hardware.batteryId === 'custom_pack') {
    const a = slot.hardware.customBattery;
    const b = cur.hardware.customBattery;
    if (
      Math.abs(a.capacityMah - b.capacityMah) > 1 ||
      Math.abs(a.cRating - b.cRating) > 0.5 ||
      Math.abs(a.fullVolts - b.fullVolts) > 0.01
    ) {
      return false;
    }
  }
  if (cur.hardware.filamentId === 'hyper_pla' && slot.filamentColorId !== cur.filamentColorId) {
    return false;
  }
  const keys = Object.keys(slot.params) as (keyof CadDesignParams)[];
  for (const k of keys) {
    const a = slot.params[k];
    const b = cur.params[k];
    if (typeof a === 'number' && typeof b === 'number') {
      if (Math.abs(a - b) > 1e-2) return false;
    } else if (a !== b) {
      return false;
    }
  }
  return true;
}

export function formatSlotTimeTh(ts: number): string {
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const dd = d.getDate();
    const mo = d.getMonth() + 1;
    return `${dd}/${mo} ${hh}:${mm}`;
  } catch {
    return '';
  }
}
