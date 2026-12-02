import * as THREE from 'three';
import { CAD_LAYOUT, type GeneratedCadSuite } from '../cad/manifoldParts';
import { manifoldToThreeGeometry } from '../cad/stlAnd3mfExporter';
import { createUflAntennaTexture } from '../textures/proceduralTextures';

/**
 * Helper to create a manifold-backed Three.js Mesh + optional crisp CAD Feature-Edge overlay (30° crease angle).
 */
function createCadSolidGroup(
  name: string,
  partId: string,
  geometry: THREE.BufferGeometry,
  filamentMaterial: THREE.Material,
  cadEdgeMaterial: THREE.LineBasicMaterial
): { group: THREE.Group; edgeLines: THREE.LineSegments } {
  const group = new THREE.Group();
  group.name = name;
  group.userData.partId = partId;

  const mesh = new THREE.Mesh(geometry, filamentMaterial);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.partId = partId;
  group.add(mesh);

  const edgesGeo = new THREE.EdgesGeometry(geometry, 30);
  const edgeLines = new THREE.LineSegments(edgesGeo, cadEdgeMaterial);
  edgeLines.visible = false;
  edgeLines.userData.isCadEdge = true;
  group.add(edgeLines);

  return { group, edgeLines };
}

/**
 * Builds all 4 Watertight Manifold 3D-Printed Parts (0.2mm Hyper PLA, Support-Free)
 * using per-part cloned filament materials, synced to CAD_LAYOUT coordinates:
 * - Part 1: Main Frame + VL53L0X Prow
 * - Part 2: SkidCradle + 4× Captive DIN 934 M2 Hex Nuts
 * - Part 3: Wishbone AeroCanopy + Optical LED Lenses + Roof U.FL Patch Antenna & Coax + 4× M2×10mm Bolts
 * - Part 4: 4× 360° 12-Arch Gothic-Truss Prop Guards
 */
