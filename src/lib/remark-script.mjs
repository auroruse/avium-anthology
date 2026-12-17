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
 *
 * All of that is reading: it is for episodes as they were posted. An episode the editor has saved says what each piece is
 * (`format: 2` in its front matter), and is read by the letter, with no guessing (`strict` below; the forms are in script.mjs).
 *
 * Nothing here reads a file: the picture sizes (src/data/media.json), the attendee lists (src/data/attendees.json) and where the
 * site is served from are handed in (astro.config.mjs), so the editor runs the same code in the browser.
 */
import { readHead, readLoose, isSound, spot } from './heads.mjs';
import { block, sheets, KINDS } from './blocks.mjs';
import { face, needs } from './hands.mjs';
import { quoteMarks, SINGLE } from './quotes.mjs';
import { thumb } from './thumb.mjs';
import { lineKey } from './lines.mjs';

// A line break counts as one, so two lines of a paragraph are never read as run together ("JUNE 13TH, 1929" over "0603 Hours").
const text = (node) => (node.type === 'break' ? '\n' : node.value ?? (node.children || []).map(text).join(''));
// Astro has turned straight quotes into curly ones by the time this runs, so a speaker is looked up with them straightened:
// the cast lists Eric D'Angelo and "Williams" as they were typed.
const straight = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
const SMALL = /^-# ?/;
const part = (name, children) => ({ type: 'emphasis', data: { hName: 'span', hProperties: { className: [name] } }, children });
const word = (value) => ({ type: 'text', value });
// The typeface sheets the page has to load for its written and sent things (hands.mjs, needs), handed on as `typefaces`.
// Both readings of an episode (format 2, saved by the editor, and the older one) hand them on.
function typefaces(tree, file) {
  const sheet = new Set();
  for (const p of tree.children) { const src = p.data?.src; if (src && KINDS.includes(src.lang)) needs(src.lang, face(src.meta?.trim())?.id, src.value).forEach((id) => sheet.add(id)); }
  if (file.data?.astro?.frontmatter) file.data.astro.frontmatter.typefaces = [...sheet];
}

