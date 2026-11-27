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
import {
  PCB_LEVELS,
  PCB_SOLDER_MASKS,
  PCB_NET_INSPECTOR,
  DRC_CHALLENGES,
} from './data/pcbLearningData';
import {
  PCBStudio3D,
  renderPCBCanvasLayout,
  generateKiCadPCBContent,
} from './models/pcbStudioBuilder';
import {
  MosfetOscilloscopeSim,
  ThermalTraceSim,
  EMISignalIntegritySim,
  InteractiveRouterSandbox,
  PowerIntegritySim,
  HighSpeedDiffPairSim,
} from './sim/pcbSimulations';
import {
  compileTsCircuitLevel,
  type CompiledTsCircuitBoard,
  type PCBLevelNumber,
} from './circuits/tscircuitEngine';
import {
  generateJlcpcbBomCsv,
  generateJlcpcbCplCsv,
  triggerTextDownload,
} from './circuits/jlcpcbExporter';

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
// 2. Instantiate Detailed Modular 3D Drone Assembly & 3D PCB Stackup Workbench
// ---------------------------------------------------------------------------
const drone = new DroneAssembly();
scene.add(drone.root);

const pcbStudio3D = new PCBStudio3D();
scene.add(pcbStudio3D.root);
let pcbWorkbenchMode = false;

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
  pcbStudio3D.update(dt);

  // Live 60 FPS PCB Blueprint & Active Physics Simulation Labs (when PCB Studio modal is open)
  if (pcbLabModal && pcbLabModal.style.display !== 'none') {
    if (activeTscView === 'net-sim') redraw2DPCBBlueprint();
    if (activePcbSubTab === 'ptab-sims') {
      if (activeSimLab === 'sim-mosfet') mosfetSim.update(dt);
      else if (activeSimLab === 'sim-thermal') thermalSim.update(dt);
      else if (activeSimLab === 'sim-emi') emiSim.update(dt);
      else if (activeSimLab === 'sim-pi') piSim.update(dt);
      else if (activeSimLab === 'sim-si') siSim.update(dt);
    }
  }

  for (let i = 0; i < 4; i++) {
    barEls[i].style.width = `${Math.round(drone.motorOutputs[i] * 100)}%`;
  }

  controls.update();
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// 7. Interactive tscircuit × TypeScript PCB Studio (Beginner Lv.1 -> Senior Lv.4)
// ---------------------------------------------------------------------------
const pcbLabModal = $('pcb-lab-modal');
const pcb2DCanvas = $<HTMLCanvasElement>('pcb-2d-canvas');
const pcb2DCtx = pcb2DCanvas.getContext('2d')!;
const btnPcb3D = $('btn-pcb-3d');
const sliderPcbPeel = $<HTMLInputElement>('slider-pcb-peel');
const valPcbPeel = $('val-pcb-peel');

const tscStage = $('tscircuit-stage');
const netSimStage = $('net-sim-stage');
const tscSvgHost = $('tsc-svg-host');
const tscCodeHost = $('tsc-code-host');
const tscStatsText = $('tsc-stats-text');

let activeTscView: 'tsc-pcb' | 'tsc-sch' | 'tsc-asm' | 'tsc-code' | 'net-sim' = 'tsc-pcb';
let lastCompiledBoard: CompiledTsCircuitBoard | null = null;

function renderActiveTsCircuitView() {
  if (activeTscView === 'net-sim') {
    tscStage.style.display = 'none';
    netSimStage.style.display = 'block';
    redraw2DPCBBlueprint();
    return;
  }

  tscStage.style.display = 'flex';
  netSimStage.style.display = 'none';

  if (!lastCompiledBoard) {
    tscSvgHost.style.display = 'flex';
    tscCodeHost.style.display = 'none';
    tscSvgHost.innerHTML = `<div style="color:#7dd3fc;font-family:var(--font-mono);font-size:12px;">⚡ กำลังคอมไพล์ tscircuit TSX → Circuit JSON...</div>`;
    return;
  }

  if (activeTscView === 'tsc-code') {
    tscSvgHost.style.display = 'none';
    tscCodeHost.style.display = 'block';
    tscCodeHost.textContent = lastCompiledBoard.tsxSource;
  } else {
    tscSvgHost.style.display = 'flex';
    tscCodeHost.style.display = 'none';
    tscSvgHost.innerHTML =
      activeTscView === 'tsc-sch'
        ? lastCompiledBoard.schematicSvg
        : activeTscView === 'tsc-asm'
        ? lastCompiledBoard.assemblySvg
        : lastCompiledBoard.pcbSvg;
  }
}

async function compileAndShowTsCircuit(lv: PCBLevelNumber) {
  tscStatsText.textContent = `กำลังคอมไพล์ Lv.${lv} TSX...`;
  try {
    const compiled = await compileTsCircuitLevel(lv);
    lastCompiledBoard = compiled;
    const st = compiled.stats;
    tscStatsText.textContent = `${st.components} Parts • ${st.traces} Traces • ${st.pads} Pads • ${st.vias} Vias`;
    renderActiveTsCircuitView();
  } catch (err) {
    console.error('tscircuit compile error:', err);
    tscStatsText.textContent = 'Compile warning — fallback active';
  }
}

