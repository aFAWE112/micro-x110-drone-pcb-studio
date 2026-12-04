/**
 * MICRO-X110 Simulator — Multi-Modal Mode-2 Flight Input Controller
 *
 * Unifies three simultaneous pilot input modalities into a single normalized
 * `SimStickInputs` stream matching `firmware/micro_x110_fc/web_ui.h` 1:1:
 *   1. Dual Mode-2 Virtual Touch/Mouse Joysticks (`PointerEvent` + `setPointerCapture`,
 *      never checking `e.buttons` so mobile multi-touch & desktop mouse both work).
 *   2. Smooth Keyboard Flight Controls (`W`/`S` throttle 0.55/s, `X` cut, `A`/`D` yaw,
 *      `ArrowUp`/`ArrowDown` pitch, `ArrowLeft`/`ArrowRight` roll, plus one-shot action keys).
 *   3. HTML5 USB Gamepad (`navigator.getGamepads?.()` with 0.08 radial deadband).
 */

import type { SimStickInputs } from './types';

export interface SimInputControllerOptions {
  leftPadEl: HTMLElement;
  rightPadEl: HTMLElement;
  onToggleArm?: () => void;
  onReset?: () => void;
  onCycleCamera?: () => void;
  onPauseToggle?: () => void;
  onImpulsePoke?: () => void;
  onToggleFocus?: () => void;
}

const THROTTLE_RAMP_PER_SEC = 0.55;
const GAMEPAD_THROTTLE_RAMP_PER_SEC = 0.75;
const KEY_AXIS_RAMP_PER_SEC = 6.5;
const KEY_AXIS_SPRING_PER_SEC = 9.0;
const LEFT_YAW_DEADBAND = 0.06;
const LEFT_THROTTLE_ZERO_SNAP = 0.015;
const GAMEPAD_RADIAL_DEADBAND = 0.08;
const MAX_TILT_DEG_DISPLAY = 22;
const MANUAL_TAP_HOLD_MS = 180;