export function buildAllPrintedFrameParts(
  suite: GeneratedCadSuite,
  getFilamentMat: (partId: string) => THREE.Material,
  cadEdgeMaterial: THREE.LineBasicMaterial
) {
  const allEdgeOverlays: THREE.LineSegments[] = [];

  // PART 1/4: Support-Free Filleted Honeycomb Unibody X-Frame
  const frameGeo = manifoldToThreeGeometry(suite.assemblySolids.frame);
  const { group: frameGroup, edgeLines: e1 } = createCadSolidGroup(
    'Frame3DPrinted_Part1',
    'frame',
    frameGeo,
    getFilamentMat('frame'),
    cadEdgeMaterial
  );
  allEdgeOverlays.push(e1);

  // PART 2/4: Support-Free Captive-Nut Battery Cage & 42° A-Frame Landing Skids
  const skidGeo = manifoldToThreeGeometry(suite.assemblySolids.skidCradle);
  const { group: skidCradleGroup, edgeLines: e2 } = createCadSolidGroup(
    'SkidCradle3DPrinted_Part2',
    'skidCradle',
    skidGeo,
    getFilamentMat('skidCradle'),
    cadEdgeMaterial
  );
  allEdgeOverlays.push(e2);

  // 4× Captive DIN 934 M2 Stainless Hex Nuts (dedicated material for skidCradle so X-Ray Isolate never cross-fades!)
  const skidNutMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    metalness: 0.92,
    roughness: 0.2,
  });
  const hexNutGeo = new THREE.CylinderGeometry(2.31, 2.31, 1.6, 6);
  const nutHoleGeo = new THREE.CylinderGeometry(1.0, 1.0, 1.65, 14);
  const darkThreadMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.55 });
  const nutMidY = CAD_LAYOUT.skidNutSeatZ - 0.8; // 11.80mm (nut spans 11.00..12.60mm)

  for (const [mx, my] of CAD_LAYOUT.m2MountCoords) {
    const nut = new THREE.Mesh(hexNutGeo, skidNutMat);
    nut.position.set(mx, nutMidY, -my);
    nut.castShadow = true;
    nut.userData.partId = 'skidCradle';
    skidCradleGroup.add(nut);

    const bore = new THREE.Mesh(nutHoleGeo, darkThreadMat);
    bore.position.set(mx, nutMidY, -my);
    bore.userData.partId = 'skidCradle';
    skidCradleGroup.add(bore);
  }

  // PART 3/4: Support-Free Wishbone Aero Roll-Cage Canopy + Separate Optical LED Lenses + Roof U.FL Antenna + 4× M2×10mm Screws
  const canopyGeo = manifoldToThreeGeometry(suite.assemblySolids.canopy);
  const { group: canopyGroup, edgeLines: e3 } = createCadSolidGroup(
    'AeroCanopy3DPrinted_Part3',
    'canopy',
    canopyGeo,
    getFilamentMat('canopy'),
    cadEdgeMaterial
  );
  allEdgeOverlays.push(e3);

  // Optical Navigation LED Lenses (synced to CAD_LAYOUT.canopyLeds; kept separate from printable STL!)
  const frontLedMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 3.5,
    roughness: 0.14,
  });
  const rearLedMat = new THREE.MeshStandardMaterial({
    color: 0xfecaca,
    emissive: 0xef4444,
    emissiveIntensity: 3.8,
    roughness: 0.14,
  });

  const ledLensGeo = new THREE.SphereGeometry(1.12, 16, 12);
  for (const [lx, ly, lz] of [CAD_LAYOUT.canopyLeds.frontLeft, CAD_LAYOUT.canopyLeds.frontRight]) {
    const lens = new THREE.Mesh(ledLensGeo, frontLedMat);
    lens.position.set(lx, lz, -ly);
    lens.scale.set(1.0, 1.0, 0.72);
    lens.userData.partId = 'canopy';
    canopyGroup.add(lens);
  }

  const [rx, ry, rz] = CAD_LAYOUT.canopyLeds.rearStrobe;
  const rearLens = new THREE.Mesh(ledLensGeo, rearLedMat);
  rearLens.position.set(rx, rz, -ry);
  rearLens.scale.set(1.05, 0.9, 0.7);
  rearLens.userData.partId = 'canopy';
  canopyGroup.add(rearLens);

  // 4× M2×10mm Button-Head Stainless Screws seated on Canopy conical counterbores (dedicated material for canopy!)
  const canopyScrewMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    metalness: 0.92,
    roughness: 0.2,
  });
  const screwHeadGeo = new THREE.CylinderGeometry(1.62, 1.82, 1.1, 18);
  const hexSocketGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.45, 6);
  const screwShaftGeo = new THREE.CylinderGeometry(0.92, 0.92, CAD_LAYOUT.m2MainScrewLengthMm, 14);
  const darkSlotMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, metalness: 0.4 });
  const seatY = CAD_LAYOUT.canopyScrewSeatZ; // 21.05mm

  for (const [mx, my] of CAD_LAYOUT.m2MountCoords) {
    const sz = -my;
    const head = new THREE.Mesh(screwHeadGeo, canopyScrewMat);
    head.position.set(mx, seatY + 0.55, sz);
    head.castShadow = true;
    head.userData.partId = 'canopy';
    canopyGroup.add(head);

    const hexSoc = new THREE.Mesh(hexSocketGeo, darkSlotMat);
    hexSoc.position.set(mx, seatY + 0.92, sz);
    hexSoc.userData.partId = 'canopy';
    canopyGroup.add(hexSoc);

    const shaft = new THREE.Mesh(screwShaftGeo, canopyScrewMat);
    shaft.position.set(mx, seatY - CAD_LAYOUT.m2MainScrewLengthMm / 2, sz);
    shaft.userData.partId = 'canopy';
    canopyGroup.add(shaft);
  }

  // Stick-On 2.4GHz FPC Patch Antenna (20.0×7.4mm) + Coax Pigtail parented inside canopyGroup
  // so it rides smoothly with the Canopy in Exploded View and hides cleanly when Canopy is toggled OFF!
  const [antX, antY] = CAD_LAYOUT.canopyUflAntenna.center;
  const [antW, antL] = CAD_LAYOUT.canopyUflAntenna.sizeXY;
  const antSeatY = CAD_LAYOUT.canopyUflAntenna.seatZ; // 39.40mm
  const [coaxSlotX, coaxSlotY] = CAD_LAYOUT.canopyUflAntenna.coaxSlotCenter; // [-11.6, 0.6]

  const antTex = createUflAntennaTexture();
  const antTopMat = new THREE.MeshStandardMaterial({ map: antTex, roughness: 0.38, metalness: 0.2 });
  const antSideMat = new THREE.MeshStandardMaterial({ color: 0x12151c, roughness: 0.6 });
  const antPatch = new THREE.Mesh(
    new THREE.BoxGeometry(antW, 0.38, antL),
    [antSideMat, antSideMat, antTopMat, antSideMat, antSideMat, antSideMat]
  );
  antPatch.position.set(antX, antSeatY + 0.19, -antY);
  antPatch.castShadow = true;
  antPatch.receiveShadow = true;
  antPatch.userData.partId = 'esp32';
  canopyGroup.add(antPatch);

  // 1.13mm Micro-Coax Pigtail routing from XIAO U.FL connector up through Canopy left coax slot (-11.6, -0.6) to patch
  const coaxCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.6, CAD_LAYOUT.xiaoPcbTopZ + 1.1, -5.2),
    new THREE.Vector3(-9.0, CAD_LAYOUT.xiaoPcbTopZ + 2.2, -4.4),
    new THREE.Vector3(coaxSlotX, 32.8, -2.2),
    new THREE.Vector3(coaxSlotX, antSeatY - 0.1, -coaxSlotY),
    new THREE.Vector3(-antW / 2 + 0.6, antSeatY + 0.16, -antY),
  ]);
  const coaxMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.55, metalness: 0.1 });
  const coaxMesh = new THREE.Mesh(new THREE.TubeGeometry(coaxCurve, 28, 0.52, 8, false), coaxMat);
  coaxMesh.castShadow = true;
  coaxMesh.userData.partId = 'esp32';
  canopyGroup.add(coaxMesh);

  // PART 4/4: 4× 360° 12-Arch Gothic-Truss Prop Guards
  const singleGuardGeo = manifoldToThreeGeometry(suite.assemblySolids.singleGuard);
  const guardsGroup = new THREE.Group();
  guardsGroup.name = 'PropGuards3DPrinted_Part4';
  guardsGroup.userData.partId = 'guards';

  const guardMat = getFilamentMat('guards');
  for (const deg of CAD_LAYOUT.armAnglesDeg) {
    const podGuard = new THREE.Group();
    const gMesh = new THREE.Mesh(singleGuardGeo, guardMat);
    gMesh.castShadow = true;
    gMesh.receiveShadow = true;
    gMesh.userData.partId = 'guards';
    podGuard.add(gMesh);

    const gEdges = new THREE.LineSegments(new THREE.EdgesGeometry(singleGuardGeo, 30), cadEdgeMaterial);
    gEdges.visible = false;
    gEdges.userData.isCadEdge = true;
    podGuard.add(gEdges);
    allEdgeOverlays.push(gEdges);

    podGuard.rotation.y = (deg * Math.PI) / 180;
    guardsGroup.add(podGuard);
  }

  return {
    frameGroup,
    skidCradleGroup,
    canopyGroup,
    guardsGroup,
    frontLedMat,
    rearLedMat,
    coaxMesh,
    allEdgeOverlays,
  };
}
