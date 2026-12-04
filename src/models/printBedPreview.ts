import * as THREE from 'three';
import type { Manifold } from 'manifold-3d';
import {
  CAD_LAYOUT,
  buildNamedPlateObjects11,
  type GeneratedCadSuite,
} from '../cad/manifoldParts';
import {
  manifoldToThreeGeometry,
  manifoldToBinarySTL,
  manifoldsTo3MF,
  triggerBrowserDownload,
} from '../cad/stlAnd3mfExporter';
import { createLabelSprite } from '../textures/proceduralTextures';

export interface PrintBedOptions {
  /** Whether to show all 10 parts (core 7 + Part 5A/5B/5C modular kit) initially (default: false = core 7 flight parts). */
  includePayloads?: boolean;
}

/**
 * Toggles the virtual 3D print bed between the 7-part core flight plate and the full 10-part .3MF kit.
 */
export function setPrintBedShowPayloads(bedGroup: THREE.Group, includePayloads: boolean): void {
  const fn = bedGroup.userData.setIncludePayloads as ((showAll10: boolean) => void) | undefined;
  if (fn) fn(includePayloads);
}

/**
 * Builds the 1:1 Virtual Slicer Build Plate Scene (showing both 256×256mm Bambu PEI Plate
 * and inner 220×220mm Ender/Creality boundary, exact 10mm metric grid, and support-free parts resting flat at Y = 0!).
 * Supports toggling between the 7-part Core Plate and the full 10-part .3MF Kit via `setPrintBedShowPayloads()`.
 */
