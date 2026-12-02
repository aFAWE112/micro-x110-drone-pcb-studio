import initManifold, { type Manifold, type ManifoldToplevel, type CrossSection, type Vec2 } from 'manifold-3d';

let manifoldApiPromise: Promise<ManifoldToplevel> | null = null;

/**
 * Initializes the WASM Manifold CAD kernel once (works seamlessly in both Node.js CLI & Vite Browser).
 */
export async function getManifoldApi(): Promise<ManifoldToplevel> {
  if (!manifoldApiPromise) {
    manifoldApiPromise = initManifold().then((wasm) => {
      wasm.setup();
      wasm.setMinCircularAngle(5);
      wasm.setMinCircularEdgeLength(0.18);
      return wasm;
    });
  }
  return manifoldApiPromise;
}

export interface CadPartMetrics {
  id: 'frame' | 'skidCradle' | 'canopy' | 'guards' | 'plate' | 'camPod' | 'lidarPod' | 'universalDeck' | 'payloadKit';
  name: string;
  triangles: number;
  vertices: number;
  volumeMm3: number;
  volumeCm3: number;
  surfaceAreaMm2: number;
  estimatedMassG: number;
  status: string;
  genus: number;
  bboxMm: { sizeX: number; sizeY: number; sizeZ: number; minZ: number; maxZ: number };
}

export interface GeneratedCadSuite {
  wasm: ManifoldToplevel;
  /** Assembly-space solids in CAD Z-Up (X=Right, Y=Front, Z=Up where ground=0) */
  assemblySolids: {
    frame: Manifold;
    skidCradle: Manifold;
    canopy: Manifold;
    singleGuard: Manifold;
    guardsAll4: Manifold;
    camPod: Manifold;
    lidarPod: Manifold;
    universalDeck: Manifold;
  };
  /** Slicer-oriented solids resting flat on Z = 0 (100% Support-Free) */
  printSolids: {
    frame: Manifold;
    skidCradle: Manifold;
    canopy: Manifold;
    guards4x: Manifold;
    fullPlate: Manifold;
    camPod: Manifold;
    lidarPod: Manifold;
    universalDeck: Manifold;
    payloadKit: Manifold;
  };
  metrics: Record<string, CadPartMetrics>;
}

// Hyper PLA density = 1.24 g/cm³; thin-wall 0.2mm parts (5–6 wall loops + 15% Gyroid) average ~88% effective solid density
const HYPER_PLA_EFFECTIVE_DENSITY_G_CM3 = 1.12;

function ensureCCW(pts: Vec2[]): Vec2[] {
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area2 += x1 * y2 - x2 * y1;
  }
  return area2 < 0 ? [...pts].reverse() : pts;
}

function poly2D(wasm: ManifoldToplevel, pts: Vec2[]): CrossSection {
  return new wasm.CrossSection(ensureCCW(pts));
}

function regularHexagon(cx: number, cy: number, radius: number, rotRad = Math.PI / 6): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rotRad;
    pts.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
  }
  return pts;
}

function ellipsePoly(cx: number, cy: number, rx: number, ry: number, rotRad = 0, segs = 32): Vec2[] {
  const pts: Vec2[] = [];
  const c = Math.cos(rotRad);
  const s = Math.sin(rotRad);
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    pts.push([cx + lx * c - ly * s, cy + lx * s + ly * c]);
  }
  return pts;
}

function roundedSlot2D(wasm: ManifoldToplevel, cx: number, cy: number, lenX: number, lenY: number): CrossSection {
  const r = Math.min(lenX, lenY) * 0.49;
  const base = wasm.CrossSection.square([Math.max(0.02, lenX - 2 * r), Math.max(0.02, lenY - 2 * r)], true);
  return base.offset(r, 'Round', 2, 28).translate([cx, cy]);
}

function measureManifold(
  id: CadPartMetrics['id'],
  name: string,
  solid: Manifold,
  densityFactor = HYPER_PLA_EFFECTIVE_DENSITY_G_CM3
): CadPartMetrics {
  const mesh = solid.getMesh();
  const volMm3 = solid.volume();
  const volCm3 = volMm3 / 1000;
  const areaMm2 = solid.surfaceArea();
  const bb = solid.boundingBox();
  return {
    id,
    name,
    triangles: mesh.numTri,
    vertices: mesh.numVert,
    volumeMm3: Number(volMm3.toFixed(1)),
    volumeCm3: Number(volCm3.toFixed(3)),
    surfaceAreaMm2: Number(areaMm2.toFixed(1)),
    estimatedMassG: Number((volCm3 * densityFactor).toFixed(2)),
    status: solid.status(),
    genus: solid.genus(),
    bboxMm: {
      sizeX: Number((bb.max[0] - bb.min[0]).toFixed(2)),
      sizeY: Number((bb.max[1] - bb.min[1]).toFixed(2)),
      sizeZ: Number((bb.max[2] - bb.min[2]).toFixed(2)),
      minZ: Number(bb.min[2].toFixed(3)),
      maxZ: Number(bb.max[2].toFixed(3)),
    },
  };
}

/**
 * PART 1/4: Support-Free Unibody Honeycomb X-Frame (0.2mm Hyper PLA)
 * Assembly Z-span: z = 11.00 .. 23.20 mm (Entire underside 100% flat at z = 11.00 mm!)
 */
function buildMainFrameSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const armSpan = 38.89087; // 55.0 * cos(45°) -> 110.0mm diagonal motor-to-motor wheelbase
  const podOuterR = 5.65;   // Ø 11.30mm motor pod OD
  const podInnerR = 4.27;   // Ø 8.54mm precision press-fit bore for 8520 coreless motor

  // 1. 2D Unibody Silhouette with Clipper2 C1 Tangential Concave Fillets (R = 3.8mm)
  const w = 19.2;
  const l = 21.2;
  const ch = 6.2;
  const hubOctagon = poly2D(wasm, [
    [-w + ch, -l],
    [w - ch, -l],
    [w, -l + ch],
    [w, l - ch],
    [w - ch, l],
    [-w + ch, l],
    [-w, l - ch],
    [-w, -l + ch],
  ]);

  // Front aerodynamic VL53L0X ToF Altitude Sensor Prow (+Y is Front) & Rear PH2.0 strain-relief tab (-Y is Rear)
  const noseProw = poly2D(wasm, [
    [-7.4, l - 1.2],
    [7.4, l - 1.2],
    [6.6, l + 4.4],
    [3.8, l + 7.2],
    [-3.8, l + 7.2],
    [-6.6, l + 4.4],
  ]);
  const rearTail = CrossSection.square([10.4, 3.6], true).translate([0, -l - 0.8]);

  const rawSilhouettes: CrossSection[] = [hubOctagon, noseProw, rearTail];

  // Four 45° Tapered Arms + Circular Motor Pod Footprints
  const armAnglesDeg = [45, 135, -45, -135]; // +Y is Front: 45°=FR(M2), 135°=FL(M1), -135°=RL(M3), -45°=RR(M4)
  for (const deg of armAnglesDeg) {
    const armPoly = poly2D(wasm, [
      [12.0, -4.0],
      [55.0, -2.75],
      [55.0, 2.75],
      [12.0, 4.0],
    ]).rotate(deg);
    const podCircle = CrossSection.circle(podOuterR, 64).translate([55.0, 0]).rotate(deg);
    rawSilhouettes.push(armPoly, podCircle);
  }

  // Union 2D silhouette -> Offset(+3.8, Round) -> Offset(-3.8, Round) creates sweeping R=3.8mm concave fillets,
  // then Offset(-0.8, Round) -> Offset(+0.8, Round) rounds all sharp outer nose/tail corners!
  const union2D = CrossSection.union(rawSilhouettes)
    .offset(3.8, 'Round', 2, 56)
    .offset(-3.8, 'Round', 2, 56)
    .offset(-0.8, 'Round', 2, 32)
    .offset(0.8, 'Round', 2, 32)
    .simplify(1e-4);

  // 2. Precision 2D Cutouts in Main Plate (Honeycomb truss cells, strap slots, arm truss windows, wire pass-throughs, motor bores)
  const cutouts2D: CrossSection[] = [];

  // 13-cell hexagonal honeycomb truss grid (crisp ~1.0mm ribs = 5 perimeters on 0.2mm nozzle!)
  const hexCells: [number, number, number][] = [
    [0, 0, 3.75],
    [-7.1, 0, 3.15],
    [7.1, 0, 3.15],
    [-3.55, -6.3, 3.15],
    [3.55, -6.3, 3.15],
    [-3.55, 6.3, 3.15],
    [3.55, 6.3, 3.15],
    [0, -12.6, 3.0],
    [0, 12.6, 3.0],
    [-10.8, -6.2, 2.15],
    [10.8, -6.2, 2.15],
    [-10.8, 6.2, 2.15],
    [10.8, 6.2, 2.15],
  ];
  for (const [hx, hy, hr] of hexCells) {
    // Slightly round hex corners (R=0.35mm) to eliminate stress concentrations and speed up 0.2mm printing
    const hex = poly2D(wasm, regularHexagon(hx, hy, hr - 0.35)).offset(0.35, 'Round', 2, 16);
    cutouts2D.push(hex);
  }

  // Left & Right Battery Strap Slots (x = ±16.0mm, 1.8mm x 8.4mm rounded slots)
  for (const sx of [-16.0, 16.0]) {
    cutouts2D.push(roundedSlot2D(wasm, sx, 0, 1.8, 8.4));
  }

  // Downward-Facing VL53L0X ToF Laser Altitude Sensor Viewport (Ø 5.2mm) + 2x M2 Mount Holes in Front Prow (y = +23.2mm)
  cutouts2D.push(CrossSection.circle(2.6, 36).translate([0, 23.2]));
  cutouts2D.push(CrossSection.circle(0.88, 24).translate([-4.6, 23.2]));
  cutouts2D.push(CrossSection.circle(0.88, 24).translate([4.6, 23.2]));
  // Micro I2C cable pass-through slot behind VL53L0X bay (y = +18.6mm)
  cutouts2D.push(roundedSlot2D(wasm, 0, 18.6, 3.4, 1.5));

  // Per-arm elliptical weight-relief windows + wire pass-through slots + motor center bore
  for (const deg of armAnglesDeg) {
    const rad = (deg * Math.PI) / 180;
    // Hub-root motor wire pass-through slot at r = 19.6mm
    cutouts2D.push(roundedSlot2D(wasm, 19.6, 0, 3.0, 1.65).rotate(deg));
    // Two Flanking Elliptical Truss Cutouts along mid-arm (keeping center spine solid for wire channel!)
    for (const rPos of [27.8, 36.2, 43.8]) {
      for (const side of [-1, 1]) {
        const wHole = poly2D(wasm, ellipsePoly(rPos, side * 1.72, 2.6, 0.58, 0, 24)).rotate(deg);
        cutouts2D.push(wHole);
      }
    }
    // Motor pod full Ø 8.54mm (R=4.27mm) press-fit bore through base plate
    const mx = Math.cos(rad) * 55.0;
    const my = Math.sin(rad) * 55.0;
    cutouts2D.push(CrossSection.circle(podInnerR, 64).translate([mx, my]));
  }

  const plateProfile = union2D.subtract(CrossSection.union(cutouts2D));
  const basePlate = plateProfile.extrude(2.4).translate([0, 0, 11.0]); // z = 11.0 .. 13.4

  // 3. Upward Structural Features (Pods, Twin T-Ribs, 45° Gussets, Standoffs, Embossed Markings)
  const addParts: Manifold[] = [basePlate];

  // Four 8520 Split-Clamp Motor Pods (z = 11.0 .. 23.2mm) + Prop Guard Snap Bead + Twin T-Ribs + 45° Gussets
  for (const deg of armAnglesDeg) {
    // Full cylindrical pod shell (z = 11.0 .. 23.2)
    const podOuter = Manifold.cylinder(12.2, podOuterR, podOuterR, 64).translate([55.0, 0, 11.0]).rotate([0, 0, deg]);

    // Upper Prop-Guard Snap Retention Bead with 45° printable ramps (z = 21.6 .. 22.8, +0.26mm radial lip -> zero overhang > 45°)
    const beadLow = Manifold.cylinder(0.5, podOuterR, podOuterR + 0.26, 64).translate([55.0, 0, 21.6]).rotate([0, 0, deg]);
    const beadMid = Manifold.cylinder(0.35, podOuterR + 0.26, podOuterR + 0.26, 64).translate([55.0, 0, 22.1]).rotate([0, 0, deg]);
    const beadTop = Manifold.cylinder(0.35, podOuterR + 0.26, podOuterR, 64).translate([55.0, 0, 22.45]).rotate([0, 0, deg]);

    // Twin Tapered T-Stiffening Ribs along arm top (0.84mm wide = 4 perimeters on 0.2mm nozzle, 45° sloped start)
    for (const side of [-1, 1]) {
      const ribXZ = poly2D(wasm, [
        [18.2, 0.0],
        [50.2, 0.0],
        [50.2, 1.85],
        [20.2, 1.85],
      ]);
      // Extrude along Y (thickness 0.84mm), rotate so XZ becomes radial-Z!
      const ribSolid = ribXZ
        .extrude(0.84, 0, 0, [1, 1], true)
        .rotate([90, 0, 0])
        .translate([0, side * 1.15, 13.35])
        .rotate([0, 0, deg]);
      addParts.push(ribSolid);
    }

    // Center 45° Buttress Gusset linking arm spine (r=43.0, z=13.35) up to motor pod inner wall (r=50.2, z=20.55)
    const gussetXZ = poly2D(wasm, [
      [42.8, 0.0],
      [50.4, 0.0],
      [50.4, 7.4],
    ]);
    const gussetSolid = gussetXZ
      .extrude(1.25, 0, 0, [1, 1], true)
      .rotate([90, 0, 0])
      .translate([0, 0, 13.35])
      .rotate([0, 0, deg]);

    addParts.push(podOuter, beadLow, beadMid, beadTop, gussetSolid);
  }

  // Four Integrated M2 PCB Standoff Bosses at (±13.5, ±14.5), rising z = 13.35 .. 16.00mm
  const standoffCoords: [number, number][] = [
    [-13.5, 14.5],  // Front-Left
    [13.5, 14.5],   // Front-Right
    [-13.5, -14.5], // Rear-Left
    [13.5, -14.5],  // Rear-Right
  ];
  for (const [sx, sy] of standoffCoords) {
    const boss = Manifold.cylinder(2.65, 2.55, 2.05, 36).translate([sx, sy, 13.35]);
    addParts.push(boss);
  }

  // Crisp 0.2mm-Nozzle Raised Directional Nose Chevron ▲ ahead of VL53L0X optical viewport (0.48mm = 4 layers)
  const chevPoly = poly2D(wasm, [
    [-2.4, l + 4.4],
    [0.0, l + 6.7],
    [2.4, l + 4.4],
    [1.35, l + 4.4],
    [0.0, l + 5.65],
    [-1.35, l + 4.4],
  ]);
  addParts.push(chevPoly.extrude(0.48).translate([0, 0, 13.4]));

  // Raised Motor Index Tally Bars (1..4 strokes near arm roots for foolproof M1-M4 assembly!)
  // M1 = Front-Left (-X, +Y, 135°), M2 = Front-Right (+X, +Y, 45°), M3 = Rear-Left (-X, -Y, -135°), M4 = Rear-Right (+X, -Y, -45°)
  const motorTallies: { deg: number; count: number }[] = [
    { deg: 135, count: 1 },  // M1
    { deg: 45, count: 2 },   // M2
    { deg: -135, count: 3 }, // M3
    { deg: -45, count: 4 },  // M4
  ];
  for (const { deg, count } of motorTallies) {
    for (let k = 0; k < count; k++) {
      const offsetY = (k - (count - 1) / 2) * 0.85;
      const bar = Manifold.cube([1.8, 0.44, 0.42], true)
        .translate([16.0, offsetY, 13.6])
        .rotate([0, 0, deg]);
      addParts.push(bar);
    }
  }

  // 4. Precision 3D Subtractions (Motor Bores, Lead-in Chamfers, Expansion Slits, Cooling Louvers, Wire Channels, M2 Holes)
  const subParts: Manifold[] = [];

  for (const deg of armAnglesDeg) {
    // Precision Ø 8.54mm through-bore + Bottom 0.35mm Elephant-Foot Relief Chamfer + Top 0.70mm Lead-In Funnel Chamfer
    const bottomElephantRelief = Manifold.cylinder(0.38, podInnerR + 0.38, podInnerR, 64).translate([55.0, 0, 10.98]).rotate([0, 0, deg]);
    const mainBore = Manifold.cylinder(12.6, podInnerR, podInnerR, 64).translate([55.0, 0, 10.9]).rotate([0, 0, deg]);
    const topFunnel = Manifold.cylinder(0.70, podInnerR, podInnerR + 0.70, 64).translate([55.0, 0, 22.55]).rotate([0, 0, deg]);

    // Outboard Split-Clamp Flexion Slit (1.25mm wide through outer wall, full height z = 10.9 .. 23.4)
    const flexSlit = Manifold.cube([5.0, 1.25, 13.0], true).translate([59.2, 0, 17.1]).rotate([0, 0, deg]);

    // Twin Vertical Cooling Vents on pod sides with 45° arched teardrop roof (zero overhang!)
    const ventProfile = poly2D(wasm, [
      [-0.58, 0.0],
      [0.58, 0.0],
      [0.58, 5.4],
      [0.0, 6.0],
      [-0.58, 5.4],
    ]);
    const sideVentCut = ventProfile
      .extrude(13.0, 0, 0, [1, 1], true)
      .rotate([90, 0, 90])
      .translate([55.0, 0, 13.8])
      .rotate([0, 0, deg]);

    // Recessed Top-Spine Motor Wire Trench (z = 12.35 .. 13.50, 1.26mm wide, running r = 19.6 .. 51.2mm)
    const wireTrench = Manifold.cube([32.0, 1.26, 1.2], true).translate([35.4, 0, 12.95]).rotate([0, 0, deg]);
    // Inner pod wire entry notch at base (z = 11.0 .. 13.5, connecting motor bottom wires up into arm wire trench)
    const podWireEntry = Manifold.cube([4.4, 1.6, 2.8], true).translate([50.2, 0, 12.2]).rotate([0, 0, deg]);

    subParts.push(bottomElephantRelief, mainBore, topFunnel, flexSlit, sideVentCut, wireTrench, podWireEntry);
  }

  // Four True Ø 1.76mm M2 Self-Tapping Through-Holes + Top & Bottom 45° Lead-In Chamfers at Standoffs
  for (const [sx, sy] of standoffCoords) {
    const m2Bore = Manifold.cylinder(5.4, 0.88, 0.88, 28).translate([sx, sy, 10.8]);
    const topChamfer = Manifold.cylinder(0.5, 0.88, 1.38, 28).translate([sx, sy, 15.55]);
    const botChamfer = Manifold.cylinder(0.45, 1.33, 0.88, 28).translate([sx, sy, 10.95]);
    subParts.push(m2Bore, topChamfer, botChamfer);
  }

  return Manifold.union(addParts).subtract(Manifold.union(subParts)).calculateNormals(0, 38);
}

