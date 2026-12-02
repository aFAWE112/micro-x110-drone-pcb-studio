export const DRONE_SPECS = {
  wheelbase: 110, // mm diagonal motor-to-motor
  armHalfSpan: 38.89087, // 55 * cos(45 deg)
  propDiameter: 55, // mm
  motorDiameter: 8.5, // mm
  motorLength: 20.0, // mm
  maxThrustPerMotorG: 31, // ~31g per 8520 @ 3.7V with 55mm prop => ~124g total
  nozzleMm: 0.2,
  filament: 'Hyper PLA',
};

export interface FilamentColorSpec {
  id: string;
  name: string;
  nameTh: string;
  hex: number;
  roughness: number;
  metalness: number;
}

export const FILAMENT_COLORS: FilamentColorSpec[] = [
  { id: 'carbon', name: 'Carbon Matte', nameTh: 'ดำคาร์บอน Hyper PLA', hex: 0x22262e, roughness: 0.56, metalness: 0.08 },
  { id: 'orange', name: 'Signal Orange', nameTh: 'ส้มวิศวกรรม', hex: 0xe85d1a, roughness: 0.46, metalness: 0.04 },
  { id: 'cyan', name: 'Cyber Cyan', nameTh: 'ฟ้าไซเบอร์', hex: 0x0ea5c6, roughness: 0.44, metalness: 0.05 },
  { id: 'white', name: 'Pearl White', nameTh: 'ขาว Hyper PLA', hex: 0xdce2ea, roughness: 0.48, metalness: 0.02 },
  { id: 'olive', name: 'Tactical Olive', nameTh: 'เขียวแทคติคอล', hex: 0x4b5c43, roughness: 0.58, metalness: 0.04 },
];

export interface PartCatalogEntry {
  id: string;
  name: string;
  nameTh: string;
  category: string;
  priceThb: number;
  weightG: number;
  qty: string;
  spec: string;
  pinout: string;
  tips: string;
  cadBadge?: string;
  stlFile?: string;
  cameraTarget: [number, number, number];
  cameraPos: [number, number, number];
  optional?: boolean;
}

