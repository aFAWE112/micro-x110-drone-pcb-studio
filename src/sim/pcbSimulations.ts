/**
 * Real-Time Interactive PCB Physics & Engineering Simulation Engines (60 FPS)
 * ---------------------------------------------------------------------------
 * 1. MosfetOscilloscopeSim   — Live PWM Switching, Back-EMF Spike, Pull-Down Boot & Bulk Cap Sag
 * 2. ThermalTraceSim         — FLIR Thermal Camera Heatmap, IPC-2221 Joule Heating & Via Array
 * 3. EMISignalIntegritySim   — Return Current Path, Hot-Loop B-Field, Gyro Noise & 2.4GHz RF Keepout
 * 4. InteractiveRouterSandbox— Hands-On Click-to-Route PCB Sandbox with Live DRC Engine
 */

// Helper: Ironbow / Inferno FLIR Thermal Color Map (25°C -> 160°C)
function thermalColor(tempC) {
  const t = Math.max(0, Math.min(1, (tempC - 25) / 135));
  let r, g, b;
  if (t < 0.25) {
    const k = t / 0.25;
    r = Math.round(12 + k * 78);
    g = Math.round(14 + k * 14);
    b = Math.round(48 + k * 120);
  } else if (t < 0.55) {
    const k = (t - 0.25) / 0.3;
    r = Math.round(90 + k * 145);
    g = Math.round(28 + k * 42);
    b = Math.round(168 - k * 115);
  } else if (t < 0.82) {
    const k = (t - 0.55) / 0.27;
    r = Math.round(235 + k * 20);
    g = Math.round(70 + k * 155);
    b = Math.round(53 - k * 38);
  } else {
    const k = (t - 0.82) / 0.18;
    r = 255;
    g = Math.round(225 + k * 30);
    b = Math.round(15 + k * 235);
  }
  return `rgb(${r},${g},${b})`;
}