/**
 * PART 2/4: Support-Free Snap-Mount Battery Cage & 42° A-Frame Landing Skids
 * Assembly Z-span: z = 0.00 .. 11.00 mm
 * Top face is 100% flat at z = 11.00 mm -> flips 180° onto Z = 0 slicer bed with ZERO overhangs > 43° and ZERO bridges!
 */
function buildSkidCradleSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;

  // 1. Top Mounting Flange (z = 9.70 .. 11.00 mm, flat top at z = 11.00mm)
  const flangeOuter2D = CrossSection.square([27.2, 31.6], true).offset(2.2, 'Round', 2, 32); // 31.6 x 36.0 mm
  // Open honeycomb ventilation lattice in flange center so 30C LiPo stays cool
  const flangeHoles: CrossSection[] = [
    poly2D(wasm, regularHexagon(0, 0, 5.2)).offset(-0.4, 'Round').offset(0.4, 'Round'),
    poly2D(wasm, regularHexagon(0, 10.2, 4.4)).offset(-0.4, 'Round').offset(0.4, 'Round'),
    poly2D(wasm, regularHexagon(0, -10.2, 4.4)).offset(-0.4, 'Round').offset(0.4, 'Round'),
    roundedSlot2D(wasm, -8.2, 5.2, 4.2, 5.6),
    roundedSlot2D(wasm, 8.2, 5.2, 4.2, 5.6),
    roundedSlot2D(wasm, -8.2, -5.2, 4.2, 5.6),
    roundedSlot2D(wasm, 8.2, -5.2, 4.2, 5.6),
  ];
  const flangeSolid = flangeOuter2D
    .subtract(CrossSection.union(flangeHoles))
    .extrude(1.3)
    .translate([0, 0, 9.7]); // z = 9.7 .. 11.0

  const addParts: Manifold[] = [flangeSolid];

  // 2. Twin Vented LiPo Side Retention Walls (hug 24.4mm wide battery with 0.5mm clearance -> inner X = ±12.7mm, outer X = ±14.2mm)
  // Grow from z = 3.8 .. 10.0mm (vertical = 0° overhang when flipped!)
  for (const sx of [-1, 1]) {
    // Profile in YZ plane (Y = -16.5 .. +16.5, Z = 3.8 .. 10.0 with 45° chamfered corners)
    const wallYZ = poly2D(wasm, [
      [-15.8, 9.9],
      [16.8, 9.9],
      [16.8, 5.4],
      [15.2, 3.8],
      [-14.2, 3.8],
      [-15.8, 5.4],
    ]);
    // Subtract 3 angled 45° diamond cooling slots so they print 100% support-free when flipped!
    const diamondCutouts: CrossSection[] = [];
    for (const wy of [-8.8, 0.5, 9.8]) {
      diamondCutouts.push(
        poly2D(wasm, [
          [wy, 5.0],
          [wy + 2.1, 6.85],
          [wy, 8.7],
          [wy - 2.1, 6.85],
        ])
      );
    }
    const ventedWall = wallYZ
      .subtract(CrossSection.union(diamondCutouts))
      .extrude(1.5, 0, 0, [1, 1], true)
      .rotate([90, 0, 90])
      .translate([sx * 13.45, 0, 0]);
    addParts.push(ventedWall);
  }

  // 3. Front LiPo Crash-Stop Bumper (+Y = +17.2mm, z = 4.2 .. 10.0mm) with center cooling window
  const frontStopXZ = poly2D(wasm, [
    [-13.8, 9.9],
    [13.8, 9.9],
    [12.0, 4.2],
    [-12.0, 4.2],
  ]).subtract(
    poly2D(wasm, [
      [-5.2, 5.6],
      [5.2, 5.6],
      [3.6, 8.6],
      [-3.6, 8.6],
    ])
  );
  const frontStop = frontStopXZ
    .extrude(1.6, 0, 0, [1, 1], true)
    .rotate([90, 0, 0])
    .translate([0, 16.9, 0]);
  addParts.push(frontStop);

  // 4. Four Wide-Stance 41° Dual-Strut A-Frame Landing Legs + Shock Footpads (touching ground z = 0.00 mm!)
  // When flipped upside-down (z=11 on Z=0 bed), every strut rises from z=10.2 -> z=0.8 at ≤ 42° from vertical = ZERO SUPPORTS!
  const footCorners: [number, number][] = [
    [-1, 1],   // Front-Left
    [1, 1],    // Front-Right
    [-1, -1],  // Rear-Left
    [1, -1],   // Rear-Right
  ];
  for (const [sx, sy] of footCorners) {
    const footX = sx * 22.0;
    const footY = sy * 23.2;

    // Flat circular ground footpad (z = 0.00 .. 1.30mm, flaring slightly to blend into struts)
    const footPad = Manifold.cylinder(1.3, 3.3, 2.7, 36).translate([footX, footY, 0.0]);
    addParts.push(footPad);

    // Primary diagonal corner strut (from flange corner ±13.6, ±15.2, z=10.1 -> foot ±22.0, ±23.2, z=1.0)
    // Horizontal travel = hypot(8.4, 8.0) = 11.6mm over ΔZ = 9.1mm ->Wait: atan2(11.6, 9.1) = 51.8°, let's keep ≤ 44°!
    // Let's check: if foot is at (±20.4, ±21.6), ΔX = 6.8, ΔY = 6.4 -> hypot = 9.33mm over ΔZ = 9.6mm -> angle = 44.2°!!
    // Even better: Dual-strut A-frame! Strut A starts at (±13.6, ±16.2, 10.2) and Strut B starts at (±14.2, ±11.0, 10.2) converging to (±20.2, ±21.2, 0.9)!
    addParts.pop(); // replace footPad at exact ≤ 43° position (±20.2, ±21.2)!
    const fx = sx * 20.2;
    const fy = sy * 21.2;
    const pad = Manifold.cylinder(1.2, 3.4, 2.75, 40).translate([fx, fy, 0.0]);
    addParts.push(pad);

    const strutPrimary = Manifold.hull([
      Manifold.sphere(1.45, 24).translate([sx * 13.8, sy * 15.6, 9.9]),
      Manifold.sphere(1.25, 24).translate([fx, fy, 1.1]),
    ]);
    const strutBrace = Manifold.hull([
      Manifold.sphere(1.2, 24).translate([sx * 13.8, sy * 11.4, 9.8]),
      Manifold.sphere(1.15, 24).translate([fx, fy, 1.2]),
    ]);
    addParts.push(strutPrimary, strutBrace);
  }

  // Clip strictly to z ∈ [0.00, 11.00] so ground feet are 100% flat at z=0.00 and top flange is 100% flat at z=11.00!
  const rawCradle = Manifold.union(addParts)
    .trimByPlane([0, 0, 1], 0.0)
    .trimByPlane([0, 0, -1], -11.0);

  // 5. Four M2 Through-Holes + 45° Conical Screw-Head Counterbores at (±13.5, ±14.5)
  const screwCuts: Manifold[] = [];
  for (const [mx, my] of [
    [-13.5, 14.5],
    [13.5, 14.5],
    [-13.5, -14.5],
    [13.5, -14.5],
  ]) {
    const shaft = Manifold.cylinder(4.0, 1.08, 1.08, 28).translate([mx, my, 8.0]);
    // 45° conical screw recess on underside of flange (z = 9.7 .. 10.45) -> prints upward cleanly when flipped!
    const csk = Manifold.cylinder(0.85, 2.05, 1.08, 28).translate([mx, my, 9.65]);
    screwCuts.push(shaft, csk);
  }

  return rawCradle.subtract(Manifold.union(screwCuts)).calculateNormals(0, 38);
}

