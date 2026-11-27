import * as THREE from 'three';
import { MOTOR_LAYOUT } from './motorsAndProps.js';

/**
 * Helper to create a smooth silicone wire tube along 3D control points
 */
function makeWire(points, radius, colorHex, emissiveHex = 0x000000) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, 28, radius, 8, false);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.0,
    roughness: 0.48,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.userData.partId = 'wiring';
  return mesh;
}

/**
 * Builds all realistic 3D silicone wiring:
 * - 4x twisted motor wire pairs routed neatly under each arm into Perfboard M1..M4 pads
 * - 4x color-coded I2C wires from ESP32 to MPU6050
 * - 2x 22AWG battery power leads from LiPo Kapton end up to rear PH2.0 plug
 */
export function buildWiringHarness() {
  const wiringGroup = new THREE.Group();
  wiringGroup.name = 'SiliconeWiringHarness';
  wiringGroup.userData.partId = 'wiring';

  const highlightableMats = [];

  // 1. Motor Wire Pairs (M1..M4): Red/Blue for CW, White/Black for CCW
  const padTargets = [
    { x: -12.8, z: -12.2 }, // M1 Front-Left
    { x: 12.8, z: -12.2 },  // M2 Front-Right
    { x: -12.8, z: 11.2 },  // M3 Rear-Left
    { x: 12.8, z: 11.2 },   // M4 Rear-Right
  ];

  MOTOR_LAYOUT.forEach((m, idx) => {
    const pad = padTargets[idx];
    const dirX = Math.sign(m.x);
    const dirZ = Math.sign(m.z);

    // Build two gently helically-offset twisted silicone wires from motor endbell -> under arm -> Perfboard
    const colors = [m.wireA, m.wireB];
    colors.forEach((col, wireIdx) => {
      const sideSign = wireIdx === 0 ? 1 : -1;
      // Perpendicular vector in XZ plane to create clean parallel/twisted routing
      const perpX = -dirZ * 0.45 * sideSign;
      const perpZ = dirX * 0.45 * sideSign;

      const pts = [
        [m.x - dirX * 0.5 + perpX * 1.1, 4.4, m.z - dirZ * 0.5 + perpZ * 1.1],
        [m.x - dirX * 5.2 + perpX * 2.2, 5.4, m.z - dirZ * 5.2 + perpZ * 2.2],
        [m.x - dirX * 8.4 - perpX * 0.8, 10.2, m.z - dirZ * 8.4 - perpZ * 0.8],
        [m.x * 0.62 + perpX * 0.9, 10.6, m.z * 0.62 + perpZ * 0.9], // Through under-arm C-clip!
        [m.x * 0.42 - perpX * 0.8, 11.2, m.z * 0.42 - perpZ * 0.8],
        [pad.x + dirX * 3.0 + perpX * 1.2, 13.8, pad.z + dirZ * 2.5 + perpZ * 1.2],
        [pad.x + perpX * 1.5, 16.5, pad.z + perpZ * 1.5],
      ];

      const w = makeWire(pts, 0.44, col, col);
      wiringGroup.add(w);
      highlightableMats.push({ mat: w.material, group: 'motor' });
    });
  });

  // 2. Cleanly Dressed I2C + 3.3V Micro-Harness from GY-521 header pins straight to ESP32 gold header pins
  const i2cSpecs = [
    {
      name: 'VCC 3V3',
      color: 0xef4444,
      pts: [
        [-6.8, 28.1, 4.4],
        [-7.6, 28.3, 6.2],
        [-10.2, 26.8, 6.2],
        [-10.2, 23.85, 3.8],
      ],
    },
    {
      name: 'GND',
      color: 0x1e293b,
      pts: [
        [-4.6, 28.1, 4.4],
        [-5.6, 28.5, 7.0],
        [-10.2, 26.8, 7.2],
        [-10.2, 23.85, 6.3],
      ],
    },
    {
      name: 'SCL',
      color: 0x22c55e,
      pts: [
        [-2.4, 28.1, 4.4],
        [-4.2, 28.6, 5.8],
        [-10.2, 27.0, 2.2],
        [-10.2, 23.85, -1.2],
      ],
    },
    {
      name: 'SDA',
      color: 0xeab308,
      pts: [
        [-0.2, 28.1, 4.4],
        [4.5, 28.4, 5.6],
        [10.2, 26.6, 2.2],
        [10.2, 23.85, -1.2],
      ],
    },
  ];

  for (const wSpec of i2cSpecs) {
    const wire = makeWire(wSpec.pts, 0.34, wSpec.color, wSpec.color);
    wiringGroup.add(wire);
    highlightableMats.push({ mat: wire.material, group: 'i2c' });
  }

  // 3. Main 22AWG Silicone Battery Power Leads (Red +3.7V, Black GND) curving from LiPo rear to PH2.0 plug
  const batLeads = [
    { x: -1.6, plugX: -1.1, color: 0xdc2626 },
    { x: 1.6, plugX: 1.1, color: 0x18181b },
  ];
  for (const bl of batLeads) {
    const pts = [
      [bl.x, 7.2, 18.2],
      [bl.x * 1.4, 7.4, 22.8],
      [bl.x * 1.35, 13.4, 24.4],
      [bl.plugX, 18.8, 22.2],
      [bl.plugX, 19.3, 19.5],
    ];
    const wire = makeWire(pts, 0.65, bl.color, bl.color === 0x18181b ? 0x64748b : bl.color);
    wiringGroup.add(wire);
    highlightableMats.push({ mat: wire.material, group: 'power' });
  }

  return { wiringGroup, highlightableMats };
}
