# MICRO-X110 • DIY ≤600฿ Micro Drone (XIAO ESP32-C3 Edition • Manifold 3D CAD & 0.2mm STL)

โปรเจกต์โดรนจิ๋ว **Micro Brushed Quadcopter (Wheelbase 110 mm)** ขับเคลื่อนด้วยบอร์ด **Seeed Studio XIAO ESP32-C3 + สายอากาศ U.FL** ควบคุม จูน PID และดูแรงดันแบตเตอรี่ **Real-Time ผ่าน Wi-Fi บนสมาร์ตโฟน** ออกแบบโมเดล 3D ทุกชิ้นด้วย **Manifold 3D Solid CAD Kernel (C++/WASM)** ให้ปิดผิวสนิท 100% (**Watertight 2-Manifold • `0 Open Edges` • `0 Non-Manifold Edges`**) สำหรับหัวฉีดละเอียด **`0.2 mm` (Hyper PLA)** โดยวางเรียบติดฐาน `Z = 0` พิมพ์แบบ **ไม่ใช้ Support 100% (`Support: OFF`)**

| Interactive 3D Manifold CAD Studio (XIAO C3) | 1:1 Support-Free Slicer Build Plate (`198×191 mm`) |
| :---: | :---: |
| ![3D CAD Studio](docs/preview_cad_studio.png) | ![3D Print Plate](docs/preview_print_plate.png) |

---

## จุดเด่นเชิงวิศวกรรม (XIAO ESP32-C3 CAD & Firmware Highlights)

- **ออกแบบเฉพาะสำหรับ Seeed Studio XIAO ESP32-C3 + สายอากาศ U.FL:**
  - **ฝาครอบ `AeroCanopy` รุ่นใหม่:** หลังคาผาย 45° Support-Free พร้อม **หลุมฝังแผ่นเสาอากาศ U.FL (`20.8 × 8.0 × 0.42 mm`)** + ช่องร้อยสาย Coax ด้านซ้าย ช่วยยกเสาห่างจากกราวด์บอร์ด เพิ่มระยะ Wi-Fi และกันใบพัดเกี่ยวสาย 100%
  - **ช่องเซนเซอร์เลเซอร์ `VL53L0X` ชี้ลงพื้นใต้จมูกเฟรมหลัก:** เจาะช่องแสง `Ø 5.2 mm` พร้อมรูสกรู `M2` 2 จุดและช่องร้อยสาย I2C พ้นระยะแบตเตอรี่ 100% รองรับการต่อยอด **Altitude Hold (ล็อกความสูงอัตโนมัติ)**
  - **ชาร์จแบต LiPo 1S ผ่าน USB-C ของ XIAO ได้ในตัว:** เว้นช่องซุ้มหลัง Canopy ให้เสียบสาย USB-C แฟลชโค้ดหรือชาร์จแบตผ่านวงจร `BAT+ / BAT-` ของ XIAO ได้ทันทีโดยไม่ต้องถอดน็อต
- **100% Watertight Manifold CAD (`0.2 mm` Hyper PLA • `Support: OFF`):**
  - **Fillet โค้งรับแรง `R = 3.8 mm`** เชื่อมทุกโคนแขนและเบ้ามอเตอร์
  - **เบ้ามอเตอร์ผ่าบีบ `Ø 8.54 mm`** + กรวยนำร่องด้านบน `45°` (`0.70 mm`) + ลบคมกันตีนช้างด้านล่าง (`0.38 mm Elephant-Foot Relief`) + ช่องระบายอากาศข้างมอเตอร์ + บ่าล็อกการ์ดใบพัด (`Snap Bead`)
  - **ร่องฝังสายมอเตอร์กลางแขนกว้าง `1.26 mm`** ขนาบคานคู่ `Twin T-Ribs (0.84 mm)` + เสาบอร์ดเจาะรูสกรู `M2 Ø 1.76 mm` ทะลุจริง
  - **ขาตั้งคู่ `A-Frame ≤ 42°` & การ์ดใบพัดทรงโค้ง `Crown-Arch 360°`** วางฐานเรียบบน `Z = 0` เต็มหน้า ไม่มีคานลอย พิมพ์จบในแผ่นเดียวขนาด **`198.4 × 190.8 mm`** (รองรับทั้งฐาน `220×220 mm`, `256×256 mm` และ `Creality Ender-3 V3 Mega 420×420 mm`)
