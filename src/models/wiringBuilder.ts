import * as THREE from 'three';
import { CAD_LAYOUT } from '../cad/manifoldParts';
import { MOTOR_LAYOUT } from './motorsAndProps';

/**
 * Helper to create a smooth silicone wire tube along 3D control points
 */
function makeWire(
  points: [number, number, number][],
  radius: number,
  colorHex: number,
  emissiveHex = 0x000000,
  tubularSegs = 32
): THREE.Mesh<THREE.TubeGeometry, THREE.MeshStandardMaterial> {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, tubularSegs, radius, 8, false);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.0,
    roughness: 0.46,
    metalness: 0.05,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.userData.partId = 'wiring';
  return mesh;
}

/**
 * Builds realistic 3D silicone wiring routed precisely through the CAD wire channels & pass-through slots:
 * - 4× twisted motor wire pairs seated flush inside the recessed arm wire trenches -> hub slots -> Perfboard
 * - 4× color-coded I2C wires from Seeed Studio XIAO ESP32-C3 (D0=SDA, D5=SCL, 3V3, GND) to MPU6050
 * - 1× 30AWG Navigation LED micro-lead from XIAO D7 (GPIO 20) up to Canopy LEDs (3× separate 220Ω R)
 * - 1× VBAT sense lead from 100kΩ/100kΩ divider to XIAO D1 (GPIO 3 / ADC1_CH3)
 * - 2× 22AWG silicone battery power leads from LiPo Kapton rear to PH2.0 plug
 *
 * Physical XIAO pin positions (USB-C facing rear +Z, z = -4.0 + i * 2.54):
 * - Left  (x = -7.62): D7(i=0,-4.00), D8(-1.46), D9(1.08), D10(3.62), 3V3(6.16), GND(8.70), 5V(11.24)
 * - Right (x = +7.62): D6(i=0,-4.00), D5(-1.46), D4(1.08), D3(3.62),  D2(6.16),  D1(8.70),  D0(11.24)
 */
