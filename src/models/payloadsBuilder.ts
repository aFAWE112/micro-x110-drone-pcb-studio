import * as THREE from 'three';
import type { Manifold } from 'manifold-3d';
import { CAD_LAYOUT, type GeneratedCadSuite } from '../cad/manifoldParts';
import { manifoldToThreeGeometry } from '../cad/stlAnd3mfExporter';

export type PayloadMode = 'none' | 'camera' | 'lidar' | 'deck';

/**
 * Builds all 3 hot-swappable Modular Payload Assemblies bolted to the 4× M2 roof hardpoints
 * at CAD_LAYOUT.roofHardpoints ([±10.8, +7.0/-6.2]) using unified 4× M2×4mm button-head screws:
 * - 'camera': Part 5A CamPod + 14×14mm Nano FPV / AI Camera (15° tilt, coated glass lens, whip antenna)
 * - 'lidar' : Part 5B LidarPod + Real Benewake TF-Luna (35.0×21.25×13.5mm) Dual-Optic LiDAR + Scanning FOV Fan
 * - 'deck'  : Part 5C Universal Modular Deck (3×3 5mm M2 grid + 4× zip-tie slots + 4× recessed M2×4mm screws)
 */
export function buildModularPayloads(
  suite: GeneratedCadSuite,
  getFilamentMat: (partId: string) => THREE.Material,
  cadEdgeMaterial: THREE.LineBasicMaterial
) {
  const edgeOverlays: THREE.LineSegments[] = [];

  const attachPrintedSolid = (group: THREE.Group, solid: Manifold, partId: string) => {
    const geo = manifoldToThreeGeometry(solid);
    const mesh = new THREE.Mesh(geo, getFilamentMat(partId));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.partId = partId;
    group.add(mesh);

    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), cadEdgeMaterial);
    edges.visible = false;
    edges.userData.isCadEdge = true;
    group.add(edges);
    edgeOverlays.push(edges);
  };

  // Unified 4× M2×4mm Button-Head Bolts on Canopy Roof Hardpoints (dedicated materials per partId for X-Ray Isolate!)
  const addRoofScrewsM2x4 = (group: THREE.Group, seatY: number, partId: string): THREE.MeshStandardMaterial => {
    const podScrewMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.2 });
    const podSlotMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, metalness: 0.4 });
    const headGeo = new THREE.CylinderGeometry(1.55, 1.75, 0.9, 16);
    const hexGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.35, 6);
    const shaftGeo = new THREE.CylinderGeometry(0.9, 0.9, 4.0, 12);
    for (const [hx, hy] of CAD_LAYOUT.roofHardpoints) {
      const sz = -hy;
      const h = new THREE.Mesh(headGeo, podScrewMat);
      h.position.set(hx, seatY + 0.45, sz);
      h.castShadow = true;
      h.userData.partId = partId;
      group.add(h);

      const hex = new THREE.Mesh(hexGeo, podSlotMat);
      hex.position.set(hx, seatY + 0.78, sz);
      hex.userData.partId = partId;
      group.add(hex);

      const sh = new THREE.Mesh(shaftGeo, podScrewMat);
      sh.position.set(hx, seatY - 2.0, sz);
      sh.userData.partId = partId;
      group.add(sh);
    }
    return podScrewMat;
  };

  // =========================================================================
  // 5A. Nano FPV / AI Camera Module (14×14mm tilted 15° up, pivot @ z=50.0mm)
  // =========================================================================
  const camPayloadGroup = new THREE.Group();
  camPayloadGroup.name = 'ModularPayload_Camera';
  camPayloadGroup.visible = false;
  attachPrintedSolid(camPayloadGroup, suite.assemblySolids.camPod, 'camPod');
  const camScrewMat = addRoofScrewsM2x4(camPayloadGroup, CAD_LAYOUT.part5A.roofScrewSeatZ, 'camPod');

  const [pivX, pivY, pivZ] = CAD_LAYOUT.part5A.pivotCenter; // [0, 2.6, 50.00]
  const camUnit = new THREE.Group();
  camUnit.position.set(pivX, pivZ, -pivY);
  camUnit.rotation.x = 0.26; // 15° upward FPV flight tilt (clears 0°–25° tilt envelope!)

  const camBodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.35 });
  const camBody = new THREE.Mesh(new THREE.BoxGeometry(13.8, 13.6, 10.6), camBodyMat);
  camBody.castShadow = true;
  camUnit.add(camBody);

  // Machined black aluminum M8 lens barrel
  const lensBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(4.4, 4.8, 6.2, 28),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.28, metalness: 0.65 })
  );
  lensBarrel.rotation.x = Math.PI / 2;
  lensBarrel.position.set(0, 0, -7.2);
  camUnit.add(lensBarrel);

  // Orange anodized lens focus ring accent
  const focusRing = new THREE.Mesh(
    new THREE.TorusGeometry(4.48, 0.32, 10, 28),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.3, metalness: 0.7 })
  );
  focusRing.position.set(0, 0, -8.8);
  camUnit.add(focusRing);

  // Multi-coated optical sapphire/glass front element
  const glassLens = new THREE.Mesh(
    new THREE.SphereGeometry(3.6, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.45),
    new THREE.MeshPhysicalMaterial({
      color: 0x1d4ed8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.28,
      roughness: 0.06,
      metalness: 0.15,
      clearcoat: 1.0,
    })
  );
  glassLens.rotation.x = -Math.PI / 2;
  glassLens.position.set(0, 0, -9.2);
  camUnit.add(glassLens);

  // Rear 5.8GHz linear dipole whip antenna curving upward-back
  const vtxWhipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(3.4, 4.2, 5.0),
    new THREE.Vector3(4.2, 10.5, 8.2),
    new THREE.Vector3(4.8, 19.5, 11.4),
  ]);
  const vtxWhip = new THREE.Mesh(
    new THREE.TubeGeometry(vtxWhipCurve, 16, 0.45, 8, false),
    new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.5 })
  );
  camUnit.add(vtxWhip);
  const vtxTip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.55, 5.2, 12),
    new THREE.MeshStandardMaterial({ color: 0xe5be4a, metalness: 0.9, roughness: 0.2 })
  );
  vtxTip.position.set(4.8, 21.8, 12.1);
  vtxTip.rotation.x = 0.25;
  camUnit.add(vtxTip);

  // Twin side M2 camera tilt lock screws
  for (const sx of [-9.1, 9.1]) {
    const pivotBolt = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 1.1, 14), camScrewMat);
    pivotBolt.rotation.z = Math.PI / 2;
    pivotBolt.position.set(sx, 0, 0);
    camUnit.add(pivotBolt);
  }

  camUnit.traverse((c) => {
    if (c instanceof THREE.Mesh) c.userData.partId = 'camPod';
  });
  camPayloadGroup.add(camUnit);

  // =========================================================================
  // 5B. Forward Obstacle-Avoidance LiDAR Module (Real Benewake TF-Luna 35.0×21.25×13.5mm)
  // =========================================================================
  const lidarPayloadGroup = new THREE.Group();
  lidarPayloadGroup.name = 'ModularPayload_Lidar';
  lidarPayloadGroup.visible = false;
  attachPrintedSolid(lidarPayloadGroup, suite.assemblySolids.lidarPod, 'lidarPod');
  addRoofScrewsM2x4(lidarPayloadGroup, CAD_LAYOUT.part5B.roofScrewSeatZ, 'lidarPod');

  const [tfX, tfY, tfZ] = CAD_LAYOUT.part5B.tfLunaCenter; // [0, -1.90, 47.55]
  const lidarUnit = new THREE.Group();
  lidarUnit.position.set(tfX, tfZ, -tfY); // Three: (0, 47.55, +1.90)

  // Real Benewake TF-Luna anodized enclosure (35.0mm W × 13.5mm H × 21.25mm D)
  const tfDepth = 21.25;
  const lidarBody = new THREE.Mesh(
    new THREE.BoxGeometry(35.0, 13.5, tfDepth),
    new THREE.MeshStandardMaterial({ color: 0x171c26, roughness: 0.4, metalness: 0.25 })
  );
  lidarBody.castShadow = true;
  lidarUnit.add(lidarBody);

  // Twin recessed IR optical lenses peering through Ø 10.2mm teardrop apertures at x = ±8.5mm
  const irOpticMat = new THREE.MeshPhysicalMaterial({
    color: 0x064e3b,
    emissive: 0x10b981,
    emissiveIntensity: 0.55,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
  });
  const frontZ = -tfDepth / 2; // -10.625mm (aligned to pod front faceplate!)
  for (const lx of CAD_LAYOUT.part5B.opticCentersX) {
    const opticRing = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.6, 1.4, 24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.25 })
    );
    opticRing.rotation.x = Math.PI / 2;
    opticRing.position.set(lx, 0, frontZ - 0.5);
    lidarUnit.add(opticRing);

    const opticGlass = new THREE.Mesh(new THREE.CircleGeometry(3.9, 24), irOpticMat);
    opticGlass.rotation.y = Math.PI;
    opticGlass.position.set(lx, 0, frontZ - 1.25);
    lidarUnit.add(opticGlass);
  }

  // Translucent Emerald Forward LiDAR Obstacle-Avoidance Scanning FOV Fan
  const fanShape = new THREE.Shape();
  fanShape.moveTo(0, 0);
  fanShape.lineTo(-26, 48);
  fanShape.quadraticCurveTo(0, 56, 26, 48);
  fanShape.closePath();
  const fanGeo = new THREE.ShapeGeometry(fanShape, 18);
  fanGeo.rotateX(-Math.PI / 2);
  const fanMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const scanFan = new THREE.Mesh(fanGeo, fanMat);
  scanFan.position.set(0, 0, frontZ - 1.4);
  lidarUnit.add(scanFan);

  // Glowing scan arc front edge
  const arcPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const a = -0.5 + t * 1.0;
    arcPts.push(new THREE.Vector3(Math.sin(a) * 52, 0, frontZ - 1.4 - Math.cos(a) * 52));
  }
  const arcLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(arcPts),
    new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.6 })
  );
  lidarUnit.add(arcLine);

  lidarUnit.traverse((c) => {
    if (c instanceof THREE.Mesh && c !== scanFan) c.userData.partId = 'lidarPod';
  });
  lidarPayloadGroup.add(lidarUnit);

  // =========================================================================
  // 5C. Universal Modular Payload Sled (28.4×23.4mm, 5/10mm M2 Grid + Zip-Tie Slots)
  // =========================================================================
  const deckPayloadGroup = new THREE.Group();
  deckPayloadGroup.name = 'ModularPayload_UniversalDeck';
  deckPayloadGroup.visible = false;
  attachPrintedSolid(deckPayloadGroup, suite.assemblySolids.universalDeck, 'universalDeck');
  addRoofScrewsM2x4(deckPayloadGroup, CAD_LAYOUT.part5C.roofScrewSeatZ, 'universalDeck');

  return {
    camPayloadGroup,
    camUnit,
    lidarPayloadGroup,
    deckPayloadGroup,
    edgeOverlays,
  };
}