- **Firmware XIAO ESP32-C3 ครบฟีเจอร์:**
  - ขาควบคุมมอเตอร์ Boot-Safe เลี่ยงขา Strapping ทั้งหมด (`D1/GPIO3`, `D2/GPIO4`, `D3/GPIO5`, `D10/GPIO10`)
  - **วัดแรงดันแบต LiPo 1S แบบ Real-Time (`D0/GPIO2` ผ่าน R `100kΩ + 100kΩ`)** แสดงผล `%` และโวลต์ขึ้นจอมือถือ พร้อมแถบเตือนแบตอ่อน `< 3.45V` + ไฟท้ายกระพริบถี่ 3 จังหวะ
  - **โมดูล `VL53L0X Altitude Hold`** พร้อมใช้งานทันทีใน [`tof_vl53l0x.h`](firmware/micro_x110_fc/tof_vl53l0x.h) แค่เปิดคอมเมนต์ `#define ENABLE_VL53L0X_ALTHOLD` ใน [`config.h`](firmware/micro_x110_fc/config.h)

---

## ไฟล์พิมพ์ 3D พร้อมใช้งาน (`stl/` — คลิกดูโมเดล 3D บน GitHub ได้ทันที!)

| ชิ้นส่วน | ไฟล์ `.STL` / `.3MF` ใน Repo | การวางบนฐานพิมพ์ | Triangles | ปริมาตร | น้ำหนัก Hyper PLA | Topology |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **โปรเจกต์รวมแยกชิ้น (.3MF)** | [`MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf`](stl/MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf) | จัดเรียง 7 ชิ้นอิสระ (`198×191 mm`) | 47,984 | 15.18 cm³ | **17.00 g** | Lossless 3MF |
| **แผ่นพิมพ์รวมทั้งลำ (.STL)** | [`MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl`](stl/MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl) | พิมพ์ครั้งเดียวครบทั้งลำ (`Z = 0`) | 47,984 | 15.18 cm³ | **17.00 g** | `0 Open Edges` |
| **Part 1 • โครงหลัก + ช่อง VL53L0X** | [`MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl`](stl/MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl) | วางหงายปกติ (`Support: OFF`) | 16,076 | 6.83 cm³ | **7.65 g** | `0 Open Edges` |
| **Part 2 • ขาตั้ง A-Frame & รังแบต** | [`MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl`](stl/MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl) | พลิกคว่ำเรียบให้แล้ว (`Support: OFF`) | 5,114 | 2.32 cm³ | **2.59 g** | `0 Open Edges` |
| **Part 3 • Canopy + หลุมเสา U.FL** | [`MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl`](stl/MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl) | วางหงายปกติ (`Support: OFF`) | 4,800 | 1.09 cm³ | **1.23 g** | `0 Open Edges` |
| **Part 4 • การ์ดใบพัด 360° (4 วง)** | [`MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl`](stl/MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl) | วางหงายฐานก้านติดพื้น (`Support: OFF`) | 22,032 | 4.94 cm³ | **5.53 g** | `0 Open Edges` |

---

## ตาราง Pinout บอร์ด Seeed Studio XIAO ESP32-C3 (Boot-Safe 100%)

| หน้าที่ | ขาบน XIAO ESP32-C3 | GPIO | ปลายทางที่เชื่อมต่อ |
| :--- | :---: | :---: | :--- |
| **M1 PWM (หน้าซ้าย CW)** | `D1` | `GPIO 3` | MOSFET Q1 Gate (`SI2302`) + R `10kΩ` ลง GND |
| **M2 PWM (หน้าขวา CCW)** | `D2` | `GPIO 4` | MOSFET Q2 Gate (`SI2302`) + R `10kΩ` ลง GND |
| **M3 PWM (หลังซ้าย CCW)** | `D3` | `GPIO 5` | MOSFET Q3 Gate (`SI2302`) + R `10kΩ` ลง GND |
| **M4 PWM (หลังขวา CW)** | `D10` | `GPIO 10` | MOSFET Q4 Gate (`SI2302`) + R `10kΩ` ลง GND |
| **I2C SDA (IMU + VL53L0X)** | `D4` | `GPIO 6` | `MPU6050 SDA` + *(เสริม)* `VL53L0X SDA` |
| **I2C SCL (IMU + VL53L0X)** | `D5` | `GPIO 7` | `MPU6050 SCL` + *(เสริม)* `VL53L0X SCL` |
| **วัดไฟแบต Real-Time (VBAT)** | `D0` | `GPIO 2` | จุดกลาง R `100kΩ` (ต่อ `+3.7V`) / R `100kΩ` (ต่อ `GND`) + Cap `0.1µF` |
| **Nav LEDs & เตือนแบตอ่อน** | `D7` | `GPIO 20` | 3× LED ผ่าน R `220Ω` → GND |
| **ไฟเลี้ยง XIAO & ชาร์จ 1S** | `BAT+` / `BAT-` (ใต้บอร์ด) | — | จั๊มสายเล็กจากรางไฟหลัก `+3.7V / GND` *(ห้ามดึงกระแสมอเตอร์ผ่านบอร์ด XIAO)* |
| **สายอากาศ Wi-Fi 2.4GHz** | `ขั้ว U.FL` | — | ร้อยสาย Coax ผ่านช่องข้างซ้าย Canopy แปะลงหลุมบนหลังคา |

