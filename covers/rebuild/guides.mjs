// Composition guides for the pictures behind the dark wedges, one per ray, cut from the finished cover.
//   node guides.mjs <cover.png>      writes guides/ray-N.png and guides/guides.json
// Rays are numbered left to right along the bottom and right of the page, 1 to 8. In a guide, white is the part of the
// wedge that shows bare ground, grey is wedge hidden under the lettering, the cast or their shadows, black is everything
// else. guides.json keeps each guide's box on the page (1696 by 2528 units), so a finished picture can be laid back in.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from '../../node_modules/sharp/lib/index.js';

const HERE = dirname(fileURLToPath(import.meta.url)), W = 1696, H = 2528, SUN = { x: 439.78, y: 1022 }, PITCH = Math.PI / 8, PETAL = 428;
const GROUND = [0x8e, 0x9b, 0xae], RATIOS = [[1, 1], [2, 3], [3, 2], [3, 4], [4, 3], [4, 5], [5, 4], [9, 16], [16, 9], [21, 9]];
const RAYS = [{ k: 9 }, { k: 8, far: 900 }, { k: 7 }, { k: 6, far: 1200 }, { k: 5 }, { k: 4 }, { k: 3 }, { k: 2 }];
const { data } = await sharp(process.argv[2], { limitInputPixels: false }).resize(W, H).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const bare = (x, y) => { const i = (y * W + x) * 3; return Math.abs(data[i] - GROUND[0]) + Math.abs(data[i + 1] - GROUND[1]) + Math.abs(data[i + 2] - GROUND[2]) < 24; };
mkdirSync(join(HERE, 'guides'), { recursive: true });
const out = [];
for (const [n, r] of RAYS.entries()) {
  const axis = -Math.PI / 2 + PITCH / 2 + r.k * PITCH, far = r.far ?? 4000;
  const inside = (x, y) => { const dx = x - SUN.x, dy = y - SUN.y, d = Math.hypot(dx, dy); if (d < PETAL || d > far) return false;
    let a = Math.atan2(dy, dx) - axis; a = Math.atan2(Math.sin(a), Math.cos(a)); return Math.abs(a) < PITCH / 4; };
  let x0 = W, x1 = 0, y0 = H, y1 = 0, free = 0, all = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(x, y)) { all++; if (bare(x, y)) free++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const pad = 0.04 * Math.max(x1 - x0, y1 - y0); x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
  const want = (x1 - x0) / (y1 - y0), [rw, rh] = RATIOS.reduce((best, q) => (Math.abs(Math.log(q[0] / q[1] / want)) < Math.abs(Math.log(best[0] / best[1] / want)) ? q : best));
  let bw = x1 - x0, bh = y1 - y0; if (bw / bh < rw / rh) bw = bh * rw / rh; else bh = bw * rh / rw;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, box = [cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2];
  const gw = rw >= rh ? 1536 : Math.round(1536 * rw / rh), gh = rw >= rh ? Math.round(1536 * rh / rw) : 1536, px = Buffer.alloc(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const x = Math.round(box[0] + (gx + 0.5) / gw * bw), y = Math.round(box[1] + (gy + 0.5) / gh * bh);
    px[gy * gw + gx] = x < 0 || y < 0 || x >= W || y >= H || !inside(x, y) ? 0 : bare(x, y) ? 255 : 110; }
  await sharp(px, { raw: { width: gw, height: gh, channels: 1 } }).png().toFile(join(HERE, 'guides', `ray-${n + 1}.png`));
  out.push({ ray: n + 1, wedge: r.k, axisDegrees: +(axis * 180 / Math.PI).toFixed(2), ratio: `${rw}:${rh}`, box: box.map((v) => +v.toFixed(1)), bare: +(free / all).toFixed(2) });
  console.log(`ray ${n + 1} wedge ${r.k} axis ${(axis * 180 / Math.PI).toFixed(1)} ratio ${rw}:${rh} box ${box.map((v) => Math.round(v))} bare ${(free / all * 100).toFixed(0)}%`);
}
writeFileSync(join(HERE, 'guides', 'guides.json'), JSON.stringify(out, null, 1));
