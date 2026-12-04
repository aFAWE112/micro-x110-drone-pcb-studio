# MICRO-X110 • DIY ≤600฿ Micro Drone (XIAO ESP32-C3 Edition • Manifold 3D CAD & 0.2mm STL)

โปรเจกต์โดรนจิ๋ว **Micro Brushed Quadcopter (Wheelbase 110 mm)** ขับเคลื่อนด้วยบอร์ด **Seeed Studio XIAO ESP32-C3 + สายอากาศ U.FL** ควบคุมแบบ **Dual-Stick Mode-2**, จูน PID และดูแรงดันแบตเตอรี่ **Real-Time ผ่าน Wi-Fi บนสมาร์ตโฟน** ออกแบบโมเดล 3D ทุกชิ้นด้วย **Manifold 3D Solid CAD Kernel (C++/WASM)** ให้ปิดผิวสนิท 100% (**Watertight 2-Manifold • `0 Open Edges` • `0 Non-Manifold Edges`**) สำหรับหัวฉีดละเอียด **`0.2 mm` (Hyper PLA)** โดยวางเรียบติดฐาน `Z = 0` พิมพ์แบบ **ไม่ใช้ Support 100% (`Support: OFF`)**

| Interactive 3D Manifold CAD Studio (XIAO C3) | 1:1 Support-Free Slicer Build Plate (`200×193 mm`) |
| :---: | :---: |
| ![3D CAD Studio](docs/preview_cad_studio.png) | ![3D Print Plate](docs/preview_print_plate.png) |

> **เริ่มประกอบจริงแบบทีละขั้น:** เปิดอ่าน **[`ASSEMBLY_TUTORIAL.md` — คู่มือสอนประกอบละเอียดครบ 10 บท](ASSEMBLY_TUTORIAL.md)** *(มีภาพประกอบ 3D Exploded / X-Ray สายไฟ / ผ่าตัดขวาง, ผังวาง Perfboard 32×34mm, ผังขา `SI2302` SOT-23, ด่านตรวจมัลติมิเตอร์ 5 จุด และตารางแก้ปัญหา 10 อาการครบจบในหน้าเดียว!)*

---

## จุดเด่นเชิงวิศวกรรม (XIAO ESP32-C3 CAD & Firmware Highlights)

- **ออกแบบเฉพาะสำหรับ Seeed Studio XIAO ESP32-C3 + สายอากาศ U.FL:**
  - **ฝาครอบ `AeroCanopy` รุ่นใหม่ (ความสูงรวมทั้งลำ `39.40 mm`):** พิมพ์แบบ **คว่ำหลังคาเรียบลงฐาน (`Flipped • Support: OFF`)** พร้อม **หลุมฝังแผ่นเสาอากาศ U.FL (`20.0 × 7.4 mm`)** + ช่องร้อยสาย Coax ด้านซ้าย ช่วยยกเสาห่างจากกราวด์บอร์ด เพิ่มระยะ Wi-Fi และกันใบพัดเกี่ยวสาย 100%
  - **ช่องเซนเซอร์เลเซอร์ `VL53L0X` บนจมูกเฟรมหลัก:** แท่นยึดเรียบบนจมูกเฟรมหันเลนส์ชี้ลงพื้นผ่านช่องแสง `Ø 5.2 mm` พร้อมรูสกรู `M2` 2 จุดและช่องร้อยสาย I2C พ้นระยะแบตเตอรี่ 100% รองรับการต่อยอด **Altitude Hold (ล็อกความสูงอัตโนมัติ)**
  - **ชาร์จแบต LiPo 1S ผ่าน USB-C ของ XIAO ได้ในตัว:** วาง XIAO หันช่อง USB-C ไปด้านหลังตรงซุ้มหลัง Canopy ให้เสียบสาย USB-C แฟลชโค้ดหรือชาร์จแบตผ่านวงจร `BAT+ / BAT-` ของ XIAO ได้ทันทีโดยไม่ต้องถอดน็อต
