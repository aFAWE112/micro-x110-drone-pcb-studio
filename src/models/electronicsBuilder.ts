import * as THREE from 'three';
import {
  createESP32Texture,
  createUflAntennaTexture,
  createVL53L0XTexture,
  createMPU6050Texture,
  createPerfboardTexture,
  createLiPoLabelTexture,
  createFoamTexture,
} from '../textures/proceduralTextures';

/**
 * Helper to tag all child meshes with partId for raycasting inspection
 */
function tagPart(group, partId) {
  group.userData.partId = partId;
  group.traverse((c: any) => {
    if (c.isMesh) {
      c.userData.partId = partId;
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return group;
}

/**
 * 1. Custom 4-Channel MOSFET Driver & Power Perfboard Shield (32mm x 34mm)
 * Sits on frame standoffs: y = 16.0 to 17.6mm
 */
export function buildPerfboardDriver() {
  const group = new THREE.Group();
  group.name = 'PerfboardMOSFETShield';

  const perfTex = createPerfboardTexture();
  const pcbSideMat = new THREE.MeshStandardMaterial({ color: 0x104528, roughness: 0.65 });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: perfTex, roughness: 0.42, metalness: 0.14 });
  const pcbMats = [pcbSideMat, pcbSideMat, pcbTopMat, pcbTopMat, pcbSideMat, pcbSideMat];

  // FR-4 Perfboard substrate (32mm X x 1.6mm Y x 34mm Z)
  const board = new THREE.Mesh(new THREE.BoxGeometry(32.0, 1.6, 34.0), pcbMats);
  board.position.set(0, 16.8, 0);
  group.add(board);

  // Materials for electronic components
  const epoxyMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.32, metalness: 0.08 });
  const silverLeadMat = new THREE.MeshStandardMaterial({ color: 0xdce4ee, metalness: 0.92, roughness: 0.18 });
  const solderMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.22 });
  const diodeBandMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.3 });
  const resistorBodyMat = new THREE.MeshStandardMaterial({ color: 0xd6b588, roughness: 0.55 });
  const plasticWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });

  // 4x MOSFET Driver Channels positioned near the 4 corners (M1..M4)
  const channels = [
    { x: -11.5, z: -11.0, flip: 1 },  // M1 Front-Left
    { x: 11.5, z: -11.0, flip: -1 },  // M2 Front-Right
    { x: -11.5, z: 9.5, flip: 1 },    // M3 Rear-Left
    { x: 11.5, z: 9.5, flip: -1 },    // M4 Rear-Right
  ];

  const mosfetGeo = new THREE.BoxGeometry(2.9, 1.0, 1.5);
  const legGeo = new THREE.BoxGeometry(0.45, 0.35, 0.75);
  const diodeBodyGeo = new THREE.CylinderGeometry(1.15, 1.15, 4.4, 14);
  const diodeBandGeo = new THREE.CylinderGeometry(1.18, 1.18, 0.85, 14);
  const resBodyGeo = new THREE.CylinderGeometry(0.85, 0.85, 4.6, 12);
  const solderConeGeo = new THREE.ConeGeometry(0.68, 0.6, 10);

  for (const ch of channels) {
    const chGroup = new THREE.Group();
    chGroup.position.set(ch.x, 17.6, ch.z);

    // SOT-23 SMD MOSFET (SI2302 / AO3400)
    const mos = new THREE.Mesh(mosfetGeo, epoxyMat);
    mos.position.set(0, 0.55, 0);
    chGroup.add(mos);

    // 3 gull-wing silver leads (Gate, Source, Drain)
    const leadOffsets = [
      [-0.95, 0.2, 0.95],
      [0.95, 0.2, 0.95],
      [0, 0.2, -0.95],
    ];
    for (const [lx, ly, lz] of leadOffsets) {
      const leg = new THREE.Mesh(legGeo, silverLeadMat);
      leg.position.set(lx, ly, lz);
      chGroup.add(leg);
    }

    // 1N5819 Flyback Schottky Diode (axial horizontal)
    const diode = new THREE.Mesh(diodeBodyGeo, epoxyMat);
    diode.rotation.z = Math.PI / 2;
    diode.position.set(0, 1.25, 2.6 * (ch.z < 0 ? 1 : -1));
    chGroup.add(diode);

    const band = new THREE.Mesh(diodeBandGeo, diodeBandMat);
    band.rotation.z = Math.PI / 2;
    band.position.set(1.3, 1.25, 2.6 * (ch.z < 0 ? 1 : -1));
    chGroup.add(band);

    // Bent axial leads into perfboard holes
    for (const side of [-1, 1]) {
      const wireCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 2.1, 1.25, 2.6 * (ch.z < 0 ? 1 : -1)),
        new THREE.Vector3(side * 3.1, 1.2, 2.6 * (ch.z < 0 ? 1 : -1)),
        new THREE.Vector3(side * 3.2, 0.0, 2.6 * (ch.z < 0 ? 1 : -1)),
      ]);
      chGroup.add(new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 6, 0.26, 6, false), silverLeadMat));
    }

    // 10kΩ Pull-Down Resistor (Brown-Black-Orange-Gold bands!)
    const rz = -2.4 * (ch.z < 0 ? 1 : -1);
    const res = new THREE.Mesh(resBodyGeo, resistorBodyMat);
    res.rotation.z = Math.PI / 2;
    res.position.set(0, 0.95, rz);
    chGroup.add(res);

    const bandColors = [0x78350f, 0x111827, 0xf97316, 0xd4af37];
    const bandXs = [-1.4, -0.5, 0.4, 1.45];
    for (let b = 0; b < 4; b++) {
      const rb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.88, 0.88, 0.36, 12),
        new THREE.MeshStandardMaterial({ color: bandColors[b], roughness: 0.4 })
      );
      rb.rotation.z = Math.PI / 2;
      rb.position.set(bandXs[b], 0.95, rz);
      chGroup.add(rb);
    }
    for (const side of [-1, 1]) {
      const rWire = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 2.2, 0.95, rz),
        new THREE.Vector3(side * 3.0, 0.9, rz),
        new THREE.Vector3(side * 3.1, 0.0, rz),
      ]);
      chGroup.add(new THREE.Mesh(new THREE.TubeGeometry(rWire, 6, 0.22, 6, false), silverLeadMat));
    }

    // Shiny tin solder joints on underside of perfboard
    for (const [sx, sz] of [[-2.5, 0], [2.5, 0], [-2.5, 2.5], [2.5, 2.5]]) {
      const joint = new THREE.Mesh(solderConeGeo, solderMat);
      joint.rotation.x = Math.PI;
      joint.position.set(sx, -1.85, sz);
      chGroup.add(joint);
    }

    group.add(chGroup);
  }

  // 470µF 10V Electrolytic Bulk Capacitor (Anti-Voltage-Sag Filter, mounted horizontally at front center)
  const capGroup = new THREE.Group();
  capGroup.position.set(0, 20.1, -12.6);
  const capCanMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.28, metalness: 0.2 });
  const capCan = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.65, 8.2, 24), capCanMat);
  capCan.rotation.z = Math.PI / 2;
  capGroup.add(capCan);

  // Silver negative polarity stripe along capacitor side
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(2.68, 2.68, 8.0, 24, 1, true, 0.2, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.3, metalness: 0.5 })
  );
  stripe.rotation.z = Math.PI / 2;
  capGroup.add(stripe);

  // Scored bare aluminum safety vent cap end
  const capEnd = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 0.25, 20), silverLeadMat);
  capEnd.rotation.z = Math.PI / 2;
  capEnd.position.x = 4.15;
  capGroup.add(capEnd);

  // Capacitor leads bent neatly down into perfboard
  for (const lz of [-0.9, 0.9]) {
    const capLead = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.1, 0, lz),
      new THREE.Vector3(-5.0, -0.4, lz),
      new THREE.Vector3(-5.1, -2.5, lz),
    ]);
    capGroup.add(new THREE.Mesh(new THREE.TubeGeometry(capLead, 8, 0.26, 6, false), silverLeadMat));
  }
  group.add(capGroup);

  // White PH2.0 2-pin Battery Receptacle on rear edge (z = +15.2)
  const phSocket = new THREE.Group();
  phSocket.position.set(0, 19.3, 14.8);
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
  group.add(phSocket);

  // Dual 7-Pin Female Header Strips for Seeed Studio XIAO ESP32-C3 (15.24mm row spacing, 17.8mm long)
  const headerBlackMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.65 });
  for (const hx of [-7.62, 7.62]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 4.4, 17.8), headerBlackMat);
    strip.position.set(hx, 19.8, 3.6);
    group.add(strip);

    for (let i = 0; i < 7; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 0.45), silverLeadMat);
      p.position.set(hx, 20.0, -4.0 + i * 2.54);
      group.add(p);
    }
  }

  // Real-Time Battery Voltage Divider Network (2x 100kΩ Precision Resistors: Brown-Black-Yellow-Gold -> XIAO D0/GPIO2)
  const vbatBandColors = [0x78350f, 0x111827, 0xfacc15, 0xd4af37];
  const vbatBandXs = [-1.4, -0.5, 0.4, 1.45];
  for (const rz of [-7.6, -5.6]) {
    const rDiv = new THREE.Mesh(resBodyGeo, resistorBodyMat);
    rDiv.rotation.z = Math.PI / 2;
    rDiv.position.set(-2.5, 18.55, rz);
    group.add(rDiv);
    for (let b = 0; b < 4; b++) {
      const rb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.88, 0.88, 0.36, 12),
        new THREE.MeshStandardMaterial({ color: vbatBandColors[b], roughness: 0.4 })
      );
      rb.rotation.z = Math.PI / 2;
      rb.position.set(-2.5 + vbatBandXs[b], 18.55, rz);
      group.add(rb);
    }
  }
  // 0.1µF Ceramic ADC Noise Filter Capacitor beside voltage divider
  const adcCap = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.4 })
  );
  adcCap.scale.set(1.0, 1.15, 0.45);
  adcCap.position.set(2.4, 18.8, -6.6);
  group.add(adcCap);

  // 4x M2x10mm Stainless Hex-Socket Button-Head Bolts + Threaded Shafts clamping Perfboard + MainFrame + SkidCradle
  const screwHeadGeo = new THREE.CylinderGeometry(1.55, 1.72, 0.95, 18);
  const screwShaftGeo = new THREE.CylinderGeometry(0.86, 0.86, 9.6, 12);
  const hexSocketGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.45, 6);
  const darkSlotMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, metalness: 0.4 });
  for (const [sx, sz] of [[-13.5, -14.5], [13.5, -14.5], [-13.5, 14.5], [13.5, 14.5]]) {
    const head = new THREE.Mesh(screwHeadGeo, silverLeadMat);
    head.position.set(sx, 19.45, sz);
    group.add(head);

    const hexSoc = new THREE.Mesh(hexSocketGeo, darkSlotMat);
    hexSoc.position.set(sx, 19.75, sz);
    group.add(hexSoc);

    const shaft = new THREE.Mesh(screwShaftGeo, silverLeadMat);
    shaft.position.set(sx, 14.4, sz);
    group.add(shaft);
  }

  // Underside Tin-Plated Copper Power Busbars (+3.7V & GND rails) visible from below / exploded view
  const copperBusMat = new THREE.MeshStandardMaterial({ color: 0xd99b52, metalness: 0.88, roughness: 0.24 });
  for (const bx of [-6.5, 6.5]) {
    const bus = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 26.0), copperBusMat);
    bus.position.set(bx, 15.92, 0);
    group.add(bus);
  }

  // Dual 4-Pin Hardware Expansion Ports on Perfboard Sides:
  // Left (x = -13.6): I2C-EXP (3V3 / GND / SDA-D4 / SCL-D5) for VL53L5CX 8x8 LiDAR, BMP280, OLED, Compass
  // Right (x = +13.6): UART/AUX-EXP (+3.7V / GND / TX-D6 / RX-D7) for TF-Luna LiDAR, FPV Cam, Optical Flow, Servo
  for (const [ex, accentCol] of [[-13.4, 0x38bdf8], [13.4, 0x10b981]] as const) {
    const expShell = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 9.2), plasticWhiteMat);
    expShell.position.set(ex, 19.0, 0.0);
    group.add(expShell);
    const expStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 2.85, 9.25),
      new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.4 })
    );
    expStrip.position.set(ex + Math.sign(ex) * 1.65, 19.0, 0.0);
    group.add(expStrip);
    for (let k = 0; k < 4; k++) {
      const ep = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.0, 8), silverLeadMat);
      ep.rotation.z = Math.PI / 2;
      ep.position.set(ex + Math.sign(ex) * 1.2, 19.0, -3.0 + k * 2.0);
      group.add(ep);
    }
  }

  return tagPart(group, 'perfboard');
}

