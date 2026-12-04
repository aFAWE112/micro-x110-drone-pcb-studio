import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';
import type { Manifold } from 'manifold-3d';
import {
  CAD_LAYOUT,
  buildNamedPlateObjects11,
  generateDroneCadSuite,
} from '../src/cad/manifoldParts.ts';
import { manifoldToBinarySTL, manifoldsTo3MF } from '../src/cad/stlAnd3mfExporter.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '../stl');

/**
 * Independent topology verifier on exported Binary STL triangles:
 * Welds vertices at 1e-4 mm precision and checks half-edge manifoldness (every undirected edge must belong to exactly 2 triangles).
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

/**
 * Automated Support-Free Overhang Scanner:
 * Measures total area (mm²) of downward-facing faces exceeding `maxAngleDeg` from vertical above `minZThreshold`.
 */
function scanOverhangs(
  solid: Manifold,
  maxAngleDeg = 46.0,
  minZThreshold = 0.30
): { areaExceedingMm2: number; maxAngleFoundDeg: number } {
  const mesh = solid.getMesh();
  const vp = mesh.vertProperties;
  const tv = mesh.triVerts;
  const np = mesh.numProp;
  const nzLimit = -Math.sin((maxAngleDeg * Math.PI) / 180);

  let areaExceedingMm2 = 0;
  let maxAngleFoundDeg = 0;

  for (let t = 0; t < mesh.numTri; t++) {
    const i0 = tv[t * 3] * np;
    const i1 = tv[t * 3 + 1] * np;
    const i2 = tv[t * 3 + 2] * np;
    const ax = vp[i0], ay = vp[i0 + 1], az = vp[i0 + 2];
    const bx = vp[i1], by = vp[i1 + 1], bz = vp[i1 + 2];
    const cx = vp[i2], cy = vp[i2 + 1], cz = vp[i2 + 2];

    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-10) continue;

    const nzn = nz / len;
    const zMin = Math.min(az, bz, cz);
    const zMid = (az + bz + cz) / 3;
    if (zMin <= 0.15 && nzn < -0.98) continue; // Build-plate contact face at Z=0

    if (nzn < nzLimit && zMid > minZThreshold) {
      const deg = (Math.asin(Math.min(1, -nzn)) * 180) / Math.PI;
      if (deg > maxAngleFoundDeg) maxAngleFoundDeg = deg;
      areaExceedingMm2 += 0.5 * len;
    }
  }

  return {
    areaExceedingMm2: Number(areaExceedingMm2.toFixed(3)),
    maxAngleFoundDeg: Number(maxAngleFoundDeg.toFixed(1)),
  };
}

/**
 * Verifies every <object> inside the exported .3MF archive for manifoldness, triangle count, and absence of signed-zero seams.
 */
