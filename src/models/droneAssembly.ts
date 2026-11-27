import * as THREE from 'three';
import { FILAMENT_COLORS } from '../data/partsData';
import { create3DPrintBumpTexture } from '../textures/proceduralTextures';
import {
  buildFrame,
  buildSkidCradle,
  buildAeroCanopy,
  buildPropGuards,
} from './frameBuilder';
import { buildMotors, buildPropellers, MOTOR_LAYOUT } from './motorsAndProps';
import {
  buildPerfboardDriver,
  buildESP32Board,
  buildMPU6050Module,
  buildLiPoBattery,
} from './electronicsBuilder';
import { buildWiringHarness } from './wiringBuilder';
import { buildDimensionOverlay } from './dimensionOverlay';
import { buildPrintBedScene, exportSupportFreeSTL } from './printBedPreview';

export class DroneAssembly {
  root: THREE.Group;
  flightGroup: THREE.Group;
  filamentMat: THREE.MeshStandardMaterial;
  frameGroup: THREE.Group;
  skidCradleGroup: THREE.Group;
  canopyGroup: THREE.Group;
  frontLedMat: THREE.MeshStandardMaterial;
  rearLedMat: THREE.MeshStandardMaterial;
  guardsGroup: THREE.Group;
  perfboardGroup: THREE.Group;
  esp32Group: THREE.Group;
  wifiLedMat: THREE.MeshStandardMaterial;
  mpu6050Group: THREE.Group;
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
  partGroups: Record<string, THREE.Group>;
  _materialCache: Map<any, any>;
  explodeFactor: number;
  targetExplode: number;
  selectedPart: string | null;
  isolateMode: boolean;
  wiringHighlight: boolean;
  guardsEnabled: boolean;
  canopyEnabled: boolean;
  ledsEnabled: boolean;
  printBedMode: boolean;
  motorOutputs: number[];
  _time: number;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'MicroDroneRoot';

    // Flight physics pivot sits inside root so drone lifts/tilts smoothly while keeping ground plane stationary
    this.flightGroup = new THREE.Group();
    this.flightGroup.name = 'DroneFlightBody';
    this.root.add(this.flightGroup);

    // Shared 3D-printed Hyper PLA filament material with ultra-fine 0.2mm-nozzle micro-layer texture
    const bumpTex = create3DPrintBumpTexture();
    const defaultCol = FILAMENT_COLORS[0];
    this.filamentMat = new THREE.MeshStandardMaterial({
      color: defaultCol.hex,
      roughness: defaultCol.roughness,
      metalness: defaultCol.metalness,
      bumpMap: bumpTex,
      bumpScale: 0.08, // Finer 0.12mm layer finish for 0.2mm nozzle!
    });

    // Build all 4 Support-Free 3D-Printed Sub-Assemblies
    this.frameGroup = buildFrame(this.filamentMat);
    this.skidCradleGroup = buildSkidCradle(this.filamentMat);
    const { canopyGroup, frontLedMat, rearLedMat } = buildAeroCanopy(this.filamentMat);
    this.canopyGroup = canopyGroup;
    this.frontLedMat = frontLedMat;
    this.rearLedMat = rearLedMat;
    this.guardsGroup = buildPropGuards(this.filamentMat);

    // Electronics & Propulsion Sub-Assemblies
    this.perfboardGroup = buildPerfboardDriver();
    const { esp32Group, wifiLedMat } = buildESP32Board();
    this.esp32Group = esp32Group;
    this.wifiLedMat = wifiLedMat;
    this.mpu6050Group = buildMPU6050Module();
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

    // Virtual 3D Print Bed Layout (256x256mm PEI Plate with all 4 parts laid flat support-free!)
    this.printBedGroup = buildPrintBedScene(this.filamentMat);
    this.root.add(this.printBedGroup);

    // Dashed vertical assembly guide lines shown during Exploded View
    this.guideLines = this._buildExplodeGuideLines();
    this.guideLines.visible = false;

    // Add everything to flight body
    this.flightGroup.add(
      this.frameGroup,
      this.skidCradleGroup,
      this.canopyGroup,
      this.guardsGroup,
      this.perfboardGroup,
      this.esp32Group,
      this.mpu6050Group,
      this.batteryGroup,
      this.motorsGroup,
      this.propsGroup,
      this.wiringGroup,
      this.rotationOverlay,
      this.dimensionOverlay,
      this.guideLines
    );

    // Map partId -> group for fast selection / isolation
    this.partGroups = {
      frame: this.frameGroup,
      skidCradle: this.skidCradleGroup,
      canopy: this.canopyGroup,
      guards: this.guardsGroup,
      perfboard: this.perfboardGroup,
      esp32: this.esp32Group,
      mpu6050: this.mpu6050Group,
      battery: this.batteryGroup,
      motors: this.motorsGroup,
      propellers: this.propsGroup,
      wiring: this.wiringGroup,
    };

