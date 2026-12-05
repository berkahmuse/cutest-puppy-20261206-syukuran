// Draw the Cutest Puppy — golden pup in a flower meadow, butterfly on its
// nose, one paw raised in a wave. Pure Node stdlib rasteriser, 2x
// supersampled, hand-encoded PNG at 1024x1024.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SS = 2;
const W = 1024;
const S = W * SS;
type RGB = [number, number, number];

class Painter {
  data = new Uint8ClampedArray(S * S * 4);
  private seed = 20261206;

  rnd(): number {
    this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
    return this.seed / 0x7fffffff;
  }

  private blend(x: number, y: number, c: RGB, a: number): void {
    if (x < 0 || y < 0 || x >= S || y >= S || a <= 0) return;
    const i = (y * S + x) * 4;
    const ia = 1 - a;
    this.data[i] = c[0] * a + this.data[i] * ia;
    this.data[i + 1] = c[1] * a + this.data[i + 1] * ia;
    this.data[i + 2] = c[2] * a + this.data[i + 2] * ia;
    this.data[i + 3] = 255;
  }

  sky(top: RGB, horizon: RGB, sun: RGB): void {
    for (let y = 0; y < S; y++) {
      const t = Math.min(1, y / (S * 0.72));
      const r = top[0] + (horizon[0] - top[0]) * t;
      const g = top[1] + (horizon[1] - top[1]) * t;
      const b = top[2] + (horizon[2] - top[2]) * t;
      for (let x = 0; x < S; x++) {
        const dx = x / S - 0.82;
        const dy = y / S - 0.14;
        const d = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 1.9);
        const k = d * d * 0.7;
        const i = (y * S + x) * 4;
        this.data[i] = r + (sun[0] - r) * k;
        this.data[i + 1] = g + (sun[1] - g) * k;
        this.data[i + 2] = b + (sun[2] - b) * k;
        this.data[i + 3] = 255;
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1, rot = 0): void {
    cx *= SS; cy *= SS; rx *= SS; ry *= SS;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const ext = Math.sqrt(rx * rx + ry * ry);
    const x0 = Math.max(0, Math.floor(cx - ext)), x1 = Math.min(S - 1, Math.ceil(cx + ext));
    const y0 = Math.max(0, Math.floor(cy - ext)), y1 = Math.min(S - 1, Math.ceil(cy + ext));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx, dy = y - cy;
        const u = (dx * cos + dy * sin) / rx;
        const v = (-dx * sin + dy * cos) / ry;
        const q = u * u + v * v;
        if (q <= 1) this.blend(x, y, c, a * Math.min(1, (1 - q) * 24 + 0.5));
      }
    }
  }

  capsule(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB, a = 1): void {
    x1 *= SS; y1 *= SS; x2 *= SS; y2 *= SS; w *= SS;
    const minx = Math.max(0, Math.floor(Math.min(x1, x2) - w));
    const maxx = Math.min(S - 1, Math.ceil(Math.max(x1, x2) + w));
    const miny = Math.max(0, Math.floor(Math.min(y1, y2) - w));
    const maxy = Math.min(S - 1, Math.ceil(Math.max(y1, y2) + w));
    const vx = x2 - x1, vy = y2 - y1;
    const len2 = vx * vx + vy * vy || 1;
    for (let y = miny; y <= maxy; y++) {
      for (let x = minx; x <= maxx; x++) {
        let t = ((x - x1) * vx + (y - y1) * vy) / len2;
        t = Math.max(0, Math.min(1, t));
        const dx = x - (x1 + vx * t), dy = y - (y1 + vy * t);
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= w) this.blend(x, y, c, a * Math.min(1, (w - d) / (SS * 1.5) + 0.5));
      }
    }
  }

  polygon(points: [number, number][], c: RGB, a = 1): void {
    const pts = points.map(([x, y]) => [x * SS, y * SS] as [number, number]);
    const ys = pts.map((p) => p[1]);
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const y1 = Math.min(S - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) {
      const nodes: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          nodes.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
        }
      }
      nodes.sort((m, n) => m - n);
      for (let i = 0; i + 1 < nodes.length; i += 2) {
        for (let x = Math.ceil(nodes[i]); x <= nodes[i + 1]; x++) this.blend(x, y, c, a);
      }
    }
  }

  heart(cx: number, cy: number, size: number, c: RGB, a = 1): void {
    const ext = size * 1.25;
    for (let y = Math.floor((cy - ext) * SS); y <= (cy + ext) * SS; y++) {
      for (let x = Math.floor((cx - ext) * SS); x <= (cx + ext) * SS; x++) {
        const u = (x / SS - cx) / size;
        const v = -(y / SS - cy) / size;
        const q = u * u + v * v - 1;
        if (q * q * q - u * u * v * v * v <= 0) this.blend(x, y, c, a);
      }
    }
  }

  sparkle(cx: number, cy: number, r: number, c: RGB, a = 0.9): void {
    const k = r * 0.22;
    this.polygon(
      [[cx, cy - r], [cx + k, cy - k], [cx + r, cy], [cx + k, cy + k],
       [cx, cy + r], [cx - k, cy + k], [cx - r, cy], [cx - k, cy - k]],
      c, a,
    );
  }

  flower(cx: number, cy: number, r: number, petal: RGB, centre: RGB): void {
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 - Math.PI / 2;
      this.ellipse(cx + Math.cos(ang) * r * 0.85, cy + Math.sin(ang) * r * 0.85,
        r * 0.72, r * 0.72, petal, 0.96);
    }
    this.ellipse(cx, cy, r * 0.52, r * 0.52, centre);
  }

  // short fur strokes inside an ellipse region
  fur(cx: number, cy: number, rx: number, ry: number, c: RGB, n: number, a = 0.16): void {
    for (let i = 0; i < n; i++) {
      const ang = this.rnd() * Math.PI * 2;
      const rad = Math.sqrt(this.rnd()) * 0.92;
      const x = cx + Math.cos(ang) * rx * rad;
      const y = cy + Math.sin(ang) * ry * rad;
      const len = 12 + this.rnd() * 20;
      const dir = Math.PI / 2 + (this.rnd() - 0.5) * 0.9;
      this.capsule(x, y, x + Math.cos(dir) * len, y + Math.sin(dir) * len, 3.2, c, a);
    }
  }
}

