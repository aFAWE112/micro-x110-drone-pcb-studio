import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DroneAssembly } from './models/droneAssembly';
import {
  PARTS_CATALOG,
  FILAMENT_COLORS,
  WIRING_CONNECTIONS,
  SLICER_PROFILE_02MM,
  DRONE_SPECS,
} from './data/partsData';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

// ---------------------------------------------------------------------------
// 1. Studio WebGL Renderer, Scene, Camera, Lighting & Environment
// ---------------------------------------------------------------------------
const canvas = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b101b);
scene.fog = new THREE.Fog(0x0b101b, 320, 760);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.72;

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.5, 1400);
camera.position.set(164, 116, 176);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.target.set(0, 16, 0);
controls.minDistance = 36;
controls.maxDistance = 520;
controls.maxPolarAngle = Math.PI * 0.88;

// Studio 3-Point Lighting
const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.15);
keyLight.position.set(110, 185, 120);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 20;
keyLight.shadow.camera.far = 520;
const d = 155;
keyLight.shadow.camera.left = -d;
keyLight.shadow.camera.right = d;
keyLight.shadow.camera.top = d;
keyLight.shadow.camera.bottom = -d;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.radius = 2.8;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
rimLight.position.set(-135, 85, -115);
scene.add(rimLight);

const fillLight = new THREE.DirectionalLight(0xfde68a, 0.45);
fillLight.position.set(-80, -40, 95);
scene.add(fillLight);

const hemiLight = new THREE.HemisphereLight(0xcbd5e1, 0x0f172a, 0.45);
scene.add(hemiLight);

// Studio Shadow Floor + Engineering Grid (hidden cleanly when Print Bed Preview is active)
const studioFloorGroup = new THREE.Group();
const floorPlane = new THREE.Mesh(
  new THREE.CircleGeometry(300, 72),
  new THREE.MeshStandardMaterial({ color: 0x0e1524, roughness: 0.88, metalness: 0.12 })
);
floorPlane.rotation.x = -Math.PI / 2;
floorPlane.position.y = -0.08;
floorPlane.receiveShadow = true;
studioFloorGroup.add(floorPlane);

const gridMinor = new THREE.GridHelper(320, 32, 0x1e3a5f, 0x162238);
gridMinor.position.y = 0.02;
gridMinor.material.transparent = true;
gridMinor.material.opacity = 0.55;
studioFloorGroup.add(gridMinor);

const padRing = new THREE.Mesh(
  new THREE.RingGeometry(82.5, 83.4, 72),
  new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
);
padRing.rotation.x = -Math.PI / 2;
padRing.position.y = 0.05;
studioFloorGroup.add(padRing);
scene.add(studioFloorGroup);

// ---------------------------------------------------------------------------
// 2. Instantiate Detailed Modular 3D Drone Assembly
// ---------------------------------------------------------------------------
const drone = new DroneAssembly();
scene.add(drone.root);

// ---------------------------------------------------------------------------
// 3. Camera Presets & Smooth Transition
// ---------------------------------------------------------------------------
const CAMERA_PRESETS = {
  iso:      { pos: [164, 116, 176], target: [0, 16, 0] },
  exploded: { pos: [218, 142, 232], target: [0, 52, 0] },
  printbed: { pos: [0, 395, 290],   target: [10, 0, 12] },
  top:      { pos: [0, 238, 0.01],  target: [0, 14, 0] },
  front:    { pos: [0, 34, -195],   target: [0, 18, 0] },
  side:     { pos: [198, 36, 0],    target: [0, 18, 0] },
  bottom:   { pos: [88, -54, 98],   target: [0, 10, 0] },
  close:    { pos: [54, 56, 56],    target: [0, 24, 0] },
};

let camTransition = null;
function animateCameraTo(posArr, targetArr, duration = 0.65) {
  camTransition = {
    startPos: camera.position.clone(),
    endPos: new THREE.Vector3(...posArr),
    startTarget: controls.target.clone(),
    endTarget: new THREE.Vector3(...targetArr),
    elapsed: 0,
    duration,
  };
}

controls.addEventListener('start', () => {
  camTransition = null;
});

// ---------------------------------------------------------------------------
// 4. Simulation & UI Wiring
// ---------------------------------------------------------------------------
const simState = { throttle: 0, pitch: 0, roll: 0, yaw: 0, autoHover: false };
let selectedPartId = null;
let isolateMode = false;

