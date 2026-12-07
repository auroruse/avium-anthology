// The Archer Maine cover's lettering. The title is burnt into the grass above his head, the way the patch under him is
// burnt: each letter is a core of char with a ragged edge, a thin band of scorched soil round it, and a halo where the
// grass has dried to straw. The char is cut from the burnt ground in the photograph itself (two clean areas beside his
// body, turned a quarter turn, a different piece for every letter), and the straw and the scorch are the photograph's
// own colours, so the letters carry its grain and its light. The title is one line at its natural spacing, sized so
// its ink runs from margin to margin, with the same margin above it.
//   node maine.mjs <art.jpg> <out.png> [face postscript name] [margin share 0.045] [title] [seed] [letter space, em 0.06] [edge roughness 0.55]
import { run, b64 } from './chrome.mjs';

const [src, out, face = 'Futura-CondensedExtraBold', margin = '0.045', TITLE = 'ARCHER MAINE', seed = '7', track = '0.06', rough = '0.55'] = process.argv.slice(2);

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Title; src: local("${face}"); }
</style><script>window.done = (async () => {
const TITLE = ${JSON.stringify(TITLE)}, FACE = (px) => px + 'px Title';
const img = new Image(); img.src = 'data:image/jpeg;base64,${b64(src)}'; await img.decode();
await document.fonts.load(FACE(100), TITLE);
const W = img.naturalWidth, H = img.naturalHeight, M = Math.round(W * ${Number(margin)});
const mk = (w, h) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); return [c, c.getContext('2d', { willReadFrequently: true })]; };
const [cv, g] = mk(W, H); g.drawImage(img, 0, 0);
let s = ${Number(seed)} >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// The title at its natural spacing, sized so its ink runs from margin to margin.
const [, t] = mk(10, 10);
t.font = '200px serif'; const fb = t.measureText(TITLE).width; t.font = FACE(200); const loaded = Math.abs(t.measureText(TITLE).width - fb) > 1; t.letterSpacing = (200 * ${Number(track)}) + 'px';
const q = t.measureText(TITLE), k = (W - 2 * M) / (q.actualBoundingBoxLeft + q.actualBoundingBoxRight), px = 200 * k;
const cap = t.measureText('E').actualBoundingBoxAscent * k, top = M, base = M + cap, x0 = M + q.actualBoundingBoxLeft * k;
const BH = Math.ceil(base + 90);                                  // the band of the picture the title touches
const [mc, m] = mk(W, BH); m.fillStyle = '#000'; m.fillRect(0, 0, W, BH); m.fillStyle = '#fff'; m.font = FACE(px); m.letterSpacing = (px * ${Number(track)}) + 'px'; m.fillText(TITLE, x0, base);
const field = (sigma) => { const [c, x] = mk(W, BH); x.filter = 'blur(' + sigma + 'px)'; x.drawImage(mc, 0, 0); const d = x.getImageData(0, 0, W, BH).data, f = new Float32Array(W * BH); for (let p = 0; p < W * BH; p++) f[p] = d[p * 4] / 255; return f; };
const ROUGH = ${Number(rough)}, S = field(1.5 + 3 * ROUGH), SM = field(7.5), R = field(10);
// Noise: random greys on a coarse grid, enlarged smoothly. Cells taller than wide give streaks along the blades.
const noise = (cx, cy) => { const w = Math.ceil(W / cx) + 2, h = Math.ceil(BH / cy) + 2, [a, ax] = mk(w, h), id = ax.createImageData(w, h);
  for (let p = 0; p < w * h; p++) { const v = rnd() * 255; id.data[p * 4] = id.data[p * 4 + 1] = id.data[p * 4 + 2] = v; id.data[p * 4 + 3] = 255; } ax.putImageData(id, 0, 0);
  const [, bx] = mk(W, BH); bx.imageSmoothingQuality = 'high'; bx.drawImage(a, 0, 0, w * cx, h * cy); const d = bx.getImageData(0, 0, W, BH).data, f = new Float32Array(W * BH); for (let p = 0; p < W * BH; p++) f[p] = d[p * 4] / 127.5 - 1; return f; };
const N1 = noise(38, 38), N2 = noise(11, 11), N3 = noise(5, 34), N4 = noise(3, 3);

// The char: for every letter, a piece of the burnt ground beside his body, turned a quarter turn.
const AREAS = [[350, 1510, 190, 500], [1170, 1220, 200, 680]];    // x, y, w, h of clean char in the photograph
const tex = AREAS.map(([ax, ay, aw, ah]) => { const [c, x] = mk(ah, aw); x.translate(0, aw); x.rotate(-Math.PI / 2); x.drawImage(img, ax, ay, aw, ah, 0, 0, aw, ah); return c; });
const [cc, c] = mk(W, BH); const PAD = 22, edges = [0];
for (let i = 1; i <= TITLE.length; i++) edges.push(t.measureText(TITLE.slice(0, i)).width * k);
const boxes = [];
for (let i = 0, n = 0; i < TITLE.length; i++) { if (TITLE[i] === ' ') continue;
  const a = i && TITLE[i - 1] !== ' ' ? x0 + edges[i] : x0 + edges[i] - PAD, b = i + 1 < TITLE.length && TITLE[i + 1] !== ' ' ? x0 + edges[i + 1] : x0 + edges[i + 1] + PAD;
  const tx = tex[n++ % 2], bw = Math.ceil(b - a), bh = Math.min(tx.height, Math.ceil(cap + 2 * PAD)), sx = Math.floor(rnd() * (tx.width - bw)), sy = Math.floor(rnd() * (tx.height - bh + 1)), flip = rnd() < 0.5;
  c.save(); c.beginPath(); c.rect(Math.floor(a), 0, bw, BH); c.clip();
  if (flip) { c.translate(Math.floor(a) + bw, top - PAD); c.scale(-1, 1); c.drawImage(tx, sx, sy, bw, bh, 0, 0, bw, bh); } else c.drawImage(tx, sx, sy, bw, bh, Math.floor(a), top - PAD, bw, bh);
  c.restore(); boxes.push([TITLE[i], Math.floor(a), bw, sx, sy]); }
