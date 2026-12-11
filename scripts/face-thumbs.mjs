// Writes the small copy (src/lib/thumb.mjs) of every picture under public/cast/: 128 wide, a Lanczos shrink, so a face shown at
// forty pixels (eighty on a dense screen) is smooth. It is run before the dev server and the build, and by the editor's save for
// a picture it has just kept; a copy that is already newer than its picture is left.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { thumb } from '../src/lib/thumb.mjs';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
/** Makes the small copy of one picture, given its address (/cast/…) ; true where it was made. */
export async function make(src) {
  const small = thumb(src);
  if (small === src) return false;
  const from = path.join(PUBLIC, src), to = path.join(PUBLIC, small);
  if (!fs.existsSync(from)) return false;
  if (fs.existsSync(to) && fs.statSync(to).mtimeMs >= fs.statSync(from).mtimeMs) return false;
  await sharp(from).resize({ width: 128, withoutEnlargement: true, kernel: 'lanczos3' }).webp({ quality: 88, effort: 6 }).toFile(to);
  return true;
}
export async function all() {
  let made = 0;
  const walk = async (dir) => {
    for (const e of fs.readdirSync(path.join(PUBLIC, dir), { withFileTypes: true })) {
      const at = `${dir}/${e.name}`;
      if (e.isDirectory()) await walk(at); else if (e.name.endsWith('.webp') && await make(`/${at}`)) made++;
    }
  };
  await walk('cast');
  return made;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`${await all()} small pictures made`);
