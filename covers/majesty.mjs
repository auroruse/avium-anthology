// The MAJESTY cover's title, set where the flag sets it: round the top of the ring, tops outward, between the two
// upper wings. Here the ring is a roof, so the name is painted on it in the ground's black.
//   node majesty.mjs <art.jpg> <out.png> [cap share of the roof's width, default 0.4]
import { run, b64 } from './chrome.mjs';

const [src, out, capShare = '0.4'] = process.argv.slice(2);
const TITLE = 'MAJESTY';

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Roof; src: local("Futura-Bold"), local("Futura Bold"); }
</style><script>window.done = (async () => {
const TITLE = ${JSON.stringify(TITLE)}, FACE = (px) => px + 'px Roof', CAP = ${Number(capShare)};
const img = new Image(); img.src = 'data:image/jpeg;base64,${b64(src)}'; await img.decode();
await document.fonts.load(FACE(100), TITLE);
const W = img.naturalWidth, H = img.naturalHeight;
const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
g.drawImage(img, 0, 0);
const art = g.getImageData(0, 0, W, H), d = art.data, orig = new Uint8ClampedArray(d);
const blue = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return false; const i = (y * W + x) * 4; return orig[i + 2] > 80 && orig[i + 2] > orig[i] * 1.6; };
const rad = (deg) => deg * Math.PI / 180, at = (c, r, th) => [c.x + r * Math.sin(th), c.y - r * Math.cos(th)];   // th clockwise from straight up

// The ring: rays cast outward from the yard, between the wings, find its inner and outer roof edges; a circle is
// fitted to the inner ones.
const edges = (c) => { const pts = []; for (const base of [0, 180]) for (const side of [-1, 1]) for (let a = 12; a <= 26; a += 1) { const th = rad(base + side * a); let r = W * 0.13, miss = 0;   // start in the yard, outside the eye building
    while (r < W && !blue(...at(c, r, th))) r += 0.5; const inner = r; while (r < W && miss < 6) { r += 0.5; miss = blue(...at(c, r, th)) ? 0 : miss + 1; } pts.push({ th, inner, outer: r - 3, p: at(c, inner, th) }); } return pts; };
const fit = (pts) => { let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0, n = pts.length; for (const { p: [x, y] } of pts) { const z = x * x + y * y; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z; }
  const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]], B = [sxz, syz, sz], det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const col = (k) => A.map((row, i) => row.map((v, j) => j === k ? B[i] : v)), D = det(A), a = det(col(0)) / D, b = det(col(1)) / D, c = det(col(2)) / D; return { x: a / 2, y: b / 2, R: Math.sqrt(c + a * a / 4 + b * b / 4) }; };
let c = { x: W / 2, y: H / 2 }; for (let n = 0; n < 3; n++) c = fit(edges(c));
const mid = (a) => a.sort((p, q) => p - q)[a.length >> 1];
const top = edges(c).filter((e) => Math.cos(e.th) > 0), rOut = mid(top.map((e) => e.outer)), rIn = mid(top.map((e) => e.inner)), T = rOut - rIn;
// The two upper side wings: where their inner edges leave the ring, just outside the roof.
const wing = (side) => { let a = 12; while (a < 80 && !blue(...at(c, rOut + T * 0.35, rad(side * a)))) a += 0.1; return a; };
const span = Math.min(wing(-1), wing(1)) - 2;   // degrees either side of the top

const t = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d');
t.font = FACE(200); const capU = t.measureText('E').actualBoundingBoxAscent / 200, cap = T * CAP, px = cap / capU, rBase = rIn + T / 2 + (T / 2 - cap) / 2, rMid = rBase + cap / 2;   // on the outer, lit face of the roof, clear of the ridge
// Each letter keeps the face's own fitting (its advance and kerning); one even amount of extra space is added between
// letters so the word's ink runs exactly from one end of the span to the other.
const k = px / 200, wd = (s) => t.measureText(s).width * k;
const gl = [...TITLE].map((ch, i) => { const q = t.measureText(ch), start = wd(TITLE.slice(0, i)); return { ch, start, adv: wd(TITLE.slice(0, i + 1)) - start, l: q.actualBoundingBoxLeft * k, r: q.actualBoundingBoxRight * k }; });
const last = gl[gl.length - 1], L = 2 * rad(span) * rMid, gap = (L - (last.start + last.r + gl[0].l)) / (gl.length - 1);
const mask = Object.assign(document.createElement('canvas'), { width: W, height: H }), m = mask.getContext('2d', { willReadFrequently: true });
m.filter = 'blur(0.7px)'; m.fillStyle = '#fff'; m.font = FACE(px);
gl.forEach((q, i) => { const th = (q.start + i * gap + gl[0].l + q.adv / 2 - L / 2) / rMid; m.save(); m.translate(c.x, c.y); m.rotate(th); m.fillText(q.ch, -q.adv / 2, -rBase); m.restore(); });
const a = m.getImageData(0, 0, W, H).data;
const lum = (p, i) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
const soft = (() => { const k = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true }); k.filter = 'blur(6px)'; k.drawImage(img, 0, 0); return k.getImageData(0, 0, W, H).data; })();
const INK = [13, 13, 14];
for (let i = 0; i < a.length; i += 4) { const al = a[i + 3] / 255 * 0.94; if (!al) continue; const grain = Math.max(-10, Math.min(14, (lum(orig, i) - lum(soft, i)) * 0.9));
  for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * (1 - al) + Math.max(0, Math.min(255, INK[k] + grain)) * al; }
g.putImageData(art, 0, 0);
t.font = '200px serif'; const fb = t.measureText(TITLE).width; t.font = FACE(200);
return { info: { W, H, loaded: Math.abs(t.measureText(TITLE).width - fb) > 1, ring: { x: +c.x.toFixed(1), y: +c.y.toFixed(1), outer: +rOut.toFixed(1), inner: +rIn.toFixed(1) }, wings: [+wing(-1).toFixed(1), +wing(1).toFixed(1)], spanEachSide: +span.toFixed(1), cap: Math.round(cap), clearToRoofEdge: Math.round(rOut - rBase - cap), clearToRidge: Math.round(rBase - rIn - T / 2), gap: Math.round(gap) },
  png: cv.toDataURL('image/png').split(',')[1] };
})();</script>`;
console.log(JSON.stringify(await run(page, out)));
