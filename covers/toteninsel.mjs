// The Toteninsel cover's title, built as a gate: one line laid across the top like a lintel, its far end coming down
// on the art's stone gate, and the last word turned to stand down the left edge as the post.
//   node toteninsel.mjs <art.jpg> <out.png> [margin share, default 0.05]
import { run, b64 } from './chrome.mjs';

const [src, out, margin = '0.05'] = process.argv.slice(2);
const TEXT = { lintel: 'DER TOTEN', post: 'INSEL' };

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Slab; src: local("HelveticaNeue-CondensedBlack"); }
</style><script>window.done = (async () => {
const T = ${JSON.stringify(TEXT)}, FACE = (px) => px + 'px Slab', TRACK = 0.012;
const img = new Image(); img.src = 'data:image/jpeg;base64,${b64(src)}'; await img.decode();
await document.fonts.load(FACE(100), 'DERTOTENINSEL');
const W = img.naturalWidth, H = img.naturalHeight, M = Math.round(W * ${Number(margin)});
const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
g.drawImage(img, 0, 0);
const art = g.getImageData(0, 0, W, H), d = art.data, orig = new Uint8ClampedArray(d);

// Sky: how red a pixel is, 0 to 1. The type is laid only into sky, so stone and people stand in front of it.
const sky = (i) => Math.max(0, Math.min(1, (orig[i] - 1.6 * Math.max(orig[i + 1], orig[i + 2]) - 40) / 40));
// Skyline: for each column, the first row from the top that is not sky (8 rows running, so a speck does not count).
const line = new Int32Array(W);
for (let x = 0; x < W; x++) { let run = 0, y = 0; for (; y < H; y++) { if (sky((y * W + x) * 4) < 0.5) { if (++run === 8) break; } else run = 0; } line[x] = y - 7; }
let gateTop = H, gateX = 0; for (let x = Math.round(W / 2); x < W - M; x++) if (line[x] < gateTop) { gateTop = line[x]; gateX = x; }

const t = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d');
const box = (text) => { t.font = FACE(200); t.letterSpacing = 200 * TRACK + 'px'; const q = t.measureText(text); return { l: q.actualBoundingBoxLeft / 200, r: (q.actualBoundingBoxRight - 200 * TRACK) / 200, a: q.actualBoundingBoxAscent / 200, d: q.actualBoundingBoxDescent / 200 }; };
t.font = '200px serif'; const fallback = t.measureText(T.lintel).width; t.font = FACE(200); const loaded = Math.abs(t.measureText(T.lintel).width - fallback) > 1;

// Lintel: capitals from the top margin down to the gate's highest corner, widened or narrowed to run margin to margin.
const SEAT = Math.round(H * 0.003), capU = box('H').a, cap = gateTop - SEAT - M, px = cap / capU, base = M + cap;
const lb = box(T.lintel), SX = (W - 2 * M) / ((lb.l + lb.r) * px);
// Post: the same size and set, turned a quarter clockwise, its feet on the left margin, starting below the lintel by
// the same gap that separates two letters.
const w = (q) => { const k = box(q); return k.l + k.r; }, JOINT = Math.round((w('IN') - w('I') - w('N')) * px * SX), pb = box(T.post), postTop = base + JOINT, postLen = (pb.l + pb.r) * px * SX, postFoot = postTop + postLen;
let stone = H; for (let x = M; x < M + cap; x++) if (line[x] < stone) stone = line[x];

const mask = Object.assign(document.createElement('canvas'), { width: W, height: H }), m = mask.getContext('2d', { willReadFrequently: true });
m.filter = 'blur(0.7px)'; m.fillStyle = '#fff'; m.font = FACE(px); m.letterSpacing = px * TRACK + 'px';
m.save(); m.translate(M + lb.l * px * SX, base); m.scale(SX, 1); m.fillText(T.lintel, 0, 0); m.restore();
m.save(); m.translate(M, postTop + pb.l * px * SX); m.rotate(Math.PI / 2); m.scale(SX, 1); m.fillText(T.post, 0, 0); m.restore();
const a = m.getImageData(0, 0, W, H).data;
const lum = (p, i) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
const soft = (() => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true }); c.filter = 'blur(10px)'; c.drawImage(img, 0, 0); return c.getImageData(0, 0, W, H).data; })();
const INK = [13, 12, 12];
for (let i = 0; i < a.length; i += 4) { const al = a[i + 3] / 255 * sky(i); if (!al) continue; const grain = Math.max(-9, Math.min(9, (lum(orig, i) - lum(soft, i)) * 1.4));
  for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - al) + Math.max(0, Math.min(255, INK[c] + grain)) * al; }
g.putImageData(art, 0, 0);
return { info: { W, H, loaded, margin: M, gateTop, gateX, cap: Math.round(cap), px: Math.round(px), widen: +SX.toFixed(3), lintel: { left: M, right: W - M, top: M, foot: base }, post: { left: M, right: M + Math.round(cap), top: postTop, foot: Math.round(postFoot) }, joint: JOINT, stoneUnderPost: stone },
  png: cv.toDataURL('image/png').split(',')[1] };
})();</script>`;
console.log(JSON.stringify(await run(page, out)));
