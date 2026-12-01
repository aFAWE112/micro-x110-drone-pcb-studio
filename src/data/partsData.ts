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
    name: 'Filleted Honeycomb Unibody X-Frame (0.2mm)',
    nameTh: 'โครงหลักยูนิบอดี้ลายรังผึ้ง (Manifold 0.2mm)',
    category: '3D Print • Part 1/4',
    priceThb: 14,
    weightG: 7.6,
    qty: '1 ชิ้น (Hyper PLA • 6.74 cm³)',
    spec: 'Fillet โค้งรับแรง R3.8mm ทุกมุมแขน • ร่องฝังสายมอเตอร์ 1.26mm • เบ้า Ø 8.54mm (มี Chamfer กันตีนช้าง 0.38mm) • รูสกรู M2 Ø 1.76mm ทะลุเสา 4 มุม',
    pinout: 'มีช่องลอดสายมอเตอร์ที่โคนแขน 4 จุด + ช่องร้อยสายรัดแบต ±16.0mm + สัญลักษณ์ขีดบอกลำดับมอเตอร์ I–IV บนเฟรม',
    tips: 'วางหงายปกติบนฐานพิมพ์ (Z=0) เป็นเนื้อเดียวแบบ Watertight Manifold 100% (15,488 Triangles • 0 Open Edges) พิมพ์ Support: OFF ได้ทันที',
    cadBadge: 'Watertight • 15,488 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl',
    cameraTarget: [0, 14, 0],
    cameraPos: [138, 96, 148],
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
    name: 'Monocoque Roll-Cage Canopy + Nav LEDs',
    nameTh: 'ฝาครอบนิรภัย Monocoque Canopy + ไฟนำร่อง',
    category: '3D Print • Part 3/4',
    priceThb: 14,
    weightG: 1.8,
    qty: '1 ชิ้น (1.1g PLA) + 3× LED',
    spec: 'โครงถักเสาเอียง ≤ 34° แข็งแรงพิเศษ • ช่องระบายอากาศ IMU ทรงหกเหลี่ยม 3 ช่อง • เบ้ากดล็อกหลอด LED หน้าคู่ + ไฟท้าย Strobe • เว้นช่องเสียบ USB-C ด้านหลัง',
    pinout: 'LED หน้า 2 ดวง + ท้าย 1 ดวง ต่อผ่าน R 220Ω เข้าขา GPIO 12 (แยกชิ้นเลนส์ไฟออกจากไฟล์ STL 100%)',
    tips: 'ฐานล่างวางเรียบ Z=0 พร้อมรูสกรู M2 Counterbore 4 มุม ถอดเข้า-ออกง่าย ปกป้องบอร์ด ESP32 และเซนเซอร์ MPU6050 เวลากลับหัวตกพื้น',
    cadBadge: 'Watertight • 5,228 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl',
    cameraTarget: [0, 26, -4],
    cameraPos: [74, 60, 76],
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
    tips: 'ออกแบบใหม่ให้วางหงายฐานก้านติดแผ่นพิมพ์ Z=0 เต็มหน้า ไม่ต้องพิมพ์สะพานลอยอากาศ พิมพ์ Support: OFF ได้คมชัดแข็งแรงกว่าเดิมมาก',
    cadBadge: 'Watertight • 22,032 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl',
    cameraTarget: [25, 30, -25],
    cameraPos: [120, 88, 115],
    optional: true,
  },
  esp32: {
    id: 'esp32',
    name: 'ESP32-S2 Mini Flight Controller',
    nameTh: 'บอร์ดควบคุม ESP32-S2 Mini (Wi-Fi FC)',
    category: 'Controller',
    priceThb: 85,
    weightG: 3.4,
    qty: '1 บอร์ด',
    spec: 'Xtensa LX7 240MHz • Wi-Fi Web Flight Deck & PID Tuner • PWM 20kHz 10-bit • ลูปทรงตัว 250Hz',
    pinout: 'PWM: GPIO 3, 5, 7, 9 (M1–M4) • I2C: GPIO 8 (SDA), GPIO 11 (SCL) • Nav LED: GPIO 12',
    tips: 'อัปโหลดเฟิร์มแวร์ในโฟลเดอร์ firmware/micro_x110_fc แล้วต่อ Wi-Fi ชื่อ MICRO-X110-DRONE เปิดเบราว์เซอร์ไปที่ 192.168.4.1 เพื่อควบคุมและจูน PID สดได้เลย',
    cameraTarget: [0, 24, 0],
    cameraPos: [58, 54, 60],
  },
  mpu6050: {
    id: 'mpu6050',
    name: 'MPU6050 (GY-521) 6-Axis IMU',
    nameTh: 'เซนเซอร์ทรงตัว MPU6050 + โฟมซับแรงสั่น 3M',
    category: 'Sensor',
    priceThb: 45,
    weightG: 1.9,
    qty: '1 โมดูล',
    spec: '3-Axis Gyro + 3-Axis Accel • I2C 400kHz • DLPF 42Hz Hardware Filter + Complementary Filter',
    pinout: 'VCC → 3V3 (แดง) • GND → GND (ดำ) • SDA → GPIO 8 (เหลือง) • SCL → GPIO 11 (เขียว)',
    tips: 'วางกึ่งกลางลำ (CoG) ยึดด้วยเทปโฟม 3M หนา 2 มม. เพื่อกรองความถี่สั่นสะเทือนจากมอเตอร์ 50,000 RPM ก่อนเข้าตัวชิป MEMS',
    cameraTarget: [0, 28, 0],
    cameraPos: [48, 50, 48],
  },
  perfboard: {
    id: 'perfboard',
    name: 'MOSFET 4-Ch Driver & Power Shield',
    nameTh: 'แผงวงจรขับมอเตอร์ 4 ช่อง (MOSFET + Cap 470µF)',
    category: 'Power & Driver',
    priceThb: 45,
    weightG: 4.8,
    qty: '1 แผง (32×34 มม.)',
    spec: '4× SI2302 MOSFET (2.5A) • 4× 1N5819 Schottky Diode • 4× 10kΩ Pull-down • 1× 470µF 10V Low-ESR Cap',
    pinout: 'Gate ← PWM + 10kΩ ลง GND • Drain ← Motor(-) • Source ← GND • 1N5819 คร่อมขั้วมอเตอร์กลับขั้ว (แถบเงินเข้า +3.7V)',
    tips: 'เดินรางทองแดงใต้บอร์ดสำหรับไฟ +3.7V และ GND ให้หนา และเช็กด้วยมัลติมิเตอร์โหมด Continuity ไม่ให้ +3.7V ช็อต GND ก่อนเสียบแบตจริง',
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
    spec: 'Ø 8.5×20mm • 3.7V ~50,000 RPM • แกน 1.0mm • แรงยกรวม ~124g • ช่องระบายอากาศด้านข้างเบ้า',
    pinout: 'CW (M1 หน้าซ้าย, M4 หลังขวา): สายแดง(+)/น้ำเงิน(-) • CCW (M2 หน้าขวา, M3 หลังซ้าย): สายขาว(+)/ดำ(-)',
    tips: 'เบ้า Ø 8.54mm ออกแบบมีปากกรวย 45° ด้านบนและลบคมกันตีนช้างด้านล่าง สวมมอเตอร์แน่นพอดีโดยไม่บีบปลอกอลูมิเนียมบุบ',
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
    tips: 'ขอบใบพัดด้านที่ยกสูง (Leading Edge) ต้องหันไปทางทิศที่หมุนเพื่อกดลมลงพื้น ถอดใบพัดออกทุกครั้งขณะแฟลชโค้ดบนโต๊ะ',
    cameraTarget: [0, 32, 0],
    cameraPos: [92, 72, 92],
  },
  battery: {
    id: 'battery',
    name: '1S 3.7V 600mAh 30C LiPo + Charger',
    nameTh: 'แบต LiPo 1S 3.7V 600mAh 30C + สายชาร์จ USB',
    category: 'Power',
    priceThb: 135,
    weightG: 13.8,
    qty: '1 ก้อน + ที่ชาร์จ USB',
    spec: '36×24.4×7.4mm • จ่ายกระแสต่อเนื่อง 30C (18A) • ปลั๊ก PH2.0 + สายรัดซิลิโคน/ตีนตุ๊กแก',
    pinout: 'สายแดง (+3.7V–4.2V) และสายดำ (GND) เสียบเข้าปลั๊ก PH2.0 ด้านหลังแผงวงจร',
    tips: 'ต้องใช้แบตเกรดโดรน 25C–30C ขึ้นไปเท่านั้น (ห้ามใช้แบตลำโพงบลูทูธ 1C) และอย่าบินจนแรงดันตกต่ำกว่า 3.3V',
    cameraTarget: [0, 6, 0],
    cameraPos: [82, 16, 86],
  },
  wiring: {
    id: 'wiring',
    name: 'Silicone Wiring Harness & M2 Hardware',
    nameTh: 'ชุดสายไฟซิลิโคนเดินในร่องแขน + สกรู M2',
    category: 'Wiring & Hardware',
    priceThb: 25,
    weightG: 1.6,
    qty: '1 ชุด (สาย 26–30 AWG + 4× M2×10mm)',
    spec: 'สายมอเตอร์เดินฝังในร่องแขน 1.26mm • สาย I2C 4 เส้น • สายแบต 22AWG + PH2.0 • สกรูสแตนเลส M2×10mm 4 ตัว',
    pinout: 'กดสายมอเตอร์ลงในร่องบนแขนทั้ง 4 ข้างแล้วลอดช่องโคนแขนขึ้นมาบัดกรีเข้าบอร์ด ช่วยกันใบพัดตีสายไฟ 100%',
    tips: 'บัดกรีสายเข้าแผง Perfboard โดยตรง ไม่ใช้สายดูปองท์เสียบ เพื่อความเบาและไม่หลุดกลางอากาศ',
    cameraTarget: [0, 14, 10],
    cameraPos: [72, 38, 82],
  },
};