export const PARTS_CATALOG: Record<string, PartCatalogEntry> = {
  frame: {
    id: 'frame',
    name: 'Filleted Honeycomb X-Frame + VL53L0X Bay (0.2mm)',
    nameTh: 'โครงหลักยูนิบอดี้ลายรังผึ้ง + ช่องเลเซอร์ VL53L0X',
    category: '3D Print • Part 1/4',
    priceThb: 14,
    weightG: 7.7,
    qty: '1 ชิ้น (Hyper PLA • 6.83 cm³)',
    spec: 'Fillet โค้ง R3.8mm ทุกโคนแขน • ร่องฝังสายมอเตอร์ 1.26mm • เบ้า Ø 8.54mm (ลบคมกันตีนช้าง 0.38mm) • ช่องเลเซอร์ VL53L0X Ø 5.2mm ชี้ลงพื้นใต้หัวลำ + รูสกรู M2',
    pinout: 'ช่องลอดสายมอเตอร์ 4 จุด + ช่องร้อยสายรัดแบต ±16.0mm + ช่องสาย I2C หน้าลำ + ขีดบอกลำดับมอเตอร์ I–IV',
    tips: 'วางหงายปกติบนฐานพิมพ์ (Z=0) เป็นเนื้อเดียวแบบ Watertight Manifold 100% (16,076 Tris • 0 Open Edges) พิมพ์ Support: OFF ได้ทันที',
    cadBadge: 'Watertight • 16,076 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl',
    cameraTarget: [0, 14, 0],
    cameraPos: [142, 98, 152],
  },
  skidCradle: {
    id: 'skidCradle',
    name: 'A-Frame Skid & Vented LiPo Cage (0.2mm)',
    nameTh: 'โครงยึดแบตระบายความร้อน + ขาตั้งคู่ A-Frame 42°',
    category: '3D Print • Part 2/4',
    priceThb: 5,
    weightG: 2.6,
    qty: '1 ชิ้น (Hyper PLA • 2.32 cm³)',
    spec: 'ช่องระบายความร้อนแบตทรงรังผึ้งและเพชร 45° • ขาตั้งคู่ A-Frame มุม ≤ 42° ไร้คานลอยอากาศ • รูสกรู M2 ฝังหัว Countersink 4 มุม',
    pinout: 'ประกบใต้โครงหลัก ยึดร่วมด้วยสกรู M2×10mm 4 มุมและสายรัดแบตตีนตุ๊กแกร้อยผ่านช่องด้านข้าง',
    tips: 'ไฟล์ STL พลิกคว่ำหน้าแปลนเรียบติดฐาน Z=0 ให้แล้ว ขาตั้งคู่ A-Frame ไต่ขึ้นที่มุม ≤ 42° จึงพิมพ์ Support: OFF ได้เนียนกริบไม่มีเส้นย้อย',
    cadBadge: 'Watertight • 5,114 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl',
    cameraTarget: [0, 6, 0],
    cameraPos: [92, 24, 102],
  },
  canopy: {
    id: 'canopy',
    name: 'XIAO C3 Aero Canopy + U.FL Antenna Deck',
    nameTh: 'ฝาครอบ Canopy + หลุมแปะเสา U.FL บนหลังคา',
    category: '3D Print • Part 3/4',
    priceThb: 14,
    weightG: 1.9,
    qty: '1 ชิ้น (1.23g PLA) + 3× LED',
    spec: 'หลังคาผาย 45° Support-Free พร้อมหลุมฝังเสาอากาศ U.FL 20.8×8.0mm + ช่องร้อยสาย Coax ด้านซ้าย • ช่องระบายอากาศ IMU • เว้นช่องเสียบ USB-C ด้านหลัง',
    pinout: 'LED หน้า 2 ดวง + ท้าย 1 ดวง ต่อผ่าน R 220Ω เข้าขา D7 (GPIO 20) • แยกชิ้นเลนส์ไฟออกจาก STL 100%',
    tips: 'แปะแผ่นเสาอากาศ 2.4GHz ของ XIAO ลงในหลุมบนหลังคาเพื่อให้ห่างจากกราวด์บอร์ดและกันใบพัดเกี่ยวสาย',
    cadBadge: 'Watertight • 4,800 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl',
    cameraTarget: [0, 27, -2],
    cameraPos: [76, 64, 78],
    optional: true,
  },
  guards: {
    id: 'guards',
    name: '360° Crown-Arch Ducted Prop Guards (4×)',
    nameTh: 'การ์ดกันใบพัด 360° ทรงโค้ง Crown-Arch (4 วง)',
    category: '3D Print • Part 4/4',
    priceThb: 7,
    weightG: 5.5,
    qty: '1 ชุด 4 วง (Hyper PLA • 4.94 cm³)',
    spec: 'ผนังวงแหวนหนา 1.18mm (6 รอบหัว 0.2mm) • ก้านฐาน 6 แฉกวางแนบฐานพิมพ์ 100% + โครงโค้ง V-Arch ≤ 44° • คอ C-Clip ล็อกเข้าขอบบ่าเบ้ามอเตอร์',
    pinout: 'กดสแน็ปเข้ากับสันล็อก (Snap Bead) ด้านบนของเบ้ามอเตอร์ 8520 ทั้ง 4 มุม ถอดออกได้โดยไม่ต้องใช้เครื่องมือ',
    tips: 'วางหงายฐานก้านติดแผ่นพิมพ์ Z=0 เต็มหน้า พิมพ์ Support: OFF ได้คมชัดแข็งแรงกว่าเดิมมาก',
    cadBadge: 'Watertight • 22,032 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl',
    cameraTarget: [25, 30, -25],
    cameraPos: [120, 88, 115],
    optional: true,
  },
  camPod: {
    id: 'camPod',
    name: 'Part 5A • 14×14mm Nano FPV / AI Camera Pod',
    nameTh: 'ชุดเมาท์กล้อง FPV / AI Cam (14×14mm • ปรับมุมเงย 15°)',
    category: 'Modular Payload • Part 5A',
    priceThb: 390,
    weightG: 4.8,
    qty: '1 Pod (1.1g PLA) + กล้อง Nano ~3.7g',
    spec: 'ขันสกรู M2 เข้า 4 มุมหลังคา Canopy (เว้นช่องโล่งเหนือเสา U.FL 100%) • รองรับกล้อง FPV C02/C03/Caddx Ant และ XIAO S3 Sense / OV2640',
    pinout: 'ดึงไฟ +3.7V / GND จากพอร์ต UART/AUX-EXP ด้านขวาของ Perfboard (หรือเชื่อม UART D6/D7 สำหรับกล้อง AI)',
    tips: 'พิมพ์หงายหน้าฐานเรียบ Z=0 แบบ Support: OFF • ถ้าติดกล้องแล้วอยากบินคล่องตัวขึ้นแนะนำถอดการ์ดใบพัดออก (TWR จะพุ่งเกิน 1.98 : 1)',
    cadBadge: 'Watertight • 970 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part5A_CameraPod_14mm_02mm.stl',
    cameraTarget: [0, 40, -4],
    cameraPos: [72, 66, -78],
    optional: true,
  },
  lidarPod: {
    id: 'lidarPod',
    name: 'Part 5B • Forward LiDAR Pod (TF-Luna / VL53L5CX 8×8)',
    nameTh: 'ชุดเมาท์ LiDAR กันชนหน้า (TF-Luna 8m / VL53L5CX 64 จุด)',
    category: 'Modular Payload • Part 5B',
    priceThb: 450,
    weightG: 6.5,
    qty: '1 Pod (1.5g PLA) + โมดูล LiDAR ~5.0g',
    spec: 'ช่องเลนส์คู่ Ø 8.8mm สำหรับ TF-Luna (ระยะ 8 เมตร) และช่องกลางสำหรับ VL53L5CX (Solid-State 8×8 = 64 โซน 3D Depth) • เว้นช่องเปิดเหนือเสา U.FL',
    pinout: 'VL53L5CX เสียบพอร์ต I2C-EXP (D4/D5) • TF-Luna เสียบพอร์ต UART-EXP (D6 TX / D7 RX) แล้วเปิด #define ENABLE_TFLUNA_LIDAR ใน config.h',
    tips: 'พิมพ์หงายฐานเรียบ Z=0 (Support: OFF) สำหรับงานหลบสิ่งกีดขวางอัตโนมัติ (Obstacle Avoidance) ภายในอาคาร',
    cadBadge: 'Watertight • 1,332 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part5B_LidarPod_TFLuna_VL53L5CX_02mm.stl',
    cameraTarget: [0, 40, -6],
    cameraPos: [82, 68, -86],
    optional: true,
  },
  universalDeck: {
    id: 'universalDeck',
    name: 'Part 5C • Universal M2 Grid Payload Sled (26×22mm)',
    nameTh: 'ฐานอเนกประสงค์ Universal M2 Grid (ติดอะไรก็ได้)',
    category: 'Modular Payload • Part 5C',
    priceThb: 4,
    weightG: 1.0,
    qty: '1 ชิ้น (0.93g Hyper PLA)',
    spec: 'แผ่นอเนกประสงค์ 26×22mm ยกสูง 2.5mm พ้นเสาอากาศ U.FL • เจาะรูตาราง M2 9 จุด (8/16mm) + ช่องรัดเคเบิลไทร์ 4 ด้าน',
    pinout: 'ติด GPS จิ๋ว, บารอมิเตอร์ BMP280, Buzzer, เซอร์โวปล่อยของ Micro Servo (D6 PWM 50Hz) หรือบอร์ดทดลองได้อิสระ',
    tips: 'ไฟล์ STL พลิกคว่ำแผ่นเรียบลง Z=0 ไว้ให้แล้ว พิมพ์ Support: OFF ใช้เวลาไม่ถึง 15 นาที!',
    cadBadge: 'Watertight • 2,304 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part5C_UniversalDeck_02mm.stl',
    cameraTarget: [0, 38, 0],
    cameraPos: [68, 66, 68],
    optional: true,
  },
  esp32: {
    id: 'esp32',
    name: 'Seeed Studio XIAO ESP32-C3 + U.FL Antenna',
    nameTh: 'บอร์ดควบคุม XIAO ESP32-C3 + เสาอากาศ U.FL',
    category: 'Controller (Owned)',
    priceThb: 0,
    weightG: 2.1,
    qty: '1 บอร์ด + 1 เสา U.FL (มีแล้ว)',
    spec: 'RISC-V 160MHz • 17.5×21mm • Wi-Fi Web PID & VBAT Monitor • PWM 20kHz 10-bit • ชาร์จ 1S LiPo ผ่าน USB-C ได้ในตัว (BAT+/BAT-)',
    pinout: 'PWM: D1(3), D2(4), D3(5), D10(10) • I2C: D4(6 SDA), D5(7 SCL) • Nav LED: D7(20) • VBAT ADC: D0(2)',
    tips: 'ต้องเสียบสายอากาศ U.FL แปะบนหลังคา Canopy เสมอ และต่อไฟจากรางหลัก Perfboard เข้าแผ่น BAT+/BAT- ใต้บอร์ด (ห้ามดึงกระแสมอเตอร์ผ่านตัวบอร์ด XIAO)',
    cameraTarget: [0, 26, 2],
    cameraPos: [56, 54, 58],
  },
  mpu6050: {
    id: 'mpu6050',
    name: 'MPU6050 (GY-521) 6-Axis IMU',
    nameTh: 'เซนเซอร์ทรงตัว MPU6050 + โฟมซับสั่น 3M',
    category: 'Sensor (Owned)',
    priceThb: 0,
    weightG: 1.9,
    qty: '1 โมดูล (มีแล้ว)',
    spec: '3-Axis Gyro + 3-Axis Accel • I2C 400kHz • DLPF 42Hz Hardware Filter + Complementary Filter',
    pinout: 'VCC → 3V3 (แดง) • GND → GND (ดำ) • SDA → D4/GPIO 6 (เหลือง) • SCL → D5/GPIO 7 (เขียว)',
    tips: 'วางกึ่งกลางลำเหนือตัว XIAO ยึดด้วยเทปโฟม 3M หนา 2 มม. ให้แกน +Y บนบอร์ดชี้ไปด้านหน้าโดรน (-Z)',
    cameraTarget: [0, 28, 1],
    cameraPos: [48, 50, 48],
  },
  vl53l0x: {
    id: 'vl53l0x',
    name: 'VL53L0X ToF Laser Altitude Sensor (Optional)',
    nameTh: 'เซนเซอร์เลเซอร์ล็อกความสูง VL53L0X (อัปเกรดเสริม)',
    category: 'Future Upgrade',
    priceThb: 75,
    weightG: 1.1,
    qty: '1 โมดูล (เสริมอนาคต)',
    spec: 'Time-of-Flight Laser 940nm • วัดความสูงจากพื้น 30–1200mm แม่นยำ ±3% • แชร์บัส I2C เดียวกับ MPU6050 (Addr 0x29)',
    pinout: 'VCC → 3V3 • GND → GND • SDA → D4 (GPIO 6) • SCL → D5 (GPIO 7) แล้วเปิด #define ENABLE_VL53L0X_ALTHOLD ใน config.h',
    tips: 'ติดใต้จมูกเฟรมหลักหันเลนส์ลงพื้นผ่านช่อง Ø 5.2mm ที่ออกแบบเผื่อไว้แล้ว ใช้คุม Altitude Hold PID ในโหมด Auto Hover',
    cameraTarget: [0, 10, -24],
    cameraPos: [44, 22, -62],
    optional: true,
  },
  perfboard: {
    id: 'perfboard',
    name: 'MOSFET 4-Ch Driver + VBAT Divider Shield',
    nameTh: 'แผงขับมอเตอร์ 4 ช่อง + วงจรแบ่งไฟวัดแบต (R 100kΩ×2)',
    category: 'Power & Driver',
    priceThb: 25,
    weightG: 4.8,
    qty: '1 แผง (32×34 มม.)',
    spec: '4× SI2302 MOSFET (2.5A) • 4× 1N5819 Diode • 4× 10kΩ • Cap 470µF 10V • 2× 100kΩ + 0.1µF VBAT Divider เข้าขา D0',
    pinout: 'Gate ← PWM + 10kΩ ลง GND • Drain ← Motor(-) • Source ← GND • จุดกลาง R 100kΩ/100kΩ → D0 (GPIO 2)',
    tips: 'ต่อ 1N5819 หันแถบเงินฝั่ง +3.7V เสมอ และใช้มัลติมิเตอร์วัดจุดแบ่งไฟ VBAT ต้องได้ครึ่งหนึ่งของแรงดันแบต (~1.9–2.1V) เพื่อความปลอดภัยของขา ADC',
    cameraTarget: [0, 18, 0],
    cameraPos: [62, 46, 62],
  },
  motors: {
    id: 'motors',
    name: '4× Coreless 8520 Brushed Motors',
    nameTh: 'มอเตอร์ไร้แกน 8520 (2 CW + 2 CCW)',
    category: 'Propulsion',
    priceThb: 160,
    weightG: 19.6,
    qty: '4 ตัว (4.9g/ตัว)',
    spec: 'Ø 8.5×20mm • 3.7V ~50,000 RPM • แกน 1.0mm • แรงยกรวม ~124g',
    pinout: 'CW (M1 หน้าซ้าย, M4 หลังขวา): แดง(+)/น้ำเงิน(-) • CCW (M2 หน้าขวา, M3 หลังซ้าย): ขาว(+)/ดำ(-)',
    tips: 'สวมลงเบ้า Ø 8.54mm ที่มีปากกรวยนำร่องด้านบนและลบคมกันตีนช้างด้านล่าง แน่นพอดีมือโดยปลอกไม่บุบ',
    cameraTarget: [38, 16, -38],
    cameraPos: [84, 44, 24],
  },
  propellers: {
    id: 'propellers',
    name: '4× 55mm High-Thrust Propellers',
    nameTh: 'ใบพัดขนาด 55 มม. (2 CW + 2 CCW)',
    category: 'Propulsion',
    priceThb: 35,
    weightG: 1.6,
    qty: '4 ใบ (แนะนำซื้อ 2 ชุดสำรอง)',
    spec: 'Ø 55mm • รูแกน 1.0mm • หน้าคู่สีส้ม (Hi-Vis) บอกทิศหัวลำ หลังคู่สีดำคาร์บอน',
    pinout: 'M1(หน้าซ้าย) หมุน CW • M2(หน้าขวา) หมุน CCW • M3(หลังซ้าย) หมุน CCW • M4(หลังขวา) หมุน CW',
    tips: 'ขอบใบพัดด้านที่ยกสูงต้องหันไปทางทิศที่หมุนเพื่อกดลมลงพื้น ถอดใบพัดออกทุกครั้งขณะทดสอบบนโต๊ะ',
    cameraTarget: [0, 32, 0],
    cameraPos: [92, 72, 92],
  },
  battery: {
    id: 'battery',
    name: '1S 3.7V 600mAh 30C LiPo (Charged via XIAO USB-C)',
    nameTh: 'แบต LiPo 1S 3.7V 600mAh 30C (ชาร์จผ่าน XIAO ได้เลย)',
    category: 'Power',
    priceThb: 100,
    weightG: 13.8,
    qty: '1 ก้อน (ชาร์จผ่าน XIAO USB-C)',
    spec: '36×24.4×7.4mm • จ่ายกระแส 30C (18A) • ปลั๊ก PH2.0 (ห้ามใช้แบต 402030 250mAh 1C บินจริงเพราะไฟจะตัด)',
    pinout: 'ต่อ +3.7V/GND เข้าปลั๊ก PH2.0 บนรางไฟหลัก Perfboard แล้วจั๊มสายเล็กเข้าแผ่น BAT+/BAT- ใต้ XIAO',
    tips: 'แจ้งเตือนไฟอ่อนอัตโนมัติที่หน้าจอมือถือเมื่อแบตต่ำกว่า 3.45V เพื่อยืดอายุแบต LiPo',
    cameraTarget: [0, 6, 0],
    cameraPos: [82, 16, 86],
  },
  wiring: {
    id: 'wiring',
    name: 'PH2.0 Plug, M2×10mm Screws & Silicone Harness',
    nameTh: 'ปลั๊ก PH2.0 + น็อต M2×10mm + ชุดเดินสายซิลิโคน',
    category: 'Wiring & Hardware',
    priceThb: 15,
    weightG: 1.6,
    qty: '1 ชุด (มีสายไฟอยู่แล้ว)',
    spec: 'สายมอเตอร์เดินฝังในร่องแขน 1.26mm • สาย I2C 4 เส้น • สาย VBAT Sense • สกรูสแตนเลส M2×10mm 4 ตัว',
    pinout: 'กดสายมอเตอร์ลงในร่องบนแขนทั้ง 4 ข้างแล้วลอดช่องโคนแขนขึ้นมาบัดกรีเข้าบอร์ด',
    tips: 'บัดกรีสายตรงเข้าแผง Perfboard เสมอเพื่อความเบาและกันหลุดจากแรงสั่นสะเทือน',
    cameraTarget: [0, 14, 10],
    cameraPos: [72, 38, 82],
  },
};

