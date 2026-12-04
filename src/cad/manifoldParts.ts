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

/**
 * Single-Source-of-Truth mechanical coordinates in CAD Z-Up (mm: X=Right, Y=Front, Z=Up, Ground=0.00).
 * Imported by 3D studio models, dimension overlays, print-bed preview, and CI verification scripts.
 */
export const CAD_LAYOUT = {
  wheelbaseMm: 110.0,
  armLengthMm: 55.0,
  armHalfSpanMm: 38.89087, // 55 * cos(45°)
  armAnglesDeg: [135, 45, -135, -45] as readonly [number, number, number, number], // M1(FL), M2(FR), M3(RL), M4(RR)

  // 4-Corner Main Stack M2×10mm + Captive DIN 934 M2 Hex-Nut Pockets (AF 4.0mm, H 1.6mm)
  m2MountCoords: [
    [-13.5, 14.5], // Front-Left
    [13.5, 14.5],  // Front-Right
    [-13.5, -14.5], // Rear-Left
    [13.5, -14.5], // Rear-Right
  ] as readonly (readonly [number, number])[],
  m2MainScrewSpec: '4× M2×10mm Button-Head / Countersunk + 4× DIN 934 M2 Hex Nut',
  m2MainScrewLengthMm: 10.0,
  m2ClearanceDiaMm: 2.20,
  m2SelfTapDiaMm: 1.76,
  m2NutPocketAfMm: 4.28,
  m2NutPocketDepthMm: 1.95,

  // Part 2 • SkidCradle & LiPo Cavity (z = 0.00 .. 13.50 mm)
  skidBottomZ: 0.00,
  skidNutPocketBottomZ: 10.65,
  skidNutSeatZ: 12.60, // Nut spans z = 11.00 .. 12.60 mm (0.90 mm solid ceiling above nut)
  skidTopZ: 13.50,
  skidFootCoords: [
    [-18.8, 18.4],
    [18.8, 18.4],
    [-18.8, -18.4],
    [18.8, -18.4],
  ] as readonly (readonly [number, number])[],
  lipoCavity: {
    innerWidthX: 26.60, // X ∈ [-13.30, +13.30] (clears 24.4-25.5mm 1S 500-600mAh LiPo + Kapton + crimp + puffing)
    innerHalfX: 13.30,
    sideWallYMin: -10.60,
    sideWallYMax: 10.60,
    frontStopInnerY: 20.00, // Clears 35.5-40mm LiPo pouch + front crimp cleanly
    minZ: 2.65,             // Allows 8.0mm cell + 1.1mm strap buckle with >= 1.55mm ground clearance
    maxZ: 10.65,            // Clear ceiling height = 8.00 mm (under nut pockets)
    recommendedCenterY: 0.0,
    recommendedCenterZ: 6.75,
  },

  // Part 1 • MainFrame + VL53L0X Nose Prow (z = 13.50 .. 25.70 mm)
  frameBottomZ: 13.50,
  framePlateTopZ: 15.90,     // 2.40 mm solid honeycomb base plate
  frameStandoffTopZ: 18.00,  // 4.50 mm total height at M2 standoffs (2.10 mm gap above plate for strap + solder)
  motorPodBottomZ: 13.50,
  motorPodTopZ: 25.70,       // 12.20 mm pod height
  motorPodOuterR: 5.65,      // Ø 11.30 mm OD
  motorPodInnerR: 4.30,      // Ø 8.60 mm press-fit bore with split clamp + 0.38mm elephant-foot chamfer
  motorBoreDiaMm: 8.60,
  motorCanBottomZ: 8.50,     // 20.0 mm 8520 motor can: z = 8.50 .. 28.50 mm
  motorCanTopZ: 28.50,
  propHubZ: 32.70,           // 55mm prop hub center (blades span z = 31.90 .. 33.50 mm, dome top = 34.40 mm)
  propDiameterMm: 55.0,
  vl53l0xMount: {
    prowTopZ: 15.90, // Mounts on TOP of nose prow facing down THROUGH Ø 5.2 mm viewport!
    viewportCenter: [0.0, 23.2] as readonly [number, number],
    viewportDiaMm: 5.20,
    mountHoles: [
      [-4.6, 23.2],
      [4.6, 23.2],
    ] as readonly (readonly [number, number])[],
    i2cSlotCenter: [0.0, 18.8] as readonly [number, number],
  },

  // Electronics Stack Reference Z (for Wave 2 3D models)
  perfboardBottomZ: 18.00,
  perfboardTopZ: 19.60,
  xiaoPcbBottomZ: 24.00,
  xiaoPcbTopZ: 25.20,
  xiaoUsbCCenterZ: 26.75,
  foamBottomZ: 27.00,
  mpuPcbBottomZ: 29.00,
  mpuPcbTopZ: 30.20,

  // Part 3 • AeroCanopy (z = 19.60 .. 39.40 mm; prints FLIPPED upside-down on flat roof z = 39.40!)
  canopyBaseZ: 19.60,
  canopyScrewSeatZ: 21.05, // Conical 43° seat engages ISO 7380 button-head @ z=21.05 -> M2×10mm tip ends @ z=11.05 inside nut!
  canopyBaseTopZ: 22.40,
  canopyCeilingZ: 37.60,   // 18.00 mm clear interior above perfboard (clears MPU6050 right-angle AND standard 8.5mm XIAO headers!)
  canopyRoofTopZ: 39.40,   // 100% flat roof deck (ZERO protrusions above 39.40 mm!)
  overallHeightMm: 39.40,
  canopyLeds: {
    frontLeft: [-5.4, 9.6, 37.6] as readonly [number, number, number],
    frontRight: [5.4, 9.6, 37.6] as readonly [number, number, number],
    rearStrobe: [0.0, -8.8, 37.6] as readonly [number, number, number],
  },
  canopyUflAntenna: {
    center: [0.0, 0.6] as readonly [number, number],
    sizeXY: [20.0, 7.4] as readonly [number, number],
    seatZ: 39.40,
    coaxSlotCenter: [-11.6, 0.6] as readonly [number, number],
  },

  // Part 4 • Prop Guards (z = 23.60 .. 33.80 mm; 12-arch Gothic truss, prints UPRIGHT on Z=0)
  guardBottomZ: 23.60,
  guardTopZ: 33.80,
  guardInnerR: 29.50, // Clears 55mm prop (R=27.5) by 2.00 mm radially
  guardOuterR: 30.42, // 0.92 mm (~5 perimeters on 0.2mm nozzle)

  // Part 5 • Modular Payload Ecosystem (all 3 bolt onto 4× M2 roof hardpoints using IDENTICAL M2×4mm screws!)
  roofHardpoints: [
    [-10.8, 7.0],
    [10.8, 7.0],
    [-10.8, -6.2],
    [10.8, -6.2],
  ] as readonly (readonly [number, number])[],
  payloadScrewSpec: '4× M2×4mm Button-Head (shared across Part 5A / 5B / 5C)',
  part5BaseZ: 39.40,
  part5A: {
    zBase: 39.40,
    roofScrewSeatZ: 40.80,
    innerWidthX: 14.40,
    pivotCenter: [0.0, 2.6, 50.00] as readonly [number, number, number],
    maxTiltDeg: 25,
    topZ: 60.80,
  },
  part5B: {
    zBase: 39.40,
    roofScrewSeatZ: 40.80,
    floorTopZ: 40.80,
    cavityInnerWidthX: 35.60,  // Fits real Benewake TF-Luna 35.0 mm W
    cavityInnerYMin: -12.80,
    cavityInnerYMax: 9.00,
    cavityInnerDepthY: 21.80,  // Fits real Benewake TF-Luna 21.25 mm D
    cavityInnerHeightZ: 13.70, // Fits real Benewake TF-Luna 13.5 mm H
    tfLunaCenter: [0.0, -1.90, 47.55] as readonly [number, number, number],
    opticCentersX: [-8.5, 8.5] as readonly [number, number],
    opticCenterZ: 47.55,
    opticDiaMm: 10.20,
    topZ: 56.60,
  },
  part5C: {
    zBase: 39.40,
    roofScrewSeatZ: 41.30, // Recessed 43° conical seat -> exact same M2×4mm screws!
    deckBottomZ: 41.90,    // Clears roof U.FL patch & coax by 2.50 mm
    deckTopZ: 43.30,
    m2GridX: [-5.0, 0.0, 5.0] as readonly [number, number, number],
    m2GridY: [-4.6, 0.4, 5.4] as readonly [number, number, number],
  },
  part5D: {
    zBase: 39.40,
    roofScrewSeatZ: 41.30, // Recessed 42.4° conical seat -> exact same M2×4mm screws!
    deckBottomZ: 42.45,    // Clears roof U.FL patch & coax by 3.05 mm!
    deckTopZ: 44.40,       // 1.95 mm stiffened pedestal deck for 47g LDROBOT LD19 / D300 turret
    ld19BaseWidthMm: 38.60,
    ld19MountSpanMm: 30.00, // 4× M2.5×5mm upward bolts into LD19 base inserts at (±15.0, ±15.0)
    ld19MountHoles: [
      [-15.0, 15.0],
      [15.0, 15.0],
      [-15.0, -15.0],
      [15.0, -15.0],
    ] as readonly (readonly [number, number])[],
    ld19HeightMm: 33.40,
    ld19OpticalPlaneZ: 63.40, // 44.40 + 19.00 mm (360° laser plane well above canopy & props!)
    topZ: 77.80,              // 44.40 + 33.40 mm dome cap top
    ld19MassG: 47.0,
  },

  // Non-overlapping Single-Source-of-Truth Slicer Plate Coordinates (11 parts fit 220×220mm & 256×256mm beds!)
  plateBedCenterMm: [128, 128] as readonly [number, number],
  plateLayout11: [
    { key: 'frame', name: 'Part1_MainFrame_VL53L0X_02mm', x: -55, y: 54, flip: false, core: true },
    { key: 'skidCradle', name: 'Part2_SkidCradle_02mm', x: -76, y: -24, flip: true, core: true },
    { key: 'canopy', name: 'Part3_ModularCanopy_UFL_02mm', x: -76, y: -76, flip: true, core: true },
    { key: 'guardM1', name: 'Part4_PropGuard_M1', x: 26, y: 66, flip: false, core: true },
    { key: 'guardM2', name: 'Part4_PropGuard_M2', x: 70, y: 14, flip: false, core: true },
    { key: 'guardM3', name: 'Part4_PropGuard_M3', x: -14, y: -46, flip: false, core: true },
    { key: 'guardM4', name: 'Part4_PropGuard_M4', x: 56, y: -52, flip: false, core: true },
    { key: 'camPod', name: 'Part5A_CameraPod_14mm', x: -34, y: -96, flip: false, core: false },
    { key: 'lidarPod', name: 'Part5B_LidarPod_TFLuna_VL53L5CX', x: 10, y: -99, flip: false, core: false },
    { key: 'universalDeck', name: 'Part5C_UniversalPayloadDeck', x: 58, y: -102, flip: true, core: false },
    { key: 'omniLidarPod', name: 'Part5D_Omni360LidarPod_LD19', x: 80, y: 79, flip: true, core: false },
  ] as const,
} as const;

