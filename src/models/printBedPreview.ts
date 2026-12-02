import * as THREE from 'three';
import type { GeneratedCadSuite } from '../cad/manifoldParts';
import {
  manifoldToThreeGeometry,
  manifoldToBinarySTL,
  manifoldsTo3MF,
  triggerBrowserDownload,
} from '../cad/stlAnd3mfExporter';
import { createLabelSprite } from '../textures/proceduralTextures';

/**
 * Builds the 1:1 Virtual Slicer Build Plate Scene (showing both 256×256mm Bambu PEI Plate
 * and inner 220×220mm Ender/Creality boundary, with all 7 support-free parts resting flat at Y = 0!).
 */
export function buildPrintBedScene(suite: GeneratedCadSuite, filamentMaterial: THREE.Material) {
  const bedGroup = new THREE.Group();
  bedGroup.name = 'VirtualPrintBed256mm';
  bedGroup.visible = false;

  // Dark Textured PEI Build Plate (256mm x 256mm)
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x151b27,
    roughness: 0.72,
    metalness: 0.36,
  });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(262, 3.0, 262), plateMat);
  plate.position.set(0, -1.55, 0);
  plate.receiveShadow = true;
  bedGroup.add(plate);

  // Outer 256x256mm PEI Perimeter (Orange)
  const border256 = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(256, 0.2, 256)),
    new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.8 })
  );
  border256.position.y = 0.08;
  bedGroup.add(border256);

  // Inner 220x220mm Standard Printer Safe Zone (Cyan) — shows entire 198x191mm job fits 220mm beds too!
  const border220 = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(220, 0.15, 220)),
    new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 })
  );
  border220.position.y = 0.09;
  bedGroup.add(border220);

  // 10mm Slicer Metric Grid
  const grid256 = new THREE.GridHelper(256, 25, 0x38bdf8, 0x243247);
  grid256.position.y = 0.05;
  (grid256.material as THREE.Material).transparent = true;
  (grid256.material as THREE.Material).opacity = 0.45;
  bedGroup.add(grid256);

  // Render the exact FullPlate Manifold Solid at 1:1 scale on the virtual PEI plate!
  const fullPlateGeo = manifoldToThreeGeometry(suite.printSolids.fullPlate);
  const platePartsMesh = new THREE.Mesh(fullPlateGeo, filamentMaterial);
  platePartsMesh.castShadow = true;
  platePartsMesh.receiveShadow = true;
  bedGroup.add(platePartsMesh);

  // Callout Labels matching the exact CAD plate coordinates (x_three = x_cad, z_three = -y_cad)
  const labels = [
    { title: '1. Main X-Frame + VL53L0X (7.7g)', sub: 'หงายปกติ • Support: OFF', color: '#38bdf8', pos: [-55, 21, -48], scale: [44, 10] },
    { title: '2. Skid Cradle (2.6g)', sub: 'วางคว่ำเรียบ • Support: OFF', color: '#22c55e', pos: [-75, 19, 30], scale: [38, 9.5] },
    { title: '3. XIAO Canopy + U.FL (1.2g)', sub: 'หลุมเสาหลังคา • Support: OFF', color: '#f97316', pos: [-75, 23, 80], scale: [42, 9.5] },
    { title: '4. Crown Guards 4× (5.5g)', sub: 'วางหงายฐานเรียบ • Support: OFF', color: '#a78bfa', pos: [36, 22, 2], scale: [44, 10.5] },
    { title: '198×191mm Compact Job', sub: 'พิมพ์จบในรอบเดียวบนฐาน 220/256/420mm • 0 Open Edges', color: '#f97316', pos: [0, 8, 121], scale: [58, 12] },
  ];

  for (const lb of labels) {
    const sp = createLabelSprite(lb.title, lb.sub, lb.color);
    sp.position.set(lb.pos[0], lb.pos[1], lb.pos[2]);
    sp.scale.set(lb.scale[0], lb.scale[1], 1);
    bedGroup.add(sp);
  }

  return bedGroup;
}

/**
 * Exports 100% Watertight Manifold Binary .STL or Lossless Multi-Object .3MF directly from the browser!
 */
export function exportManifoldCadFile(suite: GeneratedCadSuite, mode = 'plate'): string {
  if (mode === '3mf') {
    const place = (solid: any, tx: number, ty: number, flip = false) => {
      const o = flip ? solid.rotate([180, 0, 0]) : solid;
      const bb = o.boundingBox();
      return o.translate([tx - (bb.min[0] + bb.max[0]) / 2, ty - (bb.min[1] + bb.max[1]) / 2, -bb.min[2]]);
    };
    const s = suite.assemblySolids;
    const bytes = manifoldsTo3MF(
      [
        { name: 'Part1_MainFrame_VL53L0X_02mm', solid: place(s.frame, -55, 48, false) },
        { name: 'Part2_SkidCradle_02mm', solid: place(s.skidCradle, -75, -30, true) },
        { name: 'Part3_ModularCanopy_UFL_02mm', solid: place(s.canopy, -75, -80, false) },
        { name: 'Part4_PropGuard_M1', solid: place(s.singleGuard, 24, 62, false) },
        { name: 'Part4_PropGuard_M2', solid: place(s.singleGuard, 68, 10, false) },
        { name: 'Part4_PropGuard_M3', solid: place(s.singleGuard, -14, -58, false) },
        { name: 'Part4_PropGuard_M4', solid: place(s.singleGuard, 52, -58, false) },
        { name: 'Part5A_CameraPod_14mm', solid: place(s.camPod, -28, -92, false) },
        { name: 'Part5B_LidarPod_TFLuna_VL53L5CX', solid: place(s.lidarPod, 16, -98, false) },
        { name: 'Part5C_UniversalPayloadDeck', solid: place(s.universalDeck, 62, -98, true) },
      ],
      'MICRO-X110 Full Drone + 3-in-1 Modular Payload Kit (0.2mm Hyper PLA • Support OFF)'
    );
    const filename = 'MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf';
    triggerBrowserDownload(bytes, filename, 'model/3mf');
    return filename;
  }

  const map: Record<string, { solid: any; file: string; header: string }> = {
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
    payloadKit: {
      solid: suite.printSolids.payloadKit,
      file: 'MICRO-X110_Part5_ModularPayloadKit_3in1_02mm.stl',
      header: 'MICRO-X110 Part5 ModularPayloadKit 3in1 0.2mm SupportFree',
    },
  };

  const target = map[mode] || map.plate;
  const stlBytes = manifoldToBinarySTL(target.solid, target.header);
  triggerBrowserDownload(stlBytes, target.file);
  return target.file;
}