- **100% Watertight Manifold CAD (`0.2 mm` Hyper PLA • `Support: OFF`):**
  - **ยึดโครง 4 ชั้นด้วยน็อตฝังจริง (`Captive DIN 934 M2 Hex Nuts`):** ใช้สกรูหัวกลม **`4× M2 × 10 mm`** ร้อยทะลุ `Canopy → Perfboard → MainFrame` ลงขันจับกับ **น็อตหกเหลี่ยม M2 ฝังในเบ้าหกเหลี่ยมของ `SkidCradle`** ไม่ต้องขันต๊าปเกลียวลงเนื้อพลาสติกและปลายสกรูไม่โผล่ชนแบต!
  - **ช่องใส่แบตเตอรี่ `SkidCradle` กว้าง `26.6 mm` × สูง `8.0 mm`** พร้อมผนังกันชนหน้า `Y = +20 mm` รองรับแบต LiPo 1S `500–600mAh 30C` + สายรัดได้พอดี
  - **เบ้ามอเตอร์ผ่าบีบ `Ø 8.60 mm`** + กรวยนำร่องด้านบน `45°` + ลบคมกันตีนช้างด้านล่าง + Fillet โค้งรับแรง `R = 3.8 mm` เชื่อมทุกโคนแขน + ร่องฝังสายมอเตอร์กลางแขนกว้าง `1.26 mm` ขนาบคานคู่ `Twin T-Ribs`
  - **การ์ดใบพัดทรงโค้ง `12-Arch Gothic-Truss 360°`** เว้นระยะห่างปลายใบพัด `55 mm` รอบด้าน **`2.0 mm`** วางฐานเรียบบน `Z = 0` ไม่มีคานลอย พิมพ์แผ่นหลัก 7 ชิ้นขนาด **`200.2 × 193.1 mm`** หรือไฟล์ `.3MF` ครบ 11 ชิ้น (รวมแท่น **LD19 360° LiDAR `Part 5D`**) ขนาด **`200.2 × 212.5 mm`** (จัดกึ่งกลางฐาน `256×256 mm` และพอดีฐาน `220×220 mm` ด้วย!)
- **Firmware XIAO ESP32-C3 ครบฟีเจอร์และปลอดภัยสูงสุด:**
  - **Pinout แบบ Boot-Safe 100%:** ย้าย I2C SDA ไปไว้ `D0 (GPIO 2)` ซึ่งมี R Pull-up `4.7kΩ` บน GY-521 คอยดึง HIGH ทุกครั้งที่บูต, เว้นขา Strapping `D8/D9` ว่างสนิท, และวางมอเตอร์ 4 ช่อง (`D4`, `D2`, `D3`, `D10`) + VBAT (`D1`) บนขาที่ไม่ใช่ Strapping ทั้งหมด
  - **วัดแรงดันแบต LiPo 1S แบบ Real-Time (`D1 / GPIO 3` ผ่าน R `100kΩ + 100kΩ` + Cap `0.1µF`):** แสดง `%` และโวลต์บนมือถือ ปรับละเอียดด้วย `VBAT_CAL_FACTOR` ใน [`config.h`](firmware/micro_x110_fc/config.h) พร้อมระบบป้องกัน **เตือนแบตอ่อน + ห้าม Arm เมื่อ `< 3.45V`**, ไฟท้ายกระพริบถี่ 3 จังหวะ และ **ตัดมอเตอร์อัตโนมัติ (Critical Cutoff) เมื่อ `< 3.15V` ต่อเนื่อง `2` วินาที**
  - **Mobile Web Flight Deck (`http://192.168.4.1`):** คันบังคับ **Mode-2 Dual Sticks** (ซ้าย = Throttle + Yaw, ขวา = Roll + Pitch), ปุ่ม **`ARM MOTORS` / `DISARM`**, **`EMERGENCY STOP`**, **`Manual`**, **`Auto Hover`**, **`Step +10°`**, **`Cal IMU`**, **`Reset Defaults`**, **`Save Flash`**, **`Scan I2C`**, **`Test M1–M4`** พร้อมล็อกความปลอดภัย **ห้าม Arm** หากคันเร่ง `> 2%`, ลำเอียง/หงายท้อง, IMU ผิดพลาด หรือแบต `< 3.45V` (และโหมด `Auto Hover` / `Step +10°` เปิดใช้ได้เฉพาะหลัง Arm เท่านั้น)
  - **โมดูล `VL53L0X Altitude Hold`** พร้อมใช้งานทันทีใน [`tof_vl53l0x.h`](firmware/micro_x110_fc/tof_vl53l0x.h) แค่เปิดคอมเมนต์ `#define ENABLE_VL53L0X_ALTHOLD` ใน [`config.h`](firmware/micro_x110_fc/config.h)

---

## 🎮 ห้องทดลองบิน 3D SITL Flight & Experiment Simulator (250Hz)

บนหน้าเว็บ Interactive Studio มีปุ่ม **`🎮 ห้องทดลองบิน`** สำหรับสลับเข้าสู่สนามทดสอบการบินกลางแจ้ง 3 มิติขนาด **`20 × 20 เมตร` (เพดานบินสูง `8 เมตร` + ท้องฟ้า Twilight Sky Dome)** พร้อมห่วง FPV นีออน `6` จุด, ลานจอดสำรอง 2 จุด, เสาวัดความสูง `6 เมตร`, โหมด **`⛶ เต็มจอ 3D (ปุ่ม H)`** / ซ่อนจอยสติ๊ก และจำลองสมการฟิสิกส์ 6-DOF + ลูปควบคุม **`250 Hz` (4,000 µs)** ตรงตามเฟิร์มแวร์จริงของ **Seeed Studio XIAO ESP32-C3** แบบ 1:1 ก่อนประกอบหรือแฟลชลงลำจริง:

