import { CAD_LAYOUT } from '../cad/manifoldParts';

export const DRONE_SPECS = {
  wheelbase: CAD_LAYOUT.wheelbaseMm, // 110 mm diagonal motor-to-motor
  armHalfSpan: CAD_LAYOUT.armHalfSpanMm, // 38.89087 mm = 55 * cos(45 deg)
  propDiameter: CAD_LAYOUT.propDiameterMm, // 55 mm
  motorDiameter: 8.5, // mm
  motorLength: 20.0, // mm
  maxThrustPerMotorG: 31, // ~31g per 8520 @ 3.7V with 55mm prop => ~124g total
  mtowWarnG: 72, // Amber warning threshold
  mtowLimitG: 80, // Red MTOW limit
  budgetTargetThb: 600,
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
    name: 'Filleted Honeycomb X-Frame + VL53L0X Prow (0.2mm)',
    nameTh: 'โครงหลักยูนิบอดี้ลายรังผึ้ง + แท่น VL53L0X',
    category: '3D Print • Part 1/4',
    priceThb: 14,
    weightG: 7.7,
    qty: '1 ชิ้น (7.66g Hyper PLA • 6.84 cm³)',
    spec: 'Fillet โค้ง R3.8mm ทุกโคนแขน • ร่องฝังสายมอเตอร์ 1.26mm • เบ้า Ø 8.60mm (ลบคมกันตีนช้าง 0.38mm) • แท่นยึด VL53L0X บนหัวจมูก (z=15.9mm) พร้อมช่องแสง Ø 5.2mm • รูร้อยสกรู M2 ทะลุ Ø 2.20mm',
    pinout: 'ช่องลอดสายมอเตอร์ 4 จุด (พ้นเสาสกรู >3mm) + ช่องร้อยสายรัดแบต ±16.0mm + ช่องสาย I2C หน้าลำ + ขีดบอกลำดับมอเตอร์ I–IV',
    tips: 'วางหงายปกติบนฐานพิมพ์ (Z=0) เป็นเนื้อเดียวแบบ Watertight Manifold 100% (15,008 Tris • 0 Open Edges • 0.00mm² Overhang) พิมพ์ Support: OFF ได้ทันที',
    cadBadge: 'Watertight • 15,008 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl',
    cameraTarget: [0, 17, 0],
    cameraPos: [142, 102, 152],
  },
  skidCradle: {
    id: 'skidCradle',
    name: 'Captive-Nut A-Frame Skid & LiPo Cage (0.2mm)',
    nameTh: 'โครงยึดแบตฝังน็อตหกเหลี่ยม M2 + ขาตั้ง A-Frame 42°',
    category: '3D Print • Part 2/4',
    priceThb: 5,
    weightG: 2.5,
    qty: '1 ชิ้น (2.50g Hyper PLA • 2.23 cm³)',
    spec: 'ช่องฝังน็อตหกเหลี่ยม DIN 934 M2 (AF 4.28mm) 4 มุม (เกลียวโลหะถอดซ่อมไม่รูด!) • ช่องแบตกว้าง 26.6mm × สูง 8.0mm (กันชนหน้า Y=+20mm) • ขาตั้งคู่ A-Frame ≤ 42° ไร้คานลอย',
    pinout: 'กดน็อตหกเหลี่ยม M2 4 ตัวเข้าหลุมก่อนประกบใต้โครงหลัก แล้วขันสกรู M2×10mm จากด้านบน Canopy ลงมาล็อกแน่น',
    tips: 'ไฟล์ STL พลิกคว่ำหน้าแปลนเรียบติดฐาน Z=0 ให้แล้ว ขาตั้งคู่ A-Frame และช่องระบายเพชร 45° พิมพ์ Support: OFF เนียนกริบ (4,302 Tris)',
    cadBadge: 'Watertight • 4,302 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl',
    cameraTarget: [0, 7, 0],
    cameraPos: [92, 26, 102],
  },
  canopy: {
    id: 'canopy',
    name: 'Wishbone Aero Canopy + U.FL Roof Deck (0.2mm)',
    nameTh: 'ฝาครอบ Wishbone Canopy + หลุมเสา U.FL + 3× LED',
    category: '3D Print • Part 3/4',
    priceThb: 14,
    weightG: 2.3,
    qty: '1 ชิ้น (1.72g PLA) + 3× LED & 3× R220Ω',
    spec: 'สูงรวม 39.40mm (ช่องภายในสูง 18mm พ้นหัวพิน MPU6050 100%) • หลุมเสา U.FL 20.0×7.4mm + ร่อง Coax ซ้าย (-11.6, 0.6) • รู Hardpoint หลังคา 4 มุม (±10.8, +7.0/-6.2) ใช้สกรู M2×4mm ร่วมกันทั้ง 5A/5B/5C',
    pinout: 'LED หน้า 2 ดวง + ท้าย 1 ดวง แต่ละดวงต้องผ่าน R 220Ω แยกตัวละ 1 ตัว เข้าขา D7 (GPIO 20) — ปิดอัตโนมัติเมื่อเปิด TF-Luna UART RX บน D7',
    tips: 'ไฟล์ STL วางคว่ำบนหลังคาเรียบ Z=0 ให้แล้ว จึงพิมพ์หลังคาและบอส 4 มุมได้แบบ Support: OFF 100% (8,562 Tris)',
    cadBadge: 'Watertight • 8,562 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl',
    cameraTarget: [0, 32, -2],
    cameraPos: [78, 68, 82],
    optional: true,
  },
  guards: {
    id: 'guards',
    name: '360° 12-Arch Gothic-Truss Prop Guards (4×)',
    nameTh: 'การ์ดกันใบพัด 360° โครงโค้ง 12-Arch Gothic (4 วง)',
    category: '3D Print • Part 4/4',
    priceThb: 7,
    weightG: 6.4,
    qty: '1 ชุด 4 วง (6.42g Hyper PLA • 5.74 cm³)',
    spec: 'ระยะห่างใบพัด 55mm กว้างถึง 2.0mm รอบวง (R_in 29.50mm) • ผนังวงแหวน 0.92mm (5 รอบหัว 0.2mm) • โครงโค้ง 12 ซุ้ม Gothic ≤ 43° ไร้สะพานลอยอากาศ • คอ C-Clip สแน็ปพอดีบ่าเบ้ามอเตอร์',
    pinout: 'กดสแน็ปเข้ากับสันล็อก (Snap Bead) ด้านบนของเบ้ามอเตอร์ 8520 ทั้ง 4 มุม ถอดออกได้โดยไม่ต้องใช้เครื่องมือ (ถอดออกได้ TWR 2.13 : 1)',
    tips: 'วางหงายฐานเรียบติดแผ่นพิมพ์ Z=0 เต็มหน้า พิมพ์ Support: OFF ได้ 0.00mm² Overhang (12,496 Tris)',
    cadBadge: 'Watertight • 12,496 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl',
    cameraTarget: [25, 32, -25],
    cameraPos: [122, 92, 118],
    optional: true,
  },
  camPod: {
    id: 'camPod',
    name: 'Part 5A • 14×14mm Nano FPV / AI Camera Pod',
    nameTh: 'ชุดเมาท์กล้อง FPV / AI Cam (14×14mm • มุมเงย 0–25°)',
    category: 'Modular Payload • Part 5A',
    priceThb: 390,
    weightG: 5.2,
    qty: '1 Pod (1.48g PLA) + กล้อง Nano ~3.7g',
    spec: 'ขันสกรู M2×4mm 4 ตัวเข้าหลังคา Canopy (±10.8, +7.0/-6.2) เว้นช่องโล่งเหนือเสา U.FL + สาย Coax 100% • รองรับกล้อง 14×14mm (C02/C03/Caddx Ant / XIAO S3 Sense) ปรับมุมเงยได้ 0–25°',
    pinout: 'ดึงไฟ +3.7V / GND จากพอร์ต UART/AUX-EXP ด้านขวาของ Perfboard (หรือเชื่อม UART D6/D7 สำหรับกล้อง AI)',
    tips: 'พิมพ์หงายหน้าฐานเรียบ Z=0 แบบ Support: OFF (976 Tris) • แนะนำถอดการ์ดใบพัดออกหากบินคล่องตัว (น้ำหนักรวม ~63.5g, TWR ~1.95 : 1)',
    cadBadge: 'Watertight • 976 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part5A_CameraPod_14mm_02mm.stl',
    cameraTarget: [0, 50, -3],
    cameraPos: [76, 74, -84],
    optional: true,
  },
  lidarPod: {
    id: 'lidarPod',
    name: 'Part 5B • Forward LiDAR Pod (TF-Luna / VL53L5CX)',
    nameTh: 'ชุดเมาท์ LiDAR กันชนหน้า (TF-Luna 35×21mm / VL53L5CX)',
    category: 'Modular Payload • Part 5B',
    priceThb: 450,
    weightG: 7.9,
    qty: '1 Pod (2.85g PLA) + โมดูล TF-Luna ~5.0g',
    spec: 'โพรงภายใน 35.6×21.8×13.7mm พอดี Benewake TF-Luna ของจริง • ช่องเลนส์คู่หยดน้ำ 45° Ø 10.2mm (±8.5mm) + ช่องกลางสำหรับ VL53L5CX 8×8 • ขันสกรู M2×4mm 4 มุม เว้นช่องเสา U.FL + Coax',
    pinout: 'VL53L5CX เสียบ I2C-EXP (D0 SDA / D5 SCL) • TF-Luna เสียบ UART-EXP แบบไขว้สาย: TF-Luna TX → D7 (GPIO 20), TF-Luna RX → D6 (GPIO 21) แล้วเปิด #define ENABLE_TFLUNA_LIDAR (ปิด Nav LEDs บน D7 อัตโนมัติ และห้ามเปิดคู่กับ Aux Servo บน D6)',
    tips: 'พิมพ์หงายฐานเรียบ Z=0 Support: OFF (1,318 Tris) • ติด TF-Luna แนะนำถอดการ์ดใบพัดออกเพื่อให้ได้ TWR ~1.87 : 1',
    cadBadge: 'Watertight • 1,318 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part5B_LidarPod_TFLuna_VL53L5CX_02mm.stl',
    cameraTarget: [0, 48, -2],
    cameraPos: [84, 74, -90],
    optional: true,
  },
  universalDeck: {
    id: 'universalDeck',
    name: 'Part 5C • Universal M2 Grid Payload Sled (28×23mm)',
    nameTh: 'ฐานอเนกประสงค์ Universal M2 Grid (ระยะตาราง 5/10mm)',
    category: 'Modular Payload • Part 5C',
    priceThb: 4,
    weightG: 1.0,
    qty: '1 ชิ้น (1.04g Hyper PLA • 0.93 cm³)',
    spec: 'แผ่นอเนกประสงค์ 28.4×23.4mm ยกสูง 2.5mm พ้นเสาอากาศ U.FL • เจาะรูตาราง M2 9 จุดระยะ 5mm/10mm (3×3) + ช่องรัดเคเบิลไทร์ 4 ด้าน • บ่าฝังหัวสกรู M2×4mm ใช้สกรูชุดเดียวกับ 5A/5B',
    pinout: 'ติด GPS จิ๋ว, บารอมิเตอร์ BMP280 (I2C-EXP D0/D5), Buzzer หรือ Sub-Micro Servo (D6 PWM 50Hz • เปิด #define ENABLE_AUX_SERVO)',
    tips: 'ไฟล์ STL พลิกคว่ำแผ่นเรียบลง Z=0 ไว้ให้แล้ว พิมพ์ Support: OFF ใช้เวลาไม่ถึง 15 นาที (2,832 Tris)',
    cadBadge: 'Watertight • 2,832 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part5C_UniversalDeck_02mm.stl',
    cameraTarget: [0, 44, 0],
    cameraPos: [72, 72, 72],
    optional: true,
  },
  omniLidarPod: {
    id: 'omniLidarPod',
    name: 'Part 5D • 360° Omni DToF LiDAR Pod (LDROBOT LD19 / D300)',
    nameTh: 'แท่นเมาท์ LiDAR รอบทิศทาง 360° (LDROBOT LD19 / D300)',
    category: 'Modular Payload • Part 5D',
    priceThb: 890,
    weightG: 49.9,
    qty: '1 Pod (2.93g PLA) + โมดูล LD19/D300 47.0g',
    spec: 'แท่น 38.6×38.6×5.0mm ฝังซี่เสริมแรงใต้ฐาน (H-Frame + 4 Gussets) • รูยึด 4× M2.5 ระยะ 30×30mm (±15mm) • ช่องลมเหนือเสา U.FL สูง 3.05mm + ช่องลอดสาย JST-GH ท้ายลำ • ยกแนวเลเซอร์ 360° สูง z=63.4mm พ้นใบพัดและฝาครอบรอบทิศ 100%',
    pinout: 'ต่อพอร์ต UART/AUX-EXP: LD19 TX → D7 (GPIO 20 • UART1 RX 230400 bps, CRC-8 47B packet), GND → GND, VCC 5V (จาก 5V Boost Mini 300mA จากรางแบต +3.7V) • เปิด #define ENABLE_OMNI_LIDAR ใน config.h (ปิด Nav LED D7 อัตโนมัติ)',
    tips: 'ไฟล์ STL คว่ำหน้าแปลนเรียบลง Z=0 พิมพ์ Support: OFF ได้ 0.00mm² Overhang (2,724 Tris • 2.93g) • ⚠ น้ำหนัก LD19 (47g) เกิน MTOW ของมอเตอร์ 8520 ต้องอัปเกรดเป็นมอเตอร์บรัชเลส 1103 8000KV + แบต 1S 650mAh LiHV (ทดลองบินจริงได้ทันทีใน Simulator สถานการณ์ที่ 7!)',
    cadBadge: 'Watertight • 2,724 Tris • 0 Open Edges',
    stlFile: 'stl/MICRO-X110_Part5D_Omni360LidarPod_LD19_02mm.stl',
    cameraTarget: [0, 62, 0],
    cameraPos: [108, 92, 114],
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
    spec: 'RISC-V 160MHz • 17.5×21mm • วางหันช่อง USB-C ไปด้านหลังลำ • Wi-Fi Web PID & Mode-2 Dual-Stick • 20kHz 10-bit PWM • ชาร์จ 1S LiPo ผ่าน USB-C (BAT+/BAT-)',
    pinout: 'Boot-Safe Pinout: M1=D4(6), M2=D2(4), M3=D3(5), M4=D10(10) • I2C: D0(2 SDA), D5(7 SCL) • VBAT: D1(3) • UART TX/Servo: D6(21) • Nav LED/UART RX: D7(20) • D8/D9 ว่าง',
    tips: 'เสียบขั้ว U.FL ร้อยผ่านร่องซ้าย Canopy แปะหลุม 20.0×7.4mm บนหลังคา และจั๊มไฟเส้นเล็กเข้า BAT+/BAT- ใต้บอร์ด (ห้ามดึงกระแสมอเตอร์ผ่านบอร์ด XIAO)',
    cameraTarget: [0, 28, 2],
    cameraPos: [58, 56, 60],
  },
  mpu6050: {
    id: 'mpu6050',
    name: 'MPU6050 (GY-521) 6-Axis IMU',
    nameTh: 'เซนเซอร์ทรงตัว MPU6050 + โฟมซับสั่น 3M',
    category: 'Sensor (Owned)',
    priceThb: 0,
    weightG: 1.9,
    qty: '1 โมดูล (มีแล้ว)',
    spec: '3-Axis Gyro + 3-Axis Accel • I2C 400kHz • DLPF 42Hz + Complementary Filter • ตัวต้านทาน Pull-up 4.7kΩ บนบอร์ดช่วยดึงขา Strapping D0 (GPIO 2) ให้ HIGH ตอนบูตอัตโนมัติ!',
    pinout: 'VCC → 3V3 (แดง) • GND → GND (ดำ) • SDA → D0/GPIO 2 (เหลือง) • SCL → D5/GPIO 7 (เขียว)',
    tips: 'วางกึ่งกลางลำเหนือตัว XIAO บนเทปโฟม 3M หนา 2 มม. ให้ลูกศร +Y ชี้ด้านหน้า (-Z) และ +X ชี้ด้านขวา (+X) • ฝา Canopy สูงพอดีทั้งพินตรงและพินงอ 90°',
    cameraTarget: [0, 30, 1],
    cameraPos: [50, 52, 50],
  },
  vl53l0x: {
    id: 'vl53l0x',
    name: 'VL53L0X ToF Laser Altitude Sensor (Optional)',
    nameTh: 'เซนเซอร์เลเซอร์ล็อกความสูง VL53L0X (อัปเกรดเสริม)',
    category: 'Future Upgrade',
    priceThb: 75,
    weightG: 1.1,
    qty: '1 โมดูล (เสริมอนาคต)',
    spec: 'Time-of-Flight Laser 940nm • วัดความสูงจากพื้น 30–1200mm แม่นยำ ±3% • แชร์บัส I2C เดียวกับ MPU6050 (Addr 0x29) • ยึดบนแท่นหัวจมูก MainFrame (z=15.9mm)',
    pinout: 'VCC → 3V3 • GND → GND • SDA → D0 (GPIO 2) • SCL → D5 (GPIO 7) แล้วเปิด #define ENABLE_VL53L0X_ALTHOLD ใน config.h',
    tips: 'วางหันเลนส์ชี้ลงพื้นผ่านช่อง Ø 5.2mm บนหัวจมูกเฟรมหลัก ขันยึดด้วยสกรู M2 2 จุด ใช้คุม Altitude Hold PID ในโหมด Auto Hover',
    cameraTarget: [0, 16, -23],
    cameraPos: [44, 34, -58],
    optional: true,
  },
  perfboard: {
    id: 'perfboard',
    name: 'MOSFET 4-Ch Driver + VBAT Divider + Expansion Shield',
    nameTh: 'แผงขับมอเตอร์ 4 ช่อง + วงจรวัดแบต D1 + พอร์ตขยาย',
    category: 'Power & Driver',
    priceThb: 25,
    weightG: 4.8,
    qty: '1 แผง (32×34 มม.)',
    spec: '4× SI2302 MOSFET (2.5A) • 4× 1N5819 • 4× 10kΩ • Cap 470µF 10V • 2× 100kΩ + 0.1µF VBAT Divider → D1 • พอร์ตซ้าย I2C-EXP (3V3/GND/D0/D5) • พอร์ตขวา UART/AUX-EXP (+3.7V/GND/D6/D7)',
    pinout: 'Q1–Q4 Gate ← D4/D2/D3/D10 (+10kΩ→GND) • Drain ← Motor(-) • Source ← GND • จุดกลาง R 100kΩ/100kΩ → D1 (GPIO 3)',
    tips: 'วางขั้ว 1N5819 หันแถบเงินเข้า +3.7V เสมอ จัดขาอุปกรณ์ให้อยู่ในกรอบ X ≤ ±12.5mm และเช็กขา D1 ด้วยมัลติมิเตอร์ต้องได้ครึ่งหนึ่งของแรงดันแบต (~1.9–2.1V)',
    cameraTarget: [0, 20, 0],
    cameraPos: [62, 48, 62],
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
    pinout: 'CW (M1 หน้าซ้าย D4, M4 หลังขวา D10): แดง(+)/น้ำเงิน(-) • CCW (M2 หน้าขวา D2, M3 หลังซ้าย D3): ขาว(+)/ดำ(-)',
    tips: 'สวมลงเบ้า Ø 8.60mm ที่มีปากกรวยนำร่องด้านบนและลบคมกันตีนช้างด้านล่าง แน่นพอดีมือโดยปลอกอลูมิเนียมไม่บุบ',
    cameraTarget: [38, 19, -38],
    cameraPos: [84, 46, 24],
  },
  propellers: {
    id: 'propellers',
    name: '4× 55mm High-Thrust Propellers',
    nameTh: 'ใบพัดขนาด 55 มม. (2 CW + 2 CCW)',
    category: 'Propulsion',
    priceThb: 35,
    weightG: 1.6,
    qty: '4 ใบ (แนะนำซื้อ 2 ชุดสำรอง)',
    spec: 'Ø 55mm • รูแกน 1.0mm • หน้าคู่สีส้ม (Hi-Vis) บอกทิศหัวลำ หลังคู่สีดำคาร์บอน • ขอบห่างการ์ด 2.0mm',
    pinout: 'M1(หน้าซ้าย D4) CW • M2(หน้าขวา D2) CCW • M3(หลังซ้าย D3) CCW • M4(หลังขวา D10) CW',
    tips: 'ขอบใบพัดด้านที่ยกสูง (Leading Edge) ต้องนำหน้าทิศหมุนเพื่อกดลมลงพื้น ถอดใบพัดออกทุกครั้งขณะทดสอบบนโต๊ะ',
    cameraTarget: [0, 34, 0],
    cameraPos: [92, 74, 92],
  },
  battery: {
    id: 'battery',
    name: '1S 3.7V 600mAh 30C LiPo (Charged via XIAO USB-C)',
    nameTh: 'แบต LiPo 1S 3.7V 600mAh 30C (ชาร์จผ่าน XIAO ได้เลย)',
    category: 'Power',
    priceThb: 100,
    weightG: 13.8,
    qty: '1 ก้อน (ชาร์จผ่าน XIAO USB-C)',
    spec: '36×24.4×7.4mm (ช่อง SkidCradle กว้าง 26.6 × สูง 8.0mm) • จ่ายกระแส 30C (18A) • ปลั๊ก PH2.0 (ห้ามใช้ 402030 1C บินจริง)',
    pinout: 'ต่อ +3.7V/GND เข้าปลั๊ก PH2.0 บนรางไฟหลัก Perfboard แล้วจั๊มสายเล็กเข้าแผ่น BAT+/BAT- ใต้ XIAO',
    tips: 'แจ้งเตือนแบตอ่อน < 3.45V (ห้าม Arm ใหม่) และตัดไฟฉุกเฉินอัตโนมัติเมื่อ < 3.15V ต่อเนื่อง 2 วินาที เพื่อถนอมเซลล์ LiPo',
    cameraTarget: [0, 7, 0],
    cameraPos: [82, 18, 86],
  },
  wiring: {
    id: 'wiring',
    name: 'PH2.0 Plug, M2×10mm + Captive Hex Nuts & Harness',
    nameTh: 'ปลั๊ก PH2.0 + น็อต M2×10mm & หกเหลี่ยม M2 + ชุดสายไฟ',
    category: 'Wiring & Hardware',
    priceThb: 15,
    weightG: 2.0,
    qty: '1 ชุด (4× M2×10mm + 4× DIN 934 M2 Hex Nuts)',
    spec: 'สายมอเตอร์เดินฝังร่องแขน 1.26mm • สาย I2C 4 เส้น • สาย VBAT Sense → D1 • สกรู M2×10mm 4 ตัว + น็อตหกเหลี่ยม DIN 934 M2 4 ตัว (และ M2×4mm 4 ตัวสำหรับ Part 5)',
    pinout: 'สอดน็อตหกเหลี่ยม M2 เข้าหลุม SkidCradle ก่อน แล้วขันสกรู M2×10mm จากบน Canopy ลงมายึดครบ 4 ชั้น',
    tips: 'บัดกรีสายตรงเข้าแผ่น Perfboard ด้วยสายซิลิโคนอ่อน 28–30AWG เพื่อลดแรงสั่นเข้าโฟม 3M ของ MPU6050',
    cameraTarget: [0, 17, 10],
    cameraPos: [72, 40, 82],
  },
};

