import * as THREE from 'three';
import { CAD_LAYOUT } from '../cad/manifoldParts';
import {
  createESP32Texture,
  createVL53L0XTexture,
  createMPU6050Texture,
  createPerfboardTexture,
  createBrushlessEscTexture,
  createLiPoLabelTexture,
  createFoamTexture,
} from '../textures/proceduralTextures';
import { BRUSHLESS_PHASE_COLORS } from './motorsAndProps';

/**
 * Exact 3-phase U / V / W solder pad centers on the 4-in-1 Brushless ESC PCB (M1..M4).
 * Ordered along each arm's perpendicular (px, pz) = (-uz, +ux) so 3-phase leads never cross!
 */
export const ESC_PHASE_PAD_CENTERS: readonly { cx: number; cz: number }[] = [
  { cx: -11.4, cz: -12.0 }, // M1 Front-Left (D4 / S1)
  { cx: 11.4, cz: -12.0 },  // M2 Front-Right (D2 / S2)
  { cx: -11.4, cz: 11.4 },  // M3 Rear-Left (D3 / S3)
  { cx: 11.4, cz: 11.4 },   // M4 Rear-Right (D10 / S4)
] as const;

export const ESC_PHASE_PAD_PITCH_MM = 1.85;

/**
 * Helper to tag all child meshes with partId for raycasting inspection
 */