export function buildPrintBedScene(
  suite: GeneratedCadSuite,
  filamentMaterial: THREE.Material,
  options: PrintBedOptions = {}
): THREE.Group {
  const bedGroup = new THREE.Group();
  bedGroup.name = 'VirtualPrintBed256mm';
  bedGroup.visible = false;

  // Dark Textured PEI Build Plate (256mm × 256mm)
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x151b27,
    roughness: 0.72,
    metalness: 0.36,
  });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(262, 3.0, 262), plateMat);
  plate.position.set(0, -1.55, 0);
  plate.receiveShadow = true;
  bedGroup.add(plate);

  // Outer 256×256mm PEI Perimeter (Orange)
  const border256 = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(256, 0.2, 256)),
    new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.8 })
  );
  border256.position.y = 0.08;
  bedGroup.add(border256);

  // Inner 220×220mm Standard Printer Safe Zone (Cyan) — confirms even the 10-part 200×213mm kit fits 220mm beds!
  const border220 = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(220, 0.15, 220)),
    new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 })
  );
  border220.position.y = 0.09;
  bedGroup.add(border220);

  // Exact 10.00mm Metric Slicer Grid (250mm / 25 divisions = 10.00mm exact squares!)
  const grid250 = new THREE.GridHelper(250, 25, 0x38bdf8, 0x243247);
  grid250.position.y = 0.05;
  const gridMats = Array.isArray(grid250.material) ? grid250.material : [grid250.material];
  for (const gm of gridMats) {
    gm.transparent = true;
    gm.opacity = 0.45;
  }
  bedGroup.add(grid250);

  // Render Core 7-Part Plate & Full 11-Part .3MF Kit from exact Manifold solids
  const core7Geo = manifoldToThreeGeometry(suite.printSolids.fullPlate);
  const core7Mesh = new THREE.Mesh(core7Geo, filamentMaterial);
  core7Mesh.name = 'PrintBedMesh_Core7';
  core7Mesh.castShadow = true;
  core7Mesh.receiveShadow = true;
  bedGroup.add(core7Mesh);

  const full11Geo = manifoldToThreeGeometry(suite.printSolids.fullPlate11);
  const full11Mesh = new THREE.Mesh(full11Geo, filamentMaterial);
  full11Mesh.name = 'PrintBedMesh_Full11';
  full11Mesh.castShadow = true;
  full11Mesh.receiveShadow = true;
  bedGroup.add(full11Mesh);

  // Dynamic Callout Labels synced directly with CAD_LAYOUT.plateLayout11 & live suite.metrics (x_three = x_cad, z_three = -y_cad)
  const m = suite.metrics;
  const byKey = Object.fromEntries(CAD_LAYOUT.plateLayout11.map((item) => [item.key, item]));
  const plate7Size = `${Math.round(m.plate.bboxMm.sizeX)}×${Math.round(m.plate.bboxMm.sizeY)}mm`;

  const coreLabels: { title: string; sub: string; color: string; pos: [number, number, number]; scale: [number, number] }[] = [
    {
      title: `1. Main X-Frame + VL53L0X (${m.frame.estimatedMassG.toFixed(1)}g)`,
      sub: 'หงายปกติ • Support: OFF',
      color: '#38bdf8',
      pos: [byKey.frame.x, 21, -byKey.frame.y],
      scale: [44, 10],
    },
    {
      title: `2. Skid Cradle M2-Nut (${m.skidCradle.estimatedMassG.toFixed(1)}g)`,
      sub: 'วางคว่ำเรียบ • Support: OFF',
      color: '#22c55e',
      pos: [byKey.skidCradle.x, 21, -byKey.skidCradle.y],
      scale: [40, 9.5],
    },
    {
      title: `3. Wishbone Canopy (${m.canopy.estimatedMassG.toFixed(1)}g)`,
      sub: 'วางคว่ำบนหลังคาเรียบ • Support: OFF',
      color: '#f97316',
      pos: [byKey.canopy.x, 26, -byKey.canopy.y],
      scale: [42, 9.5],
    },
    {
      title: `4. Gothic Prop Guards 4× (${m.guards.estimatedMassG.toFixed(1)}g)`,
      sub: 'วางหงายฐานเรียบ 12 โค้ง 43° • Support: OFF',
      color: '#a78bfa',
      pos: [36, 20, -4],
      scale: [46, 10.5],
    },
  ];

  for (const lb of coreLabels) {
    const sp = createLabelSprite(lb.title, lb.sub, lb.color);
    sp.position.set(lb.pos[0], lb.pos[1], lb.pos[2]);
    sp.scale.set(lb.scale[0], lb.scale[1], 1);
    bedGroup.add(sp);
  }

  // Footnote badges: one for 7-part core, one for 10-part .3MF kit
  const coreFooter = createLabelSprite(
    `${plate7Size} Core Job (7 ชิ้น • ${m.plate.estimatedMassG.toFixed(1)}g)`,
    'พิมพ์จบในรอบเดียวบนฐาน 220/256mm • Support: OFF • 0 Open Edges',
    '#f97316'
  );
  coreFooter.position.set(0, 8, 121);
  coreFooter.scale.set(60, 12, 1);
  bedGroup.add(coreFooter);

  const payloadLabelsGroup = new THREE.Group();
  payloadLabelsGroup.name = 'PrintBedLabels_Payloads5ABC';
  const payloadBadges: { title: string; sub: string; color: string; pos: [number, number, number]; scale: [number, number] }[] = [
    {
      title: `5A. Cam Pod (${m.camPod.estimatedMassG.toFixed(1)}g)`,
      sub: '14×14mm • Support: OFF',
      color: '#f59e0b',
      pos: [byKey.camPod.x, 26, -byKey.camPod.y],
      scale: [30, 7.5],
    },
    {
      title: `5B. LiDAR Pod (${m.lidarPod.estimatedMassG.toFixed(1)}g)`,
      sub: 'TF-Luna 35×21mm • Support: OFF',
      color: '#10b981',
      pos: [byKey.lidarPod.x, 23, -byKey.lidarPod.y],
      scale: [34, 7.5],
    },
    {
      title: `5C. M2 Deck (${m.universalDeck.estimatedMassG.toFixed(1)}g)`,
      sub: 'คว่ำเรียบ M2×4mm • Support: OFF',
      color: '#ec4899',
      pos: [byKey.universalDeck.x, 12, -byKey.universalDeck.y],
      scale: [32, 7.5],
    },
    {
      title: `5D. Omni 360° Pod (${m.omniLidarPod.estimatedMassG.toFixed(1)}g)`,
      sub: 'LD19/D300 38.6mm • คว่ำเรียบ • Support: OFF',
      color: '#06b6d4',
      pos: [byKey.omniLidarPod.x, 14, -byKey.omniLidarPod.y],
      scale: [38, 8.2],
    },
  ];
  for (const pb of payloadBadges) {
    const sp = createLabelSprite(pb.title, pb.sub, pb.color);
    sp.position.set(pb.pos[0], pb.pos[1], pb.pos[2]);
    sp.scale.set(pb.scale[0], pb.scale[1], 1);
    payloadLabelsGroup.add(sp);
  }
  const full11Footer = createLabelSprite(
    `200×213mm Full .3MF Kit (11 ชิ้น • ${(m.plate.estimatedMassG + m.payloadKit.estimatedMassG).toFixed(1)}g)`,
    'รวม 7 ชิ้นหลัก + 5A/5B/5C/5D (LD19 360°) วางไม่ซ้อนทับ • พอดีฐาน 220/256mm',
    '#10b981'
  );
  full11Footer.position.set(0, 8, 121);
  full11Footer.scale.set(66, 12, 1);
  payloadLabelsGroup.add(full11Footer);
  bedGroup.add(payloadLabelsGroup);

  const setIncludePayloads = (showAll11: boolean) => {
    core7Mesh.visible = !showAll11;
    coreFooter.visible = !showAll11;
    full11Mesh.visible = showAll11;
    payloadLabelsGroup.visible = showAll11;
    bedGroup.userData.includePayloads = showAll11;
  };
  bedGroup.userData.setIncludePayloads = setIncludePayloads;
  setIncludePayloads(Boolean(options.includePayloads));

  return bedGroup;
}