/**
 * 2. Seeed Studio XIAO ESP32-C3 Flight Controller (17.5mm W x 21.0mm L x 1.2mm H)
 *    + Gold U.FL Connector + 1.13mm Coax Pigtail + 2.4GHz FPC Adhesive Patch Antenna on Canopy Roof!
 * Sits on 7-pin headers at y = 22.0 .. 23.2mm, z = +3.6mm (USB-C accessible at rear archway!)
 */
export function buildESP32Board() {
  const group = new THREE.Group();
  group.name = 'XiaoESP32C3_FC';

  const xiaoTex = createESP32Texture();
  const pcbEdgeMat = new THREE.MeshStandardMaterial({ color: 0x12151c, roughness: 0.55 });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: xiaoTex, roughness: 0.36, metalness: 0.14 });
  const pcbMats = [pcbEdgeMat, pcbEdgeMat, pcbTopMat, pcbTopMat, pcbEdgeMat, pcbEdgeMat];

  // Authentic Matte-Black XIAO ESP32-C3 PCB (17.5mm W x 1.2mm H x 21.0mm L)
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(17.5, 1.2, 21.0), pcbMats);
  pcb.position.set(0, 22.6, 3.6);
  group.add(pcb);

  const chipMat = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.3, metalness: 0.12 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xd8e0ea, metalness: 0.92, roughness: 0.2 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe5be4a, metalness: 0.9, roughness: 0.25 });

  // Brushed Nickel-Silver ESP32-C3 RF EMI Shield Can (10.6mm x 1.7mm x 10.6mm)
  const shieldCan = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.7, 10.6), metalMat);
  shieldCan.position.set(0, 24.05, 1.8);
  group.add(shieldCan);

  // Rear USB-C Receptacle (extends to z = +15.8mm, easily accessible through Canopy rear arch for Flashing & 1S Charging!)
  const usbcGroup = new THREE.Group();
  usbcGroup.position.set(0, 24.75, 12.6);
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

  // Tiny Side-Flanking Micro Buttons (B = Boot left, R = Reset right)
  const btnCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  for (const bx of [-5.2, 5.2]) {
    const btnBase = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 1.9), metalMat);
    btnBase.position.set(bx, 23.65, 9.8);
    group.add(btnBase);
    const btnPlunger = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.55, 10), btnCapMat);
    btnPlunger.position.set(bx, 24.3, 9.8);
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
  chgLed.position.set(-4.8, 23.5, 7.8);
  group.add(chgLed);

  const wifiLedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 2.8,
    roughness: 0.2,
  });
  const wifiLed = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 0.85), wifiLedMat);
  wifiLed.position.set(4.8, 23.5, 7.8);
  group.add(wifiLed);

  // Gold Castellated Header Solder Domes (7 pins per side at x = ±7.62mm)
  const domeGeo = new THREE.SphereGeometry(0.42, 8, 6);
  for (const hx of [-7.62, 7.62]) {
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Mesh(domeGeo, goldMat);
      s.position.set(hx, 23.25, -4.0 + i * 2.54);
      group.add(s);
    }
  }

  // Miniature Gold Brass U.FL / IPEX Coax Connector at front-left of XIAO (-4.6, 23.8, -5.2)
  const uflSocket = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 1.15, 16), goldMat);
  uflSocket.position.set(-4.6, 23.75, -5.2);
  group.add(uflSocket);

  // 1.13mm Black Micro-Coax Pigtail routing smoothly through Canopy left coax slot up to roof antenna!
  const coaxCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.6, 24.3, -5.2),
    new THREE.Vector3(-8.8, 25.0, -4.4),
    new THREE.Vector3(-11.4, 28.4, -2.0),
    new THREE.Vector3(-11.3, 32.3, -0.6),
    new THREE.Vector3(-9.4, 33.05, -0.6),
  ]);
  const coaxMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.55, metalness: 0.1 });
  const coaxMesh = new THREE.Mesh(new THREE.TubeGeometry(coaxCurve, 26, 0.52, 8, false), coaxMat);
  group.add(coaxMesh);

  // Authentic Stick-On 2.4GHz Flexible PCB Patch Antenna (20.0mm x 7.4mm x 0.36mm) seated inside Canopy Roof Pocket!
  const antTex = createUflAntennaTexture();
  const antTopMat = new THREE.MeshStandardMaterial({ map: antTex, roughness: 0.38, metalness: 0.2 });
  const antSideMat = new THREE.MeshStandardMaterial({ color: 0x12151c, roughness: 0.6 });
  const antPatch = new THREE.Mesh(
    new THREE.BoxGeometry(20.0, 0.38, 7.4),
    [antSideMat, antSideMat, antTopMat, antSideMat, antSideMat, antSideMat]
  );
  // Matches Canopy recessed antenna pocket at (x_cad=0, y_cad=+0.6, z_cad=32.68..33.1) -> Three (0, 32.92, -0.6)
  antPatch.position.set(0, 32.92, -0.6);
  group.add(antPatch);

  tagPart(group, 'esp32');
  return { esp32Group: group, wifiLedMat };
}

