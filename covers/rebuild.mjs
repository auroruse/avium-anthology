// The REBUILD OF NICHIRIN cover's lettering, a sister to the Original's (nichirin.mjs): same faces, same margins.
//   node rebuild.mjs <art.svg> <out.png> [face] [narrow] [squeeze]
// The art is rebuild-of-nichirin-art.svg, written by rebuild/build.mjs. Two lines stand at the top, and the sun covers
// whatever of them it overlaps: the
// name in kana and kanji at one size, narrowed by `narrow`, the kana stretched to the kanji's height, and under it
// THE REBUILD OF NICHIRIN, narrowed by `squeeze`. Both run margin to margin.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, b64 } from './chrome.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const [src, out, face = 'Rozha', narrow = '0.8', squeeze = '0.376'] = process.argv.slice(2);
// The sun, read from the art: the circle marked "sun" is its ring. In output pixels.
const ART = readFileSync(src, 'utf8'), UNIT = Number(/ width="(\d+)"/.exec(ART)[1]) / Number(/viewBox="0 0 (\d+)/.exec(ART)[1]);
const [, CX, CY, CR] = /<circle id="sun" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/.exec(ART).map(Number);
const TEXT = { top: ['シ', 'ン', '・', '日', '輪'], line: 'THE REBUILD OF NICHIRIN' };

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Abril; src: url(data:font/ttf;base64,${b64(join(HERE, 'fonts/AbrilFatface-Regular.ttf'))}); }
@font-face { font-family: Rozha; src: url(data:font/ttf;base64,${b64(join(HERE, 'fonts/RozhaOne-Regular.ttf'))}); }
</style><script>window.done = (async () => {
const T = ${JSON.stringify(TEXT)}, KX = ${Number(narrow)}, SX = ${Number(squeeze)}, BLACK = [11, 11, 11], SUN = { x: ${CX * UNIT}, y: ${CY * UNIT}, r: ${CR * UNIT} };
const LATIN = (px) => px + 'px ${face}', KANJI = (px) => '800 ' + px + 'px "Toppan Bunkyu Midashi Mincho"';
const img = new Image(); img.src = 'data:image/svg+xml;base64,${b64(src)}'; await img.decode();
for (const f of [LATIN(100), KANJI(100)]) await document.fonts.load(f, 'N日輪シン・');
const W = img.naturalWidth, H = img.naturalHeight, M = Math.round(W * 0.045);
const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
g.drawImage(img, 0, 0);
const art = g.getImageData(0, 0, W, H), d = art.data;

const t = document.createElement('canvas').getContext('2d');
// Ink box of a run, measured at 200 px and scaled: l and r from the drawing origin, a above the baseline, d below.
const box = (font, text) => { t.font = font(200); const q = t.measureText(text); return { l: q.actualBoundingBoxLeft / 200, r: q.actualBoundingBoxRight / 200, a: q.actualBoundingBoxAscent / 200, d: q.actualBoundingBoxDescent / 200 }; };

// The top line: one size for every glyph, sized until the narrowed ink fills the measure with one small gap between
// neighbours; the kanji on one baseline with their heads on the top margin. The dot is not narrowed, so it stays round.
const gap = Math.round(H * 0.022), kgap = Math.round(gap * 0.6), k = T.top.map((ch) => ({ ch, b: box(KANJI, ch), sx: ch === '・' ? 1 : KX }));
const px1 = (W - 2 * M - kgap * (k.length - 1)) / k.reduce((sum, q) => sum + (q.b.l + q.b.r) * q.sx, 0);
// The kanji set the line's height. Each kana is stretched upward and downward until its ink stands exactly as tall.
const code = (q) => q.ch.codePointAt(0), han = k.filter((q) => code(q) >= 0x4e00), kana = (q) => code(q) >= 0x3041 && code(q) <= 0x30fa;
const up = Math.max(...han.map((q) => q.b.a)), down = Math.max(...han.map((q) => q.b.d)), base1 = Math.round(M + up * px1), foot1 = base1 + down * px1;
const items = []; let kx = M;
for (const q of k) { const sy = kana(q) ? (up + down) / (q.b.a + q.b.d) : 1;
  items.push({ font: KANJI(px1), text: q.ch, x: kx + q.b.l * px1 * q.sx, y: kana(q) ? base1 - up * px1 + q.b.a * px1 * sy : base1, sx: q.sx, sy }); kx += (q.b.l + q.b.r) * px1 * q.sx + kgap; }
// The English line: sized until its narrowed ink runs margin to margin, one gap under the top line's feet.
const lb = box(LATIN, T.line), capL = box(LATIN, 'H').a, px2 = (W - 2 * M) / ((lb.l + lb.r) * SX), cap2 = Math.round(capL * px2), base2 = Math.round(foot1 + gap + cap2);
items.push({ font: LATIN(px2), text: T.line, x: M + lb.l * px2 * SX, y: base2, sx: SX });

const mask = Object.assign(document.createElement('canvas'), { width: W, height: H }), m = mask.getContext('2d', { willReadFrequently: true });
for (const it of items) { m.save(); m.font = it.font; m.fillStyle = '#fff'; m.translate(it.x, it.y); m.scale(it.sx, it.sy ?? 1); m.fillText(it.text, 0, 0); m.restore(); }
// The sun stands in front of the type: no ink inside its ring.
m.globalCompositeOperation = 'destination-out'; m.beginPath(); m.arc(SUN.x, SUN.y, SUN.r, 0, Math.PI * 2); m.fill();
const a = m.getImageData(0, 0, W, H).data;
for (let i = 0; i < a.length; i += 4) { const al = a[i + 3] / 255; if (!al) continue; for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - al) + BLACK[c] * al; }
g.putImageData(art, 0, 0);
return { info: { W, H, margin: M, kanaPx: Math.round(px1), top: [M, Math.round(foot1)], cap2, base2 },
  png: cv.toDataURL('image/png').split(',')[1] };
})();</script>`;
console.log(JSON.stringify(await run(page, out)));