export const WIRING_CONNECTIONS = [
  { signal: 'M1 PWM (หน้าซ้าย CW)', espPin: 'D1 (GPIO 3)', target: 'MOSFET Q1 Gate (+10kΩ ลง GND)', color: '#f97316' },
  { signal: 'M2 PWM (หน้าขวา CCW)', espPin: 'D2 (GPIO 4)', target: 'MOSFET Q2 Gate (+10kΩ ลง GND)', color: '#38bdf8' },
  { signal: 'M3 PWM (หลังซ้าย CCW)', espPin: 'D3 (GPIO 5)', target: 'MOSFET Q3 Gate (+10kΩ ลง GND)', color: '#38bdf8' },
  { signal: 'M4 PWM (หลังขวา CW)', espPin: 'D10 (GPIO 10)', target: 'MOSFET Q4 Gate (+10kΩ ลง GND)', color: '#f97316' },
  { signal: 'I2C SDA (IMU + VL53L0X)', espPin: 'D4 (GPIO 6)', target: 'MPU6050 SDA + (เสริม) VL53L0X SDA', color: '#eab308' },
  { signal: 'I2C SCL (IMU + VL53L0X)', espPin: 'D5 (GPIO 7)', target: 'MPU6050 SCL + (เสริม) VL53L0X SCL', color: '#22c55e' },
  { signal: 'วัดไฟแบต Real-time (VBAT)', espPin: 'D0 (GPIO 2)', target: 'จุดกลาง R 100kΩ (+3.7V) / R 100kΩ (GND) + Cap 0.1µF', color: '#a855f7' },
  { signal: 'Nav LEDs (ไฟนำร่อง/เตือนแบต)', espPin: 'D7 (GPIO 20)', target: '3× LED ผ่าน R 220Ω → GND', color: '#e0f2fe' },
  { signal: 'ไฟเลี้ยงบอร์ด & ชาร์จ 1S', espPin: 'BAT+ / BAT- (ใต้บอร์ด)', target: 'จั๊มสายเล็กจากรางหลัก +3.7V / GND (ห้ามดึงไฟมอเตอร์ผ่าน XIAO)', color: '#ef4444' },
  { signal: 'สายอากาศ Wi-Fi 2.4GHz', espPin: 'ขั้ว U.FL (มุมหน้าซ้าย)', target: 'เสียบสาย Coax ลอดช่องข้าง Canopy แปะลงหลุมบนหลังคา', color: '#94a3b8' },
];

