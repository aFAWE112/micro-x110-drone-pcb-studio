import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import {
  buildFrame,
  buildSkidCradle,
  buildAeroCanopy,
  buildPropGuards,
} from './frameBuilder';
import { createLabelSprite } from '../textures/proceduralTextures';

/**
 * Helper to snap any group's lowest Y bounding point cleanly onto y = 0 (Virtual Print Bed Surface)
 * Always resets local transform first so repeated calls are deterministic.
 */
function placeFlatOnBed(obj, x, z, flipUpsideDown = false) {
  obj.position.set(0, 0, 0);
  obj.rotation.set(flipUpsideDown ? Math.PI : 0, 0, 0);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  obj.position.set(
    x - (box.min.x + box.max.x) / 2,
    -box.min.y,
    z - (box.min.z + box.max.z) / 2
  );
  obj.updateMatrixWorld(true);
}

/**
 * Creates a crisp visual 3D Print Bed Preview (256mm x 256mm PEI Textured Plate)
 * laying out all 4 support-free Hyper PLA 0.2mm-nozzle parts flat at Y = 0 at true 1:1 scale!
 */
export function buildPrintBedScene(filamentMaterial) {
  const bedGroup = new THREE.Group();
  bedGroup.name = 'VirtualPrintBed256mm';
  bedGroup.visible = false;

  // Textured Dark PEI Build Plate (256mm x 256mm — Bambu Lab A1/P1S/X1C & Creality K1 standard!)
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x161c28,
    roughness: 0.72,
    metalness: 0.35,
  });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(260, 3.0, 260), plateMat);
  plate.position.set(0, -1.55, 0);
  plate.receiveShadow = true;
  bedGroup.add(plate);

  // Orange PEI Build Area Perimeter Line (256x256mm)
  const borderMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.75 });
  const frameLine = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(256, 0.2, 256)),
    borderMat
  );
  frameLine.position.y = 0.08;
  bedGroup.add(frameLine);

  // 10mm Slicer Grid on top of Build Plate
  const grid256 = new THREE.GridHelper(256, 25, 0x38bdf8, 0x263449);
  grid256.position.y = 0.06;
  grid256.material.transparent = true;
  grid256.material.opacity = 0.45;
  bedGroup.add(grid256);

  // Part 1: Main Unibody Honeycomb X-Frame — Upright flat on bed (Upper-Left quadrant)
  const pFrame = buildFrame(filamentMaterial);
  placeFlatOnBed(pFrame, -52, -46, false);
  bedGroup.add(pFrame);

  const lFrame = createLabelSprite('1. Main X-Frame', 'หงายปกติ • Support: OFF', '#38bdf8');
  lFrame.position.set(-52, 22, -46);
  lFrame.scale.set(38, 9.5, 1);
  bedGroup.add(lFrame);

  // Part 2: Snap-On Battery Skid Cradle — Flipped Upside-Down flat on bed (Bottom-Left quadrant)
  const pCradle = buildSkidCradle(filamentMaterial);
  placeFlatOnBed(pCradle, -76, 66, true);
  bedGroup.add(pCradle);

  const lCradle = createLabelSprite('2. Skid Cradle (45°)', 'วางคว่ำเรียบ • Support: OFF', '#22c55e');
  lCradle.position.set(-76, 20, 66);
  lCradle.scale.set(38, 9.5, 1);
  bedGroup.add(lCradle);

  // Part 3: Aero Protective Canopy — Upright flat on bed (Bottom-Center)
  const { canopyGroup: pCanopy } = buildAeroCanopy(filamentMaterial);
  placeFlatOnBed(pCanopy, -14, 66, false);
  bedGroup.add(pCanopy);

  const lCanopy = createLabelSprite('3. Aero Canopy', 'ผนัง 1.0mm • Support: OFF', '#f97316');
  lCanopy.position.set(-14, 24, 66);
  lCanopy.scale.set(36, 9, 1);
  bedGroup.add(lCanopy);

  // Part 4: 4x 360° Prop Guards — Flipped Upside-Down in clean 2x2 grid on right half
  const guardHolder = new THREE.Group();
  const fullGuards = buildPropGuards(filamentMaterial);
  fullGuards.children.forEach((singleGuard, idx) => {
    const clone = singleGuard.clone();
    const gx = idx % 2 === 0 ? 48 : 112;
    const gz = idx < 2 ? -36 : 32;
    placeFlatOnBed(clone, gx, gz, true);
    guardHolder.add(clone);
  });
  bedGroup.add(guardHolder);

  const lGuards = createLabelSprite('4. Prop Guards (4× 360°)', 'วางคว่ำ 45° • Support: OFF', '#a78bfa');
  lGuards.position.set(80, 22, -2);
  lGuards.scale.set(40, 10, 1);
  bedGroup.add(lGuards);

  const lBed = createLabelSprite('256×256mm PEI Plate', 'Hyper PLA • 0.2mm Nozzle • ZERO SUPPORTS', '#f97316');
  lBed.position.set(0, 8, 122);
  lBed.scale.set(52, 11.5, 1);
  bedGroup.add(lBed);

  return bedGroup;
}

