import initManifold, { type Manifold, type ManifoldToplevel, type CrossSection, type Vec2 } from 'manifold-3d';
import {
  DEFAULT_CAD_PARAMS,
  computeDerivedCadLayout,
  isDefaultCadParams,
  sanitizeCadParams,
  sanitizeCustomPropSpec,
  type CadDesignParams,
  type CustomPropSpec,
  type DerivedCadLayout,
} from './cadParams.ts';

export {
  DEFAULT_CAD_PARAMS,
  DEFAULT_CAD_HARDWARE,
  CAD_DESIGN_PRESETS,
  computeDerivedCadLayout,
  isDefaultCadParams,
  isDefaultCadHardware,
  sanitizeCadParams,
  sanitizeCadHardware,
  sanitizeCustomPropSpec,
  type CadDesignParams,
  type CadHardwareParams,
  type CadPresetSpec,
  type CustomPropSpec,
  type DerivedCadLayout,
  type FrameStyle,
  type GuardArchCount,
  type MotorMountType,
  type PropBladeCount,
  type PropProfile,
} from './cadParams.ts';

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

export interface PlatePlacement {
  key: string;
  name: string;
  x: number;
  y: number;
  flip: boolean;
  core: boolean;
}

export interface GeneratedCadSuite {
  wasm: ManifoldToplevel;
  /** Active parametric design settings used to synthesize this suite */
  params: CadDesignParams;
  /** Coordinated derived Z-Up dimensions for all 5 parts & electronics */
  layout: DerivedCadLayout;
  /** Non-overlapping 11-part slicer build-plate placements centered around (0, 0) */
  plateLayout: readonly PlatePlacement[];
  /** True only for the singleton stock suite cached by `generateDroneCadSuite()` */
  isCachedDefault?: boolean;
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
 * PART 1/4: Support-Free Parametric Unibody X-Frame + Optional VL53L0X Prow + Coreless / Brushless Mounts (0.2mm Hyper PLA)
 * Assembly Z-span: z = layout.frameBottomZ .. layout.motorPodTopZ (Entire underside 100% flat -> prints UPRIGHT on Z=0!)
 */
function buildMainFrameSolid(wasm: ManifoldToplevel, layout: DerivedCadLayout): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const p = layout.params;
  const isBrushless = p.motorMountType === 'brushless';
  const armLen = layout.armLengthMm;             // stock 55.0
  const z0 = layout.frameBottomZ;                // stock 13.50
  const plateH = layout.framePlateTopZ - z0;     // stock 2.40
  const podH = layout.motorPodTopZ - z0;         // stock 12.20 (coreless) or plateH + 1.4 (brushless)
  const podOuterR = layout.motorPodOuterR;       // stock 5.65 (coreless) or 7.1/8.6 (brushless)
  const podInnerR = layout.motorPodInnerR;       // stock 4.30 (coreless) or 2.1 (brushless C-clip)
  const halfTipW = p.armWidthMm / 2;             // stock 2.75
  const halfRootW = Math.max(4.0, halfTipW + 1.25); // stock 4.0
  const filletR = p.armFilletMm;                 // stock 3.8

  // 1. 2D Unibody Silhouette with Clipper2 C1 Tangential Concave Fillets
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

  const rearTail = sc.track(sc.track(CrossSection.square([10.4, 3.6], true)).translate([0, -l - 0.8]));
  const rawSilhouettes: CrossSection[] = [hubOctagon, rearTail];

  if (p.includeVl53l0xProw) {
    // Front aerodynamic VL53L0X ToF Altitude Sensor Prow (+Y Front, flat top seat @ framePlateTopZ)
    const noseProw = poly2D(wasm, sc, [
      [-7.6, l - 1.2],
      [7.6, l - 1.2],
      [7.0, l + 5.2],
      [4.0, l + 8.6],
      [-4.0, l + 8.6],
      [-7.0, l + 5.2],
    ]);
    rawSilhouettes.push(noseProw);
  }

  const armAnglesDeg = [45, 135, -45, -135];
  for (const deg of armAnglesDeg) {
    const armPoly = sc.track(
      poly2D(wasm, sc, [
        [12.0, -halfRootW],
        [armLen, -halfTipW],
        [armLen, halfTipW],
        [12.0, halfRootW],
      ]).rotate(deg)
    );
    const podCircle = sc.track(sc.track(sc.track(CrossSection.circle(podOuterR, 64)).translate([armLen, 0])).rotate(deg));
    rawSilhouettes.push(armPoly, podCircle);
  }

  const u0 = sc.track(CrossSection.union(rawSilhouettes));
  const u1 = sc.track(u0.offset(filletR, 'Round', 2, 56));
  const u2 = sc.track(u1.offset(-filletR, 'Round', 2, 56));
  const u3 = sc.track(u2.offset(-0.8, 'Round', 2, 32));
  const u4 = sc.track(u3.offset(0.8, 'Round', 2, 32));
  const union2D = sc.track(u4.simplify(1e-4));

  // 2. Precision 2D Cutouts in Main Plate
  const cutouts2D: CrossSection[] = [];

  if (p.frameStyle === 'honeycomb') {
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
  }

  // Left & Right Battery Strap Slots (x = ±16.0mm, 1.8mm × 8.4mm rounded slots)
  for (const sx of [-16.0, 16.0]) {
    cutouts2D.push(roundedSlot2D(wasm, sc, sx, 0, 1.8, 8.4));
  }

  if (p.includeVl53l0xProw) {
    // Downward-Facing VL53L0X ToF Optical Viewport (Ø 5.2mm) + 2× M2 Self-Tap Mount Holes at y=+23.2 + I2C Cable Slot at y=+18.8
    cutouts2D.push(sc.track(sc.track(CrossSection.circle(2.6, 36)).translate([0, 23.2])));
    cutouts2D.push(sc.track(sc.track(CrossSection.circle(0.88, 24)).translate([-4.6, 23.2])));
    cutouts2D.push(sc.track(sc.track(CrossSection.circle(0.88, 24)).translate([4.6, 23.2])));
    cutouts2D.push(roundedSlot2D(wasm, sc, 0, 18.8, 3.4, 1.5));
  }

  // Per-arm wire pass-through slots, parametric elliptical weight-relief cutouts, and motor bores
  // In Brushless mode, widen the center spine channel & root slot to fit 3× 26–28AWG 3-phase U/V/W leads side-by-side!
  const blTrenchW = Math.min(2.25, Math.max(1.65, p.armWidthMm - 3.6));
  const blRibHalfW = 0.38;
  const blRibCenterY = blTrenchW / 2 + blRibHalfW;
  const blRibOuterY = blRibCenterY + blRibHalfW;
  const blSlotW = Math.min(2.35, Math.max(1.75, blTrenchW + 0.10));

  const maxEllipR = armLen - podOuterR - 6.0;
  for (const deg of armAnglesDeg) {
    const rad = (deg * Math.PI) / 180;
    cutouts2D.push(
      sc.track(
        roundedSlot2D(wasm, sc, 24.0, 0, isBrushless ? 3.2 : 3.0, isBrushless ? blSlotW : 1.5).rotate(deg)
      )
    );
    if (p.frameStyle === 'honeycomb') {
      for (let rPos = 30.2; rPos <= maxEllipR + 1e-4; rPos += 8.0) {
        const t = (rPos - 12.0) / Math.max(1.0, armLen - 12.0);
        const localHalfW = halfRootW + (halfTipW - halfRootW) * t;
        if (!isBrushless) {
          if (localHalfW >= 2.65) {
            const ellipY = localHalfW >= 3.15 ? 2.04 : 1.84;
            const ellipRy = localHalfW >= 3.15 ? 0.42 : 0.28;
            for (const side of [-1, 1]) {
              const wHole = sc.track(poly2D(wasm, sc, ellipsePoly(rPos, side * ellipY, 2.7, ellipRy, 0, 24)).rotate(deg));
              cutouts2D.push(wHole);
            }
          }
        } else if (localHalfW >= blRibOuterY + 1.45) {
          const ellipRy = Math.min(0.36, (localHalfW - blRibOuterY - 1.0) * 0.5);
          const ellipY = blRibOuterY + 0.35 + ellipRy;
          for (const side of [-1, 1]) {
            const wHole = sc.track(poly2D(wasm, sc, ellipsePoly(rPos, side * ellipY, 2.6, ellipRy, 0, 24)).rotate(deg));
            cutouts2D.push(wHole);
          }
        }
      }
    }
    const mx = Math.cos(rad) * armLen;
    const my = Math.sin(rad) * armLen;
    cutouts2D.push(sc.track(sc.track(CrossSection.circle(podInnerR, 64)).translate([mx, my])));
  }

  const cutUnion2D = sc.track(CrossSection.union(cutouts2D));
  const plateProfile = sc.track(union2D.subtract(cutUnion2D));
  const basePlate = sc.track(sc.track(plateProfile.extrude(plateH)).translate([0, 0, z0]));

  // 3. Upward Structural Features (All seated 100% on solid basePlate -> 0.00 mm² flat overhangs!)
  const addParts: Manifold[] = [basePlate];