export const SLICER_PROFILE_02MM = [
  { key: 'เครื่องพิมพ์ / หัวฉีด', val: 'Creality Ender-3 V3 Mega (420×420mm) • 0.2 mm Nozzle • Hyper PLA' },
  { key: 'Layer Height', val: '0.10 – 0.12 mm (First Layer 0.14 mm เพื่อการยึดเกาะฐาน)' },
  { key: 'Line Width (ความกว้างเส้น)', val: '0.20 – 0.22 mm (เปิด Arachne Wall Generator)' },
  { key: 'Wall Loops (ผนัง)', val: '5 – 6 รอบ (ได้ผนังตัน 1.1–1.25 mm เต็มความหนาซี่รังผึ้งและเบ้ามอเตอร์)' },
  { key: 'Top / Bottom Shells', val: '6 ชั้น / 5 ชั้น' },
  { key: 'Sparse Infill', val: '15% Gyroid (เบาและซับแรงสั่นสะเทือนดีที่สุด)' },
  { key: 'Support (โครงรองรับ)', val: 'OFF (ปิด 100% — ทุกชิ้นวางเรียบ Z=0 มุมไต่ ≤ 44° ไร้คานลอย)' },
  { key: 'ขนาดงานพิมพ์รวมทั้งแผ่น', val: '198.4 × 190.8 × 15.8 mm (พิมพ์จบในครั้งเดียวกลางฐาน 420×420mm สบายๆ)' },
  { key: 'น้ำหนักชิ้นงานพิมพ์รวม', val: '~17.0 g รวมการ์ด 4 วง (หรือ ~11.5 g เมื่อถอดการ์ดออก)' },
];
