import * as THREE from 'three';
import type {
  ArenaWorldQuery,
  SimCameraMode,
  SimConfig,
  SimState,
} from './types';

// ---------------------------------------------------------------------------
// Physical & Geometric Constants (1 Three.js unit = 1 mm, Y-Up)
// ---------------------------------------------------------------------------
const LAB_FLOOR_SIZE_MM = 20000; // 20m × 20m primary outdoor flight field
const OUTER_TERRAIN_SIZE_MM = 56000; // 56m × 56m surrounding twilight horizon apron
const ROOM_HALF_BOUND_MM = 9800; // ±9.8m flyable geofence perimeter (19.6m × 19.6m)
const ROOM_WALL_HEIGHT_MM = 8000; // 8.0m open-sky airspace ceiling

// Raised Terrain Step Platform: 800 × 400 × 900 mm centered at (0, 200, -1100)
const STEP_HALF_X_MM = 400;
const STEP_HEIGHT_MM = 400;
const STEP_CENTER_Z_MM = -1100;
const STEP_HALF_Z_MM = 450; // Z spans [-1550, -650]
const STEP_MIN_Z_MM = STEP_CENTER_Z_MM - STEP_HALF_Z_MM; // -1550
const STEP_MAX_Z_MM = STEP_CENTER_Z_MM + STEP_HALF_Z_MM; // -650

// LiDAR Obstacle Test Wall: 1600 × 1500 × 120 mm
const WALL_WIDTH_MM = 1600;
const WALL_HALF_X_MM = WALL_WIDTH_MM / 2; // 800
const WALL_HEIGHT_MM = 1500;
const WALL_THICKNESS_MM = 120;
const WALL_HALF_Z_MM = WALL_THICKNESS_MM / 2; // 60
const WALL_DEFAULT_FRONT_Z_MM = -2190; // Center Z = -2250, Front face = -2190
const WALL_CLOSE_FRONT_Z_MM = -1150;   // Center Z = -1210, Front face = -1150

// 6 Glowing Neon FPV Race Gates / Hoops spread across the 20m × 20m outdoor field
interface RaceGateSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  radiusMm: number;
  tubeRadiusMm: number;
  standRadiusMm: number;
  colorHex: number;
  accentCss: string;
}

const RACE_GATES: readonly RaceGateSpec[] = [
  {
    id: 'GATE 01',
    x: -1450,
    y: 780,
    z: -1350,
    radiusMm: 380,
    tubeRadiusMm: 18,
    standRadiusMm: 24,
    colorHex: 0x06b6d4,
    accentCss: '#22d3ee',
  },
  {
    id: 'GATE 02',
    x: 1550,
    y: 920,
    z: -2100,
    radiusMm: 380,
    tubeRadiusMm: 18,
    standRadiusMm: 24,
    colorHex: 0xf97316,
    accentCss: '#fb923c',
  },
  {
    id: 'GATE 03',
    x: 3800,
    y: 1450,
    z: -4200,
    radiusMm: 480,
    tubeRadiusMm: 22,
    standRadiusMm: 28,
    colorHex: 0x10b981,
    accentCss: '#34d399',
  },
  {
    id: 'GATE 04',
    x: -2400,
    y: 1800,
    z: -5600,
    radiusMm: 520,
    tubeRadiusMm: 24,
    standRadiusMm: 28,
    colorHex: 0xa855f7,
    accentCss: '#c084fc',
  },
  {
    id: 'GATE 05',
    x: -5200,
    y: 1150,
    z: -1400,
    radiusMm: 460,
    tubeRadiusMm: 20,
    standRadiusMm: 26,
    colorHex: 0x38bdf8,
    accentCss: '#7dd3fc',
  },
  {
    id: 'GATE 06',
    x: 4600,
    y: 1100,
    z: 2800,
    radiusMm: 460,
    tubeRadiusMm: 20,
    standRadiusMm: 26,
    colorHex: 0xf59e0b,
    accentCss: '#fbbf24',
  },
];

// Drone Local Sensor & Motor Coordinates (matches CAD_LAYOUT & DroneAssembly 1:1)
const DEFAULT_WHEELBASE_MM = 110.0;
const DEFAULT_FPV_TILT_DEG = 12.0;
const PROP_HUB_Y_MM = 33.2;
const MOTOR_QUADRANT_SIGNS: readonly [number, number][] = [
  [-1, -1], // M1 Front-Left
  [1, -1],  // M2 Front-Right
  [-1, 1],  // M3 Rear-Left
  [1, 1],   // M4 Rear-Right
];

const VL53L0X_LOCAL_ORIGIN = new THREE.Vector3(0, 15.9, -23.2);
const TFLUNA_LOCAL_ORIGIN = new THREE.Vector3(0, 47.5, -12.8);
const OMNI_LOCAL_ORIGIN = new THREE.Vector3(0, 63.4, 0);
const OMNI_RAY_COUNT = 36;
const ALTITUDE_TOWER_X_MM = -680;
const ALTITUDE_TOWER_Z_MM = -560;
const ALTITUDE_TOWER_R_MM = 26;
const ALTITUDE_TOWER_H_MM = 6200;
// Part 5A Camera Pod M2 tilt hinge at [0, 50.0, -2.6] with lens element 11.4mm forward (~[0, 50, -14])
const FPV_PIVOT_Y_MM = 50.0;
const FPV_PIVOT_Z_MM = -2.6;
const FPV_LENS_OFFSET_MM = 11.4;
const FPV_TILT_RAD = THREE.MathUtils.degToRad(DEFAULT_FPV_TILT_DEG); // Default +12° nose-up camera tilt

const TRAIL_CAPACITY = 600;
const WIND_STREAMER_COUNT = 96;

const DEFAULT_FOV_DEG = 44; // Wide spacious outdoor field view in Chase / Tripod / Orbit
const FPV_FOV_DEG = 72;
const DEFAULT_NEAR_MM = 0.5;
const FPV_NEAR_MM = 2.2;
const SIM_FAR_MM = 42000;

const TRIPOD_POS = new THREE.Vector3(0, 1450, 2200);
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

// ---------------------------------------------------------------------------
// Analytical Ray & Collision Math Helpers
// ---------------------------------------------------------------------------
function intersectRayAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number
): number | null {
  let tMin = 0;
  let tMax = Infinity;

  // X slab
  if (Math.abs(dx) < 1e-9) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  // Y slab
  if (Math.abs(dy) < 1e-9) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  // Z slab
  if (Math.abs(dz) < 1e-9) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (tMax < 0 || tMin > tMax) return null;
  return tMin;
}

function intersectRayCylinderXZ(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cz: number,
  radius: number,
  minY: number,
  maxY: number
): number | null {
  const rx = ox - cx;
  const rz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return null;
  const b = rx * dx + rz * dz;
  const c = rx * rx + rz * rz - radius * radius;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t0 = (-b - sqrtD) / a;
  if (t0 >= 0) {
    const hy = oy + dy * t0;
    if (hy >= minY && hy <= maxY) return t0;
  }
  const t1 = (-b + sqrtD) / a;
  if (t1 >= 0) {
    const hy = oy + dy * t1;
    if (hy >= minY && hy <= maxY) return t1;
  }
  return null;
}

function resolveCircleVsBoxXZ(
  posMm: [number, number, number],
  velMmS: [number, number, number],
  radiusMm: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  restitution = 0.28,
  friction = 0.82
): { hit: boolean; impactSpeedMmS: number } {
  const cx = posMm[0];
  const cz = posMm[2];
  const qx = THREE.MathUtils.clamp(cx, minX, maxX);
  const qz = THREE.MathUtils.clamp(cz, minZ, maxZ);
  const dx = cx - qx;
  const dz = cz - qz;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radiusMm * radiusMm) {
    return { hit: false, impactSpeedMmS: 0 };
  }

  let nx = 0;
  let nz = 0;

  if (distSq > 1e-9) {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    nz = dz / dist;
    posMm[0] = qx + nx * radiusMm;
    posMm[2] = qz + nz * radiusMm;
  } else {
    // Center penetrated inside box: eject toward nearest face
    const dLeft = cx - minX;
    const dRight = maxX - cx;
    const dBack = cz - minZ;
    const dFront = maxZ - cz;
    const m = Math.min(dLeft, dRight, dBack, dFront);
    if (m === dFront) {
      nx = 0;
      nz = 1;
      posMm[2] = maxZ + radiusMm;
    } else if (m === dBack) {
      nx = 0;
      nz = -1;
      posMm[2] = minZ - radiusMm;
    } else if (m === dLeft) {
      nx = -1;
      nz = 0;
      posMm[0] = minX - radiusMm;
    } else {
      nx = 1;
      nz = 0;
      posMm[0] = maxX + radiusMm;
    }
  }

  const vDotN = velMmS[0] * nx + velMmS[2] * nz;
  let impactSpeed = 0;
  if (vDotN < 0) {
    impactSpeed = -vDotN;
    const tx = velMmS[0] - vDotN * nx;
    const tz = velMmS[2] - vDotN * nz;
    velMmS[0] = tx * friction + -vDotN * restitution * nx;
    velMmS[2] = tz * friction + -vDotN * restitution * nz;
  }

  return { hit: true, impactSpeedMmS: impactSpeed };
}

function resolveCircleVsCylinderXZ(
  posMm: [number, number, number],
  velMmS: [number, number, number],
  radiusMm: number,
  px: number,
  pz: number,
  postRadiusMm: number,
  restitution = 0.3,
  friction = 0.85
): { hit: boolean; impactSpeedMmS: number } {
  const combinedR = radiusMm + postRadiusMm;
  const dx = posMm[0] - px;
  const dz = posMm[2] - pz;
  const distSq = dx * dx + dz * dz;
  if (distSq >= combinedR * combinedR) {
    return { hit: false, impactSpeedMmS: 0 };
  }

  let nx = 0;
  let nz = 1;
  if (distSq > 1e-9) {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    nz = dz / dist;
  }
  posMm[0] = px + nx * combinedR;
  posMm[2] = pz + nz * combinedR;

  const vDotN = velMmS[0] * nx + velMmS[2] * nz;
  let impactSpeed = 0;
  if (vDotN < 0) {
    impactSpeed = -vDotN;
    const tx = velMmS[0] - vDotN * nx;
    const tz = velMmS[2] - vDotN * nz;
    velMmS[0] = tx * friction + -vDotN * restitution * nx;
    velMmS[2] = tz * friction + -vDotN * restitution * nz;
  }

  return { hit: true, impactSpeedMmS: impactSpeed };
}

