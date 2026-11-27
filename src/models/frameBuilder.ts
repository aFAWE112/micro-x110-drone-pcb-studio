import * as THREE from 'three';
import { DRONE_SPECS } from '../data/partsData';

/**
 * Helper to create an extruded chamfered octagon center plate with 0.2mm-nozzle
 * precision honeycomb truss weight-reduction cutouts.
 * FLAT BOTTOM sits strictly at y = 11.0 mm for 100% support-free FDM printing!
 */
function createHubPlateGeometry() {
  const shape = new THREE.Shape();
  const w = 19.5; // 39mm wide
  const l = 21.5; // 43mm long
  const c = 6.5;

  shape.moveTo(-w + c, -l);
  shape.lineTo(w - c, -l);
  shape.lineTo(w, -l + c);
  shape.lineTo(w, l - c);
  shape.lineTo(w - c, l);
  shape.lineTo(-w + c, l);
  shape.lineTo(-w, l - c);
  shape.lineTo(-w, -l + c);
  shape.closePath();

  // Precision hexagonal honeycomb truss cells (crisp 1.0mm ribs ideal for 0.2mm Hyper PLA!)
  const addHexHole = (cx, cy, radius) => {
    const hole = new THREE.Path();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const hx = cx + Math.cos(a) * radius;
      const hy = cy + Math.sin(a) * radius;
      if (i === 0) hole.moveTo(hx, hy);
      else hole.lineTo(hx, hy);
    }
    hole.closePath();
    shape.holes.push(hole);
  };

  // Symmetric lightweight hex grid avoiding the 4 PCB standoff corners (±13.5, ±14.5)
  const hexCells = [
    [0, 0, 3.8],
    [-7.2, 0, 3.2],
    [7.2, 0, 3.2],
    [-3.6, -6.4, 3.2],
    [3.6, -6.4, 3.2],
    [-3.6, 6.4, 3.2],
    [3.6, 6.4, 3.2],
    [0, -12.8, 3.1],
    [0, 12.8, 3.1],
    [-12.2, -5.8, 2.3],
    [12.2, -5.8, 2.3],
    [-12.2, 5.8, 2.3],
    [12.2, 5.8, 2.3],
  ];
  for (const [hx, hy, hr] of hexCells) {
    addHexHole(hx, hy, hr);
  }

  // Flat-bottom extrusion: zero bottom bevel so bed adhesion is 100% solid at y = 11.0
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 2.4,
    bevelEnabled: false,
  });
  geo.rotateX(Math.PI / 2); // Y spans [-2.4, 0]
  geo.translate(0, 13.4, 0); // Flat bottom at y = 11.0, flat top at y = 13.4
  geo.computeVertexNormals();
  return geo;
}

/**
 * Support-free split-clamp motor mount pod (ID 8.55mm, OD 11.15mm, H 12.2mm)
 * Flat bottom at y = 11.0mm (strictly coplanar with center hub & arms!)
 */
function createSplitMotorPodGeometry() {
  const outerR = 5.58; // 1.3mm wall = 6 solid perimeters on 0.2mm nozzle!
  const innerR = 4.28; // Ø 8.56mm precision press-fit for 8.50mm 8520 coreless motor
  const slitHalfAngle = 0.12;

  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, slitHalfAngle, Math.PI * 2 - slitHalfAngle, false);
  shape.absarc(0, 0, innerR, Math.PI * 2 - slitHalfAngle, slitHalfAngle, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 12.2,
    bevelEnabled: false,
    curveSegments: 40,
  });
  geo.rotateX(-Math.PI / 2); // Extrude +Z -> +Y [0..12.2]
  geo.translate(0, 11.0, 0); // Flat bottom strictly at y = 11.0, top at y = 23.2
  geo.computeVertexNormals();
  return geo;
}

/**
 * Support-free tapered honeycomb truss arm (flat bottom strictly at y = 11.0!)
 */