const elCost = document.getElementById('hud-cost');
const elWeight = document.getElementById('hud-weight');
const elTwr = document.getElementById('hud-twr');
const elBomCostLabel = document.getElementById('bom-cost-label');
const elBomCostBar = document.getElementById('bom-cost-bar');
const elBomWeightLabel = document.getElementById('bom-weight-label');
const elBomWeightBar = document.getElementById('bom-weight-bar');
const elPartsList = document.getElementById('parts-list');
const elToast = document.getElementById('toast');

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function showToast(msg: string) {
  elToast.textContent = msg;
  elToast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elToast.classList.remove('show'), 3200);
}

function updateBOMTotals() {
  let totalCost = 0;
  let totalWeight = 0;

  Object.values(PARTS_CATALOG).forEach((p) => {
    if (p.id === 'guards' && !drone.guardsEnabled) return;
    if (p.id === 'canopy' && !drone.canopyEnabled) return;
    totalCost += p.priceThb;
    totalWeight += p.weightG;
  });

  const maxThrust = DRONE_SPECS.maxThrustPerMotorG * 4;
  const twr = maxThrust / totalWeight;

  elCost.textContent = `฿${totalCost}`;
  elWeight.textContent = `${totalWeight.toFixed(1)} g`;
  elTwr.textContent = `${twr.toFixed(2)} : 1`;

  elBomCostLabel.textContent = `฿${totalCost} / ฿600`;
  elBomCostBar.style.width = `${Math.min(100, (totalCost / 600) * 100)}%`;

  elBomWeightLabel.textContent = `${totalWeight.toFixed(1)}g / 70g`;
  elBomWeightBar.style.width = `${Math.min(100, (totalWeight / 70) * 100)}%`;
}