/**
 * Exports Slicer-Ready Binary .STL (Z-Up in Millimeters, Flat on Z = 0, Support-Free orientation!)
 * mode: 'plate' | 'frame' | 'skidCradle' | 'canopy' | 'guards'
 */
export function exportSupportFreeSTL(mode = 'plate') {
  const exportRoot = new THREE.Group();
  const dummyMat = new THREE.MeshBasicMaterial();

  const addFlatZUp = (meshGroup, x, y, flipUpsideDown = false) => {
    meshGroup.position.set(0, 0, 0);
    meshGroup.rotation.set(flipUpsideDown ? Math.PI : 0, 0, 0);
    meshGroup.updateMatrixWorld(true);

    const wrapper = new THREE.Group();
    wrapper.add(meshGroup);
    wrapper.rotation.x = Math.PI / 2; // Three.js +Y -> Slicer +Z
    wrapper.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(wrapper);
    wrapper.position.set(
      x - (box.min.x + box.max.x) / 2,
      y - (box.min.y + box.max.y) / 2,
      -box.min.z
    );
    wrapper.updateMatrixWorld(true);
    exportRoot.add(wrapper);
  };

  let filename = 'MICRO-X110_FullPlate_02mm_NoSupport.stl';

  if (mode === 'frame') {
    addFlatZUp(buildFrame(dummyMat), 0, 0, false);
    filename = 'MICRO-X110_Part1_MainFrame_NoSupport.stl';
  } else if (mode === 'skidCradle') {
    addFlatZUp(buildSkidCradle(dummyMat), 0, 0, true);
    filename = 'MICRO-X110_Part2_SkidCradle_NoSupport.stl';
  } else if (mode === 'canopy') {
    const { canopyGroup } = buildAeroCanopy(dummyMat);
    addFlatZUp(canopyGroup, 0, 0, false);
    filename = 'MICRO-X110_Part3_AeroCanopy_NoSupport.stl';
  } else if (mode === 'guards') {
    const guards = buildPropGuards(dummyMat);
    guards.children.forEach((single, idx) => {
      const gx = idx % 2 === 0 ? -33 : 33;
      const gy = idx < 2 ? -33 : 33;
      addFlatZUp(single.clone(), gx, gy, true);
    });
    filename = 'MICRO-X110_Part4_PropGuards4x_NoSupport.stl';
  } else {
    // Complete Support-Free Print Plate (256x256mm bed at true 1:1 mm scale!)
    addFlatZUp(buildFrame(dummyMat), -52, 46, false);
    addFlatZUp(buildSkidCradle(dummyMat), -76, -66, true);
    const { canopyGroup } = buildAeroCanopy(dummyMat);
    addFlatZUp(canopyGroup, -14, -66, false);
    const guards = buildPropGuards(dummyMat);
    guards.children.forEach((single, idx) => {
      const gx = idx % 2 === 0 ? 48 : 112;
      const gy = idx < 2 ? 36 : -32;
      addFlatZUp(single.clone(), gx, gy, true);
    });
  }

  exportRoot.updateMatrixWorld(true);
  const exporter = new STLExporter();
  const binaryData = exporter.parse(exportRoot, { binary: true });

  const blob = new Blob([binaryData as unknown as BlobPart], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}