function createArmMesh(angleRad, material) {
  const armGroup = new THREE.Group();
  const rStart = 17.0;
  const rEnd = 50.0;
  const len = rEnd - rStart;

  // Main flat-bottom beam with 3 lightweight precision truss cutouts
  const beamShape = new THREE.Shape();
  beamShape.moveTo(0, -3.7);
  beamShape.lineTo(len, -2.5);
  beamShape.lineTo(len, 2.5);
  beamShape.lineTo(0, 3.7);
  beamShape.closePath();

  const cutouts = [
    { cx: len * 0.22, rx: 3.1, ry: 1.35 },
    { cx: len * 0.50, rx: 3.3, ry: 1.15 },
    { cx: len * 0.78, rx: 2.8, ry: 0.95 },
  ];
  for (const h of cutouts) {
    const hole = new THREE.Path();
    hole.absellipse(h.cx, 0, h.rx, h.ry, 0, Math.PI * 2, true, 0);
    beamShape.holes.push(hole);
  }

  const beamGeo = new THREE.ExtrudeGeometry(beamShape, {
    depth: 2.4,
    bevelEnabled: false,
  });
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(rStart, 13.4, 0); // Flat bottom at y = 11.0, top at y = 13.4

  const beamMesh = new THREE.Mesh(beamGeo, material);
  beamMesh.castShadow = true;
  beamMesh.receiveShadow = true;
  armGroup.add(beamMesh);

  // Twin slender upward T-stiffening ribs (0.85mm wide — razor-crisp on 0.2mm nozzle, zero overhangs!)
  for (const side of [-1, 1]) {
    const ribShape = new THREE.Shape();
    ribShape.moveTo(rStart, 13.4);
    ribShape.lineTo(rEnd, 13.4);
    ribShape.lineTo(rEnd, 14.8);
    ribShape.lineTo(rStart + 2.0, 15.1);
    ribShape.lineTo(rStart, 14.3);
    ribShape.closePath();

    const ribGeo = new THREE.ExtrudeGeometry(ribShape, { depth: 0.85, bevelEnabled: false });
    ribGeo.translate(0, 0, -0.425 + side * 2.25);
    const ribMesh = new THREE.Mesh(ribGeo, material);
    ribMesh.castShadow = true;
    armGroup.add(ribMesh);
  }

  // Support-free 45° upward gusset joining arm top cleanly to motor pod outer wall
  const gussetShape = new THREE.Shape();
  gussetShape.moveTo(rEnd - 7.0, 13.4);
  gussetShape.lineTo(rEnd + 0.4, 13.4);
  gussetShape.lineTo(rEnd + 0.4, 20.6);
  gussetShape.lineTo(rEnd - 7.0, 13.4); // Pure 45-deg slope = zero supports!
  const gussetGeo = new THREE.ExtrudeGeometry(gussetShape, { depth: 1.4, bevelEnabled: false });
  gussetGeo.translate(0, 0, -0.7);
  const gussetMesh = new THREE.Mesh(gussetGeo, material);
  gussetMesh.castShadow = true;
  armGroup.add(gussetMesh);

  // Motor Pod at r = 55mm (flat bottom at y = 11.0)
  const podGeo = createSplitMotorPodGeometry();
  const podMesh = new THREE.Mesh(podGeo, material);
  podMesh.position.set(DRONE_SPECS.wheelbase / 2, 0, 0);
  podMesh.castShadow = true;
  podMesh.receiveShadow = true;
  armGroup.add(podMesh);

  // Subtle top bevel reinforcement collar on pod (printed upward with 45° flare)
  const collarRing = new THREE.Mesh(
    new THREE.TorusGeometry(5.6, 0.36, 8, 32, Math.PI * 2 - 0.30),
    material
  );
  collarRing.rotation.x = Math.PI / 2;
  collarRing.rotation.z = 0.15;
  collarRing.position.set(DRONE_SPECS.wheelbase / 2, 22.8, 0);
  armGroup.add(collarRing);

  armGroup.rotation.y = angleRad;
  return armGroup;
}

/**
 * PART 1/4: Support-Free Honeycomb Unibody X-Frame
 * Entire underside is 100% flat at y = 11.0 mm -> prints flat on bed with ZERO supports!
 */