function tagPart(group: THREE.Group, partId: string): THREE.Group {
  group.userData.partId = partId;
  group.traverse((c) => {
    if (c instanceof THREE.Mesh) {
      c.userData.partId = partId;
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return group;
}

/**
 * 1. Custom 4-Channel MOSFET Driver & Power Perfboard Shield (32mm × 34mm)
 * Sits on MainFrame standoffs: y = CAD_LAYOUT.perfboardBottomZ (18.00) .. perfboardTopZ (19.60)
 */
export function buildPerfboardDriver(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'PerfboardMOSFETShield';

  const botY = CAD_LAYOUT.perfboardBottomZ; // 18.00mm
  const topY = CAD_LAYOUT.perfboardTopZ;    // 19.60mm
  const midY = (botY + topY) / 2;           // 18.80mm

  const perfTex = createPerfboardTexture();
  const pcbSideMat = new THREE.MeshStandardMaterial({ color: 0x104528, roughness: 0.65 });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: perfTex, roughness: 0.42, metalness: 0.14 });
  const pcbMats = [pcbSideMat, pcbSideMat, pcbTopMat, pcbTopMat, pcbSideMat, pcbSideMat];

  // FR-4 Perfboard substrate (32mm X × 1.6mm Y × 34mm Z)
  const board = new THREE.Mesh(new THREE.BoxGeometry(32.0, topY - botY, 34.0), pcbMats);
  board.position.set(0, midY, 0);
  group.add(board);

  // Materials for electronic components
  const epoxyMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.32, metalness: 0.08 });
  const silverLeadMat = new THREE.MeshStandardMaterial({ color: 0xdce4ee, metalness: 0.92, roughness: 0.18 });
  const solderMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.22 });
  const diodeBandMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.3 });
  const resistorBodyMat = new THREE.MeshStandardMaterial({ color: 0xd6b588, roughness: 0.55 });
  const plasticWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });

  // Brushed-Only MOSFET Driver Components (hidden automatically in Brushless 1103 mode!)
  const brushedOnlyGroup = new THREE.Group();
  brushedOnlyGroup.name = 'BrushedMosfetChannels';
  group.add(brushedOnlyGroup);
  group.userData.brushedOnlyGroup = brushedOnlyGroup;

  // 4× MOSFET Driver Channels positioned cleanly within X ≤ ±12.5mm zero-collision envelope!
  const channels = [
    { x: -9.8, z: -10.8 }, // M1 Front-Left (D4)
    { x: 9.8, z: -10.8 },  // M2 Front-Right (D2)
    { x: -9.8, z: 9.8 },   // M3 Rear-Left (D3)
    { x: 9.8, z: 9.8 },    // M4 Rear-Right (D10)
  ];

  const mosfetGeo = new THREE.BoxGeometry(2.9, 1.0, 1.5);
  const legGeo = new THREE.BoxGeometry(0.45, 0.35, 0.75);
  const diodeBodyGeo = new THREE.CylinderGeometry(1.05, 1.05, 4.0, 14);
  const diodeBandGeo = new THREE.CylinderGeometry(1.08, 1.08, 0.8, 14);
  const resBodyGeo = new THREE.CylinderGeometry(0.8, 0.8, 4.2, 12);
  const solderConeGeo = new THREE.ConeGeometry(0.65, 0.55, 10);

  for (const ch of channels) {
    const chGroup = new THREE.Group();
    chGroup.position.set(ch.x, topY, ch.z);

    // SOT-23 SMD MOSFET (SI2302 / AO3400)
    const mos = new THREE.Mesh(mosfetGeo, epoxyMat);
    mos.position.set(0, 0.55, 0);
    chGroup.add(mos);

    // 3 gull-wing silver leads (1:Gate, 2:Source, 3:Drain)
    const leadOffsets: [number, number, number][] = [
      [-0.95, 0.2, 0.95],
      [0.95, 0.2, 0.95],
      [0, 0.2, -0.95],
    ];
    for (const [lx, ly, lz] of leadOffsets) {
      const leg = new THREE.Mesh(legGeo, silverLeadMat);
      leg.position.set(lx, ly, lz);
      chGroup.add(leg);
    }

    // 1N5819 Flyback Schottky Diode (compact horizontal, spans X = ±2.5mm -> max |X| = 12.3mm <= 12.5mm)
    const dz = 2.4 * (ch.z < 0 ? 1 : -1);
    const diode = new THREE.Mesh(diodeBodyGeo, epoxyMat);
    diode.rotation.z = Math.PI / 2;
    diode.position.set(0, 1.15, dz);
    chGroup.add(diode);

    const band = new THREE.Mesh(diodeBandGeo, diodeBandMat);
    band.rotation.z = Math.PI / 2;
    band.position.set(1.2, 1.15, dz);
    chGroup.add(band);

    for (const side of [-1, 1]) {
      const wireCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 1.9, 1.15, dz),
        new THREE.Vector3(side * 2.45, 1.1, dz),
        new THREE.Vector3(side * 2.5, 0.0, dz),
      ]);
      chGroup.add(new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 6, 0.24, 6, false), silverLeadMat));
    }

    // 10kΩ Pull-Down Resistor (Brown-Black-Orange-Gold)
    const rz = -2.2 * (ch.z < 0 ? 1 : -1);
    const res = new THREE.Mesh(resBodyGeo, resistorBodyMat);
    res.rotation.z = Math.PI / 2;
    res.position.set(0, 0.9, rz);
    chGroup.add(res);

    const bandColors = [0x78350f, 0x111827, 0xf97316, 0xd4af37];
    const bandXs = [-1.25, -0.45, 0.35, 1.25];
    for (let b = 0; b < 4; b++) {
      const rb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.83, 0.83, 0.34, 12),
        new THREE.MeshStandardMaterial({ color: bandColors[b], roughness: 0.4 })
      );
      rb.rotation.z = Math.PI / 2;
      rb.position.set(bandXs[b], 0.9, rz);
      chGroup.add(rb);
    }
    for (const side of [-1, 1]) {
      const rWire = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 2.0, 0.9, rz),
        new THREE.Vector3(side * 2.45, 0.85, rz),
        new THREE.Vector3(side * 2.5, 0.0, rz),
      ]);
      chGroup.add(new THREE.Mesh(new THREE.TubeGeometry(rWire, 6, 0.2, 6, false), silverLeadMat));
    }

    // Shiny tin solder joints on underside of perfboard
    for (const [sx, sz] of [[-2.0, 0], [2.0, 0], [-2.0, 2.2], [2.0, 2.2]] as [number, number][]) {
      const joint = new THREE.Mesh(solderConeGeo, solderMat);
      joint.rotation.x = Math.PI;
      joint.position.set(sx, -1.85, sz);
      chGroup.add(joint);
    }

    brushedOnlyGroup.add(chGroup);
  }

  // White PH2.0 2-pin Battery Receptacle on rear edge (Brushed Mode)
  const phSocket = new THREE.Group();
  phSocket.position.set(0, topY + 1.7, 14.8);
  const phOuter = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.6, 4.4), plasticWhiteMat);
  phSocket.add(phOuter);
  const phCavity = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 2.4, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 })
  );
  phCavity.position.z = 1.2;
  phSocket.add(phCavity);
  for (const px of [-1.0, 1.0]) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 2.5, 8), silverLeadMat);
    pin.rotation.x = Math.PI / 2;
    pin.position.set(px, 0, 1.0);
    phSocket.add(pin);
  }
  brushedOnlyGroup.add(phSocket);

  // -------------------------------------------------------------------------
  // Brushless-Only 4-in-1 12A BLHeli_S / Bluejay ESC Sub-Assembly (12× U/V/W Pads + BT2.0/A30!)
  // Replaces SI2302 MOSFETs + 1N5819 Diodes + R 10kΩ + PH2.0 when 1103 Brushless is active!
  // -------------------------------------------------------------------------
  const brushlessEscGroup = new THREE.Group();
  brushlessEscGroup.name = 'Brushless4in1EscModule';
  brushlessEscGroup.visible = false;
  group.add(brushlessEscGroup);
  group.userData.brushlessEscGroup = brushlessEscGroup;

  const escTex = createBrushlessEscTexture();
  const escSideMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55 });
  const escTopMat = new THREE.MeshStandardMaterial({ map: escTex, roughness: 0.36, metalness: 0.18 });
  const escGoldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.94, roughness: 0.18 });
  const escMcuMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.12 });
  const escMlccMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.38, metalness: 0.2 });
  const bt20BlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4, metalness: 0.08 });

  // Matte-black ENIG 4-in-1 ESC carrier overlay (28.6 × 0.85 × 30.2mm seated cleanly above perfboard PDB)
  const escDeckY = topY + 0.48;
  const escTopY = escDeckY + 0.425;
  const escBoard = new THREE.Mesh(
    new THREE.BoxGeometry(28.6, 0.85, 30.2),
    [escSideMat, escSideMat, escTopMat, escSideMat, escSideMat, escSideMat]
  );
  escBoard.position.set(0, escDeckY, -0.3);
  brushlessEscGroup.add(escBoard);

  // 4 corner clusters × 3 gold U / V / W 3-phase solder pads (12 motor pads total!) + 12 QFN half-bridge FETs
  const padGeo = new THREE.BoxGeometry(1.32, 0.22, 2.15);
  const domeGeo = new THREE.SphereGeometry(0.46, 10, 8);
  const qfnGeo = new THREE.BoxGeometry(1.85, 0.55, 1.85);
  const mcuGeo = new THREE.BoxGeometry(2.6, 0.58, 2.6);
  const mlccGeo = new THREE.BoxGeometry(1.3, 0.65, 0.72);
  const phaseMarkerMats = BRUSHLESS_PHASE_COLORS.map(
    (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.38, metalness: 0.1 })
  );

  const invSqrt2 = Math.SQRT1_2;
  ESC_PHASE_PAD_CENTERS.forEach((corner) => {
    const ux = Math.sign(corner.cx) * invSqrt2;
    const uz = Math.sign(corner.cz) * invSqrt2;
    const px = -uz;
    const pz = ux;
    const padYaw = Math.atan2(ux, uz);

    for (let pIdx = 0; pIdx < 3; pIdx++) {
      const offset = (pIdx - 1) * ESC_PHASE_PAD_PITCH_MM;
      const wx = corner.cx + px * offset;
      const wz = corner.cz + pz * offset;

      // Gold ENIG U/V/W solder pad
      const pad = new THREE.Mesh(padGeo, escGoldMat);
      pad.position.set(wx, escTopY + 0.08, wz);
      pad.rotation.y = padYaw;
      brushlessEscGroup.add(pad);

      // Shiny tin solder fillet dome + tiny colored phase ring dot
      const fillet = new THREE.Mesh(domeGeo, solderMat);
      fillet.scale.set(1.0, 0.55, 1.0);
      fillet.position.set(wx, escTopY + 0.22, wz);
      brushlessEscGroup.add(fillet);

      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.55), phaseMarkerMats[pIdx]);
      dot.position.set(wx - ux * 1.15, escTopY + 0.08, wz - uz * 1.15);
      dot.rotation.y = padYaw;
      brushlessEscGroup.add(dot);

      // Dedicated QFN-3×3 3-phase half-bridge MOSFET inward of each U/V/W pad (3 × 4 = 12 FETs!)
      const fet = new THREE.Mesh(qfnGeo, epoxyMat);
      fet.position.set(wx - ux * 2.55, escTopY + 0.26, wz - uz * 2.55);
      fet.rotation.y = padYaw;
      brushlessEscGroup.add(fet);
    }

    // Dedicated EF8 / BB21 ESC MCU IC beside each corner's 3-phase inverter
    const mcu = new THREE.Mesh(mcuGeo, escMcuMat);
    mcu.position.set(corner.cx - Math.sign(corner.cx) * 2.8, escTopY + 0.28, corner.cz - Math.sign(corner.cz) * 4.4);
    brushlessEscGroup.add(mcu);

    // High-frequency SMD MLCC power filter capacitor
    const mlcc = new THREE.Mesh(mlccGeo, escMlccMat);
    mlcc.position.set(corner.cx - Math.sign(corner.cx) * 0.5, escTopY + 0.32, corner.cz - Math.sign(corner.cz) * 4.6);
    brushlessEscGroup.add(mlcc);
  });

  // 4× Gold DShot/PWM Signal Pads (S1..S4) along center edge facing XIAO headers
  const sigPadXs = [-3.0, -1.0, 1.0, 3.0];
  for (const sx of sigPadXs) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 1.5), escGoldMat);
    sp.position.set(sx, escTopY + 0.1, 10.6);
    brushlessEscGroup.add(sp);
  }

  // Royal-Blue High-Current BT2.0 / A30 1S Battery Receptacle (replaces low-current PH2.0!)
  const btSocket = new THREE.Group();
  btSocket.position.set(0, topY + 1.85, 14.9);
  const btOuter = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.1, 4.8), bt20BlueMat);
  btSocket.add(btOuter);
  const btCavity = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 2.7, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 })
  );
  btCavity.position.z = 1.3;
  btSocket.add(btCavity);
  // Chunky 1.0mm gold banana-bullet contacts (15A+ continuous!)
  for (const px of [-1.4, 1.4]) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 2.7, 12), escGoldMat);
    pin.rotation.x = Math.PI / 2;
    pin.position.set(px, 0, 1.1);
    btSocket.add(pin);
  }
  brushlessEscGroup.add(btSocket);

  // 470µF 10V Low-ESR Electrolytic Bulk Capacitor (Anti-Voltage-Sag Filter, shared front center)
  const capGroup = new THREE.Group();
  capGroup.position.set(0, topY + 2.5, -12.6);
  const capCanMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.28, metalness: 0.2 });
  const capCan = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.65, 8.2, 24), capCanMat);
  capCan.rotation.z = Math.PI / 2;
  capGroup.add(capCan);

  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(2.68, 2.68, 8.0, 24, 1, true, 0.2, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.3, metalness: 0.5 })
  );
  stripe.rotation.z = Math.PI / 2;
  capGroup.add(stripe);

  const capEnd = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 0.25, 20), silverLeadMat);
  capEnd.rotation.z = Math.PI / 2;
  capEnd.position.x = 4.15;
  capGroup.add(capEnd);

  for (const lz of [-0.9, 0.9]) {
    const capLead = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.1, 0, lz),
      new THREE.Vector3(-5.0, -0.4, lz),
      new THREE.Vector3(-5.1, -2.5, lz),
    ]);
    capGroup.add(new THREE.Mesh(new THREE.TubeGeometry(capLead, 8, 0.26, 6, false), silverLeadMat));
  }
  group.add(capGroup);

  // Dual 7-Pin Female Header Strips for Seeed Studio XIAO ESP32-C3 (y = 19.60 .. 24.00mm)
  const headerBlackMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.65 });
  const headerH = CAD_LAYOUT.xiaoPcbBottomZ - topY; // 4.40mm
  for (const hx of [-7.62, 7.62]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.4, headerH, 17.8), headerBlackMat);
    strip.position.set(hx, topY + headerH / 2, 3.6);
    group.add(strip);

    for (let i = 0; i < 7; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.45, headerH + 0.8, 0.45), silverLeadMat);
      p.position.set(hx, topY + headerH / 2 + 0.2, -4.0 + i * 2.54);
      group.add(p);
    }
  }

  // Real-Time Battery Voltage Divider Network (2× 100kΩ Precision Resistors: Brown-Black-Yellow-Gold -> XIAO D1/GPIO3)
  const vbatBandColors = [0x78350f, 0x111827, 0xfacc15, 0xd4af37];
  const vbatBandXs = [-1.25, -0.45, 0.35, 1.25];
  for (const rz of [-7.6, -5.6]) {
    const rDiv = new THREE.Mesh(resBodyGeo, resistorBodyMat);
    rDiv.rotation.z = Math.PI / 2;
    rDiv.position.set(-2.5, topY + 0.95, rz);
    group.add(rDiv);
    for (let b = 0; b < 4; b++) {
      const rb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.83, 0.83, 0.34, 12),
        new THREE.MeshStandardMaterial({ color: vbatBandColors[b], roughness: 0.4 })
      );
      rb.rotation.z = Math.PI / 2;
      rb.position.set(-2.5 + vbatBandXs[b], topY + 0.95, rz);
      group.add(rb);
    }
  }
  // 0.1µF Ceramic ADC Noise Filter Capacitor beside voltage divider
  const adcCap = new THREE.Mesh(
    new THREE.SphereGeometry(1.05, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.4 })
  );
  adcCap.scale.set(1.0, 1.15, 0.45);
  adcCap.position.set(2.2, topY + 1.2, -6.6);
  group.add(adcCap);

  // Underside Tin-Plated Copper Power Busbars (+3.7V & GND rails) visible from below / exploded view
  const copperBusMat = new THREE.MeshStandardMaterial({ color: 0xd99b52, metalness: 0.88, roughness: 0.24 });
  for (const bx of [-6.5, 6.5]) {
    const bus = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 26.0), copperBusMat);
    bus.position.set(bx, botY - 0.08, 0);
    group.add(bus);
  }

  // Dual 4-Pin Hardware Expansion Ports on Perfboard Sides (seated inside zero-collision Canopy side arches!)
  // Left (x = -13.1): I2C-EXP (3V3 / GND / SDA-D0 / SCL-D5)
  // Right (x = +13.1): UART/AUX-EXP (+3.7V / GND / TX-D6 / RX-D7)
  for (const [ex, accentCol] of [[-13.1, 0x38bdf8], [13.1, 0x10b981]] as const) {
    const expShell = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.5, 8.6), plasticWhiteMat);
    expShell.position.set(ex, topY + 1.3, 0.0);
    group.add(expShell);
    const expStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 2.55, 8.65),
      new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.4 })
    );
    expStrip.position.set(ex + Math.sign(ex) * 1.28, topY + 1.3, 0.0);
    group.add(expStrip);
    for (let k = 0; k < 4; k++) {
      const ep = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.8, 8), silverLeadMat);
      ep.rotation.z = Math.PI / 2;
      ep.position.set(ex + Math.sign(ex) * 0.9, topY + 1.3, -3.0 + k * 2.0);
      group.add(ep);
    }
  }

  return tagPart(group, 'perfboard');
}