/**
 * Optional Upgrade Module: Downward-Facing GY-VL53L0XV2 ToF Laser Altitude Sensor
 * Mounts cleanly under the Front Nose Prow (0, 10.3, -23.2) looking straight down through Ø 5.2mm CAD viewport!
 */
export function buildVL53L0XModule() {
  const group = new THREE.Group();
  group.name = 'VL53L0X_ToF_Sensor';

  const tofTex = createVL53L0XTexture();
  const purpleEdge = new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.5 });
  const purpleFace = new THREE.MeshStandardMaterial({ map: tofTex, roughness: 0.35, metalness: 0.15 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(12.2, 1.2, 10.2),
    [purpleEdge, purpleEdge, purpleFace, purpleFace, purpleEdge, purpleEdge]
  );
  pcb.position.set(0, 10.3, -23.2);
  group.add(pcb);

  // Tiny optical VL53L0X laser emitter/receiver sensor package looking straight DOWN (-Y)
  const opticChip = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 1.0, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.35 })
  );
  opticChip.position.set(0, 9.4, -23.2);
  group.add(opticChip);

  // Subtle translucent ToF Laser Measurement Cone pointing down to floor y = 0.0
  const beamGeo = new THREE.ConeGeometry(2.8, 9.2, 20, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 4.6, -23.2);
  group.add(beam);

  return tagPart(group, 'vl53l0x');
}