export function buildFrame(filamentMaterial) {
  const frameGroup = new THREE.Group();
  frameGroup.name = 'Frame3DPrinted_Part1';
  frameGroup.userData.partId = 'frame';

  // 1. Flat-bottom Honeycomb Hub Plate (y = 11.0..13.4)
  const hubMesh = new THREE.Mesh(createHubPlateGeometry(), filamentMaterial);
  hubMesh.castShadow = true;
  hubMesh.receiveShadow = true;
  frameGroup.add(hubMesh);

  // 2. Front Nose Directional Arrow Fin (-Z Front, flat bottom at y = 11.0)
  const noseShape = new THREE.Shape();
  noseShape.moveTo(-4.6, 0);
  noseShape.lineTo(4.6, 0);
  noseShape.lineTo(0, -6.2);
  noseShape.closePath();
  const noseGeo = new THREE.ExtrudeGeometry(noseShape, { depth: 2.4, bevelEnabled: false });
  noseGeo.rotateX(Math.PI / 2);
  noseGeo.translate(0, 13.4, -20.8);
  const noseMesh = new THREE.Mesh(noseGeo, filamentMaterial);
  noseMesh.castShadow = true;
  frameGroup.add(noseMesh);

  // Raised directional chevron on top face
  const chevShape = new THREE.Shape();
  chevShape.moveTo(-2.5, 0);
  chevShape.lineTo(0, -3.0);
  chevShape.lineTo(2.5, 0);
  chevShape.lineTo(1.5, 0);
  chevShape.lineTo(0, -1.7);
  chevShape.lineTo(-1.5, 0);
  chevShape.closePath();
  const chevGeo = new THREE.ExtrudeGeometry(chevShape, { depth: 0.55, bevelEnabled: false });
  chevGeo.rotateX(Math.PI / 2);
  chevGeo.translate(0, 13.95, -18.8);
  frameGroup.add(new THREE.Mesh(chevGeo, filamentMaterial));

  // 3. Four 45° Support-Free Truss Arms + Split-Clamp Pods
  const armAngles = [Math.PI * 0.75, Math.PI * 0.25, -Math.PI * 0.75, -Math.PI * 0.25];
  for (const ang of armAngles) {
    frameGroup.add(createArmMesh(ang, filamentMaterial));
  }

  // 4. Four Upward M2 PCB Standoffs (y = 13.4..16.0) + Canopy Snap-Fit Bosses
  const standoffCoords = [
    [-13.5, -14.5],
    [13.5, -14.5],
    [-13.5, 14.5],
    [13.5, 14.5],
  ];
  const standoffGeo = new THREE.CylinderGeometry(1.75, 2.35, 2.6, 16);
  const locPinGeo = new THREE.CylinderGeometry(0.82, 0.82, 1.4, 12);
  for (const [sx, sz] of standoffCoords) {
    const post = new THREE.Mesh(standoffGeo, filamentMaterial);
    post.position.set(sx, 14.7, sz);
    post.castShadow = true;
    frameGroup.add(post);

    const locPin = new THREE.Mesh(locPinGeo, filamentMaterial);
    locPin.position.set(sx, 16.5, sz);
    frameGroup.add(locPin);
  }

  frameGroup.traverse((c: any) => {
    if (c.isMesh) c.userData.partId = 'frame';
  });
  return frameGroup;
}

/**
 * PART 2/4: Support-Free Snap-On Battery Cradle & 45° Landing Skids
 * Top mounting face is 100% flat at y = 11.0 mm -> prints UPSIDE-DOWN flat on bed with ZERO supports!
 */