/**
 * 2. Seeed Studio XIAO ESP32-C3 Flight Controller (17.5mm W × 21.0mm L × 1.2mm H)
 * Mounted rotated 180° with USB-C facing Rear (+Z): y = 24.00 .. 25.20mm
 * (Note: U.FL roof patch antenna & coax pigtail are parented in canopyGroup so Exploded View & Canopy toggle stay clean!)
 */
export function buildESP32Board(): { esp32Group: THREE.Group; wifiLedMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  group.name = 'XiaoESP32C3_FC';

  const botY = CAD_LAYOUT.xiaoPcbBottomZ; // 24.00mm
  const topY = CAD_LAYOUT.xiaoPcbTopZ;    // 25.20mm
  const midY = (botY + topY) / 2;         // 24.60mm

  const xiaoTex = createESP32Texture();
  const pcbEdgeMat = new THREE.MeshStandardMaterial({ color: 0x12151c, roughness: 0.55 });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: xiaoTex, roughness: 0.36, metalness: 0.14 });
  const pcbMats = [pcbEdgeMat, pcbEdgeMat, pcbTopMat, pcbTopMat, pcbEdgeMat, pcbEdgeMat];

  // Matte-Black XIAO ESP32-C3 PCB (17.5mm W × 1.2mm H × 21.0mm L)
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(17.5, topY - botY, 21.0), pcbMats);
  pcb.position.set(0, midY, 3.6);
  group.add(pcb);

  const chipMat = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.3, metalness: 0.12 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xd8e0ea, metalness: 0.92, roughness: 0.2 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe5be4a, metalness: 0.9, roughness: 0.25 });

  // Brushed Nickel-Silver ESP32-C3 RF EMI Shield Can (10.6mm × 1.7mm × 10.6mm)
  const shieldCan = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.7, 10.6), metalMat);
  shieldCan.position.set(0, topY + 0.85, 1.8);
  group.add(shieldCan);

  // Rear USB-C Receptacle (center y = CAD_LAYOUT.xiaoUsbCCenterZ = 26.75mm, z = +12.6mm)
  const usbcGroup = new THREE.Group();
  usbcGroup.position.set(0, CAD_LAYOUT.xiaoUsbCCenterZ, 12.6);
  const usbcShell = new THREE.Mesh(new THREE.BoxGeometry(9.0, 3.1, 7.0), metalMat);
  usbcGroup.add(usbcShell);
  const usbcHole = new THREE.Mesh(
    new THREE.BoxGeometry(7.6, 2.0, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.9 })
  );
  usbcHole.position.z = 2.85;
  usbcGroup.add(usbcHole);
  const usbcTongue = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.52, 1.3), chipMat);
  usbcTongue.position.z = 2.9;
  usbcGroup.add(usbcTongue);
  group.add(usbcGroup);

  // Side-Flanking Micro Buttons (B = Boot, R = Reset)
  const btnCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  for (const bx of [-5.2, 5.2]) {
    const btnBase = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 1.9), metalMat);
    btnBase.position.set(bx, topY + 0.45, 9.8);
    group.add(btnBase);
    const btnPlunger = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.55, 10), btnCapMat);
    btnPlunger.position.set(bx, topY + 1.1, 9.8);
    group.add(btnPlunger);
  }

  // Charge Indicator Red LED + Pulsing Wi-Fi Cyan/Blue Status LED
  const chgLedMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xff2222,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });
  const chgLed = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 0.85), chgLedMat);
  chgLed.position.set(-4.8, topY + 0.3, 7.8);
  group.add(chgLed);

  const wifiLedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 2.8,
    roughness: 0.2,
  });
  const wifiLed = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 0.85), wifiLedMat);
  wifiLed.position.set(4.8, topY + 0.3, 7.8);
  group.add(wifiLed);

  // Gold Castellated Header Solder Domes (7 pins per side at x = ±7.62mm, z = -4.0 + i * 2.54)
  const domeGeo = new THREE.SphereGeometry(0.42, 8, 6);
  for (const hx of [-7.62, 7.62]) {
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Mesh(domeGeo, goldMat);
      s.position.set(hx, topY + 0.05, -4.0 + i * 2.54);
      group.add(s);
    }
  }

  // Miniature Gold Brass U.FL / IPEX Coax Connector at front-left of XIAO (-4.6, 25.75, -5.2)
  const uflSocket = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 1.15, 16), goldMat);
  uflSocket.position.set(-4.6, topY + 0.55, -5.2);
  group.add(uflSocket);

  tagPart(group, 'esp32');
  return { esp32Group: group, wifiLedMat };
}

