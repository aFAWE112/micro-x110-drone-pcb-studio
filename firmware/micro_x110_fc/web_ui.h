#pragma once
#include <Arduino.h>

// ============================================================================
// Embedded Mobile Wi-Fi Flight Controller, Real-Time PID Oscilloscope & Tuner
// Connect phone to Wi-Fi "MICRO-X110-DRONE" (pass: 12345678) -> http://192.168.4.1
// ============================================================================

const char WEB_UI_HTML[] PROGMEM = R"rawliteral(
<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>MICRO-X110 Wi-Fi PID Controller</title>
<style>
  :root{--bg:#090d16;--card:#111827;--bd:#1f2937;--txt:#f1f5f9;--mut:#94a3b8;--cy:#38bdf8;--or:#f97316;--gn:#22c55e;--rd:#ef4444;}
  *{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,-apple-system,sans-serif;user-select:none;}
  body{background:var(--bg);color:var(--txt);padding:10px;max-width:560px;margin:0 auto;}
  h1{font-size:16px;display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;}
  .pill{font-size:11px;padding:3px 8px;border-radius:99px;background:#1e293b;color:var(--cy);font-family:monospace;}
  .card{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:10px;margin-bottom:10px;}
  .row{display:flex;gap:8px;align-items:center;justify-content:space-between;}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
  .grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;}
  button{border:none;border-radius:8px;padding:10px 8px;font-weight:700;font-size:12px;cursor:pointer;color:#fff;background:#1e293b;}
  button:active{transform:scale(0.97);}
  .btn-arm{background:var(--gn);color:#052e16;}
  .btn-kill{background:var(--rd);}
  .btn-or{background:var(--or);}
  .btn-cy{background:#0284c7;}
  canvas{width:100%;height:110px;background:#070b13;border-radius:8px;border:1px solid var(--bd);display:block;margin-top:6px;}
  .stat{font-family:monospace;font-size:12px;text-align:center;background:#0b1220;padding:5px;border-radius:7px;}
  .stat b{display:block;font-size:14px;color:var(--cy);}
  label{font-size:11px;color:var(--mut);display:flex;justify-content:space-between;margin-top:6px;}
  input[type=range]{width:100%;accent-color:var(--cy);margin-top:3px;}
  .pad{width:100%;height:130px;background:#070b13;border:1px solid var(--cy);border-radius:10px;position:relative;touch-action:none;margin-top:6px;}
  .stick{width:34px;height:34px;border-radius:50%;background:var(--cy);position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);box-shadow:0 0 12px rgba(56,189,248,.7);}
  .mbar{height:6px;background:#1e293b;border-radius:99px;overflow:hidden;margin-top:3px;}
  .mfill{height:100%;background:var(--or);width:0%;}
  .small{font-size:11px;color:var(--mut);margin-top:4px;}
</style>
</head>
<body>
  <h1>
    <span>MICRO-X110 FC</span>
    <span id="status" class="pill">DISARMED</span>
  </h1>

  <!-- Real-Time Telemetry + Live Roll/Pitch Graph -->
  <div class="card">
    <div class="grid4">
      <div class="stat">Roll<b id="t-roll">0.0°</b></div>
      <div class="stat">Pitch<b id="t-pitch">0.0°</b></div>
      <div class="stat">Mode<b id="t-mode">MAN</b></div>
      <div class="stat">Loop<b id="t-hz">250Hz</b></div>
    </div>
    <canvas id="scope" width="480" height="110"></canvas>
    <div class="grid4" style="margin-top:6px;">
      <div class="stat">M1<div class="mbar"><div id="m1" class="mfill"></div></div></div>
      <div class="stat">M2<div class="mbar"><div id="m2" class="mfill" style="background:var(--cy)"></div></div></div>
      <div class="stat">M3<div class="mbar"><div id="m3" class="mfill" style="background:var(--cy)"></div></div></div>
      <div class="stat">M4<div class="mbar"><div id="m4" class="mfill"></div></div></div>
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

  <!-- Flight Controls -->
  <div class="card">
    <label><span>Throttle (คันเร่ง)</span><strong id="v-thr">0%</strong></label>
    <input id="s-thr" type="range" min="0" max="90" value="0" oninput="onThr(this.value)">
    <div class="small">แตะลากในกรอบด้านล่างเพื่อบังคับ Roll / Pitch (ปล่อยมือแล้วดีดกลับ 0° อัตโนมัติ)</div>
    <div id="pad" class="pad"><div id="stick" class="stick"></div></div>
  </div>

  <!-- Live PID Tuner (Saved to Flash) -->
  <div class="card">
    <div class="row">
      <strong style="font-size:13px;">Live PID Tuner (Roll / Pitch)</strong>
      <button class="btn-cy" style="padding:5px 10px;" onclick="savePID()">Save Flash</button>
    </div>
    <label><span>Kp (แรงดีดกลับ)</span><strong id="v-kp">1.65</strong></label>
    <input id="p-kp" type="range" min="0" max="5" step="0.05" value="1.65" oninput="pushPID()">
    <label><span>Ki (แก้เอียงค้าง)</span><strong id="v-ki">0.04</strong></label>
    <input id="p-ki" type="range" min="0" max="0.5" step="0.01" value="0.04" oninput="pushPID()">
    <label><span>Kd (กันสั่น Damping)</span><strong id="v-kd">0.24</strong></label>
    <input id="p-kd" type="range" min="0" max="1.0" step="0.01" value="0.24" oninput="pushPID()">
    <label><span>Auto-Hover Throttle</span><strong id="v-hov">48%</strong></label>
    <input id="p-hov" type="range" min="25" max="75" step="1" value="48" oninput="pushPID()">
  </div>

  <!-- Safe Single-Motor Bench Test (Disarmed Only) -->
  <div class="card">
    <div class="small" style="margin-bottom:6px;">ทดสอบมอเตอร์ทีละตัว (เฉพาะตอน Disarmed — กรุณาถอดใบพัดก่อน!)</div>
    <div class="grid4">
      <button onclick="testM(1)">Test M1</button>
      <button onclick="testM(2)">Test M2</button>
      <button onclick="testM(3)">Test M3</button>
      <button onclick="testM(4)">Test M4</button>
    </div>
  </div>

<script>
let armed=false, thr=0, roll=0, pitch=0, yaw=0;
const histR=[], histP=[];
const ctx=document.getElementById('scope').getContext('2d');

function sendCmd(){
  fetch(`/api/cmd?arm=${armed?1:0}&thr=${thr.toFixed(2)}&r=${roll.toFixed(2)}&p=${pitch.toFixed(2)}&y=${yaw.toFixed(2)}`).catch(()=>{});
}
function toggleArm(){ armed=!armed; if(!armed){thr=0;document.getElementById('s-thr').value=0;document.getElementById('v-thr').textContent='0%';} sendCmd(); }
function emergencyKill(){ armed=false; thr=0; roll=0; pitch=0; document.getElementById('s-thr').value=0; document.getElementById('v-thr').textContent='0%'; sendCmd(); }
function onThr(v){ thr=v/100; document.getElementById('v-thr').textContent=v+'%'; sendCmd(); }
function setMode(m){ fetch(`/api/mode?m=${m}`).catch(()=>{}); }
function calIMU(){ fetch('/api/cal').then(()=>alert('Calibrating IMU... วางโดรนนิ่งๆ 2 วินาที')); }
function testM(id){ fetch(`/api/motortest?m=${id}`).catch(()=>{}); }

function pushPID(){
  const kp=document.getElementById('p-kp').value, ki=document.getElementById('p-ki').value,
        kd=document.getElementById('p-kd').value, hov=document.getElementById('p-hov').value;
  document.getElementById('v-kp').textContent=kp;
  document.getElementById('v-ki').textContent=ki;
  document.getElementById('v-kd').textContent=kd;
  document.getElementById('v-hov').textContent=hov+'%';
  fetch(`/api/pid?kp=${kp}&ki=${ki}&kd=${kd}&hov=${(hov/100).toFixed(2)}&save=0`).catch(()=>{});
}
function savePID(){
  const kp=document.getElementById('p-kp').value, ki=document.getElementById('p-ki').value,
        kd=document.getElementById('p-kd').value, hov=document.getElementById('p-hov').value;
  fetch(`/api/pid?kp=${kp}&ki=${ki}&kd=${kd}&hov=${(hov/100).toFixed(2)}&save=1`).then(()=>alert('บันทึกค่า PID ลง Flash แล้ว!'));
}

// Virtual Touch Joystick for Roll / Pitch
const pad=document.getElementById('pad'), stick=document.getElementById('stick');
function moveStick(cx,cy){
  const r=pad.getBoundingClientRect();
  let nx=((cx-r.left)/r.width)*2-1, ny=((cy-r.top)/r.height)*2-1;
  nx=Math.max(-1,Math.min(1,nx)); ny=Math.max(-1,Math.min(1,ny));
  roll=nx; pitch=ny; // Drag UP (ny < 0) => nose down (-Pitch) to fly forward!
  stick.style.left=(50+nx*42)+'%'; stick.style.top=(50+ny*42)+'%';
}
function resetStick(){ roll=0; pitch=0; stick.style.left='50%'; stick.style.top='50%'; sendCmd(); }
pad.addEventListener('pointerdown',e=>{pad.setPointerCapture(e.pointerId);moveStick(e.clientX,e.clientY);});
pad.addEventListener('pointermove',e=>{if(e.buttons)moveStick(e.clientX,e.clientY);});
pad.addEventListener('pointerup',resetStick);
pad.addEventListener('pointercancel',resetStick);

function drawScope(){
  ctx.clearRect(0,0,480,110);
  ctx.strokeStyle='#1f2937'; ctx.beginPath(); ctx.moveTo(0,55); ctx.lineTo(480,55); ctx.stroke();
  const plot=(arr,col)=>{
    ctx.strokeStyle=col; ctx.lineWidth=2; ctx.beginPath();
    arr.forEach((v,i)=>{ const x=i*4, y=55 - Math.max(-45,Math.min(45,v))*1.1; i?ctx.lineTo(x,y):ctx.moveTo(x,y); });
    ctx.stroke();
  };
  plot(histR,'#38bdf8'); plot(histP,'#f97316');
}

// 10Hz heartbeat + live telemetry oscilloscope
setInterval(()=>{
  if(armed) sendCmd();
  fetch('/api/state').then(r=>r.json()).then(d=>{
    armed=d.arm;
    document.getElementById('status').textContent=d.arm?'ARMED':'DISARMED';
    document.getElementById('status').style.color=d.arm?'#22c55e':'#94a3b8';
    document.getElementById('btn-arm').textContent=d.arm?'DISARM':'ARM MOTORS';
    document.getElementById('t-roll').textContent=d.r.toFixed(1)+'°';
    document.getElementById('t-pitch').textContent=d.p.toFixed(1)+'°';
    document.getElementById('t-mode').textContent=['MAN','HOV','STEP'][d.m]||'MAN';
    document.getElementById('t-hz').textContent=d.hz+'Hz';
    for(let i=0;i<4;i++) document.getElementById('m'+(i+1)).style.width=Math.round(d.pwm[i]/10.23)+'%';
    histR.push(d.r); histP.push(d.p);
    if(histR.length>120){histR.shift();histP.shift();}
    drawScope();
  }).catch(()=>{});
}, 100);
</script>
</body>
</html>
)rawliteral";