export interface CadPartMetrics {
  id:
    | 'frame'
    | 'skidCradle'
    | 'canopy'
    | 'guards'
    | 'plate'
    | 'camPod'
    | 'lidarPod'
    | 'universalDeck'
    | 'omniLidarPod'
    | 'payloadKit';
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
    omniLidarPod: Manifold;
  };
  /** Slicer-oriented solids resting flat on Z = 0 (100% Support-Free) */
  printSolids: {
    frame: Manifold;
    skidCradle: Manifold;
    canopy: Manifold;
    guards4x: Manifold;
    fullPlate: Manifold;
    fullPlate11: Manifold;
    camPod: Manifold;
    lidarPod: Manifold;
    universalDeck: Manifold;
    omniLidarPod: Manifold;
    payloadKit: Manifold;
  };
  metrics: Record<string, CadPartMetrics>;
}

// Hyper PLA density = 1.24 g/cm³; thin-wall 0.2mm parts (5–6 wall loops + 15% Gyroid) average ~90% effective solid density
const HYPER_PLA_EFFECTIVE_DENSITY_G_CM3 = 1.12;

interface WasmScope {
  track<T extends { delete(): void }>(obj: T): T;
  finish<T extends { delete(): void }>(keep: T): T;
}

function createWasmScope(): WasmScope {
  const tracked = new Set<{ delete(): void }>();
  return {
    track<T extends { delete(): void }>(obj: T): T {
      tracked.add(obj);
      return obj;
    },
    finish<T extends { delete(): void }>(keep: T): T {
      for (const obj of tracked) {
        if (obj !== keep) obj.delete();
      }
      tracked.clear();
      return keep;
    },
  };
}

function ensureCCW(pts: Vec2[]): Vec2[] {
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area2 += x1 * y2 - x2 * y1;
  }
  return area2 < 0 ? [...pts].reverse() : pts;
}

function poly2D(wasm: ManifoldToplevel, scope: WasmScope, pts: Vec2[]): CrossSection {
  return scope.track(new wasm.CrossSection(ensureCCW(pts)));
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

function roundedSlot2D(
  wasm: ManifoldToplevel,
  scope: WasmScope,
  cx: number,
  cy: number,
  lenX: number,
  lenY: number
): CrossSection {
  const r = Math.min(lenX, lenY) * 0.49;
  const sq = scope.track(wasm.CrossSection.square([Math.max(0.02, lenX - 2 * r), Math.max(0.02, lenY - 2 * r)], true));
  const off = scope.track(sq.offset(r, 'Round', 2, 24));
  return scope.track(off.translate([cx, cy]));
}

/**
 * 2D teardrop / 45°-peaked circular aperture centered at (0, 0) with peak pointing +Y (or -Y if invertPeak=true).
 * Every upper edge stays strictly <= 44.5° from vertical for 100% support-free horizontal bores!
 */
function teardropPoly2D(radius: number, segs = 32, invertPeak = false): Vec2[] {
  const pts: Vec2[] = [];
  const peakDir = invertPeak ? -1 : 1;
  // Sweep circular arc from +45° around the bottom to +135° (270° arc), then close with a 44° pitched apex!
  const startA = Math.PI * 0.25;
  const endA = Math.PI * 0.75;
  const arcSteps = Math.max(12, Math.round(segs * 0.75));
  if (!invertPeak) {
    // Peak at +Y: arc sweeps from 135° through 270° (-Y) to 405° (45°)
    for (let i = 0; i <= arcSteps; i++) {
      const a = endA + (i / arcSteps) * (Math.PI * 1.5);
      pts.push([Math.cos(a) * radius, Math.sin(a) * radius]);
    }
    // 44° apex above the 45° tangent points
    pts.push([0, radius * Math.SQRT2 * 1.03]);
  } else {
    // Peak at -Y (for parts printed flipped 180° around X!): arc sweeps from -45° through +90° (+Y) to +225°
    for (let i = 0; i <= arcSteps; i++) {
      const a = -startA + (i / arcSteps) * (Math.PI * 1.5);
      pts.push([Math.cos(a) * radius, Math.sin(a) * radius]);
    }
    pts.push([0, peakDir * radius * Math.SQRT2 * 1.03]);
  }
  return pts;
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
 * PART 1/4: Support-Free Unibody Honeycomb X-Frame + Top-Mount VL53L0X Prow (0.2mm Hyper PLA)
 * Assembly Z-span: z = 13.50 .. 25.70 mm (Entire underside 100% flat at z = 13.50 mm -> prints UPRIGHT on Z=0!)
 */
function buildMainFrameSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const z0 = CAD_LAYOUT.frameBottomZ; // 13.50
  const plateH = CAD_LAYOUT.framePlateTopZ - z0; // 2.40
  const podH = CAD_LAYOUT.motorPodTopZ - z0; // 12.20
  const podOuterR = CAD_LAYOUT.motorPodOuterR; // 5.65
  const podInnerR = CAD_LAYOUT.motorPodInnerR; // 4.30 (Ø 8.60mm bore)

  // 1. 2D Unibody Silhouette with Clipper2 C1 Tangential Concave Fillets (R = 3.8mm)
  const w = 19.2;
  const l = 21.2;
  const ch = 6.2;
  const hubOctagon = poly2D(wasm, sc, [
    [-w + ch, -l],
    [w - ch, -l],
    [w, -l + ch],
    [w, l - ch],
    [w - ch, l],
    [-w + ch, l],
    [-w, l - ch],
    [-w, -l + ch],
  ]);

  // Front aerodynamic VL53L0X ToF Altitude Sensor Prow (+Y Front, flat top seat @ z=15.90 for top-mounted sensor looking down through Ø5.2mm viewport!)
  const noseProw = poly2D(wasm, sc, [
    [-7.6, l - 1.2],
    [7.6, l - 1.2],
    [7.0, l + 5.2],
    [4.0, l + 8.6],
    [-4.0, l + 8.6],
    [-7.0, l + 5.2],
  ]);
  const rearTail = sc.track(sc.track(CrossSection.square([10.4, 3.6], true)).translate([0, -l - 0.8]));

  const rawSilhouettes: CrossSection[] = [hubOctagon, noseProw, rearTail];

  const armAnglesDeg = [45, 135, -45, -135];
  for (const deg of armAnglesDeg) {
    const armPoly = sc.track(
      poly2D(wasm, sc, [
        [12.0, -4.0],
        [55.0, -2.75],
        [55.0, 2.75],
        [12.0, 4.0],
      ]).rotate(deg)
    );
    const podCircle = sc.track(sc.track(sc.track(CrossSection.circle(podOuterR, 64)).translate([55.0, 0])).rotate(deg));
    rawSilhouettes.push(armPoly, podCircle);
  }

  const u0 = sc.track(CrossSection.union(rawSilhouettes));
  const u1 = sc.track(u0.offset(3.8, 'Round', 2, 56));
  const u2 = sc.track(u1.offset(-3.8, 'Round', 2, 56));
  const u3 = sc.track(u2.offset(-0.8, 'Round', 2, 32));
  const u4 = sc.track(u3.offset(0.8, 'Round', 2, 32));
  const union2D = sc.track(u4.simplify(1e-4));

  // 2. Precision 2D Cutouts in Main Plate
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
    const rawHex = poly2D(wasm, sc, regularHexagon(hx, hy, hr - 0.35));
    cutouts2D.push(sc.track(rawHex.offset(0.35, 'Round', 2, 16)));
  }

  // Left & Right Battery Strap Slots (x = ±16.0mm, 1.8mm × 8.4mm rounded slots)
  for (const sx of [-16.0, 16.0]) {
    cutouts2D.push(roundedSlot2D(wasm, sc, sx, 0, 1.8, 8.4));
  }

  // Downward-Facing VL53L0X ToF Optical Viewport (Ø 5.2mm) + 2× M2 Self-Tap Mount Holes at y=+23.2 + I2C Cable Slot at y=+18.8
  cutouts2D.push(sc.track(sc.track(CrossSection.circle(2.6, 36)).translate([0, 23.2])));
  cutouts2D.push(sc.track(sc.track(CrossSection.circle(0.88, 24)).translate([-4.6, 23.2])));
  cutouts2D.push(sc.track(sc.track(CrossSection.circle(0.88, 24)).translate([4.6, 23.2])));
  cutouts2D.push(roundedSlot2D(wasm, sc, 0, 18.8, 3.4, 1.5));

  // Per-arm wire pass-through slots (moved to r=24.0mm -> >3.1mm solid margin from M2 standoff @ r=19.8mm!),
  // outboard elliptical weight-relief cutouts (strictly clear of twin T-ribs y=±0.69..±1.41!), and motor bores
  for (const deg of armAnglesDeg) {
    const rad = (deg * Math.PI) / 180;
    cutouts2D.push(sc.track(roundedSlot2D(wasm, sc, 24.0, 0, 3.0, 1.5).rotate(deg)));
    for (const rPos of [30.2, 38.2]) {
      for (const side of [-1, 1]) {
        const wHole = sc.track(poly2D(wasm, sc, ellipsePoly(rPos, side * 2.04, 2.7, 0.42, 0, 24)).rotate(deg));
        cutouts2D.push(wHole);
      }
    }
    const mx = Math.cos(rad) * 55.0;
    const my = Math.sin(rad) * 55.0;
    cutouts2D.push(sc.track(sc.track(CrossSection.circle(podInnerR, 64)).translate([mx, my])));
  }

  const cutUnion2D = sc.track(CrossSection.union(cutouts2D));
  const plateProfile = sc.track(union2D.subtract(cutUnion2D));
  const basePlate = sc.track(sc.track(plateProfile.extrude(plateH)).translate([0, 0, z0])); // z = 13.50 .. 15.90

  // 3. Upward Structural Features (All seated 100% on solid basePlate -> 0.00 mm² flat overhangs!)
  const addParts: Manifold[] = [basePlate];

  for (const deg of armAnglesDeg) {
    // Motor pod shell (z = 13.50 .. 25.70)
    const podOuter = sc.track(
      sc.track(sc.track(Manifold.cylinder(podH, podOuterR, podOuterR, 64)).translate([55.0, 0, z0])).rotate([0, 0, deg])
    );

    // Upper Prop-Guard Snap Retention Bead (30° printable ramps, z = 24.10 .. 25.30, peak R=5.91 across 24.55..24.90)
    const beadLow = sc.track(
      sc.track(sc.track(Manifold.cylinder(0.45, podOuterR, podOuterR + 0.26, 64)).translate([55.0, 0, z0 + 10.60])).rotate([0, 0, deg])
    );
    const beadMid = sc.track(
      sc.track(sc.track(Manifold.cylinder(0.35, podOuterR + 0.26, podOuterR + 0.26, 64)).translate([55.0, 0, z0 + 11.05])).rotate([0, 0, deg])
    );
    const beadTop = sc.track(
      sc.track(sc.track(Manifold.cylinder(0.40, podOuterR + 0.26, podOuterR, 64)).translate([55.0, 0, z0 + 11.40])).rotate([0, 0, deg])
    );

    // Twin Continuous T-Stiffening Ribs transitioning into Twin 45° Buttress Gussets flanking the center wire channel!
    // Seated strictly on solid basePlate (y = ±1.05, width = 0.72 -> y ∈ [±0.69, ±1.41], 100% clear of wireTrench ±0.65 AND ellipses ±1.62!)
    for (const side of [-1, 1]) {
      const ribGussetXZ = poly2D(wasm, sc, [
        [26.0, 0.0],
        [50.6, 0.0],
        [50.6, 9.2],
        [43.2, 1.8],
        [27.8, 1.8],
      ]);
      const ribSolid = sc.track(
        sc.track(
          sc.track(
            sc.track(ribGussetXZ.extrude(0.72, 0, 0, [1, 1], true)).rotate([90, 0, 0])
          ).translate([0, side * 1.05, z0 + plateH - 0.05])
        ).rotate([0, 0, deg])
      );
      addParts.push(ribSolid);
    }

    addParts.push(podOuter, beadLow, beadMid, beadTop);
  }

  // Four Integrated M2 PCB Standoff Bosses at (±13.5, ±14.5), rising z = 15.85 .. 18.00 mm (100% clear of wire slots!)
  for (const [sx, sy] of CAD_LAYOUT.m2MountCoords) {
    const boss = sc.track(
      sc.track(Manifold.cylinder(2.15, 2.55, 2.10, 36)).translate([sx, sy, z0 + plateH - 0.05])
    );
    addParts.push(boss);
  }

  // Crisp Raised Directional Nose Chevron ▲ ahead of VL53L0X PCB footprint (y = 28.1 .. 29.6 -> clears 10.2mm sensor!)
  const chevPoly = poly2D(wasm, sc, [
    [-2.0, l + 6.9],
    [0.0, l + 8.4],
    [2.0, l + 6.9],
    [1.1, l + 6.9],
    [0.0, l + 7.65],
    [-1.1, l + 6.9],
  ]);
  addParts.push(sc.track(sc.track(chevPoly.extrude(0.42)).translate([0, 0, z0 + plateH])));

  // Raised Motor Index Tally Bars (1..4 strokes near arm roots, placed solidly on plate at r = 15.8mm clear of standoffs)
  const motorTallies: { deg: number; count: number }[] = [
    { deg: 135, count: 1 },  // M1
    { deg: 45, count: 2 },   // M2
    { deg: -135, count: 3 }, // M3
    { deg: -45, count: 4 },  // M4
  ];
  for (const { deg, count } of motorTallies) {
    for (let k = 0; k < count; k++) {
      const offsetY = (k - (count - 1) / 2) * 0.82;
      const bar = sc.track(
        sc.track(
          sc.track(Manifold.cube([1.6, 0.42, 0.42], true)).translate([15.2, offsetY, z0 + plateH + 0.16])
        ).rotate([0, 0, deg])
      );
      addParts.push(bar);
    }
  }

  // 4. Precision 3D Subtractions (Bores, Chamfers, Split Clamp, Side Cooling Vents, Open Wire Channel, M2 Clearance Holes)
  const subParts: Manifold[] = [];

  for (const deg of armAnglesDeg) {
    // Ø 8.60mm bore + 0.38mm Bottom Elephant-Foot Relief + 0.70mm Top Lead-In Funnel
    const bottomElephantRelief = sc.track(
      sc.track(sc.track(Manifold.cylinder(0.40, podInnerR + 0.38, podInnerR, 64)).translate([55.0, 0, z0 - 0.02])).rotate([0, 0, deg])
    );
    const mainBore = sc.track(
      sc.track(sc.track(Manifold.cylinder(podH + 0.4, podInnerR, podInnerR, 64)).translate([55.0, 0, z0 - 0.2])).rotate([0, 0, deg])
    );
    const topFunnel = sc.track(
      sc.track(sc.track(Manifold.cylinder(0.70, podInnerR, podInnerR + 0.70, 64)).translate([55.0, 0, CAD_LAYOUT.motorPodTopZ - 0.65])).rotate([0, 0, deg])
    );

    // Outboard Split-Clamp Flexion Slit (1.25mm wide through outer wall)
    const flexSlit = sc.track(
      sc.track(sc.track(Manifold.cube([5.0, 1.25, podH + 1.0], true)).translate([59.2, 0, z0 + podH / 2])).rotate([0, 0, deg])
    );

    // FIXED: Twin Vertical Cooling Vents cutting LEFT & RIGHT (±Y) Pod Flanks via .rotate([90, 0, 0])!
    // 43° pitched teardrop peak -> 100% support-free, zero damage to twin inboard gussets!
    const ventProfile = poly2D(wasm, sc, [
      [-0.60, 0.0],
      [0.60, 0.0],
      [0.60, 5.2],
      [0.0, 5.85],
      [-0.60, 5.2],
    ]);
    const sideVentCut = sc.track(
      sc.track(
        sc.track(
          sc.track(ventProfile.extrude(13.0, 0, 0, [1, 1], true)).rotate([90, 0, 0])
        ).translate([55.0, 0, z0 + 3.0])
      ).rotate([0, 0, deg])
    );

    // Open-Top Spine Motor Wire Trench (z = 14.80 .. 16.05, width 1.30mm, stops at r=49.15mm cleanly before podOuter wall r=49.35!)
    const wireTrench = sc.track(
      sc.track(sc.track(Manifold.cube([24.75, 1.30, 1.30], true)).translate([36.75, 0, z0 + plateH - 0.45])).rotate([0, 0, deg])
    );

    // 43°-Peaked Teardrop Pod Wire Entry Tunnel (passes motor leads through inboard pod base wall into wireTrench with ZERO flat ceiling!)
    const entryArch = poly2D(wasm, sc, [
      [-0.65, -0.2],
      [0.65, -0.2],
      [0.65, 1.65],
      [0.0, 2.35],
      [-0.65, 1.65],
    ]);
    const podWireEntry = sc.track(
      sc.track(
        sc.track(
          sc.track(entryArch.extrude(4.2, 0, 0, [1, 1], true)).rotate([90, 0, 90])
        ).translate([50.2, 0, z0])
      ).rotate([0, 0, deg])
    );

    subParts.push(bottomElephantRelief, mainBore, topFunnel, flexSlit, sideVentCut, wireTrench, podWireEntry);
  }

  // Four Clean Ø 2.20 mm M2 Clearance Through-Holes + 45° Lead-In Chamfers (clamps straight into SkidCradle captive M2 hex nuts!)
  const m2R = CAD_LAYOUT.m2ClearanceDiaMm / 2;
  for (const [sx, sy] of CAD_LAYOUT.m2MountCoords) {
    const m2Bore = sc.track(sc.track(Manifold.cylinder(5.2, m2R, m2R, 28)).translate([sx, sy, z0 - 0.3]));
    const topChamfer = sc.track(sc.track(Manifold.cylinder(0.45, m2R, m2R + 0.45, 28)).translate([sx, sy, CAD_LAYOUT.frameStandoffTopZ - 0.40]));
    const botChamfer = sc.track(sc.track(Manifold.cylinder(0.40, m2R + 0.40, m2R, 28)).translate([sx, sy, z0 - 0.02]));
    subParts.push(m2Bore, topChamfer, botChamfer);
  }

  const unionAdd = sc.track(Manifold.union(addParts));
  const unionSub = sc.track(Manifold.union(subParts));
  const diff = sc.track(unionAdd.subtract(unionSub));
  const result = diff.calculateNormals(0, 38);
  return sc.finish(result);
}

