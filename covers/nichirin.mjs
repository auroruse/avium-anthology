// The NICHIRIN cover's lettering, laid between the art's rays and its sun.
//   node nichirin.mjs <art> <out.png> [face] [share] [capShare] [grain]
// The art is nichirin-art.svg, the picture redrawn as flat shapes, which sets the size of the cover by its own width.
// grain is 'paper' for art that has a paper texture for the ink to take, 'none' for flat art.
// Plan (the user's, after the cover of Rushdie's The Eleventh Hour): the name in kanji across the top, NICHIRIN
// below it on the left, and beside that a script line, a rule and the authors. The sun lies over the type.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, b64 } from './chrome.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const [src, out, face = 'Rozha', share = '0.38', capShare = '0.095', grain = 'none'] = process.argv.slice(2);
const MIME = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' }[src.split('.').pop().toLowerCase()];
const TEXT = { kanji: '日輪', name: 'NICHIRIN', script: 'The Original Cut', authors: 'MOUKDEN AND KIRIN' };

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Abril; src: url(data:font/ttf;base64,${b64(join(HERE, 'fonts/AbrilFatface-Regular.ttf'))}); }
@font-face { font-family: Rozha; src: url(data:font/ttf;base64,${b64(join(HERE, 'fonts/RozhaOne-Regular.ttf'))}); }
</style><script>window.done = (async () => {
const T = ${JSON.stringify(TEXT)}, SHARE = ${Number(share)}, CAP = ${Number(capShare)}, GRAIN = ${grain === 'paper'};
const LATIN = (px) => px + 'px ${face}', KANJI = (px) => '800 ' + px + 'px "Toppan Bunkyu Midashi Mincho"', SCRIPT = (px) => px + 'px "Snell Roundhand"';
const img = new Image(); img.src = 'data:${MIME};base64,${b64(src)}'; await img.decode();
for (const f of [LATIN(100), KANJI(100), SCRIPT(100)]) await document.fonts.load(f, 'N日輪');
const W = img.naturalWidth, H = img.naturalHeight, M = Math.round(W * 0.045);
const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
g.drawImage(img, 0, 0);
const art = g.getImageData(0, 0, W, H), d = art.data, orig = new Uint8ClampedArray(d);

// The sun, found by its white ring: centre and outer radius.
let x0 = W, x1 = 0, y0 = H, y1 = 0;
for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { const i = (y * W + x) * 4; if (d[i] > 215 && d[i + 1] > 205 && d[i + 2] > 195) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
const sun = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: ((x1 - x0) + (y1 - y0)) / 4 + 1 };
// The art's own black and white.
const pick = (test) => { const r = [], gg = [], b = []; for (let i = 0; i < d.length; i += 4 * 11) if (test(d[i], d[i + 1], d[i + 2])) { r.push(d[i]); gg.push(d[i + 1]); b.push(d[i + 2]); } const mid = (a) => a.sort((p, q) => p - q)[a.length >> 1]; return [mid(r), mid(gg), mid(b)]; };
const BLACK = pick((r, gg, b) => r < 40 && gg < 40 && b < 40), WHITE = pick((r, gg, b) => r > 215 && gg > 205 && b > 195), PEACH = [250, 190, 172];

const t = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d');
// Ink box of a run, measured at 200 px and scaled: l and r from the drawing origin, a above the baseline, d below.
const box = (font, text, track = 0) => { t.font = font(200); t.letterSpacing = 200 * track + 'px'; const q = t.measureText(text); return { l: q.actualBoundingBoxLeft / 200, r: q.actualBoundingBoxRight / 200, a: q.actualBoundingBoxAscent / 200, d: q.actualBoundingBoxDescent / 200 }; };

// Line 2 sits so the sun's rim just bites its feet; everything else hangs from that baseline and the top margin.
const base2 = Math.round(sun.y - sun.r + H * 0.02), cap2 = Math.round(H * CAP), gap = Math.round(H * 0.022);
const items = [];   // { font, px, text, x, y, sx, track, ink }
// The name: capitals of height cap2, squeezed sideways until it takes SHARE of the picture's width, ink starting on
// the left margin. The authors' line takes the same squeeze, so the two are one face.
const capL = box(LATIN, 'H').a, px2 = cap2 / capL, nb = box(LATIN, T.name), SX = W * SHARE / ((nb.l + nb.r) * px2);
items.push({ font: LATIN(px2), text: T.name, x: M + nb.l * px2 * SX, y: base2, sx: SX, track: 0, ink: BLACK });
const nameRight = M + (nb.l + nb.r) * px2 * SX;
// The kanji: each glyph sized so its own ink runs from the top margin to one gap above line 2, so both share a top
// and a foot, then both widened by one factor until they fill the measure with a single gap between them.
const k = [...T.kanji].map((ch) => ({ ch, b: box(KANJI, ch) }));
const kTop = M, kBottom = base2 - cap2 - gap, kPx = [];
k.forEach((q) => { q.px = (kBottom - kTop) / (q.b.a + q.b.d); q.w = (q.b.l + q.b.r) * q.px; });
const KX = (W - 2 * M - gap * (k.length - 1)) / k.reduce((sum, q) => sum + q.w, 0); let kx = M;
k.forEach((q) => { kPx.push(Math.round(q.px)); items.push({ font: KANJI(q.px), text: q.ch, x: kx + q.b.l * q.px * KX, y: kBottom - q.b.d * q.px, sx: KX, track: 0, ink: BLACK }); kx += q.w * KX + gap; });
// The column beside the name: its left edge the same gap from the name as the name is from the kanji, its right
// edge on the right margin.
const cL = Math.round(nameRight + gap), cR = W - M, cW = cR - cL;
// Authors: capitals 0.4 of the name's, on the name's baseline, letterspaced to fill the column.
const cap3 = cap2 * 0.4, px3 = cap3 / capL, ab0 = box(LATIN, T.authors), n = T.authors.length - 1;
const track3 = (cW - (ab0.l + ab0.r) * px3 * SX) / (n * SX) / px3, ab = box(LATIN, T.authors, track3);
items.push({ font: LATIN(px3), text: T.authors, x: cL + ab.l * px3 * SX, y: base2, sx: SX, track: track3 * px3, ink: WHITE });
// Script: its capitals top out level with the name's; centred on the column.
const sb1 = box(SCRIPT, T.script), capS = box(SCRIPT, 'T').a, pxs = Math.min((cap2 - cap3) * 0.44 / capS, cW * 0.9 / (sb1.l + sb1.r)), hS = capS * pxs, sW = (sb1.l + sb1.r) * pxs, sBase = base2 - cap2 + hS;
items.push({ font: SCRIPT(pxs), text: T.script, x: cL + (cW - sW) / 2 + sb1.l * pxs, y: sBase, sx: 1, track: 0, ink: PEACH });
// Rule: halfway between the script's lowest ink and the authors' capitals.
const sLow = sBase + sb1.d * pxs, aTop = base2 - cap3, ruleY = Math.round((sLow + aTop) / 2), ruleH = Math.max(2, Math.round(W * 0.0022));

// Draw each ink through a mask, taking the paper's grain, then put the sun back on top.
const mask = Object.assign(document.createElement('canvas'), { width: W, height: H }), m = mask.getContext('2d', { willReadFrequently: true });
const lum = (a, i) => 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
const soft = !GRAIN ? null : (() => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true }); c.filter = 'blur(10px)'; c.drawImage(img, 0, 0); return c.getImageData(0, 0, W, H).data; })();
const lay = (paint, ink) => { m.clearRect(0, 0, W, H); m.save(); paint(m); m.restore(); const a = m.getImageData(0, 0, W, H).data;
  for (let i = 0; i < a.length; i += 4) { const al = a[i + 3] / 255; if (!al) continue; const grain = !GRAIN ? 0 : Math.max(-9, Math.min(9, (lum(orig, i) - lum(soft, i)) * 1.4));   // paper only: a ray's edge is not grain
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - al) + Math.max(0, Math.min(255, ink[c] + grain)) * al; } };
for (const it of items) lay((c) => { c.filter = 'blur(0.6px)'; c.font = it.font; c.letterSpacing = it.track + 'px'; c.fillStyle = '#fff'; c.translate(it.x, it.y); c.scale(it.sx, 1); c.fillText(it.text, 0, 0); }, it.ink);
lay((c) => { c.fillStyle = '#fff'; c.fillRect(cL, ruleY - ruleH / 2, cW, ruleH); }, WHITE);
for (let y = Math.floor(sun.y - sun.r - 2); y <= sun.y + sun.r + 2; y++) for (let x = Math.floor(sun.x - sun.r - 2); x <= sun.x + sun.r + 2; x++) {
  const al = Math.max(0, Math.min(1, sun.r + 0.5 - Math.hypot(x - sun.x, y - sun.y))); if (!al) continue; const i = (y * W + x) * 4;
  for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - al) + orig[i + c] * al; }
g.putImageData(art, 0, 0);
return { info: { W, H, margin: M, sun, squeeze: +SX.toFixed(3), base2, cap2, kanjiPx: kPx, kanjiWiden: +KX.toFixed(3), kanji: [kTop, Math.round(kBottom)], nameRight: Math.round(nameRight), column: [cL, cR], authorsCap: Math.round(cap3), track3: +track3.toFixed(3), scriptPx: Math.round(pxs), ruleY, BLACK, WHITE },
  png: cv.toDataURL('image/png').split(',')[1] };
})();</script>`;
console.log(JSON.stringify(await run(page, out)));
