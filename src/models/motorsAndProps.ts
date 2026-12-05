import * as THREE from 'three';
import { CAD_LAYOUT } from '../cad/manifoldParts';
import { createBrushedMetalTexture, createLabelSprite } from '../textures/proceduralTextures';

export interface MotorConfig {
  id: string;
  label: string;
  sub: string;
  x: number;
  z: number;
  cw: boolean;
  isFront: boolean;
  wireA: number;
  wireB: number;
  capColor: number;
}

export interface PropSpinnerEntry {
  mountGroup: THREE.Group;
  spinner: THREE.Group;
  blades2Group: THREE.Group;
  blades3Group: THREE.Group;
  cfg: MotorConfig;
}

const ARM_SPAN = CAD_LAYOUT.armHalfSpanMm;

export const MOTOR_LAYOUT: MotorConfig[] = [
  { id: 'M1', label: 'M1 • CW', sub: 'หน้าซ้าย (D4)', x: -ARM_SPAN, z: -ARM_SPAN, cw: true, isFront: true, wireA: 0xdc2626, wireB: 0x2563eb, capColor: 0x1d4ed8 },
  { id: 'M2', label: 'M2 • CCW', sub: 'หน้าขวา (D2)', x: ARM_SPAN, z: -ARM_SPAN, cw: false, isFront: true, wireA: 0xf1f5f9, wireB: 0x18181b, capColor: 0x1e293b },
  { id: 'M3', label: 'M3 • CCW', sub: 'หลังซ้าย (D3)', x: -ARM_SPAN, z: ARM_SPAN, cw: false, isFront: false, wireA: 0xf1f5f9, wireB: 0x18181b, capColor: 0x1e293b },
  { id: 'M4', label: 'M4 • CW', sub: 'หลังขวา (D10)', x: ARM_SPAN, z: ARM_SPAN, cw: true, isFront: false, wireA: 0xdc2626, wireB: 0x2563eb, capColor: 0x1d4ed8 },
];

/**
 * Generates an aerodynamically twisted airfoil blade geometry (one blade extending along +X, mirrored for 2-blade prop).
 * Uses a true rigid orthonormal 2D rotation matrix (det = +1) so thickness never shears and leading edge
 * always lifts (+Y) into the spin direction to push air DOWNWARD (-Y):
 * - CW (viewed from +Y): +X blade sweeps toward +Z => leading edge is +Z (pitchAngle > 0 lifts +Z up)
 * - CCW (viewed from +Y): +X blade sweeps toward -Z => leading edge is -Z (pitchAngle < 0 lifts -Z up)
 */