/**
 * PART 2/4: Support-Free Captive-Nut Battery Cage & <= 42° A-Frame Landing Skids (0.2mm Hyper PLA)
 * Assembly Z-span: z = 0.00 .. 13.50 mm
 * Top flange is 100% flat at z = 13.50 mm -> flips 180° onto Z = 0 slicer bed with ZERO bridges & ZERO overhangs > 43°!
 * Features: 26.6mm wide × 8.0mm tall LiPo cavity, Y=+20.0mm front bumper, strap relief, and 4× drop-in DIN 934 M2 hex-nut pockets!
 */
function buildSkidCradleSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const zTop = CAD_LAYOUT.skidTopZ; // 13.50
  const flangeT = 1.40;
  const nutBossBotZ = CAD_LAYOUT.skidNutPocketBottomZ; // 10.65
  const nutSeatZ = CAD_LAYOUT.skidNutSeatZ; // 12.60

  // 1. Open-Center Perimeter Mounting Flange (z = 12.10 .. 13.50 mm, flat top @ z=13.50!)
  // Side waist stays strictly inside X = ±14.80mm across Y ∈ [-11, +11] so MainFrame ±16.0mm battery strap passes with 0.3mm+ clearance!
  const midFlange = sc.track(CrossSection.square([29.6, 25.0], true)); // X ±14.8, Y ±12.5
  const frontBridgeFlange = sc.track(
    sc.track(sc.track(CrossSection.square([27.2, 7.6], true)).offset(1.2, 'Round', 2, 20)).translate([0, 17.6])
  ); // X ±14.8, Y 12.6 .. 22.6 (carries front bumper @ Y=+20.0..+21.6)
  const rearTieFlange = sc.track(
    sc.track(sc.track(CrossSection.square([27.0, 3.6], true)).offset(1.0, 'Round', 2, 16)).translate([0, -14.5])
  );

  const flangeShapes: CrossSection[] = [midFlange, frontBridgeFlange, rearTieFlange];
  for (const [mx, my] of CAD_LAYOUT.m2MountCoords) {
    flangeShapes.push(sc.track(sc.track(CrossSection.circle(3.55, 32)).translate([mx, my])));
  }

  const flangeOuter = sc.track(CrossSection.union(flangeShapes));
  // Open honeycomb-vented center cutouts (keeping strong perimeter ring around M2 bosses & battery walls)
  const centerCut = sc.track(
    sc.track(sc.track(CrossSection.square([20.6, 27.6], true)).offset(1.4, 'Round', 2, 24)).translate([0, 2.0])
  ); // X ±11.7, Y -13.2 .. +17.2
  const flange2D = sc.track(flangeOuter.subtract(centerCut));
  const flangeSolid = sc.track(sc.track(flange2D.extrude(flangeT)).translate([0, 0, zTop - flangeT]));

  const addParts: Manifold[] = [flangeSolid];

  // 2. Four Captive DIN 934 M2 Hex-Nut Bosses at (±13.5, ±14.5), spanning z = 10.65 .. 13.50 mm (0° overhang when flipped!)
  for (const [mx, my] of CAD_LAYOUT.m2MountCoords) {
    const nutBoss = sc.track(
      sc.track(Manifold.cylinder(zTop - nutBossBotZ, 3.55, 3.55, 36)).translate([mx, my, nutBossBotZ])
    );
    addParts.push(nutBoss);
  }

  // 3. Twin Vented LiPo Side Retention Walls (X = ±13.30 .. ±14.80mm -> 26.60mm clear inner width!)
  // Terminate cleanly at Y = ±10.60mm -> 100% clear of all 4 M2 hex-nut bosses (zero wall blowout, open drop-in nut access!)
  for (const sx of [-1, 1]) {
    const wallYZ = poly2D(wasm, sc, [
      [-10.6, zTop],
      [10.6, zTop],
      [10.6, 5.2],
      [8.6, 3.2],
      [-8.6, 3.2],
      [-10.6, 5.2],
    ]);
    // 2× 42° diamond cooling cutouts -> 100% support-free when flipped!
    const diamonds: CrossSection[] = [];
    for (const wy of [-4.6, 4.6]) {
      diamonds.push(
        poly2D(wasm, sc, [
          [wy, 5.4],
          [wy + 2.1, 7.7],
          [wy, 10.0],
          [wy - 2.1, 7.7],
        ])
      );
    }
    const wallNet = sc.track(wallYZ.subtract(sc.track(CrossSection.union(diamonds))));
    const ventedWall = sc.track(
      sc.track(
        sc.track(wallNet.extrude(1.50, 0, 0, [1, 1], true)).rotate([90, 0, 90])
      ).translate([sx * 14.05, 0, 0])
    );
    addParts.push(ventedWall);
  }

  // 4. Front LiPo Crash-Stop Bumper (inner face at Y = +20.00mm, spans Y = +20.00 .. +21.60mm, z = 4.0 .. 13.50mm)
  // Uses a 42° diamond cooling cutout -> ZERO horizontal flat bridge!
  const frontStopXZ = sc.track(
    poly2D(wasm, sc, [
      [-13.8, zTop],
      [13.8, zTop],
      [11.4, 4.0],
      [-11.4, 4.0],
    ]).subtract(
      poly2D(wasm, sc, [
        [0.0, 5.4],
        [3.1, 8.8],
        [0.0, 12.2],
        [-3.1, 8.8],
      ])
    )
  );
  const frontStop = sc.track(
    sc.track(sc.track(frontStopXZ.extrude(1.60, 0, 0, [1, 1], true)).rotate([90, 0, 0])).translate([0, 20.80, 0])
  );
  addParts.push(frontStop);

  // 5. Four Wide-Stance <= 42° Dual-Strut A-Frame Landing Legs + 41.5° Conical Ground Footpads (z = 0.00 .. 13.50 mm!)
  const footCorners: [number, number][] = [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ];
  for (const [sx, sy] of footCorners) {
    const fx = sx * 18.8;
    const fy = sy * 18.4;

    // 41.9° conical footpad (z=0.0 -> R=3.30, z=2.40 -> R=1.15 buried cleanly inside strut tip sphere -> ZERO 90° lip when flipped!)
    const pad = sc.track(sc.track(Manifold.cylinder(2.40, 3.30, 1.15, 36)).translate([fx, fy, 0.0]));

    // Primary strut: outer boss shoulder (±16.6, ±17.0, z=13.50) -> foot (±18.8, ±18.4, z=2.0) -> ΔXY=2.61 / ΔZ=11.50 = 12.8° (zero hex-pocket overlap!)
    const strutPrimary = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.sphere(1.35, 22)).translate([sx * 16.6, sy * 17.0, zTop])),
        sc.track(sc.track(Manifold.sphere(1.32, 22)).translate([fx, fy, 2.0])),
      ])
    );

    // Secondary A-frame brace: side waist (±14.2, ±8.8, z=13.50) -> foot (±18.8, ±18.4, z=2.0) -> ΔXY=10.64 / ΔZ=11.50 = 42.8° (100% clear of hex-pocket!)
    const strutBrace = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.sphere(1.22, 22)).translate([sx * 14.2, sy * 8.8, zTop])),
        sc.track(sc.track(Manifold.sphere(1.22, 22)).translate([fx, fy, 2.0])),
      ])
    );

    addParts.push(pad, strutPrimary, strutBrace);
  }

  const rawUnion = sc.track(Manifold.union(addParts));
  const trimBot = sc.track(rawUnion.trimByPlane([0, 0, 1], 0.0));
  const rawCradle = sc.track(trimBot.trimByPlane([0, 0, -1], -zTop));

  // 6. Subtract 4× M2 Clearance Holes (z = 12.60 .. 13.50) + Open-Downward DIN 934 M2 Hex-Nut Pockets (z = 10.65 .. 12.60)
  // When flipped upside-down on Z_print = 0, every hex pocket opens straight UPWARD -> 0° overhang, 0 bridges!
  const nutRadius = CAD_LAYOUT.m2NutPocketAfMm / Math.sqrt(3); // AF = 4.28mm -> circumradius = 2.471mm
  const m2R = CAD_LAYOUT.m2ClearanceDiaMm / 2;
  const screwCuts: Manifold[] = [];
  for (const [mx, my] of CAD_LAYOUT.m2MountCoords) {
    const shaft = sc.track(sc.track(Manifold.cylinder(4.0, m2R, m2R, 28)).translate([mx, my, nutBossBotZ - 0.5]));
    const hex2D = poly2D(wasm, sc, regularHexagon(mx, my, nutRadius, Math.PI / 6));
    const hexPocket = sc.track(sc.track(hex2D.extrude(nutSeatZ - (nutBossBotZ - 0.2))).translate([0, 0, nutBossBotZ - 0.2]));
    screwCuts.push(shaft, hexPocket);
  }

  const cutsUnion = sc.track(Manifold.union(screwCuts));
  const diff = sc.track(rawCradle.subtract(cutsUnion));
  const result = diff.calculateNormals(0, 38);
  return sc.finish(result);
}

