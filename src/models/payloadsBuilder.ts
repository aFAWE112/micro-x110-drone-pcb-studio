import * as THREE from 'three';
import type { Manifold } from 'manifold-3d';
import { CAD_LAYOUT, type GeneratedCadSuite } from '../cad/manifoldParts';
import { manifoldToThreeGeometry } from '../cad/stlAnd3mfExporter';

export type PayloadMode = 'none' | 'camera' | 'lidar' | 'deck' | 'omniLidar';

/**
 * Builds all 4 hot-swappable Modular Payload Assemblies bolted to the 4× M2 roof hardpoints
 * at CAD_LAYOUT.roofHardpoints ([±10.8, +7.0/-6.2]) using unified 4× M2×4mm button-head screws:
 * - 'camera'   : Part 5A CamPod + 14×14mm Nano FPV / AI Camera (15° tilt, coated glass lens, whip antenna)
 * - 'lidar'    : Part 5B LidarPod + Real Benewake TF-Luna (35.0×21.25×13.5mm) Dual-Optic LiDAR + Scanning FOV Fan
 * - 'deck'     : Part 5C Universal Modular Deck (3×3 5mm M2 grid + 4× zip-tie slots + 4× recessed M2×4mm screws)
 * - 'omniLidar': Part 5D Omni360LidarPod + Real LDROBOT LD19 / D300 360° Spinning DToF LiDAR Turret (38.6×38.6×33.4mm)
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

  // =========================================================================
  // 5D. 360° Omnidirectional DToF LiDAR Module (Real LDROBOT LD19 / D300 • 38.6×38.6×33.4mm • 47g)
  // =========================================================================
  const omniLidarPayloadGroup = new THREE.Group();
  omniLidarPayloadGroup.name = 'ModularPayload_Omni360Lidar';
  omniLidarPayloadGroup.visible = false;
  attachPrintedSolid(omniLidarPayloadGroup, suite.assemblySolids.omniLidarPod, 'omniLidarPod');
  const omniScrewMat = addRoofScrewsM2x4(omniLidarPayloadGroup, CAD_LAYOUT.part5D.roofScrewSeatZ, 'omniLidarPod');

  // 4× M2.5×5mm upward-threaded hex bolts securing LD19 bottom brass inserts to Part 5D at (±15.0, ±15.0)
  const m25HeadGeo = new THREE.CylinderGeometry(2.1, 2.1, 1.3, 18);
  const m25ShaftGeo = new THREE.CylinderGeometry(1.2, 1.2, 5.0, 14);
  for (const [lx, ly] of CAD_LAYOUT.part5D.ld19MountHoles) {
    const sz = -ly;
    const mh = new THREE.Mesh(m25HeadGeo, omniScrewMat);
    mh.position.set(lx, CAD_LAYOUT.part5D.deckBottomZ - 0.65, sz);
    mh.userData.partId = 'omniLidarPod';
    omniLidarPayloadGroup.add(mh);

    const ms = new THREE.Mesh(m25ShaftGeo, omniScrewMat);
    ms.position.set(lx, CAD_LAYOUT.part5D.deckBottomZ + 2.5, sz);
    ms.userData.partId = 'omniLidarPod';
    omniLidarPayloadGroup.add(ms);
  }

  // LDROBOT LD19 / D300 Turret Assembly seated flush on Part 5D deckTopZ (Y = 44.40 .. 77.80 mm)
  const ld19Unit = new THREE.Group();
  ld19Unit.position.set(0, CAD_LAYOUT.part5D.deckTopZ, 0);

  // Rounded-square dark-anodized base plinth (38.6 × 38.6 × 13.5 mm)
  const bw = CAD_LAYOUT.part5D.ld19BaseWidthMm; // 38.6
  const br = 3.2;
  const hw = bw / 2;
  const plinthShape = new THREE.Shape();
  plinthShape.moveTo(-hw + br, -hw);
  plinthShape.lineTo(hw - br, -hw);
  plinthShape.quadraticCurveTo(hw, -hw, hw, -hw + br);
  plinthShape.lineTo(hw, hw - br);
  plinthShape.quadraticCurveTo(hw, hw, hw - br, hw);
  plinthShape.lineTo(-hw + br, hw);
  plinthShape.quadraticCurveTo(-hw, hw, -hw, hw - br);
  plinthShape.lineTo(-hw, -hw + br);
  plinthShape.quadraticCurveTo(-hw, -hw, -hw + br, -hw);
  const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
    depth: 13.2,
    bevelEnabled: true,
    bevelThickness: 0.4,
    bevelSize: 0.35,
    bevelSegments: 2,
    curveSegments: 12,
  });
  plinthGeo.rotateX(-Math.PI / 2);

  const ldDarkBodyMat = new THREE.MeshStandardMaterial({
    color: 0x161b26,
    roughness: 0.38,
    metalness: 0.42,
  });
  const plinthMesh = new THREE.Mesh(plinthGeo, ldDarkBodyMat);
  plinthMesh.position.y = 0.4;
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;
  ld19Unit.add(plinthMesh);

  // Machined metallic cooling collar ring at transition to optical window (Y = 13.5 mm)
  const collarRing = new THREE.Mesh(
    new THREE.CylinderGeometry(18.6, 19.0, 1.4, 48),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.72 })
  );
  collarRing.position.y = 13.8;
  ld19Unit.add(collarRing);

  // Rear JST-GH 4-Pin UART Connector & 4-wire harness routing cleanly through Part 5D rear cable notch!
  const jstPlug = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 3.6, 4.4),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.08 })
  );
  jstPlug.position.set(0, 4.4, hw + 1.4);
  ld19Unit.add(jstPlug);

  const uartWireColors = [0xef4444, 0x1e293b, 0x06b6d4, 0xf59e0b]; // 5V, GND, TX->D7, PWM
  uartWireColors.forEach((col, i) => {
    const wx = -1.65 + i * 1.1;
    const wireCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(wx, 4.4, hw + 2.8),
      new THREE.Vector3(wx, 2.2, hw + 4.4),
      new THREE.Vector3(wx * 0.85, -3.4, hw - 1.5),
      new THREE.Vector3(wx * 0.75, -9.8, 12.2),
    ]);
    const wire = new THREE.Mesh(
      new THREE.TubeGeometry(wireCurve, 14, 0.36, 8, false),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })
    );
    ld19Unit.add(wire);
  });

  // 360° Smoked IR Optical Window Shell (Y = 14.3 .. 24.5 mm; optical laser plane @ local Y = 19.0 = global 63.40 mm)
  const irWindowMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a192f,
    emissive: 0x0891b2,
    emissiveIntensity: 0.14,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
    clearcoat: 1.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const irWindow = new THREE.Mesh(new THREE.CylinderGeometry(18.1, 18.1, 10.4, 48, 1, true), irWindowMat);
  irWindow.position.y = 19.4;
  ld19Unit.add(irWindow);

  // Internal 10 Hz Spinning DToF Optical Rotor (rotates continuously around Y!)
  const omniLidarRotor = new THREE.Group();
  omniLidarRotor.name = 'LD19_SpinningOpticalRotor';
  omniLidarRotor.position.y = 19.0; // exact optical scan plane (global Y = 63.40 mm!)

  const rotorHub = new THREE.Mesh(
    new THREE.CylinderGeometry(11.8, 12.6, 8.8, 32),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.68 })
  );
  omniLidarRotor.add(rotorHub);

  // Twin side-by-side optical barrels (905nm IR Laser Emitter + Avalanche Photodiode Receiver)
  const opticBarrelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.78 });
  const txLensMat = new THREE.MeshPhysicalMaterial({
    color: 0x06b6d4,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.6,
    roughness: 0.06,
    metalness: 0.1,
    clearcoat: 1.0,
  });
  const rxLensMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f766e,
    emissive: 0x10b981,
    emissiveIntensity: 0.85,
    roughness: 0.06,
    metalness: 0.1,
    clearcoat: 1.0,
  });

  // Receiver optic (larger Ø 7.6 mm barrel)
  const rxBarrel = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.1, 7.6, 24), opticBarrelMat);
  rxBarrel.rotation.x = Math.PI / 2;
  rxBarrel.position.set(3.8, 0, -12.4);
  omniLidarRotor.add(rxBarrel);
  const rxLens = new THREE.Mesh(new THREE.CircleGeometry(3.3, 24), rxLensMat);
  rxLens.rotation.y = Math.PI;
  rxLens.position.set(3.8, 0, -16.25);
  omniLidarRotor.add(rxLens);

  // Laser transmitter optic (Ø 5.2 mm cyan-glowing emitter)
  const txBarrel = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 7.4, 24), opticBarrelMat);
  txBarrel.rotation.x = Math.PI / 2;
  txBarrel.position.set(-4.2, 0, -12.2);
  omniLidarRotor.add(txBarrel);
  const txLens = new THREE.Mesh(new THREE.CircleGeometry(2.1, 20), txLensMat);
  txLens.rotation.y = Math.PI;
  txLens.position.set(-4.2, 0, -15.95);
  omniLidarRotor.add(txLens);

  // Counterbalance brass weight on opposite side of rotor
  const rotorWeight = new THREE.Mesh(
    new THREE.BoxGeometry(10.0, 5.2, 4.2),
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.84 })
  );
  rotorWeight.position.set(0, 0, 10.6);
  omniLidarRotor.add(rotorWeight);

  // CAD-Studio 360° Preview Laser Sweep Disc + Rotating Sweep Wedge (automatically hidden in Simulator Mode!)
  const omniCadScanHalo = new THREE.Group();
  omniCadScanHalo.name = 'LD19_CadPreviewScanHalo';

  const scanRing360 = new THREE.Mesh(
    new THREE.RingGeometry(19.2, 68.0, 64),
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  scanRing360.rotation.x = -Math.PI / 2;
  omniCadScanHalo.add(scanRing360);

  const scanOuterCircle = new THREE.Mesh(
    new THREE.RingGeometry(67.2, 68.4, 72),
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  scanOuterCircle.rotation.x = -Math.PI / 2;
  omniCadScanHalo.add(scanOuterCircle);

  // Rotating high-contrast 32° radar sweep sector attached to the spinning rotor!
  const sweepShape = new THREE.Shape();
  sweepShape.moveTo(0, 0);
  const sweepHalfRad = 0.28;
  for (let i = 0; i <= 12; i++) {
    const a = -sweepHalfRad + (i / 12) * (sweepHalfRad * 2);
    sweepShape.lineTo(Math.sin(a) * 67.5, Math.cos(a) * 67.5);
  }
  sweepShape.closePath();
  const sweepGeo = new THREE.ShapeGeometry(sweepShape, 12);
  sweepGeo.rotateX(-Math.PI / 2);
  const sweepWedge = new THREE.Mesh(
    sweepGeo,
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  omniCadScanHalo.add(sweepWedge);
  omniLidarRotor.add(omniCadScanHalo);
  ld19Unit.add(omniLidarRotor);

  // Top Stepped Dome Cap (Y = 24.5 .. 33.4 mm)
  const domeLower = new THREE.Mesh(new THREE.CylinderGeometry(18.6, 18.9, 3.6, 48), ldDarkBodyMat);
  domeLower.position.y = 26.3;
  domeLower.castShadow = true;
  ld19Unit.add(domeLower);

  const domeBevel = new THREE.Mesh(new THREE.CylinderGeometry(16.6, 18.6, 3.4, 48), ldDarkBodyMat);
  domeBevel.position.y = 29.8;
  domeBevel.castShadow = true;
  ld19Unit.add(domeBevel);

  const domeCrown = new THREE.Mesh(
    new THREE.CylinderGeometry(15.6, 16.6, 1.9, 48),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.34, metalness: 0.45 })
  );
  domeCrown.position.y = 32.45;
  domeCrown.castShadow = true;
  ld19Unit.add(domeCrown);

  // Anodized Cyan 360° Bezel Accent + Front 0° Index Arrow on Top Cap
  const capRing = new THREE.Mesh(
    new THREE.TorusGeometry(13.8, 0.45, 10, 48),
    new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.7,
    })
  );
  capRing.rotation.x = Math.PI / 2;
  capRing.position.y = 33.42;
  ld19Unit.add(capRing);

  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 4.2);
  arrowShape.lineTo(-2.4, -1.6);
  arrowShape.lineTo(0, -0.4);
  arrowShape.lineTo(2.4, -1.6);
  arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(-Math.PI / 2);
  const frontArrow = new THREE.Mesh(
    arrowGeo,
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
  );
  frontArrow.position.set(0, 33.48, -6.2);
  ld19Unit.add(frontArrow);

  ld19Unit.traverse((c) => {
    if (c instanceof THREE.Mesh && c !== scanRing360 && c !== scanOuterCircle && c !== sweepWedge && c !== irWindow) {
      c.userData.partId = 'omniLidarPod';
    }
  });
  omniLidarPayloadGroup.add(ld19Unit);

  return {
    camPayloadGroup,
    camUnit,
    lidarPayloadGroup,
    deckPayloadGroup,
    omniLidarPayloadGroup,
    omniLidarRotor,
    omniCadScanHalo,
    edgeOverlays,
  };
}
