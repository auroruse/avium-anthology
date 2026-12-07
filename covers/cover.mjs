// Sets a title and a subtitle on a blank cover. The type is placed by measurement: the left and top margins and the
// clear space to the nearest drawn mark are the same distance, and the title is as large as that allows.
//   node cover.mjs <blank.jpg> <out.png> "<Title line 1|Title line 2>" "<SUBTITLE>" [margin, as a share of the width]
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const [src, out, title, sub, margin = '0.09'] = process.argv.slice(2);
const b64 = (p) => readFileSync(p).toString('base64');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Cardo; src: url(data:font/ttf;base64,${b64(join(HERE, 'fonts/Cardo-Regular.ttf'))}); }
</style><script>window.done = (async () => {
const LINES = ${JSON.stringify(title.split('|'))}, SUB = ${JSON.stringify(sub)}, MARGIN = ${Number(margin)};
const LEAD = 1.1, TRACK = 0.42, WORD = 0.36, WORDMIN = 0.2, SUBFONT = (px) => '500 ' + px + 'px Futura', FONT = (px) => px + 'px Cardo';
const img = new Image(); img.src = 'data:image/jpeg;base64,${b64(src)}'; await img.decode();
await document.fonts.load(FONT(100)); await document.fonts.load(SUBFONT(100));
const W = img.naturalWidth, H = img.naturalHeight, m = Math.round(W * MARGIN);
const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
g.drawImage(img, 0, 0);
const px = g.getImageData(0, 0, W, H), d = px.data;
const lum = (i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

// Everything drawn on the paper in the upper half: bright ink, or the red line. Read in 4 px blocks, and only
// blocks that join up into a long mark count, so a speck or a flaw in the paper is not taken for the drawing.
const B = 4, gw = Math.ceil(W / B), gh = Math.ceil(H * 0.5 / B), on = new Uint8Array(gw * gh);
for (let y = 0; y < gh * B && y < H; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 4;
  if (lum(i) > 105 || (d[i] > 140 && d[i] - d[i + 1] > 60)) on[(y >> 2) * gw + (x >> 2)] = 1;
}
const marks = [], seen = new Uint8Array(gw * gh);
for (let c = 0; c < on.length; c++) { if (!on[c] || seen[c]) continue;
  const part = [c]; seen[c] = 1;
  for (let n = 0; n < part.length; n++) { const cx = part[n] % gw, cy = (part[n] / gw) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = cx + dx, y = cy + dy, j = y * gw + x;
      if (x >= 0 && y >= 0 && x < gw && y < gh && on[j] && !seen[j]) { seen[j] = 1; part.push(j); } } }
  if (part.length >= 60) for (const j of part) marks.push([(j % gw) * B + B / 2, ((j / gw) | 0) * B + B / 2]);
}
// The two inks, taken from the drawing itself.
const ink = (test) => { const r = [], gg = [], b = [];
  for (let i = 0; i < d.length; i += 4 * 7) if (test(d[i], d[i + 1], d[i + 2])) { r.push(d[i]); gg.push(d[i + 1]); b.push(d[i + 2]); }
  const hi = (a) => a.sort((p, q) => p - q)[Math.floor(a.length * 0.7)]; return [hi(r), hi(gg), hi(b)]; };
const gold = ink((r, gg, b) => r > 170 && r - b > 70 && r - gg < 70), silver = ink((r, gg, b) => r > 165 && Math.abs(r - b) < 22);

const t = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d');
const box = (font, text, track = 0) => { t.font = font; t.letterSpacing = track + 'px'; const q = t.measureText(text); return { l: q.actualBoundingBoxLeft, r: q.actualBoundingBoxRight, a: q.actualBoundingBoxAscent }; };

// Word spacing by eye, not by box. Between two words the white is measured row by row, from the baseline to the
// capital height, between the last letter of one and the first letter of the next, and its average is set to WORD:
// a W or a T after a space then closes up as a compositor would close it. Worked out once at 200 px, in ems.
const S0 = 200, CAP0 = Math.round(box(FONT(S0), 'H').a);
const edge = (ch) => { const q = box(FONT(S0), ch), pad = 20, w = Math.ceil(q.l + q.r) + 2 * pad;
  const c = Object.assign(document.createElement('canvas'), { width: w, height: CAP0 }).getContext('2d', { willReadFrequently: true });
  c.font = FONT(S0); c.fillStyle = '#fff'; c.fillText(ch, pad + q.l, CAP0); const a = c.getImageData(0, 0, w, CAP0).data, L = [], R = [];
  for (let y = 0; y < CAP0; y++) { let l = -1, r = -1; for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3] > 128) { if (l < 0) l = x; r = x; }
    L.push(l < 0 ? null : (l - pad) / S0); R.push(r < 0 ? null : (r + 1 - pad - q.l - q.r) / S0); }   // L from the letter's left edge, R back from its right edge
  return { L, R }; };
const SET = LINES.map((line) => { const parts = []; let pos = 0, prev = null;
  for (const text of line.split(' ')) { const q = box(FONT(S0), text), width = (q.l + q.r) / S0;
    if (prev) { const L = edge(text[0]).L, R = edge(prev.text.at(-1)).R, white = [];
      for (let y = 0; y < CAP0; y++) if (L[y] != null && R[y] != null) white.push(L[y] - R[y]);
      const mean = white.length ? white.reduce((p, v) => p + v, 0) / white.length : 0;
      pos = prev.pos + prev.width + Math.max(WORD - mean, WORDMIN); }
    parts.push({ text, o: pos + q.l / S0 }); prev = { text, pos, width }; }
  return { parts, width: prev.pos + prev.width }; });

