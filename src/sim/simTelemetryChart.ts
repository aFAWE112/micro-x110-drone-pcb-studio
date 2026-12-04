/**
 * MICRO-X110 Simulator — 60fps Engineering Oscilloscope & Fighter/Betaflight FPV HUD
 *
 * Provides two DPI-aware (`devicePixelRatio`), zero-GC HTML5 2D Canvas renderers:
 *   1. `SimTelemetryOscilloscope`: 8.0-second (`240` sample @ 30Hz) circular ring-buffer
 *      scope supporting `'attitude'` (PID & Step Response + live metrics badge),
 *      `'battery'` (1S LiPo Loaded/Open Voltage Sag & Current + 3.45V/3.15V thresholds),
 *      and `'sensors'` (VL53L0X Altitude Hold & TF-Luna Forward LiDAR + 65cm BRAKE line).
 *   2. `SimFpvHudRenderer`: Full-viewport transparent fighter-jet / Betaflight OSD overlay
 *      with roll/pitch artificial horizon & ±10°/±20° ladder, compass heading tape,
 *      speed/throttle bar, AGL altitude + VL53L0X lock, bottom OSD strip, and flashing
 *      `⚠ BRAKE < 65cm` forward LiDAR proximity radar bar.
 */

import type {
  BatteryPresetId,
  PropPresetId,
  SimCameraMode,
  SimChartMode,
  SimConfig,
  SimState,
  StepResponseMetrics,
} from './types';

const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function isCanvasElement(
  v: HTMLCanvasElement | { canvas: HTMLCanvasElement },
): v is HTMLCanvasElement {
  return typeof (v as { getContext?: unknown }).getContext === 'function';
}

const SCOPE_CAPACITY = 240; // 8.0 seconds @ 30 Hz push

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function syncCanvasDpi(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  fallbackW: number,
  fallbackH: number,
): { width: number; height: number; dpr: number } {
  const dpr =
    typeof window !== 'undefined'
      ? Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5)
      : 1;
  const cssW = Math.max(
    1,
    Math.round(canvas.clientWidth || canvas.width / dpr || fallbackW),
  );
  const cssH = Math.max(
    1,
    Math.round(canvas.clientHeight || canvas.height / dpr || fallbackH),
  );
  const targetPixelW = Math.round(cssW * dpr);
  const targetPixelH = Math.round(cssH * dpr);

  if (canvas.width !== targetPixelW || canvas.height !== targetPixelH) {
    canvas.width = targetPixelW;
    canvas.height = targetPixelH;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { width: cssW, height: cssH, dpr };
}

function formatMotorShortCode(motorId: SimConfig['motorId'] | undefined): string {
  switch (motorId) {
    case '716_coreless':
      return '716';
    case '8520_race_kv':
      return '8520R';
    case '1020_coreless':
      return '1020';
    case '1103_brushless':
      return '1103 BL';
    case '8520_coreless':
    default:
      return '8520';
  }
}

function formatPropShortCode(propId: PropPresetId | undefined): string {
  switch (propId) {
    case '45mm_2blade':
      return '45×2B';
    case '55mm_3blade':
      return '55×3B';
    case '65mm_2blade':
      return '65×2B';
    case '55mm_2blade':
    default:
      return '55×2B';
  }
}

function formatCompactBuildTag(config: SimConfig): string {
  const motorTag = formatMotorShortCode(config.motorId);
  const propTag = formatPropShortCode(config.propId);
  const wb = Math.round(config.wheelbaseMm || 110);
  return wb !== 110 ? `${motorTag} • ${propTag} • ${wb}mm` : `${motorTag} • ${propTag}`;
}

function computeRemainingFlightMin(
  estHoverFlightMin: number | undefined,
  socPct: number,
  batteryId: BatteryPresetId | undefined,
): number | null {
  if (
    batteryId === 'bench_4v0' ||
    estHoverFlightMin === undefined ||
    !Number.isFinite(estHoverFlightMin) ||
    estHoverFlightMin >= 90
  ) {
    return null; // Bench DC / unlimited supply
  }
  if (estHoverFlightMin <= 0) {
    return 0;
  }
  return Math.max(0, estHoverFlightMin * clamp(socPct / 100, 0, 1));
}

// ============================================================================
// 1. 60fps DPI-Aware Engineering Telemetry Oscilloscope
// ============================================================================

export interface SimOscilloscopeOptions {
  canvas: HTMLCanvasElement;
  initialMode?: SimChartMode;
}

interface ScopeLatestSnapshot {
  rollDeg: number;
  pitchDeg: number;
  targetRollDeg: number;
  targetPitchDeg: number;
  vbatLoadedVolts: number;
  vbatOpenVolts: number;
  currentAmps: number;
  socPct: number;
  estHoverFlightMin: number;
  batteryId: BatteryPresetId;
  isLiHv: boolean;
  altCm: number;
  altTargetCm: number;
  enableVl53l0x: boolean;
  vl53l0xValid: boolean;
  enableTfLuna: boolean;
  tfLunaDistCm: number | null;
  tfLunaBraking: boolean;
  obstacleBrakeCm: number;
  enableOmniLidar: boolean;
  omniBrakeCm: number;
  omniScanCm: number[];
  omniMinDistCm: number | null;
  omniMinAngleDeg: number | null;
  omniRepulseRollDeg: number;
  omniRepulsePitchDeg: number;
  omniBraking: boolean;
  timeSec: number;
  stepMetrics: StepResponseMetrics;
}

export class SimTelemetryOscilloscope {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private resizeObserver: ResizeObserver | null = null;

  private mode: SimChartMode;
  private disposed = false;
  private hasExplicitRenderLoop = false;

  // Pre-allocated typed circular buffers (240 samples = 8.0s @ 30Hz, zero GC churn)
  private writeIdx = 0;
  private sampleCount = 0;

  private readonly rollBuf = new Float32Array(SCOPE_CAPACITY);
  private readonly pitchBuf = new Float32Array(SCOPE_CAPACITY);
  private readonly targetRollBuf = new Float32Array(SCOPE_CAPACITY);
  private readonly targetPitchBuf = new Float32Array(SCOPE_CAPACITY);

  private readonly vbatLoadedBuf = new Float32Array(SCOPE_CAPACITY);
  private readonly vbatOpenBuf = new Float32Array(SCOPE_CAPACITY);
  private readonly currentBuf = new Float32Array(SCOPE_CAPACITY);

  private readonly altCmBuf = new Float32Array(SCOPE_CAPACITY);
  private readonly altTargetCmBuf = new Float32Array(SCOPE_CAPACITY);
  private readonly altHoldActiveBuf = new Uint8Array(SCOPE_CAPACITY);
  private readonly tfLunaCmBuf = new Float32Array(SCOPE_CAPACITY);

  private latest: ScopeLatestSnapshot | null = null;

