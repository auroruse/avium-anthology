// The NCH Fubuki cover. Three studio plates of the same pose are cut together: the clean portrait is the base, and a few
// level bands of it are replaced by the same rows of another plate (bared teeth, the starved self), slid sideways.
// Each plate's backdrop is first flattened to one white so a slid band leaves no stripe on the background. The title
// flanks her head in the white and is cut by the same bands.
//   node fubuki.mjs <clean.jpg> <teeth.jpg> <starved.jpg> <out.png> [face postscript name] [bleed 0|1] [split px]
import { run, b64 } from './chrome.mjs';

const [a, t, f, out, face = 'Menlo-Bold', bleed = '1', split = '3'] = process.argv.slice(2);
// y0, y1: rows replaced. src: which plate. sy: first source row (default y0). dx: slide to the right. xa, xb: only
// these columns are replaced (default the whole row). keepType: the title is not slid with the band.
const BANDS = [
  { y0: 190, y1: 290, src: 'F', dx: -48, keepType: 1 },            // the crown: ragged, frosted hair (the title stays put)
  { y0: 556, y1: 628, src: 'T', dx: 44, seam: 1 },                 // the mouth
  { y0: 648, y1: 1008, src: 'F', dx: -26, xa: 548, xb: 772 },       // a block over each tail of hair: ragged and frosted
  { y0: 648, y1: 1008, src: 'F', dx: 26, xa: 940, xb: 1164 },
  { y0: 1420, y1: 1500, src: 'A', sy: 1335, dx: 26 },              // clean cloth repeated down to the line where the blood starts
  { y0: 1648, y1: 1742, src: 'F', dx: 72, seam: 1 },               // the waist
  { y0: 2210, y1: 2452, src: 'F', dx: 34, xa: 150, xb: 512 },      // a block at her right hand: the fork and the meat
  { y0: 302, y1: 312, src: 'A', dx: -42 },
  { y0: 1300, y1: 1309, src: 'A', dx: -110 },
  { y0: 1990, y1: 2002, src: 'F', dx: -64 },
];
const NAVY = [29, 47, 82], WHITE = 244;

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Title; src: local("${face}"); }
</style><script>window.done = (async () => {
const BANDS = ${JSON.stringify(BANDS)}, NAVY = ${JSON.stringify(NAVY)}, WHITE = ${WHITE}, BLEED = ${Number(bleed)}, SPLIT = ${Number(split)}, FACE = (px) => px + 'px Title';
const load = async (s) => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + s; await i.decode(); return i; };
const imgs = { A: await load('${b64(a)}'), T: await load('${b64(t)}'), F: await load('${b64(f)}') };
await document.fonts.load(FACE(100), 'FUBKIN');
const W = imgs.A.naturalWidth, H = imgs.A.naturalHeight, M = Math.round(W * 0.045);
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

// Flatten a plate's backdrop: fit a smooth surface to its border pixels and divide it out.
const flat = (img) => {
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true });
  c.drawImage(img, 0, 0); const im = c.getImageData(0, 0, W, H), d = im.data;
  const basis = (x, y) => { const u = x / W - 0.5, v = y / H - 0.5; return [1, u, v, u * u, u * v, v * v]; };
  const pts = []; for (let y = 2; y < H; y += 9) for (let x = 2; x < W; x += 9) if (x < W * 0.05 || x > W * 0.95 || y < 40) pts.push([x, y]);
  const gains = [];
  for (let ch = 0; ch < 3; ch++) {
    const N = 6, A = Array.from({ length: N }, () => new Float64Array(N + 1));
    for (const [x, y] of pts) { const b = basis(x, y), z = d[(y * W + x) * 4 + ch]; for (let i = 0; i < N; i++) { for (let j = 0; j < N; j++) A[i][j] += b[i] * b[j]; A[i][N] += b[i] * z; } }
    for (let i = 0; i < N; i++) { let p = i; for (let r = i + 1; r < N; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; for (let r = 0; r < N; r++) if (r !== i) { const k = A[r][i] / A[i][i]; for (let j = i; j <= N; j++) A[r][j] -= k * A[i][j]; } }
    gains.push(A.map((row, i) => row[N] / row[i]));
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const b = basis(x, y), i = (y * W + x) * 4; for (let ch = 0; ch < 3; ch++) { let z = 0; for (let k = 0; k < 6; k++) z += gains[ch][k] * b[k]; d[i + ch] = Math.min(255, d[i + ch] * WHITE / z); } }
  return d;
};
const P = { A: flat(imgs.A), T: flat(imgs.T), F: flat(imgs.F) };
// The clean plate's soaked sleeves shine like patent leather: flatten the highlights so the cloth reads as wet wool.
{ const d = P.A; for (let y = 1480; y < 1985; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2]; if (r > g * 1.35 && r - g > 35 && r > b * 1.35) { const r2 = r <= 100 ? r : 100 + (r - 100) * 0.3, k = r2 / r * 0.86; d[i] = r2; d[i + 1] = g * k; d[i + 2] = b * k; } } }
const isBg = (d, i) => d[i] > WHITE - 12 && d[i + 1] > WHITE - 12 && d[i + 2] > WHITE - 12;