/**
 * Optional Upgrade Module: Downward-Facing GY-VL53L0XV2 ToF Laser Altitude Sensor
 * Mounts on TOP of the Front Nose Prow at CAD_LAYOUT.vl53l0xMount.prowTopZ (15.90mm),
 * peering straight DOWN through the Ø 5.20mm CAD viewport at (0, 23.2)!
 */
export function buildVL53L0XModule(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'VL53L0X_ToF_Sensor';

  const prowY = CAD_LAYOUT.vl53l0xMount.prowTopZ; // 15.90mm
  const [vx, vy] = CAD_LAYOUT.vl53l0xMount.viewportCenter; // [0, 23.2]
  const vz = -vy; // -23.2mm

  const tofTex = createVL53L0XTexture();
  const purpleEdge = new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.5 });
  const purpleFace = new THREE.MeshStandardMaterial({ map: tofTex, roughness: 0.35, metalness: 0.15 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(12.2, 1.2, 10.2),
    [purpleEdge, purpleEdge, purpleFace, purpleFace, purpleEdge, purpleEdge]
  );
  pcb.position.set(vx, prowY + 0.65, vz);
  group.add(pcb);

  // Tiny M2 mounting screws at CAD_LAYOUT.vl53l0xMount.mountHoles ([±4.6, 23.2])
  const screwMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.2 });
  const m2Geo = new THREE.CylinderGeometry(1.2, 1.2, 0.7, 14);
  for (const [hx, hy] of CAD_LAYOUT.vl53l0xMount.mountHoles) {
    const bolt = new THREE.Mesh(m2Geo, screwMat);
    bolt.position.set(hx, prowY + 1.55, -hy);
    group.add(bolt);
  }

  // Optical VL53L0X laser emitter/receiver package seated downward into the Ø 5.20mm viewport
  const opticChip = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 1.0, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.35 })
  );
  opticChip.position.set(vx, prowY - 0.35, vz);
  group.add(opticChip);

  // Subtle translucent ToF Laser Measurement Cone pointing down through viewport to floor y = 0.0
  const beamH = prowY - 0.8;
  const beamGeo = new THREE.ConeGeometry(3.2, beamH, 20, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(vx, beamH / 2, vz);
  group.add(beam);

  return tagPart(group, 'vl53l0x');
}

