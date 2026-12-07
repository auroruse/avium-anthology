#!/usr/bin/env node
/**
 * Finishes the pictures the editor adds (DESIGN.md section 5). The editor hands over one file for each picture; this makes
 * the rest, and it runs before every build (package.json) and after every save on the dev server:
 * - a picture sent as it came (`image-2.upload.jpg`, from a browser that cannot make WebP) becomes `image-2.webp`, at most 2560 wide;
 * - every picture gets its 1600 and 800 versions, and a banner or a series' still its thumb, where they are missing;
 * - every picture not yet in src/data/media.json is measured: its width, height and colour.
 * Nothing already there is made again, so it is quick when there is nothing to do.
 *
 *   node scripts/media.mjs            the whole of public/media
 *   finish(folder)                    one episode's folder, from the dev server
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MEDIA = path.join(ROOT, 'public', 'media'), RECORD = path.join(ROOT, 'src', 'data', 'media.json');
const SIZED = /-(?:800|1600|thumb)\.webp$/;

export async function finish(folder = MEDIA) {
  const media = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
  let made = 0;
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  if (!fs.existsSync(folder)) return 0;
  for (const file of walk(folder)) {
    const up = file.match(/^(.*)\.upload\.(?:jpe?g|png|webp|gif|avif)$/i);
    if (up) {
      await sharp(file).rotate().resize({ width: 2560, withoutEnlargement: true }).webp({ quality: 86 }).toFile(up[1] + '.webp');
      fs.rmSync(file); made++;
    }
  }
  for (const file of walk(folder)) {
    if (!file.endsWith('.webp') || SIZED.test(file)) continue;
    const key = '/' + path.relative(path.join(ROOT, 'public'), file).split(path.sep).join('/');
    const small = file.replace(/\.webp$/, '-800.webp'), mid = file.replace(/\.webp$/, '-1600.webp'), thumb = file.replace(/\.webp$/, '-thumb.webp');
    const banner = /^(?:banner|still)(?:-[a-z0-9]+)?\.webp$/.test(path.basename(file));
    if (media[key] && fs.existsSync(small) && (!banner || fs.existsSync(thumb)) && (media[key].w <= 1600 || fs.existsSync(mid))) continue;
    const src = sharp(file), { width, height } = await src.metadata();
    if (width > 1600 && !fs.existsSync(mid)) await src.clone().resize({ width: 1600 }).webp({ quality: 82 }).toFile(mid);
    if (!fs.existsSync(small)) await src.clone().resize({ width: 800, withoutEnlargement: true }).webp({ quality: 78 }).toFile(small);
    if (banner && !fs.existsSync(thumb)) await src.clone().resize(640, 360, { fit: 'cover', position: 'attention' }).webp({ quality: 76 }).toFile(thumb);
    if (!media[key]) {
      const { dominant: d } = await sharp(file).resize(64, 64, { fit: 'inside' }).stats();
      media[key] = { w: width, h: height, color: '#' + [d.r, d.g, d.b].map((v) => v.toString(16).padStart(2, '0')).join('') };
    }
    made++;
  }
  if (made) fs.writeFileSync(RECORD, JSON.stringify(media));
  return made;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`${await finish()} pictures finished`);