export const WIRING_CONNECTIONS = [
  { signal: 'M1 PWM (หน้าซ้าย CW)', espPin: 'D4 (GPIO 6)', target: 'MOSFET Q1 Gate (+10kΩ ลง GND)', color: '#f97316' },
  { signal: 'M2 PWM (หน้าขวา CCW)', espPin: 'D2 (GPIO 4)', target: 'MOSFET Q2 Gate (+10kΩ ลง GND)', color: '#38bdf8' },
  { signal: 'M3 PWM (หลังซ้าย CCW)', espPin: 'D3 (GPIO 5)', target: 'MOSFET Q3 Gate (+10kΩ ลง GND)', color: '#38bdf8' },
  { signal: 'M4 PWM (หลังขวา CW)', espPin: 'D10 (GPIO 10)', target: 'MOSFET Q4 Gate (+10kΩ ลง GND)', color: '#f97316' },
  { signal: 'I2C SDA (IMU + VL53L0X • Boot-Safe)', espPin: 'D0 (GPIO 2)', target: 'MPU6050 SDA (มี Pull-up 4.7kΩ คงค่า HIGH ตอนบูต) + I2C-EXP', color: '#eab308' },
  { signal: 'I2C SCL (IMU + VL53L0X)', espPin: 'D5 (GPIO 7)', target: 'MPU6050 SCL + (เสริม) VL53L0X / I2C-EXP SCL', color: '#22c55e' },
  { signal: 'วัดไฟแบต Real-time (VBAT ADC)', espPin: 'D1 (GPIO 3)', target: 'จุดกลาง R 100kΩ (+3.7V) / R 100kΩ (GND) + Cap 0.1µF', color: '#a855f7' },
  { signal: 'UART1 TX / Aux Servo 50Hz (เลือกใช้อย่างเดียว)', espPin: 'D6 (GPIO 21)', target: 'UART/AUX-EXP: ต่อ TF-Luna RX หรือ Micro Servo PWM (ห้ามเปิดพร้อมกัน)', color: '#10b981' },
  { signal: 'Nav LEDs / UART1 RX (เลือกใช้อย่างเดียว)', espPin: 'D7 (GPIO 20)', target: '3× LED ผ่าน R 220Ω แยกตัวละ 1 ตัว → GND (ปิดอัตโนมัติเมื่อต่อ TF-Luna TX → D7)', color: '#e0f2fe' },
  { signal: 'ขาว่าง (Strapping Pins)', espPin: 'D8 / D9 (GPIO 8/9)', target: 'ไม่ใช้งาน (เว้นว่างเพื่อความปลอดภัยในการบูต 100%)', color: '#64748b' },
  { signal: 'ไฟเลี้ยงบอร์ด & ชาร์จ 1S', espPin: 'BAT+ / BAT- (ใต้บอร์ด)', target: 'จั๊มสายเล็กจากรางหลัก +3.7V / GND (ห้ามดึงไฟมอเตอร์ผ่าน XIAO)', color: '#ef4444' },
  { signal: 'สายอากาศ Wi-Fi 2.4GHz', espPin: 'ขั้ว U.FL (มุมหน้าซ้าย)', target: 'เสียบสาย Coax ลอดร่องซ้าย Canopy แปะลงหลุม 20.0×7.4mm บนหลังคา', color: '#94a3b8' },
];