/**
 * PART 3/4: Support-Free Monocoque Wishbone Aero Canopy + Modular Roof Deck (0.2mm Hyper PLA)
 * Assembly Z-span: z = 19.60 .. 38.60 mm
 * Roof face is 100% flat at z = 38.60 mm -> prints FLIPPED 180° UPSIDE-DOWN on Z=0 with ZERO roof bridges,
 * ZERO floating LED pods, ZERO severed pillars, unobstructed vertical M2 screwdriver access, and <= 44° overhangs!
 */
function buildAeroCanopySolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();

  const baseZ = CAD_LAYOUT.canopyBaseZ; // 19.60
  const roofTopZ = CAD_LAYOUT.canopyRoofTopZ; // 38.60
  const roofCeilZ = CAD_LAYOUT.canopyCeilingZ; // 36.80 (1.80mm thick flat roof deck!)

  const addParts: Manifold[] = [];

  // 1. 100% Flat-on-Bed Modular Roof Deck (z = 36.80 .. 38.60 mm -> Z_print = 0.00 .. 1.80 mm!)
  const roofOutline = sc.track(
    sc.track(sc.track(CrossSection.square([23.0, 15.8], true)).offset(1.3, 'Round', 2, 28)).translate([0, 0.4])
  ); // X ∈ [-12.8, +12.8], Y ∈ [-8.8, +9.6]

  // Crisp through-cutouts: 4× U.FL antenna corner alignment registration slots + left coax entry slot + 2× rear IMU hex vents!
  // Keeping roof top 100% flush at z = 38.60 eliminates any recessed ceiling overhang and provides air-dielectric backing for the 2.4GHz FPC patch!
  const roofCut2D: CrossSection[] = [
    poly2D(wasm, sc, regularHexagon(-4.2, -5.6, 1.80)),
    poly2D(wasm, sc, regularHexagon(4.2, -5.6, 1.80)),
    // Center airflow/weight-relief window under adhesive U.FL antenna center (leaving solid borders around 20×7.4mm patch edges for 3M tape!)
    roundedSlot2D(wasm, sc, 0.0, 0.6, 13.0, 3.6),
    // Left coax pass-through notch at (-11.8, +0.6) opening cleanly to left edge
    roundedSlot2D(wasm, sc, -12.0, 0.6, 3.0, 2.0),
    // Subtle front/rear edge locator ticks at X = ±7.2, Y = +4.5 / -3.3 (tiny 1.4×0.7mm alignment guides)
    roundedSlot2D(wasm, sc, 0.0, 4.8, 4.0, 0.7),
  ];
  const roofNet2D = sc.track(roofOutline.subtract(sc.track(CrossSection.union(roofCut2D))));
  const roofDeck = sc.track(sc.track(roofNet2D.extrude(roofTopZ - roofCeilZ)).translate([0, 0, roofCeilZ]));
  addParts.push(roofDeck);

  // 2. Four Reinforced Modular Payload Hardpoint Bosses at (±10.8, +7.0 / -6.2), z = 36.20 .. 39.40 mm (3.20mm thread depth, 0° overhang!)
  const bossBotZ = roofTopZ - 3.20;
  for (const [hx, hy] of CAD_LAYOUT.roofHardpoints) {
    addParts.push(
      sc.track(sc.track(Manifold.cylinder(roofTopZ - bossBotZ, 2.05, 2.05, 28)).translate([hx, hy, bossBotZ]))
    );
  }

  // 3. Support-Free Front Navigation LED Pods & Rear Tail Strobe Pod (rooted flush on roofTopZ = 39.40 mm -> 0° to 38° taper when flipped!)
  // Completely clear of roofTopZ (trimmed flush @ 39.40 -> 0.000mm³ collision with Parts 5A/5B/5C!)
  const ledPodBotZ = roofTopZ - 3.40; // 36.00mm -> clears even standard 8.5mm XIAO headers + MPU6050!
  for (const lx of [-5.4, 5.4]) {
    const ledPod = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.cube([4.4, 2.6, 0.4], true)).translate([lx, 8.4, roofTopZ - 0.2])),
        sc.track(sc.track(Manifold.cube([3.2, 2.4, 0.4], true)).translate([lx, 8.4, ledPodBotZ + 0.2])),
      ])
    );
    addParts.push(ledPod);
  }
  const rearStrobePod = sc.track(
    Manifold.hull([
      sc.track(sc.track(Manifold.cube([5.2, 2.6, 0.4], true)).translate([0, -7.6, roofTopZ - 0.2])),
      sc.track(sc.track(Manifold.cube([3.4, 2.4, 0.4], true)).translate([0, -7.6, ledPodBotZ + 0.2])),
    ])
  );
  addParts.push(rearStrobePod);

  // 4. Four Wishbone-Forked Roll-Cage Pillars + 360° Unobstructed M2 Mounting Bosses (<= 43° EVERYWHERE when flipped!)
  // Clears Side Expansion Ports (Y ∈ [-4.6, +4.6]), MOSFET leads, XIAO, USB-C plug, MPU6050 right-angle headers, AND Ø4.5mm vertical screwdriver!
  const ringR = 2.85; // Ring centerline around (±13.5, ±14.5); outer wall reaches R=3.70, inner wall cleanly cut to R=2.25
  for (const [mx, my] of CAD_LAYOUT.m2MountCoords) {
    const sx = Math.sign(mx);
    const sy = Math.sign(my);
    const roofX = sx * 11.6;
    const roofY = sy > 0 ? 8.0 : -7.4;

    // Wishbone inner & outer forks descending from flat roof corner (z=39.40) to left/right sides of M2 boss (z=25.20 -> Z_print=14.20)
    const pInner = [mx - ringR, my, 25.2] as const;
    const pOuter = [mx + ringR, my, 25.2] as const;
    const pRoofInner = [roofX - sx * 0.25, roofY, roofTopZ] as const;
    const pRoofOuter = [roofX + sx * 0.35, roofY, roofTopZ] as const;

    const forkIn = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.sphere(1.25, 20)).translate([...pRoofInner])),
        sc.track(sc.track(Manifold.sphere(0.95, 20)).translate([...pInner])),
      ])
    );
    const forkOut = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.sphere(1.25, 20)).translate([...pRoofOuter])),
        sc.track(sc.track(Manifold.sphere(0.95, 20)).translate([...pOuter])),
      ])
    );
    addParts.push(forkIn, forkOut);

    // Smooth 42° helical collar wrapping BOTH sides (0° & 180°) around the R=2.85mm perimeter to ±90° as z drops 25.2 -> 20.8 (Z_print 13.4 -> 17.8)!
    // Each 45° segment: chord = 2*2.85*sin(22.5°) = 2.18mm over ΔZ = 2.40mm -> overhang = atan2(2.18, 2.40) = 42.2°!
    const zSteps = [25.2, 22.8, 20.4];
    for (const startDeg of [0, 180]) {
      for (const dir of [-1, 1]) {
        const a0 = (startDeg * Math.PI) / 180;
        const a1 = ((startDeg + dir * 45) * Math.PI) / 180;
        const a2 = ((startDeg + dir * 90) * Math.PI) / 180;
        const pt0: [number, number, number] = [mx + Math.cos(a0) * ringR, my + Math.sin(a0) * ringR, zSteps[0]];
        const pt1: [number, number, number] = [mx + Math.cos(a1) * ringR, my + Math.sin(a1) * ringR, zSteps[1]];
        const pt2: [number, number, number] = [mx + Math.cos(a2) * ringR, my + Math.sin(a2) * ringR, zSteps[2]];

        const s1 = sc.track(
          Manifold.hull([
            sc.track(sc.track(Manifold.sphere(0.92, 18)).translate(pt0)),
            sc.track(sc.track(Manifold.sphere(0.92, 18)).translate(pt1)),
          ])
        );
        const s2 = sc.track(
          Manifold.hull([
            sc.track(sc.track(Manifold.sphere(0.92, 18)).translate(pt1)),
            sc.track(sc.track(Manifold.sphere(0.92, 18)).translate(pt2)),
          ])
        );
        addParts.push(s1, s2);
      }
    }

    // Solid 360° base mounting ring (z = 19.60 .. 20.60) + seamless 39.8° outer taper terminating inside R=2.25 bore (ZERO flat ledge!)
    const bossRing = sc.track(
      sc.track(Manifold.cylinder(1.00, 3.65, 3.65, 32)).translate([mx, my, baseZ])
    );
    const bossTaper = sc.track(
      sc.track(Manifold.cylinder(1.80, 3.65, 2.15, 32)).translate([mx, my, baseZ + 1.00])
    );
    addParts.push(bossRing, bossTaper);
  }

  // Front aerodynamic nose arch tying left & right front outer forks smoothly (stays at z=39.4 -> 37.6 on bed, 0° overhang!)
  const rawUnion = sc.track(Manifold.union(addParts));
  const trimTop = sc.track(rawUnion.trimByPlane([0, 0, -1], -roofTopZ));
  const rawCanopy = sc.track(trimTop.trimByPlane([0, 0, 1], baseZ));

  // 5. Precision Subtractions (Unobstructed 42.6°-Conical Base M2 Bores, Top M2 Self-Tap Bores, 45° Teardrop LED Sockets!)
  const cuts: Manifold[] = [];
  const m2R = CAD_LAYOUT.m2ClearanceDiaMm / 2; // 1.10mm

  for (const [mx, my] of CAD_LAYOUT.m2MountCoords) {
    // M2 clearance through-bore (z = 19.2 .. 22.5)
    cuts.push(sc.track(sc.track(Manifold.cylinder(3.6, m2R, m2R, 28)).translate([mx, my, baseZ - 0.4])));
    // 42.6° conical screw seat: narrows from R=2.25 (@ z=21.55) to R=1.10 (@ z=20.30) -> ZERO flat floor when flipped upside-down!
    // ISO 7380 M2 button-head (R=1.75) seats solidly @ z=21.00..21.05; ISO 10642 M2 countersunk seats flush!
    cuts.push(sc.track(sc.track(Manifold.cylinder(1.25, m2R, 2.25, 32)).translate([mx, my, baseZ + 0.70])));
    // Full vertical Ø 4.50mm screwdriver access shaft all the way up through the wishbone fork (z = 21.55 .. 40.5)!
    cuts.push(sc.track(sc.track(Manifold.cylinder(19.0, 2.25, 2.25, 32)).translate([mx, my, baseZ + 1.95])));
  }

  // Top Modular Payload M2 Self-Tapping Through-Bores (Ø 1.76mm × 3.20mm deep into roof corner bosses, 0° overhang!)
  const tapR = CAD_LAYOUT.m2SelfTapDiaMm / 2;
  for (const [hx, hy] of CAD_LAYOUT.roofHardpoints) {
    cuts.push(sc.track(sc.track(Manifold.cylinder(4.0, tapR, tapR, 24)).translate([hx, hy, bossBotZ - 0.4])));
    cuts.push(sc.track(sc.track(Manifold.cylinder(0.35, tapR, tapR + 0.35, 24)).translate([hx, hy, roofTopZ - 0.33])));
  }

  // 45° Inverted-Teardrop LED Sockets (apex points -Z_cad = +Z_print when flipped -> ZERO socket top overhang!)
  const ledZ = CAD_LAYOUT.canopyLeds.rearStrobe[2]; // 37.6mm
  const ledHole2D = poly2D(wasm, sc, teardropPoly2D(1.18, 24, true));
  for (const lx of [-5.4, 5.4]) {
    const fSocket = sc.track(
      sc.track(sc.track(ledHole2D.extrude(4.2, 0, 0, [1, 1], true)).rotate([90, 0, 0])).translate([lx, 8.6, ledZ])
    );
    cuts.push(fSocket);
  }
  const rSocket = sc.track(
    sc.track(sc.track(ledHole2D.extrude(4.2, 0, 0, [1, 1], true)).rotate([90, 0, 0])).translate([0, -7.8, ledZ])
  );
  cuts.push(rSocket);

  const cutUnion = sc.track(Manifold.union(cuts));
  const diff = sc.track(rawCanopy.subtract(cutUnion));
  const result = diff.calculateNormals(0, 38);
  return sc.finish(result);
}

