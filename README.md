# MICRO-X110 • DIY ≤600฿ Micro Drone (XIAO ESP32-C3 Edition • Manifold 3D CAD & 0.2mm STL)

โปรเจกต์โดรนจิ๋ว **Micro Brushed Quadcopter (Wheelbase 110 mm)** ขับเคลื่อนด้วยบอร์ด **Seeed Studio XIAO ESP32-C3 + สายอากาศ U.FL** ควบคุม จูน PID และดูแรงดันแบตเตอรี่ **Real-Time ผ่าน Wi-Fi บนสมาร์ตโฟน** ออกแบบโมเดล 3D ทุกชิ้นด้วย **Manifold 3D Solid CAD Kernel (C++/WASM)** ให้ปิดผิวสนิท 100% (**Watertight 2-Manifold • `0 Open Edges` • `0 Non-Manifold Edges`**) สำหรับหัวฉีดละเอียด **`0.2 mm` (Hyper PLA)** โดยวางเรียบติดฐาน `Z = 0` พิมพ์แบบ **ไม่ใช้ Support 100% (`Support: OFF`)**

| Interactive 3D Manifold CAD Studio (XIAO C3) | 1:1 Support-Free Slicer Build Plate (`198×191 mm`) |
| :---: | :---: |
| ![3D CAD Studio](docs/preview_cad_studio.png) | ![3D Print Plate](docs/preview_print_plate.png) |

> **เริ่มประกอบจริงแบบทีละขั้น:** เปิดอ่าน **[`ASSEMBLY_TUTORIAL.md` — คู่มือสอนประกอบละเอียดครบ 10 บท](ASSEMBLY_TUTORIAL.md)** *(มีภาพประกอบ 3D Exploded / X-Ray สายไฟ / ผ่าตัดขวาง, ผังวาง Perfboard 32×34mm, ผังขา `SI2302` SOT-23, ด่านตรวจมัลติมิเตอร์ 5 จุด และตารางแก้ปัญหา 10 อาการครบจบในหน้าเดียว!)*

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
| **โปรเจกต์รวม 10 ชิ้นอิสระ (.3MF)** | [`MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf`](stl/MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf) | ครบทั้งลำ + ชุด Pod กล้อง/LiDAR/ฐาน | 53,390 | 18.44 cm³ | **20.66 g** | Lossless 3MF |
| **แผ่นพิมพ์หลักทั้งลำ (.STL)** | [`MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl`](stl/MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl) | 7 ชิ้นหลัก (`198×191 mm` • `Z = 0`) | 48,784 | 15.22 cm³ | **17.05 g** | `0 Open Edges` |
| **Part 1 • โครงหลัก + ช่อง VL53L0X** | [`MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl`](stl/MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl) | วางหงายปกติ (`Support: OFF`) | 16,076 | 6.83 cm³ | **7.65 g** | `0 Open Edges` |
| **Part 2 • ขาตั้ง A-Frame & รังแบต** | [`MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl`](stl/MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl) | พลิกคว่ำเรียบให้แล้ว (`Support: OFF`) | 5,114 | 2.32 cm³ | **2.59 g** | `0 Open Edges` |
| **Part 3 • Modular Canopy + U.FL** | [`MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl`](stl/MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl) | จุดยึด 4 มุมบนหลังคา (`Support: OFF`) | 5,600 | 1.13 cm³ | **1.27 g** | `0 Open Edges` |
| **Part 4 • การ์ดใบพัด 360° (4 วง)** | [`MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl`](stl/MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl) | วางหงายฐานก้านติดพื้น (`Support: OFF`) | 22,032 | 4.94 cm³ | **5.53 g** | `0 Open Edges` |
| **Part 5 • ชุดต่อยอด 3-in-1 (.STL)** | [`MICRO-X110_Part5_ModularPayloadKit_3in1_02mm.stl`](stl/MICRO-X110_Part5_ModularPayloadKit_3in1_02mm.stl) | รวม 5A+5B+5C วางเรียบ (`Support: OFF`) | 4,606 | 3.22 cm³ | **3.61 g** | `0 Open Edges` |
| **Part 5A • เมาท์กล้อง 14×14mm** | [`MICRO-X110_Part5A_CameraPod_14mm_02mm.stl`](stl/MICRO-X110_Part5A_CameraPod_14mm_02mm.stl) | กล้อง Nano FPV / XIAO S3 Sense | 970 | 1.01 cm³ | **1.13 g** | `0 Open Edges` |
| **Part 5B • เมาท์ LiDAR กันชนหน้า** | [`MICRO-X110_Part5B_LidarPod_TFLuna_VL53L5CX_02mm.stl`](stl/MICRO-X110_Part5B_LidarPod_TFLuna_VL53L5CX_02mm.stl) | `TF-Luna` 8m / `VL53L5CX` 8×8 | 1,332 | 1.38 cm³ | **1.55 g** | `0 Open Edges` |
| **Part 5C • ฐานอเนกประสงค์ M2** | [`MICRO-X110_Part5C_UniversalDeck_02mm.stl`](stl/MICRO-X110_Part5C_UniversalDeck_02mm.stl) | ตาราง M2 9 รู + ช่องเคเบิลไทร์ 4 ด้าน | 2,304 | 0.83 cm³ | **0.93 g** | `0 Open Edges` |