export const WIRING_CONNECTIONS_BRUSHLESS = [
  { signal: 'M1 Signal (หน้าซ้าย CW • DShot/PWM)', espPin: 'D4 (GPIO 6)', target: '4-in-1 ESC แพด S1 → ขับ 3 เฟส U/V/W (3 สาย) เข้า 1103 M1', color: '#f97316' },
  { signal: 'M2 Signal (หน้าขวา CCW • DShot/PWM)', espPin: 'D2 (GPIO 4)', target: '4-in-1 ESC แพด S2 → ขับ 3 เฟส U/V/W (3 สาย) เข้า 1103 M2', color: '#38bdf8' },
  { signal: 'M3 Signal (หลังซ้าย CCW • DShot/PWM)', espPin: 'D3 (GPIO 5)', target: '4-in-1 ESC แพด S3 → ขับ 3 เฟส U/V/W (3 สาย) เข้า 1103 M3', color: '#22d3ee' },
  { signal: 'M4 Signal (หลังขวา CW • DShot/PWM)', espPin: 'D10 (GPIO 10)', target: '4-in-1 ESC แพด S4 → ขับ 3 เฟส U/V/W (3 สาย) เข้า 1103 M4', color: '#fbbf24' },
  { signal: 'สายมอเตอร์ 3 เฟส (×12 เส้น = 4×3)', espPin: 'ESC U / V / W', target: 'ส้ม(U) / ฟ้า(V) / เงิน(W) • กลับทิศหมุน: สลับคู่สายใดก็ได้ 2 จาก 3 เส้น หรือตั้งใน Bluejay (⚠ ห้ามใส่ไดโอด 1N5819!)', color: '#fb923c' },
  { signal: 'ไฟหลักแบตกระแสสูง (18–20AWG)', espPin: 'BT2.0 / A30', target: 'เข้าแพด BAT+ / GND ของ 4-in-1 ESC + Low-ESR Cap 330–470µF (แทน PH2.0 กันขั้วร้อน/ไฟตก)', color: '#dc2626' },
  { signal: 'I2C SDA (IMU + VL53L0X • Boot-Safe)', espPin: 'D0 (GPIO 2)', target: 'MPU6050 SDA (Pull-up 4.7kΩ คงค่า HIGH ตอนบูต) + I2C-EXP', color: '#eab308' },
  { signal: 'I2C SCL (IMU + VL53L0X)', espPin: 'D5 (GPIO 7)', target: 'MPU6050 SCL + (เสริม) VL53L0X / I2C-EXP SCL', color: '#22c55e' },
  { signal: 'วัดไฟแบต Real-time (VBAT ADC)', espPin: 'D1 (GPIO 3)', target: 'จุดกลาง R 100kΩ (+VBAT) / R 100kΩ (GND) + Cap 0.1µF', color: '#a855f7' },
  { signal: 'UART1 TX / Aux Servo 50Hz', espPin: 'D6 (GPIO 21)', target: 'UART/AUX-EXP: ต่อ TF-Luna / LD19 RX หรือ Micro Servo (เลือกใช้อย่างเดียว)', color: '#10b981' },
  { signal: 'Nav LEDs / UART1 RX', espPin: 'D7 (GPIO 20)', target: '3× LED แยก R 220Ω ดวงละตัว → GND (แชร์ขา UART1 RX ของ LiDAR)', color: '#e0f2fe' },
  { signal: 'ขาว่าง (Strapping Pins)', espPin: 'D8 / D9 (GPIO 8/9)', target: 'ไม่ใช้งาน (เว้นว่างเพื่อความปลอดภัยในการบูต 100%)', color: '#64748b' },
  { signal: 'ไฟเลี้ยงบอร์ด XIAO (แท็ปแยก)', espPin: 'BAT+ / BAT- (ใต้บอร์ด)', target: 'จั๊มสายเล็กจากรางหลัก 1S + Cap กรองไฟ (⚠ หากอัปเกรดเป็น 2S ต้องผ่าน 5V BEC ห้ามต่อตรง!)', color: '#ef4444' },
  { signal: 'สายอากาศ Wi-Fi 2.4GHz', espPin: 'ขั้ว U.FL (มุมหน้าซ้าย)', target: 'เสียบสาย Coax ลอดร่องซ้าย Canopy แปะลงหลุม 20.0×7.4mm บนหลังคา', color: '#94a3b8' },
];

