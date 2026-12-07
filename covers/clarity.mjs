// The CLARITY cover's lettering, above the head: the title in black capitals spaced from margin to margin, cut straight
// across at half height with its upper half slid sideways, and under it the subtitle set as one thin line of letters
// that also runs from margin to margin.
//   node clarity.mjs <art.jpg> <out.png> [face postscript name] [cut 0|1] [margin share 0.045]
import { run, b64 } from './chrome.mjs';

const [src, out, face = 'DINCondensed-Bold', cut = '1', margin = '0.045'] = process.argv.slice(2);
const TITLE = 'CLARITY', SUB = '\u201cI HAVE HELD THE LINE.\u201d';

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Title; src: local("${face}"); }
</style><script>window.done = (async () => {
const TITLE = ${JSON.stringify(TITLE)}, SUB = ${JSON.stringify(SUB)}, FACE = (px) => px + 'px Title', CUT = ${Number(cut)};
const img = new Image(); img.src = 'data:image/jpeg;base64,${b64(src)}'; await img.decode();
await document.fonts.load(FACE(100), TITLE);
const W = img.naturalWidth, H = img.naturalHeight, M = Math.round(W * ${Number(margin)});
const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
g.drawImage(img, 0, 0);
const art = g.getImageData(0, 0, W, H), d = art.data, orig = new Uint8ClampedArray(d);
const dark = (i) => orig[i] < 70 && orig[i + 1] < 70 && orig[i + 2] < 70;
// The top of the figure: the first row with a real run of black in it.
let crown = 0; for (let y = 0; y < H && !crown; y++) { let n = 0; for (let x = 0; x < W; x++) if (dark((y * W + x) * 4)) n++; if (n > W * 0.01) crown = y; }
// The art's own black and red.
const pick = (test) => { const r = [], gg = [], b = []; for (let i = 0; i < orig.length; i += 4 * 13) if (test(i)) { r.push(orig[i]); gg.push(orig[i + 1]); b.push(orig[i + 2]); } const mid = (a) => a.sort((p, q) => p - q)[a.length >> 1]; return [mid(r), mid(gg), mid(b)]; };
const BLACK = pick(dark), RED = pick((i) => orig[i] > 150 && orig[i + 1] < 90);

const t = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d');
t.font = '200px serif'; const fb = t.measureText(TITLE).width; t.font = FACE(200); const loaded = Math.abs(t.measureText(TITLE).width - fb) > 1;
// Down the band above the figure: top margin (the side margin), title, a gap, subtitle, clear space to the figure.
const CLEAR = Math.round(M * 0.8), SUBCAP = 0.25, GAPS = 0.3;
const capU = t.measureText('I').actualBoundingBoxAscent / 200, cap = (crown - M - CLEAR) / (1 + SUBCAP + GAPS), px = cap / capU, k = px / 200, wd = (s) => t.measureText(s).width * k, base = M + cap;
const scap = cap * SUBCAP, spx = scap / capU, sbase = base + cap * GAPS + scap;
const gl = [...TITLE].map((ch, i) => { const q = t.measureText(ch), start = wd(TITLE.slice(0, i)); return { ch, start, l: q.actualBoundingBoxLeft * k, r: q.actualBoundingBoxRight * k }; });
const last = gl[gl.length - 1], track = (W - 2 * M - (last.start + last.r + gl[0].l)) / (gl.length - 1);
const mask = Object.assign(document.createElement('canvas'), { width: W, height: H }), m = mask.getContext('2d', { willReadFrequently: true });
const word = (dx, dy) => { m.fillStyle = '#fff'; m.font = FACE(px); gl.forEach((q, i) => m.fillText(q.ch, M + gl[0].l + q.start + i * track + dx, base + dy)); };
// The cut: one level line through the word at half its height. Everything above it is slid to the right.
const GAP = Math.max(3, Math.round(W * 0.003)), SLIDE = cap * 0.1, y0 = M + cap * 0.5, y1 = y0, ang = 0;
const side = (upper) => { m.beginPath(); const o = upper ? -GAP / 2 : GAP / 2; m.moveTo(-50, y0 + o - 50 * Math.tan(ang) * -1); m.lineTo(W + 50, y1 + o + 50 * Math.tan(ang)); if (upper) { m.lineTo(W + 50, -50); m.lineTo(-50, -50); } else { m.lineTo(W + 50, H); m.lineTo(-50, H); } m.closePath(); m.clip(); };
m.filter = 'blur(0.5px)';
if (CUT) { m.save(); side(false); word(0, 0); m.restore(); m.save(); side(true); word(SLIDE * Math.cos(ang), SLIDE * Math.sin(ang)); m.restore(); } else word(0, 0);
// Subtitle: one size, letters and words spaced out evenly so its ink runs exactly from margin to margin.
const sink = (tr) => { t.font = FACE(spx); t.letterSpacing = tr + 'px'; t.wordSpacing = tr * 1.6 + 'px'; const q = t.measureText(SUB); return { l: q.actualBoundingBoxLeft, w: q.actualBoundingBoxLeft + q.actualBoundingBoxRight }; };
const w0 = sink(0).w, w1 = sink(100).w, strack = (W - 2 * M - w0) / (w1 - w0) * 100, sq = sink(strack);
m.font = FACE(spx); m.letterSpacing = strack + 'px'; m.wordSpacing = strack * 1.6 + 'px'; m.fillText(SUB, M + sq.l, sbase); m.letterSpacing = '0px'; m.wordSpacing = '0px';
const a = m.getImageData(0, 0, W, H).data;
for (let i = 0; i < a.length; i += 4) { const al = a[i + 3] / 255; if (!al) continue; for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - al) + BLACK[c] * al; }
g.putImageData(art, 0, 0);
return { info: { W, H, loaded, margin: M, crown, cap: Math.round(cap), title: { left: M, right: W - M, top: M, foot: Math.round(base) }, subtitle: { cap: Math.round(scap), top: Math.round(sbase - scap), foot: Math.round(sbase), inkWidth: Math.round(sq.w), track: Math.round(strack) }, clearToFigure: crown - Math.round(sbase), track: Math.round(track), BLACK, RED },
  png: cv.toDataURL('image/png').split(',')[1] };
})();</script>`;
console.log(JSON.stringify(await run(page, out)));
