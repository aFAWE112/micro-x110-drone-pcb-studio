import * as THREE from 'three';
import type { DerivedCadLayout } from '../cad/cadParams';
import { ESC_PHASE_PAD_CENTERS, ESC_PHASE_PAD_PITCH_MM } from './electronicsBuilder';
import { BRUSHLESS_PHASE_COLORS, MOTOR_LAYOUT } from './motorsAndProps';

/**
 * Helper to create a smooth silicone wire tube along 3D control points
 */
function makeWire(
  points: [number, number, number][],
  radius: number,
  colorHex: number,
  emissiveHex = 0x000000,
  tubularSegs = 32,
  role = 'wire'
): THREE.Mesh<THREE.TubeGeometry, THREE.MeshStandardMaterial> {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, tubularSegs, radius, 8, false);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.0,
    roughness: 0.44,
    metalness: 0.06,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.userData.partId = 'wiring';
  mesh.userData.wireRole = role;
  return mesh;
}

/**
 * Computes exact brushless 3-phase open-top arm wire trench width matching `manifoldParts.ts`.
 */
export function computeBrushlessWireTrenchWidthMm(armWidthMm: number): number {
  return Number(Math.min(2.25, Math.max(1.65, armWidthMm - 3.6)).toFixed(2));
}

/**
 * Builds realistic parametric 3D silicone wiring routed precisely through the LIVE CAD wire channels:
 * - **Coreless Brushed (`!isBrushless`)**: 4× twisted 2-wire pairs (8 motor leads: Red/Blue CW, White/Black CCW)
 *   seated flush inside each arm's 1.30mm wire trench -> hub pass-through slot -> Perfboard MOSFET pads,
 *   plus 22AWG battery leads to White PH2.0 plug.
 * - **Brushless 3-Phase (`isBrushless`)**: 4× parallel 3-wire U/V/W ribbons (**12 motor leads**: U=Orange,
 *   V=Cyan, W=Silver-White) exiting each 1103 motor's inboard stator grommet -> stepping cleanly into the
 *   widened 3-phase CAD arm trench -> hub pass-through slot -> 12 gold U/V/W pads on the 4-in-1 ESC,
 *   plus 4× 30AWG DShot/PWM signal leads (D4/D2/D3/D10 -> ESC S1..S4) and thicker 18–20AWG battery leads
 *   to the Royal-Blue BT2.0/A30 high-current plug!
 * - Auto-scales with ANY parametric wheelbase (90–155mm), plate thickness, standoff gap, and skid height!
 */
