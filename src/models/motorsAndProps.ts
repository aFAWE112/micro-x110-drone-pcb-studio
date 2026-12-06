import * as THREE from 'three';
import { sanitizeCustomPropSpec, type CustomPropSpec } from '../cad/cadParams';
import { CAD_LAYOUT } from '../cad/manifoldParts';
import {
  createBrushedMetalTexture,
  createBrushlessBellTexture,
  createLabelSprite,
} from '../textures/proceduralTextures';

/** Shared 3-Phase BLDC wire & terminal color coding: U (Orange), V (Cyan), W (Silver-White) */
export const BRUSHLESS_PHASE_COLORS = [0xf97316, 0x38bdf8, 0xe2e8f0] as const;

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
  bladesGroup: THREE.Group;
  hubMesh: THREE.Mesh;
  domeMesh: THREE.Mesh;
  bodyMat: THREE.MeshPhysicalMaterial;
  tipAccentMat: THREE.MeshPhysicalMaterial;
  cfg: MotorConfig;
}

const ARM_SPAN = CAD_LAYOUT.armHalfSpanMm;

export const MOTOR_LAYOUT: MotorConfig[] = [
  { id: 'M1', label: 'M1 • CW', sub: 'หน้าซ้าย (D4)', x: -ARM_SPAN, z: -ARM_SPAN, cw: true, isFront: true, wireA: 0xdc2626, wireB: 0x2563eb, capColor: 0x1d4ed8 },
  { id: 'M2', label: 'M2 • CCW', sub: 'หน้าขวา (D2)', x: ARM_SPAN, z: -ARM_SPAN, cw: false, isFront: true, wireA: 0xf1f5f9, wireB: 0x18181b, capColor: 0x1e293b },
  { id: 'M3', label: 'M3 • CCW', sub: 'หลังซ้าย (D3)', x: -ARM_SPAN, z: ARM_SPAN, cw: false, isFront: false, wireA: 0xf1f5f9, wireB: 0x18181b, capColor: 0x1e293b },
  { id: 'M4', label: 'M4 • CW', sub: 'หลังขวา (D10)', x: ARM_SPAN, z: ARM_SPAN, cw: true, isFront: false, wireA: 0xdc2626, wireB: 0x2563eb, capColor: 0x1d4ed8 },
];

function smooth01(x: number): number {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}

/**
 * Generates an aerodynamically twisted parametric airfoil blade geometry along +X:
 * - `standard`: classic straight/mildly swept micro-drone airfoil with clean rounded tip and linear pitch washout.
 * - `low_noise`: stealth scimitar swept-tip blade (mid-blade forward belly -> dramatic backward tip rake,
 *   sharply tapered low-vortex needle tip, upturned acoustic winglet flare on outer 18%, owl-feather
 *   serrated trailing edge on t ∈ [0.42, 0.92], steeper acoustic washout, and subtle tip-accent material group).
 *
 * Uses a true rigid orthonormal 2D rotation matrix (det = +1) so thickness never shears and leading edge
 * always lifts (+Y) into the spin direction to push air DOWNWARD (-Y):
 * - CW (viewed from +Y): +X blade sweeps toward +Z => leading edge is +Z (pitchAngle > 0 lifts +Z up)
 * - CCW (viewed from +Y): +X blade sweeps toward -Z => leading edge is -Z (pitchAngle < 0 lifts -Z up)
 */