function renderPartsList() {
  elPartsList.innerHTML = '';
  Object.values(PARTS_CATALOG).forEach((part) => {
    const isOff =
      (part.id === 'guards' && !drone.guardsEnabled) ||
      (part.id === 'canopy' && !drone.canopyEnabled);
    const btn = document.createElement('button');
    btn.className = `part-row${selectedPartId === part.id ? ' active' : ''}${isOff ? ' disabled' : ''}`;
    btn.dataset.partId = part.id;
    btn.innerHTML = `
      <div>
        <div class="part-row-name">${part.nameTh}</div>
        <div class="part-row-sub">${part.name}</div>
      </div>
      <div class="part-row-right">
        <div class="part-price">฿${part.priceThb}</div>
        <div class="part-weight">${part.weightG.toFixed(1)}g</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      if (drone.printBedMode) setPrintBedUI(false);
      selectPart(part.id, true);
    });
    elPartsList.appendChild(btn);
  });
}

function selectPart(partId, focusCamera = false) {
  selectedPartId = selectedPartId === partId && !focusCamera ? null : partId;
  drone.setSelection(selectedPartId, isolateMode);
  renderPartsList();

  const detailCat = document.getElementById('detail-cat');
  const detailName = document.getElementById('detail-name');
  const detailMetrics = document.getElementById('detail-metrics');
  const detailBody = document.getElementById('detail-body');
  const btnIsolate = document.getElementById('btn-isolate');

  if (!selectedPartId) {
    detailCat.textContent = 'INSPECTOR';
    detailName.textContent = 'คลิกชิ้นส่วนบนโมเดล 3D';
    detailMetrics.style.display = 'none';
    btnIsolate.style.display = 'none';
    detailBody.innerHTML = `<p class="hint-text">คลิกที่ส่วนใดก็ได้ของโดรน หรือเลือกรายการด้านบนเพื่อดูสเปก ขาต่อวงจร (Pinout) และวิธีพิมพ์แบบไม่ใช้ Support ครับ</p>`;
    return;
  }

  const p = PARTS_CATALOG[selectedPartId];
  detailCat.textContent = p.category;
  detailName.textContent = p.nameTh;
  detailMetrics.style.display = 'flex';
  btnIsolate.style.display = 'inline-block';
  btnIsolate.classList.toggle('active', isolateMode);

  document.getElementById('detail-price').textContent = `ราคา ~฿${p.priceThb}`;
  document.getElementById('detail-weight').textContent = `น้ำหนัก ${p.weightG}g`;
  document.getElementById('detail-qty').textContent = p.qty;

  detailBody.innerHTML = `
    <div class="detail-kv"><strong>สเปกหลัก:</strong>${p.spec}</div>
    <div class="detail-kv"><strong>การต่อสาย / Pinout:</strong>${p.pinout}</div>
    <div class="detail-kv"><strong>เทคนิค 3D Print / ประกอบ:</strong>${p.tips}</div>
  `;

  if (focusCamera && p.cameraPos && p.cameraTarget) {
    animateCameraTo(p.cameraPos, p.cameraTarget, 0.7);
  }
}

document.getElementById('btn-isolate')!.addEventListener('click', (e) => {
  isolateMode = !isolateMode;
  (e.currentTarget as HTMLElement).classList.toggle('active', isolateMode);
  drone.setSelection(selectedPartId, isolateMode);
});

// Print Bed Preview Toggle (256x256mm Virtual Slicer Plate!)
const btnPrintBed = $('btn-print-bed');
const camBtns = document.querySelectorAll<HTMLElement>('.cam-btn');

function setPrintBedUI(enabled: boolean) {
  drone.setPrintBedMode(enabled);
  studioFloorGroup.visible = !enabled;
  btnPrintBed.classList.toggle('active', enabled);
  if (enabled) {
    if (simState.autoHover) toggleAutoHover(false);
    camBtns.forEach((b) => b.classList.remove('active'));
    animateCameraTo(CAMERA_PRESETS.printbed.pos, CAMERA_PRESETS.printbed.target, 0.75);
    showToast('โหมดฐานพิมพ์ 3D (256×256mm) — ทุกชิ้นวางเรียบไม่ใช้ Support!');
  } else {
    camBtns.forEach((b) => b.classList.toggle('active', b.dataset.cam === 'iso'));
    animateCameraTo(CAMERA_PRESETS.iso.pos, CAMERA_PRESETS.iso.target, 0.65);
  }
}

btnPrintBed.addEventListener('click', () => setPrintBedUI(!drone.printBedMode));

// Exploded View controls
const sliderExplode = $<HTMLInputElement>('slider-explode');
const valExplode = $('val-explode');
const btnAssemble = $('btn-assemble');
const btnExplode = $('btn-explode');

function setExplodeUI(pct: number) {
  if (drone.printBedMode) setPrintBedUI(false);
  sliderExplode.value = String(pct);
  valExplode.textContent = `${pct}%`;
  drone.setExplodeTarget(pct / 100);
  btnAssemble.classList.toggle('active', pct < 50);
  btnExplode.classList.toggle('active', pct >= 50);
  if (pct > 5 && simState.autoHover) toggleAutoHover(false);
}

sliderExplode.addEventListener('input', (e) => setExplodeUI(Number((e.target as HTMLInputElement).value)));
btnAssemble.addEventListener('click', () => {
  setExplodeUI(0);
  camBtns.forEach((b) => b.classList.toggle('active', b.dataset.cam === 'iso'));
  animateCameraTo(CAMERA_PRESETS.iso.pos, CAMERA_PRESETS.iso.target, 0.65);
});
btnExplode.addEventListener('click', () => {
  setExplodeUI(100);
  camBtns.forEach((b) => b.classList.remove('active'));
  animateCameraTo(CAMERA_PRESETS.exploded.pos, CAMERA_PRESETS.exploded.target, 0.75);
});

// Display Toggles (Canopy, LEDs, Guards, Dimensions, CW/CCW Arrows, Wiring Highlight)
$('tog-canopy').addEventListener('click', (e) => {
  const next = !drone.canopyEnabled;
  drone.setCanopyVisible(next);
  (e.currentTarget as HTMLElement).classList.toggle('active', next);
  updateBOMTotals();
  renderPartsList();
});

$('tog-leds').addEventListener('click', (e) => {
  const next = !drone.ledsEnabled;
  drone.setLedsEnabled(next);
  (e.currentTarget as HTMLElement).classList.toggle('active', next);
});

$('tog-guards').addEventListener('click', (e) => {
  const next = !drone.guardsEnabled;
  drone.setGuardsVisible(next);
  (e.currentTarget as HTMLElement).classList.toggle('active', next);
  updateBOMTotals();
  renderPartsList();
});

$('tog-dims').addEventListener('click', (e) => {
  const el = e.currentTarget as HTMLElement;
  const next = !el.classList.contains('active');
  el.classList.toggle('active', next);
  drone.setDimensionsVisible(next);
});

$('tog-arrows').addEventListener('click', (e) => {
  const el = e.currentTarget as HTMLElement;
  const next = !el.classList.contains('active');
  el.classList.toggle('active', next);
  drone.setRotationArrowsVisible(next);
});

$('tog-wiring').addEventListener('click', (e) => {
  const el = e.currentTarget as HTMLElement;
  const next = !el.classList.contains('active');
  el.classList.toggle('active', next);
  drone.setWiringHighlight(next);
  if (next && Number(sliderExplode.value) > 20) setExplodeUI(0);
});

// Hyper PLA Swatches
const swatchWrap = document.getElementById('filament-swatches');
FILAMENT_COLORS.forEach((c, idx) => {
  const dot = document.createElement('button');
  dot.className = `swatch${idx === 0 ? ' active' : ''}`;
  dot.title = `${c.nameTh} (${c.name})`;
  dot.style.background = `#${c.hex.toString(16).padStart(6, '0')}`;
  dot.addEventListener('click', () => {
    swatchWrap.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
    dot.classList.add('active');
    drone.setFilamentColor(c.id);
    showToast(`เปลี่ยนสีเส้น Hyper PLA เป็น "${c.nameTh}"`);
  });
  swatchWrap.appendChild(dot);
});

// Live Flight & PID Hover Simulator
const sliderThrottle = $<HTMLInputElement>('slider-throttle');
const valThrottle = $('val-throttle');
const sliderPitch = $<HTMLInputElement>('slider-pitch');
const valPitch = $('val-pitch');
const sliderRoll = $<HTMLInputElement>('slider-roll');
const valRoll = $('val-roll');
const sliderYaw = $<HTMLInputElement>('slider-yaw');
const valYaw = $('val-yaw');
const btnHover = $('btn-hover');

function toggleAutoHover(force?: boolean) {
  simState.autoHover = typeof force === 'boolean' ? force : !simState.autoHover;
  btnHover.classList.toggle('active', simState.autoHover);
  btnHover.textContent = simState.autoHover ? '■ Stop Hover' : '▶ Auto Hover';
  if (simState.autoHover) {
    if (drone.printBedMode) setPrintBedUI(false);
    setExplodeUI(0);
    sliderThrottle.value = '54';
    valThrottle.textContent = '54%';
  } else {
    simState.throttle = 0;
    sliderThrottle.value = '0';
    valThrottle.textContent = '0%';
  }
}

btnHover.addEventListener('click', () => toggleAutoHover());
sliderThrottle.addEventListener('input', (e) => {
  if (simState.autoHover) toggleAutoHover(false);
  if (drone.printBedMode) setPrintBedUI(false);
  const v = Number((e.target as HTMLInputElement).value);
  simState.throttle = v / 100;
  valThrottle.textContent = `${v}%`;
  if (v > 0 && Number(sliderExplode.value) > 0) setExplodeUI(0);
});
sliderPitch.addEventListener('input', (e) => {
  const val = (e.target as HTMLInputElement).value;
  simState.pitch = Number(val) / 100;
  valPitch.textContent = val;
});
sliderRoll.addEventListener('input', (e) => {
  const val = (e.target as HTMLInputElement).value;
  simState.roll = Number(val) / 100;
  valRoll.textContent = val;
});
sliderYaw.addEventListener('input', (e) => {
  const val = (e.target as HTMLInputElement).value;
  simState.yaw = Number(val) / 100;
  valYaw.textContent = val;
});

// Camera Presets
camBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (drone.printBedMode) {
      drone.setPrintBedMode(false);
      studioFloorGroup.visible = true;
      btnPrintBed.classList.remove('active');
    }
    camBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const preset = CAMERA_PRESETS[btn.dataset.cam as keyof typeof CAMERA_PRESETS];
    if (preset) animateCameraTo(preset.pos, preset.target);
  });
});