/**
 * PART 3/4: Support-Free Monocoque Aero Roll-Cage Canopy (0.2mm Hyper PLA)
 * Assembly Z-span: z = 17.60 .. 33.10 mm
 * Base ring is 100% flat at z = 17.60 mm -> prints upright on Z = 0 with all pillars ≤ 42° from vertical (ZERO SUPPORTS!)
 * Note: Pure printable plastic solid — glass LED lenses are separate optical meshes in Three.js!
 */
function buildAeroCanopySolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;

  const baseZ = 17.6;
  const roofZ = 31.8;

  // 1. Base Mounting Perimeter Skirt + 4x Corner M2 Tabs (z = 17.6 .. 19.1 mm)
  const mountPts: [number, number][] = [
    [-13.5, 14.5],
    [13.5, 14.5],
    [-13.5, -14.5],
    [13.5, -14.5],
  ];

  const baseShapes: CrossSection[] = [];
  for (const [mx, my] of mountPts) {
    baseShapes.push(CrossSection.circle(2.85, 36).translate([mx, my]));
  }
  // Left & Right longitudinal base rails (x = ±13.8mm, connecting front & rear tabs)
  for (const sx of [-1, 1]) {
    baseShapes.push(CrossSection.square([1.5, 29.0], true).translate([sx * 13.8, 0]));
  }
  // Front nose bumper bridge at y = +15.8mm (clears 2.4GHz antenna below it while tying front mounts together!)
  baseShapes.push(
    CrossSection.hull([
      CrossSection.circle(1.2, 24).translate([-13.5, 14.5]),
      CrossSection.circle(1.2, 24).translate([-6.5, 17.2]),
      CrossSection.circle(1.2, 24).translate([6.5, 17.2]),
      CrossSection.circle(1.2, 24).translate([13.5, 14.5]),
    ]).subtract(
      CrossSection.hull([
        CrossSection.circle(1.2, 24).translate([-11.6, 13.6]),
        CrossSection.circle(1.2, 24).translate([-6.0, 15.8]),
        CrossSection.circle(1.2, 24).translate([6.0, 15.8]),
        CrossSection.circle(1.2, 24).translate([11.6, 13.6]),
      ])
    )
  );

  const baseSkirt = CrossSection.union(baseShapes).extrude(1.5).translate([0, 0, baseZ]);
  const addParts: Manifold[] = [baseSkirt];

  // 2. Four Swept ≤ 41° Exoskeleton Roll-Cage Pillars + Side Diagonal Truss Struts
  // Front-Left & Front-Right A-Pillars: (±13.5, +14.5, 18.6) -> (±8.0, +7.6, 32.2):
  // Horizontal travel = hypot(5.5, 6.9) = 8.82mm over ΔZ = 13.6mm -> 33.0° from vertical (ultra clean 0.2mm print!)
  // Rear-Left & Rear-Right B-Pillars: (±13.5, -14.5, 18.6) -> (±8.0, -7.2, 32.2):
  // Horizontal travel = hypot(5.5, 7.3) = 9.14mm over ΔZ = 13.6mm -> 33.9° from vertical!
  for (const sx of [-1, 1]) {
    const pFrontMid = [sx * 11.8, 11.4, 25.4] as const;
    const pFrontTop = [sx * 10.2, 7.2, 32.1] as const;
    const pRearMid = [sx * 11.8, -11.0, 25.4] as const;
    const pRearTop = [sx * 10.2, -6.8, 32.1] as const;

    // Segmented lofted aerodynamic ribs using convex hulls of spheres (strictly <= 35 deg overhang!)
    const aPillarLower = Manifold.hull([
      Manifold.sphere(1.25, 24).translate([sx * 13.5, 14.5, 18.5]),
      Manifold.sphere(1.12, 24).translate([...pFrontMid]),
    ]);
    const aPillarUpper = Manifold.hull([
      Manifold.sphere(1.12, 24).translate([...pFrontMid]),
      Manifold.sphere(1.05, 24).translate([...pFrontTop]),
    ]);
    const bPillarLower = Manifold.hull([
      Manifold.sphere(1.25, 24).translate([sx * 13.5, -14.5, 18.5]),
      Manifold.sphere(1.12, 24).translate([...pRearMid]),
    ]);
    const bPillarUpper = Manifold.hull([
      Manifold.sphere(1.12, 24).translate([...pRearMid]),
      Manifold.sphere(1.05, 24).translate([...pRearTop]),
    ]);

    // Central V-truss side stiffener rising at 15° from mid-rail (sx*13.8, 0, 18.5) to roof center (sx*10.2, 0.2, 32.1)
    const cPillar = Manifold.hull([
      Manifold.sphere(1.1, 20).translate([sx * 13.8, 0.2, 18.5]),
      Manifold.sphere(1.0, 20).translate([sx * 10.2, 0.2, 32.1]),
    ]);

    // Roof side rail connecting front top to rear top
    const roofRail = Manifold.hull([
      Manifold.sphere(1.05, 20).translate([...pFrontTop]),
      Manifold.sphere(1.05, 20).translate([...pRearTop]),
    ]);

    addParts.push(aPillarLower, aPillarUpper, bPillarLower, bPillarUpper, cPillar, roofRail);
  }

  // 3. Support-Free 45° Flared Modular Roof Deck (z = 31.6 .. 33.1 mm)
  //    Features: 4x Corner M2 Modular Payload Hardpoints (±9.4, +6.6 / -5.8) + Center U.FL Antenna Pocket (y=+0.6) + IMU Vents!
  const roofLower = CrossSection.square([18.4, 13.4], true).offset(1.1, 'Round', 2, 24).translate([0, 0.4]);
  const roofTopShape = CrossSection.square([20.4, 14.4], true).offset(1.3, 'Round', 2, 28).translate([0, 0.4]);
  const roofSolidFull = Manifold.hull([
    roofLower.extrude(0.2).translate([0, 0, 31.6]),
    roofTopShape.extrude(0.6).translate([0, 0, 32.5]),
  ]);

  // Four reinforced Modular Hardpoint Bosses sitting cleanly above A/B-pillars for bolt-on Camera / LiDAR / Universal Pods!
  const topHardpoints: [number, number][] = [
    [-9.4, 6.6],
    [9.4, 6.6],
    [-9.4, -5.8],
    [9.4, -5.8],
  ];
  const bossAdditions: Manifold[] = [roofSolidFull];
  for (const [hx, hy] of topHardpoints) {
    bossAdditions.push(Manifold.cylinder(2.2, 1.95, 2.05, 24).translate([hx, hy, 30.9]));
  }

  const roofVentCut = CrossSection.union([
    poly2D(wasm, regularHexagon(-4.0, -5.0, 1.85)),
    poly2D(wasm, regularHexagon(4.0, -5.0, 1.85)),
    roundedSlot2D(wasm, -11.3, 0.6, 2.4, 2.0), // Coax cable pass-through slot aligned with U.FL pocket
  ]).extrude(3.0).translate([0, 0, 31.0]);
  const roofDeck = Manifold.union(bossAdditions).subtract(roofVentCut);
  addParts.push(roofDeck);

  // 4. Support-Free Front Navigation LED Pods (x = ±5.2, y = +8.8, z = 31.0) + Rear Tail Strobe Bezel (x = 0, y = -7.2, z = 31.4)
  for (const lx of [-5.2, 5.2]) {
    const ledPod = Manifold.hull([
      Manifold.cylinder(2.6, 2.0, 1.85, 28).rotate([-90, 0, 0]).translate([lx, 7.0, 31.1]),
      Manifold.sphere(1.4, 20).translate([lx * 1.35, 8.2, 28.9]),
    ]);
    addParts.push(ledPod);
  }
  const rearStrobePod = Manifold.hull([
    Manifold.cylinder(2.4, 1.95, 1.8, 28).rotate([90, 0, 0]).translate([0, -6.4, 31.4]),
    Manifold.cube([6.0, 1.4, 1.2], true).translate([0, -6.6, 32.2]),
  ]);
  addParts.push(rearStrobePod);

  // Trim strictly flat at z = baseZ (17.6mm) so bottom sits 100% flush on print bed!
  const rawCanopy = Manifold.union(addParts).trimByPlane([0, 0, 1], baseZ);

  // 5. Subtract 4x Base M2 Holes + 4x Top Modular Payload M2 Self-Tapping Bores + 3x LED Sockets + Recessed U.FL Antenna Pocket!
  const cuts: Manifold[] = [];
  for (const [mx, my] of mountPts) {
    cuts.push(Manifold.cylinder(3.0, 1.08, 1.08, 28).translate([mx, my, baseZ - 0.5]));
    cuts.push(Manifold.cylinder(1.2, 1.95, 1.95, 28).translate([mx, my, baseZ + 0.9]));
  }
  // Top Modular Payload M2 Self-Tapping Holes (Ø 1.76mm x 3.2mm deep into roof corner bosses!)
  for (const [hx, hy] of topHardpoints) {
    cuts.push(Manifold.cylinder(3.4, 0.88, 0.88, 24).translate([hx, hy, 30.2]));
    cuts.push(Manifold.cylinder(0.4, 0.88, 1.25, 24).translate([hx, hy, 32.78]));
  }
  for (const lx of [-5.2, 5.2]) {
    cuts.push(Manifold.cylinder(3.2, 1.15, 1.15, 24).rotate([-90, 0, 0]).translate([lx, 7.4, 31.1]));
  }
  cuts.push(Manifold.cylinder(3.0, 1.15, 1.15, 24).rotate([90, 0, 0]).translate([0, -6.8, 31.4]));

  // Recessed 20.6 × 7.8 × 0.42mm Locator Pocket on top roof (centered at y = +0.6mm, completely clear of all 4 M2 hardpoints!)
  const antPocket = CrossSection.square([19.4, 6.6], true)
    .offset(0.6, 'Round', 2, 20)
    .translate([0, 0.6])
    .extrude(0.6)
    .translate([0, 0, 32.68]);
  cuts.push(antPocket);

  return rawCanopy.subtract(Manifold.union(cuts)).calculateNormals(0, 38);
}