- **7 การทดลองสำเร็จรูปพร้อมระบบบินอัตโนมัติ (Preset Engineering Labs):**
  1. **บินอิสระ Mode-2 (`Free Flight Lab`):** ฝึกบังคับ Angle-Mode ในสนามกว้าง `20 × 20 ม.` (เพดาน `8 ม.`) ลอดห่วงนีออน `6` จุด (`Ø 76–104 cm`), ฝึกบินไปลงจอด `PAD B / PAD C` และสลับมุมกล้อง `Chase` / `FPV 72° + Fighter OSD` / `Tripod` / `Orbit`
  2. **จูน PID ด้วยสัญญาณขั้นบันได `+10°` (`Step Response`):** นำเครื่องลอยนิ่งที่ `60 cm` แล้วป้อนคำสั่งเอียง `Roll +10°` ซ้ำอัตโนมัติ พร้อมคำนวณ **`Overshoot %`**, **`Rise Time (ms)`** และ **`Settling Time (ms)`** สดบนกราฟออสซิลโลสโคป `60fps`
  3. **เลเซอร์ไต่ระดับพื้นต่างระดับ (`VL53L0X Terrain Hold`):** ยิงลำแสงเลเซอร์ชี้พื้น `30Hz` (พร้อมชดเชยมุมเอียง `cos(roll)·cos(pitch)`) บินข้ามแท่นทดสอบสูง `+40 cm` โดยไต่ระดับรักษาระยะห่างพื้น `50 cm` อัตโนมัติ
  4. **ระบบเบรกกันชนกำแพงอัตโนมัติ (`TF-Luna LiDAR Brake`):** ทดสอบไดรเวอร์ `Part 5B` ยิงเรย์แคสต์ไปข้างหน้า `100Hz` สั่งตัดคำสั่งก้มหัวและเชิดหัวเบรกอัตโนมัติทันทีที่เข้าใกล้กำแพง `< 65 cm`
  5. **พิสูจน์ไฟตกแบตจิ๋ว `402030` vs `1S 550mAh 30C` (`Battery Shootout`):** จำลองความต้านทานภายในแบตเตอรี่ (`0.58 Ω` vs `0.095 Ω`) แสดงให้เห็นจริงบนกราฟว่าทำไมแบต `402030` ถึงแรงดันร่วงทะลุ `< 3.15V` จนระบบตัดไฟฉุกเฉินภายใน `2.0 วินาที` พร้อมปุ่มสลับแบตเปรียบเทียบในคลิกเดียว
  6. **ต้านลมกระโชก น้ำหนักเกิน & จำลองอาการเสีย (`Wind & Fault Lab`):** ทดสอบลมข้าง `0–4.0 m/s` + ลมกรรโชก (`Gust`), ทดสอบบรรทุกน้ำหนักเกิน `MTOW 80g`, ลดประสิทธิภาพมอเตอร์ `M1`, ดีดกระแทกแรงกวน `80ms` (`ปุ่ม G`), และจำลองสาย `I2C MPU6050` หลุดกลางอากาศ (`40ms Failsafe`)
  7. **โล่กันชนรอบทิศทาง 360° (`LD19 Omni LiDAR + 1103 Brushless`):** ติดตั้ง **`Part 5D + LDROBOT LD19 / D300 360°`** (`47 g` + `2.93 g` Pod) คู่กับมอเตอร์บรัชเลส **`1103 8000KV`** + แบต **`1S 650mAh LiHV`** (`TWR ~2.05:1`) ยิงเลเซอร์สแกนรอบทิศทาง **`36` ลำแสง @ `10 Hz`** พร้อมวงแหวนโล่กันชน 3D (`< 85 cm`), แรงผลักหลบ 2 แกน (`Roll + Pitch`) และจอ **2D Polar Radar (`เรดาร์ 360°`)** สดบนออสซิลโลสโคป!
