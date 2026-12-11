/**
 * An episode as a list of blocks, for the editor and the live page (DESIGN.md section 5).
 *
 * The reader (remark-script.mjs) marks what every piece of an episode is. `read` runs that same reading and hands the pieces back
 * as blocks; `write` puts blocks down as an episode file in the forms the reader takes by the letter (`format: 2`). So an
 * episode opened in the editor is what the reader shows, and one saved from it is read back exactly as it was written.
 *
 *   read(file text, { media, attendees }) -> { front, blocks }
 *   write(blocks) -> the body          file(front, blocks) -> the whole file
 *   page(file text, { media, attendees, base }) -> the episode's text as the reader's HTML
 *
 * A block is one of:
 *   { type: 'narration' | 'thought' | 'sound' | 'sfx' | 'large' | 'small' | 'verse', text }    sound is loud, sfx quiet; a verse may have a `credit`
 *   { type: 'speech', speaker, hush, text, tag? }  speaker '' is a line with no name; hush is said under the breath; tag is the
 *                                                  bracket of the cast entry that says it, where the episode has a cast (`roster`)
 *   { type: 'scene', place, time, links? }         links: the map links a writer gave the place's names, [{ words, url }]
 *   { type: 'break' }
 *   { type: 'picture', src, alt }
 *   { type: 'paper', kind, value, font? }          kind: wire, hand, document, label, radio; font: a face's id (hands.mjs), the word after the kind in the fence
 *   { type: 'attendees', venue: [..], rows: [[occupation, name, nations] | 'a heading'] }
 *   { type: 'roll' | 'forces', value }             as the importer wrote them
 *   { type: 'raw', value }                         Markdown kept as it stands (a list)
 * `text` is a run of pieces, [{ t: 'words', m: ['b', 'em'] }]: b is stress, em is italic inside upright words.
 * A line break inside a block is a "\n" in its words.
 */
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkSmartypants from 'remark-smartypants';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import { toMarkdown } from 'mdast-util-to-markdown';
import { gfmStrikethroughToMarkdown } from 'mdast-util-gfm-strikethrough';
import { load } from 'js-yaml';
import remarkScript, { NAMED } from './remark-script.mjs';
import { KINDS, writeSheet, readSheet } from './blocks.mjs';
import { face } from './hands.mjs';
import { spot } from './heads.mjs';

export { KINDS };
/** The kinds of block that are words alone, and the name each is written under. */
export const TEXT = ['narration', 'speech', 'thought', 'sound', 'sfx', 'large', 'small', 'verse'];
const OF_CLASS = { tell: 'narration', line: 'speech', thought: 'thought', sound: 'sound', sfx: 'sfx', said: 'large', small: 'small', verse: 'verse' };
const TAG = { narration: 'tell', speech: 'says', thought: 'thought', sound: 'sound', sfx: 'sfx', large: 'large', small: 'small', verse: 'verse' };
const straight = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

/** The front matter and the body of an episode file. */
export function split(source) {
  const m = source.match(/^---\n([\s\S]*?)\n---\n?/);
  return m ? { front: load(m[1]) || {}, body: source.slice(m[0].length) } : { front: {}, body: source };
}
const marked = (front, options, extra = []) => unified().use(remarkParse).use(remarkGfm)
  .use(() => (tree, file) => { file.data.astro = { frontmatter: front }; })
  .use(extra).use(remarkScript, options);

/* ---------- reading ---------- */
const cls = (n) => n.data?.hProperties?.className || [];
const words = (n) => (n.type === 'break' ? '\n' : n.value ?? (n.children || []).map(words).join(''));
/** The words of a node as pieces, each with the marks it stands under. */
function pieces(nodes, marks = [], out = []) {
  for (const n of nodes) {
    if (n.type === 'text') { if (n.value) out.push({ t: n.value, m: marks }); }
    else if (n.type === 'break') out.push({ t: '\n', m: marks });
    else if (n.type === 'strong') pieces(n.children, marks.includes('b') ? marks : [...marks, 'b'], out);
    else if (n.type === 'emphasis') pieces(n.children, cls(n)[0] || marks.includes('em') ? marks : [...marks, 'em'], out);
    else if (n.type === 'inlineCode') out.push({ t: n.value, m: marks });
    else if (n.children) pieces(n.children, marks, out);
  }
  return out;
}
/** Pieces side by side under the same marks are one piece. */
export function joined(text) {
  const out = [];
  for (const p of text) {
    if (!p.t) continue;
    const m = [...new Set(p.m || [])].sort(), last = out.at(-1);
    if (last && last.m.join() === m.join()) last.t += p.t; else out.push({ t: p.t, m });
  }
  return out;
}
const said = (text) => text.map((p) => p.t).join('');

