import * as THREE from 'three';

function createCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  options: { srgb?: boolean; repeat?: [number, number] } = {}
) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  if (options.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(options.repeat[0], options.repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Subtle FDM 3D-printed PLA layer-line bump texture
 */
export function create3DPrintBumpTexture() {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);

  // Horizontal micro layer striations + subtle extrusion grain
  for (let y = 0; y < 512; y += 4) {
    const shade = 112 + Math.sin(y * 0.8) * 14;
    ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
    ctx.fillRect(0, y, 512, 2);
    ctx.fillStyle = `rgb(${shade + 22}, ${shade + 22}, ${shade + 22})`;
    ctx.fillRect(0, y + 2, 512, 2);
  }

  // Fine micro noise
  const img = ctx.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 10;
    img.data[i] = Math.min(255, Math.max(0, img.data[i] + n));
    img.data[i + 1] = img.data[i];
    img.data[i + 2] = img.data[i];
  }
  ctx.putImageData(img, 0, 0);

  return finalizeTexture(canvas, { repeat: [4, 4] });
}

/**
 * Brushed Aluminum motor can grain texture
 */
export function createBrushedMetalTexture() {
  const { canvas, ctx } = createCanvas(512, 256);
  ctx.fillStyle = '#c8cfd6';
  ctx.fillRect(0, 0, 512, 256);

  for (let y = 0; y < 256; y++) {
    const v = 185 + Math.floor((Math.random() - 0.5) * 32);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 5})`;
    ctx.fillRect(0, y, 512, 1);
  }
  // Subtle laser etched batch text on motor shell
  ctx.fillStyle = 'rgba(65, 72, 82, 0.45)';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('8520  3.7V  50K-RPM  CORELESS', 42, 134);

  return finalizeTexture(canvas, { srgb: true });
}

/**
 * CNC Anodized Titanium + Gold Accent Brushless 1103 8000KV Outrunner Rotor Bell Texture
 */
export function createBrushlessBellTexture() {
  const { canvas, ctx } = createCanvas(512, 160);
  const grad = ctx.createLinearGradient(0, 0, 0, 160);
  grad.addColorStop(0, '#1e242e');
  grad.addColorStop(0.18, '#2b3342');
  grad.addColorStop(0.5, '#171c25');
  grad.addColorStop(0.84, '#272f3d');
  grad.addColorStop(1, '#11151d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 160);

  // Fine lathe-turned micro-grooves
  for (let y = 0; y < 160; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y, 512, 1);
  }

  // Twin CNC diamond-cut gold anodized bevel pinstripes
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 14, 512, 10);
  ctx.fillRect(0, 134, 512, 8);
  ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
  ctx.fillRect(0, 15, 512, 2);
  ctx.fillRect(0, 135, 512, 2);

  // Subtle machined knurl/flute dark slots around circumference
  for (let x = 16; x < 512; x += 64) {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
    ctx.fillRect(x, 30, 10, 14);
    ctx.fillRect(x, 114, 10, 14);
  }

  // Crisp laser-etched 1103 8000KV markings (repeated twice around rotor bell)
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('1103  8000KV', 32, 84);
  ctx.fillText('1103  8000KV', 288, 84);
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('3-PHASE BLDC • 1S-2S', 34, 104);
  ctx.fillText('3-PHASE BLDC • 1S-2S', 290, 104);

  return finalizeTexture(canvas, { srgb: true });
}

/**
 * Matte-Black ENIG 4-in-1 12A BLHeli_S / Bluejay Brushless ESC Top Silkscreen Texture
 */
export function createBrushlessEscTexture() {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.fillStyle = '#11161f';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle dark-slate copper plane relief
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, 476, 476);

  // Copper trace aesthetics from corners toward center
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 2;
  for (const [cx, cy] of [[60, 60], [452, 60], [60, 452], [452, 452]] as const) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(256, 256);
    ctx.stroke();
  }

  // White silkscreen corner labels (M1..M4 + U V W 3-phase labels)
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('M1', 30, 54);
  ctx.fillText('M2', 446, 54);
  ctx.fillText('M3', 30, 476);
  ctx.fillText('M4', 446, 476);

  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('U V W', 28, 76);
  ctx.fillText('U V W', 432, 76);
  ctx.fillText('U V W', 28, 450);
  ctx.fillText('U V W', 432, 450);

  // Center ESC branding silkscreen
  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.textAlign = 'center';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('4-IN-1 12A ESC', 256, 214);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 15px monospace';
  ctx.fillText('BLHeli_S / BLUEJAY • DShot300', 256, 238);
  ctx.fillStyle = '#f97316';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('1S-2S LiHV • 3-PHASE ×4', 256, 260);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('BT2.0 / A30  BAT+   GND', 256, 478);

  return finalizeTexture(canvas, { srgb: true });
}

/**
 * Seeed Studio XIAO ESP32-C3 Matte-Black PCB Top Texture + Gold Castellated Pads & Silkscreen
 */
export function createESP32Texture() {
  const { canvas, ctx } = createCanvas(512, 620);

  // Authentic Seeed Studio XIAO Matte-Black Solder Mask
  const grad = ctx.createLinearGradient(0, 0, 512, 620);
  grad.addColorStop(0, '#14171f');
  grad.addColorStop(0.5, '#1b202b');
  grad.addColorStop(1, '#101319');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 620);

  // Fine white outline border
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, 492, 600);

  // 7-pin Left & Right Gold Castellated Half-Hole Pads (Physical XIAO ESP32-C3 mounted rotated 180° with USB-C at Rear/+Z)
  // Top-view LEFT (front -> rear): D7, D8, D9, D10, 3V3, GND, 5V
  // Top-view RIGHT (front -> rear): D6, D5, D4, D3, D2, D1, D0
  const leftLabels = ['D7', 'D8', 'D9', 'D10', '3V3', 'GND', '5V'];
  const rightLabels = ['D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'];

  for (let i = 0; i < 7; i++) {
    const y = 110 + i * 74;

    // Left castellated gold pad
    ctx.fillStyle = '#e5be4a';
    ctx.beginPath();
    ctx.roundRect(0, y - 22, 66, 44, [0, 22, 22, 0]);
    ctx.fill();
    ctx.fillStyle = '#0c0f15';
    ctx.beginPath();
    ctx.arc(38, y, 12, 0, Math.PI * 2);
    ctx.fill();

    // Right castellated gold pad
    ctx.fillStyle = '#e5be4a';
    ctx.beginPath();
    ctx.roundRect(446, y - 22, 66, 44, [22, 0, 0, 22]);
    ctx.fill();
    ctx.fillStyle = '#0c0f15';
    ctx.beginPath();
    ctx.arc(474, y, 12, 0, Math.PI * 2);
    ctx.fill();

    // Crisp white silkscreen pin names
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(leftLabels[i], 76, y + 7);
    ctx.textAlign = 'right';
    ctx.fillText(rightLabels[i], 436, y + 7);
  }

  // Board silkscreen title & antenna U.FL indicator
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('XIAO ESP32C3', 256, 60);
  ctx.font = 'bold 15px monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('SEEED STUDIO • RISC-V', 256, 86);
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('U.FL 2.4G', 142, 114);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('B', 130, 520);
  ctx.fillText('R', 382, 520);

  return finalizeTexture(canvas, { srgb: true });
}

/**
 * 2.4GHz Stick-On FPC Patch Antenna Texture (Black Solder Mask + Gold Meander Trace)
 */
export function createUflAntennaTexture() {
  const { canvas, ctx } = createCanvas(512, 200);
  ctx.fillStyle = '#12151c';
  ctx.fillRect(0, 0, 512, 200);

  // Gold copper meander radiator trace
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(28, 100);
  ctx.lineTo(100, 100);
  ctx.lineTo(100, 42);
  ctx.lineTo(185, 42);
  ctx.lineTo(185, 158);
  ctx.lineTo(275, 158);
  ctx.lineTo(275, 42);
  ctx.lineTo(365, 42);
  ctx.lineTo(365, 158);
  ctx.lineTo(476, 158);
  ctx.lineTo(476, 54);
  ctx.stroke();

  // Subtle white RF print
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.font = 'bold 22px monospace';
  ctx.fillText('2.4GHz Wi-Fi / BLE', 32, 34);
  ctx.font = 'bold 16px monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('XIAO U.FL', 32, 182);

  return finalizeTexture(canvas, { srgb: true });
}

/**
 * Purple GY-VL53L0XV2 ToF Laser Altitude Sensor PCB Texture
 */
export function createVL53L0XTexture() {
  const { canvas, ctx } = createCanvas(256, 256);
  ctx.fillStyle = '#4c1d95';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 236, 236);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('VL53L0X', 128, 44);
  ctx.font = 'bold 14px monospace';
  ctx.fillStyle = '#ddd6fe';
  ctx.fillText('ToF LASER ALT', 128, 224);

  return finalizeTexture(canvas, { srgb: true });
}

/**
 * GY-521 MPU6050 Blue PCB Top Texture
 */
export function createMPU6050Texture() {
  const { canvas, ctx } = createCanvas(512, 400);

  // Classic GY-521 Cobalt Blue PCB
  const grad = ctx.createLinearGradient(0, 0, 512, 400);
  grad.addColorStop(0, '#104e9e');
  grad.addColorStop(1, '#0b3878');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 400);

  // Border line
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, 484, 372);

  // Copper traces
  ctx.strokeStyle = 'rgba(65, 145, 235, 0.45)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 8; i++) {
    const x = 66 + i * 54;
    ctx.beginPath();
    ctx.moveTo(x, 340);
    ctx.lineTo(x, 265);
    ctx.lineTo(256 + (i - 3.5) * 14, 210);
    ctx.stroke();
  }

  // 8-pin header pads along rear edge
  const pins = ['VCC', 'GND', 'SCL', 'SDA', 'XDA', 'XCL', 'AD0', 'INT'];
  for (let i = 0; i < 8; i++) {
    const x = 66 + i * 54;
    const y = 345;
    ctx.fillStyle = '#e5c158';
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#091b36';
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(pins[i], x, 314);
  }

  // Mounting holes top left & right
  for (const x of [58, 454]) {
    ctx.fillStyle = '#d4af37';
    ctx.beginPath();
    ctx.arc(x, 62, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#091b36';
    ctx.beginPath();
    ctx.arc(x, 62, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Silkscreen title
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GY-521', 256, 68);
  ctx.font = 'bold 18px monospace';
  ctx.fillStyle = '#bfdbfe';
  ctx.fillText('MPU-6050 6-DOF', 256, 100);

  // X and Y Orientation Arrows (authentic GY-521 silkscreen)
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 4;
  // X arrow (right)
  ctx.beginPath();
  ctx.moveTo(355, 200);
  ctx.lineTo(435, 200);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(435, 200);
  ctx.lineTo(420, 191);
  ctx.lineTo(420, 209);
  ctx.closePath();
  ctx.fill();
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('X', 452, 208);

  // Y arrow (up / forward)
  ctx.beginPath();
  ctx.moveTo(355, 200);
  ctx.lineTo(355, 130);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(355, 130);
  ctx.lineTo(346, 145);
  ctx.lineTo(364, 145);
  ctx.closePath();
  ctx.fill();
  ctx.fillText('Y', 355, 120);

  return finalizeTexture(canvas, { srgb: true });
}

/**
 * Custom FR-4 Green Perfboard MOSFET Driver Shield Texture
 */
export function createPerfboardTexture() {
  const { canvas, ctx } = createCanvas(512, 544);

  // Authentic FR-4 Emerald Green solder mask
  ctx.fillStyle = '#155e36';
  ctx.fillRect(0, 0, 512, 544);

  // Subtle fiberglass weave
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 512; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 544);
    ctx.stroke();
  }
  for (let j = 0; j < 544; j += 8) {
    ctx.beginPath();
    ctx.moveTo(0, j);
    ctx.lineTo(512, j);
    ctx.stroke();
  }

  // 2.54mm perfboard pad matrix (11 x 12 grid)
  const cols = 12;
  const rows = 13;
  const padX = 36;
  const padY = 38;
  const stepX = (512 - padX * 2) / (cols - 1);
  const stepY = (544 - padY * 2) / (rows - 1);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = padX + c * stepX;
      const y = padY + r * stepY;
      // Silver tinned ring
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(x, y, 8.5, 0, Math.PI * 2);
      ctx.fill();
      // Drill hole
      ctx.fillStyle = '#0c2918';
      ctx.beginPath();
      ctx.arc(x, y, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // White silkscreen perimeter & crisp boxed functional labels (avoiding pad overlaps)
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 484, 516);

  const drawSilkBadge = (
    text: string,
    x: number,
    y: number,
    align: CanvasTextAlign = 'left'
  ) => {
    ctx.font = 'bold 17px monospace';
    const w = ctx.measureText(text).width + 12;
    const bx = align === 'left' ? x - 4 : align === 'right' ? x - w + 4 : x - w / 2;
    ctx.fillStyle = '#155e36';
    ctx.fillRect(bx, y - 16, w, 22);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };

  drawSilkBadge('M1 CW', 24, 34, 'left');
  drawSilkBadge('M2 CCW', 488, 34, 'right');
  drawSilkBadge('M3 CCW', 24, 524, 'left');
  drawSilkBadge('M4 CW', 488, 524, 'right');

  ctx.fillStyle = '#155e36';
  ctx.fillRect(110, 258, 292, 26);
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px monospace';
  ctx.fillStyle = '#fde68a';
  ctx.fillText('4CH MOSFET DRV • 470uF', 256, 277);
  drawSilkBadge('PH2.0 1S', 256, 524, 'center');

  return finalizeTexture(canvas, { srgb: true });
}

/**
 * 1S 3.7V 600mAh 30C LiPo Pouch Label Texture
 */
export function createLiPoLabelTexture() {
  const { canvas, ctx } = createCanvas(512, 340);

  // Silver metallic pouch base
  const grad = ctx.createLinearGradient(0, 0, 512, 340);
  grad.addColorStop(0, '#c6ced8');
  grad.addColorStop(0.35, '#e2e8f0');
  grad.addColorStop(0.65, '#b6c0cc');
  grad.addColorStop(1, '#d1d8e0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 340);

  // Sleek dark high-discharge spec sticker
  ctx.fillStyle = '#111827';
  ctx.fillRect(40, 38, 432, 264);

  // Signal Orange accent bar
  ctx.fillStyle = '#f97316';
  ctx.fillRect(40, 38, 432, 24);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('HIGH DISCHARGE MICRO DRONE LIPO', 56, 56);

  // Main rating text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText('600mAh', 56, 134);

  ctx.fillStyle = '#fb923c';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText('30C', 326, 132);

  // Sub specs
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('1S  3.7V  •  2.22Wh', 56, 182);

  // Divider
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, 206);
  ctx.lineTo(456, 206);
  ctx.stroke();

  // Safety icons / polarity
  ctx.fillStyle = '#94a3b8';
  ctx.font = '15px monospace';
  ctx.fillText('MAX CHARGE: 4.20V (1C)   PH2.0', 56, 238);
  ctx.fillText('CAUTION: DO NOT PUNCTURE OR SHORT', 56, 264);

  // Polarity marks on right
  ctx.fillStyle = '#ef4444';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('+', 432, 245);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('−', 432, 276);

  return finalizeTexture(canvas, { srgb: true });
}

/**
 * 3M Dark Charcoal Anti-Vibration Foam Texture
 */
export function createFoamTexture() {
  const { canvas, ctx } = createCanvas(256, 256);
  ctx.fillStyle = '#252932';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 22 + Math.floor(Math.random() * 38);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }
  return finalizeTexture(canvas, { srgb: true, repeat: [2, 2] });
}

/**
 * Crisp 2D Canvas Sprite for CAD Callout Labels & CW/CCW Badges
 * Dynamically fits primary & subtext inside the pill border so long Print Bed callouts never clip.
 */
export function createLabelSprite(text: string, subtext = '', accentColor = '#38bdf8'): THREE.Sprite {
  const w = 640;
  const h = 128;
  const { canvas, ctx } = createCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  // Pill background
  const rx = 18;
  ctx.fillStyle = 'rgba(11, 17, 29, 0.90)';
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(12, 14, w - 24, h - 28, rx);
  ctx.fill();
  ctx.stroke();

  // Accent dot
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(44, h / 2, 10, 0, Math.PI * 2);
  ctx.fill();

  const textX = 70;
  const maxTextW = w - textX - 24; // 546px clear interior width

  // Auto-fit primary text cleanly inside pill
  let titleSize = 32;
  ctx.font = `bold ${titleSize}px "JetBrains Mono", monospace`;
  while (titleSize > 18 && ctx.measureText(text).width > maxTextW) {
    titleSize -= 2;
    ctx.font = `bold ${titleSize}px "JetBrains Mono", monospace`;
  }
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.fillText(text, textX, subtext ? 58 : 74, maxTextW);

  if (subtext) {
    let subSize = 21;
    ctx.font = `bold ${subSize}px "Noto Sans Thai", sans-serif`;
    while (subSize > 13 && ctx.measureText(subtext).width > maxTextW) {
      subSize -= 1;
      ctx.font = `bold ${subSize}px "Noto Sans Thai", sans-serif`;
    }
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(subtext, textX, 92, maxTextW);
  }

  const tex = finalizeTexture(canvas, { srgb: true });
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(28, 7, 1);
  sprite.renderOrder = 20;
  return sprite;
}