/**
 * Exports 100% Watertight Manifold Binary .STL or Lossless Centered Multi-Object .3MF directly from the browser!
 */
export function exportManifoldCadFile(suite: GeneratedCadSuite, mode = 'plate'): string {
  if (mode === '3mf') {
    const plateObjects11 = buildNamedPlateObjects11(suite.assemblySolids);
    const bytes = manifoldsTo3MF(
      plateObjects11,
      'MICRO-X110 Full Drone + 4-in-1 Modular Payload Kit (0.2mm Hyper PLA • Support OFF)',
      { bedCenterMm: CAD_LAYOUT.plateBedCenterMm }
    );
    for (const obj of plateObjects11) obj.solid.delete();

    const filename = 'MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf';
    triggerBrowserDownload(bytes, filename, 'model/3mf');
    return filename;
  }

  const map: Record<string, { solid: Manifold; file: string; header: string }> = {
    frame: {
      solid: suite.printSolids.frame,
      file: 'MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl',
      header: 'MICRO-X110 Part1 MainFrame 0.2mm HyperPLA SupportFree',
    },
    skidCradle: {
      solid: suite.printSolids.skidCradle,
      file: 'MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl',
      header: 'MICRO-X110 Part2 SkidCradle 0.2mm HyperPLA SupportFree',
    },
    canopy: {
      solid: suite.printSolids.canopy,
      file: 'MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl',
      header: 'MICRO-X110 Part3 AeroCanopy 0.2mm HyperPLA SupportFree',
    },
    guards: {
      solid: suite.printSolids.guards4x,
      file: 'MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl',
      header: 'MICRO-X110 Part4 PropGuards4x 0.2mm HyperPLA SupportFree',
    },
    plate: {
      solid: suite.printSolids.fullPlate,
      file: 'MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl',
      header: 'MICRO-X110 FullPlate 256x256mm 0.2mm HyperPLA SupportFree',
    },
    camPod: {
      solid: suite.printSolids.camPod,
      file: 'MICRO-X110_Part5A_CameraPod_14mm_02mm.stl',
      header: 'MICRO-X110 Part5A CameraPod 14x14mm 0.2mm SupportFree',
    },
    lidarPod: {
      solid: suite.printSolids.lidarPod,
      file: 'MICRO-X110_Part5B_LidarPod_TFLuna_VL53L5CX_02mm.stl',
      header: 'MICRO-X110 Part5B LidarPod TFLuna VL53L5CX 0.2mm SupportFree',
    },
    universalDeck: {
      solid: suite.printSolids.universalDeck,
      file: 'MICRO-X110_Part5C_UniversalDeck_02mm.stl',
      header: 'MICRO-X110 Part5C UniversalDeck 0.2mm SupportFree',
    },
    omniLidarPod: {
      solid: suite.printSolids.omniLidarPod,
      file: 'MICRO-X110_Part5D_Omni360LidarPod_LD19_02mm.stl',
      header: 'MICRO-X110 Part5D Omni360LidarPod LD19 0.2mm SupportFree',
    },
    payloadKit: {
      solid: suite.printSolids.payloadKit,
      file: 'MICRO-X110_Part5_ModularPayloadKit_4in1_02mm.stl',
      header: 'MICRO-X110 Part5 ModularPayloadKit 4in1 0.2mm SupportFree',
    },
  };

  const target = map[mode] || map.plate;
  const stlBytes = manifoldToBinarySTL(target.solid, target.header);
  triggerBrowserDownload(stlBytes, target.file);
  return target.file;
}
