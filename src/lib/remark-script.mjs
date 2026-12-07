/**
 * Episodes are written as a script: narration paragraphs, `Name: line` for speech, headers
 * for scenes. This marks each kind so the reader can set it (DESIGN.md section 3):
 * - speech gets its speaker set apart, and a speaker's run of lines names them once;
 * - a header is read (heads.mjs) and set one way whatever way it was written: a scene as its time and its place,
 *   a sound ("CRACK!"), a line the writer set large, an epigraph, an ending. A short paragraph all in bold that is
 *   a time, a sound or an ending is a header too;
 * - Discord's small text (`-# `) is a whisper inside speech, and on its own a sound, the credit under an epigraph,
 *   a verse, a line after the ending, or plain small text;
 * - speech a writer typed as prose is speech too: a paragraph that is one quotation from end to end is set as a line with no name,
 *   a line filed under a stand-in speaker ("Side Character(s): Overseer: ...") is given to the name typed inside it, and the
 *   quotation marks typed round either are taken off, since the page sets its own;
 * - a dice roll, a list of forces, and who is at a meeting are each set as their own piece (blocks.mjs);
 * - a still standing alone carries its size and colour;
 * - narration is marked so the reader sets it in italics, and speech is set upright, whichever way either was typed;
 *   a paragraph one writer set apart in italics in an episode typed plain stands upright and inset;
 * - a thing in the story, written or sent (a ```wire, ```hand, ```document, ```label, ```radio), is set as its kind (blocks.mjs);
 * - a single line break inside a paragraph stays a line break, the way it was posted, unless the lines are prose
 *   (whole sentences with one of them long, or two long lines): then each is its own paragraph, and a speaker's keep their name.
 */
import fs from 'node:fs';
import { readHead, readLoose, isSound } from './heads.mjs';
import { block, sheets } from './blocks.mjs';