export function buildSkidCradle(filamentMaterial) {
  const cradleGroup = new THREE.Group();
  cradleGroup.name = 'SkidCradle3DPrinted_Part2';
  cradleGroup.userData.partId = 'skidCradle';

  // Flat top mounting flange (y = 9.8..11.0) with open center cutout for ventilation & weight saving
  const flangeShape = new THREE.Shape();
  flangeShape.moveTo(-15.2, -18.8);
  flangeShape.lineTo(15.2, -18.8);
  flangeShape.lineTo(15.2, 18.8);
  flangeShape.lineTo(-15.2, 18.8);
  flangeShape.closePath();

  const innerCut = new THREE.Path();
  innerCut.moveTo(-11.2, -15.0);
  innerCut.lineTo(11.2, -15.0);
  innerCut.lineTo(11.2, 15.0);
  innerCut.lineTo(-11.2, 15.0);
  innerCut.closePath();
  flangeShape.holes.push(innerCut);

  const flangeGeo = new THREE.ExtrudeGeometry(flangeShape, { depth: 1.2, bevelEnabled: false });
  flangeGeo.rotateX(Math.PI / 2);
  flangeGeo.translate(0, 11.0, 0); // Flat top at y = 11.0!
  const flangeMesh = new THREE.Mesh(flangeGeo, filamentMaterial);
  flangeMesh.castShadow = true;
  flangeMesh.receiveShadow = true;
  cradleGroup.add(flangeMesh);

  // Twin battery side retention walls hugging the 24.4mm wide 1S LiPo (grow downward from y=10.0 to y=4.0)
  const wallGeo = new THREE.BoxGeometry(1.4, 5.8, 28.0);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(wallGeo, filamentMaterial);
    wall.position.set(side * 13.6, 7.1, -0.5);
    wall.castShadow = true;
    wall.receiveShadow = true;
    cradleGroup.add(wall);
  }

  // Front crash-stop bumper wall for the LiPo pouch
  const frontStop = new THREE.Mesh(new THREE.BoxGeometry(20.0, 5.2, 1.5), filamentMaterial);
  frontStop.position.set(0, 7.4, -18.8);
  frontStop.castShadow = true;
  cradleGroup.add(frontStop);

  // Four 45° swept support-free landing legs flaring outward to wide feet touching y = 0.0!
  // Because angle is strictly ~45°, when printed upside-down (y=11 on bed), all 4 legs print cleanly with ZERO supports!
  const legCorners = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [sx, sz] of legCorners) {
    const start = new THREE.Vector3(sx * 14.0, 10.2, sz * 15.8);
    const mid = new THREE.Vector3(sx * 18.8, 5.4, sz * 20.6);
    const end = new THREE.Vector3(sx * 23.0, 0.9, sz * 24.8);
    const legCurve = new THREE.CatmullRomCurve3([start, mid, end]);
    const legMesh = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 14, 1.35, 10, false), filamentMaterial);
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    cradleGroup.add(legMesh);

    // Wide flat landing footpad resting cleanly on ground y = 0.0
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 1.2, 16), filamentMaterial);
    foot.position.set(sx * 23.0, 0.6, sz * 24.8);
    foot.castShadow = true;
    foot.receiveShadow = true;
    cradleGroup.add(foot);
  }

  // Twin side skid cross-bars linking front & rear feet for super stable landing on grass/desk!
  for (const sx of [-1, 1]) {
    const skidBar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 49.6, 12), filamentMaterial);
    skidBar.rotation.x = Math.PI / 2;
    skidBar.position.set(sx * 23.0, 0.95, 0);
    skidBar.castShadow = true;
    skidBar.receiveShadow = true;
    cradleGroup.add(skidBar);
  }

  cradleGroup.traverse((c: any) => {
    if (c.isMesh) c.userData.partId = 'skidCradle';
  });
  return cradleGroup;
}

/**
 * PART 3/4: Ultra-Light 0.2mm-Nozzle Aero Protective Canopy + Navigation LEDs
 * Open-ribbed stealth FPV roll-cage (~2.1g) protecting ESP32 & MPU6050 with USB-C rear cutout
 * Base perimeter ring sits flat at y = 17.6mm -> prints upright with ≤ 45° ribs and ZERO supports!
 */