/**
 * 3. MPU6050 (GY-521) 6-Axis IMU + 3M Charcoal Anti-Vibration Foam Pad
 * Centered precisely over Center of Gravity (CoG)
 */
export function buildMPU6050Module() {
  const group = new THREE.Group();
  group.name = 'MPU6050Module';

  // 3M Anti-Vibration Double-Sided Foam Pad (17mm x 13mm x 2.0mm)
  const foamTex = createFoamTexture();
  const foamMat = new THREE.MeshStandardMaterial({
    map: foamTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const foamPad = new THREE.Mesh(new THREE.BoxGeometry(16.8, 2.0, 12.6), foamMat);
  foamPad.position.set(0, 26.0, 1.0);
  group.add(foamPad);

  // GY-521 Cobalt Blue PCB (20.0mm x 15.6mm x 1.2mm)
  const mpuTex = createMPU6050Texture();
  const blueEdgeMat = new THREE.MeshStandardMaterial({ color: 0x0c3e82, roughness: 0.5 });
  const blueTopMat = new THREE.MeshStandardMaterial({ map: mpuTex, roughness: 0.34, metalness: 0.14 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(20.0, 1.2, 15.6),
    [blueEdgeMat, blueEdgeMat, blueTopMat, blueTopMat, blueEdgeMat, blueEdgeMat]
  );
  pcb.position.set(0, 27.6, 1.0);
  group.add(pcb);

  const chipMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.28, metalness: 0.12 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.2 });

  // Central MPU-6050 QFN-24 MEMS Chip (4mm x 4mm x 0.9mm)
  const mems = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.9, 4.0), chipMat);
  mems.position.set(0, 28.65, 1.0);
  group.add(mems);

  // Small 3.3V LDO on left of chip
  const ldo = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 1.5), chipMat);
  ldo.position.set(-5.2, 28.6, 0.0);
  group.add(ldo);

  // Glowing Green IMU Power LED
  const greenLedMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const greenLed = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 0.9), greenLedMat);
  greenLed.position.set(-6.0, 28.5, 3.5);
  group.add(greenLed);

  // 4x Soldered Pin Pads / Right-Angle Header on rear edge for VCC, GND, SCL, SDA
  const pinXs = [-6.8, -4.6, -2.4, -0.2];
  for (const px of pinXs) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.8, 8), metalMat);
    pin.position.set(px, 28.6, 6.9);
    group.add(pin);
  }

  return tagPart(group, 'mpu6050');
}