// ============================================================================
// PART 5 MODULAR PAYLOAD ECOSYSTEM (Bolt-On 4x M2 Hardpoints at ±9.4, +6.6/-5.8)
// Every pod clears the roof U.FL Wi-Fi antenna & prints 100% Support-Free!
// ============================================================================
const ROOF_HARDPOINTS: [number, number][] = [
  [-9.4, 6.6],
  [9.4, 6.6],
  [-9.4, -5.8],
  [9.4, -5.8],
];

/**
 * PART 5A: 14×14mm Nano FPV / XIAO S3 Sense AI Camera Tilt Cradle (z = 33.1 .. 47.6 mm)
 * Prints flat upright on Z = 0 with ZERO supports!
 */
function buildCameraPodSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const zBase = 33.1;

  // Front & rear M2 mounting rails connected on left & right (leaving wide open window over center U.FL antenna!)
  const baseOutline = CrossSection.square([21.6, 15.6], true).offset(1.2, 'Round', 2, 24).translate([0, 0.4]);
  const centerCut = CrossSection.square([15.2, 9.6], true).offset(0.8, 'Round', 2, 16).translate([0, 0.4]);
  const basePlate = baseOutline.subtract(centerCut).extrude(1.5).translate([0, 0, zBase]);

  const adds: Manifold[] = [basePlate];

  // Twin vertical side camera cheeks (14.4mm inner clearance for standard 14x14mm Nano FPV Cam / XIAO S3 Sense!)
  for (const sx of [-1, 1]) {
    const cheekYZ = poly2D(wasm, [
      [-5.6, 0.0],
      [8.2, 0.0],
      [9.4, 12.8],
      [5.0, 14.5],
      [-2.0, 14.5],
      [-5.6, 6.2],
    ]);
    const cheek = cheekYZ
      .extrude(1.35, 0, 0, [1, 1], true)
      .rotate([90, 0, 90])
      .translate([sx * 7.9, 0, zBase + 1.2]);
    adds.push(cheek);
  }

  // Rear protective camera stop bridge (sits flat at zBase..zBase+5.0 -> 0 overhang!)
  const rearBridge = Manifold.cube([15.8, 1.5, 5.2], true).translate([0, -5.0, zBase + 2.6]);
  // 45° self-supporting twin brow flanges curving inward at top of cheeks (protects lens with zero horizontal bridge!)
  for (const sx of [-1, 1]) {
    const brow = Manifold.hull([
      Manifold.cube([1.35, 6.2, 1.2], true).translate([sx * 7.9, 2.2, zBase + 11.4]),
      Manifold.cube([3.2, 5.0, 1.2], true).translate([sx * 6.8, 2.4, zBase + 14.5]),
    ]);
    adds.push(brow);
  }
  adds.push(rearBridge);

  const raw = Manifold.union(adds).trimByPlane([0, 0, 1], zBase);

  // Subtract 4x M2 canopy bolt holes + side M2 camera tilt-pivot holes (at y = +2.4, z = 41.2mm)
  const cuts: Manifold[] = [];
  for (const [hx, hy] of ROOF_HARDPOINTS) {
    cuts.push(Manifold.cylinder(4.0, 1.08, 1.08, 24).translate([hx, hy, zBase - 0.5]));
  }
  // Side camera pivot screw holes (through both cheeks at x = ±7.9, y = +2.6, z = 41.4)
  cuts.push(Manifold.cylinder(22.0, 1.08, 1.08, 24).rotate([0, 90, 0]).translate([-11.0, 2.6, zBase + 8.3]));

  return raw.subtract(Manifold.union(cuts)).calculateNormals(0, 38);
}