- **ควบคุมได้ 3 ช่องทางพร้อมกัน (Mode-2 Multi-Modal Controls):**
  - **จอยสติ๊กคู่บนหน้าจอ (Touch / Mouse Mode-2):** ซ้าย `Throttle` (ค้างระดับ) + `Yaw`, ขวา `Pitch + Roll` (`±22°`)
  - **คีย์บอร์ด:** `W/S` เร่ง/ลดคันเร่ง • `X` ตัดคันเร่ง `0%` • `A/D` หมุน Yaw • `ปุ่มลูกศร` Pitch/Roll • `Space` Arm/Disarm • `R` รีเซ็ต • `C` สลับกล้อง • `P` พักเกม • `G` ดีดทดสอบแรงกวน • `H` สลับโหมดเต็มจอ 3D (ย่อแผงข้าง & จอย)
  - **จอยเกม USB / Bluetooth (HTML5 Gamepad):** เสียบจอยบังคับแบบ Mode-2 ได้ทันทีพร้อม Deadband อัตโนมัติ
- **จูน PID สด & คัดลอกลง `pid.h` ในคลิกเดียว:** ปรับสไลเดอร์ `Roll/Pitch Kp, Ki, Kd` และ `Yaw Kp` ขณะบินอยู่กลางอากาศ ทดสอบยิง **`⚡ Step +10°`** แล้วกด **`📋 คัดลอกใส่ pid.h`** เพื่อนำค่า `struct PIDGains`, `ALT_PID_*` และคอมเมนต์สเปกฮาร์ดแวร์ที่แต่งไว้ไปวางใน [`firmware/micro_x110_fc/pid.h`](firmware/micro_x110_fc/pid.h) ได้ทันที

### 🔧 แท่นปรับแต่งชิ้นส่วนพาราเมตริกแบบเรียลไทม์ (Parametric Component Modification Workbench)

สลับไปยังแท็บ **`🔧 แต่งชิ้นส่วน`** ภายในห้องทดลองบิน (หรือกดปุ่ม **`🔧 แต่งชิ้นส่วน & ทดลองบิน 3D`** จากหน้า CAD Studio) เพื่อทดลองสลับชิ้นส่วนโดรนและเห็นผลกระทบต่อ **โมเดล 3D, แรงยก TWR, คันเร่งลอยตัว, เวลาบิน, ระยะปลอดภัยใบพัด และฟิสิกส์การบิน 250Hz** ทันที:

- **ชุดขับเคลื่อนมอเตอร์ (`5` รุ่น + `Thrust Trim 70%–140%`):** สลับระหว่าง `716 Coreless` (เบาประหยัดไฟ), `8520 Stock` (`31g`), `8520 High-KV Race` (`36.5g`), `1020 Heavy-Lift` (`46g`), และชุดอัปเกรด **`1103 8000KV Brushless + 4-in-1 ESC`** (`54g/ตัว` พร้อมวงแหวนเบลล์ทองแดง/ทองบนโมเดล 3D และ Spool `11ms`!)
- **ใบพัด 2 แฉก / 3 แฉก (`45 / 55 / 65 mm`) + ระบบตรวจชนอัตโนมัติ:** เปลี่ยนระหว่าง `45mm×2`, `55mm×2 Stock`, **`55mm×3 Tri-Blade (120°)`** และ **`65mm×2 Long-Range`** พร้อมปรับขนาดโมเดลใบพัด 3D และคำนวณระยะห่างปลายใบ (`propTipGapMm`) สด — ระบบนิรภัยจะแจ้งเตือนสีแดงและล็อกการ Arm (`prop_overlap`) ทันทีหากใส่ใบ `65mm` โดยยังไม่ถอดการ์ดใบพัดหรือใบพัดซ้อนกัน
- **ขยายฐานล้อ (`Wheelbase 95–140 mm`) & เปลี่ยนวัสดุเส้น 3D (`5` ชนิด):** เลื่อนสไลเดอร์ขยายแขนเฟรม 3D, มอเตอร์, ใบพัด และการ์ดใบพัดตามสัดส่วนจริง (คำนวณโมเมนต์ความเฉื่อย `I ∝ (WB/110)²` และแขนโมเมนต์ใหม่ทุกเฟรม) พร้อมสลับเนื้อวัสดุ `Hyper PLA`, **`LW-PLA Foaming (-45% น้ำหนักโครง)`**, `PETG`, `ABS/ASA`, และ **`PA-CF Carbon Nylon`**
- **แบตเตอรี่ `LiPo 4.20V` / `LiHV 4.35V` & Custom Pack Builder:** รองรับ **`1S 650mAh 45C LiHV (4.35V)`** และโหมด **`Custom Pack`** ให้กำหนดความจุ `150–1200 mAh`, ค่า `C-Rating 5–60C` และเคมี `4.20V / 4.35V` โดยคำนวณน้ำหนัก ความต้านทานภายใน (`mΩ`) และเวลาบินโดยประมาณอัตโนมัติ
- **โมดูลหลังคา, มุมกล้อง FPV (`0°–30°`) & Export สเปก JSON:** สลับติดตั้ง `Part 5A Camera Pod` (พร้อมก้ม-เงยเลนส์กล้อง 3D และมุมมอง FPV สด `0°–30°`), `Part 5B TF-Luna LiDAR` (ปรับระยะเบรก `30–120 cm`), `Part 5C Universal Deck`, น้ำหนักบรรทุกเสริม `0–35g` และกด **`💾 คัดลอกสเปก JSON`** หรือ **`↺ คืนสเปกโรงงาน`** ได้ในคลิกเดียว