// The widest the figure gets, in any plate, over a run of rows.
const span = (ya, yb) => { let l = W, r = 0; for (const k of ['A', 'T', 'F']) for (let y = ya; y < yb; y += 2) { for (let x = 0; x < W; x++) if (!isBg(P[k], (y * W + x) * 4) && !isBg(P[k], (y * W + x + 3) * 4)) { if (x < l) l = x; break; } for (let x = W - 1; x >= 0; x--) if (!isBg(P[k], (y * W + x) * 4) && !isBg(P[k], (y * W + x - 3) * 4)) { if (x > r) r = x; break; } } return [l, r]; };

// Title: two blocks of three capitals in a monospaced face, one each side of her head, outer edges on the margins.
const tc = Object.assign(document.createElement('canvas'), { width: W, height: H }), tx = tc.getContext('2d', { willReadFrequently: true });
tx.font = '200px serif'; const fb = tx.measureText('FUB').width; tx.font = FACE(200); const loaded = Math.abs(tx.measureText('FUB').width - fb) > 1;
const adv = tx.measureText('M').width / 200, capU = tx.measureText('H').actualBoundingBoxAscent / 200;
const ink = (s) => { tx.font = FACE(200); const q = tx.measureText(s); return [q.actualBoundingBoxLeft / 200, q.actualBoundingBoxRight / 200]; };
// Size: the block (ink of three letters) is as wide as the narrower side allows, keeping one margin clear of her hair.
const SMALL = 0.17, GAP2 = 0.16;
const fit = (px) => { const cap = capU * px, top = M + cap * SMALL + cap * GAP2, [hl, hr] = span(Math.round(top) - 10, Math.round(top + cap) + 10); return { cap, top, hl, hr, room: Math.min(hl - M - M, W - M - M - hr) }; };
let px = 100, g0; for (let n = 0; n < 40; n++) { g0 = fit(px); const [l, r] = ink('FUB'), w = (l + r) * px; px *= g0.room / w; }
g0 = fit(px); const { cap, top, hl, hr } = g0, base = top + cap;
const [fl, fr] = ink('FUB'), [ul, ur] = ink('UKI'), [nl] = ink('NCH'), spx = px * SMALL;
tx.fillStyle = '#fff'; tx.font = FACE(px);
tx.fillText('FUB', M + fl * px, base); tx.fillText('UKI', W - M - ur * px, base);
tx.font = FACE(spx); tx.fillText('NCH', M + nl * spx, M + capU * spx);
const tm = tx.getImageData(0, 0, W, H).data;
const P0 = { A: new Uint8ClampedArray(P.A), T: new Uint8ClampedArray(P.T), F: new Uint8ClampedArray(P.F) };
for (const k of ['A', 'T', 'F']) { const d = P[k]; for (let i = 0; i < tm.length; i += 4) { const al = tm[i + 3] / 255; if (!al) continue; const n = (rnd() - 0.5) * 10; for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - al) + (NAVY[c] + n) * al; } }