export const WIRING_CONNECTIONS = [
  { signal: 'M1 PWM (หน้าซ้าย CW)', espPin: 'GPIO 3', target: 'MOSFET Q1 Gate (+10kΩ ลง GND)', color: '#f97316' },
  { signal: 'M2 PWM (หน้าขวา CCW)', espPin: 'GPIO 5', target: 'MOSFET Q2 Gate (+10kΩ ลง GND)', color: '#38bdf8' },
  { signal: 'M3 PWM (หลังซ้าย CCW)', espPin: 'GPIO 7', target: 'MOSFET Q3 Gate (+10kΩ ลง GND)', color: '#38bdf8' },
  { signal: 'M4 PWM (หลังขวา CW)', espPin: 'GPIO 9', target: 'MOSFET Q4 Gate (+10kΩ ลง GND)', color: '#f97316' },
  { signal: 'I2C SDA (ข้อมูล IMU)', espPin: 'GPIO 8', target: 'MPU6050 SDA (สายสีเหลือง)', color: '#eab308' },
  { signal: 'I2C SCL (นาฬิกา IMU)', espPin: 'GPIO 11', target: 'MPU6050 SCL (สายสีเขียว)', color: '#22c55e' },
  { signal: 'Nav LEDs (ไฟนำร่อง/สถานะ)', espPin: 'GPIO 12', target: '3× LED ผ่าน R 220Ω → GND', color: '#e0f2fe' },
  { signal: 'ไฟเลี้ยง 3.3V', espPin: '3V3 Out', target: 'MPU6050 VCC (สายสีแดง)', color: '#ef4444' },
  { signal: 'ไฟแบตเตอรี่ +3.7V', espPin: 'VBUS / 5V', target: 'ขั้วบวกมอเตอร์ 4 ตัว + Cap 470µF (+) + ไดโอด Cathode', color: '#dc2626' },
  { signal: 'กราวด์ร่วม (GND)', espPin: 'GND', target: 'MOSFET Source 4 ตัว + Cap (-) + MPU6050 GND + แบต (-)', color: '#94a3b8' },
];