export function createTwistedBladeGeometry(
  cw: boolean,
  rawSpec?: Partial<CustomPropSpec>
): THREE.BufferGeometry {
  const spec = sanitizeCustomPropSpec(rawSpec);
  const isLowNoise = spec.profile === 'low_noise';
  const dirSign = cw ? 1 : -1;
  const rInner = spec.hubBoreMm >= 1.25 ? 2.45 : 2.2;
  const rOuter = spec.diameterMm / 2;
  const scaleR = rOuter / 27.5;
  const pitchRad = (spec.pitchDeg * Math.PI) / 180;
  const chordScale = spec.chordScale * Math.pow(scaleR, 0.85);

  const radialSegs = isLowNoise ? 48 : 24;
  const chordSegs = isLowNoise ? 12 : 10;

  // For low_noise scimitar backward rake (~5.85mm * scaleR), pull tip radius slightly along arc so
  // true swept outer diameter stays strictly <= spec.diameterMm (never clips prop guards!).
  const maxBackRake = 5.85 * scaleR;
  const rEnd = isLowNoise
    ? Math.sqrt(Math.max(rInner * rInner + 4.0, rOuter * rOuter - maxBackRake * maxBackRake))
    : rOuter;

  const positions: number[] = [];
  const bodyIndices: number[] = [];
  const accentIndices: number[] = [];

  for (let i = 0; i <= radialSegs; i++) {
    const t = i / radialSegs; // 0 at hub -> 1 at wingtip
    const rNom = rInner + t * (rOuter - rInner);
    const r = isLowNoise ? rNom - (rOuter - rEnd) * Math.pow(t, 2.2) : rNom;

    let chord: number;
    let sweep: number;
    let pitchAngle: number;
    let tipLiftY: number;

    if (!isLowNoise) {
      // Standard micro-drone airfoil: clean mild forward sweep, broad rounded tip, linear pitch washout
      const rootBlend = smooth01(t / 0.18);
      const midProfile =
        7.1 * Math.pow(Math.sin(Math.PI * (0.22 + 0.66 * t)), 0.62) + 0.8 * (1 - t);
      const tipRound = t > 0.88 ? 1 - 0.48 * Math.pow((t - 0.88) / 0.12, 2.0) : 1.0;
      chord = Math.max(1.2 * chordScale, (3.0 * (1 - rootBlend) + midProfile * rootBlend) * tipRound * chordScale);
      sweep = Math.sin(t * Math.PI) * 1.4 * scaleR * dirSign;
      pitchAngle = (pitchRad * 1.45 - pitchRad * 0.72 * t) * dirSign;
      tipLiftY = 0;
    } else {
      // Stealth Low-Noise Scimitar: muscular mid-chord belly -> sharply tapered low-vortex needle tip
      const rootBlend = smooth01(t / 0.16);
      const belly =
        8.4 * Math.pow(Math.sin(Math.PI * (0.16 + 0.74 * Math.pow(t, 0.82))), 0.82);
      const outerTaper = t > 0.52 ? 1 - 0.42 * Math.pow((t - 0.52) / 0.48, 1.45) : 1.0;
      chord = Math.max(
        1.35 * chordScale,
        (3.1 * (1 - rootBlend) + belly * rootBlend) * outerTaper * chordScale
      );

      // Dramatic scimitar sweep: mild forward mid-blade belly (+1.75mm), then deep backward rake (-5.85mm at tip)
      const fwdBelly = Math.sin(Math.min(1, t / 0.68) * Math.PI) * 1.75;
      const backRake = t > 0.45 ? Math.pow((t - 0.45) / 0.55, 2.0) * 5.85 : 0;
      sweep = (fwdBelly - backRake) * scaleR * dirSign;

      // Steeper acoustic pitch washout so the fast outer tip slices at a gentler whisper-quiet angle
      pitchAngle = (pitchRad * 1.56 - pitchRad * 1.06 * t) * dirSign;

      // Upturned acoustic winglet flare on outermost 18% of blade span
      tipLiftY = t > 0.82 ? Math.pow((t - 0.82) / 0.18, 1.8) * 1.25 * scaleR : 0;
    }

    // Blade thickness (strong root, razor-sleek tip)
    const maxThick = (0.98 * (1 - 0.70 * t) + 0.20) * Math.pow(scaleR, 0.6);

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

      // Owl-feather trailing-edge serrations on low-noise blades for t ∈ [0.42, 0.92]
      let serrationOffsetZ = 0;
      if (isLowNoise && t >= 0.42 && t <= 0.92) {
        const uRel = u * dirSign; // +0.5 leading edge, -0.5 trailing edge
        if (uRel < -0.05) {
          const teWeight = Math.pow(Math.min(1, (-uRel - 0.05) / 0.45), 1.35);
          const sPhase = (t - 0.42) / 0.50;
          const env = Math.sin(sPhase * Math.PI);
          const wave = Math.sin(sPhase * 5 * Math.PI * 2);
          serrationOffsetZ = dirSign * teWeight * env * wave * 0.62 * chordScale;
        }
      }

      const localZ = u * chord + serrationOffsetZ;
      const localY = camber + thick;

      // True rigid 2D rotation (det = cos^2 + sin^2 = +1)
      const rotZ = localZ * cosP - localY * sinP + sweep;
      const rotY = localZ * sinP + localY * cosP + tipLiftY;

      positions.push(r, rotY, rotZ);
    }
  }

  const ringVerts = chordSegs * 2 + 1;

  for (let i = 0; i < radialSegs; i++) {
    const tMid = (i + 0.5) / radialSegs;
    const targetList = isLowNoise && tMid >= 0.78 && tMid <= 0.92 ? accentIndices : bodyIndices;
    for (let j = 0; j < ringVerts - 1; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      // Outward-facing counter-clockwise winding (+Y normals on upper surface, -Y on lower surface)
      targetList.push(a, d, b);
      targetList.push(b, d, c);
    }
  }

  // Cap root and wingtip rings cleanly so close-up views show solid airfoil tips
  const addRingCenter = (ringIdx: number): number => {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    const count = ringVerts - 1;
    const base = ringIdx * ringVerts;
    for (let j = 0; j < count; j++) {
      const pIdx = (base + j) * 3;
      sx += positions[pIdx];
      sy += positions[pIdx + 1];
      sz += positions[pIdx + 2];
    }
    const vertIdx = positions.length / 3;
    positions.push(sx / count, sy / count, sz / count);
    return vertIdx;
  };

  const rootCenter = addRingCenter(0);
  const tipCenter = addRingCenter(radialSegs);
  const tipBase = radialSegs * ringVerts;
  for (let j = 0; j < ringVerts - 1; j++) {
    // Root cap faces -X
    bodyIndices.push(rootCenter, j + 1, j);
    // Tip cap faces +X
    bodyIndices.push(tipCenter, tipBase + j, tipBase + j + 1);
  }

  const allIndices =
    accentIndices.length > 0 ? bodyIndices.concat(accentIndices) : bodyIndices;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(allIndices);
  if (isLowNoise && accentIndices.length > 0) {
    geo.addGroup(0, bodyIndices.length, 0);
    geo.addGroup(bodyIndices.length, accentIndices.length, 1);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds 4x parametric motor assemblies containing BOTH:
 * - `corelessGroup`: Coreless Brushed aluminum cans (716 / 8520 / 1020) with 2 bottom solder tabs
 * - `brushlessGroup`: Authentic 1103 8000KV 9N12P 3-Phase CNC Outrunner BLDC motors with:
 *     • Stationary anodized spider base + 4× M2 button-head bolts on BCD 9mm (scalable to 12mm)
 *     • Visible 9-tooth wound copper stator coils inside vented bell
 *     • Inboard 3-wire silicone exit grommet with U (Orange), V (Cyan), W (Silver) phase sleeves
 *     • Spinning CNC anodized rotor bell with laser-etched `1103 8000KV` markings + Ø1.5mm steel shaft
 */
export function buildMotors(): { motorsRoot: THREE.Group; motorUnits: THREE.Group[] } {
  const motorsRoot = new THREE.Group();
  motorsRoot.name = 'MotorsGroup';
  motorsRoot.userData.partId = 'motors';

  const metalTex = createBrushedMetalTexture();
  const blBellTex = createBrushlessBellTexture();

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

  const blBaseMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.84,
    roughness: 0.32,
  });

  const blBellSideMat = new THREE.MeshStandardMaterial({
    map: blBellTex,
    metalness: 0.78,
    roughness: 0.26,
  });

  const blBellCapMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    metalness: 0.86,
    roughness: 0.24,
  });

  const blGoldMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.92,
    roughness: 0.2,
  });

  const blStatorSteelMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.72,
    roughness: 0.45,
  });

  const blCopperMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.88,
    roughness: 0.24,
  });

  const blBoltMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.94,
    roughness: 0.18,
  });

  const blGrommetMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.82,
    metalness: 0.04,
  });

  const phaseSleeveMats = BRUSHLESS_PHASE_COLORS.map(
    (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.42, metalness: 0.08 })
  );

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

    // -----------------------------------------------------------------------
    // A. Coreless Brushed Motor Sub-Assembly (2-wire bottom exit)
    // -----------------------------------------------------------------------
    const bodyGroup = new THREE.Group();
    bodyGroup.name = `Coreless_${cfg.id}`;
    bodyGroup.position.y = canMidY;
    unit.add(bodyGroup);
    unit.userData.bodyGroup = bodyGroup;
    unit.userData.corelessGroup = bodyGroup;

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

    // Top sintered brass bearing boss
    const bossGeo = new THREE.CylinderGeometry(1.65, 1.85, 1.0, 20);
    const boss = new THREE.Mesh(bossGeo, brassMat);
    boss.position.y = canTopY + 0.35 - canMidY;
    bodyGroup.add(boss);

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

    // Strain-relief nub where 2 brushed motor wires exit endbell
    const nubGeo = new THREE.BoxGeometry(2.8, 1.1, 1.5);
    const nub = new THREE.Mesh(nubGeo, endbellMat);
    nub.position.y = canBotY - 1.45 - canMidY;
    bodyGroup.add(nub);

    // 2× Solder pad tabs on coreless motor bottom
    const tabGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.4, 10);
    const matA = new THREE.MeshStandardMaterial({ color: cfg.wireA, roughness: 0.5 });
    const matB = new THREE.MeshStandardMaterial({ color: cfg.wireB, roughness: 0.5 });
    const tabA = new THREE.Mesh(tabGeo, matA);
    tabA.position.set(-0.75, canBotY - 1.9 - canMidY, 0);
    const tabB = new THREE.Mesh(tabGeo, matB);
    tabB.position.set(0.75, canBotY - 1.9 - canMidY, 0);
    bodyGroup.add(tabA, tabB);

    // -----------------------------------------------------------------------
    // B. Authentic 1103 8000KV 3-Phase Brushless Outrunner Sub-Assembly (3-wire!)
    // Local y = 0 sits flush on top of motor mounting plane (`L.motorCanBottomZ`)
    // Total stack height = 7.20mm (matches `motorCanTopZ - motorCanBottomZ`)
    // -----------------------------------------------------------------------
    const brushlessGroup = new THREE.Group();
    brushlessGroup.name = `Brushless1103_${cfg.id}`;
    brushlessGroup.visible = false;
    unit.add(brushlessGroup);
    unit.userData.brushlessGroup = brushlessGroup;
    unit.userData.brushlessRing = brushlessGroup;

    // Orient stationary base so local +Z points radially INWARD toward center hub (0,0),
    // and local +X aligns identically with wiringBuilder perpendicular (px, pz) = (-uz, +ux)!
    const ux = Math.sign(cfg.x) * Math.SQRT1_2;
    const uz = Math.sign(cfg.z) * Math.SQRT1_2;
    const inwardYaw = Math.atan2(-ux, -uz);

    const statorBase = new THREE.Group();
    statorBase.rotation.y = inwardYaw;
    brushlessGroup.add(statorBase);

    // Stationary anodized CNC aluminum 4-arm mounting base plate (r = 5.8mm, y = 0..1.35mm)
    const baseHub = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 1.45, 24), blBaseMat);
    baseHub.position.y = 0.72;
    statorBase.add(baseHub);

    const bcdR = 4.5; // BCD 9.0mm nominal (scaled proportionally for 12mm BCD)
    for (const bDeg of [45, 135, 225, 315]) {
      const bRad = (bDeg * Math.PI) / 180;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.2, bcdR + 1.4), blBaseMat);
      spoke.rotation.y = bRad;
      spoke.position.set(Math.sin(bRad) * (bcdR * 0.52), 0.6, Math.cos(bRad) * (bcdR * 0.52));
      statorBase.add(spoke);

      const lug = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 1.2, 16), blBaseMat);
      lug.position.set(Math.sin(bRad) * bcdR, 0.6, Math.cos(bRad) * bcdR);
      statorBase.add(lug);

      // Stainless M2 button-head bolt head visible below/in the flange lug
      const boltHead = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.55, 12), blBoltMat);
      boltHead.position.set(Math.sin(bRad) * bcdR, -0.25, Math.cos(bRad) * bcdR);
      statorBase.add(boltHead);
    }

    // Center stator PCB ring + 9N12P laminated steel core + 9 wound copper coils (y = 1.45..4.95mm)
    const statorPcb = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 5.6, 0.55, 28),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.1 })
    );
    statorPcb.position.y = 1.55;
    statorBase.add(statorPcb);

    const statorCore = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 3.2, 24), blStatorSteelMat);
    statorCore.position.y = 3.35;
    statorBase.add(statorCore);

    const coilGeo = new THREE.CylinderGeometry(0.92, 0.92, 2.2, 12);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const coil = new THREE.Mesh(coilGeo, blCopperMat);
      coil.position.set(Math.cos(a) * 4.55, 3.35, Math.sin(a) * 4.55);
      coil.rotation.z = Math.PI / 2;
      coil.rotation.y = -a;
      statorBase.add(coil);
    }

    // Inboard rubber strain-relief grommet facing +Z (toward center hub) with 3× U / V / W phase terminals!
    const grommet = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.25, 2.0), blGrommetMat);
    grommet.position.set(0, 1.15, 5.55);
    statorBase.add(grommet);

    const phaseOffsetsX = [-0.68, 0.0, 0.68];
    const collarGeo = new THREE.CylinderGeometry(0.36, 0.36, 1.15, 10);
    for (let pIdx = 0; pIdx < 3; pIdx++) {
      const collar = new THREE.Mesh(collarGeo, phaseSleeveMats[pIdx]);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(phaseOffsetsX[pIdx], 1.15, 6.75);
      statorBase.add(collar);
    }

    // Spinning CNC Anodized Outrunner Rotor Bell (Ø 13.8mm outer, y = 2.05..7.20mm)
    // Open lower gap exposes the wound copper stator coils; top cap has 5 CNC cooling spokes!
    const rotorBell = new THREE.Group();
    rotorBell.name = `BrushlessRotor_${cfg.id}`;
    brushlessGroup.add(rotorBell);
    unit.userData.brushlessRotor = rotorBell;

    // Outer cylindrical laser-etched rotor skirt (open-ended cylinder so copper coils gleam through bottom/top!)
    const bellOuterR = 6.9;
    const bellSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(bellOuterR, bellOuterR, 4.3, 36, 1, true),
      blBellSideMat
    );
    bellSkirt.position.y = 4.55;
    rotorBell.add(bellSkirt);

    // Top & bottom machined gold chamfer rings around rotor bell
    const goldRingGeo = new THREE.TorusGeometry(bellOuterR - 0.14, 0.24, 10, 36);
    for (const ry of [2.5, 6.65]) {
      const gr = new THREE.Mesh(goldRingGeo, blGoldMat);
      gr.rotation.x = Math.PI / 2;
      gr.position.y = ry;
      rotorBell.add(gr);
    }

    // Inner magnetic flux ring inside skirt for solid look from angled views
    const bellRimTop = new THREE.Mesh(
      new THREE.TorusGeometry(bellOuterR - 0.55, 0.42, 8, 32),
      blBellCapMat
    );
    bellRimTop.rotation.x = Math.PI / 2;
    bellRimTop.position.y = 6.8;
    rotorBell.add(bellRimTop);

    // 5-Spoke CNC vented cooling top cap (shows copper windings underneath as bell spins!)
    for (let s = 0; s < 5; s++) {
      const sa = (s / 5) * Math.PI * 2;
      const armSpoke = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.65, bellOuterR - 1.1), blBellCapMat);
      armSpoke.rotation.y = sa;
      armSpoke.position.set(
        Math.sin(sa) * (bellOuterR * 0.46),
        6.82,
        Math.cos(sa) * (bellOuterR * 0.46)
      );
      rotorBell.add(armSpoke);
    }

    // Center bearing hub & gold circlip accent on top of bell
    const bellHub = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.75, 0.95, 24), blBellCapMat);
    bellHub.position.y = 6.9;
    rotorBell.add(bellHub);

    const bellBoss = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.75, 0.45, 20), brassMat);
    bellBoss.position.y = 7.35;
    rotorBell.add(bellBoss);

    // Hardened steel motor shaft (Ø1.0mm coreless, scaled radially to Ø1.5mm for brushless in droneAssembly!)
    const shaftGeo = new THREE.CylinderGeometry(0.5, 0.5, 5.4, 16);
    const shaft = new THREE.Mesh(shaftGeo, shaftMat);
    shaft.position.y = canTopY + 2.7;
    shaft.castShadow = true;
    unit.add(shaft);
    unit.userData.shaft = shaft;

    unit.traverse((c) => {
      if (c instanceof THREE.Mesh) c.userData.partId = 'motors';
    });

    motorsRoot.add(unit);
    motorUnits.push(unit);
  }

  return { motorsRoot, motorUnits };
}

