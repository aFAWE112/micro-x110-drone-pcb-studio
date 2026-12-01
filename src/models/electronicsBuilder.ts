import * as THREE from 'three';
import {
  createESP32Texture,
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

  // Dual-Row Female Pin Header Strips supporting the ESP32-S2 Mini cleanly above (y = 17.6 to 22.6)
  const headerBlackMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.65 });
  for (const hx of [-10.2, 10.2]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.5, 4.8, 25.0), headerBlackMat);
    strip.position.set(hx, 20.0, 0);
    group.add(strip);

    // Individual tiny metal header pins poking through
    for (let i = 0; i < 10; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.6, 0.45), silverLeadMat);
      p.position.set(hx, 20.2, -11.2 + i * 2.5);
      group.add(p);
    }
  }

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

  return tagPart(group, 'perfboard');
}

/**
 * 2. ESP32-S2 Mini Flight Controller (25.4mm x 34.3mm x 1.2mm)
 * Sits on Perfboard headers: y = 22.6 to 23.8mm
 */
export function buildESP32Board() {
  const group = new THREE.Group();
  group.name = 'ESP32S2MiniFC';

  const espTex = createESP32Texture();
  const pcbEdgeMat = new THREE.MeshStandardMaterial({ color: 0x3b1b5e, roughness: 0.55 });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: espTex, roughness: 0.34, metalness: 0.16 });
  const pcbMats = [pcbEdgeMat, pcbEdgeMat, pcbTopMat, pcbTopMat, pcbEdgeMat, pcbEdgeMat];

  // Main Purple PCB (25.4mm W x 1.2mm H x 34.3mm L)
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(25.4, 1.2, 34.3), pcbMats);
  pcb.position.set(0, 23.2, 0);
  group.add(pcb);

  const chipMat = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.3, metalness: 0.12 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xd8e0ea, metalness: 0.92, roughness: 0.2 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe5be4a, metalness: 0.9, roughness: 0.25 });

  // ESP32-S2FN4R2 QFN-56 IC rotated 45° (authentic Wemos S2 Mini layout!)
  const ic = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.95, 7.0), chipMat);
  ic.position.set(0, 24.25, -2.5);
  ic.rotation.y = Math.PI / 4;
  group.add(ic);

  // Silver 40MHz Crystal Oscillator next to IC
  const xtal = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.75, 2.5), metalMat);
  xtal.position.set(-5.6, 24.15, -5.8);
  group.add(xtal);

  // Red 2.4GHz Ceramic Chip Antenna at front edge (-Z)
  const antMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38, metalness: 0.08 });
  const antenna = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.5, 2.6), antMat);
  antenna.position.set(0, 24.55, -14.2);
  group.add(antenna);
  // Silver antenna feed end-caps
  for (const ax of [-3.4, 3.4]) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.54, 2.66), metalMat);
    cap.position.set(ax, 24.55, -14.2);
    group.add(cap);
  }

  // USB-C Port Receptacle at rear edge (+Z = +16.2mm, accessible without removing battery!)
  const usbcGroup = new THREE.Group();
  usbcGroup.position.set(0, 25.35, 14.8);
  const usbcShell = new THREE.Mesh(new THREE.BoxGeometry(9.0, 3.2, 7.2), metalMat);
  usbcGroup.add(usbcShell);
  const usbcHole = new THREE.Mesh(
    new THREE.BoxGeometry(7.6, 2.1, 1.6),
    new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.9 })
  );
  usbcHole.position.z = 2.9;
  usbcGroup.add(usbcHole);
  // Internal USB-C contact tongue
  const usbcTongue = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.55, 1.4), chipMat);
  usbcTongue.position.z = 2.95;
  usbcGroup.add(usbcTongue);
  group.add(usbcGroup);

  // Two micro tactile pushbuttons (RST left, 0/BOOT right) flanking USB-C
  const btnCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  for (const bx of [-6.8, 6.8]) {
    const btnBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 2.4), metalMat);
    btnBase.position.set(bx, 24.35, 12.2);
    group.add(btnBase);
    const btnPlunger = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.7, 12), btnCapMat);
    btnPlunger.position.set(bx, 25.15, 12.2);
    group.add(btnPlunger);
  }

  // 3.3V Voltage Regulator (ME6211 SOT-23-5) + tiny SMD caps
  const ldo = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 1.6), chipMat);
  ldo.position.set(5.8, 24.25, 6.2);
  group.add(ldo);

  const smdCapMat = new THREE.MeshStandardMaterial({ color: 0xb48a54, roughness: 0.45 });
  for (const [cx, cz] of [[-5.6, 5.2], [-5.6, 7.0], [5.8, -5.8], [5.8, -7.8]]) {
    const smd = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.65, 0.9), smdCapMat);
    smd.position.set(cx, 24.1, cz);
    group.add(smd);
  }

  // Glowing Status LEDs (Power Red + Pulsing Wi-Fi Blue!)
  const pwrLedMat = new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xff1e1e,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const pwrLed = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.95), pwrLedMat);
  pwrLed.position.set(-5.8, 24.12, 8.8);
  group.add(pwrLed);

  const wifiLedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 2.8,
    roughness: 0.2,
  });
  const wifiLed = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.95), wifiLedMat);
  wifiLed.position.set(5.8, 24.12, 8.8);
  group.add(wifiLed);

  // Subtle gold solder domes along header pins on top of ESP32
  const domeGeo = new THREE.SphereGeometry(0.42, 8, 6);
  for (const hx of [-10.2, 10.2]) {
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Mesh(domeGeo, goldMat);
      s.position.set(hx, 23.85, -11.2 + i * 2.5);
      group.add(s);
    }
  }

  tagPart(group, 'esp32');
  return { esp32Group: group, wifiLedMat };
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
  foamPad.position.set(0, 25.5, -1.5);
  group.add(foamPad);

  // GY-521 Cobalt Blue PCB (20.0mm x 15.6mm x 1.2mm)
  const mpuTex = createMPU6050Texture();
  const blueEdgeMat = new THREE.MeshStandardMaterial({ color: 0x0c3e82, roughness: 0.5 });
  const blueTopMat = new THREE.MeshStandardMaterial({ map: mpuTex, roughness: 0.34, metalness: 0.14 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(20.0, 1.2, 15.6),
    [blueEdgeMat, blueEdgeMat, blueTopMat, blueTopMat, blueEdgeMat, blueEdgeMat]
  );
  pcb.position.set(0, 27.1, -1.5);
  group.add(pcb);

  const chipMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.28, metalness: 0.12 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.2 });

  // Central MPU-6050 QFN-24 MEMS Chip (4mm x 4mm x 0.9mm)
  const mems = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.9, 4.0), chipMat);
  mems.position.set(0, 28.15, -1.5);
  group.add(mems);

  // Small 3.3V LDO on left of chip
  const ldo = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 1.5), chipMat);
  ldo.position.set(-5.2, 28.1, -2.5);
  group.add(ldo);

  // Glowing Green IMU Power LED
  const greenLedMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const greenLed = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 0.9), greenLedMat);
  greenLed.position.set(-6.0, 28.0, 1.0);
  group.add(greenLed);

  // 4x Soldered Pin Pads / Right-Angle Header on rear edge for VCC, GND, SCL, SDA
  const pinXs = [-6.8, -4.6, -2.4, -0.2];
  for (const px of pinXs) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.8, 8), metalMat);
    pin.position.set(px, 28.1, 4.4);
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
