// Emphasis as Discord shows it and Markdown does not. Discord sets "** bold **" and "*slanted *" with the spaces inside the marks, and
// lets one pair of asterisks run across blank lines; Markdown shows the asterisks themselves. tidy() closes the marks up and gives
// every paragraph of a run its own pair, so the words are set the way the writer saw them. The importer runs every episode through it.
//   node scripts/tidy-marks.mjs          tidies the episodes already imported, and lists what it changed
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP = /^(#|!\[|```|>|---$)/;
// Where the marks stand in a paragraph: pairs of asterisks (bold) and single ones (slanted), escaped ones left out.
const marks = (p, two) => [...p.matchAll(/\\\*|\*\*|\*/g)].filter((m) => m[0] === (two ? '**' : '*')).map((m) => m.index);
/** Closes each pair up against its words: "** a **" becomes "**a**". */
function close(p, two) {
  const at = marks(p, two), n = two ? 2 : 1;
  let out = p;
  for (let i = at.length - 2 + (at.length % 2 ? -1 : 0); i >= 0; i -= 2) {
    const a = at[i], b = at[i + 1], inner = out.slice(a + n, b);
    if (inner.includes('\n\n') || !inner.trim()) continue;
    out = out.slice(0, a + n) + inner.replace(/^[ \t]+|[ \t]+$/g, '') + out.slice(b);
  }
  return out;
}
const odd = (p) => marks(p, false).length % 2 === 1;
const SPEAKER = /^[^:\n*]{1,40}: /;

export function tidy(body) {
  const ps = body.split('\n\n');
  let fenced = false;
  const plain = ps.map((p) => { const was = fenced; if ((p.match(/```/g) || []).length % 2) fenced = !fenced; return !was && !fenced && !SKIP.test(p.trim()); });
  for (let i = 0; i < ps.length; i++) {
    if (!plain[i]) continue;
    // A slant opened here and closed some paragraphs on: every paragraph of the run gets its own pair.
    const opens = (p) => /^\*(?!\*)/.test(p.trim().replace(SPEAKER, '')), closes = (p) => /(?<!\*)\*$/.test(p.trim());
    if (odd(ps[i]) && opens(ps[i]) && !closes(ps[i])) {
      let j = i + 1;
      while (j < ps.length && j <= i + 8 && plain[j] && !marks(ps[j], false).length) j++;
      if (j < ps.length && j <= i + 8 && plain[j] && odd(ps[j]) && closes(ps[j]) && !opens(ps[j])) {
        ps[i] = ps[i].replace(/\s*$/, '') + '*';
        for (let k = i + 1; k < j; k++) ps[k] = '*' + ps[k].trim() + '*';
        ps[j] = '*' + ps[j].replace(/^\s*/, '');
      }
    }
    ps[i] = close(close(ps[i], true), false);
    // A space written as `&#x20;` at a line's end (an editor export once did) is no space at all; inside a line it is one.
    ps[i] = ps[i].replace(/(?:&#x20;)+$/gm, '').replace(/&#x20;/g, ' ');
  }
  return ps.join('\n\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src/content/episodes');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.md') ? [path.join(d, e.name)] : []));
  const dry = process.argv.includes('--dry');
  let files = 0, lines = 0;
  for (const f of walk(ROOT)) {
    const raw = fs.readFileSync(f, 'utf8'), head = raw.match(/^---\n[\s\S]*?\n---\n/)[0], body = raw.slice(head.length), next = tidy(body);
    if (next === body) continue;
    files++;
    const a = body.split('\n'), b = next.split('\n');
    a.forEach((l, i) => { if (l !== b[i]) { lines++; if (dry) console.log(`${path.relative(ROOT, f)}:${i + head.split('\n').length}\n  - ${l.length > 150 ? l.slice(0, 70) + ' … ' + l.slice(-70) : l}\n  + ${b[i].length > 150 ? b[i].slice(0, 70) + ' … ' + b[i].slice(-70) : b[i]}`); } });
    if (a.length !== b.length) throw new Error(`${f}: line count changed`);
    if (!dry) { fs.writeFileSync(f + '.tmp', head + next); fs.renameSync(f + '.tmp', f); }
  }
  console.log(`${dry ? 'would change' : 'changed'} ${lines} lines in ${files} episodes`);
}
