// Writes src/styles/hands/<id>.css for every typeface in src/lib/hands.mjs that is not already on every page, and hands/all.css
// (the editor and the live page, which can set any of them). A face's sheet is its @fontsource parts; the files themselves are
// fetched by a reader only for the characters on the page. Run after adding a face: node scripts/hands-css.mjs
import fs from 'node:fs';
import { FACES, parts } from '../src/lib/hands.mjs';

const dir = new URL('../src/styles/hands/', import.meta.url);
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
const all = [];
for (const f of FACES) {
  const of = parts(f.id);
  if (!of) continue;
  for (const part of of) if (!fs.existsSync(new URL(`../node_modules/@fontsource/${f.id}/${part}.css`, import.meta.url))) throw new Error(`@fontsource/${f.id} has no ${part}.css`);
  fs.writeFileSync(new URL(`${f.id}.css`, dir), of.map((part) => `@import '@fontsource/${f.id}/${part}.css';\n`).join(''));
  all.push(f.id);
}
fs.writeFileSync(new URL('all.css', dir), `/* Every face (scripts/hands-css.mjs): the editor and the live page can set any of them. */\n${all.map((id) => `@import './${id}.css';\n`).join('')}`);
console.log(`${all.length} sheets`);
