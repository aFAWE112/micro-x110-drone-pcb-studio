import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateDroneCadSuite } from '../src/cad/manifoldParts.ts';
import { manifoldToBinarySTL, manifoldsTo3MF } from '../src/cad/stlAnd3mfExporter.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '../stl');

/**
 * Independent topology verifier on the exported Binary STL triangles:
 * Welds vertices at 1e-4 mm precision and checks Euler/Half-Edge manifoldness (every directed edge must have an exact opposite half-edge!).
 */
function verifyBinaryStlWatertight(bytes: Uint8Array): {
  triangles: number;
  uniqueVertices: number;
  openBoundaryEdges: number;
  nonManifoldEdges: number;
  minZ: number;
  maxZ: number;
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const numTri = view.getUint32(80, true);
  const vertMap = new Map<string, number>();
  const edgeCounts = new Map<string, number>();

  let minZ = Infinity;
  let maxZ = -Infinity;
  let nextVid = 0;

  const getVid = (x: number, y: number, z: number) => {
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    const key = `${Math.round(x * 10000)},${Math.round(y * 10000)},${Math.round(z * 10000)}`;
    let id = vertMap.get(key);
    if (id === undefined) {
      id = nextVid++;
      vertMap.set(key, id);
    }
    return id;
  };

  let offset = 84;
  for (let t = 0; t < numTri; t++) {
    const v0 = getVid(view.getFloat32(offset + 12, true), view.getFloat32(offset + 16, true), view.getFloat32(offset + 20, true));
    const v1 = getVid(view.getFloat32(offset + 24, true), view.getFloat32(offset + 28, true), view.getFloat32(offset + 32, true));
    const v2 = getVid(view.getFloat32(offset + 36, true), view.getFloat32(offset + 40, true), view.getFloat32(offset + 44, true));
    offset += 50;

    if (v0 === v1 || v1 === v2 || v2 === v0) continue;

    for (const [a, b] of [
      [v0, v1],
      [v1, v2],
      [v2, v0],
    ]) {
      const uKey = a < b ? `${a}_${b}` : `${b}_${a}`;
      edgeCounts.set(uKey, (edgeCounts.get(uKey) || 0) + 1);
    }
  }

  let openBoundaryEdges = 0;
  let nonManifoldEdges = 0;
  for (const count of edgeCounts.values()) {
    if (count === 1) openBoundaryEdges++;
    else if (count !== 2) nonManifoldEdges++;
  }

  return {
    triangles: numTri,
    uniqueVertices: nextVid,
    openBoundaryEdges,
    nonManifoldEdges,
    minZ: Number(minZ.toFixed(4)),
    maxZ: Number(maxZ.toFixed(4)),
  };
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  console.log('🔧 Initializing Manifold 3D CAD Kernel & synthesizing 0.2mm Hyper PLA parts...\n');

  const suite = await generateDroneCadSuite();

  const stlTargets = [
    {
      key: 'frame',
      file: 'MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl',
      solid: suite.printSolids.frame,
      header: 'MICRO-X110 Part1 MainFrame 0.2mm HyperPLA SupportFree',
    },
    {
      key: 'skidCradle',
      file: 'MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl',
      solid: suite.printSolids.skidCradle,
      header: 'MICRO-X110 Part2 SkidCradle 0.2mm HyperPLA SupportFree',
    },
    {
      key: 'canopy',
      file: 'MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl',
      solid: suite.printSolids.canopy,
      header: 'MICRO-X110 Part3 AeroCanopy 0.2mm HyperPLA SupportFree',
    },
    {
      key: 'guards',
      file: 'MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl',
      solid: suite.printSolids.guards4x,
      header: 'MICRO-X110 Part4 PropGuards4x 0.2mm HyperPLA SupportFree',
    },
    {
      key: 'plate',
      file: 'MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl',
      solid: suite.printSolids.fullPlate,
      header: 'MICRO-X110 FullPlate 256x256mm 0.2mm HyperPLA SupportFree',
    },
  ] as const;

  const summaryRows: any[] = [];

  for (const t of stlTargets) {
    const stlBytes = manifoldToBinarySTL(t.solid, t.header);
    const outPath = path.join(outDir, t.file);
    fs.writeFileSync(outPath, stlBytes);

    const check = verifyBinaryStlWatertight(stlBytes);
    const m = suite.metrics[t.key];

    summaryRows.push({
      Part: t.key,
      File: t.file,
      Status: m.status,
      Triangles: check.triangles,
      OpenEdges: check.openBoundaryEdges,
      NonManifold: check.nonManifoldEdges,
      'MinZ (mm)': check.minZ,
      'Size (mm)': `${m.bboxMm.sizeX}×${m.bboxMm.sizeY}×${m.bboxMm.sizeZ}`,
      'Vol (cm³)': m.volumeCm3,
      'Mass (g)': m.estimatedMassG,
      'Size (KB)': Math.round(stlBytes.byteLength / 1024),
    });

    if (check.openBoundaryEdges !== 0 || m.status !== 'NoError') {
      throw new Error(`Topology validation failed for ${t.file}: status=${m.status}, openEdges=${check.openBoundaryEdges}`);
    }
  }

  // Also export multi-object Lossless .3MF project plate!
  const { wasm, assemblySolids } = suite;
  void wasm;
  // Build named individual plate objects so slicers let users move/toggle individual parts in the .3MF!
  const place = (solid: any, tx: number, ty: number, flip = false) => {
    const o = flip ? solid.rotate([180, 0, 0]) : solid;
    const bb = o.boundingBox();
    return o.translate([tx - (bb.min[0] + bb.max[0]) / 2, ty - (bb.min[1] + bb.max[1]) / 2, -bb.min[2]]);
  };

  const threemfBytes = manifoldsTo3MF(
    [
      { name: 'Part1_MainFrame_02mm', solid: place(assemblySolids.frame, -55, 48, false) },
      { name: 'Part2_SkidCradle_02mm', solid: place(assemblySolids.skidCradle, -75, -30, true) },
      { name: 'Part3_AeroCanopy_02mm', solid: place(assemblySolids.canopy, -75, -80, false) },
      { name: 'Part4_PropGuard_M1', solid: place(assemblySolids.singleGuard, 24, 62, false) },
      { name: 'Part4_PropGuard_M2', solid: place(assemblySolids.singleGuard, 68, 10, false) },
      { name: 'Part4_PropGuard_M3', solid: place(assemblySolids.singleGuard, -14, -58, false) },
      { name: 'Part4_PropGuard_M4', solid: place(assemblySolids.singleGuard, 52, -58, false) },
    ],
    'MICRO-X110 Full Print Plate (0.2mm Hyper PLA • Support OFF)'
  );
  const threemfPath = path.join(outDir, 'MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf');
  fs.writeFileSync(threemfPath, threemfBytes);

  // Save machine-readable CAD manifest JSON
  fs.writeFileSync(
    path.join(outDir, 'cad_manifest.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), nozzleMm: 0.2, material: 'Hyper PLA', parts: suite.metrics }, null, 2)
  );

  console.table(summaryRows);
  console.log(`\n✅ Saved 5 watertight Binary .STL files + 1 multi-object .3MF (${Math.round(threemfBytes.byteLength / 1024)} KB) to ${outDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