export function buildWiringHarness(
  layout: DerivedCadLayout,
  isBrushless = layout.params.motorMountType === 'brushless'
): {
  wiringGroup: THREE.Group;
  highlightableMats: { mat: THREE.MeshStandardMaterial; group: string }[];
} {
  const wiringGroup = new THREE.Group();
  wiringGroup.name = isBrushless ? 'Brushless3PhaseWiringHarness' : 'Coreless2WireWiringHarness';
  wiringGroup.userData.partId = 'wiring';
  wiringGroup.userData.isBrushless = isBrushless;
  wiringGroup.userData.wiresPerMotor = isBrushless ? 3 : 2;
  wiringGroup.userData.motorWireCount = isBrushless ? 12 : 8;

  const highlightableMats: { mat: THREE.MeshStandardMaterial; group: string }[] = [];

  const armLen = layout.armLengthMm;
  const podOuterR = layout.motorPodOuterR;
  const trenchY = layout.framePlateTopZ - (isBrushless ? 0.28 : 0.52);
  const slotPassY = layout.frameStandoffTopZ - 0.55;
  const padY = layout.perfboardTopZ + (isBrushless ? 1.12 : -0.1);
  const xiaoPinY = layout.xiaoPcbTopZ + 0.05;
  const mpuPinY = layout.mpuPcbTopZ + 0.4;
  const invSqrt2 = Math.SQRT1_2;

  // -------------------------------------------------------------------------
  // 1. Motor Leads (M1..M4): 3-Phase U/V/W (12 wires) vs Coreless 2-Wire (8 wires)
  // -------------------------------------------------------------------------
  if (isBrushless) {
    const bcdScale = layout.params.brushlessBcdMm >= 12 ? 1.24 : 1.0;
    const trenchW = computeBrushlessWireTrenchWidthMm(layout.params.armWidthMm);
    const trenchSpread = Math.min(0.64, Math.max(0.44, (trenchW - 0.62) / 2));
    const grommetSpread = 0.68 * bcdScale;
    const rGrommet = Math.max(29.0, armLen - 7.1 * bcdScale);
    const rFlangeDrop = Math.max(26.5, armLen - podOuterR - 0.9);
    const rMid = (rFlangeDrop + 24.4) * 0.5;
    const grommetY = layout.motorCanBottomZ + 1.15;
    const flangeLipY = Math.max(trenchY + 0.65, layout.motorPodTopZ + 0.45);

    MOTOR_LAYOUT.forEach((m, idx) => {
      const corner = ESC_PHASE_PAD_CENTERS[idx];
      const ux = Math.sign(m.x) * invSqrt2;
      const uz = Math.sign(m.z) * invSqrt2;
      const px = -uz;
      const pz = ux;

      BRUSHLESS_PHASE_COLORS.forEach((col, pIdx) => {
        const lane = pIdx - 1; // -1 (U), 0 (V), +1 (W)
        const sGrom = lane * grommetSpread;
        const sTrench = lane * trenchSpread;
        const sSlot = lane * Math.min(0.68, trenchSpread * 1.08);
        const sPad = lane * ESC_PHASE_PAD_PITCH_MM;

        // Slight subtle crown on center V wire when trench is very narrow (<1.9mm) so 3 leads stay crisp
        const yCrown = trenchW < 1.9 && lane === 0 ? 0.24 : 0.0;

        const pts: [number, number, number][] = [
          // 1. Exit straight out of 1103 motor's inboard U/V/W phase collar
          [ux * rGrommet + px * sGrom, grommetY, uz * rGrommet + pz * sGrom],
          // 2. Smooth relief curve over brushless motor flange edge
          [ux * (rFlangeDrop + 1.1) + px * sTrench, flangeLipY, uz * (rFlangeDrop + 1.1) + pz * sTrench],
          // 3. Enter outer end of widened open-top 3-phase arm wire trench
          [ux * rFlangeDrop + px * sTrench, trenchY + yCrown, uz * rFlangeDrop + pz * sTrench],
          // 4. Flat clean 3-wire parallel ribbon along arm center spine
          [ux * rMid + px * sTrench, trenchY + 0.04 + yCrown, uz * rMid + pz * sTrench],
          // 5. Inner end of arm trench entering widened pass-through slot (r = 24mm)
          [ux * 24.1 + px * sSlot, trenchY + 0.06, uz * 24.1 + pz * sSlot],
          // 6. Rise inside standoff bay below/around ESC outer corner
          [ux * 19.6 + px * (sPad * 0.72), slotPassY + 0.65, uz * 19.6 + pz * (sPad * 0.72)],
          // 7. Land cleanly on exact gold ENIG U / V / W solder pad on the 4-in-1 Brushless ESC!
          [corner.cx + px * sPad, padY, corner.cz + pz * sPad],
        ];

        const w = makeWire(pts, 0.29, col, col, 34, `motor_phase_${['U', 'V', 'W'][pIdx]}`);
        wiringGroup.add(w);
        highlightableMats.push({ mat: w.material, group: 'motor' });
      });
    });

    // 1b. 4× 30AWG ESC DShot300 / PWM Signal Leads (XIAO D4/D2/D3/D10 -> 4-in-1 ESC S1..S4 pads)
    const sigSpecs: { col: number; xiaoX: number; xiaoZ: number; escX: number }[] = [
      { col: 0xf97316, xiaoX: 7.62, xiaoZ: 1.08, escX: -3.0 },  // M1: D4 -> S1
      { col: 0x38bdf8, xiaoX: 7.62, xiaoZ: 6.16, escX: -1.0 },  // M2: D2 -> S2
      { col: 0x22d3ee, xiaoX: 7.62, xiaoZ: 3.62, escX: 1.0 },   // M3: D3 -> S3
      { col: 0xfbbf24, xiaoX: -7.62, xiaoZ: 3.62, escX: 3.0 },  // M4: D10 -> S4
    ];
    for (const s of sigSpecs) {
      const midX = (s.xiaoX + s.escX) * 0.45;
      const sigWire = makeWire(
        [
          [s.xiaoX, xiaoPinY - 0.85, s.xiaoZ],
          [midX, layout.xiaoPcbBottomZ - 0.9, s.xiaoZ + 2.6],
          [s.escX, layout.perfboardTopZ + 2.0, 9.2],
          [s.escX, padY, 10.6],
        ],
        0.19,
        s.col,
        s.col,
        18,
        'esc_signal'
      );
      wiringGroup.add(sigWire);
      highlightableMats.push({ mat: sigWire.material, group: 'signal' });
    }
  } else {
    const motorTabY = layout.motorCanBottomZ - 1.9;
    const podLoopY = layout.motorCanBottomZ + 0.2;
    const rTab = armLen - 0.6;
    const rLoop = Math.max(26.0, armLen - podOuterR + 1.25);
    const rEntry = Math.max(25.0, armLen - podOuterR + 0.45);
    const rMid = (rEntry + 24.4) * 0.5;

    const padTargets = [
      { x: -10.8, z: -11.4 }, // M1 Front-Left (D4)
      { x: 10.8, z: -11.4 },  // M2 Front-Right (D2)
      { x: -10.8, z: 10.6 },  // M3 Rear-Left (D3)
      { x: 10.8, z: 10.6 },   // M4 Rear-Right (D10)
    ];

    MOTOR_LAYOUT.forEach((m, idx) => {
      const pad = padTargets[idx];
      const ux = Math.sign(m.x) * invSqrt2;
      const uz = Math.sign(m.z) * invSqrt2;
      const px = -uz;
      const pz = ux;

      const colors = [m.wireA, m.wireB];
      colors.forEach((col, wireIdx) => {
        const side = wireIdx === 0 ? 0.28 : -0.28;

        const pts: [number, number, number][] = [
          [ux * rTab + px * (side * 2.2), motorTabY, uz * rTab + pz * (side * 2.2)],
          [ux * rLoop + px * (side * 1.4), podLoopY, uz * rLoop + pz * (side * 1.4)],
          [ux * rEntry + px * side, trenchY, uz * rEntry + pz * side],
          [ux * rMid - px * side, trenchY + 0.04, uz * rMid - pz * side],
          [ux * 22.0 + px * side, trenchY + 0.04, uz * 22.0 + pz * side],
          [ux * 19.2 + px * (side * 1.6), slotPassY, uz * 19.2 + pz * (side * 1.6)],
          [pad.x + px * (side * 2.0), padY, pad.z + pz * (side * 2.0)],
        ];

        const w = makeWire(pts, 0.34, col, col, 36, 'motor_brushed');
        wiringGroup.add(w);
        highlightableMats.push({ mat: w.material, group: 'motor' });
      });
    });
  }

  // -------------------------------------------------------------------------
  // 2. Cleanly Dressed I2C + 3.3V Micro-Harness (GY-521 MPU6050 -> XIAO ESP32-C3)
  //    3V3 = Left i=4 (-7.62, z=+6.16) | GND = Left i=5 (-7.62, z=+8.70)
  //    SCL = D5 Right i=1 (+7.62, z=-1.46) | SDA = D0 Right i=6 (+7.62, z=+11.24)
  // -------------------------------------------------------------------------
  const i2cSpecs: { name: string; color: number; pts: [number, number, number][] }[] = [
    {
      name: 'VCC 3V3',
      color: 0xef4444,
      pts: [
        [-6.8, mpuPinY, 6.9],
        [-8.6, mpuPinY - 0.4, 7.4],
        [-8.8, xiaoPinY + 2.2, 6.5],
        [-7.62, xiaoPinY, 6.16],
      ],
    },
    {
      name: 'GND',
      color: 0x1e293b,
      pts: [
        [-4.6, mpuPinY, 6.9],
        [-6.8, mpuPinY + 0.2, 8.8],
        [-8.6, xiaoPinY + 2.4, 9.0],
        [-7.62, xiaoPinY, 8.7],
      ],
    },
    {
      name: 'SCL (D5/GPIO7)',
      color: 0x22c55e,
      pts: [
        [-2.4, mpuPinY, 6.9],
        [3.4, mpuPinY + 0.1, 7.6],
        [8.4, xiaoPinY + 2.8, 2.4],
        [7.62, xiaoPinY, -1.46],
      ],
    },
    {
      name: 'SDA (D0/GPIO2)',
      color: 0xeab308,
      pts: [
        [-0.2, mpuPinY, 6.9],
        [4.2, mpuPinY - 0.2, 9.2],
        [8.6, xiaoPinY + 2.2, 11.0],
        [7.62, xiaoPinY, 11.24],
      ],
    },
  ];

  for (const wSpec of i2cSpecs) {
    const wire = makeWire(wSpec.pts, 0.32, wSpec.color, wSpec.color, 24, 'i2c');
    wiringGroup.add(wire);
    highlightableMats.push({ mat: wire.material, group: 'i2c' });
  }

  // -------------------------------------------------------------------------
  // 3. 30AWG Navigation LED Micro-Lead (XIAO D7 -> Canopy Rear/Front LEDs)
  // -------------------------------------------------------------------------
  const [, rearLedY, rearLedZ] = layout.canopyLeds.rearStrobe;
  const navWire = makeWire(
    [
      [-7.62, xiaoPinY, -4.0],
      [-10.2, xiaoPinY + 2.8, -3.2],
      [-10.4, Math.min(rearLedZ - 1.0, xiaoPinY + 9.2), 4.0],
      [-0.4, rearLedZ, -rearLedY - 0.4],
    ],
    0.24,
    0x38bdf8,
    0x38bdf8,
    24,
    'led'
  );
  wiringGroup.add(navWire);
  highlightableMats.push({ mat: navWire.material, group: 'led' });

  // -------------------------------------------------------------------------
  // 3b. VBAT Sense Lead (Purple: 100kΩ/100kΩ voltage divider -> XIAO D1 / GPIO3)
  // -------------------------------------------------------------------------
  const vbatSenseWire = makeWire(
    [
      [-2.5, layout.perfboardTopZ + 1.0, -6.6],
      [4.2, layout.perfboardTopZ + 1.4, -3.2],
      [8.6, layout.xiaoPcbBottomZ - 0.4, 4.2],
      [7.62, xiaoPinY - 0.3, 8.7],
    ],
    0.26,
    0xa855f7,
    0xa855f7,
    22,
    'vbat'
  );
  wiringGroup.add(vbatSenseWire);
  highlightableMats.push({ mat: vbatSenseWire.material, group: 'vbat' });

  // -------------------------------------------------------------------------
  // 4. Main Silicone Battery Power Leads (22AWG PH2.0 Brushed | 18–20AWG BT2.0/A30 Brushless)
  // -------------------------------------------------------------------------
  const batY = layout.lipoCavity.recommendedCenterZ;
  const phY = layout.perfboardTopZ + (isBrushless ? 1.85 : 1.7);
  const batRadius = isBrushless ? 0.78 : 0.65;
  const plugSpread = isBrushless ? 1.4 : 1.1;
  const batBackZ = Math.max(16.0, (layout.params.batteryBayLengthMm - 3.0) * 0.49);
  const batLeads = [
    { x: -1.6, plugX: -plugSpread, color: 0xdc2626 },
    { x: 1.6, plugX: plugSpread, color: 0x18181b },
  ];
  for (const bl of batLeads) {
    const midY = (batY + phY) * 0.52;
    const pts: [number, number, number][] = [
      [bl.x, batY + 0.4, batBackZ],
      [bl.x * 1.4, batY + 0.8, batBackZ + 4.6],
      [bl.x * 1.35, midY, Math.max(24.4, batBackZ + 6.2)],
      [bl.plugX, phY - 0.45, 22.4],
      [bl.plugX, phY, 19.6],
    ];
    const wire = makeWire(pts, batRadius, bl.color, bl.color === 0x18181b ? 0x64748b : bl.color, 28, 'power');
    wiringGroup.add(wire);
    highlightableMats.push({ mat: wire.material, group: 'power' });
  }

  return { wiringGroup, highlightableMats };
}