export const SLICER_PROFILE_02MM = [
  { key: 'เครื่องพิมพ์ / หัวฉีด', val: 'Creality Ender-3 V3 Mega / 220×220 / 256×256mm • 0.2 mm Nozzle • Hyper PLA' },
  { key: 'Layer Height', val: '0.10 – 0.12 mm (First Layer 0.14 mm เพื่อการยึดเกาะฐาน)' },
  { key: 'Line Width (ความกว้างเส้น)', val: '0.20 – 0.22 mm (เปิด Arachne Wall Generator)' },
  { key: 'Wall Loops (ผนัง)', val: '5 – 6 รอบ (ได้ผนังตัน 0.92–1.25 mm เต็มความหนาซี่รังผึ้ง เบ้ามอเตอร์ และการ์ด 12 โค้ง)' },
  { key: 'Top / Bottom Shells', val: '6 ชั้น / 5 ชั้น' },
  { key: 'Sparse Infill', val: '15% Gyroid (เบาและซับแรงสั่นสะเทือนดีที่สุด)' },
  { key: 'Support (โครงรองรับ)', val: 'OFF (ปิด 100% — Part 2, 3, 5C พลิกคว่ำหน้าเรียบลง Z=0 ให้แล้ว มุมไต่ ≤ 44° ไร้คานลอย)' },
  { key: 'ขนาดงานพิมพ์ทั้งแผ่น', val: 'Core 7 ชิ้น (.STL): 200.2 × 193.1 × 19.8 mm • Full 10 ชิ้น (.3MF จัดกึ่งกลางฐาน 256): 200.2 × 212.5 × 21.4 mm' },
  { key: 'น้ำหนักชิ้นงานพิมพ์รวม', val: '~18.3 g รวมการ์ด 4 วง (หรือ ~11.9 g เมื่อถอดการ์ด / ~23.7 g รวมชุดต่อยอด 5A+5B+5C)' },
];
