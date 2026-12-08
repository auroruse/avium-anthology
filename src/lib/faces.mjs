/**
 * The face a name speaks under where an episode does not say (DESIGN.md section 3, Speech): a character's first picture, by
 * their name and by every other name they go by. An episode the editor saved names its own (`roster` in its front matter).
 * Read from src/data/pictures.json and characters.json, and read again when either changes.
 */
import fs from 'node:fs';

const file = (name) => new URL(`../data/${name}.json`, import.meta.url);
let kept = null, stamp = '';
export function faces() {
  const now = ['pictures', 'characters'].map((n) => { try { return fs.statSync(file(n)).mtimeMs; } catch { return 0; } }).join(':');
  if (kept && now === stamp) return kept;
  const read = (n) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return {}; } };
  const out = {};
  for (const [name, r] of Object.entries(read('pictures'))) {
    const face = r.pictures?.[0] || r.tupper?.[0] || r.face || (r.portrait ? r.portrait.replace(/portrait\.webp$/, 'portrait-480.webp') : null);
    if (face) out[name] = face;
  }
  for (const [name, c] of Object.entries(read('characters'))) for (const a of c.also || []) if (out[name] && !out[a]) out[a] = out[name];
  kept = out; stamp = now;
  return out;
}
