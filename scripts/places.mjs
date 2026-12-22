/**
 * The Atlas's cities and nations for a build, read from its main (src/lib/places.mjs). With no network it falls back, with a
 * warning, to the Atlas's checkout beside this one; with neither it stops.
 */
import fs from 'node:fs';
import { PLACE_FILES, placesFrom, fromAtlas } from '../src/lib/places.mjs';

const SIBLING = new URL('../../avium-atlas/src/data/', import.meta.url);

export async function readPlaces() {
  try { return await placesFrom(fromAtlas); } catch (e) {
    if (!PLACE_FILES.every((f) => fs.existsSync(new URL(f, SIBLING)))) throw new Error(`Could not read the places from the Atlas: ${e.message}`);
    console.warn(`[places] the Atlas's main could not be read (${e.message}); using the local checkout's list`);
    return placesFrom((f) => fs.readFileSync(new URL(f, SIBLING), 'utf8'));
  }
}

/** The list as a Vite module, `import places from 'virtual:places'`, read once when the server or build starts. */
export function placesModule() {
  const id = 'virtual:places', resolved = '\0' + id;
  let list = null;
  return {
    name: 'anthology-places',
    resolveId: (s) => (s === id ? resolved : null),
    async load(s) { if (s !== resolved) return null; list ||= await readPlaces(); return `export default ${JSON.stringify(list)};`; },
  };
}