// ============================================================================
// LAB 1: LIVE MOSFET PWM, BACK-EMF SPIKE & BULK CAP OSCILLOSCOPE SIMULATOR
// ============================================================================
export class MosfetOscilloscopeSim {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  state: {
    duty: number;
    freqKhz: number;
    rGate: number;
    hasDiode: boolean;
    hasPullDown: boolean;
    hasBulkCap: boolean;
    bootPulseTimer: number;
    loadStepTimer: number;
  };
  time: number;
  motorAngle: number;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.state = {
      duty: 55,           // 0..100 %
      freqKhz: 20,        // 1..40 kHz
      rGate: 22,          // 0..100 Ohm (0 = high ringing, 22-47 = ideal)
      hasDiode: true,     // 1N5819 Flyback Schottky Diode
      hasPullDown: true,  // 10k Pull-Down Resistor
      hasBulkCap: true,   // 470uF Bulk Cap
      bootPulseTimer: 0,  // Simulates MCU power-on High-Z boot window
      loadStepTimer: 0,   // Simulates sudden 0->100% throttle punch
    };
    this.time = 0;
    this.motorAngle = 0;
  }

  triggerBootTest() {
    this.state.bootPulseTimer = 2.6;
  }

  triggerThrottlePunch() {
    this.state.loadStepTimer = 2.4;
  }

  getDiagnostics() {
    const s = this.state;
    const isBoot = s.bootPulseTimer > 0;
    const isPunch = s.loadStepTimer > 0;
    const effectiveDuty = isBoot ? (s.hasPullDown ? 0 : 72) : isPunch ? 96 : s.duty;
    const backEmfPeak = s.hasDiode ? 4.15 : Math.min(48, 12 + effectiveDuty * 0.34 + s.freqKhz * 0.25);
    const vBattMin = s.hasBulkCap
      ? 3.7 - (effectiveDuty / 100) * 0.22 - (isPunch ? 0.12 : 0)
      : 3.7 - (effectiveDuty / 100) * 0.72 - (isPunch ? 0.55 : 0);
    const gateRinging = s.rGate < 10 ? 'HIGH (Overshoot!)' : s.rGate <= 47 ? 'OPTIMAL (Clean)' : 'SLOW (High Heat)';
    const mosfetBlown = !s.hasDiode && effectiveDuty > 12;
    const mcuBrownout = vBattMin < 2.95;
    const ghostSpin = isBoot && !s.hasPullDown;

    return {
      effectiveDuty,
      backEmfPeak,
      vBattMin,
      gateRinging,
      mosfetBlown,
      mcuBrownout,
      ghostSpin,
      isBoot,
      isPunch,
    };
  }

  update(dt) {
    this.time += dt;
    if (this.state.bootPulseTimer > 0) this.state.bootPulseTimer = Math.max(0, this.state.bootPulseTimer - dt);
    if (this.state.loadStepTimer > 0) this.state.loadStepTimer = Math.max(0, this.state.loadStepTimer - dt);

    const diag = this.getDiagnostics();
    this.motorAngle += dt * (diag.effectiveDuty / 100) * 28;
    this.draw(diag);
    return diag;
  }

  draw(diag) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const s = this.state;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    // --- LEFT HALF: LIVE ANIMATED SCHEMATIC ---
    const schW = Math.floor(W * 0.44);
    ctx.strokeStyle = 'rgba(148,163,184,0.16)';
    ctx.strokeRect(8, 8, schW - 14, H - 16);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px "JetBrains Mono", monospace';
    ctx.fillText('LIVE CIRCUIT & CURRENT FLOW', 18, 25);

    // +3.7V Battery Rail
    const railY = 52;
    const gndY = H - 34;
    ctx.strokeStyle = diag.mcuBrownout ? '#f97316' : '#ef4444';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(24, railY);
    ctx.lineTo(schW - 22, railY);
    ctx.stroke();
    ctx.fillStyle = diag.mcuBrownout ? '#fb923c' : '#fca5a5';
    ctx.font = 'bold 11px "JetBrains Mono", monospace';
    ctx.fillText(`+VBAT ${diag.vBattMin.toFixed(2)}V`, 24, railY - 7);

    // GND Rail
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(24, gndY);
    ctx.lineTo(schW - 22, gndY);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('GND (0V)', 24, gndY + 15);

    // 470uF Bulk Cap
    const capX = 62;
    ctx.save();
    ctx.globalAlpha = s.hasBulkCap ? 1 : 0.2;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(capX, railY);
    ctx.lineTo(capX, 128);
    ctx.stroke();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(capX - 14, 128);
    ctx.lineTo(capX + 14, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(capX - 14, 140);
    ctx.quadraticCurveTo(capX, 132, capX + 14, 140);
    ctx.stroke();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(capX, 138);
    ctx.lineTo(capX, gndY);
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillText(s.hasBulkCap ? '470µF' : 'NO CAP!', capX - 18, 160);
    ctx.restore();

    // Motor 8520 Spinning Indicator
    const mx = schW * 0.56;
    const my = 104;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx, railY);
    ctx.lineTo(mx, my - 22);
    ctx.stroke();

    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = diag.ghostSpin ? '#ef4444' : '#f97316';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(mx, my, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Spinning rotor blades inside motor
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(this.motorAngle);
    ctx.strokeStyle = diag.effectiveDuty > 1 ? '#38bdf8' : '#64748b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.moveTo(0, -14);
    ctx.lineTo(0, 14);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillText('M8520', mx - 16, my + 34);

    // Flyback Schottky Diode 1N5819
    const dx = schW - 46;
    ctx.save();
    ctx.globalAlpha = s.hasDiode ? 1 : 0.18;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx, 68);
    ctx.lineTo(dx, 68);
    ctx.lineTo(dx, 142);
    ctx.lineTo(mx, 142);
    ctx.stroke();
    // Diode triangle pointing UP toward +VBAT
    ctx.fillStyle = s.hasDiode ? '#22c55e' : '#ef4444';
    ctx.beginPath();
    ctx.moveTo(dx, 94);
    ctx.lineTo(dx - 9, 112);
    ctx.lineTo(dx + 9, 112);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(dx - 10, 94);
    ctx.lineTo(dx + 10, 94);
    ctx.stroke();
    ctx.fillStyle = '#86efac';
    ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
    ctx.fillText('1N5819', dx - 18, 126);
    ctx.restore();

    // Drain node wire (Motor -> MOSFET)
    ctx.strokeStyle = diag.mosfetBlown ? '#ef4444' : '#22c55e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(mx, my + 22);
    ctx.lineTo(mx, 194);
    ctx.stroke();

    // MOSFET Box
    ctx.fillStyle = diag.mosfetBlown ? 'rgba(220,38,38,0.45)' : '#0f172a';
    ctx.strokeStyle = diag.mosfetBlown ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(mx - 28, 194, 56, 36, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(diag.mosfetBlown ? 'BLOWN!' : 'SI2302', mx, 211);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillText('MOSFET', mx, 223);
    ctx.textAlign = 'left';

    // Source to GND
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(mx, 230);
    ctx.lineTo(mx, gndY);
    ctx.stroke();

    // Gate drive line + R_gate + 10k Pull-down
    const gateY = 212;
    ctx.strokeStyle = diag.ghostSpin ? '#f59e0b' : '#a855f7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, gateY);
    ctx.lineTo(mx - 28, gateY);
    ctx.stroke();

    // Pull-down resistor 10k
    const pdX = mx - 52;
    ctx.save();
    ctx.globalAlpha = s.hasPullDown ? 1 : 0.18;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pdX, gateY);
    ctx.lineTo(pdX, gndY);
    ctx.stroke();
    ctx.fillStyle = '#78350f';
    ctx.fillRect(pdX - 7, gateY + 12, 14, 24);
    ctx.strokeRect(pdX - 7, gateY + 12, 14, 24);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
    ctx.fillText('10kΩ', pdX - 12, gateY + 49);
    ctx.restore();

    // ESP32 PWM Output badge
    ctx.fillStyle = diag.isBoot ? '#7c2d12' : '#3b1b5e';
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(22, gateY - 14, 74, 28, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillText(diag.isBoot ? 'BOOT Hi-Z' : `PWM ${diag.effectiveDuty}%`, 29, gateY + 4);

    // Animated Current Electrons!
    if (diag.effectiveDuty > 2) {
      const phase = (this.time * 4.5) % 1;
      const drawDot = (x, y, col) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      };
      // Main drive current flowing down through motor & MOSFET
      drawDot(mx, railY + phase * (gndY - railY), '#fef08a');
      drawDot(mx, railY + ((phase + 0.5) % 1) * (gndY - railY), '#fef08a');
      // Freewheeling diode loop current during PWM OFF phase
      if (s.hasDiode && diag.effectiveDuty < 98) {
        const dp = (this.time * 6) % 1;
        drawDot(dx, 142 - dp * 74, '#4ade80');
      }
    }

    // Spark / Breakdown Visual Effect when Flyback Diode is removed!
    if (diag.mosfetBlown) {
      ctx.save();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      const jitter = Math.sin(this.time * 42) * 5;
      ctx.beginPath();
      ctx.moveTo(mx - 12, 186);
      ctx.lineTo(mx + jitter, 174);
      ctx.lineTo(mx + 14, 188);
      ctx.stroke();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.92)';
      ctx.beginPath();
      ctx.roundRect(18, H - 72, schW - 36, 26, 5);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10.5px "Noto Sans Thai", sans-serif';
      ctx.fillText(`🔥 Back-EMF +${diag.backEmfPeak.toFixed(0)}V ทะลุ MOSFET!`, 26, H - 55);
      ctx.restore();
    } else if (diag.ghostSpin) {
      ctx.fillStyle = 'rgba(217, 119, 6, 0.94)';
      ctx.beginPath();
      ctx.roundRect(18, H - 72, schW - 36, 26, 5);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10.5px "Noto Sans Thai", sans-serif';
      ctx.fillText('⚠ ขา Gate ลอย! มอเตอร์หมุนเองตอนบูต!', 26, H - 55);
    } else if (diag.mcuBrownout) {
      ctx.fillStyle = 'rgba(234, 88, 12, 0.94)';
      ctx.beginPath();
      ctx.roundRect(18, H - 72, schW - 36, 26, 5);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10.5px "Noto Sans Thai", sans-serif';
      ctx.fillText(`⚠ ไฟตก ${diag.vBattMin.toFixed(2)}V → ESP32 รีเซ็ต!`, 26, H - 55);
    }

    // --- RIGHT HALF: 3-CHANNEL REAL-TIME OSCILLOSCOPE ---
    const scopeX = schW + 6;
    const scopeW = W - scopeX - 8;
    ctx.fillStyle = '#04080f';
    ctx.fillRect(scopeX, 8, scopeW, H - 16);
    ctx.strokeStyle = 'rgba(56,189,248,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(scopeX, 8, scopeW, H - 16);

    // Scope graticule grid
    ctx.strokeStyle = 'rgba(56,189,248,0.09)';
    for (let gx = scopeX; gx < scopeX + scopeW; gx += scopeW / 8) {
      ctx.beginPath();
      ctx.moveTo(gx, 8);
      ctx.lineTo(gx, H - 8);
      ctx.stroke();
    }
    for (let gy = 8; gy < H - 8; gy += (H - 16) / 6) {
      ctx.beginPath();
      ctx.moveTo(scopeX, gy);
      ctx.lineTo(scopeX + scopeW, gy);
      ctx.stroke();
    }

    const chH = (H - 36) / 3;
    const cycles = Math.max(2, Math.min(5, s.freqKhz / 7));
    const scroll = this.time * 1.4;

    // Helper to draw a scope trace
    const plotChannel = (rowIdx, label, color, sampleFn, dangerLineY = null) => {
      const topY = 20 + rowIdx * chH;
      const baseY = topY + chH - 14;
      const ampH = chH - 26;

      ctx.fillStyle = color;
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.fillText(label, scopeX + 8, topY + 11);

      if (dangerLineY !== null) {
        const dy = baseY - dangerLineY * ampH;
        ctx.strokeStyle = 'rgba(239,68,68,0.55)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(scopeX + 4, dy);
        ctx.lineTo(scopeX + scopeW - 4, dy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#f87171';
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.fillText('20V MAX LIMIT', scopeX + scopeW - 78, dy - 3);
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const steps = 160;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = scopeX + 4 + u * (scopeW - 8);
        const phase = (u * cycles + scroll) % 1;
        const vNorm = sampleFn(phase, u);
        const y = baseY - Math.max(-0.15, Math.min(1.18, vNorm)) * ampH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    const dutyFrac = diag.effectiveDuty / 100;

    // CH1: V_GS Gate Voltage (3.3V PWM + ringing if R_gate too small!)
    plotChannel(0, `CH1: V_GS (Gate • R=${s.rGate}Ω • ${diag.gateRinging})`, '#a855f7', (p) => {
      if (diag.ghostSpin) return 0.65 + Math.sin(p * 18) * 0.12;
      if (dutyFrac <= 0.01) return 0;
      const isOn = p < dutyFrac;
      let val = isOn ? 0.78 : 0.0;
      // Gate ringing at rising edge when R_gate < 12 Ohm
      if (isOn && p < 0.14 && s.rGate < 12) {
        const ringAmp = (12 - s.rGate) * 0.028;
        val += Math.exp(-p * 28) * Math.sin(p * 180) * ringAmp;
      }
      // Slow RC rise when R_gate > 50 Ohm
      if (isOn && s.rGate > 45) {
        const tau = (s.rGate - 30) * 0.0022;
        val *= 1 - Math.exp(-p / Math.max(0.005, tau));
      }
      return val;
    });

    // CH2: V_DS Drain Voltage (Shows massive Back-EMF inductive spike when Flyback Diode is OFF!)
    plotChannel(
      1,
      `CH2: V_DS (Drain • Peak ${diag.backEmfPeak.toFixed(1)}V)`,
      diag.mosfetBlown ? '#ef4444' : '#22c55e',
      (p) => {
        if (dutyFrac <= 0.01) return 0.15;
        const isOn = p < dutyFrac;
        if (isOn) return 0.04; // MOSFET ON -> Drain pulled near 0V
        const offP = p - dutyFrac;
        if (!s.hasDiode) {
          // Huge inductive flyback voltage spike!
          const spike = Math.exp(-offP * 24) * (diag.backEmfPeak / 42);
          const ring = Math.exp(-offP * 16) * Math.sin(offP * 140) * 0.15;
          return 0.15 + spike + ring;
        }
        // Clamped cleanly at Vbatt + 0.4V Schottky Vf
        return 0.18 + Math.exp(-offP * 30) * 0.06;
      },
      0.52 // 20V limit line
    );

    // CH3: +3.7V Battery Rail Voltage (Shows Brownout Voltage Sag without 470uF Bulk Cap!)
    plotChannel(2, `CH3: +VBAT Rail (Min ${diag.vBattMin.toFixed(2)}V)`, '#38bdf8', (p) => {
      const ripple = s.hasBulkCap ? 0.05 : 0.28;
      const isOn = p < dutyFrac;
      const base = (diag.vBattMin - 2.2) / 1.8;
      return base + (isOn ? -ripple * 0.5 : ripple * 0.4) * Math.sin(p * Math.PI * 2);
    });
  }
}

// ============================================================================
// LAB 2: FLIR THERMAL CAMERA & IPC-2221 TRACE BURNOUT SIMULATOR
// ============================================================================
export class ThermalTraceSim {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  state: {
    currentA: number;
    traceWidthMm: number;
    copperOz: number;
    viaCount: number;
    lengthMm: number;
    ambientC: number;
  };
  time: number;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.state = {
      currentA: 8.0,
      traceWidthMm: 0.4,  // Start thin so user immediately sees it overheat & fixes it!
      copperOz: 1,
      viaCount: 1,
      lengthMm: 32,
      ambientC: 25,
    };
    this.time = 0;
  }

  computePhysics() {
    const s = this.state;
    const thicknessMils = s.copperOz * 1.378;
    const widthMils = s.traceWidthMm / 0.0254;
    const areaMils2 = Math.max(1, widthMils * thicknessMils);

    // Inverse IPC-2221 External Layer: dT = (I / (0.048 * A^0.725))^(1/0.44)
    const denom = 0.048 * Math.pow(areaMils2, 0.725);
    const deltaTTrace = Math.min(220, Math.pow(s.currentA / denom, 1 / 0.44));
    const traceTempC = s.ambientC + deltaTTrace;

    // Via heating (~1.5A safe per 0.3mm drill via)
    const currentPerVia = s.currentA / Math.max(1, s.viaCount);
    const deltaTVia = Math.min(240, Math.pow(currentPerVia / 0.42, 1.85) * 3.8);
    const viaTempC = s.ambientC + deltaTVia;

    // Resistance & Power Dissipation
    const thicknessMm = s.copperOz * 0.035;
    const resistanceOhm = (1.72e-5 * s.lengthMm) / Math.max(0.005, s.traceWidthMm * thicknessMm);
    // Temperature coefficient of copper (+0.393%/°C)
    const hotResOhm = resistanceOhm * (1 + 0.00393 * Math.min(180, deltaTTrace));
    const vDropMv = s.currentA * hotResOhm * 1000;
    const powerLossW = s.currentA * s.currentA * hotResOhm;

    // Recommended safe trace width for dT = 15°C
    const recArea = Math.pow(s.currentA / (0.048 * Math.pow(15, 0.44)), 1 / 0.725);
    const recWidthMm = (recArea / thicknessMils) * 0.0254;
    const recVias = Math.max(1, Math.ceil(s.currentA / 1.5));
    const maxTempC = Math.max(traceTempC, viaTempC);
    const status =
      maxTempC >= 130
        ? 'BURNOUT (FR-4 Delamination >130°C!)'
        : maxTempC >= 70
        ? 'HOT WARNING (ควรขยายเส้น/เพิ่ม Via)'
        : 'SAFE SENIOR DESIGN (≤ 70°C)';

    return {
      traceTempC,
      viaTempC,
      maxTempC,
      vDropMv,
      powerLossW,
      hotResMOhm: hotResOhm * 1000,
      recWidthMm,
      recVias,
      status,
    };
  }

  update(dt) {
    this.time += dt;
    const phys = this.computePhysics();
    this.draw(phys);
    return phys;
  }

  draw(phys) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const s = this.state;

    // Background cool FR-4 thermal base (25°C)
    ctx.fillStyle = thermalColor(s.ambientC);
    ctx.fillRect(0, 0, W, H);

    // Subtle PCB outline
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    const midY = H * 0.52;
    const padLeftX = 86;
    const padRightX = W - 86;
    const viaClusterX = W * 0.56;
    const tracePx = Math.max(4, Math.min(54, s.traceWidthMm * 15));

    // Soft thermal diffusion halo along trace
    const drawHeatGlow = (x1, y1, x2, y2, radius, tempC) => {
      const grad = ctx.createLinearGradient(0, y1 - radius, 0, y1 + radius);
      grad.addColorStop(0, 'rgba(12,14,48,0)');
      grad.addColorStop(0.32, thermalColor(s.ambientC + (tempC - s.ambientC) * 0.45));
      grad.addColorStop(0.5, thermalColor(tempC));
      grad.addColorStop(0.68, thermalColor(s.ambientC + (tempC - s.ambientC) * 0.45));
      grad.addColorStop(1, 'rgba(12,14,48,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = radius * 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    drawHeatGlow(padLeftX, midY, padRightX, midY, tracePx * 1.4 + 26, phys.traceTempC);

    // Via cluster localized thermal hotspot!
    const viaRad = 32 + Math.min(48, (phys.viaTempC - 25) * 0.35);
    const viaGrad = ctx.createRadialGradient(viaClusterX, midY, 4, viaClusterX, midY, viaRad);
    viaGrad.addColorStop(0, thermalColor(phys.viaTempC));
    viaGrad.addColorStop(0.45, thermalColor(s.ambientC + (phys.viaTempC - s.ambientC) * 0.55));
    viaGrad.addColorStop(1, 'rgba(12,14,48,0)');
    ctx.fillStyle = viaGrad;
    ctx.beginPath();
    ctx.arc(viaClusterX, midY, viaRad, 0, Math.PI * 2);
    ctx.fill();

    // Actual Copper Trace Geometry Overlay
    ctx.strokeStyle = phys.traceTempC > 130 ? '#ffffff' : 'rgba(255,255,255,0.85)';
    ctx.lineWidth = tracePx;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(padLeftX, midY);
    ctx.lineTo(padRightX, midY);
    ctx.stroke();

    // Inner thermal color fill on copper trace
    ctx.strokeStyle = thermalColor(phys.traceTempC);
    ctx.lineWidth = Math.max(2, tracePx - 3);
    ctx.beginPath();
    ctx.moveTo(padLeftX, midY);
    ctx.lineTo(padRightX, midY);
    ctx.stroke();

    // Animated current flow arrows proportional to currentA
    const flowSpeed = s.currentA * 18;
    const offset = (this.time * flowSpeed) % 44;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let x = padLeftX + 20 + offset; x < padRightX - 20; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x + 7, midY);
      ctx.lineTo(x - 4, midY - 4);
      ctx.lineTo(x - 4, midY + 4);
      ctx.closePath();
      ctx.fill();
    }

    // Left Battery Pad (+3.7V) & Right Motor Stage Pad
    const terminalPads: Array<[number, string]> = [
      [padLeftX, '+BATT IN'],
      [padRightX, '4× MOTORS'],
    ];
    for (const [px, lbl] of terminalPads) {
      ctx.fillStyle = '#e5be4a';
      ctx.beginPath();
      ctx.roundRect(px - 28, midY - 26, 56, 52, 8);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, px, midY + 4);
    }

    // Render Individual Vias in Parallel Array
    const cols = Math.min(4, s.viaCount);
    const rows = Math.ceil(s.viaCount / 4);
    for (let i = 0; i < s.viaCount; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const vx = viaClusterX + (c - (cols - 1) / 2) * 14;
      const vy = midY + (r - (rows - 1) / 2) * 14;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(vx, vy, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(vx, vy, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // FLIR Crosshair Probes
    const drawProbe = (x, y, label, tempC) => {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - 8, y);
      ctx.lineTo(x + 8, y);
      ctx.moveTo(x, y - 8);
      ctx.lineTo(x, y + 8);
      ctx.stroke();

      ctx.fillStyle = 'rgba(7,11,20,0.84)';
      ctx.beginPath();
      ctx.roundRect(x - 58, y - 54, 116, 36, 6);
      ctx.fill();
      ctx.strokeStyle = tempC > 130 ? '#ef4444' : tempC > 70 ? '#f59e0b' : '#38bdf8';
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, y - 39);
      ctx.fillStyle = tempC > 130 ? '#fca5a5' : tempC > 70 ? '#fde68a' : '#7dd3fc';
      ctx.font = 'bold 13px "JetBrains Mono", monospace';
      ctx.fillText(`${tempC.toFixed(1)} °C`, x, y - 24);
    };

    drawProbe(W * 0.3, midY, `TRACE (${s.traceWidthMm.toFixed(2)}mm)`, phys.traceTempC);
    drawProbe(viaClusterX, midY + 46, `VIA ARRAY (${s.viaCount}×)`, phys.viaTempC);

    // Thermal Colorbar Legend on right edge
    const barX = W - 26;
    const barH = H - 90;
    for (let y = 0; y < barH; y++) {
      const t = 160 - (y / barH) * 135;
      ctx.fillStyle = thermalColor(t);
      ctx.fillRect(barX, 45 + y, 12, 2);
    }
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('160°C', barX - 3, 52);
    ctx.fillText('25°C', barX - 3, 45 + barH);

    // Burnout Warning Banner
    ctx.textAlign = 'left';
    ctx.fillStyle =
      phys.maxTempC >= 130
        ? 'rgba(220,38,38,0.92)'
        : phys.maxTempC >= 70
        ? 'rgba(217,119,6,0.92)'
        : 'rgba(21,128,61,0.88)';
    ctx.beginPath();
    ctx.roundRect(24, 24, W - 70, 28, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11.5px "Noto Sans Thai", "JetBrains Mono", sans-serif';
    ctx.fillText(
      `FLIR CAM • ${phys.status}  |  Vdrop: ${phys.vDropMv.toFixed(1)}mV  |  Loss: ${phys.powerLossW.toFixed(2)}W`,
      34,
      42
    );
  }
}