  for (const deg of armAnglesDeg) {
    // Motor pod shell (coreless press-fit cup OR stiffened brushless flange pad)
    const podOuter = sc.track(
      sc.track(sc.track(Manifold.cylinder(podH, podOuterR, podOuterR, 64)).translate([armLen, 0, z0])).rotate([0, 0, deg])
    );
    addParts.push(podOuter);

    const rRibEnd = armLen - podOuterR + 1.25; // stock 55.0 - 5.65 + 1.25 = 50.60

    if (!isBrushless) {
      // Upper Prop-Guard Snap Retention Bead (single seam-free revolved trapezoid, 30° ramps, peak R = podOuterR + 0.26)
      const beadZ0 = z0 + podH - 1.60; // stock z0 + 10.60 = 24.10
      const bead2D = poly2D(wasm, sc, [
        [Math.max(1.0, podOuterR - 0.50), beadZ0],
        [podOuterR, beadZ0],
        [podOuterR + 0.26, beadZ0 + 0.45],
        [podOuterR + 0.26, beadZ0 + 0.80],
        [podOuterR, beadZ0 + 1.20],
        [Math.max(1.0, podOuterR - 0.50), beadZ0 + 1.20],
      ]);
      const podBead = sc.track(
        sc.track(sc.track(Manifold.revolve(bead2D, 64)).translate([armLen, 0, 0])).rotate([0, 0, deg])
      );
      addParts.push(podBead);

      // Twin Continuous T-Stiffening Ribs transitioning into Twin 45° Buttress Gussets flanking the center wire channel!
      const gussetTop = Math.max(2.2, Math.min(9.2, podH - plateH - 0.6)); // stock 9.2
      const rKnee = Math.max(28.5, rRibEnd - (gussetTop - 1.8)); // stock 43.2
      for (const side of [-1, 1]) {
        const ribGussetXZ = poly2D(wasm, sc, [
          [26.0, 0.0],
          [rRibEnd, 0.0],
          [rRibEnd, gussetTop],
          [rKnee, 1.8],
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
    } else {
      // Brushless Mode: Twin T-Stiffening Ribs spaced cleanly around the widened 3-phase U/V/W wire trench!
      const ribH = 1.45;
      const rBlEnd = Math.max(29.0, armLen - podOuterR + 1.0);
      for (const side of [-1, 1]) {
        const ribXZ = poly2D(wasm, sc, [
          [26.0, 0.0],
          [rBlEnd, 0.0],
          [rBlEnd, ribH],
          [27.6, ribH],
        ]);
        const ribSolid = sc.track(
          sc.track(
            sc.track(
              sc.track(ribXZ.extrude(blRibHalfW * 2, 0, 0, [1, 1], true)).rotate([90, 0, 0])
            ).translate([0, side * blRibCenterY, z0 + plateH - 0.05])
          ).rotate([0, 0, deg])
        );
        addParts.push(ribSolid);
      }
    }
  }

  // Four Integrated M2 PCB Standoff Bosses at (±13.5, ±14.5), rising from plate top to frameStandoffTopZ
  const standoffBossH = layout.frameStandoffTopZ - (z0 + plateH) + 0.05; // stock 2.15
  for (const [sx, sy] of layout.m2MountCoords) {
    const boss = sc.track(
      sc.track(Manifold.cylinder(standoffBossH, 2.55, 2.10, 36)).translate([sx, sy, z0 + plateH - 0.05])
    );
    addParts.push(boss);
  }

  // Crisp Raised Directional Nose Chevron ▲ (on VL53L0X prow if enabled, or on front hub lip if prow disabled)
  const chevBaseY = p.includeVl53l0xProw ? l + 6.9 : l - 3.6;
  const chevPoly = poly2D(wasm, sc, [
    [-2.0, chevBaseY],
    [0.0, chevBaseY + 1.5],
    [2.0, chevBaseY],
    [1.1, chevBaseY],
    [0.0, chevBaseY + 0.75],
    [-1.1, chevBaseY],
  ]);
  addParts.push(sc.track(sc.track(chevPoly.extrude(0.42)).translate([0, 0, z0 + plateH])));

  // Raised Motor Index Tally Bars (1..4 strokes near arm roots, placed solidly on plate at r = 15.2mm clear of standoffs)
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

  // 4. Precision 3D Subtractions (Bores, Chamfers, Split Clamp / Brushless 4×M2 Pattern, Wire Trench, M2 Stack Holes)
  const subParts: Manifold[] = [];

  for (const deg of armAnglesDeg) {
    // Center Bore + 0.38mm Bottom Elephant-Foot Relief
    const bottomElephantRelief = sc.track(
      sc.track(sc.track(Manifold.cylinder(0.40, podInnerR + 0.38, podInnerR, 64)).translate([armLen, 0, z0 - 0.02])).rotate([0, 0, deg])
    );
    const mainBore = sc.track(
      sc.track(sc.track(Manifold.cylinder(podH + 0.4, podInnerR, podInnerR, 64)).translate([armLen, 0, z0 - 0.2])).rotate([0, 0, deg])
    );
    subParts.push(bottomElephantRelief, mainBore);

    if (!isBrushless) {
      // Top Lead-In Funnel
      const topFunnel = sc.track(
        sc.track(sc.track(Manifold.cylinder(0.70, podInnerR, podInnerR + 0.70, 64)).translate([armLen, 0, layout.motorPodTopZ - 0.65])).rotate([0, 0, deg])
      );

      // Outboard Split-Clamp Flexion Slit (1.25mm wide through outer wall)
      const flexSlit = sc.track(
        sc.track(sc.track(Manifold.cube([5.0, 1.25, podH + 1.0], true)).translate([armLen + podOuterR - 1.45, 0, z0 + podH / 2])).rotate([0, 0, deg])
      );

      // Twin Vertical Cooling Vents cutting LEFT & RIGHT (±Y) Pod Flanks (43° teardrop peak -> 100% support-free!)
      const ventZ = z0 + plateH + 0.60; // stock z0 + 3.0
      const ventH = Math.max(1.8, Math.min(5.2, podH - plateH - 4.6)); // stock 5.2
      if (ventH >= 1.8) {
        const ventProfile = poly2D(wasm, sc, [
          [-0.60, 0.0],
          [0.60, 0.0],
          [0.60, ventH],
          [0.0, ventH + 0.65],
          [-0.60, ventH],
        ]);
        const sideVentCut = sc.track(
          sc.track(
            sc.track(
              sc.track(ventProfile.extrude(podOuterR * 2 + 1.7, 0, 0, [1, 1], true)).rotate([90, 0, 0])
            ).translate([armLen, 0, ventZ])
          ).rotate([0, 0, deg])
        );
        subParts.push(sideVentCut);
      }

      // Open-Top Spine Motor Wire Trench (stops cleanly before podOuter wall)
      const rTrenchStart = 24.375;
      const rTrenchEnd = armLen - podOuterR - 0.225; // stock 55.0 - 5.65 - 0.225 = 49.125 (len=24.75, cx=36.75!)
      const trenchLen = Math.max(4.0, rTrenchEnd - rTrenchStart);
      const trenchCx = (rTrenchStart + rTrenchEnd) / 2;
      const wireTrench = sc.track(
        sc.track(sc.track(Manifold.cube([trenchLen, 1.30, 1.30], true)).translate([trenchCx, 0, z0 + plateH - 0.45])).rotate([0, 0, deg])
      );

      // 43°-Peaked Teardrop Pod Wire Entry Tunnel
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
            sc.track(entryArch.extrude(p.motorPodWallMm + 2.85, 0, 0, [1, 1], true)).rotate([90, 0, 90])
          ).translate([armLen - podOuterR + 0.85, 0, z0])
        ).rotate([0, 0, deg])
      );

      subParts.push(topFunnel, flexSlit, wireTrench, podWireEntry);
    } else {
      // Brushless 4× M2 Mounting Pattern on BCD 9.0mm (1102/1103/1104) or 12.0mm (1204/1404) at 45°/135°/225°/315°!
      const bcdR = p.brushlessBcdMm / 2;
      const blM2R = 1.10;
      for (const bDeg of [45, 135, 225, 315]) {
        const bRad = (bDeg * Math.PI) / 180;
        const bx = armLen + Math.cos(bRad) * bcdR;
        const by = Math.sin(bRad) * bcdR;
        const bHole = sc.track(
          sc.track(sc.track(Manifold.cylinder(podH + 0.6, blM2R, blM2R, 28)).translate([bx, by, z0 - 0.3])).rotate([0, 0, deg])
        );
        const bChamf = sc.track(
          sc.track(sc.track(Manifold.cylinder(0.35, blM2R + 0.35, blM2R, 28)).translate([bx, by, z0 - 0.02])).rotate([0, 0, deg])
        );
        subParts.push(bHole, bChamf);
      }

      // Open-Top 3-Phase Brushless Wire Trench along arm (widened to fit 3× 26–28AWG U/V/W leads side-by-side!)
      const rTrenchStart = 24.375;
      const rTrenchEnd = Math.max(28.5, armLen - podOuterR - 0.7);
      const wireTrench = sc.track(
        sc.track(
          sc.track(Manifold.cube([rTrenchEnd - rTrenchStart, blTrenchW, 1.30], true)).translate([(rTrenchStart + rTrenchEnd) / 2, 0, z0 + plateH - 0.45])
        ).rotate([0, 0, deg])
      );
      subParts.push(wireTrench);
    }
  }

