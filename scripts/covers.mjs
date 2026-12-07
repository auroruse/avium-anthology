// A series' own cover (DESIGN.md section 2). A finished picture in covers/, named for its series, is made ready for the shelf:
// public/covers/<series>.webp at the book's proportions, and the cloth colour of its spine, read from the picture's own ground.
//   npm run covers
import sharp from 'sharp';
import { readdirSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, parse, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FROM = join(ROOT, 'covers'), TO = join(ROOT, 'public/covers'), LIST = join(ROOT, 'src/data/covers.json');
const W = 1024, H = 1536;   // 2:3, the shelf's book

const series = new Set(readdirSync(join(ROOT, 'src/content/series')).map((f) => parse(f).name));
const pictures = existsSync(FROM) ? readdirSync(FROM).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)) : [];
mkdirSync(TO, { recursive: true });

const out = {};
for (const file of pictures.sort()) {
  const id = parse(file).name;
  if (!series.has(id)) { console.warn(`covers/${file}: no series is called ${id}, left out`); continue; }
  const fitted = sharp(join(FROM, file)).resize(W, H, { fit: 'cover' }).removeAlpha();
  await fitted.clone().webp({ quality: 88 }).toFile(join(TO, `${id}.webp`));
  // The spine's cloth: the middle colour of the strip that meets the spine, so a mark near the edge does not sway it.
  const strip = await fitted.clone().extract({ left: 0, top: 0, width: 40, height: H }).raw().toBuffer();
  const mid = (at) => { const a = []; for (let i = at; i < strip.length; i += 3) a.push(strip[i]); return a.sort((p, q) => p - q)[a.length >> 1]; };
  out[id] = { src: `/covers/${id}.webp`, cloth: '#' + [0, 1, 2].map((c) => mid(c).toString(16).padStart(2, '0')).join('') };
  console.log(`${id}: cloth ${out[id].cloth}`);
}
// A cover whose picture has been taken away goes with it.
for (const f of readdirSync(TO)) if (!out[parse(f).name]) rmSync(join(TO, f));
writeFileSync(LIST, JSON.stringify(out, null, 2) + '\n');