export const SLICER_PROFILE_02MM = [
  { key: 'หัวฉีด / วัสดุ', val: '0.2 mm Nozzle • Hyper PLA (1.24 g/cm³)' },
  { key: 'Layer Height', val: '0.10 – 0.12 mm (First Layer 0.14 mm เพื่อการยึดเกาะฐาน)' },
  { key: 'Line Width (ความกว้างเส้น)', val: '0.20 – 0.22 mm (Arachne Wall Generator: ON)' },
  { key: 'Wall Loops (ผนัง)', val: '5 – 6 รอบ (ได้ผนังตัน 1.1–1.25 mm เต็มความหนาซี่รังผึ้งและเบ้ามอเตอร์)' },
  { key: 'Top / Bottom Shells', val: '6 ชั้น / 5 ชั้น' },
  { key: 'Sparse Infill', val: '15% Gyroid (เบาและซับแรงสั่นสะเทือนดีที่สุด)' },
  { key: 'Support (โครงรองรับ)', val: 'OFF (ปิด 100% — ทุกชิ้นวางเรียบ Z=0 มุมไต่ ≤ 44° ไร้คานลอย)' },
  { key: 'ขนาดงานพิมพ์รวมทั้งแผ่น', val: '198.4 × 190.8 × 15.9 mm (พิมพ์จบในครั้งเดียวได้ทั้งเครื่องฐาน 220mm และ 256mm)' },
  { key: 'น้ำหนักชิ้นงานพิมพ์รวม', val: '~16.8 g รวมการ์ด 4 วง (หรือ ~11.3 g เมื่อถอดการ์ดออกบินคล่องตัว)' },
];