  // Four Clean Ø 2.20 mm M2 Clearance Through-Holes + 45° Lead-In Chamfers
  const m2R = layout.m2ClearanceDiaMm / 2;
  const m2BoreH = plateH + p.standoffGapMm + 0.70; // stock 5.20
  for (const [sx, sy] of layout.m2MountCoords) {
    const m2Bore = sc.track(sc.track(Manifold.cylinder(m2BoreH, m2R, m2R, 28)).translate([sx, sy, z0 - 0.3]));
    const topChamfer = sc.track(sc.track(Manifold.cylinder(0.45, m2R, m2R + 0.45, 28)).translate([sx, sy, layout.frameStandoffTopZ - 0.40]));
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
 * PART 2/4: Support-Free Parametric Captive-Nut Battery Cage & <= 42.8° A-Frame Landing Skids (0.2mm Hyper PLA)
 * Assembly Z-span: z = 0.00 .. layout.skidTopZ (Top flange 100% flat -> flips 180° onto Z=0 with ZERO bridges!)
 */
function buildSkidCradleSolid(wasm: ManifoldToplevel, layout: DerivedCadLayout): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const zTop = layout.skidTopZ;                        // stock 13.50
  const flangeT = 1.40;
  const nutBossBotZ = layout.skidNutPocketBottomZ;     // stock 10.65
  const nutSeatZ = layout.skidNutSeatZ;                // stock 12.60
  const bayHalfX = layout.lipoCavity.innerHalfX;       // stock 13.30
  const wallOuterX = bayHalfX + 1.50;                  // stock 14.80
  const wallCenterX = bayHalfX + 0.75;                 // stock 14.05
  const frontStopInnerY = layout.lipoCavity.frontStopInnerY; // stock 20.00

  // 1. Open-Center Perimeter Mounting Flange (flat top @ zTop!)
  const midFlangeW = Math.max(29.6, wallOuterX * 2);   // stock 29.6
  const midFlange = sc.track(CrossSection.square([midFlangeW, 25.0], true));

  const fbYMin = 12.6;
  const fbYMax = Math.max(18.0, frontStopInnerY + 2.6); // stock 22.6
  const fbW = Math.max(27.2, wallOuterX * 2 - 2.4);     // stock 27.2
  const fbH = Math.max(2.0, fbYMax - fbYMin - 2.4);     // stock 7.6
  const fbCy = (fbYMin + fbYMax) / 2;                   // stock 17.6
  const frontBridgeFlange = sc.track(
    sc.track(sc.track(CrossSection.square([fbW, fbH], true)).offset(1.2, 'Round', 2, 20)).translate([0, fbCy])
  );

  const rtW = Math.max(27.0, wallOuterX * 2 - 2.6);     // stock 27.0
  const rearTieFlange = sc.track(
    sc.track(sc.track(CrossSection.square([rtW, 3.6], true)).offset(1.0, 'Round', 2, 16)).translate([0, -14.5])
  );

  // Adaptive primary-strut shoulder anchor (at stock wallOuterX=14.8 -> px=16.6; widens cleanly for 30–34mm battery bays!)
  const primaryAnchorX = Math.max(16.6, wallOuterX - 0.35);
  const primaryAnchorY = 17.0;

  const flangeShapes: CrossSection[] = [midFlange, frontBridgeFlange, rearTieFlange];
  for (const [mx, my] of layout.m2MountCoords) {
    flangeShapes.push(sc.track(sc.track(CrossSection.circle(3.55, 32)).translate([mx, my])));
  }
  if (wallOuterX > 15.0) {
    // Extend flat top-flange anchor ears cleanly to support wider-stance primary struts with 0° overhang!
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        flangeShapes.push(
          sc.track(
            sc.track(CrossSection.square([Math.max(4.0, (primaryAnchorX - 13.0) * 2), 4.6], true)).translate([
              sx * (13.2 + (primaryAnchorX - 13.2) / 2),
              sy * 15.8,
            ])
          )
        );
      }
    }
  }

  const flangeOuter = sc.track(CrossSection.union(flangeShapes));
  // Open honeycomb-vented center cutouts (adapts cleanly to narrow OR short battery bays without slicing side/front walls!)
  const ccHalfX = Math.max(5.0, Math.min(11.7, bayHalfX - 1.6)); // stock 11.7
  const ccYMin = -13.2;
  const ccYMax = Math.max(6.0, frontStopInnerY - 2.8);           // stock 17.2
  const centerCut = sc.track(
    sc.track(
      sc.track(CrossSection.square([Math.max(2.0, (ccHalfX - 1.4) * 2), Math.max(4.0, ccYMax - ccYMin - 2.8)], true)).offset(1.4, 'Round', 2, 24)
    ).translate([0, (ccYMin + ccYMax) / 2])
  );
  const flange2D = sc.track(flangeOuter.subtract(centerCut));
  const flangeSolid = sc.track(sc.track(flange2D.extrude(flangeT)).translate([0, 0, zTop - flangeT]));

  const addParts: Manifold[] = [flangeSolid];

  // 2. Four Captive DIN 934 M2 Hex-Nut Bosses at (±13.5, ±14.5) (0° overhang when flipped!)
  for (const [mx, my] of layout.m2MountCoords) {
    const nutBoss = sc.track(
      sc.track(Manifold.cylinder(zTop - nutBossBotZ, 3.55, 3.55, 36)).translate([mx, my, nutBossBotZ])
    );
    addParts.push(nutBoss);
  }

  // 3. Twin Vented LiPo Side Retention Walls (inner face at ±bayHalfX, Y ∈ [-10.6, +10.6] -> 100% clear of M2 nut bosses!)
  const wallKneeZ = Math.max(3.2, zTop - 8.3);  // stock 5.2
  const wallBotZ = Math.max(2.0, wallKneeZ - 2.0); // stock 3.2
  const dBotZ = wallKneeZ + 0.2;                // stock 5.4
  const dTopZ = zTop - 3.5;                     // stock 10.0
  for (const sx of [-1, 1]) {
    const wallYZ = poly2D(wasm, sc, [
      [-10.6, zTop],
      [10.6, zTop],
      [10.6, wallKneeZ],
      [8.6, wallBotZ],
      [-8.6, wallBotZ],
      [-10.6, wallKneeZ],
    ]);
    let wallNet = wallYZ;
    if (dTopZ - dBotZ >= 3.2) {
      const halfH = (dTopZ - dBotZ) / 2;         // stock 2.3
      const midZ = (dBotZ + dTopZ) / 2;          // stock 7.7
      const halfW = Math.min(2.1, halfH * 0.9130435); // stock 2.1 (<= 42.4° overhang!)
      const diamonds: CrossSection[] = [];
      for (const wy of [-4.6, 4.6]) {
        diamonds.push(
          poly2D(wasm, sc, [
            [wy, midZ - halfH],
            [wy + halfW, midZ],
            [wy, midZ + halfH],
            [wy - halfW, midZ],
          ])
        );
      }
      wallNet = sc.track(wallYZ.subtract(sc.track(CrossSection.union(diamonds))));
    }
    const ventedWall = sc.track(
      sc.track(
        sc.track(wallNet.extrude(1.50, 0, 0, [1, 1], true)).rotate([90, 0, 90])
      ).translate([sx * wallCenterX, 0, 0])
    );
    addParts.push(ventedWall);
  }

  // 4. Front LiPo Crash-Stop Bumper (inner face at Y = frontStopInnerY, 42° diamond cooling cutout -> ZERO horizontal bridge!)
  const bumperBotZ = Math.max(2.6, zTop - 9.5); // stock 4.0
  const bumperTopHalfX = bayHalfX + 0.5;        // stock 13.8
  const bumperBotHalfX = Math.max(4.5, bayHalfX - 1.9); // stock 11.4
  const fdBot = bumperBotZ + 1.4;               // stock 5.4
  const fdTop = zTop - 1.3;                     // stock 12.2
  let frontStopXZ = poly2D(wasm, sc, [
    [-bumperTopHalfX, zTop],
    [bumperTopHalfX, zTop],
    [bumperBotHalfX, bumperBotZ],
    [-bumperBotHalfX, bumperBotZ],
  ]);
  if (fdTop - fdBot >= 3.6 && bayHalfX >= 8.5) {
    const fHalfH = (fdTop - fdBot) / 2;         // stock 3.4
    const fMidZ = (fdBot + fdTop) / 2;          // stock 8.8
    const fHalfW = Math.min(3.1, Math.min(bayHalfX - 4.0, fHalfH * 0.9117647)); // stock 3.1
    frontStopXZ = sc.track(
      frontStopXZ.subtract(
        poly2D(wasm, sc, [
          [0.0, fMidZ - fHalfH],
          [fHalfW, fMidZ],
          [0.0, fMidZ + fHalfH],
          [-fHalfW, fMidZ],
        ])
      )
    );
  }
  const frontStop = sc.track(
    sc.track(sc.track(frontStopXZ.extrude(1.60, 0, 0, [1, 1], true)).rotate([90, 0, 0])).translate([0, frontStopInnerY + 0.80, 0])
  );
  addParts.push(frontStop);

  // 5. Four Wide-Stance <= 42.8° Dual-Strut A-Frame Landing Legs + 41.9° Conical Ground Footpads (z = 0.00 .. zTop!)
  // Dynamically clamp foot stance to guarantee A-frame brace angle stays <= 42.8° at ALL skid heights (10..22mm)!
  const braceStartX = Math.max(14.2, wallCenterX + 0.15); // stock 14.20
  const braceStartY = 8.8;
  const maxBraceXY = (zTop - 2.0) * 0.926; // stock 11.5 * 0.926 = 10.649 (tan 42.8°)
  const fxAbs = Math.min(layout.skidFootSpreadX, braceStartX + maxBraceXY * 0.56); // stock min(18.8, 20.16) = 18.8
  const braceDx = Math.max(0, fxAbs - braceStartX);
  const maxBraceDy = Math.sqrt(Math.max(9.0, maxBraceXY * maxBraceXY - braceDx * braceDx));
  const fyAbs = Math.min(layout.skidFootSpreadY, braceStartY + maxBraceDy); // stock min(18.4, 18.404) = 18.4

  const footCorners: [number, number][] = [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ];
  for (const [sx, sy] of footCorners) {
    const fx = sx * fxAbs;
    const fy = sy * fyAbs;

    // 41.9° conical footpad (ZERO 90° lip when flipped!)
    const pad = sc.track(sc.track(Manifold.cylinder(2.40, 3.30, 1.15, 36)).translate([fx, fy, 0.0]));

    // Primary strut: outer boss shoulder -> foot (always <= 28°, 0° hex-pocket overlap!)
    const strutPrimary = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.sphere(1.35, 22)).translate([sx * primaryAnchorX, sy * primaryAnchorY, zTop])),
        sc.track(sc.track(Manifold.sphere(1.32, 22)).translate([fx, fy, 2.0])),
      ])
    );

    // Secondary A-frame brace: side waist -> foot (clamped <= 42.8°, 100% clear of hex-pocket!)
    const strutBrace = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.sphere(1.22, 22)).translate([sx * braceStartX, sy * braceStartY, zTop])),
        sc.track(sc.track(Manifold.sphere(1.22, 22)).translate([fx, fy, 2.0])),
      ])
    );

    addParts.push(pad, strutPrimary, strutBrace);
  }

  const rawUnion = sc.track(Manifold.union(addParts));
  const trimBot = sc.track(rawUnion.trimByPlane([0, 0, 1], 0.0));
  const rawCradle = sc.track(trimBot.trimByPlane([0, 0, -1], -zTop));

  // 6. Subtract 4× M2 Clearance Holes + Open-Downward DIN 934 M2 Hex-Nut Pockets (0° overhang when flipped!)
  const nutRadius = layout.m2NutPocketAfMm / Math.sqrt(3);
  const m2R = layout.m2ClearanceDiaMm / 2;
  const screwCuts: Manifold[] = [];
  for (const [mx, my] of layout.m2MountCoords) {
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
 * PART 3/4: Support-Free Parametric Monocoque Wishbone Aero Canopy + Modular Roof Deck (0.2mm Hyper PLA)
 * Assembly Z-span: z = layout.canopyBaseZ .. layout.canopyRoofTopZ (prints FLIPPED upside-down on flat roof!)
 */
function buildAeroCanopySolid(wasm: ManifoldToplevel, layout: DerivedCadLayout): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();

  const baseZ = layout.canopyBaseZ;        // stock 19.60
  const roofTopZ = layout.canopyRoofTopZ;  // stock 39.40
  const roofCeilZ = layout.canopyCeilingZ; // stock 37.60 (1.80mm thick flat roof deck!)

  const addParts: Manifold[] = [];

  // 1. 100% Flat-on-Bed Modular Roof Deck
  const roofOutline = sc.track(
    sc.track(sc.track(CrossSection.square([23.0, 15.8], true)).offset(1.3, 'Round', 2, 28)).translate([0, 0.4])
  );

  const roofCut2D: CrossSection[] = [
    poly2D(wasm, sc, regularHexagon(-4.2, -5.6, 1.80)),
    poly2D(wasm, sc, regularHexagon(4.2, -5.6, 1.80)),
    roundedSlot2D(wasm, sc, 0.0, 0.6, 13.0, 3.6),
    roundedSlot2D(wasm, sc, -12.0, 0.6, 3.0, 2.0),
    roundedSlot2D(wasm, sc, 0.0, 4.8, 4.0, 0.7),
  ];
  const roofNet2D = sc.track(roofOutline.subtract(sc.track(CrossSection.union(roofCut2D))));
  const roofDeck = sc.track(sc.track(roofNet2D.extrude(roofTopZ - roofCeilZ)).translate([0, 0, roofCeilZ]));
  addParts.push(roofDeck);

  // 2. Four Reinforced Modular Payload Hardpoint Bosses at (±10.8, +7.0 / -6.2)
  const bossBotZ = roofTopZ - 3.20;
  for (const [hx, hy] of layout.roofHardpoints) {
    addParts.push(
      sc.track(sc.track(Manifold.cylinder(roofTopZ - bossBotZ, 2.05, 2.05, 28)).translate([hx, hy, bossBotZ]))
    );
  }

  // 3. Support-Free Front Navigation LED Pods & Rear Tail Strobe Pod
  const ledPodBotZ = roofTopZ - 3.40;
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

  // 4. Four Wishbone-Forked Roll-Cage Pillars + 360° Unobstructed M2 Mounting Bosses (<= 43° EVERYWHERE!)
  const ringR = 2.85;
  const zFork = baseZ + 5.60; // stock 25.20
  const zSteps = [baseZ + 5.60, baseZ + 3.20, baseZ + 0.80]; // stock [25.2, 22.8, 20.4]
  for (const [mx, my] of layout.m2MountCoords) {
    const sx = Math.sign(mx);
    const sy = Math.sign(my);
    const roofX = sx * 11.6;
    const roofY = sy > 0 ? 8.0 : -7.4;

    const pInner = [mx - ringR, my, zFork] as const;
    const pOuter = [mx + ringR, my, zFork] as const;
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

    const bossRing = sc.track(
      sc.track(Manifold.cylinder(1.00, 3.65, 3.65, 32)).translate([mx, my, baseZ])
    );
    const bossTaper = sc.track(
      sc.track(Manifold.cylinder(1.80, 3.65, 2.15, 32)).translate([mx, my, baseZ + 1.00])
    );
    addParts.push(bossRing, bossTaper);
  }

  const rawUnion = sc.track(Manifold.union(addParts));
  const trimTop = sc.track(rawUnion.trimByPlane([0, 0, -1], -roofTopZ));
  const rawCanopy = sc.track(trimTop.trimByPlane([0, 0, 1], baseZ));

  // 5. Precision Subtractions
  const cuts: Manifold[] = [];
  const m2R = layout.m2ClearanceDiaMm / 2;
  const driverShaftH = Math.max(19.0, roofTopZ - baseZ + 1.0);

  for (const [mx, my] of layout.m2MountCoords) {
    cuts.push(sc.track(sc.track(Manifold.cylinder(3.6, m2R, m2R, 28)).translate([mx, my, baseZ - 0.4])));
    cuts.push(sc.track(sc.track(Manifold.cylinder(1.25, m2R, 2.25, 32)).translate([mx, my, baseZ + 0.70])));
    cuts.push(sc.track(sc.track(Manifold.cylinder(driverShaftH, 2.25, 2.25, 32)).translate([mx, my, baseZ + 1.95])));
  }

  const tapR = layout.m2SelfTapDiaMm / 2;
  for (const [hx, hy] of layout.roofHardpoints) {
    cuts.push(sc.track(sc.track(Manifold.cylinder(4.0, tapR, tapR, 24)).translate([hx, hy, bossBotZ - 0.4])));
    cuts.push(sc.track(sc.track(Manifold.cylinder(0.35, tapR, tapR + 0.35, 24)).translate([hx, hy, roofTopZ - 0.33])));
  }

  const ledZ = layout.canopyLeds.rearStrobe[2];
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
 * PART 4/4: Support-Free Parametric N-Arch Gothic-Truss 360° Ducted Prop Guard (Coreless C-Clip OR Brushless 4×M2 Bolt-On!)
 * Assembly Z-span: z = layout.guardBottomZ .. layout.guardTopZ (prints UPRIGHT flat on Z=0!)
 */
function buildSinglePropGuardLocal(wasm: ManifoldToplevel, layout: DerivedCadLayout): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const p = layout.params;
  const isBrushless = p.motorMountType === 'brushless';

  const rCenter = layout.armLengthMm;   // stock 55.0
  const zBase = layout.guardBottomZ;    // stock 23.60 (coreless) or motorPodTopZ (brushless)
  const zTop = layout.guardTopZ;        // stock 33.80
  const totalH = zTop - zBase;          // stock 10.20
  const rIn = layout.guardInnerR;       // stock 29.50
  const rOut = layout.guardOuterR;      // stock 30.42
  const archCount = p.guardArchCount;   // stock 12

  const parts: Manifold[] = [];

  // A. Full Cylindrical Protective Duct Shell (choose segs non-divisible by archCount to avoid coplanar seam tangency!)
  const ringSegs = archCount === 12 ? 100 : 106;
  const ring2D = sc.track(sc.track(CrossSection.circle(rOut, ringSegs)).subtract(sc.track(CrossSection.circle(rIn, ringSegs))));
  const fullShell = sc.track(sc.track(ring2D.extrude(totalH)).translate([rCenter, 0, zBase]));
  parts.push(fullShell);

  // B. Central Hub Mount: Coreless C-Clip Snap Collar OR Brushless 4×M2 Flat Sandwich Ring!
  const collarInR = isBrushless ? 2.15 : layout.motorPodOuterR + 0.13;  // stock 5.78
  const collarOutR = isBrushless ? layout.motorPodOuterR : layout.motorPodOuterR + 1.35; // stock 7.00
  const collarH = isBrushless ? 1.60 : 2.40;
  const collar2D = sc.track(sc.track(CrossSection.circle(collarOutR, 64)).subtract(sc.track(CrossSection.circle(collarInR, 64))));
  const collarBase = sc.track(sc.track(collar2D.extrude(collarH)).translate([rCenter, 0, zBase]));
  parts.push(collarBase);

  // C. Six Slim Flat-on-Bed Radial Spokes (buried cleanly inside collar & outer duct wall)
  const spokeStartR = Math.max(collarInR + 0.6, collarOutR - 0.70); // stock 6.30
  const spokeEndR = rIn + Math.min(0.48, p.guardWallMm * 0.52);     // stock 29.98
  const spokeLen = Math.max(2.0, spokeEndR - spokeStartR);
  const spokeAnglesDeg = [-150, -90, -30, 30, 90, 150];
  for (const sDeg of spokeAnglesDeg) {
    const spoke = sc.track(
      sc.track(
        sc.track(
          sc.track(Manifold.cube([spokeLen, 0.90, 1.30], false)).translate([spokeStartR, -0.45, zBase])
        ).rotate([0, 0, sDeg])
      ).translate([rCenter, 0, 0])
    );
    parts.push(spoke);
  }

  const rawUnion = sc.track(Manifold.union(parts));
  const trim1 = sc.track(rawUnion.trimByPlane([0, 0, 1], zBase));
  const rawGuard = sc.track(trim1.trimByPlane([0, 0, -1], -zTop));

  // D. Subtract N× <=43°-Peaked Gothic-Arch Weight-Relief Windows around Duct Shell (leaving 0.95mm bed ring + 1.70mm top hoop!)
  const cuts: Manifold[] = [];
  const halfPitch = (Math.PI * rIn) / archCount;
  const maxHalfWByPitch = Math.max(2.0, halfPitch - 0.723);
  const maxRise = Math.max(2.2, totalH - 0.95 - 1.70);
  const winHalfW = Math.min(maxHalfWByPitch, maxRise * 0.9272); // stock 7.00
  const winPeakZ = Math.min(totalH - 1.70, 0.95 + winHalfW / 0.9272); // stock 8.50
  const winDepth = Math.max(8.0, (rOut - rIn) * 4 + 4.0);
  const winRadMid = (rIn + rOut) / 2;

  const winPoly = poly2D(wasm, sc, [
    [-winHalfW, 0.95],
    [winHalfW, 0.95],
    [0.0, winPeakZ],
  ]);
  const winBase = sc.track(sc.track(winPoly.extrude(winDepth, 0, 0, [1, 1], true)).rotate([90, 0, 90]));
  const archStepDeg = 360 / archCount;
  for (let k = 0; k < archCount; k++) {
    const aDeg = (k + 0.5) * archStepDeg;
    const winCut = sc.track(
      sc.track(sc.track(winBase.translate([winRadMid, 0, zBase])).rotate([0, 0, aDeg])).translate([rCenter, 0, 0])
    );
    cuts.push(winCut);
  }

  if (!isBrushless) {
    // E. Coreless Precision Snap-Fit Bead Groove inside Collar (single seam-free revolved trapezoid -> 0 coplanar gaps at ANY zBase!)
    const snapStartR = collarInR - 0.18;          // stock 5.60
    const snapPeakR = layout.motorPodOuterR + 0.39; // stock 6.04
    const groove2D = poly2D(wasm, sc, [
      [Math.max(1.0, snapStartR - 0.50), zBase + 0.30],
      [snapStartR, zBase + 0.30],
      [snapPeakR, zBase + 0.90],
      [snapPeakR, zBase + 1.35],
      [snapStartR, zBase + 1.95],
      [Math.max(1.0, snapStartR - 0.50), zBase + 1.95],
    ]);
    const snapGroove = sc.track(sc.track(Manifold.revolve(groove2D, 64)).translate([rCenter, 0, 0]));
    const slotW = Math.min(4.4, collarInR * 0.765); // stock 4.4
    const cClipSlot = sc.track(sc.track(Manifold.cube([5.0, slotW, 3.6], true)).translate([rCenter - (collarInR + 0.12), 0, zBase + 1.2]));
    cuts.push(snapGroove, cClipSlot);
  } else {
    // E. Brushless 4× M2 Mounting Through-Holes matching MainFrame brushless pattern (45°/135°/225°/315° on BCD/2)
    const bcdR = p.brushlessBcdMm / 2;
    const blM2R = 1.12;
    for (const bDeg of [45, 135, 225, 315]) {
      const bRad = (bDeg * Math.PI) / 180;
      const bx = rCenter + Math.cos(bRad) * bcdR;
      const by = Math.sin(bRad) * bcdR;
      cuts.push(sc.track(sc.track(Manifold.cylinder(collarH + 0.8, blM2R, blM2R, 28)).translate([bx, by, zBase - 0.4])));
    }
  }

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
 * PART 5A: Parametric 14mm..19mm FPV / AI Camera Tilt Cradle (prints 100% flat UPRIGHT on Z = 0!)
 * For 14mm Nano cameras: straight stock cheeks. For 15..19mm Micro cameras: 38° V-flare cheeks that keep roof M2 bolts 100% unobstructed!
 */
function buildCameraPodSolid(wasm: ManifoldToplevel, layout: DerivedCadLayout): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const p = layout.params;
  const zBase = layout.part5A.zBase; // stock 39.40
  const baseT = 1.40;
  const innerHalfX = layout.part5A.innerWidthX / 2; // stock 7.20 (14.4mm) .. 9.70 (19.4mm)
  const cheekT = 1.35;
  const cheekCx = innerHalfX + cheekT / 2;          // stock 7.875 .. 10.375
  const extraH = Math.max(0, p.camWidthMm - 14.0) * 1.15; // stock 0.0 .. +5.75mm
  const topH = 21.4 + extraH;

  // 1. Flat Base Plate covering all 4 roof hardpoints (±10.8, +7.0/-6.2) with open U.FL antenna & left coax relief window!
  const baseOutline = sc.track(
    sc.track(sc.track(CrossSection.square([24.4, 15.8], true)).offset(1.2, 'Round', 2, 24)).translate([0, 0.4])
  );
  const uflCut = sc.track(
    sc.track(sc.track(CrossSection.square([19.6, 7.2], true)).offset(0.6, 'Round', 2, 16)).translate([0, 0.6])
  );
  const coaxNotch = roundedSlot2D(wasm, sc, -12.2, 0.6, 4.2, 2.4);
  const base2D = sc.track(baseOutline.subtract(sc.track(CrossSection.union([uflCut, coaxNotch]))));
  const basePlate = sc.track(sc.track(base2D.extrude(baseT)).translate([0, 0, zBase]));

  const adds: Manifold[] = [basePlate];

  // 2. Twin Vertical Camera Cheeks (stock straight @ ±7.875 for 14mm, OR 38° V-flare from ±7.875 base feet to ±cheekCx for 15..19mm!)
  const needsFlare = cheekCx > 8.15;
  for (const sx of [-1, 1]) {
    if (!needsFlare) {
      const cheekYZ = poly2D(wasm, sc, [
        [-8.2, 0.0],
        [9.4, 0.0],
        [9.6, 19.6 + extraH],
        [6.4, topH],
        [-2.0, topH],
        [-8.2, 7.8 + extraH * 0.4],
      ]);
      const uflArchCut = poly2D(wasm, sc, [
        [-3.6, -0.1],
        [4.8, -0.1],
        [4.8, 0.4],
        [0.6, 4.8],
        [-3.6, 0.4],
      ]);
      const cheekArchYZ = sc.track(cheekYZ.subtract(uflArchCut));
      const cheek = sc.track(
        sc.track(sc.track(cheekArchYZ.extrude(cheekT, 0, 0, [1, 1], true)).rotate([90, 0, 90])).translate([sx * cheekCx, 0, zBase])
      );
      adds.push(cheek);
    } else {
      // Base feet stand cleanly at X = ±7.875 (2.25mm clear of ±10.8 roof M2 bolts!), then flare at <= 38° up to ±cheekCx!
      const baseFootX = sx * 7.875;
      const upperX = sx * cheekCx;
      const flareTopZ = zBase + 5.0;
      // Front & rear V-flare transition legs (front Y ∈ [+4.8..+9.4], rear Y ∈ [-8.2..-3.6], completely straddling U.FL window!)
      const frontFlare = sc.track(
        Manifold.hull([
          sc.track(sc.track(Manifold.cube([cheekT, 4.6, 1.4], true)).translate([baseFootX, 7.1, zBase + 0.7])),
          sc.track(sc.track(Manifold.cube([cheekT, 4.8, 0.8], true)).translate([upperX, 7.1, flareTopZ])),
        ])
      );
      const rearFlare = sc.track(
        Manifold.hull([
          sc.track(sc.track(Manifold.cube([cheekT, 4.6, 1.4], true)).translate([baseFootX, -5.9, zBase + 0.7])),
          sc.track(sc.track(Manifold.cube([cheekT, 4.8, 0.8], true)).translate([upperX, -5.9, flareTopZ])),
        ])
      );
      // Upper vertical cheek starting at z = zBase + 4.8 (vaulting cleanly over U.FL window with a 43° arch!)
      const upperCheekYZ = poly2D(wasm, sc, [
        [-8.3, 4.8],
        [-3.5, 4.8],
        [0.6, 9.2],
        [4.7, 4.8],
        [9.5, 4.8],
        [9.6, 19.6 + extraH],
        [6.4, topH],
        [-2.0, topH],
        [-8.3, 10.6 + extraH * 0.45],
      ]);
      const upperCheek = sc.track(
        sc.track(sc.track(upperCheekYZ.extrude(cheekT, 0, 0, [1, 1], true)).rotate([90, 0, 90])).translate([upperX, 0, zBase])
      );
      adds.push(frontFlare, rearFlare, upperCheek);
    }

    // 40° self-supporting top lens-protection brow
    const brow = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.cube([cheekT, 4.6, 1.2], true)).translate([sx * cheekCx, 7.1, zBase + topH - 3.0])),
        sc.track(sc.track(Manifold.cube([2.9, 4.0, 1.2], true)).translate([sx * (cheekCx - 0.775), 7.1, zBase + topH - 0.6])),
      ])
    );
    adds.push(brow);
  }

  // Rear protective camera stop bridge (flat on Z=0 @ Y = -8.0..-6.6 between base feet!)
  const rearBridgeW = needsFlare ? 15.8 : (innerHalfX + cheekT) * 2 - 1.3; // stock 15.8
  const rearBridge = sc.track(sc.track(Manifold.cube([rearBridgeW, 1.4, 5.4], true)).translate([0, -7.3, zBase + 2.7]));
  adds.push(rearBridge);

  const rawUnion = sc.track(Manifold.union(adds));
  const raw = sc.track(rawUnion.trimByPlane([0, 0, 1], zBase));

  // 3. Subtract 4× Roof M2×4mm Clearance Holes + 45°-Teardrop Side Camera Tilt Pivot Holes
  const cuts: Manifold[] = [];
  const m2R = layout.m2ClearanceDiaMm / 2;
  const m2HoleH = needsFlare ? baseT + 0.8 : 5.0; // Cleanly pierces basePlate without forming a blind ceiling inside 19mm V-flare!
  for (const [hx, hy] of layout.roofHardpoints) {
    cuts.push(sc.track(sc.track(Manifold.cylinder(m2HoleH, m2R, m2R, 24)).translate([hx, hy, zBase - 0.5])));
  }
  const pivot2D = poly2D(wasm, sc, teardropPoly2D(1.10, 24, false));
  const pivotCut = sc.track(
    sc.track(sc.track(pivot2D.extrude(Math.max(22.0, (cheekCx + 3.0) * 2), 0, 0, [1, 1], true)).rotate([90, 0, 90])).translate([
      0,
      2.6,
      layout.part5A.pivotCenter[2],
    ])
  );
  cuts.push(pivotCut);

  const cutUnion = sc.track(Manifold.union(cuts));
  const diff = sc.track(raw.subtract(cutUnion));
  const result = diff.calculateNormals(0, 38);
  return sc.finish(result);
}

