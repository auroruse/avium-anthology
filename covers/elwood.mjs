// The George Elwood cover's title: his name set on the chest of the dark figure behind him, lit from the left by the
// picture's own lamp, so it sinks into the black toward the right.
//   node elwood.mjs <art.jpg> <out.png> [top share 0.59] [ghost 0|1]
import { run, b64 } from './chrome.mjs';

const [src, out, top = '0.59', ghost = '1'] = process.argv.slice(2);
const LINES = ['GEORGE', 'ELWOOD'];

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Name; src: local("BigCaslon-Medium"), local("Big Caslon Medium"); }
</style><script>window.done = (async () => {
const LINES = ${JSON.stringify(LINES)}, FACE = (px) => px + 'px Name', GHOST = ${Number(ghost)};
const img = new Image(); img.src = 'data:image/jpeg;base64,${b64(src)}'; await img.decode();
await document.fonts.load(FACE(100), 'GEORGELWD');
const W = img.naturalWidth, H = img.naturalHeight, M = Math.round(W * 0.05);
const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
g.drawImage(img, 0, 0);
const art = g.getImageData(0, 0, W, H), d = art.data, orig = new Uint8ClampedArray(d);
const t = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d');
const box = (text, track = 0) => { t.font = FACE(200); t.letterSpacing = 200 * track + 'px'; const q = t.measureText(text); return { l: q.actualBoundingBoxLeft / 200, r: q.actualBoundingBoxRight / 200 - track, a: q.actualBoundingBoxAscent / 200 }; };
t.font = '200px serif'; const fb = t.measureText('GEORGE').width; t.font = FACE(200); const loaded = Math.abs(t.measureText('GEORGE').width - fb) > 1;

// The grin: the bright teeth in the upper right. The block is centred under it and ends on the right margin.
let gl = W, gr = 0; for (let y = Math.round(H * 0.28); y < H * 0.38; y++) for (let x = Math.round(W * 0.7); x < W; x++) { const i = (y * W + x) * 4; if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] > 185) { if (x < gl) gl = x; if (x > gr) gr = x; } }
const grin = (gl + gr) / 2;
// Block: The wider word is set with a base tracking and fixes the size; the
// other is tracked out to the same width. Lines sit one and a half capitals apart.
const x1 = W - M, x0 = Math.round(2 * grin - x1), width = x1 - x0, BASE = 0.1;
const wide = Math.max(...LINES.map((s) => { const b = box(s, BASE); return b.l + b.r; })), px = width / wide, cap = box('E').a * px;
const y0 = Math.round(H * ${Number(top)}), lead = cap * 2.5, rows = [];
LINES.forEach((s, n) => { const b0 = box(s), track = (width / px - (b0.l + b0.r)) / (s.length - 1), b = box(s, track); rows.push({ s, track, x: x0 + b.l * px, y: y0 + cap + n * lead }); });

const mask = Object.assign(document.createElement('canvas'), { width: W, height: H }), m = mask.getContext('2d', { willReadFrequently: true });
const paint = (dx, dy, blur) => { m.clearRect(0, 0, W, H); m.filter = 'blur(' + blur + 'px)'; m.fillStyle = '#fff'; m.font = FACE(px); for (const r of rows) { m.letterSpacing = r.track * px + 'px'; m.fillText(r.s, r.x + dx, r.y + dy); } return m.getImageData(0, 0, W, H).data; };
const lum = (p, i) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
const soft = (() => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true }); c.filter = 'blur(10px)'; c.drawImage(img, 0, 0); return c.getImageData(0, 0, W, H).data; })();
const INK = [222, 220, 212];   // the gauze where the lamp hits it
// The lamp is on the left: full strength at the block's left edge, falling to FAR at its right edge.
const FAR = 0.2, fall = (x) => { const u = Math.max(0, Math.min(1, (x - x0) / width)); return 1 - (1 - FAR) * Math.pow(u, 1.25); };
let under = 0, count = 0;
const lay = (a, strength) => { for (let i = 0; i < a.length; i += 4) { const al = a[i + 3] / 255 * strength * fall((i / 4) % W); if (al < 0.004) continue; under += lum(orig, i); count++;
  const grain = Math.max(-9, Math.min(9, (lum(orig, i) - lum(soft, i)) * 1.4));
  for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - al) + Math.max(0, Math.min(255, INK[c] + grain)) * al; } };
// A second strike of the name, up and to the right of the first and out of focus, like something seen double.
if (GHOST) lay(paint(cap * 0.42, -cap * 0.5, 3), 0.16);
lay(paint(0, 0, 0.6), 1);
g.putImageData(art, 0, 0);
return { info: { W, H, loaded, margin: M, grin: [gl, gr], block: { left: x0, right: x1, top: y0, foot: Math.round(rows[rows.length - 1].y) }, px: Math.round(px), cap: Math.round(cap), tracks: rows.map((r) => +r.track.toFixed(3)), meanLuminanceUnder: +(under / count).toFixed(1) },
  png: cv.toDataURL('image/png').split(',')[1] };
})();</script>`;
console.log(JSON.stringify(await run(page, out)));