// ---------------------------------------------------------------------------
// Procedural Canvas Texture Builders (Browser + Headless Node Safe)
// ---------------------------------------------------------------------------
function make2dCanvas(
  w: number,
  h: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function createCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat?: [number, number]
): THREE.CanvasTexture | null {
  const pair = make2dCanvas(w, h);
  if (!pair) return null;
  draw(pair.ctx, w, h);
  const tex = new THREE.CanvasTexture(pair.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

interface MotorArrowVisual {
  root: THREE.Group;
  shaft: THREE.Mesh;
  head: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface WindStreamerSeed {
  x: number;
  y: number;
  z: number;
  phase: number;
  speedScale: number;
}

// ---------------------------------------------------------------------------
// SimArena — 3D Indoor Flight Test Lab, Sensor Visuals & 4-Mode Camera Rig
// ---------------------------------------------------------------------------
export class SimArena {
  readonly group: THREE.Group;
  readonly worldQuery: ArenaWorldQuery;
  showVectors: boolean;
  closeWallMode: boolean;
  openFieldMode: boolean;

  private readonly _ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly _ownedMaterials: THREE.Material[] = [];
  private readonly _ownedTextures: THREE.Texture[] = [];

  // Static / semi-static arena sub-groups
  private readonly _stepPlatformGroup: THREE.Group;
  private readonly _wallAssemblyGroup: THREE.Group;
  private readonly _brakeZoneFloorMat: THREE.MeshBasicMaterial;
  private readonly _gateRingMats: THREE.MeshStandardMaterial[] = [];

  // Live sensor & telemetry visuals
  private readonly _vl53BeamGroup: THREE.Group;
  private readonly _vl53ConeMesh: THREE.Mesh;
  private readonly _vl53ConeMat: THREE.MeshBasicMaterial;
  private readonly _vl53CoreLine: THREE.Line;
  private readonly _vl53CorePos: Float32Array;
  private readonly _vl53CoreMat: THREE.LineBasicMaterial;
  private readonly _vl53SpotGroup: THREE.Group;
  private readonly _vl53SpotMat: THREE.MeshBasicMaterial;

  private readonly _tfLunaGroup: THREE.Group;
  private readonly _tfLunaConeMesh: THREE.Mesh;
  private readonly _tfLunaConeMat: THREE.MeshBasicMaterial;
  private readonly _tfLunaCoreLine: THREE.Line;
  private readonly _tfLunaCorePos: Float32Array;
  private readonly _tfLunaCoreMat: THREE.LineBasicMaterial;
  private readonly _tfLunaReticleGroup: THREE.Group;
  private readonly _tfLunaReticleInnerMat: THREE.MeshBasicMaterial;
  private readonly _tfLunaReticleOuterMesh: THREE.Mesh;
  private readonly _tfLunaReticleOuterMat: THREE.MeshBasicMaterial;

  // LDROBOT LD19 / D300 360° Omni LiDAR live 36-ray laser ring, hit dots & safety bubble
  private readonly _omniGroup: THREE.Group;
  private readonly _omniRaysLines: THREE.LineSegments;
  private readonly _omniRaysPosAttr: THREE.BufferAttribute;
  private readonly _omniRaysColAttr: THREE.BufferAttribute;
  private readonly _omniHitPoints: THREE.Points;
  private readonly _omniHitPosAttr: THREE.BufferAttribute;
  private readonly _omniHitColAttr: THREE.BufferAttribute;
  private readonly _omniBubbleLoop: THREE.LineLoop;
  private readonly _omniBubbleMat: THREE.LineBasicMaterial;

  private readonly _altGhostGroup: THREE.Group;
  private readonly _altGhostMat: THREE.LineDashedMaterial;
  private readonly _altGhostDiscMat: THREE.MeshBasicMaterial;

  private readonly _shadowBlobMesh: THREE.Mesh;
  private readonly _shadowBlobMat: THREE.MeshBasicMaterial;

  private readonly _motorArrows: MotorArrowVisual[] = [];

  // 320-point trajectory ring buffer + ordered ribbon buffer
  private readonly _trailLine: THREE.Line;
  private readonly _trailGeo: THREE.BufferGeometry;
  private readonly _trailAttrPos: THREE.BufferAttribute;
  private readonly _trailAttrCol: THREE.BufferAttribute;
  private readonly _ringPositions = new Float32Array(TRAIL_CAPACITY * 3);
  private readonly _ringSpeeds = new Float32Array(TRAIL_CAPACITY);
  private _ringHead = 0;
  private _ringCount = 0;
  private readonly _lastTrailSamplePos = new THREE.Vector3();
  private _hasTrailSample = false;

  // 3D Wind streamers
  private readonly _windGroup: THREE.Group;
  private readonly _windLineSegments: THREE.LineSegments;
  private readonly _windPosAttr: THREE.BufferAttribute;
  private readonly _windLineMat: THREE.LineBasicMaterial;
  private readonly _windParticles: THREE.Points;
  private readonly _windParticleAttr: THREE.BufferAttribute;
  private readonly _windParticleMat: THREE.PointsMaterial;
  private readonly _windSeeds: WindStreamerSeed[] = [];

  // 4-Mode Camera controller state
  private _lastCamMode: SimCameraMode | null = null;
  private _camInitialized = false;
  private _chaseYawRad = 0;
  private readonly _chaseCamPos = new THREE.Vector3(0, 210, 420);
  private readonly _chaseLookTarget = new THREE.Vector3(0, 28, -80);
  private readonly _tripodLookTarget = new THREE.Vector3(0, 40, 0);
  private readonly _orbitTrackedPos = new THREE.Vector3(0, 0, 0);
  private _cachedFpvTiltDeg = DEFAULT_FPV_TILT_DEG;
  private _lastVisualFpvTiltDeg = DEFAULT_FPV_TILT_DEG;
  private readonly _fpvTiltQuat = new THREE.Quaternion().setFromAxisAngle(X_AXIS, FPV_TILT_RAD);

  // Reusable scratch math objects (zero GC pressure in 60fps loop)
  private _animTime = 0;
  private readonly _tmpQuat = new THREE.Quaternion();
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _tmpVecA = new THREE.Vector3();
  private readonly _tmpVecB = new THREE.Vector3();
  private readonly _tmpVecC = new THREE.Vector3();
  private readonly _tmpColor = new THREE.Color();
  private readonly _colCyan = new THREE.Color(0x38bdf8);
  private readonly _colEmerald = new THREE.Color(0x10b981);
  private readonly _colOrange = new THREE.Color(0xf97316);

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'SimFlightTestArena';
    this.group.visible = false; // Hidden by default until Simulator Mode activates

    this.showVectors = true;
    this.closeWallMode = false;
    this.openFieldMode = false;

    // 1. Build Static Indoor Flight Test Lab Environment
    this._buildLabFloorAndPerimeter();
    this._buildAltitudeRulerPole();
    this._stepPlatformGroup = this._buildStepPlatform();
    this.group.add(this._stepPlatformGroup);

    const wallBuilt = this._buildObstacleWallAssembly();
    this._wallAssemblyGroup = wallBuilt.wallGroup;
    this._brakeZoneFloorMat = wallBuilt.brakeZoneMat;
    this.group.add(this._wallAssemblyGroup);

    this._buildNeonRaceGates();

    // 2. Build Live 3D Telemetry & Sensor Visual Primitives
    const vl53 = this._buildVl53Visuals();
    this._vl53BeamGroup = vl53.group;
    this._vl53ConeMesh = vl53.coneMesh;
    this._vl53ConeMat = vl53.coneMat;
    this._vl53CoreLine = vl53.coreLine;
    this._vl53CorePos = vl53.corePos;
    this._vl53CoreMat = vl53.coreMat;
    this._vl53SpotGroup = vl53.spotGroup;
    this._vl53SpotMat = vl53.spotMat;
    this.group.add(this._vl53BeamGroup);

    const tfLuna = this._buildTfLunaVisuals();
    this._tfLunaGroup = tfLuna.group;
    this._tfLunaConeMesh = tfLuna.coneMesh;
    this._tfLunaConeMat = tfLuna.coneMat;
    this._tfLunaCoreLine = tfLuna.coreLine;
    this._tfLunaCorePos = tfLuna.corePos;
    this._tfLunaCoreMat = tfLuna.coreMat;
    this._tfLunaReticleGroup = tfLuna.reticleGroup;
    this._tfLunaReticleInnerMat = tfLuna.reticleInnerMat;
    this._tfLunaReticleOuterMesh = tfLuna.reticleOuterMesh;
    this._tfLunaReticleOuterMat = tfLuna.reticleOuterMat;
    this.group.add(this._tfLunaGroup);

    const omni = this._buildOmniLidarVisuals();
    this._omniGroup = omni.group;
    this._omniRaysLines = omni.raysLines;
    this._omniRaysPosAttr = omni.raysPosAttr;
    this._omniRaysColAttr = omni.raysColAttr;
    this._omniHitPoints = omni.hitPoints;
    this._omniHitPosAttr = omni.hitPosAttr;
    this._omniHitColAttr = omni.hitColAttr;
    this._omniBubbleLoop = omni.bubbleLoop;
    this._omniBubbleMat = omni.bubbleMat;
    this.group.add(this._omniGroup);

    const altGhost = this._buildAltitudeGhostRing();
    this._altGhostGroup = altGhost.group;
    this._altGhostMat = altGhost.lineMat;
    this._altGhostDiscMat = altGhost.discMat;
    this.group.add(this._altGhostGroup);

    const shadow = this._buildGroundShadowBlob();
    this._shadowBlobMesh = shadow.mesh;
    this._shadowBlobMat = shadow.mat;
    this.group.add(this._shadowBlobMesh);

    this._buildMotorThrustArrows();

    const trail = this._buildTrajectoryTrail();
    this._trailLine = trail.line;
    this._trailGeo = trail.geo;
    this._trailAttrPos = trail.attrPos;
    this._trailAttrCol = trail.attrCol;
    this.group.add(this._trailLine);

    const wind = this._buildWindStreamers();
    this._windGroup = wind.group;
    this._windLineSegments = wind.lines;
    this._windPosAttr = wind.linePosAttr;
    this._windLineMat = wind.lineMat;
    this._windParticles = wind.particles;
    this._windParticleAttr = wind.particleAttr;
    this._windParticleMat = wind.particleMat;
    this.group.add(this._windGroup);

    this.setCloseWallMode(false);

    // 3. Bind Exact Analytical ArenaWorldQuery Implementation
    this.worldQuery = {
      getFloorHeightMm: (xMm: number, zMm: number): number =>
        this._getFloorHeightMm(xMm, zMm),
      raycastDownMm: (
        originMm: [number, number, number],
        downDir: [number, number, number],
        maxMm: number
      ): number | null => this._raycastDownMm(originMm, downDir, maxMm),
      raycastForwardCm: (
        originMm: [number, number, number],
        forwardDir: [number, number, number],
        maxCm: number
      ): { distCm: number; hitPointMm: [number, number, number] } | null =>
        this._raycastForwardCm(originMm, forwardDir, maxCm),
      resolveHorizontalCollisions: (
        posMm: [number, number, number],
        velMmS: [number, number, number],
        radiusMm: number
      ): { collided: boolean; impactSpeedMmS: number } =>
        this._resolveHorizontalCollisions(posMm, velMmS, radiusMm),
    };
  }

  // -------------------------------------------------------------------------
  // Public Control Helpers
  // -------------------------------------------------------------------------
  setVisible(visible: boolean): void {
    if (this.group.visible !== visible) {
      this.group.visible = visible;
      if (visible) {
        this._camInitialized = false;
      }
    }
  }

  /**
   * Moves the LiDAR Obstacle Test Wall closer (`z = -1150 mm` front face) and hides the
   * raised Step Platform when running the dedicated `tfluna_wall_brake` scenario, or restores
   * center-lane lab layout (`z = -2190 mm` wall front face + active `400 mm` Step Platform).
   */
  setCloseWallMode(close: boolean): void {
    this.closeWallMode = close;
    this.openFieldMode = false;
    const frontZ = close ? WALL_CLOSE_FRONT_Z_MM : WALL_DEFAULT_FRONT_Z_MM;
    this._wallAssemblyGroup.position.set(0, 0, frontZ);
    this._stepPlatformGroup.position.set(0, 0, 0);
    this._stepPlatformGroup.visible = !close;
  }

  /**
   * Opens up the central North (-Z) runway across the 20m × 20m outdoor field by shifting the
   * +40cm Step Platform & TF-Luna Obstacle Wall off to dedicated side test bays so Free Flight,
   * PID Step, Battery Shootout, and Wind labs enjoy an unobstructed horizon & FPV gate course.
   */
  setOpenFieldLayout(open: boolean): void {
    this.openFieldMode = open;
    if (open) {
      this.closeWallMode = false;
      this._stepPlatformGroup.visible = true;
      this._stepPlatformGroup.position.set(2800, 0, -2400);
      this._wallAssemblyGroup.position.set(-3400, 0, -4200);
    } else {
      this.setCloseWallMode(this.closeWallMode);
    }
  }

  setShowVectors(show: boolean): void {
    this.showVectors = show;
    if (!show) {
      for (const arrow of this._motorArrows) {
        arrow.root.visible = false;
      }
    }
  }

  clearTrail(): void {
    this._ringHead = 0;
    this._ringCount = 0;
    this._hasTrailSample = false;
    this._trailGeo.setDrawRange(0, 0);
  }

  resetCameraRig(state?: SimState): void {
    this._camInitialized = false;
    if (state) {
      this._orbitTrackedPos.set(
        state.positionMm[0],
        state.positionMm[1],
        state.positionMm[2]
      );
    }
  }

  // -------------------------------------------------------------------------
  // Resource Tracking & Clean Disposal
  // -------------------------------------------------------------------------
  private _trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this._ownedGeometries.push(geo);
    return geo;
  }

  private _trackMat<T extends THREE.Material>(mat: T): T {
    this._ownedMaterials.push(mat);
    return mat;
  }

  private _trackTex<T extends THREE.Texture>(tex: T | null): T | null {
    if (tex) this._ownedTextures.push(tex);
    return tex;
  }

  dispose(): void {
    for (const geo of this._ownedGeometries) {
      geo.dispose();
    }
    for (const mat of this._ownedMaterials) {
      mat.dispose();
    }
    for (const tex of this._ownedTextures) {
      tex.dispose();
    }
    this._ownedGeometries.length = 0;
    this._ownedMaterials.length = 0;
    this._ownedTextures.length = 0;
  }

  // -------------------------------------------------------------------------
  // Section 1: 3D Outdoor Flight Field Construction
  // -------------------------------------------------------------------------
  private _getActiveWallBounds(): [number, number, number, number] {
    const wx = this.openFieldMode ? -3400 : 0;
    const frontZ = this.openFieldMode
      ? -4200
      : this.closeWallMode
        ? WALL_CLOSE_FRONT_Z_MM
        : WALL_DEFAULT_FRONT_Z_MM;
    return [wx - WALL_HALF_X_MM, wx + WALL_HALF_X_MM, frontZ - WALL_THICKNESS_MM, frontZ];
  }

  private _getActiveStepBounds(): [number, number, number, number] {
    const ox = this.openFieldMode ? 2800 : 0;
    const oz = this.openFieldMode ? -2400 : 0;
    return [ox - STEP_HALF_X_MM, ox + STEP_HALF_X_MM, STEP_MIN_Z_MM + oz, STEP_MAX_Z_MM + oz];
  }

  private _buildLabFloorAndPerimeter(): void {
    const floorRoot = new THREE.Group();
    floorRoot.name = 'ArenaOutdoorFlightField';

    // 1. Outdoor Twilight-Dusk Sky Dome (32m radius) for open-air spatial depth
    const skyTex = this._trackTex(
      createCanvasTex(512, 256, (ctx, w, h) => {
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0.0, '#040812');
        grad.addColorStop(0.32, '#0a162b');
        grad.addColorStop(0.47, '#162f52');
        grad.addColorStop(0.51, '#1e4266');
        grad.addColorStop(0.55, '#0d1a2e');
        grad.addColorStop(1.0, '#070d18');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Subtle horizon glow band
        const hzGrad = ctx.createLinearGradient(0, h * 0.44, 0, h * 0.54);
        hzGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
        hzGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.16)');
        hzGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = hzGrad;
        ctx.fillRect(0, h * 0.44, w, h * 0.1);

        // Soft upper-hemisphere star specks
        ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
        for (let i = 0; i < 65; i++) {
          const sx = ((Math.sin(i * 127.1 + 1.3) * 43758.5453) % 1 + 1) % 1;
          const sy = ((Math.sin(i * 311.7 + 4.9) * 29432.1731) % 1 + 1) % 1;
          const r = 0.7 + (i % 3) * 0.4;
          ctx.beginPath();
          ctx.arc(sx * w, sy * h * 0.38, r, 0, Math.PI * 2);
          ctx.fill();
        }
      })
    );
    const skyGeo = this._trackGeo(new THREE.SphereGeometry(32000, 32, 16));
    const skyMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        map: skyTex,
        color: skyTex ? 0xffffff : 0x0d1b30,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      })
    );
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.position.y = 0;
    floorRoot.add(skyDome);

    // 2. Surrounding 56m × 56m Open-Field Outer Apron (blends into distance fog)
    const apronTex = this._trackTex(
      createCanvasTex(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#091418';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.09)';
          ctx.lineWidth = 2;
          ctx.strokeRect(1, 1, w - 2, h - 2);
        },
        [28, 28]
      )
    );
    const apronGeo = this._trackGeo(
      new THREE.PlaneGeometry(OUTER_TERRAIN_SIZE_MM, OUTER_TERRAIN_SIZE_MM)
    );
    apronGeo.rotateX(-Math.PI / 2);
    const apronMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: apronTex ? 0xffffff : 0x091418,
        map: apronTex,
        roughness: 0.96,
        metalness: 0.04,
      })
    );
    const apronMesh = new THREE.Mesh(apronGeo, apronMat);
    apronMesh.position.y = -3.0;
    floorRoot.add(apronMesh);

    // 3. Primary 20m × 20m Outdoor Flight Field Surface (20×20 = 1.0m major tiles, 200mm sub-grid)
    const matTex = this._trackTex(
      createCanvasTex(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#0b1521';
          ctx.fillRect(0, 0, w, h);

          // Subtle outdoor turf/tarmac micro-grid inside each 1.0m tile (5×5 = 200mm sub-divisions)
          ctx.strokeStyle = 'rgba(20, 83, 95, 0.25)';
          ctx.lineWidth = 1;
          const step = w / 5;
          for (let i = 1; i < 5; i++) {
            const p = Math.round(i * step) + 0.5;
            ctx.beginPath();
            ctx.moveTo(p, 0);
            ctx.lineTo(p, h);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(0, p);
            ctx.lineTo(w, p);
            ctx.stroke();
          }

          // Crisp 1.0m major field tile border
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
          ctx.lineWidth = 2;
          ctx.strokeRect(1, 1, w - 2, h - 2);

          // Corner calibration crosshair ticks
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, 12);
          ctx.lineTo(12, 12);
          ctx.lineTo(12, 0);
          ctx.stroke();
        },
        [20, 20]
      )
    );

    const floorGeo = this._trackGeo(
      new THREE.PlaneGeometry(LAB_FLOOR_SIZE_MM, LAB_FLOOR_SIZE_MM)
    );
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: matTex ? 0xffffff : 0x0b1521,
        map: matTex,
        roughness: 0.88,
        metalness: 0.1,
      })
    );
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -0.2;
    floorMesh.receiveShadow = true;
    floorRoot.add(floorMesh);

    // 1.0 m Major Outdoor Field Grid across 20000 × 20000 mm
    const majorGrid = new THREE.GridHelper(LAB_FLOOR_SIZE_MM, 20, 0x0ea5e9, 0x16324f);
    majorGrid.position.y = 0.4;
    this._styleGridHelper(majorGrid, 0.46);
    floorRoot.add(majorGrid);

    // 200 mm Center Precision Grid (4000 × 4000 mm around Launch Pad)
    const centerGrid = new THREE.GridHelper(4000, 20, 0x38bdf8, 0x172e4d);
    centerGrid.position.y = 0.7;
    this._styleGridHelper(centerGrid, 0.36);
    floorRoot.add(centerGrid);

    // Glowing Cyan/Orange MICRO-X110 Launch H-Pad at (0, 0, 0)
    const hpadTex = this._trackTex(
      createCanvasTex(512, 512, (ctx, w, h) => {
        const cx = w / 2;
        const cy = h / 2;
        ctx.clearRect(0, 0, w, h);

        // Dark octagonal/circular helipad base
        ctx.fillStyle = 'rgba(11, 19, 35, 0.94)';
        ctx.beginPath();
        ctx.arc(cx, cy, 236, 0, Math.PI * 2);
        ctx.fill();

        // Outer glowing cyan ring
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(cx, cy, 232, 0, Math.PI * 2);
        ctx.stroke();

        // Dashed signal-orange safety ring
        ctx.save();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 6;
        ctx.setLineDash([26, 16]);
        ctx.beginPath();
        ctx.arc(cx, cy, 206, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Inner precision crosshair circle
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 138, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(cx - 175, cy);
        ctx.lineTo(cx + 175, cy);
        ctx.moveTo(cx, cy - 175);
        ctx.lineTo(cx, cy + 175);
        ctx.stroke();

        // Bold "H" Helipad Emblem
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(cx - 58, cy - 66, 22, 132);
        ctx.fillRect(cx + 36, cy - 66, 22, 132);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(cx - 58, cy - 11, 116, 22);

        // Forward (-Z / North) Nose Alignment Chevron at top of texture
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.moveTo(cx, 32);
        ctx.lineTo(cx - 22, 64);
        ctx.lineTo(cx + 22, 64);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 24px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('NOSE -Z', cx, 92);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 26px monospace';
        ctx.fillText('MICRO-X110', cx, 412);
        ctx.fillStyle = '#fb923c';
        ctx.font = 'bold 17px monospace';
        ctx.fillText('20m FIELD PAD (0,0)', cx, 438);
      })
    );

    const hpadGeo = this._trackGeo(new THREE.PlaneGeometry(380, 380));
    hpadGeo.rotateX(-Math.PI / 2);
    const hpadMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        map: hpadTex,
        color: hpadTex ? 0xffffff : 0x38bdf8,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    const hpadMesh = new THREE.Mesh(hpadGeo, hpadMat);
    hpadMesh.position.set(0, 1.2, 0);
    floorRoot.add(hpadMesh);

    // 2 Secondary Remote Outdoor Landing Helipads for navigation & long-range flights
    const remotePads: readonly { x: number; z: number; label: string; color: string; hex: number }[] = [
      { x: 4500, z: -4500, label: 'PAD B • NE', color: '#34d399', hex: 0x10b981 },
      { x: -4500, z: 3500, label: 'PAD C • SW', color: '#c084fc', hex: 0xa855f7 },
    ];
    for (const pad of remotePads) {
      const padRingGeo = this._trackGeo(new THREE.RingGeometry(240, 265, 48));
      padRingGeo.rotateX(-Math.PI / 2);
      const padRingMat = this._trackMat(
        new THREE.MeshBasicMaterial({
          color: pad.hex,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const padRing = new THREE.Mesh(padRingGeo, padRingMat);
      padRing.position.set(pad.x, 1.2, pad.z);
      floorRoot.add(padRing);

      const padTag = this._createFloorDecalMesh(pad.label, pad.color, 340, 80);
      padTag.position.set(pad.x, 1.4, pad.z);
      floorRoot.add(padTag);
    }

    // Radial Range Rings: 1.0m, 2.0m, 5.0m, 8.0m
    const rangeConfigs: readonly { r: number; color: number; label: string; tagW: number }[] = [
      { r: 1000, color: 0x38bdf8, label: 'R 1.0m', tagW: 165 },
      { r: 2000, color: 0x0ea5e9, label: 'R 2.0m', tagW: 185 },
      { r: 5000, color: 0x10b981, label: 'R 5.0m', tagW: 260 },
      { r: 8000, color: 0xf97316, label: 'R 8.0m', tagW: 310 },
    ];

    for (const rc of rangeConfigs) {
      const halfW = rc.r >= 5000 ? 10 : 5;
      const ringGeo = this._trackGeo(new THREE.RingGeometry(rc.r - halfW, rc.r + halfW, 128));
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = this._trackMat(
        new THREE.MeshBasicMaterial({
          color: rc.color,
          transparent: true,
          opacity: rc.r >= 5000 ? 0.32 : 0.38,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.y = 1.0;
      floorRoot.add(ringMesh);

      const tagColor =
        rc.color === 0xf97316 ? '#fb923c' : rc.color === 0x10b981 ? '#34d399' : '#38bdf8';
      const tag = this._createFloorDecalMesh(rc.label, tagColor, rc.tagW, Math.round(rc.tagW * 0.3));
      tag.position.set(rc.r, 1.3, 0);
      floorRoot.add(tag);
    }

    // North-South & East-West Runway Centerline Guides across the 20m field
    const nsCorridorGeo = this._trackGeo(new THREE.PlaneGeometry(18, 18400));
    nsCorridorGeo.rotateX(-Math.PI / 2);
    const corridorMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      })
    );
    const nsLine = new THREE.Mesh(nsCorridorGeo, corridorMat);
    nsLine.position.set(0, 0.85, 0);
    floorRoot.add(nsLine);

    const ewLine = new THREE.Mesh(nsCorridorGeo, corridorMat);
    ewLine.rotation.y = Math.PI / 2;
    ewLine.position.set(0, 0.85, 0);
    floorRoot.add(ewLine);

    // Cardinal Compass Markers at ±8.6m
    for (const cm of [
      { x: 0, z: -8700, label: 'N (-Z) • 20m FIELD', css: '#34d399' },
      { x: 0, z: 8700, label: 'S (+Z)', css: '#94a3b8' },
      { x: 8700, z: 0, label: 'E (+X)', css: '#38bdf8' },
      { x: -8700, z: 0, label: 'W (-X)', css: '#38bdf8' },
    ]) {
      const m = this._createFloorDecalMesh(cm.label, cm.css, 460, 100);
      m.position.set(cm.x, 1.35, cm.z);
      floorRoot.add(m);
    }

    // Outdoor Geofence Safety Curbs & Beacon Posts at ±9800 mm (19.6m × 19.6m perimeter)
    const curbMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.55,
        metalness: 0.45,
      })
    );
    const stripeTex = this._trackTex(
      createCanvasTex(
        256,
        64,
        (ctx, w, h) => {
          ctx.fillStyle = '#111827';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#f59e0b';
          for (let x = -h; x < w + h; x += 48) {
            ctx.beginPath();
            ctx.moveTo(x, h);
            ctx.lineTo(x + 24, h);
            ctx.lineTo(x + 24 + h, 0);
            ctx.lineTo(x + h, 0);
            ctx.closePath();
            ctx.fill();
          }
        },
        [72, 1]
      )
    );
    const curbStripeMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: stripeTex ? 0xffffff : 0xf59e0b,
        map: stripeTex,
        roughness: 0.45,
        metalness: 0.2,
      })
    );

    const span = ROOM_HALF_BOUND_MM * 2; // 19600 mm
    const curbLenGeo = this._trackGeo(new THREE.BoxGeometry(span + 120, 64, 96));
    const curbTopGeo = this._trackGeo(new THREE.BoxGeometry(span + 122, 8, 68));

    for (const side of [
      { x: 0, z: -ROOM_HALF_BOUND_MM, rotY: 0 },
      { x: 0, z: ROOM_HALF_BOUND_MM, rotY: 0 },
      { x: -ROOM_HALF_BOUND_MM, z: 0, rotY: Math.PI / 2 },
      { x: ROOM_HALF_BOUND_MM, z: 0, rotY: Math.PI / 2 },
    ]) {
      const curb = new THREE.Mesh(curbLenGeo, curbMat);
      curb.position.set(side.x, 32, side.z);
      curb.rotation.y = side.rotY;
      curb.receiveShadow = true;
      floorRoot.add(curb);

      const topStripe = new THREE.Mesh(curbTopGeo, curbStripeMat);
      topStripe.position.set(side.x, 66, side.z);
      topStripe.rotation.y = side.rotY;
      floorRoot.add(topStripe);
    }

    // 16 Perimeter Safety Bollard Posts around the 19.6m square + Tall Corner Airspace Pylons
    const postGeo = this._trackGeo(new THREE.CylinderGeometry(36, 44, 1800, 14));
    const postCapGeo = this._trackGeo(new THREE.CylinderGeometry(42, 42, 46, 14));
    const postCapMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      })
    );

    const B = ROOM_HALF_BOUND_MM;
    const H = B * 0.5;
    const postCoords: [number, number][] = [
      [-B, -B], [-H, -B], [0, -B], [H, -B], [B, -B],
      [-B, -H], [B, -H],
      [-B, 0], [B, 0],
      [-B, H], [B, H],
      [-B, B], [-H, B], [0, B], [H, B], [B, B],
    ];

    for (const [px, pz] of postCoords) {
      const post = new THREE.Mesh(postGeo, curbMat);
      post.position.set(px, 900, pz);
      floorRoot.add(post);

      const cap = new THREE.Mesh(postCapGeo, postCapMat);
      cap.position.set(px, 1800, pz);
      floorRoot.add(cap);
    }

    // Translucent Outdoor Geofence Perimeter Rails (y = 1.0m, y = 2.4m) + Corner 8.0m Ceiling Markers
    const fencePts: THREE.Vector3[] = [];
    const corners: [number, number][] = [
      [-B, -B],
      [B, -B],
      [B, B],
      [-B, B],
    ];
    for (const fy of [1000, 2400]) {
      for (let i = 0; i < 4; i++) {
        const [x0, z0] = corners[i];
        const [x1, z1] = corners[(i + 1) % 4];
        fencePts.push(new THREE.Vector3(x0, fy, z0), new THREE.Vector3(x1, fy, z1));
      }
    }
    // Subtle corner vertical airspace guides up to the 8.0m ceiling + high ceiling ring
    for (let i = 0; i < 4; i++) {
      const [x0, z0] = corners[i];
      const [x1, z1] = corners[(i + 1) % 4];
      fencePts.push(new THREE.Vector3(x0, 1800, z0), new THREE.Vector3(x0, ROOM_WALL_HEIGHT_MM, z0));
      fencePts.push(
        new THREE.Vector3(x0, ROOM_WALL_HEIGHT_MM, z0),
        new THREE.Vector3(x1, ROOM_WALL_HEIGHT_MM, z1)
      );
    }
    const fenceGeo = this._trackGeo(new THREE.BufferGeometry().setFromPoints(fencePts));
    const fenceMat = this._trackMat(
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.2,
      })
    );
    floorRoot.add(new THREE.LineSegments(fenceGeo, fenceMat));

    this.group.add(floorRoot);
  }

  private _styleGridHelper(grid: THREE.GridHelper, opacity: number): void {
    this._trackGeo(grid.geometry);
    const mats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const m of mats) {
      this._trackMat(m);
      m.transparent = true;
      m.opacity = opacity;
      m.depthWrite = false;
    }
  }

  private _createFloorDecalMesh(
    text: string,
    accentCss: string,
    widthMm: number,
    depthMm: number
  ): THREE.Mesh {
    const tex = this._trackTex(
      createCanvasTex(256, 80, (ctx, w, h) => {
        ctx.fillStyle = 'rgba(11, 18, 32, 0.88)';
        ctx.strokeStyle = accentCss;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(6, 6, w - 12, h - 12, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = accentCss;
        ctx.font = 'bold 30px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, w / 2, h / 2 + 1);
      })
    );
    const geo = this._trackGeo(new THREE.PlaneGeometry(widthMm, depthMm));
    geo.rotateX(-Math.PI / 2);
    const mat = this._trackMat(
      new THREE.MeshBasicMaterial({
        map: tex,
        color: tex ? 0xffffff : 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    );
    return new THREE.Mesh(geo, mat);
  }

  private _createBillboardPanel(
    title: string,
    subtitle: string,
    accentCss: string,
    widthMm: number,
    heightMm: number
  ): THREE.Sprite {
    const tex = this._trackTex(
      createCanvasTex(512, 136, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(10, 16, 29, 0.92)';
        ctx.strokeStyle = accentCss;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.roundRect(8, 10, w - 16, h - 20, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = accentCss;
        ctx.beginPath();
        ctx.arc(38, h / 2, 10, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.font = subtitle ? 'bold 30px monospace' : 'bold 34px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(title, 62, subtitle ? 58 : 78);

        if (subtitle) {
          ctx.fillStyle = accentCss;
          ctx.font = 'bold 21px monospace';
          ctx.fillText(subtitle, 62, 96);
        }
      })
    );
    const mat = this._trackMat(
      new THREE.SpriteMaterial({
        map: tex,
        color: tex ? 0xffffff : 0x38bdf8,
        transparent: true,
        depthWrite: false,
      })
    );
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(widthMm, heightMm, 1);
    return sprite;
  }

  private _buildAltitudeRulerPole(): void {
    const rulerGroup = new THREE.Group();
    rulerGroup.name = 'AltitudeRulerPole';
    rulerGroup.position.set(-680, 0, -560);

    const poleMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.65,
        roughness: 0.35,
      })
    );

    // Weighted base disc
    const baseGeo = this._trackGeo(new THREE.CylinderGeometry(72, 84, 18, 24));
    const baseMesh = new THREE.Mesh(baseGeo, poleMat);
    baseMesh.position.y = 9;
    baseMesh.receiveShadow = true;
    rulerGroup.add(baseMesh);

    // Vertical graduated outdoor altitude tower (0 .. 6200 mm)
    const mastGeo = this._trackGeo(new THREE.CylinderGeometry(10, 14, 6200, 16));
    const mastMesh = new THREE.Mesh(mastGeo, poleMat);
    mastMesh.position.y = 3100;
    mastMesh.castShadow = true;
    rulerGroup.add(mastMesh);

    // Minor 50cm graduation ticks every 500mm up to 6.0m
    const minorTickGeo = this._trackGeo(new THREE.BoxGeometry(34, 5, 8));
    const minorTickMat = this._trackMat(
      new THREE.MeshBasicMaterial({ color: 0x475569 })
    );
    for (let yMm = 500; yMm <= 6000; yMm += 500) {
      if (yMm === 500 || yMm === 1000 || yMm === 2000 || yMm === 4000 || yMm === 6000) continue;
      const tick = new THREE.Mesh(minorTickGeo, minorTickMat);
      tick.position.set(18, yMm, 0);
      rulerGroup.add(tick);
    }

    // Glowing Major Altitude Marks: 25cm, 50cm (Hover Target), 1m, 2m, 4m, 6m
    const majorTicks: readonly {
      yMm: number;
      title: string;
      sub: string;
      hex: number;
      css: string;
      armLen: number;
    }[] = [
      { yMm: 250, title: '25 cm', sub: '250 mm AGL', hex: 0x38bdf8, css: '#38bdf8', armLen: 68 },
      {
        yMm: 500,
        title: '50 cm',
        sub: 'HOVER TARGET',
        hex: 0x10b981,
        css: '#10b981',
        armLen: 108,
      },
      { yMm: 1000, title: '1.0 m', sub: '100 cm AGL', hex: 0x60a5fa, css: '#60a5fa', armLen: 82 },
      { yMm: 2000, title: '2.0 m', sub: '200 cm AGL', hex: 0x38bdf8, css: '#38bdf8', armLen: 96 },
      { yMm: 4000, title: '4.0 m', sub: 'MID ALTITUDE', hex: 0xf59e0b, css: '#f59e0b', armLen: 110 },
      { yMm: 6000, title: '6.0 m', sub: 'CEILING 8.0m', hex: 0xf97316, css: '#fb923c', armLen: 120 },
    ];

    const collarGeo = this._trackGeo(new THREE.CylinderGeometry(18, 18, 14, 16));

    for (const mt of majorTicks) {
      const glowMat = this._trackMat(
        new THREE.MeshStandardMaterial({
          color: mt.hex,
          emissive: mt.hex,
          emissiveIntensity: mt.yMm === 500 || mt.yMm >= 4000 ? 1.35 : 0.9,
          roughness: 0.25,
        })
      );

      const collar = new THREE.Mesh(collarGeo, glowMat);
      collar.position.y = mt.yMm;
      rulerGroup.add(collar);

      const barGeo = this._trackGeo(new THREE.BoxGeometry(mt.armLen, 7, 9));
      const bar = new THREE.Mesh(barGeo, glowMat);
      bar.position.set(mt.armLen / 2, mt.yMm, 0);
      rulerGroup.add(bar);

      const isHigh = mt.yMm >= 2000;
      const badge = this._createBillboardPanel(
        mt.title,
        mt.sub,
        mt.css,
        isHigh ? 250 : mt.yMm === 500 ? 195 : 165,
        isHigh ? 64 : mt.yMm === 500 ? 52 : 44
      );
      badge.position.set(isHigh ? -145 : -105, mt.yMm + 4, 0);
      rulerGroup.add(badge);
    }

    this.group.add(rulerGroup);
  }

  private _buildStepPlatform(): THREE.Group {
    const stepGroup = new THREE.Group();
    stepGroup.name = 'RaisedTerrainStepPlatform';

    // 800 × 400 × 900 mm box centered at (0, 200, -1100), top at y = 400 mm
    const bodyGeo = this._trackGeo(
      new THREE.BoxGeometry(STEP_HALF_X_MM * 2, STEP_HEIGHT_MM, STEP_HALF_Z_MM * 2)
    );
    const bodyMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x152033,
        roughness: 0.72,
        metalness: 0.22,
      })
    );
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.position.set(0, STEP_HEIGHT_MM / 2, STEP_CENTER_Z_MM);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    stepGroup.add(bodyMesh);

    // Crisp glowing cyan CAD-style wireframe edge highlight on step block
    const edgeGeo = this._trackGeo(new THREE.EdgesGeometry(bodyGeo));
    const edgeMat = this._trackMat(
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.58,
      })
    );
    const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
    edgeLines.position.copy(bodyMesh.position);
    stepGroup.add(edgeLines);

    // Procedural Top Deck Decal: "STEP +40cm (VL53L0X TEST)" + 100mm grid & climb chevrons
    const topDecalTex = this._trackTex(
      createCanvasTex(512, 576, (ctx, w, h) => {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);

        // 100mm calibration sub-grid
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.lineWidth = 2;
        for (let i = 1; i < 8; i++) {
          const x = (i / 8) * w;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let j = 1; j < 9; j++) {
          const y = (j / 9) * h;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        // Chamfered yellow/black hazard stripes along front (+Z = bottom of canvas) & rear (-Z = top)
        const drawHazardBand = (yTop: number, bandH: number) => {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, yTop, w, bandH);
          ctx.clip();
          ctx.fillStyle = '#111827';
          ctx.fillRect(0, yTop, w, bandH);
          ctx.fillStyle = '#f59e0b';
          for (let x = -bandH; x < w + bandH; x += 44) {
            ctx.beginPath();
            ctx.moveTo(x, yTop + bandH);
            ctx.lineTo(x + 22, yTop + bandH);
            ctx.lineTo(x + 22 + bandH, yTop);
            ctx.lineTo(x + bandH, yTop);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        };
        drawHazardBand(0, 38);
        drawHazardBand(h - 38, 38);

        // Side cyan border rails
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 6;
        ctx.strokeRect(10, 42, w - 20, h - 84);

        // Forward (-Z) climb chevrons
        for (const cy of [150, 430]) {
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(w / 2 - 48, cy + 20);
          ctx.lineTo(w / 2, cy - 12);
          ctx.lineTo(w / 2 + 48, cy + 20);
          ctx.stroke();
        }

        // Center Title Plate
        ctx.fillStyle = 'rgba(11, 18, 32, 0.92)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(42, 224, w - 84, 128, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 38px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('STEP +40cm', w / 2, 278);

        ctx.fillStyle = '#34d399';
        ctx.font = 'bold 24px monospace';
        ctx.fillText('(VL53L0X TEST)', w / 2, 322);
      })
    );

    const topDecalGeo = this._trackGeo(
      new THREE.PlaneGeometry(STEP_HALF_X_MM * 2 - 8, STEP_HALF_Z_MM * 2 - 8)
    );
    topDecalGeo.rotateX(-Math.PI / 2);
    const topDecalMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: topDecalTex ? 0xffffff : 0x1e293b,
        map: topDecalTex,
        roughness: 0.62,
        metalness: 0.15,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    const topDecalMesh = new THREE.Mesh(topDecalGeo, topDecalMat);
    topDecalMesh.position.set(0, STEP_HEIGHT_MM + 0.6, STEP_CENTER_Z_MM);
    topDecalMesh.receiveShadow = true;
    stepGroup.add(topDecalMesh);

    // Front Vertical Face Decal facing the Launch Pad (+Z face at z = -650 mm)
    const frontFaceTex = this._trackTex(
      createCanvasTex(512, 256, (ctx, w, h) => {
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, w, h);

        // Top chamfered hazard stripe bar
        ctx.fillStyle = '#f59e0b';
        for (let x = -48; x < w + 48; x += 48) {
          ctx.beginPath();
          ctx.moveTo(x, 42);
          ctx.lineTo(x + 24, 42);
          ctx.lineTo(x + 56, 0);
          ctx.lineTo(x + 32, 0);
          ctx.closePath();
          ctx.fill();
        }

        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 4;
        ctx.strokeRect(10, 52, w - 20, h - 64);

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 34px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('STEP +40cm (400mm)', w / 2, 132);
        ctx.fillStyle = '#34d399';
        ctx.font = 'bold 24px monospace';
        ctx.fillText('VL53L0X TERRAIN CLIMB TEST', w / 2, 182);
      })
    );

    const frontDecalGeo = this._trackGeo(
      new THREE.PlaneGeometry(STEP_HALF_X_MM * 2 - 12, STEP_HEIGHT_MM - 12)
    );
    const frontDecalMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: frontFaceTex ? 0xffffff : 0xf59e0b,
        map: frontFaceTex,
        roughness: 0.5,
        metalness: 0.15,
      })
    );
    const frontDecalMesh = new THREE.Mesh(frontDecalGeo, frontDecalMat);
    frontDecalMesh.position.set(0, STEP_HEIGHT_MM / 2, STEP_MAX_Z_MM + 0.8);
    stepGroup.add(frontDecalMesh);

    return stepGroup;
  }

  private _buildObstacleWallAssembly(): {
    wallGroup: THREE.Group;
    brakeZoneMat: THREE.MeshBasicMaterial;
  } {
    // Anchored so local z = 0 is ALWAYS the front face of the wall!
    // Wall body (thickness 120mm) sits at local z = -60mm, y = +750mm.
    const wallGroup = new THREE.Group();
    wallGroup.name = 'LidarObstacleTestWallAssembly';

    const wallBodyGeo = this._trackGeo(
      new THREE.BoxGeometry(WALL_WIDTH_MM, WALL_HEIGHT_MM, WALL_THICKNESS_MM)
    );
    const wallBodyMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x162032,
        roughness: 0.65,
        metalness: 0.28,
      })
    );
    const wallMesh = new THREE.Mesh(wallBodyGeo, wallBodyMat);
    wallMesh.position.set(0, WALL_HEIGHT_MM / 2, -WALL_HALF_Z_MM);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    wallGroup.add(wallMesh);

    const wallEdges = new THREE.LineSegments(
      this._trackGeo(new THREE.EdgesGeometry(wallBodyGeo)),
      this._trackMat(
        new THREE.LineBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.65,
        })
      )
    );
    wallEdges.position.copy(wallMesh.position);
    wallGroup.add(wallEdges);

    // Side structural support feet so the wall looks grounded in the engineering lab
    const footGeo = this._trackGeo(new THREE.BoxGeometry(70, 90, 320));
    for (const sx of [-WALL_HALF_X_MM + 45, WALL_HALF_X_MM - 45]) {
      const foot = new THREE.Mesh(footGeo, wallBodyMat);
      foot.position.set(sx, 45, -WALL_HALF_Z_MM);
      wallGroup.add(foot);
    }

    // Hazard Chevron + Optical Target Texture on Front Face (z = +0.8mm in wallGroup)
    const wallFrontTex = this._trackTex(
      createCanvasTex(1024, 960, (ctx, w, h) => {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);

        // Subtle optical calibration grid
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.lineWidth = 2;
        for (let x = 64; x < w; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = 64; y < h; y += 64) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        // Top & Bottom Diagonal Hazard Chevron Bands
        const drawChevronStrip = (y0: number, stripH: number) => {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, y0, w, stripH);
          ctx.clip();
          ctx.fillStyle = '#111827';
          ctx.fillRect(0, y0, w, stripH);
          ctx.fillStyle = '#f59e0b';
          for (let x = -stripH; x < w + stripH; x += 72) {
            ctx.beginPath();
            ctx.moveTo(x, y0 + stripH);
            ctx.lineTo(x + 36, y0 + stripH);
            ctx.lineTo(x + 36 + stripH, y0);
            ctx.lineTo(x + stripH, y0);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        };
        drawChevronStrip(0, 68);
        drawChevronStrip(h - 68, 68);

        // LiDAR Optical Bullseye centered around y = 550mm hover height (canvas y ≈ h * (1 - 550/1500) = 608)
        const bx = w / 2;
        const by = Math.round(h * (1 - 560 / 1500));
        for (const [r, col] of [
          [170, 'rgba(245, 158, 11, 0.48)'],
          [115, 'rgba(16, 185, 129, 0.65)'],
          [60, 'rgba(56, 189, 248, 0.85)'],
        ] as const) {
          ctx.strokeStyle = col;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bx - 220, by);
        ctx.lineTo(bx + 220, by);
        ctx.moveTo(bx, by - 220);
        ctx.lineTo(bx, by + 220);
        ctx.stroke();

        // Header Stencil Banner
        ctx.fillStyle = 'rgba(11, 18, 32, 0.92)';
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(140, 108, w - 280, 148, 18);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 42px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('TF-LUNA LIDAR OBSTACLE WALL', w / 2, 168);
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 27px monospace';
        ctx.fillText('AUTO PITCH-BACK BRAKE ZONE < 65 cm', w / 2, 222);
      })
    );

    const frontFaceGeo = this._trackGeo(
      new THREE.PlaneGeometry(WALL_WIDTH_MM - 16, WALL_HEIGHT_MM - 16)
    );
    const frontFaceMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: wallFrontTex ? 0xffffff : 0x1e293b,
        map: wallFrontTex,
        roughness: 0.52,
        metalness: 0.15,
      })
    );
    const frontFace = new THREE.Mesh(frontFaceGeo, frontFaceMat);
    frontFace.position.set(0, WALL_HEIGHT_MM / 2, 0.9);
    wallGroup.add(frontFace);

    // Translucent Red/Amber Floor Brake Zone Carpet (0 .. +650 mm in front of wall)
    const brakeCarpetGeo = this._trackGeo(new THREE.PlaneGeometry(WALL_WIDTH_MM, 650));
    brakeCarpetGeo.rotateX(-Math.PI / 2);
    const brakeZoneMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
      })
    );
    const brakeCarpet = new THREE.Mesh(brakeCarpetGeo, brakeZoneMat);
    brakeCarpet.position.set(0, 1.3, 325);
    wallGroup.add(brakeCarpet);

    // Glowing Floor Distance Lines in front of wall: 100 cm, 65 cm BRAKE ZONE, 30 cm
    const distLines: readonly {
      distMm: number;
      thickness: number;
      hex: number;
      css: string;
      label: string;
    }[] = [
      { distMm: 1000, thickness: 10, hex: 0x38bdf8, css: '#38bdf8', label: '100 cm' },
      {
        distMm: 650,
        thickness: 16,
        hex: 0xf59e0b,
        css: '#fbbf24',
        label: '65 cm BRAKE ZONE',
      },
      { distMm: 300, thickness: 12, hex: 0xef4444, css: '#f87171', label: '30 cm' },
    ];

    for (const dl of distLines) {
      const lineGeo = this._trackGeo(new THREE.PlaneGeometry(WALL_WIDTH_MM, dl.thickness));
      lineGeo.rotateX(-Math.PI / 2);
      const lineMat = this._trackMat(
        new THREE.MeshBasicMaterial({
          color: dl.hex,
          transparent: true,
          opacity: dl.distMm === 650 ? 0.86 : 0.68,
          depthWrite: false,
        })
      );
      const lineMesh = new THREE.Mesh(lineGeo, lineMat);
      lineMesh.position.set(0, 1.8, dl.distMm);
      wallGroup.add(lineMesh);

      // Place crisp readable floor distance decals on both outer wings (x = ±610mm) so they remain
      // 100% visible even when the 800mm-wide (±400mm) Step Platform is active in normal wall mode!
      const tagW = dl.distMm === 650 ? 290 : 165;
      const leftTag = this._createFloorDecalMesh(dl.label, dl.css, tagW, 48);
      leftTag.position.set(-WALL_HALF_X_MM + tagW / 2 + 16, 2.1, dl.distMm + 34);
      wallGroup.add(leftTag);

      const rightTag = this._createFloorDecalMesh(dl.label, dl.css, tagW, 48);
      rightTag.position.set(WALL_HALF_X_MM - tagW / 2 - 16, 2.1, dl.distMm + 34);
      wallGroup.add(rightTag);
    }

    return { wallGroup, brakeZoneMat };
  }

  private _buildNeonRaceGates(): void {
    const gatesRoot = new THREE.Group();
    gatesRoot.name = 'NeonFpvRaceGates';

    const standMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.72,
        roughness: 0.32,
      })
    );

    const baseGeo = this._trackGeo(new THREE.CylinderGeometry(130, 148, 18, 28));

    for (const gate of RACE_GATES) {
      const gateGroup = new THREE.Group();
      gateGroup.name = `RaceGate_${gate.id}`;
      gateGroup.position.set(gate.x, 0, gate.z);

      // Floor base plate
      const base = new THREE.Mesh(baseGeo, standMat);
      base.position.y = 9;
      base.receiveShadow = true;
      gateGroup.add(base);

      // Vertical pedestal stand from floor up to bottom of Ø620mm hoop
      const standTopY = gate.y - gate.radiusMm;
      const standGeo = this._trackGeo(
        new THREE.CylinderGeometry(
          gate.standRadiusMm,
          gate.standRadiusMm + 3,
          standTopY,
          20
        )
      );
      const standMesh = new THREE.Mesh(standGeo, standMat);
      standMesh.position.y = standTopY / 2;
      standMesh.castShadow = true;
      gateGroup.add(standMesh);

      // Collar clamp joining stand to torus ring
      const clampGeo = this._trackGeo(new THREE.BoxGeometry(64, 34, 48));
      const clampMesh = new THREE.Mesh(clampGeo, standMat);
      clampMesh.position.y = standTopY;
      gateGroup.add(clampMesh);

      // Ø 620 mm (R = 310 mm) Glowing Neon Torus Ring
      const torusGeo = this._trackGeo(
        new THREE.TorusGeometry(gate.radiusMm, gate.tubeRadiusMm, 20, 72)
      );
      const torusMat = this._trackMat(
        new THREE.MeshStandardMaterial({
          color: gate.colorHex,
          emissive: gate.colorHex,
          emissiveIntensity: 1.55,
          roughness: 0.2,
          metalness: 0.1,
        })
      );
      this._gateRingMats.push(torusMat);

      const torusMesh = new THREE.Mesh(torusGeo, torusMat);
      torusMesh.position.y = gate.y;
      torusMesh.castShadow = true;
      gateGroup.add(torusMesh);

      // Subtle translucent inner gate shimmer ring for depth cues
      const innerRimGeo = this._trackGeo(
        new THREE.RingGeometry(gate.radiusMm - 28, gate.radiusMm - 17, 64)
      );
      const innerRimMat = this._trackMat(
        new THREE.MeshBasicMaterial({
          color: gate.colorHex,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const innerRim = new THREE.Mesh(innerRimGeo, innerRimMat);
      innerRim.position.y = gate.y;
      gateGroup.add(innerRim);

      // Top Gate Callout Badge
      const diaCm = Math.round((gate.radiusMm * 2) / 10);
      const badge = this._createBillboardPanel(
        gate.id,
        `FPV Ø${diaCm}cm`,
        gate.accentCss,
        210,
        54
      );
      badge.position.set(0, gate.y + gate.radiusMm + 64, 0);
      gateGroup.add(badge);

      gatesRoot.add(gateGroup);
    }

    this.group.add(gatesRoot);
  }

  // -------------------------------------------------------------------------
  // Section 2: Live Sensor & Telemetry Visual Builders
  // -------------------------------------------------------------------------
  private _buildVl53Visuals() {
    const group = new THREE.Group();
    group.name = 'VL53L0X_LaserVisuals';
    group.visible = false;

    // Open-ended laser cone from sensor aperture (y = -0.5, r = 1.6mm) to hit spot (y = +0.5, r = 16mm)
    const coneGeo = this._trackGeo(new THREE.CylinderGeometry(16, 1.6, 1, 20, 1, true));
    const coneMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.frustumCulled = false;
    group.add(coneMesh);

    const corePos = new Float32Array(6);
    const coreGeo = this._trackGeo(new THREE.BufferGeometry());
    coreGeo.setAttribute('position', new THREE.BufferAttribute(corePos, 3));
    const coreMat = this._trackMat(
      new THREE.LineBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.92,
      })
    );
    const coreLine = new THREE.Line(coreGeo, coreMat);
    coreLine.frustumCulled = false;
    group.add(coreLine);

    // Glowing floor target lock ring + center dot
    const spotGroup = new THREE.Group();
    const spotRingGeo = this._trackGeo(new THREE.RingGeometry(18, 25, 36));
    spotRingGeo.rotateX(-Math.PI / 2);
    const spotMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    spotGroup.add(new THREE.Mesh(spotRingGeo, spotMat));

    const dotGeo = this._trackGeo(new THREE.CircleGeometry(6.5, 20));
    dotGeo.rotateX(-Math.PI / 2);
    spotGroup.add(new THREE.Mesh(dotGeo, spotMat));
    group.add(spotGroup);

    return { group, coneMesh, coneMat, coreLine, corePos, coreMat, spotGroup, spotMat };
  }

  private _buildTfLunaVisuals() {
    const group = new THREE.Group();
    group.name = 'TFLuna_LidarVisuals';
    group.visible = false;

    const coneGeo = this._trackGeo(new THREE.CylinderGeometry(20, 2.2, 1, 20, 1, true));
    const coneMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.frustumCulled = false;
    group.add(coneMesh);

    const corePos = new Float32Array(6);
    const coreGeo = this._trackGeo(new THREE.BufferGeometry());
    coreGeo.setAttribute('position', new THREE.BufferAttribute(corePos, 3));
    const coreMat = this._trackMat(
      new THREE.LineBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.95,
      })
    );
    const coreLine = new THREE.Line(coreGeo, coreMat);
    coreLine.frustumCulled = false;
    group.add(coreLine);

    // Wall Hit Reticle Ring (oriented along surface normal at hit point)
    const reticleGroup = new THREE.Group();
    const innerGeo = this._trackGeo(new THREE.RingGeometry(20, 28, 36));
    const reticleInnerMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    reticleGroup.add(new THREE.Mesh(innerGeo, reticleInnerMat));

    const centerDotGeo = this._trackGeo(new THREE.CircleGeometry(7.5, 20));
    reticleGroup.add(new THREE.Mesh(centerDotGeo, reticleInnerMat));

    const outerGeo = this._trackGeo(new THREE.RingGeometry(36, 43, 40));
    const reticleOuterMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const reticleOuterMesh = new THREE.Mesh(outerGeo, reticleOuterMat);
    reticleGroup.add(reticleOuterMesh);

    group.add(reticleGroup);

    return {
      group,
      coneMesh,
      coneMat,
      coreLine,
      corePos,
      coreMat,
      reticleGroup,
      reticleInnerMat,
      reticleOuterMesh,
      reticleOuterMat,
    };
  }

  private _buildOmniLidarVisuals() {
    const group = new THREE.Group();
    group.name = 'Omni360Lidar_Visuals';
    group.visible = false;

    // 36 radial 360° laser rays (72 vertices with per-vertex RGB proximity coloring)
    const raysPos = new Float32Array(OMNI_RAY_COUNT * 2 * 3);
    const raysCol = new Float32Array(OMNI_RAY_COUNT * 2 * 3);
    const raysGeo = this._trackGeo(new THREE.BufferGeometry());
    const raysPosAttr = new THREE.BufferAttribute(raysPos, 3);
    const raysColAttr = new THREE.BufferAttribute(raysCol, 3);
    raysGeo.setAttribute('position', raysPosAttr);
    raysGeo.setAttribute('color', raysColAttr);
    const raysMat = this._trackMat(
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    const raysLines = new THREE.LineSegments(raysGeo, raysMat);
    raysLines.frustumCulled = false;
    group.add(raysLines);

    // 36 glowing obstacle contact dots placed at each ray's real hit point
    const hitPos = new Float32Array(OMNI_RAY_COUNT * 3);
    const hitCol = new Float32Array(OMNI_RAY_COUNT * 3);
    const hitGeo = this._trackGeo(new THREE.BufferGeometry());
    const hitPosAttr = new THREE.BufferAttribute(hitPos, 3);
    const hitColAttr = new THREE.BufferAttribute(hitCol, 3);
    hitGeo.setAttribute('position', hitPosAttr);
    hitGeo.setAttribute('color', hitColAttr);
    const hitMat = this._trackMat(
      new THREE.PointsMaterial({
        size: 32,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      })
    );
    const hitPoints = new THREE.Points(hitGeo, hitMat);
    hitPoints.frustumCulled = false;
    group.add(hitPoints);

    // Unit-radius horizontal safety-bubble ring (scaled live to config.omniBrakeCm * 10 mm)
    const bubbleSegs = 72;
    const bubblePts: THREE.Vector3[] = [];
    for (let i = 0; i < bubbleSegs; i++) {
      const a = (i / bubbleSegs) * Math.PI * 2;
      bubblePts.push(new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)));
    }
    const bubbleGeo = this._trackGeo(new THREE.BufferGeometry().setFromPoints(bubblePts));
    const bubbleMat = this._trackMat(
      new THREE.LineBasicMaterial({
        color: 0x06b6d4,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    );
    const bubbleLoop = new THREE.LineLoop(bubbleGeo, bubbleMat);
    bubbleLoop.frustumCulled = false;
    group.add(bubbleLoop);

    return {
      group,
      raysLines,
      raysPosAttr,
      raysColAttr,
      hitPoints,
      hitPosAttr,
      hitColAttr,
      bubbleLoop,
      bubbleMat,
    };
  }

  private _buildAltitudeGhostRing() {
    const group = new THREE.Group();
    group.name = 'TargetAltitudeGhostRing';
    group.visible = false;

    const pts: THREE.Vector3[] = [];
    const segs = 72;
    const radius = 104;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
    }
    const ringLineGeo = this._trackGeo(new THREE.BufferGeometry().setFromPoints(pts));
    const lineMat = this._trackMat(
      new THREE.LineDashedMaterial({
        color: 0x38bdf8,
        dashSize: 14,
        gapSize: 9,
        transparent: true,
        opacity: 0.78,
      })
    );
    const dashedLoop = new THREE.Line(ringLineGeo, lineMat);
    dashedLoop.computeLineDistances();
    group.add(dashedLoop);

    const discGeo = this._trackGeo(new THREE.RingGeometry(82, 104, 64));
    discGeo.rotateX(-Math.PI / 2);
    const discMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    group.add(new THREE.Mesh(discGeo, discMat));

    return { group, lineMat, discMat };
  }

  private _buildGroundShadowBlob() {
    const shadowTex = this._trackTex(
      createCanvasTex(256, 256, (ctx, w, h) => {
        const cx = w / 2;
        const cy = h / 2;
        ctx.clearRect(0, 0, w, h);

        const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 120);
        grad.addColorStop(0.0, 'rgba(2, 6, 14, 0.88)');
        grad.addColorStop(0.42, 'rgba(4, 10, 22, 0.52)');
        grad.addColorStop(0.75, 'rgba(6, 12, 26, 0.16)');
        grad.addColorStop(1.0, 'rgba(6, 12, 26, 0.0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      })
    );

    const geo = this._trackGeo(new THREE.PlaneGeometry(1, 1));
    geo.rotateX(-Math.PI / 2);
    const mat = this._trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        color: shadowTex ? 0xffffff : 0x020617,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'DroneGroundShadowBlob';
    mesh.scale.set(145, 1, 145);
    return { mesh, mat };
  }

  private _buildMotorThrustArrows(): void {
    const shaftGeo = this._trackGeo(new THREE.CylinderGeometry(1.25, 1.25, 1, 12));
    shaftGeo.translate(0, 0.5, 0);

    const headGeo = this._trackGeo(new THREE.ConeGeometry(3.4, 9.0, 14));
    headGeo.translate(0, 4.5, 0);

    for (let i = 0; i < 4; i++) {
      const root = new THREE.Group();
      root.name = `MotorThrustVector_M${i + 1}`;
      root.visible = false;

      const mat = this._trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.86,
        })
      );

      const shaft = new THREE.Mesh(shaftGeo, mat);
      const head = new THREE.Mesh(headGeo, mat);
      root.add(shaft, head);

      this.group.add(root);
      this._motorArrows.push({ root, shaft, head, mat });
    }
  }

  private _buildTrajectoryTrail() {
    const posArr = new Float32Array(TRAIL_CAPACITY * 3);
    const colArr = new Float32Array(TRAIL_CAPACITY * 3);

    const geo = this._trackGeo(new THREE.BufferGeometry());
    const attrPos = new THREE.BufferAttribute(posArr, 3);
    attrPos.setUsage(THREE.DynamicDrawUsage);
    const attrCol = new THREE.BufferAttribute(colArr, 3);
    attrCol.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', attrPos);
    geo.setAttribute('color', attrCol);
    geo.setDrawRange(0, 0);

    const mat = this._trackMat(
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
      })
    );

    const line = new THREE.Line(geo, mat);
    line.name = 'FlightTrajectoryTrail';
    line.frustumCulled = false;

    return { line, geo, attrPos, attrCol };
  }

  private _buildWindStreamers() {
    const group = new THREE.Group();
    group.name = 'WindStreamerVisuals';
    group.visible = false;

    const linePositions = new Float32Array(WIND_STREAMER_COUNT * 2 * 3);
    const particlePositions = new Float32Array(WIND_STREAMER_COUNT * 3);

    // Deterministic pseudo-random spatial distribution across a 9m × 9m × 4.6m local wind box
    for (let i = 0; i < WIND_STREAMER_COUNT; i++) {
      const h1 = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
      const h2 = Math.sin(i * 78.233 + 4.56) * 29432.1731;
      const h3 = Math.sin(i * 39.425 + 8.91) * 19283.7192;
      const rx = h1 - Math.floor(h1);
      const ry = h2 - Math.floor(h2);
      const rz = h3 - Math.floor(h3);

      this._windSeeds.push({
        x: (rx - 0.5) * 9000,
        y: 120 + ry * 4600,
        z: (rz - 0.5) * 9000,
        phase: i * 0.73,
        speedScale: 0.78 + (i % 5) * 0.11,
      });
    }

    const lineGeo = this._trackGeo(new THREE.BufferGeometry());
    const linePosAttr = new THREE.BufferAttribute(linePositions, 3);
    linePosAttr.setUsage(THREE.DynamicDrawUsage);
    lineGeo.setAttribute('position', linePosAttr);

    const lineMat = this._trackMat(
      new THREE.LineBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.42,
      })
    );
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    lines.frustumCulled = false;
    group.add(lines);

    const partGeo = this._trackGeo(new THREE.BufferGeometry());
    const particleAttr = new THREE.BufferAttribute(particlePositions, 3);
    particleAttr.setUsage(THREE.DynamicDrawUsage);
    partGeo.setAttribute('position', particleAttr);

    const particleMat = this._trackMat(
      new THREE.PointsMaterial({
        color: 0xbae6fd,
        size: 16,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    const particles = new THREE.Points(partGeo, particleMat);
    particles.frustumCulled = false;
    group.add(particles);

    return {
      group,
      lines,
      linePosAttr,
      lineMat,
      particles,
      particleAttr,
      particleMat,
    };
  }

  // -------------------------------------------------------------------------
  // Section 3: Exact Analytical ArenaWorldQuery Methods
  // -------------------------------------------------------------------------
  private _getFloorHeightMm(xMm: number, zMm: number): number {
    // Active Step Platform -> top at 400 mm
    if (!this.closeWallMode) {
      const [sMinX, sMaxX, sMinZ, sMaxZ] = this._getActiveStepBounds();
      if (xMm >= sMinX && xMm <= sMaxX && zMm >= sMinZ && zMm <= sMaxZ) {
        return STEP_HEIGHT_MM;
      }
    }

    // Active Obstacle Test Wall top surface (1500 mm) if directly above wall
    const [wMinX, wMaxX, wMinZ, wMaxZ] = this._getActiveWallBounds();
    if (xMm >= wMinX && xMm <= wMaxX && zMm >= wMinZ && zMm <= wMaxZ) {
      return WALL_HEIGHT_MM;
    }

    return 0;
  }

  private _raycastDownMm(
    originMm: [number, number, number],
    downDir: [number, number, number],
    maxMm: number
  ): number | null {
    const len = Math.hypot(downDir[0], downDir[1], downDir[2]);
    if (len < 1e-8) return null;

    const ox = originMm[0];
    const oy = originMm[1];
    const oz = originMm[2];
    const dx = downDir[0] / len;
    const dy = downDir[1] / len;
    const dz = downDir[2] / len;

    let bestT = Infinity;

    // 1. Main Field Floor plane (y = 0)
    if (dy < -1e-6) {
      if (oy >= 0) {
        const tFloor = -oy / dy;
        if (tFloor >= 0 && tFloor < bestT) bestT = tFloor;
      } else if (oy >= -5) {
        bestT = 0;
      }
    }

    // 2. Active Raised Step Platform AABB
    if (!this.closeWallMode) {
      const [sMinX, sMaxX, sMinZ, sMaxZ] = this._getActiveStepBounds();
      const tStep = intersectRayAABB(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        sMinX,
        0,
        sMinZ,
        sMaxX,
        STEP_HEIGHT_MM,
        sMaxZ
      );
      if (tStep !== null && tStep < bestT) {
        bestT = tStep;
      }
    }

    // 3. Active Obstacle Test Wall AABB (accurate ToF reading if flying above wall)
    const [wMinX, wMaxX, wMinZ, wMaxZ] = this._getActiveWallBounds();
    const tWall = intersectRayAABB(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      wMinX,
      0,
      wMinZ,
      wMaxX,
      WALL_HEIGHT_MM,
      wMaxZ
    );
    if (tWall !== null && tWall < bestT) {
      bestT = tWall;
    }

    if (!Number.isFinite(bestT) || bestT > maxMm) {
      return null;
    }
    return bestT;
  }

  private _raycastForwardCm(
    originMm: [number, number, number],
    forwardDir: [number, number, number],
    maxCm: number
  ): { distCm: number; hitPointMm: [number, number, number] } | null {
    const len = Math.hypot(forwardDir[0], forwardDir[1], forwardDir[2]);
    if (len < 1e-8) return null;

    const maxMm = maxCm * 10;
    const ox = originMm[0];
    const oy = originMm[1];
    const oz = originMm[2];
    const dx = forwardDir[0] / len;
    const dy = forwardDir[1] / len;
    const dz = forwardDir[2] / len;

    let bestT = Infinity;

    // 1. Active LiDAR Obstacle Test Wall AABB
    const [wMinX, wMaxX, wMinZ, wMaxZ] = this._getActiveWallBounds();
    const tWall = intersectRayAABB(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      wMinX,
      0,
      wMinZ,
      wMaxX,
      WALL_HEIGHT_MM,
      wMaxZ
    );
    if (tWall !== null && tWall < bestT) {
      bestT = tWall;
    }

    // 2. Active Raised Step Platform AABB (sides & front face when flying low)
    if (!this.closeWallMode) {
      const [sMinX, sMaxX, sMinZ, sMaxZ] = this._getActiveStepBounds();
      const tStep = intersectRayAABB(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        sMinX,
        0,
        sMinZ,
        sMaxX,
        STEP_HEIGHT_MM,
        sMaxZ
      );
      if (tStep !== null && tStep < bestT) {
        bestT = tStep;
      }
    }

    // 3. Graduated Outdoor Altitude Tower Pole
    const tTower = intersectRayCylinderXZ(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      ALTITUDE_TOWER_X_MM,
      ALTITUDE_TOWER_Z_MM,
      ALTITUDE_TOWER_R_MM,
      0,
      ALTITUDE_TOWER_H_MM
    );
    if (tTower !== null && tTower < bestT) {
      bestT = tTower;
    }

    // 4. All 6 FPV Race Gate Pedestal Stands & Glowing Hoop Annuli
    for (const gate of RACE_GATES) {
      const standTopY = gate.y - gate.radiusMm + 18;
      const tStand = intersectRayCylinderXZ(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        gate.x,
        gate.z,
        gate.standRadiusMm + 4,
        0,
        standTopY
      );
      if (tStand !== null && tStand < bestT) {
        bestT = tStand;
      }

      // Gate hoop rim cylinders on left/right edges (catches side-on grazing rays)
      const rimPad = gate.tubeRadiusMm + 10;
      for (const sx of [-1, 1]) {
        const tRim = intersectRayCylinderXZ(
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          gate.x + sx * gate.radiusMm,
          gate.z,
          rimPad,
          gate.y - gate.radiusMm,
          gate.y + gate.radiusMm
        );
        if (tRim !== null && tRim < bestT) {
          bestT = tRim;
        }
      }

      // Plane intersection with torus face (z = gate.z) catches direct front/back rays hitting the ring!
      if (Math.abs(dz) > 1e-6) {
        const tPlane = (gate.z - oz) / dz;
        if (tPlane >= 0 && tPlane < bestT) {
          const hx = ox + dx * tPlane;
          const hy = oy + dy * tPlane;
          const distFromRingCenter = Math.hypot(hx - gate.x, hy - gate.y);
          if (Math.abs(distFromRingCenter - gate.radiusMm) <= gate.tubeRadiusMm + 14) {
            bestT = tPlane;
          }
        }
      }
    }

    // 5. ±9800 mm Outdoor Geofence Perimeter Bounds (y ∈ [0, ROOM_WALL_HEIGHT_MM])
    const B = ROOM_HALF_BOUND_MM;
    if (Math.abs(dx) > 1e-7) {
      const targetX = dx > 0 ? B : -B;
      const t = (targetX - ox) / dx;
      if (t >= 0 && t < bestT) {
        const hy = oy + dy * t;
        const hz = oz + dz * t;
        if (hy >= 0 && hy <= ROOM_WALL_HEIGHT_MM && hz >= -B && hz <= B) {
          bestT = t;
        }
      }
    }
    if (Math.abs(dz) > 1e-7) {
      const targetZ = dz > 0 ? B : -B;
      const t = (targetZ - oz) / dz;
      if (t >= 0 && t < bestT) {
        const hy = oy + dy * t;
        const hx = ox + dx * t;
        if (hy >= 0 && hy <= ROOM_WALL_HEIGHT_MM && hx >= -B && hx <= B) {
          bestT = t;
        }
      }
    }

    if (!Number.isFinite(bestT) || bestT > maxMm) {
      return null;
    }

    return {
      distCm: bestT * 0.1,
      hitPointMm: [ox + dx * bestT, oy + dy * bestT, oz + dz * bestT],
    };
  }

  private _resolveHorizontalCollisions(
    posMm: [number, number, number],
    velMmS: [number, number, number],
    radiusMm: number
  ): { collided: boolean; impactSpeedMmS: number } {
    let collided = false;
    let maxImpact = 0;

    // 1. Active LiDAR Obstacle Test Wall (height 1500 mm)
    if (posMm[1] < WALL_HEIGHT_MM - 4) {
      const [wMinX, wMaxX, wMinZ, wMaxZ] = this._getActiveWallBounds();
      const resWall = resolveCircleVsBoxXZ(
        posMm,
        velMmS,
        radiusMm,
        wMinX,
        wMaxX,
        wMinZ,
        wMaxZ
      );
      if (resWall.hit) {
        collided = true;
        if (resWall.impactSpeedMmS > maxImpact) maxImpact = resWall.impactSpeedMmS;
      }
    }

    // 2. Active Step Platform Vertical Side Faces (when posMm[1] < 400 mm; guard against top-deck landing)
    if (!this.closeWallMode && posMm[1] < STEP_HEIGHT_MM - 4) {
      const [sMinX, sMaxX, sMinZ, sMaxZ] = this._getActiveStepBounds();
      const deepOnTopDeck =
        posMm[1] > STEP_HEIGHT_MM - 32 &&
        posMm[0] > sMinX + 12 &&
        posMm[0] < sMaxX - 12 &&
        posMm[2] > sMinZ + 12 &&
        posMm[2] < sMaxZ - 12;

      if (!deepOnTopDeck) {
        const resStep = resolveCircleVsBoxXZ(
          posMm,
          velMmS,
          radiusMm,
          sMinX,
          sMaxX,
          sMinZ,
          sMaxZ
        );
        if (resStep.hit) {
          collided = true;
          if (resStep.impactSpeedMmS > maxImpact) maxImpact = resStep.impactSpeedMmS;
        }
      }
    }

    // 3. FPV Race Hoop Stands
    for (const gate of RACE_GATES) {
      const standTopY = gate.y - gate.radiusMm + 8;
      if (posMm[1] < standTopY) {
        const resStand = resolveCircleVsCylinderXZ(
          posMm,
          velMmS,
          radiusMm,
          gate.x,
          gate.z,
          gate.standRadiusMm
        );
        if (resStand.hit) {
          collided = true;
          if (resStand.impactSpeedMmS > maxImpact) maxImpact = resStand.impactSpeedMmS;
        }
      }
    }

    // 4. ±9800 mm Outdoor Test Field Perimeter Bounds
    const limit = ROOM_HALF_BOUND_MM - radiusMm;
    const restitution = 0.28;
    const friction = 0.85;

    if (posMm[0] < -limit) {
      posMm[0] = -limit;
      collided = true;
      if (velMmS[0] < 0) {
        const imp = -velMmS[0];
        if (imp > maxImpact) maxImpact = imp;
        velMmS[0] = imp * restitution;
        velMmS[2] *= friction;
      }
    } else if (posMm[0] > limit) {
      posMm[0] = limit;
      collided = true;
      if (velMmS[0] > 0) {
        const imp = velMmS[0];
        if (imp > maxImpact) maxImpact = imp;
        velMmS[0] = -imp * restitution;
        velMmS[2] *= friction;
      }
    }

    if (posMm[2] < -limit) {
      posMm[2] = -limit;
      collided = true;
      if (velMmS[2] < 0) {
        const imp = -velMmS[2];
        if (imp > maxImpact) maxImpact = imp;
        velMmS[2] = imp * restitution;
        velMmS[0] *= friction;
      }
    } else if (posMm[2] > limit) {
      posMm[2] = limit;
      collided = true;
      if (velMmS[2] > 0) {
        const imp = velMmS[2];
        if (imp > maxImpact) maxImpact = imp;
        velMmS[2] = -imp * restitution;
        velMmS[0] *= friction;
      }
    }

    return { collided, impactSpeedMmS: maxImpact };
  }

  // -------------------------------------------------------------------------
  // Section 4: Live 3D Telemetry & Sensor Visual Updates
  // -------------------------------------------------------------------------
  updateVisuals(state: SimState, config: SimConfig, dt: number): void {
    const clampedDt = THREE.MathUtils.clamp(dt, 0, 0.1);
    this._animTime += clampedDt;

    const wheelbaseMm = THREE.MathUtils.clamp(
      config.wheelbaseMm ?? DEFAULT_WHEELBASE_MM,
      70,
      220
    );
    this._lastVisualFpvTiltDeg = THREE.MathUtils.clamp(
      config.fpvCameraTiltDeg ?? DEFAULT_FPV_TILT_DEG,
      0,
      45
    );

    this._tmpPos.set(state.positionMm[0], state.positionMm[1], state.positionMm[2]);
    this._tmpQuat.set(
      state.quaternion[0],
      state.quaternion[1],
      state.quaternion[2],
      state.quaternion[3]
    );

    // Subtle neon pulse on FPV race hoops
    const hoopPulse = 1.45 + Math.sin(this._animTime * 3.2) * 0.25;
    for (const mat of this._gateRingMats) {
      mat.emissiveIntensity = hoopPulse;
    }

    // Pulse floor Brake Zone carpet brightly when TF-Luna braking activates
    if (state.tfLunaBraking) {
      this._brakeZoneFloorMat.opacity = 0.22 + Math.sin(this._animTime * 16) * 0.1;
    } else {
      this._brakeZoneFloorMat.opacity = 0.1;
    }

    // 1. Ground Shadow Blob directly beneath (posMm[0], groundHeightMm + 1, posMm[2])
    const agl = Math.max(0, state.altitudeAglMm);
    const wbRatio = wheelbaseMm / DEFAULT_WHEELBASE_MM;
    const shadowScale = 138 * wbRatio + Math.min(agl, 6500) * 0.11;
    this._shadowBlobMesh.position.set(
      state.positionMm[0],
      state.groundHeightMm + 1.1,
      state.positionMm[2]
    );
    this._shadowBlobMesh.scale.set(shadowScale, 1, shadowScale);
    this._shadowBlobMat.opacity = THREE.MathUtils.clamp(
      0.68 / (1 + agl / 1100),
      0.08,
      0.68
    );

    // 2. VL53L0X Downward Laser Beam & Target Altitude Ghost Ring
    if (config.enableVl53l0x) {
      this._vl53BeamGroup.visible = true;
      this._altGhostGroup.visible = true;

      // World sensor origin: posMm + quat * [0, 15.9, -23.2]
      const origin = this._tmpVecA
        .copy(VL53L0X_LOCAL_ORIGIN)
        .applyQuaternion(this._tmpQuat)
        .add(this._tmpPos);
      // Downward ray direction: quat * [0, -1, 0]
      const downDir = this._tmpVecB.set(0, -1, 0).applyQuaternion(this._tmpQuat).normalize();

      const hitRangeMm = this._raycastDownMm(
        [origin.x, origin.y, origin.z],
        [downDir.x, downDir.y, downDir.z],
        2200
      );

      const beamLen = hitRangeMm !== null ? Math.max(4, hitRangeMm) : 2200;
      const endPt = this._tmpVecC.copy(origin).addScaledVector(downDir, beamLen);

      this._orientBeamSegment(
        this._vl53ConeMesh,
        this._vl53CoreLine,
        this._vl53CorePos,
        origin,
        endPt
      );

      if (hitRangeMm !== null) {
        this._vl53ConeMat.opacity = 0.22 + Math.sin(this._animTime * 8) * 0.04;
        this._vl53CoreMat.opacity = 0.92;
        this._vl53SpotGroup.visible = true;
        this._vl53SpotGroup.position.set(endPt.x, endPt.y + 1.4, endPt.z);
        const spotPulse = 0.88 + Math.sin(this._animTime * 7) * 0.14;
        this._vl53SpotGroup.scale.set(spotPulse, 1, spotPulse);
        this._vl53SpotMat.opacity = 0.84;
      } else {
        this._vl53ConeMat.opacity = 0.08;
        this._vl53CoreMat.opacity = 0.35;
        this._vl53SpotGroup.visible = false;
      }

      // Target Altitude Ghost Ring at groundHeightMm + config.altTargetMm
      const targetWorldY = state.groundHeightMm + config.altTargetMm;
      this._altGhostGroup.position.set(
        state.positionMm[0],
        targetWorldY,
        state.positionMm[2]
      );
      this._altGhostGroup.rotation.y = this._animTime * 0.35;
      const altErr = Math.abs(state.altitudeAglMm - config.altTargetMm);
      const locked = altErr < 45;
      this._altGhostMat.color.setHex(locked ? 0x10b981 : 0x38bdf8);
      this._altGhostDiscMat.color.setHex(locked ? 0x10b981 : 0x38bdf8);
      this._altGhostDiscMat.opacity = locked ? 0.18 : 0.11;
    } else {
      this._vl53BeamGroup.visible = false;
      this._altGhostGroup.visible = false;
    }

    // 3. TF-Luna Forward LiDAR Beam + Pulsing Wall Hit Reticle
    if (config.enableTfLuna) {
      this._tfLunaGroup.visible = true;

      // World sensor origin: posMm + quat * [0, 47.5, -12.8]
      const origin = this._tmpVecA
        .copy(TFLUNA_LOCAL_ORIGIN)
        .applyQuaternion(this._tmpQuat)
        .add(this._tmpPos);
      const fwdDir = this._tmpVecB.set(0, 0, -1).applyQuaternion(this._tmpQuat).normalize();

      let hasHit = false;
      const endPt = this._tmpVecC;
      if (state.tfLunaHitPointMm !== null) {
        endPt.set(
          state.tfLunaHitPointMm[0],
          state.tfLunaHitPointMm[1],
          state.tfLunaHitPointMm[2]
        );
        hasHit = true;
      } else {
        // Check live preview ray up to 1800mm if physics hasn't sampled yet, else extend 1800mm
        const liveHit = this._raycastForwardCm(
          [origin.x, origin.y, origin.z],
          [fwdDir.x, fwdDir.y, fwdDir.z],
          180
        );
        if (liveHit) {
          endPt.set(
            liveHit.hitPointMm[0],
            liveHit.hitPointMm[1],
            liveHit.hitPointMm[2]
          );
          hasHit = true;
        } else {
          endPt.copy(origin).addScaledVector(fwdDir, 1800);
        }
      }

      this._orientBeamSegment(
        this._tfLunaConeMesh,
        this._tfLunaCoreLine,
        this._tfLunaCorePos,
        origin,
        endPt
      );

      const isBraking = state.tfLunaBraking;
      const isCloseCaution =
        !isBraking &&
        state.tfLunaDistCm !== null &&
        state.tfLunaDistCm < config.obstacleBrakeCm;

      const beamHex = isBraking ? 0xff2e2e : isCloseCaution ? 0xf59e0b : 0x10b981;
      const fastPulse = 0.5 + 0.5 * Math.sin(this._animTime * (isBraking ? 22 : 6));

      this._tfLunaConeMat.color.setHex(beamHex);
      this._tfLunaCoreMat.color.setHex(isBraking ? 0xff6b6b : beamHex);
      this._tfLunaConeMat.opacity = isBraking ? 0.26 + fastPulse * 0.18 : 0.19;

      if (hasHit) {
        this._tfLunaReticleGroup.visible = true;
        this._orientWallReticle(this._tfLunaReticleGroup, endPt, fwdDir);
        this._tfLunaReticleInnerMat.color.setHex(beamHex);
        this._tfLunaReticleOuterMat.color.setHex(beamHex);
        const outerScale = isBraking
          ? 0.95 + fastPulse * 0.55
          : 0.92 + fastPulse * 0.18;
        this._tfLunaReticleOuterMesh.scale.set(outerScale, outerScale, 1);
        this._tfLunaReticleOuterMat.opacity = isBraking
          ? 0.45 + fastPulse * 0.5
          : 0.48;
      } else {
        this._tfLunaReticleGroup.visible = false;
      }
    } else {
      this._tfLunaGroup.visible = false;
    }

    // 3B. LDROBOT LD19 / D300 360° Omni LiDAR Laser Scan Ring, Hit Dots & Safety Bubble
    if (config.enableOmniLidar) {
      this._omniGroup.visible = true;

      const origin = this._tmpVecA
        .copy(OMNI_LOCAL_ORIGIN)
        .applyQuaternion(this._tmpQuat)
        .add(this._tmpPos);

      const brakeCm = Math.max(30, config.omniBrakeCm || 85);
      const warnCm = brakeCm * 1.45;
      const visualMaxMm = 3200; // Render clean 3.2m scan ring for long clear rays
      const rayPosArr = this._omniRaysPosAttr.array as Float32Array;
      const rayColArr = this._omniRaysColAttr.array as Float32Array;
      const hitPosArr = this._omniHitPosAttr.array as Float32Array;
      const hitColArr = this._omniHitColAttr.array as Float32Array;

      const scan = state.omniScanCm;
      const stepRad = (Math.PI * 2) / OMNI_RAY_COUNT;

      for (let k = 0; k < OMNI_RAY_COUNT; k++) {
        const rad = k * stepRad;
        const dir = this._tmpVecB
          .set(Math.sin(rad), 0, -Math.cos(rad))
          .applyQuaternion(this._tmpQuat)
          .normalize();

        const distCm = scan && k < scan.length ? scan[k] : 1200;
        const isHit = distCm < 1180;
        const drawMm = Math.min(distCm * 10, visualMaxMm);

        const ex = origin.x + dir.x * drawMm;
        const ey = origin.y + dir.y * drawMm;
        const ez = origin.z + dir.z * drawMm;

        // Per-ray proximity color: Red (< brakeCm), Amber (< 1.45*brakeCm), Cyan (hit), Dim Teal (clear)
        let r = 0.06;
        let g = 0.56;
        let b = 0.68;
        if (distCm < brakeCm) {
          r = 1.0;
          g = 0.22;
          b = 0.22;
        } else if (distCm < warnCm) {
          r = 0.98;
          g = 0.62;
          b = 0.08;
        } else if (isHit) {
          r = 0.14;
          g = 0.85;
          b = 0.95;
        }

        const i6 = k * 6;
        rayPosArr[i6] = origin.x;
        rayPosArr[i6 + 1] = origin.y;
        rayPosArr[i6 + 2] = origin.z;
        rayPosArr[i6 + 3] = ex;
        rayPosArr[i6 + 4] = ey;
        rayPosArr[i6 + 5] = ez;

        // Brighter at origin/hit, slightly softer mid-ray
        rayColArr[i6] = r * 0.55;
        rayColArr[i6 + 1] = g * 0.55;
        rayColArr[i6 + 2] = b * 0.55;
        rayColArr[i6 + 3] = r;
        rayColArr[i6 + 4] = g;
        rayColArr[i6 + 5] = b;

        const i3 = k * 3;
        if (isHit && distCm * 10 <= visualMaxMm + 200) {
          hitPosArr[i3] = origin.x + dir.x * (distCm * 10);
          hitPosArr[i3 + 1] = origin.y + dir.y * (distCm * 10);
          hitPosArr[i3 + 2] = origin.z + dir.z * (distCm * 10);
          hitColArr[i3] = r;
          hitColArr[i3 + 1] = g;
          hitColArr[i3 + 2] = b;
        } else {
          // Hide non-hit dots far below floor
          hitPosArr[i3] = origin.x;
          hitPosArr[i3 + 1] = -9999;
          hitPosArr[i3 + 2] = origin.z;
          hitColArr[i3] = 0;
          hitColArr[i3 + 1] = 0;
          hitColArr[i3 + 2] = 0;
        }
      }

      this._omniRaysPosAttr.needsUpdate = true;
      this._omniRaysColAttr.needsUpdate = true;
      this._omniHitPosAttr.needsUpdate = true;
      this._omniHitColAttr.needsUpdate = true;
      this._omniRaysLines.geometry.computeBoundingSphere();
      this._omniHitPoints.geometry.computeBoundingSphere();

      // Safety bubble ring at LD19 optical plane radius = omniBrakeCm * 10 mm
      const bubbleR = brakeCm * 10;
      this._omniBubbleLoop.position.copy(origin);
      this._omniBubbleLoop.quaternion.copy(this._tmpQuat);
      this._omniBubbleLoop.scale.set(bubbleR, 1, bubbleR);
      if (state.omniBraking) {
        const pulse = 0.5 + 0.5 * Math.sin(this._animTime * 20);
        this._omniBubbleMat.color.setHex(0xff3b3b);
        this._omniBubbleMat.opacity = 0.55 + pulse * 0.35;
      } else {
        this._omniBubbleMat.color.setHex(0x06b6d4);
        this._omniBubbleMat.opacity = 0.36;
      }
    } else {
      this._omniGroup.visible = false;
    }

    // 4. 4 Per-Motor Thrust Vector Arrows (dynamically scaled by parametric wheelbaseMm)
    const armCoord = wheelbaseMm * 0.5 * Math.SQRT1_2;
    const hideArrowsInFpv = this._lastCamMode === 'fpv';
    for (let i = 0; i < 4; i++) {
      const arrow = this._motorArrows[i];
      const thrustG = state.motorThrustGrams[i];
      if (!this.showVectors || hideArrowsInFpv || thrustG < 0.35) {
        arrow.root.visible = false;
        continue;
      }

      arrow.root.visible = true;
      const [sx, sz] = MOTOR_QUADRANT_SIGNS[i];
      this._tmpVecA
        .set(sx * armCoord, PROP_HUB_Y_MM, sz * armCoord)
        .applyQuaternion(this._tmpQuat)
        .add(this._tmpPos);
      arrow.root.position.copy(this._tmpVecA);
      arrow.root.quaternion.copy(this._tmpQuat);

      const shaftLen = THREE.MathUtils.clamp(thrustG * 2.25, 4, 118);
      arrow.shaft.scale.set(1, shaftLen, 1);
      arrow.head.position.y = shaftLen;

      if (config.motorHealth[i] < 0.85) {
        arrow.mat.color.setHex(0xf43f5e); // Highlight weakened motor fault in rose-red
      } else {
        const normT = THREE.MathUtils.clamp(thrustG / 36, 0, 1);
        if (normT < 0.5) {
          this._tmpColor.lerpColors(this._colCyan, this._colEmerald, normT / 0.5);
        } else {
          this._tmpColor.lerpColors(
            this._colEmerald,
            this._colOrange,
            (normT - 0.5) / 0.5
          );
        }
        arrow.mat.color.copy(this._tmpColor);
      }
    }

    // 5. 600-Point 3D Flight Trajectory Trail
    this._updateTrajectoryTrail(state);

    // 6. 3D Wind Streamer Lines & Drifting Particles (tracks drone across the 20m × 20m × 8m field)
    this._updateWindStreamers(state, config, clampedDt);
  }

  private _orientBeamSegment(
    coneMesh: THREE.Mesh,
    coreLine: THREE.Line,
    corePos: Float32Array,
    start: THREE.Vector3,
    end: THREE.Vector3
  ): void {
    corePos[0] = start.x;
    corePos[1] = start.y;
    corePos[2] = start.z;
    corePos[3] = end.x;
    corePos[4] = end.y;
    corePos[5] = end.z;
    const posAttr = coreLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    coreLine.geometry.computeBoundingSphere();

    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dz = end.z - start.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-2) {
      coneMesh.visible = false;
      return;
    }

    coneMesh.visible = true;
    coneMesh.position.set(
      (start.x + end.x) * 0.5,
      (start.y + end.y) * 0.5,
      (start.z + end.z) * 0.5
    );
    const dir = this._tmpVecA.set(dx / len, dy / len, dz / len);
    coneMesh.quaternion.setFromUnitVectors(UP_AXIS, dir);
    coneMesh.scale.set(1, len, 1);
  }

  private _orientWallReticle(
    reticle: THREE.Group,
    hitPt: THREE.Vector3,
    rayDir: THREE.Vector3
  ): void {
    // Infer dominant axis-aligned wall surface normal at hit point so reticle sits flush
    let nx = 0;
    let ny = 0;
    let nz = 1;
    const B = ROOM_HALF_BOUND_MM;

    if (Math.abs(Math.abs(hitPt.x) - B) < 8) {
      nx = hitPt.x > 0 ? -1 : 1;
      nz = 0;
    } else if (Math.abs(Math.abs(hitPt.z) - B) < 8) {
      nx = 0;
      nz = hitPt.z > 0 ? -1 : 1;
    } else if (
      !this.closeWallMode &&
      hitPt.y < STEP_HEIGHT_MM - 2 &&
      Math.abs(Math.abs(hitPt.x) - STEP_HALF_X_MM) < 4
    ) {
      nx = hitPt.x > 0 ? 1 : -1;
      nz = 0;
    } else if (Math.abs(Math.abs(hitPt.x) - WALL_HALF_X_MM) < 4) {
      nx = hitPt.x > 0 ? 1 : -1;
      nz = 0;
    } else {
      nx = 0;
      nz = rayDir.z < 0 ? 1 : -1;
    }

    reticle.position.set(hitPt.x + nx * 1.8, hitPt.y + ny * 1.8, hitPt.z + nz * 1.8);
    reticle.lookAt(hitPt.x + nx * 50, hitPt.y + ny * 50, hitPt.z + nz * 50);
  }

  private _updateTrajectoryTrail(state: SimState): void {
    const px = state.positionMm[0];
    const py = state.positionMm[1] + 18; // Track drone core frame height
    const pz = state.positionMm[2];
    const speedMmS = Math.hypot(
      state.velocityMmS[0],
      state.velocityMmS[1],
      state.velocityMmS[2]
    );

    if (!this._hasTrailSample) {
      this._pushTrailRingSample(px, py, pz, speedMmS);
      this._lastTrailSamplePos.set(px, py, pz);
      this._hasTrailSample = true;
    } else {
      const dist = Math.hypot(
        px - this._lastTrailSamplePos.x,
        py - this._lastTrailSamplePos.y,
        pz - this._lastTrailSamplePos.z
      );

      // Auto-clear trail on teleport / scenario reset (> 700mm single-frame jump)
      if (dist > 700) {
        this.clearTrail();
        this._pushTrailRingSample(px, py, pz, speedMmS);
        this._lastTrailSamplePos.set(px, py, pz);
        this._hasTrailSample = true;
      } else if (dist >= 14) {
        // Reserve 1 slot for the live drone tip when ring is full at TRAIL_CAPACITY - 1
        this._pushTrailRingSample(px, py, pz, speedMmS);
        this._lastTrailSamplePos.set(px, py, pz);
      }
    }

    // Unpack chronological samples oldest -> newest + live drone position tip
    const maxHistory = Math.min(this._ringCount, TRAIL_CAPACITY - 1);
    const totalVerts = maxHistory + 1;
    if (totalVerts < 2) {
      this._trailGeo.setDrawRange(0, 0);
      return;
    }

    const posOut = this._trailAttrPos.array as Float32Array;
    const colOut = this._trailAttrCol.array as Float32Array;
    const startIdx =
      (this._ringHead - maxHistory + TRAIL_CAPACITY) % TRAIL_CAPACITY;

    for (let i = 0; i < maxHistory; i++) {
      const rIdx = (startIdx + i) % TRAIL_CAPACITY;
      const r3 = rIdx * 3;
      const o3 = i * 3;
      posOut[o3] = this._ringPositions[r3];
      posOut[o3 + 1] = this._ringPositions[r3 + 1];
      posOut[o3 + 2] = this._ringPositions[r3 + 2];

      const ageFactor = 0.25 + 0.75 * (i / totalVerts);
      this._writeSpeedColor(colOut, o3, this._ringSpeeds[rIdx], ageFactor);
    }

    // Live tip vertex pinned directly to current drone center
    const lastO3 = maxHistory * 3;
    posOut[lastO3] = px;
    posOut[lastO3 + 1] = py;
    posOut[lastO3 + 2] = pz;
    this._writeSpeedColor(colOut, lastO3, speedMmS, 1.0);

    this._trailAttrPos.needsUpdate = true;
    this._trailAttrCol.needsUpdate = true;
    this._trailGeo.setDrawRange(0, totalVerts);
  }

  private _pushTrailRingSample(x: number, y: number, z: number, speedMmS: number): void {
    const idx3 = this._ringHead * 3;
    this._ringPositions[idx3] = x;
    this._ringPositions[idx3 + 1] = y;
    this._ringPositions[idx3 + 2] = z;
    this._ringSpeeds[this._ringHead] = speedMmS;

    this._ringHead = (this._ringHead + 1) % TRAIL_CAPACITY;
    if (this._ringCount < TRAIL_CAPACITY) {
      this._ringCount++;
    }
  }

  private _writeSpeedColor(
    out: Float32Array,
    offset: number,
    speedMmS: number,
    brightness: number
  ): void {
    // Speed color ramp: Cyan (0 mm/s) -> Emerald (750 mm/s) -> Signal Orange (1800+ mm/s)
    if (speedMmS <= 750) {
      const t = THREE.MathUtils.clamp(speedMmS / 750, 0, 1);
      this._tmpColor.lerpColors(this._colCyan, this._colEmerald, t);
    } else {
      const t = THREE.MathUtils.clamp((speedMmS - 750) / 1050, 0, 1);
      this._tmpColor.lerpColors(this._colEmerald, this._colOrange, t);
    }
    out[offset] = this._tmpColor.r * brightness;
    out[offset + 1] = this._tmpColor.g * brightness;
    out[offset + 2] = this._tmpColor.b * brightness;
  }

  private _updateWindStreamers(state: SimState, config: SimConfig, dt: number): void {
    const [wx, wy, wz] = config.windWorldMmS;
    const windSpeed = Math.hypot(wx, wy, wz);
    const gust = config.windGustLevel;
    const isActive = windSpeed > 50 || gust > 0.05;

    this._windGroup.visible = isActive;
    if (!isActive) return;

    // Effective drift vector (if pure gust with 0 steady wind, create swirling cross-breeze)
    const effWx =
      windSpeed > 50
        ? wx + Math.sin(this._animTime * 2.1) * gust * 650
        : Math.cos(this._animTime * 1.4) * gust * 900;
    const effWy = wy + Math.sin(this._animTime * 3.3) * gust * 220;
    const effWz =
      windSpeed > 50
        ? wz + Math.cos(this._animTime * 1.8) * gust * 650
        : Math.sin(this._animTime * 1.4) * gust * 900;

    const effSpeed = Math.max(180, Math.hypot(effWx, effWy, effWz));
    const streakLen = THREE.MathUtils.clamp(effSpeed * 0.13, 90, 420);
    const invLen = 1 / effSpeed;
    const dirX = effWx * invLen;
    const dirY = effWy * invLen;
    const dirZ = effWz * invLen;

    const lineArr = this._windPosAttr.array as Float32Array;
    const partArr = this._windParticleAttr.array as Float32Array;
    const spanXZ = 9000;
    const halfXZ = spanXZ / 2;
    const centerX = state.positionMm[0];
    const centerZ = state.positionMm[2];
    const minY = Math.max(100, state.positionMm[1] - 2000);
    const maxY = Math.min(ROOM_WALL_HEIGHT_MM - 200, minY + 4600);
    const spanY = Math.max(1200, maxY - minY);

    for (let i = 0; i < WIND_STREAMER_COUNT; i++) {
      const s = this._windSeeds[i];
      s.x += effWx * s.speedScale * dt;
      s.y += (effWy * 0.4 + Math.sin(this._animTime * 2.7 + s.phase) * gust * 180) * dt;
      s.z += effWz * s.speedScale * dt;

      // Seamless toroidal wrap centered around the drone anywhere in the 20m × 20m × 8m field
      const dx = s.x - centerX;
      if (dx > halfXZ) s.x -= spanXZ * Math.ceil((dx - halfXZ) / spanXZ);
      else if (dx < -halfXZ) s.x += spanXZ * Math.ceil((-dx - halfXZ) / spanXZ);

      const dz = s.z - centerZ;
      if (dz > halfXZ) s.z -= spanXZ * Math.ceil((dz - halfXZ) / spanXZ);
      else if (dz < -halfXZ) s.z += spanXZ * Math.ceil((-dz - halfXZ) / spanXZ);

      if (s.y > maxY) s.y = minY + ((s.y - maxY) % spanY);
      else if (s.y < minY) s.y = maxY - ((minY - s.y) % spanY);

      const i6 = i * 6;
      lineArr[i6] = s.x;
      lineArr[i6 + 1] = s.y;
      lineArr[i6 + 2] = s.z;
      lineArr[i6 + 3] = s.x - dirX * streakLen;
      lineArr[i6 + 4] = s.y - dirY * streakLen;
      lineArr[i6 + 5] = s.z - dirZ * streakLen;

      const i3 = i * 3;
      partArr[i3] = s.x;
      partArr[i3 + 1] = s.y;
      partArr[i3 + 2] = s.z;
    }

    this._windPosAttr.needsUpdate = true;
    this._windParticleAttr.needsUpdate = true;

    const strengthAlpha = THREE.MathUtils.clamp(
      (windSpeed / 2600) * 0.55 + gust * 0.45,
      0.22,
      0.78
    );
    this._windLineMat.opacity = strengthAlpha * 0.72;
    this._windParticleMat.opacity = strengthAlpha;
  }

  // -------------------------------------------------------------------------
  // Section 5: 4-Mode Simulator Camera Controller
  // -------------------------------------------------------------------------
  updateCamera(
    camera: THREE.PerspectiveCamera,
    orbitTarget: THREE.Vector3,
    mode: SimCameraMode,
    state: SimState,
    dt: number,
    config?: SimConfig
  ): void {
    const clampedDt = THREE.MathUtils.clamp(dt, 0, 0.1);
    const modeChanged = this._lastCamMode !== mode || !this._camInitialized;
    const prevMode = this._lastCamMode;
    this._lastCamMode = mode;

    // Update FOV & clip planes cleanly across mode switches (72° in FPV, 38° in other modes)
    const desiredFov = mode === 'fpv' ? FPV_FOV_DEG : DEFAULT_FOV_DEG;
    const desiredNear = mode === 'fpv' ? FPV_NEAR_MM : DEFAULT_NEAR_MM;
    let projDirty = false;
    if (Math.abs(camera.fov - desiredFov) > 0.01) {
      camera.fov = desiredFov;
      projDirty = true;
    }
    if (Math.abs(camera.near - desiredNear) > 0.01) {
      camera.near = desiredNear;
      projDirty = true;
    }
    if (camera.far < SIM_FAR_MM) {
      camera.far = SIM_FAR_MM;
      projDirty = true;
    }
    if (projDirty) {
      camera.updateProjectionMatrix();
    }

    const dronePos = this._tmpPos.set(
      state.positionMm[0],
      state.positionMm[1],
      state.positionMm[2]
    );
    const droneQuat = this._tmpQuat.set(
      state.quaternion[0],
      state.quaternion[1],
      state.quaternion[2],
      state.quaternion[3]
    );

    if (mode === 'fpv') {
      // Dynamic parametric camera tilt (0°..30°, default 12°) pivoting around Part 5A M2 hinge [0, 50.0, -2.6]
      const tiltDeg = THREE.MathUtils.clamp(
        config?.fpvCameraTiltDeg ?? this._lastVisualFpvTiltDeg ?? DEFAULT_FPV_TILT_DEG,
        0,
        45
      );
      if (Math.abs(tiltDeg - this._cachedFpvTiltDeg) > 1e-4) {
        this._cachedFpvTiltDeg = tiltDeg;
        this._fpvTiltQuat.setFromAxisAngle(X_AXIS, THREE.MathUtils.degToRad(tiltDeg));
      }

      const tiltRad = THREE.MathUtils.degToRad(tiltDeg);
      const localLensY = FPV_PIVOT_Y_MM + Math.sin(tiltRad) * FPV_LENS_OFFSET_MM;
      const localLensZ = FPV_PIVOT_Z_MM - Math.cos(tiltRad) * FPV_LENS_OFFSET_MM;

      const lensWorld = this._tmpVecA
        .set(0, localLensY, localLensZ)
        .applyQuaternion(droneQuat)
        .add(dronePos);

      camera.position.copy(lensWorld);
      camera.quaternion.copy(droneQuat).multiply(this._fpvTiltQuat);

      // Keep orbitTarget synchronized ahead of lens
      const lookFwd = this._tmpVecB
        .set(0, 0, -250)
        .applyQuaternion(camera.quaternion)
        .add(lensWorld);
      orbitTarget.copy(lookFwd);
      this._orbitTrackedPos.copy(dronePos);
      this._camInitialized = true;
      return;
    }

    // Ensure upright world Y-up vector for non-FPV camera modes
    camera.up.set(0, 1, 0);

    if (mode === 'chase') {
      // Extract horizontal yaw heading from nose vector (-Z) without roll/pitch shake
      const noseWorld = this._tmpVecA.set(0, 0, -1).applyQuaternion(droneQuat);
      const horizLen = Math.hypot(noseWorld.x, noseWorld.z);
      const targetYaw =
        horizLen > 1e-3
          ? Math.atan2(noseWorld.x, -noseWorld.z)
          : THREE.MathUtils.degToRad(state.yawDeg);

      if (modeChanged) {
        this._chaseYawRad = targetYaw;
      } else {
        const yawDiff = Math.atan2(
          Math.sin(targetYaw - this._chaseYawRad),
          Math.cos(targetYaw - this._chaseYawRad)
        );
        const yawAlpha = 1 - Math.exp(-6.8 * clampedDt);
        this._chaseYawRad += yawDiff * yawAlpha;
      }

      const hx = Math.sin(this._chaseYawRad);
      const hz = -Math.cos(this._chaseYawRad);

      // ~560mm behind yaw heading, ~245mm up; looking ~260mm ahead toward horizon & gates
      const boundLimit = ROOM_HALF_BOUND_MM - 80;
      const desiredX = THREE.MathUtils.clamp(
        dronePos.x - hx * 560,
        -boundLimit,
        boundLimit
      );
      const desiredZ = THREE.MathUtils.clamp(
        dronePos.z - hz * 560,
        -boundLimit,
        boundLimit
      );
      const minFloorY = this._getFloorHeightMm(desiredX, desiredZ) + 45;
      const desiredY = THREE.MathUtils.clamp(
        dronePos.y + 245,
        minFloorY,
        ROOM_WALL_HEIGHT_MM - 100
      );

      const desiredLook = this._tmpVecB.set(
        dronePos.x + hx * 260,
        dronePos.y + 52,
        dronePos.z + hz * 260
      );

      if (modeChanged) {
        this._chaseCamPos.set(desiredX, desiredY, desiredZ);
        this._chaseLookTarget.copy(desiredLook);
      } else {
        // Snap smoothly if drone reset teleported across the arena
        const jumpDist = this._chaseLookTarget.distanceTo(desiredLook);
        const posAlpha = jumpDist > 900 ? 1 : 1 - Math.exp(-7.8 * clampedDt);
        const lookAlpha = jumpDist > 900 ? 1 : 1 - Math.exp(-12.0 * clampedDt);
        this._chaseCamPos.lerp(
          this._tmpVecC.set(desiredX, desiredY, desiredZ),
          posAlpha
        );
        this._chaseLookTarget.lerp(desiredLook, lookAlpha);
      }

      camera.position.copy(this._chaseCamPos);
      camera.lookAt(this._chaseLookTarget);
      orbitTarget.copy(this._chaseLookTarget);
      this._orbitTrackedPos.copy(dronePos);
      this._camInitialized = true;
      return;
    }

    if (mode === 'tripod') {
      // Standing pilot perspective at (0, 950, 1150) smoothly panning lookAt to track drone
      const desiredTarget = this._tmpVecA.set(
        dronePos.x,
        dronePos.y + 22,
        dronePos.z
      );

      if (modeChanged) {
        camera.position.copy(TRIPOD_POS);
        this._tripodLookTarget.copy(desiredTarget);
      } else {
        const posAlpha = 1 - Math.exp(-9.0 * clampedDt);
        const panAlpha = 1 - Math.exp(-11.0 * clampedDt);
        camera.position.lerp(TRIPOD_POS, posAlpha);
        this._tripodLookTarget.lerp(desiredTarget, panAlpha);
      }

      camera.lookAt(this._tripodLookTarget);
      orbitTarget.copy(this._tripodLookTarget);
      this._orbitTrackedPos.copy(dronePos);
      this._camInitialized = true;
      return;
    }

    // Mode 'orbit': Keeps user's OrbitControls rotation/zoom while gently translating
    // orbitTarget (and camera by the same delta) to follow the drone's positionMm delta!
    if (modeChanged) {
      this._orbitTrackedPos.copy(dronePos);
      // If coming directly out of 0-distance FPV lens or far tripod, frame drone cleanly
      const distToTarget = camera.position.distanceTo(dronePos);
      if (prevMode === 'fpv' || prevMode === 'tripod' || distToTarget < 65 || distToTarget > 9500) {
        orbitTarget.set(dronePos.x, dronePos.y + 24, dronePos.z);
        camera.position.set(dronePos.x + 340, dronePos.y + 235, dronePos.z + 370);
        camera.lookAt(orbitTarget);
      } else {
        const shift = this._tmpVecA
          .set(dronePos.x, dronePos.y + 20, dronePos.z)
          .sub(orbitTarget);
        orbitTarget.add(shift);
        camera.position.add(shift);
      }
      this._camInitialized = true;
      return;
    }

    const followAlpha =
      this._orbitTrackedPos.distanceTo(dronePos) > 900
        ? 1
        : 1 - Math.exp(-9.5 * clampedDt);
    const prevX = this._orbitTrackedPos.x;
    const prevY = this._orbitTrackedPos.y;
    const prevZ = this._orbitTrackedPos.z;

    this._orbitTrackedPos.lerp(dronePos, followAlpha);

    const dx = this._orbitTrackedPos.x - prevX;
    const dy = this._orbitTrackedPos.y - prevY;
    const dz = this._orbitTrackedPos.z - prevZ;

    orbitTarget.x += dx;
    orbitTarget.y += dy;
    orbitTarget.z += dz;
    camera.position.x += dx;
    camera.position.y += dy;
    camera.position.z += dz;
  }
}