  constructor(
    canvasOrOptions: HTMLCanvasElement | SimOscilloscopeOptions,
    initialMode: SimChartMode = 'attitude',
  ) {
    if (isCanvasElement(canvasOrOptions)) {
      this.canvas = canvasOrOptions;
      this.mode = initialMode;
    } else {
      this.canvas = canvasOrOptions.canvas;
      this.mode = canvasOrOptions.initialMode ?? initialMode;
    }

    this.ctx = this.canvas.getContext('2d');

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.disposed) {
          this.drawInternal();
        }
      });
      this.resizeObserver.observe(this.canvas);
    }

    this.drawInternal();
  }

  public setMode(mode: SimChartMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.drawInternal();
  }

  public getMode(): SimChartMode {
    return this.mode;
  }

  /**
   * Appends one telemetry sample to the 240-sample (8.0s @ 30Hz) ring buffer.
   */
  public pushSample(state: SimState, config: SimConfig): void {
    if (this.disposed) return;

    const i = this.writeIdx;
    this.rollBuf[i] = state.rollDeg;
    this.pitchBuf[i] = state.pitchDeg;
    this.targetRollBuf[i] = state.targetRollDeg;
    this.targetPitchBuf[i] = state.targetPitchDeg;

    this.vbatLoadedBuf[i] = state.vbatLoadedVolts;
    this.vbatOpenBuf[i] = state.vbatOpenVolts;
    this.currentBuf[i] = state.currentAmps;

    this.altCmBuf[i] = state.altitudeAglMm * 0.1;
    this.altTargetCmBuf[i] = config.altTargetMm * 0.1;
    this.altHoldActiveBuf[i] = config.enableVl53l0x ? 1 : 0;
    this.tfLunaCmBuf[i] =
      state.tfLunaDistCm !== null && Number.isFinite(state.tfLunaDistCm)
        ? state.tfLunaDistCm
        : -1;

    this.writeIdx = (this.writeIdx + 1) % SCOPE_CAPACITY;
    if (this.sampleCount < SCOPE_CAPACITY) {
      this.sampleCount++;
    }

    this.captureLatestSnapshot(state, config);

    if (!this.hasExplicitRenderLoop) {
      this.drawInternal();
    }
  }

  /**
   * Clears all stored oscilloscope samples and redraws the empty grid.
   */
  public clear(): void {
    this.writeIdx = 0;
    this.sampleCount = 0;
    this.latest = null;
    this.drawInternal();
  }

  /**
   * Renders the current oscilloscope frame at 60fps (DPI-aware).
   * Optionally accepts live `state` & `config` for sub-frame badge/readout freshness.
   */
  public render(state?: SimState, config?: SimConfig): void {
    if (this.disposed) return;
    this.hasExplicitRenderLoop = true;
    if (state && config) {
      this.captureLatestSnapshot(state, config);
    }
    this.drawInternal();
  }

  public resize(): void {
    if (!this.disposed) {
      this.drawInternal();
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Internal Ring-Buffer Indexing & Rendering
  // ---------------------------------------------------------------------------

  private captureLatestSnapshot(state: SimState, config: SimConfig): void {
    this.latest = {
      rollDeg: state.rollDeg,
      pitchDeg: state.pitchDeg,
      targetRollDeg: state.targetRollDeg,
      targetPitchDeg: state.targetPitchDeg,
      vbatLoadedVolts: state.vbatLoadedVolts,
      vbatOpenVolts: state.vbatOpenVolts,
      currentAmps: state.currentAmps,
      socPct: state.socPct,
      estHoverFlightMin: state.estHoverFlightMin ?? 0,
      batteryId: config.batteryId,
      isLiHv:
        config.batteryId === 'lihv_650mah_45c' ||
        (config.batteryId === 'custom_pack' &&
          (config.customBattery?.fullVolts ?? 4.2) >= 4.3),
      altCm: state.altitudeAglMm * 0.1,
      altTargetCm: config.altTargetMm * 0.1,
      enableVl53l0x: config.enableVl53l0x,
      vl53l0xValid: state.vl53l0xValid,
      enableTfLuna: config.enableTfLuna,
      tfLunaDistCm: state.tfLunaDistCm,
      tfLunaBraking: state.tfLunaBraking,
      obstacleBrakeCm: config.obstacleBrakeCm,
      enableOmniLidar: config.enableOmniLidar,
      omniBrakeCm: config.omniBrakeCm || 85,
      omniScanCm: state.omniScanCm ? [...state.omniScanCm] : [],
      omniMinDistCm: state.omniMinDistCm,
      omniMinAngleDeg: state.omniMinAngleDeg,
      omniRepulseRollDeg: state.omniRepulseRollDeg,
      omniRepulsePitchDeg: state.omniRepulsePitchDeg,
      omniBraking: state.omniBraking,
      timeSec: state.timeSec,
      stepMetrics: {
        active: state.stepMetrics.active,
        targetDeg: state.stepMetrics.targetDeg,
        peakDeg: state.stepMetrics.peakDeg,
        overshootPct: state.stepMetrics.overshootPct,
        riseTimeMs: state.stepMetrics.riseTimeMs,
        settlingTimeMs: state.stepMetrics.settlingTimeMs,
        steadyErrorDeg: state.stepMetrics.steadyErrorDeg,
      },
    };
  }

  /** Maps logical sample index `k` (`0` = oldest .. `sampleCount - 1` = newest) to buffer slot. */
  private bufIndex(k: number): number {
    const oldest =
      (this.writeIdx - this.sampleCount + SCOPE_CAPACITY) % SCOPE_CAPACITY;
    return (oldest + k) % SCOPE_CAPACITY;
  }

  /** Maps logical sample index `k` to X pixel coordinate (newest anchored at `plotRight`). */
  private sampleX(k: number, plotLeft: number, plotWidth: number): number {
    const ageSamples = this.sampleCount - 1 - k;
    return plotLeft + plotWidth * (1 - ageSamples / (SCOPE_CAPACITY - 1));
  }

  private drawInternal(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const { width: w, height: h } = syncCanvasDpi(this.canvas, ctx, 360, 125);

    // Background fill
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#070b14';
    drawRoundedRectPath(ctx, 0, 0, w, h, 8);
    ctx.fill();

    // Dedicated 2D Top-Down Polar Radar renderer for LDROBOT LD19 360° Omni LiDAR
    if (this.mode === 'radar') {
      this.drawOmniRadarMode(ctx, w, h);
      return;
    }

    const padLeft = 32;
    const padRight = this.mode === 'battery' ? 28 : 9;
    const padTop = 21;
    const padBottom = 13;
    const plotW = Math.max(40, w - padLeft - padRight);
    const plotH = Math.max(30, h - padTop - padBottom);
    const plotRight = padLeft + plotW;
    const plotBottom = padTop + plotH;

    // Subtle recessed scope screen
    ctx.fillStyle = '#050811';
    ctx.fillRect(padLeft, padTop, plotW, plotH);

    // 8 vertical time divisions (1.0s each across 8.0s window)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let sec = 1; sec < 8; sec++) {
      const gx = Math.round(padLeft + (plotW * sec) / 8) + 0.5;
      ctx.moveTo(gx, padTop);
      ctx.lineTo(gx, plotBottom);
    }
    // 4 horizontal divisions
    for (let div = 1; div < 4; div++) {
      const gy = Math.round(padTop + (plotH * div) / 4) + 0.5;
      ctx.moveTo(padLeft, gy);
      ctx.lineTo(plotRight, gy);
    }
    ctx.stroke();

    // Mode-specific traces, scales, thresholds, and badges
    if (this.mode === 'attitude') {
      this.drawAttitudeMode(ctx, w, padLeft, padTop, plotW, plotH);
    } else if (this.mode === 'battery') {
      this.drawBatteryMode(ctx, w, padLeft, padTop, plotW, plotH);
    } else {
      this.drawSensorsMode(ctx, w, padLeft, padTop, plotW, plotH);
    }

    // Plot border frame
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padLeft + 0.5, padTop + 0.5, plotW - 1, plotH - 1);

    // Bottom timebase labels (-8s, -4s, 0s)
    ctx.font = `600 9px ${FONT_MONO}`;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.62)';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText('-8.0s', padLeft, h - 1);
    ctx.textAlign = 'center';
    ctx.fillText('-4.0s', padLeft + plotW * 0.5, h - 1);
    ctx.textAlign = 'right';
    ctx.fillText('0.0s', plotRight, h - 1);
  }

  private drawAttitudeMode(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    plotLeft: number,
    plotTop: number,
    plotW: number,
    plotH: number,
  ): void {
    const minDeg = -30;
    const maxDeg = 30;
    const yOf = (deg: number): number => {
      const norm = (clamp(deg, minDeg, maxDeg) - minDeg) / (maxDeg - minDeg);
      return plotTop + plotH * (1 - norm);
    };

    // 0° centerline
    const zeroY = Math.round(yOf(0)) + 0.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotLeft, zeroY);
    ctx.lineTo(plotLeft + plotW, zeroY);
    ctx.stroke();

    // Left Y-axis degree ticks
    ctx.font = `600 9px ${FONT_MONO}`;
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText('+30°', plotLeft - 4, plotTop - 1);
    ctx.textBaseline = 'middle';
    ctx.fillText('0°', plotLeft - 4, zeroY);
    ctx.textBaseline = 'bottom';
    ctx.fillText('-30°', plotLeft - 4, plotTop + plotH + 1);

    // Clipped waveform region
    ctx.save();
    ctx.beginPath();
    ctx.rect(plotLeft, plotTop, plotW, plotH);
    ctx.clip();

    if (this.sampleCount >= 2) {
      // Target Pitch (subtle dotted warm amber when non-zero)
      this.strokeRingSeries(
        ctx,
        this.targetPitchBuf,
        plotLeft,
        plotW,
        yOf,
        'rgba(251, 146, 60, 0.58)',
        1.2,
        [2, 3],
      );
      // Target Roll (dashed amber)
      this.strokeRingSeries(
        ctx,
        this.targetRollBuf,
        plotLeft,
        plotW,
        yOf,
        '#f59e0b',
        1.5,
        [5, 3],
      );
      // Measured Pitch (emerald)
      this.strokeRingSeries(
        ctx,
        this.pitchBuf,
        plotLeft,
        plotW,
        yOf,
        '#22c55e',
        1.8,
      );
      // Measured Roll (cyan)
      this.strokeRingSeries(
        ctx,
        this.rollBuf,
        plotLeft,
        plotW,
        yOf,
        '#38bdf8',
        1.8,
      );
    }

    // Live top-right Step Response Metrics Badge whenever stepMetrics.active is true
    const sm = this.latest?.stepMetrics;
    if (sm && sm.active) {
      this.drawStepMetricsBadge(ctx, plotLeft + plotW - 4, plotTop + 4, sm);
    }

    ctx.restore();

    // Top legend strip
    const rVal = this.latest ? `${this.latest.rollDeg >= 0 ? '+' : ''}${this.latest.rollDeg.toFixed(1)}°` : '0.0°';
    const pVal = this.latest ? `${this.latest.pitchDeg >= 0 ? '+' : ''}${this.latest.pitchDeg.toFixed(1)}°` : '0.0°';
    const tgtDeg = this.latest
      ? Math.abs(this.latest.targetRollDeg) >= Math.abs(this.latest.targetPitchDeg)
        ? this.latest.targetRollDeg
        : this.latest.targetPitchDeg
      : 0;
    const tVal = `${tgtDeg >= 0 ? '+' : ''}${tgtDeg.toFixed(0)}°`;

    this.drawLegendItems(ctx, 8, 10, canvasW - 14, [
      { color: '#38bdf8', text: `Roll ${rVal}` },
      { color: '#22c55e', text: `Pitch ${pVal}` },
      { color: '#f59e0b', dashed: true, text: `Set ${tVal}` },
    ]);
  }

  private drawStepMetricsBadge(
    ctx: CanvasRenderingContext2D,
    rightX: number,
    topY: number,
    sm: StepResponseMetrics,
  ): void {
    const osText = `OS ${sm.overshootPct.toFixed(1)}%`;
    const riseText =
      sm.riseTimeMs !== null ? `${Math.round(sm.riseTimeMs)}ms` : '…';
    const settleText =
      sm.settlingTimeMs !== null ? `${Math.round(sm.settlingTimeMs)}ms` : '…';

    const line1 = `STEP ${sm.targetDeg >= 0 ? '+' : ''}${sm.targetDeg.toFixed(0)}° · ${osText}`;
    const line2 = `Rise ${riseText} · Settle ${settleText}`;

    ctx.font = `700 9.5px ${FONT_MONO}`;
    const w1 = ctx.measureText(line1).width;
    ctx.font = `600 9px ${FONT_MONO}`;
    const w2 = ctx.measureText(line2).width;

    const boxW = Math.ceil(Math.max(w1, w2)) + 12;
    const boxH = 29;
    const bx = rightX - boxW;
    const by = topY;

    ctx.fillStyle = 'rgba(11, 18, 32, 0.90)';
    drawRoundedRectPath(ctx, bx, by, boxW, boxH, 5);
    ctx.fill();

    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const osColor =
      sm.overshootPct > 28
        ? '#ef4444'
        : sm.overshootPct > 16
          ? '#f59e0b'
          : '#22c55e';

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 9.5px ${FONT_MONO}`;
    ctx.fillStyle = osColor;
    ctx.fillText(line1, bx + 6, by + 4);

    ctx.font = `600 9px ${FONT_MONO}`;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(line2, bx + 6, by + 16);
  }

  private drawBatteryMode(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    plotLeft: number,
    plotTop: number,
    plotW: number,
    plotH: number,
  ): void {
    // Expanded 2.50V..4.45V range so 4.35V LiHV packs plot cleanly without top clipping
    const minV = 2.5;
    const maxV = 4.45;

    let peakAmps = 7.5;
    for (let k = 0; k < this.sampleCount; k++) {
      peakAmps = Math.max(peakAmps, this.currentBuf[this.bufIndex(k)]);
    }
    const maxAmps = peakAmps > 7.8 ? 12.0 : 8.0;

    const yVolt = (v: number): number => {
      const norm = (clamp(v, minV, maxV) - minV) / (maxV - minV);
      return plotTop + plotH * (1 - norm);
    };
    const yAmp = (a: number): number => {
      const norm = clamp(a, 0, maxAmps) / maxAmps;
      return plotTop + plotH * (1 - norm);
    };

    const warnY = yVolt(3.45);
    const cutoffY = yVolt(3.15);

    // Left Voltage Axis Labels (2.5V .. 4.45V)
    ctx.font = `600 9px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.textBaseline = 'top';
    ctx.fillText('4.4V', plotLeft - 4, plotTop - 1);
    ctx.fillStyle = '#f59e0b';
    ctx.textBaseline = 'middle';
    ctx.fillText('3.45', plotLeft - 4, warnY);
    ctx.fillStyle = '#94a3b8';
    ctx.textBaseline = 'bottom';
    ctx.fillText('2.5V', plotLeft - 4, plotTop + plotH + 1);

    // Right Current Secondary Axis Labels (0..8A or 0..12A for high-power builds)
    const plotRight = plotLeft + plotW;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.textBaseline = 'top';
    ctx.fillText(`${Math.round(maxAmps)}A`, plotRight + 4, plotTop - 1);
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(maxAmps * 0.5)}A`, plotRight + 4, plotTop + plotH * 0.5);
    ctx.textBaseline = 'bottom';
    ctx.fillText('0A', plotRight + 4, plotTop + plotH + 1);

    ctx.save();
    ctx.beginPath();
    ctx.rect(plotLeft, plotTop, plotW, plotH);
    ctx.clip();

    // Horizontal threshold lines: 3.45V WARN & 3.15V CUTOFF (+ subtle 4.35V LiHV guide if active)
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1;

    if (this.latest?.isLiHv) {
      const lihvY = Math.round(yVolt(4.35)) + 0.5;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.30)';
      ctx.beginPath();
      ctx.moveTo(plotLeft, lihvY);
      ctx.lineTo(plotRight, lihvY);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(245, 158, 11, 0.62)';
    ctx.beginPath();
    ctx.moveTo(plotLeft, Math.round(warnY) + 0.5);
    ctx.lineTo(plotRight, Math.round(warnY) + 0.5);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
    ctx.beginPath();
    ctx.moveTo(plotLeft, Math.round(cutoffY) + 0.5);
    ctx.lineTo(plotRight, Math.round(cutoffY) + 0.5);
    ctx.stroke();
    ctx.restore();

    // Threshold micro-labels inside plot left
    ctx.font = `700 8.5px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.fillText('3.45V WARN', plotLeft + 4, warnY - 1);
    ctx.fillStyle = 'rgba(248, 113, 113, 0.90)';
    ctx.fillText('3.15V CUTOFF', plotLeft + 4, cutoffY - 1);

    if (this.sampleCount >= 2) {
      // Current area fill + cyan trace (secondary axis)
      ctx.beginPath();
      const firstX = this.sampleX(0, plotLeft, plotW);
      const lastX = this.sampleX(this.sampleCount - 1, plotLeft, plotW);
      ctx.moveTo(firstX, plotTop + plotH);
      for (let k = 0; k < this.sampleCount; k++) {
        const idx = this.bufIndex(k);
        ctx.lineTo(this.sampleX(k, plotLeft, plotW), yAmp(this.currentBuf[idx]));
      }
      ctx.lineTo(lastX, plotTop + plotH);
      ctx.closePath();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.10)';
      ctx.fill();

      this.strokeRingSeries(
        ctx,
        this.currentBuf,
        plotLeft,
        plotW,
        yAmp,
        '#38bdf8',
        1.45,
      );

      // Open-circuit 1S LiPo/LiHV voltage (dim dashed)
      this.strokeRingSeries(
        ctx,
        this.vbatOpenBuf,
        plotLeft,
        plotW,
        yVolt,
        'rgba(203, 213, 225, 0.52)',
        1.25,
        [4, 3],
      );

      // Loaded terminal voltage (green >= 3.45V -> amber < 3.45V -> red < 3.15V)
      const grad = ctx.createLinearGradient(0, plotTop, 0, plotTop + plotH);
      const warnStop = clamp((warnY - plotTop) / plotH, 0.02, 0.96);
      const cutStop = clamp((cutoffY - plotTop) / plotH, warnStop + 0.02, 0.99);
      grad.addColorStop(0, '#22c55e');
      grad.addColorStop(Math.max(0, warnStop - 0.015), '#22c55e');
      grad.addColorStop(Math.min(1, warnStop + 0.015), '#f59e0b');
      grad.addColorStop(Math.max(0, cutStop - 0.015), '#f59e0b');
      grad.addColorStop(Math.min(1, cutStop + 0.015), '#ef4444');
      grad.addColorStop(1, '#ef4444');

      this.strokeRingSeries(
        ctx,
        this.vbatLoadedBuf,
        plotLeft,
        plotW,
        yVolt,
        grad,
        2.0,
      );
    }

    // Subtle top-right Est. Hover / SoC corner readout pill
    if (this.latest) {
      const remMin = computeRemainingFlightMin(
        this.latest.estHoverFlightMin,
        this.latest.socPct,
        this.latest.batteryId,
      );
      const estTag =
        remMin === null ? 'BENCH ∞' : `Est.Hover ${remMin.toFixed(1)}m`;
      const chemPrefix = this.latest.isLiHv ? 'LiHV · ' : '';
      const badgeText = `${chemPrefix}SoC ${Math.round(this.latest.socPct)}% · ${estTag}`;

      ctx.font = `600 8.5px ${FONT_MONO}`;
      const bw = Math.ceil(ctx.measureText(badgeText).width) + 10;
      const bh = 15;
      const bx = plotRight - bw - 3;
      const by = plotTop + 3;

      ctx.fillStyle = 'rgba(11, 18, 32, 0.84)';
      drawRoundedRectPath(ctx, bx, by, bw, bh, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle =
        remMin !== null && remMin < 1.2
          ? '#fca5a5'
          : this.latest.socPct < 25
            ? '#fde68a'
            : '#cbd5e1';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, bx + 5, by + bh * 0.5 + 0.5);
    }

    ctx.restore();

    const vb = this.latest?.vbatLoadedVolts ?? 0;
    const vo = this.latest?.vbatOpenVolts ?? 0;
    const amps = this.latest?.currentAmps ?? 0;
    const vbColor =
      vb > 0 && vb < 3.15 ? '#ef4444' : vb > 0 && vb < 3.45 ? '#f59e0b' : '#22c55e';

    this.drawLegendItems(ctx, 8, 10, canvasW - 14, [
      { color: vbColor, text: `Vbat ${vb.toFixed(2)}V` },
      { color: '#94a3b8', dashed: true, text: `OCV ${vo.toFixed(2)}V` },
      { color: '#38bdf8', text: `${amps.toFixed(2)}A` },
    ]);
  }

  private drawSensorsMode(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    plotLeft: number,
    plotTop: number,
    plotW: number,
    plotH: number,
  ): void {
    // Auto-range cleanly between 200cm indoor hover view and 300cm extended LiDAR view
    let peakCm = 180;
    for (let k = 0; k < this.sampleCount; k++) {
      const idx = this.bufIndex(k);
      peakCm = Math.max(peakCm, this.altCmBuf[idx]);
      const lidar = this.tfLunaCmBuf[idx];
      if (lidar >= 0 && lidar <= 300) {
        peakCm = Math.max(peakCm, lidar);
      }
    }
    const maxCm = peakCm > 195 ? 300 : 200;
    const brakeCm = this.latest?.obstacleBrakeCm ?? 65;

    const yCm = (cm: number): number => {
      const norm = clamp(cm, 0, maxCm) / maxCm;
      return plotTop + plotH * (1 - norm);
    };

    const brakeY = yCm(brakeCm);

    // Left Y-axis cm labels
    ctx.font = `600 9px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.textBaseline = 'top';
    ctx.fillText(`${maxCm}`, plotLeft - 4, plotTop - 1);
    ctx.fillStyle = '#f97316';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(brakeCm)}`, plotLeft - 4, brakeY);
    ctx.fillStyle = '#94a3b8';
    ctx.textBaseline = 'bottom';
    ctx.fillText('0cm', plotLeft - 4, plotTop + plotH + 1);

    ctx.save();
    ctx.beginPath();
    ctx.rect(plotLeft, plotTop, plotW, plotH);
    ctx.clip();

    // 65cm BRAKE threshold line
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotLeft, Math.round(brakeY) + 0.5);
    ctx.lineTo(plotLeft + plotW, Math.round(brakeY) + 0.5);
    ctx.stroke();
    ctx.restore();

    ctx.font = `700 8.5px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(248, 113, 113, 0.90)';
    ctx.fillText(`${Math.round(brakeCm)}cm BRAKE`, plotLeft + 4, brakeY - 1);

    if (this.sampleCount >= 2) {
      // VL53L0X Altitude Target (dashed green when enableVl53l0x is active)
      ctx.save();
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      let penDown = false;
      for (let k = 0; k < this.sampleCount; k++) {
        const idx = this.bufIndex(k);
        if (this.altHoldActiveBuf[idx] === 1) {
          const px = this.sampleX(k, plotLeft, plotW);
          const py = yCm(this.altTargetCmBuf[idx]);
          if (!penDown) {
            ctx.moveTo(px, py);
            penDown = true;
          } else {
            ctx.lineTo(px, py);
          }
        } else {
          penDown = false;
        }
      }
      ctx.stroke();
      ctx.restore();

      // Altitude AGL in cm (cyan)
      this.strokeRingSeries(
        ctx,
        this.altCmBuf,
        plotLeft,
        plotW,
        yCm,
        '#38bdf8',
        1.8,
      );

      // TF-Luna Forward LiDAR in cm (orange >= brakeCm, red < brakeCm; skips null/-1 gaps)
      const lidarGrad = ctx.createLinearGradient(0, plotTop, 0, plotTop + plotH);
      const brakeStop = clamp((brakeY - plotTop) / plotH, 0.04, 0.96);
      lidarGrad.addColorStop(0, '#f97316');
      lidarGrad.addColorStop(Math.max(0, brakeStop - 0.015), '#f97316');
      lidarGrad.addColorStop(Math.min(1, brakeStop + 0.015), '#ef4444');
      lidarGrad.addColorStop(1, '#ef4444');

      ctx.save();
      ctx.strokeStyle = lidarGrad;
      ctx.lineWidth = 1.85;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let lidarPenDown = false;
      for (let k = 0; k < this.sampleCount; k++) {
        const idx = this.bufIndex(k);
        const dist = this.tfLunaCmBuf[idx];
        if (dist >= 0) {
          const px = this.sampleX(k, plotLeft, plotW);
          const py = yCm(dist);
          if (!lidarPenDown) {
            ctx.moveTo(px, py);
            lidarPenDown = true;
          } else {
            ctx.lineTo(px, py);
          }
        } else {
          lidarPenDown = false;
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    const altCm = this.latest ? Math.round(this.latest.altCm) : 0;
    const tgtText =
      this.latest && this.latest.enableVl53l0x
        ? `Tgt ${Math.round(this.latest.altTargetCm)}cm`
        : 'ToF OFF';
    const lidarDist = this.latest?.tfLunaDistCm ?? null;
    const lidarText =
      lidarDist !== null ? `LiDAR ${Math.round(lidarDist)}cm` : 'LiDAR --';
    const lidarCol =
      lidarDist !== null && lidarDist < brakeCm ? '#ef4444' : '#f97316';

    this.drawLegendItems(ctx, 8, 10, canvasW - 14, [
      { color: '#38bdf8', text: `Alt ${altCm}cm` },
      { color: '#22c55e', dashed: true, text: tgtText },
      { color: lidarCol, text: lidarText },
    ]);
  }

  /**
   * 2D Top-Down Polar LiDAR Radar (LDROBOT LD19 / D300 360° 10 Hz Scan + 2D Repulsion Vector).
   * Up = Drone Nose (0°), Right = +X (90°), Down = Rear (180°), Left = -X (270°).
   */
  private drawOmniRadarMode(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
  ): void {
    const snap = this.latest;
    const omniOn = Boolean(snap?.enableOmniLidar);
    const brakeCm = Math.max(30, snap?.omniBrakeCm ?? 85);
    const maxRangeCm = 350; // 3.5 m crisp indoor/obstacle radar display radius

    // Left circular radar display + right telemetry readout column (plenty of left margin for 270° tag!)
    const radarR = Math.max(26, Math.min(h * 0.39, w * 0.22));
    const cx = Math.max(radarR + 24, w * 0.29);
    const cy = h * 0.51;

    // Radar disc backdrop
    ctx.save();
    ctx.fillStyle = '#040914';
    ctx.beginPath();
    ctx.arc(cx, cy, radarR, 0, Math.PI * 2);
    ctx.fill();

    // Concentric range rings (1m, 2m, 3.5m)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1;
    for (const rCm of [100, 200, 350]) {
      const rr = (rCm / maxRangeCm) * radarR;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshair axes (0° Nose UP, 90° Right, 180° Rear, 270° Left)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - radarR);
    ctx.lineTo(cx, cy + radarR);
    ctx.moveTo(cx - radarR, cy);
    ctx.lineTo(cx + radarR, cy);
    ctx.stroke();

    // Dashed Safety Bubble Circle (R = omniBrakeCm)
    const brakeR = clamp((brakeCm / maxRangeCm) * radarR, 6, radarR);
    ctx.save();
    ctx.setLineDash([3, 2]);
    ctx.strokeStyle = snap?.omniBraking
      ? 'rgba(239, 68, 68, 0.92)'
      : 'rgba(245, 158, 11, 0.62)';
    ctx.lineWidth = snap?.omniBraking ? 1.5 : 1.0;
    ctx.beginPath();
    ctx.arc(cx, cy, brakeR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (omniOn && snap && snap.omniScanCm.length > 0) {
      // Rotating 10 Hz LD19 sweep wedge
      const sweepAngle = ((snap.timeSec * Math.PI * 2 * 1.4) % (Math.PI * 2));
      ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radarR, sweepAngle - Math.PI / 2 - 0.45, sweepAngle - Math.PI / 2);
      ctx.closePath();
      ctx.fill();

      // Filled translucent 360° free-space scan polygon
      const n = snap.omniScanCm.length;
      const stepRad = (Math.PI * 2) / n;
      ctx.beginPath();
      for (let k = 0; k < n; k++) {
        const d = Math.min(snap.omniScanCm[k], maxRangeCm);
        const rr = (d / maxRangeCm) * radarR;
        const a = k * stepRad;
        const px = cx + Math.sin(a) * rr;
        const py = cy - Math.cos(a) * rr;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = snap.omniBraking
        ? 'rgba(239, 68, 68, 0.10)'
        : 'rgba(6, 182, 212, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Individual obstacle hit dots colored by proximity
      for (let k = 0; k < n; k++) {
        const rawD = snap.omniScanCm[k];
        if (rawD >= 1180) continue;
        const clampedD = Math.min(rawD, maxRangeCm);
        const rr = (clampedD / maxRangeCm) * radarR;
        const a = k * stepRad;
        const px = cx + Math.sin(a) * rr;
        const py = cy - Math.cos(a) * rr;
        ctx.fillStyle =
          rawD < brakeCm
            ? '#ef4444'
            : rawD < brakeCm * 1.45
              ? '#f59e0b'
              : '#22d3ee';
        ctx.beginPath();
        ctx.arc(px, py, rawD < brakeCm ? 2.6 : 1.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2D Repulsion Vector Arrow when omniBraking is active
      if (snap.omniBraking) {
        // +repRoll pushes right (+X), +repPitch pushes backward (+Y on top-down radar)
        const vLen = Math.hypot(snap.omniRepulseRollDeg, snap.omniRepulsePitchDeg);
        if (vLen > 0.5) {
          const arrowLen = clamp((vLen / 16.5) * (radarR * 0.65), 10, radarR * 0.68);
          const ax = cx + (snap.omniRepulseRollDeg / vLen) * arrowLen;
          const ay = cy + (snap.omniRepulsePitchDeg / vLen) * arrowLen;
          ctx.strokeStyle = '#fb923c';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(ax, ay);
          ctx.stroke();
          ctx.fillStyle = '#fb923c';
          ctx.beginPath();
          ctx.arc(ax, ay, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Center Drone Quad-X Icon + Nose Indicator
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy - 4);
    ctx.lineTo(cx + 4, cy + 4);
    ctx.moveTo(cx + 4, cy - 4);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.stroke();
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx - 2.6, cy - 3);
    ctx.lineTo(cx + 2.6, cy - 3);
    ctx.closePath();
    ctx.fill();

    // Cardinal direction tags
    ctx.font = `700 8px ${FONT_MONO}`;
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('0°', cx, cy - radarR - 1);
    ctx.textBaseline = 'top';
    ctx.fillText('180°', cx, cy + radarR + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('90°', cx + radarR + 3, cy);
    ctx.textAlign = 'right';
    ctx.fillText('270°', cx - radarR - 3, cy);

    // Right-hand telemetry readout column
    const infoX = Math.max(cx + radarR + 22, w * 0.58);
    const colW = Math.max(84, w - infoX - 6);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    // Header badge
    const statusText = !omniOn
      ? 'LD19 OFF'
      : snap?.omniBraking
        ? '⚠ 360° BRAKE'
        : '◎ LD19 10Hz';
    const badgeCol = !omniOn ? '#64748b' : snap?.omniBraking ? '#ef4444' : '#22d3ee';
    ctx.fillStyle = !omniOn
      ? 'rgba(30, 41, 59, 0.8)'
      : snap?.omniBraking
        ? 'rgba(127, 29, 29, 0.85)'
        : 'rgba(8, 51, 68, 0.85)';
    drawRoundedRectPath(ctx, infoX, 10, colW, 18, 4);
    ctx.fill();
    ctx.strokeStyle = badgeCol;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `700 9.5px ${FONT_MONO}`;
    ctx.fillStyle = !omniOn ? '#94a3b8' : snap?.omniBraking ? '#fecaca' : '#67e8f9';
    ctx.fillText(statusText, infoX + 6, 14);

    // Closest obstacle readout
    const minD = snap?.omniMinDistCm ?? null;
    const minA = snap?.omniMinAngleDeg ?? null;
    ctx.font = `600 8.5px ${FONT_MONO}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('CLOSEST', infoX, 34);
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle =
      minD !== null && minD < brakeCm
        ? '#f87171'
        : minD !== null && minD < brakeCm * 1.45
          ? '#fbbf24'
          : '#e2e8f0';
    ctx.fillText(
      omniOn && minD !== null && minA !== null
        ? `${Math.round(minD)}cm @${Math.round(minA)}°`
        : omniOn
          ? 'CLEAR >12m'
          : '--',
      infoX,
      45,
    );

    ctx.font = `600 8.5px ${FONT_MONO}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`BUBBLE ${Math.round(brakeCm)}cm`, infoX, 64);

    ctx.fillText('REPULSE R/P', infoX, 80);
    ctx.font = `700 9.5px ${FONT_MONO}`;
    ctx.fillStyle = snap?.omniBraking ? '#fb923c' : '#cbd5e1';
    const rR = snap?.omniRepulseRollDeg ?? 0;
    const rP = snap?.omniRepulsePitchDeg ?? 0;
    ctx.fillText(
      omniOn
        ? `${rR >= 0 ? '+' : ''}${rR.toFixed(1)}° / ${rP >= 0 ? '+' : ''}${rP.toFixed(1)}°`
        : 'เปิดในแท็บจูน',
      infoX,
      92,
    );

    ctx.font = `600 8px ${FONT_MONO}`;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.fillText('36-RAY • 3.5m', infoX, h - 14);
    ctx.restore();
  }

  private strokeRingSeries(
    ctx: CanvasRenderingContext2D,
    buf: Float32Array,
    plotLeft: number,
    plotW: number,
    yMapper: (v: number) => number,
    strokeStyle: string | CanvasGradient,
    lineWidth: number,
    dash?: number[],
  ): void {
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (dash) {
      ctx.setLineDash(dash);
    }
    ctx.beginPath();
    for (let k = 0; k < this.sampleCount; k++) {
      const idx = this.bufIndex(k);
      const px = this.sampleX(k, plotLeft, plotW);
      const py = yMapper(buf[idx]);
      if (k === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawLegendItems(
    ctx: CanvasRenderingContext2D,
    startX: number,
    centerY: number,
    maxWidth: number,
    items: ReadonlyArray<{ color: string; text: string; dashed?: boolean }>,
  ): void {
    ctx.save();
    ctx.font = `700 10px ${FONT_MONO}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    let x = startX;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (x > startX + maxWidth - 40) break;

      if (item.dashed) {
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, centerY);
        ctx.lineTo(x + 4, centerY);
        ctx.moveTo(x + 6, centerY);
        ctx.lineTo(x + 10, centerY);
        ctx.stroke();
        x += 13;
      } else {
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(x + 3.5, centerY, 3.2, 0, Math.PI * 2);
        ctx.fill();
        x += 10;
      }

      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(item.text, x, centerY + 0.5);
      x += ctx.measureText(item.text).width + 10;
    }
    ctx.restore();
  }
}