/**
 * 3. MPU6050 (GY-521) 6-Axis IMU + 3M Charcoal Anti-Vibration Foam Pad
 * Positioned cleanly at CAD_LAYOUT.foamBottomZ (27.00) & mpuPcbBottomZ..mpuPcbTopZ (29.00..30.20mm)
 */
export function buildMPU6050Module(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'MPU6050Module';

  const foamBot = CAD_LAYOUT.foamBottomZ;   // 27.00mm
  const pcbBot = CAD_LAYOUT.mpuPcbBottomZ;  // 29.00mm
  const pcbTop = CAD_LAYOUT.mpuPcbTopZ;     // 30.20mm

  // 3M Anti-Vibration Double-Sided Foam Pad (16.8mm × 2.0mm × 12.6mm)
  const foamTex = createFoamTexture();
  const foamMat = new THREE.MeshStandardMaterial({
    map: foamTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const foamPad = new THREE.Mesh(new THREE.BoxGeometry(16.8, pcbBot - foamBot, 12.6), foamMat);
  foamPad.position.set(0, (foamBot + pcbBot) / 2, 1.0);
  group.add(foamPad);

  // GY-521 Cobalt Blue PCB (20.0mm × 1.2mm × 15.6mm)
  const mpuTex = createMPU6050Texture();
  const blueEdgeMat = new THREE.MeshStandardMaterial({ color: 0x0c3e82, roughness: 0.5 });
  const blueTopMat = new THREE.MeshStandardMaterial({ map: mpuTex, roughness: 0.34, metalness: 0.14 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(20.0, pcbTop - pcbBot, 15.6),
    [blueEdgeMat, blueEdgeMat, blueTopMat, blueTopMat, blueEdgeMat, blueEdgeMat]
  );
  pcb.position.set(0, (pcbBot + pcbTop) / 2, 1.0);
  group.add(pcb);

  const chipMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.28, metalness: 0.12 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.2 });

  // Central MPU-6050 QFN-24 MEMS Chip (4mm × 0.9mm × 4mm)
  const mems = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.9, 4.0), chipMat);
  mems.position.set(0, pcbTop + 0.45, 1.0);
  group.add(mems);

  // Small 3.3V LDO on left of chip
  const ldo = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 1.5), chipMat);
  ldo.position.set(-5.2, pcbTop + 0.4, 0.0);
  group.add(ldo);

  // Glowing Green IMU Power LED
  const greenLedMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const greenLed = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 0.9), greenLedMat);
  greenLed.position.set(-6.0, pcbTop + 0.3, 3.5);
  group.add(greenLed);

  // 4× Soldered Pin Pads / Right-Angle Header on rear edge for VCC, GND, SCL, SDA
  const pinXs = [-6.8, -4.6, -2.4, -0.2];
  for (const px of pinXs) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.8, 8), metalMat);
    pin.position.set(px, pcbTop + 0.4, 6.9);
    group.add(pin);
  }

  return tagPart(group, 'mpu6050');
}