/**
 * Rebuilds all 4 propeller blade groups in-place (< 2ms) to match any parametric `CustomPropSpec`
 * (`standard` vs `low_noise` scimitar/serrated, `2 | 3 | 4` blades, diameter, pitch, chord, hub bore),
 * cleanly disposing old blade `BufferGeometry` instances with zero GPU leaks.
 */
export function rebuildPropellerSpinnerMeshes(
  propSpinners: readonly PropSpinnerEntry[],
  rawSpec?: Partial<CustomPropSpec>,
  opts?: { blurDiscs?: readonly THREE.Mesh[]; thrustRings?: readonly THREE.Mesh[] }
): CustomPropSpec {
  const spec = sanitizeCustomPropSpec(rawSpec);
  const isLowNoise = spec.profile === 'low_noise';

  // Dispose previously built blade geometries once each (shared across CW/CCW pairs)
  const oldGeos = new Set<THREE.BufferGeometry>();
  for (const entry of propSpinners) {
    for (const child of entry.bladesGroup.children) {
      if (child instanceof THREE.Mesh && child.geometry) {
        oldGeos.add(child.geometry);
      }
    }
    entry.bladesGroup.clear();
  }
  for (const g of oldGeos) g.dispose();

  const cwBladeGeo = createTwistedBladeGeometry(true, spec);
  const ccwBladeGeo = createTwistedBladeGeometry(false, spec);
  const hubScale = spec.hubBoreMm >= 1.25 ? 1.12 : spec.hubBoreMm <= 0.9 ? 0.92 : 1.0;
  const propScale = THREE.MathUtils.clamp(spec.diameterMm / 55.0, 0.72, 1.42);

  propSpinners.forEach((entry, idx) => {
    const bladeGeo = entry.cfg.cw ? cwBladeGeo : ccwBladeGeo;
    const mat: THREE.Material | THREE.Material[] = isLowNoise
      ? [entry.bodyMat, entry.tipAccentMat]
      : entry.bodyMat;

    entry.hubMesh.scale.set(hubScale, 1, hubScale);
    entry.domeMesh.scale.set(hubScale, 0.72, hubScale);
    entry.bladesGroup.scale.set(1, 1, 1);

    for (let b = 0; b < spec.blades; b++) {
      const blade = new THREE.Mesh(bladeGeo, mat);
      blade.rotation.y = (b * Math.PI * 2) / spec.blades;
      blade.castShadow = true;
      blade.receiveShadow = true;
      blade.userData.partId = 'propellers';
      entry.bladesGroup.add(blade);
    }

    if (opts?.blurDiscs?.[idx]) {
      opts.blurDiscs[idx].scale.set(propScale, 1, propScale);
    }
    if (opts?.thrustRings?.[idx]) {
      opts.thrustRings[idx].scale.set(propScale, propScale, 1);
    }
  });

  return spec;
}