export function buildAeroCanopy(filamentMaterial) {
  const canopyGroup = new THREE.Group();
  canopyGroup.name = 'AeroCanopy3DPrinted_Part3';
  canopyGroup.userData.partId = 'canopy';

  // 4x corner snap-on mounting collar tabs over the Perfboard M2 standoff corners
  const mountPts = [
    [-13.5, -14.5],
    [13.5, -14.5],
    [-13.5, 14.5],
    [13.5, 14.5],
  ];
  const collarGeo = new THREE.CylinderGeometry(2.2, 2.35, 1.6, 14);
  for (const [mx, mz] of mountPts) {
    const col = new THREE.Mesh(collarGeo, filamentMaterial);
    col.position.set(mx, 18.4, mz);
    col.castShadow = true;
    canopyGroup.add(col);
  }

  // Twin sleek aerodynamic dorsal roll-cage arches (45° rising front & rear ribs -> support-free!)
  for (const side of [-1, 1]) {
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 13.5, 18.6, -14.5),
      new THREE.Vector3(side * 11.2, 26.8, -12.0),
      new THREE.Vector3(side * 7.8, 32.4, -3.5),
      new THREE.Vector3(side * 7.8, 32.2, 6.2),
      new THREE.Vector3(side * 11.6, 26.6, 12.6),
      new THREE.Vector3(side * 13.5, 18.6, 14.5),
    ]);
    const archMesh = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 28, 0.92, 10, false), filamentMaterial);
    archMesh.castShadow = true;
    canopyGroup.add(archMesh);

    // Side protective rail connecting front & rear lower mounts (clears perfboard components)
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 29.0), filamentMaterial);
    sideRail.position.set(side * 13.8, 18.4, 0);
    sideRail.castShadow = true;
    canopyGroup.add(sideRail);
  }

  // Sleek aerodynamic top canopy roof fin bridge (shields MPU6050 from overhead crash hits)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-7.8, -8.5);
  roofShape.lineTo(7.8, -8.5);
  roofShape.lineTo(7.8, 7.2);
  roofShape.lineTo(-7.8, 7.2);
  roofShape.closePath();

  // Center honeycomb vent slot on roof for IMU cooling & access
  const roofHole = new THREE.Path();
  roofHole.moveTo(-4.4, -5.2);
  roofHole.lineTo(4.4, -5.2);
  roofHole.lineTo(4.4, 3.8);
  roofHole.lineTo(-4.4, 3.8);
  roofHole.closePath();
  roofShape.holes.push(roofHole);

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 1.0, bevelEnabled: false });
  roofGeo.rotateX(Math.PI / 2);
  roofGeo.translate(0, 32.9, 0.5);
  const roofMesh = new THREE.Mesh(roofGeo, filamentMaterial);
  roofMesh.castShadow = true;
  canopyGroup.add(roofMesh);

  // Front sculpted Navigation LED & future VL53L0X ToF Sensor Nose Visor (-Z)
  const visorCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-11.2, 26.8, -12.0),
    new THREE.Vector3(-5.8, 28.0, -16.8),
    new THREE.Vector3(0, 28.4, -18.2),
    new THREE.Vector3(5.8, 28.0, -16.8),
    new THREE.Vector3(11.2, 26.8, -12.0),
  ]);
  const visor = new THREE.Mesh(new THREE.TubeGeometry(visorCurve, 22, 1.15, 10, false), filamentMaterial);
  visor.castShadow = true;
  canopyGroup.add(visor);

  // Rear Strobe LED crossbar (positioned cleanly ABOVE the USB-C port at y = 30.2!)
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(15.6, 1.4, 1.5), filamentMaterial);
  rearBar.position.set(0, 31.2, 8.8);
  rearBar.castShadow = true;
  canopyGroup.add(rearBar);

  // Glowing Front Dual Navigation LEDs (Crisp Ice-White / Cyan) + Rear Red Strobe LED
  const frontLedMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 3.4,
    roughness: 0.15,
  });
  const rearLedMat = new THREE.MeshStandardMaterial({
    color: 0xfecaca,
    emissive: 0xef4444,
    emissiveIntensity: 3.6,
    roughness: 0.15,
  });

  const ledLensGeo = new THREE.SphereGeometry(1.15, 14, 12);
  for (const lx of [-5.2, 5.2]) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.6, 1.8, 14), filamentMaterial);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(lx, 28.0, -17.2);
    canopyGroup.add(bezel);

    const lens = new THREE.Mesh(ledLensGeo, frontLedMat);
    lens.position.set(lx, 28.0, -18.0);
    lens.scale.set(1, 1, 0.7);
    canopyGroup.add(lens);
  }

  // Rear pulsing red orientation strobe LED
  const rearBezel = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.45, 1.6, 14), filamentMaterial);
  rearBezel.rotation.x = Math.PI / 2;
  rearBezel.position.set(0, 31.2, 9.7);
  canopyGroup.add(rearBezel);

  const rearLens = new THREE.Mesh(ledLensGeo, rearLedMat);
  rearLens.position.set(0, 31.2, 10.4);
  rearLens.scale.set(1.1, 0.85, 0.65);
  canopyGroup.add(rearLens);

  canopyGroup.traverse((c: any) => {
    if (c.isMesh) c.userData.partId = 'canopy';
  });

  return { canopyGroup, frontLedMat, rearLedMat };
}