// Panel Collapses
$('toggle-left').addEventListener('click', (e) => {
  const col = $('panel-left').classList.toggle('collapsed');
  (e.currentTarget as HTMLElement).textContent = col ? '▶' : '◀';
});
$('toggle-right').addEventListener('click', (e) => {
  const col = $('panel-right').classList.toggle('collapsed');
  (e.currentTarget as HTMLElement).textContent = col ? '◀' : '▶';
});

// 4-Tab Engineering Guide Modal
const guideModal = document.getElementById('schematic-modal');
const tbody = document.getElementById('pinout-tbody');
WIRING_CONNECTIONS.forEach((row) => {
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td><span class="sig-dot" style="background:${row.color}"></span>${row.signal}</td>
    <td><span class="pin-badge">${row.espPin}</span></td>
    <td>${row.target}</td>
  `;
  tbody.appendChild(tr);
});

const slicerTbody = document.getElementById('slicer-tbody');
SLICER_PROFILE_02MM.forEach((row) => {
  const tr = document.createElement('tr');
  tr.innerHTML = `<td><strong>${row.key}</strong></td><td>${row.val}</td>`;
  slicerTbody.appendChild(tr);
});

const tabBtns = document.querySelectorAll<HTMLElement>('#guide-tabs .tab-btn');
const tabPanes = document.querySelectorAll<HTMLElement>('.tab-pane');
tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    tabBtns.forEach((b) => b.classList.remove('active'));
    tabPanes.forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $(btn.dataset.tab!).classList.add('active');
  });
});

$('btn-schematic').addEventListener('click', () => (guideModal.style.display = 'grid'));
$('btn-close-modal').addEventListener('click', () => (guideModal.style.display = 'none'));
guideModal.addEventListener('click', (e) => {
  if (e.target === guideModal) guideModal.style.display = 'none';
});

// Multi-STL Support-Free Export Modal
const stlModal = $('stl-modal');
$('btn-export-stl').addEventListener('click', () => (stlModal.style.display = 'grid'));
$('btn-close-stl').addEventListener('click', () => (stlModal.style.display = 'none'));
stlModal.addEventListener('click', (e) => {
  if (e.target === stlModal) stlModal.style.display = 'none';
});

document.querySelectorAll<HTMLElement>('[data-stl]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.stl!;
    const filename = drone.exportSTL(mode);
    stlModal.style.display = 'none';
    showToast(`ดาวน์โหลด ${filename} เรียบร้อย (วางเรียบ Z=0, Support: OFF)`);
  });
});

// ---------------------------------------------------------------------------
// 5. Raycasting Click & Hover Inspection
// ---------------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const tooltip = document.getElementById('hover-tooltip');
let pointerDownPos = { x: 0, y: 0 };

function getHitPart(clientX, clientY) {
  if (drone.printBedMode) return null;
  pointer.x = (clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(drone.flightGroup.children, true);
  for (const h of hits) {
    if (h.object.visible && h.object.userData.partId) return h.object.userData.partId;
  }
  return null;
}

canvas.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 5) return;
  const partId = getHitPart(e.clientX, e.clientY);
  if (partId) selectPart(partId, false);
});

canvas.addEventListener('pointermove', (e) => {
  if (e.buttons !== 0) {
    tooltip.style.display = 'none';
    return;
  }
  const partId = getHitPart(e.clientX, e.clientY);
  if (partId && PARTS_CATALOG[partId]) {
    const p = PARTS_CATALOG[partId];
    tooltip.textContent = `${p.nameTh} • ฿${p.priceThb} (${p.weightG}g)`;
    tooltip.style.left = `${e.clientX + 14}px`;
    tooltip.style.top = `${e.clientY - 12}px`;
    tooltip.style.display = 'block';
    canvas.style.cursor = 'pointer';
  } else {
    tooltip.style.display = 'none';
    canvas.style.cursor = 'grab';
  }
});

updateBOMTotals();
renderPartsList();

// ---------------------------------------------------------------------------
// 6. Main 60fps Animation Loop
// ---------------------------------------------------------------------------
const barEls = [
  document.getElementById('bar-m1'),
  document.getElementById('bar-m2'),
  document.getElementById('bar-m3'),
  document.getElementById('bar-m4'),
];

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (camTransition) {
    camTransition.elapsed += dt;
    const t = Math.min(1, camTransition.elapsed / camTransition.duration);
    const ease = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, ease);
    controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, ease);
    if (t >= 1) camTransition = null;
  }

  drone.update(dt, simState);


  for (let i = 0; i < 4; i++) {
    barEls[i].style.width = `${Math.round(drone.motorOutputs[i] * 100)}%`;
  }

  controls.update();
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
//

animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
