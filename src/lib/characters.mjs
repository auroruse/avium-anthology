/**
 * Who speaks, and how much (DESIGN.md section 3, Characters). The list is counted from the episodes each time it is
 * wanted: `tally(root)` reads every episode and gives each character their lines and the episodes they speak in.
 *
 * Who is who is kept by hand in src/data:
 *   characters.json  a person's name, the other labels they speak under (`also`; a label under two people is both at
 *                    once; a name nobody is labelled with, such as the real name of someone who goes by a codename, is
 *                    kept there too), `full` for a codename of one word or anyone else ruled a character, and `tier` for
 *                    someone kept in a tier their lines would not put them in
 *   pictures.json    a character's `portrait`, the profile `pictures` that came as files and the `tupper` ones from the
 *                    stories channel, each an address under /cast/ (made by
 *                    scripts/pictures.mjs from the files Kirin supplies)
 *   unnamed.json     the labels that are a role and not a person ("Guard")
 *   brackets.json    a character's bracket, the one word a writer types before a line to give it to them (made by
 *                    scripts/characters.mjs from how the stories name them; `bracket` in characters.json sets one by hand)
 *   talopedia.json   a character's article in the Talopedia, by name (made by scripts/characters.mjs)
 * and an episode's own `as` names a speaker for that episode alone.
 *
 * A character's tier is their lines (Kirin, 7 December 2026): major above 150, supporting from 150 down to 50, minor
 * below 50. `tier` in characters.json puts someone in a tier whatever their lines (Takemikazuchi is major).
 *
 * A full character has a full name, or goes by one codename (Kirin, 7 December 2026). A title and a surname ("Judge
 * Ninomiya") or a given name alone ("Farhad") is a minor one, listed apart.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { read } from './script.mjs';
import { slug } from './rules.mjs';

const TITLE = /^(?:(?:mr|mrs|ms|dr|sgt|lt|col|gen|cpt)\.?|lord|earl|baron|sir|judge|rabbi|minister|captain|corporal|sergeant|lieutenant|hauptmann|colonel|general|superintendent|governor-general|senior|editor|special|agent|night|runner|secretary|assistant|seaman|private)$/i;

// The site's own folder: beside this file while the site is being worked on, and where the build is run from once it is built.
const HOME = [fileURLToPath(new URL('../..', import.meta.url)), process.cwd()].find((d) => fs.existsSync(path.join(d, 'src/content/episodes'))) || process.cwd();

// Reading an episode for its speakers is slow (the whole of it is parsed), and the page asks on every visit while the site is
// being worked on. So what each episode gave is kept, here and in a file, and an episode is read again only once it has changed.
const KEPT = path.join(HOME, 'node_modules', '.cache', 'avium', 'speakers.json');
let kept = null, keptAs = '';
function speakers(file) {
  if (!kept) { try { kept = JSON.parse(fs.readFileSync(KEPT, 'utf8')); } catch { kept = {}; } keptAs = JSON.stringify(kept); }
  const now = fs.statSync(file), stamp = `${now.mtimeMs}:${now.size}`;
  if (kept[file]?.stamp !== stamp) {
    const { front, blocks } = read(fs.readFileSync(file, 'utf8'), { path: file });
    kept[file] = { stamp, authors: [].concat(front.authors || []), as: front.as || {}, labels: blocks.filter((b) => b.type === 'speech').map((b) => b.speaker || '') };
  }
  return kept[file];
}
function keep() {
  const as = JSON.stringify(kept);
  if (as === keptAs) return;
  try { fs.mkdirSync(path.dirname(KEPT), { recursive: true }); fs.writeFileSync(`${KEPT}.tmp`, as); fs.renameSync(`${KEPT}.tmp`, KEPT); keptAs = as; } catch { /* the next visit reads them again */ }
}