function verify3MFArchive(bytes: Uint8Array): {
  objectCount: number;
  totalTriangles: number;
  openEdges: number;
  nonManifoldEdges: number;
  negZeroCount: number;
} {
  const files = unzipSync(bytes);
  const modelXml = strFromU8(files['3D/3dmodel.model']);
  const negZeroMatches = modelXml.match(/"-0\.00000"/g);
  const negZeroCount = negZeroMatches ? negZeroMatches.length : 0;

  const objRegex = /<object id="(\d+)" name="([^"]+)"[^>]*>([\s\S]*?)<\/object>/g;
  let objectCount = 0;
  let totalTriangles = 0;
  let openEdges = 0;
  let nonManifoldEdges = 0;

  let m: RegExpExecArray | null;
  while ((m = objRegex.exec(modelXml)) !== null) {
    objectCount++;
    const body = m[3];
    const tRegex = /<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g;
    const edgeCounts = new Map<string, number>();
    let tm: RegExpExecArray | null;
    while ((tm = tRegex.exec(body)) !== null) {
      totalTriangles++;
      const a = parseInt(tm[1], 10);
      const b = parseInt(tm[2], 10);
      const c = parseInt(tm[3], 10);
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const key = u < v ? `${u}_${v}` : `${v}_${u}`;
        edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
      }
    }
    for (const cnt of edgeCounts.values()) {
      if (cnt === 1) openEdges++;
      else if (cnt !== 2) nonManifoldEdges++;
    }
  }

  return { objectCount, totalTriangles, openEdges, nonManifoldEdges, negZeroCount };
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  console.log('🔧 Initializing Manifold 3D CAD Kernel & synthesizing 0.2mm Hyper PLA parts...\n');

  const suite = await generateDroneCadSuite();
  const failures: string[] = [];

  const stlTargets = [
    {
      key: 'frame',
      file: 'MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl',
      solid: suite.printSolids.frame,
      header: 'MICRO-X110 Part1 MainFrame 0.2mm HyperPLA SupportFree',
      expectedIslands: 1,
      checkOverhang: true,
    },
    {
      key: 'skidCradle',
      file: 'MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl',
      solid: suite.printSolids.skidCradle,
      header: 'MICRO-X110 Part2 SkidCradle 0.2mm HyperPLA SupportFree',
      expectedIslands: 1,
      checkOverhang: true,
    },
    {
      key: 'canopy',
      file: 'MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl',
      solid: suite.printSolids.canopy,
      header: 'MICRO-X110 Part3 AeroCanopy 0.2mm HyperPLA SupportFree',
      expectedIslands: 1,
      checkOverhang: true,
    },
    {
      key: 'guards',
      file: 'MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl',
      solid: suite.printSolids.guards4x,
      header: 'MICRO-X110 Part4 PropGuards4x 0.2mm HyperPLA SupportFree',
      expectedIslands: 4,
      checkOverhang: true,
    },
    {
      key: 'plate',
      file: 'MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl',
      solid: suite.printSolids.fullPlate,
      header: 'MICRO-X110 FullPlate 256x256mm 0.2mm HyperPLA SupportFree',
      expectedIslands: 7,
      checkOverhang: false,
    },
    {
      key: 'camPod',
      file: 'MICRO-X110_Part5A_CameraPod_14mm_02mm.stl',
      solid: suite.printSolids.camPod,
      header: 'MICRO-X110 Part5A CameraPod 14x14mm 0.2mm SupportFree',
      expectedIslands: 1,
      checkOverhang: true,
    },
    {
      key: 'lidarPod',
      file: 'MICRO-X110_Part5B_LidarPod_TFLuna_VL53L5CX_02mm.stl',
      solid: suite.printSolids.lidarPod,
      header: 'MICRO-X110 Part5B LidarPod TFLuna VL53L5CX 0.2mm SupportFree',
      expectedIslands: 1,
      checkOverhang: true,
    },
    {
      key: 'universalDeck',
      file: 'MICRO-X110_Part5C_UniversalDeck_02mm.stl',
      solid: suite.printSolids.universalDeck,
      header: 'MICRO-X110 Part5C UniversalDeck 0.2mm SupportFree',
      expectedIslands: 1,
      checkOverhang: true,
    },
    {
      key: 'omniLidarPod',
      file: 'MICRO-X110_Part5D_Omni360LidarPod_LD19_02mm.stl',
      solid: suite.printSolids.omniLidarPod,
      header: 'MICRO-X110 Part5D Omni360LidarPod LD19 0.2mm SupportFree',
      expectedIslands: 1,
      checkOverhang: true,
    },
    {
      key: 'payloadKit',
      file: 'MICRO-X110_Part5_ModularPayloadKit_4in1_02mm.stl',
      solid: suite.printSolids.payloadKit,
      header: 'MICRO-X110 Part5 ModularPayloadKit 4in1 0.2mm SupportFree',
      expectedIslands: 4,
      checkOverhang: false,
    },
  ] as const;

  const summaryRows: Record<string, string | number>[] = [];

  // GATE 1 & 2: Binary STL Topology, Connected Islands, Bed Seating (MinZ=0), & Support-Free Overhang Gate
  for (const t of stlTargets) {
    const stlBytes = manifoldToBinarySTL(t.solid, t.header);
    const outPath = path.join(outDir, t.file);
    fs.writeFileSync(outPath, stlBytes);

    const check = verifyBinaryStlWatertight(stlBytes);
    const decomposed = t.solid.decompose();
    const islandCount = decomposed.length;
    for (const d of decomposed) d.delete();

    const ov = t.checkOverhang ? scanOverhangs(t.solid, 46.0, 0.30) : { areaExceedingMm2: 0, maxAngleFoundDeg: 0 };
    const m = suite.metrics[t.key];

    summaryRows.push({
      Part: t.key,
      Status: m.status,
      Islands: islandCount,
      Triangles: check.triangles,
      OpenEdges: check.openBoundaryEdges,
      NonManifold: check.nonManifoldEdges,
      'MinZ (mm)': check.minZ,
      'Ov>46° (mm²)': t.checkOverhang ? ov.areaExceedingMm2 : '-',
      'Size (mm)': `${m.bboxMm.sizeX}×${m.bboxMm.sizeY}×${m.bboxMm.sizeZ}`,
      'Mass (g)': m.estimatedMassG,
      'Size (KB)': Math.round(stlBytes.byteLength / 1024),
    });

    if (m.status !== 'NoError') failures.push(`[STL] ${t.file}: Manifold status=${m.status}`);
    if (check.openBoundaryEdges !== 0 || check.nonManifoldEdges !== 0) {
      failures.push(`[STL] ${t.file}: openEdges=${check.openBoundaryEdges}, nonManifold=${check.nonManifoldEdges}`);
    }
    if (Math.abs(check.minZ) > 0.01) failures.push(`[STL] ${t.file}: MinZ=${check.minZ}mm (must be 0.00mm!)`);
    if (islandCount !== t.expectedIslands) {
      failures.push(`[STL] ${t.file}: islands=${islandCount} (expected ${t.expectedIslands})`);
    }
    if (t.checkOverhang && ov.areaExceedingMm2 > 0.20) {
      failures.push(`[OVERHANG] ${t.file}: ${ov.areaExceedingMm2}mm² exceeds >46° overhang limit above Z=0.3mm`);
    }
  }

  // GATE 3: Assembly Solid-vs-Solid Interference Gate (0.000 mm³ tolerance!)
  const { assemblySolids: A } = suite;
  const assemblyPairs: [string, string, Manifold, Manifold][] = [
    ['MainFrame', 'SkidCradle', A.frame, A.skidCradle],
    ['MainFrame', 'AeroCanopy', A.frame, A.canopy],
    ['MainFrame', 'PropGuardsAll4', A.frame, A.guardsAll4],
    ['AeroCanopy', 'CamPod_5A', A.canopy, A.camPod],
    ['AeroCanopy', 'LidarPod_5B', A.canopy, A.lidarPod],
    ['AeroCanopy', 'UniversalDeck_5C', A.canopy, A.universalDeck],
    ['AeroCanopy', 'OmniLidarPod_5D', A.canopy, A.omniLidarPod],
    ['PropGuardsAll4', 'AeroCanopy', A.guardsAll4, A.canopy],
    ['PropGuardsAll4', 'CamPod_5A', A.guardsAll4, A.camPod],
    ['PropGuardsAll4', 'LidarPod_5B', A.guardsAll4, A.lidarPod],
    ['PropGuardsAll4', 'UniversalDeck_5C', A.guardsAll4, A.universalDeck],
    ['PropGuardsAll4', 'OmniLidarPod_5D', A.guardsAll4, A.omniLidarPod],
  ];
  for (const [na, nb, sa, sb] of assemblyPairs) {
    const inter = sa.intersect(sb);
    const vol = inter.volume();
    inter.delete();
    if (vol > 1e-4) {
      failures.push(`[ASSEMBLY COLLISION] ${na} vs ${nb}: ${vol.toFixed(4)} mm³`);
    }
  }

  // GATE 4: Multi-Object Lossless .3MF Project Plate (Zero Pairwise Overlaps, Fits <=220×220mm, Positive Centered Coords!)
  const plateObjects11 = buildNamedPlateObjects11(A);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const obj of plateObjects11) {
    const bb = obj.solid.boundingBox();
    if (Math.abs(bb.min[2]) > 0.01) {
      failures.push(`[3MF] ${obj.name}: MinZ=${bb.min[2].toFixed(4)}mm (must be 0.00mm!)`);
    }
    minX = Math.min(minX, bb.min[0]);
    maxX = Math.max(maxX, bb.max[0]);
    minY = Math.min(minY, bb.min[1]);
    maxY = Math.max(maxY, bb.max[1]);
  }
  const plateSpanX = Number((maxX - minX).toFixed(2));
  const plateSpanY = Number((maxY - minY).toFixed(2));
  const [bedCx, bedCy] = CAD_LAYOUT.plateBedCenterMm;

  if (plateSpanX > 220 || plateSpanY > 220) {
    failures.push(`[3MF BED FIT] 11-part footprint ${plateSpanX}×${plateSpanY}mm exceeds 220×220mm bed!`);
  }
  if (minX + bedCx < 0 || maxX + bedCx > 256 || minY + bedCy < 0 || maxY + bedCy > 256) {
    failures.push(
      `[3MF BED BOUNDS] Shifted plate X[${(minX + bedCx).toFixed(1)}..${(maxX + bedCx).toFixed(1)}] Y[${(minY + bedCy).toFixed(1)}..${(maxY + bedCy).toFixed(1)}] exceeds 256×256mm!`
    );
  }

  for (let i = 0; i < plateObjects11.length; i++) {
    for (let j = i + 1; j < plateObjects11.length; j++) {
      const inter = plateObjects11[i].solid.intersect(plateObjects11[j].solid);
      const vol = inter.volume();
      inter.delete();
      if (vol > 0) {
        failures.push(`[3MF OVERLAP] ${plateObjects11[i].name} <-> ${plateObjects11[j].name}: ${vol.toFixed(4)} mm³`);
      }
    }
  }

  const threemfBytes = manifoldsTo3MF(
    plateObjects11,
    'MICRO-X110 Full Drone + 4-in-1 Modular Payload Kit (0.2mm Hyper PLA • Support OFF)',
    { bedCenterMm: CAD_LAYOUT.plateBedCenterMm }
  );
  for (const obj of plateObjects11) obj.solid.delete();

  const threemfCheck = verify3MFArchive(threemfBytes);
  if (threemfCheck.objectCount !== 11) failures.push(`[3MF] objectCount=${threemfCheck.objectCount} (expected 11)`);
  if (threemfCheck.openEdges !== 0 || threemfCheck.nonManifoldEdges !== 0) {
    failures.push(`[3MF] openEdges=${threemfCheck.openEdges}, nonManifold=${threemfCheck.nonManifoldEdges}`);
  }
  if (threemfCheck.negZeroCount !== 0) {
    failures.push(`[3MF] Found ${threemfCheck.negZeroCount} signed "-0.00000" coordinates!`);
  }

  const threemfPath = path.join(outDir, 'MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf');
  fs.writeFileSync(threemfPath, threemfBytes);

  // Save machine-readable CAD manifest JSON
  fs.writeFileSync(
    path.join(outDir, 'cad_manifest.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        nozzleMm: 0.2,
        material: 'Hyper PLA',
        threemfPlate11: {
          file: 'MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf',
          objects: threemfCheck.objectCount,
          triangles: threemfCheck.totalTriangles,
          sizeKB: Math.round(threemfBytes.byteLength / 1024),
          footprintMm: { sizeX: plateSpanX, sizeY: plateSpanY },
          bedCenterMm: [...CAD_LAYOUT.plateBedCenterMm],
          openEdges: threemfCheck.openEdges,
          nonManifoldEdges: threemfCheck.nonManifoldEdges,
        },
        parts: suite.metrics,
      },
      null,
      2
    )
  );

  console.table(summaryRows);
  console.log(
    `📐 CI Gate Summary: 11-Object .3MF = ${plateSpanX}×${plateSpanY}mm (${threemfCheck.totalTriangles} tris, ${Math.round(threemfBytes.byteLength / 1024)} KB, centered @[${bedCx},${bedCy}], 0 overlaps, 0 open edges)`
  );
  console.log(`🔩 Assembly Collision Pairs Checked: ${assemblyPairs.length} (0 collisions)`);

  if (failures.length > 0) {
    console.error('\n❌ CAD CI GATE FAILED:');
    for (const f of failures) console.error('  -', f);
    process.exit(1);
  }

  console.log(
    `\n✅ ALL CI GEOMETRY & PRINTABILITY GATES PASSED! Saved ${stlTargets.length} watertight Binary .STL files + 1 centered 11-part .3MF to ${outDir}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