---

## ไฟล์พิมพ์ 3D พร้อมใช้งาน (`stl/` — คลิกดูโมเดล 3D บน GitHub ได้ทันที!)

| ชิ้นส่วน | ไฟล์ `.STL` / `.3MF` ใน Repo | การวางบนฐานพิมพ์ | Triangles | ปริมาตร | น้ำหนัก Hyper PLA | Topology |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **โปรเจกต์รวม 11 ชิ้นอิสระ (.3MF)** | [`MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf`](stl/MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf) | ครบ 11 ชิ้น (`200.2×212.5 mm` • กึ่งกลางฐาน 256 / ใส่ฐาน 220 ได้) | 46,756 | — | **26.60 g** | Lossless 3MF |
| **แผ่นพิมพ์หลักทั้งลำ (.STL)** | [`MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl`](stl/MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl) | 7 ชิ้นหลัก (`200.2×193.1 mm` • `Z = 0`) | 40,366 | 16.34 cm³ | **18.30 g** | `0 Open Edges` |
| **Part 1 • โครงหลัก + ช่อง VL53L0X** | [`MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl`](stl/MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl) | วางหงายปกติ (`Support: OFF`) | 15,008 | 6.84 cm³ | **7.66 g** | `0 Open Edges` |
| **Part 2 • ขาตั้ง A-Frame & เบ้าน็อต M2** | [`MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl`](stl/MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl) | พลิกคว่ำเรียบให้แล้ว (`Support: OFF`) | 4,302 | 2.23 cm³ | **2.50 g** | `0 Open Edges` |
| **Part 3 • Modular Canopy + U.FL** | [`MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl`](stl/MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl) | พิมพ์คว่ำบนหลังคาเรียบ (`Flipped • Support: OFF`) | 8,562 | 1.53 cm³ | **1.72 g** | `0 Open Edges` |
| **Part 4 • การ์ดใบพัด Gothic-Truss (4 วง)** | [`MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl`](stl/MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl) | 12-Arch วางหงายฐานติดพื้น (`Support: OFF`) | 12,496 | 5.74 cm³ | **6.42 g** | `0 Open Edges` |
| **Part 5 • ชุดต่อยอด 4-in-1 (.STL)** | [`MICRO-X110_Part5_ModularPayloadKit_4in1_02mm.stl`](stl/MICRO-X110_Part5_ModularPayloadKit_4in1_02mm.stl) | รวม 5A+5B+5C+5D วางเรียบ (`Support: OFF`) | 7,850 | 7.41 cm³ | **8.30 g** | `0 Open Edges` |
| **Part 5A • เมาท์กล้อง 14×14mm** | [`MICRO-X110_Part5A_CameraPod_14mm_02mm.stl`](stl/MICRO-X110_Part5A_CameraPod_14mm_02mm.stl) | กล้อง Nano FPV / XIAO S3 Sense (`4× M2×4mm`) | 976 | 1.32 cm³ | **1.48 g** | `0 Open Edges` |
| **Part 5B • เมาท์ LiDAR กันชนหน้า** | [`MICRO-X110_Part5B_LidarPod_TFLuna_VL53L5CX_02mm.stl`](stl/MICRO-X110_Part5B_LidarPod_TFLuna_VL53L5CX_02mm.stl) | `TF-Luna` 8m / `VL53L5CX` 8×8 (`4× M2×4mm`) | 1,318 | 2.55 cm³ | **2.85 g** | `0 Open Edges` |
| **Part 5C • ฐานอเนกประสงค์ M2** | [`MICRO-X110_Part5C_UniversalDeck_02mm.stl`](stl/MICRO-X110_Part5C_UniversalDeck_02mm.stl) | ตาราง M2 3×3 (ระยะห่าง `5 mm` / กว้าง `10 mm`) + ช่องเคเบิลไทร์ | 2,832 | 0.93 cm³ | **1.04 g** | `0 Open Edges` |
| **Part 5D • แท่น LiDAR หมุน 360° (`LD19`)** | [`MICRO-X110_Part5D_Omni360LidarPod_LD19_02mm.stl`](stl/MICRO-X110_Part5D_Omni360LidarPod_LD19_02mm.stl) | พลิกคว่ำเรียบ (`38.6×38.6×5.0 mm`, `4× M2.5` + `4× M2×4mm`, `Support: OFF`) | 2,724 | 2.62 cm³ | **2.93 g** | `0 Open Edges` |