function createTwistedBladeGeometry(cw: boolean): THREE.BufferGeometry {
  const dirSign = cw ? 1 : -1;
  const rInner = 2.4;
  const rOuter = CAD_LAYOUT.propDiameterMm / 2; // 27.5mm radius (55mm diameter)
  const radialSegs = 22;
  const chordSegs = 10;

  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= radialSegs; i++) {
    const t = i / radialSegs; // 0 at hub -> 1 at wingtip
    const r = rInner + t * (rOuter - rInner);

    // Realistic micro-drone chord profile (widens mid-blade, tapers smoothly at tip)
    const chord =
      t < 0.15
        ? 3.2 + (t / 0.15) * 3.8
        : 7.0 * Math.pow(Math.sin(Math.PI * (0.28 + 0.72 * t)), 0.72) + 1.1 * (1 - t);

    // Slight aerodynamic forward sweep into rotation direction
    const sweep = Math.sin(t * Math.PI) * 1.4 * dirSign;

    // Realistic blade pitch twist: steeper near hub (~32 deg), flatter at tip (~14 deg)
    const pitchAngle = (0.56 - 0.30 * t) * dirSign;

    // Blade thickness (thicker at root for strength, razor-thin at tip)
    const maxThick = 0.95 * (1 - 0.72 * t) + 0.18;

    const cosP = Math.cos(pitchAngle);
    const sinP = Math.sin(pitchAngle);

    // Closed cross-section loop: u runs -0.5 -> +0.5 on upper cambered surface, then +0.5 -> -0.5 on lower surface
    for (let j = 0; j <= chordSegs * 2; j++) {
      let u: number;
      let camber: number;
      let thick: number;
      if (j <= chordSegs) {
        const n = j / chordSegs;
        u = n - 0.5;
        camber = Math.sin(n * Math.PI) * maxThick * 0.45;
        thick = Math.sin(n * Math.PI) * maxThick * 0.55;
      } else {
        const n = 1 - (j - chordSegs) / chordSegs;
        u = n - 0.5;
        camber = Math.sin(n * Math.PI) * maxThick * 0.45;
        thick = -Math.sin(n * Math.PI) * maxThick * 0.35;
      }

      const localZ = u * chord;
      const localY = camber + thick;

      // True rigid 2D rotation (det = cos^2 + sin^2 = +1):
      // CW (sinP > 0): +Z leading edge rotates to +Y (higher), -Z trailing edge to -Y (lower)
      // CCW (sinP < 0): -Z leading edge rotates to +Y (higher), +Z trailing edge to -Y (lower)
      const rotZ = localZ * cosP - localY * sinP + sweep;
      const rotY = localZ * sinP + localY * cosP;

      positions.push(r, rotY, rotZ);
    }
  }

  const ringVerts = chordSegs * 2 + 1;
  for (let i = 0; i < radialSegs; i++) {
    for (let j = 0; j < ringVerts - 1; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      // Outward-facing counter-clockwise winding (+Y normals on upper surface, -Y on lower surface)
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds 4x Coreless 8520 Brushed Motors (Ø 8.5mm × 20.0mm) aligned to CAD_LAYOUT.motorCanBottomZ..motorCanTopZ
 */
export function buildMotors(): { motorsRoot: THREE.Group; motorUnits: THREE.Group[] } {
  const motorsRoot = new THREE.Group();
  motorsRoot.name = 'Motors8520Group';
  motorsRoot.userData.partId = 'motors';

  const metalTex = createBrushedMetalTexture();
  const canMat = new THREE.MeshStandardMaterial({
    map: metalTex,
    color: 0xdbe3ec,
    metalness: 0.88,
    roughness: 0.28,
  });

  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.96,
    roughness: 0.14,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a44a,
    metalness: 0.86,
    roughness: 0.25,
  });

  const brushlessGoldMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.9,
    roughness: 0.22,
  });

  const brushlessCopperMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.85,
    roughness: 0.3,
  });

  const canBotY = CAD_LAYOUT.motorCanBottomZ; // 8.50mm
  const canTopY = CAD_LAYOUT.motorCanTopZ;    // 28.50mm
  const canMidY = (canBotY + canTopY) / 2;    // 18.50mm

  const motorUnits: THREE.Group[] = [];

  for (const cfg of MOTOR_LAYOUT) {
    const unit = new THREE.Group();
    unit.name = `Motor_${cfg.id}`;
    unit.position.set(cfg.x, 0, cfg.z);
    unit.userData.basePos = new THREE.Vector3(cfg.x, 0, cfg.z);
    unit.userData.config = cfg;

    // Centered body sub-group so parametric diameter/height scaling stays centered on canMidY
    const bodyGroup = new THREE.Group();
    bodyGroup.position.y = canMidY;
    unit.add(bodyGroup);
    unit.userData.bodyGroup = bodyGroup;

    // Main brushed aluminum cylinder can: y = 8.50 .. 28.50mm (20mm tall, r = 4.25mm)
    const canGeo = new THREE.CylinderGeometry(4.25, 4.25, 19.6, 32);
    const canMesh = new THREE.Mesh(canGeo, canMat);
    canMesh.castShadow = true;
    canMesh.receiveShadow = true;
    bodyGroup.add(canMesh);

    // Rolled crimp bevels at top & bottom of motor can
    const crimpGeo = new THREE.TorusGeometry(4.02, 0.26, 10, 32);
    for (const cy of [canBotY + 0.2 - canMidY, canTopY - 0.2 - canMidY]) {
      const crimp = new THREE.Mesh(crimpGeo, canMat);
      crimp.rotation.x = Math.PI / 2;
      crimp.position.y = cy;
      bodyGroup.add(crimp);
    }

    // Optional anodized gold/copper brushless bell & stator ring (toggled for 1103 brushless)
    const brushlessRing = new THREE.Group();
    brushlessRing.visible = false;
    const goldBellBand = new THREE.Mesh(
      new THREE.CylinderGeometry(4.42, 4.42, 7.6, 28),
      brushlessGoldMat
    );
    goldBellBand.position.y = 4.8;
    brushlessRing.add(goldBellBand);
    const copperStator = new THREE.Mesh(
      new THREE.CylinderGeometry(3.85, 3.85, 5.2, 20),
      brushlessCopperMat
    );
    copperStator.position.y = -2.2;
    brushlessRing.add(copperStator);
    bodyGroup.add(brushlessRing);
    unit.userData.brushlessRing = brushlessRing;

    // Top sintered brass bearing boss
    const bossGeo = new THREE.CylinderGeometry(1.65, 1.85, 1.0, 20);
    const boss = new THREE.Mesh(bossGeo, brassMat);
    boss.position.y = canTopY + 0.35 - canMidY;
    bodyGroup.add(boss);

    // 1.0mm Hardened steel motor shaft (y = 28.50 .. 33.90mm)
    const shaftGeo = new THREE.CylinderGeometry(0.5, 0.5, 5.4, 16);
    const shaft = new THREE.Mesh(shaftGeo, shaftMat);
    shaft.position.y = canTopY + 2.7;
    shaft.castShadow = true;
    unit.add(shaft);
    unit.userData.shaft = shaft;

    // Bottom plastic colored end-bell (Blue for CW, Dark Charcoal for CCW)
    const endbellMat = new THREE.MeshStandardMaterial({
      color: cfg.capColor,
      roughness: 0.55,
      metalness: 0.05,
    });
    const endbellGeo = new THREE.CylinderGeometry(4.05, 3.85, 1.6, 28);
    const endbell = new THREE.Mesh(endbellGeo, endbellMat);
    endbell.position.y = canBotY - 0.7 - canMidY;
    endbell.castShadow = true;
    bodyGroup.add(endbell);

    // Strain-relief nub where motor wires exit endbell
    const nubGeo = new THREE.BoxGeometry(2.8, 1.1, 1.5);
    const nub = new THREE.Mesh(nubGeo, endbellMat);
    nub.position.y = canBotY - 1.45 - canMidY;
    bodyGroup.add(nub);

    // Little solder pad tabs on motor bottom
    const tabGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.4, 10);
    const matA = new THREE.MeshStandardMaterial({ color: cfg.wireA, roughness: 0.5 });
    const matB = new THREE.MeshStandardMaterial({ color: cfg.wireB, roughness: 0.5 });
    const tabA = new THREE.Mesh(tabGeo, matA);
    tabA.position.set(-0.75, canBotY - 1.9 - canMidY, 0);
    const tabB = new THREE.Mesh(tabGeo, matB);
    tabB.position.set(0.75, canBotY - 1.9 - canMidY, 0);
    bodyGroup.add(tabA, tabB);

    unit.traverse((c) => {
      if (c instanceof THREE.Mesh) c.userData.partId = 'motors';
    });

    motorsRoot.add(unit);
    motorUnits.push(unit);
  }

  return { motorsRoot, motorUnits };
}