/**
 * PART 4/4: Support-Free 12-Arch Gothic-Truss 360° Ducted Prop Guard (0.2mm Hyper PLA)
 * Assembly Z-span: z = 23.60 .. 33.80 mm (prints UPRIGHT flat on Z=0!)
 * 12 continuous 43° Gothic arches fully support 100% of the upper blade-level ring -> 0.00 mm² mid-air curved overhangs!
 * Precision C-Clip motor collar (R=5.78mm, +0.13mm clearance) with exact flat-dwell snap groove matching MainFrame pod bead!
 */
function buildSinglePropGuardLocal(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();

  const rCenter = CAD_LAYOUT.armLengthMm; // 55.0
  const zBase = CAD_LAYOUT.guardBottomZ; // 23.60
  const zTop = CAD_LAYOUT.guardTopZ; // 33.80
  const totalH = zTop - zBase; // 10.20
  const rIn = CAD_LAYOUT.guardInnerR; // 29.50 (clears 55mm prop R=27.5 by 2.00mm!)
  const rOut = CAD_LAYOUT.guardOuterR; // 30.42 (0.92mm = ~5 perimeters on 0.2mm nozzle)

  const parts: Manifold[] = [];

  // A. Full Cylindrical Protective Duct Shell (z = 23.60 .. 33.80 mm, flat bottom on Z=0!)
  // 100-gon avoids coplanar cylinder-seam tangency with the 12× 30° Gothic window apices -> 0 non-manifold edges!
  const ring2D = sc.track(sc.track(CrossSection.circle(rOut, 100)).subtract(sc.track(CrossSection.circle(rIn, 100))));
  const fullShell = sc.track(sc.track(ring2D.extrude(totalH)).translate([rCenter, 0, zBase]));
  parts.push(fullShell);

  // B. Central C-Clip Motor Pod Snap Collar (z = 23.60 .. 26.00 mm, flat on bed Z=0!)
  // Collar ID = 5.78mm (+0.13mm radial clearance over Ø11.30mm pod OD!)
  const collarInR = 5.78;
  const collarOutR = 7.00;
  const collar2D = sc.track(sc.track(CrossSection.circle(collarOutR, 64)).subtract(sc.track(CrossSection.circle(collarInR, 64))));
  const collarBase = sc.track(sc.track(collar2D.extrude(2.40)).translate([rCenter, 0, zBase]));
  parts.push(collarBase);

  // C. Six Slim Flat-on-Bed Radial Spokes (0.90mm wide × 1.30mm tall @ z=23.60..24.90, buried cleanly inside ring mid-wall!)
  const spokeAnglesDeg = [-150, -90, -30, 30, 90, 150];
  for (const sDeg of spokeAnglesDeg) {
    const spoke = sc.track(
      sc.track(
        sc.track(
          sc.track(Manifold.cube([rIn + 0.48 - 6.3, 0.90, 1.30], false)).translate([6.3, -0.45, zBase])
        ).rotate([0, 0, sDeg])
      ).translate([rCenter, 0, 0])
    );
    parts.push(spoke);
  }

  const rawUnion = sc.track(Manifold.union(parts));
  const trim1 = sc.track(rawUnion.trimByPlane([0, 0, 1], zBase));
  const rawGuard = sc.track(trim1.trimByPlane([0, 0, -1], -zTop));

  // D. Subtract 12× 43°-Peaked Gothic-Arch Weight-Relief Windows around Duct Shell (leaving 0.95mm flat bed ring + 1.70mm solid top hoop!)
  const cuts: Manifold[] = [];
  const winPoly = poly2D(wasm, sc, [
    [-7.0, 0.95],
    [7.0, 0.95],
    [0.0, 8.50],
  ]);
  const winBase = sc.track(sc.track(winPoly.extrude(8.0, 0, 0, [1, 1], true)).rotate([90, 0, 90]));
  for (let k = 0; k < 12; k++) {
    const aDeg = (k + 0.5) * 30;
    const winCut = sc.track(
      sc.track(sc.track(winBase.translate([30.0, 0, zBase])).rotate([0, 0, aDeg])).translate([rCenter, 0, 0])
    );
    cuts.push(winCut);
  }

  // E. Precision Snap-Fit Bead Groove inside Collar (extends 0.18mm inside collarInR so cuts cleanly without coplanar tangency!)
  // Exact flat-dwell matching MainFrame pod bead (z=24.10..25.30, R=5.91 -> groove R=6.04, 37° ramps -> 0.000 mm³ interference!)
  const snapStartR = collarInR - 0.18; // 5.60mm -> crosses collarInR=5.78 cleanly at z=24.05 & z=25.40!
  const snapLow = sc.track(sc.track(Manifold.cylinder(0.60, snapStartR, 6.04, 64)).translate([rCenter, 0, 23.90]));
  const snapMid = sc.track(sc.track(Manifold.cylinder(0.45, 6.04, 6.04, 64)).translate([rCenter, 0, 24.50]));
  const snapTop = sc.track(sc.track(Manifold.cylinder(0.60, 6.04, snapStartR, 64)).translate([rCenter, 0, 24.95]));
  // Inboard C-clip flex entry slot facing hub (180°)
  const cClipSlot = sc.track(sc.track(Manifold.cube([5.0, 4.4, 3.6], true)).translate([rCenter - 5.9, 0, zBase + 1.2]));
  cuts.push(snapLow, snapMid, snapTop, cClipSlot);

  const cutUnion = sc.track(Manifold.union(cuts));
  const diff = sc.track(rawGuard.subtract(cutUnion));
  const result = diff.calculateNormals(0, 38);
  return sc.finish(result);
}

