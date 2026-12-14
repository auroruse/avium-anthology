/** Trims the padding an older cut left on a square headshot in public/cast: flat bands down the sides, and a foot drawn out
 *  (rows repeating the last row). Kirin, 14 December 2026: "Do that pass." The picture is cropped square from what is left
 *  (top kept, centred across), brought back to its size, and its `-s` copy cut again. `--apply` writes; without it, lists.
 *    node scripts/trim-pads.mjs [--apply] */
import sharp from 'sharp'; import fs from 'fs'; import path from 'path';
const CAST = path.resolve(import.meta.dirname, '..', 'public', 'cast'), apply = process.argv.includes('--apply');
let n = 0;
for (const id of fs.readdirSync(CAST)) {
  const dir = path.join(CAST, id); if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.webp') || f.endsWith('-s.webp') || /^(portrait|face|u-)/.test(f)) continue;
    const file = path.join(dir, f);
    const { data, info } = await sharp(file).flatten({ background: '#fff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width: w, height: h } = info; if (w !== h) continue;
    const px = (x, y, c) => data[(y * w + x) * 3 + c];
    const flatCol = (x) => { for (let c = 0; c < 3; c++) { let lo = 255, hi = 0; for (let y = 0; y < h; y++) { const v = px(x, y, c); if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo > 2) return false; } return true; };
    const sameRow = (y) => { for (let i = 0; i < w * 3; i++) if (Math.abs(data[y * w * 3 + i] - data[(y - 1) * w * 3 + i]) > 2) return false; return true; };
    const cap = Math.floor(w * 0.1);
    let L = 0, R = 0, B = 0;
    while (L < cap && flatCol(L)) L++;
    while (R < cap && flatCol(w - 1 - R)) R++;
    while (B < Math.floor(h * 0.09) && sameRow(h - 1 - B)) B++;
    if (L < 3) L = 0; if (R < 3) R = 0; if (B < Math.ceil(h * 0.015)) B = 0;
    if (!L && !R && !B) continue;
    const side = Math.min(w - L - R, h - B), left = Math.round(L + (w - L - R - side) / 2);
    n++; console.log(`${id}/${f} ${w}  L${L} R${R} B${B} -> ${side}px`);
    if (!apply) continue;
    const out = await sharp(file).extract({ left, top: 0, width: side, height: side }).resize(w, w).webp({ quality: 82 }).toBuffer();
    fs.writeFileSync(file, out);
    const sf = file.replace(/\.webp$/, '-s.webp');
    if (fs.existsSync(sf)) { const m = await sharp(sf).metadata(); fs.writeFileSync(sf, await sharp(out).resize(m.width, m.height).webp({ quality: 80 }).toBuffer()); }
  }
}
console.log(`${n} pictures ${apply ? 'trimmed' : 'to trim'}`);
