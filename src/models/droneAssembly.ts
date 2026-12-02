import * as THREE from 'three';
import { FILAMENT_COLORS } from '../data/partsData';
import type { GeneratedCadSuite } from '../cad/manifoldParts';
import { create3DPrintBumpTexture } from '../textures/proceduralTextures';
import { buildAllPrintedFrameParts } from './frameBuilder';
import { buildModularPayloads, type PayloadMode } from './payloadsBuilder';
import { buildMotors, buildPropellers, MOTOR_LAYOUT } from './motorsAndProps';
import {
  buildPerfboardDriver,
  buildESP32Board,
  buildVL53L0XModule,
  buildMPU6050Module,
  buildLiPoBattery,
} from './electronicsBuilder';
import { buildWiringHarness } from './wiringBuilder';
import { buildDimensionOverlay } from './dimensionOverlay';
import { buildPrintBedScene, exportManifoldCadFile } from './printBedPreview';

export class DroneAssembly {
  suite: GeneratedCadSuite;
  root: THREE.Group;
  flightGroup: THREE.Group;
  filamentMat: THREE.MeshStandardMaterial;
  cadEdgeMat: THREE.LineBasicMaterial;
  cadEdgeOverlays: THREE.LineSegments[];
  frameGroup: THREE.Group;
  skidCradleGroup: THREE.Group;
  canopyGroup: THREE.Group;
  camPayloadGroup: THREE.Group;
  lidarPayloadGroup: THREE.Group;
  deckPayloadGroup: THREE.Group;
  payloadMode: PayloadMode;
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
  propSpinners: any[];
  blurDiscs: THREE.Mesh[];
  thrustRings: THREE.Mesh[];
  rotationOverlay: THREE.Group;
  wiringGroup: THREE.Group;
  wiringMats: any[];
  dimensionOverlay: THREE.Group;
  printBedGroup: THREE.Group;
  guideLines: THREE.Group;
  sectionPlaneHelper: THREE.Mesh;
  partGroups: Record<string, THREE.Group>;
  _materialCache: Map<any, any>;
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
  motorOutputs: number[];
  _time: number;