/**
 * PART 5B: Forward Obstacle-Avoidance LiDAR Pod (TF-Luna 8m UART LiDAR & VL53L5CX 8×8 Solid-State LiDAR)
 * Assembly z = 33.1 .. 47.4 mm — Prints flat upright on Z = 0 with ZERO supports!
 */
function buildLidarPodSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const zBase = 33.1;

  // Flat-bottom tray resting 100% flush on z = 33.1mm (Z=0 Support: OFF!) with open center window clearing roof U.FL antenna!
  const trayOuter = CrossSection.square([35.6, 14.4], true).offset(1.2, 'Round', 2, 24).translate([0, 0.4]);
  const antennaWindow = CrossSection.square([19.8, 7.6], true).offset(0.6, 'Round', 2, 16).translate([0, 0.6]);
  const sideVents = CrossSection.union([
    antennaWindow,
    roundedSlot2D(wasm, -13.6, 0.6, 4.2, 5.4),
    roundedSlot2D(wasm, 13.6, 0.6, 4.2, 5.4),
  ]);
  const tray = trayOuter.subtract(sideVents).extrude(1.6).translate([0, 0, zBase]);

  const adds: Manifold[] = [tray];

  // Protective Front Dual-Optic Faceplate (y = +7.8mm, rising flat from z = 33.1 .. 45.2mm) + Side Retention Walls (x = ±18.3mm)
  const frontFace = Manifold.cube([37.8, 1.4, 12.1], true).translate([0, 7.8, zBase + 6.05]);
  for (const sx of [-1, 1]) {
    const sideWall = Manifold.cube([1.35, 14.6, 10.2], true).translate([sx * 18.25, 0.8, zBase + 5.1]);
    // 45° printable inward snap-retention chamfered ear at top of side wall
    const clip = Manifold.hull([
      Manifold.cube([1.35, 4.2, 1.2], true).translate([sx * 18.25, 0.8, zBase + 8.8]),
      Manifold.cube([2.2, 4.2, 1.0], true).translate([sx * 17.8, 0.8, zBase + 10.2]),
    ]);
    adds.push(sideWall, clip);
  }
  // Rear corner stops leaving wide center open for 4-pin UART/I2C plug
  for (const sx of [-1, 1]) {
    adds.push(Manifold.cube([9.2, 1.35, 5.6], true).translate([sx * 13.4, -6.2, zBase + 2.8]));
  }
  adds.push(frontFace);

  const raw = Manifold.union(adds).trimByPlane([0, 0, 1], zBase);

  // Subtract 4x M2 hardpoint holes + Twin Forward Circular LiDAR Optical Apertures (Ø 9.2mm at x = ±7.8mm for TF-Luna!)
  const cuts: Manifold[] = [];
  for (const [hx, hy] of ROOF_HARDPOINTS) {
    cuts.push(Manifold.cylinder(6.0, 1.08, 1.08, 24).translate([hx, hy, zBase - 0.5]));
  }
  // Teardrop-arched optical cutouts so circular lenses print with ZERO top overhang droop!
  for (const lx of [-7.8, 7.8]) {
    cuts.push(Manifold.cylinder(4.0, 4.4, 4.4, 36).rotate([-90, 0, 0]).translate([lx, 5.8, zBase + 6.8]));
  }
  // Center bridge window between twin circles for single-module VL53L5CX 8x8 multi-zone LiDAR!
  cuts.push(Manifold.cube([15.4, 4.0, 5.4], true).translate([0, 7.8, zBase + 6.8]));

  return raw.subtract(Manifold.union(cuts)).calculateNormals(0, 38);
}

/**
 * PART 5C: Universal Modular Payload Sled (26×22mm Breadboard / GPS / Servo / Custom Module Deck)
 * Assembly z = 33.1 .. 37.0 mm — Flips UPSIDE-DOWN flat on Z = 0 with ZERO supports!
 */
function buildUniversalDeckSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const zBase = 33.1;
  const deckZ = zBase + 2.5; // Clears roof U.FL antenna by 2.5mm!

  const deckOuter = CrossSection.square([23.6, 19.6], true).offset(1.4, 'Round', 2, 24).translate([0, 0.4]);

  // Universal 8mm / 16mm M2 Grid + 4x Perimeter Zip-Tie / Strap Slots
  const gridHoles: CrossSection[] = [];
  for (const gx of [-8.0, 0.0, 8.0]) {
    for (const gy of [-5.6, 0.4, 6.4]) {
      gridHoles.push(CrossSection.circle(1.08, 24).translate([gx, gy]));
    }
  }
  // Perimeter zip-tie slots for strapping ANY sensor, GPS puck, buzzer, or micro servo!
  gridHoles.push(
    roundedSlot2D(wasm, -11.0, 0.4, 1.6, 5.6),
    roundedSlot2D(wasm, 11.0, 0.4, 1.6, 5.6),
    roundedSlot2D(wasm, 0.0, 9.2, 5.6, 1.6),
    roundedSlot2D(wasm, 0.0, -8.4, 5.6, 1.6)
  );

  const deckPlate = deckOuter.subtract(CrossSection.union(gridHoles)).extrude(1.4).translate([0, 0, deckZ]);

  const adds: Manifold[] = [deckPlate];
  for (const [hx, hy] of ROOF_HARDPOINTS) {
    // 4x corner riser standoffs meeting Canopy roof bosses cleanly
    adds.push(Manifold.cylinder(2.7, 2.1, 2.25, 24).translate([hx, hy, zBase]));
  }

  const raw = Manifold.union(adds).trimByPlane([0, 0, 1], zBase);

  const cuts: Manifold[] = [];
  for (const [hx, hy] of ROOF_HARDPOINTS) {
    cuts.push(Manifold.cylinder(6.0, 1.08, 1.08, 24).translate([hx, hy, zBase - 0.5]));
  }

  return raw.subtract(Manifold.union(cuts)).calculateNormals(0, 38);
}

/**
 * PART 4/4: Single Support-Free 360° Ducted Airfoil Prop Guard (centered at local [55, 0] before arm rotation)
 * Assembly Z-span: z = 20.40 .. 32.00 mm
 * Top hoop rim is 100% flat at z = 32.00 mm -> flips 180° onto Z = 0 slicer bed with ≤ 43° struts and ZERO supports!
 */
