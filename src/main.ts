import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CAD_DESIGN_PRESETS,
  DEFAULT_CAD_HARDWARE,
  DEFAULT_CAD_PARAMS,
  disposeCadSuite,
  generateCustomCadSuite,
  generateDroneCadSuite,
  isDefaultCadHardware,
  isDefaultCadParams,
  sanitizeCadHardware,
  sanitizeCadParams,
  type CadDesignParams,
  type CadHardwareParams,
  type FrameStyle,
  type GuardArchCount,
  type MotorMountType,
} from './cad/manifoldParts';
import { DroneAssembly } from './models/droneAssembly';
import type { PayloadMode } from './models/payloadsBuilder';
import {
  FILAMENT_COLORS,
  WIRING_CONNECTIONS,
  WIRING_CONNECTIONS_BRUSHLESS,
  SLICER_PROFILE_02MM,
  DRONE_SPECS,
} from './data/partsData';
import {
  BOM_CATEGORIES,
  formatBomChecklistText,
  resolveAllLiveBomItems,
  resolveLiveBomItem,
  type BomFilterId,
  type LiveBomContext,
  type LiveBomItem,
} from './data/liveBomResolver';
import {
  buildDefaultSlotName,
  createSavedBuildSlot,
  formatSlotTimeTh,
  isBuildMatchingSlot,
  loadSavedBuildSlots,
  persistSavedBuildSlots,
  sanitizeSlotName,
  SAVED_BUILD_SLOT_COUNT,
  type CurrentBuildSnapshot,
  type SavedBuildMetricsSnapshot,
  type SavedBuildSlot,
} from './data/savedBuilds';
import {
  FILAMENT_PRESET_LIST,
  getFilamentPreset,
  getMotorPreset,
  getPropPreset,
  MOTOR_PRESET_LIST,
  PROP_PRESET_LIST,
  resolveBatteryPreset,
  resolveEffectivePropSpec,
} from './sim/componentCatalog';
import {
  BATTERY_PRESET_LIST,
  BATTERY_PRESETS,
  computeBuildSummary,
  createDefaultSimConfig,
  DEFAULT_PID_CONFIG,
  DronePhysicsEngine,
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
  CustomPropSpec,
  FilamentPresetId,
  MotorPresetId,
  PropBladeCount,
  PropPresetId,
  PropProfile,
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
  let cadHardware: CadHardwareParams = sanitizeCadHardware(DEFAULT_CAD_HARDWARE);
  let simModeActive = false;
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

  const drone = new DroneAssembly(suite);
  scene.add(drone.root);

  // Update Top HUD Manifold Mesh Badge with live verified triangle count
  const totalPlateTris = suite.metrics.plate.triangles;
  $('hud-tris').textContent = `${(totalPlateTris / 1000).toFixed(1)}k Tris • OK`;
  $('cad-loader').classList.add('hidden');

  const simState = { throttle: 0, pitch: 0, roll: 0, yaw: 0, autoHover: false };
  let selectedPartId: string | null = null;
  let isolateMode = false;
  let bomFilter: BomFilterId = 'active';
  let lastBomTotals = { costThb: 0, weightG: 0, mtowLimitG: DRONE_SPECS.mtowLimitG };

  // Section Cut state
  let sectionEnabled = false;
  let sectionAxis: 'x' | 'y' | 'z' = 'x';
  let sectionOffset = 0;

  const elCost = $('hud-cost');
  const elWeight = $('hud-weight');
  const elTwr = $('hud-twr');
  const elBomCostLabel = $('bom-cost-label');
  const elBomCostBar = $('bom-cost-bar');
  const elBomWeightTitle = $('bom-weight-title');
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

  function getMtowLimitsForMotor(
    motorId: MotorPresetId,
    mountType: MotorMountType = cadParams.motorMountType
  ): { limitG: number; warnG: number } {
    if (motorId === '1103_brushless' || mountType === 'brushless') {
      return { limitG: 140, warnG: 115 };
    }
    if (motorId === '1020_coreless') {
      return { limitG: 115, warnG: 98 };
    }
    if (motorId === '716_coreless') {
      return { limitG: 56, warnG: 48 };
    }
    return { limitG: DRONE_SPECS.mtowLimitG, warnG: DRONE_SPECS.mtowWarnG };
  }

  function getActiveCadVisualToggles() {
    return simModeActive
      ? {
          guardsEnabled: savedCadState.guardsEnabled,
          payloadMode: savedCadState.payloadMode,
          tofEnabled: savedCadState.tofEnabled,
        }
      : {
          guardsEnabled: drone.guardsEnabled,
          payloadMode: drone.payloadMode,
          tofEnabled: drone.tofEnabled,
        };
  }

  const INSTANT_PROP_KEYS = new Set<keyof CadDesignParams>([
    'propProfile',
    'propBladeCount',
    'propPitchDeg',
    'propChordScale',
    'propHubBoreMm',
  ]);

  function isStockFrameGeometry(p: CadDesignParams): boolean {
    const keys = Object.keys(DEFAULT_CAD_PARAMS) as (keyof CadDesignParams)[];
    for (const k of keys) {
      if (INSTANT_PROP_KEYS.has(k)) continue;
      const a = p[k];
      const b = DEFAULT_CAD_PARAMS[k];
      if (typeof a === 'number' && typeof b === 'number') {
        if (Math.abs(a - b) > 1e-3) return false;
      } else if (a !== b) {
        return false;
      }
    }
    return true;
  }

  function getActiveCustomPropSpec(p: CadDesignParams = cadParams): CustomPropSpec {
    return {
      profile: p.propProfile,
      blades: p.propBladeCount,
      diameterMm: p.propDiameterMm,
      pitchDeg: p.propPitchDeg,
      chordScale: p.propChordScale,
      hubBoreMm: p.propHubBoreMm,
    };
  }

  function findMatchingPropPresetId(
    profile: PropProfile,
    blades: PropBladeCount,
    diameterMm: number
  ): PropPresetId | null {
    const match = PROP_PRESET_LIST.find(
      (pr) =>
        pr.profile === profile &&
        pr.blades === blades &&
        Math.abs(pr.diameterMm - diameterMm) < 0.5
    );
    return match ? match.id : null;
  }

  function buildSimConfigPatchFromCad(): Partial<SimConfig> {
    const toggles = getActiveCadVisualToggles();
    const m = drone.suite.metrics;
    const isStockGeo = isStockFrameGeometry(cadParams);
    const corePlaMassG =
      m.frame.estimatedMassG + m.skidCradle.estimatedMassG + m.canopy.estimatedMassG;
    const guardsPlaMassG = m.guards.estimatedMassG;
    const guardInnerDiaMm = drone.cadLayout.guardInnerR * 2;
    const mappedPayload: SimPayloadMode = toggles.payloadMode;

    return {
      motorId: cadHardware.motorId,
      thrustTrimScale: cadHardware.thrustTrimScale,
      propId: cadHardware.propId,
      customProp: getActiveCustomPropSpec(cadParams),
      filamentId: cadHardware.filamentId,
      batteryId: cadHardware.batteryId,
      initialSocPct: cadHardware.batteryId === 'cell_402030_250mah' ? 90 : 95,
      customBattery: { ...cadHardware.customBattery },
      extraPayloadGrams: cadHardware.extraPayloadGrams,
      wheelbaseMm: THREE.MathUtils.clamp(Math.round(cadParams.wheelbaseMm), 90, 160),
      hasPropGuards: toggles.guardsEnabled,
      fpvCameraTiltDeg: cadParams.camTiltDeg,
      payloadMode: mappedPayload,
      enableVl53l0x: toggles.tofEnabled && cadParams.includeVl53l0xProw,
      enableTfLuna: mappedPayload === 'lidar',
      enableOmniLidar: mappedPayload === 'omniLidar',
      customPrintedCoreMassGrams: isStockGeo ? undefined : corePlaMassG,
      customPrintedGuardsMassGrams: isStockGeo ? undefined : guardsPlaMassG,
      customGuardInnerDiaMm: isStockGeo ? undefined : guardInnerDiaMm,
    };
  }

  function escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getLiveBomContext(): LiveBomContext {
    const toggles = getActiveCadVisualToggles();
    return {
      cadParams,
      cadHardware,
      suite: drone.suite,
      stockPrintedMassById,
      guardsEnabled: toggles.guardsEnabled,
      canopyEnabled: simModeActive ? savedCadState.canopyEnabled : drone.canopyEnabled,
      tofEnabled: toggles.tofEnabled,
      payloadMode: toggles.payloadMode,
    };
  }

  function updateBOMTotals() {
    const ctx = getLiveBomContext();
    const activeItems = resolveAllLiveBomItems(ctx).filter((it) => it.isActive);
    const totalCost = activeItems.reduce((sum, it) => sum + it.costThb, 0);
    const totalWeight = Number(
      activeItems.reduce((sum, it) => sum + it.weightG, 0).toFixed(1)
    );

    const motor = getMotorPreset(cadHardware.motorId);
    const effProp = resolveEffectivePropSpec(cadHardware.propId, getActiveCustomPropSpec());
    const bat = resolveBatteryPreset(
      cadHardware.batteryId,
      BATTERY_PRESETS,
      cadHardware.customBattery
    );
    const fullV = bat.fullVolts ?? 4.2;
    const fullVoltBoost = Math.pow(fullV / 4.2, 1.65);
    const maxThrust =
      4 * motor.maxThrustGramsAt4v2 * effProp.thrustScale * cadHardware.thrustTrimScale * fullVoltBoost;
    const { limitG: mtowLimit, warnG: mtowWarn } = getMtowLimitsForMotor(
      cadHardware.motorId,
      cadParams.motorMountType
    );
    lastBomTotals = { costThb: totalCost, weightG: totalWeight, mtowLimitG: mtowLimit };
    const twr = maxThrust / Math.max(1, totalWeight);
    const overBudget = totalCost > DRONE_SPECS.budgetTargetThb;
    const weightState: 'ok' | 'warn' | 'danger' =
      totalWeight > mtowLimit
        ? 'danger'
        : totalWeight > mtowWarn
          ? 'warn'
          : 'ok';
    const costState: 'ok' | 'warn' | 'danger' =
      totalCost > 800 ? 'danger' : overBudget ? 'warn' : 'ok';

    if (!simModeActive) {
      elCost.textContent = overBudget ? `฿${totalCost} ⚠` : `฿${totalCost}`;
      elWeight.textContent =
        weightState === 'danger'
          ? `${totalWeight.toFixed(1)} g ⚠`
          : `${totalWeight.toFixed(1)} g`;
      elTwr.textContent = `${twr.toFixed(2)} : 1`;

      setStatusClass(pillCost, costState);
      setStatusClass(pillWeight, weightState);
      setStatusClass(pillTwr, twr < 1.55 ? 'danger' : twr < 1.72 ? 'warn' : 'ok');
    }

    // Cost meter & color feedback
    elBomCostLabel.textContent = `฿${totalCost} / ฿${DRONE_SPECS.budgetTargetThb}`;
    elBomCostLabel.classList.remove('green', 'amber', 'red');
    elBomCostLabel.classList.add(costState === 'danger' ? 'red' : costState === 'warn' ? 'amber' : 'green');
    elBomCostBar.style.width = `${Math.min(100, (totalCost / DRONE_SPECS.budgetTargetThb) * 100)}%`;
    elBomCostBar.classList.remove('green', 'amber', 'red');
    elBomCostBar.classList.add(costState === 'danger' ? 'red' : costState === 'warn' ? 'amber' : 'green');

    // Weight MTOW meter & color feedback
    elBomWeightTitle.textContent = `น้ำหนักบินรวม (MTOW ≤ ${mtowLimit}g)`;
    elBomWeightLabel.textContent = `${totalWeight.toFixed(1)}g / ${mtowLimit}g MTOW`;
    elBomWeightLabel.classList.remove('cyan', 'amber', 'red');
    elBomWeightLabel.classList.add(weightState === 'danger' ? 'red' : weightState === 'warn' ? 'amber' : 'cyan');
    elBomWeightBar.style.width = `${Math.min(100, (totalWeight / mtowLimit) * 100)}%`;
    elBomWeightBar.classList.remove('cyan', 'amber', 'red');
    elBomWeightBar.classList.add(weightState === 'danger' ? 'red' : weightState === 'warn' ? 'amber' : 'cyan');

    updateCadPerformanceCard(totalCost);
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
      toast: 'ติดตั้ง Part 5D: LDROBOT LD19 360° Omni LiDAR (47g + 2.9g Pod) — ⚠ เกิน MTOW มอเตอร์ 8520 แนะนำอัปเกรดชุด 1103 Brushless ในแท็บแต่งโครงสร้าง & ชิ้นส่วน CAD 3D!',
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
    refreshBomAndInspector();
    if (notify) showToast(payloadMeta[mode].toast);
  }

  function ensurePartEnabledForInspection(partId: string) {
    if (partId === 'extraPayload') return;
    if (partId === 'camPod' && drone.payloadMode !== 'camera') {
      setPayloadModeUI('camera', true);
    } else if (partId === 'lidarPod' && drone.payloadMode !== 'lidar') {
      setPayloadModeUI('lidar', true);
    } else if (partId === 'universalDeck' && drone.payloadMode !== 'deck') {
      setPayloadModeUI('deck', true);
    } else if (partId === 'omniLidarPod' && drone.payloadMode !== 'omniLidar') {
      setPayloadModeUI('omniLidar', true);
    } else if (partId === 'vl53l0x') {
      if (!cadParams.includeVl53l0xProw) {
        showToast('⚠ แท่นจมูก VL53L0X Prow ถูกปิดอยู่ใน Part 1 — เปิดสวิตช์แท่นจมูกในแท็บแต่ง CAD เพื่อติดตั้งบนลำ');
      } else if (!drone.tofEnabled) {
        drone.setTofVisible(true);
        $('tog-tof').classList.add('active');
        updateBOMTotals();
        showToast('เปิดแสดงเซนเซอร์เลเซอร์ VL53L0X บนหัวจมูก MainFrame แล้ว');
      }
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

  const elBomProfileSummary = $('bom-profile-summary');
  const bomFilterBtns = document.querySelectorAll<HTMLButtonElement>('#bom-filter-bar .bom-filter-btn');
  const elBomCntActive = $('bom-cnt-active');
  const elBomCntCustom = $('bom-cnt-custom');
  const elBomCntPrinted = $('bom-cnt-printed');
  const elBomCntAll = $('bom-cnt-all');
  const catAccentMap: Record<LiveBomItem['group'], string> = Object.fromEntries(
    BOM_CATEGORIES.map((c) => [c.id, c.accent])
  ) as Record<LiveBomItem['group'], string>;

  const isPrintableBomItem = (it: LiveBomItem): boolean =>
    it.group === 'printed' || (it.group === 'payload' && Boolean(it.stlExportMode)) || it.id === 'propellers';

  function buildBomGroupHead(
    icon: string,
    title: string,
    subtotalText: string,
    accent: string,
    inactive = false
  ): HTMLDivElement {
    const head = document.createElement('div');
    head.className = `bom-group-head${inactive ? ' inactive-head' : ''}`;
    head.style.setProperty('--group-accent', accent);
    head.innerHTML = `
      <span class="bom-group-title"><span class="bom-group-dot"></span>${icon} ${escapeHtml(title)}</span>
      <span class="bom-group-sub">${escapeHtml(subtotalText)}</span>
    `;
    return head;
  }

  function buildBomPartRow(item: LiveBomItem): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.className = `part-row${selectedPartId === item.id ? ' active' : ''}${item.isCustom && item.isActive ? ' is-custom' : ''}${!item.isActive ? ' disabled' : ''}`;
    btn.dataset.partId = item.id;
    btn.style.setProperty('--cat-accent', catAccentMap[item.group]);
    btn.title = `${item.titleTh} — ${item.specLine}`;

    let badgeHtml = '';
    if (!item.isActive && item.statusTag) {
      const cls = item.statusTag === 'ไม่มีแท่น' ? 'warn' : 'off';
      badgeHtml = `<span class="bom-badge ${cls}">${escapeHtml(item.statusTag)}</span>`;
    } else if (item.isCustom) {
      badgeHtml = `<span class="bom-badge custom">แต่ง</span>`;
    } else if (item.isOwned) {
      badgeHtml = `<span class="bom-badge owned">มีแล้ว</span>`;
    } else if (item.statusTag) {
      badgeHtml = `<span class="bom-badge off">${escapeHtml(item.statusTag)}</span>`;
    }

    const priceCls = item.costThb === 0 ? 'part-price zero' : 'part-price';
    btn.innerHTML = `
      <div class="part-row-main">
        <div class="part-row-top">
          <span class="part-row-name">${escapeHtml(item.titleTh)}</span>
          ${badgeHtml}
        </div>
        <div class="part-row-sub">${escapeHtml(item.specLine)}</div>
      </div>
      <div class="part-row-right">
        <div class="${priceCls}">฿${item.costThb}</div>
        <div class="part-weight">${item.weightG.toFixed(1)}g</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      if (drone.printBedMode) setPrintBedUI(false);
      ensurePartEnabledForInspection(item.id);
      selectPart(item.id, !item.isVirtual);
    });
    return btn;
  }

  function appendCategorizedBomGroups(items: LiveBomItem[]) {
    for (const cat of BOM_CATEGORIES) {
      const groupItems = items.filter((it) => it.group === cat.id);
      if (groupItems.length === 0) continue;
      const subCost = groupItems.reduce((s, it) => s + it.costThb, 0);
      const subW = groupItems.reduce((s, it) => s + it.weightG, 0);
      elPartsList.appendChild(
        buildBomGroupHead(cat.icon, cat.labelTh, `฿${subCost} • ${subW.toFixed(1)}g`, cat.accent)
      );
      for (const item of groupItems) {
        elPartsList.appendChild(buildBomPartRow(item));
      }
    }
  }

  function renderPartsList() {
    const prevScroll = elPartsList.scrollTop;
    const ctx = getLiveBomContext();
    const allItems = resolveAllLiveBomItems(ctx);
    const activeItems = allItems.filter((it) => it.isActive);
    const inactiveItems = allItems.filter((it) => !it.isActive);
    const activeCustomItems = activeItems.filter((it) => it.isCustom);
    const printableActive = activeItems.filter(isPrintableBomItem);
    const printableInactive = inactiveItems.filter(isPrintableBomItem);

    // Update filter pill counts & active state
    elBomCntActive.textContent = String(activeItems.length);
    elBomCntCustom.textContent = String(activeCustomItems.length);
    elBomCntPrinted.textContent = String(printableActive.length);
    elBomCntAll.textContent = String(allItems.length);
    bomFilterBtns.forEach((b) => {
      const id = b.dataset.bomFilter as BomFilterId;
      const isSelected = id === bomFilter;
      b.classList.toggle('active', isSelected);
      b.setAttribute('aria-selected', String(isSelected));
      if (id === 'custom') {
        b.classList.toggle('has-custom', activeCustomItems.length > 0);
      }
    });

    // Update slim live build profile summary line
    const isStockBuild =
      activeCustomItems.length === 0 &&
      ctx.payloadMode === 'none' &&
      ctx.guardsEnabled &&
      ctx.canopyEnabled &&
      !(ctx.tofEnabled && ctx.cadParams.includeVl53l0xProw);
    const motorShort =
      ctx.cadHardware.motorId === '1103_brushless'
        ? '1103 BL'
        : ctx.cadHardware.motorId.replace('_coreless', '');
    const labelText = isStockBuild
      ? 'Stock MICRO-X110'
      : `Custom X${Math.round(ctx.cadParams.wheelbaseMm)} • ${motorShort}`;
    const metaText =
      activeCustomItems.length > 0
        ? `${activeItems.length} ชิ้น • แต่ง ${activeCustomItems.length}`
        : `${activeItems.length} ชิ้นใช้งาน`;
    elBomProfileSummary.classList.toggle('is-custom', !isStockBuild);
    elBomProfileSummary.innerHTML = `
      <span class="bom-profile-label">${escapeHtml(labelText)}</span>
      <span class="bom-profile-meta">${escapeHtml(metaText)}</span>
    `;

    elPartsList.innerHTML = '';

    if (bomFilter === 'active') {
      appendCategorizedBomGroups(activeItems);
      if (inactiveItems.length > 0) {
        const moreBtn = document.createElement('button');
        moreBtn.className = 'bom-show-more-btn';
        moreBtn.type = 'button';
        moreBtn.textContent = `➕ ดูโมดูลเสริมที่ยังไม่ติดตั้ง (${inactiveItems.length} ชิ้น)`;
        moreBtn.addEventListener('click', () => {
          bomFilter = 'all';
          renderPartsList();
          const inactiveHead = elPartsList.querySelector('.bom-group-head.inactive-head');
          inactiveHead?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        elPartsList.appendChild(moreBtn);
      }
    } else if (bomFilter === 'custom') {
      if (activeCustomItems.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'bom-empty-state';
        empty.innerHTML = `
          <strong>ใช้ค่ามาตรฐาน Stock X110 ทั้งหมด</strong>
          ยังไม่พบชิ้นส่วนที่ปรับแต่งจากค่าโรงงาน<br/>
          ลองปรับโครงสร้าง มอเตอร์ ใบพัด หรือแบตเตอรี่ในแถบด้านซ้ายได้เลยครับ
        `;
        elPartsList.appendChild(empty);
      } else {
        appendCategorizedBomGroups(activeCustomItems);
      }
    } else if (bomFilter === 'printed') {
      const subCost = printableActive.reduce((s, it) => s + it.costThb, 0);
      const subW = printableActive.reduce((s, it) => s + it.weightG, 0);
      elPartsList.appendChild(
        buildBomGroupHead(
          '🖨',
          `ไฟล์ .STL ที่ใช้งาน (${printableActive.length})`,
          `฿${subCost} • ${subW.toFixed(1)}g`,
          '#38bdf8'
        )
      );
      for (const item of printableActive) {
        elPartsList.appendChild(buildBomPartRow(item));
      }
      if (printableInactive.length > 0) {
        elPartsList.appendChild(
          buildBomGroupHead(
            '➕',
            `ไฟล์ .STL เสริม / ปิดอยู่ (${printableInactive.length})`,
            'คลิกเพื่อเปิดดู',
            '#64748b',
            true
          )
        );
        for (const item of printableInactive) {
          elPartsList.appendChild(buildBomPartRow(item));
        }
      }
    } else {
      appendCategorizedBomGroups(activeItems);
      if (inactiveItems.length > 0) {
        elPartsList.appendChild(
          buildBomGroupHead(
            '➕',
            `โมดูลเสริม / ปิดอยู่ (${inactiveItems.length})`,
            'คลิกเพื่อเปิดติดตั้ง',
            '#64748b',
            true
          )
        );
        for (const item of inactiveItems) {
          elPartsList.appendChild(buildBomPartRow(item));
        }
      }
    }

    elPartsList.scrollTop = prevScroll;
  }

  bomFilterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = (btn.dataset.bomFilter as BomFilterId) || 'active';
      if (next === bomFilter) return;
      bomFilter = next;
      elPartsList.scrollTop = 0;
      renderPartsList();
    });
  });

  $('btn-copy-bom').addEventListener('click', () => {
    const ctx = getLiveBomContext();
    const items = resolveAllLiveBomItems(ctx);
    const text = formatBomChecklistText(
      items,
      ctx,
      lastBomTotals.costThb,
      lastBomTotals.weightG,
      lastBomTotals.mtowLimitG
    );
    void copyTextToClipboard(
      text,
      `📋 คัดลอกรายการ BOM (${items.filter((i) => i.isActive).length} ชิ้น • ฿${lastBomTotals.costThb} • ${lastBomTotals.weightG.toFixed(1)}g) เรียบร้อย!`
    );
  });

  function refreshSelectedPartDetail() {
    const detailCard = $('part-detail');
    const detailCat = $('detail-cat');
    const detailCustomBadge = $('detail-custom-badge');
    const detailName = $('detail-name');
    const detailMetrics = $('detail-metrics');
    const detailBody = $('detail-body');
    const btnIsolate = $('btn-isolate');
    const btnCloseDetail = $('btn-close-detail');

    if (selectedPartId === 'extraPayload' && cadHardware.extraPayloadGrams <= 0.01) {
      selectedPartId = null;
      isolateMode = false;
      drone.setSelection(null, false);
    }

    const ctx = getLiveBomContext();
    const item = selectedPartId ? resolveLiveBomItem(selectedPartId, ctx) : null;

    if (!item) {
      selectedPartId = null;
      detailCard.classList.add('compact');
      detailCat.textContent = 'CAD INSPECTOR';
      detailCustomBadge.style.display = 'none';
      detailName.textContent = 'คลิกชิ้นส่วนบนโดรนหรือรายการเพื่อดูสเปก';
      detailMetrics.style.display = 'none';
      btnIsolate.style.display = 'none';
      btnIsolate.classList.remove('active');
      btnCloseDetail.style.display = 'none';
      detailBody.innerHTML = `<p class="hint-text">ดูสเปก CAD, Pinout และดาวน์โหลดไฟล์ .STL แยกชิ้น</p>`;
      return;
    }

    detailCard.classList.remove('compact');
    detailCat.textContent = item.categoryBadge;
    detailCustomBadge.style.display = item.isCustom ? 'inline-flex' : 'none';
    detailName.textContent = item.titleTh;
    detailMetrics.style.display = 'flex';
    btnCloseDetail.style.display = 'grid';

    if (item.isVirtual) {
      btnIsolate.style.display = 'none';
      btnIsolate.classList.remove('active');
    } else {
      btnIsolate.style.display = 'inline-block';
      btnIsolate.classList.toggle('active', isolateMode);
    }

    $('detail-price').textContent = item.costThb === 0 ? '฿0 (มีแล้ว/ฟรี)' : `~฿${item.costThb}`;
    $('detail-weight').textContent = `${item.weightG.toFixed(1)} g`;
    $('detail-qty').textContent = item.qty;

    const cadVerifyHtml = item.cadBadge
      ? `<div class="cad-verify-pill">✓ ${escapeHtml(item.cadBadge)}</div>`
      : '';
    const stlMode = item.stlExportMode;
    const stlBtnLabel =
      stlMode === 'propellers'
        ? 'ดาวน์โหลด .STL ชุดใบพัด 4 ชิ้น (2 CW + 2 CCW)'
        : 'ดาวน์โหลด .STL เฉพาะชิ้นนี้ (Z=0 Support OFF)';
    const singleStlBtnHtml = stlMode
      ? `<button id="btn-dl-single-part" class="btn btn-secondary detail-dl-btn">${stlBtnLabel}</button>`
      : '';

    detailBody.innerHTML = `
      ${cadVerifyHtml}
      <div class="detail-kv"><strong>สเปกวิศวกรรม (ค่าปัจจุบัน):</strong>${escapeHtml(item.spec)}</div>
      <div class="detail-kv"><strong>การต่อสาย / การยึดประกอบ:</strong>${escapeHtml(item.pinout)}</div>
      <div class="detail-kv"><strong>หมายเหตุ / เทคนิคพิมพ์ 3D:</strong>${escapeHtml(item.tips)}</div>
      ${singleStlBtnHtml}
    `;

    const singleBtn = document.getElementById('btn-dl-single-part');
    if (singleBtn && stlMode) {
      singleBtn.addEventListener('click', () => {
        const fname = drone.exportSTL(stlMode);
        showToast(`ดาวน์โหลด ${fname} เรียบร้อย (Manifold Watertight • Z=0)`);
      });
    }
  }

  function refreshBomAndInspector() {
    updateBOMTotals();
    renderPartsList();
    refreshSelectedPartDetail();
    const isBl =
      cadHardware.motorId === '1103_brushless' || cadParams.motorMountType === 'brushless';
    const panelRightEl = $('panel-right');
    panelRightEl.dataset.powertrain = isBl ? 'brushless' : 'coreless';
    panelRightEl.dataset.motorWires = String(drone.wiringGroup.userData.wiresPerMotor ?? (isBl ? 3 : 2));
    panelRightEl.dataset.motorWireTotal = String(drone.wiringGroup.userData.motorWireCount ?? (isBl ? 12 : 8));
    syncSavedSlotActiveClasses();
  }

  function selectPart(partId: string | null, focusCamera = false) {
    selectedPartId = selectedPartId === partId && !focusCamera ? null : partId;
    if (!selectedPartId) isolateMode = false;

    const item = selectedPartId ? resolveLiveBomItem(selectedPartId, getLiveBomContext()) : null;
    if (!item || item.isVirtual) {
      isolateMode = false;
      drone.setSelection(null, false);
    } else {
      drone.setSelection(selectedPartId, isolateMode);
    }

    renderPartsList();
    refreshSelectedPartDetail();

    if (focusCamera && item && !item.isVirtual && item.cameraPos && item.cameraTarget) {
      animateCameraTo(item.cameraPos, item.cameraTarget, 0.7);
    }
  }

  $('btn-isolate').addEventListener('click', (e) => {
    if (!selectedPartId || selectedPartId === 'extraPayload') return;
    isolateMode = !isolateMode;
    (e.currentTarget as HTMLElement).classList.toggle('active', isolateMode);
    drone.setSelection(selectedPartId, isolateMode);
  });

  $('btn-close-detail').addEventListener('click', () => {
    selectPart(null, false);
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
    refreshBomAndInspector();
  });

  $('tog-guards').addEventListener('click', (e) => {
    const next = !drone.guardsEnabled;
    drone.setGuardsVisible(next);
    (e.currentTarget as HTMLElement).classList.toggle('active', next);
    refreshBomAndInspector();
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
    refreshBomAndInspector();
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
    if (next) {
      const isBl =
        cadHardware.motorId === '1103_brushless' || cadParams.motorMountType === 'brushless';
      showToast(
        isBl
          ? '⚡ แนวเดินสาย 3 เฟส (4×3 = 12 เส้น: U ส้ม / V ฟ้า / W เงิน + 4 สาย DShot/PWM + BT2.0)'
          : '🔌 แนวเดินสาย Coreless 2 สาย (4×2 = 8 เส้น: แดง/น้ำเงิน CW • ขาว/ดำ CCW + PH2.0)'
      );
    }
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
    dot.dataset.colorId = c.id;
    dot.title = `${c.nameTh} (${c.name})`;
    dot.style.background = `#${c.hex.toString(16).padStart(6, '0')}`;
    dot.addEventListener('click', () => {
      swatchWrap.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
      dot.classList.add('active');
      drone.setFilamentColor(c.id);
      syncSavedSlotActiveClasses();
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

  // 5-Tab Engineering Guide Modal (Dynamic Coreless 2-Wire <-> Brushless 3-Wire 4-in-1 ESC!)
  const guideModal = $('schematic-modal');
  const tbody = $('pinout-tbody');
  const guideModeBtns = document.querySelectorAll<HTMLButtonElement>('#guide-mode-bar .guide-mode-btn');
  const elGuideModeHint = $('guide-mode-hint');
  const elAsmCoreless = $('assembly-steps-coreless');
  const elAsmBrushless = $('assembly-steps-brushless');
  const elSchCoreless = $('schematic-box-coreless');
  const elSchBrushless = $('schematic-box-brushless');
  const elSolCoreless = $('solder-steps-coreless');
  const elSolBrushless = $('solder-steps-brushless');

  function renderGuideForMode(mode: 'coreless' | 'brushless') {
    const isBl = mode === 'brushless';
    const buildIsBl =
      cadHardware.motorId === '1103_brushless' || cadParams.motorMountType === 'brushless';
    guideModeBtns.forEach((b) => b.classList.toggle('active', b.dataset.guideMode === mode));
    elGuideModeHint.textContent =
      isBl === buildIsBl
        ? `ผังชุดขับ (ตรงกับลำที่แต่งอยู่):`
        : `ผังชุดขับ (โหมดเปรียบเทียบ):`;

    elAsmCoreless.style.display = isBl ? 'none' : 'flex';
    elAsmBrushless.style.display = isBl ? 'flex' : 'none';
    elSchCoreless.style.display = isBl ? 'none' : 'block';
    elSchBrushless.style.display = isBl ? 'block' : 'none';
    elSolCoreless.style.display = isBl ? 'none' : 'flex';
    elSolBrushless.style.display = isBl ? 'flex' : 'none';

    const rows = isBl ? WIRING_CONNECTIONS_BRUSHLESS : WIRING_CONNECTIONS;
    tbody.innerHTML = '';
    rows.forEach((row) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><span class="sig-dot" style="background:${row.color}"></span>${row.signal}</td>
        <td><span class="pin-badge">${row.espPin}</span></td>
        <td>${row.target}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  guideModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      renderGuideForMode(btn.dataset.guideMode === 'brushless' ? 'brushless' : 'coreless');
    });
  });
  renderGuideForMode('coreless');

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

  $('btn-schematic').addEventListener('click', () => {
    const isBl =
      cadHardware.motorId === '1103_brushless' || cadParams.motorMountType === 'brushless';
    renderGuideForMode(isBl ? 'brushless' : 'coreless');
    guideModal.style.display = 'grid';
  });
  $('btn-close-modal').addEventListener('click', () => (guideModal.style.display = 'none'));
  guideModal.addEventListener('click', (e) => {
    if (e.target === guideModal) guideModal.style.display = 'none';
  });

  // Multi-STL & .3MF Support-Free Export Modal
  const stlModal = $('stl-modal');
  function refreshStlModalMetrics() {
    const m = drone.suite.metrics;
    const p = drone.cadParams;
    const ps = getActiveCustomPropSpec(cadParams);
    const filament = getFilamentPreset(cadHardware.filamentId);
    const massScale = filament.massScale;
    const matShort = cadHardware.filamentId === 'hyper_pla' ? 'Hyper PLA' : filament.labelEn;
    const isCustom = !isDefaultCadParams(cadParams) || !isDefaultCadHardware(cadHardware);
    const bb11 = drone.suite.printSolids.fullPlate11.boundingBox();
    const span11X = Math.round(bb11.max[0] - bb11.min[0]);
    const span11Y = Math.round(bb11.max[1] - bb11.min[1]);
    const total11Mass = ((m.plate.estimatedMassG + m.payloadKit.estimatedMassG) * massScale).toFixed(1);
    const total11Tris = m.plate.triangles + m.payloadKit.triangles;
    const propProfileTag = ps.profile === 'low_noise' ? 'Low-Noise 🔇' : 'Standard';

    const banner = $('stl-custom-banner');
    if (isCustom) {
      banner.style.display = 'block';
      const mountLabel =
        p.motorMountType === 'brushless'
          ? `Brushless 4×M2 (BCD ${p.brushlessBcdMm}mm)`
          : `Coreless Ø${p.motorBoreDiaMm.toFixed(1)}mm`;
      const suffixNote = !isStockFrameGeometry(cadParams)
        ? ` • ชื่อไฟล์โครงจะต่อท้าย _Custom_${Math.round(p.wheelbaseMm)}mm อัตโนมัติ`
        : '';
      banner.textContent = `📐 โหมดปรับแต่ง CAD 3D: ฐานล้อ ${Math.round(p.wheelbaseMm)}mm • ${mountLabel} • ใบ ${Math.round(ps.diameterMm)}mm ${ps.blades}B ${propProfileTag} • ${matShort}${suffixNote}`;
    } else {
      banner.style.display = 'none';
    }

    $('stl-meta-3mf').textContent = `Lossless Manifold 3MF • 11 ชิ้น • ${total11Tris.toLocaleString()} Tris • ~${total11Mass}g • ${span11X}×${span11Y}mm (Support OFF)`;
    $('stl-meta-plate').textContent = `Binary STL • ${m.plate.triangles.toLocaleString()} Tris • ${(m.plate.estimatedMassG * massScale).toFixed(1)}g ${matShort} • ${Math.round(m.plate.bboxMm.sizeX)}×${Math.round(m.plate.bboxMm.sizeY)}mm`;
    $('stl-meta-frame').textContent = `${p.motorMountType === 'brushless' ? `Brushless BCD ${p.brushlessBcdMm}mm` : `Coreless Ø${p.motorBoreDiaMm.toFixed(1)}mm`} • ${(m.frame.estimatedMassG * massScale).toFixed(1)}g • ${m.frame.triangles.toLocaleString()} Tris`;
    $('stl-meta-skidCradle').textContent = `รังแบต ${p.batteryBayWidthMm.toFixed(0)}×${p.batteryBayLengthMm.toFixed(0)}mm • ${(m.skidCradle.estimatedMassG * massScale).toFixed(1)}g • ${m.skidCradle.triangles.toLocaleString()} Tris`;
    $('stl-meta-canopy').textContent = `สูงภายใน ${p.canopyClearanceMm.toFixed(0)}mm • ${(m.canopy.estimatedMassG * massScale).toFixed(1)}g • ${m.canopy.triangles.toLocaleString()} Tris`;
    $('stl-meta-guards').textContent = `ใบ ${Math.round(p.propDiameterMm)}mm • ${p.guardArchCount} ซุ้ม • ${(m.guards.estimatedMassG * massScale).toFixed(1)}g • ${m.guards.triangles.toLocaleString()} Tris`;
    $('stl-meta-propellers').textContent = `4 ใบ (2×CW + 2×CCW) • ${Math.round(ps.diameterMm)}mm • ${ps.blades} แฉก • ${propProfileTag} • Pitch ${Math.round(ps.pitchDeg)}° • Chord ${Math.round(ps.chordScale * 100)}% • แกน Ø${ps.hubBoreMm.toFixed(1)}mm`;
    $('stl-badge-propellers').textContent = ps.profile === 'low_noise' ? '🔇 .STL' : '4× .STL';
    $('stl-meta-payloadKit').textContent = `รวม 5A/5B/5C/5D • ${(m.payloadKit.estimatedMassG * massScale).toFixed(1)}g • ${m.payloadKit.triangles.toLocaleString()} Tris • Support OFF`;
    $('stl-meta-camPod').textContent = `${p.camWidthMm.toFixed(0)}mm Cam • ${(m.camPod.estimatedMassG * massScale).toFixed(1)}g • ${m.camPod.triangles.toLocaleString()} Tris`;
    $('stl-meta-lidarPod').textContent = `TF-Luna 35×21mm • ${(m.lidarPod.estimatedMassG * massScale).toFixed(1)}g • ${m.lidarPod.triangles.toLocaleString()} Tris`;
    $('stl-meta-universalDeck').textContent = `${p.universalDeckSizeMm.toFixed(0)}mm Deck • ${(m.universalDeck.estimatedMassG * massScale).toFixed(1)}g • ${m.universalDeck.triangles.toLocaleString()} Tris`;
    $('stl-meta-omniLidarPod').textContent = `Span ${p.omniLidarSpanMm.toFixed(0)}mm • ${(m.omniLidarPod.estimatedMassG * massScale).toFixed(1)}g • ${m.omniLidarPod.triangles.toLocaleString()} Tris`;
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
  // 3B. Unified CAD 3D Structure + Propeller Studio + Propulsion & Power Customizer
  // ---------------------------------------------------------------------------
  const cadLeftTabBtns = document.querySelectorAll<HTMLElement>('#cad-left-tabs .cad-left-tab');
  const cadLeftPanes = document.querySelectorAll<HTMLElement>('#panel-left .cad-left-pane');
  const elCadStatus = $('cad-custom-status');
  const elCadBadge = $('cad-custom-badge');
  const cadPresetBtns = document.querySelectorAll<HTMLElement>('#cad-preset-grid .cad-preset-btn');

  // Sticky Live Flight Performance & Acoustic Dashboard DOM refs
  const elCadPerfDock = $('cad-perf-summary');
  const elCadPerfVerdict = $('cad-perf-verdict');
  const btnCadPerfDetail = $('btn-cad-perf-detail');
  const btnCadPerfCollapse = $('btn-cad-perf-collapse');
  const elCadPerfDrawer = $('cad-perf-drawer');
  const elCadMiniTwr = $('cad-mini-twr');
  const elCadMiniHover = $('cad-mini-hover');
  const elCadMiniFlight = $('cad-mini-flight');
  const elCadMiniNoise = $('cad-mini-noise');
  const elCadMiniMass = $('cad-mini-mass');

  const elCadPerfTwrBadge = $('cad-perf-twr-badge');
  const elCadDeltaTwr = $('cad-delta-twr');
  const elCadPerfMassPill = $('cad-perf-mass-pill');
  const elCadPerfMassText = $('cad-perf-mass-text');
  const elCadPerfHeadroom = $('cad-perf-headroom');
  const elCadPerfMassBar = $('cad-perf-mass-bar');
  const elCadPerfThrust = $('cad-perf-thrust');
  const elCadDeltaThrust = $('cad-delta-thrust');
  const elCadPerfHover = $('cad-perf-hover');
  const elCadBarHover = $('cad-bar-hover');
  const elCadPerfFlight = $('cad-perf-flight');
  const elCadDeltaFlight = $('cad-delta-flight');
  const elCadPerfCost = $('cad-perf-cost');
  const elCadDeltaCost = $('cad-delta-cost');
  const elCadNoiseCard = $('cad-noise-card');
  const elCadSumNoise = $('cad-sum-noise');
  const elCadDeltaNoise = $('cad-delta-noise');

  const elCadGTwrLbl = $('cad-g-twr-lbl');
  const elCadGTwrBar = $('cad-g-twr-bar');
  const elCadGResLbl = $('cad-g-res-lbl');
  const elCadGResBar = $('cad-g-res-bar');
  const elCadGAmpLbl = $('cad-g-amp-lbl');
  const elCadGAmpBar = $('cad-g-amp-bar');
  const elCadGTipGap = $('cad-g-tipgap');
  const btnCadPerfFly = $('btn-cad-perf-fly');

  const stockPerfBaseline = computeBuildSummary(createDefaultSimConfig());
  const STOCK_BOM_COST_THB = 375;
  let lastPerfSnapshot: SavedBuildMetricsSnapshot = {
    totalMassG: stockPerfBaseline.totalMassGrams,
    twrMax: stockPerfBaseline.twrMax,
    estFlightMin: stockPerfBaseline.estHoverFlightMin,
    costThb: STOCK_BOM_COST_THB,
    isBench: false,
  };
  let cadPerfMini = false;
  let cadPerfDetailOpen = false;

  btnCadPerfCollapse.addEventListener('click', () => {
    cadPerfMini = !cadPerfMini;
    elCadPerfDock.classList.toggle('is-mini', cadPerfMini);
    btnCadPerfCollapse.textContent = cadPerfMini ? '▾' : '▴';
    btnCadPerfDetail.style.display = cadPerfMini ? 'none' : 'inline-flex';
  });

  btnCadPerfDetail.addEventListener('click', () => {
    cadPerfDetailOpen = !cadPerfDetailOpen;
    elCadPerfDrawer.style.display = cadPerfDetailOpen ? 'flex' : 'none';
    btnCadPerfDetail.classList.toggle('active', cadPerfDetailOpen);
    btnCadPerfDetail.textContent = cadPerfDetailOpen ? 'มิเตอร์ ▴' : 'มิเตอร์ ▾';
  });

  // Clicking the mini ticker expands the KPI dashboard right back open!
  $('cad-perf-mini-strip').addEventListener('click', () => {
    if (!cadPerfMini) return;
    cadPerfMini = false;
    elCadPerfDock.classList.remove('is-mini');
    btnCadPerfCollapse.textContent = '▴';
    btnCadPerfDetail.style.display = 'inline-flex';
  });

  // Propeller Studio DOM refs (CAD 3D Mode Only!)
  const elCadPropStudio = $('cad-prop-studio');
  const elCadPropLiveBadge = $('cad-prop-live-badge');
  const propProfileBtns = document.querySelectorAll<HTMLElement>('#cad-prop-profile [data-prop-profile]');
  const elCadPropProfileNote = $('cad-prop-profile-note');
  const propBladeBtns = document.querySelectorAll<HTMLElement>('#cad-prop-blades [data-prop-blades]');
  const elCadValPropBlades = $('cad-val-prop-blades');
  const slCadPropPitch = $<HTMLInputElement>('cad-prop-pitch');
  const elCadValPropPitch = $('cad-val-prop-pitch');
  const slCadPropChord = $<HTMLInputElement>('cad-prop-chord');
  const elCadValPropChord = $('cad-val-prop-chord');
  const propBoreBtns = document.querySelectorAll<HTMLElement>('#cad-prop-bore [data-prop-bore]');
  const elCadValPropBore = $('cad-val-prop-bore');
  const elCadGuardPropSync = $('cad-guard-prop-sync');

  // Propulsion, Battery & Filament Material DOM refs
  const selCadMotor = $<HTMLSelectElement>('cad-motor-select');
  const elCadMotorDesc = $('cad-motor-desc');
  const slCadThrustTrim = $<HTMLInputElement>('cad-thrust-trim');
  const elCadValThrustTrim = $('cad-val-thrust-trim');
  const selCadProp = $<HTMLSelectElement>('cad-prop-select');
  const selCadFilament = $<HTMLSelectElement>('cad-filament-select');
  const elCadFilamentDesc = $('cad-filament-desc');
  const selCadBattery = $<HTMLSelectElement>('cad-battery-select');
  const elCadBatteryDesc = $('cad-battery-desc');
  const boxCadCustomBat = $('cad-custom-bat-box');
  const slCadCustomMah = $<HTMLInputElement>('cad-custom-mah');
  const elCadValCustomMah = $('cad-val-custom-mah');
  const slCadCustomCRate = $<HTMLInputElement>('cad-custom-crate');
  const elCadValCustomCRate = $('cad-val-custom-crate');
  const btnCadChemLipo = $('cad-chem-lipo');
  const btnCadChemLihv = $('cad-chem-lihv');
  const slCadExtraPayload = $<HTMLInputElement>('cad-extra-payload');
  const elCadValExtraPayload = $('cad-val-extra-payload');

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
  populateSelectOptions(selCadMotor, MOTOR_PRESET_LIST);
  populateSelectOptions(selCadProp, PROP_PRESET_LIST);
  populateSelectOptions(selCadFilament, FILAMENT_PRESET_LIST);
  populateSelectOptions(selCadBattery, BATTERY_PRESET_LIST);

  function updateCadPerformanceCard(bomCostThb: number) {
    const previewCfg: SimConfig = {
      ...createDefaultSimConfig(),
      ...buildSimConfigPatchFromCad(),
    };
    const summary = computeBuildSummary(previewCfg);
    const motor = getMotorPreset(cadHardware.motorId);
    const effProp = resolveEffectivePropSpec(cadHardware.propId, getActiveCustomPropSpec());
    const bat = resolveBatteryPreset(
      cadHardware.batteryId,
      BATTERY_PRESETS,
      cadHardware.customBattery
    );
    const { limitG, warnG } = getMtowLimitsForMotor(
      cadHardware.motorId,
      cadParams.motorMountType
    );

    const massG = summary.totalMassGrams;
    lastPerfSnapshot = {
      totalMassG: Number(massG.toFixed(1)),
      twrMax: Number(summary.twrMax.toFixed(2)),
      estFlightMin: Number(summary.estHoverFlightMin.toFixed(1)),
      costThb: Math.round(bomCostThb),
      isBench: Boolean(bat.isBenchSupply),
    };
    const headroomG = limitG - massG;
    const overMtow = massG > limitG;
    const nearMtow = !overMtow && massG > warnG;
    const hoverPct = Math.round(summary.hoverThrottlePct);
    const reservePct = Math.max(0, 100 - hoverPct);
    const peakAmps = 4 * motor.maxAmpsEach * effProp.currentScale * cadHardware.thrustTrimScale;
    const ampRatioPct = bat.isBenchSupply
      ? Math.min(100, (peakAmps / 20) * 100)
      : (peakAmps / Math.max(0.1, bat.maxContAmps)) * 100;
    const batUnderRated = !bat.isBenchSupply && peakAmps > bat.maxContAmps * 1.05;

    // Helper for clean delta badges vs Stock X110
    const setDelta = (el: HTMLElement, text: string, tone: '' | 'good' | 'warn' | 'bad') => {
      el.textContent = text;
      el.classList.remove('good', 'warn', 'bad');
      if (tone) el.classList.add(tone);
    };

    const setTone = (el: HTMLElement, tone: 'cyan' | 'green' | 'amber' | 'red') => {
      el.classList.remove('cyan', 'green', 'amber', 'red');
      el.classList.add(tone);
    };

    // Overall flight verdict pill & dock status border
    let verdictText = 'สมดุลดี';
    let verdictCls: 'ok' | 'great' | 'warn' | 'danger' = 'ok';
    if (summary.propOverlap) {
      verdictText = '⚠ ใบพัดชนกัน';
      verdictCls = 'danger';
    } else if (overMtow) {
      verdictText = '⚠ เกิน MTOW';
      verdictCls = 'danger';
    } else if (batUnderRated) {
      verdictText = '⚠ แบตจ่ายไม่พอ';
      verdictCls = 'danger';
    } else if (summary.twrMax < 1.35) {
      verdictText = '⚠ แรงยกต่ำ';
      verdictCls = 'danger';
    } else if (summary.twrMax >= 3.0) {
      verdictText = '🚀 แรงมาก';
      verdictCls = 'great';
    } else if (summary.twrMax >= 2.2) {
      verdictText = '⚡ คล่องตัวสูง';
      verdictCls = 'great';
    } else if (summary.twrMax >= 1.75) {
      verdictText = nearMtow ? '⚖ ใกล้ MTOW' : '✓ สมดุลดี';
      verdictCls = nearMtow ? 'warn' : 'ok';
    } else {
      verdictText = '⚖ บินนุ่ม/หนัก';
      verdictCls = 'warn';
    }
    elCadPerfVerdict.textContent = verdictText;
    elCadPerfVerdict.className = `cad-perf-verdict ${verdictCls}`;
    elCadPerfDock.classList.toggle('warn', verdictCls === 'warn');
    elCadPerfDock.classList.toggle('danger', verdictCls === 'danger');

    // Tile 1: TWR
    const twrTone =
      summary.twrMax < 1.55
        ? 'red'
        : summary.twrMax < 1.75
          ? 'amber'
          : summary.twrMax >= 2.25
            ? 'green'
            : 'cyan';
    elCadPerfTwrBadge.textContent = `${summary.twrMax.toFixed(2)}:1`;
    setTone(elCadPerfTwrBadge, twrTone);
    const dTwr = summary.twrMax - stockPerfBaseline.twrMax;
    if (Math.abs(dTwr) < 0.03) setDelta(elCadDeltaTwr, 'เทียบ Stock', '');
    else setDelta(elCadDeltaTwr, `${dTwr > 0 ? '+' : ''}${dTwr.toFixed(2)} vs X110`, dTwr > 0 ? 'good' : dTwr < -0.25 ? 'bad' : 'warn');

    // Tile 2: Max Thrust
    elCadPerfThrust.textContent = `${summary.maxThrustGrams.toFixed(1)}g`;
    const dThrust = summary.maxThrustGrams - stockPerfBaseline.maxThrustGrams;
    if (Math.abs(dThrust) < 1.0) setDelta(elCadDeltaThrust, 'มาตรฐาน', '');
    else setDelta(elCadDeltaThrust, `${dThrust > 0 ? '+' : ''}${Math.round(dThrust)}g`, dThrust > 0 ? 'good' : 'warn');

    // Tile 3: Hover Throttle + inline mini bar
    const hoverTone =
      hoverPct > 80 ? 'red' : hoverPct > 68 ? 'amber' : hoverPct <= 46 ? 'green' : 'cyan';
    elCadPerfHover.textContent = `${hoverPct}%`;
    setTone(elCadPerfHover, hoverTone);
    elCadBarHover.style.width = `${Math.min(100, Math.max(4, hoverPct))}%`;
    setTone(elCadBarHover, hoverTone);

    // Tile 4: Estimated Flight Time
    if (bat.isBenchSupply) {
      elCadPerfFlight.textContent = '∞ Bench';
      setDelta(elCadDeltaFlight, 'ไฟโต๊ะ 4.0V', 'good');
    } else {
      elCadPerfFlight.textContent = `~${summary.estHoverFlightMin.toFixed(1)} น.`;
      const dMin = summary.estHoverFlightMin - stockPerfBaseline.estHoverFlightMin;
      if (Math.abs(dMin) < 0.15) setDelta(elCadDeltaFlight, 'มาตรฐาน', '');
      else setDelta(elCadDeltaFlight, `${dMin > 0 ? '+' : ''}${dMin.toFixed(1)} น.`, dMin > 0 ? 'good' : dMin < -2.0 ? 'bad' : 'warn');
    }

    // Tile 5: Noise (1m)
    elCadNoiseCard.classList.remove('low-noise', 'loud');
    elCadSumNoise.textContent = `${summary.estHoverNoiseDbA.toFixed(1)} dB`;
    if (summary.noiseDeltaDbA <= -1.0) {
      elCadNoiseCard.classList.add('low-noise');
      setDelta(elCadDeltaNoise, `${summary.noiseDeltaDbA.toFixed(1)} dB 🔇`, 'good');
    } else if (summary.noiseDeltaDbA >= 1.5) {
      elCadNoiseCard.classList.add('loud');
      setDelta(elCadDeltaNoise, `+${summary.noiseDeltaDbA.toFixed(1)} dB`, 'warn');
    } else {
      setDelta(elCadDeltaNoise, 'ระดับปกติ', '');
    }

    // Tile 6: Budget Cost
    const costTone = bomCostThb > 800 ? 'red' : bomCostThb > DRONE_SPECS.budgetTargetThb ? 'amber' : 'green';
    elCadPerfCost.textContent = `฿${bomCostThb}`;
    setTone(elCadPerfCost, costTone);
    const dCost = bomCostThb - STOCK_BOM_COST_THB;
    if (dCost === 0) setDelta(elCadDeltaCost, 'มาตรฐาน', '');
    else setDelta(elCadDeltaCost, `${dCost > 0 ? '+' : ''}฿${dCost}`, dCost < 0 ? 'good' : dCost > 425 ? 'bad' : 'warn');

    // Slim MTOW Health Bar + Headroom
    const massTone = overMtow ? 'red' : nearMtow ? 'amber' : massG <= limitG * 0.6 ? 'green' : 'cyan';
    elCadPerfMassPill.classList.toggle('warn', nearMtow);
    elCadPerfMassPill.classList.toggle('danger', overMtow);
    const dMass = massG - stockPerfBaseline.totalMassGrams;
    const dMassStr = Math.abs(dMass) >= 0.2 ? ` (${dMass > 0 ? '+' : ''}${dMass.toFixed(1)}g)` : '';
    elCadPerfMassText.innerHTML = `น้ำหนัก <strong>${massG.toFixed(1)}g</strong> / ${limitG}g${escapeHtml(dMassStr)}`;
    elCadPerfHeadroom.textContent = overMtow
      ? `เกิน +${Math.abs(headroomG).toFixed(1)}g!`
      : `เหลือ +${headroomG.toFixed(1)}g`;
    elCadPerfMassBar.style.width = `${Math.min(100, (massG / Math.max(1, limitG)) * 100)}%`;
    setTone(elCadPerfMassBar, massTone);

    // Collapsed 1-Line Mini Ticker Sync
    elCadMiniTwr.textContent = `${summary.twrMax.toFixed(2)}:1`;
    setTone(elCadMiniTwr, twrTone);
    elCadMiniHover.textContent = `${hoverPct}%`;
    setTone(elCadMiniHover, hoverTone);
    elCadMiniFlight.textContent = bat.isBenchSupply ? '∞' : `~${summary.estHoverFlightMin.toFixed(1)}น.`;
    elCadMiniNoise.textContent = `${summary.estHoverNoiseDbA.toFixed(1)}dB`;
    elCadMiniNoise.classList.toggle('green', summary.noiseDeltaDbA <= -1.0);
    elCadMiniMass.textContent = `${massG.toFixed(1)}g`;
    setTone(elCadMiniMass, massTone);

    // Expandable Engineering Gauges Drawer
    const agilityLabel =
      summary.twrMax >= 3.2
        ? 'Acro / พุ่งแรง'
        : summary.twrMax >= 2.25
          ? 'คล่องตัวสูง'
          : summary.twrMax >= 1.75
            ? 'สมดุล'
            : summary.twrMax >= 1.45
              ? 'บินนุ่ม'
              : 'อืด/หนัก';
    elCadGTwrLbl.textContent = `${agilityLabel} (${summary.twrMax.toFixed(2)}:1)`;
    elCadGTwrLbl.className = twrTone === 'red' ? 'bad' : twrTone === 'amber' ? 'warn' : twrTone === 'green' ? 'good' : '';
    elCadGTwrBar.style.width = `${Math.min(100, Math.max(6, (summary.twrMax / 4.2) * 100))}%`;
    setTone(elCadGTwrBar, twrTone);

    elCadGResLbl.textContent = `เหลือ ${reservePct}% (ลอย ${hoverPct}%)`;
    elCadGResLbl.className = reservePct < 20 ? 'bad' : reservePct < 32 ? 'warn' : reservePct >= 50 ? 'good' : '';
    elCadGResBar.style.width = `${Math.min(100, Math.max(4, reservePct))}%`;
    setTone(elCadGResBar, hoverTone);

    if (bat.isBenchSupply) {
      elCadGAmpLbl.textContent = `${peakAmps.toFixed(1)}A / DC Bench`;
      elCadGAmpLbl.className = 'good';
      elCadGAmpBar.style.width = `${Math.min(100, ampRatioPct)}%`;
      setTone(elCadGAmpBar, 'green');
    } else {
      const pctRound = Math.round(ampRatioPct);
      elCadGAmpLbl.textContent = `${peakAmps.toFixed(1)}A / ${bat.maxContAmps.toFixed(1)}A (${pctRound}%)`;
      const ampTone = pctRound > 105 ? 'red' : pctRound > 82 ? 'amber' : pctRound <= 60 ? 'green' : 'cyan';
      elCadGAmpLbl.className = ampTone === 'red' ? 'bad' : ampTone === 'amber' ? 'warn' : ampTone === 'green' ? 'good' : '';
      elCadGAmpBar.style.width = `${Math.min(100, Math.max(4, ampRatioPct))}%`;
      setTone(elCadGAmpBar, ampTone);
    }

    const gap = drone.cadLayout.propTipGapMm;
    elCadGTipGap.classList.remove('warn', 'danger');
    if (gap <= 0) {
      elCadGTipGap.classList.add('danger');
      elCadGTipGap.textContent = `❌ ปลายใบชน ${gap.toFixed(1)}mm`;
    } else if (gap < 6) {
      elCadGTipGap.classList.add('warn');
      elCadGTipGap.textContent = `⚠ ปลายใบชิด +${gap.toFixed(1)}mm`;
    } else {
      elCadGTipGap.textContent = `✓ ปลายใบห่าง +${gap.toFixed(1)}mm`;
    }
  }

  function matchCadPresetId(p = cadParams, h = cadHardware): string | null {
    for (const preset of CAD_DESIGN_PRESETS) {
      const sameParams = (Object.keys(DEFAULT_CAD_PARAMS) as (keyof CadDesignParams)[]).every(
        (k) => {
          const a = p[k];
          const b = preset.params[k];
          return typeof a === 'number' && typeof b === 'number'
            ? Math.abs(a - b) < 1e-3
            : a === b;
        }
      );
      if (!sameParams) continue;
      const expectedHw = sanitizeCadHardware({
        ...DEFAULT_CAD_HARDWARE,
        ...preset.recommendedHardware,
        customBattery: {
          ...DEFAULT_CAD_HARDWARE.customBattery,
          ...(preset.recommendedHardware?.customBattery ?? {}),
        },
      });
      const sameHw =
        h.motorId === expectedHw.motorId &&
        Math.abs(h.thrustTrimScale - expectedHw.thrustTrimScale) < 1e-3 &&
        h.propId === expectedHw.propId &&
        h.filamentId === expectedHw.filamentId &&
        h.batteryId === expectedHw.batteryId &&
        Math.abs(h.extraPayloadGrams - expectedHw.extraPayloadGrams) < 1e-3;
      if (sameHw) return preset.id;
    }
    return null;
  }

  function getActiveCadProfileLabel(p = cadParams, h = cadHardware): string {
    const matchedId = matchCadPresetId(p, h);
    if (matchedId === 'stock_x110') return 'Stock X110';
    const matchedPreset = CAD_DESIGN_PRESETS.find((pr) => pr.id === matchedId);
    if (matchedPreset) return matchedPreset.labelTh;
    const mountTag =
      p.motorMountType === 'brushless'
        ? 'Brushless 4×M2'
        : getMotorPreset(h.motorId).id.split('_')[0];
    if (p.propProfile === 'low_noise') {
      return `Custom ${Math.round(p.wheelbaseMm)} • ${p.propBladeCount}B 🔇`;
    }
    return `Custom ${Math.round(p.wheelbaseMm)}mm • ${mountTag}`;
  }

  function syncCadPresetHighlight() {
    const matchedId = matchCadPresetId(cadParams, cadHardware);
    cadPresetBtns.forEach((b) => b.classList.toggle('active', b.dataset.cadPreset === matchedId));
    elCadBadge.textContent = getActiveCadProfileLabel(cadParams, cadHardware);
    syncSavedSlotActiveClasses();
  }

  // ---------------------------------------------------------------------------
  // 3B-ii. 5-Slot Saved Build Profiles (localStorage • Save / Load / Rename / Delete)
  // ---------------------------------------------------------------------------
  const elSavedSlotsCard = $('cad-saved-slots-card');
  const elSavedSlotsList = $('cad-saved-slots-list');
  const elSavedSlotsCount = $('cad-slots-count');
  const btnCadQuickSave = $('cad-btn-quick-save');

  let savedBuildSlots: (SavedBuildSlot | null)[] = loadSavedBuildSlots();
  let editingSlotIdx: number | null = null;
  let armedSlotAction: { idx: number; kind: 'save' | 'del' } | null = null;
  let armedSlotTimer: ReturnType<typeof setTimeout> | undefined;

  function clearArmedSlotAction() {
    armedSlotAction = null;
    if (armedSlotTimer) {
      clearTimeout(armedSlotTimer);
      armedSlotTimer = undefined;
    }
  }

  function armSlotAction(idx: number, kind: 'save' | 'del') {
    clearArmedSlotAction();
    armedSlotAction = { idx, kind };
    renderSavedBuildSlots();
    armedSlotTimer = setTimeout(() => {
      armedSlotAction = null;
      renderSavedBuildSlots();
    }, 3600);
  }

  function captureCurrentBuildSnapshot(): CurrentBuildSnapshot {
    const toggles = getActiveCadVisualToggles();
    return {
      params: sanitizeCadParams(cadParams),
      hardware: sanitizeCadHardware(cadHardware),
      payloadMode: toggles.payloadMode,
      guardsEnabled: toggles.guardsEnabled,
      canopyEnabled: simModeActive ? savedCadState.canopyEnabled : drone.canopyEnabled,
      tofEnabled: toggles.tofEnabled,
      filamentColorId: drone.currentCadFilamentId,
    };
  }

  function syncSavedSlotActiveClasses() {
    const cur = captureCurrentBuildSnapshot();
    elSavedSlotsList.querySelectorAll<HTMLElement>('.cad-slot-row.filled').forEach((row) => {
      const idx = Number(row.dataset.slotIdx);
      const isMatch = isBuildMatchingSlot(savedBuildSlots[idx] ?? null, cur);
      row.classList.toggle('active', isMatch);
      const tag = row.querySelector<HTMLElement>('.cad-slot-live-tag');
      if (tag) tag.style.display = isMatch ? 'inline-block' : 'none';
    });
  }

  function saveCurrentBuildToSlot(idx: number) {
    if (idx < 0 || idx >= SAVED_BUILD_SLOT_COUNT) return;
    clearArmedSlotAction();
    editingSlotIdx = null;
    const isOverwrite = Boolean(savedBuildSlots[idx]);
    const nextSlot = createSavedBuildSlot(
      idx,
      captureCurrentBuildSnapshot(),
      lastPerfSnapshot,
      savedBuildSlots[idx]
    );
    savedBuildSlots[idx] = nextSlot;
    const persisted = persistSavedBuildSlots(savedBuildSlots);
    renderSavedBuildSlots();
    showToast(
      persisted
        ? `💾 ${isOverwrite ? 'บันทึกทับ' : 'บันทึก'}ช่อง #${idx + 1} "${nextSlot.name}" เรียบร้อย!`
        : `⚠ บันทึกช่อง #${idx + 1} ชั่วคราว (เบราว์เซอร์ปิด localStorage)`
    );
  }

  function loadBuildFromSlot(idx: number) {
    const slot = savedBuildSlots[idx];
    if (!slot) return;
    clearArmedSlotAction();
    editingSlotIdx = null;
    if (drone.printBedMode) setPrintBedUI(false);

    cadHardware = sanitizeCadHardware(slot.hardware);
    if (slot.filamentColorId) {
      drone.setFilamentColor(slot.filamentColorId);
      swatchWrap.querySelectorAll<HTMLElement>('.swatch').forEach((s) => {
        s.classList.toggle('active', s.dataset.colorId === slot.filamentColorId);
      });
    }
    drone.applyCadHardwarePreview(cadHardware, cadHardware.filamentId !== 'hyper_pla');
    drone.rebuildPropellersForSpec(getActiveCustomPropSpec(sanitizeCadParams(slot.params)));
    syncCadHardwareUi(cadHardware);

    drone.setGuardsVisible(slot.guardsEnabled);
    $('tog-guards').classList.toggle('active', slot.guardsEnabled);
    drone.setCanopyVisible(slot.canopyEnabled);
    $('tog-canopy').classList.toggle('active', slot.canopyEnabled);
    drone.setTofVisible(slot.tofEnabled);
    $('tog-tof').classList.toggle('active', slot.tofEnabled);

    if (slot.payloadMode !== drone.payloadMode) {
      setPayloadModeUI(slot.payloadMode, false);
    }

    scheduleCadRebuild(
      { ...slot.params },
      true,
      `📂 โหลดช่อง #${idx + 1} "${slot.name}" (${slot.summaryLine}) เรียบร้อย!`
    );
    syncSavedSlotActiveClasses();
  }

  function deleteSavedBuildSlot(idx: number) {
    const prev = savedBuildSlots[idx];
    if (!prev) return;
    clearArmedSlotAction();
    if (editingSlotIdx === idx) editingSlotIdx = null;
    savedBuildSlots[idx] = null;
    persistSavedBuildSlots(savedBuildSlots);
    renderSavedBuildSlots();
    showToast(`🗑 ล้างข้อมูลช่อง #${idx + 1} ("${prev.name}") เรียบร้อย`);
  }

  function commitSlotRename(idx: number, rawName: string) {
    const slot = savedBuildSlots[idx];
    editingSlotIdx = null;
    if (!slot) {
      renderSavedBuildSlots();
      return;
    }
    const fallback = buildDefaultSlotName(idx, slot.params, slot.hardware, slot.payloadMode);
    const cleaned = sanitizeSlotName(rawName, fallback);
    const isCustom = cleaned !== fallback;
    savedBuildSlots[idx] = { ...slot, name: cleaned, customNamed: isCustom };
    persistSavedBuildSlots(savedBuildSlots);
    renderSavedBuildSlots();
    showToast(`✏️ เปลี่ยนชื่อช่อง #${idx + 1} เป็น "${cleaned}"`);
  }

  function renderSavedBuildSlots() {
    const usedCount = savedBuildSlots.filter(Boolean).length;
    elSavedSlotsCount.textContent = `${usedCount} / ${SAVED_BUILD_SLOT_COUNT} ช่อง`;
    btnCadQuickSave.textContent =
      usedCount < SAVED_BUILD_SLOT_COUNT
        ? `💾 บันทึกแบบปัจจุบันลงช่อง (${usedCount}/${SAVED_BUILD_SLOT_COUNT})`
        : `💾 บันทึกทับช่องที่เลือก (เต็ม ${SAVED_BUILD_SLOT_COUNT}/${SAVED_BUILD_SLOT_COUNT})`;

    const cur = captureCurrentBuildSnapshot();
    elSavedSlotsList.innerHTML = '';

    for (let i = 0; i < SAVED_BUILD_SLOT_COUNT; i++) {
      const slot = savedBuildSlots[i];
      const row = document.createElement('div');
      row.dataset.slotIdx = String(i);

      if (!slot) {
        row.className = 'cad-slot-row empty';
        row.title = `คลิกเพื่อบันทึกแบบปัจจุบันลงช่องที่ ${i + 1}`;
        row.innerHTML = `
          <div class="cad-slot-top" style="flex:1;">
            <span class="cad-slot-num">${i + 1}</span>
            <span class="cad-slot-empty-lbl">ช่องว่าง — กดบันทึกแบบปัจจุบัน</span>
          </div>
          <button type="button" class="cad-slot-save-pill" data-slot-action="save">💾 บันทึก</button>
        `;
        row.addEventListener('click', () => saveCurrentBuildToSlot(i));
        elSavedSlotsList.appendChild(row);
        continue;
      }

      const isMatch = isBuildMatchingSlot(slot, cur);
      const isEditing = editingSlotIdx === i;
      const isArmedSave = armedSlotAction?.idx === i && armedSlotAction.kind === 'save';
      const isArmedDel = armedSlotAction?.idx === i && armedSlotAction.kind === 'del';
      row.className = `cad-slot-row filled${isMatch ? ' active' : ''}`;
      const savedTime = formatSlotTimeTh(slot.savedAt);
      const flightTxt = slot.metrics.isBench ? '∞' : `~${slot.metrics.estFlightMin.toFixed(1)}น.`;

      if (isEditing) {
        const headWrap = document.createElement('div');
        headWrap.className = 'cad-slot-head';
        const topWrap = document.createElement('div');
        topWrap.className = 'cad-slot-top';
        topWrap.style.flex = '1';
        topWrap.innerHTML = `<span class="cad-slot-num">${i + 1}</span>`;
        const input = document.createElement('input');
        input.type = 'text';
        input.maxLength = 32;
        input.className = 'cad-slot-rename-input';
        input.value = slot.name;
        input.setAttribute('aria-label', `ตั้งชื่อช่องที่ ${i + 1}`);
        let settled = false;
        const finish = (save: boolean) => {
          if (settled) return;
          settled = true;
          if (save) commitSlotRename(i, input.value);
          else {
            editingSlotIdx = null;
            renderSavedBuildSlots();
          }
        };
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            finish(true);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            finish(false);
          }
        });
        input.addEventListener('blur', () => finish(true));
        topWrap.appendChild(input);

        const actions = document.createElement('div');
        actions.className = 'cad-slot-actions';
        const okBtn = document.createElement('button');
        okBtn.type = 'button';
        okBtn.className = 'cad-slot-btn';
        okBtn.textContent = '✓';
        okBtn.title = 'บันทึกชื่อ';
        okBtn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          finish(true);
        });
        actions.appendChild(okBtn);
        headWrap.append(topWrap, actions);
        row.append(headWrap);
        elSavedSlotsList.appendChild(row);
        requestAnimationFrame(() => {
          input.focus();
          input.select();
        });
        continue;
      }

      const head = document.createElement('div');
      head.className = 'cad-slot-head';

      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'cad-slot-main';
      titleBtn.title = `คลิกเพื่อโหลด "${slot.name}" • ${slot.summaryLine}${savedTime ? ` (บันทึกเมื่อ ${savedTime})` : ''}`;
      titleBtn.innerHTML = `
        <div class="cad-slot-top">
          <span class="cad-slot-num">${i + 1}</span>
          <span class="cad-slot-name">${escapeHtml(slot.name)}</span>
          <span class="cad-slot-live-tag" style="display:${isMatch ? 'inline-block' : 'none'};">ใช้อยู่</span>
        </div>
      `;
      titleBtn.addEventListener('click', () => loadBuildFromSlot(i));

      const actions = document.createElement('div');
      actions.className = 'cad-slot-actions';

      const btnOverwrite = document.createElement('button');
      btnOverwrite.type = 'button';
      btnOverwrite.className = `cad-slot-btn${isArmedSave ? ' armed-save' : ''}`;
      btnOverwrite.dataset.slotAction = 'overwrite';
      btnOverwrite.textContent = isArmedSave ? 'ทับ?' : '💾';
      btnOverwrite.title = isArmedSave
        ? 'กดซ้ำเพื่อยืนยันบันทึกทับช่องนี้'
        : `บันทึกทับช่อง #${i + 1} ด้วยแบบปัจจุบัน`;
      btnOverwrite.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isArmedSave) saveCurrentBuildToSlot(i);
        else armSlotAction(i, 'save');
      });

      const btnRename = document.createElement('button');
      btnRename.type = 'button';
      btnRename.className = 'cad-slot-btn';
      btnRename.dataset.slotAction = 'rename';
      btnRename.textContent = '✏️';
      btnRename.title = `ตั้งชื่อช่อง #${i + 1}`;
      btnRename.addEventListener('click', (e) => {
        e.stopPropagation();
        clearArmedSlotAction();
        editingSlotIdx = i;
        renderSavedBuildSlots();
      });

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = `cad-slot-btn del${isArmedDel ? ' armed-del' : ''}`;
      btnDel.dataset.slotAction = 'delete';
      btnDel.textContent = isArmedDel ? 'ลบ?' : '🗑';
      btnDel.title = isArmedDel ? 'กดซ้ำเพื่อยืนยันลบช่องนี้' : `ลบช่อง #${i + 1}`;
      btnDel.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isArmedDel) deleteSavedBuildSlot(i);
        else armSlotAction(i, 'del');
      });

      actions.append(btnOverwrite, btnRename, btnDel);
      head.append(titleBtn, actions);

      const detailsBtn = document.createElement('button');
      detailsBtn.type = 'button';
      detailsBtn.className = 'cad-slot-main';
      detailsBtn.title = titleBtn.title;
      detailsBtn.innerHTML = `
        <div class="cad-slot-spec">${escapeHtml(slot.summaryLine)}</div>
        <div class="cad-slot-metrics">
          <span class="cad-slot-metrics-left">
            <span>${slot.metrics.totalMassG.toFixed(1)}g</span>
            <span class="m-sep">•</span>
            <span class="m-twr">${slot.metrics.twrMax.toFixed(2)}:1</span>
            <span class="m-sep">•</span>
            <span>${escapeHtml(flightTxt)}</span>
          </span>
          <span class="m-cost">฿${slot.metrics.costThb}</span>
        </div>
      `;
      detailsBtn.addEventListener('click', () => loadBuildFromSlot(i));

      row.append(head, detailsBtn);
      elSavedSlotsList.appendChild(row);
    }
  }

  btnCadQuickSave.addEventListener('click', () => {
    const firstEmpty = savedBuildSlots.findIndex((s) => s === null);
    if (firstEmpty !== -1) {
      saveCurrentBuildToSlot(firstEmpty);
      elSavedSlotsCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      elSavedSlotsCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      showToast('💾 บันทึกครบ 5 ช่องแล้ว — กดปุ่ม 💾 ที่ช่องที่ต้องการบันทึกทับได้เลยครับ');
    }
  });

  renderSavedBuildSlots();

  function setCadLeftTab(tabId: string) {
    cadLeftTabBtns.forEach((b) => b.classList.toggle('active', b.dataset.cadTab === tabId));
    cadLeftPanes.forEach((p) => p.classList.toggle('active', p.id === tabId));
    elCadPerfDock.style.display = tabId === 'tab-cad-custom' ? 'flex' : 'none';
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
    showToast('📐 เข้าสู่โหมดปรับแต่งโครงสร้าง & ชิ้นส่วน CAD 3D — ปรับได้ครบทั้งลำแล้วกดทดลองบินได้ทันที!');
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

  function syncCadHardwareUi(h = cadHardware) {
    selCadMotor.value = h.motorId;
    const motor = getMotorPreset(h.motorId);
    const escTxt = motor.isBrushless ? ` + ESC ${motor.escDeltaGrams.toFixed(1)}g` : '';
    elCadMotorDesc.textContent = `${motor.massGramsEach.toFixed(1)}g/ตัว${escTxt} • แรงยก ${motor.maxThrustGramsAt4v2}g • ${motor.maxAmpsEach}A • Spool ${Math.round(motor.spoolTauSec * 1000)}ms`;

    const trimPct = Math.round(h.thrustTrimScale * 100);
    slCadThrustTrim.value = String(trimPct);
    elCadValThrustTrim.textContent = `${trimPct}%`;

    selCadProp.value = h.propId;

    selCadFilament.value = h.filamentId;
    const filament = getFilamentPreset(h.filamentId);
    elCadFilamentDesc.textContent = `${filament.labelEn} • ${filament.densityGcm3.toFixed(2)} g/cm³ • น้ำหนักโครง ${Math.round(filament.massScale * 100)}%`;

    const customBatOpt = selCadBattery.querySelector<HTMLOptionElement>('option[value="custom_pack"]');
    if (customBatOpt) {
      customBatOpt.textContent = resolveBatteryPreset(
        'custom_pack',
        BATTERY_PRESETS,
        h.customBattery
      ).labelTh;
    }
    selCadBattery.value = h.batteryId;
    const batSpec = resolveBatteryPreset(h.batteryId, BATTERY_PRESETS, h.customBattery);
    elCadBatteryDesc.textContent = batSpec.descTh;
    boxCadCustomBat.style.display = h.batteryId === 'custom_pack' ? 'flex' : 'none';

    slCadCustomMah.value = String(Math.round(h.customBattery.capacityMah));
    elCadValCustomMah.textContent = `${Math.round(h.customBattery.capacityMah)} mAh`;
    slCadCustomCRate.value = String(Math.round(h.customBattery.cRating));
    elCadValCustomCRate.textContent = `${Math.round(h.customBattery.cRating)} C`;
    const isLiHv = h.customBattery.fullVolts >= 4.3;
    btnCadChemLipo.classList.toggle('active', !isLiHv);
    btnCadChemLihv.classList.toggle('active', isLiHv);

    slCadExtraPayload.value = String(h.extraPayloadGrams);
    elCadValExtraPayload.textContent = `+${h.extraPayloadGrams.toFixed(1)} g`;

    syncCadPresetHighlight();
  }

  function syncCadCustomizerUi(p: CadDesignParams) {
    // Propeller Studio UI Sync (CAD 3D Mode Only)
    const isLowNoise = p.propProfile === 'low_noise';
    elCadPropStudio.classList.toggle('low-noise-active', isLowNoise);
    elCadPropLiveBadge.classList.toggle('low-noise', isLowNoise);
    elCadPropLiveBadge.textContent = `${Math.round(p.propDiameterMm)}mm • ${p.propBladeCount}B ${isLowNoise ? '🔇' : 'Std'}`;
    propProfileBtns.forEach((b) =>
      b.classList.toggle('active', b.dataset.propProfile === p.propProfile)
    );
    elCadPropProfileNote.classList.toggle('low-noise', isLowNoise);
    elCadPropProfileNote.textContent = isLowNoise
      ? 'ปลายใบโค้ง Scimitar + ขอบหยักลดลมวน: เสียงเบากว่า ~5.2 dBA • ประหยัดไฟบินนานขึ้น ~6%'
      : 'ใบทรงมาตรฐาน: แรงดีดคม ตอบสนองคันเร่งไว เหมาะบินคล่องตัวทั่วไป';
    propBladeBtns.forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.propBlades) === p.propBladeCount)
    );
    elCadValPropBlades.textContent = `${p.propBladeCount} แฉก`;
    slCadPropDia.value = String(p.propDiameterMm);
    $('cad-val-prop-dia').textContent = `${p.propDiameterMm.toFixed(1)} mm`;
    slCadPropPitch.value = String(Math.round(p.propPitchDeg));
    elCadValPropPitch.textContent = `${Math.round(p.propPitchDeg)}°`;
    const chordPct = Math.round(p.propChordScale * 100);
    slCadPropChord.value = String(chordPct);
    elCadValPropChord.textContent = `${chordPct}%`;
    propBoreBtns.forEach((b) =>
      b.classList.toggle('active', Math.abs(Number(b.dataset.propBore) - p.propHubBoreMm) < 0.06)
    );
    elCadValPropBore.textContent = `Ø${p.propHubBoreMm.toFixed(1)}mm`;
    elCadGuardPropSync.textContent = `ซิงก์อัตโนมัติกับใบพัด Ø${p.propDiameterMm.toFixed(1)}mm (วงใน Ø${(p.propDiameterMm + 2 * p.guardClearanceMm).toFixed(1)}mm • ปรับขนาดใบได้ใน Propeller Studio)`;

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

    syncCadPresetHighlight();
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
    const filament = getFilamentPreset(cadHardware.filamentId);
    const filamentTag = cadHardware.filamentId === 'hyper_pla' ? 'PLA' : filament.labelEn.split(' ')[0];
    const printedMass = (m.plate.estimatedMassG * filament.massScale).toFixed(1);
    const msTag = typeof elapsedMs === 'number' ? ` (${elapsedMs}ms)` : '';
    const quietTag = cadParams.propProfile === 'low_noise' ? ' • 🔇' : '';

    if (L.propTipGapMm < 0) {
      elCadStatus.classList.add('danger');
      elCadStatus.textContent = `⛔ ใบพัดซ้อนกัน ${L.propTipGapMm.toFixed(1)}mm! ขยาย Wheelbase หรือลด Prop Ø • ${printedMass}g ${filamentTag}`;
    } else if (drone.guardsEnabled && L.guardOverlapMm < 0) {
      elCadStatus.classList.add('warn');
      elCadStatus.textContent = `⚠ ขอบการ์ดใบพัดชนกัน (${L.guardOverlapMm.toFixed(1)}mm) — ขยาย Wheelbase หรือปิดการ์ด • ${printedMass}g`;
    } else if (L.propTipGapMm < 4.0) {
      elCadStatus.classList.add('warn');
      elCadStatus.textContent = `⚠ ระยะปลายใบแคบ +${L.propTipGapMm.toFixed(1)}mm • 0 Open Edges • ${printedMass}g ${filamentTag}${msTag}`;
    } else {
      elCadStatus.classList.add('ok');
      elCadStatus.textContent = `✓ Manifold 0 Open Edges • ${printedMass}g ${filamentTag} • Gap +${L.propTipGapMm.toFixed(1)}mm${quietTag}${msTag}`;
    }
  }

  let cadRebuildTimer: ReturnType<typeof setTimeout> | undefined;
  let cadRebuildGen = 0;

  async function executeCadRebuild(targetParams: CadDesignParams, gen: number, toastMsg?: string) {
    const t0 = performance.now();
    try {
      const nextSuite = isStockFrameGeometry(targetParams)
        ? await generateDroneCadSuite()
        : await generateCustomCadSuite(targetParams);
      if (gen !== cadRebuildGen) {
        disposeCadSuite(nextSuite);
        return;
      }
      const elapsedMs = Math.round(performance.now() - t0);
      drone.rebuildFromCadSuite(nextSuite);
      drone.rebuildPropellersForSpec(getActiveCustomPropSpec(cadParams));

      const plateTris = nextSuite.metrics.plate.triangles;
      const customTag = isDefaultCadParams(cadParams) ? 'OK' : 'Custom OK';
      $('hud-tris').textContent = `${(plateTris / 1000).toFixed(1)}k Tris • ${customTag}`;

      refreshBomAndInspector();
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

  /**
   * Instant (<5ms) 3D propeller mesh rebuild + live acoustic/physics/HUD refresh
   * WITHOUT stalling on a full Manifold frame CSG rebuild!
   */
  function applyInstantPropUpdate(patch: Partial<CadDesignParams>, toastMsg?: string) {
    cadParams = sanitizeCadParams({ ...cadParams, ...patch });
    const matchedPropId = findMatchingPropPresetId(
      cadParams.propProfile,
      cadParams.propBladeCount,
      cadParams.propDiameterMm
    );
    if (matchedPropId && matchedPropId !== cadHardware.propId) {
      cadHardware = sanitizeCadHardware({ ...cadHardware, propId: matchedPropId });
    }
    drone.rebuildPropellersForSpec(getActiveCustomPropSpec(cadParams));
    syncCadCustomizerUi(cadParams);
    syncCadHardwareUi(cadHardware);
    refreshBomAndInspector();
    refreshStlModalMetrics();
    updateCadStatusPill(false);
    if (toastMsg) showToast(toastMsg);
  }

  // Bind Propeller Studio Controls (Instant <5ms 3D Blade Preview + Live Acoustics!)
  propProfileBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextProfile = (btn.dataset.propProfile === 'low_noise' ? 'low_noise' : 'standard') as PropProfile;
      applyInstantPropUpdate(
        { propProfile: nextProfile },
        nextProfile === 'low_noise'
          ? '🔇 สลับเป็นใบพัด Stealth Low-Noise (ปลายโค้ง Scimitar + หยักลดลมวน • เงียบลง ~5.2 dBA)!'
          : '🌀 สลับเป็นใบพัด Standard (แรงดีดคม ตอบสนองไว)'
      );
    });
  });

  propBladeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const raw = Number(btn.dataset.propBlades);
      const nextBlades: PropBladeCount = raw === 4 ? 4 : raw === 3 ? 3 : 2;
      applyInstantPropUpdate(
        { propBladeCount: nextBlades },
        `🌀 ปรับจำนวนใบพัดเป็น ${nextBlades} แฉก (${cadParams.propProfile === 'low_noise' ? 'Low-Noise 🔇' : 'Standard'})`
      );
    });
  });

  slCadPropPitch.addEventListener('input', () => {
    applyInstantPropUpdate({ propPitchDeg: Number(slCadPropPitch.value) });
  });

  slCadPropChord.addEventListener('input', () => {
    applyInstantPropUpdate({ propChordScale: Number(slCadPropChord.value) / 100 });
  });

  propBoreBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const bore = Number(btn.dataset.propBore);
      applyInstantPropUpdate(
        { propHubBoreMm: bore },
        `🔩 ตั้งค่ารูแกนดุมใบพัด (Shaft Bore) เป็น Ø${bore.toFixed(1)}mm สำหรับ Export .STL`
      );
    });
  });

  // Bind all 4 CAD Structural + Hardware Presets
  cadPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const presetId = btn.dataset.cadPreset;
      const spec = CAD_DESIGN_PRESETS.find((pr) => pr.id === presetId);
      if (!spec) return;

      cadHardware = sanitizeCadHardware({
        ...DEFAULT_CAD_HARDWARE,
        ...spec.recommendedHardware,
        customBattery: {
          ...DEFAULT_CAD_HARDWARE.customBattery,
          ...(spec.recommendedHardware?.customBattery ?? {}),
        },
      });
      drone.applyCadHardwarePreview(cadHardware, true);
      drone.rebuildPropellersForSpec(getActiveCustomPropSpec(sanitizeCadParams(spec.params)));
      syncCadHardwareUi(cadHardware);

      const targetPayload: PayloadMode = spec.recommendedPayload ?? 'none';
      if (targetPayload !== drone.payloadMode) {
        setPayloadModeUI(targetPayload, false);
      }
      scheduleCadRebuild(spec.params, true, `📐 โหลดโครงสร้าง + ชุดขับ "${spec.labelTh}" เรียบร้อย (${spec.badge})`);
    });
  });

  // Bind Propulsion, Battery & Filament Controls (with Smart Two-Way CAD Sync!)
  selCadMotor.addEventListener('change', () => {
    const motorId = selCadMotor.value as MotorPresetId;
    const nextHubBore = motorId === '1103_brushless' ? 1.5 : motorId === '716_coreless' ? 0.8 : 1.0;
    cadHardware = sanitizeCadHardware({ ...cadHardware, motorId });
    cadParams = sanitizeCadParams({ ...cadParams, propHubBoreMm: nextHubBore });
    drone.applyCadHardwarePreview(cadHardware, false);
    drone.rebuildPropellersForSpec(getActiveCustomPropSpec(cadParams));
    syncCadCustomizerUi(cadParams);
    syncCadHardwareUi(cadHardware);

    let cadPatch: Partial<CadDesignParams> | null = null;
    if (motorId === '1103_brushless') {
      if (cadParams.motorMountType !== 'brushless') {
        cadPatch = { motorMountType: 'brushless', brushlessBcdMm: 9.0, propHubBoreMm: 1.5 };
      }
    } else {
      const targetBore =
        motorId === '716_coreless' ? 7.2 : motorId === '1020_coreless' ? 10.2 : 8.6;
      if (
        cadParams.motorMountType !== 'coreless' ||
        Math.abs(cadParams.motorBoreDiaMm - targetBore) > 0.05
      ) {
        cadPatch = { motorMountType: 'coreless', motorBoreDiaMm: targetBore, propHubBoreMm: nextHubBore };
      }
    }

    if (cadPatch) {
      scheduleCadRebuild(
        cadPatch,
        true,
        `⚡ เปลี่ยนมอเตอร์เป็น ${getMotorPreset(motorId).labelEn} + ปรับฐานยึด & แกนใบพัด Ø${nextHubBore.toFixed(1)}mm อัตโนมัติ!`
      );
    } else {
      refreshBomAndInspector();
      refreshStlModalMetrics();
      showToast(`⚡ เปลี่ยนชุดมอเตอร์: ${getMotorPreset(motorId).labelTh}`);
    }
  });

  slCadThrustTrim.addEventListener('input', () => {
    const pct = Number(slCadThrustTrim.value);
    cadHardware = sanitizeCadHardware({ ...cadHardware, thrustTrimScale: pct / 100 });
    elCadValThrustTrim.textContent = `${pct}%`;
    syncCadPresetHighlight();
    refreshBomAndInspector();
  });

  selCadProp.addEventListener('change', () => {
    const propId = selCadProp.value as PropPresetId;
    const preset = getPropPreset(propId);
    cadHardware = sanitizeCadHardware({ ...cadHardware, propId });
    cadParams = sanitizeCadParams({
      ...cadParams,
      propProfile: preset.profile,
      propBladeCount: preset.blades,
      propDiameterMm: preset.diameterMm,
      propPitchDeg: 22,
      propChordScale: 1.0,
    });
    drone.rebuildPropellersForSpec(getActiveCustomPropSpec(cadParams));
    syncCadCustomizerUi(cadParams);
    syncCadHardwareUi(cadHardware);

    if (Math.abs(drone.suite.params.propDiameterMm - preset.diameterMm) > 0.1) {
      scheduleCadRebuild(
        { propDiameterMm: preset.diameterMm },
        true,
        `🌀 เปลี่ยนใบพัด ${preset.labelEn} + ปรับขนาดการ์ด CAD เป็น ${preset.diameterMm}mm!`
      );
    } else {
      refreshBomAndInspector();
      refreshStlModalMetrics();
      updateCadStatusPill(false);
      showToast(`🌀 เปลี่ยนใบพัด: ${preset.labelTh}`);
    }
  });

  selCadFilament.addEventListener('change', () => {
    const filamentId = selCadFilament.value as FilamentPresetId;
    cadHardware = sanitizeCadHardware({ ...cadHardware, filamentId });
    drone.applyCadHardwarePreview(cadHardware, true);
    drone.rebuildPropellersForSpec(getActiveCustomPropSpec(cadParams));
    syncCadHardwareUi(cadHardware);
    refreshBomAndInspector();
    updateCadStatusPill(false);
    showToast(`🧵 เปลี่ยนวัสดุพิมพ์ 3D: ${getFilamentPreset(filamentId).labelTh}`);
  });

  selCadBattery.addEventListener('change', () => {
    const batteryId = selCadBattery.value as BatteryPresetId;
    cadHardware = sanitizeCadHardware({ ...cadHardware, batteryId });
    syncCadHardwareUi(cadHardware);
    refreshBomAndInspector();
    const batSpec = resolveBatteryPreset(batteryId, BATTERY_PRESETS, cadHardware.customBattery);
    showToast(`🔋 เปลี่ยนแบตเตอรี่: ${batSpec.labelTh}`);
  });

  function applyCadCustomBattery(fullVoltsOverride?: number) {
    const capacityMah = Number(slCadCustomMah.value);
    const cRating = Number(slCadCustomCRate.value);
    const fullVolts = fullVoltsOverride ?? cadHardware.customBattery.fullVolts;
    cadHardware = sanitizeCadHardware({
      ...cadHardware,
      batteryId: 'custom_pack',
      customBattery: { capacityMah, cRating, fullVolts },
    });
    syncCadHardwareUi(cadHardware);
    refreshBomAndInspector();
  }

  slCadCustomMah.addEventListener('input', () => applyCadCustomBattery());
  slCadCustomCRate.addEventListener('input', () => applyCadCustomBattery());
  btnCadChemLipo.addEventListener('click', () => applyCadCustomBattery(4.2));
  btnCadChemLihv.addEventListener('click', () => applyCadCustomBattery(4.35));

  slCadExtraPayload.addEventListener('input', () => {
    const extraG = Number(slCadExtraPayload.value);
    cadHardware = sanitizeCadHardware({ ...cadHardware, extraPayloadGrams: extraG });
    elCadValExtraPayload.textContent = `+${extraG.toFixed(1)} g`;
    syncCadPresetHighlight();
    refreshBomAndInspector();
  });

  // Bind all numerical sliders
  const bindCadSlider = (el: HTMLInputElement, key: keyof CadDesignParams, autoPayload?: PayloadMode) => {
    el.addEventListener('input', () => {
      if (autoPayload && drone.payloadMode !== autoPayload) {
        setPayloadModeUI(autoPayload, false);
      }
      const val = Number(el.value);
      if (key === 'camTiltDeg') {
        // Live instant preview rotation + live BOM/inspector sync
        cadParams = sanitizeCadParams({ ...cadParams, camTiltDeg: val });
        syncCadCustomizerUi(cadParams);
        drone.camUnit.rotation.x = THREE.MathUtils.degToRad(val);
        renderPartsList();
        if (selectedPartId === 'camPod') refreshSelectedPartDetail();
        return;
      }
      if (key === 'propDiameterMm') {
        // Instant 3D prop diameter preview + immediate BOM sync + debounced Manifold guard resize!
        cadParams = sanitizeCadParams({ ...cadParams, propDiameterMm: val });
        const matchedPropId = findMatchingPropPresetId(
          cadParams.propProfile,
          cadParams.propBladeCount,
          cadParams.propDiameterMm
        );
        if (matchedPropId && matchedPropId !== cadHardware.propId) {
          cadHardware = sanitizeCadHardware({ ...cadHardware, propId: matchedPropId });
          syncCadHardwareUi(cadHardware);
        }
        drone.rebuildPropellersForSpec(getActiveCustomPropSpec(cadParams));
        refreshBomAndInspector();
        scheduleCadRebuild({ propDiameterMm: val }, false);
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
      let nextHubBore = cadParams.propHubBoreMm;
      if (mType === 'brushless') {
        cadHardware = sanitizeCadHardware({ ...cadHardware, motorId: '1103_brushless' });
        nextHubBore = 1.5;
      } else if (cadHardware.motorId === '1103_brushless') {
        const corelessId: MotorPresetId =
          cadParams.motorBoreDiaMm <= 7.6
            ? '716_coreless'
            : cadParams.motorBoreDiaMm >= 9.6
              ? '1020_coreless'
              : '8520_coreless';
        cadHardware = sanitizeCadHardware({ ...cadHardware, motorId: corelessId });
        nextHubBore = corelessId === '716_coreless' ? 0.8 : 1.0;
      }
      drone.applyCadHardwarePreview(cadHardware, false);
      syncCadHardwareUi(cadHardware);
      scheduleCadRebuild(
        { motorMountType: mType, propHubBoreMm: nextHubBore },
        true,
        mType === 'brushless'
          ? '⚡ เปลี่ยนฐานมอเตอร์เป็น Brushless 4×M2 + ซิงก์มอเตอร์ 1103 Brushless เรียบร้อย!'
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
      const bore = Number(btn.dataset.bore);
      const nextMotorId: MotorPresetId =
        bore <= 7.6
          ? '716_coreless'
          : bore >= 9.6
            ? '1020_coreless'
            : cadHardware.motorId === '8520_race_kv'
              ? '8520_race_kv'
              : '8520_coreless';
      const nextHubBore = bore <= 7.6 ? 0.8 : 1.0;
      cadHardware = sanitizeCadHardware({ ...cadHardware, motorId: nextMotorId });
      drone.applyCadHardwarePreview(cadHardware, false);
      syncCadHardwareUi(cadHardware);
      scheduleCadRebuild({ motorBoreDiaMm: bore, propHubBoreMm: nextHubBore }, true);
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
    const bundle = {
      schema: 'micro-x110-cad-build/v2',
      params: cadParams,
      hardware: cadHardware,
      payloadMode: drone.payloadMode,
      guardsEnabled: drone.guardsEnabled,
    };
    const json = JSON.stringify(bundle, null, 2);
    void copyTextToClipboard(json, '📋 คัดลอกสเปกโครงสร้าง + ชุดขับ CAD 3D (JSON) ลงคลิปบอร์ดเรียบร้อย!');
  });

  $('cad-btn-import-json').addEventListener('click', () => {
    const raw = window.prompt('วางข้อมูล JSON โปรไฟล์ CAD (+ ชุดขับ) ที่ต้องการนำเข้า:');
    if (!raw || !raw.trim()) return;
    try {
      const parsed = JSON.parse(raw) as
        | Partial<CadDesignParams>
        | {
            params?: Partial<CadDesignParams>;
            hardware?: Partial<CadHardwareParams>;
            payloadMode?: PayloadMode;
            guardsEnabled?: boolean;
          };

      const isBundle = 'params' in parsed || 'hardware' in parsed;
      const nextParams = isBundle
        ? (parsed as { params?: Partial<CadDesignParams> }).params ?? {}
        : (parsed as Partial<CadDesignParams>);

      if (isBundle && (parsed as { hardware?: Partial<CadHardwareParams> }).hardware) {
        cadHardware = sanitizeCadHardware(
          (parsed as { hardware?: Partial<CadHardwareParams> }).hardware
        );
        drone.applyCadHardwarePreview(cadHardware, true);
        syncCadHardwareUi(cadHardware);
      }
      if (isBundle && typeof (parsed as { guardsEnabled?: boolean }).guardsEnabled === 'boolean') {
        const gOn = Boolean((parsed as { guardsEnabled?: boolean }).guardsEnabled);
        drone.setGuardsVisible(gOn);
        $('tog-guards').classList.toggle('active', gOn);
      }
      if (isBundle && (parsed as { payloadMode?: PayloadMode }).payloadMode) {
        setPayloadModeUI((parsed as { payloadMode?: PayloadMode }).payloadMode!, false);
      }
      scheduleCadRebuild(nextParams, true, '📥 นำเข้าโครงสร้าง & ชุดขับ CAD 3D จาก JSON สำเร็จ!');
    } catch {
      showToast('❌ รูปแบบ JSON ไม่ถูกต้อง — กรุณาตรวจสอบอีกครั้ง');
    }
  });

  $('cad-btn-reset').addEventListener('click', () => {
    cadHardware = sanitizeCadHardware(DEFAULT_CAD_HARDWARE);
    drone.applyCadHardwarePreview(cadHardware, true);
    drone.rebuildPropellersForSpec(getActiveCustomPropSpec({ ...DEFAULT_CAD_PARAMS }));
    if (!drone.guardsEnabled) {
      drone.setGuardsVisible(true);
      $('tog-guards').classList.add('active');
    }
    if (!drone.canopyEnabled) {
      drone.setCanopyVisible(true);
      $('tog-canopy').classList.add('active');
    }
    if (drone.payloadMode !== 'none') setPayloadModeUI('none', false);
    syncCadHardwareUi(cadHardware);
    scheduleCadRebuild(
      { ...DEFAULT_CAD_PARAMS },
      true,
      '↺ คืนค่าโรงงาน MICRO-X110 (110mm • 8520 • 55mm×2B Standard • 64.7g • 1.92:1 • ฿375)'
    );
  });

  $('cad-btn-export-custom').addEventListener('click', () => {
    refreshStlModalMetrics();
    stlModal.style.display = 'grid';
  });

  drone.applyCadHardwarePreview(cadHardware, false);
  drone.rebuildPropellersForSpec(getActiveCustomPropSpec(cadParams));
  syncCadCustomizerUi(cadParams);
  syncCadHardwareUi(cadHardware);
  updateCadStatusPill(false);

  // ---------------------------------------------------------------------------
  // 4. 3D SITL Flight-Test & PID Tuning Lab (Flies the Active CAD 3D Build!)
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

  let simPaused = false;
  let simFocusMode = false;
  let simSticksHidden = false;
  let simCamMode: SimCameraMode = 'chase';
  let osdManualChase = false;
  let osdFpvHidden = false;
  let manualStepPulseSec = 0;
  let scopeSampleAccum = 0;
  let domReadoutAccum = 0;

  // Simulator DOM References (Flight-Test Only — zero hardware/structure editors!)
  const btnSimMode = $('btn-sim-mode');
  const btnCadLaunchSim = $('btn-cad-launch-sim');
  const btnCadCustomLaunchSim = $('cad-btn-launch-sim');
  const elSimPanelLeft = $('sim-panel-left');
  const elSimPanelRight = $('sim-panel-right');
  const elSimFlightDeck = $('sim-flight-deck');
  const elCameraDock = document.querySelector<HTMLElement>('.camera-dock')!;

  const simWbTabBtns = document.querySelectorAll<HTMLElement>('#sim-wb-tabs .sim-wb-tab');
  const simWbPanes = document.querySelectorAll<HTMLElement>('#sim-panel-left .sim-wb-pane');

  // Read-Only Imported CAD 3D Build Card DOM References
  const elSimCadProfileBadge = $('sim-cad-profile-badge');
  const elSimCadSpecFrame = $('sim-cad-spec-frame');
  const elSimCadSpecMotor = $('sim-cad-spec-motor');
  const elSimCadSpecPower = $('sim-cad-spec-power');
  const elSimCadSpecPerf = $('sim-cad-spec-perf');
  const elSimCadNoiseRow = $('sim-cad-noise-row');
  const elSimCadSpecNoise = $('sim-cad-spec-noise');
  const btnSimBackToCad = $('sim-btn-back-to-cad');

  const simScenBtns = document.querySelectorAll<HTMLElement>('.sim-scen-btn');
  const chkSimPreserveHw = $<HTMLInputElement>('sim-chk-preserve-hw');
  const elSimScenBadge = $('sim-scenario-badge');
  const elSimScenDesc = $('sim-scenario-desc');
  const elSimScenPhase = $('sim-scenario-phase');
  const btnSimRestartScen = $('sim-btn-restart-scen');
  const btnSimSwapBat = $('sim-btn-swap-bat');

  // Tab 2: FC Sensors & PID Tuner References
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
    prop_overlap: 'ใบพัดชนการ์ด/ซ้อนกัน! กลับไปปรับขนาดฐานล้อหรือใบพัดในโหมด CAD 3D',
  };

  const ARM_REJECT_LABELS_TH: Record<string, string> = {
    throttle_high: 'ลดคันเร่งลงสุด (0% / ปุ่ม X) ก่อนกด ARM!',
    low_battery: 'แบตเตอรี่ต่ำกว่า 3.45V — ห้ามขึ้นบิน!',
    tilt_or_inverted: 'ลำเอียงเกิน 20° — กดรีเซ็ต (R) ตั้งลำใหม่',
    imu_fault: 'เซนเซอร์ IMU ขัดข้อง — ปิดปุ่มจำลองสายหลุดก่อน',
    prop_overlap: 'ใบพัดชนการ์ด/ซ้อนกัน! กลับไปปรับขนาดฐานล้อหรือใบพัดในโหมด CAD 3D',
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

  function updateSimCadBuildCard(cfg = physicsEngine.getConfig()) {
    const summary = physicsEngine.computeBuildSummary();
    const motor = getMotorPreset(cfg.motorId);
    const effProp = resolveEffectivePropSpec(cfg.propId, cfg.customProp);
    const filament = getFilamentPreset(cfg.filamentId);
    const bat = resolveBatteryPreset(cfg.batteryId, BATTERY_PRESETS, cfg.customBattery);

    const matchesCad =
      Math.round(cfg.wheelbaseMm) === Math.round(cadParams.wheelbaseMm) &&
      cfg.motorId === cadHardware.motorId;
    elSimCadProfileBadge.textContent = matchesCad
      ? getActiveCadProfileLabel(cadParams, cadHardware)
      : `Scenario ${Math.round(cfg.wheelbaseMm)}mm`;

    const isLowNoise = effProp.profile === 'low_noise';
    const propModeShort = isLowNoise ? '🔇 Low-Noise' : 'Std';
    elSimCadSpecFrame.textContent = `${Math.round(cfg.wheelbaseMm)}mm • ${Math.round(effProp.diameterMm)}×${effProp.blades}B ${propModeShort}${cfg.hasPropGuards ? ' +การ์ด' : ''}`;

    const motorShort = motor.id.split('_')[0];
    const motorTag = motor.isBrushless ? `${motorShort} BL` : motorShort;
    const filShort = cfg.filamentId === 'hyper_pla' ? 'Hyper PLA' : filament.labelEn.split(' ')[0];
    elSimCadSpecMotor.textContent = `${motorTag} • ${filShort}`;

    const batShort = bat.isBenchSupply
      ? 'DC 4.0V'
      : `${Math.round(bat.capacityMah)}mAh${(bat.fullVolts ?? 4.2) >= 4.3 ? ' HV' : ''}`;
    const effPayload: SimPayloadMode =
      cfg.payloadMode !== 'none'
        ? cfg.payloadMode
        : cfg.enableOmniLidar
          ? 'omniLidar'
          : cfg.enableTfLuna
            ? 'lidar'
            : 'none';
    const payloadLabelMap: Record<SimPayloadMode, string> = {
      none: cfg.extraPayloadGrams > 0 ? `+${cfg.extraPayloadGrams.toFixed(0)}g` : 'มาตรฐาน',
      camera: 'Cam 5A',
      lidar: 'TF-Luna',
      deck: 'Deck 5C',
      omniLidar: 'LD19 360°',
    };
    elSimCadSpecPower.textContent = `${batShort} • ${payloadLabelMap[effPayload]}`;

    const flightShort = bat.isBenchSupply ? '∞' : `~${summary.estHoverFlightMin.toFixed(1)}m`;
    elSimCadSpecPerf.textContent = `${summary.totalMassGrams.toFixed(1)}g • ${summary.twrMax.toFixed(2)}:1 • ${flightShort}`;

    elSimCadNoiseRow.classList.toggle('low-noise', isLowNoise || summary.noiseDeltaDbA <= -1.0);
    const deltaTxt =
      summary.noiseDeltaDbA <= -1.0
        ? ` (${summary.noiseDeltaDbA.toFixed(1)})`
        : summary.noiseDeltaDbA >= 1.5
          ? ` (+${summary.noiseDeltaDbA.toFixed(1)})`
          : '';
    elSimCadSpecNoise.textContent = isLowNoise
      ? `🔇 Low-Noise ${Math.round(effProp.pitchDeg)}° • ${summary.estHoverNoiseDbA.toFixed(1)} dBA${deltaTxt}`
      : `Standard ${Math.round(effProp.pitchDeg)}° • ${summary.estHoverNoiseDbA.toFixed(1)} dBA${deltaTxt}`;
  }

  function updateSimTopHud(cfg = physicsEngine.getConfig()) {
    if (!simModeActive) return;
    const summary = physicsEngine.computeBuildSummary();
    const totalWeight = summary.totalMassGrams;
    const twr = summary.twrMax;
    const simCost = summary.estCostThb;
    const { limitG: mtowLimit, warnG: mtowWarn } = getMtowLimitsForMotor(
      cfg.motorId,
      cadParams.motorMountType
    );

    const overBudget = simCost > DRONE_SPECS.budgetTargetThb;
    const weightState: 'ok' | 'warn' | 'danger' =
      totalWeight > mtowLimit
        ? 'danger'
        : totalWeight > mtowWarn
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

    updateSimCadBuildCard(cfg);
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
    // Tab 2: Sensors & PID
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
    const effProp = resolveEffectivePropSpec(cfg.propId, cfg.customProp);
    const bat = resolveBatteryPreset(cfg.batteryId, BATTERY_PRESETS, cfg.customBattery);
    const motorShort = motor.id.split('_')[0];
    const propShort = `${Math.round(effProp.diameterMm)}×${effProp.blades}B${effProp.profile === 'low_noise' ? ' 🔇' : ''}`;
    const flightTxt = bat.isBenchSupply ? '∞ (DC)' : `~${st.estHoverFlightMin.toFixed(1)}m`;
    elSimReadEndurance.textContent = `Hover ${Math.round(st.hoverThrottlePct)}% • ${flightTxt} • ${motorShort} + ${propShort}`;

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

    // Preserve real Manifold CAD masses, custom propeller spec, custom guard inner Ø, and extra payload when keeping CAD build
    if (preserveHardware) {
      const cadPatch = buildSimConfigPatchFromCad();
      const preservePayload = id !== 'tfluna_wall_brake' && id !== 'omni_360_avoidance';
      physicsEngine.setConfig({
        customProp: cadPatch.customProp,
        customPrintedCoreMassGrams: cadPatch.customPrintedCoreMassGrams,
        customPrintedGuardsMassGrams: cadPatch.customPrintedGuardsMassGrams,
        customGuardInnerDiaMm: cadPatch.customGuardInnerDiaMm,
        extraPayloadGrams: cadPatch.extraPayloadGrams,
        ...(preservePayload
          ? {
              payloadMode: cadPatch.payloadMode,
              enableTfLuna: cadPatch.enableTfLuna,
              enableOmniLidar: cadPatch.enableOmniLidar,
            }
          : {}),
      });
    }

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
      setSimLeftTab('tab-sim-scenarios');
      applySimScenario('free_flight', false, false);

      // ALWAYS sync active CAD 3D structural + hardware build into Simulator physics!
      const cadPatch = buildSimConfigPatchFromCad();
      physicsEngine.setConfig(cadPatch);
      physicsEngine.reset([0, 0, 0], 0);
      if (cadPatch.payloadMode === 'omniLidar') {
        setSimChartMode('radar');
      }
      const syncedCfg = physicsEngine.getConfig();
      const syncedState = physicsEngine.getState();
      simArena.resetCameraRig(syncedState);
      syncSimUiFromConfig(syncedCfg);
      updateSimDomReadouts(syncedState, syncedCfg);

      requestAnimationFrame(() => {
        simOscilloscope.resize();
        simFpvHud.resize();
      });

      const activeLabel = getActiveCadProfileLabel(cadParams, cadHardware);
      showToast(`🎮 นำเข้า "${activeLabel}" สู่สนามบิน 3D แล้ว — กด Space เพื่อ Arm หรือ H เพื่อเต็มจอ 3D!`);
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
      drone.rebuildPropellersForSpec(getActiveCustomPropSpec(cadParams));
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

      refreshBomAndInspector();
      showToast('กลับมาที่โหมดออกแบบ 3D Manifold CAD Studio');
    }
  }

  // Bind Simulator Mode Switcher, CAD Launch CTAs, Back-to-CAD CTA & Collapsible Panels
  btnSimMode.addEventListener('click', () => setSimulatorMode(!simModeActive));

  const launchSimFromCad = () => {
    setSimulatorMode(true);
    setSimLeftTab('tab-sim-scenarios');
  };
  btnCadLaunchSim.addEventListener('click', launchSimFromCad);
  btnCadCustomLaunchSim.addEventListener('click', launchSimFromCad);
  btnCadPerfFly.addEventListener('click', launchSimFromCad);

  btnSimBackToCad.addEventListener('click', () => {
    setSimulatorMode(false);
    setCadLeftTab('tab-cad-custom');
    showToast('📐 กลับมาที่โหมดแต่งโครงสร้าง & ชิ้นส่วน CAD 3D — ปรับแต่งแล้วกดทดลองบินได้ทันที!');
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

  // Tab 2: SITL Sensors & Flight Assist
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
        `⚠ เปิด LD19 360° แล้ว (+49.9g) — TWR ${summary.twrMax.toFixed(2)}:1 ต่ำเกินไปบน 8520! กด "กลับไปปรับแต่งในโหมด CAD 3D" เพื่อเลือกชุด 1103 Brushless`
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
    const liveItem = partId ? resolveLiveBomItem(partId, getLiveBomContext()) : null;
    if (liveItem) {
      tooltip.textContent = `${liveItem.titleTh}${liveItem.isCustom ? ' [แต่ง]' : ''} • ฿${liveItem.costThb} (${liveItem.weightG.toFixed(1)}g)`;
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

  refreshBomAndInspector();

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