/**
 * 4. 1S 3.7V 600mAh 30C High-Discharge LiPo Pouch Battery + Kapton Collar + Micro Strap
 * Mounted cleanly inside the underslung frame cradle: y = 3.0 to 10.6mm
 */
export function buildLiPoBattery() {
  const group = new THREE.Group();
  group.name = 'LiPoBattery1S600mAh';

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

  // Main rounded-bevel aluminum pouch cell (24.4mm W x 7.4mm H x 35.5mm L)
  const pouchGeo = new THREE.BoxGeometry(24.4, 7.4, 35.5);
  const pouchMats = [foilMat, foilMat, labelMat, labelMat, foilMat, foilMat];
  const pouch = new THREE.Mesh(pouchGeo, pouchMats);
  pouch.position.set(0, 6.8, -0.5);
  group.add(pouch);

  // Authentic heat-sealed crimped foil edge flanges along left, right, and front
  const sideFlangeGeo = new THREE.BoxGeometry(0.9, 1.0, 35.8);
  for (const sx of [-12.35, 12.35]) {
    const fl = new THREE.Mesh(sideFlangeGeo, foilMat);
    fl.position.set(sx, 6.8, -0.5);
    group.add(fl);
  }
  const frontFlange = new THREE.Mesh(new THREE.BoxGeometry(24.8, 1.0, 1.4), foilMat);
  frontFlange.position.set(0, 6.8, -18.6);
  group.add(frontFlange);

  // Translucent Amber Kapton Insulation Tape wrapped around the rear terminal end
  const kaptonMat = new THREE.MeshPhysicalMaterial({
    color: 0xd97706,
    roughness: 0.22,
    metalness: 0.08,
    transparent: true,
    opacity: 0.84,
    clearcoat: 0.7,
  });
  const kaptonWrap = new THREE.Mesh(new THREE.BoxGeometry(24.9, 7.9, 5.2), kaptonMat);
  kaptonWrap.position.set(0, 6.8, 15.8);
  group.add(kaptonWrap);

  // Black Micro Velcro / Silicone Battery Strap threading cleanly through MainFrame ±16.0mm CAD Strap Slots!
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.88, metalness: 0.02 });
  const strapShape = new THREE.Shape();
  const sw = 16.45;
  const shTop = 14.15;
  const shBot = 2.45;
  strapShape.moveTo(-sw, shBot);
  strapShape.lineTo(sw, shBot);
  strapShape.lineTo(sw, shTop);
  strapShape.lineTo(-sw, shTop);
  strapShape.closePath();

  const strapHole = new THREE.Path();
  strapHole.moveTo(-15.55, 3.15);
  strapHole.lineTo(15.55, 3.15);
  strapHole.lineTo(15.55, 13.50);
  strapHole.lineTo(-15.55, 13.50);
  strapHole.closePath();
  strapShape.holes.push(strapHole);

  const strapGeo = new THREE.ExtrudeGeometry(strapShape, { depth: 6.4, bevelEnabled: false });
  strapGeo.translate(0, 0, -3.2);
  const strap = new THREE.Mesh(strapGeo, strapMat);
  group.add(strap);

  // Molded polymer cinch buckle on bottom of strap
  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 1.1, 7.2),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.25 })
  );
  buckle.position.set(0, 2.55, 0);
  group.add(buckle);

  // Mated White PH2.0 Plug at rear of driver board
  const plugMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const plug = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.1, 4.2), plugMat);
  plug.position.set(0, 19.3, 18.2);
  group.add(plug);

  return tagPart(group, 'battery');
}
