#!/usr/bin/env node
/**
 * Corrections to the posted text (import/corrections.json): a wrong name, a nation since renamed, and what Discord
 * left in it that is not story (links back to the server, a struck-out word). A correction is a `find` taken
 * letter for letter, or a `pattern` (a regular expression, with `flags`).
 * The importer runs every episode it writes through `correct`, and run by itself this goes over
 * every episode already written:
 *
 *   node scripts/corrections.mjs          apply
 *   node scripts/corrections.mjs --dry    count only
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { corrections } = JSON.parse(fs.readFileSync(path.join(ROOT, 'import', 'corrections.json'), 'utf8'));
// Discord's curly apostrophe and the straight one are the same letter to a correction.
const forms = (s) => [...new Set([s, s.replace(/'/g, '’'), s.replace(/’/g, "'")])];

/** An episode's text (frontmatter and all) with the corrections made; `id` is "series/episode". */
export function correct(id, text, count = {}) {
  for (const c of corrections) {
    if (c.in && !c.in.includes(id)) continue;
    if (c.pattern) {
      const re = new RegExp(c.pattern, c.flags || 'gm'), n = (text.match(re) || []).length;
      if (n) { count[c.why || c.pattern] = (count[c.why || c.pattern] || 0) + n; text = text.replace(re, c.replace); }
      continue;
    }
    for (const f of forms(c.find)) {
      const n = text.split(f).length - 1;
      if (!n) continue;
      count[c.find] = (count[c.find] || 0) + n;
      text = text.split(f).join(f === c.find ? c.replace : c.replace.replace(/'/g, f.includes('’') ? '’' : "'"));
    }
  }
  return text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const DRY = process.argv.includes('--dry');
  const dir = path.join(ROOT, 'src', 'content', 'episodes');
  const count = {}; let files = 0;
  for (const series of fs.readdirSync(dir)) for (const f of fs.readdirSync(path.join(dir, series))) {
    if (!f.endsWith('.md')) continue;
    const file = path.join(dir, series, f), was = fs.readFileSync(file, 'utf8');
    const now = correct(`${series}/${f.slice(0, -3)}`, was, count);
    if (now === was) continue;
    files++;
    if (!DRY) { fs.writeFileSync(file + '.tmp', now); fs.renameSync(file + '.tmp', file); }
  }
  console.log(`${files} episodes ${DRY ? 'would change' : 'changed'}`, count);
}