const p = new Painter();
const GOLD: RGB = [242, 183, 106];
const GOLD_D: RGB = [214, 145, 72];
const GOLD_XD: RGB = [184, 114, 52];
const CREAM: RGB = [255, 244, 224];
const WHITE: RGB = [255, 253, 248];
const PINK: RGB = [255, 150, 178];
const PINK_D: RGB = [238, 104, 146];
const INK: RGB = [54, 38, 30];
const GREEN: RGB = [116, 196, 118];
const GREEN_D: RGB = [74, 156, 92];

// sky, sun glow, clouds, hills, meadow
p.sky([168, 220, 248], [255, 242, 206], [255, 236, 170]);
p.ellipse(840, 140, 74, 74, [255, 240, 180], 0.95);
p.ellipse(840, 140, 54, 54, [255, 248, 205]);
for (const [cx, cy, s] of [[190, 150, 1], [430, 96, 0.7], [660, 210, 0.55]] as [number, number, number][]) {
  p.ellipse(cx, cy, 104 * s, 40 * s, WHITE, 0.92);
  p.ellipse(cx - 56 * s, cy + 12 * s, 66 * s, 30 * s, WHITE, 0.9);
  p.ellipse(cx + 60 * s, cy + 10 * s, 72 * s, 32 * s, WHITE, 0.9);
  p.ellipse(cx + 4 * s, cy - 24 * s, 62 * s, 34 * s, WHITE, 0.95);
}
p.ellipse(120, 900, 560, 330, [150, 216, 150]);
p.ellipse(920, 920, 560, 340, [132, 206, 140]);
p.ellipse(512, 1080, 700, 360, GREEN);
p.ellipse(512, 930, 340, 48, GREEN_D, 0.4);

// tail curling around the left side
for (let i = 0; i < 10; i++) {
  const t0 = i / 10, t1 = (i + 1) / 10;
  p.capsule(330 - 120 * Math.sin(t0 * 2.2), 860 - 150 * t0,
            330 - 120 * Math.sin(t1 * 2.2), 860 - 150 * t1,
            36 - 14 * t0, GOLD);
}
p.ellipse(238, 712, 34, 30, CREAM, 1, 0.5);