---

## ระบบต่อยอด Modular Expansion (ติดกล้อง / LiDAR / เซนเซอร์เสริม / เซอร์โว)

| Part 5B • Forward LiDAR Pod (`TF-Luna` / `VL53L5CX 8×8`) | Part 5A • Nano FPV / AI Camera Pod (`14×14 mm` 15° Tilt) |
| :---: | :---: |
| ![Forward LiDAR Pod](docs/preview_modular_lidar.png) | ![Nano FPV Camera Pod](docs/preview_modular_camera.png) |

บนหลังคา `Part 3: Modular Canopy` ออกแบบจุดยึด **สกรู `4× M2 × 4 mm` มาตรฐานเดียวกันทั้ง 5A / 5B / 5C (`±10.8 mm, +7.0 / -6.2 mm` หรือ `21.6 × 13.2 mm`)** ล้อมรอบหลุมเสาอากาศ `U.FL` ทำให้ถอดเปลี่ยนโมดูลเสริมได้ใน 30 วินาทีโดยไม่บังสัญญาณ Wi-Fi พร้อม **2 พอร์ตขยายสัญญาณ** บนแผ่น Perfboard:
- **`I2C-EXP` (ฝั่งซ้าย 4 ขา: `3V3 / GND / SDA(D0) / SCL(D5)`):** ต่อพ่วงเซนเซอร์ I2C ได้พร้อมกันหลายตัว (กดปุ่ม **`Scan I2C`** บนจอมือถือเพื่อตรวจจับอัตโนมัติใน [`payload_bus.h`](firmware/micro_x110_fc/payload_bus.h))
- **`UART / AUX-EXP` (ฝั่งขวา 4 ขา: `+3.7V / GND / D6(TX or Servo) / D7(RX or Nav LED)`):** ต่อ `TF-Luna` LiDAR (`TX → D7`, `RX → D6`, เปิด `#define ENABLE_TFLUNA_LIDAR` มีระบบเบรกหลบสิ่งกีดขวางอัตโนมัติ `< 65 cm`), จ่ายไฟกล้อง FPV, ต่อ `Optical Flow` / `GPS` หรือคุม **Micro Servo 50Hz / ก้ม-เงยกล้อง (`#define ENABLE_AUX_SERVO`)** จากสไลเดอร์บนมือถือ

> [!WARNING]
> **ข้อควรทราบเรื่องการใช้ขาร่วมกันบน `D6` และ `D7` (Mutually Exclusive):**
> - ขา **`D6 (GPIO 21)`** ใช้ร่วมกันระหว่าง `UART1 TX (→ TF-Luna RX)` กับ `Aux Servo 50Hz` — **ห้ามเปิด `ENABLE_TFLUNA_LIDAR` และ `ENABLE_AUX_SERVO` พร้อมกัน** (โค้ดมี `#error` ป้องกันไว้)
> - ขา **`D7 (GPIO 20)`** ใช้ร่วมกันระหว่าง `Nav LEDs` กับ `UART1 RX (← TF-Luna TX)` — เมื่อเปิด `#define ENABLE_TFLUNA_LIDAR` ระบบจะ **ปิดการทำงานของ Nav LEDs อัตโนมัติ**

### ตารางความเข้ากันได้ของอุปกรณ์เสริม & น้ำหนักบรรทุก (Payload Guide — MTOW ≤ 80 g)

*คำนวณจากน้ำหนักบินพื้นฐาน `64.7 g` (ใส่การ์ด) / `58.3 g` (ถอดการ์ด) และแรงยกรวมมอเตอร์ 8520 = `124 g`*