document.querySelectorAll<HTMLElement>('#tscircuit-mode-bar [data-tview]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeTscView = btn.dataset.tview as typeof activeTscView;
    document
      .querySelectorAll<HTMLElement>('#tscircuit-mode-bar [data-tview]')
      .forEach((b) => b.classList.toggle('active', b === btn));
    renderActiveTsCircuitView();
  });
});

function setPCBWorkbenchMode(enabled: boolean) {
  pcbWorkbenchMode = enabled;
  if (enabled && drone.printBedMode) setPrintBedUI(false);
  drone.root.visible = !enabled;
  pcbStudio3D.root.visible = enabled;
  btnPcb3D.classList.toggle('active', enabled);

  if (enabled) {
    if (simState.autoHover) toggleAutoHover(false);
    animateCameraTo([115, 92, 122], [0, 22, 0], 0.7);
    showToast(`โหมด 3D PCB Stackup Workbench — ระดับ Lv.${pcbStudio3D.level}`);
  } else {
    animateCameraTo(CAMERA_PRESETS.iso.pos, CAMERA_PRESETS.iso.target, 0.65);
  }
}

btnPcb3D.addEventListener('click', () => setPCBWorkbenchMode(!pcbWorkbenchMode));

$('btn-quick-peel').addEventListener('click', () => {
  if (!pcbWorkbenchMode) setPCBWorkbenchMode(true);
  const nextPct = Number(sliderPcbPeel.value) > 30 ? 0 : 85;
  sliderPcbPeel.value = String(nextPct);
  valPcbPeel.textContent = `${nextPct}%`;
  pcbStudio3D.setLayerExplode(nextPct / 100);
});

sliderPcbPeel.addEventListener('input', (e) => {
  if (!pcbWorkbenchMode) setPCBWorkbenchMode(true);
  const pct = Number((e.target as HTMLInputElement).value);
  valPcbPeel.textContent = `${pct}%`;
  pcbStudio3D.setLayerExplode(pct / 100);
});

