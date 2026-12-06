import * as THREE from 'three';
import { FILAMENT_COLORS } from '../data/partsData';
import {
  DEFAULT_CAD_HARDWARE,
  disposeCadSuite,
  sanitizeCadHardware,
  type CadDesignParams,
  type CadHardwareParams,
  type DerivedCadLayout,
  type GeneratedCadSuite,
} from '../cad/manifoldParts';
import { sanitizeCustomPropSpec } from '../cad/cadParams';
import { getFilamentPreset, getMotorPreset, getPropPreset } from '../sim/componentCatalog';
import type { CustomPropSpec, SimConfig, SimState } from '../sim/types';
import { create3DPrintBumpTexture } from '../textures/proceduralTextures';
import { buildAllPrintedFrameParts } from './frameBuilder';
import { buildModularPayloads, type PayloadMode } from './payloadsBuilder';
import {
  buildMotors,
  buildPropellers,
  MOTOR_LAYOUT,
  rebuildPropellerSpinnerMeshes,
  type PropSpinnerEntry,
} from './motorsAndProps';
import {
  buildPerfboardDriver,
  buildESP32Board,
  buildVL53L0XModule,
  buildMPU6050Module,
  buildLiPoBattery,
} from './electronicsBuilder';
import { buildWiringHarness } from './wiringBuilder';
import { buildDimensionOverlay } from './dimensionOverlay';
import {
  buildPrintBedScene,
  exportManifoldCadFile,
  setPrintBedShowPayloads,
} from './printBedPreview';

interface CachedMatState {
  transparent: boolean;
  opacity: number;
  emissiveHex: number;
  emissiveIntensity: number;
}

const PRINTED_PART_IDS = [
  'frame',
  'skidCradle',
  'canopy',
  'guards',
  'camPod',
  'lidarPod',
  'universalDeck',
  'omniLidarPod',
] as const;

export class DroneAssembly {
  suite: GeneratedCadSuite;
  root: THREE.Group;
  flightGroup: THREE.Group;
  partFilamentMats: Map<string, THREE.MeshPhysicalMaterial>;
  printBedFilamentMat: THREE.MeshPhysicalMaterial;
  cadEdgeMat: THREE.LineBasicMaterial;
  cadEdgeOverlays: THREE.LineSegments[];
  frameGroup: THREE.Group;
  skidCradleGroup: THREE.Group;
  canopyGroup: THREE.Group;
  coaxMesh: THREE.Mesh;
  camPayloadGroup: THREE.Group;
  camUnit: THREE.Group;
  lidarPayloadGroup: THREE.Group;
  deckPayloadGroup: THREE.Group;
  omniLidarPayloadGroup: THREE.Group;
  omniLidarRotor: THREE.Group;
  omniCadScanHalo: THREE.Group;
  payloadMode: PayloadMode;
  cadHardware: CadHardwareParams;
  currentCadFilamentId: string;
  _cadFilamentColorSynced: boolean;
  activeWheelbaseScale: number;
  frontLedMat: THREE.MeshStandardMaterial;
  rearLedMat: THREE.MeshStandardMaterial;
  guardsGroup: THREE.Group;
  perfboardGroup: THREE.Group;
  esp32Group: THREE.Group;
  wifiLedMat: THREE.MeshStandardMaterial;
  mpu6050Group: THREE.Group;
  vl53l0xGroup: THREE.Group;
  batteryGroup: THREE.Group;
  motorsGroup: THREE.Group;
  motorUnits: THREE.Group[];
  propsGroup: THREE.Group;
  propSpinners: PropSpinnerEntry[];
  propMaterials: THREE.MeshPhysicalMaterial[];
  activePropSpec: CustomPropSpec;
  _cadPropSpec: CustomPropSpec;
  activePropScale: number;
  blurDiscs: THREE.Mesh[];
  thrustRings: THREE.Mesh[];
  rotationOverlay: THREE.Group;
  wiringGroup: THREE.Group;
  wiringMats: { mat: THREE.MeshStandardMaterial; group: string }[];
  _wiringSignature: string;
  dimensionOverlay: THREE.Group;
  printBedGroup: THREE.Group;
  guideLines: THREE.Group;
  sectionPlaneHelper: THREE.Mesh;
  partGroups: Record<string, THREE.Group>;
  _materialCache: Map<THREE.Material, CachedMatState>;
  _clippableMats: Set<THREE.Material>;
  _activeClippingPlane: THREE.Plane | null;
  _elecBaseY: {
    perfboard: number;
    esp32: number;
    mpu6050: number;
    vl53l0x: number;
    battery: number;
    wiring: number;
  };
  dimensionsEnabled: boolean;
  explodeFactor: number;
  targetExplode: number;
  selectedPart: string | null;
  isolateMode: boolean;
  wiringHighlight: boolean;
  cadEdgesEnabled: boolean;
  guardsEnabled: boolean;
  canopyEnabled: boolean;
  ledsEnabled: boolean;
  tofEnabled: boolean;
  printBedMode: boolean;
  printBedShowPayloads: boolean;
  motorOutputs: number[];
  _time: number;

