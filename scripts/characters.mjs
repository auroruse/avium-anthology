#!/usr/bin/env node
/**
 * The character lists as sheets, and the Talopedia's articles on them:
 *
 *   node scripts/characters.mjs
 *
 * src/data/characters.tsv        every full character who speaks, by lines spoken
 * src/data/characters-minor.tsv  the minor ones, named in part only
 * src/data/talopedia.json        a character's article in the Talopedia, by name: read from the Talopedia beside this
 *                                site (../the-talopedia), and left as it is where that is not there
 *
 * The counting is src/lib/characters.mjs, which the Characters page uses too; who is who is kept by hand in
 * src/data/characters.json and src/data/unnamed.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tally } from '../src/lib/characters.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = (f) => path.join(ROOT, 'src/data', f);

// The Talopedia's character articles: its title, and the name beside it where the title is a codename.
const wiki = path.resolve(ROOT, '..', 'the-talopedia', 'src/content/articles');
if (fs.existsSync(wiki)) {
  const articles = {};
  for (const f of fs.readdirSync(wiki).filter((x) => x.endsWith('.md')).sort()) {
    const head = fs.readFileSync(path.join(wiki, f), 'utf8').split(/^---$/m)[1] || '';
    if (!/^type:\s*"?character"?\s*$/m.test(head)) continue;
    for (const key of ['title', 'sidebarTitle']) { const m = head.match(new RegExp(`^${key}:\\s*"?(.+?)"?\\s*$`, 'm')); if (m) articles[m[1]] = f.replace(/\.md$/, ''); }
  }
  fs.writeFileSync(data('talopedia.json'), JSON.stringify(articles, null, 1) + '\n');
}

const { characters, minor, left, files } = tally(ROOT);

// A character's bracket: the one word the stories call them by, which a writer types before a line to give it to them
// ("Makinami: text", "Akane: text"; Kirin, 8 December 2026). It is the word of their name, or a one-word name they also go by,
// that the episodes they speak in use most; where a character with more lines has that word already, the next most used, and
// with none left the whole name. `bracket` in characters.json sets one by hand.
{
  const kept = JSON.parse(fs.readFileSync(data('characters.json'), 'utf8'));
  const SMALL = /^(?:von|van|der|de|du|la|le|ibn|al|the|of|no|i{1,3}|iv|vi{0,3}|jr|sr|[a-z]\.?)$/i, TITLE = /^(?:mr|mrs|ms|dr|sgt|lt|col|gen|cpt|lord|earl|baron|sir|judge|rabbi|minister|captain|corporal|sergeant|lieutenant|colonel|general|agent|prosecutor|director|doctor|professor|father|sister|brother|seaman|private|major|admiral|commander|officer|detective|inspector|chief|president|chancellor|king|queen|prince|princess|emperor|empress|shogun)\.?$/i;
  const words = (name) => name.replace(/["“”()]/g, '').split(/\s+/).filter((w) => /^[\p{L}][\p{L}'’-]+$/u.test(w) && !SMALL.test(w) && !TITLE.test(w));
  const text = {}, body = (id) => (text[id] ??= fs.readFileSync(path.join(ROOT, 'src/content/episodes', `${id}.md`), 'utf8').replace(/^---[\s\S]*?\n---/, ''));
  // A bracket once given is kept (brackets.json as it stands), and one set by hand is nobody else's: only someone with none is
  // given one here, so a newcomer never takes a word from whoever had it.
  const had = (() => { try { return JSON.parse(fs.readFileSync(data('brackets.json'), 'utf8')); } catch { return {}; } })();
  const taken = new Set([...Object.values(had), ...Object.values(kept).map((c) => c.bracket).filter(Boolean)].map((b) => b.toLowerCase())), brackets = {};
  // Someone whose whole name is one word keeps it, whoever else carries that word.
  for (const p of [...characters, ...minor]) if (!/\s/.test(p.name) && !kept[p.name]?.bracket) taken.add(p.name.toLowerCase());
  for (const p of [...characters, ...minor].sort((a, b) => b.lines - a.lines || a.name.localeCompare(b.name))) {
    const set = kept[p.name]?.bracket || had[p.name] || (/\s/.test(p.name) ? null : p.name);
    const from = [...new Set([...words(p.name), ...p.also.filter((a) => !/\s/.test(a)).flatMap(words)])];
    const used = from.map((w) => { const find = new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu'); return [w, Object.keys(p.eps).reduce((n, id) => n + (body(id).match(find)?.length || 0), 0)]; })
      .sort((a, b) => b[1] - a[1] || words(p.name).indexOf(b[0]) - words(p.name).indexOf(a[0]));
    const free = used.find(([w]) => !taken.has(w.toLowerCase()));
    brackets[p.name] = set || (free ? free[0] : p.name);
    taken.add(brackets[p.name].toLowerCase());
  }
  fs.writeFileSync(data('brackets.json'), JSON.stringify(Object.fromEntries(Object.keys(brackets).sort((a, b) => a.localeCompare(b)).map((k) => [k, brackets[k]])), null, 1) + '\n');
  for (const p of [...characters, ...minor]) p.bracket = brackets[p.name];
}
const nations = JSON.parse(fs.readFileSync(data('nations.json'), 'utf8'));
const seriesName = (id) => { try { return (fs.readFileSync(path.join(ROOT, 'src/content/series', `${id}.yaml`), 'utf8').match(/^name:\s*"?(.+?)"?\s*$/m) || [])[1] || id; } catch { return id; } };
const cell = (v) => String(v).replace(/[\t\n]/g, ' ');
const table = (list) => [['Character', 'Bracket', 'Messages', 'Episodes', 'Nation', 'Series', 'Also', 'Talopedia'].join('\t'), ...list.map((p) => {
  const series = {};
  for (const [id, n] of Object.entries(p.eps)) { const s = id.split('/')[0]; series[s] = (series[s] || 0) + n; }
  const most = Object.entries(series).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([s]) => seriesName(s));
  return [p.name, p.bracket, p.lines, Object.keys(p.eps).length, nations[p.nation]?.name || p.nation || '', most.join(', '), p.also.join(', '), p.article || ''].map(cell).join('\t');
})].join('\n') + '\n';
fs.writeFileSync(data('characters.tsv'), table(characters));
fs.writeFileSync(data('characters-minor.tsv'), table(minor));
const sum = (list) => list.reduce((n, p) => n + p.lines, 0);
console.log(`${characters.length} characters, ${sum(characters)} lines, from ${files} files; ${minor.length} minor ones, ${sum(minor)} lines; ${left.lines} lines by ${left.labels} unnamed labels left out; ${characters.filter((p) => p.article).length} with an article`);