/** The blocks of a marked tree. `body` is what it was parsed from: a list is kept as it was typed. */
function blocksOf(tree, body, base = '') {
  const out = [];
  for (const n of tree.children) {
    const c = cls(n);
    if (n.type === 'heading') {
      const time = n.children.find((x) => cls(x)[0] === 'time'), place = n.children.find((x) => cls(x)[0] === 'place');
      const links = [];
      const find = (x) => { if (x.type === 'link') links.push({ words: words(x), url: x.url }); else (x.children || []).forEach(find); };
      if (place) find(place);
      out.push({ type: 'scene', place: place ? words(place) : '', time: time ? words(time) : '', ...(links.length ? { links } : {}) });
    } else if (n.type === 'thematicBreak') out.push({ type: 'break' });
    else if (n.type === 'html' && n.data?.sheet) out.push({ type: 'attendees', venue: [...n.data.sheet.venue], rows: n.data.sheet.rows.map((r) => (typeof r === 'string' ? r : [r[0] || '', r[1] || '', [].concat(r[2] || []).filter(Boolean)])) });
    else if (n.type === 'html' && n.data?.src) {
      const { lang, value, meta } = n.data.src;
      out.push(lang === 'attendees' ? { type: 'attendees', ...readSheet(value) } : KINDS.includes(lang) ? { type: 'paper', kind: lang, value, ...(face(meta?.trim()) ? { font: meta.trim() } : {}) } : { type: lang, value });
    } else if (n.type === 'paragraph' && c[0] === 'cut' || (n.type === 'paragraph' && n.children.length === 1 && n.children[0].type === 'image')) {
      const img = n.children[0];
      out.push({ type: 'picture', src: base && img.url.startsWith(base + '/') ? img.url.slice(base.length) : img.url, alt: img.alt || '' });
    } else if (n.type === 'paragraph' && c[0] === 'credit') {
      // Who a verse is by belongs to the verse; a credit under anything else is small text.
      const last = out.at(-1), by = words(n).trim();
      if (last?.type === 'verse' && !last.credit) last.credit = by; else out.push({ type: 'small', text: trimmed(pieces(n.children)) });
    } else if (n.type === 'paragraph') {
      const type = OF_CLASS[c[0]] || 'narration';
      if (type === 'speech') {
        const who = n.children.find((x) => cls(x)[0] === 'who'), say = n.children.find((x) => cls(x)[0] === 'say');
        const low = say.children.length === 1 && cls(say.children[0])[0] === 'low';
        out.push({ type, speaker: who ? words(who) : '', hush: low, ...(n.data?.tag ? { tag: n.data.tag } : {}), text: trimmed(pieces(low ? say.children[0].children : say.children)) });
      } else out.push({ type, text: trimmed(pieces(n.children)) });
    } else if (n.position) out.push({ type: 'raw', value: body.slice(n.position.start.offset, n.position.end.offset) });
  }
  return out;
}