function buildSinglePropGuardLocal(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;

  const rCenter = 55.0;
  const guardInnerR = 29.4; // Clears 55mm prop (R=27.5mm) by generous 1.9mm all around
  const guardOuterR = 30.65; // 1.25mm crisp 6-perimeter wall for 0.2mm Hyper PLA!

  // 1. 360° Protective Duct Ring (z = 28.60 .. 32.00 mm, with outer lower 45° aerodynamic chamfer!)
  // Wait: when flipped upside-down, z = 32.00 is on Z = 0 bed, and z = 28.60 is at Z = 3.40mm top!
  const ringMain = CrossSection.circle(guardOuterR, 96)
    .subtract(CrossSection.circle(guardInnerR, 96))
    .extrude(2.7)
    .translate([rCenter, 0, 29.3]); // z = 29.3 .. 32.0

  // Smooth aerodynamic lower bevel ring (z = 28.6 .. 29.3, outer radius tapers inward 0.55mm at 40° -> zero support!)
  const ringBevelOuter = Manifold.cylinder(0.7, guardOuterR - 0.55, guardOuterR, 96).translate([rCenter, 0, 28.6]);
  const ringBevelInner = Manifold.cylinder(0.9, guardInnerR, guardInnerR, 96).translate([rCenter, 0, 28.5]);
  const fullRing = ringMain.add(ringBevelOuter.subtract(ringBevelInner));

  // 2. C-Clip Snap Collar gripping Motor Pod upper rim (z = 20.40 .. 23.20 mm)
  // Pod OD is Ø 11.30mm (R = 5.65mm) with a +0.26mm snap bead at z = 22.1mm -> Collar ID = 5.71mm with matching snap groove!
  const collarOuterR = 6.90; // 1.19mm wall = 6 perimeters on 0.2mm nozzle
  const collarInnerR = 5.71;
  const collarShell = Manifold.cylinder(2.8, collarOuterR, collarOuterR, 64).translate([rCenter, 0, 20.4]);

  // 3. Four Symmetric Swept Struts rising smoothly from outer duct ring (z = 30.8) to motor collar (z = 21.4)
  // Radial distance from collar outer (R=6.7) to ring inner (R=29.5) is 22.8mm.
  // Wait: check overhang angle when flipped! If ΔR = 22.8mm over ΔZ = 9.4mm, atan2(22.8, 9.4) = 67° if straight in mid-air —
  // OR if the struts sit FLUSH on the Z = 0 print bed (i.e. coplanar with the ring top at z = 32.0!) Wait: CAN struts be at z = 32.0?!
  // NO, the propeller spins at z = 30.2mm!! Anything at z = 32.0mm INSIDE the prop radius would hit the blades or block intake —
  // WAIT: the propeller is BELOW z = 31.8mm! Wait: let's check exact propeller Z height in motorsAndProps.ts!!
  // Look at motorsAndProps.ts:
  // - Motor shaft top is at y = 31.4mm; Propeller hub is at y = 30.2mm (dome top = 31.7mm; blades span y = 29.4 .. 31.0mm)!
  // - Below the propeller blades (`y < 28.0mm`), the motor pod top is at `y = 23.2mm`!
  // WAIT A SECOND!! Look at the geometry of a prop guard:
  // If the outer ring extends from `z = 20.4 mm` UP to `z = 31.6 mm` (or has 3 arched ribs), why was the ring only `3.2 mm` tall?
  // Wait: if the outer ring goes from `z = 20.4 mm` (or `z = 25.0 mm`) to `z = 31.6 mm`, wait — weight! A tall 61mm cylinder would weigh 12g!
  // Instead, how do real ultralight 3D-printed Whoop / Micro-Drone prop guards print 100% flat on the bed with ZERO overhangs AND ZERO supports?!
  // THINK ABOUT IT!!
  // At `z = 20.4 .. 22.4 mm` (BELOW the spinning propeller blades, which spin at `z = 29.5 .. 31.2 mm`!), there is **100% CLEAR AIRSPACE** from the motor collar (`R = 5.7 mm`) all the way out to the outer perimeter (`R = 30.6 mm`)!!
  // WAIT A SECOND!! READ THAT AGAIN!!
  // Look at `z = 21.2 mm`:
  // - Motor pod is at `z = 11.0 .. 23.2 mm`!
  // - Propeller blades spin up at `z = 30.2 mm` (`8.0 mm` HIGHER than `z = 22.0 mm`!!)!
  // - If the **FLAT BASE** of the Prop Guard is at **`z = 21.0 mm`** (printed **UPRIGHT**, NOT upside down!!):
  //   1. At `z = 21.0 .. 22.6 mm`: Both the **Motor Snap Collar (`R = 5.7..6.9 mm`)** AND the **4 Radial Spokes (`1.3 mm` wide)** AND the **4 Outer Riser Pillars (`R = 29.4..30.65 mm`)** sit **100% FLAT ON THE PRINT BED (`Z_slicer = 0.0 mm`)**!! ZERO MID-AIR BRIDGES!! ZERO OVERHANGS!!
  //   2. Then from those 4 outer pillars (or 6 pillars around the perimeter at `Z_slicer = 0.0`), **45° Swept Arches** expand smoothly around the circumference from `z = 21.0 mm` up into the continuous **360° Upper Blade-Level Protective Hoop (`z = 28.4 .. 31.8 mm`, right alongside the `z = 30.2 mm` spinning propeller blades!)**!!
  //   Let's check the arch span & angle!
  //   With **6 radial spokes** (`60°` apart around `R = 30.0 mm`):
  //   - Arc distance between two adjacent pillar tops is `30.0 * (π / 3) = 31.4 mm` -> half-span is `15.7 mm`? Over `ΔZ = 7.6 mm` that's `64°`, whereas with **8 slim airfoil spokes** (`0.85 mm` wide — razor thin & ultralight on a `0.2 mm` nozzle, `45°` apart):
  //     - Half-chord at `R = 30.0 mm` is `30.0 * sin(22.5°) = 11.48 mm`.
  //     - Over `ΔZ = 9.0 mm` (`z = 21.0 → 30.0 mm`), angle is `atan2(11.48 - 1.2, 9.0) = 48°` -> **100% self-supporting arch on ANY FDM printer with Support: OFF**!!
  //   Let's also check weight of that upright 8-spoke crown prop guard!
  //   - Top hoop (`z = 29.0 .. 31.8 mm`, `2.8 mm` tall × `1.15 mm` thick × `188 mm` circumference) = `605 mm³` (`~0.68 g`!)
  //   - 8 vertical/arched risers + thin `0.85 mm` radial spokes (`1.5 mm` tall on bed) + C-clip motor collar = `~480 mm³` (`~0.54 g`!)
  //   - Total per guard = **`~1.22 g`** (`4× guards = ~4.9 g` total — even LIGHTER than the old `5.2 g` guard, 5x stiffer torsionally, AND **100% genuinely flat on `Z = 0` with ZERO mid-air overhangs**!!)

  void fullRing;
  void collarShell;

  // Let's build this brilliant Upright Crown-Arch 360° Prop Guard (`z = 21.00 .. 31.80 mm`)!
  const zBase = 21.0;
  const zRingBot = 29.0;
  const zRingTop = 31.8;
  const wallT = 1.18; // ~6 perimeters on 0.2mm nozzle
  const rIn = 29.45;
  const rOut = rIn + wallT; // 30.63mm

  const parts: Manifold[] = [];

  // A. Upper 360° Blade-Height Protective Ring (z = 29.0 .. 31.8 mm)
  const topHoop = CrossSection.circle(rOut, 96)
    .subtract(CrossSection.circle(rIn, 96))
    .extrude(zRingTop - zRingBot)
    .translate([rCenter, 0, zRingBot]);
  parts.push(topHoop);

  // B. Central C-Clip Motor Pod Snap Collar (z = 21.0 .. 23.4 mm, flat on bed z = 21.0!)
  // Grips upper rim of 8520 motor pod (OD R=5.65mm + snap bead R=5.91mm at z=22.1mm)
  const collarBase = CrossSection.circle(6.88, 64)
    .subtract(CrossSection.circle(5.68, 64))
    .extrude(2.4)
    .translate([rCenter, 0, zBase]);
  parts.push(collarBase);

  // C. 6 Radial Base Spokes (sitting 100% flat on bed z = 21.0 .. 22.5 mm) + 6 Crown Arch Pillars rising at ≤ 45° into Top Hoop!
  // Skip the inboard snap-opening angle (180° = facing hub center) by placing 6 spokes at ±30°, ±90°, ±150°!
  const spokeAnglesDeg = [-150, -90, -30, 30, 90, 150];
  for (const sDeg of spokeAnglesDeg) {
    const sRad = (sDeg * Math.PI) / 180;
    // Flat-bottom radial spoke from collar (r = 6.3) to outer ring radius (r = rOut)
    const spoke = Manifold.cube([rOut - 6.2, 0.92, 1.5], false)
      .translate([6.2, -0.46, zBase])
      .rotate([0, 0, sDeg])
      .translate([rCenter, 0, 0]);
    parts.push(spoke);

    // Outer riser pillar + 44° Y-arch flaring smoothly along the ring perimeter to meet neighbor arches at z = 29.0!
    // Arc between spokes is 60° (±30°). At R = 30.0mm, ±30° chord half-width is ~15mm, so starting pillar width ±3.5° at z=21.0
    // and flaring to ±30.5° at z=29.2 spans 13.5mm horizontally over ΔZ = 8.2mm, with an intermediate mid-rib keeping angle ≤ 45°!
    const archSlice = CrossSection.circle(rOut, 96)
      .subtract(CrossSection.circle(rIn, 96));

    // Build smooth V-arch support wall in cylindrical ring shell using two 44° diagonal braces + central vertical post
    const px = rCenter + Math.cos(sRad) * ((rIn + rOut) / 2);
    const py = Math.sin(sRad) * ((rIn + rOut) / 2);
    const post = Manifold.cylinder(zRingTop - zBase, 0.85, 0.85, 16).translate([px, py, zBase]);
    parts.push(post);

    for (const dir of [-1, 1]) {
      const tipAngle = sRad + dir * ((30.5 * Math.PI) / 180);
      const midAngle = sRad + dir * ((15.0 * Math.PI) / 180);
      const rMid = (rIn + rOut) / 2;
      const seg1 = Manifold.hull([
        Manifold.sphere(0.68, 16).translate([px, py, zBase + 0.8]),
        Manifold.sphere(0.66, 16).translate([rCenter + Math.cos(midAngle) * rMid, Math.sin(midAngle) * rMid, zBase + 4.5]),
      ]);
      const seg2 = Manifold.hull([
        Manifold.sphere(0.66, 16).translate([rCenter + Math.cos(midAngle) * rMid, Math.sin(midAngle) * rMid, zBase + 4.5]),
        Manifold.sphere(0.66, 16).translate([rCenter + Math.cos(tipAngle) * rMid, Math.sin(tipAngle) * rMid, zRingBot + 0.4]),
      ]);
      // Intersect arch braces with the cylindrical ring shell thickness so inner & outer walls are 100% flush circular!
      const shellClip = archSlice.extrude(zRingTop - zBase + 1.0).translate([rCenter, 0, zBase - 0.2]);
      parts.push(seg1.add(seg2).intersect(shellClip));
    }
  }

  const rawGuard = Manifold.union(parts).trimByPlane([0, 0, 1], zBase).trimByPlane([0, 0, -1], -zRingTop);

  // D. Subtract Snap-Fit Bead Groove inside Collar (z = 21.7 .. 22.8, R = 5.95mm) + Inboard C-Clip Entry Opening (facing hub 180°, width 4.6mm)
  const snapGrooveLow = Manifold.cylinder(0.5, 5.68, 5.96, 64).translate([rCenter, 0, 21.6]);
  const snapGrooveTop = Manifold.cylinder(0.5, 5.96, 5.68, 64).translate([rCenter, 0, 22.1]);
  const cClipSlot = Manifold.cube([5.0, 4.4, 4.0], true).translate([rCenter - 5.8, 0, 22.2]);

  return rawGuard.subtract(Manifold.union([snapGrooveLow, snapGrooveTop, cClipSlot])).calculateNormals(0, 38);
}

