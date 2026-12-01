# MICRO-X110 • DIY ≤600฿ Micro Drone (Manifold 3D CAD Studio & 0.2mm STL Suite)

โปรเจกต์โดรนจิ๋ว **Micro Brushed Quadcopter (Wheelbase 110 mm)** สร้างเองในงบไม่เกิน **600 บาท (~570 บาท)** ควบคุมและจูน PID ผ่าน **Wi-Fi บนสมาร์ตโฟน** (ไม่ต้องซื้อรีโมท RC แยก) ออกแบบโมเดล 3D ทุกชิ้นด้วย **Manifold 3D Solid CAD Kernel (C++/WASM)** ให้เป็นเนื้อตันปิดสนิทระดับวิศวกรรม (**100% Watertight 2-Manifold • `0 Open Edges` • `0 Non-Manifold Edges`**) สำหรับหัวฉีดละเอียด **`0.2 mm` (Hyper PLA)** โดยพิมพ์วางเรียบบนฐาน `Z = 0` แบบ **ไม่ใช้ Support 100% (`Support: OFF`)**

| Interactive 3D Manifold CAD Studio | 1:1 Support-Free Slicer Build Plate (`198×191 mm`) |
| :---: | :---: |
| ![3D CAD Studio](docs/preview_cad_studio.png) | ![3D Print Plate](docs/preview_print_plate.png) |

---

## จุดเด่นเชิงวิศวกรรม (CAD & Engineering Highlights)

- **100% Watertight Manifold Solids (`manifold-3d`):** โมเดลพิมพ์จริงทั้ง 4 ส่วนผ่าน Boolean CSG และการตรวจสอบ Half-Edge Topology (`OpenEdges = 0`, `NonManifold = 0`) พร้อมเข้า Slicer ทุกตัวทันทีโดยไม่มีปัญหาผิวซ้อนหรือขอบรั่ว
- **ปรับแต่งเฉพาะสำหรับหัวฉีด `0.2 mm` + Hyper PLA:**
  - **Fillet โค้งรับแรง `R = 3.8 mm` (C1 Tangential Clipper2 Offset)** เชื่อมทุกโคนแขนและเบ้ามอเตอร์ ลดจุดสะสมความเค้นเวลาลงจอดแรง
  - **เบ้ามอเตอร์ผ่าบีบ `Ø 8.54 mm`** พร้อมกรวยนำร่องด้านบน `45°` (`0.70 mm`), ลบคมกันตีนช้างด้านล่าง (`0.38 mm Elephant-Foot Relief`), ช่องระบายความร้อนมอเตอร์ด้านข้าง และบ่าล็อกการ์ดใบพัด (`Snap Bead`)
  - **ร่องฝังสายมอเตอร์กลางแขนกว้าง `1.26 mm`** ขนาบด้วยคานเสริมแรงคู่ทรงตัว T (`Twin T-Ribs 0.84 mm` = 4 รอบหัวฉีด `0.2 mm`) พร้อมช่องลอดสายขึ้นแผงวงจรที่โคนแขน
  - **เสายึดบอร์ดพร้อมรูสกรู M2 จริง (`Ø 1.76 mm` Self-Tapping + Counterbore)** ร้อยยึด `AeroCanopy` + `Perfboard` + `MainFrame` + `SkidCradle` เข้าด้วยกันอย่างแม่นยำ
  - **ขาตั้งคู่ A-Frame `≤ 42°` & การ์ดใบพัดทรงโค้ง `Crown-Arch 360°`** ออกแบบให้วางฐานเรียบบน `Z = 0` เต็มหน้า ไม่มีคานลอยกลางอากาศ พิมพ์จบในแผ่นเดียวขนาด **`198.4 × 190.8 mm`** (รองรับทั้งเครื่องฐาน `220×220 mm` และ `256×256 mm`)
- **Interactive Web 3D CAD Studio (Three.js + Manifold WASM):**
  - หมุนสำรวจครบทุกชิ้นส่วน (เฟรม 4 ชิ้น + ESP32-S2 Mini + MPU6050 + แผงวงจร MOSFET + มอเตอร์ 8520 + ใบพัดบิดมุมจริง + สายไฟซิลิโคนเดินในร่องแขน)
  - **เครื่องมือผ่าดูหน้าตัดสด (`Live Cross-Section Cut` แกน X / Y / Z)**, โหมดเส้นขอบวิศวกรรม **CAD Feature Edges (`30°`)**, โหมดแยกชิ้นประกอบ (**Exploded View**), โหมด **X-Ray Isolate**, พรีวิวฐานพิมพ์ 3D และจำลองการบิน **PID Auto-Hover**

---