/**
 * 4. 1S 3.7V 600mAh 30C High-Discharge LiPo Pouch Battery + Kapton Collar + Micro Strap
 * Mounted cleanly inside CAD_LAYOUT.lipoCavity (Z ∈ [2.65, 10.65], centered at Y_cad=0.0, Z_cad=6.75mm)
 */
export function buildLiPoBattery(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'LiPoBattery1S600mAh';

  const batY = CAD_LAYOUT.lipoCavity.recommendedCenterZ; // 6.75mm
  const batZ = -CAD_LAYOUT.lipoCavity.recommendedCenterY; // 0.0mm

  const labelTex = createLiPoLabelTexture();
  const foilMat = new THREE.MeshStandardMaterial({
    color: 0xd0d7e2,
    metalness: 0.82,
    roughness: 0.28,
  });
  const labelMat = new THREE.MeshStandardMaterial({
    map: labelTex,
    metalness: 0.35,
    roughness: 0.34,
  });

  // Main aluminum pouch cell (24.4mm W × 7.4mm H × 35.5mm L) -> Y ∈ [3.05, 10.45], Z ∈ [-17.75, +17.75]
  const pouchGeo = new THREE.BoxGeometry(24.4, 7.4, 35.5);
  const pouchMats = [foilMat, foilMat, labelMat, labelMat, foilMat, foilMat];
  const pouch = new THREE.Mesh(pouchGeo, pouchMats);
  pouch.position.set(0, batY, batZ);
  group.add(pouch);

  // Heat-sealed crimped foil edge flanges along left, right, and front (front @ z=-18.45 clears bumper -20.00!)
  const sideFlangeGeo = new THREE.BoxGeometry(0.8, 0.95, 35.8);
  for (const sx of [-12.35, 12.35]) {
    const fl = new THREE.Mesh(sideFlangeGeo, foilMat);
    fl.position.set(sx, batY, batZ);
    group.add(fl);
  }
  const frontFlange = new THREE.Mesh(new THREE.BoxGeometry(24.6, 0.95, 1.3), foilMat);
  frontFlange.position.set(0, batY, batZ - 18.2);
  group.add(frontFlange);

  // Translucent Amber Kapton Insulation Tape wrapped around the rear terminal end
  const kaptonMat = new THREE.MeshPhysicalMaterial({
    color: 0xd97706,
    roughness: 0.22,
    metalness: 0.08,
    transparent: true,
    opacity: 0.84,
    clearcoat: 0.7,
    side: THREE.DoubleSide,
  });
  const kaptonWrap = new THREE.Mesh(new THREE.BoxGeometry(24.9, 7.8, 5.0), kaptonMat);
  kaptonWrap.position.set(0, batY, batZ + 15.8);
  group.add(kaptonWrap);

  // Black Micro Velcro / Silicone Battery Strap threading cleanly through MainFrame ±16.0mm CAD Strap Slots!
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.88, metalness: 0.02 });
  const strapShape = new THREE.Shape();
  const sw = 16.45;
  const shTop = CAD_LAYOUT.framePlateTopZ + 0.65; // 16.55mm (passes cleanly between plate 15.90 and perfboard 18.00)
  const shBot = 2.40;
  strapShape.moveTo(-sw, shBot);
  strapShape.lineTo(sw, shBot);
  strapShape.lineTo(sw, shTop);
  strapShape.lineTo(-sw, shTop);
  strapShape.closePath();

  const strapHole = new THREE.Path();
  strapHole.moveTo(-15.55, 3.05);
  strapHole.lineTo(15.55, 3.05);
  strapHole.lineTo(15.55, CAD_LAYOUT.framePlateTopZ + 0.02);
  strapHole.lineTo(-15.55, CAD_LAYOUT.framePlateTopZ + 0.02);
  strapHole.closePath();
  strapShape.holes.push(strapHole);

  const strapGeo = new THREE.ExtrudeGeometry(strapShape, { depth: 6.4, bevelEnabled: false });
  strapGeo.translate(0, 0, -3.2);
  const strap = new THREE.Mesh(strapGeo, strapMat);
  group.add(strap);

  // Molded polymer cinch buckle on bottom of strap (bottom @ y = 1.90mm -> safe ground clearance!)
  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 1.0, 7.2),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.25 })
  );
  buckle.position.set(0, 2.4, 0);
  group.add(buckle);

  // Mated Battery Plug at rear of driver board (switches White PH2.0 <-> Royal-Blue BT2.0/A30!)
  const plugMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const plug = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.1, 4.2), plugMat);
  plug.position.set(0, CAD_LAYOUT.perfboardTopZ + 1.7, 18.2);
  group.add(plug);
  group.userData.plugMat = plugMat;
  group.userData.plugMesh = plug;

  return tagPart(group, 'battery');
}