const linksIn = (node, found = []) => { if (node.type === 'link') found.push({ words: text(node), node }); else (node.children || []).forEach((c) => linksIn(c, found)); return found; };
// Speech typed as prose. A paragraph is one quotation when it opens and closes with quotation marks and has none between.
const MARKS = /["“”]/g;
const ends = (node, last) => { let n = node; while (n.children?.length) n = n.children[last ? n.children.length - 1 : 0]; return n.type === 'text' ? n : null; };
const quoted = (nodes) => { const t = nodes.map(text).join('').trim(); return t.length > 2 && /^["“]/.test(t) && /["”]$/.test(t) && t.match(MARKS).length === 2; };
const textNodes = (n, out = []) => { if (n.type === 'text') out.push(n); else (n.children || []).forEach((c) => textNodes(c, out)); return out; };
/** A line of speech's quotation marks as the page will have them (quotes.mjs): the writer's own round the line taken off, a quotation in it made single. */
const nested = (p) => {
  const nodes = textNodes(p), whole = nodes.map((x) => x.value).join(''), { drop, single } = quoteMarks(whole);
  if (!drop.length && !single.length) return;
  const swap = new Map([...drop.map((i) => [i, '']), ...single.map(([i, which]) => [i, SINGLE[which]])]);
  let at = 0;
  for (const x of nodes) { const len = x.value.length; x.value = x.value.split('').map((c, k) => (swap.has(at + k) ? swap.get(at + k) : c)).join(''); at += len; }
};
const STAND_IN = /^Side Character/;
// Narration is set in italics and speech upright, whichever way a writer typed them.
const bare = (c) => c.type === 'break' || (c.type === 'text' && !c.value.trim());
const slant = (nodes) => nodes.filter((c) => c.type === 'emphasis').reduce((n, c) => n + text(c).length, 0);
const marks = (c) => c.type === 'text' && !/[\p{L}\p{N}]/u.test(c.value);
/**
 * Narration: a paragraph typed mostly in italics has its italics taken off (the page sets them). What was typed upright
 * inside it is plain too: a stressed word there was typed bold, and keeps that. A paragraph that opens upright and goes on
 * in italics ("She wrote: ...") is narration bringing in words, and its italics stay as stress.
 */
function tell(p) {
  const first = p.children.find((c) => !bare(c));
  const slanted = slant(p.children) * 2 >= text(p).trim().length && !(first && first.type !== 'emphasis' && !marks(first));
  if (slanted) p.children = p.children.flatMap((c) => (c.type === 'emphasis' ? c.children : [c]));
  p.data = { slanted, hProperties: { className: ['tell'] } };
}
/** Speech: a line typed all in italics is set upright like any other. Italics on part of a line stay. */
const upright = (nodes) => (nodes.some((c) => c.type === 'emphasis') && nodes.every((c) => c.type === 'emphasis' || bare(c)) ? nodes.flatMap((c) => (c.type === 'emphasis' ? c.children : [c])) : nodes);
const small = (p) => p.type === 'paragraph' && p.children[0]?.type === 'text' && SMALL.test(p.children[0].value);
/** A still standing alone carries its size and colour. */
function still(p, media, BASE) {
  const first = p.children[0], m = media[first.url];
  if (!m) return;
  const wide = m.w / m.h >= 1.2;
  first.data = { hProperties: { width: m.w, height: m.h, loading: 'lazy', srcset: [`${BASE}${first.url.replace(/\.webp$/, '-800.webp')} 800w`, m.w > 1600 && `${BASE}${first.url.replace(/\.webp$/, '-1600.webp')} 1600w`, `${BASE}${first.url} ${m.w}w`].filter(Boolean).join(', '), sizes: '(max-width: 700px) 100vw, 984px' } };
  p.data = { hProperties: { className: ['cut', wide ? 'wide' : 'tall'], 'data-color': m.color, style: `--ar: ${(m.w / m.h).toFixed(4)}` } };
}
/** A fenced block is set as its kind; what it was is kept beside it for the editor. */
function fenced(p) {
  const html = block(p.lang, p.value, p.meta);
  if (html) { p.data = { src: { lang: p.lang, value: p.value, meta: p.meta } }; p.type = 'html'; p.value = html; delete p.lang; }
}
/** A scene header in its one form: the time small above, the place under it. */
function scene(p, { place, time, hour }, links, n) {
  p.type = 'heading'; p.depth = 2;
  p.data = { hProperties: {
    className: place ? ['scene'] : ['scene', 'timed'], id: `scene-${n}`,
    'data-where': [place, time].filter(Boolean).join(', '), ...(hour == null ? {} : { 'data-hour': hour }),
  } };
  p.data.scene = { place: place ? placed(place, links) : null, where: place || '', time: time || '', hour };
  p.children = [time && part('time', [word(time)]), time && place && word(' '), place && part('place', placed(place, links))].filter(Boolean);
}

// The pieces an editor-written episode names at the head of a paragraph, "[sound] CRACK!", and the class each is set in.
/** What told a forum reader that a thread stopped there or went on in another. */
const LEAVING = /^\W*(?:to be continued|continued in\b|the end\b|end\b|fin\b|finis\b|insequenti tempore continuandum)|\bwill return\b|^\?+$/i;
const ENDS = /^\W*(?:to be continued|the end|fin|finis|end(?: of [\w' ]{1,30}| part \w+)?)\W*$/i;
export const NAMED = { tell: 'tell', says: 'line', aside: 'thought', thought: 'thought', sound: 'sound', sfx: 'sfx', large: 'said', epigraph: 'verse', credit: 'credit', end: 'close', after: 'after', small: 'small', verse: 'verse' };
const NAME = new RegExp(`^\\[(${Object.keys(NAMED).join('|')})\\](?: |$)`);
/**
 * An episode the editor saved, read by the letter (the forms are written by script.mjs):
 *   # Place | Time            a scene; either side of the bar may be empty
 *   Name: line                speech, where the name is in the episode's cast; "Name: -# line" is said under the breath;
 *                             "Name ~bracket: line" where two of the episode's cast (`roster`) share the name
 *   [says] line               speech with no name
 *   [sound] [sfx] [large] [epigraph] [credit] [end] [after] [small] [verse] [aside]   each what it says
 *   [tell] ...                narration that would otherwise read as one of the above
 *   ```wire and the other kinds, ```roll, ```forces, ```attendees; a picture alone; --- for a break
 * Anything else is narration. **This** is stress, wherever it stands; inside upright words (a line, a thought, a document) *this* is italic.
 */
function strict(tree, cast, media, BASE, faced) {
  const up = (node) => { if (!node.children) return; node.children = node.children.flatMap((c) => (c.type === 'delete' ? c.children : c.type === 'html' && node.type !== 'root' ? word(c.value) : c)); node.children.forEach(up); };
  up(tree);
  let last = null, n = 0;
  for (const p of tree.children) {
    if (p.type === 'heading') {
      const t = text(p).trim(), at = t.lastIndexOf('|');
      const place = (at < 0 ? t : t.slice(0, at)).trim(), time = at < 0 ? '' : t.slice(at + 1).trim();
      scene(p, { place, time, hour: time ? readHead(time).hour ?? null : null }, linksIn(p), ++n);
      delete p.data.scene; last = null;
      continue;
    }
    // HTML typed into an episode is words, never markup.
    if (p.type === 'html') { p.type = 'paragraph'; p.children = [word(p.value)]; delete p.value; }
    if (p.type === 'code') fenced(p);
    if (p.type !== 'paragraph') { last = null; continue; }
    const first = p.children[0];
    if (!first) continue;
    if (first.type === 'image' && p.children.length === 1) { still(p, media, BASE); last = null; continue; }
    const named = first.type === 'text' && first.value.match(NAME);
    if (named) {
      first.value = first.value.slice(named[0].length);
      if (named[1] === 'says') { p.children = [part('say', p.children)]; p.data = { hProperties: { className: ['line', 'anon'] } }; }
      else p.data = { hProperties: { className: [NAMED[named[1]]] } };
      last = null;
      continue;
    }
    const m = first.type === 'text' && first.value.match(/^([^:\n~]{1,40})(?: ~([^:\n~]{1,40}))?: /);
    if (!m || !(cast.has(m[1]) || cast.has(straight(m[1])))) { p.data = { hProperties: { className: ['tell'] } }; last = null; continue; }
    first.value = first.value.slice(m[0].length);
    const hush = SMALL.test(first.value);
    if (hush) first.value = first.value.replace(SMALL, '');
    // Who says it, and which of the cast: a name two of them share is told apart by the bracket after it.
    const tag = m[2] || '', as = `${m[1]} ~${tag}`;
    p.children = [{ type: 'strong', data: { hProperties: { className: ['who'] } }, children: [word(m[1])] }, part('say', hush ? [part('low', p.children)] : p.children)];
    p.data = { ...(tag ? { tag } : {}), hProperties: { className: ['line', ...(as === last ? ['same'] : []), ...(hush ? ['hush'] : [])], ...faced(m[1], tag) } };
    last = as;
  }
}

/** A place as it is to be set, with the map links the writer gave its names put back on them. */
function placed(place, links) {
  let parts = [word(place)];
  for (const { words, node } of links) {
    parts = parts.flatMap((p) => {
      const at = p.type === 'text' ? spot(p.value, words) : -1;
      if (at < 0) return [p];
      const link = { ...node, children: [word(p.value.slice(at, at + words.length))] };
      return [word(p.value.slice(0, at)), link, word(p.value.slice(at + words.length))].filter((n) => n.type !== 'text' || n.value);
    });
  }
  return parts;
}

/** A paragraph's words as the record of kinds keeps them (src/data/kinds.json): quotation marks straight, spaces single, small letters. */
export const keyOf = (s) => s.replace(/[“”«»]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/[–—]|--+/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
const flat = (nodes) => nodes.flatMap((c) => (c.type === 'emphasis' || c.type === 'strong' ? flat(c.children) : [c]));

/** Where the words are already italic (narration, a one-liner, verse, a quiet sound), italics typed inside them are stress, and stress is bold. */
const SLANTED = new Set(['tell', 'small', 'said', 'verse', 'sfx']);
function stressed(tree) {
  const turn = (n) => { if (!n.children) return; for (const c of n.children) { if (c.type === 'emphasis' && !c.data) c.type = 'strong'; turn(c); } };
  for (const p of tree.children) if (SLANTED.has(p.data?.hProperties?.className?.[0])) turn(p);
}
export default function remarkScript({ media = {}, attendees = {}, kinds = {}, faces = {}, posted = null, base = '', live = '' } = {}) {
  // Where the site is served from: every picture's address begins with it.
  const BASE = base.replace(/\/$/, '');
  const based = (node) => { if (node.type === 'image' && node.url.startsWith('/')) node.url = BASE + node.url; (node.children || []).forEach(based); };
  return (tree, file) => {
    const sizes = typeof media === 'function' ? media() : media;
    const front = file.data?.astro?.frontmatter || {}, cast = new Set(front.cast || []);
    // The face a line is spoken under (Kirin, 8 December 2026): the one its cast entry names (`roster`, set in the editor);
    // where the episode names none, the picture the character's lines in it were posted under (`posted`), and failing that
    // the character's own first picture. It is handed to the page as the line's `--face`.
    const known = typeof faces === 'function' ? faces() : faces, roster = Array.isArray(front.roster) ? front.roster : [];
    const past = typeof posted === 'function' ? posted() : posted, then = (front.discord && past?.of?.[front.discord]) || null;
    const pinned = (who) => (then && who ? then[who] || then[past.who?.[who]] : null);
    const drawn = (face) => (face && /^\/[\w./-]+$/.test(face) ? `--face: url("${BASE}${thumb(face)}")` : '');
    // A character who changed picture part way through is recorded as the picture most lines had and the lines that had
    // another, by their first words (lines.mjs). Those are looked up once the whole text is read (`turn` below).
    const turning = [];
    const faced = (name, tag = '') => {
      const plain = straight(name), mine = roster.filter((e) => e.name === name || e.name === plain);
      const entry = (tag && mine.find((e) => e.bracket === tag)) || mine[0];
      const pin = entry ? null : pinned(front.as?.[name] || front.as?.[plain] || name) || pinned(plain);
      const face = entry ? entry.face : (pin && (pin.most || pin)) || known[front.as?.[name] || front.as?.[plain] || name] || known[plain];
      // In a live session a face may be one of the session's own pictures ("live:name"), kept where `live` says.
      if (live && /^live:[a-z0-9][a-z0-9-]{0,40}$/.test(face || '')) return { style: `--face: url("${live}${face.slice(5)}")`, dataFaced: '' };
      const style = drawn(face);
      return style ? { style, dataFaced: '', ...(pin?.lines ? { dataTurn: String(turning.push(pin) - 1) } : {}) } : {};
    };
    const turn = () => {
      if (!turning.length) return;
      const met = {};
      const words = (n) => (n.data?.hProperties?.className?.includes('who') ? '' : n.value ?? (n.children || []).map(words).join(''));
      const walk = (n) => {
        const h = n.data?.hProperties;
        if (h?.dataTurn != null) {
          const pin = turning[h.dataTurn], key = lineKey(words(n)), at = `${h.dataTurn} ${key}`, other = pin.lines[key];
          const style = drawn(Array.isArray(other) ? other[Math.min((met[at] = (met[at] ?? -1) + 1), other.length - 1)] : other);
          if (style) h.style = style;
          delete h.dataTurn;
        }
        (n.children || []).forEach(walk);
      };
      walk(tree);
    };
    const breaks = (node, at = '\n') => {
      if (!node.children) return;
      node.children = node.children.flatMap((c) => (c.type === 'text' && c.value.includes(at)
        ? c.value.split(at).flatMap((piece, i) => (i ? [{ type: 'break' }, word(piece)] : [word(piece)]))
        : [c]));
      node.children.forEach((c) => breaks(c, at));
    };
    breaks(tree);
    if (front.format === 2) { strict(tree, cast, sizes, BASE, faced); turn(); tree.children = tree.children.filter((p) => !['close', 'after'].includes(p.data?.hProperties?.className?.[0])); stressed(tree); if (BASE) based(tree); typefaces(tree, file); return; }
    sheets(tree, (file.path || '').split('/').pop().replace(/\.md$/, ''), attendees);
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
      if (read.kind === 'close') {
        // "To be continued", "Fin" and the like told a forum reader where a thread stopped. The page does that itself, so they are
        // left out (Kirin, 7 December 2026). A card an episode ends on that says something else is a line set large.
        if (LEAVING.test(text(p).trim())) { closed = true; p.data = { gone: true }; return; }
        read = { kind: 'said' };
      }
      if (read.kind !== 'scene') {
        // A sound, a line set large and an ending are set by the page: bold typed on them is taken off.
        const unbold = (nodes) => nodes.flatMap((c) => (c.type === 'strong' ? unbold(c.children) : c.children ? [{ ...c, children: unbold(c.children) }] : [c]));
        p.type = 'paragraph'; p.children = unbold(inner);
        // An epigraph is verse: a poem, a lyric and a line quoted at the head are one kind, with one look.
        p.data = { hProperties: { className: [read.kind === 'quote' ? 'verse' : read.kind] } };
        return;
      }
      closed = false;
      scene(p, read, linksIn(p), ++scenes);
    };

    for (const p of tree.children) {
      if (p.type === 'heading') {
        opened = true;
        const slanted = p.children.some((c) => c.type === 'emphasis') && p.children.every((c) => c.type === 'emphasis' || !text(c).trim());
        head(p, readHead(text(p).trim(), { last: p === closing, slanted }));
        continue;
      }
      if (p.type === 'code') fenced(p);
      if (p.type !== 'paragraph') { last = null; before = null; continue; }
      // The same typed as a plain line or in brackets ("[END PART II]", "[THE END]") is left out too.
      if (ENDS.test(text(p).trim())) { p.data = { gone: true }; closed = true; last = null; before = null; continue; }
      const first = p.children[0];
      if (first.type === 'image' && p.children.length === 1) { still(p, sizes, BASE); last = null; before = null; continue; }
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
        else if (closed) { p.data = { gone: true }; last = null; before = null; continue; }
        else if (isSound(t)) kind = 'sfx';
        // A dice roll names its player and nation with a slash between ("Kirin / Nichirin rolls 18"): that is not verse.
        else if (t.includes(' / ') && !/\brolls \d/.test(t)) { kind = 'verse'; breaks(p, ' / '); }
        p.data = { hProperties: { className: [kind] } };
        last = null; before = null;
        continue;
      }
      before = null;
      const m = first.type === 'text' && first.value.match(/^([^:\n]{1,40}): +/);
      if (!m || !(cast.has(m[1]) || cast.has(straight(m[1])))) {
        last = null;
        if (quoted(p.children)) { nested(p); p.children = [part('say', upright(p.children))]; p.data = { hProperties: { className: ['line', 'anon'] } }; }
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
      nested(p);
      p.children = upright(p.children);
      // Small text inside speech is said under the breath.
      const hush = SMALL.test(first.value);
      if (hush) first.value = first.value.replace(SMALL, '');
      // What is said goes in its own span, so the reader can set quotation marks round it.
      p.children = [part('say', hush ? [part('low', p.children)] : p.children)];
      // A stand-in with no name inside the line is nobody in particular: the line stands without a name.
      const named = !STAND_IN.test(who);
      if (named) p.children.unshift({ type: 'strong', data: { hProperties: { className: ['who'] } }, children: [word(who)] });
      p.data = { hProperties: { className: ['line', ...(named ? [] : ['anon']), ...(named && who === last ? ['same'] : []), ...(hush ? ['hush'] : [])], ...(named ? faced(who) : {}) } };
      last = named ? who : null;
    }
    // What a paragraph set apart is was settled by reading it (src/data/kinds.json, by episode; Kirin, 7 December 2026: a letter is
    // handwriting, a poem or a lyric is verse, a thought is narration standing upright). A paragraph typed in italics that is not
    // in the record is narration like the rest.
    const mine = kinds[(file.path || '').split('/').slice(-2).join('/').replace(/\.md$/, '')] || [];
    if (mine.length) {
      const kept = [];
      for (const p of tree.children) {
        const k = p.type === 'paragraph' ? keyOf(text(p)) : '', hit = k && mine.find(([at]) => k === at || (at.length >= 60 && k.startsWith(at)));
        const prev = kept.at(-1);
        if (!hit) { kept.push(p); continue; }
        const kind = hit[1];
        if (kind === 'thought') { p.children = flat(p.children); p.data = { hProperties: { className: ['thought'] } }; }
        else if (kind === 'verse') {
          p.children = flat(p.children); breaks(p, ' / '); breaks(p);
          if (prev?.data?.made === 'verse') { prev.children.push({ type: 'break' }, ...p.children); continue; }
          p.data = { made: 'verse', hProperties: { className: ['verse'] } };
        } else if (KINDS.includes(kind)) {
          // A thing written is set as typed, as every such block is: its quotation marks stay straight.
          const value = text(p).trim().replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
          if (prev?.data?.made === kind) { prev.data.value += '\n\n' + value; continue; }
          p.data = { made: kind, value };
        } else { p.children = flat(p.children); p.data = { hProperties: { className: [kind] } }; }
        kept.push(p);
      }
      for (const p of kept) if (KINDS.includes(p.data?.made)) { const { made, value } = p.data; delete p.children; p.type = 'code'; p.lang = made; p.value = value; delete p.data; fenced(p); }
      tree.children = kept;
    }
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
    tree.children = out.filter((p) => !p.data?.gone);
    while (tree.children.at(-1)?.type === 'thematicBreak') tree.children.pop();
    for (const p of tree.children) if (p.data?.scene) { p.data.hProperties.id = `scene-${++n}`; delete p.data.scene; }
    stressed(tree);
    turn();
    if (BASE) based(tree);
    typefaces(tree, file);
  };
}