// Bands.
const o = new Uint8ClampedArray(P.A);
const px3 = (d, x, y, c) => (x < 0 || x >= W ? WHITE : d[(y * W + x) * 4 + c]);
for (const b of BANDS) { const d = (b.keepType ? P0 : P)[b.src], sy = b.sy ?? b.y0, cs = b.src === 'A' ? 0 : SPLIT; for (let y = b.y0; y < b.y1; y++) for (let x = b.xa ?? 0; x < (b.xb ?? W); x++) { const i = (y * W + x) * 4, yy = sy + (y - b.y0), xx = x - b.dx; o[i] = px3(d, xx - cs, yy, 0); o[i + 1] = px3(d, xx, yy, 1); o[i + 2] = px3(d, xx + cs, yy, 2); if (b.keepType) { const al = tm[i + 3] / 255; if (al) for (let c = 0; c < 3; c++) o[i + c] = o[i + c] * (1 - al) + NAVY[c] * al; } } }

const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
g.putImageData(new ImageData(o, W, H), 0, 0);
// Bleeding seams: a thin wet line along a cut wherever the figure crosses it, and a few runs below it.
if (BLEED) { const ov = Object.assign(document.createElement('canvas'), { width: W, height: H }), q = ov.getContext('2d');
  for (const b of BANDS.filter((b) => b.seam)) for (const y of [b.y0, b.y1]) {
    const on = new Uint8Array(W); for (let x = 0; x < W; x++) for (const yy of [y - 2, y + 1]) if (!isBg(o, (yy * W + x) * 4)) on[x] = 1;
    let last = -999; for (let x = 0; x < W; x++) if (on[x]) { if (x - last < 36) for (let k = last + 1; k < x; k++) on[k] = 1; last = x; }
    let th = 2.5; for (let x = 0; x < W; x++) { if (!on[x] || !on[Math.min(W - 1, x + 6)] || !on[Math.max(0, x - 6)]) continue; th = Math.max(1.4, Math.min(4.2, th + (rnd() - 0.5) * 0.7)); q.fillStyle = 'rgba(96,8,12,0.92)'; q.fillRect(x, y - th / 2, 1, th);
      if (rnd() < 1 / 170) { const len = 14 + Math.pow(rnd(), 2.2) * 120, w = 1.6 + rnd() * 1.6; const gr = q.createLinearGradient(0, y, 0, y + len); gr.addColorStop(0, 'rgba(96,8,12,0.9)'); gr.addColorStop(0.7, 'rgba(110,10,14,0.72)'); gr.addColorStop(1, 'rgba(84,6,10,0.95)'); q.fillStyle = gr; q.beginPath(); q.moveTo(x - w / 2, y); q.lineTo(x + w / 2, y); q.lineTo(x + w * 0.42, y + len - w); q.arc(x, y + len - w * 0.6, w * 0.6, 0, Math.PI); q.lineTo(x - w * 0.42, y + len - w); q.closePath(); q.fill(); } } }
  g.filter = 'blur(0.6px)'; g.drawImage(ov, 0, 0); g.filter = 'none'; }
return { info: { W, H, loaded, margin: M, cap: Math.round(cap), title: { top: Math.round(top), foot: Math.round(base), leftBlock: [M, Math.round(M + (fl + fr) * px)], rightBlock: [Math.round(W - M - (ul + ur) * px), W - M], hair: [hl, hr] }, bands: BANDS.length },
  png: cv.toDataURL('image/png').split(',')[1] };
})();</script>`;
console.log(JSON.stringify(await run(page, out)));