| อุปกรณ์ต่อยอด | น้ำหนักรวม Pod | พอร์ตที่ใช้ | บินบนมอเตอร์ `8520` ได้ไหม? | หมายเหตุวิศวกรรม |
| :--- | :---: | :---: | :---: | :--- |
| **กล้อง Nano FPV (`C02 / C03 / Ant`) หรือ `XIAO S3 Sense`** | `~5.2 g` (`1.5g` Pod + `3.7g` กล้อง) | `UART/AUX-EXP` (`+3.7V`) | **บินได้สบาย** (TWR `~1.77 : 1` / ถอดการ์ด `1.95 : 1`) | ใช้ `Part 5A CameraPod` ปรับมุมเงย `0°–25°` |
| **Solid-State 8×8 LiDAR (`VL53L5CX` 64 จุด 3D)** | `~4.4 g` (`2.9g` Pod + `1.5g` โมดูล) | `I2C-EXP` (`D0/D5`) | **บินได้สบาย** (TWR `~1.79 : 1`) | ใช้ `Part 5B LidarPod` ทำ 3D Depth / หลบสิ่งกีดขวาง |
| **Mini LiDAR 8 เมตร (`TF-Luna` / `TFmini-S`)** | `~7.9 g` (`2.9g` Pod + `5.0g` TF-Luna) | `UART-EXP` (`TX→D7, RX→D6`) | **บินได้** (TWR `~1.71 : 1` / ถอดการ์ด `1.87 : 1`) | มีไดรเวอร์พร้อมเบรกอัตโนมัติใน `payload_bus.h` *(ปิด Nav LED บน D7)* |
| **เลเซอร์ล็อกความสูง (`VL53L0X` / `VL53L1X`)** | `~1.1 g` | `I2C-EXP` (`D0/D5`) | **บินได้สบาย** (TWR `~1.88 : 1`) | ติดบนจมูก `Part 1` ชี้ลงช่อง `Ø 5.2 mm` ใช้ร่วมกับ Pod บนหลังคาได้! |
| **`Optical Flow` (`MTF-01`) / Baro (`BMP280`) / Micro Servo** | `~2 – 6 g` (`1.0g` Deck + อุปกรณ์) | `I2C-EXP` / `D6 Servo` | **บินได้สบาย** (TWR `~1.75 – 1.86 : 1`) | ใช้ `Part 5C UniversalDeck` ตาราง M2 `5/10 mm` หรือรัดเคเบิลไทร์ |
| **LiDAR หมุน 360° (`LDROBOT LD19 / D300` • `Part 5D`)** | **`49.9 g`** (`2.93g` Pod + `47.0g` LD19) | `UART-EXP` (`TX→D7 @ 230400`, `5V Boost`) | **ต้องอัปเกรดเป็น `1103 Brushless`** *(เกิน MTOW 80g ของ `8520`!)* | มี STL `Part 5D`, ไดรเวอร์ CRC-8 (`#define ENABLE_OMNI_LIDAR`), และ **Simulator สถานการณ์ที่ 7 (`TWR ~2.05 : 1`)** พร้อมใช้งานแล้ว! |

---

## ตาราง Pinout บอร์ด Seeed Studio XIAO ESP32-C3 (Boot-Safe 100%)

| หน้าที่ | ขาบน XIAO ESP32-C3 | GPIO | ปลายทางที่เชื่อมต่อ |
| :--- | :---: | :---: | :--- |
| **I2C SDA (IMU + VL53L0X)** | `D0` | `GPIO 2` | `MPU6050 SDA` + `I2C-EXP` + *(เสริม)* `VL53L0X SDA` *(R 4.7kΩ บน GY-521 ดึง HIGH ตอนบูต)* |
| **วัดไฟแบต Real-Time (VBAT)** | `D1` | `GPIO 3` | จุดกลาง R `100kΩ` (ต่อ `+3.7V`) / R `100kΩ` (ต่อ `GND`) + Cap `0.1µF` (`ADC1_CH3`) |
| **M2 PWM (หน้าขวา CCW)** | `D2` | `GPIO 4` | MOSFET Q2 Gate (`SI2302`) + R `10kΩ` ลง GND |
| **M3 PWM (หลังซ้าย CCW)** | `D3` | `GPIO 5` | MOSFET Q3 Gate (`SI2302`) + R `10kΩ` ลง GND |
| **M1 PWM (หน้าซ้าย CW)** | `D4` | `GPIO 6` | MOSFET Q1 Gate (`SI2302`) + R `10kΩ` ลง GND |
| **I2C SCL (IMU + VL53L0X)** | `D5` | `GPIO 7` | `MPU6050 SCL` + `I2C-EXP` + *(เสริม)* `VL53L0X SCL` |
| **UART1 TX / Aux Servo 50Hz** | `D6` | `GPIO 21` | `UART/AUX-EXP` (`→ TF-Luna RX` **หรือ** สัญญาณ `Aux Servo 50Hz` — เลือกอย่างใดอย่างหนึ่ง) |
| **Nav LEDs / UART1 RX** | `D7` | `GPIO 20` | **3× LED ผ่าน R `220Ω` แยกตัวละ 1 ตัว (`3× 220Ω`) → GND** **หรือ** `← TF-Luna TX` *(เปิด TF-Luna จะปิด Nav LED)* |
| **M4 PWM (หลังขวา CW)** | `D10` | `GPIO 10` | MOSFET Q4 Gate (`SI2302`) + R `10kΩ` ลง GND |
| **ไม่ได้ใช้งาน (Boot-Safe)** | `D8` / `D9` | `GPIO 8` / `9` | **เว้นว่าง 100%** (เลี่ยงขา Strapping ของ ESP32-C3) |
| **ไฟเลี้ยง XIAO & ชาร์จ 1S** | `BAT+` / `BAT-` (ใต้บอร์ด) | — | จั๊มสายเล็กจากรางไฟหลัก `+3.7V / GND` *(ห้ามดึงกระแสมอเตอร์ผ่านบอร์ด XIAO)* |
| **สายอากาศ Wi-Fi 2.4GHz** | `ขั้ว U.FL` | — | ร้อยสาย Coax ผ่านช่องข้างซ้าย Canopy แปะลงหลุม `20.0 × 7.4 mm` บนหลังคา |

