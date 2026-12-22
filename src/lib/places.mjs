/**
 * The places a scene heading may link: every city and nation on the Avium map. The Atlas keeps the one list (Kirin,
 * 18 December 2026: "nations in the Atlas"; 22 December 2026, of the copy kept here: "why isn't this updating live???"), so
 * none is kept here. The site takes it as it is built (scripts/places.mjs) and the editor reads it again from the Atlas's main
 * as it is used (src/scripts/editor/scene.js), so a place renamed there is renamed here once the Atlas is pushed.
 */
const DATA = 'https://raw.githubusercontent.com/auroruse/avium-atlas/main/src/data/';
export const PLACE_FILES = ['cities.tsv', 'nations.tsv'];

const people = (s) => Number(String(s).replace(/[^\d]/g, '')) || 0;
/** A sheet's rows as [name, second column], the largest first. A sheet without its columns, or with no rows, throws. */
function rows(text, name, second) {
  const [head, ...lines] = text.replace(/\r/g, '').trim().split('\n').map((l) => l.split('\t'));
  const [a, b, n] = [name, second, 'POPULATION'].map((c) => { const i = head.indexOf(c); if (i < 0) throw new Error(`The Atlas's list has no ${c} column`); return i; });
  const out = lines.filter((r) => r[a]?.trim()).sort((x, y) => people(y[n]) - people(x[n])).map((r) => [r[a].trim(), (r[b] || '').trim()]);
  if (!out.length) throw new Error("The Atlas's list is empty");
  return out;
}

/** The list, from the two sheets as `read(file)` gives them: cities as [name, nation], nations as [common name, official name]. */
export async function placesFrom(read) {
  const [cities, nations] = await Promise.all(PLACE_FILES.map(read));
  return { cities: rows(cities, 'CITY', 'NATION').filter(([, nation]) => nation), nations: rows(nations, 'COMMON NAME', 'OFFICIAL NAME') };
}
/** One of the sheets, from the Atlas's main. */
export async function fromAtlas(file) {
  const r = await fetch(DATA + file, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