## ไฟล์พิมพ์ 3D พร้อมใช้งาน (`stl/` — คลิกดูโมเดล 3D บน GitHub ได้ทันที!)

> GitHub รองรับการแสดงผลไฟล์ `.stl` แบบ 3D Interactive ในเบราว์เซอร์โดยตรง สามารถคลิกที่ชื่อไฟล์ด้านล่างเพื่อหมุนดูแต่ละชิ้นได้เลย

| ชิ้นส่วน | ไฟล์ `.STL` / `.3MF` ใน Repo | การวางบนฐานพิมพ์ | Triangles | ปริมาตร | น้ำหนัก Hyper PLA | Topology |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **โปรเจกต์รวมแยกชิ้น (.3MF)** | [`MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf`](stl/MICRO-X110_FullPlate_256x256_02mm_NoSupport.3mf) | จัดเรียง 7 ชิ้นอิสระ (`198×191 mm`) | 47,824 | 14.98 cm³ | **16.78 g** | Lossless 3MF |
| **แผ่นพิมพ์รวมทั้งลำ (.STL)** | [`MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl`](stl/MICRO-X110_FullPlate_256x256_02mm_NoSupport.stl) | พิมพ์ครั้งเดียวครบทั้งลำ (`Z = 0`) | 47,824 | 14.98 cm³ | **16.78 g** | `0 Open Edges` |
| **Part 1 • โครงหลัก X-Frame** | [`MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl`](stl/MICRO-X110_Part1_MainFrame_02mm_NoSupport.stl) | วางหงายปกติ (`Support: OFF`) | 15,488 | 6.74 cm³ | **7.55 g** | `0 Open Edges` |
| **Part 2 • ขาตั้ง A-Frame & รังแบต** | [`MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl`](stl/MICRO-X110_Part2_SkidCradle_02mm_NoSupport.stl) | พลิกคว่ำเรียบให้แล้ว (`Support: OFF`) | 5,114 | 2.32 cm³ | **2.59 g** | `0 Open Edges` |
| **Part 3 • ฝาครอบ Aero Canopy** | [`MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl`](stl/MICRO-X110_Part3_AeroCanopy_02mm_NoSupport.stl) | วางหงายปกติ (`Support: OFF`) | 5,228 | 0.98 cm³ | **1.10 g** | `0 Open Edges` |
| **Part 4 • การ์ดใบพัด 360° (4 วง)** | [`MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl`](stl/MICRO-X110_Part4_PropGuards4x_02mm_NoSupport.stl) | วางหงายฐานก้านติดพื้น (`Support: OFF`) | 22,032 | 4.94 cm³ | **5.53 g** | `0 Open Edges` |

---

## รายการอุปกรณ์และงบประมาณ (BOM ≤ 600 บาท)

| # | อุปกรณ์ | สเปก / คำค้นหาออนไลน์ (Shopee / Lazada) | จำนวน | ราคาประมาณ (฿) | น้ำหนัก (g) |
| :-: | :--- | :--- | :-: | :-: | :-: |
| 1 | **ESP32-S2 Mini** | บอร์ด `Wemos LOLIN S2 Mini` (Wi-Fi FC ในตัว) | 1 | 85 | 3.4 |
| 2 | **MPU6050 (GY-521)** | เซนเซอร์ 6-Axis Gyro + Accelerometer (I2C) | 1 | 45 | 1.9 |
| 3 | **มอเตอร์ Coreless 8520** | `8520 3.7V coreless motor` (2 CW + 2 CCW) | 4 | 160 | 19.6 |
| 4 | **ใบพัด 55 มม.** | `55mm propeller 1mm shaft` (ซื้อ 2 ชุดเผื่อสำรอง) | 4 ใบ | 35 | 1.6 |
| 5 | **MOSFET ขับมอเตอร์** | `SI2302` หรือ `AO3400` (SOT-23 Logic-Level N-MOSFET) | 4 | 15 | 0.2 |
| 6 | **ชุดวงจรกำลัง & กรองไฟ** | ไดโอด `1N5819` (4×) + `R 10kΩ` (4×) + `Cap 470µF 10V` + แผ่น Perfboard | 1 ชุด | 30 | 4.6 |
| 7 | **แบตเตอรี่ LiPo 1S + ที่ชาร์จ** | `3.7V 600mAh 30C LiPo (PH2.0)` + สายชาร์จ USB 1S | 1 ชุด | 135 | 13.8 |
| 8 | **สายไฟซิลิโคน & สกรู M2** | ปลั๊ก `PH2.0` ตัวเมีย + สาย `26/22 AWG` + `3× LED` + สกรู `M2×10mm` (4×) | 1 ชุด | 35 | 2.3 |
| 9 | **โครงพิมพ์ 3D (Hyper PLA)** | พิมพ์เองด้วยหัวฉีด `0.2 mm` รวม 4 ส่วน | ~17 g | ~30 | 16.8 |
| | **รวมทั้งลำ (พร้อมบิน)** | **อัตราส่วนแรงยกต่อน้ำหนัก `1.93 : 1` (ถอดการ์ดได้ `2.11 : 1`)** | | **~570 ฿** | **~64.2 g** |