/**
 * Builds 4x Parametric Aerodynamically Twisted Propellers + Spinning Blur Discs + Direction Arrows
 * positioned at CAD_LAYOUT.propHubZ (32.70mm). Supports 2/3/4 blades & Standard vs Stealth Low-Noise.
 */
export function buildPropellers(initialSpec?: Partial<CustomPropSpec>): {
  propsRoot: THREE.Group;
  propSpinners: PropSpinnerEntry[];
  blurDiscs: THREE.Mesh[];
  thrustRings: THREE.Mesh[];
  rotationOverlay: THREE.Group;
  propMaterials: THREE.MeshPhysicalMaterial[];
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

  // Subtle stealth metallic acoustic tip stripe materials (shown ONLY on low_noise blades while preserving Front=Orange, Rear=Carbon!)
  const lowNoiseFrontTipMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0, // Stealth Platinum-Silver Tip Stripe on Front Orange Low-Noise blades
    roughness: 0.18,
    metalness: 0.42,
    clearcoat: 0.75,
    clearcoatRoughness: 0.14,
    side: THREE.DoubleSide,
  });

  const lowNoiseRearTipMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc, // Stealth Frost-Cyan Acoustic Tip Stripe on Rear Carbon Low-Noise blades
    roughness: 0.2,
    metalness: 0.35,
    clearcoat: 0.7,
    clearcoatRoughness: 0.16,
    side: THREE.DoubleSide,
  });

  const propMaterials = [frontPropMat, rearPropMat, lowNoiseFrontTipMat, lowNoiseRearTipMat];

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
    const bodyMat = cfg.isFront ? frontPropMat : rearPropMat;
    const tipAccentMat = cfg.isFront ? lowNoiseFrontTipMat : lowNoiseRearTipMat;

    // Central molded propeller hub barrel
    const hubGeo = new THREE.CylinderGeometry(2.55, 2.75, 3.8, 24);
    const hubMesh = new THREE.Mesh(hubGeo, bodyMat);
    hubMesh.position.y = -0.3;
    hubMesh.castShadow = true;
    spinner.add(hubMesh);

    // Aerodynamic rounded nose spinner dome (top reaches ~34.4mm)
    const domeGeo = new THREE.SphereGeometry(2.55, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const domeMesh = new THREE.Mesh(domeGeo, bodyMat);
    domeMesh.position.y = 1.5;
    domeMesh.scale.set(1, 0.72, 1);
    domeMesh.castShadow = true;
    spinner.add(domeMesh);

    // Dynamic parametric blade group (populated for 2, 3, or 4 blades by rebuildPropellerSpinnerMeshes)
    const bladesGroup = new THREE.Group();
    bladesGroup.name = `BladesGroup_${cfg.id}`;
    spinner.add(bladesGroup);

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
    propSpinners.push({
      mountGroup,
      spinner,
      bladesGroup,
      hubMesh,
      domeMesh,
      bodyMat,
      tipAccentMat,
      cfg,
    });
    blurDiscs.push(blurDisc);
    thrustRings.push(washRing);
  }

  rebuildPropellerSpinnerMeshes(propSpinners, initialSpec, { blurDiscs, thrustRings });

  return { propsRoot, propSpinners, blurDiscs, thrustRings, rotationOverlay, propMaterials };
}
