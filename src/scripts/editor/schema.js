// The editor's page as ProseMirror keeps it: one node for each kind of block (src/lib/script.mjs), set in the reader's own
// classes (src/styles/text.css) so what is written looks as it will be read. toDoc and fromDoc turn blocks into a page and back.
import { Schema } from 'prosemirror-model';

// The kinds that are words alone, the class the reader sets each in, and what the menus call it.
export const WORDS = [
  ['narration', 'tell', 'Prose'], ['speech', 'line', 'Dialogue'], ['thought', 'thought', 'Thought'], ['large', 'said', 'One-Liner'],
  ['sound', 'sound', 'Onomatopoeia'], ['sfx', 'sfx', 'Onomatopoeia'],
  ['verse', 'verse', 'Verse'], ['small', 'small', 'Prose'],
];
/** The kinds the menu offers. Onomatopoeia is loud or quiet (sound, sfx) and prose can be subtext (small): those are set beside the menu. */
export const MENU = ['narration', 'speech', 'thought', 'large', 'verse', 'sound'];
export const PAPERS = [['wire', 'Telegram'], ['hand', 'Handwriting'], ['document', 'Document'], ['label', 'Signage'], ['radio', 'Transmission']];
export const LABEL = Object.fromEntries([...WORDS.map(([t, , l]) => [t, l]), ...PAPERS, ['scene', 'Scene Heading'], ['rule', 'Divider'], ['picture', 'Image'], ['attendees', 'Attendees'], ['fixed', 'Roll'], ['raw', 'List']]);

const words = (cls) => ({ content: 'inline*', group: 'block', marks: '_', parseDOM: [{ tag: `p.${cls}` }], toDOM: () => ['p', { class: cls }, 0] });
const nodes = {
  doc: { content: 'block+' },
  narration: { ...words('tell'), parseDOM: [{ tag: 'p.tell' }, { tag: 'p', priority: 10 }] },
  speech: {
    content: 'inline*', group: 'block', marks: '_', attrs: { speaker: { default: '' }, hush: { default: false }, tag: { default: '' } },   // tag: the bracket of the one of the cast who says it
    parseDOM: [{ tag: 'p.line', contentElement: '.say', getAttrs: (dom) => ({ speaker: dom.dataset.speaker || '', tag: dom.dataset.tag || '', hush: dom.classList.contains('hush') }) }],
    toDOM: (n) => ['p', { class: `line${n.attrs.hush ? ' hush' : ''}`, 'data-speaker': n.attrs.speaker, 'data-tag': n.attrs.tag }, ['span', { class: 'say' }, 0]],
  },
  ...Object.fromEntries(WORDS.slice(2).map(([type, cls]) => [type, words(cls)])),
  // A poem, a lyric or a line quoted at the head, and who it is by.
  verse: { ...words('verse'), attrs: { credit: { default: '' } }, parseDOM: [{ tag: 'p.verse', getAttrs: (dom) => ({ credit: dom.dataset.credit || '' }) }], toDOM: (n) => ['p', { class: 'verse', 'data-credit': n.attrs.credit }, 0] },
  scene: {
    group: 'block', atom: true, selectable: true, attrs: { place: { default: '' }, time: { default: '' }, links: { default: null } },
    parseDOM: [{ tag: 'h2.scene', getAttrs: (dom) => ({ place: dom.dataset.place || '', time: dom.dataset.time || '' }) }],
    toDOM: (n) => ['h2', { class: 'scene', 'data-place': n.attrs.place, 'data-time': n.attrs.time }],
  },
  rule: { group: 'block', atom: true, selectable: true, parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
  picture: {
    group: 'block', atom: true, selectable: true, draggable: true, attrs: { src: { default: '' }, alt: { default: '' } },
    parseDOM: [{ tag: 'p.cut', getAttrs: (dom) => ({ src: dom.dataset.src || '', alt: dom.querySelector('img')?.alt || '' }) }],
    toDOM: (n) => ['p', { class: 'cut', 'data-src': n.attrs.src }, ['img', { src: n.attrs.src, alt: n.attrs.alt }]],
  },
  paper: {
    content: 'text*', marks: '', group: 'block', code: true, defining: true, attrs: { kind: { default: 'hand' }, font: { default: '' } },
    parseDOM: [{ tag: 'div.paper', preserveWhitespace: 'full', getAttrs: (dom) => ({ kind: PAPERS.map(([k]) => k).find((k) => dom.classList.contains(k)) || 'hand', font: dom.dataset.font || '' }) }],
    toDOM: (n) => ['div', { class: `paper ${n.attrs.kind}`, ...(n.attrs.font ? { 'data-font': n.attrs.font } : {}) }, 0],
  },
  attendees: {
    group: 'block', atom: true, selectable: true, attrs: { venue: { default: [] }, rows: { default: [] } },
    parseDOM: [{ tag: 'div.sheet-edit', getAttrs: (dom) => { try { return JSON.parse(dom.dataset.sheet); } catch { return {}; } } }],
    toDOM: (n) => ['div', { class: 'sheet-edit', 'data-sheet': JSON.stringify(n.attrs) }],
  },
  // A roll or a list of forces, as the importer wrote it: shown, moved and removed, not rewritten.
  fixed: {
    group: 'block', atom: true, selectable: true, attrs: { kind: { default: 'roll' }, value: { default: '' } },
    parseDOM: [{ tag: 'div.fixed', getAttrs: (dom) => ({ kind: dom.dataset.kind, value: dom.dataset.value }) }],
    toDOM: (n) => ['div', { class: 'fixed', 'data-kind': n.attrs.kind, 'data-value': n.attrs.value }],
  },
  raw: { content: 'text*', marks: '', group: 'block', code: true, parseDOM: [{ tag: 'pre.raw', preserveWhitespace: 'full' }], toDOM: () => ['pre', { class: 'raw' }, 0] },
  text: { group: 'inline' },
  hard_break: { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
};
const marks = {
  em: { parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }], toDOM: () => ['em', 0] },
  b: { parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: (dom) => dom.style.fontWeight !== 'normal' && null }, { style: 'font-weight', getAttrs: (v) => /^(bold(er)?|[6-9]\d{2,})$/.test(v) && null }], toDOM: () => ['strong', 0] },
};
export const schema = new Schema({ nodes, marks });
export const isWords = (type) => WORDS.some(([t]) => t === type.name);