function syncPCBLevelUI(lv: number) {
  const levelNum = (Math.max(1, Math.min(4, Number(lv) || 1))) as PCBLevelNumber;
  pcbStudio3D.setLevel(levelNum);

  // Sync quick pills & modal stage buttons
  document.querySelectorAll<HTMLElement>('[data-pcb-lv]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.pcbLv) === levelNum);
  });
  document.querySelectorAll<HTMLElement>('#pcb-modal-levels .pcb-stage-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.lv) === levelNum);
  });

  // Update perfboard catalog item dynamically so BOM reflects active PCB level!
  const info = PCB_LEVELS[levelNum];
  PARTS_CATALOG.perfboard.name = info.titleEn;
  PARTS_CATALOG.perfboard.nameTh = info.titleTh;
  PARTS_CATALOG.perfboard.priceThb = info.costThb;
  PARTS_CATALOG.perfboard.weightG = info.weightG;
  updateBOMTotals();
  renderPartsList();

  // Render Lesson & Stackup Content in Modal
  $('pcb-lesson-header').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
      <strong style="font-size:14px;color:#fff;">${info.titleTh}</strong>
      <span class="pin-badge">${info.badge}</span>
    </div>
    <p style="margin-top:5px;">${info.summaryTh}</p>
    <div class="pcb-lesson-metrics">
      <span class="pcb-metric-pill">จำนวนชั้น: ${info.layersCount} Layers</span>
      <span class="pcb-metric-pill">ขนาดบอร์ด: ${info.boardSizeMm}</span>
      <span class="pcb-metric-pill">เส้นสัญญาณต่ำสุด: ${info.minTraceMm} mm</span>
      <span class="pcb-metric-pill">รางไฟกำลัง: ${info.powerTraceMm} mm</span>
      <span class="pcb-metric-pill">น้ำหนัก: ${info.weightG} g (~฿${info.costThb})</span>
    </div>
  `;

  const skillsUl = $('pcb-skills-list');
  skillsUl.innerHTML = info.keySkillsTh.map((s) => `<li>${s}</li>`).join('');

  $('pcb-mistake-text').textContent = info.mistakesVsSeniorTh.mistake;
  $('pcb-senior-text').textContent = info.mistakesVsSeniorTh.seniorFix;

  const stackupEl = $('pcb-stackup-list');
  stackupEl.innerHTML = info.stackup
    .map(
      (st) => `
      <div class="stackup-row">
        <div class="stackup-color-bar" style="background:${st.color}"></div>
        <div class="stackup-meta">
          <strong>${st.name}</strong>
          <span>${st.descTh}</span>
        </div>
        <span class="stackup-thick">${st.thickness}</span>
      </div>
    `
    )
    .join('');

  redraw2DPCBBlueprint();
  void compileAndShowTsCircuit(levelNum);
}

function redraw2DPCBBlueprint() {
  const mask =
    PCB_SOLDER_MASKS.find((m) => m.id === pcbStudio3D.maskId) || PCB_SOLDER_MASKS[0];
  renderPCBCanvasLayout(pcb2DCtx, pcb2DCanvas.width, pcb2DCanvas.height, {
    level: pcbStudio3D.level,
    maskColor: mask.css,
    showTopCu: pcbStudio3D.layerVis.topCu,
    showBotCu: pcbStudio3D.layerVis.botCu,
    showIn1Gnd: pcbStudio3D.layerVis.in1Gnd,
    showIn2Pwr: pcbStudio3D.layerVis.in2Pwr,
    showSilk: pcbStudio3D.layerVis.silk,
    showPads: true,
    showMistakes: pcbStudio3D.showMistakes,
    highlightNet: pcbStudio3D.highlightNet,
    time: clock.getElapsedTime(),
  });
}

// Level buttons (Left dock + Modal bar)
document.querySelectorAll<HTMLElement>('[data-pcb-lv]').forEach((btn) => {
  btn.addEventListener('click', () => {
    syncPCBLevelUI(Number(btn.dataset.pcbLv));
    if (!pcbWorkbenchMode) setPCBWorkbenchMode(true);
  });
});

document.querySelectorAll<HTMLElement>('#pcb-modal-levels .pcb-stage-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    syncPCBLevelUI(Number(btn.dataset.lv));
  });
});

// Layer Toggles in PCB Modal
document.querySelectorAll<HTMLElement>('[data-pcb-layer]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.pcbLayer!;
    const active = pcbStudio3D.toggleLayer(key);
    btn.classList.toggle('active', active);
    redraw2DPCBBlueprint();
  });
});

// Beginner Mistake vs Senior Fix Toggle
const btnMistakes = $('btn-toggle-mistakes');
btnMistakes.addEventListener('click', () => {
  const next = !pcbStudio3D.showMistakes;
  pcbStudio3D.setMistakesMode(next);
  btnMistakes.classList.toggle('active', next);
  btnMistakes.textContent = next
    ? '✅ แสดงจุดพลาด (คลิกแก้)'
    : '⚠ จุดพลาดมือใหม่';
  redraw2DPCBBlueprint();
});

// Net Highlight Buttons & Netlist Detail Table
const netBtnsWrap = $('pcb-net-buttons');
const netDetailList = $('pcb-net-detail-list');
PCB_NET_INSPECTOR.forEach((net) => {
  const b = document.createElement('button');
  b.className = 'chip';
  b.dataset.netId = net.id;
  b.innerHTML = `<span class="sig-dot" style="background:${net.color}"></span>${net.id}`;
  b.addEventListener('click', () => {
    const activeNet = pcbStudio3D.setHighlightNet(net.id);
    netBtnsWrap.querySelectorAll<HTMLElement>('.chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.netId === activeNet);
    });
    redraw2DPCBBlueprint();
  });
  netBtnsWrap.appendChild(b);

  const row = document.createElement('div');
  row.className = 'stackup-row';
  row.innerHTML = `
    <div class="stackup-color-bar" style="background:${net.color}"></div>
    <div class="stackup-meta">
      <strong>${net.name} • กระแสสูงสุด ${net.currentMaxA}A (แนะนำ: ${net.recWidthMm})</strong>
      <span>${net.roleTh}<br/><em style="color:#7dd3fc;">กฎ Senior: ${net.seniorRuleTh}</em></span>
    </div>
  `;
  netDetailList.appendChild(row);
});

// Solder Mask Swatches
const maskSwatches = $('pcb-mask-swatches');
PCB_SOLDER_MASKS.forEach((m, idx) => {
  const dot = document.createElement('button');
  dot.className = `swatch${idx === 0 ? ' active' : ''}`;
  dot.title = m.nameTh;
  dot.style.background = m.css;
  dot.addEventListener('click', () => {
    maskSwatches.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
    dot.classList.add('active');
    pcbStudio3D.setSolderMask(m.id);
    redraw2DPCBBlueprint();
  });
  maskSwatches.appendChild(dot);
});

// Sub-tabs inside PCB Learning Modal
let activePcbSubTab = 'ptab-sims';
let activeSimLab = 'sim-mosfet';

const pcbSubTabBtns = document.querySelectorAll<HTMLElement>('#pcb-sub-tabs .tab-btn');
const pcbSubTabPanes = document.querySelectorAll<HTMLElement>('.pcb-tab-pane');
pcbSubTabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    activePcbSubTab = btn.dataset.pcbtab!;
    pcbSubTabBtns.forEach((b) => b.classList.remove('active'));
    pcbSubTabPanes.forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $(activePcbSubTab).classList.add('active');
  });
});

// ---------------------------------------------------------------------------
// 8. 4 Real-Time Interactive Physics & Routing Simulation Labs
// ---------------------------------------------------------------------------
const mosfetSim = new MosfetOscilloscopeSim($<HTMLCanvasElement>('canvas-sim-mosfet'));
const thermalSim = new ThermalTraceSim($<HTMLCanvasElement>('canvas-sim-thermal'));
const emiSim = new EMISignalIntegritySim($<HTMLCanvasElement>('canvas-sim-emi'));

const routerScoreEl = $('router-score');
const routerErrorsEl = $('router-errors');
const routerSandbox = new InteractiveRouterSandbox(
  $<HTMLCanvasElement>('canvas-sim-router'),
  (report) => {
    routerScoreEl.textContent = `DRC Score: ${report.score}%`;
    routerScoreEl.className = `mono-val ${report.passed ? 'green' : report.score >= 60 ? 'orange' : ''}`;
    if (report.passed) {
      routerErrorsEl.className = 'router-errors pass';
      routerErrorsEl.innerHTML = '🏆 ผ่านมาตรฐาน Senior DRC 100%! ลายไฟใหญ่ 2.5mm, ไม่บังเสา Wi-Fi, หักมุม 45° และครบทุกสัญญาณ!';
    } else {
      routerErrorsEl.className = 'router-errors';
      routerErrorsEl.innerHTML = report.errors.map((e) => `<div>${e}</div>`).join('');
    }
  }
);

// Lab Switcher (Lab 1..4)
const simLabBtns = document.querySelectorAll<HTMLElement>('#sim-lab-switcher .sim-lab-pill');
const simLabPanes = document.querySelectorAll<HTMLElement>('.sim-pane');
simLabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    activeSimLab = btn.dataset.simlab!;
    simLabBtns.forEach((b) => b.classList.remove('active'));
    simLabPanes.forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $(activeSimLab).classList.add('active');
    if (activeSimLab === 'sim-router') routerSandbox.draw();
  });
});

// Lab 1 Controls (MOSFET Oscilloscope & Fault Injection)
const sim1Insight = $('sim1-insight');
function refreshSim1Insight() {
  const s = mosfetSim.state;
  if (!s.hasDiode) {
    sim1Insight.innerHTML = '🔥 <strong>อันตราย! ไม่มีไดโอด Flyback (1N5819):</strong> ดูยอดคลื่น CH2 (สีแดง) แรงดัน Back-EMF พุ่งทะลุ 20V Max ของ MOSFET SI2302 จนช็อตพัง! รีบกดเปิดไดโอดกลับคืน';
  } else if (!s.hasPullDown) {
    sim1Insight.innerHTML = '⚠ <strong>ถอด R 10kΩ Pull-Down ออกแล้ว:</strong> ลองกดปุ่ม <strong>⚡ ทดสอบตอนเสียบแบต (Boot)</strong> จะเห็นขา Gate ลอยและมอเตอร์พุ่งหมุนเองทันที!';
  } else if (!s.hasBulkCap) {
    sim1Insight.innerHTML = '⚠ <strong>ถอด Cap 470µF ออกแล้ว:</strong> ลองกดปุ่ม <strong>🚀 เร่งเต็ม 100% ทันที</strong> ดูคลื่น CH3 (+VBAT) จะตกวูบต่ำกว่า 2.95V ทำให้ ESP32 รีเซ็ตกลางอากาศ!';
  } else if (s.rGate < 10) {
    sim1Insight.innerHTML = '〰️ <strong>R_gate ต่ำเกินไป (0–9Ω):</strong> ดูคลื่น CH1 (สีม่วง) เกิดอาการ Gate Ringing สั่นค้างที่ขอบขาขึ้น ก่อคลื่น EMI กวนเซนเซอร์ ลองปรับเป็น 22Ω–33Ω';
  } else {
    sim1Insight.innerHTML = '✅ <strong>วงจรสมบูรณ์ตามมาตรฐาน Senior:</strong> ไดโอดคุม Back-EMF ≤ 4.2V, R 10kΩ ล็อก Gate นิ่งตอนบูต, Cap 470µF กันไฟตก และ Gate R 22Ω ตัด Ringing เรียบเนียน!';
  }
}

$('sim1-tog-diode').addEventListener('click', (e) => {
  const el = e.currentTarget as HTMLElement;
  mosfetSim.state.hasDiode = !mosfetSim.state.hasDiode;
  el.classList.toggle('active', mosfetSim.state.hasDiode);
  el.classList.toggle('chip-danger', !mosfetSim.state.hasDiode);
  el.textContent = mosfetSim.state.hasDiode ? '✅ ไดโอด 1N5819 (Flyback)' : '❌ ถอดไดโอด 1N5819 ออก!';
  refreshSim1Insight();
});
$('sim1-tog-pulldown').addEventListener('click', (e) => {
  const el = e.currentTarget as HTMLElement;
  mosfetSim.state.hasPullDown = !mosfetSim.state.hasPullDown;
  el.classList.toggle('active', mosfetSim.state.hasPullDown);
  el.classList.toggle('chip-danger', !mosfetSim.state.hasPullDown);
  el.textContent = mosfetSim.state.hasPullDown ? '✅ R 10kΩ Pull-Down' : '❌ ถอด R 10kΩ ออก!';
  refreshSim1Insight();
});
$('sim1-tog-cap').addEventListener('click', (e) => {
  const el = e.currentTarget as HTMLElement;
  mosfetSim.state.hasBulkCap = !mosfetSim.state.hasBulkCap;
  el.classList.toggle('active', mosfetSim.state.hasBulkCap);
  el.classList.toggle('chip-danger', !mosfetSim.state.hasBulkCap);
  el.textContent = mosfetSim.state.hasBulkCap ? '✅ Cap 470µF กันไฟตก' : '❌ ถอด Cap 470µF ออก!';
  refreshSim1Insight();
});
$('sim1-btn-boot').addEventListener('click', () => {
  mosfetSim.triggerBootTest();
  refreshSim1Insight();
});
$('sim1-btn-punch').addEventListener('click', () => {
  mosfetSim.triggerThrottlePunch();
  refreshSim1Insight();
});
$('sim1-duty').addEventListener('input', (e) => {
  mosfetSim.state.duty = Number((e.target as HTMLInputElement).value);
  $('sim1-duty-val').textContent = `${mosfetSim.state.duty}%`;
});
$('sim1-freq').addEventListener('input', (e) => {
  mosfetSim.state.freqKhz = Number((e.target as HTMLInputElement).value);
  $('sim1-freq-val').textContent = `${mosfetSim.state.freqKhz} kHz`;
});
$('sim1-rgate').addEventListener('input', (e) => {
  mosfetSim.state.rGate = Number((e.target as HTMLInputElement).value);
  $('sim1-rgate-val').textContent = `${mosfetSim.state.rGate} Ω`;
  refreshSim1Insight();
});

// Lab 2 Controls (FLIR Thermal Camera & IPC-2221 Trace Burnout)
const sim2Insight = $('sim2-insight');
function refreshSim2Insight() {
  const phys = thermalSim.computePhysics();
  sim2Insight.innerHTML =
    phys.maxTempC >= 130
      ? `🔥 <strong>ลายทองแดงไหม้ (${phys.maxTempC.toFixed(0)}°C > 130°C)!</strong> สำหรับกระแส ${thermalSim.state.currentA}A (${thermalSim.state.copperOz}oz) มาตรฐาน IPC-2221 แนะนำความกว้าง ≥ <strong>${phys.recWidthMm.toFixed(2)} mm</strong> และเจาะ Via ขนานกันอย่างน้อย <strong>${phys.recVias} รู</strong>`
      : `✅ <strong>ปลอดภัย (${phys.maxTempC.toFixed(1)}°C):</strong> ความต้านทานรางไฟ ${phys.hotResMOhm.toFixed(1)} mΩ • แรงดันตก ${phys.vDropMv.toFixed(1)} mV • สูญเสียกำลังงาน ${phys.powerLossW.toFixed(2)}W (แนะนำ ≥ ${phys.recWidthMm.toFixed(2)} mm, ${phys.recVias} Vias)`;
}
$('sim2-width').addEventListener('input', (e) => {
  thermalSim.state.traceWidthMm = Number((e.target as HTMLInputElement).value);
  $('sim2-width-val').textContent = `${thermalSim.state.traceWidthMm.toFixed(2)} mm`;
  refreshSim2Insight();
});
$('sim2-curr').addEventListener('input', (e) => {
  thermalSim.state.currentA = Number((e.target as HTMLInputElement).value);
  $('sim2-curr-val').textContent = `${thermalSim.state.currentA.toFixed(1)} A`;
  refreshSim2Insight();
});
$('sim2-vias').addEventListener('input', (e) => {
  thermalSim.state.viaCount = Number((e.target as HTMLInputElement).value);
  $('sim2-vias-val').textContent = `${thermalSim.state.viaCount} Via${thermalSim.state.viaCount > 1 ? 's' : ''}`;
  refreshSim2Insight();
});
$('sim2-cu-1oz').addEventListener('click', (e) => {
  thermalSim.state.copperOz = 1;
  (e.currentTarget as HTMLElement).classList.add('active');
  $('sim2-cu-2oz').classList.remove('active');
  refreshSim2Insight();
});
$('sim2-cu-2oz').addEventListener('click', (e) => {
  thermalSim.state.copperOz = 2;
  (e.currentTarget as HTMLElement).classList.add('active');
  $('sim2-cu-1oz').classList.remove('active');
  refreshSim2Insight();
});

// Lab 3 Controls (EMI Return Current, Gyro Noise & RF Antenna Keep-Out)
document.querySelectorAll<HTMLElement>('[data-emi-arch]').forEach((btn) => {
  btn.addEventListener('click', () => {
    emiSim.state.arch = btn.dataset.emiArch!;
    document.querySelectorAll('[data-emi-arch]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});
$('sim3-tog-ant').addEventListener('click', (e) => {
  const el = e.currentTarget as HTMLElement;
  emiSim.state.copperUnderAnt = !emiSim.state.copperUnderAnt;
  el.classList.toggle('active', emiSim.state.copperUnderAnt);
  el.classList.toggle('chip-danger', emiSim.state.copperUnderAnt);
  el.textContent = emiSim.state.copperUnderAnt
    ? '⚠ ทองแดงบังเสา Wi-Fi (RSSI แย่)'
    : '✅ เว้นเขต Keep-Out เสา Wi-Fi (ระยะ 38m)';
});
$('sim3-thr').addEventListener('input', (e) => {
  emiSim.state.motorThrottle = Number((e.target as HTMLInputElement).value);
  $('sim3-thr-val').textContent = `${emiSim.state.motorThrottle}%`;
});

// Lab 4 Controls (Interactive Hands-On PCB Router Sandbox)
document.querySelectorAll<HTMLElement>('[data-rnet]').forEach((btn) => {
  btn.addEventListener('click', () => {
    routerSandbox.toolNet = btn.dataset.rnet!;
    document.querySelectorAll('[data-rnet]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});
document.querySelectorAll<HTMLElement>('[data-rwidth]').forEach((btn) => {
  btn.addEventListener('click', () => {
    routerSandbox.toolWidthMm = Number(btn.dataset.rwidth);
    document.querySelectorAll('[data-rwidth]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});
$('r-btn-undo').addEventListener('click', () => routerSandbox.undo());
$('r-btn-clear').addEventListener('click', () => routerSandbox.clearAll());
$('r-btn-bad').addEventListener('click', () => routerSandbox.loadBeginnerMistakes());
$('r-btn-solve').addEventListener('click', () => routerSandbox.loadSeniorSolution());

// Lab 5: Senior Power Integrity (PDN Impedance, Decoupling Placement & LDO/Buck)
const piSim = new PowerIntegritySim($<HTMLCanvasElement>('canvas-sim-pi'));
const sim5Insight = $('sim5-insight');
function refreshSim5Insight() {
  const m = piSim.computeMetrics();
  if (m.brownout) {
    sim5Insight.innerHTML = `🔥 <strong>MCU Brownout (${m.vMin.toFixed(2)}V < 3.0V)!</strong> ระยะห่าง C ${piSim.state.capDistanceMm.toFixed(1)}mm ทำให้ Parasitic Loop Inductance พุ่งสูง ${m.loopInductanceNh.toFixed(1)}nH และ Z@100MHz = ${m.z100MHzOhm.toFixed(2)}Ω — รีบขยับ C 100nF เข้าชิดขา VDD ≤ 1.5mm!`;
  } else if (m.z100MHzOhm <= 0.65 && piSim.state.capBank === 'dualMlcc') {
    sim5Insight.innerHTML = `✅ <strong>Senior PI Pass!</strong> Loop Inductance ต่ำเพียง ${m.loopInductanceNh.toFixed(1)}nH, Ripple ${m.totalRippleMv.toFixed(0)}mVpp, Z@100MHz = ${m.z100MHzOhm.toFixed(2)}Ω — ผ่านเกณฑ์ Target Impedance สำหรับ MCU ความเร็วสูง!`;
  } else {
    sim5Insight.innerHTML = `💡 <strong>กำลังปรับจูน PDN:</strong> ลองใช้คู่ <strong>100nF (0402) + 10µF</strong> + ขยับระยะ ≤ 2.0mm เพื่อกด Impedance ที่ 100MHz (ปัจจุบัน ${m.z100MHzOhm.toFixed(2)}Ω) ลงต่ำกว่า 0.5Ω`;
  }
}

document.querySelectorAll<HTMLElement>('[data-pi-cap]').forEach((btn) => {
  btn.addEventListener('click', () => {
    piSim.state.capBank = btn.dataset.piCap as 'none' | 'bulkOnly' | 'dualMlcc';
    document.querySelectorAll('[data-pi-cap]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    refreshSim5Insight();
  });
});
$('sim5-tog-reg').addEventListener('click', (e) => {
  const el = e.currentTarget as HTMLElement;
  piSim.state.regulator = piSim.state.regulator === 'buck' ? 'ldo' : 'buck';
  el.textContent =
    piSim.state.regulator === 'buck'
      ? '⚡ Buck 1.5MHz (Eff 91%)'
      : '🧊 3.3V LDO (Low Noise • Eff 78%)';
  refreshSim5Insight();
});
$('sim5-tog-fb').addEventListener('click', (e) => {
  const el = e.currentTarget as HTMLElement;
  piSim.state.ferriteFilter = !piSim.state.ferriteFilter;
  el.classList.toggle('active', piSim.state.ferriteFilter);
  refreshSim5Insight();
});
$('sim5-btn-burst').addEventListener('click', () => {
  piSim.triggerWifiTxBurst();
  refreshSim5Insight();
});
$('sim5-dist').addEventListener('input', (e) => {
  piSim.state.capDistanceMm = Number((e.target as HTMLInputElement).value);
  $('sim5-dist-val').textContent = `${piSim.state.capDistanceMm.toFixed(1)} mm`;
  refreshSim5Insight();
});

// Lab 6: High-Speed 90Ω USB Differential Pair, Skew & Eye Diagram
const siSim = new HighSpeedDiffPairSim($<HTMLCanvasElement>('canvas-sim-si'));
const sim6Insight = $('sim6-insight');
function syncSim6Sliders() {
  $<HTMLInputElement>('sim6-w').value = String(siSim.state.widthMm);
  $<HTMLInputElement>('sim6-s').value = String(siSim.state.spacingMm);
  $<HTMLInputElement>('sim6-skew').value = String(siSim.state.lengthSkewMm);
  $('sim6-w-val').textContent = `${siSim.state.widthMm.toFixed(2)} mm`;
  $('sim6-s-val').textContent = `${siSim.state.spacingMm.toFixed(2)} mm`;
  $('sim6-skew-val').textContent = `${siSim.state.lengthSkewMm.toFixed(1)} mm`;
  $('sim6-2layer').classList.toggle('active', siSim.state.prepregMm > 0.8);
  $('sim6-4layer').classList.toggle('active', siSim.state.prepregMm <= 0.8);

  const si = siSim.computeSI();
  if (si.eyePass) {
    sim6Insight.innerHTML = `✅ <strong>USB 2.0 Eye Mask PASS!</strong> Z_diff = <strong>${si.zDiff.toFixed(1)} Ω</strong> (ใกล้ 90Ω), Return Loss ${si.returnLossDb.toFixed(1)}dB, Skew เพียง ${si.skewPs.toFixed(0)}ps — สัญญาณคมชัดไม่เกิด Common-Mode EMI!`;
  } else {
    sim6Insight.innerHTML = `⚠ <strong>Eye Mask Violation!</strong> Z_diff = <strong>${si.zDiff.toFixed(1)} Ω</strong> (Reflection ${(si.gamma * 100).toFixed(1)}%), Skew = ${si.skewPs.toFixed(0)}ps → Common-Mode EMI ${si.commonModePct.toFixed(0)}% — ลองสลับเป็น 4-Layer (0.20mm) หรือกด <strong>Auto-Tune 90Ω</strong>`;
  }
}

$('sim6-2layer').addEventListener('click', () => {
  siSim.state.prepregMm = 1.5;
  syncSim6Sliders();
});
$('sim6-4layer').addEventListener('click', () => {
  siSim.state.prepregMm = 0.2;
  syncSim6Sliders();
});
$('sim6-autotune').addEventListener('click', () => {
  siSim.autoTuneSenior90Ohm();
  syncSim6Sliders();
  showToast('จูน Differential Pair เป็น 90Ω ±2% บน 4-Layer + Meander Length Match เรียบร้อย!');
});
$('sim6-w').addEventListener('input', (e) => {
  siSim.state.widthMm = Number((e.target as HTMLInputElement).value);
  syncSim6Sliders();
});
$('sim6-s').addEventListener('input', (e) => {
  siSim.state.spacingMm = Number((e.target as HTMLInputElement).value);
  syncSim6Sliders();
});
$('sim6-skew').addEventListener('input', (e) => {
  siSim.state.lengthSkewMm = Number((e.target as HTMLInputElement).value);
  syncSim6Sliders();
});

// Interactive Zoom & Pan on tscircuit SVG Stage
let tscZoom = 1.0;
let tscPanX = 0;
let tscPanY = 0;
let tscDragging = false;
let tscDragStart = { x: 0, y: 0 };

function applyTscSvgTransform() {
  const svg = tscSvgHost.querySelector('svg') as SVGElement | null;
  if (svg) {
    svg.style.transform = `translate(${tscPanX}px, ${tscPanY}px) scale(${tscZoom})`;
  }
  $('tsc-zoom-reset').textContent = `${Math.round(tscZoom * 100)}%`;
}

$('tsc-zoom-in').addEventListener('click', () => {
  tscZoom = Math.min(4.5, tscZoom + 0.3);
  applyTscSvgTransform();
});
$('tsc-zoom-out').addEventListener('click', () => {
  tscZoom = Math.max(0.6, tscZoom - 0.3);
  applyTscSvgTransform();
});
$('tsc-zoom-reset').addEventListener('click', () => {
  tscZoom = 1.0;
  tscPanX = 0;
  tscPanY = 0;
  applyTscSvgTransform();
});
tscSvgHost.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.18 : -0.18;
    tscZoom = Math.max(0.6, Math.min(4.5, tscZoom + delta));
    applyTscSvgTransform();
  },
  { passive: false }
);
tscSvgHost.addEventListener('pointerdown', (e) => {
  tscDragging = true;
  tscDragStart = { x: e.clientX - tscPanX, y: e.clientY - tscPanY };
});
window.addEventListener('pointermove', (e) => {
  if (!tscDragging) return;
  tscPanX = e.clientX - tscDragStart.x;
  tscPanY = e.clientY - tscDragStart.y;
  applyTscSvgTransform();
});
window.addEventListener('pointerup', () => {
  tscDragging = false;
});

// 6-Point DRC Interactive Inspector
const drcListEl = $('drc-list');
DRC_CHALLENGES.forEach((d) => {
  const item = document.createElement('div');
  item.className = 'drc-item';
  item.innerHTML = `
    <div class="drc-head">
      <span class="drc-code">${d.code}</span>
      <span class="pin-badge">${d.severity}</span>
    </div>
    <strong style="font-size:12.5px;color:#fff;">${d.titleTh}</strong>
    <p style="font-size:11.5px;color:#cbd5e1;margin-top:3px;">${d.problemTh}</p>
    <div class="drc-fix">✔ วิธีแก้ระดับ Senior: ${d.fixTh}</div>
  `;
  item.addEventListener('click', () => {
    activeTscView = 'net-sim';
    document
      .querySelectorAll<HTMLElement>('#tscircuit-mode-bar [data-tview]')
      .forEach((b) => b.classList.toggle('active', b.dataset.tview === 'net-sim'));
    pcbStudio3D.setMistakesMode(true);
    btnMistakes.classList.add('active');
    btnMistakes.textContent = '✅ แสดงจุดพลาด (คลิกแก้)';
    renderActiveTsCircuitView();
  });
  drcListEl.appendChild(item);
});

$('btn-drc-autofix').addEventListener('click', () => {
  pcbStudio3D.setMistakesMode(false);
  btnMistakes.classList.remove('active');
  btnMistakes.textContent = '⚠ จุดพลาดมือใหม่';
  syncPCBLevelUI(4);
  showToast('แก้ไข DRC ครบทั้ง 6 จุด และคอมไพล์บอร์ด tscircuit 4-Layer Senior เรียบร้อย!');
});

// Open / Close PCB Studio Modal & Circuit JSON / KiCad Downloads
function openPCBLabModal() {
  pcbLabModal.style.display = 'grid';
  renderActiveTsCircuitView();
  routerSandbox.draw();
}

$('btn-pcb-lab').addEventListener('click', openPCBLabModal);
$('btn-open-pcb-studio-side').addEventListener('click', openPCBLabModal);
$('btn-close-pcb-lab').addEventListener('click', () => {
  pcbLabModal.style.display = 'none';
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && pcbLabModal.style.display !== 'none') {
    pcbLabModal.style.display = 'none';
  }
});
pcbLabModal.addEventListener('click', (e) => {
  if (e.target === pcbLabModal) pcbLabModal.style.display = 'none';
});

$('btn-view-in-3d').addEventListener('click', () => {
  pcbLabModal.style.display = 'none';
  setPCBWorkbenchMode(true);
  sliderPcbPeel.value = '75';
  valPcbPeel.textContent = '75%';
  pcbStudio3D.setLayerExplode(0.75);
});

$('btn-download-bom').addEventListener('click', async () => {
  const lv = pcbStudio3D.level as PCBLevelNumber;
  const compiled = await compileTsCircuitLevel(lv);
  const csv = generateJlcpcbBomCsv(compiled);
  triggerTextDownload(`JLCPCB_BOM_MICRO_X110_Lv${lv}.csv`, csv);
  showToast(`ส่งออก JLCPCB BOM (พร้อมรหัส LCSC Part #) ระดับ Lv.${lv} เรียบร้อย!`);
});

