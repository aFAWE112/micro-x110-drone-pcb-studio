import * as THREE from 'three';
import { DRONE_SPECS } from '../data/partsData.js';
import { createLabelSprite } from '../textures/proceduralTextures.js';

function createDimLine(p1, p2, color = 0x38bdf8) {
  const geo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(...p1),
    new THREE.Vector3(...p2),
  ]);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
  });
  return new THREE.Line(geo, mat);
}

/**
 * Builds crisp CAD Engineering Dimension Lines & Technical Callout Badges
 */
export function buildDimensionOverlay() {
  const group = new THREE.Group();
  group.name = 'CADDimensionOverlay';
  group.visible = false;

  const a = DRONE_SPECS.armHalfSpan; // 38.89mm

  // 1. Diagonal 110mm Wheelbase Dimension (M1 Front-Left <-> M4 Rear-Right)
  group.add(createDimLine([-a, 46.5, -a], [a, 46.5, a], 0x38bdf8));
  group.add(createDimLine([-a, 32.0, -a], [-a, 48.0, -a], 0x38bdf8));
  group.add(createDimLine([a, 32.0, a], [a, 48.0, a], 0x38bdf8));
  const wbLabel = createLabelSprite('110.0 mm', 'Wheelbase (M1↔M4)', '#38bdf8');
  wbLabel.position.set(0, 51.5, 0);
  wbLabel.scale.set(22, 5.5, 1);
  group.add(wbLabel);

  // 2. 55mm Propeller Diameter on Front-Right motor (M2)
  group.add(createDimLine([a - 27.5, 35.5, -a - 32.0], [a + 27.5, 35.5, -a - 32.0], 0xf97316));
  group.add(createDimLine([a - 27.5, 30.2, -a], [a - 27.5, 36.2, -a - 32.5], 0xf97316));
  group.add(createDimLine([a + 27.5, 30.2, -a], [a + 27.5, 36.2, -a - 32.5], 0xf97316));
  const propLabel = createLabelSprite('Ø 55.0 mm', '55mm High-Thrust Prop', '#f97316');
  propLabel.position.set(a, 41.0, -a - 33.5);
  propLabel.scale.set(22, 5.5, 1);
  group.add(propLabel);

  // 3. Total Height (32.8mm from landing footpad to top of prop dome) — compactly placed inside viewport margins
  group.add(createDimLine([a + 24, 0, 14], [a + 24, 32.8, 14], 0x22c55e));
  group.add(createDimLine([a + 21, 0, 14], [a + 27, 0, 14], 0x22c55e));
  group.add(createDimLine([a + 21, 32.8, 14], [a + 27, 32.8, 14], 0x22c55e));
  const hLabel = createLabelSprite('32.8 mm', 'Total Height', '#22c55e');
  hLabel.position.set(a + 22, 16.5, 24);
  hLabel.scale.set(17.5, 4.4, 1);
  group.add(hLabel);

  // 4. Motor Bore Ø 8.55mm callout on Rear-Left pod
  group.add(createDimLine([-a, 15.0, a], [-a - 22, 15.0, a + 16], 0xa78bfa));
  const boreLabel = createLabelSprite('Ø 8.55 mm', '8520 Split-Clamp Pod', '#a78bfa');
  boreLabel.position.set(-a - 24, 18.0, a + 20);
  boreLabel.scale.set(21, 5.25, 1);
  group.add(boreLabel);

  // 5. Front Direction Marker (-Z) cleanly forward of frame nose
  const frontLabel = createLabelSprite('▲ FRONT', 'ทิศด้านหน้า (-Z)', '#f97316');
  frontLabel.position.set(0, 14.5, -56.0);
  frontLabel.scale.set(19, 4.75, 1);
  group.add(frontLabel);

  return group;
}