// sitting body
p.ellipse(322, 798, 126, 148, GOLD, 1, 0.22);
p.ellipse(692, 798, 126, 148, GOLD, 1, -0.22);
p.ellipse(505, 716, 232, 256, GOLD);
p.fur(505, 716, 210, 235, GOLD_D, 130, 0.13);
p.ellipse(505, 756, 146, 198, CREAM);
p.ellipse(505, 792, 108, 150, WHITE, 0.85);
p.heart(505, 742, 34, [255, 196, 150], 0.75); // heart patch on the chest
// hind paws
for (const s of [-1, 1]) {
  p.ellipse(505 + s * 258, 922, 88, 44, GOLD);
  for (const t of [-30, 0, 30]) p.capsule(505 + s * 258 + t, 896, 505 + s * 258 + t, 920, 4.5, GOLD_XD, 0.8);
}
// left front leg down
p.capsule(418, 726, 412, 894, 47, GOLD);
p.ellipse(412, 914, 74, 45, CREAM);
for (const t of [-27, 0, 27]) p.capsule(412 + t, 886, 412 + t, 912, 4.5, GOLD_D, 0.8);

// ears: left flopped down, right perked sideways
p.ellipse(272, 430, 96, 222, GOLD_D, 1, 0.3);
p.fur(272, 430, 78, 200, GOLD_XD, 60, 0.16);
p.ellipse(292, 452, 52, 158, GOLD_XD, 0.5, 0.3);
p.ellipse(736, 330, 150, 84, GOLD_D, 1, -0.55);
p.fur(736, 330, 130, 66, GOLD_XD, 44, 0.16);
p.ellipse(726, 338, 104, 48, [255, 205, 170], 0.75, -0.55);

// head
p.ellipse(500, 420, 258, 240, GOLD);
p.ellipse(500, 452, 224, 200, [248, 199, 132], 0.75);
p.fur(500, 380, 230, 190, GOLD_D, 70, 0.1);
// cheek fluff
for (const s of [-1, 1]) {
  for (let i = 0; i < 6; i++) {
    p.capsule(500 + s * 228, 520 + i * 30, 500 + s * 252, 534 + i * 30, 20, GOLD);
  }
}
// muzzle
p.ellipse(500, 540, 142, 106, CREAM);
p.ellipse(500, 562, 112, 80, WHITE, 0.9);
// nose (butterfly lands here)
p.ellipse(500, 496, 52, 38, INK);
p.ellipse(479, 482, 17, 11, WHITE, 0.8, -0.5);
// smile + tongue
p.capsule(500, 532, 500, 562, 6, INK);
p.capsule(500, 562, 448, 586, 7, INK);
p.capsule(500, 562, 552, 586, 7, INK);
p.ellipse(500, 618, 44, 54, PINK);
p.ellipse(500, 612, 33, 43, [255, 172, 196]);
p.capsule(500, 578, 500, 656, 4.5, PINK_D, 0.75);

// eyes looking up at the butterfly, pupils high and inward
for (const s of [-1, 1]) {
  const ex = 500 + s * 122;
  p.ellipse(ex, 424, 47, 60, INK);
  p.ellipse(ex, 436, 37, 48, [92, 58, 40]);
  p.ellipse(ex - s * 8, 420, 26, 34, INK);
  p.ellipse(ex - s * 20, 392, 14, 18, WHITE);
  p.ellipse(ex + s * 14, 452, 8, 10, WHITE, 0.9);
  p.capsule(ex + s * 40, 380, ex + s * 72, 356, 7.5, INK);
  p.capsule(ex - 40, 330, ex - 4, 314, 8, GOLD_XD, 0.8);
  p.capsule(ex - 4, 314, ex + 38, 328, 8, GOLD_XD, 0.8);
}
p.ellipse(336, 536, 54, 31, PINK, 0.45, -0.2);
p.ellipse(664, 536, 54, 31, PINK, 0.45, 0.2);
for (const [fx, fy] of [[416, 534], [444, 550], [584, 534], [556, 550]] as [number, number][]) {
  p.ellipse(fx, fy, 5.5, 4.5, GOLD_XD, 0.6);
}