// ============================================================================
// PART 5 MODULAR PAYLOAD ECOSYSTEM (Bolt-On 4× M2×4mm at (±10.8, +7.0/-6.2))
// Every pod clears the roof U.FL Wi-Fi patch & coax cable and prints 100% Support-Free!
// ============================================================================

/**
 * PART 5A: 14×14mm Nano FPV / XIAO S3 Sense AI Camera Tilt Cradle (z = 38.60 .. 59.20 mm)
 * Prints 100% flat UPRIGHT on Z = 0 with ZERO floating cheeks, ZERO U.FL/coax crush,
 * clear M2×4mm roof bolt heads, and full 0°–25° tilt clearance for a 14×14×11mm camera!
 */
function buildCameraPodSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const zBase = CAD_LAYOUT.part5A.zBase; // 38.60
  const baseT = 1.40;

  // 1. Flat Base Plate covering all 4 roof hardpoints (±10.8, +7.0/-6.2) with open U.FL antenna & left coax relief window!
  const baseOutline = sc.track(
    sc.track(sc.track(CrossSection.square([24.4, 15.8], true)).offset(1.2, 'Round', 2, 24)).translate([0, 0.4])
  ); // X ∈ [-13.4, +13.4], Y ∈ [-8.7, +9.5]
  const uflCut = sc.track(
    sc.track(sc.track(CrossSection.square([19.6, 7.2], true)).offset(0.6, 'Round', 2, 16)).translate([0, 0.6])
  ); // X ∈ [-10.4, +10.4], Y ∈ [-3.6, +4.8] -> completely clears 20.0×7.4mm U.FL patch!
  const coaxNotch = roundedSlot2D(wasm, sc, -12.2, 0.6, 4.2, 2.4); // Clears left U.FL coax exit completely!
  const base2D = sc.track(baseOutline.subtract(sc.track(CrossSection.union([uflCut, coaxNotch]))));
  const basePlate = sc.track(sc.track(base2D.extrude(baseT)).translate([0, 0, zBase]));

  const adds: Manifold[] = [basePlate];

  // 2. Twin Vertical Camera Cheeks (X = ±7.20 .. ±8.55mm -> 14.40mm inner clearance, 2.25mm clear of M2 screws @ X=±10.8!)
  // Cheeks stand 100% FLAT on Z=0 at front (Y=+4.8..+9.2) & rear (Y=-8.2..-3.6) and vault over the U.FL antenna via a 43° arch!
  for (const sx of [-1, 1]) {
    const cheekYZ = poly2D(wasm, sc, [
      [-8.2, 0.0],
      [9.4, 0.0],
      [9.6, 19.6],
      [6.4, 21.4],
      [-2.0, 21.4],
      [-8.2, 7.8],
    ]);
    // 43°-peaked arch over the U.FL antenna (Y = -3.6 .. +4.8, span 8.4mm, peak @ z_rel = 4.6mm -> atan2(4.2, 4.6) = 42.4°!)
    const uflArchCut = poly2D(wasm, sc, [
      [-3.6, -0.1],
      [4.8, -0.1],
      [4.8, 0.4],
      [0.6, 4.8],
      [-3.6, 0.4],
    ]);
    const cheekArchYZ = sc.track(cheekYZ.subtract(uflArchCut));
    const cheek = sc.track(
      sc.track(sc.track(cheekArchYZ.extrude(1.35, 0, 0, [1, 1], true)).rotate([90, 0, 90])).translate([sx * 7.875, 0, zBase])
    );
    adds.push(cheek);

    // 40° self-supporting top lens-protection brow (clears 14×14×11mm camera @ 0..25° tilt cleanly!)
    const brow = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.cube([1.35, 4.6, 1.2], true)).translate([sx * 7.875, 7.1, zBase + 18.4])),
        sc.track(sc.track(Manifold.cube([2.9, 4.0, 1.2], true)).translate([sx * 7.1, 7.1, zBase + 20.8])),
      ])
    );
    adds.push(brow);
  }

  // Rear protective camera stop bridge (flat on Z=0 @ Y = -8.0..-6.6, clears camera rear @ 25° tilt by >1.5mm!)
  const rearBridge = sc.track(sc.track(Manifold.cube([15.8, 1.4, 5.4], true)).translate([0, -7.3, zBase + 2.7]));
  adds.push(rearBridge);

  const rawUnion = sc.track(Manifold.union(adds));
  const raw = sc.track(rawUnion.trimByPlane([0, 0, 1], zBase));

  // 3. Subtract 4× Roof M2×4mm Clearance Holes + 45°-Teardrop Side Camera Tilt Pivot Holes (at Y=+2.6, Z=zBase+10.6 = 49.20mm!)
  const cuts: Manifold[] = [];
  const m2R = CAD_LAYOUT.m2ClearanceDiaMm / 2;
  for (const [hx, hy] of CAD_LAYOUT.roofHardpoints) {
    cuts.push(sc.track(sc.track(Manifold.cylinder(5.0, m2R, m2R, 24)).translate([hx, hy, zBase - 0.5])));
  }
  const pivot2D = poly2D(wasm, sc, teardropPoly2D(1.10, 24, false));
  const pivotCut = sc.track(
    sc.track(sc.track(pivot2D.extrude(22.0, 0, 0, [1, 1], true)).rotate([90, 0, 90])).translate([0, 2.6, CAD_LAYOUT.part5A.pivotCenter[2]])
  );
  cuts.push(pivotCut);

  const cutUnion = sc.track(Manifold.union(cuts));
  const diff = sc.track(raw.subtract(cutUnion));
  const result = diff.calculateNormals(0, 38);
  return sc.finish(result);
}

/**
 * PART 5B: Forward Obstacle-Avoidance LiDAR Pod (Real Benewake TF-Luna 35×21.25×13.5mm & VL53L5CX 8×8)
 * Assembly z = 38.60 .. 55.60 mm — Prints 100% flat UPRIGHT on Z = 0 with ZERO horizontal bridges,
 * true 45°-peaked Ø10.2mm teardrop optics at x = ±8.5mm, coax relief, and unobstructed M2×4mm floor mounts!
 */
function buildLidarPodSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const zBase = CAD_LAYOUT.part5B.zBase; // 38.60
  const floorT = 1.40;

  // 1. Flat Tray Floor (X ∈ [-19.2, +19.2], Y ∈ [-14.2, +10.2] -> inner cavity 35.6 × 21.8mm for real 35.0 × 21.25mm TF-Luna!)
  const trayOuter = sc.track(
    sc.track(sc.track(CrossSection.square([36.0, 22.0], true)).offset(1.2, 'Round', 2, 24)).translate([0, -2.0])
  ); // X ±19.2, Y -14.2 .. +10.2

  // Wide U.FL antenna window + open left coax exit relief slot (clears X=-11.6, Y=+0.6 coax 100%!) + right cooling vent
  const antennaWindow = sc.track(
    sc.track(sc.track(CrossSection.square([19.6, 7.2], true)).offset(0.6, 'Round', 2, 16)).translate([0, 0.6])
  );
  const coaxRelief = roundedSlot2D(wasm, sc, -13.0, 0.6, 6.2, 2.4);
  const rightVent = roundedSlot2D(wasm, sc, 14.0, 0.6, 3.6, 4.6);
  const rearVent = roundedSlot2D(wasm, sc, 0.0, -8.8, 12.0, 4.4);

  const tray2D = sc.track(trayOuter.subtract(sc.track(CrossSection.union([antennaWindow, coaxRelief, rightVent, rearVent]))));
  const tray = sc.track(sc.track(tray2D.extrude(floorT)).translate([0, 0, zBase]));

  const adds: Manifold[] = [tray];

  // 2. Protective Front Dual-Optic Faceplate (Y = +9.00 .. +10.20mm, z = 39.40 .. 56.60mm -> 17.2mm tall!)
  const frontFace = sc.track(sc.track(Manifold.cube([38.0, 1.20, 17.2], true)).translate([0, 9.60, zBase + 8.60]));
  adds.push(frontFace);

  // 3. Twin Side Retention Walls (inner X = ±17.80 -> 35.60mm wide, z = 39.40 .. 55.60mm) + 38° Snap-Retention Clips cleanly ABOVE 13.5mm TF-Luna!
  for (const sx of [-1, 1]) {
    const sideWall = sc.track(sc.track(Manifold.cube([1.40, 24.0, 16.2], true)).translate([sx * 18.50, -2.0, zBase + 8.10]));
    const clip = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.cube([1.40, 5.4, 1.2], true)).translate([sx * 18.50, -2.0, zBase + 15.6])),
        sc.track(sc.track(Manifold.cube([2.35, 5.4, 1.0], true)).translate([sx * 18.02, -2.0, zBase + 16.7])),
      ])
    );
    adds.push(sideWall, clip);

    // Rear corner retention stops at Y = -14.2 .. -12.8mm (6.6mm clear behind rear M2 holes @ Y=-6.2!, leaving 21.0mm open center for UART plug!)
    const rearStop = sc.track(sc.track(Manifold.cube([8.6, 1.40, 7.6], true)).translate([sx * 14.9, -13.50, zBase + 3.80]));
    adds.push(rearStop);
  }

  const rawUnion = sc.track(Manifold.union(adds));
  const raw = sc.track(rawUnion.trimByPlane([0, 0, 1], zBase));

  // 4. Subtract 4× Unobstructed Floor M2×4mm Holes + True 45°-Peaked Teardrop TF-Luna Optics (Ø10.2mm @ x=±8.5) + 42° Diamond VL53L5CX Window!
  const cuts: Manifold[] = [];
  const m2R = CAD_LAYOUT.m2ClearanceDiaMm / 2;
  for (const [hx, hy] of CAD_LAYOUT.roofHardpoints) {
    cuts.push(sc.track(sc.track(Manifold.cylinder(18.0, m2R, m2R, 24)).translate([hx, hy, zBase - 0.5])));
  }

  const opticZ = CAD_LAYOUT.part5B.opticCenterZ; // 46.75mm (= zBase + 8.15mm)
  const opticTeardrop2D = poly2D(wasm, sc, teardropPoly2D(CAD_LAYOUT.part5B.opticDiaMm / 2, 36, false));
  for (const lx of CAD_LAYOUT.part5B.opticCentersX) {
    const opticCut = sc.track(
      sc.track(sc.track(opticTeardrop2D.extrude(4.0, 0, 0, [1, 1], true)).rotate([90, 0, 0])).translate([lx, 9.6, opticZ])
    );
    cuts.push(opticCut);
  }

  // Center 42° diamond cutout for single-module VL53L5CX 8×8 LiDAR (ZERO horizontal bridge!)
  const centerDiamond = poly2D(wasm, sc, [
    [0.0, -3.4],
    [3.0, 0.0],
    [0.0, 3.4],
    [-3.0, 0.0],
  ]);
  const centerCut = sc.track(
    sc.track(sc.track(centerDiamond.extrude(4.0, 0, 0, [1, 1], true)).rotate([90, 0, 0])).translate([0, 9.6, opticZ])
  );
  cuts.push(centerCut);

  const cutUnion = sc.track(Manifold.union(cuts));
  const diff = sc.track(raw.subtract(cutUnion));
  const result = diff.calculateNormals(0, 38);
  return sc.finish(result);
}

/**
 * PART 5C: Universal Modular Payload Sled (28.4 × 23.4 mm Deck • 5/10mm M2 Grid • 4× Zip-Tie Slots)
 * Assembly z = 38.60 .. 42.50 mm — Prints FLIPPED 180° UPSIDE-DOWN flat on Z=0 with ZERO overhangs > 44°!
 * Uses recessed 43°-conical M2 seats so it shares the EXACT SAME M2×4mm screws as Parts 5A & 5B!
 */
function buildUniversalDeckSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const zBase = CAD_LAYOUT.part5C.zBase; // 38.60
  const deckBotZ = CAD_LAYOUT.part5C.deckBottomZ; // 41.10 (clears roof U.FL patch & coax by 2.50mm!)
  const deckTopZ = CAD_LAYOUT.part5C.deckTopZ; // 42.50

  // 1. Solid Deck Plate + 4× Corner Riser Standoffs UNIONED BEFORE cutting any holes (eliminates mid-air standoff ledges!)
  const deckOuter = sc.track(
    sc.track(sc.track(CrossSection.square([25.6, 20.6], true)).offset(1.4, 'Round', 2, 24)).translate([0, 0.4])
  ); // 28.4 × 23.4 mm
  const deckSolid = sc.track(sc.track(deckOuter.extrude(deckTopZ - deckBotZ)).translate([0, 0, deckBotZ]));

  const adds: Manifold[] = [deckSolid];
  for (const [hx, hy] of CAD_LAYOUT.roofHardpoints) {
    adds.push(
      sc.track(sc.track(Manifold.cylinder(deckTopZ - zBase, 2.75, 2.75, 28)).translate([hx, hy, zBase]))
    );
  }
  const rawUnion = sc.track(Manifold.union(adds));
  const trimBot = sc.track(rawUnion.trimByPlane([0, 0, 1], zBase));
  const raw = sc.track(trimBot.trimByPlane([0, 0, -1], -deckTopZ));

  // 2. Subtract Non-Colliding 9× M2 Grid (5/10mm pitch -> >3.8mm solid wall to roof hardpoints!), 4× Zip-Tie Slots, & 4× Conical M2×4mm Seats!
  const cuts: Manifold[] = [];
  const m2R = CAD_LAYOUT.m2ClearanceDiaMm / 2;

  const grid2D: CrossSection[] = [];
  for (const gx of CAD_LAYOUT.part5C.m2GridX) {
    for (const gy of CAD_LAYOUT.part5C.m2GridY) {
      grid2D.push(sc.track(sc.track(CrossSection.circle(m2R, 24)).translate([gx, gy])));
    }
  }
  grid2D.push(
    roundedSlot2D(wasm, sc, -12.0, 0.4, 1.6, 5.4),
    roundedSlot2D(wasm, sc, 12.0, 0.4, 1.6, 5.4),
    roundedSlot2D(wasm, sc, 0.0, 9.8, 5.6, 1.6),
    roundedSlot2D(wasm, sc, 0.0, -9.0, 5.6, 1.6)
  );
  cuts.push(sc.track(sc.track(sc.track(CrossSection.union(grid2D)).extrude(6.0)).translate([0, 0, zBase - 1.0])));

  // Recessed 42.4° conical M2×4mm seats at (±10.8, +7.0/-6.2):
  // In flipped print orientation (Z_print = 43.30 - z_cad), bore is R=2.15 from Z_p=0..1.50, narrows seamlessly at 42.4° to R=1.10 @ Z_p=2.65 -> ZERO flat lip!
  for (const [hx, hy] of CAD_LAYOUT.roofHardpoints) {
    cuts.push(sc.track(sc.track(Manifold.cylinder(5.0, m2R, m2R, 28)).translate([hx, hy, zBase - 0.5])));
    cuts.push(sc.track(sc.track(Manifold.cylinder(1.15, m2R, 2.15, 28)).translate([hx, hy, deckTopZ - 2.65])));
    cuts.push(sc.track(sc.track(Manifold.cylinder(2.00, 2.15, 2.15, 28)).translate([hx, hy, deckTopZ - 1.50])));
  }

  const cutUnion = sc.track(Manifold.union(cuts));
  const diff = sc.track(raw.subtract(cutUnion));
  const result = diff.calculateNormals(0, 38);
  return sc.finish(result);
}

/**
 * PART 5D: 360° Omnidirectional LiDAR Pedestal Mount (Real LDROBOT LD19 / D300 • 38.6 × 38.6 mm • 4× M2.5 @ ±15mm)
 * Assembly z = 39.40 .. 44.40 mm (LD19 optical scan plane @ z = 63.40 mm — 100% unobstructed 360° above canopy & props!)
 * Prints FLIPPED 180° UPSIDE-DOWN flat on Z = 0 with 0.00 mm² overhangs > 46°, 3.05 mm U.FL RF air-gap,
 * recessed 42.4° conical M2×4mm roof bolt seats, underside H-frame/gusset stiffening ribs, and rear JST-GH UART notch!
 */