  constructor(suite: GeneratedCadSuite) {
    this.suite = suite;
    this.root = new THREE.Group();
    this.root.name = 'MicroDroneRoot';

    this.flightGroup = new THREE.Group();
    this.flightGroup.name = 'DroneFlightBody';
    this.root.add(this.flightGroup);

    // Hyper PLA 0.2mm-nozzle micro-layer material — dedicated clone per printed partId + printBed!
    // Prevents Selection Highlight, X-Ray Isolate & Wiring Highlight from bleeding across sibling printed parts or Print Bed.
    const bumpTex = create3DPrintBumpTexture();
    const defaultCol = FILAMENT_COLORS[0];
    const makeFilamentMat = () =>
      new THREE.MeshPhysicalMaterial({
        color: defaultCol.hex,
        roughness: defaultCol.roughness,
        metalness: defaultCol.metalness,
        clearcoat: 0.1,
        clearcoatRoughness: 0.48,
        bumpMap: bumpTex,
        bumpScale: 0.065,
        side: THREE.DoubleSide,
      });

    this.partFilamentMats = new Map();
    for (const id of PRINTED_PART_IDS) {
      this.partFilamentMats.set(id, makeFilamentMat());
    }
    this.printBedFilamentMat = makeFilamentMat();

    const getFilamentMat = (partId: string): THREE.Material => {
      const mat = this.partFilamentMats.get(partId);
      if (mat) return mat;
      const created = makeFilamentMat();
      this.partFilamentMats.set(partId, created);
      return created;
    };

    this.cadEdgeMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.52,
    });

    // Build all 4 Watertight Manifold 3D-Printed Sub-Assemblies
    const printed = buildAllPrintedFrameParts(suite, getFilamentMat, this.cadEdgeMat);
    this.frameGroup = printed.frameGroup;
    this.skidCradleGroup = printed.skidCradleGroup;
    this.canopyGroup = printed.canopyGroup;
    this.coaxMesh = printed.coaxMesh;
    this.guardsGroup = printed.guardsGroup;
    this.frontLedMat = printed.frontLedMat;
    this.rearLedMat = printed.rearLedMat;
    this.cadEdgeOverlays = [...printed.allEdgeOverlays];

    // Build all 4 Swappable Modular Top Payload Assemblies (Camera / Forward LiDAR / Universal Sled / 360° Omni LiDAR)
    const payloads = buildModularPayloads(suite, getFilamentMat, this.cadEdgeMat);
    this.camPayloadGroup = payloads.camPayloadGroup;
    this.camUnit = payloads.camUnit;
    this.lidarPayloadGroup = payloads.lidarPayloadGroup;
    this.deckPayloadGroup = payloads.deckPayloadGroup;
    this.omniLidarPayloadGroup = payloads.omniLidarPayloadGroup;
    this.omniLidarRotor = payloads.omniLidarRotor;
    this.omniCadScanHalo = payloads.omniCadScanHalo;
    this.cadEdgeOverlays.push(...payloads.edgeOverlays);
    this.payloadMode = 'none';
    this.cadHardware = {
      ...DEFAULT_CAD_HARDWARE,
      customBattery: { ...DEFAULT_CAD_HARDWARE.customBattery },
    };
    this.currentCadFilamentId = FILAMENT_COLORS[0].id;
    this._cadFilamentColorSynced = false;
    this.activeWheelbaseScale = 1.0;

    // Electronics & Propulsion Sub-Assemblies
    this.perfboardGroup = buildPerfboardDriver();
    const { esp32Group, wifiLedMat } = buildESP32Board();
    this.esp32Group = esp32Group;
    this.wifiLedMat = wifiLedMat;
    this.mpu6050Group = buildMPU6050Module();
    this.vl53l0xGroup = buildVL53L0XModule();
    this.vl53l0xGroup.visible = false; // Optional future upgrade (toggled in CAD Studio UI!)
    this.batteryGroup = buildLiPoBattery();

    const { motorsRoot, motorUnits } = buildMotors();
    this.motorsGroup = motorsRoot;
    this.motorUnits = motorUnits;

    this._cadPropSpec = sanitizeCustomPropSpec(suite.layout.propSpec);
    this.activePropSpec = { ...this._cadPropSpec };
    this.activePropScale = THREE.MathUtils.clamp(this.activePropSpec.diameterMm / 55.0, 0.72, 1.42);

    const { propsRoot, propSpinners, blurDiscs, thrustRings, rotationOverlay, propMaterials } =
      buildPropellers(this.activePropSpec);
    this.propsGroup = propsRoot;
    this.propSpinners = propSpinners;
    this.propMaterials = propMaterials;
    this.blurDiscs = blurDiscs;
    this.thrustRings = thrustRings;
    this.rotationOverlay = rotationOverlay;

    const initialBrushless = suite.params.motorMountType === 'brushless';
    const { wiringGroup, highlightableMats } = buildWiringHarness(suite.layout, initialBrushless);
    this.wiringGroup = wiringGroup;
    this.wiringMats = highlightableMats;
    this._wiringSignature = this._computeWiringSignature(suite.layout, initialBrushless);

    this.dimensionOverlay = buildDimensionOverlay(suite.layout);

    // Virtual 3D Print Bed Layout (supports toggling 7-part Core Plate vs Full 11-part .3MF Kit!)
    this.printBedGroup = buildPrintBedScene(suite, this.printBedFilamentMat, { includePayloads: false });
    this.root.add(this.printBedGroup);

    // Visual translucent Laser Cutting Plane helper for CAD Cross-Section inspection (never self-clipped!)
    const planeGeo = new THREE.PlaneGeometry(175, 115);
    const planeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.sectionPlaneHelper = new THREE.Mesh(planeGeo, planeMat);
    const planeBorder = new THREE.LineSegments(
      new THREE.EdgesGeometry(planeGeo),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
    );
    this.sectionPlaneHelper.add(planeBorder);
    this.sectionPlaneHelper.visible = false;
    this.root.add(this.sectionPlaneHelper);

    this.guideLines = this._buildExplodeGuideLines(suite.layout);
    this.guideLines.visible = false;

    this.flightGroup.add(
      this.frameGroup,
      this.skidCradleGroup,
      this.canopyGroup,
      this.camPayloadGroup,
      this.lidarPayloadGroup,
      this.deckPayloadGroup,
      this.omniLidarPayloadGroup,
      this.guardsGroup,
      this.perfboardGroup,
      this.esp32Group,
      this.mpu6050Group,
      this.vl53l0xGroup,
      this.batteryGroup,
      this.motorsGroup,
      this.propsGroup,
      this.wiringGroup,
      this.rotationOverlay,
      this.dimensionOverlay,
      this.guideLines
    );

    this.partGroups = {
      frame: this.frameGroup,
      skidCradle: this.skidCradleGroup,
      canopy: this.canopyGroup,
      camPod: this.camPayloadGroup,
      lidarPod: this.lidarPayloadGroup,
      universalDeck: this.deckPayloadGroup,
      omniLidarPod: this.omniLidarPayloadGroup,
      guards: this.guardsGroup,
      perfboard: this.perfboardGroup,
      esp32: this.esp32Group,
      mpu6050: this.mpu6050Group,
      vl53l0x: this.vl53l0xGroup,
      battery: this.batteryGroup,
      motors: this.motorsGroup,
      propellers: this.propsGroup,
      wiring: this.wiringGroup,
    };

    // Enable DoubleSide on solid parts, cache original material states for X-Ray Isolate, and collect clippable drone materials
    this._materialCache = new Map();
    this._clippableMats = new Set<THREE.Material>([this.cadEdgeMat]);
    this._activeClippingPlane = null;
    this._elecBaseY = { perfboard: 0, esp32: 0, mpu6050: 0, vl53l0x: 0, battery: 0, wiring: 0 };
    this._registerMaterialsFromPartGroups();

    this.dimensionsEnabled = false;
    this.explodeFactor = 0;
    this.targetExplode = 0;
    this.selectedPart = null;
    this.isolateMode = false;
    this.wiringHighlight = false;
    this.cadEdgesEnabled = false;
    this.guardsEnabled = true;
    this.canopyEnabled = true;
    this.ledsEnabled = true;
    this.tofEnabled = false;
    this.printBedMode = false;
    this.printBedShowPayloads = false;

    this.motorOutputs = [0, 0, 0, 0];
    this._time = 0;

    this._syncMotorsPropsAndElectronicsToLayout();
  }

  get cadParams(): CadDesignParams {
    return this.suite.params;
  }

  get cadLayout(): DerivedCadLayout {
    return this.suite.layout;
  }

  _getFilamentMat(partId: string): THREE.Material {
    const mat = this.partFilamentMats.get(partId);
    if (mat) return mat;
    const base = this.printBedFilamentMat.clone();
    this.partFilamentMats.set(partId, base);
    return base;
  }

  _registerMaterialsFromPartGroups(): void {
    this._clippableMats.clear();
    this._clippableMats.add(this.cadEdgeMat);
    for (const pm of this.propMaterials) {
      this._clippableMats.add(pm);
      if (!pm.transparent) pm.side = THREE.DoubleSide;
      if (!this._materialCache.has(pm)) {
        this._materialCache.set(pm, {
          transparent: pm.transparent,
          opacity: pm.opacity,
          emissiveHex: pm.emissive ? pm.emissive.getHex() : 0,
          emissiveIntensity: typeof pm.emissiveIntensity === 'number' ? pm.emissiveIntensity : 0,
        });
      }
    }
    for (const grp of Object.values(this.partGroups)) {
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            this._clippableMats.add(m);
            if (obj instanceof THREE.Mesh && obj.userData.partId) {
              if (!m.transparent) m.side = THREE.DoubleSide;
              if (!this._materialCache.has(m)) {
                const std = m as THREE.MeshStandardMaterial;
                this._materialCache.set(m, {
                  transparent: m.transparent,
                  opacity: m.opacity,
                  emissiveHex: std.emissive ? std.emissive.getHex() : 0,
                  emissiveIntensity: typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : 0,
                });
              }
            }
          }
        }
      });
    }
  }

  _disposeObject3D(obj: THREE.Object3D, protectedMats: Set<THREE.Material>): void {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments || child instanceof THREE.Sprite) {
        const g = (child as THREE.Mesh).geometry;
        if (g && !disposedGeos.has(g)) {
          disposedGeos.add(g);
          g.dispose();
        }
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (!m || protectedMats.has(m) || disposedMats.has(m)) continue;
          disposedMats.add(m);
          this._materialCache.delete(m);
          const withMap = m as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
          if (withMap.map) withMap.map.dispose();
          m.dispose();
        }
      }
    });
  }

  _computeWiringSignature(L: DerivedCadLayout, isBrushless: boolean): string {
    return [
      isBrushless ? 'BL3' : 'BR2',
      L.armLengthMm.toFixed(2),
      L.params.armWidthMm.toFixed(2),
      L.params.brushlessBcdMm.toFixed(1),
      L.motorPodOuterR.toFixed(2),
      L.motorPodTopZ.toFixed(2),
      L.motorCanBottomZ.toFixed(2),
      L.framePlateTopZ.toFixed(2),
      L.frameStandoffTopZ.toFixed(2),
      L.perfboardTopZ.toFixed(2),
      L.xiaoPcbTopZ.toFixed(2),
      L.mpuPcbTopZ.toFixed(2),
      L.lipoCavity.recommendedCenterZ.toFixed(2),
      L.params.batteryBayLengthMm.toFixed(1),
      L.canopyLeds.rearStrobe[2].toFixed(2),
    ].join('|');
  }

  _rebuildWiringHarness(isBrushless: boolean): void {
    const L = this.suite.layout;
    const sig = this._computeWiringSignature(L, isBrushless);
    if (sig === this._wiringSignature) return;
    this._wiringSignature = sig;

    const oldWiring = this.wiringGroup;
    const protectedMats = new Set<THREE.Material>([
      this.printBedFilamentMat,
      this.cadEdgeMat,
      ...this.partFilamentMats.values(),
    ]);
    this.flightGroup.remove(oldWiring);
    this._disposeObject3D(oldWiring, protectedMats);

    const { wiringGroup, highlightableMats } = buildWiringHarness(L, isBrushless);
    this.wiringGroup = wiringGroup;
    this.wiringMats = highlightableMats;
    this.partGroups.wiring = wiringGroup;
    this.flightGroup.add(wiringGroup);

    this._registerMaterialsFromPartGroups();
    this.setLocalClippingPlane(this._activeClippingPlane);
    this._refreshVisualStates();
  }

  _syncPowertrainVisuals(isBrushless: boolean): void {
    const L = this.suite.layout;
    const p = L.params;
    const motor = getMotorPreset(this.cadHardware.motorId);
    const corelessDiaScale = THREE.MathUtils.clamp((p.motorBoreDiaMm - 0.1) / 8.5, 0.72, 1.38);
    const corelessHeightScale = THREE.MathUtils.clamp(motor.canHeightMm / 20.0, 0.78, 1.08);
    const blBcdScale = p.brushlessBcdMm >= 12 ? 1.24 : 1.0;
    const canMidY = (L.motorCanBottomZ + L.motorCanTopZ) / 2;
    const shaftDiaScale = isBrushless ? 1.5 : this.cadHardware.motorId === '716_coreless' ? 0.8 : 1.0;

    this.motorUnits.forEach((unit) => {
      const corelessGroup = unit.userData.corelessGroup as THREE.Group | undefined;
      if (corelessGroup) {
        corelessGroup.visible = !isBrushless;
        corelessGroup.position.y = canMidY;
        corelessGroup.scale.set(corelessDiaScale, corelessHeightScale, corelessDiaScale);
      }
      const brushlessGroup = unit.userData.brushlessGroup as THREE.Group | undefined;
      if (brushlessGroup) {
        brushlessGroup.visible = isBrushless;
        brushlessGroup.position.y = L.motorCanBottomZ;
        brushlessGroup.scale.set(blBcdScale, 1.0, blBcdScale);
      }
      const shaft = unit.userData.shaft as THREE.Mesh | undefined;
      if (shaft) {
        shaft.position.y = L.motorCanTopZ + (isBrushless ? 1.15 : 2.7);
        shaft.scale.set(shaftDiaScale, isBrushless ? 0.56 : 1.0, shaftDiaScale);
      }
    });

    // Toggle center electronics board: 4-Ch SI2302 MOSFET (Brushed) <-> 4-in-1 12A Brushless ESC (12× U/V/W pads + BT2.0)
    const brushedOnly = this.perfboardGroup.userData.brushedOnlyGroup as THREE.Group | undefined;
    const brushlessEsc = this.perfboardGroup.userData.brushlessEscGroup as THREE.Group | undefined;
    if (brushedOnly) brushedOnly.visible = !isBrushless;
    if (brushlessEsc) brushlessEsc.visible = isBrushless;

    // Switch mated battery plug between White PH2.0 (Brushed) and Royal-Blue BT2.0/A30 (Brushless)
    const plugMat = this.batteryGroup.userData.plugMat as THREE.MeshStandardMaterial | undefined;
    const plugMesh = this.batteryGroup.userData.plugMesh as THREE.Mesh | undefined;
    if (plugMat) {
      plugMat.color.setHex(isBrushless ? 0x1d4ed8 : 0xf8fafc);
    }
    if (plugMesh) {
      const targetWorldY = L.perfboardTopZ + (isBrushless ? 1.85 : 1.7);
      plugMesh.position.y = targetWorldY - this._elecBaseY.battery;
      const sx = Math.max(0.5, this.batteryGroup.scale.x);
      const sz = Math.max(0.5, this.batteryGroup.scale.z);
      plugMesh.scale.set((isBrushless ? 1.18 : 1.0) / sx, isBrushless ? 1.15 : 1.0, 1.0 / sz);
      plugMesh.position.z = 18.2 / sz;
    }

    // Rebuild 3D wiring harness to exact live wheelbase & 2-wire (brushed) vs 3-wire U/V/W (brushless)
    this._rebuildWiringHarness(isBrushless);
  }

  _syncMotorsPropsAndElectronicsToLayout(): void {
    const L = this.suite.layout;
    const p = L.params;
    const motor = getMotorPreset(this.cadHardware.motorId);
    const isBrushless = Boolean(motor.isBrushless) || p.motorMountType === 'brushless';
    const a = L.armHalfSpanMm;

    // 1. Reposition all 4 motors to match custom wheelbase
    this.motorUnits.forEach((unit, idx) => {
      const cfg = MOTOR_LAYOUT[idx];
      const mx = Math.sign(cfg.x) * a;
      const mz = Math.sign(cfg.z) * a;
      const base = unit.userData.basePos as THREE.Vector3;
      base.set(mx, 0, mz);
      unit.position.set(mx, 0, mz);
    });

    // 2. Reposition propellers + motion blur discs + rotation arrows to custom wheelbase & propSpec!
    this.propSpinners.forEach(({ mountGroup }, idx) => {
      const cfg = MOTOR_LAYOUT[idx];
      const mx = Math.sign(cfg.x) * a;
      const mz = Math.sign(cfg.z) * a;
      const base = mountGroup.userData.basePos as THREE.Vector3;
      base.set(mx, L.propHubZ, mz);
      mountGroup.position.set(mx, L.propHubZ, mz);
      const arcGroup = this.rotationOverlay.children[idx];
      if (arcGroup) {
        arcGroup.position.set(mx, L.propHubZ + 6.0, mz);
      }
    });
    this._rebuildPropellersInternal(this._cadPropSpec, false);

    // 3. Coaxial vertical offsets for electronics stack & LiPo battery bay!
    //    (Note: wiringGroup is synthesized directly at absolute `L` heights -> base Y = 0!)
    this._elecBaseY = {
      perfboard: L.zShiftStackMm,
      esp32: L.zShiftStackMm,
      mpu6050: L.zShiftStackMm,
      vl53l0x: Number((L.framePlateTopZ - 15.9).toFixed(3)),
      battery: Number((L.lipoCavity.recommendedCenterZ - 6.75).toFixed(3)),
      wiring: 0,
    };

    // Scale LiPo battery visual slightly if user narrows/widens bay beyond stock 26.6×40mm
    const batScaleX = THREE.MathUtils.clamp((p.batteryBayWidthMm - 1.6) / 25.0, 0.68, 1.28);
    const batScaleZ = THREE.MathUtils.clamp((p.batteryBayLengthMm - 3.0) / 37.0, 0.68, 1.32);
    this.batteryGroup.scale.set(batScaleX, 1, batScaleZ);

    // Hide VL53L0X sensor cleanly if front prow was turned OFF
    this.vl53l0xGroup.visible = this.tofEnabled && p.includeVl53l0xProw;

    // Sync Part 5A FPV Camera preview tilt angle
    this.camUnit.rotation.x = THREE.MathUtils.degToRad(p.camTiltDeg);

    // Sync motors, 4-in-1 ESC vs MOSFET driver, BT2.0 vs PH2.0 plug, and 2-wire vs 3-phase wiring harness
    this._syncPowertrainVisuals(isBrushless);

    // Re-apply active CAD hardware visuals (propellers & filament finish)
    this._applyCadHardwareVisuals(false);
  }

  /**
   * Hot-swaps the entire 3D CAD assembly, feature edges, dimension callouts, and Virtual Print Bed
   * from a newly synthesized Parametric Manifold `GeneratedCadSuite` with ZERO WASM or GPU memory leaks!
   */
  rebuildFromCadSuite(newSuite: GeneratedCadSuite): void {
    const oldSuite = this.suite;
    this.suite = newSuite;

    // 1. Collect shared materials that must survive the hot-swap
    const protectedMats = new Set<THREE.Material>([
      this.printBedFilamentMat,
      this.cadEdgeMat,
      ...this.partFilamentMats.values(),
    ]);

    // 2. Remove & dispose old printed groups, overlays, and print bed
    const oldFlightObjs = [
      this.frameGroup,
      this.skidCradleGroup,
      this.canopyGroup,
      this.guardsGroup,
      this.camPayloadGroup,
      this.lidarPayloadGroup,
      this.deckPayloadGroup,
      this.omniLidarPayloadGroup,
      this.dimensionOverlay,
      this.guideLines,
    ];
    for (const obj of oldFlightObjs) {
      this.flightGroup.remove(obj);
      this._disposeObject3D(obj, protectedMats);
    }
    this.root.remove(this.printBedGroup);
    this._disposeObject3D(this.printBedGroup, protectedMats);

    // 3. Free old custom WASM solids (safe no-op if oldSuite is the cached stock default!)
    if (oldSuite !== newSuite) {
      disposeCadSuite(oldSuite);
    }

    // 4. Rebuild all 3D printed parts, payloads, dimensions, explode guide lines, and print bed
    const getFilamentMat = (partId: string) => this._getFilamentMat(partId);
    const printed = buildAllPrintedFrameParts(newSuite, getFilamentMat, this.cadEdgeMat);
    this.frameGroup = printed.frameGroup;
    this.skidCradleGroup = printed.skidCradleGroup;
    this.canopyGroup = printed.canopyGroup;
    this.coaxMesh = printed.coaxMesh;
    this.guardsGroup = printed.guardsGroup;
    this.frontLedMat = printed.frontLedMat;
    this.rearLedMat = printed.rearLedMat;
    this.cadEdgeOverlays = [...printed.allEdgeOverlays];

    const payloads = buildModularPayloads(newSuite, getFilamentMat, this.cadEdgeMat);
    this.camPayloadGroup = payloads.camPayloadGroup;
    this.camUnit = payloads.camUnit;
    this.lidarPayloadGroup = payloads.lidarPayloadGroup;
    this.deckPayloadGroup = payloads.deckPayloadGroup;
    this.omniLidarPayloadGroup = payloads.omniLidarPayloadGroup;
    this.omniLidarRotor = payloads.omniLidarRotor;
    this.omniCadScanHalo = payloads.omniCadScanHalo;
    this.cadEdgeOverlays.push(...payloads.edgeOverlays);

    this.dimensionOverlay = buildDimensionOverlay(newSuite.layout);
    this.guideLines = this._buildExplodeGuideLines(newSuite.layout);
    this.printBedGroup = buildPrintBedScene(newSuite, this.printBedFilamentMat, {
      includePayloads: this.printBedShowPayloads,
    });
    this.root.add(this.printBedGroup);

    this.flightGroup.add(
      this.frameGroup,
      this.skidCradleGroup,
      this.canopyGroup,
      this.camPayloadGroup,
      this.lidarPayloadGroup,
      this.deckPayloadGroup,
      this.omniLidarPayloadGroup,
      this.guardsGroup,
      this.dimensionOverlay,
      this.guideLines
    );

    this.partGroups.frame = this.frameGroup;
    this.partGroups.skidCradle = this.skidCradleGroup;
    this.partGroups.canopy = this.canopyGroup;
    this.partGroups.camPod = this.camPayloadGroup;
    this.partGroups.lidarPod = this.lidarPayloadGroup;
    this.partGroups.universalDeck = this.deckPayloadGroup;
    this.partGroups.omniLidarPod = this.omniLidarPayloadGroup;
    this.partGroups.guards = this.guardsGroup;

    // 5. Re-register materials & restore EVERY user visibility/selection/clipping state cleanly!
    this._cadPropSpec = sanitizeCustomPropSpec(newSuite.layout.propSpec);
    this._registerMaterialsFromPartGroups();
    this.activeWheelbaseScale = 1.0;
    this._syncMotorsPropsAndElectronicsToLayout();

    this.setGuardsVisible(this.guardsEnabled);
    this.setCanopyVisible(this.canopyEnabled);
    this.setPayloadMode(this.payloadMode);
    this.setCadEdgesVisible(this.cadEdgesEnabled);
    this.setDimensionsVisible(this.dimensionsEnabled);
    this.setPrintBedMode(this.printBedMode);
    this.setPrintBedShowPayloads(this.printBedShowPayloads);
    this.setLocalClippingPlane(this._activeClippingPlane);
    this._refreshVisualStates();
  }

  _buildExplodeGuideLines(layout: DerivedCadLayout): THREE.Group {
    const group = new THREE.Group();
    const lineMat = new THREE.LineDashedMaterial({
      color: 0x38bdf8,
      dashSize: 2.2,
      gapSize: 1.8,
      transparent: true,
      opacity: 0.48,
    });

    const addLine = (p1: [number, number, number], p2: [number, number, number]) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(...p1),
        new THREE.Vector3(...p2),
      ]);
      const line = new THREE.Line(geo, lineMat);
      line.computeLineDistances();
      group.add(line);
    };

    const a = layout.armHalfSpanMm;
    const topGuideY = Math.max(180, layout.part5D.topZ + 115);
    addLine([0, -42, 0], [0, topGuideY, 0]);
    for (const m of MOTOR_LAYOUT) {
      const mx = Math.sign(m.x) * a;
      const mz = Math.sign(m.z) * a;
      addLine([mx, -18, mz], [mx, layout.propHubZ + 52, mz]);
    }
    return group;
  }

  _applyCadSwatchMaterial(colorId: string): void {
    const cfg = FILAMENT_COLORS.find((c) => c.id === colorId) || FILAMENT_COLORS[0];
    const apply = (mat: THREE.MeshPhysicalMaterial) => {
      mat.color.setHex(cfg.hex);
      mat.roughness = cfg.roughness;
      mat.metalness = cfg.metalness;
    };
    this.partFilamentMats.forEach(apply);
    apply(this.printBedFilamentMat);
  }

  _rebuildPropellersInternal(spec: Partial<CustomPropSpec>, updateCadSpec: boolean): void {
    const clean = rebuildPropellerSpinnerMeshes(this.propSpinners, spec, {
      blurDiscs: this.blurDiscs,
      thrustRings: this.thrustRings,
    });
    this.activePropSpec = clean;
    if (updateCadSpec) {
      this._cadPropSpec = { ...clean };
    }
    this.activePropScale = THREE.MathUtils.clamp(clean.diameterMm / 55.0, 0.72, 1.42);

    // Ensure shared prop & low-noise tip-stripe materials stay synced with clipping & selection/X-ray caches
    const planes = this._activeClippingPlane ? [this._activeClippingPlane] : [];
    for (const pm of this.propMaterials) {
      this._clippableMats.add(pm);
      pm.clippingPlanes = planes;
      pm.needsUpdate = true;
    }
    if (this.selectedPart || this.isolateMode || this.wiringHighlight) {
      this._refreshVisualStates();
    }
  }

  /**
   * Instantly rebuilds all 4 3D propeller blade meshes (< 5ms) for any custom propeller specification
   * (Standard vs Stealth Low-Noise Scimitar, 2/3/4 blades, diameter, pitch, chord, hub bore)
   * without triggering a full frame Manifold WASM rebuild, disposing old blade BufferGeometries cleanly.
   */
  rebuildPropellersForSpec(spec: CustomPropSpec): void {
    this._rebuildPropellersInternal(spec, true);
  }

  _applyCadHardwareVisuals(applyColor: boolean): void {
    const motor = getMotorPreset(this.cadHardware.motorId);
    const filament = getFilamentPreset(this.cadHardware.filamentId);
    const isBrushless =
      Boolean(motor.isBrushless) || this.suite.params.motorMountType === 'brushless';

    this._syncPowertrainVisuals(isBrushless);

    this._rebuildPropellersInternal(this._cadPropSpec, false);

    const isNonStockFilament = this.cadHardware.filamentId !== 'hyper_pla';
    const swatchCfg =
      FILAMENT_COLORS.find((c) => c.id === this.currentCadFilamentId) || FILAMENT_COLORS[0];

    const applyMat = (mat: THREE.MeshPhysicalMaterial) => {
      if (isNonStockFilament) {
        if (applyColor) {
          mat.color.setHex(filament.colorHex);
        }
        mat.roughness = filament.roughness;
        mat.metalness = filament.metalness;
      } else {
        if (applyColor) {
          mat.color.setHex(swatchCfg.hex);
        }
        mat.roughness = swatchCfg.roughness;
        mat.metalness = swatchCfg.metalness;
      }
    };
    this.partFilamentMats.forEach(applyMat);
    applyMat(this.printBedFilamentMat);
  }

  setFilamentColor(colorId: string): void {
    this.currentCadFilamentId = colorId;
    this._cadFilamentColorSynced = false;
    this._applyCadSwatchMaterial(colorId);
    if (this.cadHardware.filamentId !== 'hyper_pla') {
      const filament = getFilamentPreset(this.cadHardware.filamentId);
      const applyFinish = (mat: THREE.MeshPhysicalMaterial) => {
        mat.roughness = filament.roughness;
        mat.metalness = filament.metalness;
      };
      this.partFilamentMats.forEach(applyFinish);
      applyFinish(this.printBedFilamentMat);
    }
  }

  /**
   * Previews active CAD hardware selections (propeller preset, brushless bell, filament finish)
   * inside CAD 3D Mode without clobbering the chosen CAD swatch color unless `applyColor` is true.
   */
  applyCadHardwarePreview(hw: CadHardwareParams, applyColor = false): void {
    const prevPropId = this.cadHardware.propId;
    this.cadHardware = sanitizeCadHardware(hw);
    if (applyColor) {
      this._cadFilamentColorSynced = this.cadHardware.filamentId !== 'hyper_pla';
    }
    if (this.cadHardware.propId !== prevPropId) {
      const prop = getPropPreset(this.cadHardware.propId);
      this._cadPropSpec = sanitizeCustomPropSpec({
        ...this._cadPropSpec,
        profile: prop.profile,
        blades: prop.blades,
        diameterMm: prop.diameterMm,
      });
    }
    this._applyCadHardwareVisuals(applyColor);
  }

  /**
   * Morphs the 3D drone assembly live to match Parametric Component Workbench / CAD Build settings:
   * 3D filament material, Standard vs Low-Noise 2/3/4-blade custom propeller geometry, motor size/brushless bell,
   * wheelbase arm expansion (90..160mm), and Part 5A FPV camera tilt angle (0°..30°).
   */
  applyComponentCustomization(cfg: SimConfig): void {
    const filament = getFilamentPreset(cfg.filamentId);
    this.partFilamentMats.forEach((mat) => {
      mat.color.setHex(filament.colorHex);
      mat.roughness = filament.roughness;
      mat.metalness = filament.metalness;
    });

    const motor = getMotorPreset(cfg.motorId);
    const diaScale = THREE.MathUtils.clamp(motor.canDiaMm / 8.5, 0.7, 1.85);
    const heightScale = THREE.MathUtils.clamp(motor.canHeightMm / 20.0, 0.45, 1.3);

    const prop = getPropPreset(cfg.propId);
    const simPropSpec: CustomPropSpec = cfg.customProp
      ? sanitizeCustomPropSpec(cfg.customProp)
      : sanitizeCustomPropSpec({
          profile: prop.profile,
          blades: prop.blades,
          diameterMm: prop.diameterMm,
          pitchDeg: 22,
          chordScale: 1.0,
          hubBoreMm: 1.0,
        });

    const baseWb = this.suite.layout.wheelbaseMm || 110.0;
    const wbScale = THREE.MathUtils.clamp((cfg.wheelbaseMm || baseWb) / baseWb, 0.72, 1.48);
    this.activeWheelbaseScale = wbScale;

    this.frameGroup.scale.set(wbScale, 1, wbScale);

    // Slide each 360° prop guard radially along its 45° arm to match Simulator wheelbase override
    const deltaRadiusMm = (wbScale - 1.0) * this.suite.layout.armLengthMm;
    this.guardsGroup.children.forEach((podGuard, idx) => {
      const deg = this.suite.layout.armAnglesDeg[idx] ?? 45 + idx * 90;
      const rad = (deg * Math.PI) / 180;
      podGuard.position.set(Math.cos(rad) * deltaRadiusMm, 0, -Math.sin(rad) * deltaRadiusMm);
    });

    const isBrushless = Boolean(motor.isBrushless) || this.suite.params.motorMountType === 'brushless';
    this._syncPowertrainVisuals(isBrushless);

    this.motorUnits.forEach((unit) => {
      const base = unit.userData.basePos as THREE.Vector3;
      unit.position.set(base.x * wbScale, 0, base.z * wbScale);
      if (!isBrushless) {
        const bodyGroup = unit.userData.bodyGroup as THREE.Group | undefined;
        if (bodyGroup) {
          bodyGroup.scale.set(diaScale, heightScale, diaScale);
        }
      }
    });

    this.propSpinners.forEach(({ mountGroup }) => {
      const base = mountGroup.userData.basePos as THREE.Vector3;
      mountGroup.position.set(base.x * wbScale, base.y, base.z * wbScale);
    });
    this._rebuildPropellersInternal(simPropSpec, false);

    this.camUnit.rotation.x = THREE.MathUtils.degToRad(
      THREE.MathUtils.clamp(cfg.fpvCameraTiltDeg ?? 12, 0, 35)
    );
  }

  setCadEdgesVisible(visible: boolean): void {
    this.cadEdgesEnabled = visible;
    for (const edge of this.cadEdgeOverlays) {
      edge.visible = visible;
    }
  }

  /**
   * Applies local clipping plane ONLY to drone part meshes/edges (leaving studio floor,
   * sectionPlaneHelper, dimension overlays, rotation arrows, and guide lines completely unclipped!).
   */
  setLocalClippingPlane(plane: THREE.Plane | null): void {
    this._activeClippingPlane = plane;
    const planes = plane ? [plane] : [];
    this._clippableMats.forEach((mat) => {
      mat.clippingPlanes = planes;
      mat.needsUpdate = true;
    });
  }

  updateSectionHelper(enabled: boolean, axis: 'x' | 'y' | 'z', offsetMm: number): void {
    this.sectionPlaneHelper.visible = enabled && !this.printBedMode;
    if (!enabled) return;

    if (axis === 'x') {
      this.sectionPlaneHelper.rotation.set(0, Math.PI / 2, 0);
      this.sectionPlaneHelper.position.set(offsetMm, 26, 0);
      this.sectionPlaneHelper.scale.set(1, 0.72, 1);
    } else if (axis === 'y') {
      this.sectionPlaneHelper.rotation.set(Math.PI / 2, 0, 0);
      this.sectionPlaneHelper.position.set(0, offsetMm, 0);
      this.sectionPlaneHelper.scale.set(1, 1.52, 1);
    } else {
      this.sectionPlaneHelper.rotation.set(0, 0, 0);
      this.sectionPlaneHelper.position.set(0, 26, offsetMm);
      this.sectionPlaneHelper.scale.set(1, 0.72, 1);
    }
  }

  setGuardsVisible(visible: boolean): void {
    this.guardsEnabled = visible;
    this.guardsGroup.visible = visible;
  }

  setCanopyVisible(visible: boolean): void {
    this.canopyEnabled = visible;
    this.canopyGroup.visible = visible;
  }

  setLedsEnabled(enabled: boolean): void {
    this.ledsEnabled = enabled;
  }

  setTofVisible(visible: boolean): void {
    this.tofEnabled = visible;
    this.vl53l0xGroup.visible = visible && this.suite.params.includeVl53l0xProw;
  }

  setPayloadMode(mode: PayloadMode): void {
    this.payloadMode = mode;
    this.camPayloadGroup.visible = mode === 'camera';
    this.lidarPayloadGroup.visible = mode === 'lidar';
    this.deckPayloadGroup.visible = mode === 'deck';
    this.omniLidarPayloadGroup.visible = mode === 'omniLidar';
  }

  setPrintBedMode(enabled: boolean): void {
    this.printBedMode = enabled;
    this.flightGroup.visible = !enabled;
    this.printBedGroup.visible = enabled;
    if (enabled) this.sectionPlaneHelper.visible = false;
  }

  setPrintBedShowPayloads(showAll10: boolean): void {
    this.printBedShowPayloads = showAll10;
    setPrintBedShowPayloads(this.printBedGroup, showAll10);
  }

  setDimensionsVisible(visible: boolean): void {
    this.dimensionsEnabled = visible;
    this.dimensionOverlay.visible = visible;
  }

  setRotationArrowsVisible(visible: boolean): void {
    this.rotationOverlay.visible = visible;
  }

  setExplodeTarget(val: number): void {
    this.targetExplode = THREE.MathUtils.clamp(val, 0, 1);
  }

  setWiringHighlight(enabled: boolean): void {
    this.wiringHighlight = enabled;
    this._refreshVisualStates();
  }

  setSelection(partId: string | null, isolate = this.isolateMode): void {
    this.selectedPart = partId;
    this.isolateMode = isolate;
    this._refreshVisualStates();
  }

  _refreshVisualStates(): void {
    this._materialCache.forEach((orig, mat) => {
      mat.transparent = orig.transparent;
      mat.opacity = orig.opacity;
      const std = mat as THREE.MeshStandardMaterial;
      if (std.emissive) {
        std.emissive.setHex(orig.emissiveHex);
        std.emissiveIntensity = orig.emissiveIntensity;
      }
      mat.depthWrite = !orig.transparent;
    });

    const dimOthers = Boolean((this.isolateMode && this.selectedPart) || this.wiringHighlight);
    const focusPart = this.wiringHighlight ? 'wiring' : this.selectedPart;

    if (dimOthers && focusPart) {
      this.flightGroup.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.userData.partId) return;
        const isTarget = obj.userData.partId === focusPart;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (!isTarget) {
            m.transparent = true;
            m.opacity = this.wiringHighlight ? 0.16 : 0.14;
            m.depthWrite = false;
          }
        });
      });
    }

    if (this.selectedPart && !this.wiringHighlight) {
      const targetPart = this.selectedPart;
      this.flightGroup.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || obj.userData.partId !== targetPart) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          const orig = this._materialCache.get(m);
          const std = m as THREE.MeshStandardMaterial;
          if (std.emissive && (!orig || orig.emissiveIntensity < 0.5)) {
            std.emissive.setHex(0x0ea5e9);
            std.emissiveIntensity = 0.24;
          }
        });
      });
    }

    if (this.wiringHighlight) {
      for (const item of this.wiringMats) {
        item.mat.emissiveIntensity = 0.95;
      }
    }
  }

  update(dt: number, sim: { throttle: number; pitch: number; roll: number; yaw: number; autoHover: boolean }): void {
    this._time += dt;
    if (this.printBedMode) return;

    const diff = this.targetExplode - this.explodeFactor;
    if (Math.abs(diff) > 0.0005) {
      this.explodeFactor += diff * Math.min(1, dt * 8.5);
    } else {
      this.explodeFactor = this.targetExplode;
    }

    const e = this.explodeFactor;
    this.guideLines.visible = e > 0.03;

    this.frameGroup.position.set(0, 0, 0);
    this.skidCradleGroup.position.set(0, -e * 18, 0);
    // VL53L0X sits on TOP of nose prow -> lifts cleanly up & forward in Exploded View!
    this.vl53l0xGroup.position.set(0, this._elecBaseY.vl53l0x + e * 14, -e * 12);
    this.batteryGroup.position.set(0, this._elecBaseY.battery - e * 38, 0);
    this.perfboardGroup.position.set(0, this._elecBaseY.perfboard + e * 16, 0);
    this.esp32Group.position.set(0, this._elecBaseY.esp32 + e * 34, 0);
    this.mpu6050Group.position.set(0, this._elecBaseY.mpu6050 + e * 52, 0);
    this.canopyGroup.position.set(0, e * 68, 0);
    this.coaxMesh.visible = e < 0.14;
    this.camPayloadGroup.position.set(0, e * 92, 0);
    this.lidarPayloadGroup.position.set(0, e * 92, 0);
    this.deckPayloadGroup.position.set(0, e * 92, 0);
    this.omniLidarPayloadGroup.position.set(0, e * 92, 0);
    this.omniCadScanHalo.visible = this.payloadMode === 'omniLidar' && e < 0.15;
    if (this.omniLidarPayloadGroup.visible) {
      // Smooth CAD preview rotation (~2.2 rev/s so the dual-lens optical turret & sweep wedge are readable!)
      this.omniLidarRotor.rotation.y -= dt * Math.PI * 4.4;
    }
    this.guardsGroup.position.set(0, e * 22, 0);
    this.wiringGroup.position.set(0, this._elecBaseY.wiring + e * 4, 0);
    this.wiringGroup.visible = e < 0.25;

    this.motorUnits.forEach((unit) => {
      const base = unit.userData.basePos as THREE.Vector3;
      unit.position.set(base.x, -e * 22, base.z);
    });

    this.propSpinners.forEach(({ mountGroup }) => {
      const base = mountGroup.userData.basePos as THREE.Vector3;
      mountGroup.position.set(base.x, base.y + e * 42, base.z);
    });

    // Pulsing Wi-Fi & Navigation Strobe LEDs
    this.wifiLedMat.emissiveIntensity = 1.4 + Math.sin(this._time * 5.0) * 1.2;
    if (this.ledsEnabled) {
      const isArmed = sim.autoHover || sim.throttle > 0.05;
      this.frontLedMat.emissiveIntensity = isArmed ? 4.2 : 2.2;
      const cyc = (this._time * (isArmed ? 2.4 : 1.0)) % 1.0;
      const strobe = cyc < 0.1 || (cyc > 0.2 && cyc < 0.3) ? 5.0 : 0.4;
      this.rearLedMat.emissiveIntensity = strobe;
    } else {
      this.frontLedMat.emissiveIntensity = 0;
      this.rearLedMat.emissiveIntensity = 0;
    }

    // Quadcopter X-Mixer & Attitude Simulation
    const baseThrottle = sim.autoHover ? 0.53 : sim.throttle;
    const pitch = sim.autoHover ? Math.sin(this._time * 1.1) * 0.12 : sim.pitch;
    const roll = sim.autoHover ? Math.cos(this._time * 0.85) * 0.14 : sim.roll;
    const yaw = sim.autoHover ? Math.sin(this._time * 0.6) * 0.1 : sim.yaw;

    const mix = [
      baseThrottle > 0.01 ? THREE.MathUtils.clamp(baseThrottle + roll * 0.28 - pitch * 0.28 + yaw * 0.24, 0.05, 1) : 0,
      baseThrottle > 0.01 ? THREE.MathUtils.clamp(baseThrottle - roll * 0.28 - pitch * 0.28 - yaw * 0.24, 0.05, 1) : 0,
      baseThrottle > 0.01 ? THREE.MathUtils.clamp(baseThrottle + roll * 0.28 + pitch * 0.28 - yaw * 0.24, 0.05, 1) : 0,
      baseThrottle > 0.01 ? THREE.MathUtils.clamp(baseThrottle - roll * 0.28 + pitch * 0.28 + yaw * 0.24, 0.05, 1) : 0,
    ];
    this.motorOutputs = mix;

    this.propSpinners.forEach(({ spinner, cfg }, idx) => {
      const mOut = mix[idx];
      const radPerSec = mOut * 82.0;
      const dir = cfg.cw ? -1 : 1;
      spinner.rotation.y += dir * radPerSec * dt;

      // Spin 1103 brushless outrunner rotor bell together with the propeller shaft!
      const blRotor = this.motorUnits[idx]?.userData.brushlessRotor as THREE.Group | undefined;
      if (blRotor && this.motorUnits[idx]?.userData.brushlessGroup?.visible) {
        blRotor.rotation.y += dir * radPerSec * dt;
      }

      const blur = this.blurDiscs[idx];
      (blur.material as THREE.MeshBasicMaterial).opacity =
        mOut > 0.15 ? Math.min(0.32, (mOut - 0.15) * 0.42) : 0;

      const wash = this.thrustRings[idx];
      if (mOut > 0.2 && e < 0.05) {
        const phase = (this._time * (2.4 + mOut * 2.5) + idx * 0.37) % 1.0;
        wash.position.y = -3.0 - phase * 22.0;
        const s = (0.72 + phase * 0.42) * this.activePropScale;
        wash.scale.set(s, s, 1);
        (wash.material as THREE.MeshBasicMaterial).opacity = (1.0 - phase) * mOut * 0.26;
      } else {
        (wash.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    });

    const explodedFloorLift = e * 40.0;
    const canLift = e < 0.05 && baseThrottle > 0.41;
    let targetY = explodedFloorLift;
    let targetRotX = 0;
    let targetRotZ = 0;
    let targetRotY = 0;

    if (canLift) {
      const excess = (baseThrottle - 0.41) / 0.59;
      targetY = 6.0 + excess * 26.0 + Math.sin(this._time * 2.8) * 1.3;
      targetRotX = -pitch * 0.28;
      targetRotZ = -roll * 0.28;
      targetRotY = yaw * 0.35;
    } else if (e < 0.05 && baseThrottle > 0.05) {
      targetY = Math.abs(Math.sin(this._time * 45)) * baseThrottle * 0.35;
    }

    const lerpAmt = Math.min(1, dt * 5.5);
    this.flightGroup.position.y = THREE.MathUtils.lerp(this.flightGroup.position.y, targetY, lerpAmt);
    this.flightGroup.rotation.x = THREE.MathUtils.lerp(this.flightGroup.rotation.x, targetRotX, lerpAmt);
    this.flightGroup.rotation.z = THREE.MathUtils.lerp(this.flightGroup.rotation.z, targetRotZ, lerpAmt);
    this.flightGroup.rotation.y = THREE.MathUtils.lerp(this.flightGroup.rotation.y, targetRotY, lerpAmt);
  }

  /**
   * Drives the 3D Manifold CAD assembly directly from the 250Hz 6-DOF SITL Physics Engine.
   */
  updateFromSimulator(dt: number, state: SimState): void {
    this._time += dt;
    if (this.printBedMode) return;

    this.explodeFactor = 0;
    this.targetExplode = 0;
    this.guideLines.visible = false;

    this.frameGroup.position.set(0, 0, 0);
    this.skidCradleGroup.position.set(0, 0, 0);
    this.vl53l0xGroup.position.set(0, this._elecBaseY.vl53l0x, 0);
    this.batteryGroup.position.set(0, this._elecBaseY.battery, 0);
    this.perfboardGroup.position.set(0, this._elecBaseY.perfboard, 0);
    this.esp32Group.position.set(0, this._elecBaseY.esp32, 0);
    this.mpu6050Group.position.set(0, this._elecBaseY.mpu6050, 0);
    this.canopyGroup.position.set(0, 0, 0);
    this.coaxMesh.visible = true;
    this.camPayloadGroup.position.set(0, 0, 0);
    this.lidarPayloadGroup.position.set(0, 0, 0);
    this.deckPayloadGroup.position.set(0, 0, 0);
    this.omniLidarPayloadGroup.position.set(0, 0, 0);
    // In Simulator Mode, SimArena draws the real 36-ray 360° obstacle scan — hide the static CAD preview halo!
    this.omniCadScanHalo.visible = false;
    if (this.omniLidarPayloadGroup.visible) {
      // LDROBOT LD19 spins clockwise at 10 Hz (~62.8 rad/s); animate visibly at ~6.5 rev/s in 60fps WebGL
      this.omniLidarRotor.rotation.y -= dt * Math.PI * 13.0;
    }
    this.guardsGroup.position.set(0, 0, 0);
    this.wiringGroup.position.set(0, this._elecBaseY.wiring, 0);
    this.wiringGroup.visible = true;

    const wbScale = this.activeWheelbaseScale;
    this.motorUnits.forEach((unit) => {
      const base = unit.userData.basePos as THREE.Vector3;
      unit.position.set(base.x * wbScale, 0, base.z * wbScale);
    });

    this.propSpinners.forEach(({ mountGroup }) => {
      const base = mountGroup.userData.basePos as THREE.Vector3;
      mountGroup.position.set(base.x * wbScale, base.y, base.z * wbScale);
    });

    this.flightGroup.position.set(...state.positionMm);
    this.flightGroup.quaternion.set(...state.quaternion);

    this.motorOutputs = [...state.motorOutputs];

    this.propSpinners.forEach(({ spinner, cfg }, idx) => {
      const mOut = state.motorOutputs[idx];
      const radPerSec = mOut * 88.0;
      const dir = cfg.cw ? -1 : 1;
      spinner.rotation.y += dir * radPerSec * dt;

      const blRotor = this.motorUnits[idx]?.userData.brushlessRotor as THREE.Group | undefined;
      if (blRotor && this.motorUnits[idx]?.userData.brushlessGroup?.visible) {
        blRotor.rotation.y += dir * radPerSec * dt;
      }

      const blur = this.blurDiscs[idx];
      (blur.material as THREE.MeshBasicMaterial).opacity =
        mOut > 0.12 ? Math.min(0.36, (mOut - 0.12) * 0.44) : 0;

      const wash = this.thrustRings[idx];
      if (mOut > 0.18) {
        const phase = (this._time * (2.4 + mOut * 2.6) + idx * 0.37) % 1.0;
        wash.position.y = -3.0 - phase * 22.0;
        const s = (0.72 + phase * 0.42) * this.activePropScale;
        wash.scale.set(s, s, 1);
        (wash.material as THREE.MeshBasicMaterial).opacity = (1.0 - phase) * mOut * 0.28;
      } else {
        (wash.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    });

    // Pulsing XIAO ESP32-C3 Wi-Fi LED + Armed / Low-Battery Triple-Blink Nav LEDs
    this.wifiLedMat.emissiveIntensity = 1.4 + Math.sin(this._time * 5.0) * 1.2;
    if (this.ledsEnabled) {
      if (state.lowBatWarn) {
        const warnCyc = (this._time * 2.2) % 1.0;
        const tripleBlink =
          (warnCyc >= 0.0 && warnCyc < 0.09) ||
          (warnCyc >= 0.16 && warnCyc < 0.25) ||
          (warnCyc >= 0.32 && warnCyc < 0.41);
        this.frontLedMat.emissiveIntensity = tripleBlink ? 5.2 : 0.35;
        this.rearLedMat.emissiveIntensity = tripleBlink ? 6.0 : 0.25;
      } else {
        this.frontLedMat.emissiveIntensity = state.isArmed ? 4.4 : 2.0;
        const cyc = (this._time * (state.isArmed ? 2.4 : 1.0)) % 1.0;
        const strobe = cyc < 0.1 || (cyc > 0.2 && cyc < 0.3) ? 5.0 : 0.4;
        this.rearLedMat.emissiveIntensity = strobe;
      }
    } else {
      this.frontLedMat.emissiveIntensity = 0;
      this.rearLedMat.emissiveIntensity = 0;
    }
  }

  /**
   * Cleanly restores origin pose, stock CAD geometry/materials, and clears prop wash effects when exiting Simulator Mode.
   */
  resetSimPose(): void {
    this.flightGroup.position.set(0, 0, 0);
    this.flightGroup.quaternion.identity();
    this.motorOutputs = [0, 0, 0, 0];

    this.activeWheelbaseScale = 1.0;
    this.frameGroup.scale.set(1, 1, 1);
    this.guardsGroup.children.forEach((podGuard) => podGuard.position.set(0, 0, 0));

    this.propSpinners.forEach((_, idx) => {
      if (this.blurDiscs[idx]) {
        (this.blurDiscs[idx].material as THREE.MeshBasicMaterial).opacity = 0;
      }
      if (this.thrustRings[idx]) {
        (this.thrustRings[idx].material as THREE.MeshBasicMaterial).opacity = 0;
      }
    });

    // Restore exact current custom CAD layout (motor type/diameter, prop size, wheelbase, electronics Z, cam tilt)
    // AND re-apply active CAD hardware preview (2/3-blade props, brushless ring, filament finish/color)!
    this._applyCadSwatchMaterial(this.currentCadFilamentId);
    this._syncMotorsPropsAndElectronicsToLayout();
    if (this._cadFilamentColorSynced) {
      this._applyCadHardwareVisuals(true);
    }
  }

  exportSTL(mode = 'plate'): string {
    return exportManifoldCadFile(this.suite, mode, this.activePropSpec);
  }
}