// right front leg raised in a wave, drawn over the cheek so it reads clearly
p.capsule(628, 716, 768, 556, 45, GOLD);
p.fur(700, 640, 62, 84, GOLD_D, 22, 0.14);
p.ellipse(792, 516, 64, 78, CREAM, 1, 0.3);
p.ellipse(792, 538, 29, 23, PINK, 0.92, 0.3);
for (const [tx, ty] of [[748, 472], [786, 452], [824, 464], [844, 496]] as [number, number][]) {
  p.ellipse(tx, ty, 15, 19, PINK, 0.92);
}

// flower crown
const crown: [number, number, number, RGB][] = [
  [330, 252, 26, [255, 170, 200]], [404, 214, 30, [255, 214, 120]],
  [492, 196, 33, [255, 150, 178]], [582, 208, 30, [196, 170, 255]],
  [660, 242, 26, [255, 190, 150]],
];
for (const [fx, fy, r, c] of crown) p.flower(fx, fy, r, c, [255, 236, 160]);
for (const [lx, ly] of [[366, 240], [448, 208], [538, 202], [622, 228]] as [number, number][]) {
  p.ellipse(lx, ly, 22, 11, GREEN_D, 0.9, 0.6);
}

// butterfly perched on the nose
p.ellipse(460, 428, 36, 24, [196, 150, 255], 0.95, -0.6);
p.ellipse(540, 428, 36, 24, [196, 150, 255], 0.95, 0.6);
p.ellipse(468, 458, 26, 18, [255, 170, 215], 0.95, 0.5);
p.ellipse(532, 458, 26, 18, [255, 170, 215], 0.95, -0.5);
p.ellipse(456, 422, 10, 8, WHITE, 0.85, -0.6);
p.ellipse(544, 422, 10, 8, WHITE, 0.85, 0.6);
p.capsule(500, 414, 500, 468, 8, [90, 64, 120]);
p.ellipse(500, 408, 12, 12, [90, 64, 120]);
p.capsule(494, 398, 470, 370, 3.5, [90, 64, 120]);
p.capsule(506, 398, 530, 370, 3.5, [90, 64, 120]);
p.ellipse(468, 368, 6, 6, PINK_D);
p.ellipse(532, 368, 6, 6, PINK_D);

// foreground grass + flowers
for (let i = 0; i < 150; i++) {
  const gx = p.rnd() * 1024;
  const gy = 880 + p.rnd() * 140;
  p.capsule(gx, gy, gx - 7 + p.rnd() * 14, gy - 26 - p.rnd() * 26, 3.4,
    p.rnd() > 0.5 ? GREEN_D : [140, 214, 140], 0.85);
}
const petalColours: RGB[] = [[255, 170, 200], [255, 255, 255], [255, 214, 120], [196, 170, 255]];
for (let i = 0; i < 34; i++) {
  const fx = 30 + p.rnd() * 964;
  const fy = 820 + p.rnd() * 190;
  if (Math.abs(fx - 505) < 300 && fy < 950) continue;
  p.flower(fx, fy, 11 + p.rnd() * 9, petalColours[i % petalColours.length], [255, 230, 140]);
}
p.sparkle(128, 330, 24, WHITE);
p.sparkle(902, 560, 20, [255, 220, 130]);
p.heart(112, 560, 22, PINK, 0.85);
p.heart(912, 300, 17, PINK, 0.8);

// ---- downsample + PNG encode ----
const out = new Uint8ClampedArray(W * W * 4);
for (let y = 0; y < W; y++) {
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    for (let ch = 0; ch < 4; ch++) {
      let sum = 0;
      for (let dy = 0; dy < SS; dy++)
        for (let dx = 0; dx < SS; dx++)
          sum += p.data[((y * SS + dy) * S + x * SS + dx) * 4 + ch];
      out[o + ch] = sum / (SS * SS);
    }
  }
}

const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const raw = Buffer.alloc(W * (W * 4 + 1));
for (let y = 0; y < W; y++) {
  const row = y * (W * 4 + 1);
  raw[row] = 1;
  for (let x = 0; x < W * 4; x++) {
    const cur = out[y * W * 4 + x];
    const left = x >= 4 ? out[y * W * 4 + x - 4] : 0;
    raw[row + 1 + x] = (cur - left) & 0xff;
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(W, 4);
ihdr[8] = 8;
ihdr[9] = 6;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
