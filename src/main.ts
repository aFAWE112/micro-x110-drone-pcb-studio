import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CAD_DESIGN_PRESETS,
  DEFAULT_CAD_PARAMS,
  disposeCadSuite,
  generateCustomCadSuite,
  generateDroneCadSuite,
  isDefaultCadParams,
  sanitizeCadParams,
  type CadDesignParams,
  type FrameStyle,
  type GuardArchCount,
  type MotorMountType,
} from './cad/manifoldParts';
import { DroneAssembly } from './models/droneAssembly';
import type { PayloadMode } from './models/payloadsBuilder';
import {
  PARTS_CATALOG,
  FILAMENT_COLORS,
  WIRING_CONNECTIONS,
  SLICER_PROFILE_02MM,
  DRONE_SPECS,
} from './data/partsData';
import {
  FILAMENT_PRESET_LIST,
  getFilamentPreset,
  getMotorPreset,
  getPropPreset,
  MOTOR_PRESET_LIST,
  PROP_PRESET_LIST,
  resolveBatteryPreset,
} from './sim/componentCatalog';
import {
  BATTERY_PRESET_LIST,
  BATTERY_PRESETS,
  createDefaultSimConfig,
  DEFAULT_PID_CONFIG,
  DronePhysicsEngine,
  exportCustomBuildJson,
  formatPidHeaderSnippet,
} from './sim/physicsEngine';
import {
  SCENARIO_CATALOG,
  ScenarioRunner,
} from './sim/scenarios';
import { SimArena } from './sim/simArena';
import { SimInputController } from './sim/simControls';
import {
  SimFpvHudRenderer,
  SimTelemetryOscilloscope,
} from './sim/simTelemetryChart';
import type {
  BatteryPresetId,
  FilamentPresetId,
  MotorPresetId,
  PropPresetId,
  ScenarioId,
  SimCameraMode,
  SimChartMode,
  SimConfig,
  SimPayloadMode,
  SimState,
  SimStickInputs,
} from './sim/types';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

// ---------------------------------------------------------------------------
// 1. Studio WebGL Renderer, Scene, Camera, Lighting & Local Clipping Support
// ---------------------------------------------------------------------------
const canvas = $<HTMLCanvasElement>('viewport');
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
renderer.localClippingEnabled = true;

const localClipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b101b);
scene.fog = new THREE.Fog(0x0b101b, 320, 760);

const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = new RoomEnvironment();
scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
scene.environmentIntensity = 0.72;
roomEnv.dispose();
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.5, 1400);
camera.position.set(194, 136, 206);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.target.set(0, 18, 0);
controls.minDistance = 28;
controls.maxDistance = 540;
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
scene.add(keyLight.target);

const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
rimLight.position.set(-135, 85, -115);
scene.add(rimLight);

const fillLight = new THREE.DirectionalLight(0xfde68a, 0.45);
fillLight.position.set(-80, -40, 95);
scene.add(fillLight);

const hemiLight = new THREE.HemisphereLight(0xcbd5e1, 0x0f172a, 0.45);
scene.add(hemiLight);

// Studio Shadow Floor + Engineering Grid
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
const gridMinorMats = Array.isArray(gridMinor.material) ? gridMinor.material : [gridMinor.material];
for (const gm of gridMinorMats) {
  gm.transparent = true;
  gm.opacity = 0.55;
}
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
// 2. Camera Presets & Smooth Transition
// ---------------------------------------------------------------------------
const CAMERA_PRESETS: Record<string, { pos: [number, number, number]; target: [number, number, number] }> = {
  iso:        { pos: [194, 136, 206], target: [0, 18, 0] },
  exploded:   { pos: [248, 162, 260], target: [0, 58, 0] },
  exploded5:  { pos: [336, 214, 348], target: [0, 86, 0] },
  printbed:   { pos: [0, 445, 295],   target: [0, 0, 6] },
  top:        { pos: [0, 265, 0.01],  target: [0, 16, 0] },
  front:      { pos: [0, 40, -218],   target: [0, 22, 0] },
  side:       { pos: [220, 42, 0],    target: [0, 22, 0] },
  bottom:     { pos: [98, -58, 108],  target: [0, 10, 0] },
  close:      { pos: [54, 56, 54],    target: [8, 22, -8] },
};

let camTransition: {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
} | null = null;

