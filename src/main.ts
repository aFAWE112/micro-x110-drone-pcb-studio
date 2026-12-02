import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { generateDroneCadSuite } from './cad/manifoldParts';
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
// 1. Studio WebGL Renderer, Scene, Camera, Lighting & Clipping Support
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

const globalClipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b101b);
scene.fog = new THREE.Fog(0x0b101b, 320, 760);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.72;

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.5, 1400);
camera.position.set(194, 132, 206);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.target.set(0, 16, 0);
controls.minDistance = 28;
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
(gridMinor.material as THREE.Material).transparent = true;
(gridMinor.material as THREE.Material).opacity = 0.55;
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
  iso:      { pos: [194, 132, 206], target: [0, 16, 0] },
  exploded: { pos: [232, 148, 246], target: [0, 52, 0] },
  printbed: { pos: [0, 445, 295],   target: [0, 0, 6] },
  top:      { pos: [0, 265, 0.01],  target: [0, 14, 0] },
  front:    { pos: [0, 36, -215],   target: [0, 18, 0] },
  side:     { pos: [218, 38, 0],    target: [0, 18, 0] },
  bottom:   { pos: [98, -58, 108],  target: [0, 10, 0] },
  close:    { pos: [52, 52, 52],    target: [8, 20, -8] },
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

