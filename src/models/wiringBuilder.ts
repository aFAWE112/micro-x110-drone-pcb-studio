import * as THREE from 'three';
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
) {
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
 * - 4x twisted motor wire pairs seated flush inside the 1.26mm recessed arm wire trenches -> hub pass-through slots -> Perfboard
 * - 4x color-coded I2C wires from ESP32-S2 Mini to MPU6050
 * - 2x 30AWG Navigation LED micro-leads from ESP32 GPIO 12 up to Canopy LEDs
 * - 2x 22AWG silicone battery power leads from LiPo Kapton PCM end to rear PH2.0 plug
 */
export function buildWiringHarness() {
  const wiringGroup = new THREE.Group();
  wiringGroup.name = 'SiliconeWiringHarness';
  wiringGroup.userData.partId = 'wiring';

  const highlightableMats: { mat: THREE.MeshStandardMaterial; group: string }[] = [];

  // 1. Motor Wire Pairs (M1..M4) routed right inside each 45° arm's recessed CAD wire trench (y = 12.90mm)!
  const padTargets = [
    { x: -12.4, z: -12.0 }, // M1 Front-Left
    { x: 12.4, z: -12.0 },  // M2 Front-Right
    { x: -12.4, z: 10.8 },  // M3 Rear-Left
    { x: 12.4, z: 10.8 },   // M4 Rear-Right
  ];

  const invSqrt2 = Math.SQRT1_2;

  MOTOR_LAYOUT.forEach((m, idx) => {
    const pad = padTargets[idx];
    const ux = Math.sign(m.x) * invSqrt2; // Unit vector along 45° arm outward
    const uz = Math.sign(m.z) * invSqrt2;
    const px = -uz; // Unit vector perpendicular to arm in XZ plane
    const pz = ux;

    const colors = [m.wireA, m.wireB];
    colors.forEach((col, wireIdx) => {
      const side = wireIdx === 0 ? 0.28 : -0.28; // Fits snugly side-by-side inside 1.26mm CAD wire trench!

      const pts: [number, number, number][] = [
        // Exit motor bottom solder tabs (y = 4.2, r = 54.4)
        [ux * 54.4 + px * (side * 2.2), 4.2, uz * 54.4 + pz * (side * 2.2)],
        // Loop cleanly under inboard pod base (r = 50.6, y = 6.2)
        [ux * 50.6 + px * (side * 1.4), 6.2, uz * 50.6 + pz * (side * 1.4)],
        // Rise through CAD inboard pod wire notch at r = 50.0 into arm wire trench (y = 12.88)
        [ux * 49.8 + px * side, 12.88, uz * 49.8 + pz * side],
        // Run straight & flush inside the recessed arm top wire trench between twin T-ribs!
        [ux * 36.0 - px * side, 12.92, uz * 36.0 - pz * side],
        [ux * 22.0 + px * side, 12.92, uz * 22.0 + pz * side],
        // Rise out of hub wire pass-through slot at r = 19.6 up to Perfboard M1..M4 corner pads
        [ux * 19.4 + px * (side * 1.6), 14.8, uz * 19.4 + pz * (side * 1.6)],
        [pad.x + px * (side * 2.0), 17.5, pad.z + pz * (side * 2.0)],
      ];

      const w = makeWire(pts, 0.34, col, col, 36);
      wiringGroup.add(w);
      highlightableMats.push({ mat: w.material, group: 'motor' });
    });
  });

  // 2. Cleanly Dressed I2C + 3.3V Micro-Harness from GY-521 header pins straight to XIAO ESP32-C3 pins (D4=SDA, D5=SCL, 3V3, GND)
  const i2cSpecs: { name: string; color: number; pts: [number, number, number][] }[] = [
    {
      name: 'VCC 3V3',
      color: 0xef4444,
      pts: [
        [-6.8, 28.6, 6.9],
        [-3.2, 28.8, 8.8],
        [7.62, 26.2, 5.2],
        [7.62, 23.25, 1.1],
      ],
    },
    {
      name: 'GND',
      color: 0x1e293b,
      pts: [
        [-4.6, 28.6, 6.9],
        [-1.0, 29.0, 9.2],
        [7.62, 26.4, 2.8],
        [7.62, 23.25, -1.46],
      ],
    },
    {
      name: 'SCL (D5/GPIO7)',
      color: 0x22c55e,
      pts: [
        [-2.4, 28.6, 6.9],
        [-5.2, 28.4, 9.0],
        [-7.62, 26.2, 9.2],
        [-7.62, 23.25, 8.7],
      ],
    },
    {
      name: 'SDA (D4/GPIO6)',
      color: 0xeab308,
      pts: [
        [-0.2, 28.6, 6.9],
        [-3.8, 28.0, 8.2],
        [-7.62, 25.8, 6.8],
        [-7.62, 23.25, 6.16],
      ],
    },
  ];

  for (const wSpec of i2cSpecs) {
    const wire = makeWire(wSpec.pts, 0.32, wSpec.color, wSpec.color, 24);
    wiringGroup.add(wire);
    highlightableMats.push({ mat: wire.material, group: 'i2c' });
  }

  // 3. 30AWG Navigation LED Micro-Lead from XIAO D7 (GPIO 20) up rear-right canopy pillar
  const navWire = makeWire(
    [
      [7.62, 23.25, 11.24],
      [10.2, 25.4, 10.6],
      [9.4, 30.8, 7.6],
      [0.4, 31.4, 8.2],
    ],
    0.24,
    0x38bdf8,
    0x38bdf8,
    22
  );
  wiringGroup.add(navWire);
  highlightableMats.push({ mat: navWire.material, group: 'led' });

  // 3b. VBAT Sense Lead (Purple) from 100kΩ/100kΩ voltage divider to XIAO D0 (GPIO 2)
  const vbatSenseWire = makeWire(
    [
      [-2.5, 18.6, -6.6],
      [-5.6, 19.6, -5.8],
      [-7.62, 22.8, -4.0],
    ],
    0.26,
    0xa855f7,
    0xa855f7,
    18
  );
  wiringGroup.add(vbatSenseWire);
  highlightableMats.push({ mat: vbatSenseWire.material, group: 'vbat' });

  // 4. Main 22AWG Silicone Battery Power Leads (Red +3.7V, Black GND) curving from LiPo rear to PH2.0 plug
  const batLeads = [
    { x: -1.6, plugX: -1.1, color: 0xdc2626 },
    { x: 1.6, plugX: 1.1, color: 0x18181b },
  ];
  for (const bl of batLeads) {
    const pts: [number, number, number][] = [
      [bl.x, 7.2, 18.2],
      [bl.x * 1.4, 7.4, 22.8],
      [bl.x * 1.35, 13.4, 24.4],
      [bl.plugX, 18.8, 22.2],
      [bl.plugX, 19.3, 19.5],
    ];
    const wire = makeWire(pts, 0.65, bl.color, bl.color === 0x18181b ? 0x64748b : bl.color, 28);
    wiringGroup.add(wire);
    highlightableMats.push({ mat: wire.material, group: 'power' });
  }

  return { wiringGroup, highlightableMats };
}