// ============================================================================
// LAB 3: RETURN CURRENT, EMI HOT-LOOP, GYRO NOISE & 2.4GHz RF SIMULATOR
// ============================================================================
export class EMISignalIntegritySim {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  state: {
    arch: string;
    copperUnderAnt: boolean;
    motorThrottle: number;
  };
  time: number;
  gyroHistory: number[];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.state = {
      arch: 'bad',          // 'bad' | '2layer' | 'senior4l'
      copperUnderAnt: true, // Demonstrates RF Antenna Keep-Out Zone
      motorThrottle: 75,    // 0..100%
    };
    this.time = 0;
    this.gyroHistory = new Array(110).fill(0);
  }

  getMetrics() {
    const s = this.state;
    const load = s.motorThrottle / 100;
    const emiNoiseDegS =
      s.arch === 'bad'
        ? 18.5 * load + 1.2
        : s.arch === '2layer'
        ? 5.2 * load + 0.6
        : 0.45 * load + 0.25;
    const loopAreaMm2 = s.arch === 'bad' ? 285 : s.arch === '2layer' ? 74 : 11;
    const rssiDbm = s.copperUnderAnt ? -87 : -41;
    const wifiRangeM = s.copperUnderAnt ? 2.4 : 38.0;
    return { emiNoiseDegS, loopAreaMm2, rssiDbm, wifiRangeM };
  }

  update(dt) {
    this.time += dt;
    const m = this.getMetrics();
    // Generate realistic Gyro Roll Rate noise sample (simulated 20kHz aliasing into IMU)
    const sample =
      (Math.sin(this.time * 55) * 0.45 +
        Math.sin(this.time * 137) * 0.35 +
        (Math.random() - 0.5) * 1.1) *
      m.emiNoiseDegS;
    this.gyroHistory.push(sample);
    if (this.gyroHistory.length > 110) this.gyroHistory.shift();

    this.draw(m);
    return m;
  }

  draw(m) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const s = this.state;

    ctx.fillStyle = '#060a12';
    ctx.fillRect(0, 0, W, H);

    // --- LEFT: TOP-DOWN PCB EMI & RETURN CURRENT VIEW ---
    const pcbW = Math.floor(W * 0.52);
    const bx = 18;
    const by = 22;
    const bw = pcbW - 32;
    const bh = H - 44;

    // PCB Substrate
    ctx.fillStyle = s.arch === 'senior4l' ? '#131826' : '#0d3d24';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 2.4GHz Wi-Fi Antenna Zone at top center
    const antX = bx + bw * 0.32;
    const antW = bw * 0.36;
    const antY = by + 6;
    const antH = 42;
    if (s.copperUnderAnt) {
      // Bad: Copper poured under antenna!
      ctx.fillStyle = 'rgba(14,165,233,0.45)';
      ctx.fillRect(antX, antY, antW, antH);
    } else {
      // Good: Clean FR-4 Keep-Out Zone
      ctx.fillStyle = 'rgba(15,23,42,0.85)';
      ctx.fillRect(antX, antY, antW, antH);
    }
    ctx.strokeStyle = s.copperUnderAnt ? '#ef4444' : '#22c55e';
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(antX, antY, antW, antH);
    ctx.setLineDash([]);

    // Animated RF Radio Waves radiating from Antenna
    const waveMax = s.copperUnderAnt ? 16 : 62;
    for (let i = 0; i < 3; i++) {
      const r = ((this.time * 42 + i * 22) % waveMax) + 6;
      const alpha = Math.max(0, 1 - r / waveMax) * (s.copperUnderAnt ? 0.35 : 0.75);
      ctx.strokeStyle = s.copperUnderAnt
        ? `rgba(239,68,68,${alpha})`
        : `rgba(56,189,248,${alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx + bw * 0.5, antY + 14, r, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      s.copperUnderAnt ? 'ANT BLOCKED (COPPER!)' : '2.4GHz KEEP-OUT OK',
      bx + bw * 0.5,
      antY + 34
    );

    // Split Ground Slot in 'bad' architecture
    const imuX = bx + bw * 0.5;
    const imuY = by + bh * 0.52;
    if (s.arch === 'bad') {
      ctx.fillStyle = '#05080f';
      ctx.fillRect(bx + 18, imuY - 26, bw - 36, 10);
      ctx.fillStyle = '#fca5a5';
      ctx.font = 'bold 9px "JetBrains Mono", monospace';
      ctx.fillText('SPLIT GND SLOT (กระแสต้องวิ่งอ้อม!)', imuX, imuY - 18);
    }

    // Quiet AGND Island in Senior 4-Layer
    if (s.arch === 'senior4l') {
      ctx.fillStyle = 'rgba(34,197,94,0.14)';
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.roundRect(imuX - 42, imuY - 30, 84, 60, 8);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#86efac';
      ctx.font = 'bold 9px "JetBrains Mono", monospace';
      ctx.fillText('QUIET AGND ISLAND', imuX, imuY - 19);
    }

    // Central IMU Chip (MPU6050 / ICM-42688-P)
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = m.emiNoiseDegS > 10 ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.fillRect(imuX - 20, imuY - 14, 40, 28);
    ctx.strokeRect(imuX - 20, imuY - 14, 40, 28);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillText('IMU', imuX, imuY + 4);

    // Corner MOSFET Stage (Top-Left) & Battery Connector (Bottom Center)
    const mosX = bx + 38;
    const mosY = by + 78;
    const battX = bx + bw * 0.5;
    const battY = by + bh - 26;

    // Animated Magnetic B-Field EMI Radiation Rings
    const emiStrength = (s.motorThrottle / 100) * (s.arch === 'bad' ? 1.0 : s.arch === '2layer' ? 0.45 : 0.14);
    const maxR = 24 + emiStrength * 125;
    for (let i = 0; i < 4; i++) {
      const r = ((this.time * 68 + i * (maxR / 4)) % maxR) + 8;
      const alpha = Math.max(0, (1 - r / maxR) * emiStrength * 0.78);
      ctx.strokeStyle = s.arch === 'senior4l' ? `rgba(34,197,94,${alpha})` : `rgba(249,115,22,${alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.arch === 'bad' ? imuX - 18 : mosX + 10, s.arch === 'bad' ? imuY : mosY + 8, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Forward (+BATT Red) and Return (GND Cyan) Current Loops
    const drawLoopParticles = (pts, color, speed) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();

      if (s.motorThrottle < 5) return;
      const segs = pts.length - 1;
      for (let k = 0; k < 4; k++) {
        const u = ((this.time * speed + k / 4) % 1) * segs;
        const idx = Math.min(segs - 1, Math.floor(u));
        const t = u - idx;
        const px = pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * t;
        const py = pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * t;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (s.arch === 'bad') {
      // Forward goes along left edge; Return detours right through center under IMU!
      drawLoopParticles([[battX - 10, battY], [bx + 22, battY], [bx + 22, mosY], [mosX, mosY]], '#ef4444', 0.8);
      drawLoopParticles([[mosX, mosY + 12], [imuX + 26, mosY + 12], [imuX + 26, imuY + 16], [battX + 10, battY]], '#38bdf8', 0.8);
    } else if (s.arch === '2layer') {
      // Return stays closer along left edge (smaller loop)
      drawLoopParticles([[battX - 10, battY], [bx + 26, battY], [bx + 26, mosY], [mosX, mosY]], '#ef4444', 0.9);
      drawLoopParticles([[mosX, mosY + 14], [bx + 44, mosY + 14], [bx + 44, battY - 8], [battX + 10, battY]], '#38bdf8', 0.9);
    } else {
      // Senior 4-Layer: High-frequency switching loop closes locally in 10uF Corner MLCC!
      drawLoopParticles([[mosX - 12, mosY - 12], [mosX + 16, mosY - 12], [mosX + 16, mosY + 16], [mosX - 12, mosY + 16], [mosX - 12, mosY - 12]], '#22c55e', 1.6);
      // Only clean DC current flows from battery on internal plane
      ctx.strokeStyle = 'rgba(239,68,68,0.45)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(battX, battY);
      ctx.lineTo(bx + 22, battY);
      ctx.lineTo(bx + 22, mosY);
      ctx.stroke();
    }

    // MOSFET & Battery labels
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2;
    ctx.fillRect(mosX - 16, mosY - 10, 32, 22);
    ctx.strokeRect(mosX - 16, mosY - 10, 32, 22);
    ctx.fillStyle = '#fed7aa';
    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    ctx.fillText('MOS', mosX, mosY + 4);

    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('LiPo PH2.0', battX, battY + 14);

    // --- RIGHT: LIVE SIMULATED GYRO NOISE GRAPH & RF METRICS ---
    const gx = pcbW + 8;
    const gw = W - gx - 12;
    ctx.fillStyle = '#04080f';
    ctx.fillRect(gx, 22, gw, bh);
    ctx.strokeStyle = 'rgba(56,189,248,0.28)';
    ctx.strokeRect(gx, 22, gw, bh);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 11px "JetBrains Mono", monospace';
    ctx.fillText('LIVE IMU GYRO ROLL RATE (DEG/S)', gx + 10, 42);

    const midGraphY = 22 + bh * 0.42;
    // Zero reference line
    ctx.strokeStyle = 'rgba(148,163,184,0.25)';
    ctx.beginPath();
    ctx.moveTo(gx + 8, midGraphY);
    ctx.lineTo(gx + gw - 8, midGraphY);
    ctx.stroke();

    // Plot live Gyro Noise Waveform
    ctx.strokeStyle = m.emiNoiseDegS > 10 ? '#ef4444' : m.emiNoiseDegS > 2 ? '#f59e0b' : '#22c55e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    this.gyroHistory.forEach((val, idx) => {
      const px = gx + 8 + (idx / (this.gyroHistory.length - 1)) * (gw - 16);
      const py = midGraphY - Math.max(-68, Math.min(68, val * 2.4));
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Readout Boxes at bottom right
    const boxY = by + bh - 86;
    ctx.fillStyle = 'rgba(15,23,42,0.9)';
    ctx.fillRect(gx + 8, boxY, gw - 16, 76);
    ctx.strokeStyle = 'rgba(148,163,184,0.2)';
    ctx.strokeRect(gx + 8, boxY, gw - 16, 76);

    ctx.fillStyle = m.emiNoiseDegS > 10 ? '#fca5a5' : '#86efac';
    ctx.font = 'bold 11px "JetBrains Mono", monospace';
    ctx.fillText(`Gyro Noise Floor: ±${m.emiNoiseDegS.toFixed(1)} °/s`, gx + 16, boxY + 20);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(`Hot-Loop Area: ${m.loopAreaMm2} mm²`, gx + 16, boxY + 40);
    ctx.fillStyle = s.copperUnderAnt ? '#fca5a5' : '#7dd3fc';
    ctx.fillText(`Wi-Fi RSSI: ${m.rssiDbm} dBm (~${m.wifiRangeM}m)`, gx + 16, boxY + 60);
  }
}

// ============================================================================
// LAB 4: INTERACTIVE HANDS-ON PCB ROUTING & LIVE DRC SANDBOX
// ============================================================================
export class InteractiveRouterSandbox {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  onChange: (report: { score: number; errors: string[]; passed: boolean }) => void;
  gridCols: number;
  gridRows: number;
  toolWidthMm: number;
  toolNet: string;
  segments: Array<{ c1: number; r1: number; c2: number; r2: number; net: string; widthMm: number }>;
  activeStart: { col: number; row: number } | null;
  hoverCell: { col: number; row: number } | null;
  pads: Array<{ id: string; net: string; col: number; row: number; label: string; color: string }>;
  keepOut: { c1: number; r1: number; c2: number; r2: number };

  constructor(
    canvas: HTMLCanvasElement,
    onChange: (report: { score: number; errors: string[]; passed: boolean }) => void
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onChange = onChange;

    this.gridCols = 16;
    this.gridRows = 10;
    this.toolWidthMm = 2.5; // 0.25 | 1.0 | 2.5
    this.toolNet = 'VBAT';  // 'VBAT' | 'PWM' | 'I2C'
    this.segments = [];
    this.activeStart = null;
    this.hoverCell = null;

    // Fixed Pads on 16x10 Grid
    this.pads = [
      { id: 'BATT+', net: 'VBAT', col: 2, row: 8, label: '+3.7V IN', color: '#ef4444' },
      { id: 'MOT+',  net: 'VBAT', col: 13, row: 2, label: 'M1 (+)',  color: '#ef4444' },
      { id: 'GPIO3', net: 'PWM',  col: 4, row: 5, label: 'ESP32 PWM', color: '#f59e0b' },
      { id: 'GATE',  net: 'PWM',  col: 11, row: 3, label: 'MOS GATE', color: '#f59e0b' },
      { id: 'SDA1',  net: 'I2C',  col: 4, row: 7, label: 'ESP SDA',  color: '#a855f7' },
      { id: 'SDA2',  net: 'I2C',  col: 9, row: 6, label: 'IMU SDA',  color: '#a855f7' },
    ];

    // RF Antenna Keep-Out Zone (cols 6..9, rows 0..2)
    this.keepOut = { c1: 6, r1: 0, c2: 9, r2: 2 };

    this._bindEvents();
    this.loadBeginnerMistakes();
  }

  _cellToPx(col, row) {
    const padX = 28;
    const padY = 24;
    const cw = (this.canvas.width - padX * 2) / (this.gridCols - 1);
    const ch = (this.canvas.height - padY * 2) / (this.gridRows - 1);
    return { x: padX + col * cw, y: padY + row * ch };
  }

  _pxToCell(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) * (this.canvas.width / rect.width);
    const sy = (clientY - rect.top) * (this.canvas.height / rect.height);
    const padX = 28;
    const padY = 24;
    const cw = (this.canvas.width - padX * 2) / (this.gridCols - 1);
    const ch = (this.canvas.height - padY * 2) / (this.gridRows - 1);
    const col = Math.max(0, Math.min(this.gridCols - 1, Math.round((sx - padX) / cw)));
    const row = Math.max(0, Math.min(this.gridRows - 1, Math.round((sy - padY) / ch)));
    return { col, row };
  }

  _bindEvents() {
    this.canvas.addEventListener('pointermove', (e) => {
      this.hoverCell = this._pxToCell(e.clientX, e.clientY);
      this.draw();
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) {
        this.activeStart = null;
        this.draw();
        return;
      }
      const cell = this._pxToCell(e.clientX, e.clientY);
      // Auto-select net if clicking directly on a pad
      const hitPad = this.pads.find((p) => p.col === cell.col && p.row === cell.row);
      if (hitPad && !this.activeStart) {
        this.toolNet = hitPad.net;
        this.activeStart = cell;
      } else if (!this.activeStart) {
        this.activeStart = cell;
      } else {
        if (this.activeStart.col !== cell.col || this.activeStart.row !== cell.row) {
          this.segments.push({
            c1: this.activeStart.col,
            r1: this.activeStart.row,
            c2: cell.col,
            r2: cell.row,
            net: this.toolNet,
            widthMm: this.toolWidthMm,
          });
          // Finish chain if landing on destination pad, else continue routing!
          if (hitPad) this.activeStart = null;
          else this.activeStart = cell;
          this.evaluateDRC();
        } else {
          this.activeStart = null;
        }
      }
      this.draw();
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  clearAll() {
    this.segments = [];
    this.activeStart = null;
    this.evaluateDRC();
    this.draw();
  }

  undo() {
    this.segments.pop();
    this.activeStart = null;
    this.evaluateDRC();
    this.draw();
  }

  loadBeginnerMistakes() {
    this.activeStart = null;
    this.segments = [
      // Mistake 1: VBAT routed with 0.25mm trace AND straight through RF Antenna Keep-out!
      { c1: 2, r1: 8, c2: 2, r2: 1, net: 'VBAT', widthMm: 0.25 },
      { c1: 2, r1: 1, c2: 13, r2: 1, net: 'VBAT', widthMm: 0.25 },
      { c1: 13, r1: 1, c2: 13, r2: 2, net: 'VBAT', widthMm: 0.25 },
      // Mistake 2: PWM with 90-degree corner
      { c1: 4, r1: 5, c2: 11, r2: 5, net: 'PWM', widthMm: 0.25 },
      { c1: 11, r1: 5, c2: 11, r2: 3, net: 'PWM', widthMm: 0.25 },
      // Mistake 3: I2C missing!
    ];
    this.evaluateDRC();
    this.draw();
  }

  loadSeniorSolution() {
    this.activeStart = null;
    this.segments = [
      // VBAT wide 2.5mm trace avoiding Keep-out with 45-degree corners!
      { c1: 2, r1: 8, c2: 12, r2: 8, net: 'VBAT', widthMm: 2.5 },
      { c1: 12, r1: 8, c2: 13, r2: 7, net: 'VBAT', widthMm: 2.5 },
      { c1: 13, r1: 7, c2: 13, r2: 2, net: 'VBAT', widthMm: 2.5 },
      // PWM 0.25mm with clean 45-degree bend
      { c1: 4, r1: 5, c2: 9, r2: 5, net: 'PWM', widthMm: 0.25 },
      { c1: 9, r1: 5, c2: 11, r2: 3, net: 'PWM', widthMm: 0.25 },
      // I2C clean short 45-degree route far from high-current motor edge
      { c1: 4, r1: 7, c2: 8, r2: 7, net: 'I2C', widthMm: 0.25 },
      { c1: 8, r1: 7, c2: 9, r2: 6, net: 'I2C', widthMm: 0.25 },
    ];
    this.evaluateDRC();
    this.draw();
  }

  _isNetConnected(netName) {
    const netPads = this.pads.filter((p) => p.net === netName);
    if (netPads.length < 2) return false;
    const startKey = `${netPads[0].col},${netPads[0].row}`;
    const goalKey = `${netPads[1].col},${netPads[1].row}`;
    const adj = new Map();
    const addEdge = (a, b) => {
      if (!adj.has(a)) adj.set(a, []);
      adj.get(a).push(b);
    };
    this.segments
      .filter((s) => s.net === netName)
      .forEach((s) => {
        const k1 = `${s.c1},${s.r1}`;
        const k2 = `${s.c2},${s.r2}`;
        addEdge(k1, k2);
        addEdge(k2, k1);
      });
    const visited = new Set([startKey]);
    const queue = [startKey];
    while (queue.length) {
      const cur = queue.shift();
      if (cur === goalKey) return true;
      for (const nxt of adj.get(cur) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    return false;
  }

  evaluateDRC() {
    const errors = [];
    const vbatOk = this._isNetConnected('VBAT');
    const pwmOk = this._isNetConnected('PWM');
    const i2cOk = this._isNetConnected('I2C');

    // 1. Check VBAT minimum trace width (must be >= 2.0mm)
    const thinVbat = this.segments.some((s) => s.net === 'VBAT' && s.widthMm < 2.0);
    if (thinVbat) {
      errors.push('❌ DRC-01: ราง +3.7V (VBAT) เล็กเกินไป (< 2.0 mm) จะร้อนไหม้ที่ 8A! ให้เลือกความกว้าง 2.5 mm');
    }

    // 2. Check RF Antenna Keep-Out Zone violation
    const hitsKeepout = this.segments.some((s) => {
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const c = s.c1 + ((s.c2 - s.c1) * i) / steps;
        const r = s.r1 + ((s.r2 - s.r1) * i) / steps;
        if (c >= this.keepOut.c1 && c <= this.keepOut.c2 && r >= this.keepOut.r1 && r <= this.keepOut.r2) {
          return true;
        }
      }
      return false;
    });
    if (hitsKeepout) {
      errors.push('❌ DRC-02: มีลายทองแดงลากผ่านเขตห้ามวางทองแดงใต้เสา Wi-Fi (Antenna Keep-Out Zone)!');
    }

    // 3. Check 90-degree sharp corners between adjacent segments of same net
    let has90Deg = false;
    for (let i = 0; i < this.segments.length; i++) {
      for (let j = i + 1; j < this.segments.length; j++) {
        const a = this.segments[i];
        const b = this.segments[j];
        if (a.net !== b.net) continue;
        const shared =
          (a.c2 === b.c1 && a.r2 === b.r1) ||
          (a.c1 === b.c2 && a.r1 === b.r2) ||
          (a.c2 === b.c2 && a.r2 === b.r2) ||
          (a.c1 === b.c1 && a.r1 === b.r1);
        if (shared) {
          const dot = (a.c2 - a.c1) * (b.c2 - b.c1) + (a.r2 - a.r1) * (b.r2 - b.r1);
          if (dot === 0) has90Deg = true;
        }
      }
    }
    if (has90Deg) {
      errors.push('⚠ DRC-03: พบมุมหักฉาก 90° — แนะนำให้หักมุม 45° เพื่อลด Acid Trap และการสะท้อนสัญญาณ');
    }

    // 4. Unrouted nets
    if (!vbatOk) errors.push('⚡ Unrouted: ยังต่อเส้น +3.7V IN → M1 (+) ไม่ครบ');
    if (!pwmOk) errors.push('⚡ Unrouted: ยังต่อเส้น ESP32 PWM → MOS GATE ไม่ครบ');
    if (!i2cOk) errors.push('⚡ Unrouted: ยังต่อเส้น ESP SDA → IMU SDA ไม่ครบ');

    const routedCount = [vbatOk, pwmOk, i2cOk].filter(Boolean).length;
    let score = Math.round((routedCount / 3) * 100);
    if (thinVbat) score = Math.max(0, score - 30);
    if (hitsKeepout) score = Math.max(0, score - 30);
    if (has90Deg) score = Math.max(0, score - 10);

    const report = { score, errors, passed: errors.length === 0 && routedCount === 3 };
    if (this.onChange) this.onChange(report);
    return report;
  }

  draw() {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;

    ctx.fillStyle = '#091811';
    ctx.fillRect(0, 0, W, H);

    // Draw PCB Grid Dots
    ctx.fillStyle = 'rgba(148,163,184,0.28)';
    for (let c = 0; c < this.gridCols; c++) {
      for (let r = 0; r < this.gridRows; r++) {
        const p = this._cellToPx(c, r);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Draw RF Antenna Keep-Out Zone
    const ko1 = this._cellToPx(this.keepOut.c1, this.keepOut.r1);
    const ko2 = this._cellToPx(this.keepOut.c2, this.keepOut.r2);
    ctx.fillStyle = 'rgba(239,68,68,0.14)';
    ctx.fillRect(ko1.x - 10, ko1.y - 10, ko2.x - ko1.x + 20, ko2.y - ko1.y + 20);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(ko1.x - 10, ko1.y - 10, ko2.x - ko1.x + 20, ko2.y - ko1.y + 20);
    ctx.setLineDash([]);
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NO COPPER: 2.4GHz ANT KEEP-OUT', (ko1.x + ko2.x) / 2, (ko1.y + ko2.y) / 2 + 4);

    // Draw Ratsnest (Airwires) for unrouted pairs
    const netColors = { VBAT: '#ef4444', PWM: '#f59e0b', I2C: '#a855f7' };
    ['VBAT', 'PWM', 'I2C'].forEach((net) => {
      if (this._isNetConnected(net)) return;
      const pair = this.pads.filter((p) => p.net === net);
      const a = this._cellToPx(pair[0].col, pair[0].row);
      const b = this._cellToPx(pair[1].col, pair[1].row);
      ctx.strokeStyle = 'rgba(226,232,240,0.35)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    // Draw Routed Copper Segments
    this.segments.forEach((s) => {
      const a = this._cellToPx(s.c1, s.r1);
      const b = this._cellToPx(s.c2, s.r2);
      ctx.strokeStyle = netColors[s.net] || '#38bdf8';
      ctx.lineWidth = s.widthMm >= 2.0 ? 11 : s.widthMm >= 1.0 ? 6 : 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });

    // Draw Preview Rubber-Band Trace while routing
    if (this.activeStart && this.hoverCell) {
      const a = this._cellToPx(this.activeStart.col, this.activeStart.row);
      const b = this._cellToPx(this.hoverCell.col, this.hoverCell.row);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = this.toolWidthMm >= 2.0 ? 10 : this.toolWidthMm >= 1.0 ? 6 : 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw Fixed Component Pads
    this.pads.forEach((pad) => {
      const p = this._cellToPx(pad.col, pad.row);
      ctx.fillStyle = '#e5be4a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pad.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(pad.label, p.x, p.y - 14);
    });
  }
}
