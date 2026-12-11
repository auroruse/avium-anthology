// Links the cities and nations named in the scene headers of the episodes already posted (Kirin, 11 December 2026: "cities/nations
// should only be linked if added thru the dropdown ... Make past episodes with named cities and nations in its headers linked").
// New headers get a link only by the editor's City / Nation list; the posted ones are done here, once: in a header's place, every
// part that is a nation, and the last part that is a city, is made a Markdown link to the map, as the editor writes them.
//
//   node scripts/link-places.mjs --dry     what would change, without writing
//   node scripts/link-places.mjs           writes it
// A part already linked is left; a part that does not stand in the header as written (the reader capitalises places) is listed and skipped.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readHead, readLoose } from '../src/lib/heads.mjs';
import { plain } from '../src/lib/plain.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), EPISODES = path.join(ROOT, 'src/content/episodes');
const PLACES = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/places.json'), 'utf8')), MAP = 'https://auroruse.github.io/avium-atlas/';
const low = (s) => plain(s).replace(/\.$/, '');
const NATION = new Map(PLACES.nations.flatMap(([common, official]) => [[low(common), common], ...(official ? [[low(official), common]] : [])]));
const CITY = new Map(PLACES.cities.map(([name]) => [plain(name), name]));
const url = (kind, name) => `${MAP}#${kind}=${encodeURIComponent(name).replace(/\(/g, '%28').replace(/\)/g, '%29')}`;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DRY = process.argv.includes('--dry');

/** The links a place calls for: every part that is a nation, and the last part that is a city, as [words, url]. */
function wanted(place) {
  const parts = place.split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean), out = [], used = new Set();
  for (const w of parts) { const hit = NATION.get(low(w)); if (hit && !used.has(low(w))) { used.add(low(w)); out.push([w, url('nation', hit)]); } }
  for (let i = parts.length - 1; i >= 0; i--) { const hit = !used.has(low(parts[i])) && CITY.get(plain(parts[i])); if (hit) { out.push([parts[i], url('city', hit)]); break; } }
  return out;
}
/** The line with those words made links where they stand as a whole part (the last such place); null where one cannot be found. */
function link(line, words, to) {
  const re = new RegExp(`(^|[\\s,.|*_>#(])(${esc(words)})(?=$|[\\s,.|*_)!?:;])`, 'gi');
  let hit = null;
  for (const m of line.matchAll(re)) { const before = line.slice(0, m.index + m[1].length); if (!/\[[^\]]*$/.test(before)) hit = m; }   // not inside a link already
  if (!hit) return null;
  const at = hit.index + hit[1].length;
  return `${line.slice(0, at)}[${hit[2]}](${to})${line.slice(at + hit[2].length)}`;
}

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.md') ? [path.join(d, e.name)] : []));
let files = 0, headers = 0, links = 0; const skipped = [];
for (const file of walk(EPISODES)) {
  const raw = fs.readFileSync(file, 'utf8'), lines = raw.split('\n');
  let fence = false, changed = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^```/.test(lines[i])) { fence = !fence; continue; }
    if (fence || !/^# /.test(lines[i])) continue;
    const head = lines[i].slice(2), seen = readHead(head);
    if (seen.kind !== 'scene' || !seen.place) continue;
    let line = lines[i], n = 0;
    for (const [words, to] of wanted(seen.place)) {
      if (line.includes(`](${to})`)) continue;
      const next = link(line, words, to);
      if (next) { line = next; n++; } else skipped.push(`${path.relative(EPISODES, file)}:${i + 1} ${words}`);
    }
    if (n) { lines[i] = line; changed = true; headers++; links += n; if (DRY && headers <= 14) console.log(`${path.relative(EPISODES, file)}:${i + 1}\n  ${lines[i].slice(0, 230)}`); }
  }
  if (changed) { files++; if (!DRY) { fs.writeFileSync(file + '.tmp', lines.join('\n')); fs.renameSync(file + '.tmp', file); } }
}
console.log(`${DRY ? 'would link' : 'linked'} ${links} names in ${headers} headers in ${files} episodes; ${skipped.length} could not be found as written${skipped.length ? ':' : ''}`);
skipped.slice(0, 15).forEach((s) => console.log('  ' + s));