---

## ระบบต่อยอด Modular Expansion (ติดกล้อง / LiDAR / เซนเซอร์เสริม / เซอร์โว)

| Part 5B • Forward LiDAR Pod (`TF-Luna` / `VL53L5CX 8×8`) | Part 5A • Nano FPV / AI Camera Pod (`14×14 mm` 15° Tilt) |
| :---: | :---: |
| ![Forward LiDAR Pod](docs/preview_modular_lidar.png) | ![Nano FPV Camera Pod](docs/preview_modular_camera.png) |

บนหลังคา `Part 3: Modular Canopy` ออกแบบจุดยึด **สกรู M2 4 มุมมาตรฐาน (`18.8 × 12.4 mm`)** ล้อมรอบหลุมเสาอากาศ `U.FL` ทำให้ถอดเปลี่ยนโมดูลเสริมได้ใน 30 วินาทีโดยไม่บังสัญญาณ Wi-Fi พร้อม **2 พอร์ตขยายสัญญาณ** บนแผ่น Perfboard:
- **`I2C-EXP` (ฝั่งซ้าย 4 ขา: `3V3 / GND / SDA(D4) / SCL(D5)`):** ต่อพ่วงเซนเซอร์ I2C ได้พร้อมกันหลายตัว (กดปุ่ม **`Scan I2C`** บนจอมือถือเพื่อตรวจจับอัตโนมัติใน [`payload_bus.h`](firmware/micro_x110_fc/payload_bus.h))
- **`UART / AUX-EXP` (ฝั่งขวา 4 ขา: `+3.7V / GND / D6(TX or Servo) / D7(RX)`):** ต่อ `TF-Luna` LiDAR (`#define ENABLE_TFLUNA_LIDAR` มีระบบเบรกหลบสิ่งกีดขวางอัตโนมัติ `< 65 cm`), จ่ายไฟกล้อง FPV, ต่อ `Optical Flow` / `GPS` หรือคุม **Micro Servo / ก้ม-เงยกล้อง (`#define ENABLE_AUX_SERVO`)** จากสไลเดอร์บนมือถือ

### ตารางความเข้ากันได้ของอุปกรณ์เสริม & น้ำหนักบรรทุก (Payload Guide)

| อุปกรณ์ต่อยอด | น้ำหนักรวม Pod | พอร์ตที่ใช้ | บินบนมอเตอร์ `8520` ได้ไหม? | หมายเหตุวิศวกรรม |
| :--- | :---: | :---: | :---: | :--- |
| **กล้อง Nano FPV (`C02 / C03 / Ant`) หรือ `XIAO S3 Sense`** | `~4.8 g` | `UART/AUX-EXP` (`+3.7V`) | **บินได้สบาย** (TWR `~1.83 : 1`) | ใช้ `Part 5A CameraPod` ปรับมุมเงย 15° |
| **Solid-State 8×8 LiDAR (`VL53L5CX` 64 จุด 3D)** | `~3.0 g` | `I2C-EXP` (`D4/D5`) | **บินได้สบาย** (TWR `~1.88 : 1`) | ใช้ `Part 5B LidarPod` ทำ 3D Depth / หลบสิ่งกีดขวาง |
| **Mini LiDAR 8 เมตร (`TF-Luna` / `TFmini-S`)** | `~6.5 g` | `UART-EXP` (`D6/D7`) | **บินได้** (TWR `~1.78 : 1` / ถอดการ์ดได้ `1.93 : 1`) | มีไดรเวอร์พร้อมเบรกอัตโนมัติใน `payload_bus.h` |
| **เลเซอร์ล็อกความสูง (`VL53L0X` / `VL53L1X`)** | `~1.1 g` | `I2C-EXP` (`D4/D5`) | **บินได้สบาย** | ติดช่องใต้จมูก `Part 1` ใช้ร่วมกับ Pod บนหลังคาได้พร้อมกัน! |
| **`Optical Flow` (`MTF-01`) / Baro (`BMP280`) / Micro Servo** | `1 – 5 g` | `I2C-EXP` / `D6 Servo` | **บินได้สบาย** | ใช้ `Part 5C UniversalDeck` ยึดสกรูหรือรัดเคเบิลไทร์ |
| **LiDAR หมุน 360° (`LD19` 47g / `RPLIDAR A1` 170g)** | `50 – 190 g` | `UART-EXP` | **เกินแรงยก `8520` (124g)** | **อัปเกรดชุดขับเป็น Brushless `1103–1404` 2S–3S + 4-in-1 ESC** (ใช้บอร์ด XIAO C3 + โค้ดเดิมต่อยอดได้ทันที!) |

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

- **คู่มือสอนประกอบละเอียดทีละขั้น (10 บท + ภาพประกอบ 3D + ตารางแก้ปัญหา):** **[`ASSEMBLY_TUTORIAL.md`](ASSEMBLY_TUTORIAL.md)**
- **คู่มืออ้างอิงสเปก Slicer 0.2mm, Pinout และจูน PID:** **[`BUILD_AND_PID_GUIDE.md`](BUILD_AND_PID_GUIDE.md)**

---

## License

เผยแพร่ภายใต้สัญญาอนุญาต [MIT License](LICENSE)