function animateCameraTo(posArr: [number, number, number], targetArr: [number, number, number], duration = 0.65) {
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

function isVisibleInHierarchy(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

// ---------------------------------------------------------------------------
// 3. Boot Manifold CAD Kernel & Wire Interactive Studio UI
// ---------------------------------------------------------------------------
async function initStudio() {
  const suite = await generateDroneCadSuite();
  const stockPrintedMassById: Record<string, number> = {
    frame: suite.metrics.frame.estimatedMassG,
    skidCradle: suite.metrics.skidCradle.estimatedMassG,
    canopy: suite.metrics.canopy.estimatedMassG,
    guards: suite.metrics.guards.estimatedMassG,
    camPod: suite.metrics.camPod.estimatedMassG,
    lidarPod: suite.metrics.lidarPod.estimatedMassG,
    universalDeck: suite.metrics.universalDeck.estimatedMassG,
    omniLidarPod: suite.metrics.omniLidarPod.estimatedMassG,
  };
  let cadParams: CadDesignParams = { ...DEFAULT_CAD_PARAMS };
  const drone = new DroneAssembly(suite);
  scene.add(drone.root);

  // Update Top HUD Manifold Mesh Badge with live verified triangle count
  const totalPlateTris = suite.metrics.plate.triangles;
  $('hud-tris').textContent = `${(totalPlateTris / 1000).toFixed(1)}k Tris • OK`;
  $('cad-loader').classList.add('hidden');

  const simState = { throttle: 0, pitch: 0, roll: 0, yaw: 0, autoHover: false };
  let selectedPartId: string | null = null;
  let isolateMode = false;

  // Section Cut state
  let sectionEnabled = false;
  let sectionAxis: 'x' | 'y' | 'z' = 'x';
  let sectionOffset = 0;

  const elCost = $('hud-cost');
  const elWeight = $('hud-weight');
  const elTwr = $('hud-twr');
  const elBomCostLabel = $('bom-cost-label');
  const elBomCostBar = $('bom-cost-bar');
  const elBomWeightLabel = $('bom-weight-label');
  const elBomWeightBar = $('bom-weight-bar');
  const elPartsList = $('parts-list');
  const elToast = $('toast');
  const elBedToggle = document.getElementById('bed-toggle');

  const pillCost = elCost.closest('.stat-pill');
  const pillWeight = elWeight.closest('.stat-pill');
  const pillTwr = elTwr.closest('.stat-pill');

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function showToast(msg: string) {
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove('show'), 3400);
  }

  function applySectionClipping() {
    if (!sectionEnabled || drone.printBedMode) {
      drone.setLocalClippingPlane(null);
      drone.updateSectionHelper(false, sectionAxis, sectionOffset);
      return;
    }

    if (sectionAxis === 'x') {
      localClipPlane.set(new THREE.Vector3(-1, 0, 0), sectionOffset);
    } else if (sectionAxis === 'y') {
      localClipPlane.set(new THREE.Vector3(0, -1, 0), sectionOffset);
    } else {
      localClipPlane.set(new THREE.Vector3(0, 0, -1), sectionOffset);
    }
    drone.setLocalClippingPlane(localClipPlane);
    drone.updateSectionHelper(true, sectionAxis, sectionOffset);
  }

  function setStatusClass(el: Element | null, state: 'ok' | 'warn' | 'danger') {
    if (!el) return;
    el.classList.toggle('warn', state === 'warn');
    el.classList.toggle('danger', state === 'danger');
  }

  function getPartLiveWeightG(partId: string): number {
    const base = PARTS_CATALOG[partId]?.weightG ?? 0;
    const stockMass = stockPrintedMassById[partId];
    const curMetric = drone.suite.metrics[partId];
    if (stockMass === undefined || !curMetric) return base;
    return Math.max(0.2, Number((base + (curMetric.estimatedMassG - stockMass)).toFixed(1)));
  }

  function updateBOMTotals() {
    let totalCost = 0;
    let totalWeight = 0;

    Object.values(PARTS_CATALOG).forEach((p) => {
      if (p.id === 'guards' && !drone.guardsEnabled) return;
      if (p.id === 'canopy' && !drone.canopyEnabled) return;
      if (p.id === 'vl53l0x' && (!drone.tofEnabled || !cadParams.includeVl53l0xProw)) return;
      if (p.id === 'camPod' && drone.payloadMode !== 'camera') return;
      if (p.id === 'lidarPod' && drone.payloadMode !== 'lidar') return;
      if (p.id === 'universalDeck' && drone.payloadMode !== 'deck') return;
      if (p.id === 'omniLidarPod' && drone.payloadMode !== 'omniLidar') return;
      totalCost += p.priceThb;
      totalWeight += getPartLiveWeightG(p.id);
    });

    const isBrushlessFrame = cadParams.motorMountType === 'brushless';
    const maxThrust = isBrushlessFrame ? 280 : DRONE_SPECS.maxThrustPerMotorG * 4;
    const mtowLimit = isBrushlessFrame ? 140 : DRONE_SPECS.mtowLimitG;
    const mtowWarn = isBrushlessFrame ? 115 : DRONE_SPECS.mtowWarnG;
    const twr = maxThrust / totalWeight;
    const overBudget = totalCost > DRONE_SPECS.budgetTargetThb;
    const weightState: 'ok' | 'warn' | 'danger' =
      totalWeight > mtowLimit
        ? 'danger'
        : totalWeight > mtowWarn
          ? 'warn'
          : 'ok';
    const costState: 'ok' | 'warn' | 'danger' =
      totalCost > 800 ? 'danger' : overBudget ? 'warn' : 'ok';

    elCost.textContent = overBudget ? `฿${totalCost} ⚠` : `฿${totalCost}`;
    elWeight.textContent =
      weightState === 'danger'
        ? `${totalWeight.toFixed(1)} g ⚠`
        : `${totalWeight.toFixed(1)} g`;
    elTwr.textContent = `${twr.toFixed(2)} : 1`;

    setStatusClass(pillCost, costState);
    setStatusClass(pillWeight, weightState);
    setStatusClass(pillTwr, twr < 1.55 ? 'danger' : twr < 1.72 ? 'warn' : 'ok');

    // Cost meter & color feedback
    elBomCostLabel.textContent = `฿${totalCost} / ฿${DRONE_SPECS.budgetTargetThb}`;
    elBomCostLabel.classList.remove('green', 'amber', 'red');
    elBomCostLabel.classList.add(costState === 'danger' ? 'red' : costState === 'warn' ? 'amber' : 'green');
    elBomCostBar.style.width = `${Math.min(100, (totalCost / DRONE_SPECS.budgetTargetThb) * 100)}%`;
    elBomCostBar.classList.remove('green', 'amber', 'red');
    elBomCostBar.classList.add(costState === 'danger' ? 'red' : costState === 'warn' ? 'amber' : 'green');

    // Weight MTOW meter & color feedback
    elBomWeightLabel.textContent = `${totalWeight.toFixed(1)}g / ${mtowLimit}g MTOW`;
    elBomWeightLabel.classList.remove('cyan', 'amber', 'red');
    elBomWeightLabel.classList.add(weightState === 'danger' ? 'red' : weightState === 'warn' ? 'amber' : 'cyan');
    elBomWeightBar.style.width = `${Math.min(100, (totalWeight / mtowLimit) * 100)}%`;
    elBomWeightBar.classList.remove('cyan', 'amber', 'red');
    elBomWeightBar.classList.add(weightState === 'danger' ? 'red' : weightState === 'warn' ? 'amber' : 'cyan');
  }

  const payloadBtns = document.querySelectorAll<HTMLElement>('.payload-btn');
  const valPayloadBadge = $('val-payload-badge');
  const payloadMeta: Record<PayloadMode, { badge: string; toast: string }> = {
    none: { badge: 'มาตรฐาน', toast: 'โหมดลำเปล่ามาตรฐาน (น้ำหนักเบาสุด แรงยกเหลือเฟือ)' },
    camera: { badge: 'Cam +5.2g', toast: 'ติดตั้ง Part 5A: กล้อง Nano FPV / AI Camera 14×14mm ปรับมุมเงย 0–25°' },
    lidar: { badge: 'LiDAR +7.9g', toast: 'ติดตั้ง Part 5B: LiDAR กันชนหน้า (Benewake TF-Luna 35×21mm) + ลำแสงสแกน' },
    deck: { badge: 'Deck +1.0g', toast: 'ติดตั้ง Part 5C: ฐานอเนกประสงค์ M2 Grid 5/10mm + ช่องรัดเคเบิลไทร์ 4 ด้าน' },
    omniLidar: {
      badge: '360° +49.9g ⚠',
      toast: 'ติดตั้ง Part 5D: LDROBOT LD19 360° Omni LiDAR (47g + 2.9g Pod) — ⚠ เกิน MTOW มอเตอร์ 8520 ต้องใช้อัปเกรด 1103 Brushless ใน Simulator!',
    },
  };

  function setPayloadModeUI(mode: PayloadMode, notify = true) {
    if (drone.printBedMode) setPrintBedUI(false);
    if (mode !== 'none' && !drone.canopyEnabled) {
      drone.setCanopyVisible(true);
      $('tog-canopy').classList.add('active');
    }
    payloadBtns.forEach((b) => b.classList.toggle('active', b.dataset.payload === mode));
    drone.setPayloadMode(mode);
    valPayloadBadge.textContent = payloadMeta[mode].badge;
    updateBOMTotals();
    renderPartsList();
    if (notify) showToast(payloadMeta[mode].toast);
  }

  function ensurePartEnabledForInspection(partId: string) {
    if (partId === 'camPod' && drone.payloadMode !== 'camera') {
      setPayloadModeUI('camera', true);
    } else if (partId === 'lidarPod' && drone.payloadMode !== 'lidar') {
      setPayloadModeUI('lidar', true);
    } else if (partId === 'universalDeck' && drone.payloadMode !== 'deck') {
      setPayloadModeUI('deck', true);
    } else if (partId === 'omniLidarPod' && drone.payloadMode !== 'omniLidar') {
      setPayloadModeUI('omniLidar', true);
    } else if (partId === 'vl53l0x' && !drone.tofEnabled) {
      drone.setTofVisible(true);
      $('tog-tof').classList.add('active');
      updateBOMTotals();
      showToast('เปิดแสดงเซนเซอร์เลเซอร์ VL53L0X บนหัวจมูก MainFrame แล้ว');
    } else if (partId === 'canopy' && !drone.canopyEnabled) {
      drone.setCanopyVisible(true);
      $('tog-canopy').classList.add('active');
      updateBOMTotals();
    } else if (partId === 'guards' && !drone.guardsEnabled) {
      drone.setGuardsVisible(true);
      $('tog-guards').classList.add('active');
      updateBOMTotals();
    }
  }

  function renderPartsList() {
    elPartsList.innerHTML = '';
    Object.values(PARTS_CATALOG).forEach((part) => {
      const isOff =
        (part.id === 'guards' && !drone.guardsEnabled) ||
        (part.id === 'canopy' && !drone.canopyEnabled) ||
        (part.id === 'vl53l0x' && !drone.tofEnabled) ||
        (part.id === 'camPod' && drone.payloadMode !== 'camera') ||
        (part.id === 'lidarPod' && drone.payloadMode !== 'lidar') ||
        (part.id === 'universalDeck' && drone.payloadMode !== 'deck') ||
        (part.id === 'omniLidarPod' && drone.payloadMode !== 'omniLidar');
      const btn = document.createElement('button');
      btn.className = `part-row${selectedPartId === part.id ? ' active' : ''}${isOff ? ' disabled' : ''}`;
      btn.dataset.partId = part.id;
      const liveW = getPartLiveWeightG(part.id);
      btn.innerHTML = `
        <div>
          <div class="part-row-name">${part.nameTh}</div>
          <div class="part-row-sub">${part.name}</div>
        </div>
        <div class="part-row-right">
          <div class="part-price">฿${part.priceThb}</div>
          <div class="part-weight">${liveW.toFixed(1)}g</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        if (drone.printBedMode) setPrintBedUI(false);
        ensurePartEnabledForInspection(part.id);
        selectPart(part.id, true);
      });
      elPartsList.appendChild(btn);
    });
  }

  function selectPart(partId: string | null, focusCamera = false) {
    selectedPartId = selectedPartId === partId && !focusCamera ? null : partId;
    if (!selectedPartId) isolateMode = false;
    drone.setSelection(selectedPartId, isolateMode);
    renderPartsList();

    const detailCat = $('detail-cat');
    const detailName = $('detail-name');
    const detailMetrics = $('detail-metrics');
    const detailBody = $('detail-body');
    const btnIsolate = $('btn-isolate');

    if (!selectedPartId) {
      detailCat.textContent = 'CAD INSPECTOR';
      detailName.textContent = 'คลิกชิ้นส่วนบนโมเดล 3D';
      detailMetrics.style.display = 'none';
      btnIsolate.style.display = 'none';
      btnIsolate.classList.remove('active');
      detailBody.innerHTML = `<p class="hint-text">คลิกที่ส่วนใดก็ได้ของโดรน หรือเลือกรายการด้านบนเพื่อดูสเปกความละเอียดระดับ CAD, ขาต่อวงจร (Pinout) และดาวน์โหลดไฟล์ .STL แยกชิ้นครับ</p>`;
      return;
    }

    const p = PARTS_CATALOG[selectedPartId];
    detailCat.textContent = p.category;
    detailName.textContent = p.nameTh;
    detailMetrics.style.display = 'flex';
    btnIsolate.style.display = 'inline-block';
    btnIsolate.classList.toggle('active', isolateMode);

    $('detail-price').textContent = `ราคา ~฿${p.priceThb}`;
    $('detail-weight').textContent = `น้ำหนัก ${getPartLiveWeightG(p.id).toFixed(1)}g`;
    $('detail-qty').textContent = p.qty;

    const liveMetric = drone.suite.metrics[p.id];
    const cadBadgeText = liveMetric
      ? `Watertight • ${liveMetric.triangles.toLocaleString()} Tris • ${liveMetric.estimatedMassG.toFixed(2)}g PLA • 0 Open Edges`
      : p.cadBadge;
    const cadVerifyHtml = cadBadgeText
      ? `<div class="cad-verify-pill">✓ ${cadBadgeText}</div>`
      : '';
    const singleStlBtnHtml = p.stlFile
      ? `<button id="btn-dl-single-part" class="btn btn-secondary detail-dl-btn">ดาวน์โหลด .STL เฉพาะชิ้นนี้ (Z=0 Support OFF)</button>`
      : '';

    detailBody.innerHTML = `
      ${cadVerifyHtml}
      <div class="detail-kv"><strong>สเปกวิศวกรรม:</strong>${p.spec}</div>
      <div class="detail-kv"><strong>การต่อสาย / การยึดประกอบ:</strong>${p.pinout}</div>
      <div class="detail-kv"><strong>เทคนิคพิมพ์ 3D หัวฉีด 0.2mm:</strong>${p.tips}</div>
      ${singleStlBtnHtml}
    `;

    const singleBtn = document.getElementById('btn-dl-single-part');
    if (singleBtn) {
      singleBtn.addEventListener('click', () => {
        const fname = drone.exportSTL(p.id);
        showToast(`ดาวน์โหลด ${fname} เรียบร้อย (Manifold Watertight • Z=0)`);
      });
    }

    if (focusCamera && p.cameraPos && p.cameraTarget) {
      animateCameraTo(p.cameraPos, p.cameraTarget, 0.7);
    }
  }

  $('btn-isolate').addEventListener('click', (e) => {
    isolateMode = !isolateMode;
    (e.currentTarget as HTMLElement).classList.toggle('active', isolateMode);
    drone.setSelection(selectedPartId, isolateMode);
  });

  // Print Bed Preview Toggle + 7-Part Core vs 10-Part Full .3MF Switch
  const btnPrintBed = $('btn-print-bed');
  const camBtns = document.querySelectorAll<HTMLElement>('.cam-btn');
  const bedBtns = document.querySelectorAll<HTMLElement>('.bed-btn');

  function setPrintBedUI(enabled: boolean) {
    drone.setPrintBedMode(enabled);
    studioFloorGroup.visible = !enabled;
    btnPrintBed.classList.toggle('active', enabled);
    if (elBedToggle) elBedToggle.style.display = enabled ? 'inline-flex' : 'none';
    applySectionClipping();
    if (enabled) {
      if (simState.autoHover) toggleAutoHover(false);
      camBtns.forEach((b) => b.classList.remove('active'));
      animateCameraTo(CAMERA_PRESETS.printbed.pos, CAMERA_PRESETS.printbed.target, 0.75);
      const m = drone.suite.metrics;
      const bb11 = drone.suite.printSolids.fullPlate11.boundingBox();
      const s11x = Math.round(bb11.max[0] - bb11.min[0]);
      const s11y = Math.round(bb11.max[1] - bb11.min[1]);
      showToast(
        drone.printBedShowPayloads
          ? `โหมดฐานพิมพ์ 3D: ครบ 11 ชิ้น .3MF (${s11x}×${s11y}mm • ${(m.plate.estimatedMassG + m.payloadKit.estimatedMassG).toFixed(1)}g Support: OFF!)`
          : `โหมดฐานพิมพ์ 3D: แผ่นหลัก 7 ชิ้น (${Math.round(m.plate.bboxMm.sizeX)}×${Math.round(m.plate.bboxMm.sizeY)}mm • ${m.plate.estimatedMassG.toFixed(1)}g Support: OFF!)`
      );
    } else {
      camBtns.forEach((b) => b.classList.toggle('active', b.dataset.cam === 'iso'));
      animateCameraTo(CAMERA_PRESETS.iso.pos, CAMERA_PRESETS.iso.target, 0.65);
    }
  }

  btnPrintBed.addEventListener('click', () => {
    if (simModeActive) {
      setSimulatorMode(false);
      setPrintBedUI(true);
      return;
    }
    setPrintBedUI(!drone.printBedMode);
  });
  bedBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const showAll10 = btn.dataset.bed === 'full';
      bedBtns.forEach((b) => b.classList.toggle('active', b === btn));
      drone.setPrintBedShowPayloads(showAll10);
      const m = drone.suite.metrics;
      const bb11 = drone.suite.printSolids.fullPlate11.boundingBox();
      const s11x = Math.round(bb11.max[0] - bb11.min[0]);
      const s11y = Math.round(bb11.max[1] - bb11.min[1]);
      showToast(
        showAll10
          ? `แสดงครบ 11 ชิ้น (.3MF Kit: 7 ชิ้นหลัก + 5A/5B/5C/5D • ${(m.plate.estimatedMassG + m.payloadKit.estimatedMassG).toFixed(1)}g • ${s11x}×${s11y}mm)`
          : `แสดงแผ่นหลัก 7 ชิ้น (.STL Core Plate • ${m.plate.estimatedMassG.toFixed(1)}g • ${Math.round(m.plate.bboxMm.sizeX)}×${Math.round(m.plate.bboxMm.sizeY)}mm)`
      );
    });
  });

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
    const expPreset = drone.payloadMode !== 'none' ? CAMERA_PRESETS.exploded5 : CAMERA_PRESETS.exploded;
    animateCameraTo(expPreset.pos, expPreset.target, 0.75);
  });

  // Display Toggles
  $('tog-canopy').addEventListener('click', (e) => {
    const next = !drone.canopyEnabled;
    drone.setCanopyVisible(next);
    (e.currentTarget as HTMLElement).classList.toggle('active', next);
    updateBOMTotals();
    renderPartsList();
  });

  $('tog-guards').addEventListener('click', (e) => {
    const next = !drone.guardsEnabled;
    drone.setGuardsVisible(next);
    (e.currentTarget as HTMLElement).classList.toggle('active', next);
    updateBOMTotals();
    renderPartsList();
    updateCadStatusPill(false);
  });

  $('tog-leds').addEventListener('click', (e) => {
    const next = !drone.ledsEnabled;
    drone.setLedsEnabled(next);
    (e.currentTarget as HTMLElement).classList.toggle('active', next);
  });

  $('tog-tof').addEventListener('click', (e) => {
    const next = !drone.tofEnabled;
    drone.setTofVisible(next);
    (e.currentTarget as HTMLElement).classList.toggle('active', next);
    updateBOMTotals();
    renderPartsList();
    if (next) showToast('แสดงโมดูลเลเซอร์ VL53L0X บนหัวจมูก MainFrame (ชี้ลงผ่านช่อง Ø 5.2mm)');
  });

  payloadBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.payload as PayloadMode;
      setPayloadModeUI(mode, true);
    });
  });

  $('tog-edges').addEventListener('click', (e) => {
    const next = !drone.cadEdgesEnabled;
    drone.setCadEdgesVisible(next);
    (e.currentTarget as HTMLElement).classList.toggle('active', next);
    if (next) showToast('เปิดเส้นขอบวิศวกรรม CAD (30° Feature Crease Edges)');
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

  // Live CAD Cross-Section Inspection Controls (Local Clipping Plane — never clips floor/overlays/helper!)
  const btnSection = $('btn-section');
  const secControls = $('section-controls');
  const sliderSection = $<HTMLInputElement>('slider-section');
  const valSection = $('val-section');
  const secAxisBtns = document.querySelectorAll<HTMLElement>('.sec-axis');

  function syncSectionSliderRange() {
    const L = drone.cadLayout;
    if (sectionAxis === 'y') {
      sliderSection.min = '0';
      sliderSection.max = String(Math.ceil(L.part5D.topZ + 6));
      sliderSection.step = '0.5';
      sectionOffset = Math.min(Number(sliderSection.max), Math.max(12, Math.round(L.canopyBaseZ + 4)));
    } else {
      const span = Math.ceil(L.armHalfSpanMm + L.guardOuterR + 8);
      sliderSection.min = String(-span);
      sliderSection.max = String(span);
      sliderSection.step = '0.5';
      sectionOffset = 0.0;
    }
    sliderSection.value = String(sectionOffset);
    valSection.textContent = `${sectionOffset.toFixed(1)} mm`;
    applySectionClipping();
  }

  btnSection.addEventListener('click', () => {
    sectionEnabled = !sectionEnabled;
    btnSection.classList.toggle('active', sectionEnabled);
    btnSection.textContent = sectionEnabled ? 'ปิดผ่าตัดขวาง' : 'เปิดผ่าตัดขวาง';
    secControls.style.display = sectionEnabled ? 'flex' : 'none';
    if (sectionEnabled && drone.printBedMode) setPrintBedUI(false);
    applySectionClipping();
    if (sectionEnabled) {
      showToast('โหมดผ่าดูหน้าตัด CAD — เลื่อนสไลเดอร์เพื่อตรวจเช็กความหนาผนัง หลุมน็อต M2 และร่องสายไฟ!');
    }
  });

  secAxisBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      secAxisBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      sectionAxis = btn.dataset.axis as 'x' | 'y' | 'z';
      syncSectionSliderRange();
    });
  });

  sliderSection.addEventListener('input', (e) => {
    sectionOffset = Number((e.target as HTMLInputElement).value);
    valSection.textContent = `${sectionOffset.toFixed(1)} mm`;
    applySectionClipping();
  });

  // Hyper PLA Swatches
  const swatchWrap = $('filament-swatches');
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
      simState.throttle = 0.53;
      sliderThrottle.value = '53';
      valThrottle.textContent = '53%';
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
        if (elBedToggle) elBedToggle.style.display = 'none';
        applySectionClipping();
      }
      camBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const preset = CAMERA_PRESETS[btn.dataset.cam || 'iso'];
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

  // 5-Tab Engineering Guide Modal
  const guideModal = $('schematic-modal');
  const tbody = $('pinout-tbody');
  WIRING_CONNECTIONS.forEach((row) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="sig-dot" style="background:${row.color}"></span>${row.signal}</td>
      <td><span class="pin-badge">${row.espPin}</span></td>
      <td>${row.target}</td>
    `;
    tbody.appendChild(tr);
  });

  const slicerTbody = $('slicer-tbody');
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
      const targetTab = btn.dataset.tab;
      if (targetTab) $(targetTab).classList.add('active');
    });
  });

  $('btn-schematic').addEventListener('click', () => (guideModal.style.display = 'grid'));
  $('btn-close-modal').addEventListener('click', () => (guideModal.style.display = 'none'));
  guideModal.addEventListener('click', (e) => {
    if (e.target === guideModal) guideModal.style.display = 'none';
  });

  // Multi-STL & .3MF Support-Free Export Modal
  const stlModal = $('stl-modal');
  function refreshStlModalMetrics() {
    const m = drone.suite.metrics;
    const p = drone.cadParams;
    const isCustom = !isDefaultCadParams(p);
    const bb11 = drone.suite.printSolids.fullPlate11.boundingBox();
    const span11X = Math.round(bb11.max[0] - bb11.min[0]);
    const span11Y = Math.round(bb11.max[1] - bb11.min[1]);
    const total11Mass = (m.plate.estimatedMassG + m.payloadKit.estimatedMassG).toFixed(1);
    const total11Tris = m.plate.triangles + m.payloadKit.triangles;

    const banner = $('stl-custom-banner');
    if (isCustom) {
      banner.style.display = 'block';
      const mountLabel =
        p.motorMountType === 'brushless'
          ? `Brushless 4×M2 (BCD ${p.brushlessBcdMm}mm)`
          : `Coreless Ø${p.motorBoreDiaMm.toFixed(1)}mm`;
      banner.textContent = `📐 โหมดโครงสร้าง Custom: ฐานล้อ ${Math.round(p.wheelbaseMm)}mm • ${mountLabel} • ใบ ${Math.round(p.propDiameterMm)}mm • รังแบต ${p.batteryBayWidthMm.toFixed(0)}×${p.batteryBayLengthMm.toFixed(0)}mm • ชื่อไฟล์จะต่อท้าย _Custom_${Math.round(p.wheelbaseMm)}mm อัตโนมัติ`;
    } else {
      banner.style.display = 'none';
    }

    $('stl-meta-3mf').textContent = `Lossless Manifold 3MF • 11 ชิ้น • ${total11Tris.toLocaleString()} Tris • ~${total11Mass}g • ${span11X}×${span11Y}mm (Support OFF)`;
    $('stl-meta-plate').textContent = `Binary STL • ${m.plate.triangles.toLocaleString()} Tris • ${m.plate.estimatedMassG.toFixed(1)}g Hyper PLA • ${Math.round(m.plate.bboxMm.sizeX)}×${Math.round(m.plate.bboxMm.sizeY)}mm`;
    $('stl-meta-frame').textContent = `${p.motorMountType === 'brushless' ? `Brushless BCD ${p.brushlessBcdMm}mm` : `Coreless Ø${p.motorBoreDiaMm.toFixed(1)}mm`} • ${m.frame.estimatedMassG.toFixed(1)}g • ${m.frame.triangles.toLocaleString()} Tris`;
    $('stl-meta-skidCradle').textContent = `รังแบต ${p.batteryBayWidthMm.toFixed(0)}×${p.batteryBayLengthMm.toFixed(0)}mm • ${m.skidCradle.estimatedMassG.toFixed(1)}g • ${m.skidCradle.triangles.toLocaleString()} Tris`;
    $('stl-meta-canopy').textContent = `สูงภายใน ${p.canopyClearanceMm.toFixed(0)}mm • ${m.canopy.estimatedMassG.toFixed(1)}g • ${m.canopy.triangles.toLocaleString()} Tris`;
    $('stl-meta-guards').textContent = `ใบ ${Math.round(p.propDiameterMm)}mm • ${p.guardArchCount} ซุ้ม • ${m.guards.estimatedMassG.toFixed(1)}g • ${m.guards.triangles.toLocaleString()} Tris`;
    $('stl-meta-payloadKit').textContent = `รวม 5A/5B/5C/5D • ${m.payloadKit.estimatedMassG.toFixed(1)}g • ${m.payloadKit.triangles.toLocaleString()} Tris • Support OFF`;
    $('stl-meta-camPod').textContent = `${p.camWidthMm.toFixed(0)}mm Cam • ${m.camPod.estimatedMassG.toFixed(1)}g • ${m.camPod.triangles.toLocaleString()} Tris`;
    $('stl-meta-lidarPod').textContent = `TF-Luna 35×21mm • ${m.lidarPod.estimatedMassG.toFixed(1)}g • ${m.lidarPod.triangles.toLocaleString()} Tris`;
    $('stl-meta-universalDeck').textContent = `${p.universalDeckSizeMm.toFixed(0)}mm Deck • ${m.universalDeck.estimatedMassG.toFixed(1)}g • ${m.universalDeck.triangles.toLocaleString()} Tris`;
    $('stl-meta-omniLidarPod').textContent = `Span ${p.omniLidarSpanMm.toFixed(0)}mm • ${m.omniLidarPod.estimatedMassG.toFixed(1)}g • ${m.omniLidarPod.triangles.toLocaleString()} Tris`;
  }
  refreshStlModalMetrics();

  $('btn-export-stl').addEventListener('click', () => {
    refreshStlModalMetrics();
    stlModal.style.display = 'grid';
  });
  $('btn-close-stl').addEventListener('click', () => (stlModal.style.display = 'none'));
  stlModal.addEventListener('click', (e) => {
    if (e.target === stlModal) stlModal.style.display = 'none';
  });

  document.querySelectorAll<HTMLElement>('[data-stl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.stl || 'plate';
      const filename = drone.exportSTL(mode);
      stlModal.style.display = 'none';
      showToast(`ดาวน์โหลด ${filename} สำเร็จ! (Manifold Watertight • Z=0 Support: OFF)`);
    });
  });

  // ---------------------------------------------------------------------------
  // 3B. Full Parametric Manifold 3D CAD Structure Customizer Controller (Parts 1–5)
  // ---------------------------------------------------------------------------
  const cadLeftTabBtns = document.querySelectorAll<HTMLElement>('#cad-left-tabs .cad-left-tab');
  const cadLeftPanes = document.querySelectorAll<HTMLElement>('#panel-left .cad-left-pane');
  const elCadStatus = $('cad-custom-status');
  const elCadBadge = $('cad-custom-badge');
  const cadPresetBtns = document.querySelectorAll<HTMLElement>('#cad-preset-grid .cad-preset-btn');

  function setCadLeftTab(tabId: string) {
    cadLeftTabBtns.forEach((b) => b.classList.toggle('active', b.dataset.cadTab === tabId));
    cadLeftPanes.forEach((p) => p.classList.toggle('active', p.id === tabId));
    if ($('panel-left').classList.contains('collapsed')) {
      $('panel-left').classList.remove('collapsed');
      $('toggle-left').textContent = '◀';
    }
  }

  cadLeftTabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tabId = btn.dataset.cadTab;
      if (tabId) setCadLeftTab(tabId);
    });
  });

  $('btn-open-cad-custom').addEventListener('click', () => {
    setCadLeftTab('tab-cad-custom');
    showToast('📐 เข้าสู่โหมดปรับแต่งโครงสร้าง Manifold CAD 3D — ปรับได้ทุกชิ้นส่วนและ Export .STL/.3MF จริง!');
  });

  // Parametric CAD Slider & Toggle References
  const slCadWheelbase = $<HTMLInputElement>('cad-wheelbase');
  const slCadArmW = $<HTMLInputElement>('cad-arm-width');
  const slCadPlateT = $<HTMLInputElement>('cad-plate-t');
  const slCadStandoff = $<HTMLInputElement>('cad-standoff');
  const slCadFillet = $<HTMLInputElement>('cad-fillet');
  const slCadMotorBore = $<HTMLInputElement>('cad-motor-bore');
  const slCadPodWall = $<HTMLInputElement>('cad-pod-wall');
  const slCadPodH = $<HTMLInputElement>('cad-pod-h');
  const slCadSkidH = $<HTMLInputElement>('cad-skid-h');
  const slCadBatW = $<HTMLInputElement>('cad-bat-w');
  const slCadBatL = $<HTMLInputElement>('cad-bat-l');
  const slCadCanopyH = $<HTMLInputElement>('cad-canopy-h');
  const slCadPropDia = $<HTMLInputElement>('cad-prop-dia');
  const slCadGuardClr = $<HTMLInputElement>('cad-guard-clr');
  const slCadGuardH = $<HTMLInputElement>('cad-guard-h');
  const slCadGuardWall = $<HTMLInputElement>('cad-guard-wall');
  const slCadCamW = $<HTMLInputElement>('cad-cam-w');
  const slCadCamTilt = $<HTMLInputElement>('cad-cam-tilt');
  const slCadDeckW = $<HTMLInputElement>('cad-deck-w');
  const slCadOmniSpan = $<HTMLInputElement>('cad-omni-span');
  const slCadOmniLift = $<HTMLInputElement>('cad-omni-lift');

  const btnCadProw = $('cad-tog-prow');
  const boxCadCoreless = $('cad-coreless-box');
  const boxCadBrushless = $('cad-brushless-box');
  const frameStyleBtns = document.querySelectorAll<HTMLElement>('#cad-frame-style [data-frame-style]');
  const motorTypeBtns = document.querySelectorAll<HTMLElement>('#cad-motor-type [data-motor-type]');
  const blBcdBtns = document.querySelectorAll<HTMLElement>('#cad-bl-bcd [data-bl-bcd]');
  const boreChipBtns = document.querySelectorAll<HTMLElement>('#cad-coreless-box [data-bore]');
  const archBtns = document.querySelectorAll<HTMLElement>('#cad-guard-arches [data-arches]');
  const camWChipBtns = document.querySelectorAll<HTMLElement>('#tab-cad-custom [data-camw]');

  function syncCadCustomizerUi(p: CadDesignParams) {
    slCadWheelbase.value = String(p.wheelbaseMm);
    $('cad-val-wheelbase').textContent = `${p.wheelbaseMm.toFixed(1)} mm`;
    slCadArmW.value = String(p.armWidthMm);
    $('cad-val-arm-width').textContent = `${p.armWidthMm.toFixed(1)}mm`;
    slCadPlateT.value = String(p.plateThicknessMm);
    $('cad-val-plate-t').textContent = `${p.plateThicknessMm.toFixed(1)}mm`;
    slCadStandoff.value = String(p.standoffGapMm);
    $('cad-val-standoff').textContent = `${p.standoffGapMm.toFixed(1)}mm`;
    slCadFillet.value = String(p.armFilletMm);
    $('cad-val-fillet').textContent = `${p.armFilletMm.toFixed(1)}mm`;

    frameStyleBtns.forEach((b) => b.classList.toggle('active', b.dataset.frameStyle === p.frameStyle));
    btnCadProw.classList.toggle('active', p.includeVl53l0xProw);
    motorTypeBtns.forEach((b) => b.classList.toggle('active', b.dataset.motorType === p.motorMountType));
    boxCadCoreless.style.display = p.motorMountType === 'coreless' ? 'flex' : 'none';
    boxCadBrushless.style.display = p.motorMountType === 'brushless' ? 'flex' : 'none';

    slCadMotorBore.value = String(p.motorBoreDiaMm);
    $('cad-val-motor-bore').textContent = `${p.motorBoreDiaMm.toFixed(2)} mm`;
    boreChipBtns.forEach((b) => b.classList.toggle('active', Math.abs(Number(b.dataset.bore) - p.motorBoreDiaMm) < 0.06));
    slCadPodWall.value = String(p.motorPodWallMm);
    $('cad-val-pod-wall').textContent = `${p.motorPodWallMm.toFixed(2)}mm`;
    slCadPodH.value = String(p.motorPodHeightMm);
    $('cad-val-pod-h').textContent = `${p.motorPodHeightMm.toFixed(1)}mm`;
    blBcdBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.blBcd) === p.brushlessBcdMm));

    slCadSkidH.value = String(p.skidHeightMm);
    $('cad-val-skid-h').textContent = `${p.skidHeightMm.toFixed(1)} mm`;
    slCadBatW.value = String(p.batteryBayWidthMm);
    $('cad-val-bat-w').textContent = `${p.batteryBayWidthMm.toFixed(1)}mm`;
    slCadBatL.value = String(p.batteryBayLengthMm);
    $('cad-val-bat-l').textContent = `${p.batteryBayLengthMm.toFixed(1)}mm`;

    slCadCanopyH.value = String(p.canopyClearanceMm);
    $('cad-val-canopy-h').textContent = `${p.canopyClearanceMm.toFixed(1)} mm`;

    slCadPropDia.value = String(p.propDiameterMm);
    $('cad-val-prop-dia').textContent = `${p.propDiameterMm.toFixed(1)} mm`;
    slCadGuardClr.value = String(p.guardClearanceMm);
    $('cad-val-guard-clr').textContent = `${p.guardClearanceMm.toFixed(1)}mm`;
    slCadGuardH.value = String(p.guardHeightMm);
    $('cad-val-guard-h').textContent = `${p.guardHeightMm.toFixed(1)}mm`;
    slCadGuardWall.value = String(p.guardWallMm);
    $('cad-val-guard-wall').textContent = `${p.guardWallMm.toFixed(2)} mm`;
    archBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.arches) === p.guardArchCount));

    slCadCamW.value = String(p.camWidthMm);
    $('cad-val-cam-w').textContent = `${p.camWidthMm.toFixed(1)}mm`;
    camWChipBtns.forEach((b) => b.classList.toggle('active', Math.abs(Number(b.dataset.camw) - p.camWidthMm) < 0.06));
    slCadCamTilt.value = String(p.camTiltDeg);
    $('cad-val-cam-tilt').textContent = `${Math.round(p.camTiltDeg)}°`;
    slCadDeckW.value = String(p.universalDeckSizeMm);
    $('cad-val-deck-w').textContent = `${p.universalDeckSizeMm.toFixed(1)} mm`;
    slCadOmniSpan.value = String(p.omniLidarSpanMm);
    $('cad-val-omni-span').textContent = `${p.omniLidarSpanMm.toFixed(1)}mm`;
    slCadOmniLift.value = String(p.omniPedestalLiftMm);
    $('cad-val-omni-lift').textContent = `${p.omniPedestalLiftMm.toFixed(1)}mm`;

    // Highlight matching preset button (or 'Custom')
    let matchedPresetId: string | null = null;
    for (const preset of CAD_DESIGN_PRESETS) {
      const same = (Object.keys(DEFAULT_CAD_PARAMS) as (keyof CadDesignParams)[]).every((k) => {
        const a = p[k];
        const b = preset.params[k];
        return typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-3 : a === b;
      });
      if (same) {
        matchedPresetId = preset.id;
        break;
      }
    }
    cadPresetBtns.forEach((b) => b.classList.toggle('active', b.dataset.cadPreset === matchedPresetId));
    const matchedPreset = CAD_DESIGN_PRESETS.find((pr) => pr.id === matchedPresetId);
    elCadBadge.textContent = matchedPreset ? matchedPreset.labelTh : `Custom ${Math.round(p.wheelbaseMm)}mm`;
  }

  function updateCadStatusPill(rebuilding = false, elapsedMs?: number) {
    elCadStatus.classList.remove('ok', 'warn', 'danger', 'rebuilding');
    if (rebuilding) {
      elCadStatus.classList.add('rebuilding');
      elCadStatus.textContent = '⏳ กำลังคำนวณ Boolean Manifold 3D...';
      return;
    }
    const L = drone.cadLayout;
    const m = drone.suite.metrics;
    const plaMass = m.plate.estimatedMassG.toFixed(1);
    const msTag = typeof elapsedMs === 'number' ? ` (${elapsedMs}ms)` : '';

    if (L.propTipGapMm < 0) {
      elCadStatus.classList.add('danger');
      elCadStatus.textContent = `⛔ ใบพัดซ้อนกัน ${L.propTipGapMm.toFixed(1)}mm! ขยาย Wheelbase หรือลด Prop Ø • ${plaMass}g PLA`;
    } else if (drone.guardsEnabled && L.guardOverlapMm < 0) {
      elCadStatus.classList.add('warn');
      elCadStatus.textContent = `⚠ ขอบการ์ดใบพัดชนกัน (${L.guardOverlapMm.toFixed(1)}mm) — ขยาย Wheelbase หรือปิดการ์ด • ${plaMass}g`;
    } else if (L.propTipGapMm < 4.0) {
      elCadStatus.classList.add('warn');
      elCadStatus.textContent = `⚠ ระยะปลายใบแคบ +${L.propTipGapMm.toFixed(1)}mm • 0 Open Edges • ${plaMass}g PLA${msTag}`;
    } else {
      elCadStatus.classList.add('ok');
      elCadStatus.textContent = `✓ Manifold 0 Open Edges • ${plaMass}g PLA • Gap +${L.propTipGapMm.toFixed(1)}mm${msTag}`;
    }
  }

  let cadRebuildTimer: ReturnType<typeof setTimeout> | undefined;
  let cadRebuildGen = 0;

  async function executeCadRebuild(targetParams: CadDesignParams, gen: number, toastMsg?: string) {
    const t0 = performance.now();
    try {
      const nextSuite = isDefaultCadParams(targetParams)
        ? await generateDroneCadSuite()
        : await generateCustomCadSuite(targetParams);
      if (gen !== cadRebuildGen) {
        disposeCadSuite(nextSuite);
        return;
      }
      const elapsedMs = Math.round(performance.now() - t0);
      drone.rebuildFromCadSuite(nextSuite);

      const plateTris = nextSuite.metrics.plate.triangles;
      const customTag = isDefaultCadParams(targetParams) ? 'OK' : 'Custom OK';
      $('hud-tris').textContent = `${(plateTris / 1000).toFixed(1)}k Tris • ${customTag}`;

      updateBOMTotals();
      renderPartsList();
      if (selectedPartId) {
        // Refresh detail inspector metrics without toggling off selection
        const curSel = selectedPartId;
        selectedPartId = null;
        selectPart(curSel, false);
      }
      refreshStlModalMetrics();
      if (sectionEnabled) syncSectionSliderRange();
      updateCadStatusPill(false, elapsedMs);
      if (toastMsg) showToast(toastMsg);
    } catch (err) {
      console.error('Parametric CAD rebuild failed:', err);
      elCadStatus.classList.remove('ok', 'rebuilding');
      elCadStatus.classList.add('danger');
      elCadStatus.textContent = '❌ เกิดข้อผิดพลาดในการสร้าง Manifold 3D — ลองปรับค่าใหม่หรือกดคืนค่า';
    }
  }

  function scheduleCadRebuild(patch: Partial<CadDesignParams>, immediate = false, toastMsg?: string) {
    cadParams = sanitizeCadParams({ ...cadParams, ...patch });
    syncCadCustomizerUi(cadParams);
    updateCadStatusPill(true);
    clearTimeout(cadRebuildTimer);
    const myGen = ++cadRebuildGen;
    if (immediate) {
      void executeCadRebuild({ ...cadParams }, myGen, toastMsg);
    } else {
      cadRebuildTimer = setTimeout(() => {
        void executeCadRebuild({ ...cadParams }, myGen, toastMsg);
      }, 170);
    }
  }

  // Bind all 4 CAD Structural Presets
  cadPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const presetId = btn.dataset.cadPreset;
      const spec = CAD_DESIGN_PRESETS.find((pr) => pr.id === presetId);
      if (!spec) return;
      if (spec.recommendedPayload && spec.recommendedPayload !== drone.payloadMode) {
        setPayloadModeUI(spec.recommendedPayload, false);
      }
      scheduleCadRebuild(spec.params, true, `📐 โหลดโครงสร้าง "${spec.labelTh}" เรียบร้อย (${spec.badge})`);
    });
  });

  // Bind all numerical sliders
  const bindCadSlider = (el: HTMLInputElement, key: keyof CadDesignParams, autoPayload?: PayloadMode) => {
    el.addEventListener('input', () => {
      if (autoPayload && drone.payloadMode !== autoPayload) {
        setPayloadModeUI(autoPayload, false);
      }
      const val = Number(el.value);
      if (key === 'camTiltDeg') {
        // Live instant preview rotation + lightweight param update
        cadParams = sanitizeCadParams({ ...cadParams, camTiltDeg: val });
        syncCadCustomizerUi(cadParams);
        drone.camUnit.rotation.x = THREE.MathUtils.degToRad(val);
        return;
      }
      scheduleCadRebuild({ [key]: val } as Partial<CadDesignParams>, false);
    });
  };

  bindCadSlider(slCadWheelbase, 'wheelbaseMm');
  bindCadSlider(slCadArmW, 'armWidthMm');
  bindCadSlider(slCadPlateT, 'plateThicknessMm');
  bindCadSlider(slCadStandoff, 'standoffGapMm');
  bindCadSlider(slCadFillet, 'armFilletMm');
  bindCadSlider(slCadMotorBore, 'motorBoreDiaMm');
  bindCadSlider(slCadPodWall, 'motorPodWallMm');
  bindCadSlider(slCadPodH, 'motorPodHeightMm');
  bindCadSlider(slCadSkidH, 'skidHeightMm');
  bindCadSlider(slCadBatW, 'batteryBayWidthMm');
  bindCadSlider(slCadBatL, 'batteryBayLengthMm');
  bindCadSlider(slCadCanopyH, 'canopyClearanceMm');
  bindCadSlider(slCadPropDia, 'propDiameterMm');
  bindCadSlider(slCadGuardClr, 'guardClearanceMm');
  bindCadSlider(slCadGuardH, 'guardHeightMm');
  bindCadSlider(slCadGuardWall, 'guardWallMm');
  bindCadSlider(slCadCamW, 'camWidthMm', 'camera');
  bindCadSlider(slCadCamTilt, 'camTiltDeg', 'camera');
  bindCadSlider(slCadDeckW, 'universalDeckSizeMm', 'deck');
  bindCadSlider(slCadOmniSpan, 'omniLidarSpanMm', 'omniLidar');
  bindCadSlider(slCadOmniLift, 'omniPedestalLiftMm', 'omniLidar');

  frameStyleBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const style = btn.dataset.frameStyle as FrameStyle;
      scheduleCadRebuild({ frameStyle: style }, true);
    });
  });

  btnCadProw.addEventListener('click', () => {
    scheduleCadRebuild({ includeVl53l0xProw: !cadParams.includeVl53l0xProw }, true);
  });

  motorTypeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mType = btn.dataset.motorType as MotorMountType;
      scheduleCadRebuild(
        { motorMountType: mType },
        true,
        mType === 'brushless'
          ? '⚡ เปลี่ยนฐานมอเตอร์เป็น Brushless 4×M2 + การ์ดยึดน็อตบนฐานเรียบร้อย!'
          : '🔧 เปลี่ยนฐานมอเตอร์เป็น Coreless เบ้าบีบ Split-Clamp เรียบร้อย!'
      );
    });
  });

  blBcdBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      scheduleCadRebuild({ brushlessBcdMm: Number(btn.dataset.blBcd) }, true);
    });
  });

  boreChipBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      scheduleCadRebuild({ motorBoreDiaMm: Number(btn.dataset.bore) }, true);
    });
  });

  archBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const cnt = Number(btn.dataset.arches) as GuardArchCount;
      scheduleCadRebuild({ guardArchCount: cnt }, true);
    });
  });

  camWChipBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (drone.payloadMode !== 'camera') setPayloadModeUI('camera', false);
      scheduleCadRebuild({ camWidthMm: Number(btn.dataset.camw) }, true);
    });
  });

  $('cad-btn-copy-json').addEventListener('click', () => {
    const json = JSON.stringify(cadParams, null, 2);
    void copyTextToClipboard(json, '📋 คัดลอกค่าพารามิเตอร์ CAD 3D (JSON) ลงคลิปบอร์ดเรียบร้อย!');
  });

  $('cad-btn-import-json').addEventListener('click', () => {
    const raw = window.prompt('วางข้อมูล JSON โครงสร้าง CAD ที่ต้องการนำเข้า:');
    if (!raw || !raw.trim()) return;
    try {
      const parsed = JSON.parse(raw) as Partial<CadDesignParams>;
      scheduleCadRebuild(parsed, true, '📥 นำเข้าโครงสร้าง CAD 3D จาก JSON สำเร็จ!');
    } catch {
      showToast('❌ รูปแบบ JSON ไม่ถูกต้อง — กรุณาตรวจสอบอีกครั้ง');
    }
  });

  $('cad-btn-reset').addEventListener('click', () => {
    if (drone.payloadMode !== 'none') setPayloadModeUI('none', false);
    scheduleCadRebuild({ ...DEFAULT_CAD_PARAMS }, true, '↺ คืนค่าโครงสร้างโรงงาน MICRO-X110 (110mm • 8520 • 18.3g PLA)');
  });

  $('cad-btn-export-custom').addEventListener('click', () => {
    refreshStlModalMetrics();
    stlModal.style.display = 'grid';
  });

  syncCadCustomizerUi(cadParams);
  updateCadStatusPill(false);

  // ---------------------------------------------------------------------------
  // 4. 3D SITL Flight & Experiment Simulator Integration
  // ---------------------------------------------------------------------------
  const physicsEngine = new DronePhysicsEngine();
  const scenarioRunner = new ScenarioRunner();
  const simArena = new SimArena();
  scene.add(simArena.group);

  const simOscilloscope = new SimTelemetryOscilloscope(
    $<HTMLCanvasElement>('sim-chart-canvas'),
    'attitude'
  );
  const simFpvHud = new SimFpvHudRenderer($<HTMLCanvasElement>('sim-fpv-hud'));
  simFpvHud.setVisible(false);

  let simModeActive = false;
  let simPaused = false;
  let simFocusMode = false;
  let simSticksHidden = false;
  let simCamMode: SimCameraMode = 'chase';
  let osdManualChase = false;
  let osdFpvHidden = false;
  let manualStepPulseSec = 0;
  let scopeSampleAccum = 0;
  let domReadoutAccum = 0;

  let savedCadState = {
    payloadMode: 'none' as PayloadMode,
    tofEnabled: false,
    guardsEnabled: true,
    canopyEnabled: true,
    ledsEnabled: true,
    dimsVisible: false,
    arrowsVisible: false,
    wiringHighlight: false,
  };

  // Simulator DOM References
  const btnSimMode = $('btn-sim-mode');
  const btnCadPartsLab = $('btn-cad-parts-lab');
  const elSimPanelLeft = $('sim-panel-left');
  const elSimPanelRight = $('sim-panel-right');
  const elSimFlightDeck = $('sim-flight-deck');
  const elCameraDock = document.querySelector<HTMLElement>('.camera-dock')!;

  const simWbTabBtns = document.querySelectorAll<HTMLElement>('#sim-wb-tabs .sim-wb-tab');
  const simWbPanes = document.querySelectorAll<HTMLElement>('#sim-panel-left .sim-wb-pane');

  const simScenBtns = document.querySelectorAll<HTMLElement>('.sim-scen-btn');
  const chkSimPreserveHw = $<HTMLInputElement>('sim-chk-preserve-hw');
  const elSimScenBadge = $('sim-scenario-badge');
  const elSimScenDesc = $('sim-scenario-desc');
  const elSimScenPhase = $('sim-scenario-phase');
  const btnSimRestartScen = $('sim-btn-restart-scen');
  const btnSimSwapBat = $('sim-btn-swap-bat');

  // Parts Lab Workbench DOM References
  const selSimMotor = $<HTMLSelectElement>('sim-motor-select');
  const elSimMotorDesc = $('sim-motor-desc');
  const sliderSimThrustTrim = $<HTMLInputElement>('sim-thrust-trim');
  const elSimValThrustTrim = $('sim-val-thrust-trim');
  const selSimProp = $<HTMLSelectElement>('sim-prop-select');
  const elSimPropClearance = $('sim-prop-clearance');

  const sliderSimWheelbase = $<HTMLInputElement>('sim-wheelbase');
  const elSimValWheelbase = $('sim-val-wheelbase');
  const selSimFilament = $<HTMLSelectElement>('sim-filament-select');
  const elSimFilamentDesc = $('sim-filament-desc');
  const btnSimGuards = $('sim-tog-guards');

  const selSimBattery = $<HTMLSelectElement>('sim-battery');
  const elSimBatteryDesc = $('sim-battery-desc');
  const elSimCustomBatBox = $('sim-custom-bat-box');
  const sliderSimCustomMah = $<HTMLInputElement>('sim-custom-mah');
  const elSimValCustomMah = $('sim-val-custom-mah');
  const sliderSimCustomCRate = $<HTMLInputElement>('sim-custom-crate');
  const elSimValCustomCRate = $('sim-val-custom-crate');
  const btnSimChemLipo = $('sim-chem-lipo');
  const btnSimChemLihv = $('sim-chem-lihv');

  const selSimPayload = $<HTMLSelectElement>('sim-payload-select');
  const sliderSimCamTilt = $<HTMLInputElement>('sim-cam-tilt');
  const elSimValCamTilt = $('sim-val-cam-tilt');
  const sliderSimPayload = $<HTMLInputElement>('sim-extra-payload');
  const elSimValPayload = $('sim-val-payload');

  const elSimMassSummary = $('sim-mass-summary');
  const elSimSumThrust = $('sim-sum-thrust');
  const elSimSumHover = $('sim-sum-hover');
  const elSimSumFlight = $('sim-sum-flight');
  const elSimSumCost = $('sim-sum-cost');
  const btnSimExportBuild = $('sim-btn-export-build');
  const btnSimResetBuild = $('sim-btn-reset-build');

  // Tab 3: FC Sensors & PID Tuner References
  const btnSimTof = $('sim-tog-tof');
  const btnSimTfLuna = $('sim-tog-tfluna');
  const btnSimOmniLidar = $('sim-tog-omni');
  const btnSimAirmode = $('sim-tog-airmode');
  const btnSimVbatComp = $('sim-tog-vbatcomp');
  const sliderSimAltTarget = $<HTMLInputElement>('sim-alt-target');
  const elSimValAltTarget = $('sim-val-alt-target');
  const sliderSimBrakeDist = $<HTMLInputElement>('sim-brake-dist');
  const elSimValBrakeDist = $('sim-val-brake-dist');
  const sliderSimOmniDist = $<HTMLInputElement>('sim-omni-dist');
  const elSimValOmniDist = $('sim-val-omni-dist');

  const sliderSimKp = $<HTMLInputElement>('sim-pid-kp');
  const elSimValKp = $('sim-val-kp');
  const sliderSimKi = $<HTMLInputElement>('sim-pid-ki');
  const elSimValKi = $('sim-val-ki');
  const sliderSimKd = $<HTMLInputElement>('sim-pid-kd');
  const elSimValKd = $('sim-val-kd');
  const sliderSimYawKp = $<HTMLInputElement>('sim-pid-yaw-kp');
  const elSimValYawKp = $('sim-val-yaw-kp');
  const btnSimStep10 = $('sim-btn-step10');
  const btnSimPidReset = $('sim-btn-pid-reset');
  const btnSimCopyPid = $('sim-btn-copy-pid');

  const sliderSimWind = $<HTMLInputElement>('sim-wind-speed');
  const elSimValWind = $('sim-val-wind');
  const sliderSimGust = $<HTMLInputElement>('sim-wind-gust');
  const elSimValGust = $('sim-val-gust');
  const sliderSimM1 = $<HTMLInputElement>('sim-m1-health');
  const elSimValM1 = $('sim-val-m1');
  const btnSimPoke = $('sim-btn-poke');
  const btnSimImuFault = $('sim-tog-imufault');

  const elSimStatusBadge = $('sim-status-badge');
  const btnSimArm = $('sim-btn-arm');
  const btnSimReset = $('sim-btn-reset');
  const btnSimPause = $('sim-btn-pause');

  const elSimCardVbat = $('sim-card-vbat');
  const elSimReadVbat = $('sim-read-vbat');
  const elSimReadVbatSub = $('sim-read-vbat-sub');
  const elSimReadAgl = $('sim-read-agl');
  const elSimReadAglSub = $('sim-read-agl-sub');
  const elSimReadSpeed = $('sim-read-speed');
  const elSimReadSpeedSub = $('sim-read-speed-sub');
  const elSimReadRpy = $('sim-read-rpy');
  const elSimReadYawSub = $('sim-read-yaw-sub');
  const elSimReadEndurance = $('sim-read-endurance');
  const simMotorBarEls = [$('sim-bar-m1'), $('sim-bar-m2'), $('sim-bar-m3'), $('sim-bar-m4')];
  const simMotorTxtEls = [$('sim-txt-m1'), $('sim-txt-m2'), $('sim-txt-m3'), $('sim-txt-m4')];

  const simChartTabBtns = document.querySelectorAll<HTMLElement>('.sim-chart-tab');
  const elSimStepSummary = $('sim-step-summary');
  const btnSimVectors = $('sim-tog-vectors');
  const btnSimOsd = $('sim-tog-osd');

  const btnSimCutThr = $('sim-btn-cut-thr');
  const elSimDeckModePill = $('sim-deck-mode-pill');
  const btnSimResumeAuto = $('sim-btn-resume-auto');
  const btnSimToggleSticks = $('sim-btn-toggle-sticks');
  const btnSimFocus = $('sim-btn-focus');
  const simCamBtns = document.querySelectorAll<HTMLElement>('.sim-cam-btn');
  const elSimGamepadHint = $('sim-gamepad-hint');

  // Populate Parts Lab <select> dropdowns directly from Wave 1 component catalogs
  function populateSelectOptions(
    selectEl: HTMLSelectElement,
    items: ReadonlyArray<{ id: string; labelTh: string }>
  ) {
    selectEl.innerHTML = '';
    for (const item of items) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.labelTh;
      selectEl.appendChild(opt);
    }
  }
  populateSelectOptions(selSimMotor, MOTOR_PRESET_LIST);
  populateSelectOptions(selSimProp, PROP_PRESET_LIST);
  populateSelectOptions(selSimFilament, FILAMENT_PRESET_LIST);
  populateSelectOptions(selSimBattery, BATTERY_PRESET_LIST);

  // Populate scenario button titles from SCENARIO_CATALOG so UI stays 1:1 with contract
  SCENARIO_CATALOG.forEach((spec, idx) => {
    const btn = document.querySelector<HTMLElement>(`.sim-scen-btn[data-scenario="${spec.id}"]`);
    if (btn) {
      const titleSpan = btn.querySelector('.scen-title');
      if (titleSpan) {
        titleSpan.textContent = spec.titleTh.replace(/^\d+\.\s*/, '');
      }
      const idxSpan = btn.querySelector('.scen-idx');
      if (idxSpan) {
        idxSpan.textContent = String(idx + 1);
      }
    }
  });

  function setSimLeftTab(tabId: string) {
    simWbTabBtns.forEach((b) => b.classList.toggle('active', b.dataset.simTab === tabId));
    simWbPanes.forEach((p) => p.classList.toggle('active', p.id === tabId));
    if (elSimPanelLeft.classList.contains('collapsed')) {
      elSimPanelLeft.classList.remove('collapsed');
      $('toggle-sim-left').textContent = '◀';
      syncFocusButtonState();
    }
  }

  simWbTabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tabId = btn.dataset.simTab;
      if (tabId) setSimLeftTab(tabId);
    });
  });

  async function copyTextToClipboard(text: string, toastMsg: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(toastMsg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(toastMsg);
    }
  }

  const FAILSAFE_LABELS_TH: Record<string, string> = {
    imu_fault: 'สาย I2C IMU หลุด (imu_fault)',
    inverted: 'ลำพลิกคว่ำ (inverted)',
    crash_tilt: 'เอียงเกิน 48° (crash_tilt)',
    low_battery_cutoff: 'ไฟตกวิกฤต <3.15V (low_battery_cutoff)',
    wall_impact: 'ชนสิ่งกีดขวางแรง (wall_impact)',
    hard_landing: 'กระแทกพื้นรุนแรง (hard_landing)',
    prop_overlap: 'ใบพัดชนการ์ด/ซ้อนกัน! ปรับขนาดใบพัดหรือฐานล้อในแท็บแต่งชิ้นส่วน',
  };

  const ARM_REJECT_LABELS_TH: Record<string, string> = {
    throttle_high: 'ลดคันเร่งลงสุด (0% / ปุ่ม X) ก่อนกด ARM!',
    low_battery: 'แบตเตอรี่ต่ำกว่า 3.45V — ห้ามขึ้นบิน!',
    tilt_or_inverted: 'ลำเอียงเกิน 20° — กดรีเซ็ต (R) ตั้งลำใหม่',
    imu_fault: 'เซนเซอร์ IMU ขัดข้อง — ปิดปุ่มจำลองสายหลุดก่อน',
    prop_overlap: 'ใบพัดชนการ์ด/ซ้อนกัน! ปรับขนาดใบพัดหรือฐานล้อในแท็บแต่งชิ้นส่วน',
  };

  function syncDroneVisualsWithSim(cfg = physicsEngine.getConfig()) {
    if (!simModeActive) return;
    drone.setCanopyVisible(true);
    drone.setGuardsVisible(cfg.hasPropGuards);
    drone.setTofVisible(cfg.enableVl53l0x);
    if (cfg.payloadMode !== 'none') {
      drone.setPayloadMode(cfg.payloadMode);
    } else if (cfg.enableOmniLidar) {
      drone.setPayloadMode('omniLidar');
    } else if (cfg.enableTfLuna) {
      drone.setPayloadMode('lidar');
    } else if (simCamMode === 'fpv') {
      drone.setPayloadMode('camera');
    } else {
      drone.setPayloadMode('none');
    }
    drone.applyComponentCustomization(cfg);
  }

  function updateSimTopHud(cfg = physicsEngine.getConfig()) {
    if (!simModeActive) return;
    const summary = physicsEngine.computeBuildSummary();
    const totalWeight = summary.totalMassGrams;
    const twr = summary.twrMax;
    const simCost = summary.estCostThb;
    const prop = getPropPreset(cfg.propId);
    const bat = resolveBatteryPreset(cfg.batteryId, BATTERY_PRESETS, cfg.customBattery);

    const overBudget = simCost > DRONE_SPECS.budgetTargetThb;
    const weightState: 'ok' | 'warn' | 'danger' =
      totalWeight > DRONE_SPECS.mtowLimitG
        ? 'danger'
        : totalWeight > DRONE_SPECS.mtowWarnG
          ? 'warn'
          : 'ok';
    const costState: 'ok' | 'warn' | 'danger' =
      simCost > 900 ? 'danger' : overBudget ? 'warn' : 'ok';

    elCost.textContent = overBudget ? `฿${simCost} ⚠` : `฿${simCost}`;
    elWeight.textContent =
      weightState === 'danger' ? `${totalWeight.toFixed(1)} g ⚠` : `${totalWeight.toFixed(1)} g`;
    elTwr.textContent = `${twr.toFixed(2)} : 1`;

    setStatusClass(pillCost, costState);
    setStatusClass(pillWeight, weightState);
    setStatusClass(pillTwr, twr < 1.55 ? 'danger' : twr < 1.72 ? 'warn' : 'ok');

    // Sync Parts Lab Live Build Summary Card
    elSimMassSummary.classList.remove('warn', 'danger');
    if (totalWeight > DRONE_SPECS.mtowLimitG) {
      elSimMassSummary.classList.add('danger');
      elSimMassSummary.textContent = `⚠ เกิน MTOW! ${totalWeight.toFixed(1)}g / 80g • TWR ${twr.toFixed(2)}:1`;
    } else if (totalWeight > DRONE_SPECS.mtowWarnG) {
      elSimMassSummary.classList.add('warn');
      elSimMassSummary.textContent = `น้ำหนักรวม ${totalWeight.toFixed(1)}g / 80g MTOW • TWR ${twr.toFixed(2)}:1`;
    } else {
      elSimMassSummary.textContent = `น้ำหนักรวม ${totalWeight.toFixed(1)}g / 80g MTOW • TWR ${twr.toFixed(2)}:1`;
    }

    elSimSumThrust.textContent = `${summary.maxThrustGrams.toFixed(1)} g (${twr.toFixed(2)}:1)`;
    elSimSumHover.textContent = `${Math.round(summary.hoverThrottlePct)}% คันเร่ง`;
    elSimSumFlight.textContent = bat.isBenchSupply
      ? '∞ (DC Bench)'
      : `~${summary.estHoverFlightMin.toFixed(1)} นาที`;
    elSimSumCost.textContent = `฿${simCost}`;

    // Sync Live Prop Clearance Badge
    elSimPropClearance.classList.remove('ok', 'warn', 'danger');
    if (summary.guardInterference) {
      elSimPropClearance.classList.add('danger');
      elSimPropClearance.textContent = `⛔ ใบ ${prop.diameterMm}mm ชนการ์ดใบพัด! ปิดการ์ดหรือลดขนาดใบ`;
    } else if (summary.propOverlap) {
      elSimPropClearance.classList.add('danger');
      elSimPropClearance.textContent = `⛔ ใบพัดซ้อนกัน (${summary.propTipGapMm.toFixed(1)}mm)! ขยายฐานล้อหรือลดขนาดใบ`;
    } else if (summary.propTipGapMm < 4) {
      elSimPropClearance.classList.add('warn');
      elSimPropClearance.textContent = `⚠ ระยะห่างปลายใบแคบ +${summary.propTipGapMm.toFixed(1)} mm`;
    } else {
      elSimPropClearance.classList.add('ok');
      elSimPropClearance.textContent = `✓ ระยะห่างปลายใบ +${summary.propTipGapMm.toFixed(1)} mm • ปลอดภัย`;
    }
  }

  function syncOsdToggleBtn() {
    const active = simCamMode === 'fpv' ? !osdFpvHidden : osdManualChase;
    btnSimOsd.classList.toggle('active', active);
  }

  function setSimCameraMode(mode: SimCameraMode, notify = false) {
    simCamMode = mode;
    simCamBtns.forEach((b) => b.classList.toggle('active', b.dataset.simCam === mode));
    syncDroneVisualsWithSim();
    syncOsdToggleBtn();
    updateSimTopHud();
    if (simModeActive) {
      controls.enabled = mode === 'orbit';
    }
    if (notify) {
      const names: Record<SimCameraMode, string> = {
        chase: 'มุมกล้อง Chase (ไล่ตามหลังโดรน)',
        fpv: 'มุมกล้อง FPV 72° + Fighter OSD บนจมูกโดรน',
        tripod: 'มุมกล้อง Tripod (ยืนมองจากขอบสนาม)',
        orbit: 'มุมกล้อง Orbit (ลากเมาส์หมุน/ซูมรอบโดรนอิสระ)',
      };
      showToast(names[mode]);
    }
  }

  function setSimChartMode(mode: SimChartMode) {
    simOscilloscope.setMode(mode);
    simChartTabBtns.forEach((b) => b.classList.toggle('active', b.dataset.chart === mode));
  }

  function setSimPaused(paused: boolean) {
    simPaused = paused;
    btnSimPause.classList.toggle('active', paused);
    btnSimPause.textContent = paused ? '▶ เล่นต่อ (P)' : '⏸ พัก (P)';
  }

  function syncSimUiFromConfig(cfg = physicsEngine.getConfig()) {
    // Parts Lab controls
    selSimMotor.value = cfg.motorId;
    const motor = getMotorPreset(cfg.motorId);
    const escTxt = motor.isBrushless ? ` + ESC ${motor.escDeltaGrams.toFixed(1)}g` : '';
    elSimMotorDesc.textContent = `${motor.massGramsEach.toFixed(1)}g/ตัว${escTxt} • แรงยก ${motor.maxThrustGramsAt4v2}g • ${motor.maxAmpsEach}A • Spool ${Math.round(motor.spoolTauSec * 1000)}ms`;

    const trimPct = Math.round((cfg.thrustTrimScale ?? 1.0) * 100);
    sliderSimThrustTrim.value = String(trimPct);
    elSimValThrustTrim.textContent = `${trimPct}%`;

    selSimProp.value = cfg.propId;

    const wbMm = Math.round(cfg.wheelbaseMm || 110);
    sliderSimWheelbase.value = String(wbMm);
    elSimValWheelbase.textContent = `${wbMm} mm`;

    selSimFilament.value = cfg.filamentId;
    const filament = getFilamentPreset(cfg.filamentId);
    elSimFilamentDesc.textContent = `${filament.labelEn} • ${filament.densityGcm3.toFixed(2)} g/cm³ • น้ำหนักโครง ${Math.round(filament.massScale * 100)}%`;

    btnSimGuards.classList.toggle('active', cfg.hasPropGuards);

    const customBatOpt = selSimBattery.querySelector<HTMLOptionElement>('option[value="custom_pack"]');
    if (customBatOpt) {
      customBatOpt.textContent = resolveBatteryPreset(
        'custom_pack',
        BATTERY_PRESETS,
        cfg.customBattery
      ).labelTh;
    }

    selSimBattery.value = cfg.batteryId;
    const batSpec = resolveBatteryPreset(cfg.batteryId, BATTERY_PRESETS, cfg.customBattery);
    elSimBatteryDesc.textContent = batSpec.descTh;
    elSimCustomBatBox.style.display = cfg.batteryId === 'custom_pack' ? 'flex' : 'none';

    sliderSimCustomMah.value = String(Math.round(cfg.customBattery.capacityMah));
    elSimValCustomMah.textContent = `${Math.round(cfg.customBattery.capacityMah)} mAh`;
    sliderSimCustomCRate.value = String(Math.round(cfg.customBattery.cRating));
    elSimValCustomCRate.textContent = `${Math.round(cfg.customBattery.cRating)} C`;
    const isLiHvCustom = cfg.customBattery.fullVolts >= 4.3;
    btnSimChemLipo.classList.toggle('active', !isLiHvCustom);
    btnSimChemLihv.classList.toggle('active', isLiHvCustom);

    const effPayload: SimPayloadMode =
      cfg.payloadMode !== 'none'
        ? cfg.payloadMode
        : cfg.enableOmniLidar
          ? 'omniLidar'
          : cfg.enableTfLuna
            ? 'lidar'
            : 'none';
    selSimPayload.value = effPayload;

    const camTilt = Math.round(cfg.fpvCameraTiltDeg ?? 12);
    sliderSimCamTilt.value = String(camTilt);
    elSimValCamTilt.textContent = `${camTilt}°`;

    sliderSimPayload.value = String(cfg.extraPayloadGrams);
    elSimValPayload.textContent = `+${cfg.extraPayloadGrams.toFixed(1)} g`;

    // Tab 3: Sensors & PID
    btnSimTof.classList.toggle('active', cfg.enableVl53l0x);
    btnSimTfLuna.classList.toggle('active', cfg.enableTfLuna);
    btnSimOmniLidar.classList.toggle('active', cfg.enableOmniLidar);
    btnSimAirmode.classList.toggle('active', cfg.enableAirmode);
    btnSimVbatComp.classList.toggle('active', cfg.enableVbatComp);

    const altCm = Math.round(cfg.altTargetMm / 10);
    sliderSimAltTarget.value = String(altCm);
    elSimValAltTarget.textContent = `${altCm} cm`;

    const brakeCm = Math.round(cfg.obstacleBrakeCm || 65);
    sliderSimBrakeDist.value = String(brakeCm);
    elSimValBrakeDist.textContent = `${brakeCm} cm`;

    const omniCm = Math.round(cfg.omniBrakeCm || 85);
    sliderSimOmniDist.value = String(omniCm);
    elSimValOmniDist.textContent = `${omniCm} cm`;

    sliderSimKp.value = String(cfg.pid.rollPitch.kp);
    elSimValKp.textContent = cfg.pid.rollPitch.kp.toFixed(2);
    sliderSimKi.value = String(cfg.pid.rollPitch.ki);
    elSimValKi.textContent = cfg.pid.rollPitch.ki.toFixed(2);
    sliderSimKd.value = String(cfg.pid.rollPitch.kd);
    elSimValKd.textContent = cfg.pid.rollPitch.kd.toFixed(2);
    sliderSimYawKp.value = String(cfg.pid.yaw.kp);
    elSimValYawKp.textContent = cfg.pid.yaw.kp.toFixed(2);

    // Tab 1: Wind & Faults
    const windSpeedMS = Math.hypot(cfg.windWorldMmS[0], cfg.windWorldMmS[2]) / 1000;
    sliderSimWind.value = windSpeedMS.toFixed(1);
    elSimValWind.textContent = `${windSpeedMS.toFixed(1)} m/s`;

    const gustPct = Math.round(cfg.windGustLevel * 100);
    sliderSimGust.value = String(gustPct);
    elSimValGust.textContent = `${gustPct}%`;

    const m1Pct = Math.round(cfg.motorHealth[0] * 100);
    sliderSimM1.value = String(m1Pct);
    elSimValM1.textContent = `${m1Pct}%`;

    btnSimImuFault.classList.toggle('active', cfg.imuFaultInjected);

    syncDroneVisualsWithSim(cfg);
    updateSimTopHud(cfg);
  }

  function updateSimDomReadouts(st: SimState, cfg: SimConfig) {
    // 1. Arm / Disarm / Failsafe Badge & Primary Button
    btnSimArm.classList.toggle('armed', st.isArmed);
    btnSimArm.textContent = st.isArmed ? 'DISARM (Space)' : 'ARM MOTORS';

    elSimStatusBadge.classList.remove('armed', 'disarmed', 'failsafe');
    if (st.isArmed) {
      elSimStatusBadge.classList.add('armed');
      elSimStatusBadge.textContent = st.lowBatWarn
        ? `ARMED • ⚠ เตือนแบตอ่อน (${st.vbatLoadedVolts.toFixed(2)}V)`
        : 'ARMED • มอเตอร์ทำงาน (250Hz SITL)';
    } else if (st.failsafeReason) {
      elSimStatusBadge.classList.add('failsafe');
      const reasonTh = FAILSAFE_LABELS_TH[st.failsafeReason] || st.failsafeReason;
      elSimStatusBadge.textContent = `FAILSAFE: ${reasonTh}`;
    } else if (st.lastArmRejectReason) {
      elSimStatusBadge.classList.add('failsafe');
      const rejTh = ARM_REJECT_LABELS_TH[st.lastArmRejectReason] || st.lastArmRejectReason;
      elSimStatusBadge.textContent = `ปฏิเสธ Arm: ${rejTh}`;
    } else {
      elSimStatusBadge.classList.add('disarmed');
      elSimStatusBadge.textContent = 'DISARMED • ตัดมอเตอร์ปลอดภัย';
    }

    // 2. Scenario Phase & Autopilot Deck Pill
    elSimScenPhase.textContent = scenarioRunner.getPhaseLabelTh();
    const autoActive = scenarioRunner.isAutopilotActive();
    elSimDeckModePill.classList.toggle('autopilot', autoActive);
    elSimDeckModePill.textContent = autoActive
      ? '🤖 AUTOPILOT (ขยับสติ๊กเพื่อบังคับเอง)'
      : 'MANUAL MODE-2';
    btnSimResumeAuto.style.display = scenarioRunner.hasYieldedToManual() ? 'inline-block' : 'none';

    // 3. Battery Readout Card
    elSimReadVbat.textContent = `${st.vbatLoadedVolts.toFixed(2)} V`;
    elSimReadVbat.classList.remove('green', 'amber', 'red');
    elSimCardVbat.classList.remove('warn', 'danger');
    if (st.vbatLoadedVolts < 3.15) {
      elSimReadVbat.classList.add('red');
      elSimCardVbat.classList.add('danger');
    } else if (st.lowBatWarn || st.vbatLoadedVolts < 3.45) {
      elSimReadVbat.classList.add('amber');
      elSimCardVbat.classList.add('warn');
    } else {
      elSimReadVbat.classList.add('green');
    }
    elSimReadVbatSub.textContent = `${st.currentAmps.toFixed(2)} A • SoC ${Math.round(st.socPct)}%`;

    // 4. Altitude AGL + VL53L0X / TF-Luna Readout
    const aglCm = st.altitudeAglMm * 0.1;
    elSimReadAgl.textContent = `${aglCm.toFixed(1)} cm`;
    const tofTxt = cfg.enableVl53l0x
      ? st.vl53l0xValid && st.vl53l0xRangeMm !== null
        ? `ToF ${Math.round(st.vl53l0xRangeMm * 0.1)}`
        : 'ToF --'
      : 'ToF ปิด';
    const lidarTxt = cfg.enableOmniLidar
      ? st.omniMinDistCm !== null
        ? st.omniBraking
          ? `⚠360° ${Math.round(st.omniMinDistCm)}cm`
          : `360° ${Math.round(st.omniMinDistCm)}cm`
        : '360° โล่ง'
      : cfg.enableTfLuna
        ? st.tfLunaDistCm !== null
          ? st.tfLunaBraking
            ? `⚠เบรก ${Math.round(st.tfLunaDistCm)}cm`
            : `LiDAR ${Math.round(st.tfLunaDistCm)}cm`
          : 'LiDAR โล่ง'
        : 'LiDAR ปิด';
    elSimReadAglSub.textContent = `${tofTxt} • ${lidarTxt}`;

    // 5. Speed & TWR
    const speedMS =
      Math.hypot(st.velocityMmS[0], st.velocityMmS[1], st.velocityMmS[2]) * 0.001;
    elSimReadSpeed.textContent = `${speedMS.toFixed(2)} m/s`;
    elSimReadSpeedSub.textContent = `TWR ${st.twrMax.toFixed(2)}:1 • ${st.totalMassGrams.toFixed(1)}g`;

    // 6. Roll / Pitch / Yaw & Endurance Strip
    const fmtDeg = (d: number) => `${d >= 0 ? '+' : ''}${d.toFixed(1)}°`;
    elSimReadRpy.textContent = `${fmtDeg(st.rollDeg)} / ${fmtDeg(st.pitchDeg)}`;
    const yawInt = Math.round(st.yawDeg);
    elSimReadYawSub.textContent = `Yaw ${yawInt >= 0 ? '+' : ''}${yawInt}° • ${st.loopHz}Hz`;

    const motor = getMotorPreset(cfg.motorId);
    const prop = getPropPreset(cfg.propId);
    const bat = resolveBatteryPreset(cfg.batteryId, BATTERY_PRESETS, cfg.customBattery);
    const motorShort = motor.id.split('_')[0];
    const flightTxt = bat.isBenchSupply ? '∞ (DC)' : `~${st.estHoverFlightMin.toFixed(1)} นาที`;
    elSimReadEndurance.textContent = `Hover ${Math.round(st.hoverThrottlePct)}% • บิน ${flightTxt} • ${motorShort} + ${prop.diameterMm}×${prop.blades}B`;

    // 7. 4 Live Motor Output + Thrust (g) Bars
    for (let i = 0; i < 4; i++) {
      const pct = Math.round(st.motorOutputs[i] * 100);
      const thrustG = st.motorThrustGrams[i];
      simMotorBarEls[i].style.width = `${pct}%`;
      simMotorTxtEls[i].textContent = `${pct}% • ${thrustG.toFixed(1)}g`;
    }

    // 8. Step Response / Radar Summary under Oscilloscope
    if (st.stepMetrics.active) {
      const riseTxt =
        st.stepMetrics.riseTimeMs !== null ? `${Math.round(st.stepMetrics.riseTimeMs)}ms` : '…';
      const setTxt =
        st.stepMetrics.settlingTimeMs !== null
          ? `${Math.round(st.stepMetrics.settlingTimeMs)}ms`
          : 'ยังไม่นิ่ง';
      elSimStepSummary.textContent = `Step ${st.stepMetrics.targetDeg >= 0 ? '+' : ''}${st.stepMetrics.targetDeg.toFixed(0)}° → Overshoot ${st.stepMetrics.overshootPct.toFixed(1)}% • Rise ${riseTxt} • Settle ${setTxt}`;
    } else if (simOscilloscope.getMode() === 'radar') {
      elSimStepSummary.textContent = cfg.enableOmniLidar
        ? `เรดาร์ LD19 360° (10Hz • 36 ลำแสง • 3.5ม.) • วงปะโล่กันชน ${Math.round(cfg.omniBrakeCm || 85)} cm`
        : 'เปิด "LD19 LiDAR รอบทิศทาง 360°" ในแท็บจูน PID หรือเลือกการทดลองที่ 7 เพื่อสแกนเรดาร์ 360°';
    } else {
      elSimStepSummary.textContent =
        'กราฟ 8 วินาที (30Hz) • กด ⚡ ยิง Step +10° เพื่อวัด Overshoot & Settling Time';
    }

    // 9. Gamepad / Keyboard Hint
    if (simControls.gamepadName) {
      elSimGamepadHint.textContent = `🎮 จอยเชื่อมต่อ: ${simControls.gamepadName} (Mode-2 • A=Arm, B=รีเซ็ต, Y=กล้อง • H เต็มจอ)`;
    } else {
      elSimGamepadHint.textContent =
        'W/S คันเร่ง • X ตัด 0% • A/D หมุน • ลูกศร เอียง • Space Arm • R รีเซ็ต • C กล้อง • H เต็มจอ 3D';
    }
  }

  function applySimScenario(id: ScenarioId, notify = true, allowPreserveHw = true) {
    setSimPaused(false);
    manualStepPulseSec = 0;
    simControls.resetSticks();

    const preserveHardware = allowPreserveHw && chkSimPreserveHw.checked;
    const spec = scenarioRunner.loadScenario(id, physicsEngine, { preserveHardware });
    const useOpenField =
      id !== 'vl53l0x_terrain' &&
      id !== 'tfluna_wall_brake' &&
      id !== 'omni_360_avoidance';
    if (useOpenField) {
      simArena.setOpenFieldLayout(true);
    } else {
      simArena.setCloseWallMode(spec.closeWallMode);
    }
    simArena.clearTrail();
    simOscilloscope.clear();
    scopeSampleAccum = 0;

    setSimChartMode(spec.recommendedChart);
    setSimCameraMode(spec.recommendedCamera, false);

    const st = physicsEngine.getState();
    const cfg = physicsEngine.getConfig();
    simArena.resetCameraRig(st);

    simScenBtns.forEach((b) => b.classList.toggle('active', b.dataset.scenario === id));
    elSimScenBadge.textContent = spec.badgeTh;
    elSimScenDesc.textContent = `${spec.descTh} — ${spec.learningGoalTh}`;
    btnSimSwapBat.style.display = id === 'battery_shootout' ? 'inline-block' : 'none';

    syncSimUiFromConfig(cfg);
    updateSimDomReadouts(st, cfg);

    if (notify) {
      showToast(`เริ่มการทดลอง: ${spec.titleTh}`);
    }
  }

  function handleSimToggleArm() {
    if (!simModeActive) return;
    const st = physicsEngine.getState();
    if (st.isArmed) {
      physicsEngine.disarm();
      manualStepPulseSec = 0;
      if (scenarioRunner.isAutopilotActive()) {
        // Yield autopilot so it doesn't immediately re-arm against pilot's explicit disarm
        simControls.zeroThrottle();
      }
      updateSimDomReadouts(physicsEngine.getState(), physicsEngine.getConfig());
      showToast('ตัดการทำงานมอเตอร์ปลอดภัย (DISARMED)');
      return;
    }

    const res = physicsEngine.arm(simControls.getSticks());
    const nextState = physicsEngine.getState();
    updateSimDomReadouts(nextState, physicsEngine.getConfig());

    if (!res.ok) {
      const msg =
        (res.reason && ARM_REJECT_LABELS_TH[res.reason]) ||
        'ไม่สามารถ Arm มอเตอร์ได้ — ตรวจสอบเงื่อนไขความปลอดภัย';
      showToast(`⚠ ปฏิเสธการ Arm: ${msg}`);
      return;
    }

    if (simPaused) setSimPaused(false);
    showToast('🟢 ARM MOTORS สำเร็จ — ดันคันเร่ง W หรือสติ๊กซ้ายขึ้นเพื่อทะยาน!');
  }

  function handleSimReset() {
    if (!simModeActive) return;
    setSimPaused(false);
    manualStepPulseSec = 0;
    simControls.resetSticks();

    // Clear injected I2C fault on reset so the pilot isn't locked out of re-arming
    if (physicsEngine.getConfig().imuFaultInjected) {
      physicsEngine.setConfig({ imuFaultInjected: false });
      btnSimImuFault.classList.remove('active');
    }

    scenarioRunner.restartCurrent(physicsEngine, true);
    simArena.clearTrail();
    simOscilloscope.clear();
    scopeSampleAccum = 0;

    const st = physicsEngine.getState();
    const cfg = physicsEngine.getConfig();
    simArena.resetCameraRig(st);
    syncSimUiFromConfig(cfg);
    updateSimDomReadouts(st, cfg);
    showToast('↺ รีเซ็ตโดรนกลับสู่จุดปล่อย H-Pad เรียบร้อย');
  }

  function handleSimCycleCamera() {
    if (!simModeActive) return;
    const order: SimCameraMode[] = ['chase', 'fpv', 'tripod', 'orbit'];
    const nextIdx = (order.indexOf(simCamMode) + 1) % order.length;
    setSimCameraMode(order[nextIdx], true);
  }

  function handleSimTogglePause() {
    if (!simModeActive) return;
    setSimPaused(!simPaused);
    showToast(simPaused ? '⏸ พักการจำลองฟิสิกส์ชั่วคราว' : '▶ เล่นการจำลองฟิสิกส์ต่อ');
  }

  function handleSimPoke() {
    if (!simModeActive) return;
    physicsEngine.pokeDisturbance();
    const st = physicsEngine.getState();
    showToast(
      st.isArmed
        ? '👆 ดีดกระแทกแรงกวน 80ms — สังเกตกราฟ PID ดึงลำกลับสู่ระดับ!'
        : '👆 ส่งแรงกวนแล้ว (กด ARM MOTORS แล้วบินขึ้นก่อนเพื่อดู PID ตั้งลำกลางอากาศ!)'
    );
  }

  function setSimSticksHidden(hidden: boolean) {
    simSticksHidden = hidden;
    elSimFlightDeck.classList.toggle('compact-deck', hidden);
    btnSimToggleSticks.classList.toggle('active', hidden);
    btnSimToggleSticks.textContent = hidden ? '🕹 แสดงจอย' : '🕹 ซ่อนจอย';
  }

  function syncFocusButtonState() {
    const bothCollapsed =
      elSimPanelLeft.classList.contains('collapsed') &&
      elSimPanelRight.classList.contains('collapsed');
    simFocusMode = bothCollapsed && simSticksHidden;
    btnSimFocus.classList.toggle('active', simFocusMode);
    btnSimFocus.textContent = simFocusMode ? '⛶ แสดงแผง (H)' : '⛶ เต็มจอ 3D (H)';
  }

  function setSimFocusMode(focused: boolean, notify = false) {
    simFocusMode = focused;
    elSimPanelLeft.classList.toggle('collapsed', focused);
    $('toggle-sim-left').textContent = focused ? '▶' : '◀';
    elSimPanelRight.classList.toggle('collapsed', focused);
    $('toggle-sim-right').textContent = focused ? '◀' : '▶';
    setSimSticksHidden(focused);
    btnSimFocus.classList.toggle('active', focused);
    btnSimFocus.textContent = focused ? '⛶ แสดงแผง (H)' : '⛶ เต็มจอ 3D (H)';
    if (!focused) {
      requestAnimationFrame(() => simOscilloscope.resize());
    }
    if (notify) {
      showToast(
        focused
          ? '⛶ โหมดเต็มจอ 3D — ซ่อนแผงข้างและจอย (กด H เพื่อเปิดกลับ)'
          : 'แสดงแผงควบคุมและเทเลเมทรีครบชุด'
      );
    }
  }

  function handleSimToggleFocus() {
    if (!simModeActive) return;
    setSimFocusMode(!simFocusMode, true);
  }

  const simControls = new SimInputController({
    leftPadEl: $('sim-stick-left'),
    rightPadEl: $('sim-stick-right'),
    onToggleArm: handleSimToggleArm,
    onReset: handleSimReset,
    onCycleCamera: handleSimCycleCamera,
    onPauseToggle: handleSimTogglePause,
    onImpulsePoke: handleSimPoke,
    onToggleFocus: handleSimToggleFocus,
  });
  simControls.setEnabled(false);

  function setSimulatorMode(active: boolean) {
    if (simModeActive === active) return;

    if (active) {
      // 1. Cleanly exit Print Bed, Auto-Hover, Section Cut, Selection/Isolate & Explode
      if (drone.printBedMode) {
        drone.setPrintBedMode(false);
        btnPrintBed.classList.remove('active');
        if (elBedToggle) elBedToggle.style.display = 'none';
      }
      if (simState.autoHover) toggleAutoHover(false);
      if (sectionEnabled) {
        sectionEnabled = false;
        btnSection.classList.remove('active');
        btnSection.textContent = 'เปิดผ่าตัดขวาง';
        secControls.style.display = 'none';
        applySectionClipping();
      }
      if (selectedPartId || isolateMode) {
        isolateMode = false;
        selectPart(null, false);
      }

      // 2. Save user's CAD visual state before switching
      savedCadState = {
        payloadMode: drone.payloadMode,
        tofEnabled: drone.tofEnabled,
        guardsEnabled: drone.guardsEnabled,
        canopyEnabled: drone.canopyEnabled,
        ledsEnabled: drone.ledsEnabled,
        dimsVisible: drone.dimensionOverlay.visible,
        arrowsVisible: drone.rotationOverlay.visible,
        wiringHighlight: drone.wiringHighlight,
      };

      setExplodeUI(0);
      drone.explodeFactor = 0;
      drone.targetExplode = 0;
      drone.guideLines.visible = false;
      drone.setDimensionsVisible(false);
      drone.setRotationArrowsVisible(false);
      drone.setWiringHighlight(false);
      drone.setLedsEnabled(true);
      $('hover-tooltip').style.display = 'none';

      // 3. Switch DOM Panels & 3D Environment to 20m × 20m Outdoor Flight Field (8m ceiling)
      simModeActive = true;
      btnSimMode.classList.add('active');
      btnSimMode.textContent = '🛠 กลับโหมด CAD 3D';

      $('panel-left').style.display = 'none';
      $('panel-right').style.display = 'none';
      elCameraDock.style.display = 'none';
      studioFloorGroup.visible = false;

      elSimPanelLeft.style.display = 'flex';
      elSimPanelRight.style.display = 'flex';
      elSimFlightDeck.style.display = 'flex';
      simFpvHud.setVisible(true);
      simArena.setVisible(true);

      camTransition = null;
      camera.far = 42000;
      camera.updateProjectionMatrix();
      scene.fog = new THREE.Fog(0x0c1628, 9500, 30000);
      controls.maxDistance = 12000;

      // Expand shadow frustum so drone casts crisp shadows onto the 20m field across 0..8m altitude
      keyLight.shadow.camera.near = 25;
      keyLight.shadow.camera.far = 9200;
      const simShadowD = 420;
      keyLight.shadow.camera.left = -simShadowD;
      keyLight.shadow.camera.right = simShadowD;
      keyLight.shadow.camera.top = simShadowD;
      keyLight.shadow.camera.bottom = -simShadowD;
      keyLight.shadow.camera.updateProjectionMatrix();

      simControls.setEnabled(true);
      applySimScenario('free_flight', false, false);

      // Sync custom CAD structural design into Simulator physics & Parts Lab!
      if (!isDefaultCadParams(cadParams) || savedCadState.payloadMode !== 'none') {
        const mappedMotor: MotorPresetId =
          cadParams.motorMountType === 'brushless'
            ? '1103_brushless'
            : cadParams.motorBoreDiaMm <= 7.6
              ? '716_coreless'
              : cadParams.motorBoreDiaMm >= 9.6
                ? '1020_coreless'
                : '8520_coreless';
        const mappedProp: PropPresetId =
          cadParams.propDiameterMm <= 48
            ? '45mm_2blade'
            : cadParams.propDiameterMm >= 62
              ? '65mm_2blade'
              : '55mm_2blade';
        const mappedPayload: SimPayloadMode = savedCadState.payloadMode;
        physicsEngine.setConfig({
          wheelbaseMm: THREE.MathUtils.clamp(Math.round(cadParams.wheelbaseMm), 95, 140),
          motorId: mappedMotor,
          propId: mappedProp,
          hasPropGuards: savedCadState.guardsEnabled,
          fpvCameraTiltDeg: cadParams.camTiltDeg,
          payloadMode: mappedPayload,
          enableVl53l0x: savedCadState.tofEnabled && cadParams.includeVl53l0xProw,
          enableTfLuna: mappedPayload === 'lidar',
          enableOmniLidar: mappedPayload === 'omniLidar',
        });
        if (mappedPayload === 'omniLidar') {
          setSimChartMode('radar');
        }
        syncSimUiFromConfig();
      }

      requestAnimationFrame(() => {
        simOscilloscope.resize();
        simFpvHud.resize();
      });

      showToast('🎮 เข้าสู่สนามบิน 3D กว้าง 20×20ม. (เพดาน 8ม.) — กด Space เพื่อ Arm หรือ H เพื่อโหมดเต็มจอ 3D!');
    } else {
      // Exit Simulator Mode -> Restore CAD Studio cleanly
      physicsEngine.disarm();
      setSimPaused(false);
      if (simFocusMode || simSticksHidden) {
        setSimFocusMode(false, false);
      }
      manualStepPulseSec = 0;
      simControls.setEnabled(false);
      simControls.resetSticks();

      simModeActive = false;
      btnSimMode.classList.remove('active');
      btnSimMode.textContent = '🎮 ห้องทดลองบิน';

      elSimPanelLeft.style.display = 'none';
      elSimPanelRight.style.display = 'none';
      elSimFlightDeck.style.display = 'none';
      simFpvHud.setVisible(false);
      simArena.setVisible(false);

      drone.resetSimPose();
      drone.setCanopyVisible(savedCadState.canopyEnabled);
      drone.setGuardsVisible(savedCadState.guardsEnabled);
      drone.setTofVisible(savedCadState.tofEnabled);
      drone.setPayloadMode(savedCadState.payloadMode);
      drone.setLedsEnabled(savedCadState.ledsEnabled);
      drone.setDimensionsVisible(savedCadState.dimsVisible);
      drone.setRotationArrowsVisible(savedCadState.arrowsVisible);
      drone.setWiringHighlight(savedCadState.wiringHighlight);

      $('panel-left').style.display = 'flex';
      $('panel-right').style.display = 'flex';
      elCameraDock.style.display = 'flex';
      studioFloorGroup.visible = true;

      camera.up.set(0, 1, 0);
      camera.far = 1400;
      camera.fov = 38;
      camera.near = 0.5;
      camera.updateProjectionMatrix();
      scene.fog = new THREE.Fog(0x0b101b, 320, 760);
      controls.maxDistance = 540;
      controls.enabled = true;

      keyLight.position.set(110, 185, 120);
      keyLight.target.position.set(0, 0, 0);
      keyLight.shadow.camera.near = 20;
      keyLight.shadow.camera.far = 520;
      const cadShadowD = 155;
      keyLight.shadow.camera.left = -cadShadowD;
      keyLight.shadow.camera.right = cadShadowD;
      keyLight.shadow.camera.top = cadShadowD;
      keyLight.shadow.camera.bottom = -cadShadowD;
      keyLight.shadow.camera.updateProjectionMatrix();

      camBtns.forEach((b) => b.classList.toggle('active', b.dataset.cam === 'iso'));
      animateCameraTo(CAMERA_PRESETS.iso.pos, CAMERA_PRESETS.iso.target, 0.65);

      updateBOMTotals();
      renderPartsList();
      showToast('กลับมาที่โหมดออกแบบ 3D Manifold CAD Studio');
    }
  }

  // Bind Simulator Mode Switcher, CAD Parts Lab Shortcut & Collapsible Panels
  btnSimMode.addEventListener('click', () => setSimulatorMode(!simModeActive));

  btnCadPartsLab.addEventListener('click', () => {
    setSimulatorMode(true);
    setSimLeftTab('tab-sim-parts');
    showToast('🔧 เปิดแท็บแต่งชิ้นส่วน 3D (Parts Lab) — เปลี่ยนมอเตอร์ ใบพัด ฐานล้อ แบต แล้วบินทดสอบได้ทันที!');
  });

  $('toggle-sim-left').addEventListener('click', (e) => {
    const col = elSimPanelLeft.classList.toggle('collapsed');
    (e.currentTarget as HTMLElement).textContent = col ? '▶' : '◀';
    syncFocusButtonState();
  });

  $('toggle-sim-right').addEventListener('click', (e) => {
    const col = elSimPanelRight.classList.toggle('collapsed');
    (e.currentTarget as HTMLElement).textContent = col ? '◀' : '▶';
    if (!col) {
      requestAnimationFrame(() => simOscilloscope.resize());
    }
    syncFocusButtonState();
  });

  // Tab 1: Scenario Buttons, Restart & 1-Click Battery Shootout Swap
  simScenBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.scenario as ScenarioId | undefined;
      if (id) applySimScenario(id, true);
    });
  });

  btnSimRestartScen.addEventListener('click', handleSimReset);

  btnSimSwapBat.addEventListener('click', () => {
    setSimPaused(false);
    manualStepPulseSec = 0;
    simControls.resetSticks();
    const nextBat = scenarioRunner.toggleBatteryShootoutPack(physicsEngine);
    simArena.clearTrail();
    simOscilloscope.clear();
    scopeSampleAccum = 0;
    const st = physicsEngine.getState();
    const cfg = physicsEngine.getConfig();
    simArena.resetCameraRig(st);
    syncSimUiFromConfig(cfg);
    updateSimDomReadouts(st, cfg);
    showToast(`🔄 สลับเป็น "${BATTERY_PRESETS[nextBat].labelTh}" — ทดสอบดันคันเร่ง 70%!`);
  });

  // Tab 2: Parametric Component Modification Workbench (Parts Lab)
  selSimMotor.addEventListener('change', () => {
    const motorId = selSimMotor.value as MotorPresetId;
    physicsEngine.setConfig({ motorId });
    syncSimUiFromConfig();
    updateSimDomReadouts(physicsEngine.getState(), physicsEngine.getConfig());
    showToast(`เปลี่ยนชุดมอเตอร์: ${getMotorPreset(motorId).labelTh}`);
  });

  sliderSimThrustTrim.addEventListener('input', () => {
    const pct = Number(sliderSimThrustTrim.value);
    elSimValThrustTrim.textContent = `${pct}%`;
    physicsEngine.setConfig({ thrustTrimScale: pct / 100 });
    updateSimTopHud();
  });

  selSimProp.addEventListener('change', () => {
    const propId = selSimProp.value as PropPresetId;
    physicsEngine.setConfig({ propId });
    syncSimUiFromConfig();
    updateSimDomReadouts(physicsEngine.getState(), physicsEngine.getConfig());
    const summary = physicsEngine.computeBuildSummary();
    if (summary.guardInterference) {
      showToast('⚠ ใบพัด 65mm ชนการ์ดกันใบพัด! กรุณาปิดการ์ดใบพัดก่อนกด ARM');
    } else if (summary.propOverlap) {
      showToast('⚠ ใบพัดซ้อนกัน! กรุณาขยายระยะฐานล้อ (Wheelbase) หรือลดขนาดใบพัด');
    } else {
      showToast(`เปลี่ยนใบพัด: ${getPropPreset(propId).labelTh}`);
    }
  });

  sliderSimWheelbase.addEventListener('input', () => {
    const wbMm = Number(sliderSimWheelbase.value);
    elSimValWheelbase.textContent = `${wbMm} mm`;
    physicsEngine.setConfig({ wheelbaseMm: wbMm });
    syncDroneVisualsWithSim();
    updateSimTopHud();
  });

  selSimFilament.addEventListener('change', () => {
    const filamentId = selSimFilament.value as FilamentPresetId;
    physicsEngine.setConfig({ filamentId });
    syncSimUiFromConfig();
    updateSimDomReadouts(physicsEngine.getState(), physicsEngine.getConfig());
    showToast(`เปลี่ยนวัสดุพิมพ์ 3D: ${getFilamentPreset(filamentId).labelTh}`);
  });

  btnSimGuards.addEventListener('click', () => {
    const next = !physicsEngine.getConfig().hasPropGuards;
    physicsEngine.setConfig({ hasPropGuards: next });
    btnSimGuards.classList.toggle('active', next);
    syncDroneVisualsWithSim();
    updateSimTopHud();
    updateSimDomReadouts(physicsEngine.getState(), physicsEngine.getConfig());
  });

  selSimBattery.addEventListener('change', () => {
    const batId = selSimBattery.value as BatteryPresetId;
    physicsEngine.setBatteryPreset(batId, batId === 'cell_402030_250mah' ? 90 : 95);
    syncSimUiFromConfig();
    updateSimDomReadouts(physicsEngine.getState(), physicsEngine.getConfig());
    const batSpec = resolveBatteryPreset(batId, BATTERY_PRESETS, physicsEngine.getConfig().customBattery);
    showToast(`เปลี่ยนแบตเตอรี่จำลอง: ${batSpec.labelTh}`);
  });

  function applyCustomBatteryFromUi(fullVoltsOverride?: number) {
    const cur = physicsEngine.getConfig().customBattery;
    const capacityMah = Number(sliderSimCustomMah.value);
    const cRating = Number(sliderSimCustomCRate.value);
    const fullVolts = fullVoltsOverride ?? cur.fullVolts;
    physicsEngine.setConfig({
      batteryId: 'custom_pack',
      customBattery: { capacityMah, cRating, fullVolts },
    });
    syncSimUiFromConfig();
    updateSimDomReadouts(physicsEngine.getState(), physicsEngine.getConfig());
  }

  sliderSimCustomMah.addEventListener('input', () => applyCustomBatteryFromUi());
  sliderSimCustomCRate.addEventListener('input', () => applyCustomBatteryFromUi());
  btnSimChemLipo.addEventListener('click', () => applyCustomBatteryFromUi(4.2));
  btnSimChemLihv.addEventListener('click', () => applyCustomBatteryFromUi(4.35));

  selSimPayload.addEventListener('change', () => {
    const mode = selSimPayload.value as SimPayloadMode;
    physicsEngine.setConfig({
      payloadMode: mode,
      enableTfLuna: mode === 'lidar',
      enableOmniLidar: mode === 'omniLidar',
    });
    if (mode === 'omniLidar') {
      setSimChartMode('radar');
    }
    syncSimUiFromConfig();
    updateSimDomReadouts(physicsEngine.getState(), physicsEngine.getConfig());
    if (mode === 'omniLidar') {
      const summary = physicsEngine.computeBuildSummary();
      if (summary.twrMax < 1.35) {
        showToast(
          `⚠ ติดตั้ง LD19 360° (+49.9g) แล้ว — TWR เหลือ ${summary.twrMax.toFixed(2)}:1 (เกิน MTOW มอเตอร์ 8520!) แนะนำเปลี่ยนเป็น 1103 Brushless`
        );
      } else {
        showToast(`◎ ติดตั้ง Part 5D + LDROBOT LD19 360° สำเร็จ (TWR ${summary.twrMax.toFixed(2)}:1 • พร้อมบิน!)`);
      }
    }
  });

  sliderSimCamTilt.addEventListener('input', () => {
    const tiltDeg = Number(sliderSimCamTilt.value);
    elSimValCamTilt.textContent = `${tiltDeg}°`;
    physicsEngine.setConfig({ fpvCameraTiltDeg: tiltDeg });
    syncDroneVisualsWithSim();
  });

  sliderSimPayload.addEventListener('input', () => {
    const extraG = Number(sliderSimPayload.value);
    physicsEngine.setConfig({ extraPayloadGrams: extraG });
    elSimValPayload.textContent = `+${extraG.toFixed(1)} g`;
    updateSimTopHud();
  });

  btnSimExportBuild.addEventListener('click', () => {
    const json = exportCustomBuildJson(physicsEngine.getConfig());
    void copyTextToClipboard(json, '💾 คัดลอกสเปกลำที่แต่ง (JSON) ลงคลิปบอร์ดเรียบร้อย!');
  });

  btnSimResetBuild.addEventListener('click', () => {
    const stock = createDefaultSimConfig();
    physicsEngine.setConfig({
      motorId: stock.motorId,
      thrustTrimScale: stock.thrustTrimScale,
      propId: stock.propId,
      wheelbaseMm: stock.wheelbaseMm,
      filamentId: stock.filamentId,
      hasPropGuards: stock.hasPropGuards,
      batteryId: stock.batteryId,
      customBattery: { ...stock.customBattery },
      payloadMode: stock.payloadMode,
      fpvCameraTiltDeg: stock.fpvCameraTiltDeg,
      extraPayloadGrams: stock.extraPayloadGrams,
      enableTfLuna: false,
      enableOmniLidar: false,
    });
    syncSimUiFromConfig();
    updateSimDomReadouts(physicsEngine.getState(), physicsEngine.getConfig());
    showToast('↺ คืนสเปกชิ้นส่วนโรงงาน MICRO-X110 (8520 • 55mm×2 • 110mm • Hyper PLA • 64.7g)');
  });

  // Tab 3: SITL Sensors & Flight Assist
  btnSimTof.addEventListener('click', () => {
    const next = !physicsEngine.getConfig().enableVl53l0x;
    physicsEngine.setConfig({ enableVl53l0x: next });
    btnSimTof.classList.toggle('active', next);
    syncDroneVisualsWithSim();
    updateSimTopHud();
    showToast(
      next
        ? 'เปิดเลเซอร์ VL53L0X Altitude Hold (30Hz ชดเชยมุมเอียงอัตโนมัติ)'
        : 'ปิดระบบรักษาระดับ VL53L0X'
    );
  });

  sliderSimAltTarget.addEventListener('input', () => {
    const cm = Number(sliderSimAltTarget.value);
    physicsEngine.setConfig({ altTargetMm: cm * 10 });
    elSimValAltTarget.textContent = `${cm} cm`;
  });

  sliderSimBrakeDist.addEventListener('input', () => {
    const cm = Number(sliderSimBrakeDist.value);
    physicsEngine.setConfig({ obstacleBrakeCm: cm });
    elSimValBrakeDist.textContent = `${cm} cm`;
  });

  sliderSimOmniDist.addEventListener('input', () => {
    const cm = Number(sliderSimOmniDist.value);
    physicsEngine.setConfig({ omniBrakeCm: cm });
    elSimValOmniDist.textContent = `${cm} cm`;
  });

  btnSimTfLuna.addEventListener('click', () => {
    const next = !physicsEngine.getConfig().enableTfLuna;
    const curPayload = physicsEngine.getConfig().payloadMode;
    physicsEngine.setConfig({
      enableTfLuna: next,
      enableOmniLidar: next ? false : physicsEngine.getConfig().enableOmniLidar,
      payloadMode: next ? 'lidar' : curPayload === 'lidar' ? 'none' : curPayload,
    });
    syncSimUiFromConfig();
    showToast(
      next
        ? `เปิดโมดูล Part 5B: TF-Luna LiDAR เบรกเชิดหัวอัตโนมัติเมื่อใกล้สิ่งกีดขวาง < ${Math.round(physicsEngine.getConfig().obstacleBrakeCm)}cm`
        : 'ปิดระบบเบรกกันชนหน้า TF-Luna LiDAR'
    );
  });

  btnSimOmniLidar.addEventListener('click', () => {
    const next = !physicsEngine.getConfig().enableOmniLidar;
    const curPayload = physicsEngine.getConfig().payloadMode;
    physicsEngine.setConfig({
      enableOmniLidar: next,
      enableTfLuna: next ? false : physicsEngine.getConfig().enableTfLuna,
      payloadMode: next ? 'omniLidar' : curPayload === 'omniLidar' ? 'none' : curPayload,
    });
    if (next) setSimChartMode('radar');
    syncSimUiFromConfig();
    const summary = physicsEngine.computeBuildSummary();
    if (next && summary.twrMax < 1.35) {
      showToast(
        `⚠ เปิด LD19 360° แล้ว (+49.9g) — TWR ${summary.twrMax.toFixed(2)}:1 ต่ำเกินไปบน 8520! เปลี่ยนเป็น 1103 Brushless หรือเลือกการทดลองที่ 7`
      );
    } else {
      showToast(
        next
          ? `◎ เปิดโมดูล Part 5D: LDROBOT LD19 360° (10Hz • โล่กันชนรอบทิศ < ${Math.round(physicsEngine.getConfig().omniBrakeCm)}cm)`
          : 'ปิดระบบ LD19 360° Omni LiDAR'
      );
    }
  });

  btnSimAirmode.addEventListener('click', () => {
    const next = !physicsEngine.getConfig().enableAirmode;
    physicsEngine.setConfig({ enableAirmode: next });
    btnSimAirmode.classList.toggle('active', next);
  });

  btnSimVbatComp.addEventListener('click', () => {
    const next = !physicsEngine.getConfig().enableVbatComp;
    physicsEngine.setConfig({ enableVbatComp: next });
    btnSimVbatComp.classList.toggle('active', next);
  });

  // Tab 3: Firmware-Exact PID Sliders & Step / Reset / Copy pid.h Actions
  function applyPidSlidersToEngine() {
    const kp = Number(sliderSimKp.value);
    const ki = Number(sliderSimKi.value);
    const kd = Number(sliderSimKd.value);
    const yawKp = Number(sliderSimYawKp.value);

    elSimValKp.textContent = kp.toFixed(2);
    elSimValKi.textContent = ki.toFixed(2);
    elSimValKd.textContent = kd.toFixed(2);
    elSimValYawKp.textContent = yawKp.toFixed(2);

    const curPid = physicsEngine.getConfig().pid;
    physicsEngine.setPidConfig({
      ...curPid,
      rollPitch: { kp, ki, kd },
      yaw: { ...curPid.yaw, kp: yawKp },
    });
  }

  sliderSimKp.addEventListener('input', applyPidSlidersToEngine);
  sliderSimKi.addEventListener('input', applyPidSlidersToEngine);
  sliderSimKd.addEventListener('input', applyPidSlidersToEngine);
  sliderSimYawKp.addEventListener('input', applyPidSlidersToEngine);

  btnSimStep10.addEventListener('click', () => {
    setSimChartMode('attitude');
    if (simPaused) setSimPaused(false);
    const st = physicsEngine.getState();

    if (st.isArmed && st.altitudeAglMm >= 60) {
      manualStepPulseSec = 1.15;
      physicsEngine.triggerStepMeasurement(10);
      showToast('⚡ ป้อนสัญญาณ Step Roll +10° แล้ว — ดูค่า Overshoot & Settling บนกราฟ!');
    } else {
      const userPid = physicsEngine.getConfig().pid;
      applySimScenario('pid_step_10deg', false);
      physicsEngine.setPidConfig(userPid);
      syncSimUiFromConfig();
      showToast('⚡ เริ่มการทดลองบินขึ้น 60cm ยิง Step +10° ด้วยค่า PID ที่ตั้งไว้!');
    }
  });

  btnSimPidReset.addEventListener('click', () => {
    physicsEngine.setPidConfig({
      rollPitch: { ...DEFAULT_PID_CONFIG.rollPitch },
      yaw: { ...DEFAULT_PID_CONFIG.yaw },
      altKp: DEFAULT_PID_CONFIG.altKp,
      altKi: DEFAULT_PID_CONFIG.altKi,
      altKd: DEFAULT_PID_CONFIG.altKd,
    });
    syncSimUiFromConfig();
    showToast('↺ คืนค่า PID มาตรฐานจาก firmware/micro_x110_fc/pid.h (Kp 1.65 / Ki 0.04 / Kd 0.24)');
  });

  btnSimCopyPid.addEventListener('click', () => {
    const cfg = physicsEngine.getConfig();
    const snippet = formatPidHeaderSnippet(cfg.pid, cfg);
    void copyTextToClipboard(snippet, '📋 คัดลอกโค้ด C++ (struct PIDGains + สเปกลำที่แต่ง) สำหรับวางใน pid.h เรียบร้อย!');
  });

  // Section 5: Wind, Motor M1 Efficiency, Impulse Poke & I2C Fault Injection
  sliderSimWind.addEventListener('input', () => {
    const speedMS = Number(sliderSimWind.value);
    elSimValWind.textContent = `${speedMS.toFixed(1)} m/s`;
    physicsEngine.setConfig({
      windWorldMmS: [Math.round(speedMS * 985), 0, Math.round(speedMS * 173)],
    });
  });

  sliderSimGust.addEventListener('input', () => {
    const gustPct = Number(sliderSimGust.value);
    elSimValGust.textContent = `${gustPct}%`;
    physicsEngine.setConfig({ windGustLevel: gustPct / 100 });
  });

  sliderSimM1.addEventListener('input', () => {
    const m1Pct = Number(sliderSimM1.value);
    elSimValM1.textContent = `${m1Pct}%`;
    const h = physicsEngine.getConfig().motorHealth;
    physicsEngine.setConfig({ motorHealth: [m1Pct / 100, h[1], h[2], h[3]] });
    updateSimTopHud();
  });

  btnSimPoke.addEventListener('click', handleSimPoke);

  btnSimImuFault.addEventListener('click', () => {
    const next = !physicsEngine.getConfig().imuFaultInjected;
    physicsEngine.setConfig({ imuFaultInjected: next });
    btnSimImuFault.classList.toggle('active', next);
    updateSimDomReadouts(physicsEngine.getState(), physicsEngine.getConfig());
    showToast(
      next
        ? '⚠ จำลองสาย I2C MPU6050 หลุด — ระบบนิรภัยจะตัดมอเตอร์ภายใน 40ms!'
        : 'เชื่อมต่อสาย I2C MPU6050 กลับมาปกติแล้ว'
    );
  });

  // Right Panel & Bottom Deck Controls
  btnSimArm.addEventListener('click', handleSimToggleArm);
  btnSimReset.addEventListener('click', handleSimReset);
  btnSimPause.addEventListener('click', handleSimTogglePause);

  simChartTabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.chart as SimChartMode | undefined;
      if (mode) setSimChartMode(mode);
    });
  });

  btnSimVectors.addEventListener('click', () => {
    const next = !simArena.showVectors;
    simArena.setShowVectors(next);
    btnSimVectors.classList.toggle('active', next);
  });

  btnSimOsd.addEventListener('click', () => {
    if (simCamMode === 'fpv') {
      osdFpvHidden = !osdFpvHidden;
    } else {
      osdManualChase = !osdManualChase;
    }
    syncOsdToggleBtn();
  });

  btnSimCutThr.addEventListener('click', () => {
    simControls.zeroThrottle();
    showToast('ตัดคันเร่ง 0% ทันที');
  });

  btnSimResumeAuto.addEventListener('click', () => {
    scenarioRunner.resumeAutopilot();
    simControls.resetSticks();
    showToast('🤖 คืนการควบคุมให้ระบบทดลองอัตโนมัติ (Autopilot)');
  });

  btnSimToggleSticks.addEventListener('click', () => {
    setSimSticksHidden(!simSticksHidden);
    syncFocusButtonState();
    showToast(
      simSticksHidden
        ? '🕹 ซ่อนจอยสติ๊กบนจอแล้ว — บังคับด้วยคีย์บอร์ด / Gamepad ได้เต็มพื้นที่ 3D'
        : '🕹 แสดงจอยสติ๊กคู่ Mode-2 บนหน้าจอ'
    );
  });

  btnSimFocus.addEventListener('click', () => {
    handleSimToggleFocus();
  });

  simCamBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.simCam as SimCameraMode | undefined;
      if (mode) setSimCameraMode(mode, true);
    });
  });

  // Keyboard Shortcuts: Esc (close modal / clear selection), R (reset camera), E (toggle Explode), Space (toggle Auto Hover)
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    const isTyping =
      target !== null &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);

    if (e.key === 'Escape') {
      if (guideModal.style.display !== 'none') {
        guideModal.style.display = 'none';
        return;
      }
      if (stlModal.style.display !== 'none') {
        stlModal.style.display = 'none';
        return;
      }
      if (!simModeActive && selectedPartId) {
        selectPart(null, false);
        showToast('ยกเลิกการเลือกชิ้นส่วนแล้ว');
      }
      return;
    }

    if (simModeActive) return;
    if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;
    if (guideModal.style.display !== 'none' || stlModal.style.display !== 'none') return;

    if (e.key === 'r' || e.key === 'R') {
      if (drone.printBedMode) setPrintBedUI(false);
      camBtns.forEach((b) => b.classList.toggle('active', b.dataset.cam === 'iso'));
      animateCameraTo(CAMERA_PRESETS.iso.pos, CAMERA_PRESETS.iso.target, 0.65);
      showToast('รีเซ็ตมุมกล้อง Isometric');
    } else if (e.key === 'e' || e.key === 'E') {
      const willExplode = Number(sliderExplode.value) < 50;
      setExplodeUI(willExplode ? 100 : 0);
      if (willExplode) {
        camBtns.forEach((b) => b.classList.remove('active'));
        const expPreset = drone.payloadMode !== 'none' ? CAMERA_PRESETS.exploded5 : CAMERA_PRESETS.exploded;
        animateCameraTo(expPreset.pos, expPreset.target, 0.75);
      } else {
        camBtns.forEach((b) => b.classList.toggle('active', b.dataset.cam === 'iso'));
        animateCameraTo(CAMERA_PRESETS.iso.pos, CAMERA_PRESETS.iso.target, 0.65);
      }
    } else if (e.code === 'Space') {
      e.preventDefault();
      toggleAutoHover();
      showToast(simState.autoHover ? 'เริ่มจำลอง Auto Hover (Space)' : 'หยุดจำลอง Auto Hover');
    }
  });

  // Raycasting Click & Hover Inspection (full ancestor visibility check + viewport tooltip clamping)
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const tooltip = $('hover-tooltip');
  let pointerDownPos = { x: 0, y: 0 };

  function getHitPart(clientX: number, clientY: number): string | null {
    if (drone.printBedMode || simModeActive) return null;
    pointer.x = (clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    const hits = raycaster.intersectObjects(drone.flightGroup.children, true);
    for (const h of hits) {
      if (!isVisibleInHierarchy(h.object)) continue;
      if (sectionEnabled && localClipPlane.distanceToPoint(h.point) < 0) continue;
      const partId = h.object.userData.partId as string | undefined;
      if (partId) return partId;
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
      tooltip.style.display = 'block';
      const tipW = tooltip.offsetWidth || 220;
      const tipH = tooltip.offsetHeight || 28;
      const left = Math.min(Math.max(8, e.clientX + 14), window.innerWidth - tipW - 8);
      const top = Math.min(Math.max(8, e.clientY - 12), window.innerHeight - tipH - 8);
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
      canvas.style.cursor = 'pointer';
    } else {
      tooltip.style.display = 'none';
      canvas.style.cursor = 'grab';
    }
  });

  updateBOMTotals();
  renderPartsList();

  // Main 60fps Render Loop
  const barEls = [$('bar-m1'), $('bar-m2'), $('bar-m3'), $('bar-m4')];
  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    if (simModeActive) {
      const manualSticks = simControls.update(dt);
      const hasOverride = simControls.hasManualOverride();

      let latestSimState = physicsEngine.getState();
      let latestSimConfig = physicsEngine.getConfig();

      if (!simPaused) {
        let activeSticks: SimStickInputs = scenarioRunner.update(
          dt,
          physicsEngine,
          manualSticks,
          hasOverride
        );

        if (manualStepPulseSec > 0) {
          manualStepPulseSec = Math.max(0, manualStepPulseSec - dt);
          activeSticks = {
            ...activeSticks,
            roll: 10.0 / 22.0,
          };
        }

        if (scenarioRunner.isAutopilotActive() || manualStepPulseSec > 0) {
          simControls.syncDisplaySticks(activeSticks);
        }

        latestSimState = physicsEngine.stepFrame(dt, activeSticks, simArena.worldQuery);
        latestSimConfig = physicsEngine.getConfig();

        scopeSampleAccum += dt;
        if (scopeSampleAccum >= 1 / 30) {
          scopeSampleAccum %= 1 / 30;
          simOscilloscope.pushSample(latestSimState, latestSimConfig);
        }
      }

      simOscilloscope.render(latestSimState, latestSimConfig);
      if (simCamMode === 'fpv' && osdFpvHidden) {
        simFpvHud.clear();
      } else {
        const forceShowOsd = simCamMode === 'fpv' ? true : osdManualChase;
        simFpvHud.render(latestSimState, latestSimConfig, simCamMode, forceShowOsd);
      }

      drone.updateFromSimulator(dt, latestSimState);
      simArena.updateVisuals(latestSimState, latestSimConfig, simPaused ? 0 : dt);

      const [px, py, pz] = latestSimState.positionMm;
      keyLight.position.set(px + 260, py + 520, pz + 280);
      keyLight.target.position.set(px, py, pz);

      controls.enabled = simCamMode === 'orbit';
      simArena.updateCamera(camera, controls.target, simCamMode, latestSimState, dt, latestSimConfig);
      if (simCamMode === 'orbit') {
        controls.update();
      }

      domReadoutAccum += dt;
      if (domReadoutAccum >= 1 / 15) {
        domReadoutAccum = 0;
        updateSimDomReadouts(latestSimState, latestSimConfig);
      }

      renderer.render(scene, camera);
      return;
    }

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

  animate();
}

initStudio().catch((err) => {
  console.error('Failed to initialize Manifold CAD Studio:', err);
  const loader = document.getElementById('cad-loader');
  if (loader) {
    loader.classList.remove('hidden');
    loader.classList.add('error');
  }
  const titleEl = document.getElementById('cad-loader-title');
  const subEl = document.getElementById('cad-loader-sub');
  if (titleEl) titleEl.textContent = 'ไม่สามารถโหลด Manifold 3D CAD Studio ได้';
  if (subEl) {
    subEl.textContent = `${err instanceof Error ? err.message : String(err)} — ลองรีเฟรชหน้าหรือเปิดด้วย WebGL2 Browser`;
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