  constructor(suite: GeneratedCadSuite) {
    this.suite = suite;
    this.root = new THREE.Group();
    this.root.name = 'MicroDroneRoot';

    this.flightGroup = new THREE.Group();
    this.flightGroup.name = 'DroneFlightBody';
    this.root.add(this.flightGroup);

    // Hyper PLA 0.2mm-nozzle micro-layer material (DoubleSide so live CAD Cross-Section cuts show interior wall thickness!)
    const bumpTex = create3DPrintBumpTexture();
    const defaultCol = FILAMENT_COLORS[0];
    this.filamentMat = new THREE.MeshStandardMaterial({
      color: defaultCol.hex,
      roughness: defaultCol.roughness,
      metalness: defaultCol.metalness,
      bumpMap: bumpTex,
      bumpScale: 0.065,
      side: THREE.DoubleSide,
    });

    this.cadEdgeMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.52,
    });

    // Build all 4 Watertight Manifold 3D-Printed Sub-Assemblies
    const printed = buildAllPrintedFrameParts(suite, this.filamentMat, this.cadEdgeMat);
    this.frameGroup = printed.frameGroup;
    this.skidCradleGroup = printed.skidCradleGroup;
    this.canopyGroup = printed.canopyGroup;
    this.guardsGroup = printed.guardsGroup;
    this.frontLedMat = printed.frontLedMat;
    this.rearLedMat = printed.rearLedMat;
    this.cadEdgeOverlays = [...printed.allEdgeOverlays];

    // Build all 3 Swappable Modular Top Payload Assemblies (Camera / Forward LiDAR / Universal Sled)
    const payloads = buildModularPayloads(suite, this.filamentMat, this.cadEdgeMat);
    this.camPayloadGroup = payloads.camPayloadGroup;
    this.lidarPayloadGroup = payloads.lidarPayloadGroup;
    this.deckPayloadGroup = payloads.deckPayloadGroup;
    this.cadEdgeOverlays.push(...payloads.edgeOverlays);
    this.payloadMode = 'none';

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

    const { propsRoot, propSpinners, blurDiscs, thrustRings, rotationOverlay } = buildPropellers();
    this.propsGroup = propsRoot;
    this.propSpinners = propSpinners;
    this.blurDiscs = blurDiscs;
    this.thrustRings = thrustRings;
    this.rotationOverlay = rotationOverlay;

    const { wiringGroup, highlightableMats } = buildWiringHarness();
    this.wiringGroup = wiringGroup;
    this.wiringMats = highlightableMats;

    this.dimensionOverlay = buildDimensionOverlay();

    // Virtual 3D Print Bed Layout (with all 7 support-free objects from Manifold FullPlate!)
    this.printBedGroup = buildPrintBedScene(suite, this.filamentMat);
    this.root.add(this.printBedGroup);

    // Visual translucent Laser Cutting Plane helper for CAD Cross-Section inspection
    const planeGeo = new THREE.PlaneGeometry(175, 95);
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

    this.guideLines = this._buildExplodeGuideLines();
    this.guideLines.visible = false;

    this.flightGroup.add(
      this.frameGroup,
      this.skidCradleGroup,
      this.canopyGroup,
      this.camPayloadGroup,
      this.lidarPayloadGroup,
      this.deckPayloadGroup,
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

    // Enable DoubleSide on solid parts & cache original material states for X-Ray Isolate mode
    this._materialCache = new Map();
    this.flightGroup.traverse((obj: any) => {
      if (obj.isMesh && obj.userData.partId) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m: any) => {
          if (!m.transparent) m.side = THREE.DoubleSide;
          if (!this._materialCache.has(m)) {
            this._materialCache.set(m, {
              transparent: m.transparent,
              opacity: m.opacity,
              emissiveHex: m.emissive ? m.emissive.getHex() : 0,
              emissiveIntensity: m.emissiveIntensity ?? 0,
            });
          }
        });
      }
    });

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

    this.motorOutputs = [0, 0, 0, 0];
    this._time = 0;
  }

  _buildExplodeGuideLines() {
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

    addLine([0, -40, 0], [0, 104, 0]);
    for (const m of MOTOR_LAYOUT) {
      addLine([m.x, -16, m.z], [m.x, 78, m.z]);
    }
    return group;
  }

  setFilamentColor(colorId: string) {
    const cfg = FILAMENT_COLORS.find((c) => c.id === colorId) || FILAMENT_COLORS[0];
    this.filamentMat.color.setHex(cfg.hex);
    this.filamentMat.roughness = cfg.roughness;
    this.filamentMat.metalness = cfg.metalness;
  }

  setCadEdgesVisible(visible: boolean) {
    this.cadEdgesEnabled = visible;
    for (const edge of this.cadEdgeOverlays) {
      edge.visible = visible;
    }
  }

  updateSectionHelper(enabled: boolean, axis: 'x' | 'y' | 'z', offsetMm: number) {
    this.sectionPlaneHelper.visible = enabled && !this.printBedMode;
    if (!enabled) return;

    if (axis === 'x') {
      this.sectionPlaneHelper.rotation.set(0, Math.PI / 2, 0);
      this.sectionPlaneHelper.position.set(offsetMm, 20, 0);
      this.sectionPlaneHelper.scale.set(1, 0.75, 1);
    } else if (axis === 'y') {
      this.sectionPlaneHelper.rotation.set(Math.PI / 2, 0, 0);
      this.sectionPlaneHelper.position.set(0, offsetMm, 0);
      this.sectionPlaneHelper.scale.set(1, 1.85, 1);
    } else {
      this.sectionPlaneHelper.rotation.set(0, 0, 0);
      this.sectionPlaneHelper.position.set(0, 20, offsetMm);
      this.sectionPlaneHelper.scale.set(1, 0.75, 1);
    }
  }

  setGuardsVisible(visible: boolean) {
    this.guardsEnabled = visible;
    this.guardsGroup.visible = visible;
  }

  setCanopyVisible(visible: boolean) {
    this.canopyEnabled = visible;
    this.canopyGroup.visible = visible;
  }

  setLedsEnabled(enabled: boolean) {
    this.ledsEnabled = enabled;
  }

  setTofVisible(visible: boolean) {
    this.tofEnabled = visible;
    this.vl53l0xGroup.visible = visible;
  }

  setPayloadMode(mode: PayloadMode) {
    this.payloadMode = mode;
    this.camPayloadGroup.visible = mode === 'camera';
    this.lidarPayloadGroup.visible = mode === 'lidar';
    this.deckPayloadGroup.visible = mode === 'deck';
  }

  setPrintBedMode(enabled: boolean) {
    this.printBedMode = enabled;
    this.flightGroup.visible = !enabled;
    this.printBedGroup.visible = enabled;
    if (enabled) this.sectionPlaneHelper.visible = false;
  }

  setDimensionsVisible(visible: boolean) {
    this.dimensionOverlay.visible = visible;
  }

  setRotationArrowsVisible(visible: boolean) {
    this.rotationOverlay.visible = visible;
  }

  setExplodeTarget(val: number) {
    this.targetExplode = THREE.MathUtils.clamp(val, 0, 1);
  }

  setWiringHighlight(enabled: boolean) {
    this.wiringHighlight = enabled;
    this._refreshVisualStates();
  }

  setSelection(partId: string | null, isolate = this.isolateMode) {
    this.selectedPart = partId;
    this.isolateMode = isolate;
    this._refreshVisualStates();
  }

  _refreshVisualStates() {
    this._materialCache.forEach((orig, mat) => {
      mat.transparent = orig.transparent;
      mat.opacity = orig.opacity;
      if (mat.emissive) {
        mat.emissive.setHex(orig.emissiveHex);
        mat.emissiveIntensity = orig.emissiveIntensity;
      }
      mat.depthWrite = !orig.transparent;
    });

    const dimOthers = (this.isolateMode && this.selectedPart) || this.wiringHighlight;
    const focusPart = this.wiringHighlight ? 'wiring' : this.selectedPart;

    if (dimOthers && focusPart) {
      this.flightGroup.traverse((obj: any) => {
        if (!obj.isMesh || !obj.userData.partId) return;
        const isTarget = obj.userData.partId === focusPart;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m: any) => {
          if (!isTarget) {
            m.transparent = true;
            m.opacity = this.wiringHighlight ? 0.16 : 0.14;
            m.depthWrite = false;
          }
        });
      });
    }

    if (this.selectedPart && !this.wiringHighlight) {
      const targetGroup = this.partGroups[this.selectedPart];
      if (targetGroup) {
        targetGroup.traverse((obj: any) => {
          if (!obj.isMesh) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m: any) => {
            const orig = this._materialCache.get(m);
            if (m.emissive && (!orig || orig.emissiveIntensity < 0.5)) {
              m.emissive.setHex(0x0ea5e9);
              m.emissiveIntensity = 0.22;
            }
          });
        });
      }
    }

    if (this.wiringHighlight) {
      for (const item of this.wiringMats) {
        item.mat.emissiveIntensity = 0.95;
      }
    }
  }

  update(dt: number, sim: { throttle: number; pitch: number; roll: number; yaw: number; autoHover: boolean }) {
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
    this.vl53l0xGroup.position.set(0, -e * 14, -e * 10);
    this.batteryGroup.position.set(0, -e * 38, 0);
    this.perfboardGroup.position.set(0, e * 16, 0);
    this.esp32Group.position.set(0, e * 34, 0);
    this.mpu6050Group.position.set(0, e * 52, 0);
    this.canopyGroup.position.set(0, e * 68, 0);
    this.camPayloadGroup.position.set(0, e * 88, 0);
    this.lidarPayloadGroup.position.set(0, e * 88, 0);
    this.deckPayloadGroup.position.set(0, e * 88, 0);
    this.guardsGroup.position.set(0, e * 22, 0);
    this.wiringGroup.position.set(0, e * 4, 0);
    this.wiringGroup.visible = e < 0.45;

    this.motorUnits.forEach((unit) => {
      const base = unit.userData.basePos;
      unit.position.set(base.x, -e * 22, base.z);
    });

    this.propSpinners.forEach(({ mountGroup }) => {
      const base = mountGroup.userData.basePos;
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

      const blur = this.blurDiscs[idx];
      (blur.material as THREE.MeshBasicMaterial).opacity =
        mOut > 0.15 ? Math.min(0.32, (mOut - 0.15) * 0.42) : 0;

      const wash = this.thrustRings[idx];
      if (mOut > 0.2 && e < 0.05) {
        const phase = (this._time * (2.4 + mOut * 2.5) + idx * 0.37) % 1.0;
        wash.position.y = -3.0 - phase * 22.0;
        const s = 0.72 + phase * 0.42;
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

  exportSTL(mode = 'plate'): string {
    return exportManifoldCadFile(this.suite, mode);
  }
}