/**
 * PART 4/4: Support-Free 360° Closed Aerodynamic Prop Guards
 * Flipped upside-down (ring top y=31.6 on Z=0 bed), all 3 struts rise cleanly at ~45° -> ZERO supports!
 */
export function buildPropGuards(filamentMaterial) {
  const guardsGroup = new THREE.Group();
  guardsGroup.name = 'PropGuards3DPrinted_Part4';
  guardsGroup.userData.partId = 'guards';

  const R_arm = DRONE_SPECS.wheelbase / 2; // 55mm
  const guardInnerR = 29.4;
  const guardOuterR = 30.7; // Ultra-crisp 1.3mm wall for 0.2mm Hyper PLA!

  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, guardOuterR, 0, Math.PI * 2, false);
  const ringHole = new THREE.Path();
  ringHole.absarc(0, 0, guardInnerR, 0, Math.PI * 2, true);
  ringShape.holes.push(ringHole);

  const ringGeo = new THREE.ExtrudeGeometry(ringShape, {
    depth: 3.2,
    bevelEnabled: false,
    curveSegments: 56,
  });
  ringGeo.rotateX(-Math.PI / 2);
  ringGeo.translate(0, 28.4, 0); // Flat top at y = 31.6

  const armAngles = [Math.PI * 0.75, Math.PI * 0.25, -Math.PI * 0.75, -Math.PI * 0.25];

  for (const ang of armAngles) {
    const podGuard = new THREE.Group();

    const ring = new THREE.Mesh(ringGeo, filamentMaterial);
    ring.position.set(R_arm, 0, 0);
    ring.castShadow = true;
    ring.receiveShadow = true;
    podGuard.add(ring);

    // Clip-on collar sleeve gripping upper rim of motor pod (y = 20.6..23.2)
    const collarShape = new THREE.Shape();
    collarShape.absarc(0, 0, 6.65, 0.2, Math.PI * 2 - 0.2, false);
    collarShape.absarc(0, 0, 5.65, Math.PI * 2 - 0.2, 0.2, true);
    collarShape.closePath();
    const collarGeo = new THREE.ExtrudeGeometry(collarShape, {
      depth: 2.6,
      bevelEnabled: false,
      curveSegments: 28,
    });
    collarGeo.rotateX(-Math.PI / 2);
    collarGeo.translate(R_arm, 20.6, 0);
    const collar = new THREE.Mesh(collarGeo, filamentMaterial);
    collar.castShadow = true;
    podGuard.add(collar);

    // Three symmetric 45° swept support struts (print cleanly upside-down with ZERO supports!)
    const strutAngles = [0, 2.09, -2.09];
    for (const sa of strutAngles) {
      const start = new THREE.Vector3(R_arm + Math.cos(sa) * 6.1, 21.6, Math.sin(sa) * 6.1);
      const mid = new THREE.Vector3(R_arm + Math.cos(sa) * 18.0, 25.4, Math.sin(sa) * 18.0);
      const end = new THREE.Vector3(R_arm + Math.cos(sa) * 29.8, 30.8, Math.sin(sa) * 29.8);
      const curve = new THREE.CatmullRomCurve3([start, mid, end]);
      const strut = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.76, 8, false), filamentMaterial);
      strut.castShadow = true;
      podGuard.add(strut);
    }

    podGuard.rotation.y = ang;
    guardsGroup.add(podGuard);
  }

  guardsGroup.traverse((c: any) => {
    if (c.isMesh) c.userData.partId = 'guards';
  });

  return guardsGroup;
}