    // Store original material properties for X-Ray isolate mode
    this._materialCache = new Map();
    this.flightGroup.traverse((obj: any) => {
      if (obj.isMesh && obj.userData.partId) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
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
    this.guardsEnabled = true;
    this.canopyEnabled = true;
    this.ledsEnabled = true;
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

    const addLine = (p1, p2) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(...p1),
        new THREE.Vector3(...p2),
      ]);
      const line = new THREE.Line(geo, lineMat);
      line.computeLineDistances();
      group.add(line);
    };

    // Center electronics + canopy + bottom cradle axis
    addLine([0, -40, 0], [0, 102, 0]);
    for (const m of MOTOR_LAYOUT) {
      addLine([m.x, -16, m.z], [m.x, 78, m.z]);
    }
    return group;
  }

  setFilamentColor(colorId) {
    const cfg = FILAMENT_COLORS.find((c) => c.id === colorId) || FILAMENT_COLORS[0];
    this.filamentMat.color.setHex(cfg.hex);
    this.filamentMat.roughness = cfg.roughness;
    this.filamentMat.metalness = cfg.metalness;
  }

  setGuardsVisible(visible) {
    this.guardsEnabled = visible;
    this.guardsGroup.visible = visible;
  }

  setCanopyVisible(visible) {
    this.canopyEnabled = visible;
    this.canopyGroup.visible = visible;
  }

  setLedsEnabled(enabled) {
    this.ledsEnabled = enabled;
  }

  setPrintBedMode(enabled) {
    this.printBedMode = enabled;
    this.flightGroup.visible = !enabled;
    this.printBedGroup.visible = enabled;
  }

  setDimensionsVisible(visible) {
    this.dimensionOverlay.visible = visible;
  }

  setRotationArrowsVisible(visible) {
    this.rotationOverlay.visible = visible;
  }

  setExplodeTarget(val) {
    this.targetExplode = THREE.MathUtils.clamp(val, 0, 1);
  }

  setWiringHighlight(enabled) {
    this.wiringHighlight = enabled;
    this._refreshVisualStates();
  }

  setSelection(partId, isolate = this.isolateMode) {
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
      const targetGroup = this.partGroups[this.selectedPart];
      if (targetGroup) {
        targetGroup.traverse((obj: any) => {
          if (!obj.isMesh) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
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

  update(dt, sim) {
    this._time += dt;
    if (this.printBedMode) return;

    // 1. Smooth Exploded View interpolation (now separates all 4 modular 3D-printed parts!)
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
    this.batteryGroup.position.set(0, -e * 38, 0);
    this.perfboardGroup.position.set(0, e * 16, 0);
    this.esp32Group.position.set(0, e * 34, 0);
    this.mpu6050Group.position.set(0, e * 52, 0);
    this.canopyGroup.position.set(0, e * 68, 0);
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

    // 2. Pulsing Wi-Fi & Navigation Strobe LEDs
    this.wifiLedMat.emissiveIntensity = 1.4 + Math.sin(this._time * 5.0) * 1.2;
    if (this.ledsEnabled) {
      const isArmed = sim.autoHover || sim.throttle > 0.05;
      this.frontLedMat.emissiveIntensity = isArmed ? 4.2 : 2.2;
      // Realistic double-blink aviation rear red strobe!
      const cyc = (this._time * (isArmed ? 2.4 : 1.0)) % 1.0;
      const strobe = (cyc < 0.1 || (cyc > 0.2 && cyc < 0.3)) ? 5.0 : 0.4;
      this.rearLedMat.emissiveIntensity = strobe;
    } else {
      this.frontLedMat.emissiveIntensity = 0;
      this.rearLedMat.emissiveIntensity = 0;
    }

    // 3. Quadcopter X-Mixer & Autonomous Hover / Attitude Simulation
    const baseThrottle = sim.autoHover ? 0.54 : sim.throttle;
    const pitch = sim.autoHover ? Math.sin(this._time * 1.1) * 0.12 : sim.pitch;
    const roll = sim.autoHover ? Math.cos(this._time * 0.85) * 0.14 : sim.roll;
    const yaw = sim.autoHover ? Math.sin(this._time * 0.6) * 0.10 : sim.yaw;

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

    // Lift entire exploded stack smoothly above floor so dropped LiPo + Skid Cradle float cleanly above grid
    const explodedFloorLift = e * 40.0;
    const canLift = e < 0.05 && baseThrottle > 0.42;
    let targetY = explodedFloorLift;
    let targetRotX = 0;
    let targetRotZ = 0;
    let targetRotY = 0;

    if (canLift) {
      const excess = (baseThrottle - 0.42) / 0.58;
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

  exportSTL(mode = 'plate') {
    return exportSupportFreeSTL(mode);
  }
}