const uncurl = (s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
/**
 * An episode file as its front matter and its blocks.
 * The site turns typed quotation marks into curly ones before it reads an episode as posted, and now and then that changes
 * what a paragraph is read as. So an episode as posted is read twice: once as the site reads it, for what each piece is, and
 * once as it was typed, for its words. Where the two disagree the site's reading stands, with its quotation marks put back.
 */
export function read(source, options = {}) {
  const { front, body } = split(source);
  const run = (extra) => { const p = marked(front, { ...options, base: '' }, extra); return blocksOf(p.runSync(p.parse(body), { ...(options.path ? { path: options.path } : {}), data: {} }), body); };
  const typed = run([]);
  if (front.format === 2) return { front, blocks: typed };
  const set = run([remarkSmartypants]);
  const fix = (b) => { try { return JSON.parse(JSON.stringify(b), (k, v) => (typeof v === 'string' ? uncurl(v) : v)); } catch { return b; } };
  const same = set.length === typed.length;
  return { front, blocks: set.map((b, i) => (same && typed[i].type === b.type && (typed[i].speaker ?? '') === uncurl(b.speaker ?? '') ? typed[i] : fix(b))) };
}

/** An episode file's text as the reader's HTML: what the build makes of it, quotation marks aside. */
export function page(source, options = {}, extra = []) {
  const { front, body } = split(source);
  return String(marked(front, options, extra).use(remarkRehype, { allowDangerousHtml: true }).use(rehypeStringify, { allowDangerousHtml: true }).processSync({ value: body, ...(options.path ? { path: options.path } : {}) }));
}

/* ---------- writing ---------- */
const ORDER = ['b', 'em'], NODE = { b: 'strong', em: 'emphasis' };
/** A mark never opens or closes on a space: the space stands outside it. */
function trimmed(text) {
  let runs = joined(text);
  for (const mark of ORDER) {
    const next = [];
    for (let i = 0; i < runs.length; i++) {
      const p = runs[i], has = p.m.includes(mark);
      if (!has) { next.push(p); continue; }
      const opens = !(runs[i - 1]?.m.includes(mark)), closes = !(runs[i + 1]?.m.includes(mark));
      let t = p.t, lead = '', tail = '';
      if (opens) { lead = t.match(/^\s*/)[0]; t = t.slice(lead.length); }
      if (closes) { tail = t.match(/\s*$/)[0]; t = t.slice(0, t.length - tail.length); }
      const off = p.m.filter((x) => x !== mark);
      if (lead) next.push({ t: lead, m: off });
      if (t) next.push({ t, m: p.m });
      if (tail) next.push({ t: tail, m: off });
    }
    runs = joined(next);
  }
  return runs;
}
/** Pieces as Markdown's own nodes, each mark spanning as far as it runs. */
function phrasing(runs, order = ORDER) {
  if (!order.length) return runs.map((p) => ({ type: 'text', value: p.t }));
  const [mark, ...rest] = order, out = [];
  let group = [], on = null;
  const flush = () => { if (group.length) out.push(...(on ? [{ type: NODE[mark], children: phrasing(group, rest) }] : phrasing(group, rest))); group = []; };
  for (const p of runs) { const has = p.m.includes(mark); if (has !== on) { flush(); on = has; } group.push(p); }
  flush();
  return out;
}
// A space at the head or the foot of a line is written as `&#x20;` by the serializer, which Markdown reads as a space but Discord and every
// other plain reader show as six characters (Kirin, 11 December 2026): it is dropped from a line's ends, and a space inside is written as one.
const down = (node) => toMarkdown({ type: 'root', children: [node] }, { extensions: [gfmStrikethroughToMarkdown()], emphasis: '*', strong: '*', rule: '-', fences: true, bullet: '-' }).replace(/\n+$/, '').replace(/^(?:&#x20;)+|(?:&#x20;|&#xA;)+$/gm, '').replace(/&#x20;/g, ' ');
const para = (text) => { const runs = trimmed(text); return runs.length ? down({ type: 'paragraph', children: phrasing(runs) }) : ''; };
const NAME = new RegExp(`^\\[(${Object.keys(NAMED).join('|')})\\](?: |$)`);

/** The speakers of an episode, in order of first line. */
export const castOf = (blocks) => [...new Set(blocks.filter((b) => b.type === 'speech' && b.speaker).map((b) => b.speaker.trim()))];

/**
 * The body of an episode file, in the forms the reader takes by the letter. `shared` is the names two of the episode's cast
 * speak under: a line under one says which of them it is ("Name ~bracket: line").
 */
export function write(blocks, shared = new Set()) {
  const cast = new Set(castOf(blocks).flatMap((n) => [n, straight(n)]));
  const out = [];
  for (const b of blocks) {
    if (b.type === 'scene') {
      // The bar stands between the place and the time, so a time has none of its own, and a place that has one is closed with another.
      const place = (b.place || '').trim(), time = (b.time || '').trim().replace(/\s*\|\s*/g, ', ');
      if (!place && !time) continue;
      let kids = [{ type: 'text', value: place }];
      for (const { words: w, url } of b.links || []) kids = kids.flatMap((k) => {
        const at = k.type === 'text' ? spot(k.value, w) : -1;
        if (at < 0) return [k];
        return [{ type: 'text', value: k.value.slice(0, at) }, { type: 'link', url, children: [{ type: 'text', value: k.value.slice(at, at + w.length) }] }, { type: 'text', value: k.value.slice(at + w.length) }].filter((x) => x.type !== 'text' || x.value);
      });
      const head = place ? down({ type: 'paragraph', children: kids }) : '';
      out.push(`# ${head}${time ? `${head ? ' ' : ''}| ${down({ type: 'paragraph', children: [{ type: 'text', value: time }] })}` : place.includes('|') ? ' |' : ''}`);
    } else if (b.type === 'break') out.push('---');
    else if (b.type === 'picture') { if (b.src) out.push(down({ type: 'paragraph', children: [{ type: 'image', url: b.src, alt: b.alt || '' }] })); }
    else if (b.type === 'paper') { if (b.value.trim()) out.push(down({ type: 'code', lang: b.kind, ...(face(b.font) ? { meta: b.font } : {}), value: b.value.replace(/\s+$/, '') })); }
    else if (b.type === 'attendees') { if (b.venue.length || b.rows.length) out.push(down({ type: 'code', lang: 'attendees', value: writeSheet(b) })); }
    else if (b.type === 'roll' || b.type === 'forces') out.push(down({ type: 'code', lang: b.type, value: b.value }));
    else if (b.type === 'raw') { if (b.value.trim()) out.push(b.value.trim()); }
    else {
      const body = para(b.text || []);
      if (!body) continue;
      if (b.type === 'speech') {
        const who = (b.speaker || '').trim(), label = who && b.tag && shared.has(who) ? `${who} ~${b.tag}` : who;
        out.push(who ? `${down({ type: 'paragraph', children: [{ type: 'text', value: label }] })}: ${b.hush ? '-# ' : ''}${body}` : `[says] ${body}`);
      } else if (b.type === 'narration') {
        const t = said(b.text), m = t.match(/^([^:\n]{1,40}): /);
        out.push(NAME.test(t) || (m && cast.has(straight(m[1]))) ? `[tell] ${body}` : body);
      } else {
        out.push(`[${TAG[b.type]}] ${body}`);
        if (b.type === 'verse' && (b.credit || '').trim()) out.push(`[credit] ${down({ type: 'paragraph', children: [{ type: 'text', value: b.credit.trim() }] })}`);
      }
    }
  }
  return out.join('\n\n') + '\n';
}

/* ---------- an episode's details ---------- */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const two = (n) => String(n).padStart(2, '0');
/** The in-world date a scene's time names, as a date is kept: 1930-07-19, 1930-07 or 1930. Its time is in the reader's one form. */
export function dateOf(time) {
  const month = (w) => two(MONTHS.indexOf(w.toLowerCase().slice(0, 3)) + 1);
  let m;
  if ((m = time.match(/\b(\d{1,2}) ([A-Z][a-z]+) ((?:18|19)\d{2})\b/)) && month(m[2]) !== '00') return `${m[3]}-${month(m[2])}-${two(m[1])}`;
  if ((m = time.match(/\b([A-Z][a-z]+) ((?:18|19)\d{2})\b/)) && month(m[1]) !== '00') return `${m[2]}-${month(m[1])}`;
  if ((m = time.match(/\b((?:18|19)\d{2})\b(?!:)/))) return m[1];
  return null;
}
/** What an episode's text says of itself: its speakers, its length, and when it is set. */
export function details(blocks) {
  const dates = [...new Set(blocks.filter((b) => b.type === 'scene').map((b) => dateOf(b.time || '')).filter(Boolean))];
  // When it is set is the year most of its dated scenes fall in, so a flashback or an epilogue does not move it.
  const years = {};
  for (const d of dates) years[d.slice(0, 4)] = (years[d.slice(0, 4)] || 0) + 1;
  const ranked = Object.entries(years).sort((a, b) => b[1] - a[1]);
  const main = (ranked.length > 1 && ranked[0][1] > ranked[1][1] ? dates.filter((d) => d.startsWith(ranked[0][0])) : dates).slice().sort();
  return {
    ...(dates.length ? { ic_dates: dates, set_from: main[0], set_to: main.at(-1) } : {}),
    cast: castOf(blocks),
    words: write(blocks).split(/\s+/).filter(Boolean).length,
  };
}
const KEYS = ['title', 'series', 'season', 'episode', 'authors', 'nation', 'posted', 'ic_dates', 'set_from', 'set_to', 'tags', 'banner', 'cast', 'as', 'roster', 'words', 'discord', 'format'];
const value = (v) => (Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(', ')}]` : JSON.stringify(v));
/** A whole episode file: the front matter the writer gave, what the text says of itself, and the text. */
export function file(front, blocks) {
  // Its speakers and its length are always the text's own. When it is set is the text's too, unless the writer gave it by hand.
  const said = details(blocks), dated = front.ic_dates?.length ? {} : { ic_dates: said.ic_dates, set_from: said.set_from, set_to: said.set_to };
  const all = { ...front, ...dated, cast: said.cast, words: said.words, format: 2 };
  const keys = [...KEYS.filter((k) => all[k] != null && !(k === 'as' && !Object.keys(all.as).length) && !(k === 'roster' && !all.roster.length)), ...Object.keys(all).filter((k) => !KEYS.includes(k) && all[k] != null)];
  // A name two of the cast speak under: each line under it says which of them.
  const names = (all.roster || []).map((e) => e.name), shared = new Set(names.filter((n, i) => names.indexOf(n) !== i));
  return `---\n${keys.map((k) => `${k}: ${value(all[k])}`).join('\n')}\n---\n\n${write(blocks, shared)}`;
}