// ============================================================================
// 2. Full-Viewport Fighter-Jet / Betaflight FPV OSD HUD Renderer
// ============================================================================

export interface SimFpvHudOptions {
  canvas: HTMLCanvasElement;
  chaseOsdEnabled?: boolean;
}

const CARDINAL_LABELS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

export class SimFpvHudRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private resizeObserver: ResizeObserver | null = null;

  private visible = true;
  public chaseOsdEnabled: boolean;
  private disposed = false;

  constructor(canvasOrOptions: HTMLCanvasElement | SimFpvHudOptions) {
    if (isCanvasElement(canvasOrOptions)) {
      this.canvas = canvasOrOptions;
      this.chaseOsdEnabled = false;
    } else {
      this.canvas = canvasOrOptions.canvas;
      this.chaseOsdEnabled = Boolean(canvasOrOptions.chaseOsdEnabled);
    }

    // Never block pointer interaction on the underlying 3D viewport or UI panels
    this.canvas.style.pointerEvents = 'none';
    this.ctx = this.canvas.getContext('2d');

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.disposed && !this.visible) {
          this.clear();
        }
      });
      this.resizeObserver.observe(this.canvas);
    }
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.canvas.style.display = visible ? 'block' : 'none';
    if (!visible) {
      this.clear();
    }
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setChaseOsdEnabled(enabled: boolean): void {
    this.chaseOsdEnabled = enabled;
    if (!enabled) {
      this.clear();
    }
  }

  public shouldRenderForCamera(cameraMode: SimCameraMode): boolean {
    if (!this.visible) return false;
    if (cameraMode === 'fpv') return true;
    if (cameraMode === 'chase' && this.chaseOsdEnabled) return true;
    return false;
  }

  public clear(): void {
    if (!this.ctx) return;
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
  }

  public resize(): void {
    if (this.ctx) {
      syncCanvasDpi(this.canvas, this.ctx, 1280, 800);
    }
  }

  /**
   * Renders the full-viewport transparent Fighter / Betaflight OSD overlay.
   * Shows automatically in `'fpv'` mode and optionally in `'chase'` when `chaseOsdEnabled`
   * (or when `forceShow` is true).
   */
  public render(
    state: SimState,
    config: SimConfig,
    cameraMode: SimCameraMode = 'fpv',
    forceShow = false,
  ): void {
    if (this.disposed || !this.ctx) return;

    if (!forceShow && !this.shouldRenderForCamera(cameraMode)) {
      this.clear();
      return;
    }

    const ctx = this.ctx;
    const { width: w, height: h } = syncCanvasDpi(this.canvas, ctx, 1280, 800);
    ctx.clearRect(0, 0, w, h);

    // Safe central HUD collimator box: avoids top header (~68px), side panels (~320px),
    // and bottom flight dock (~90px) at 1280x800, 1440x900, and mobile viewports.
    const cx = w * 0.5;
    const cy = h * 0.5 - 6;
    const hudHalfW = clamp(Math.min(w * 0.19, (w - 660) * 0.44), 135, 255);
    const hudHalfH = clamp(Math.min(h * 0.22, (h - 240) * 0.36), 105, 185);

    const nowMs =
      typeof performance !== 'undefined' ? performance.now() : state.timeSec * 1000;
    const blinkFast = Math.floor(nowMs / 190) % 2 === 0;
    const hudGreen = '#38bdf8';
    const hudAccent = '#22c55e';

    // Subtle optical vignette in pure FPV camera mode
    if (cameraMode === 'fpv') {
      const vig = ctx.createRadialGradient(
        cx,
        cy,
        Math.min(w, h) * 0.34,
        cx,
        cy,
        Math.max(w, h) * 0.72,
      );
      vig.addColorStop(0, 'rgba(5, 8, 16, 0)');
      vig.addColorStop(1, 'rgba(3, 6, 14, 0.34)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.save();
    ctx.shadowColor = 'rgba(3, 7, 18, 0.88)';
    ctx.shadowBlur = 3;

    // 1. Artificial Horizon & ±10° / ±20° Pitch Ladder (rotating with -rollDeg, translating with pitchDeg)
    this.drawArtificialHorizon(
      ctx,
      cx,
      cy,
      hudHalfW * 0.82,
      hudHalfH * 0.9,
      state.rollDeg,
      state.pitchDeg,
      hudGreen,
      hudAccent,
    );

    // 2. Fixed Aircraft Boresight Reticle (- v -)
    this.drawBoresightReticle(ctx, cx, cy);

    // 3. Top Compass Heading Tape (N / E / S / W + yawDeg)
    this.drawCompassTape(
      ctx,
      cx,
      cy - hudHalfH - 26,
      hudHalfW * 1.45,
      state.yawDeg,
      cameraMode,
      config,
    );

    // 4. Left Speed & Throttle / Motor Output Ladder
    this.drawLeftSpeedThrottleBar(
      ctx,
      cx - hudHalfW - 14,
      cy,
      hudHalfH * 1.65,
      state,
    );

    // 5. Right Altitude AGL Ladder (cm + VL53L0X Lock Icon)
    this.drawRightAltitudeBar(
      ctx,
      cx + hudHalfW + 14,
      cy,
      hudHalfH * 1.65,
      state,
      config,
    );

    // 6. Central Proximity Radar Alert (`⚠ BRAKE < 65cm` or `◎ 360° OMNI BRAKE < 85cm`)
    if (
      state.tfLunaBraking ||
      (state.tfLunaDistCm !== null && state.tfLunaDistCm < 90)
    ) {
      this.drawProximityBrakeRadar(
        ctx,
        cx,
        cy + hudHalfH - 18,
        state,
        config,
        blinkFast,
      );
    } else if (
      config.enableOmniLidar &&
      (state.omniBraking ||
        (state.omniMinDistCm !== null &&
          state.omniMinDistCm < (config.omniBrakeCm || 85) * 1.25))
    ) {
      this.drawOmniProximityBanner(
        ctx,
        cx,
        cy + hudHalfH - 18,
        state,
        config,
        blinkFast,
      );
    }

    // 7. Bottom Betaflight OSD Telemetry Strip
    this.drawBottomOsdStrip(
      ctx,
      cx,
      cy + hudHalfH + 30,
      state,
      config,
      blinkFast,
    );

    ctx.restore();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.clear();
  }

  // ---------------------------------------------------------------------------
  // HUD Sub-Renderers
  // ---------------------------------------------------------------------------

  private drawArtificialHorizon(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    halfW: number,
    halfH: number,
    rollDeg: number,
    pitchDeg: number,
    horizonColor: string,
    climbColor: string,
  ): void {
    const pxPerDeg = halfH / 24;
    const rollRad = (-rollDeg * Math.PI) / 180;

    ctx.save();
    // Clip to HUD aperture circle/rounded-box so ladder lines never cross side tapes
    drawRoundedRectPath(
      ctx,
      cx - halfW,
      cy - halfH,
      halfW * 2,
      halfH * 2,
      24,
    );
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(rollRad);

    // Positive pitchDeg (nose UP) shifts the external horizon DOWN (+Y) on the FPV display
    const horizonY = pitchDeg * pxPerDeg;

    // Main split Artificial Horizon Line (0°)
    const gapHalf = 22;
    const lineHalf = halfW * 0.88;
    ctx.strokeStyle = horizonColor;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-lineHalf, horizonY);
    ctx.lineTo(-gapHalf, horizonY);
    ctx.moveTo(gapHalf, horizonY);
    ctx.lineTo(lineHalf, horizonY);
    // Horizon inward ticks
    ctx.moveTo(-gapHalf, horizonY);
    ctx.lineTo(-gapHalf, horizonY + 6);
    ctx.moveTo(gapHalf, horizonY);
    ctx.lineTo(gapHalf, horizonY + 6);
    ctx.stroke();

    // Pitch Ladder Rungs (±10°, ±20°, ±30°)
    const ladderDegs = [-30, -20, -10, 10, 20, 30];
    ctx.font = `700 9.5px ${FONT_MONO}`;
    ctx.textBaseline = 'middle';

    for (let i = 0; i < ladderDegs.length; i++) {
      const deg = ladderDegs[i];
      const y = (pitchDeg - deg) * pxPerDeg;
      if (Math.abs(y) > halfH + 18) continue;

      const isClimb = deg > 0;
      const rungHalf = Math.abs(deg) === 10 ? 44 : Math.abs(deg) === 20 ? 54 : 62;
      const innerGap = 15;
      const capDy = isClimb ? 6 : -6; // Climb caps point toward horizon (down), dive caps point toward horizon (up)

      ctx.save();
      ctx.strokeStyle = isClimb
        ? climbColor
        : 'rgba(251, 146, 60, 0.88)';
      ctx.lineWidth = 1.5;
      if (!isClimb) {
        ctx.setLineDash([5, 3]);
      }

      ctx.beginPath();
      ctx.moveTo(-rungHalf, y);
      ctx.lineTo(-innerGap, y);
      ctx.moveTo(innerGap, y);
      ctx.lineTo(rungHalf, y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(-rungHalf, y);
      ctx.lineTo(-rungHalf, y + capDy);
      ctx.moveTo(rungHalf, y);
      ctx.lineTo(rungHalf, y + capDy);
      ctx.stroke();

      ctx.fillStyle = isClimb ? '#bbf7d0' : '#fed7aa';
      const label = `${Math.abs(deg)}`;
      ctx.textAlign = 'right';
      ctx.fillText(label, -rungHalf - 5, y);
      ctx.textAlign = 'left';
      ctx.fillText(label, rungHalf + 5, y);
      ctx.restore();
    }

    ctx.restore();

    // Subtle upper bank-angle tick arc (-30°, -15°, 0°, +15°, +30°)
    const arcR = Math.min(halfW, halfH) * 0.88;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.lineWidth = 1.2;
    const bankTicks = [-45, -30, -15, 0, 15, 30, 45];
    for (let i = 0; i < bankTicks.length; i++) {
      const a = ((bankTicks[i] - 90) * Math.PI) / 180;
      const r0 = arcR;
      const r1 = bankTicks[i] === 0 ? arcR + 7 : arcR + 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
    // Live roll bank pointer triangle
    const clampedRoll = clamp(-rollDeg, -50, 50);
    const ptrAng = ((clampedRoll - 90) * Math.PI) / 180;
    ctx.rotate(ptrAng + Math.PI * 0.5);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -arcR + 2);
    ctx.lineTo(-4, -arcR + 9);
    ctx.lineTo(4, -arcR + 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawBoresightReticle(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
  ): void {
    ctx.save();
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Fighter "- W -" aircraft nose reference symbol
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy);
    ctx.lineTo(cx - 8, cy);
    ctx.lineTo(cx - 4, cy + 5);
    ctx.lineTo(cx, cy + 1);
    ctx.lineTo(cx + 4, cy + 5);
    ctx.lineTo(cx + 8, cy);
    ctx.lineTo(cx + 18, cy);
    ctx.stroke();
    ctx.restore();
  }

  private drawCompassTape(
    ctx: CanvasRenderingContext2D,
    cx: number,
    topY: number,
    tapeWidth: number,
    yawDeg: number,
    cameraMode: SimCameraMode,
    config: SimConfig,
  ): void {
    const heading = ((yawDeg % 360) + 360) % 360;
    const halfTape = tapeWidth * 0.5;
    const tapeH = 22;
    const pxPerDeg = tapeWidth / 110; // ±55° visible window

    ctx.save();
    // Translucent glass strip
    ctx.fillStyle = 'rgba(9, 13, 22, 0.68)';
    drawRoundedRectPath(ctx, cx - halfTape, topY, tapeWidth, tapeH, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Clip tick marks inside compass strip
    ctx.save();
    drawRoundedRectPath(ctx, cx - halfTape + 2, topY, tapeWidth - 4, tapeH, 4);
    ctx.clip();

    const baseStep = Math.floor((heading - 60) / 15) * 15;
    ctx.font = `700 10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (let deg = baseStep; deg <= heading + 60; deg += 15) {
      let delta = deg - heading;
      while (delta > 180) delta -= 360;
      while (delta < -180) delta += 360;

      const x = cx + delta * pxPerDeg;
      if (x < cx - halfTape - 10 || x > cx + halfTape + 10) continue;

      const normDeg = ((deg % 360) + 360) % 360;
      const cardinal = CARDINAL_LABELS[normDeg];
      const isMajor = normDeg % 45 === 0;

      ctx.strokeStyle = isMajor
        ? 'rgba(56, 189, 248, 0.80)'
        : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, topY + tapeH);
      ctx.lineTo(x, topY + tapeH - (isMajor ? 6 : 4));
      ctx.stroke();

      if (cardinal) {
        ctx.fillStyle =
          normDeg === 0
            ? '#f97316'
            : normDeg % 90 === 0
              ? '#f8fafc'
              : '#94a3b8';
        ctx.fillText(cardinal, x, topY + 3);
      } else if (normDeg % 30 === 0) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        ctx.font = `600 8.5px ${FONT_MONO}`;
        ctx.fillText(`${Math.round(normDeg / 10)}`, x, topY + 4);
        ctx.font = `700 10px ${FONT_MONO}`;
      }
    }
    ctx.restore();

    // Digital Heading Box & Center Lubber Caret above/below tape
    const hdgText = `${String(Math.round(heading) % 360).padStart(3, '0')}°`;
    const boxW = 46;
    const boxH = 16;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    drawRoundedRectPath(ctx, cx - boxW * 0.5, topY - boxH - 3, boxW, boxH, 4);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.font = `700 10.5px ${FONT_MONO}`;
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hdgText, cx, topY - boxH * 0.5 - 2.5);

    // Center pointer triangle on top edge of tape
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(cx, topY + 3);
    ctx.lineTo(cx - 4, topY - 2);
    ctx.lineTo(cx + 4, topY - 2);
    ctx.closePath();
    ctx.fill();

    // Subtle OSD mode & camera tilt tag on left of compass
    const camTilt = Math.round(config.fpvCameraTiltDeg ?? 12);
    ctx.font = `700 9px ${FONT_MONO}`;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.textAlign = 'right';
    ctx.fillText(
      cameraMode === 'fpv' ? `FPV CAM +${camTilt}°` : 'CHASE OSD',
      cx - halfTape - 8,
      topY + tapeH * 0.5,
    );

    ctx.restore();
  }

  private drawLeftSpeedThrottleBar(
    ctx: CanvasRenderingContext2D,
    rightEdgeX: number,
    cy: number,
    barH: number,
    state: SimState,
  ): void {
    const barW = 48;
    const x = rightEdgeX - barW;
    const topY = cy - barH * 0.5;

    const vx = state.velocityMmS[0];
    const vy = state.velocityMmS[1];
    const vz = state.velocityMmS[2];
    const speedMs = Math.hypot(vx, vy, vz) * 0.001;
    const avgMotor =
      (state.motorOutputs[0] +
        state.motorOutputs[1] +
        state.motorOutputs[2] +
        state.motorOutputs[3]) *
      0.25;
    const thrPct = clamp(avgMotor, 0, 1);

    ctx.save();
    // Ladder backdrop
    ctx.fillStyle = 'rgba(9, 13, 22, 0.66)';
    drawRoundedRectPath(ctx, x, topY, barW, barH, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Inner vertical THR gauge bar on right edge of left ladder
    const gaugeX = rightEdgeX - 8;
    const gaugeTop = topY + 8;
    const gaugeH = barH - 16;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
    ctx.fillRect(gaugeX, gaugeTop, 4, gaugeH);

    const fillH = gaugeH * thrPct;
    const thrGrad = ctx.createLinearGradient(0, gaugeTop + gaugeH, 0, gaugeTop);
    thrGrad.addColorStop(0, '#22c55e');
    thrGrad.addColorStop(0.65, '#f59e0b');
    thrGrad.addColorStop(1, '#ef4444');
    ctx.fillStyle = thrGrad;
    ctx.fillRect(gaugeX, gaugeTop + gaugeH - fillH, 4, fillH);

    // Tick marks along speed scale (0..5 m/s)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
      const ty = gaugeTop + gaugeH * (1 - i / 5);
      ctx.beginPath();
      ctx.moveTo(gaugeX - 5, ty);
      ctx.lineTo(gaugeX - 1, ty);
      ctx.stroke();
    }

    // Header label
    ctx.font = `700 8.5px ${FONT_MONO}`;
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('SPD / THR', x + 2, topY - 3);

    // Center digital speed box (`m/s`)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    drawRoundedRectPath(ctx, x - 4, cy - 13, barW - 2, 26, 4);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `700 10.5px ${FONT_MONO}`;
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${speedMs.toFixed(1)}`, x - 4 + (barW - 2) * 0.5, cy - 4);
    ctx.font = `600 8px ${FONT_MONO}`;
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('m/s', x - 4 + (barW - 2) * 0.5, cy + 7);

    // Bottom THR% + 4 mini motor bars
    ctx.font = `700 9.5px ${FONT_MONO}`;
    ctx.fillStyle = '#fb923c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`THR ${Math.round(thrPct * 100)}%`, x + barW * 0.5, topY + barH + 4);

    const mBaseY = topY + barH + 18;
    const mBarW = 9;
    const mGap = 3;
    const totalMW = 4 * mBarW + 3 * mGap;
    const mStartX = x + (barW - totalMW) * 0.5;
    for (let m = 0; m < 4; m++) {
      const mx = mStartX + m * (mBarW + mGap);
      const duty = clamp(state.motorOutputs[m], 0, 1);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
      ctx.fillRect(mx, mBaseY, mBarW, 12);
      ctx.fillStyle = m === 1 || m === 2 ? '#38bdf8' : '#f97316';
      const mh = Math.round(12 * duty);
      ctx.fillRect(mx, mBaseY + 12 - mh, mBarW, mh);
    }

    ctx.restore();
  }

  private drawRightAltitudeBar(
    ctx: CanvasRenderingContext2D,
    leftEdgeX: number,
    cy: number,
    barH: number,
    state: SimState,
    config: SimConfig,
  ): void {
    const barW = 54;
    const x = leftEdgeX;
    const topY = cy - barH * 0.5;
    const altCm = Math.max(0, state.altitudeAglMm * 0.1);
    const scaleMaxCm = 200;

    ctx.save();
    // Ladder backdrop
    ctx.fillStyle = 'rgba(9, 13, 22, 0.66)';
    drawRoundedRectPath(ctx, x, topY, barW, barH, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Header label
    ctx.font = `700 8.5px ${FONT_MONO}`;
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('ALT AGL', x + 2, topY - 3);

    // Vertical AGL fill strip on left inner edge
    const gaugeX = x + 4;
    const gaugeTop = topY + 8;
    const gaugeH = barH - 16;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
    ctx.fillRect(gaugeX, gaugeTop, 4, gaugeH);

    const altNorm = clamp(altCm / scaleMaxCm, 0, 1);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(
      gaugeX,
      gaugeTop + gaugeH * (1 - altNorm),
      4,
      gaugeH * altNorm,
    );

    // Tick marks at 0, 50, 100, 150, 200 cm
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
    for (let cm = 0; cm <= 200; cm += 50) {
      const ty = gaugeTop + gaugeH * (1 - cm / scaleMaxCm);
      ctx.beginPath();
      ctx.moveTo(gaugeX + 5, ty);
      ctx.lineTo(gaugeX + 10, ty);
      ctx.stroke();
    }

    // Target altitude caret bug when VL53L0X Altitude Hold is enabled
    if (config.enableVl53l0x) {
      const tgtCm = config.altTargetMm * 0.1;
      const tgtNorm = clamp(tgtCm / scaleMaxCm, 0, 1);
      const bugY = gaugeTop + gaugeH * (1 - tgtNorm);
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(x - 1, bugY);
      ctx.lineTo(x - 7, bugY - 4);
      ctx.lineTo(x - 7, bugY + 4);
      ctx.closePath();
      ctx.fill();
    }

    // Center digital AGL readout box (`cm`)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    drawRoundedRectPath(ctx, x + 8, cy - 13, barW - 4, 26, 4);
    ctx.fill();
    ctx.strokeStyle = config.enableVl53l0x && state.vl53l0xValid ? '#22c55e' : '#38bdf8';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `700 10.5px ${FONT_MONO}`;
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const boxCenterX = x + 8 + (barW - 4) * 0.5;
    ctx.fillText(`${Math.round(altCm)}`, boxCenterX, cy - 4);
    ctx.font = `600 8px ${FONT_MONO}`;
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('cm', boxCenterX, cy + 7);

    // VL53L0X ToF Laser Lock Badge underneath ladder
    const pillY = topY + barH + 5;
    const locked = config.enableVl53l0x && state.vl53l0xValid;
    const tofOn = config.enableVl53l0x;

    ctx.fillStyle = locked
      ? 'rgba(5, 46, 22, 0.88)'
      : tofOn
        ? 'rgba(69, 26, 3, 0.85)'
        : 'rgba(15, 23, 42, 0.78)';
    drawRoundedRectPath(ctx, x - 4, pillY, barW + 14, 18, 4);
    ctx.fill();
    ctx.strokeStyle = locked
      ? '#22c55e'
      : tofOn
        ? '#f59e0b'
        : 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `700 8.5px ${FONT_MONO}`;
    ctx.fillStyle = locked ? '#86efac' : tofOn ? '#fde68a' : '#94a3b8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lockIcon = locked ? '◈ VL53L0X' : tofOn ? '◇ VL53L0X' : 'VL53 OFF';
    ctx.fillText(lockIcon, x - 4 + (barW + 14) * 0.5, pillY + 9);

    ctx.restore();
  }

  private drawProximityBrakeRadar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    centerY: number,
    state: SimState,
    config: SimConfig,
    blinkFast: boolean,
  ): void {
    const brakeCm = Math.round(config.obstacleBrakeCm || 65);
    const distCm = state.tfLunaDistCm !== null ? Math.round(state.tfLunaDistCm) : brakeCm;
    const isCritical = state.tfLunaBraking || distCm < brakeCm;

    const bannerW = 246;
    const bannerH = 34;
    const bx = cx - bannerW * 0.5;
    const by = centerY - bannerH * 0.5;

    ctx.save();
    const bgAlpha = isCritical ? (blinkFast ? 0.92 : 0.62) : 0.84;
    ctx.fillStyle = isCritical
      ? `rgba(69, 10, 10, ${bgAlpha})`
      : `rgba(69, 26, 3, ${bgAlpha})`;
    drawRoundedRectPath(ctx, bx, by, bannerW, bannerH, 7);
    ctx.fill();

    ctx.strokeStyle = isCritical
      ? blinkFast
        ? '#ef4444'
        : '#f97316'
      : '#f59e0b';
    ctx.lineWidth = isCritical ? 1.8 : 1.3;
    ctx.stroke();

    // Alert headline explicitly showing `⚠ BRAKE < 65cm`
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = isCritical
      ? blinkFast
        ? '#fecaca'
        : '#fca5a5'
      : '#fde68a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `⚠ BRAKE < ${brakeCm}cm • ${distCm}cm`,
      cx,
      by + 5,
    );

    // Proximity radar progress bar (0..90cm)
    const barPad = 14;
    const barX = bx + barPad;
    const barY = by + 22;
    const barW = bannerW - barPad * 2;
    const barH = 6;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    drawRoundedRectPath(ctx, barX, barY, barW, barH, 3);
    ctx.fill();

    const closeness = clamp(1 - distCm / 95, 0.08, 1);
    ctx.fillStyle = isCritical ? '#ef4444' : '#f59e0b';
    drawRoundedRectPath(ctx, barX, barY, barW * closeness, barH, 3);
    ctx.fill();

    // 65cm threshold notch on radar bar
    const threshFrac = clamp(1 - brakeCm / 95, 0, 1);
    const tx = barX + barW * threshFrac;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tx, barY - 1);
    ctx.lineTo(tx, barY + barH + 1);
    ctx.stroke();

    ctx.restore();
  }

  private drawOmniProximityBanner(
    ctx: CanvasRenderingContext2D,
    cx: number,
    centerY: number,
    state: SimState,
    config: SimConfig,
    blinkFast: boolean,
  ): void {
    const brakeCm = Math.round(config.omniBrakeCm || 85);
    const distCm = state.omniMinDistCm !== null ? Math.round(state.omniMinDistCm) : brakeCm;
    const angDeg = state.omniMinAngleDeg !== null ? Math.round(state.omniMinAngleDeg) : 0;
    const isCritical = state.omniBraking || distCm < brakeCm;

    const bannerW = 264;
    const bannerH = 34;
    const bx = cx - bannerW * 0.5;
    const by = centerY - bannerH * 0.5;

    ctx.save();
    const bgAlpha = isCritical ? (blinkFast ? 0.92 : 0.66) : 0.84;
    ctx.fillStyle = isCritical
      ? `rgba(69, 10, 10, ${bgAlpha})`
      : `rgba(8, 51, 68, ${bgAlpha})`;
    drawRoundedRectPath(ctx, bx, by, bannerW, bannerH, 7);
    ctx.fill();

    ctx.strokeStyle = isCritical
      ? blinkFast
        ? '#ef4444'
        : '#fb923c'
      : '#22d3ee';
    ctx.lineWidth = isCritical ? 1.8 : 1.3;
    ctx.stroke();

    ctx.font = `700 10.5px ${FONT_MONO}`;
    ctx.fillStyle = isCritical
      ? blinkFast
        ? '#fecaca'
        : '#fca5a5'
      : '#67e8f9';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `◎ 360° OMNI < ${brakeCm}cm • ${distCm}cm @ ${angDeg}°`,
      cx,
      by + 5,
    );

    const barPad = 14;
    const barX = bx + barPad;
    const barY = by + 22;
    const barW = bannerW - barPad * 2;
    const barH = 6;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    drawRoundedRectPath(ctx, barX, barY, barW, barH, 3);
    ctx.fill();

    const maxSpan = brakeCm * 1.45;
    const closeness = clamp(1 - distCm / maxSpan, 0.08, 1);
    ctx.fillStyle = isCritical ? '#ef4444' : '#22d3ee';
    drawRoundedRectPath(ctx, barX, barY, barW * closeness, barH, 3);
    ctx.fill();

    const threshFrac = clamp(1 - brakeCm / maxSpan, 0, 1);
    const tx = barX + barW * threshFrac;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tx, barY - 1);
    ctx.lineTo(tx, barY + barH + 1);
    ctx.stroke();
    ctx.restore();
  }

  private drawBottomOsdStrip(
    ctx: CanvasRenderingContext2D,
    cx: number,
    topY: number,
    state: SimState,
    config: SimConfig,
    blinkFast: boolean,
  ): void {
    // 1. Arm / Failsafe Status Segment
    let statusText: string;
    let statusBg: string;
    let statusBorder: string;
    let statusColor: string;

    if (state.failsafeReason) {
      statusText = `FAILSAFE: ${state.failsafeReason.toUpperCase()}`;
      statusBg = blinkFast ? 'rgba(127, 29, 29, 0.92)' : 'rgba(69, 10, 10, 0.78)';
      statusBorder = '#ef4444';
      statusColor = '#fecaca';
    } else if (state.isArmed) {
      const mins = Math.floor(state.timeSec / 60);
      const secs = (state.timeSec % 60).toFixed(1).padStart(4, '0');
      statusText = `ARMED • ${String(mins).padStart(2, '0')}:${secs}`;
      statusBg = 'rgba(5, 46, 22, 0.86)';
      statusBorder = '#22c55e';
      statusColor = '#86efac';
    } else if (state.lastArmRejectReason) {
      statusText = `DISARMED (${state.lastArmRejectReason})`;
      statusBg = 'rgba(69, 26, 3, 0.86)';
      statusBorder = '#f59e0b';
      statusColor = '#fde68a';
    } else {
      statusText = 'DISARMED';
      statusBg = 'rgba(15, 23, 42, 0.84)';
      statusBorder = 'rgba(148, 163, 184, 0.42)';
      statusColor = '#cbd5e1';
    }

    // 2. VBAT Segment (`3.82V • 2.4A • 88%`)
    const vb = state.vbatLoadedVolts;
    const vbatText = `${vb.toFixed(2)}V • ${state.currentAmps.toFixed(1)}A • ${Math.round(state.socPct)}%`;
    const isCritBat = vb > 0 && vb < 3.15;
    const isWarnBat = state.lowBatWarn || (vb > 0 && vb < 3.45);
    const vbatBorder = isCritBat
      ? '#ef4444'
      : isWarnBat
        ? '#f59e0b'
        : 'rgba(56, 189, 248, 0.42)';
    const vbatColor = isCritBat
      ? blinkFast
        ? '#fecaca'
        : '#f87171'
      : isWarnBat
        ? '#fde68a'
        : '#f8fafc';

    // 3. TWR & Remaining Flight Endurance (`EST <X.X>m`) Segment
    const remMin = computeRemainingFlightMin(
      state.estHoverFlightMin,
      state.socPct,
      config.batteryId,
    );
    const estText = remMin === null ? 'EST ∞ DC' : `EST ${remMin.toFixed(1)}m`;
    const twrEnduranceText = `TWR ${state.twrMax.toFixed(2)}:1 • ${estText}`;
    const twrColor =
      state.twrMax < 1.35 || (remMin !== null && remMin < 1.0)
        ? '#f87171'
        : state.twrMax < 1.65 || (remMin !== null && remMin < 2.0)
          ? '#fbbf24'
          : '#38bdf8';

    // 4. Active Parametric Build Motor / Prop Tag (`8520 • 55×2B`)
    const buildText = formatCompactBuildTag(config);

    const pills = [
      {
        text: statusText,
        bg: statusBg,
        border: statusBorder,
        color: statusColor,
      },
      {
        text: vbatText,
        bg: 'rgba(15, 23, 42, 0.86)',
        border: vbatBorder,
        color: vbatColor,
      },
      {
        text: twrEnduranceText,
        bg: 'rgba(15, 23, 42, 0.86)',
        border: 'rgba(148, 163, 184, 0.35)',
        color: twrColor,
      },
      {
        text: buildText,
        bg: 'rgba(15, 23, 42, 0.84)',
        border: 'rgba(249, 115, 22, 0.38)',
        color: '#fed7aa',
      },
    ];

    ctx.save();
    ctx.font = `700 10px ${FONT_MONO}`;
    const gap = 7;
    const pillH = 22;
    const widths = pills.map((p) => Math.ceil(ctx.measureText(p.text).width) + 14);
    const totalW = widths.reduce((acc, v) => acc + v, 0) + gap * (pills.length - 1);

    let x = cx - totalW * 0.5;
    for (let i = 0; i < pills.length; i++) {
      const p = pills[i];
      const pw = widths[i];

      ctx.fillStyle = p.bg;
      drawRoundedRectPath(ctx, x, topY, pw, pillH, 5);
      ctx.fill();

      ctx.strokeStyle = p.border;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = p.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.text, x + pw * 0.5, topY + pillH * 0.5 + 0.5);

      x += pw + gap;
    }
    ctx.restore();
  }
}