---

## รายการอุปกรณ์และงบประมาณ (BOM สำหรับผู้ที่มี XIAO C3 + MPU6050 + อะไหล่พื้นฐานแล้ว)

| # | อุปกรณ์ | สถานะ / สเปกแนะนำ | งบซื้อเพิ่ม (฿) | น้ำหนัก (g) |
| :-: | :--- | :--- | :---: | :---: |
| 1 | **Seeed Studio XIAO ESP32-C3 + เสา U.FL** | มีอยู่แล้ว (`21×17.5mm` • ชาร์จ 1S ในตัว) | 0 *(ซื้อใหม่ ~160)* | 2.1 |
| 2 | **MPU6050 (GY-521)** | มีอยู่แล้ว (วางกลางลำบนโฟม 3M หนา 2mm) | 0 *(ซื้อใหม่ ~45)* | 1.9 |
| 3 | **มอเตอร์ Coreless 8520 (3.7V)** | สั่งใหม่ 4 ตัว (**2 CW + 2 CCW**) | 160 | 19.6 |
| 4 | **ใบพัด 55 มม. (รูแกน 1 มม.)** | สั่งใหม่ 2 ชุดเผื่อสำรอง | 35 | 1.6 |
| 5 | **MOSFET `SI2302` / `AO3400` + ไดโอด `1N5819`** | สั่งใหม่ตัวละ ~1–2฿ (ใช้ร่วมกับ R/Cap/Perfboard ที่มีอยู่แล้ว) | 25 | 4.8 |
| 6 | **แบต LiPo 1S 3.7V 600mAh 30C (PH2.0)** | สั่งใหม่เกรดโดรน **25C–30C+** *(แบต 402030 250mAh ใช้เทสต์บนโต๊ะได้แต่บินจริงไม่ได้)* | 100 | 13.8 |
| 7 | **ปลั๊ก `PH2.0` ตัวเมีย + สกรู `M2×10mm` (4 ตัว) + LED** | สั่งเสริมจุกจิก | 25 | 2.3 |
| 8 | **โครงพิมพ์ 3D (Hyper PLA 0.2mm)** | พิมพ์เองจากไฟล์ใน `stl/` (~17g) | ~30 | 17.0 |
| | **รวมทั้งลำ (พร้อมบิน)** | **อัตราส่วนแรงยกต่อน้ำหนัก `1.97 : 1` (ถอดการ์ดได้ `2.15 : 1`)** | **~375 ฿** | **~63.1 g** |

---

## การรัน Web 3D CAD Studio และสคริปต์สร้าง STL/3MF

```bash
npm install
npm run dev          # เปิดหน้าเว็บ Interactive 3D CAD Studio (http://localhost:5173)
npm run generate:stl # สังเคราะห์ไฟล์ .STL (5 ไฟล์) + .3MF ใหม่ทั้งหมดพร้อมตรวจสอบ 0 Open Edges
npm run build        # Build สำหรับ Production
```

อ่านขั้นตอนการตั้งค่า Slicer หัวฉีด `0.2 mm` (Creality Ender-3 V3 Mega), วงจรแบ่งแรงดันวัดแบต `100kΩ/100kΩ`, การต่อ `VL53L0X` และวิธีจูน PID ได้ที่ **[BUILD_AND_PID_GUIDE.md](BUILD_AND_PID_GUIDE.md)**

---

## License

เผยแพร่ภายใต้สัญญาอนุญาต [MIT License](LICENSE)
