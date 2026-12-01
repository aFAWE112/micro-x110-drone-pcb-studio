import * as THREE from 'three';
import type { GeneratedCadSuite } from '../cad/manifoldParts';
import { manifoldToThreeGeometry } from '../cad/stlAnd3mfExporter';

/**
 * Helper to create a manifold-backed Three.js Mesh + optional crisp CAD Feature-Edge overlay (32° crease angle).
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
 * directly from the verified C++/WASM Manifold CAD solids!
 */
export function buildAllPrintedFrameParts(
  suite: GeneratedCadSuite,
  filamentMaterial: THREE.Material,
  cadEdgeMaterial: THREE.LineBasicMaterial
) {
  const allEdgeOverlays: THREE.LineSegments[] = [];

  // PART 1/4: Support-Free Filleted Honeycomb Unibody X-Frame
  const frameGeo = manifoldToThreeGeometry(suite.assemblySolids.frame);
  const { group: frameGroup, edgeLines: e1 } = createCadSolidGroup(
    'Frame3DPrinted_Part1',
    'frame',
    frameGeo,
    filamentMaterial,
    cadEdgeMaterial
  );
  allEdgeOverlays.push(e1);

  // PART 2/4: Support-Free Snap-Mount Battery Cage & 42° A-Frame Landing Skids
  const skidGeo = manifoldToThreeGeometry(suite.assemblySolids.skidCradle);
  const { group: skidCradleGroup, edgeLines: e2 } = createCadSolidGroup(
    'SkidCradle3DPrinted_Part2',
    'skidCradle',
    skidGeo,
    filamentMaterial,
    cadEdgeMaterial
  );
  allEdgeOverlays.push(e2);

  // PART 3/4: Support-Free Monocoque Aero Roll-Cage Canopy + Separate Optical LED Lenses
  const canopyGeo = manifoldToThreeGeometry(suite.assemblySolids.canopy);
  const { group: canopyGroup, edgeLines: e3 } = createCadSolidGroup(
    'AeroCanopy3DPrinted_Part3',
    'canopy',
    canopyGeo,
    filamentMaterial,
    cadEdgeMaterial
  );
  allEdgeOverlays.push(e3);

  // Optical Navigation LED Lenses (kept purely as optical sub-meshes so CAD .STL/.3MF stays 100% pure plastic!)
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
  for (const lx of [-5.2, 5.2]) {
    // Matches Manifold front LED socket at (x_cad = ±5.2, y_cad = +9.4, z_cad = 31.2) -> Three (x, 31.2, -9.5)
    const lens = new THREE.Mesh(ledLensGeo, frontLedMat);
    lens.position.set(lx, 31.2, -9.6);
    lens.scale.set(1.0, 1.0, 0.72);
    lens.userData.partId = 'canopy';
    canopyGroup.add(lens);
  }

  // Rear pulsing red aviation strobe lens at (x_cad = 0, y_cad = -8.6, z_cad = 31.5) -> Three (0, 31.5, +8.7)
  const rearLens = new THREE.Mesh(ledLensGeo, rearLedMat);
  rearLens.position.set(0, 31.5, 8.8);
  rearLens.scale.set(1.05, 0.9, 0.7);
  rearLens.userData.partId = 'canopy';
  canopyGroup.add(rearLens);

  // PART 4/4: 4x 360° Crown-Arch Ducted Prop Guards
  const singleGuardGeo = manifoldToThreeGeometry(suite.assemblySolids.singleGuard);
  const guardsGroup = new THREE.Group();
  guardsGroup.name = 'PropGuards3DPrinted_Part4';
  guardsGroup.userData.partId = 'guards';

  // CAD Z-rotation by deg maps to Three.js Y-rotation by +deg*PI/180 (right-handed +Z_cad -> +Y_three!)
  const armAnglesDeg = [135, 45, -135, -45];
  for (const deg of armAnglesDeg) {
    const podGuard = new THREE.Group();
    const gMesh = new THREE.Mesh(singleGuardGeo, filamentMaterial);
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
    allEdgeOverlays,
  };
}