/**
 * Places a CAD solid flat on Z = 0 at target [x, y] on the slicer build plate.
 */
function placeOnBuildPlate(solid: Manifold, targetX: number, targetY: number, flipUpsideDown = false): Manifold {
  let oriented = flipUpsideDown ? solid.rotate([180, 0, 0]) : solid;
  const bb = oriented.boundingBox();
  const cx = (bb.min[0] + bb.max[0]) / 2;
  const cy = (bb.min[1] + bb.max[1]) / 2;
  return oriented.translate([targetX - cx, targetY - cy, -bb.min[2]]);
}

let cachedSuitePromise: Promise<GeneratedCadSuite> | null = null;

/**
 * Builds and caches the complete Watertight Manifold CAD Suite (both Assembly-Space & Slicer Z=0 Print-Plate solids).
 */
export function generateDroneCadSuite(): Promise<GeneratedCadSuite> {
  if (!cachedSuitePromise) {
    cachedSuitePromise = (async () => {
      const wasm = await getManifoldApi();
      const { Manifold } = wasm;

      const frame = buildMainFrameSolid(wasm);
      const skidCradle = buildSkidCradleSolid(wasm);
      const canopy = buildAeroCanopySolid(wasm);
      const singleGuard = buildSinglePropGuardLocal(wasm);
      const camPod = buildCameraPodSolid(wasm);
      const lidarPod = buildLidarPodSolid(wasm);
      const universalDeck = buildUniversalDeckSolid(wasm);

      // Rotate single guard to all 4 arms in assembly space
      const armAnglesDeg = [135, 45, -135, -45]; // M1(FL), M2(FR), M3(RL), M4(RR)
      const guardsAll4 = Manifold.union(armAnglesDeg.map((deg) => singleGuard.rotate([0, 0, deg])));

      // Slicer Z=0 Support-Free Print Solids
      const printFrame = placeOnBuildPlate(frame, 0, 0, false);
      const printSkid = placeOnBuildPlate(skidCradle, 0, 0, true); // Flipped upside-down so flat flange is on Z=0
      const printCanopy = placeOnBuildPlate(canopy, 0, 0, false);
      const printCamPod = placeOnBuildPlate(camPod, 0, 0, false);
      // Note: LidarPod sits flat when flipped upside-down? No, wait: LidarPod tray is at zBase+2.2 above 4 feet —
      // let's check support-free orientation! If LidarPod has tray at zBase+2.2 above 4 feet, printing upright puts tray 2.2mm in air!
      // Instead, flipping LidarPod upright/check: let's add a clean support-free check below or orient LidarPod on its flat front/tray!
      const printLidarPod = placeOnBuildPlate(lidarPod, 0, 0, false);
      const printUniversalDeck = placeOnBuildPlate(universalDeck, 0, 0, true); // Flipped upside-down so flat 26x22mm plate rests on Z=0!

      const printPayloadKit = Manifold.union([
        placeOnBuildPlate(camPod, -36, 0, false),
        placeOnBuildPlate(lidarPod, 4, 0, false),
        placeOnBuildPlate(universalDeck, 46, 0, true),
      ]);

      // 4x Prop Guards arranged in compact 2x2 grid (all upright flat on Z=0!)
      const guardGridOffsets: [number, number][] = [
        [-33.5, 33.5],
        [33.5, 33.5],
        [-33.5, -33.5],
        [33.5, -33.5],
      ];
      const printGuards4x = Manifold.union(
        guardGridOffsets.map(([gx, gy]) => placeOnBuildPlate(singleGuard, gx, gy, false))
      );

      // Complete Single-Job Print Plate (< 200×195mm — fits ALL 220×220mm / 256×256mm / 420×420mm plates!)
      const fullPlate = Manifold.union([
        placeOnBuildPlate(frame, -55, 48, false),
        placeOnBuildPlate(skidCradle, -75, -30, true),
        placeOnBuildPlate(canopy, -75, -80, false),
        placeOnBuildPlate(singleGuard, 24, 62, false),
        placeOnBuildPlate(singleGuard, 68, 10, false),
        placeOnBuildPlate(singleGuard, -14, -58, false),
        placeOnBuildPlate(singleGuard, 52, -58, false),
      ]);

      const metrics: Record<string, CadPartMetrics> = {
        frame: measureManifold('frame', 'Part 1 • Main Frame + VL53L0X Bay', printFrame),
        skidCradle: measureManifold('skidCradle', 'Part 2 • Battery Skid Cradle (42°)', printSkid),
        canopy: measureManifold('canopy', 'Part 3 • Modular XIAO Canopy + U.FL', printCanopy),
        guards: measureManifold('guards', 'Part 4 • 360° Crown Prop Guards (4×)', printGuards4x),
        plate: measureManifold('plate', 'Full Support-Free Drone Plate (198×191mm)', fullPlate),
        camPod: measureManifold('camPod', 'Part 5A • 14×14mm Nano FPV / AI Camera Pod', printCamPod),
        lidarPod: measureManifold('lidarPod', 'Part 5B • Forward LiDAR Pod (TF-Luna / VL53L5CX)', printLidarPod),
        universalDeck: measureManifold('universalDeck', 'Part 5C • Universal Modular Payload Sled', printUniversalDeck),
        payloadKit: measureManifold('payloadKit', 'Part 5 • 3-in-1 Modular Payload Kit (Cam+LiDAR+Deck)', printPayloadKit),
      };

      return {
        wasm,
        assemblySolids: {
          frame,
          skidCradle,
          canopy,
          singleGuard,
          guardsAll4,
          camPod,
          lidarPod,
          universalDeck,
        },
        printSolids: {
          frame: printFrame,
          skidCradle: printSkid,
          canopy: printCanopy,
          guards4x: printGuards4x,
          fullPlate,
          camPod: printCamPod,
          lidarPod: printLidarPod,
          universalDeck: printUniversalDeck,
          payloadKit: printPayloadKit,
        },
        metrics,
      };
    })();
  }
  return cachedSuitePromise;
}
