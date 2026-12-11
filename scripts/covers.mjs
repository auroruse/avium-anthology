// A series' own cover (DESIGN.md section 2). A finished picture in covers/, named for its series, is made ready for the shelf:
// public/covers/<series>.webp at the book's proportions, and the cloth colour of its spine, read from the picture's own ground.
// The series' own picture (the top of its page, its row in a ledger) is a piece cut from the same cover, clear of the title and
// any other lettering: covers/stills.json names the piece for each cover as [left, top, width, height], in parts of the picture.
//   npm run covers
import sharp from 'sharp';
import { readdirSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, parse, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FROM = join(ROOT, 'covers'), TO = join(ROOT, 'public/covers'), LIST = join(ROOT, 'src/data/covers.json');
const W = 1024, H = 1536;   // 2:3, the shelf's book

const series = new Set(readdirSync(join(ROOT, 'src/content/series')).map((f) => parse(f).name));
const pictures = existsSync(FROM) ? readdirSync(FROM).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)) : [];
mkdirSync(TO, { recursive: true });
const cuts = existsSync(join(FROM, 'stills.json')) ? JSON.parse(readFileSync(join(FROM, 'stills.json'), 'utf8')) : {};

const out = {}, made = new Set();
for (const file of pictures.sort()) {
  const id = parse(file).name;
  if (!series.has(id)) { console.warn(`covers/${file}: no series is called ${id}, left out`); continue; }
  const fitted = sharp(join(FROM, file)).resize(W, H, { fit: 'cover' }).removeAlpha();
  await fitted.clone().webp({ quality: 88 }).toFile(join(TO, `${id}.webp`)); made.add(`${id}.webp`);
  // The spine's cloth: the middle colour of the strip that meets the spine, so a mark near the edge does not sway it.
  const strip = await fitted.clone().extract({ left: 0, top: 0, width: 40, height: H }).raw().toBuffer();
  const mid = (at) => { const a = []; for (let i = at; i < strip.length; i += 3) a.push(strip[i]); return a.sort((p, q) => p - q)[a.length >> 1]; };
  out[id] = { src: `/covers/${id}.webp`, cloth: '#' + [0, 1, 2].map((c) => mid(c).toString(16).padStart(2, '0')).join('') };
  // The series' picture: the named piece of the cover, in the three sizes every still has.
  const cut = cuts[id];
  if (cut) {
    const { width, height } = await sharp(join(FROM, file)).metadata(), [x, y, w, h] = cut;
    const piece = sharp(join(FROM, file)).extract({ left: Math.round(x * width), top: Math.round(y * height), width: Math.round(w * width), height: Math.round(h * height) }).removeAlpha();
    const name = `${id}-still`, at = join(TO, `${name}.webp`);
    // The piece is the series page's banner, across the whole window: as every still, up to 2560 wide, with 1600 and 800 for smaller screens.
    await piece.clone().resize({ width: 2560, withoutEnlargement: true }).webp({ quality: 86 }).toFile(at);
    await piece.clone().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 84 }).toFile(join(TO, `${name}-1600.webp`));
    await piece.clone().resize({ width: 800, withoutEnlargement: true }).webp({ quality: 78 }).toFile(join(TO, `${name}-800.webp`));
    await piece.clone().resize(640, 360, { fit: 'cover' }).webp({ quality: 76 }).toFile(join(TO, `${name}-thumb.webp`));
    for (const f of [`${name}.webp`, `${name}-1600.webp`, `${name}-800.webp`, `${name}-thumb.webp`]) made.add(f);
    const size = await sharp(at).metadata(), { dominant: d } = await sharp(at).resize(64, 64, { fit: 'inside' }).stats();
    // Where the piece is on the cover as the shelf shows it (the picture fitted to the book, cut from the middle), in parts of it.
    const k = Math.max(W / width, H / height), seen = [W / k, H / k], off = [(width - seen[0]) / 2, (height - seen[1]) / 2];
    const place = [(x * width - off[0]) / seen[0], (y * height - off[1]) / seen[1], (w * width) / seen[0], (h * height) / seen[1]].map((v) => +v.toFixed(4));
    out[id].still = { src: `/covers/${name}.webp`, w: size.width, h: size.height, color: '#' + [d.r, d.g, d.b].map((v) => v.toString(16).padStart(2, '0')).join(''), at: place };
  } else console.warn(`covers/${file}: no piece is named for the series' picture (covers/stills.json), so the series keeps its first episode's still`);
  console.log(`${id}: cloth ${out[id].cloth}${cut ? ', still cut' : ''}`);
}
// A cover whose picture has been taken away goes with it.
for (const f of readdirSync(TO)) if (!made.has(f)) rmSync(join(TO, f));
writeFileSync(LIST, JSON.stringify(out, null, 2) + '\n');