$('btn-download-cpl').addEventListener('click', async () => {
  const lv = pcbStudio3D.level as PCBLevelNumber;
  const compiled = await compileTsCircuitLevel(lv);
  const csv = generateJlcpcbCplCsv(compiled);
  triggerTextDownload(`JLCPCB_CPL_PickAndPlace_Lv${lv}.csv`, csv);
  showToast(`ส่งออก JLCPCB Pick & Place CPL (พิกัดจริงจาก tscircuit) ระดับ Lv.${lv} เรียบร้อย!`);
});

$('btn-download-cjson').addEventListener('click', async () => {
  const lv = pcbStudio3D.level as PCBLevelNumber;
  const compiled = await compileTsCircuitLevel(lv);
  const blob = new Blob([JSON.stringify(compiled.circuitJson, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `micro_x110_fc_lv${lv}.circuit.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`ดาวน์โหลด tscircuit "micro_x110_fc_lv${lv}.circuit.json" เรียบร้อย!`);
});

$('btn-download-kicad').addEventListener('click', () => {
  const lv = pcbStudio3D.level;
  const content = generateKiCadPCBContent(lv);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `micro_x110_fc_lv${lv}.kicad_pcb`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`ดาวน์โหลดไฟล์ KiCad "micro_x110_fc_lv${lv}.kicad_pcb" เรียบร้อย!`);
});

syncPCBLevelUI(1);
refreshSim1Insight();
refreshSim2Insight();
refreshSim5Insight();
syncSim6Sliders();

animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