---

## รายการอุปกรณ์และงบประมาณ (BOM สำหรับผู้ที่มี XIAO C3 + MPU6050 + อะไหล่พื้นฐานแล้ว)

| # | อุปกรณ์ | สถานะ / สเปกแนะนำ | งบซื้อเพิ่ม (฿) | น้ำหนัก (g) |
| :-: | :--- | :--- | :---: | :---: |
| 1 | **Seeed Studio XIAO ESP32-C3 + เสา U.FL** | มีอยู่แล้ว (`21×17.5mm` • ชาร์จ 1S ในตัว) | 0 *(ซื้อใหม่ ~160)* | 2.1 |
| 2 | **MPU6050 (GY-521)** | มีอยู่แล้ว (วางกลางลำบนโฟม 3M หนา 2mm) | 0 *(ซื้อใหม่ ~45)* | 1.9 |
| 3 | **มอเตอร์ Coreless 8520 (3.7V)** | สั่งใหม่ 4 ตัว (**2 CW + 2 CCW**) | 160 | 19.6 |
| 4 | **ใบพัด 55 มม. (รูแกน 1 มม.)** | สั่งใหม่ 2 ชุดเผื่อสำรอง | 35 | 1.6 |
| 5 | **MOSFET `SI2302` / `AO3400` + ไดโอด `1N5819`** | สั่งใหม่ตัวละ ~1–2฿ (ใช้ร่วมกับ R `10kΩ`/`100kΩ`/`3× 220Ω` + Cap + Perfboard ที่มีแล้ว) | 25 | 4.8 |
| 6 | **แบต LiPo 1S 3.7V 600mAh 30C (PH2.0)** | สั่งใหม่เกรดโดรน **25C–30C+** *(แบต 402030 250mAh ใช้เทสต์บนโต๊ะได้แต่บินจริงไม่ได้)* | 100 | 13.8 |
| 7 | **ปลั๊ก `PH2.0` + สกรู `4× M2×10mm` + น็อตหกเหลี่ยม `4× DIN 934 M2` + `3× LED`** | สั่งเสริมจุกจิก *(สำหรับติด Pod เสริมเพิ่มสกรู `4× M2×4mm`)* | 25 | 2.6 |
| 8 | **โครงพิมพ์ 3D (Hyper PLA 0.2mm)** | พิมพ์เองจากไฟล์ใน `stl/` (~18.3g • ค่าเส้นประเมิน ~30฿) | ~30 | 18.3 |
| | **รวมทั้งลำ (พร้อมบิน • MTOW ≤ 80g)** | **อัตราส่วนแรงยกต่อน้ำหนัก `1.92 : 1` (ถอดการ์ดได้ `58.3 g` → `2.13 : 1`)** | **~375 ฿** | **~64.7 g** |

---

## การรัน Web 3D CAD Studio และสคริปต์สร้าง STL/3MF

```bash
npm install
npm run dev          # เปิดหน้าเว็บ Interactive 3D CAD Studio (http://localhost:5173)
npm run generate:stl # สังเคราะห์ไฟล์ .STL (10 ไฟล์) + .3MF (11 ชิ้น) + cad_manifest.json พร้อมรัน CI Gates (Topology / Overhang / Collisions)
npm run build        # Build สำหรับ Production
```

- **คู่มือสอนประกอบละเอียดทีละขั้น (10 บท + ภาพประกอบ 3D + ตารางแก้ปัญหา):** **[`ASSEMBLY_TUTORIAL.md`](ASSEMBLY_TUTORIAL.md)**
- **คู่มืออ้างอิงสเปก Slicer 0.2mm, Pinout และจูน PID:** **[`BUILD_AND_PID_GUIDE.md`](BUILD_AND_PID_GUIDE.md)**

---

## License

เผยแพร่ภายใต้สัญญาอนุญาต [MIT License](LICENSE)