/**
 * PART 5B: Forward Obstacle-Avoidance LiDAR Pod (Real Benewake TF-Luna 35×21.25×13.5mm & VL53L5CX 8×8)
 */
function buildLidarPodSolid(wasm: ManifoldToplevel, layout: DerivedCadLayout): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const zBase = layout.part5B.zBase;
  const floorT = 1.40;

  const trayOuter = sc.track(
    sc.track(sc.track(CrossSection.square([36.0, 22.0], true)).offset(1.2, 'Round', 2, 24)).translate([0, -2.0])
  );
  const antennaWindow = sc.track(
    sc.track(sc.track(CrossSection.square([19.6, 7.2], true)).offset(0.6, 'Round', 2, 16)).translate([0, 0.6])
  );
  const coaxRelief = roundedSlot2D(wasm, sc, -13.0, 0.6, 6.2, 2.4);
  const rightVent = roundedSlot2D(wasm, sc, 14.0, 0.6, 3.6, 4.6);
  const rearVent = roundedSlot2D(wasm, sc, 0.0, -8.8, 12.0, 4.4);

  const tray2D = sc.track(trayOuter.subtract(sc.track(CrossSection.union([antennaWindow, coaxRelief, rightVent, rearVent]))));
  const tray = sc.track(sc.track(tray2D.extrude(floorT)).translate([0, 0, zBase]));

  const adds: Manifold[] = [tray];

  const frontFace = sc.track(sc.track(Manifold.cube([38.0, 1.20, 17.2], true)).translate([0, 9.60, zBase + 8.60]));
  adds.push(frontFace);

  for (const sx of [-1, 1]) {
    const sideWall = sc.track(sc.track(Manifold.cube([1.40, 24.0, 16.2], true)).translate([sx * 18.50, -2.0, zBase + 8.10]));
    const clip = sc.track(
      Manifold.hull([
        sc.track(sc.track(Manifold.cube([1.40, 5.4, 1.2], true)).translate([sx * 18.50, -2.0, zBase + 15.6])),
        sc.track(sc.track(Manifold.cube([2.35, 5.4, 1.0], true)).translate([sx * 18.02, -2.0, zBase + 16.7])),
      ])
    );
    adds.push(sideWall, clip);

    const rearStop = sc.track(sc.track(Manifold.cube([8.6, 1.40, 7.6], true)).translate([sx * 14.9, -13.50, zBase + 3.80]));
    adds.push(rearStop);
  }

  const rawUnion = sc.track(Manifold.union(adds));
  const raw = sc.track(rawUnion.trimByPlane([0, 0, 1], zBase));

  const cuts: Manifold[] = [];
  const m2R = layout.m2ClearanceDiaMm / 2;
  for (const [hx, hy] of layout.roofHardpoints) {
    cuts.push(sc.track(sc.track(Manifold.cylinder(18.0, m2R, m2R, 24)).translate([hx, hy, zBase - 0.5])));
  }

  const opticZ = layout.part5B.opticCenterZ;
  const opticTeardrop2D = poly2D(wasm, sc, teardropPoly2D(layout.part5B.opticDiaMm / 2, 36, false));
  for (const lx of layout.part5B.opticCentersX) {
    const opticCut = sc.track(
      sc.track(sc.track(opticTeardrop2D.extrude(4.0, 0, 0, [1, 1], true)).rotate([90, 0, 0])).translate([lx, 9.6, opticZ])
    );
    cuts.push(opticCut);
  }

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
 * PART 5C: Parametric Universal Modular Payload Sled (24..42mm Width • M2 Grid • 4× Zip-Tie Slots)
 * Prints FLIPPED 180° UPSIDE-DOWN flat on Z=0 with ZERO overhangs > 44°!
 */