/**
 * Builds 4x 55mm Aerodynamically Twisted Propellers + Spinning Blur Discs + Direction Arrows
 * positioned at CAD_LAYOUT.propHubZ (32.70mm).
 */
export function buildPropellers(): {
  propsRoot: THREE.Group;
  propSpinners: PropSpinnerEntry[];
  blurDiscs: THREE.Mesh[];
  thrustRings: THREE.Mesh[];
  rotationOverlay: THREE.Group;
} {
  const propsRoot = new THREE.Group();
  propsRoot.name = 'Propellers55mmGroup';
  propsRoot.userData.partId = 'propellers';

  const frontPropMat = new THREE.MeshPhysicalMaterial({
    color: 0xff621a, // Hi-Vis Signal Orange for Front Orientation
    roughness: 0.24,
    metalness: 0.04,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
    side: THREE.DoubleSide,
  });

  const rearPropMat = new THREE.MeshPhysicalMaterial({
    color: 0x202733, // Sleek Smoke Carbon for Rear
    roughness: 0.26,
    metalness: 0.08,
    clearcoat: 0.5,
    clearcoatRoughness: 0.2,
    side: THREE.DoubleSide,
  });

  const cwBladeGeo = createTwistedBladeGeometry(true);
  const ccwBladeGeo = createTwistedBladeGeometry(false);

  const propSpinners: PropSpinnerEntry[] = [];
  const blurDiscs: THREE.Mesh[] = [];
  const thrustRings: THREE.Mesh[] = [];
  const rotationOverlay = new THREE.Group();
  rotationOverlay.name = 'RotationDirectionOverlay';
  rotationOverlay.visible = false;

  const hubY = CAD_LAYOUT.propHubZ; // 32.70mm

  for (const cfg of MOTOR_LAYOUT) {
    const mountGroup = new THREE.Group();
    mountGroup.position.set(cfg.x, hubY, cfg.z);
    mountGroup.userData.basePos = new THREE.Vector3(cfg.x, hubY, cfg.z);
    mountGroup.userData.config = cfg;

    const spinner = new THREE.Group();
    const mat = cfg.isFront ? frontPropMat : rearPropMat;
    const bladeGeo = cfg.cw ? cwBladeGeo : ccwBladeGeo;

    // Central molded propeller hub barrel
    const hubGeo = new THREE.CylinderGeometry(2.55, 2.75, 3.8, 24);
    const hub = new THREE.Mesh(hubGeo, mat);
    hub.position.y = -0.3;
    hub.castShadow = true;
    spinner.add(hub);

    // Aerodynamic rounded nose spinner dome (top reaches ~34.4mm)
    const domeGeo = new THREE.SphereGeometry(2.55, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const dome = new THREE.Mesh(domeGeo, mat);
    dome.position.y = 1.5;
    dome.scale.set(1, 0.72, 1);
    dome.castShadow = true;
    spinner.add(dome);

    // 2-Blade group (default, 180° spacing)
    const blades2Group = new THREE.Group();
    for (let b = 0; b < 2; b++) {
      const blade = new THREE.Mesh(bladeGeo, mat);
      blade.rotation.y = b * Math.PI;
      blade.castShadow = true;
      blade.receiveShadow = true;
      blades2Group.add(blade);
    }
    spinner.add(blades2Group);

    // 3-Blade Tri-Blade group (120° spacing, toggled by Parametric Workbench)
    const blades3Group = new THREE.Group();
    blades3Group.visible = false;
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(bladeGeo, mat);
      blade.rotation.y = (b * Math.PI * 2) / 3;
      blade.castShadow = true;
      blade.receiveShadow = true;
      blades3Group.add(blade);
    }
    spinner.add(blades3Group);

    // Stagger starting angles slightly for realistic studio look
    spinner.rotation.y = cfg.cw ? 0.55 : -0.45;
    mountGroup.add(spinner);

    // Translucent Motion-Blur Rotor Disc (fades in smoothly as throttle increases)
    const blurGeo = new THREE.RingGeometry(3.0, 27.6, 48);
    blurGeo.rotateX(-Math.PI / 2);
    const blurMat = new THREE.MeshBasicMaterial({
      color: cfg.isFront ? 0xff7a33 : 0x64748b,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const blurDisc = new THREE.Mesh(blurGeo, blurMat);
    blurDisc.position.y = 0.25;
    mountGroup.add(blurDisc);

    // Downwash airflow visual pulse ring
    const washGeo = new THREE.RingGeometry(10.0, 24.5, 36);
    washGeo.rotateX(-Math.PI / 2);
    const washMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const washRing = new THREE.Mesh(washGeo, washMat);
    washRing.position.y = -6.0;
    mountGroup.add(washRing);

    // CW / CCW Curved Arrow Indicator + Floating Badge (toggled in UI)
    const accentHex = cfg.cw ? 0xf97316 : 0x38bdf8;
    const accentCss = cfg.cw ? '#f97316' : '#38bdf8';
    const arcGroup = new THREE.Group();
    arcGroup.position.set(cfg.x, hubY + 6.0, cfg.z);

    const arcMat = new THREE.MeshBasicMaterial({ color: accentHex });
    // Two 120-deg curved arrows around the rotor perimeter
    for (const startA of [0.3, Math.PI + 0.3]) {
      const pts: THREE.Vector3[] = [];
      const arcSpan = 1.65;
      for (let k = 0; k <= 16; k++) {
        const a = startA + (k / 16) * arcSpan * (cfg.cw ? 1 : -1);
        pts.push(new THREE.Vector3(Math.cos(a) * 20.5, 0, Math.sin(a) * 20.5));
      }
      const arcCurve = new THREE.CatmullRomCurve3(pts);
      const arcTube = new THREE.Mesh(new THREE.TubeGeometry(arcCurve, 16, 0.55, 8, false), arcMat);
      arcGroup.add(arcTube);

      // Arrowhead cone at tip
      const endPt = pts[pts.length - 1];
      const prevPt = pts[pts.length - 2];
      const tangent = new THREE.Vector3().subVectors(endPt, prevPt).normalize();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.65, 3.8, 12), arcMat);
      cone.position.copy(endPt);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
      arcGroup.add(cone);
    }

    const badge = createLabelSprite(cfg.label, cfg.sub, accentCss);
    const outX = Math.sign(cfg.x) * 4.0;
    const outZ = Math.sign(cfg.z) * 6.0;
    badge.position.set(outX, 7.2, outZ);
    badge.scale.set(17, 4.25, 1);
    arcGroup.add(badge);
    rotationOverlay.add(arcGroup);

    mountGroup.traverse((c) => {
      if (c instanceof THREE.Mesh && c !== blurDisc && c !== washRing) {
        c.userData.partId = 'propellers';
      }
    });

    propsRoot.add(mountGroup);
    propSpinners.push({ mountGroup, spinner, blades2Group, blades3Group, cfg });
    blurDiscs.push(blurDisc);
    thrustRings.push(washRing);
  }

  return { propsRoot, propSpinners, blurDiscs, thrustRings, rotationOverlay };
}
