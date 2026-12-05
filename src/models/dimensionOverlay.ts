import * as THREE from 'three';
import { computeDerivedCadLayout, type DerivedCadLayout } from '../cad/manifoldParts';
import { createLabelSprite } from '../textures/proceduralTextures';

type Vec3Tuple = [number, number, number];

function createDimLine(p1: Vec3Tuple, p2: Vec3Tuple, color = 0x38bdf8): THREE.Line {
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
 * synced live to the active parametric `DerivedCadLayout`!
 */
export function buildDimensionOverlay(layout: DerivedCadLayout = computeDerivedCadLayout()): THREE.Group {
  const group = new THREE.Group();
  group.name = 'CADDimensionOverlay';
  group.visible = false;

  const a = layout.armHalfSpanMm;
  const hTotal = layout.overallHeightMm;
  const propY = layout.propHubZ;
  const podMidY = (layout.motorPodBottomZ + layout.motorPodTopZ) / 2;

  // 1. Diagonal Wheelbase Dimension (M1 Front-Left <-> M4 Rear-Right)
  const wbY = hTotal + 10.5;
  group.add(createDimLine([-a, wbY, -a], [a, wbY, a], 0x38bdf8));
  group.add(createDimLine([-a, propY + 2.0, -a], [-a, wbY + 1.5, -a], 0x38bdf8));
  group.add(createDimLine([a, propY + 2.0, a], [a, wbY + 1.5, a], 0x38bdf8));
  const wbLabel = createLabelSprite(`${layout.wheelbaseMm.toFixed(1)} mm`, 'Wheelbase (M1↔M4)', '#38bdf8');
  wbLabel.position.set(0, wbY + 5.0, 0);
  wbLabel.scale.set(22, 5.5, 1);
  group.add(wbLabel);

  // 2. Propeller Diameter on Front-Right motor (M2)
  const propR = layout.propDiameterMm / 2;
  const propOutZ = -a - Math.max(28.0, propR + 4.5);
  group.add(createDimLine([a - propR, propY + 5.3, propOutZ], [a + propR, propY + 5.3, propOutZ], 0xf97316));
  group.add(createDimLine([a - propR, propY, -a], [a - propR, propY + 6.0, propOutZ - 0.5], 0xf97316));
  group.add(createDimLine([a + propR, propY, -a], [a + propR, propY + 6.0, propOutZ - 0.5], 0xf97316));
  const propLabel = createLabelSprite(
    `Ø ${layout.propDiameterMm.toFixed(1)} mm`,
    `Tip Gap ${layout.propTipGapMm.toFixed(1)}mm`,
    '#f97316'
  );
  propLabel.position.set(a, propY + 10.8, propOutZ - 1.5);
  propLabel.scale.set(22, 5.5, 1);
  group.add(propLabel);

  // 3. Total Height (landing footpad to flat Canopy roof)
  group.add(createDimLine([a + 24, 0, 14], [a + 24, hTotal, 14], 0x22c55e));
  group.add(createDimLine([a + 21, 0, 14], [a + 27, 0, 14], 0x22c55e));
  group.add(createDimLine([a + 21, hTotal, 14], [a + 27, hTotal, 14], 0x22c55e));
  const hLabel = createLabelSprite(`${hTotal.toFixed(1)} mm`, 'Total Height (Canopy)', '#22c55e');
  hLabel.position.set(a + 22, hTotal * 0.52, 24);
  hLabel.scale.set(19, 4.75, 1);
  group.add(hLabel);

  // 4. Motor Mount callout on Rear-Left pod
  group.add(createDimLine([-a, podMidY, a], [-a - 22, podMidY, a + 16], 0xa78bfa));
  const isBl = layout.params.motorMountType === 'brushless';
  const boreLabel = createLabelSprite(
    isBl ? `BCD ${layout.params.brushlessBcdMm.toFixed(1)} mm` : `Ø ${layout.params.motorBoreDiaMm.toFixed(2)} mm`,
    isBl ? '4×M2 Brushless Pad' : 'Coreless Split-Clamp',
    '#a78bfa'
  );
  boreLabel.position.set(-a - 24, podMidY + 3.0, a + 20);
  boreLabel.scale.set(22, 5.5, 1);
  group.add(boreLabel);

  // 5. Front Direction Marker (-Z) cleanly forward of frame nose
  const frontLabel = createLabelSprite('▲ FRONT', 'ทิศด้านหน้า (-Z)', '#f97316');
  frontLabel.position.set(0, layout.framePlateTopZ + 1.5, -Math.max(48.0, a + 17.0));
  frontLabel.scale.set(19, 4.75, 1);
  group.add(frontLabel);

  return group;
}
