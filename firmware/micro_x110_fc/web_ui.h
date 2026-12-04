#pragma once
#include <Arduino.h>

// ============================================================================
// Embedded Mobile Wi-Fi Flight Controller, Real-Time VBAT & PID Oscilloscope
// Target: Seeed Studio XIAO ESP32-C3 (AP: "MICRO-X110-DRONE" -> 192.168.4.1)
// Features:
//  - Mode-2 Multi-Touch Dual-Stick Controls (Left: Throttle+Yaw, Right: Roll+Pitch)
//  - Dedicated /api/arm & /api/disarm + Combined /api/cmd JSON Telemetry
//  - Non-blocking Toast & Failsafe Banners (zero blocking alert() popups!)
//  - Automatic NVS PID Hydration on Page Load + 150ms Debounced Live Tuning + Reset
// ============================================================================

const char WEB_UI_HTML[] PROGMEM = R"rawliteral(
<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>MICRO-X110 • XIAO ESP32-C3 Flight Deck</title>
<style>
  :root{--bg:#090d16;--card:#111827;--bd:#1f2937;--txt:#f1f5f9;--mut:#94a3b8;--cy:#38bdf8;--or:#f97316;--gn:#22c55e;--rd:#ef4444;--am:#f59e0b;}
  *{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,-apple-system,sans-serif;user-select:none;-webkit-user-select:none;}
  body{background:var(--bg);color:var(--txt);padding:10px;max-width:580px;margin:0 auto;overscroll-behavior:none;}
  h1{font-size:15px;display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;}
  .pill{font-size:11px;padding:3px 9px;border-radius:99px;background:#1e293b;color:var(--cy);font-family:monospace;font-weight:700;}
  .card{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:10px;margin-bottom:10px;}
  .row{display:flex;gap:6px;align-items:center;justify-content:space-between;flex-wrap:wrap;}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
  .grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;}
  button{border:none;border-radius:8px;padding:9px 8px;font-weight:700;font-size:12px;cursor:pointer;color:#fff;background:#1e293b;touch-action:manipulation;}
  button:active{transform:scale(0.97);}
  .btn-arm{background:var(--gn);color:#052e16;}
  .btn-disarm{background:var(--am);color:#1c1917;}
  .btn-kill{background:var(--rd);}
  .btn-or{background:var(--or);}
  .btn-cy{background:#0284c7;}
  .btn-sm{padding:5px 9px;font-size:11px;}
  canvas{width:100%;height:100px;background:#070b13;border-radius:8px;border:1px solid var(--bd);display:block;margin-top:6px;}
  .stat{font-family:monospace;font-size:11px;text-align:center;background:#0b1220;padding:5px 4px;border-radius:7px;}
  .stat b{display:block;font-size:13px;color:var(--cy);}
  .bat-wrap{display:flex;align-items:center;gap:8px;margin-top:7px;background:#0b1220;padding:6px 9px;border-radius:8px;border:1px solid var(--bd);}
  .bat-track{flex:1;height:8px;background:#1e293b;border-radius:99px;overflow:hidden;}
  .bat-fill{height:100%;width:0%;background:var(--gn);transition:width .25s,background .25s;}
  .bat-txt{font-family:monospace;font-size:12px;font-weight:700;min-width:96px;text-align:right;}
  .warn-banner{display:none;background:rgba(239,68,68,.2);border:1px solid var(--rd);color:#fecaca;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:700;text-align:center;margin-bottom:8px;animation:pulse 1s infinite;}
  .fs-banner{display:none;background:rgba(245,158,11,.18);border:1px solid var(--am);color:#fde68a;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:700;text-align:center;margin-bottom:8px;}
  .fs-banner.err{background:rgba(239,68,68,.22);border-color:var(--rd);color:#fecaca;}
  .toast{position:fixed;left:50%;bottom:14px;transform:translateX(-50%) translateY(20px);opacity:0;pointer-events:none;background:#1e293b;border:1px solid var(--cy);color:#f8fafc;padding:8px 14px;border-radius:99px;font-size:12px;font-weight:700;z-index:99;transition:opacity .2s,transform .2s;max-width:92vw;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.55);}
  .toast.show{opacity:1;transform:translateX(-50%) translateY(0);}
  .toast.ok{border-color:var(--gn);background:#052e16;color:#bbf7d0;}
  .toast.warn{border-color:var(--am);background:#451a03;color:#fde68a;}
  .toast.err{border-color:var(--rd);background:#450a0a;color:#fecaca;}
  @keyframes pulse{0%,100%{opacity:1;}50%{opacity:.55;}}
  label{font-size:11px;color:var(--mut);display:flex;justify-content:space-between;margin-top:6px;}
  input[type=range]{width:100%;accent-color:var(--cy);margin-top:3px;touch-action:pan-y;}
  .stick-hdr{display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--mut);margin-bottom:4px;font-family:monospace;}
  .stick-hdr b{color:var(--txt);}
  .pad{width:100%;height:152px;background:#070b13;border:1.5px solid var(--cy);border-radius:12px;position:relative;touch-action:none;overflow:hidden;}
  .pad-l{border-color:var(--or);}
  .pad::before,.pad::after{content:'';position:absolute;background:rgba(148,163,184,.18);pointer-events:none;}
  .pad::before{left:50%;top:0;width:1px;height:100%;}
  .pad::after{top:50%;left:0;height:1px;width:100%;}
  .thr-gauge{position:absolute;left:0;bottom:0;width:6px;height:0%;background:linear-gradient(to top,#22c55e,#f59e0b,#ef4444);pointer-events:none;}
  .stick{width:36px;height:36px;border-radius:50%;background:var(--cy);position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);box-shadow:0 0 12px rgba(56,189,248,.75);pointer-events:none;border:2px solid #e0f2fe;}
  .stick-l{background:var(--or);box-shadow:0 0 12px rgba(249,115,22,.75);border-color:#ffedd5;top:90%;}
  .mbar{height:6px;background:#1e293b;border-radius:99px;overflow:hidden;margin-top:3px;}
  .mfill{height:100%;background:var(--or);width:0%;}
  .small{font-size:11px;color:var(--mut);margin-top:4px;}
</style>
</head>
<body>
  <h1>
    <span>MICRO-X110 • XIAO C3</span>
    <span id="status" class="pill">DISARMED • MAN</span>
  </h1>

  <div id="low-bat-warn" class="warn-banner">⚠ แบตเตอรี่อ่อน (&lt; 3.45V)! กรุณานำเครื่องลงจอดและชาร์จผ่าน USB-C</div>
  <div id="fs-banner" class="fs-banner"></div>

  <!-- Real-Time Telemetry + Live Battery Monitor + Oscilloscope -->
  <div class="card">
    <div class="grid4">
      <div class="stat">Roll<b id="t-roll">0.0°</b></div>
      <div class="stat">Pitch<b id="t-pitch">0.0°</b></div>
      <div class="stat">ToF Alt<b id="t-alt">--</b></div>
      <div class="stat">Loop<b id="t-hz">250Hz</b></div>
    </div>

    <div class="bat-wrap">
      <span style="font-size:11px;color:var(--mut);font-weight:700;">1S LiPo (D1)</span>
      <div class="bat-track"><div id="bat-fill" class="bat-fill"></div></div>
      <span id="t-bat" class="bat-txt">USB Bench</span>
    </div>

    <canvas id="scope" width="480" height="100"></canvas>
    <div class="grid4" style="margin-top:6px;">
      <div class="stat">M1 (D4)<div class="mbar"><div id="m1" class="mfill"></div></div></div>
      <div class="stat">M2 (D2)<div class="mbar"><div id="m2" class="mfill" style="background:var(--cy)"></div></div></div>
      <div class="stat">M3 (D3)<div class="mbar"><div id="m3" class="mfill" style="background:var(--cy)"></div></div></div>
      <div class="stat">M4 (D10)<div class="mbar"><div id="m4" class="mfill"></div></div></div>
    </div>
  </div>

  <!-- Safety Arm & Autonomous Experiment Modes -->
  <div class="card">
    <div class="grid2">
      <button id="btn-arm" class="btn-arm" onclick="toggleArm()">ARM MOTORS</button>
      <button class="btn-kill" onclick="emergencyKill()">EMERGENCY STOP</button>
    </div>
    <div class="grid4" style="margin-top:8px;">
      <button class="btn-cy" onclick="setMode(0)">Manual</button>
      <button class="btn-or" onclick="setMode(1)">Auto Hover</button>
      <button class="btn-or" onclick="setMode(2)">Step +10°</button>
      <button onclick="calIMU()">Cal IMU</button>
    </div>
  </div>

  <!-- Mode-2 Dual-Stick Multi-Touch Flight Controls -->
  <div class="card">
    <div class="grid2">
      <div>
        <div class="stick-hdr">
          <span>THR / YAW</span>
          <span><b id="v-thr">0%</b> • <b id="v-yaw">0%</b></span>
        </div>
        <div id="pad-l" class="pad pad-l">
          <div id="thr-gauge" class="thr-gauge"></div>
          <div id="stick-l" class="stick stick-l"></div>
        </div>
        <div class="row" style="margin-top:5px;">
          <span class="small" style="margin:0;">ค้างคันเร่ง • ปล่อยคืน Yaw 0</span>
          <button class="btn-sm" style="background:#334155;" onclick="cutThrottle()">0%</button>
        </div>
      </div>
      <div>
        <div class="stick-hdr">
          <span>ROLL / PITCH</span>
          <span><b id="v-rp">0° / 0°</b></span>
        </div>
        <div id="pad-r" class="pad">
          <div id="stick-r" class="stick"></div>
        </div>
        <div class="small" style="text-align:center;">ปล่อยมือดีดกลับ 0° อัตโนมัติ</div>
      </div>
    </div>
  </div>

  <!-- Live PID Tuner (Auto-Loaded from & Saved to NVS Flash) -->
  <div class="card">
    <div class="row">
      <strong style="font-size:13px;">Live PID Tuner (Roll / Pitch)</strong>
      <div class="row">
        <button class="btn-sm" style="background:#334155;" onclick="resetPID()">Reset Defaults</button>
        <button class="btn-cy btn-sm" onclick="savePID()">Save Flash</button>
      </div>
    </div>
    <label><span>Kp (แรงดีดกลับ)</span><strong id="v-kp">1.65</strong></label>
    <input id="p-kp" type="range" min="0" max="5" step="0.05" value="1.65" oninput="schedulePID()">
    <label><span>Ki (แก้เอียงค้าง)</span><strong id="v-ki">0.04</strong></label>
    <input id="p-ki" type="range" min="0" max="0.5" step="0.01" value="0.04" oninput="schedulePID()">
    <label><span>Kd (กันสั่น Damping)</span><strong id="v-kd">0.24</strong></label>
    <input id="p-kd" type="range" min="0" max="1.0" step="0.01" value="0.24" oninput="schedulePID()">
    <label><span>Auto-Hover Throttle</span><strong id="v-hov">48%</strong></label>
    <input id="p-hov" type="range" min="25" max="75" step="1" value="48" oninput="schedulePID()">
  </div>

  <!-- Modular Expansion Bus (Forward/360° LiDAR, Aux Servo / Camera Tilt & Live I2C Scanner) -->
  <div class="card">
    <div class="row">
      <strong style="font-size:13px;">Modular Payload Bus (LiDAR 360° / Servo / I2C)</strong>
      <button class="btn-cy btn-sm" onclick="scanI2C()">Scan I2C</button>
    </div>
    <div class="grid2" style="margin-top:6px;">
      <div class="stat">LiDAR (Front / 360°)<b id="t-obs">-- cm</b></div>
      <div class="stat">Aux Servo (D6)<b id="v-aux">90°</b></div>
    </div>
    <div id="omni-radar-wrap" style="display:none;margin-top:6px;">
      <canvas id="omni-radar" width="220" height="110" style="height:110px;"></canvas>
    </div>
    <label><span>Aux Servo / Camera Tilt / Dropper (0°–180°)</span></label>
    <input id="s-aux" type="range" min="0" max="180" value="90" oninput="scheduleAux(this.value)">
    <div id="i2c-list" class="small" style="font-family:monospace;color:var(--cy);">I2C-EXP (D0/D5): กด Scan เพื่อตรวจจับเซนเซอร์ที่เสียบอยู่</div>
  </div>

  <!-- Safe Single-Motor Bench Test (Disarmed Only) -->
  <div class="card">
    <div class="small" style="margin-bottom:6px;">ทดสอบมอเตอร์ทีละตัว (เฉพาะตอน Disarmed — ถอดใบพัดและห้ามเทสต์บน USB ไร้แบต!)</div>
    <div class="grid4">
      <button onclick="testM(1)">Test M1</button>
      <button onclick="testM(2)">Test M2</button>
      <button onclick="testM(3)">Test M3</button>
      <button onclick="testM(4)">Test M4</button>
    </div>
  </div>

  <div id="toast" class="toast"></div>

<script>
const MAX_THR = 0.90;
const REASONS = {
  throttle_high: 'ปฏิเสธการ Arm: คันเร่งต้องอยู่ที่ 0% ก่อน (Throttle > 2%)',
  tilt_or_inverted: 'ปฏิเสธการ Arm: โดรนเอียง > 20° หรือหงายท้อง — วางบนพื้นราบ',
  low_battery: 'ปฏิเสธการ Arm: แบตเตอรี่อ่อน (< 3.45V) กรุณาชาร์จก่อนบิน',
  imu_fault: 'เซนเซอร์ MPU6050 ขัดข้อง — เช็กสาย D0(SDA)/D5(SCL) แล้วกด Cal IMU',
  must_arm_first: 'กรุณากด ARM MOTORS ก่อนเข้าโหมดอัตโนมัติ',
  disarm_first: 'กรุณา DISARM ก่อนบันทึก Flash / รีเซ็ต PID / สแกน I2C / Cal IMU',
  crash_tilt: 'FAILSAFE: ตัดมอเตอร์อัตโนมัติ (เอียงเกิน 48°)',
  inverted: 'FAILSAFE: ตัดมอเตอร์อัตโนมัติ (ตรวจพบโดรนหงายท้อง)',
  wifi_lost: 'FAILSAFE: ตัดมอเตอร์อัตโนมัติ (สัญญาณ Wi-Fi ขาดหาย > 1.2s)',
  low_battery_cutoff: 'FAILSAFE: ตัดมอเตอร์อัตโนมัติ (แบตต่ำวิกฤต < 3.15V)',
  auto_hover_done: 'Auto Hover จบการทำงานและลงจอดปลอดภัยแล้ว',
  step_test_done: 'PID Step +10° จบการทดสอบและลงจอดปลอดภัยแล้ว'
};

let armed = false, thr = 0, yaw = 0, roll = 0, pitch = 0;
let inFlightCount = 0, stateSeq = 0, appliedSeq = 0, lastCmdSentMs = 0, lastFsShown = '';
let pidTimer = null, auxTimer = null, toastTimer = null;
let leftPid = null, rightPid = null;
const histR = [], histP = [];
const ctx = document.getElementById('scope').getContext('2d');

function showToast(msg, kind) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast show' + (kind ? (' ' + kind) : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3000);
}

function showBanner(msg, isErr) {
  const el = document.getElementById('fs-banner');
  if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
  el.textContent = msg;
  el.className = isErr ? 'fs-banner err' : 'fs-banner';
  el.style.display = 'block';
}

function reasonText(code) {
  return REASONS[code] || ('แจ้งเตือนระบบ: ' + code);
}

function renderLeftStick() {
  const frac = Math.max(0, Math.min(1, thr / MAX_THR));
  document.getElementById('stick-l').style.left = (50 + yaw * 40) + '%';
  document.getElementById('stick-l').style.top  = (90 - frac * 80) + '%';
  document.getElementById('thr-gauge').style.height = Math.round(frac * 100) + '%';
  document.getElementById('v-thr').textContent = Math.round(thr * 100) + '%';
  document.getElementById('v-yaw').textContent = Math.round(yaw * 100) + '%';
}

function renderRightStick() {
  document.getElementById('stick-r').style.left = (50 + roll * 40) + '%';
  document.getElementById('stick-r').style.top  = (50 + pitch * 40) + '%';
  const rDeg = Math.round(roll * 22);
  const pDeg = Math.round(pitch * 22);
  document.getElementById('v-rp').textContent = rDeg + '° / ' + pDeg + '°';
}

function cutThrottle() {
  thr = 0;
  yaw = 0;
  renderLeftStick();
  if (armed) sendCmdNow(true);
}

function applyState(d) {
  const wasArmed = armed;
  armed = !!d.arm;
  if (wasArmed && !armed) {
    thr = 0; yaw = 0; roll = 0; pitch = 0;
    renderLeftStick();
    renderRightStick();
  }

  const modes = ['MAN', 'HOV', 'STEP'];
  const st = document.getElementById('status');
  st.textContent = (armed ? 'ARMED • ' : 'DISARMED • ') + (modes[d.m] || 'MAN');
  st.style.color = armed ? '#22c55e' : '#94a3b8';

  const armBtn = document.getElementById('btn-arm');
  armBtn.textContent = armed ? 'DISARM' : 'ARM MOTORS';
  armBtn.className = armed ? 'btn-disarm' : 'btn-arm';

  document.getElementById('t-roll').textContent = d.r.toFixed(1) + '°';
  document.getElementById('t-pitch').textContent = d.p.toFixed(1) + '°';
  document.getElementById('t-alt').textContent = (d.alt >= 0) ? (d.alt + 'mm') : '--';
  const obsEl = document.getElementById('t-obs');
  if (typeof d.omini === 'number' && d.omini >= 0) {
    obsEl.textContent = (d.obrk ? '⚠ ' : '◎ ') + d.omini + 'cm @' + (d.oang || 0) + '°';
    obsEl.style.color = d.obrk ? '#ef4444' : '#38bdf8';
    drawOmniRadar(d.osec || [], d.omini, d.oang || 0, !!d.obrk);
  } else {
    obsEl.textContent = (d.obs >= 0) ? (d.obs + ' cm') : '-- cm';
    obsEl.style.color = '#38bdf8';
    document.getElementById('omni-radar-wrap').style.display = 'none';
  }
  document.getElementById('t-hz').textContent = d.hz + 'Hz';
  document.getElementById('t-hz').style.color = (d.hz < 180) ? '#ef4444' : '#38bdf8';

  const batEl = document.getElementById('t-bat'), fillEl = document.getElementById('bat-fill');
  if (d.vb > 1.5) {
    batEl.textContent = d.vb.toFixed(2) + 'V • ' + d.bp + '%';
    fillEl.style.width = d.bp + '%';
    fillEl.style.background = (d.lb || d.cb) ? '#ef4444' : (d.vb < 3.7 ? '#f59e0b' : '#22c55e');
    batEl.style.color = (d.lb || d.cb) ? '#ef4444' : '#f1f5f9';
  } else {
    batEl.textContent = 'USB Bench';
    fillEl.style.width = '100%';
    fillEl.style.background = '#38bdf8';
    batEl.style.color = '#38bdf8';
  }
  document.getElementById('low-bat-warn').style.display = (d.lb || d.cb) ? 'block' : 'none';

  if (d.fs && d.fs !== lastFsShown) {
    lastFsShown = d.fs;
    const isInfo = (d.fs === 'auto_hover_done' || d.fs === 'step_test_done');
    showBanner(reasonText(d.fs), !isInfo);
    showToast(reasonText(d.fs), isInfo ? 'ok' : 'err');
  } else if (!d.fs && armed) {
    lastFsShown = '';
    showBanner('', false);
  }

  for (let i = 0; i < 4; i++) {
    document.getElementById('m' + (i + 1)).style.width = Math.round(d.pwm[i] / 10.23) + '%';
  }
  histR.push(d.r); histP.push(d.p);
  if (histR.length > 120) { histR.shift(); histP.shift(); }
  drawScope();
}

function sendCmdNow(force) {
  const now = Date.now();
  if (!force && (inFlightCount > 0 || (now - lastCmdSentMs) < 45)) return;
  const seq = ++stateSeq;
  inFlightCount++;
  lastCmdSentMs = now;
  const url = `/api/cmd?thr=${thr.toFixed(2)}&r=${roll.toFixed(2)}&p=${pitch.toFixed(2)}&y=${yaw.toFixed(2)}`;
  fetch(url)
    .then(r => r.json())
    .then(d => { if (seq >= appliedSeq) { appliedSeq = seq; applyState(d); } })
    .catch(() => {})
    .finally(() => { inFlightCount = Math.max(0, inFlightCount - 1); });
}

function pollStateOnly() {
  if (inFlightCount > 0) return;
  const seq = ++stateSeq;
  inFlightCount++;
  fetch('/api/state')
    .then(r => r.json())
    .then(d => { if (seq >= appliedSeq) { appliedSeq = seq; applyState(d); } })
    .catch(() => {})
    .finally(() => { inFlightCount = Math.max(0, inFlightCount - 1); });
}

function toggleArm() {
  if (!armed) {
    const seq = ++stateSeq;
    fetch(`/api/arm?thr=${thr.toFixed(2)}`)
      .then(r => r.json())
      .then(d => {
        if (d.ok) {
          appliedSeq = Math.max(appliedSeq, seq);
          armed = true;
          lastFsShown = '';
          showBanner('', false);
          showToast('ARMED — พร้อมบิน (ระวังใบพัด!)', 'ok');
        } else {
          const msg = reasonText(d.reason || 'arm_rejected');
          showBanner(msg, true);
          showToast(msg, 'err');
        }
      })
      .catch(() => showToast('เชื่อมต่อโดรนไม่สำเร็จ', 'err'));
  } else {
    emergencyKill();
  }
}

function emergencyKill() {
  const seq = ++stateSeq;
  appliedSeq = seq;
  armed = false; thr = 0; yaw = 0; roll = 0; pitch = 0;
  renderLeftStick();
  renderRightStick();
  fetch('/api/disarm')
    .then(() => showToast('DISARMED — ตัดมอเตอร์ทั้งหมดแล้ว', 'warn'))
    .catch(() => {});
}

function setMode(m) {
  fetch(`/api/mode?m=${m}`)
    .then(r => r.json())
    .then(d => {
      if (d.ok) {
        const names = ['Manual Stabilize', 'Auto Hover (6s)', 'PID Step +10° (4.7s)'];
        showToast('เปลี่ยนโหมด: ' + (names[m] || m), 'ok');
      } else {
        const msg = reasonText(d.reason || 'mode_error');
        showBanner(msg, true);
        showToast(msg, 'warn');
      }
    })
    .catch(() => {});
}

function calIMU() {
  if (armed) { showToast(reasonText('disarm_first'), 'warn'); return; }
  showToast('กำลัง Calibrate IMU... วางโดรนนิ่งๆ ~1.5 วินาที', '');
  fetch('/api/cal')
    .then(r => r.json())
    .then(d => {
      if (d.ok) {
        showBanner('', false);
        showToast('Calibrate IMU สำเร็จ!', 'ok');
      } else {
        showToast(reasonText(d.reason || 'imu_fault'), 'err');
      }
    })
    .catch(() => showToast('Calibrate IMU ล้มเหลว', 'err'));
}

function testM(id) {
  if (armed) { showToast(reasonText('disarm_first'), 'warn'); return; }
  fetch(`/api/motortest?m=${id}`)
    .then(r => r.json())
    .then(d => {
      if (d.ok) showToast(`ทดสอบมอเตอร์ M${id} (18% PWM • 1.5 วินาที)`, '');
      else showToast(reasonText(d.reason || 'disarm_first'), 'warn');
    })
    .catch(() => {});
}

function scheduleAux(v) {
  document.getElementById('v-aux').textContent = v + '°';
  clearTimeout(auxTimer);
  auxTimer = setTimeout(() => {
    fetch(`/api/aux?deg=${v}`).catch(() => {});
  }, 80);
}

function scanI2C() {
  if (armed) { showToast(reasonText('disarm_first'), 'warn'); return; }
  document.getElementById('i2c-list').textContent = 'I2C-EXP (D0/D5): กำลังสแกน...';
  fetch('/api/i2c')
    .then(r => r.json())
    .then(d => {
      if (d.ok) {
        document.getElementById('i2c-list').textContent = 'I2C-EXP (D0/D5): ' + d.list;
        showToast('สแกน I2C เสร็จแล้ว', 'ok');
      } else {
        showToast(reasonText(d.reason || 'disarm_first'), 'warn');
      }
    })
    .catch(() => {});
}

function applyPidInputs(d) {
  if (typeof d.kp === 'number') {
    document.getElementById('p-kp').value = d.kp.toFixed(2);
    document.getElementById('v-kp').textContent = d.kp.toFixed(2);
  }
  if (typeof d.ki === 'number') {
    document.getElementById('p-ki').value = d.ki.toFixed(2);
    document.getElementById('v-ki').textContent = d.ki.toFixed(2);
  }
  if (typeof d.kd === 'number') {
    document.getElementById('p-kd').value = d.kd.toFixed(2);
    document.getElementById('v-kd').textContent = d.kd.toFixed(2);
  }
  if (typeof d.hov === 'number') {
    const hv = Math.round(d.hov * 100);
    document.getElementById('p-hov').value = hv;
    document.getElementById('v-hov').textContent = hv + '%';
  }
}

function loadPID() {
  fetch('/api/pid')
    .then(r => r.json())
    .then(d => applyPidInputs(d))
    .catch(() => {});
}

function readPidQuery(saveFlag) {
  const kp  = document.getElementById('p-kp').value;
  const ki  = document.getElementById('p-ki').value;
  const kd  = document.getElementById('p-kd').value;
  const hov = document.getElementById('p-hov').value;
  document.getElementById('v-kp').textContent = kp;
  document.getElementById('v-ki').textContent = ki;
  document.getElementById('v-kd').textContent = kd;
  document.getElementById('v-hov').textContent = hov + '%';
  return `/api/pid?kp=${kp}&ki=${ki}&kd=${kd}&hov=${(hov / 100).toFixed(2)}&save=${saveFlag}`;
}

function schedulePID() {
  const url = readPidQuery(0);
  clearTimeout(pidTimer);
  pidTimer = setTimeout(() => {
    fetch(url).catch(() => {});
  }, 150);
}

function savePID() {
  if (armed) { showToast(reasonText('disarm_first'), 'warn'); return; }
  clearTimeout(pidTimer);
  fetch(readPidQuery(1))
    .then(r => r.json())
    .then(d => {
      if (d.ok) showToast('บันทึกค่า PID ลง NVS Flash แล้ว!', 'ok');
      else showToast(reasonText(d.reason || 'disarm_first'), 'warn');
    })
    .catch(() => showToast('บันทึกค่า PID ไม่สำเร็จ', 'err'));
}

function resetPID() {
  if (armed) { showToast(reasonText('disarm_first'), 'warn'); return; }
  clearTimeout(pidTimer);
  fetch('/api/pid?reset=1')
    .then(r => r.json())
    .then(d => {
      if (d.ok) {
        applyPidInputs(d);
        showToast('รีเซ็ตค่า PID กลับค่าโรงงานแล้ว!', 'ok');
      } else {
        showToast(reasonText(d.reason || 'disarm_first'), 'warn');
      }
    })
    .catch(() => showToast('รีเซ็ต PID ไม่สำเร็จ', 'err'));
}

// Left Stick: Throttle (vertical, held on release) + Yaw (horizontal, auto-center)
const padL = document.getElementById('pad-l');
function updateLeftStick(cx, cy) {
  const r = padL.getBoundingClientRect();
  let nx = ((cx - r.left) / r.width) * 2 - 1;
  let ny = 1 - ((cy - r.top) / r.height); // 0 at bottom -> 1 at top
  nx = Math.max(-1, Math.min(1, nx));
  ny = Math.max(0, Math.min(1, ny));
  if (Math.abs(nx) < 0.06) nx = 0; // Small center deadband for clean straight climb
  yaw = nx;
  thr = ny * MAX_THR;
  renderLeftStick();
  if (armed) sendCmdNow(false);
}
padL.addEventListener('pointerdown', e => {
  if (leftPid !== null) return;
  leftPid = e.pointerId;
  padL.setPointerCapture(e.pointerId);
  updateLeftStick(e.clientX, e.clientY);
});
padL.addEventListener('pointermove', e => {
  if (e.pointerId !== leftPid) return;
  updateLeftStick(e.clientX, e.clientY);
});
function releaseLeftStick(e) {
  if (e.pointerId !== leftPid) return;
  leftPid = null;
  yaw = 0; // Hold throttle, snap yaw back to center
  renderLeftStick();
  if (armed) sendCmdNow(true);
}
padL.addEventListener('pointerup', releaseLeftStick);
padL.addEventListener('pointercancel', releaseLeftStick);

// Right Stick: Roll (horizontal) + Pitch (vertical, drag UP = nose down = forward), auto-center
const padR = document.getElementById('pad-r');
function updateRightStick(cx, cy) {
  const r = padR.getBoundingClientRect();
  let nx = ((cx - r.left) / r.width) * 2 - 1;
  let ny = ((cy - r.top) / r.height) * 2 - 1;
  nx = Math.max(-1, Math.min(1, nx));
  ny = Math.max(-1, Math.min(1, ny));
  roll = nx;
  pitch = ny;
  renderRightStick();
  if (armed) sendCmdNow(false);
}
padR.addEventListener('pointerdown', e => {
  if (rightPid !== null) return;
  rightPid = e.pointerId;
  padR.setPointerCapture(e.pointerId);
  updateRightStick(e.clientX, e.clientY);
});
padR.addEventListener('pointermove', e => {
  if (e.pointerId !== rightPid) return;
  updateRightStick(e.clientX, e.clientY);
});
function releaseRightStick(e) {
  if (e.pointerId !== rightPid) return;
  rightPid = null;
  roll = 0; pitch = 0;
  renderRightStick();
  if (armed) sendCmdNow(true);
}
padR.addEventListener('pointerup', releaseRightStick);
padR.addEventListener('pointercancel', releaseRightStick);

function drawScope() {
  ctx.clearRect(0, 0, 480, 100);
  ctx.strokeStyle = '#1f2937';
  ctx.beginPath(); ctx.moveTo(0, 50); ctx.lineTo(480, 50); ctx.stroke();
  const plot = (arr, col) => {
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath();
    arr.forEach((v, i) => {
      const x = i * 4, y = 50 - Math.max(-45, Math.min(45, v)) * 1.0;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.stroke();
  };
  plot(histR, '#38bdf8');
  plot(histP, '#f97316');
}

function drawOmniRadar(secs, minCm, minAng, braking) {
  const wrap = document.getElementById('omni-radar-wrap');
  const cv = document.getElementById('omni-radar');
  if (!wrap || !cv || !secs || secs.length < 8) return;
  wrap.style.display = 'block';
  const rctx = cv.getContext('2d');
  const w = cv.width, h = cv.height, cx = 62, cy = h / 2, rad = 46, maxCm = 300;
  rctx.clearRect(0, 0, w, h);
  rctx.fillStyle = '#050912';
  rctx.fillRect(0, 0, w, h);
  rctx.strokeStyle = 'rgba(56,189,248,0.2)';
  rctx.lineWidth = 1;
  [100, 200, 300].forEach(d => {
    rctx.beginPath(); rctx.arc(cx, cy, (d / maxCm) * rad, 0, Math.PI * 2); rctx.stroke();
  });
  rctx.strokeStyle = braking ? '#ef4444' : '#f59e0b';
  rctx.setLineDash([3, 2]);
  rctx.beginPath(); rctx.arc(cx, cy, (85 / maxCm) * rad, 0, Math.PI * 2); rctx.stroke();
  rctx.setLineDash([]);
  for (let s = 0; s < 8; s++) {
    const d = Math.min(maxCm, Math.max(12, secs[s] || maxCm));
    const a0 = (s * 45 - 20) * Math.PI / 180 - Math.PI / 2;
    const a1 = (s * 45 + 20) * Math.PI / 180 - Math.PI / 2;
    const rr = (d / maxCm) * rad;
    rctx.strokeStyle = d < 85 ? '#ef4444' : d < 140 ? '#f59e0b' : '#22d3ee';
    rctx.lineWidth = 4;
    rctx.beginPath(); rctx.arc(cx, cy, rr, a0, a1); rctx.stroke();
  }
  rctx.fillStyle = '#e2e8f0';
  rctx.beginPath(); rctx.arc(cx, cy, 3, 0, Math.PI * 2); rctx.fill();
  rctx.font = 'bold 11px monospace';
  rctx.fillStyle = braking ? '#f87171' : '#38bdf8';
  rctx.fillText(braking ? '360° BRAKE!' : 'LD19 360° OK', 120, 34);
  rctx.fillStyle = '#cbd5e1';
  rctx.fillText('MIN: ' + minCm + ' cm', 120, 56);
  rctx.fillText('ANG: ' + minAng + '°', 120, 74);
  rctx.fillStyle = '#94a3b8';
  rctx.font = '10px monospace';
  rctx.fillText('8-SECTOR 3m', 120, 94);
}

// Initial UI setup + hydrate saved PID gains from ESP32 NVS Flash
renderLeftStick();
renderRightStick();
loadPID();

// Single-connection 10 Hz heartbeat: /api/cmd returns full telemetry JSON when armed
setInterval(() => {
  if (armed) sendCmdNow(false);
  else pollStateOnly();
}, 100);
</script>
</body>
</html>
)rawliteral";