function buildUniversalDeckSolid(wasm: ManifoldToplevel, layout: DerivedCadLayout): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const zBase = layout.part5C.zBase;
  const deckBotZ = layout.part5C.deckBottomZ;
  const deckTopZ = layout.part5C.deckTopZ;
  const deckW = layout.part5C.deckWidthMm; // stock 28.4
  const deckD = layout.part5C.deckDepthMm; // stock 23.4

  const deckOuter = sc.track(
    sc.track(sc.track(CrossSection.square([deckW - 2.8, deckD - 2.8], true)).offset(1.4, 'Round', 2, 24)).translate([0, 0.4])
  );
  const deckSolid = sc.track(sc.track(deckOuter.extrude(deckTopZ - deckBotZ)).translate([0, 0, deckBotZ]));

  const adds: Manifold[] = [deckSolid];
  for (const [hx, hy] of layout.roofHardpoints) {
    adds.push(
      sc.track(sc.track(Manifold.cylinder(deckTopZ - zBase, 2.75, 2.75, 28)).translate([hx, hy, zBase]))
    );
  }
  const rawUnion = sc.track(Manifold.union(adds));
  const trimBot = sc.track(rawUnion.trimByPlane([0, 0, 1], zBase));
  const raw = sc.track(trimBot.trimByPlane([0, 0, -1], -deckTopZ));

  const cuts: Manifold[] = [];
  const m2R = layout.m2ClearanceDiaMm / 2;

  const grid2D: CrossSection[] = [];
  for (const gx of layout.part5C.m2GridX) {
    for (const gy of layout.part5C.m2GridY) {
      grid2D.push(sc.track(sc.track(CrossSection.circle(m2R, 24)).translate([gx, gy])));
    }
  }
  const slotX = Math.max(9.8, deckW / 2 - 2.2);            // stock 12.0
  const slotYOff = Math.max(7.6, deckD / 2 - 2.3);         // stock 9.4 (front=9.8, rear=-9.0)
  grid2D.push(
    roundedSlot2D(wasm, sc, -slotX, 0.4, 1.6, 5.4),
    roundedSlot2D(wasm, sc, slotX, 0.4, 1.6, 5.4),
    roundedSlot2D(wasm, sc, 0.0, 0.4 + slotYOff, 5.6, 1.6),
    roundedSlot2D(wasm, sc, 0.0, 0.4 - slotYOff, 5.6, 1.6)
  );
  cuts.push(sc.track(sc.track(sc.track(CrossSection.union(grid2D)).extrude(6.0)).translate([0, 0, zBase - 1.0])));

  for (const [hx, hy] of layout.roofHardpoints) {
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
 * PART 5D: Parametric 360° Omnidirectional LiDAR Pedestal Mount (LDROBOT LD19 / D300 / RPLIDAR micro 24..36mm span!)
 * Prints FLIPPED 180° UPSIDE-DOWN flat on Z = 0 with 0.00 mm² overhangs > 46°!
 */
function buildOmniLidarPodSolid(wasm: ManifoldToplevel, layout: DerivedCadLayout): Manifold {
  const { Manifold, CrossSection } = wasm;
  const sc = createWasmScope();
  const zBase = layout.part5D.zBase;
  const deckBotZ = layout.part5D.deckBottomZ;
  const deckTopZ = layout.part5D.deckTopZ;
  const baseW = layout.part5D.ld19BaseWidthMm;        // stock 38.6
  const halfW = baseW / 2;                            // stock 19.3
  const ldSpanHalf = layout.part5D.ld19MountSpanMm / 2; // stock 15.0
  const ribBotZ = Math.max(zBase + 1.40, deckBotZ - 1.20); // stock 41.25

  const deckOuter = sc.track(
    sc.track(CrossSection.square([baseW - 6.0, baseW - 6.0], true)).offset(3.0, 'Round', 2, 24)
  );
  const deckSolid = sc.track(sc.track(deckOuter.extrude(deckTopZ - deckBotZ)).translate([0, 0, deckBotZ]));

  const adds: Manifold[] = [deckSolid];

  for (const [hx, hy] of layout.roofHardpoints) {
    adds.push(
      sc.track(sc.track(Manifold.cylinder(deckTopZ - zBase, 2.75, 2.75, 28)).translate([hx, hy, zBase]))
    );
  }

  const ribH = deckBotZ + 0.25 - ribBotZ;
  const addUndersideRib = (x0: number, y0: number, x1: number, y1: number, r = 0.85) => {
    const a = sc.track(sc.track(Manifold.cylinder(ribH, r, r, 16)).translate([x0, y0, ribBotZ]));
    const b = sc.track(sc.track(Manifold.cylinder(ribH, r, r, 16)).translate([x1, y1, ribBotZ]));
    adds.push(sc.track(Manifold.hull([a, b])));
  };
  addUndersideRib(-10.8, 7.0, 10.8, 7.0, 0.85);
  addUndersideRib(-10.8, -6.2, 10.8, -6.2, 0.85);
  const gusX = Math.max(11.0, ldSpanHalf - 2.4); // stock 12.6
  const gusY = Math.max(7.6, ldSpanHalf - 2.8);  // stock 12.2
  addUndersideRib(-10.8, 7.0, -gusX, gusY, 0.85);
  addUndersideRib(10.8, 7.0, gusX, gusY, 0.85);
  addUndersideRib(-10.8, -6.2, -gusX, -gusY, 0.85);
  addUndersideRib(10.8, -6.2, gusX, -gusY, 0.85);

  const rawUnion = sc.track(Manifold.union(adds));
  const trimBot = sc.track(rawUnion.trimByPlane([0, 0, 1], zBase));
  const raw = sc.track(trimBot.trimByPlane([0, 0, -1], -deckTopZ));

  const cuts: Manifold[] = [];
  const cut2D: CrossSection[] = [
    sc.track(sc.track(sc.track(CrossSection.square([12.0, 7.0], true)).offset(0.6, 'Round', 2, 16)).translate([0, 0.4])),
    // Rear JST-GH 4-pin UART cable exit notch
    roundedSlot2D(wasm, sc, 0.0, -(halfW - 1.5), 7.2, 5.2),
  ];

  // Perimeter weight-relief slots when deck is wide enough to clear roofHardpoints & M2.5 bores cleanly
  if (halfW >= 18.0) {
    const slotLen = Math.min(10.0, Math.max(5.0, ldSpanHalf * 0.667)); // stock 10.0
    cut2D.push(
      roundedSlot2D(wasm, sc, 0.0, halfW - 5.1, slotLen, 3.2),
      roundedSlot2D(wasm, sc, -(halfW - 3.8), 0.4, 3.0, slotLen),
      roundedSlot2D(wasm, sc, halfW - 3.8, 0.4, 3.0, slotLen)
    );
  }

  const m25R = 1.38;
  for (const [lx, ly] of layout.part5D.ld19MountHoles) {
    cut2D.push(sc.track(sc.track(CrossSection.circle(m25R, 28)).translate([lx, ly])));
  }

  const cutExtrudeH = Math.max(8.0, deckTopZ - zBase + 3.0);
  cuts.push(sc.track(sc.track(sc.track(CrossSection.union(cut2D)).extrude(cutExtrudeH)).translate([0, 0, zBase - 1.0])));

  const m2R = layout.m2ClearanceDiaMm / 2;
  const seatZ = layout.part5D.roofScrewSeatZ;
  const upperBoreH = Math.max(2.50, deckTopZ - seatZ + 1.0);
  for (const [hx, hy] of layout.roofHardpoints) {
    cuts.push(sc.track(sc.track(Manifold.cylinder(Math.max(6.0, deckTopZ - zBase + 1.5), m2R, m2R, 28)).translate([hx, hy, zBase - 0.5])));
    cuts.push(sc.track(sc.track(Manifold.cylinder(1.15, m2R, 2.15, 28)).translate([hx, hy, seatZ])));
    cuts.push(sc.track(sc.track(Manifold.cylinder(upperBoreH, 2.15, 2.15, 28)).translate([hx, hy, seatZ + 1.15])));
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
 * Computes a guaranteed non-overlapping 11-part slicer build plate layout centered at (0, 0).
 * For stock `DEFAULT_CAD_PARAMS`, returns the exact hand-tuned `CAD_LAYOUT.plateLayout11` (200.2×212.5mm).
 * For custom parameters, auto-packs all 11 oriented solids using 2D shelf-packing with 4.5mm spacing!
 */
export function computePlateLayout11(
  assemblySolids: GeneratedCadSuite['assemblySolids'],
  params: CadDesignParams
): readonly PlatePlacement[] {
  if (isDefaultCadParams(params)) {
    return CAD_LAYOUT.plateLayout11;
  }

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

  // Measure exact oriented bounding boxes
  const measured = CAD_LAYOUT.plateLayout11.map((item) => {
    const test = placeOnBuildPlate(lookup[item.key], 0, 0, item.flip);
    const bb = test.boundingBox();
    test.delete();
    return {
      ...item,
      w: bb.max[0] - bb.min[0],
      h: bb.max[1] - bb.min[1],
    };
  });

  // First-Fit Decreasing 2D Shelf Packer across up to 248mm width so even 130–140mm custom kits fit cleanly inside 256×256mm!
  const ordered = [...measured].sort((a, b) => b.h - a.h || b.w - a.w);

  const gap = 4.5;
  const maxItemW = Math.max(...ordered.map((m) => m.w));
  const rowWidthLimit = Math.max(248, maxItemW + 4);

  interface ShelfRow {
    yTop: number;
    height: number;
    usedW: number;
  }
  const shelves: ShelfRow[] = [];
  const placedMap = new Map<string, { x: number; y: number; w: number; h: number }>();

  for (const item of ordered) {
    // Try fitting into the first existing shelf that has enough horizontal room
    let chosen: ShelfRow | null = null;
    for (const sh of shelves) {
      const nextW = sh.usedW > 0 ? sh.usedW + gap + item.w : item.w;
      if (nextW <= rowWidthLimit) {
        chosen = sh;
        break;
      }
    }
    if (!chosen) {
      const prev = shelves[shelves.length - 1];
      const yTop = prev ? prev.yTop - prev.height - gap : 0;
      chosen = { yTop, height: item.h, usedW: 0 };
      shelves.push(chosen);
    }
    const startX = chosen.usedW > 0 ? chosen.usedW + gap : 0;
    const cx = startX + item.w / 2;
    const cy = chosen.yTop - item.h / 2;
    placedMap.set(item.key, { x: cx, y: cy, w: item.w, h: item.h });
    chosen.usedW = startX + item.w;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of placedMap.values()) {
    minX = Math.min(minX, p.x - p.w / 2);
    maxX = Math.max(maxX, p.x + p.w / 2);
    minY = Math.min(minY, p.y - p.h / 2);
    maxY = Math.max(maxY, p.y + p.h / 2);
  }
  const shiftX = -(minX + maxX) / 2;
  const shiftY = -(minY + maxY) / 2;

  return CAD_LAYOUT.plateLayout11.map((item) => {
    const p = placedMap.get(item.key)!;
    return {
      key: item.key,
      name: item.name,
      x: Number((p.x + shiftX).toFixed(2)),
      y: Number((p.y + shiftY).toFixed(2)),
      flip: item.flip,
      core: item.core,
    };
  });
}

/**
 * Builds the 11 named individual slicer-ready objects (caller owns & should `.delete()`).
 */
export function buildNamedPlateObjects11(
  assemblySolids: GeneratedCadSuite['assemblySolids'],
  plateLayout: readonly PlatePlacement[] = CAD_LAYOUT.plateLayout11
): { name: string; solid: Manifold }[] {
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
  return plateLayout.map((item) => ({
    name: item.name,
    solid: placeOnBuildPlate(lookup[item.key], item.x, item.y, item.flip),
  }));
}

/**
 * Safely deletes every WASM Manifold solid owned by a custom `GeneratedCadSuite` (no-op for the cached default singleton!).
 */
export function disposeCadSuite(suite: GeneratedCadSuite | null | undefined): void {
  if (!suite || suite.isCachedDefault) return;
  const unique = new Set<Manifold>([
    ...Object.values(suite.assemblySolids),
    ...Object.values(suite.printSolids),
  ]);
  for (const solid of unique) {
    try {
      solid.delete();
    } catch {
      // ignore double-delete
    }
  }
}

/**
 * Synthesizes a fresh Watertight Manifold CAD Suite from any customized `CadDesignParams`!
 * Caller should release custom suites with `disposeCadSuite(suite)` when hot-swapping.
 */
export async function generateCustomCadSuite(
  rawParams?: Partial<CadDesignParams>
): Promise<GeneratedCadSuite> {
  const params = sanitizeCadParams(rawParams);
  const layout = computeDerivedCadLayout(params);
  const isStock = isDefaultCadParams(params);
  const wasm = await getManifoldApi();
  const { Manifold } = wasm;

  const frame = buildMainFrameSolid(wasm, layout);
  const skidCradle = buildSkidCradleSolid(wasm, layout);
  const canopy = buildAeroCanopySolid(wasm, layout);
  const singleGuard = buildSinglePropGuardLocal(wasm, layout);
  const camPod = buildCameraPodSolid(wasm, layout);
  const lidarPod = buildLidarPodSolid(wasm, layout);
  const universalDeck = buildUniversalDeckSolid(wasm, layout);
  const omniLidarPod = buildOmniLidarPodSolid(wasm, layout);

  // Rotate single guard to all 4 arms in assembly space (disposing temporary rotated copies)
  const rotatedGuards = layout.armAnglesDeg.map((deg) => singleGuard.rotate([0, 0, deg]));
  const guardsAll4 = Manifold.union(rotatedGuards);
  for (const g of rotatedGuards) g.delete();

  // Slicer Z=0 Support-Free Print Solids
  const printFrame = placeOnBuildPlate(frame, 0, 0, false);
  const printSkid = placeOnBuildPlate(skidCradle, 0, 0, true);
  const printCanopy = placeOnBuildPlate(canopy, 0, 0, true);
  const printCamPod = placeOnBuildPlate(camPod, 0, 0, false);
  const printLidarPod = placeOnBuildPlate(lidarPod, 0, 0, false);
  const printUniversalDeck = placeOnBuildPlate(universalDeck, 0, 0, true);
  const printOmniLidarPod = placeOnBuildPlate(omniLidarPod, 0, 0, true);

  // Part 5: 4-in-1 Modular Payload Kit (exact stock positions for default; dynamic gap-safe row for custom widths!)
  let kitParts: Manifold[];
  if (isStock) {
    kitParts = [
      placeOnBuildPlate(camPod, -66, 0, false),
      placeOnBuildPlate(lidarPod, -24, 0, false),
      placeOnBuildPlate(universalDeck, 18, 0, true),
      placeOnBuildPlate(omniLidarPod, 60, 0, true),
    ];
  } else {
    const kitSpecs = [
      { solid: camPod, flip: false, w: printCamPod.boundingBox().max[0] - printCamPod.boundingBox().min[0] },
      { solid: lidarPod, flip: false, w: printLidarPod.boundingBox().max[0] - printLidarPod.boundingBox().min[0] },
      { solid: universalDeck, flip: true, w: printUniversalDeck.boundingBox().max[0] - printUniversalDeck.boundingBox().min[0] },
      { solid: omniLidarPod, flip: true, w: printOmniLidarPod.boundingBox().max[0] - printOmniLidarPod.boundingBox().min[0] },
    ];
    const kitGap = 4.5;
    const totalW = kitSpecs.reduce((sum, s) => sum + s.w, 0) + kitGap * (kitSpecs.length - 1);
    let kx = -totalW / 2;
    kitParts = kitSpecs.map((s) => {
      const cx = kx + s.w / 2;
      kx += s.w + kitGap;
      return placeOnBuildPlate(s.solid, cx, 0, s.flip);
    });
  }
  const printPayloadKit = Manifold.union(kitParts);
  for (const kp of kitParts) kp.delete();

  // 4× Prop Guards arranged in compact 2×2 grid (all upright flat on Z=0!)
  const guardGridStep = isStock ? 33.5 : Number((layout.guardOuterR + 3.2).toFixed(2));
  const guardGridOffsets: [number, number][] = [
    [-guardGridStep, guardGridStep],
    [guardGridStep, guardGridStep],
    [-guardGridStep, -guardGridStep],
    [guardGridStep, -guardGridStep],
  ];
  const guardGridSolids = guardGridOffsets.map(([gx, gy]) => placeOnBuildPlate(singleGuard, gx, gy, false));
  const printGuards4x = Manifold.union(guardGridSolids);
  for (const gs of guardGridSolids) gs.delete();

  const assemblySolids = {
    frame,
    skidCradle,
    canopy,
    singleGuard,
    guardsAll4,
    camPod,
    lidarPod,
    universalDeck,
    omniLidarPod,
  };

  // Single-Source-of-Truth Plate Layouts (7-part core flight set + 11-part full drone & 4-in-1 payload kit)
  const plateLayout = computePlateLayout11(assemblySolids, params);
  const named11 = buildNamedPlateObjects11(assemblySolids, plateLayout);
  const fullPlate = Manifold.union(
    named11.filter((_, idx) => plateLayout[idx].core).map((o) => o.solid)
  );
  const fullPlate11 = Manifold.union(named11.map((o) => o.solid));
  for (const o of named11) o.solid.delete();

  const motorDesc = params.motorMountType === 'brushless'
    ? `Brushless 4×M2 (BCD ${params.brushlessBcdMm}mm)`
    : `Coreless Ø${params.motorBoreDiaMm.toFixed(1)}mm`;
  const metrics: Record<string, CadPartMetrics> = {
    frame: measureManifold(
      'frame',
      isStock ? 'Part 1 • Main Frame + VL53L0X Bay' : `Part 1 • ${Math.round(params.wheelbaseMm)}mm ${motorDesc} Frame`,
      printFrame
    ),
    skidCradle: measureManifold('skidCradle', 'Part 2 • Captive-Nut Skid Cradle (42°)', printSkid),
    canopy: measureManifold('canopy', 'Part 3 • Wishbone Aero Canopy + U.FL', printCanopy),
    guards: measureManifold('guards', `Part 4 • ${params.guardArchCount}-Arch Prop Guards (4×)`, printGuards4x),
    plate: measureManifold('plate', 'Full Support-Free Drone Plate (Core 7-Part)', fullPlate),
    camPod: measureManifold('camPod', `Part 5A • ${Math.round(params.camWidthMm)}mm FPV / AI Camera Pod`, printCamPod),
    lidarPod: measureManifold('lidarPod', 'Part 5B • Forward LiDAR Pod (TF-Luna / VL53L5CX)', printLidarPod),
    universalDeck: measureManifold('universalDeck', `Part 5C • Universal Payload Sled (${Math.round(params.universalDeckSizeMm)}mm)`, printUniversalDeck),
    omniLidarPod: measureManifold('omniLidarPod', `Part 5D • 360° Omni LiDAR Pedestal (${Math.round(params.omniLidarSpanMm)}mm)`, printOmniLidarPod),
    payloadKit: measureManifold('payloadKit', 'Part 5 • 4-in-1 Modular Payload Kit (5A+5B+5C+5D)', printPayloadKit),
  };

  return {
    wasm,
    params,
    layout,
    plateLayout,
    assemblySolids,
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
}

let cachedSuitePromise: Promise<GeneratedCadSuite> | null = null;

function propSmooth01(x: number): number {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}

/**
 * Builds one guaranteed closed, outward-oriented, 2-manifold airfoil blade solid in CAD Z-Up
 * extending along +X from `rInner` (embedded inside hub) to `rOuter` (tip), accurately reproducing
 * `standard` vs `low_noise` scimitar swept-tip + acoustic upturned winglet + owl-feather trailing-edge serrations.
 */
function buildSinglePropBladeSolid(
  wasm: ManifoldToplevel,
  cw: boolean,
  spec: CustomPropSpec,
  hubR: number
): Manifold {
  const isLowNoise = spec.profile === 'low_noise';
  // In CAD Z-Up viewed from +Z: CW sweeps +X toward -Y (leading edge = -Y), CCW sweeps +X toward +Y (leading edge = +Y).
  const cadDirSign = cw ? -1 : 1;
  const rOuter = spec.diameterMm / 2;
  const scaleR = rOuter / 27.5;
  const rInner = Math.max(1.25, hubR - 1.15);
  const pitchRad = (spec.pitchDeg * Math.PI) / 180;
  const chordScale = spec.chordScale * Math.pow(scaleR, 0.85);

  const radialSegs = isLowNoise ? 40 : 22;
  const ringVerts = 16; // Unique vertices per cross-section (modulo wrap -> 0 duplicate seam edges!)

  const maxBackRake = 5.85 * scaleR;
  const rEnd = isLowNoise
    ? Math.sqrt(Math.max(rInner * rInner + 4.0, rOuter * rOuter - maxBackRake * maxBackRake))
    : rOuter;

  const verts: number[] = [];
  const tris: number[] = [];

  for (let i = 0; i <= radialSegs; i++) {
    const t = i / radialSegs;
    const rNom = rInner + t * (rOuter - rInner);
    const r = isLowNoise ? rNom - (rOuter - rEnd) * Math.pow(t, 2.2) : rNom;

    let chord: number;
    let sweepY: number;
    let pitchAngle: number;
    let tipLiftZ: number;

    if (!isLowNoise) {
      const rootBlend = propSmooth01(t / 0.18);
      const midProfile =
        7.1 * Math.pow(Math.sin(Math.PI * (0.22 + 0.66 * t)), 0.62) + 0.8 * (1 - t);
      const tipRound = t > 0.88 ? 1 - 0.48 * Math.pow((t - 0.88) / 0.12, 2.0) : 1.0;
      chord = Math.max(
        1.4 * chordScale,
        (3.0 * (1 - rootBlend) + midProfile * rootBlend) * tipRound * chordScale
      );
      sweepY = Math.sin(t * Math.PI) * 1.4 * scaleR * cadDirSign;
      pitchAngle = (pitchRad * 1.45 - pitchRad * 0.72 * t) * cadDirSign;
      tipLiftZ = 0;
    } else {
      const rootBlend = propSmooth01(t / 0.16);
      const belly =
        8.4 * Math.pow(Math.sin(Math.PI * (0.16 + 0.74 * Math.pow(t, 0.82))), 0.82);
      const outerTaper = t > 0.52 ? 1 - 0.42 * Math.pow((t - 0.52) / 0.48, 1.45) : 1.0;
      chord = Math.max(
        1.5 * chordScale,
        (3.1 * (1 - rootBlend) + belly * rootBlend) * outerTaper * chordScale
      );

      const fwdBelly = Math.sin(Math.min(1, t / 0.68) * Math.PI) * 1.75;
      const backRake = t > 0.45 ? Math.pow((t - 0.45) / 0.55, 2.0) * 5.85 : 0;
      sweepY = (fwdBelly - backRake) * scaleR * cadDirSign;

      pitchAngle = (pitchRad * 1.56 - pitchRad * 1.06 * t) * cadDirSign;
      tipLiftZ = t > 0.82 ? Math.pow((t - 0.82) / 0.18, 1.8) * 1.25 * scaleR : 0;
    }

    // Printable airfoil thickness (>= 0.62mm for crisp 0.2mm nozzle walls & robust Manifold booleans)
    const maxThick = Math.max(0.62, (1.15 * (1 - 0.52 * t) + 0.45) * Math.pow(scaleR, 0.5));
    const cosP = Math.cos(pitchAngle);
    const sinP = Math.sin(pitchAngle);

    // Strictly simple CCW cross-section loop in (Y, Z) plane
    for (let j = 0; j < ringVerts; j++) {
      const theta = (j / ringVerts) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const u = cosT * 0.5; // +0.5 at j=0, -0.5 at j=ringVerts/2

      let serrationOffsetY = 0;
      if (isLowNoise && t >= 0.42 && t <= 0.92) {
        const uRel = u * cadDirSign; // +0.5 leading edge, -0.5 trailing edge
        if (uRel < -0.05) {
          const teWeight = Math.pow(Math.min(1, (-uRel - 0.05) / 0.45), 1.35);
          const sPhase = (t - 0.42) / 0.50;
          const env = Math.sin(sPhase * Math.PI);
          const wave = Math.sin(sPhase * 5 * Math.PI * 2);
          serrationOffsetY = cadDirSign * teWeight * env * wave * 0.56 * chordScale;
        }
      }

      const localY = u * chord + serrationOffsetY;
      const camberZ = Math.pow(Math.abs(sinT), 1.4) * maxThick * 0.34;
      const thickZ = sinT * maxThick * (sinT >= 0 ? 0.58 : 0.42);
      const localZ = camberZ + thickZ;

      const rotY = localY * cosP - localZ * sinP + sweepY;
      const rotZ = localY * sinP + localZ * cosP + tipLiftZ;

      verts.push(r, rotY, rotZ);
    }
  }

  // Skin quads with outward normals: (d - a) x (b - a) = e_theta x e_x = outward
  for (let i = 0; i < radialSegs; i++) {
    for (let j = 0; j < ringVerts; j++) {
      const jNext = (j + 1) % ringVerts;
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + jNext;
      const d = i * ringVerts + jNext;
      tris.push(a, d, b);
      tris.push(b, d, c);
    }
  }

  // Closed end-cap centroids (exact half-edge match with first & last skin rings)
  const addCentroid = (ringIdx: number): number => {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    const base = ringIdx * ringVerts;
    for (let j = 0; j < ringVerts; j++) {
      const p = (base + j) * 3;
      sx += verts[p];
      sy += verts[p + 1];
      sz += verts[p + 2];
    }
    const idx = verts.length / 3;
    verts.push(sx / ringVerts, sy / ringVerts, sz / ringVerts);
    return idx;
  };

  const rootCenter = addCentroid(0);
  const tipCenter = addCentroid(radialSegs);
  const tipBase = radialSegs * ringVerts;

  for (let j = 0; j < ringVerts; j++) {
    const jNext = (j + 1) % ringVerts;
    // Root cap faces -X
    tris.push(rootCenter, jNext, j);
    // Tip cap faces +X
    tris.push(tipCenter, tipBase + j, tipBase + jNext);
  }

  const mesh = new wasm.Mesh({
    numProp: 3,
    vertProperties: new Float32Array(verts),
    triVerts: new Uint32Array(tris),
  });
  return wasm.Manifold.ofMesh(mesh);
}

/**
 * Builds one complete watertight propeller (hub barrel + nose bevel + N twisted blades - exact shaft bore)
 * seated cleanly on Z = 0 with flat hub base contact.
 */
function buildSingleCustomPropSolid(
  wasm: ManifoldToplevel,
  cw: boolean,
  spec: CustomPropSpec
): Manifold {
  const { Manifold } = wasm;
  const sc = createWasmScope();

  const boreR = spec.hubBoreMm / 2;
  const hubR = Math.max(2.75, boreR + 2.0);
  const baseBlade = sc.track(buildSinglePropBladeSolid(wasm, cw, spec, hubR));
  const bladeBB = baseBlade.boundingBox();

  // Keep hub flat bottom flush with lowest blade point so every prop sits solidly on Z = 0
  const hubBotZ = Math.min(-2.1, bladeBB.min[2]);
  const hubTopZ = Math.max(2.1, bladeBB.max[2] * 0.65 + 1.35);
  const hubH = hubTopZ - hubBotZ;

  const adds: Manifold[] = [];
  const hubBarrel = sc.track(
    sc.track(Manifold.cylinder(hubH, hubR, hubR * 0.96, 40)).translate([0, 0, hubBotZ])
  );
  const noseCap = sc.track(
    sc.track(Manifold.cylinder(0.85, hubR * 0.96, hubR * 0.62, 40)).translate([0, 0, hubTopZ - 0.05])
  );
  adds.push(hubBarrel, noseCap);

  for (let b = 0; b < spec.blades; b++) {
    const deg = (b * 360) / spec.blades;
    const rotated = deg === 0 ? baseBlade : sc.track(baseBlade.rotate([0, 0, deg]));
    adds.push(rotated);
  }

  const rawProp = sc.track(Manifold.union(adds));

  // Subtract exact center shaft bore + subtle 0.16mm bottom elephant-foot lead-in chamfer
  const totalH = hubH + 3.0;
  const shaftBore = sc.track(
    sc.track(Manifold.cylinder(totalH, boreR, boreR, 36)).translate([0, 0, hubBotZ - 1.0])
  );
  const bottomLeadIn = sc.track(
    sc.track(Manifold.cylinder(0.28, boreR + 0.16, boreR, 36)).translate([0, 0, hubBotZ - 0.02])
  );
  const boreUnion = sc.track(Manifold.union([shaftBore, bottomLeadIn]));
  const drilled = sc.track(rawProp.subtract(boreUnion));

  const bb = drilled.boundingBox();
  const grounded = drilled.translate([0, 0, -bb.min[2]]);
  return sc.finish(grounded);
}

/**
 * On-demand Watertight Manifold builder for a complete 4-propeller printable set (`2× CW + 2× CCW`)
 * arranged flat on `Z = 0` in a compact non-overlapping 2×2 grid.
 * Caller owns the returned Manifold solid and MUST call `.delete()` after exporting.
 */
export function buildCustomPropSetSolid(
  wasm: ManifoldToplevel,
  layout: DerivedCadLayout,
  propSpecOverride?: Partial<CustomPropSpec>
): Manifold {
  const { Manifold } = wasm;
  const sc = createWasmScope();
  const spec = sanitizeCustomPropSpec(propSpecOverride ?? layout.propSpec);

  const cwProp = sc.track(buildSingleCustomPropSolid(wasm, true, spec));
  const ccwProp = sc.track(buildSingleCustomPropSolid(wasm, false, spec));

  // 2×2 grid with >= 9.0mm clear air gap between neighboring prop tips at any diameter (40..76mm)
  const step = Number((spec.diameterMm / 2 + 4.5).toFixed(2));
  const pM1 = sc.track(cwProp.translate([-step, step, 0]));
  const pM2 = sc.track(ccwProp.translate([step, step, 0]));
  const pM3 = sc.track(ccwProp.translate([-step, -step, 0]));
  const pM4 = sc.track(cwProp.translate([step, -step, 0]));

  const combined = sc.track(Manifold.union([pM1, pM2, pM3, pM4]));
  const result = combined.calculateNormals(0, 38);
  return sc.finish(result);
}

/**
 * Builds and caches the complete stock MICRO-X110 Watertight Manifold CAD Suite (`DEFAULT_CAD_PARAMS`).
 */
export function generateDroneCadSuite(): Promise<GeneratedCadSuite> {
  if (!cachedSuitePromise) {
    cachedSuitePromise = generateCustomCadSuite(DEFAULT_CAD_PARAMS).then((suite) => {
      suite.isCachedDefault = true;
      return suite;
    });
  }
  return cachedSuitePromise;
}