export function buildWiringHarness(): {
  wiringGroup: THREE.Group;
  highlightableMats: { mat: THREE.MeshStandardMaterial; group: string }[];
} {
  const wiringGroup = new THREE.Group();
  wiringGroup.name = 'SiliconeWiringHarness';
  wiringGroup.userData.partId = 'wiring';

  const highlightableMats: { mat: THREE.MeshStandardMaterial; group: string }[] = [];

  const motorTabY = CAD_LAYOUT.motorCanBottomZ - 1.9; // 6.60mm
  const podLoopY = CAD_LAYOUT.motorCanBottomZ + 0.2;  // 8.70mm
  const trenchY = CAD_LAYOUT.framePlateTopZ - 0.52;   // 15.38mm
  const padY = CAD_LAYOUT.perfboardTopZ - 0.1;        // 19.50mm
  const xiaoPinY = CAD_LAYOUT.xiaoPcbTopZ + 0.05;     // 25.25mm
  const mpuPinY = CAD_LAYOUT.mpuPcbTopZ + 0.4;        // 30.60mm

  // 1. Motor Wire Pairs (M1..M4) routed right inside each 45° arm's recessed CAD wire trench!
  const padTargets = [
    { x: -10.8, z: -11.4 }, // M1 Front-Left (D4)
    { x: 10.8, z: -11.4 },  // M2 Front-Right (D2)
    { x: -10.8, z: 10.6 },  // M3 Rear-Left (D3)
    { x: 10.8, z: 10.6 },   // M4 Rear-Right (D10)
  ];

  const invSqrt2 = Math.SQRT1_2;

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
        [ux * 54.4 + px * (side * 2.2), motorTabY, uz * 54.4 + pz * (side * 2.2)],
        [ux * 50.6 + px * (side * 1.4), podLoopY, uz * 50.6 + pz * (side * 1.4)],
        [ux * 49.8 + px * side, trenchY, uz * 49.8 + pz * side],
        [ux * 36.0 - px * side, trenchY + 0.04, uz * 36.0 - pz * side],
        [ux * 22.0 + px * side, trenchY + 0.04, uz * 22.0 + pz * side],
        [ux * 19.2 + px * (side * 1.6), CAD_LAYOUT.frameStandoffTopZ - 0.6, uz * 19.2 + pz * (side * 1.6)],
        [pad.x + px * (side * 2.0), padY, pad.z + pz * (side * 2.0)],
      ];

      const w = makeWire(pts, 0.34, col, col, 36);
      wiringGroup.add(w);
      highlightableMats.push({ mat: w.material, group: 'motor' });
    });
  });

  // 2. Cleanly Dressed I2C + 3.3V Micro-Harness from GY-521 rear pins to TRUE physical XIAO ESP32-C3 pins:
  //    3V3 = Left i=4 (-7.62, z=+6.16) | GND = Left i=5 (-7.62, z=+8.70)
  //    SCL = D5 Right i=1 (+7.62, z=-1.46) | SDA = D0 Right i=6 (+7.62, z=+11.24)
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
    const wire = makeWire(wSpec.pts, 0.32, wSpec.color, wSpec.color, 24);
    wiringGroup.add(wire);
    highlightableMats.push({ mat: wire.material, group: 'i2c' });
  }

  // 3. 30AWG Navigation LED Micro-Lead from XIAO D7 (GPIO 20, Left i=0 at -7.62, z=-4.00) up canopy to LEDs
  const [, rearLedY, rearLedZ] = CAD_LAYOUT.canopyLeds.rearStrobe;
  const navWire = makeWire(
    [
      [-7.62, xiaoPinY, -4.0],
      [-10.2, xiaoPinY + 2.8, -3.2],
      [-10.4, 34.5, 4.0],
      [-0.4, rearLedZ, -rearLedY - 0.4],
    ],
    0.24,
    0x38bdf8,
    0x38bdf8,
    24
  );
  wiringGroup.add(navWire);
  highlightableMats.push({ mat: navWire.material, group: 'led' });

  // 3b. VBAT Sense Lead (Purple) from 100kΩ/100kΩ voltage divider to XIAO D1 (GPIO 3, Right i=5 at +7.62, z=+8.70)
  const vbatSenseWire = makeWire(
    [
      [-2.5, CAD_LAYOUT.perfboardTopZ + 1.0, -6.6],
      [4.2, CAD_LAYOUT.perfboardTopZ + 1.4, -3.2],
      [8.6, CAD_LAYOUT.xiaoPcbBottomZ - 0.4, 4.2],
      [7.62, xiaoPinY - 0.3, 8.7],
    ],
    0.26,
    0xa855f7,
    0xa855f7,
    22
  );
  wiringGroup.add(vbatSenseWire);
  highlightableMats.push({ mat: vbatSenseWire.material, group: 'vbat' });

  // 4. Main 22AWG Silicone Battery Power Leads (Red +3.7V, Black GND) curving from LiPo rear to PH2.0 plug
  const batY = CAD_LAYOUT.lipoCavity.recommendedCenterZ; // 6.75mm
  const phY = CAD_LAYOUT.perfboardTopZ + 1.7;            // 21.30mm
  const batLeads = [
    { x: -1.6, plugX: -1.1, color: 0xdc2626 },
    { x: 1.6, plugX: 1.1, color: 0x18181b },
  ];
  for (const bl of batLeads) {
    const pts: [number, number, number][] = [
      [bl.x, batY + 0.4, 18.2],
      [bl.x * 1.4, batY + 0.8, 22.8],
      [bl.x * 1.35, 14.8, 24.4],
      [bl.plugX, phY - 0.5, 22.2],
      [bl.plugX, phY, 19.5],
    ];
    const wire = makeWire(pts, 0.65, bl.color, bl.color === 0x18181b ? 0x64748b : bl.color, 28);
    wiringGroup.add(wire);
    highlightableMats.push({ mat: wire.material, group: 'power' });
  }

  return { wiringGroup, highlightableMats };
}