const bare = (s) => s.normalize('NFD').replace(/[\p{M}\p{Cf}\p{Mn}\u17b5]/gu, '').toLowerCase();
const far = (a, b) => { const row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let last = row[0]; row[0] = i; for (let j = 1; j <= b.length; j++) { const keep = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, last + (a[i - 1] !== b[j - 1])); last = keep; } } return row[b.length]; };
/**
 * The names a character also goes by, as a reader would count them ("Maiden in White", "Cassie"): what their lines were
 * posted under, less the name itself said another way (a title or an office before it, part of it, a question mark after
 * it, a slip of the keys).
 */
export function aliases(p) {
  const own = new Set(p.name.split(/[\s-]+/).map(bare)), out = [];
  for (const a of p.also || []) {
    const clean = a.replace(/[\p{Cf}\u17b5"“”]/gu, '').replace(/[?!.]+$/, '').trim();
    const rest = clean.split(/[\s-]+/).filter((w) => w && !own.has(bare(w)) && !TITLE.test(w));
    if (!rest.length || bare(clean).endsWith(bare(p.name)) || far(bare(clean), bare(p.name)) <= 2 || out.some((x) => bare(x) === bare(clean))) continue;
    out.push(clean);
  }
  return out;
}

export function tally(root = HOME) {
  const json = (f) => { try { return JSON.parse(fs.readFileSync(path.join(root, 'src/data', f), 'utf8')); } catch { return null; } };
  const known = json('characters.json') || {}, unnamed = new Set(json('unnamed.json') || []), articles = json('talopedia.json') || {}, pics = json('pictures.json') || {}, brackets = json('brackets.json') || {};
  const is = {};
  for (const [name, c] of Object.entries(known)) for (const a of c.also || []) (is[a] ||= []).push(name);
  const full = (name) => !!known[name]?.full || name.split(/\s+/).filter((w, i, all) => !all.slice(0, i + 1).every((t) => TITLE.test(t))).length > 1;

  const dir = path.join(root, 'src/content/episodes');
  const people = {}, left = { labels: new Set(), lines: 0 };
  let files = 0;
  for (const s of fs.readdirSync(dir).sort()) {
    const d = path.join(dir, s);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.md')).sort()) {
      const { authors, as, labels } = speakers(path.join(d, f));
      files++;
      const id = `${s}/${f.replace(/\.md$/, '')}`;
      for (const label of labels) {
        if (!label || (unnamed.has(label) && !as[label])) { left.labels.add(label); left.lines++; continue; }
        for (const name of as[label] ? [as[label]] : is[label] || [label]) {
          const p = (people[name] ||= { name, lines: 0, eps: {}, nations: {}, said: new Set() });
          p.lines++; p.eps[id] = (p.eps[id] || 0) + 1;
          if (label !== name) p.said.add(label);
          for (const a of authors) p.nations[a] = (p.nations[a] || 0) + 1 / authors.length;
        }
      }
    }
  }
  keep();
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
  const all = Object.values(people).sort((a, b) => b.lines - a.lines || a.name.localeCompare(b.name)).map((p) => {
    const also = [...new Set([...p.said, ...(known[p.name]?.also || [])])];
    return {
      name: p.name, slug: slug(p.name), lines: p.lines, eps: p.eps, nation: top(p.nations)[0] || null, also, full: full(p.name),
      bracket: known[p.name]?.bracket || brackets[p.name] || p.name,
      article: articles[p.name] || also.map((a) => articles[a]).find(Boolean) || null,
      portrait: pics[p.name]?.portrait || null, pictures: [...(pics[p.name]?.pictures || []), ...(pics[p.name]?.tupper || [])], face: pics[p.name]?.face || null,
      tier: known[p.name]?.tier || (p.lines > 150 ? 'major' : p.lines >= 50 ? 'supporting' : 'minor'),
    };
  });
  return { characters: all.filter((p) => p.full), minor: all.filter((p) => !p.full), left: { labels: left.labels.size, lines: left.lines }, files };
}
