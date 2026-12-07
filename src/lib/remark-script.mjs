/**
 * Episodes are written as a script: narration paragraphs, `Name: line` for speech, headers
 * for scenes. This marks each kind so the reader can set it:
 * - speech gets its speaker set apart, and a speaker's run of lines names them once;
 * - a header is a scene (a place or a time), a close ("To be continued") or a beat ("CRACK!");
 *   a scene written "Place | time" is split, so the place can be set large and the time small;
 * - a still standing alone carries its size and colour, and a wide one is a cut;
 * - a single line break inside a paragraph stays a line break, the way it was posted.
 */
import fs from 'node:fs';

const media = JSON.parse(fs.readFileSync(new URL('../data/media.json', import.meta.url), 'utf8'));
// Where the site is served from (astro.config.mjs): every picture's address begins with it.
const BASE = (process.env.BASE_PATH || '/').replace(/\/$/, '');
const based = (node) => { if (node.type === 'image' && node.url.startsWith('/')) node.url = BASE + node.url; (node.children || []).forEach(based); };
const text = (node) => (node.value ?? (node.children || []).map(text).join(''));
const SCENE = /\d{4}|\d{1,2}[:.]\d{2}|\||~\s*\d|\b(morning|evening|night|noon|dawn|dusk|a\.?m\.?|p\.?m\.?)\b/i;
// Astro has turned straight quotes into curly ones by the time this runs, so a speaker is looked up with them straightened:
// the cast lists Eric D'Angelo and "Williams" as they were typed.
const straight = (s) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
const CLOSE = /^\W*(to be continued|the end|end|fin|end of .*|finis)\W*$/i;

export default function remarkScript() {
  return (tree, file) => {
    const cast = new Set(file.data?.astro?.frontmatter?.cast || []);
    const breaks = (node) => {
      if (!node.children) return;
      node.children = node.children.flatMap((c) => (c.type === 'text' && c.value.includes('\n')
        ? c.value.split('\n').flatMap((part, i) => (i ? [{ type: 'break' }, { type: 'text', value: part }] : [{ type: 'text', value: part }]))
        : [c]));
      node.children.forEach(breaks);
    };
    breaks(tree);
    let last = null, scenes = 0;
    for (const p of tree.children) {
      if (p.type === 'heading') {
        const t = text(p).trim();
        const kind = CLOSE.test(t) ? 'close' : SCENE.test(t) ? 'scene' : 'beat';
        p.data = { hProperties: { className: [kind], ...(kind === 'scene' ? { id: `scene-${++scenes}` } : {}) } };
        // The episode's own title is the page's one first-level heading.
        p.depth = Math.max(2, p.depth);
        const cut = kind === 'scene' ? t.lastIndexOf('|') : -1;
        if (cut > 0 && t.slice(cut + 1).trim()) {
          const part = (name, value) => ({ type: 'emphasis', data: { hName: 'span', hProperties: { className: [name] } }, children: [{ type: 'text', value: value.trim().replace(/\s*\|\s*/g, ', ') }] });
          p.children = [part('place', t.slice(0, cut)), { type: 'text', value: ' ' }, part('time', t.slice(cut + 1))];
          p.data.hProperties.className.push('split');
        }
        last = null;
        continue;
      }
      const first = p.type === 'paragraph' && p.children[0];
      if (first && first.type === 'image' && p.children.length === 1) {
        const m = media[first.url];
        if (m) {
          const wide = m.w / m.h >= 1.2;
          first.data = { hProperties: { width: m.w, height: m.h, loading: 'lazy', srcset: `${BASE}${first.url.replace(/\.webp$/, '-800.webp')} 800w, ${BASE}${first.url} ${m.w}w`, sizes: wide ? '100vw' : '(max-width: 700px) 100vw, 660px' } };
          p.data = { hProperties: { className: ['cut', wide ? 'wide' : 'tall'], 'data-color': m.color, style: `--ar: ${(m.w / m.h).toFixed(4)}` } };
        }
        last = null;
        continue;
      }
      const m = first && first.type === 'text' && first.value.match(/^([^:\n]{1,40}): /);
      if (!m || !(cast.has(m[1]) || cast.has(straight(m[1])))) { last = null; continue; }
      first.value = first.value.slice(m[0].length);
      p.children.unshift({ type: 'strong', data: { hProperties: { className: ['who'] } }, children: [{ type: 'text', value: m[1] }] });
      p.data = { hProperties: { className: m[1] === last ? ['line', 'same'] : ['line'] } };
      last = m[1];
    }
    if (BASE) based(tree);
  };
}