// ---------------------------------------------------------------------------
// 3. Boot Manifold CAD Kernel & Wire Interactive Studio UI
// ---------------------------------------------------------------------------
async function initStudio() {
  const suite = await generateDroneCadSuite();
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

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function showToast(msg: string) {
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove('show'), 3400);
  }

  function applySectionClipping() {
    if (!sectionEnabled || drone.printBedMode) {
      renderer.clippingPlanes = [];
      drone.updateSectionHelper(false, sectionAxis, sectionOffset);
      return;
    }

    if (sectionAxis === 'x') {
      globalClipPlane.set(new THREE.Vector3(-1, 0, 0), sectionOffset);
    } else if (sectionAxis === 'y') {
      globalClipPlane.set(new THREE.Vector3(0, -1, 0), sectionOffset);
    } else {
      globalClipPlane.set(new THREE.Vector3(0, 0, -1), sectionOffset);
    }
    renderer.clippingPlanes = [globalClipPlane];
    drone.updateSectionHelper(true, sectionAxis, sectionOffset);
  }

  function updateBOMTotals() {
    let totalCost = 0;
    let totalWeight = 0;

    Object.values(PARTS_CATALOG).forEach((p) => {
      if (p.id === 'guards' && !drone.guardsEnabled) return;
      if (p.id === 'canopy' && !drone.canopyEnabled) return;
      if (p.id === 'vl53l0x' && !drone.tofEnabled) return;
      if (p.id === 'camPod' && drone.payloadMode !== 'camera') return;
      if (p.id === 'lidarPod' && drone.payloadMode !== 'lidar') return;
      if (p.id === 'universalDeck' && drone.payloadMode !== 'deck') return;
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

    elBomWeightLabel.textContent = `${totalWeight.toFixed(1)}g / 80g MTOW`;
    elBomWeightBar.style.width = `${Math.min(100, (totalWeight / 80) * 100)}%`;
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
        (part.id === 'universalDeck' && drone.payloadMode !== 'deck');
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

  function selectPart(partId: string | null, focusCamera = false) {
    selectedPartId = selectedPartId === partId && !focusCamera ? null : partId;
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
    $('detail-weight').textContent = `น้ำหนัก ${p.weightG}g`;
    $('detail-qty').textContent = p.qty;

    const cadVerifyHtml = p.cadBadge
      ? `<div class="cad-verify-pill">✓ ${p.cadBadge}</div>`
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

  // Print Bed Preview Toggle
  const btnPrintBed = $('btn-print-bed');
  const camBtns = document.querySelectorAll<HTMLElement>('.cam-btn');

  function setPrintBedUI(enabled: boolean) {
    drone.setPrintBedMode(enabled);
    studioFloorGroup.visible = !enabled;
    btnPrintBed.classList.toggle('active', enabled);
    applySectionClipping();
    if (enabled) {
      if (simState.autoHover) toggleAutoHover(false);
      camBtns.forEach((b) => b.classList.remove('active'));
      animateCameraTo(CAMERA_PRESETS.printbed.pos, CAMERA_PRESETS.printbed.target, 0.75);
      showToast('โหมดฐานพิมพ์ 3D (งานรวม 198×191mm — รองรับทั้งฐาน 220mm และ 256mm Support: OFF!)');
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
    if (next) showToast('แสดงโมดูลเลเซอร์ VL53L0X ชี้ลงพื้นใต้จมูก (Altitude Hold เสริมอนาคต)');
  });

  // Modular Top Payload Swapper (None / Camera / Forward LiDAR / Universal Deck)
  const payloadBtns = document.querySelectorAll<HTMLElement>('.payload-btn');
  const valPayloadBadge = $('val-payload-badge');
  const payloadMeta: Record<string, { badge: string; toast: string }> = {
    none: { badge: 'มาตรฐาน', toast: 'โหมดลำเปล่ามาตรฐาน (น้ำหนักเบาสุด แรงยกเหลือเฟือ)' },
    camera: { badge: 'Cam +4.8g', toast: 'ติดตั้ง Part 5A: กล้อง Nano FPV / AI Camera 14×14mm ปรับมุมเงย 15°' },
    lidar: { badge: 'LiDAR +6.5g', toast: 'ติดตั้ง Part 5B: LiDAR กันชนหน้า (TF-Luna 8m / VL53L5CX 8×8) + ลำแสงสแกน' },
    deck: { badge: 'Deck +1.0g', toast: 'ติดตั้ง Part 5C: ฐานอเนกประสงค์ M2 Grid 9 รู + ช่องรัดเคเบิลไทร์ 4 ด้าน' },
  };
  payloadBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.payload as 'none' | 'camera' | 'lidar' | 'deck';
      if (drone.printBedMode) setPrintBedUI(false);
      if (mode !== 'none' && !drone.canopyEnabled) {
        drone.setCanopyVisible(true);
        $('tog-canopy').classList.add('active');
      }
      payloadBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      drone.setPayloadMode(mode);
      valPayloadBadge.textContent = payloadMeta[mode].badge;
      updateBOMTotals();
      renderPartsList();
      showToast(payloadMeta[mode].toast);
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

  // Live CAD Cross-Section Inspection Controls
  const btnSection = $('btn-section');
  const secControls = $('section-controls');
  const sliderSection = $<HTMLInputElement>('slider-section');
  const valSection = $('val-section');
  const secAxisBtns = document.querySelectorAll<HTMLElement>('.sec-axis');

  function syncSectionSliderRange() {
    if (sectionAxis === 'y') {
      sliderSection.min = '1';
      sliderSection.max = '34';
      sliderSection.step = '0.2';
      sectionOffset = 15.0;
    } else if (sectionAxis === 'x') {
      sliderSection.min = '-65';
      sliderSection.max = '65';
      sliderSection.step = '0.5';
      sectionOffset = 0.0;
    } else {
      sliderSection.min = '-65';
      sliderSection.max = '65';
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
      showToast('โหมดผ่าดูหน้าตัด CAD — เลื่อนสไลเดอร์เพื่อตรวจเช็กความหนาผนัง รูสกรู M2 และร่องสายไฟ!');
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

  // 4-Tab Engineering Guide Modal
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
      $(btn.dataset.tab!).classList.add('active');
    });
  });

  $('btn-schematic').addEventListener('click', () => (guideModal.style.display = 'grid'));
  $('btn-close-modal').addEventListener('click', () => (guideModal.style.display = 'none'));
  guideModal.addEventListener('click', (e) => {
    if (e.target === guideModal) guideModal.style.display = 'none';
  });

  // Multi-STL & .3MF Support-Free Export Modal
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
      showToast(`ดาวน์โหลด ${filename} สำเร็จ! (Manifold Watertight • Z=0 Support: OFF)`);
    });
  });

  // Raycasting Click & Hover Inspection
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const tooltip = $('hover-tooltip');
  let pointerDownPos = { x: 0, y: 0 };

  function getHitPart(clientX: number, clientY: number): string | null {
    if (drone.printBedMode) return null;
    pointer.x = (clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    const hits = raycaster.intersectObjects(drone.flightGroup.children, true);
    for (const h of hits) {
      if (sectionEnabled && globalClipPlane.distanceToPoint(h.point) < 0) continue;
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

  // Main 60fps Render Loop
  const barEls = [$('bar-m1'), $('bar-m2'), $('bar-m3'), $('bar-m4')];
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

  animate();
}

initStudio().catch((err) => {
  console.error('Failed to initialize Manifold CAD Studio:', err);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
