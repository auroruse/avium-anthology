#!/usr/bin/env node
/**
 * Proves the editor's reading and writing against the reader (src/lib/script.mjs):
 * every episode is read into blocks and written back in the forms the editor saves, and the page made from what was
 * written must be the page made from the episode as it stands. Reading what was written must also give the same blocks,
 * and so must putting the blocks on the editor's page and taking them off again (src/scripts/editor/schema.js).
 *
 *   node scripts/check-format.mjs            every episode; prints the count and the first difference of each that differs
 *   node scripts/check-format.mjs nichirin/s3e03   one, with what was written
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import remarkSmartypants from 'remark-smartypants';
import { read, file, page } from '../src/lib/script.mjs';
import { toDoc, fromDoc } from '../src/scripts/editor/schema.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', name + '.json'), 'utf8'));
const options = { media: data('media'), attendees: data('attendees'), kinds: data('kinds') };
const dir = path.join(ROOT, 'src', 'content', 'episodes');
const only = process.argv[2];
const ids = only ? [only] : fs.readdirSync(dir).filter((s) => fs.statSync(path.join(dir, s)).isDirectory()).flatMap((s) => fs.readdirSync(path.join(dir, s)).filter((f) => f.endsWith('.md')).map((f) => `${s}/${f.slice(0, -3)}`)).sort();
// Where a space stands at the edge of an upright run, and whether two upright runs side by side are one, shows nothing on the page.
const even = (html) => { let h = html.replaceAll('</span><span class="up">', ''), was; do { was = h; h = h.replace(/<span class="up">(\s+)/g, '$1<span class="up">').replace(/(\s+)<\/span>/g, '</span>$1'); } while (h !== was); return h; };
let same = 0; const differ = [];
for (const id of ids) {
  const source = fs.readFileSync(path.join(dir, id + '.md'), 'utf8'), at = { ...options, path: id + '.md' };
  const was = even(page(source, at, [remarkSmartypants]));
  const { front, blocks } = read(source, at);
  const written = file(front, blocks), now = even(page(written, at, [remarkSmartypants]));
  const again = read(written, at).blocks;
  const desk = fromDoc(toDoc(blocks));
  const pageSame = was === now, blocksSame = JSON.stringify(blocks) === JSON.stringify(again) && JSON.stringify(blocks) === JSON.stringify(desk);
  if (only) { console.log(written); }
  if (pageSame && blocksSame) { same++; continue; }
  let i = 0; while (i < was.length && was[i] === now[i]) i++;
  let j = 0; const a = JSON.stringify(blocks), b = JSON.stringify(JSON.stringify(blocks) === JSON.stringify(again) ? desk : again); while (j < a.length && a[j] === b[j]) j++;
  differ.push({ id, page: pageSame ? null : [was.slice(Math.max(0, i - 80), i + 120), now.slice(Math.max(0, i - 80), i + 120)], blocks: blocksSame ? null : [a.slice(Math.max(0, j - 60), j + 100), b.slice(Math.max(0, j - 60), j + 100)] });
}
console.log(`${same} of ${ids.length} the same`);
for (const d of differ.slice(0, only ? 5 : 12)) {
  console.log(`\n${d.id}`);
  if (d.page) console.log('  page was: ' + JSON.stringify(d.page[0]) + '\n  page now: ' + JSON.stringify(d.page[1]));
  if (d.blocks) console.log('  blocks:   ' + JSON.stringify(d.blocks[0]) + '\n  again:    ' + JSON.stringify(d.blocks[1]));
}
if (differ.length > 12) console.log(`\nand ${differ.length - 12} more: ${differ.slice(12).map((d) => d.id).join(' ')}`);
process.exit(differ.length ? 1 : 0);