const MARK = ['b', 'em'];
/** A block's words as the page's nodes: a line break in them is a break on the page. */
function inline(text = []) {
  const out = [];
  for (const piece of text) {
    const set = MARK.filter((m) => (piece.m || []).includes(m)).map((m) => schema.marks[m].create());
    piece.t.split('\n').forEach((part, i) => { if (i) out.push(schema.nodes.hard_break.create(null, null, set)); if (part) out.push(schema.text(part, set)); });
  }
  return out;
}
const plain = (value) => (value ? [schema.text(value)] : []);

/** Blocks as a page. */
export function toDoc(blocks) {
  const n = schema.nodes, out = [];
  for (const b of blocks) {
    if (b.type === 'speech') out.push(n.speech.create({ speaker: b.speaker || '', tag: b.tag || '', hush: !!b.hush }, inline(b.text)));
    else if (b.type === 'scene') out.push(n.scene.create({ place: b.place || '', time: b.time || '', links: b.links || null }));
    else if (b.type === 'break') out.push(n.rule.create());
    else if (b.type === 'picture') out.push(n.picture.create({ src: b.src, alt: b.alt || '' }));
    else if (b.type === 'paper') out.push(n.paper.create({ kind: b.kind, font: b.font || '' }, plain(b.value)));
    else if (b.type === 'attendees') out.push(n.attendees.create({ venue: b.venue || [], rows: b.rows || [] }));
    else if (b.type === 'roll' || b.type === 'forces') out.push(n.fixed.create({ kind: b.type, value: b.value }));
    else if (b.type === 'raw') out.push(n.raw.create(null, plain(b.value)));
    else if (b.type === 'verse') out.push(n.verse.create({ credit: b.credit || '' }, inline(b.text)));
    else if (n[b.type]) out.push(n[b.type].create(null, inline(b.text)));
  }
  if (!out.length) out.push(n.narration.create());
  return n.doc.create(null, out);
}
/** A node's words as a block's pieces. */
export function pieces(node) {
  const out = [];
  node.forEach((c) => {
    if (c.type.name === 'hard_break') out.push({ t: '\n', m: c.marks.map((m) => m.type.name).sort() });
    else if (c.isText) out.push({ t: c.text, m: c.marks.map((m) => m.type.name).sort() });
  });
  // Pieces side by side under the same marks are one.
  return out.reduce((all, p) => { const last = all.at(-1); if (last && last.m.join() === p.m.join()) last.t += p.t; else all.push(p); return all; }, []);
}
/** A page as blocks. An empty paragraph is no block. */
export function fromDoc(doc) {
  const out = [];
  doc.forEach((node) => {
    const t = node.type.name, a = node.attrs;
    if (t === 'speech') { if (node.textContent.trim()) out.push({ type: 'speech', speaker: a.speaker.trim(), hush: a.hush, ...(a.tag ? { tag: a.tag } : {}), text: pieces(node) }); }
    else if (t === 'scene') { if (a.place.trim() || a.time.trim()) out.push({ type: 'scene', place: a.place.trim(), time: a.time.trim(), ...(a.links ? { links: a.links } : {}) }); }
    else if (t === 'rule') out.push({ type: 'break' });
    else if (t === 'picture') { if (a.src) out.push({ type: 'picture', src: a.src, alt: a.alt }); }
    else if (t === 'paper') { if (node.textContent.trim()) out.push({ type: 'paper', kind: a.kind, ...(a.font ? { font: a.font } : {}), value: node.textContent }); }
    else if (t === 'attendees') out.push({ type: 'attendees', venue: a.venue, rows: a.rows });
    else if (t === 'fixed') out.push({ type: a.kind, value: a.value });
    else if (t === 'raw') { if (node.textContent.trim()) out.push({ type: 'raw', value: node.textContent }); }
    else if (node.textContent.trim()) out.push({ type: t, text: pieces(node), ...(t === 'verse' && a.credit.trim() ? { credit: a.credit.trim() } : {}) });
  });
  return out;
}
