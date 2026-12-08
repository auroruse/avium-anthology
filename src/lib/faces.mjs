/**
 * The face a name speaks under where an episode does not say (DESIGN.md section 3, Speech): a character's first picture, by
 * their name and by every other name they go by. An episode the editor saved names its own (`roster` in its front matter),
 * and one posted before that keeps the pictures it was posted under (`posted` below).
 * Read from src/data/pictures.json, characters.json and posted.json, and read again when any of them changes.
 */
import fs from 'node:fs';

const file = (name) => new URL(`../data/${name}.json`, import.meta.url);
const read = (n) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return {}; } };
const changed = (names) => names.map((n) => { try { return fs.statSync(file(n)).mtimeMs; } catch { return 0; } }).join(':');
let kept = null, stamp = '', then = null, thenStamp = '';
/**
 * The pictures past episodes were posted under (scripts/pictures.mjs --posted): { of, who }.
 *   of   by Discord thread, the picture each character's lines there were posted under: { thread: { character: picture } }
 *   who  the character each other name is ("Admiral Makinami" is Suiren Makinami)
 */
export function posted() {
  const now = changed(['posted', 'characters']);
  if (then && now === thenStamp) return then;
  const who = {};
  for (const [name, c] of Object.entries(read('characters'))) for (const a of c.also || []) who[a] ??= name;
  then = { of: read('posted'), who }; thenStamp = now;
  return then;
}
export function faces() {
  const now = changed(['pictures', 'characters']);
  if (kept && now === stamp) return kept;
  const out = {};
  for (const [name, r] of Object.entries(read('pictures'))) {
    const face = r.pictures?.[0] || r.tupper?.[0] || r.face || (r.portrait ? r.portrait.replace(/portrait\.webp$/, 'portrait-480.webp') : null);
    if (face) out[name] = face;
  }
  for (const [name, c] of Object.entries(read('characters'))) for (const a of c.also || []) if (out[name] && !out[a]) out[a] = out[name];
  kept = out; stamp = now;
  return out;
}
