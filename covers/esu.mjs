// The E.S.U. cover's lettering. The render carries a strip of wall above the line that cuts the five faces; that strip
// is replaced by a flat bar running edge to edge, and the title sits inside the bar with the same margin on all four
// sides, at its natural spacing, sized so its ink runs from margin to margin. The photograph is moved down so its cut
// line is the bar's lower edge, and what then runs past the bottom is cropped. Bar black, title blue and the white are
// sampled from the photograph (coat, carpet, marble).
//   node esu.mjs <art.jpg> <out.png> [face postscript name] [ink blue|white] [margin share 0.045] [title]
import { run, b64 } from './chrome.mjs';

const [src, out, face = 'Arial-Black', ink = 'blue', margin = '0.045', TITLE = 'E.S.U'] = process.argv.slice(2);

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Title; src: local("${face}"); }
</style><script>window.done = (async () => {
const TITLE = ${JSON.stringify(TITLE)}, FACE = (px) => px + 'px Title', INK = ${JSON.stringify(ink)};
const img = new Image(); img.src = 'data:image/jpeg;base64,${b64(src)}'; await img.decode();
await document.fonts.load(FACE(100), TITLE);
const W = img.naturalWidth, H = img.naturalHeight, M = Math.round(W * ${Number(margin)});
const sc = Object.assign(document.createElement('canvas'), { width: W, height: H }), s = sc.getContext('2d', { willReadFrequently: true });
s.drawImage(img, 0, 0); const o = s.getImageData(0, 0, W, H).data;
const lum = (i) => 0.299 * o[i] + 0.587 * o[i + 1] + 0.114 * o[i + 2];
// The cut: the row in the top third where the picture changes most from one row to the next, across the whole width.
let cut = 0, best = 0; const rows = [];
for (let y = 4; y < H / 3; y++) { let n = 0; for (let x = 0; x < W; x += 2) n += Math.abs(lum((y * W + x) * 4) - lum(((y - 1) * W + x) * 4)); rows.push([y, Math.round(n / (W / 2) * 10) / 10]); if (n > best) { best = n; cut = y; } }
const near = rows.filter(([y]) => Math.abs(y - cut) <= 4);
// Inks from the photograph: the black of the nearest coat, the lit blue of the carpet, the white of the marble.
const mid = (a) => a.sort((p, q) => p - q)[a.length >> 1];
const pick = (test, y0, y1) => { const r = [], g = [], b = []; for (let y = Math.round(y0 * H); y < y1 * H; y += 3) for (let x = 0; x < W; x += 3) { const i = (y * W + x) * 4; if (test(o[i], o[i + 1], o[i + 2])) { r.push(o[i]); g.push(o[i + 1]); b.push(o[i + 2]); } } return [mid(r), mid(g), mid(b), r.length]; };
const BLACK = pick((r, g, b) => r < 40 && g < 40 && b < 44, 0.3, 0.95);
const BLUE = pick((r, g, b) => b > 150 && b > 2.2 * r && b > 1.5 * g, 0.5, 1);
const WHITE = pick((r, g, b) => r > 215 && g > 215 && b > 215 && Math.abs(r - b) < 14, 0, 1);

const t = Object.assign(document.createElement('canvas'), { width: 10, height: 10 }).getContext('2d');
t.font = '200px serif'; const fb = t.measureText(TITLE).width; t.font = FACE(200); const loaded = Math.abs(t.measureText(TITLE).width - fb) > 1;
// The title at its natural spacing, sized so its ink runs from margin to margin.
const q = t.measureText(TITLE), inkW = q.actualBoundingBoxLeft + q.actualBoundingBoxRight, k = (W - 2 * M) / inkW, px = 200 * k;
const cap = t.measureText('E').actualBoundingBoxAscent * k, BAR = Math.round(2 * M + cap), base = M + cap;
const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
// The photograph, moved so its cut row is the bar's lower edge; what runs past the bottom is cropped.
g.drawImage(img, 0, BAR - cut);
g.fillStyle = 'rgb(' + BLACK.slice(0, 3) + ')'; g.fillRect(0, 0, W, BAR);
g.fillStyle = 'rgb(' + (INK === 'white' ? WHITE : BLUE).slice(0, 3) + ')'; g.font = FACE(px); g.fillText(TITLE, M + q.actualBoundingBoxLeft * k, base);
// The title's ink as drawn, measured from the pixels of the bar.
const bar = g.getImageData(0, 0, W, BAR).data; let x0 = W, x1 = 0, y0 = BAR, y1 = 0;
for (let y = 0; y < BAR; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (bar[i + 2] > 90 || bar[i] > 90) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
return { info: { W, H, loaded, cut, near, ink: { left: x0, right: W - 1 - x1, top: y0, underBar: BAR - 1 - y1 }, margin: M, cap: Math.round(cap), bar: BAR, croppedOffBottom: BAR - cut, title: { left: M, right: W - M, top: Math.round(base - cap), foot: Math.round(base) }, BLACK, BLUE, WHITE },
  png: cv.toDataURL('image/png').split(',')[1] };
})();</script>`;
console.log(JSON.stringify(await run(page, out)));