---

## เช็กลิสต์เครื่องมือและสิ่งที่มักลืมเตรียม

- **หัวแร้งบัดกรีปลายแหลม + ตะกั่ว + ฟลักซ์ + แหนบปลายแหลม** (จำเป็นสำหรับบัดกรี MOSFET `SI2302` ตัวจิ๋วและสายมอเตอร์)
- **มัลติมิเตอร์ (Multimeter)** สำหรับเช็กขั้วช็อต (`Continuity`) ก่อนเสียบแบตเตอรี่ทุกครั้ง
- **เครื่องชั่งดิจิทัลละเอียด `0.1 g`** เพื่อคุมน้ำหนักรวมทั้งลำไม่ให้เกิน `70 g`
- **เทปโฟมสองหน้า 3M (หนา ~2 มม.)** สำหรับรองใต้ `MPU6050` ซับแรงสั่นสะเทือนจากมอเตอร์
- **ข้อควรระวังสำคัญ:** ต้องมี **คาปาซิเตอร์ `470µF 10V`** คร่อมไฟแบตเตอรี่เพื่อกันไฟตกวูบ (`Voltage Sag`) ตอนเร่งมอเตอร์พร้อมกัน 4 ตัว และต้องใช้แบตเกรดโดรน **`25C–30C` ขึ้นไปเท่านั้น**

---

## การรัน Web 3D CAD Studio และการสร้างไฟล์ STL ใหม่จากโค้ด

```bash
# 1. ติดตั้ง Dependencies
npm install

# 2. เปิดหน้าเว็บ Interactive 3D CAD Studio (http://localhost:5173)
npm run dev

# 3. สังเคราะห์ไฟล์ .STL และ .3MF ใหม่ทั้งหมดจาก Manifold CAD Kernel พร้อมตรวจเช็ก Watertight Topology
npm run generate:stl

# 4. Build สำหรับ Production
npm run build
```

---

## โครงสร้างโปรเจกต์ (Repository Structure)

```text
├── stl/                          # ไฟล์พิมพ์จริง .STL (5 ไฟล์) + .3MF แยกชิ้น + cad_manifest.json
├── src/
│   ├── cad/
│   │   ├── manifoldParts.ts      # Parametric 3D Solid CAD Kernel (Manifold CSG, Fillets, Bores, Louvers)
│   │   └── stlAnd3mfExporter.ts  # ตัวแปลง Mesh, Binary STL Serializer และ Lossless Multi-Object 3MF
│   ├── models/                   # โมเดลประกอบ Three.js (Frame, Electronics, 8520 Motors, Twisted Props, Wiring)
│   ├── textures/                 # Procedural PBR Textures (PCB Silkscreen, Brushed Aluminum, Hyper PLA Layer Bump)
│   ├── data/partsData.ts         # ข้อมูล BOM, น้ำหนัก CAD, Pinout และโปรไฟล์ Slicer หัวฉีด 0.2mm
│   ├── main.ts                   # ระบบควบคุมกล้อง, Section Cut, CAD Edges, Raycast Inspector & Flight Sim
│   └── style.css                 # UI สไตล์วิศวกรรม CAD Studio
├── scripts/
│   └── generate-cad-files.ts     # CLI สร้างไฟล์ .STL/.3MF อัตโนมัติพร้อม Half-Edge Watertight Verifier
├── firmware/
│   └── micro_x110_fc/            # Firmware ESP32-S2 Mini (250Hz PID Loop + Mobile Wi-Fi Web Controller)
└── BUILD_AND_PID_GUIDE.md        # คู่มือตั้งค่า Slicer 0.2mm, ลำดับบัดกรี, เช็กไฟ และวิธีจูน PID ทีละขั้น
```

อ่านขั้นตอนการตั้งค่า Slicer หัวฉีด `0.2 mm`, ลำดับการบัดกรี, การเช็กไฟด้วยมัลติมิเตอร์ และวิธีจูน PID อย่างละเอียดต่อได้ที่ **[BUILD_AND_PID_GUIDE.md](BUILD_AND_PID_GUIDE.md)**

---

## License

เผยแพร่ภายใต้สัญญาอนุญาต [MIT License](LICENSE) — สามารถนำไปพิมพ์ ดัดแปลง และต่อยอดเพื่อการเรียนรู้ได้อย่างเสรี