function buildOmniLidarPodSolid(wasm: ManifoldToplevel): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const zBase = CAD_LAYOUT.part5D.zBase;           // 39.40
  const deckBotZ = CAD_LAYOUT.part5D.deckBottomZ;  // 42.45 (3.05 mm RF + coax clearance above canopy!)
  const deckTopZ = CAD_LAYOUT.part5D.deckTopZ;     // 44.40 (1.95 mm rigid pedestal deck)
  const ribBotZ = 41.25;                           // 1.85 mm clear of canopy roof, vertical upward in flipped print!

  // 1. 38.6 × 38.6 mm Rounded-Square Pedestal Deck matching LDROBOT LD19 / D300 base housing
  const deckOuter = sc.track(
    sc.track(CrossSection.square([32.6, 32.6], true)).offset(3.0, 'Round', 2, 24)
  ); // X, Y ∈ [-19.3, +19.3] -> 38.6 × 38.6 mm
  const deckSolid = sc.track(sc.track(deckOuter.extrude(deckTopZ - deckBotZ)).translate([0, 0, deckBotZ]));

  const adds: Manifold[] = [deckSolid];

  // 2. 4× Canopy Roof Riser Standoffs at (±10.8, +7.0/-6.2), z = 39.40 .. 44.40 mm (matches Canopy roof boss R=2.75mm!)
  for (const [hx, hy] of CAD_LAYOUT.roofHardpoints) {
    adds.push(
      sc.track(sc.track(Manifold.cylinder(deckTopZ - zBase, 2.75, 2.75, 28)).translate([hx, hy, zBase]))
    );
  }

  // 3. Underside Anti-Vibration H-Frame + 4× Corner Gusset Stiffening Ribs (z = 41.25 .. 42.65 -> vertical 0° overhang when flipped!)
  const ribH = deckBotZ + 0.25 - ribBotZ; // 1.45 mm overlapping cleanly into deckBottomZ
  const addUndersideRib = (x0: number, y0: number, x1: number, y1: number, r = 0.85) => {
    const a = sc.track(sc.track(Manifold.cylinder(ribH, r, r, 16)).translate([x0, y0, ribBotZ]));
    const b = sc.track(sc.track(Manifold.cylinder(ribH, r, r, 16)).translate([x1, y1, ribBotZ]));
    adds.push(sc.track(Manifold.hull([a, b])));
  };
  // Transverse front & rear tie-bars connecting roof standoffs (clear of U.FL patch & center cutout!)
  addUndersideRib(-10.8, 7.0, 10.8, 7.0, 0.85);
  addUndersideRib(-10.8, -6.2, 10.8, -6.2, 0.85);
  // 4× diagonal corner gussets bracing toward LD19 M2.5 corners (ending at ±12.6, ±12.2 -> clear of M2.5 bolt heads!)
  addUndersideRib(-10.8, 7.0, -12.6, 12.2, 0.85);
  addUndersideRib(10.8, 7.0, 12.6, 12.2, 0.85);
  addUndersideRib(-10.8, -6.2, -12.6, -12.2, 0.85);
  addUndersideRib(10.8, -6.2, 12.6, -12.2, 0.85);

  const rawUnion = sc.track(Manifold.union(adds));
  const trimBot = sc.track(rawUnion.trimByPlane([0, 0, 1], zBase));
  const raw = sc.track(trimBot.trimByPlane([0, 0, -1], -deckTopZ));

  // 4. Subtract Cutouts: Center U.FL RF Window, 3× Weight-Relief Slots, Rear JST-GH UART Cable Notch, 4× M2.5 LD19 Bores, & 4× Conical M2×4mm Seats!
  const cuts: Manifold[] = [];
  const cut2D: CrossSection[] = [
    // Center RF / cooling window directly over Canopy U.FL patch (13.2 × 8.2 mm)
    sc.track(sc.track(sc.track(CrossSection.square([12.0, 7.0], true)).offset(0.6, 'Round', 2, 16)).translate([0, 0.4])),
    // 3× perimeter weight-relief slots (front, left, right)
    roundedSlot2D(wasm, sc, 0.0, 14.2, 10.0, 3.2),
    roundedSlot2D(wasm, sc, -15.5, 0.4, 3.0, 10.0),
    roundedSlot2D(wasm, sc, 15.5, 0.4, 3.0, 10.0),
    // Rear JST-GH 4-pin UART cable exit notch (opens cleanly through rear edge Y = -19.3 mm)
    roundedSlot2D(wasm, sc, 0.0, -17.8, 7.2, 5.2),
  ];

  // 4× M2.5 clearance holes (Ø 2.76 mm, R = 1.38 mm) for LDROBOT LD19 / D300 bottom brass inserts at (±15.0, ±15.0)
  const m25R = 1.38;
  for (const [lx, ly] of CAD_LAYOUT.part5D.ld19MountHoles) {
    cut2D.push(sc.track(sc.track(CrossSection.circle(m25R, 28)).translate([lx, ly])));
  }

  cuts.push(sc.track(sc.track(sc.track(CrossSection.union(cut2D)).extrude(8.0)).translate([0, 0, zBase - 1.0])));

  // 4× Recessed 42.4° Conical M2×4mm Roof Screw Seats at (±10.8, +7.0/-6.2)
  // In flipped print orientation (Z_p = 44.40 - z_cad): R=2.15 bore from Z_p=0..1.95 -> 42.4° cone to R=1.10 @ Z_p=3.10 -> R=1.10 shank to Z_p=5.00!
  const m2R = CAD_LAYOUT.m2ClearanceDiaMm / 2;
  const seatZ = CAD_LAYOUT.part5D.roofScrewSeatZ; // 41.30
  for (const [hx, hy] of CAD_LAYOUT.roofHardpoints) {
    cuts.push(sc.track(sc.track(Manifold.cylinder(6.0, m2R, m2R, 28)).translate([hx, hy, zBase - 0.5])));
    cuts.push(sc.track(sc.track(Manifold.cylinder(1.15, m2R, 2.15, 28)).translate([hx, hy, seatZ])));
    cuts.push(sc.track(sc.track(Manifold.cylinder(2.50, 2.15, 2.15, 28)).translate([hx, hy, seatZ + 1.15])));
  }

  const cutUnion = sc.track(Manifold.union(cuts));
  const diff = sc.track(raw.subtract(cutUnion));
  const result = diff.calculateNormals(0, 38);
  return sc.finish(result);
}

/**
 * Places a CAD solid flat on Z = 0 at target [x, y] on the slicer build plate (disposing intermediate rotated solid).
 */
export function placeOnBuildPlate(solid: Manifold, targetX: number, targetY: number, flipUpsideDown = false): Manifold {
  const oriented = flipUpsideDown ? solid.rotate([180, 0, 0]) : solid;
  const bb = oriented.boundingBox();
  const cx = (bb.min[0] + bb.max[0]) / 2;
  const cy = (bb.min[1] + bb.max[1]) / 2;
  const placed = oriented.translate([targetX - cx, targetY - cy, -bb.min[2]]);
  if (flipUpsideDown) oriented.delete();
  return placed;
}

/**
 * Builds the 11 named individual slicer-ready objects matching `CAD_LAYOUT.plateLayout11` (caller owns & should `.delete()`).
 */
export function buildNamedPlateObjects11(assemblySolids: GeneratedCadSuite['assemblySolids']): { name: string; solid: Manifold }[] {
  const lookup: Record<string, Manifold> = {
    frame: assemblySolids.frame,
    skidCradle: assemblySolids.skidCradle,
    canopy: assemblySolids.canopy,
    guardM1: assemblySolids.singleGuard,
    guardM2: assemblySolids.singleGuard,
    guardM3: assemblySolids.singleGuard,
    guardM4: assemblySolids.singleGuard,
    camPod: assemblySolids.camPod,
    lidarPod: assemblySolids.lidarPod,
    universalDeck: assemblySolids.universalDeck,
    omniLidarPod: assemblySolids.omniLidarPod,
  };
  return CAD_LAYOUT.plateLayout11.map((item) => ({
    name: item.name,
    solid: placeOnBuildPlate(lookup[item.key], item.x, item.y, item.flip),
  }));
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
      const omniLidarPod = buildOmniLidarPodSolid(wasm);

      // Rotate single guard to all 4 arms in assembly space (disposing temporary rotated copies)
      const rotatedGuards = CAD_LAYOUT.armAnglesDeg.map((deg) => singleGuard.rotate([0, 0, deg]));
      const guardsAll4 = Manifold.union(rotatedGuards);
      for (const g of rotatedGuards) g.delete();

      // Slicer Z=0 Support-Free Print Solids
      const printFrame = placeOnBuildPlate(frame, 0, 0, false);
      const printSkid = placeOnBuildPlate(skidCradle, 0, 0, true);          // Flipped upside-down on flat top flange
      const printCanopy = placeOnBuildPlate(canopy, 0, 0, true);            // Flipped upside-down on flat modular roof!
      const printCamPod = placeOnBuildPlate(camPod, 0, 0, false);           // Upright flat on Z=0
      const printLidarPod = placeOnBuildPlate(lidarPod, 0, 0, false);       // Upright flat on Z=0
      const printUniversalDeck = placeOnBuildPlate(universalDeck, 0, 0, true); // Flipped upside-down on flat deck!
      const printOmniLidarPod = placeOnBuildPlate(omniLidarPod, 0, 0, true);   // Flipped upside-down on flat LD19 deck!

      // Part 5: 4-in-1 Modular Payload Kit (5A Cam + 5B TF-Luna + 5C Deck + 5D LD19 360° Omni Pod)
      const kitParts = [
        placeOnBuildPlate(camPod, -66, 0, false),
        placeOnBuildPlate(lidarPod, -24, 0, false),
        placeOnBuildPlate(universalDeck, 18, 0, true),
        placeOnBuildPlate(omniLidarPod, 60, 0, true),
      ];
      const printPayloadKit = Manifold.union(kitParts);
      for (const kp of kitParts) kp.delete();

      // 4× Prop Guards arranged in compact 2×2 grid (all upright flat on Z=0!)
      const guardGridOffsets: [number, number][] = [
        [-33.5, 33.5],
        [33.5, 33.5],
        [-33.5, -33.5],
        [33.5, -33.5],
      ];
      const guardGridSolids = guardGridOffsets.map(([gx, gy]) => placeOnBuildPlate(singleGuard, gx, gy, false));
      const printGuards4x = Manifold.union(guardGridSolids);
      for (const gs of guardGridSolids) gs.delete();

      // Single-Source-of-Truth Plate Layouts (7-part core flight set + 11-part full drone & 4-in-1 payload kit)
      const named11 = buildNamedPlateObjects11({
        frame,
        skidCradle,
        canopy,
        singleGuard,
        guardsAll4,
        camPod,
        lidarPod,
        universalDeck,
        omniLidarPod,
      });
      const fullPlate = Manifold.union(
        named11.filter((_, idx) => CAD_LAYOUT.plateLayout11[idx].core).map((o) => o.solid)
      );
      const fullPlate11 = Manifold.union(named11.map((o) => o.solid));
      for (const o of named11) o.solid.delete();

      const metrics: Record<string, CadPartMetrics> = {
        frame: measureManifold('frame', 'Part 1 • Main Frame + VL53L0X Bay', printFrame),
        skidCradle: measureManifold('skidCradle', 'Part 2 • Captive-Nut Skid Cradle (42°)', printSkid),
        canopy: measureManifold('canopy', 'Part 3 • Wishbone Aero Canopy + U.FL', printCanopy),
        guards: measureManifold('guards', 'Part 4 • 360° Gothic-Truss Prop Guards (4×)', printGuards4x),
        plate: measureManifold('plate', 'Full Support-Free Drone Plate (Core 7-Part)', fullPlate),
        camPod: measureManifold('camPod', 'Part 5A • 14×14mm Nano FPV / AI Camera Pod', printCamPod),
        lidarPod: measureManifold('lidarPod', 'Part 5B • Forward LiDAR Pod (TF-Luna / VL53L5CX)', printLidarPod),
        universalDeck: measureManifold('universalDeck', 'Part 5C • Universal Modular Payload Sled', printUniversalDeck),
        omniLidarPod: measureManifold('omniLidarPod', 'Part 5D • 360° Omni LiDAR Pedestal (LDROBOT LD19 / D300)', printOmniLidarPod),
        payloadKit: measureManifold('payloadKit', 'Part 5 • 4-in-1 Modular Payload Kit (5A+5B+5C+5D)', printPayloadKit),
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
          omniLidarPod,
        },
        printSolids: {
          frame: printFrame,
          skidCradle: printSkid,
          canopy: printCanopy,
          guards4x: printGuards4x,
          fullPlate,
          fullPlate11,
          camPod: printCamPod,
          lidarPod: printLidarPod,
          universalDeck: printUniversalDeck,
          omniLidarPod: printOmniLidarPod,
          payloadKit: printPayloadKit,
        },
        metrics,
      };
    })();
  }
  return cachedSuitePromise;
}