// The layout at title size s: every line's ink starts on the left margin, the first line's capitals top out on the
// top margin, and the gap from a baseline to the capitals below it is the same down the block.
const lay = (s) => {
  const cap = box(FONT(s), 'H').a, gap = s * LEAD - cap, rows = [];
  LINES.forEach((text, n) => { const y = m + cap + n * s * LEAD, set = SET[n];
    rows.push({ text, parts: set.parts.map((w) => ({ text: w.text, x: m + w.o * s })), font: FONT(s), track: 0, y, x0: m, x1: m + set.width * s, y0: y - cap, y1: y, ink: gold }); });
  const want = rows[0].x1 - rows[0].x0, probe = box(SUBFONT(100), SUB, 100 * TRACK), size = 100 * want / (probe.l + probe.r);
  const q = box(SUBFONT(size), SUB, size * TRACK), scap = box(SUBFONT(size), 'H').a, y = rows.at(-1).y + gap + scap;
  rows.push({ text: SUB, parts: [{ text: SUB, x: m + q.l }], font: SUBFONT(size), track: size * TRACK, y, x0: m, x1: m + q.l + q.r, y0: y - scap, y1: y, ink: silver, size });
  let clear = Infinity, at = null;
  for (const [x, y] of marks) for (const r of rows) { const dx = Math.max(r.x0 - x, 0, x - r.x1), dy = Math.max(r.y0 - y, 0, y - r.y1), k = Math.hypot(dx, dy); if (k < clear) { clear = k; at = [x, y, r.text]; } }
  return { s, cap, gap, rows, clear, at, right: W - Math.max(...rows.map((r) => r.x1)) };
};
let lo = 40, hi = 600;
for (let n = 0; n < 40; n++) { const mid = (lo + hi) / 2, L = lay(mid); (L.clear >= m && L.right >= m) ? lo = mid : hi = mid; }
const L = lay(Math.floor(lo));

// The type takes the paper's own grain and folds, so it sits in the sheet like the drawing does.
const mask = Object.assign(document.createElement('canvas'), { width: W, height: H }), k = mask.getContext('2d', { willReadFrequently: true });
k.filter = 'blur(0.7px)'; k.textBaseline = 'alphabetic';
const bottom = Math.ceil(L.rows.at(-1).y1 + L.s);
const blur = Object.assign(document.createElement('canvas'), { width: W, height: bottom }), bx = blur.getContext('2d', { willReadFrequently: true });
bx.filter = 'blur(14px)'; bx.drawImage(img, 0, 0); const soft = bx.getImageData(0, 0, W, bottom).data;
for (const r of L.rows) {
  k.clearRect(0, 0, W, H); k.font = r.font; k.letterSpacing = r.track + 'px'; k.fillStyle = '#fff'; for (const part of r.parts) k.fillText(part.text, part.x, r.y);
  const a = k.getImageData(0, 0, W, bottom).data;
  for (let i = 0; i < a.length; i += 4) { const al = a[i + 3] / 255 * 0.97; if (!al) continue;
    const here = lum(i), mean = 0.299 * soft[i] + 0.587 * soft[i + 1] + 0.114 * soft[i + 2];
    const f = Math.min(1.12, Math.max(0.72, 1 + 1.6 * (here - mean) / Math.max(mean, 1)));
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - al) + Math.min(255, r.ink[c] * f) * al; }
}
g.putImageData(px, 0, 0);
return { info: { W, H, margin: m, titlePx: L.s, capHeight: Math.round(L.cap), gap: Math.round(L.gap), clear: Math.round(L.clear), nearest: L.at, rightSpace: Math.round(L.right), gold, silver,
  rows: L.rows.map((r) => ({ text: r.text, left: Math.round(r.x0), right: Math.round(r.x1), capTop: Math.round(r.y0), baseline: Math.round(r.y1), size: r.size && Math.round(r.size) })) },
  png: cv.toDataURL('image/png').split(',')[1] };
})();</script>`;

// Chrome is driven over its DevTools socket: the page's work is one promise, and this waits for it.
const html = out.replace(/\.png$/, '.html'), profile = mkdtempSync(join(tmpdir(), 'cover-'));
writeFileSync(html, page);
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
try {
  let port;
  for (let n = 0; n < 100 && !port; n++) { await sleep(100); try { port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} }
  if (!port) throw new Error('Chrome did not start');
  const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const waiting = new Map(), events = []; let id = 0;
  ws.onmessage = (e) => { const msg = JSON.parse(e.data); if (msg.id) waiting.get(msg.id)?.(msg); else events.push(msg.method); };
  const send = (method, params = {}) => new Promise((ok) => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable'); await send('Page.navigate', { url: 'file://' + html });
  for (let n = 0; n < 300 && !events.includes('Page.loadEventFired'); n++) await sleep(100);
  const got = await send('Runtime.evaluate', { expression: 'window.done', awaitPromise: true, returnByValue: true });
  if (got.result?.exceptionDetails || !got.result?.result?.value) throw new Error('the page failed: ' + JSON.stringify(got.result?.exceptionDetails?.exception?.description ?? got).slice(0, 600));
  const { info, png } = got.result.result.value;
  writeFileSync(out, Buffer.from(png, 'base64'));
  console.log(JSON.stringify(info));
  ws.close();
} finally { const gone = new Promise((ok) => chrome.once('exit', ok)); chrome.kill(); await gone; rmSync(html, { force: true }); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
