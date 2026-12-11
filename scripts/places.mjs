// The places a scene heading may name (DESIGN.md section 5): every city and nation on the Avium map, the city's nation with it,
// the largest first. Run again when the map changes:  node scripts/places.mjs
import fs from 'node:fs';
const MAP = new URL('../../avium-atlas/src/data/', import.meta.url);
const rows = (file) => fs.readFileSync(new URL(file, MAP), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t'));
const people = (s) => Number(String(s).replace(/[^\d]/g, '')) || 0;
const cities = rows('cities.tsv').filter((r) => r[0] && r[1]).sort((a, b) => people(b[2]) - people(a[2])).map((r) => [r[0].trim(), r[1].trim()]);
const nations = rows('nations.tsv').filter((r) => r[0]).sort((a, b) => people(b[2]) - people(a[2])).map((r) => [r[0].trim(), (r[1] || '').trim()]);
fs.writeFileSync(new URL('../src/data/places.json', import.meta.url), `${JSON.stringify({ cities, nations })}\n`);
console.log(`places: ${cities.length} cities, ${nations.length} nations`);