const media = JSON.parse(fs.readFileSync(new URL('../data/media.json', import.meta.url), 'utf8'));
// Where the site is served from (astro.config.mjs): every picture's address begins with it.
const BASE = (process.env.BASE_PATH || '/').replace(/\/$/, '');
const based = (node) => { if (node.type === 'image' && node.url.startsWith('/')) node.url = BASE + node.url; (node.children || []).forEach(based); };
// A line break counts as one, so two lines of a paragraph are never read as run together ("JUNE 13TH, 1929" over "0603 Hours").
const text = (node) => (node.type === 'break' ? '\n' : node.value ?? (node.children || []).map(text).join(''));
// Astro has turned straight quotes into curly ones by the time this runs, so a speaker is looked up with them straightened:
// the cast lists Eric D'Angelo and "Williams" as they were typed.
const straight = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
const SMALL = /^-# ?/;
const part = (name, children) => ({ type: 'emphasis', data: { hName: 'span', hProperties: { className: [name] } }, children });
const word = (value) => ({ type: 'text', value });
const linksIn = (node, found = []) => { if (node.type === 'link') found.push({ words: text(node), node }); else (node.children || []).forEach((c) => linksIn(c, found)); return found; };
// Speech typed as prose. A paragraph is one quotation when it opens and closes with quotation marks and has none between.
const MARKS = /["“”]/g;
const ends = (node, last) => { let n = node; while (n.children?.length) n = n.children[last ? n.children.length - 1 : 0]; return n.type === 'text' ? n : null; };
const quoted = (nodes) => { const t = nodes.map(text).join('').trim(); return t.length > 2 && /^["“]/.test(t) && /["”]$/.test(t) && t.match(MARKS).length === 2; };
const unquote = (p) => { const a = ends(p, false), z = ends(p, true); if (!a || !z) return; a.value = a.value.replace(/^\s*["“]/, ''); z.value = z.value.replace(/["”]\s*$/, ''); };
const STAND_IN = /^Side Character/;
// Narration is set in italics and speech upright, whichever way a writer typed them.
const bare = (c) => c.type === 'break' || (c.type === 'text' && !c.value.trim());
const slant = (nodes) => nodes.filter((c) => c.type === 'emphasis').reduce((n, c) => n + text(c).length, 0);
/** Narration: a paragraph typed mostly in italics has its italics taken off (the page sets them) and what was typed upright inside it kept upright. */
function tell(p) {
  const slanted = slant(p.children) * 2 >= text(p).trim().length;
  if (slanted) p.children = p.children.flatMap((c) => (c.type === 'emphasis' ? c.children : bare(c) ? [c] : [part('up', [c])]));
  p.data = { slanted, hProperties: { className: ['tell'] } };
}
/** Speech: a line typed all in italics is set upright like any other. Italics on part of a line stay. */
const upright = (nodes) => (nodes.some((c) => c.type === 'emphasis') && nodes.every((c) => c.type === 'emphasis' || bare(c)) ? nodes.flatMap((c) => (c.type === 'emphasis' ? c.children : [c])) : nodes);
const small = (p) => p.type === 'paragraph' && p.children[0]?.type === 'text' && SMALL.test(p.children[0].value);

/** A place as it is to be set, with the map links the writer gave its names put back on them. */
function placed(place, links) {
  let parts = [word(place)];
  for (const { words, node } of links) {
    parts = parts.flatMap((p) => {
      const at = p.type === 'text' && words ? p.value.toLowerCase().indexOf(words.toLowerCase()) : -1;
      if (at < 0) return [p];
      const link = { ...node, children: [word(p.value.slice(at, at + words.length))] };
      return [word(p.value.slice(0, at)), link, word(p.value.slice(at + words.length))].filter((n) => n.type !== 'text' || n.value);
    });
  }
  return parts;
}

export default function remarkScript() {
  return (tree, file) => {
    const cast = new Set(file.data?.astro?.frontmatter?.cast || []);
    const breaks = (node, at = '\n') => {
      if (!node.children) return;
      node.children = node.children.flatMap((c) => (c.type === 'text' && c.value.includes(at)
        ? c.value.split(at).flatMap((piece, i) => (i ? [{ type: 'break' }, word(piece)] : [word(piece)]))
        : [c]));
      node.children.forEach((c) => breaks(c, at));
    };
    breaks(tree);
    sheets(tree, (file.path || '').split('/').pop().replace(/\.md$/, ''));
    // Several quotations stacked in one paragraph, a line each, are several people speaking: each becomes its own line.
    tree.children = tree.children.flatMap((p) => {
      if (p.type !== 'paragraph' || !p.children.some((c) => c.type === 'break')) return [p];
      const rows = p.children.reduce((all, c) => (c.type === 'break' ? [...all, []] : (all.at(-1).push(c), all)), [[]]).filter((r) => r.length);
      if (rows.length > 1 && rows.every(quoted)) return rows.map((children) => ({ type: 'paragraph', children }));
      // Prose posted a paragraph to a line, with no empty line between: each line is its own paragraph where the lines are whole
      // sentences and one is long, or where two of them are long. Lines of verse, an address or a list are short, and stay as posted.
      const said = rows.map((r) => r.map(text).join('').trim());
      if (rows.length < 2 || said.some((t) => SMALL.test(t)) || !((said.every((t) => /[.!?…"”’)]$/.test(t)) && said.some((t) => t.length >= 60)) || said.filter((t) => t.length >= 80).length >= 2)) return [p];
      // A speaker's lines posted the same way are still theirs: each is given their name, which the page shows once.
      const who = said[0].match(/^([^:\n]{1,40}): /);
      const name = who && cast.has(straight(who[1])) ? who[0] : '';
      return rows.map((children, k) => {
        if (name && k && !/^[^:\n]{1,40}: /.test(said[k])) children = children[0].type === 'text' ? [word(name + children[0].value), ...children.slice(1)] : [word(name), ...children];
        return { type: 'paragraph', children };
      });
    });

    // The header an episode ends on, with nothing under it but small text, is its ending whatever it says.
    let closing = null;
    for (let i = tree.children.length - 1; i >= 0; i--) {
      const n = tree.children[i];
      if (n.type === 'heading') { closing = n; break; }
      if (!(small(n) || n.type === 'thematicBreak')) break;
    }

    let last = null, scenes = 0, before = null, closed = false, opened = false;
    /** Sets a header in its one form. `inner` is what it holds when the marks round it are not part of it. */
    const head = (p, read, inner = p.children) => {
      before = read.kind; last = null;
      if (read.kind === 'rule') { p.type = 'thematicBreak'; delete p.children; return; }
      if (read.kind !== 'scene') {
        if (read.kind === 'close') closed = true;
        // A sound, a line set large and an ending are set by the page: bold typed on them is taken off.
        const unbold = (nodes) => nodes.flatMap((c) => (c.type === 'strong' ? unbold(c.children) : c.children ? [{ ...c, children: unbold(c.children) }] : [c]));
        p.type = 'paragraph'; p.children = unbold(inner);
        p.data = { hProperties: { className: [read.kind] } };
        return;
      }
      closed = false;
      const links = linksIn(p);
      p.type = 'heading'; p.depth = 2;
      p.data = { hProperties: {
        className: read.place ? ['scene'] : ['scene', 'timed'], id: `scene-${++scenes}`,
        'data-where': [read.place, read.time].filter(Boolean).join(', '), ...(read.hour == null ? {} : { 'data-hour': read.hour }),
      } };
      p.data.scene = { place: read.place ? placed(read.place, links) : null, where: read.place || '', time: read.time || '', hour: read.hour };
      p.children = [read.time && part('time', [word(read.time)]), read.time && read.place && word(' '), read.place && part('place', placed(read.place, links))].filter(Boolean);
    };

    for (const p of tree.children) {
      if (p.type === 'heading') {
        opened = true;
        const slanted = p.children.some((c) => c.type === 'emphasis') && p.children.every((c) => c.type === 'emphasis' || !text(c).trim());
        head(p, readHead(text(p).trim(), { last: p === closing, slanted }));
        continue;
      }
      if (p.type === 'code') { const html = block(p.lang, p.value); if (html) { p.type = 'html'; p.value = html; delete p.lang; } }
      if (p.type !== 'paragraph') { last = null; before = null; continue; }
      const first = p.children[0];
      if (first.type === 'image' && p.children.length === 1) {
        const m = media[first.url];
        if (m) {
          const wide = m.w / m.h >= 1.2;
          first.data = { hProperties: { width: m.w, height: m.h, loading: 'lazy', srcset: [`${BASE}${first.url.replace(/\.webp$/, '-800.webp')} 800w`, m.w > 1600 && `${BASE}${first.url.replace(/\.webp$/, '-1600.webp')} 1600w`, `${BASE}${first.url} ${m.w}w`].filter(Boolean).join(', '), sizes: '(max-width: 700px) 100vw, 984px' } };
          p.data = { hProperties: { className: ['cut', wide ? 'wide' : 'tall'], 'data-color': m.color, style: `--ar: ${(m.w / m.h).toFixed(4)}` } };
        }
        last = null; before = null;
        continue;
      }
      // A paragraph set all in bold (or bold and italic together, or underlined) is not left bold: it is what it is.
      // Several bold lines in one paragraph ("JUNE 13TH, 1929" over "0603 Hours") are one bold paragraph.
      const whole = (c) => (c.type === 'strong' ? c : c.type === 'emphasis' && c.children.length === 1 && c.children[0].type === 'strong' ? c.children[0] : null);
      const loud = p.children.some(whole) && p.children.every((c) => whole(c) || bare(c));
      if (loud) {
        const inner = p.children.flatMap((c) => { const s = whole(c); return !s ? [c] : s.children.length === 1 && s.children[0].type === 'emphasis' ? s.children[0].children : s.children; });
        const t = text(p).trim(), flat = t.replace(/\s*\n\s*/g, ', ');
        // The line an episode opens on, set in bold and with no sentence in it, is where it is: a scene, as a header would be.
        const read = readLoose(flat) || (isSound(t) ? { kind: 'sound' } : null)
          || (!opened && t.length <= 80 && !/[.!?…]$/.test(t) && readHead(t).kind === 'scene' ? readHead(t) : null);
        opened = true;
        if (read) { head(p, read, inner); continue; }
        // A note out of character, in brackets, is small text.
        if (/^\[.*\]$/s.test(t)) { p.children = inner; p.data = { hProperties: { className: ['small'] } }; last = null; before = null; continue; }
        // A short line is one the writer set apart: it stands large and alone. A long passage is narration like the rest.
        if (t.length <= 90 && !t.includes('\n')) { head(p, { kind: 'said' }, inner); continue; }
        p.children = inner; tell(p); last = null; before = null;
        continue;
      }
      opened = true;
      if (small(p)) {
        first.value = first.value.replace(SMALL, '');
        const t = text(p).trim();
        let kind = 'small';
        if (before === 'quote' && /^[-–—]/.test(t)) { kind = 'credit'; first.value = first.value.replace(/^[-–—]\s*/, ''); }
        else if (closed) kind = 'after';
        else if (isSound(t)) kind = 'sfx';
        // A dice roll names its player and nation with a slash between ("Kirin / Nichirin rolls 18"): that is not verse.
        else if (t.includes(' / ') && !/\brolls \d/.test(t)) { kind = 'verse'; breaks(p, ' / '); }
        p.data = { hProperties: { className: [kind] } };
        last = null; before = null;
        continue;
      }
      before = null;
      const m = first.type === 'text' && first.value.match(/^([^:\n]{1,40}): /);
      if (!m || !(cast.has(m[1]) || cast.has(straight(m[1])))) {
        last = null;
        if (quoted(p.children)) { unquote(p); p.children = [part('say', upright(p.children))]; p.data = { hProperties: { className: ['line', 'anon'] } }; }
        // A paragraph that is only a document (typed as code) is not narration: it stands upright.
        else if (!p.children.every((c) => c.type === 'inlineCode' || bare(c))) tell(p);
        continue;
      }
      first.value = first.value.slice(m[0].length);
      // A name typed inside the line is the speaker: always under a stand-in, and elsewhere when it is not the speaker's own name again.
      // A name has no comma in it: "Well, to quote your Shogun: ..." is the speaker introducing a quotation.
      let who = m[1];
      const inner = first.value.match(/^(\p{Lu}[^:,\n\[\]]{0,30}): (?=["“])/u) || (STAND_IN.test(who) && first.value.match(/^(\p{Lu}[^:\n\[\]]{0,30}): /u));
      if (inner) { first.value = first.value.slice(inner[0].length); if (STAND_IN.test(who) || !who.includes(inner[1])) who = inner[1]; }
      if (quoted(p.children)) unquote(p);
      p.children = upright(p.children);
      // Small text inside speech is said under the breath.
      const hush = SMALL.test(first.value);
      if (hush) first.value = first.value.replace(SMALL, '');
      // What is said goes in its own span, so the reader can set quotation marks round it.
      p.children = [part('say', hush ? [part('low', p.children)] : p.children)];
      // A stand-in with no name inside the line is nobody in particular: the line stands without a name.
      const named = !STAND_IN.test(who);
      if (named) p.children.unshift({ type: 'strong', data: { hProperties: { className: ['who'] } }, children: [word(who)] });
      p.data = { hProperties: { className: ['line', ...(named ? [] : ['anon']), ...(named && who === last ? ['same'] : []), ...(hush ? ['hush'] : [])] } };
      last = named ? who : null;
    }
    // A writer who types narration plain and now and then a paragraph in italics has set that paragraph apart on purpose:
    // a letter, a thought, a voice on the wire. It stands upright and inset. In an episode typed in italics throughout, the italics mean nothing.
    const told = tree.children.filter((p) => p.data?.slanted != null), odd = told.filter((p) => p.data.slanted).length;
    // Where several people wrote an episode, one of them typing in italics is a habit and means nothing.
    if ((file.data?.astro?.frontmatter?.authors || []).length < 2 && told.length >= 8 && odd && odd / told.length <= 0.2) for (const p of told) if (p.data.slanted) p.data.hProperties.className = ['aside'];
    // One scene header posted as several, a line each ("WYNDHAM ABBEY", "DIRECTOR GENERAL'S OFFICE", "22nd May 1929"): where headers
    // stand one straight after another and each is a place alone or a time alone, they are one header. A header that has both
    // already is whole, and a second time begins another.
    const out = []; let n = 0;
    const half = (x) => !(x.where && x.time);
    for (const p of tree.children) {
      const s = p.data?.scene, prev = out.at(-1), q = prev?.data?.scene;
      // A header made of such lines can still take another place after its time ("MARCH, 1928", "GREAT WAR MEMORIAL", "OUTSKIRTS OF DUNMARIS").
      if (!(s && q && half(s) && (half(q) || q.made) && !(s.time && q.time))) { out.push(p); continue; }
      q.made = true;
      if (s.place) { q.place = q.place ? [...q.place, word(', '), ...s.place] : s.place; q.where = [q.where, s.where].filter(Boolean).join(', '); }
      if (s.time) { q.time = s.time; q.hour = s.hour; }
      prev.data.hProperties = { className: ['scene'], id: prev.data.hProperties.id, 'data-where': [q.where, q.time].filter(Boolean).join(', '), ...(q.hour == null ? {} : { 'data-hour': q.hour }) };
      prev.children = [q.time && part('time', [word(q.time)]), q.time && word(' '), part('place', q.place)].filter(Boolean);
    }
    tree.children = out;
    for (const p of out) if (p.data?.scene) { p.data.hProperties.id = `scene-${++n}`; delete p.data.scene; }
    if (BASE) based(tree);
  };
}