const CH = c.getImageData(0, 0, W, BH).data;

// The photograph's own straw and scorch: the middle colour of the dried rim round the patch, and of the grass up here.
const all = g.getImageData(0, 0, W, H).data, mid = (a) => a.sort((p, q) => p - q)[a.length >> 1];
const pick = (test, ya, yb) => { const r = [], gg = [], b = []; for (let y = ya; y < yb; y += 2) for (let x = 0; x < W; x += 2) { const i = (y * W + x) * 4; if (test(all[i], all[i + 1], all[i + 2])) { r.push(all[i]); gg.push(all[i + 1]); b.push(all[i + 2]); } } return [mid(r), mid(gg), mid(b), r.length]; };
const STRAW = pick((r, gg, b) => r > gg + 8 && gg > b + 25 && r > 150 && r < 235, 400, 2300);
const SCORCH = pick((r, gg, b) => r > gg + 10 && gg > b + 8 && r > 45 && r < 95, 400, 2300);
const GRASS = pick((r, gg, b) => gg > r + 10 && gg > b + 18, 0, BH);
const Lg = 0.299 * GRASS[0] + 0.587 * GRASS[1] + 0.114 * GRASS[2];

const band = g.getImageData(0, 0, W, BH), o = band.data; let bx0 = W, bx1 = 0, by0 = BH, by1 = 0;
for (let p = 0, i = 0; p < W * BH; p++, i += 4) {
  const near = 4 * S[p] * (1 - S[p]), env = Math.min(1, R[p] * 5);
  const core = S[p] + near * ROUGH * (0.20 * N2[p] + 0.10 * N1[p] + 0.16 * N3[p] + 0.10 * N4[p]);
  const halo = R[p] + env * (0.08 * N1[p] + 0.10 * N3[p] + 0.04 * N2[p]);
  const patch = 0.30 + 0.70 * step(-0.35, 0.45, N1[p] + 0.6 * N3[p]);                                   // the straw comes in tufts
  let r = o[i], gg = o[i + 1], b = o[i + 2];
  const green = r < gg * 0.86 && gg > b + 20;                                                               // a flower in the heat shrivels to the colour of the straw
  const f = Math.min(green ? 2.6 : 4.2, Math.max(0.3, (0.299 * r + 0.587 * gg + 0.114 * b) / Lg)), v = green ? 0.20 + 0.52 * f : 0.46 + 0.07 * f;   // the blade keeps its light and shade
  const blade = green ? step(1.45, 2.1, f) * (0.2 + 0.8 * near) * step(-0.5, 0.2, N1[p]) : 0;                       // a lit blade lying across the burn stays, dried
  const aChar = step(0.46, 0.54, core) * (1 - 0.9 * blade), aScorch = step(0.16, 0.46, SM[p] + near * 0.15 * N2[p]) * (1 - blade), aStraw = Math.max(green ? step(0.14, 0.36, halo) * patch * 0.85 : step(0.04, 0.13, R[p]), blade);
  if (aStraw <= 0 && aChar <= 0 && aScorch <= 0) continue;
  r += (Math.min(255, STRAW[0] * v) - r) * aStraw; gg += (Math.min(255, STRAW[1] * v) - gg) * aStraw; b += (Math.min(255, STRAW[2] * v) - b) * aStraw;
  const d = 0.55 + 0.45 * f;
  r += (SCORCH[0] * d - r) * aScorch * 0.85; gg += (SCORCH[1] * d - gg) * aScorch * 0.85; b += (SCORCH[2] * d - b) * aScorch * 0.85;
  const dk = (v) => 175 * Math.pow(v / 255, 2.0);                                                         // the char near his head: black, with a few flecks of ash
  r += (dk(CH[i]) - r) * aChar; gg += (dk(CH[i + 1]) - gg) * aChar; b += (dk(CH[i + 2]) - b) * aChar;
  o[i] = r; o[i + 1] = gg; o[i + 2] = b;
  if (aChar > 0.5) { const x = p % W, y = (p / W) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
}
g.putImageData(band, 0, 0);
return { info: { W, H, loaded, margin: M, px: Math.round(px), cap: Math.round(cap), title: { left: M, right: W - M, top, foot: Math.round(base) }, char: { left: bx0, right: W - 1 - bx1, top: by0, foot: by1 }, STRAW, SCORCH, GRASS, boxes },
  png: cv.toDataURL('image/png').split(',')[1] };
})();</script>`;
console.log(JSON.stringify(await run(page, out)));