const FLIGHT_KEY_CODES: ReadonlySet<string> = new Set([
  'KeyW',
  'KeyS',
  'KeyX',
  'KeyA',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function clampUnit(v: number): number {
  return clamp(v, -1, 1);
}

function stepAxisToward(
  current: number,
  target: number,
  rampRate: number,
  springRate: number,
  dt: number,
): number {
  const rate = target !== 0 ? rampRate : springRate;
  const maxStep = rate * dt;
  const diff = target - current;
  if (Math.abs(diff) <= maxStep) {
    return target;
  }
  return current + Math.sign(diff) * maxStep;
}

function applyRadialDeadband(
  rawX: number,
  rawY: number,
  deadband: number,
): [number, number] {
  const x = Number.isFinite(rawX) ? rawX : 0;
  const y = Number.isFinite(rawY) ? rawY : 0;
  const mag = Math.hypot(x, y);
  if (mag <= deadband || mag < 1e-6) {
    return [0, 0];
  }
  const radialScale = (mag - deadband) / ((1 - deadband) * mag);
  return [clampUnit(x * radialScale), clampUnit(y * radialScale)];
}

function cleanGamepadId(rawId: string): string {
  const trimmed = rawId.replace(/\s*\(STANDARD GAMEPAD.*?\)\s*/i, ' ').trim();
  return trimmed.length > 0 ? trimmed : rawId.trim();
}

export class SimInputController {
  private readonly options: SimInputControllerOptions;
  private readonly leftPadEl: HTMLElement;
  private readonly rightPadEl: HTMLElement;

  // Created or bound DOM sub-elements inside each pad
  private readonly leftKnobEl: HTMLElement;
  private readonly rightKnobEl: HTMLElement;
  private readonly leftThrGaugeEl: HTMLElement;
  private readonly leftReadoutEl: HTMLElement;
  private readonly rightReadoutEl: HTMLElement;
  private readonly ownedElements: HTMLElement[] = [];

  private enabled = true;
  private disposed = false;

  // Persistent throttle (0..1, non-centering Mode-2 left vertical)
  private throttle = 0;

  // Pointer-driven stick axes
  private leftPointerId: number | null = null;
  private rightPointerId: number | null = null;
  private ptrYaw = 0;
  private ptrRoll = 0;
  private ptrPitch = 0;

  // Keyboard-driven smoothed axes
  private readonly pressedKeys = new Set<string>();
  private keyYaw = 0;
  private keyRoll = 0;
  private keyPitch = 0;

  // HTML5 Gamepad state
  public gamepadName: string | null = null;
  private gpYaw = 0;
  private gpRoll = 0;
  private gpPitch = 0;
  private gpActiveDeflection = false;
  private readonly prevGamepadButtons: boolean[] = [];

  // Combined output & display state
  private currentSticks: SimStickInputs = {
    throttle: 0,
    roll: 0,
    pitch: 0,
    yaw: 0,
  };
  private lastManualInputMs = -Infinity;

  // Bound event listeners for deterministic disposal
  private readonly onLeftPointerDownBound: (e: PointerEvent) => void;
  private readonly onLeftPointerMoveBound: (e: PointerEvent) => void;
  private readonly onLeftPointerUpBound: (e: PointerEvent) => void;
  private readonly onRightPointerDownBound: (e: PointerEvent) => void;
  private readonly onRightPointerMoveBound: (e: PointerEvent) => void;
  private readonly onRightPointerUpBound: (e: PointerEvent) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onWindowBlurBound: () => void;
  private readonly onGamepadChangeBound: () => void;

  constructor(options: SimInputControllerOptions) {
    this.options = options;
    this.leftPadEl = options.leftPadEl;
    this.rightPadEl = options.rightPadEl;

    const leftDom = this.setupPadDom(this.leftPadEl, 'left');
    this.leftKnobEl = leftDom.knobEl;
    this.leftThrGaugeEl = leftDom.thrGaugeEl!;
    this.leftReadoutEl = leftDom.readoutEl;

    const rightDom = this.setupPadDom(this.rightPadEl, 'right');
    this.rightKnobEl = rightDom.knobEl;
    this.rightReadoutEl = rightDom.readoutEl;

    this.onLeftPointerDownBound = (e: PointerEvent) => this.handleLeftPointerDown(e);
    this.onLeftPointerMoveBound = (e: PointerEvent) => this.handleLeftPointerMove(e);
    this.onLeftPointerUpBound = (e: PointerEvent) => this.handleLeftPointerRelease(e);

    this.onRightPointerDownBound = (e: PointerEvent) => this.handleRightPointerDown(e);
    this.onRightPointerMoveBound = (e: PointerEvent) => this.handleRightPointerMove(e);
    this.onRightPointerUpBound = (e: PointerEvent) => this.handleRightPointerRelease(e);

    this.onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
    this.onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);
    this.onWindowBlurBound = () => this.clearTransientInputs();
    this.onGamepadChangeBound = () => this.refreshConnectedGamepadName();

    this.attachListeners();
    this.refreshConnectedGamepadName();
    this.renderStickVisuals(this.currentSticks);
  }

  /**
   * Enables or disables keyboard & pointer flight input handling.
   * When `!active`, all keyboard shortcuts are strictly ignored and transient axes reset.
   */
  public setEnabled(active: boolean): void {
    if (this.enabled === active) return;
    this.enabled = active;
    if (!active) {
      this.releaseActivePointers();
      this.clearTransientInputs();
      this.recomputeCombinedSticks();
      this.renderStickVisuals(this.currentSticks);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Returns a snapshot of the combined Mode-2 flight stick commands:
   * - `throttle`: `0..1` (held / non-centering)
   * - `roll`: `-1..+1` (`+1` = bank right)
   * - `pitch`: `-1..+1` (`+1` = stick UP -> nose-down forward flight)
   * - `yaw`: `-1..+1` (`+1` = CW yaw right)
   */
  public getSticks(): SimStickInputs {
    return {
      throttle: this.currentSticks.throttle,
      roll: this.currentSticks.roll,
      pitch: this.currentSticks.pitch,
      yaw: this.currentSticks.yaw,
    };
  }

  /**
   * Directly sets the persistent Mode-2 throttle (`0..1`) and updates the left stick UI.
   */
  public setThrottle(v: number): void {
    this.throttle = clamp01(v);
    this.recomputeCombinedSticks();
    this.renderStickVisuals(this.currentSticks);
  }

  /**
   * Instantly cuts Mode-2 throttle to `0` (and centers yaw), matching `cutThrottle()` in `web_ui.h`.
   */
  public zeroThrottle(): void {
    this.throttle = 0;
    this.ptrYaw = 0;
    this.keyYaw = 0;
    this.recomputeCombinedSticks();
    this.renderStickVisuals(this.currentSticks);
  }

  /**
   * Resets throttle and all spring-centered axes to neutral (`0`).
   */
  public resetSticks(): void {
    this.throttle = 0;
    this.ptrYaw = 0;
    this.ptrRoll = 0;
    this.ptrPitch = 0;
    this.keyYaw = 0;
    this.keyRoll = 0;
    this.keyPitch = 0;
    this.gpYaw = 0;
    this.gpRoll = 0;
    this.gpPitch = 0;
    this.gpActiveDeflection = false;
    this.lastManualInputMs = -Infinity;
    this.recomputeCombinedSticks();
    this.renderStickVisuals(this.currentSticks);
  }

  /**
   * Advances keyboard axis ramps/springs and polls HTML5 USB Gamepad at frame rate.
   * Visually updates the Mode-2 stick knobs to reflect combined pilot inputs.
   */
  public update(dt: number): SimStickInputs {
    if (this.disposed) {
      return this.getSticks();
    }

    const safeDt = clamp(dt, 0, 0.1);

    if (!this.enabled || this.isInputElementFocused()) {
      if (this.pressedKeys.size > 0) {
        this.pressedKeys.clear();
      }
      this.keyYaw = stepAxisToward(this.keyYaw, 0, KEY_AXIS_RAMP_PER_SEC, KEY_AXIS_SPRING_PER_SEC, safeDt);
      this.keyRoll = stepAxisToward(this.keyRoll, 0, KEY_AXIS_RAMP_PER_SEC, KEY_AXIS_SPRING_PER_SEC, safeDt);
      this.keyPitch = stepAxisToward(this.keyPitch, 0, KEY_AXIS_RAMP_PER_SEC, KEY_AXIS_SPRING_PER_SEC, safeDt);
    } else {
      this.updateKeyboardAxes(safeDt);
    }

    this.pollGamepad(safeDt);
    this.recomputeCombinedSticks();
    this.renderStickVisuals(this.currentSticks);

    return this.getSticks();
  }

  /**
   * Visually drives the on-screen Mode-2 joystick knobs from scenario autopilot commands
   * while synchronizing internal throttle for bumpless manual takeover.
   */
  public syncDisplaySticks(sticks: SimStickInputs): void {
    const synced: SimStickInputs = {
      throttle: clamp01(sticks.throttle),
      roll: clampUnit(sticks.roll),
      pitch: clampUnit(sticks.pitch),
      yaw: clampUnit(sticks.yaw),
    };

    if (!this.hasManualOverride()) {
      this.throttle = synced.throttle;
      this.currentSticks = synced;
    }

    this.renderStickVisuals(synced);
  }

  /**
   * Returns `true` whenever the pilot is actively dragging either virtual stick,
   * pressing any flight control key, or deflecting a connected gamepad stick.
   * Allows scripted scenarios to yield immediately to manual pilot control.
   */
  public hasManualOverride(): boolean {
    if (!this.enabled) return false;
    if (this.leftPointerId !== null || this.rightPointerId !== null) {
      return true;
    }
    if (!this.isInputElementFocused()) {
      for (const key of this.pressedKeys) {
        if (FLIGHT_KEY_CODES.has(key)) {
          return true;
        }
      }
    }
    if (this.gpActiveDeflection) {
      return true;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return now - this.lastManualInputMs < MANUAL_TAP_HOLD_MS;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.releaseActivePointers();
    this.detachListeners();

    for (const el of this.ownedElements) {
      el.remove();
    }
    this.ownedElements.length = 0;
  }

  // ---------------------------------------------------------------------------
  // Internal DOM Construction & Visual Rendering
  // ---------------------------------------------------------------------------

  private setupPadDom(
    padEl: HTMLElement,
    side: 'left' | 'right',
  ): {
    knobEl: HTMLElement;
    thrGaugeEl: HTMLElement | null;
    readoutEl: HTMLElement;
  } {
    padEl.style.touchAction = 'none';
    padEl.style.userSelect = 'none';
    padEl.style.setProperty('-webkit-user-select', 'none');

    if (typeof window !== 'undefined') {
      const computedPos = window.getComputedStyle(padEl).position;
      if (!computedPos || computedPos === 'static') {
        padEl.style.position = 'relative';
      }
      const computedOverflow = window.getComputedStyle(padEl).overflow;
      if (!computedOverflow || computedOverflow === 'visible') {
        padEl.style.overflow = 'hidden';
      }
    }

    // 1. Precision SVG Crosshair & Concentric Range Rings
    let reticleEl = padEl.querySelector<HTMLElement>('.sim-pad-reticle');
    if (!reticleEl) {
      reticleEl = document.createElement('div');
      reticleEl.className = 'sim-pad-reticle';
      reticleEl.setAttribute('aria-hidden', 'true');
      reticleEl.style.cssText =
        'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;';
      const accentStroke =
        side === 'left' ? 'rgba(249,115,22,0.22)' : 'rgba(56,189,248,0.22)';
      const ringStroke = 'rgba(148,163,184,0.16)';
      reticleEl.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" style="display:block;width:100%;height:100%;">
        <line x1="50" y1="0" x2="50" y2="100" stroke="${ringStroke}" stroke-width="0.9"/>
        <line x1="0" y1="50" x2="100" y2="50" stroke="${ringStroke}" stroke-width="0.9"/>
        <line x1="46" y1="25" x2="54" y2="25" stroke="${ringStroke}" stroke-width="0.8"/>
        <line x1="46" y1="75" x2="54" y2="75" stroke="${ringStroke}" stroke-width="0.8"/>
        <line x1="25" y1="46" x2="25" y2="54" stroke="${ringStroke}" stroke-width="0.8"/>
        <line x1="75" y1="46" x2="75" y2="54" stroke="${ringStroke}" stroke-width="0.8"/>
        <circle cx="50" cy="50" r="20" fill="none" stroke="${ringStroke}" stroke-width="0.8" stroke-dasharray="2.5 2.5"/>
        <circle cx="50" cy="50" r="38" fill="none" stroke="${accentStroke}" stroke-width="0.9"/>
      </svg>`;
      padEl.prepend(reticleEl);
      this.ownedElements.push(reticleEl);
    }

    // 2. Left Stick Vertical Throttle Gradient Bar (matching web_ui.h `.thr-gauge`)
    let thrGaugeEl: HTMLElement | null = null;
    if (side === 'left') {
      thrGaugeEl =
        padEl.querySelector<HTMLElement>('.stick-thr-gauge, .thr-gauge') ?? null;
      if (!thrGaugeEl) {
        thrGaugeEl = document.createElement('div');
        thrGaugeEl.className = 'stick-thr-gauge';
        thrGaugeEl.setAttribute('aria-hidden', 'true');
        thrGaugeEl.style.cssText =
          'position:absolute;left:0;bottom:0;width:6px;height:0%;' +
          'background:linear-gradient(to top,#22c55e,#f59e0b,#ef4444);' +
          'pointer-events:none;z-index:2;opacity:0.92;transition:height 40ms linear;';
        padEl.appendChild(thrGaugeEl);
        this.ownedElements.push(thrGaugeEl);
      }
    }

    // 3. Draggable Glowing Stick Knob Thumb (`.stick-knob`)
    let knobEl =
      padEl.querySelector<HTMLElement>('.stick-knob, .stick') ?? null;
    if (!knobEl) {
      knobEl = document.createElement('div');
      knobEl.className =
        side === 'left'
          ? 'stick-knob stick-knob-left'
          : 'stick-knob stick-knob-right';
      const bg = side === 'left' ? '#f97316' : '#38bdf8';
      const border = side === 'left' ? '#ffedd5' : '#e0f2fe';
      const glow =
        side === 'left'
          ? 'rgba(249,115,22,0.75)'
          : 'rgba(56,189,248,0.75)';
      knobEl.style.cssText =
        `width:34px;height:34px;border-radius:50%;background:${bg};` +
        `border:2px solid ${border};box-shadow:0 0 14px ${glow},inset 0 1px 3px rgba(255,255,255,0.45);` +
        'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);' +
        'pointer-events:none;z-index:3;will-change:left,top;';
      padEl.appendChild(knobEl);
      this.ownedElements.push(knobEl);
    } else {
      knobEl.classList.add('stick-knob');
      knobEl.style.position = 'absolute';
      knobEl.style.transform = 'translate(-50%, -50%)';
      knobEl.style.pointerEvents = 'none';
      knobEl.style.zIndex = '3';
    }

    // 4. Crisp Live Stick Telemetry Readout Overlay
    let readoutEl = padEl.querySelector<HTMLElement>('.sim-stick-readout');
    if (!readoutEl) {
      readoutEl = document.createElement('div');
      readoutEl.className = 'sim-stick-readout';
      readoutEl.setAttribute('aria-hidden', 'true');
      readoutEl.style.cssText =
        'position:absolute;right:7px;bottom:5px;padding:1px 5px;border-radius:4px;' +
        'background:rgba(9,13,22,0.72);font:700 10px "JetBrains Mono",monospace;' +
        'color:#cbd5e1;letter-spacing:0.02em;pointer-events:none;z-index:2;white-space:nowrap;';
      padEl.appendChild(readoutEl);
      this.ownedElements.push(readoutEl);
    }

    return { knobEl, thrGaugeEl, readoutEl };
  }

  private renderStickVisuals(sticks: SimStickInputs): void {
    const thr = clamp01(sticks.throttle);
    const yaw = clampUnit(sticks.yaw);
    const roll = clampUnit(sticks.roll);
    const pitch = clampUnit(sticks.pitch);

    // Mode-2 Left Stick: X = Yaw (-1..+1 -> 10%..90%), Y = Throttle (0..1 -> 90%..10%)
    const leftX = 50 + yaw * 40;
    const leftY = 90 - thr * 80;
    this.leftKnobEl.style.left = `${leftX.toFixed(1)}%`;
    this.leftKnobEl.style.top = `${leftY.toFixed(1)}%`;
    this.leftThrGaugeEl.style.height = `${Math.round(thr * 100)}%`;

    const thrPct = Math.round(thr * 100);
    const yawPct = Math.round(yaw * 100);
    this.leftReadoutEl.textContent = `THR ${thrPct}% · Y ${yawPct >= 0 ? '+' : ''}${yawPct}%`;
    this.leftPadEl.dataset.thr = thr.toFixed(3);
    this.leftPadEl.dataset.yaw = yaw.toFixed(3);

    // Mode-2 Right Stick: X = Roll (-1..+1 -> 10%..90%), Y = Pitch (+1 forward = UP -> 10%)
    const rightX = 50 + roll * 40;
    const rightY = 50 - pitch * 40;
    this.rightKnobEl.style.left = `${rightX.toFixed(1)}%`;
    this.rightKnobEl.style.top = `${rightY.toFixed(1)}%`;

    const rollDeg = Math.round(roll * MAX_TILT_DEG_DISPLAY);
    const pitchDeg = Math.round(-pitch * MAX_TILT_DEG_DISPLAY);
    this.rightReadoutEl.textContent = `R ${rollDeg >= 0 ? '+' : ''}${rollDeg}° · P ${pitchDeg >= 0 ? '+' : ''}${pitchDeg}°`;
    this.rightPadEl.dataset.roll = roll.toFixed(3);
    this.rightPadEl.dataset.pitch = pitch.toFixed(3);
  }

  // ---------------------------------------------------------------------------
  // PointerEvent Multi-Touch & Mouse Stick Handlers (Never checks `e.buttons`)
  // ---------------------------------------------------------------------------

  private attachListeners(): void {
    this.leftPadEl.addEventListener('pointerdown', this.onLeftPointerDownBound);
    this.leftPadEl.addEventListener('pointermove', this.onLeftPointerMoveBound);
    this.leftPadEl.addEventListener('pointerup', this.onLeftPointerUpBound);
    this.leftPadEl.addEventListener('pointercancel', this.onLeftPointerUpBound);
    this.leftPadEl.addEventListener('lostpointercapture', this.onLeftPointerUpBound);

    this.rightPadEl.addEventListener('pointerdown', this.onRightPointerDownBound);
    this.rightPadEl.addEventListener('pointermove', this.onRightPointerMoveBound);
    this.rightPadEl.addEventListener('pointerup', this.onRightPointerUpBound);
    this.rightPadEl.addEventListener('pointercancel', this.onRightPointerUpBound);
    this.rightPadEl.addEventListener('lostpointercapture', this.onRightPointerUpBound);

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDownBound);
      window.addEventListener('keyup', this.onKeyUpBound);
      window.addEventListener('blur', this.onWindowBlurBound);
      window.addEventListener('gamepadconnected', this.onGamepadChangeBound);
      window.addEventListener('gamepaddisconnected', this.onGamepadChangeBound);
    }
  }

  private detachListeners(): void {
    this.leftPadEl.removeEventListener('pointerdown', this.onLeftPointerDownBound);
    this.leftPadEl.removeEventListener('pointermove', this.onLeftPointerMoveBound);
    this.leftPadEl.removeEventListener('pointerup', this.onLeftPointerUpBound);
    this.leftPadEl.removeEventListener('pointercancel', this.onLeftPointerUpBound);
    this.leftPadEl.removeEventListener('lostpointercapture', this.onLeftPointerUpBound);

    this.rightPadEl.removeEventListener('pointerdown', this.onRightPointerDownBound);
    this.rightPadEl.removeEventListener('pointermove', this.onRightPointerMoveBound);
    this.rightPadEl.removeEventListener('pointerup', this.onRightPointerUpBound);
    this.rightPadEl.removeEventListener('pointercancel', this.onRightPointerUpBound);
    this.rightPadEl.removeEventListener('lostpointercapture', this.onRightPointerUpBound);

    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDownBound);
      window.removeEventListener('keyup', this.onKeyUpBound);
      window.removeEventListener('blur', this.onWindowBlurBound);
      window.removeEventListener('gamepadconnected', this.onGamepadChangeBound);
      window.removeEventListener('gamepaddisconnected', this.onGamepadChangeBound);
    }
  }

  private blurRangeInputOnStickGrab(): void {
    if (typeof document === 'undefined') return;
    const active = document.activeElement;
    if (
      typeof HTMLInputElement !== 'undefined' &&
      active instanceof HTMLInputElement &&
      active.type === 'range'
    ) {
      active.blur();
    }
  }

  private handleLeftPointerDown(e: PointerEvent): void {
    if (!this.enabled || this.leftPointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    e.preventDefault();
    this.blurRangeInputOnStickGrab();
    this.leftPointerId = e.pointerId;
    try {
      this.leftPadEl.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic PointerEvents in headless tests may not register hardware pointer capture
    }
    this.markManualActivity();
    this.updateLeftFromClientPoint(e.clientX, e.clientY);
  }

  private handleLeftPointerMove(e: PointerEvent): void {
    if (e.pointerId !== this.leftPointerId) return;
    e.preventDefault();
    this.markManualActivity();
    this.updateLeftFromClientPoint(e.clientX, e.clientY);
  }

  private handleLeftPointerRelease(e: PointerEvent): void {
    if (e.pointerId !== this.leftPointerId) return;
    try {
      if (this.leftPadEl.hasPointerCapture(e.pointerId)) {
        this.leftPadEl.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if capture was already released
    }
    this.leftPointerId = null;
    // Mode-2 Left Stick holds throttle where left, spring-centers yaw to 0
    this.ptrYaw = 0;
    this.recomputeCombinedSticks();
    this.renderStickVisuals(this.currentSticks);
  }

  private updateLeftFromClientPoint(clientX: number, clientY: number): void {
    const rect = this.leftPadEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    let nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    let ny = 1 - (clientY - rect.top) / rect.height; // 0 at bottom -> 1 at top

    nx = clampUnit(nx);
    ny = clamp01(ny);

    if (Math.abs(nx) < LEFT_YAW_DEADBAND) {
      nx = 0;
    } else {
      nx =
        Math.sign(nx) *
        ((Math.abs(nx) - LEFT_YAW_DEADBAND) / (1 - LEFT_YAW_DEADBAND));
    }

    if (ny < LEFT_THROTTLE_ZERO_SNAP) {
      ny = 0;
    }

    this.ptrYaw = clampUnit(nx);
    this.throttle = ny;
    this.recomputeCombinedSticks();
    this.renderStickVisuals(this.currentSticks);
  }

  private handleRightPointerDown(e: PointerEvent): void {
    if (!this.enabled || this.rightPointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    e.preventDefault();
    this.blurRangeInputOnStickGrab();
    this.rightPointerId = e.pointerId;
    try {
      this.rightPadEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture error
    }
    this.markManualActivity();
    this.updateRightFromClientPoint(e.clientX, e.clientY);
  }

  private handleRightPointerMove(e: PointerEvent): void {
    if (e.pointerId !== this.rightPointerId) return;
    e.preventDefault();
    this.markManualActivity();
    this.updateRightFromClientPoint(e.clientX, e.clientY);
  }

  private handleRightPointerRelease(e: PointerEvent): void {
    if (e.pointerId !== this.rightPointerId) return;
    try {
      if (this.rightPadEl.hasPointerCapture(e.pointerId)) {
        this.rightPadEl.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if capture was already released
    }
    this.rightPointerId = null;
    // Mode-2 Right Stick spring-centers both roll and pitch to 0
    this.ptrRoll = 0;
    this.ptrPitch = 0;
    this.recomputeCombinedSticks();
    this.renderStickVisuals(this.currentSticks);
  }

  private updateRightFromClientPoint(clientX: number, clientY: number): void {
    const rect = this.rightPadEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = clampUnit(((clientX - rect.left) / rect.width) * 2 - 1);
    // Pushing UP (towards rect.top) gives +1 = forward nose-down flight
    const ny = clampUnit(1 - ((clientY - rect.top) / rect.height) * 2);

    this.ptrRoll = nx;
    this.ptrPitch = ny;
    this.recomputeCombinedSticks();
    this.renderStickVisuals(this.currentSticks);
  }

  private releaseActivePointers(): void {
    if (this.leftPointerId !== null) {
      try {
        if (this.leftPadEl.hasPointerCapture(this.leftPointerId)) {
          this.leftPadEl.releasePointerCapture(this.leftPointerId);
        }
      } catch {
        // Ignore
      }
      this.leftPointerId = null;
    }
    if (this.rightPointerId !== null) {
      try {
        if (this.rightPadEl.hasPointerCapture(this.rightPointerId)) {
          this.rightPadEl.releasePointerCapture(this.rightPointerId);
        }
      } catch {
        // Ignore
      }
      this.rightPointerId = null;
    }
    this.ptrYaw = 0;
    this.ptrRoll = 0;
    this.ptrPitch = 0;
  }

  // ---------------------------------------------------------------------------
  // Keyboard Flight Controls & Action Shortcuts
  // ---------------------------------------------------------------------------

  private isInputElementFocused(): boolean {
    if (typeof document === 'undefined') return false;
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName.toUpperCase();
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      return true;
    }
    if (
      typeof HTMLElement !== 'undefined' &&
      el instanceof HTMLElement &&
      el.isContentEditable
    ) {
      return true;
    }
    return false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.enabled || this.isInputElementFocused()) {
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }

    const { code } = e;

    if (FLIGHT_KEY_CODES.has(code)) {
      e.preventDefault();
      this.pressedKeys.add(code);
      this.markManualActivity();

      if (code === 'KeyX') {
        this.throttle = 0;
        this.recomputeCombinedSticks();
        this.renderStickVisuals(this.currentSticks);
      }
      return;
    }

    // One-shot simulator action shortcuts (ignore key auto-repeat)
    if (e.repeat) return;

    switch (code) {
      case 'Space':
        e.preventDefault();
        this.options.onToggleArm?.();
        break;
      case 'KeyR':
        e.preventDefault();
        this.options.onReset?.();
        break;
      case 'KeyC':
        e.preventDefault();
        this.options.onCycleCamera?.();
        break;
      case 'KeyP':
        e.preventDefault();
        this.options.onPauseToggle?.();
        break;
      case 'KeyG':
        e.preventDefault();
        this.options.onImpulsePoke?.();
        break;
      case 'KeyH':
        e.preventDefault();
        this.options.onToggleFocus?.();
        break;
      default:
        break;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.pressedKeys.delete(e.code);
  }

  private updateKeyboardAxes(dt: number): void {
    if (this.pressedKeys.has('KeyX')) {
      this.throttle = 0;
    } else {
      const thrDir =
        (this.pressedKeys.has('KeyW') ? 1 : 0) -
        (this.pressedKeys.has('KeyS') ? 1 : 0);
      if (thrDir !== 0) {
        this.throttle = clamp01(this.throttle + thrDir * THROTTLE_RAMP_PER_SEC * dt);
        this.markManualActivity();
      }
    }

    const targetYaw =
      (this.pressedKeys.has('KeyD') ? 1 : 0) -
      (this.pressedKeys.has('KeyA') ? 1 : 0);
    const targetPitch =
      (this.pressedKeys.has('ArrowUp') ? 1 : 0) -
      (this.pressedKeys.has('ArrowDown') ? 1 : 0);
    const targetRoll =
      (this.pressedKeys.has('ArrowRight') ? 1 : 0) -
      (this.pressedKeys.has('ArrowLeft') ? 1 : 0);

    if (targetYaw !== 0 || targetPitch !== 0 || targetRoll !== 0) {
      this.markManualActivity();
    }

    this.keyYaw = stepAxisToward(
      this.keyYaw,
      targetYaw,
      KEY_AXIS_RAMP_PER_SEC,
      KEY_AXIS_SPRING_PER_SEC,
      dt,
    );
    this.keyPitch = stepAxisToward(
      this.keyPitch,
      targetPitch,
      KEY_AXIS_RAMP_PER_SEC,
      KEY_AXIS_SPRING_PER_SEC,
      dt,
    );
    this.keyRoll = stepAxisToward(
      this.keyRoll,
      targetRoll,
      KEY_AXIS_RAMP_PER_SEC,
      KEY_AXIS_SPRING_PER_SEC,
      dt,
    );
  }

  private clearTransientInputs(): void {
    this.pressedKeys.clear();
    this.keyYaw = 0;
    this.keyRoll = 0;
    this.keyPitch = 0;
  }

  private markManualActivity(): void {
    this.lastManualInputMs =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  // ---------------------------------------------------------------------------
  // HTML5 Gamepad Polling (0.08 Radial Deadband, Mode-2 Mapping)
  // ---------------------------------------------------------------------------

  private getActiveGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    let pads: (Gamepad | null)[];
    try {
      pads = navigator.getGamepads();
    } catch {
      return null;
    }
    if (!pads) return null;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) {
        return p;
      }
    }
    return null;
  }

  private refreshConnectedGamepadName(): void {
    const pad = this.getActiveGamepad();
    this.gamepadName = pad ? cleanGamepadId(pad.id) : null;
  }

  private pollGamepad(dt: number): void {
    const pad = this.getActiveGamepad();
    if (!pad) {
      this.gamepadName = null;
      this.gpYaw = 0;
      this.gpRoll = 0;
      this.gpPitch = 0;
      this.gpActiveDeflection = false;
      this.prevGamepadButtons.length = 0;
      return;
    }

    this.gamepadName = cleanGamepadId(pad.id);

    if (!this.enabled) {
      this.gpYaw = 0;
      this.gpRoll = 0;
      this.gpPitch = 0;
      this.gpActiveDeflection = false;
      return;
    }

    // Standard Mode-2 mapping:
    // Left Stick: axes[0] = Yaw (-1..+1), axes[1] = Throttle Y (-1 up .. +1 down)
    // Right Stick: axes[2] = Roll (-1..+1), axes[3] = Pitch Y (-1 up .. +1 down)
    const [lx, ly] = applyRadialDeadband(
      pad.axes[0] ?? 0,
      pad.axes[1] ?? 0,
      GAMEPAD_RADIAL_DEADBAND,
    );
    const [rx, ry] = applyRadialDeadband(
      pad.axes[2] ?? 0,
      pad.axes[3] ?? 0,
      GAMEPAD_RADIAL_DEADBAND,
    );

    const anyStickMoved =
      Math.abs(lx) > 0 || Math.abs(ly) > 0 || Math.abs(rx) > 0 || Math.abs(ry) > 0;
    this.gpActiveDeflection = anyStickMoved;

    if (anyStickMoved) {
      this.markManualActivity();
    }

    // Spring-centered standard gamepads ramp persistent throttle smoothly when pushed up/down,
    // so an untouched controller resting on the desk never hijacks mouse/keyboard throttle.
    if (Math.abs(ly) > 0) {
      this.throttle = clamp01(
        this.throttle + -ly * GAMEPAD_THROTTLE_RAMP_PER_SEC * dt,
      );
    }

    this.gpYaw = lx;
    this.gpRoll = rx;
    this.gpPitch = -ry; // Stick UP (axes[3] < 0) -> +1 forward nose-down flight

    // Edge-triggered standard gamepad buttons
    const btns = pad.buttons;
    for (let i = 0; i < btns.length; i++) {
      const pressed = Boolean(btns[i]?.pressed);
      const wasPressed = Boolean(this.prevGamepadButtons[i]);
      this.prevGamepadButtons[i] = pressed;

      if (pressed && !wasPressed) {
        switch (i) {
          case 0: // A / Cross -> Toggle Arm
            this.options.onToggleArm?.();
            break;
          case 1: // B / Circle -> Cut Throttle 0%
            this.zeroThrottle();
            break;
          case 2: // X / Square -> Disturbance Impulse Tap
            this.options.onImpulsePoke?.();
            break;
          case 3: // Y / Triangle -> Cycle Camera
            this.options.onCycleCamera?.();
            break;
          case 8: // Back / Select -> Reset
            this.options.onReset?.();
            break;
          case 9: // Start / Options -> Pause
            this.options.onPauseToggle?.();
            break;
          default:
            break;
        }
      }
    }
  }

  private recomputeCombinedSticks(): void {
    this.currentSticks = {
      throttle: clamp01(this.throttle),
      roll: clampUnit(this.ptrRoll + this.keyRoll + this.gpRoll),
      pitch: clampUnit(this.ptrPitch + this.keyPitch + this.gpPitch),
      yaw: clampUnit(this.ptrYaw + this.keyYaw + this.gpYaw),
    };
  }
}
