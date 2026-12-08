// The page of the editor: a ProseMirror view over the blocks of an episode (schema.js), with the keys, the typing shortcuts,
// pasting, and the pieces that are more than words (a speaker's name, a scene's place and time, a picture, a sheet).
// make(mount, options) returns what the desk (desk.js) and a live session (live.js) drive it with.
import { EditorState, Plugin, TextSelection, NodeSelection } from 'prosemirror-state';
import { EditorView, Decoration, DecorationSet } from 'prosemirror-view';
import { Slice, Fragment } from 'prosemirror-model';
import { keymap } from 'prosemirror-keymap';
import { history, undo, redo, undoDepth, redoDepth } from 'prosemirror-history';
import { baseKeymap, toggleMark, chainCommands } from 'prosemirror-commands';
import { inputRules, InputRule, undoInputRule } from 'prosemirror-inputrules';
import { dropCursor } from 'prosemirror-dropcursor';
import { gapCursor } from 'prosemirror-gapcursor';
import { schema, toDoc, fromDoc, isWords, PAPERS, LABEL } from './schema.js';
import { read } from '../../lib/script.mjs';
import { readHead } from '../../lib/heads.mjs';
import { block as setBlock } from '../../lib/blocks.mjs';

const n = schema.nodes;
const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids.filter((k) => k != null)); return node; };

/** A name a line of speech could be under: up to five words, each beginning with a capital, a number or a mark. */
export const namelike = (name) => name.length <= 40 && name.split(/\s+/).length <= 5
  && /^[\p{Lu}\d"“(#?][^\s]*(?: (?:[\p{Lu}\d"“(#?][^\s]*|of|the|de|du|von|van|no|in|on|and))*$/u.test(name) && !/[.!?,;]$/.test(name);

/* ---------- text that arrives from elsewhere ---------- */
/**
 * Pasted words as blocks. They are read the way a posted episode is read (remark-script.mjs): "Name: line" is speech where
 * the name is known or reads as a name, a header is a scene, a sound or a line set large, and so on.
 */
export function textToBlocks(text, known = () => false, name = (x) => ({ name: x })) {
  let body = text.replace(/\r\n?/g, '\n').replace(/ /g, ' ').trim();
  // Words copied from a document come a paragraph to a line, with no empty line between.
  if (!/\n[ \t]*\n/.test(body)) body = body.replace(/\n/g, '\n\n');
  const seen = new Map();
  for (const m of body.matchAll(/^([^:\n]{1,40}): /gm)) seen.set(m[1], (seen.get(m[1]) || 0) + 1);
  const cast = [...seen].filter(([name, count]) => known(name) || (namelike(name) && (count >= 2 || name.split(' ').length <= 3))).map(([name]) => name);
  // A name pasted is the name typed: a bracket gives the line to its character (`name`).
  try { return read(`---\ncast: ${JSON.stringify(cast)}\n---\n\n${body}\n`, {}).blocks.map((b) => { if (b.type !== 'speech' || !b.speaker) return b; const who = name(b.speaker); return { ...b, speaker: who.name, ...(who.tag ? { tag: who.tag } : {}) }; }); } catch { return body.split(/\n{2,}/).map((t) => ({ type: 'narration', text: [{ t, m: [] }] })); }
}
/** A copied document (Google Docs, Word, a web page) as the plain text a writer would have typed, its italics and bold kept. */
export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), out = [];
  let line = '';
  const flush = (head = '') => { const t = line.replace(/[ \t]+/g, ' ').trim(); if (t) out.push(head + t); line = ''; };
  const esc = (s) => s.replace(/([\\*_`[\]<>~])/g, '\\$1');
  const wrap = (s, mark) => { const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/); return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : s; };
  const BLOCK = new Set(['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'TR', 'SECTION', 'ARTICLE', 'UL', 'OL', 'TABLE', 'PRE']);
  const walk = (node, bold, slant) => {
    if (node.nodeType === 3) { let t = esc(node.nodeValue.replace(/\s+/g, ' ')); if (t.trim()) { if (slant) t = wrap(t, '*'); if (bold) t = wrap(t, '**'); } line += t; return; }
    if (node.nodeType !== 1 || ['SCRIPT', 'STYLE', 'META', 'HEAD', 'TITLE'].includes(node.tagName)) return;
    const tag = node.tagName, w = node.style?.fontWeight || '', s = node.style?.fontStyle || '';
    if (tag === 'BR') { line += '\n'; return; }
    if (tag === 'HR') { flush(); out.push('---'); return; }
    const b = w ? /^(bold(er)?|[6-9]\d\d)$/.test(w) : (tag === 'B' || tag === 'STRONG') ? true : bold;
    const i = s ? s === 'italic' : (tag === 'I' || tag === 'EM') ? true : slant;
    const head = /^H[1-6]$/.test(tag);
    if (BLOCK.has(tag)) flush();
    node.childNodes.forEach((c) => walk(c, head ? false : b, head ? false : i));
    if (BLOCK.has(tag)) flush(head ? '# ' : '');
  };
  walk(doc.body, false, false);
  flush();
  return out.join('\n\n');
}

/* ---------- choosing who speaks ---------- */
let picker = null;
const shut = () => { picker?.remove(); picker = null; };
/**
 * The list under a speaker's name, for the mouse: type to narrow it, Enter or Tab takes the marked one. `done(who)` is told
 * the choice, { name, tag }, or null when it is put away without one.
 */
function pick(anchor, { value, people, done }) {
  shut();
  const field = el('input', { type: 'text', value, placeholder: 'Name', spellcheck: false, autocomplete: 'off' });
  field.setAttribute('aria-label', 'Character');
  const list = el('ul', { className: 'pick-list' });
  list.setAttribute('role', 'listbox');
  picker = el('div', { className: 'ed-pick' }, field, list);
  picker.dataset.lenisPrevent = '';
  document.body.append(picker);
  const r = anchor.getBoundingClientRect();
  picker.style.left = `${Math.max(12, Math.min(r.left, innerWidth - 292))}px`;
  picker.style.top = `${r.bottom + 6 + scrollY}px`;
  let at = 0, shown = [], closed = false;
  const draw = () => {
    shown = people(field.value.trim()).slice(0, 8);
    at = Math.min(at, Math.max(0, shown.length - 1));
    list.replaceChildren(...shown.map((p, i) => { const li = el('li', { className: i === at ? 'on' : '' }, p.face ? el('img', { src: p.face, alt: '', loading: 'lazy' }) : el('i'), el('span', { textContent: p.name }), el('small', { textContent: p.note || '' })); li.setAttribute('role', 'option'); li.onmousedown = (ev) => { ev.preventDefault(); finish(p); }; return li; }));
    list.hidden = !shown.length;
  };
  const typed = () => { const t = field.value.trim(); return shown[at] || (t ? { name: t, tag: '' } : null); };
  const finish = (who) => { if (closed) return; closed = true; shut(); done(who ? { name: who.name, tag: who.tag || '' } : null); };
  field.oninput = () => { at = 0; draw(); };
  field.onkeydown = (ev) => {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); at = Math.min(at + 1, shown.length - 1); draw(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); at = Math.max(at - 1, 0); draw(); }
    else if (ev.key === 'Enter' || ev.key === 'Tab' || ev.key === ':') { ev.preventDefault(); finish(typed() || { name: '', tag: '' }); }
    else if (ev.key === 'Escape' || (ev.key === 'Backspace' && !field.value)) { ev.preventDefault(); finish(null); }
  };
  field.onblur = () => setTimeout(() => { if (!closed && !picker?.contains(document.activeElement)) finish(field.value.trim() ? typed() : null); }, 0);
  draw();
  field.focus(); field.select();
}

/* ---------- the pieces that are more than words ---------- */
const setAttrs = (view, getPos, attrs) => { const pos = getPos(); if (pos == null) return; view.dispatch(view.state.tr.setNodeMarkup(pos, null, { ...view.state.doc.nodeAt(pos).attrs, ...attrs })); };
const caretAfter = (view, getPos) => {
  const pos = getPos() + view.state.doc.nodeAt(getPos()).nodeSize, next = view.state.doc.nodeAt(pos);
  let tr = view.state.tr;
  if (!next || !next.isTextblock) tr = tr.insert(pos, n.narration.create());
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
  view.focus();
};

function speechView(options) {
  return (node, view, getPos) => {
    const who = el('strong', { className: 'who', contentEditable: 'false', tabIndex: -1 });
    who.setAttribute('role', 'button');
    const say = el('span', { className: 'say' }), low = el('span', { className: 'low' });
    const dom = el('p', {}, who, say);
    const draw = (nd) => {
      dom.classList.add('line'); dom.classList.toggle('hush', !!nd.attrs.hush); dom.classList.toggle('anon', !nd.attrs.speaker);
      who.textContent = nd.attrs.speaker || 'Unnamed';
      if (nd.attrs.hush && low.parentNode !== say) say.append(low);
      if (!nd.attrs.hush && low.parentNode) low.remove();
    };
    draw(node);
    const open = (fresh = false) => {
      const now = view.state.doc.nodeAt(getPos());
      pick(who, {
        value: fresh ? '' : now.attrs.speaker,
        people: (q) => options.people(q, getPos()),
        done: (who) => {
          const pos = getPos(), cur = view.state.doc.nodeAt(pos);
          // Put away with nothing chosen and nothing said: the line is narration after all.
          if (who == null && fresh && !cur.textContent) { view.dispatch(view.state.tr.setBlockType(pos + 1, pos + 1, n.narration)); view.focus(); return; }
          if (who != null) setAttrs(view, getPos, { speaker: who.name, tag: who.tag });
          const p = getPos(), end = p + view.state.doc.nodeAt(p).nodeSize - 1;
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, fresh ? p + 1 : end)));
          view.focus();
        },
      });
    };
    who.onmousedown = (ev) => { ev.preventDefault(); open(); };
    dom.pick = open;
    return {
      dom, get contentDOM() { return low.parentNode ? low : say; },
      update(nd) { if (nd.type !== n.speech) return false; const moved = nd.attrs.hush !== !!low.parentNode; if (moved) return false; draw(nd); return true; },
      ignoreMutation: (m) => !say.contains(m.target) || m.target === say && m.type === 'attributes',
      stopEvent: (ev) => who.contains(ev.target),
    };
  };
}

function sceneView() {
  return (node, view, getPos) => {
    const time = el('input', { className: 'time', type: 'text', placeholder: 'Time', value: node.attrs.time, spellcheck: false });
    const place = el('input', { className: 'place', type: 'text', placeholder: 'Place', value: node.attrs.place });
    time.setAttribute('aria-label', 'Time'); place.setAttribute('aria-label', 'Place');
    const dom = el('h2', { className: 'scene scene-edit', contentEditable: 'false' }, time, place);
    // A time is kept in the reader's one form: the clock as 18:56, the date as 14 February 1930.
    const tidy = () => { const t = time.value.trim(); if (!t) return; const r = readHead(t); if (r.kind === 'scene' && r.time && !r.place && r.time !== t) { time.value = r.time; setAttrs(view, getPos, { time: r.time }); } };
    time.oninput = () => setAttrs(view, getPos, { time: time.value });
    place.oninput = () => setAttrs(view, getPos, { place: place.value });
    time.onblur = tidy;
    time.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); tidy(); place.focus(); } };
    place.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); caretAfter(view, getPos); } else if (ev.key === 'Backspace' && !place.value && !time.value) { ev.preventDefault(); const pos = getPos(); view.dispatch(view.state.tr.replaceWith(pos, pos + 1, n.narration.create())); view.focus(); } };
    return {
      dom,
      update(nd) { if (nd.type !== n.scene) return false; if (document.activeElement !== time && time.value !== nd.attrs.time) time.value = nd.attrs.time; if (document.activeElement !== place && place.value !== nd.attrs.place) place.value = nd.attrs.place; return true; },
      selectNode() { dom.classList.add('chosen'); }, deselectNode() { dom.classList.remove('chosen'); },
      stopEvent: (ev) => ev.target === time || ev.target === place, ignoreMutation: () => true,
    };
  };
}

function pictureView(options) {
  return (node, view, getPos) => {
    const img = el('img', { alt: node.attrs.alt || '', draggable: false });
    const swap = el('button', { type: 'button', textContent: 'Replace' }), drop = el('button', { type: 'button', textContent: 'Remove' });
    const dom = el('p', { className: 'cut wide', contentEditable: 'false' }, img, el('span', { className: 'cut-tools' }, swap, drop));
    const show = (src) => { img.src = options.show(src); };
    img.onload = () => { dom.style.setProperty('--ar', (img.naturalWidth / img.naturalHeight).toFixed(4)); dom.classList.toggle('tall', img.naturalWidth / img.naturalHeight < 1.2); dom.classList.toggle('wide', img.naturalWidth / img.naturalHeight >= 1.2); };
    show(node.attrs.src);
    swap.onclick = async () => { const src = await options.choosePicture(); if (src) setAttrs(view, getPos, { src }); };
    drop.onclick = () => { const pos = getPos(); view.dispatch(view.state.tr.delete(pos, pos + 1)); view.focus(); };
    return {
      dom,
      update(nd) { if (nd.type !== n.picture) return false; show(nd.attrs.src); return true; },
      selectNode() { dom.classList.add('chosen'); }, deselectNode() { dom.classList.remove('chosen'); },
      stopEvent: (ev) => swap.contains(ev.target) || drop.contains(ev.target), ignoreMutation: () => true,
    };
  };
}

function paperView() {
  return (node, view, getPos) => {
    const kind = el('select', { className: 'paper-kind' }, ...PAPERS.map(([k, label]) => el('option', { value: k, textContent: label })));
    kind.setAttribute('aria-label', 'Kind');
    const body = el('div', {}), dom = el('div', { className: 'paper-edit' }, el('div', { className: 'paper-head', contentEditable: 'false' }, kind), body);
    const draw = (nd) => { kind.value = nd.attrs.kind; body.className = `paper ${nd.attrs.kind}`; };
    draw(node);
    kind.onchange = () => setAttrs(view, getPos, { kind: kind.value });
    return { dom, contentDOM: body, update(nd) { if (nd.type !== n.paper) return false; draw(nd); return true; }, stopEvent: (ev) => !!ev.target.closest?.('.paper-head'), ignoreMutation: (m) => !body.contains(m.target) || (m.target === body && m.type === 'attributes') };
  };
}

/** A verse, with who it is by under it. */
function verseView() {
  return (node, view, getPos) => {
    const body = el('p', { className: 'verse' }), by = el('input', { type: 'text', className: 'verse-by', placeholder: 'Credit', value: node.attrs.credit, spellcheck: false });
    by.setAttribute('aria-label', 'Credit');
    const dom = el('div', { className: 'verse-edit' }, body, el('div', { className: 'credit', contentEditable: 'false' }, by));
    by.oninput = () => setAttrs(view, getPos, { credit: by.value });
    // Enter in the credit starts a new piece under the verse.
    by.onkeydown = (ev) => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const pos = getPos() + view.state.doc.nodeAt(getPos()).nodeSize, tr = view.state.tr.insert(pos, n.narration.create());
      view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
      view.focus();
    };
    return {
      dom, contentDOM: body,
      update(nd) { if (nd.type !== n.verse) return false; if (by.value !== nd.attrs.credit && document.activeElement !== by) by.value = nd.attrs.credit; return true; },
      stopEvent: (ev) => ev.target === by, ignoreMutation: (m) => !body.contains(m.target),
    };
  };
}

function sheetView() {
  return (node, view, getPos) => {
    const dom = el('div', { className: 'sheet sheet-edit', contentEditable: 'false' });
    let rows = [], venue = '';
    const push = () => setAttrs(view, getPos, { venue: venue.trim() ? [venue.trim()] : [], rows: rows.map((r) => (typeof r === 'string' ? r : [r[0], r[1], r[2].split(',').map((x) => x.trim()).filter(Boolean)])) });
    const field = (value, placeholder, set, cls = '') => { const f = el('input', { type: 'text', value, placeholder, className: cls }); f.setAttribute('aria-label', placeholder); f.oninput = () => { set(f.value); push(); }; return f; };
    const draw = () => {
      const list = el('ul', {});
      rows.forEach((r, i) => {
        const out = el('button', { type: 'button', className: 'row-out', textContent: 'Remove' });
        out.onclick = () => { rows.splice(i, 1); push(); draw(); };
        list.append(typeof r === 'string'
          ? el('li', { className: 'grp' }, field(r, 'Heading', (v) => { rows[i] = v; }, 'wide'), out)
          : el('li', {}, field(r[0], 'Occupation', (v) => { r[0] = v; }), field(r[1], 'Name', (v) => { r[1] = v; }, 'who'), field(r[2], 'Nation', (v) => { r[2] = v; }), out));
      });
      const person = el('button', { type: 'button', textContent: 'Add Person' }), head = el('button', { type: 'button', textContent: 'Add Heading' });
      person.onclick = () => { rows.push(['', '', '']); push(); draw(); list.lastElementChild?.querySelector('input')?.focus(); };
      head.onclick = () => { rows.push(''); push(); draw(); list.lastElementChild?.querySelector('input')?.focus(); };
      dom.replaceChildren(
        el('div', { className: 'sheet-part' }, el('p', { className: 'sheet-label', textContent: 'Venue' }), field(venue, 'Place', (v) => { venue = v; }, 'sheet-place')),
        el('div', { className: 'sheet-part' }, el('p', { className: 'sheet-label', textContent: 'Attendees' }), list, el('p', { className: 'sheet-add' }, person, head)));
    };
    const take = (nd) => { venue = (nd.attrs.venue || []).join(', '); rows = (nd.attrs.rows || []).map((r) => (typeof r === 'string' ? r : [r[0] || '', r[1] || '', [].concat(r[2] || []).join(', ')])); };
    take(node); draw();
    return {
      dom,
      update(nd) { if (nd.type !== n.attendees) return false; if (!dom.contains(document.activeElement)) { take(nd); draw(); } return true; },
      selectNode() { dom.classList.add('chosen'); }, deselectNode() { dom.classList.remove('chosen'); },
      stopEvent: (ev) => ev.target !== dom, ignoreMutation: () => true,
    };
  };
}
const fixedView = () => (node) => {
  const dom = el('div', { className: 'fixed', contentEditable: 'false' });
  dom.innerHTML = setBlock(node.attrs.kind, node.attrs.value) || '';
  return { dom, selectNode() { dom.classList.add('chosen'); }, deselectNode() { dom.classList.remove('chosen'); }, ignoreMutation: () => true };
};

/* ---------- keys ---------- */
const textblock = (state) => { const p = state.selection.$from.parent; return p.isTextblock ? p : null; };
export function enter(options) {
  return (state, dispatch, view) => {
    const sel = state.selection;
    if (sel instanceof NodeSelection && sel.node.isBlock) {
      const tr = state.tr.insert(sel.to, n.narration.create());
      dispatch(tr.setSelection(TextSelection.create(tr.doc, sel.to + 1)).scrollIntoView());
      return true;
    }
    const node = textblock(state);
    if (!node) return false;
    const { $from, $to } = sel, type = node.type;
    // A letter or a telegram keeps its lines: Enter is a new line in it.
    if (type.spec.code) { dispatch(state.tr.insertText('\n').scrollIntoView()); return true; }
    const empty = !node.textContent.trim() && node.childCount === 0;
    // Enter on an empty piece that is not narration makes it narration: the way out of a run of speech.
    if (empty && type !== n.narration) { dispatch(state.tr.setBlockType($from.pos, $from.pos, n.narration)); return true; }
    const atEnd = $to.parentOffset === node.content.size;
    // Enter in a verse starts a new piece under it (Kirin, 7 December 2026); Shift+Enter is a new line of the verse.
    if (type === n.verse && atEnd && sel.empty) {
      const after = $from.after(), tr = state.tr.insert(after, n.narration.create());
      dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
      return true;
    }
    // Anywhere else Enter splits the piece. Every new line is plain (Kirin, 8 December 2026): what follows a line of speech
    // is narration, and a name typed at its head makes it speech. A line split in its middle stays that speaker's.
    const tr = state.tr.deleteSelection(), at = tr.mapping.map($from.pos);
    const next = type === n.speech && !atEnd ? { type: n.speech, attrs: node.attrs } : { type: n.narration };
    dispatch(tr.split(at, 1, [next]).scrollIntoView());
    return true;
  };
}
/**
 * Backspace at the head of a piece that is not narration makes it narration, before it joins the piece above. A line of
 * speech comes back as it was typed, "Makinami: " and its words, with the name selected: typing over it gives the line to
 * someone else, and Backspace again leaves the words as narration.
 */
export const unkind = (options) => (state, dispatch) => {
  const { $from, empty } = state.selection, node = textblock(state);
  if (!empty || !node || $from.parentOffset !== 0 || node.type === n.narration) return false;
  if (node.type.spec.code && node.textContent) return false;
  let tr = state.tr.setBlockType($from.pos, $from.pos, n.narration);
  if (node.type === n.speech && node.attrs.speaker && node.content.size) {
    const head = `${options.tag?.(node.attrs.speaker, node.attrs.tag) ?? node.attrs.speaker}: `;
    tr = tr.insertText(head, $from.pos);
    tr = tr.setSelection(TextSelection.create(tr.doc, $from.pos, $from.pos + head.length));
  }
  dispatch(tr);
  return true;
};
const softBreak = (state, dispatch) => {
  const node = textblock(state);
  if (!node) return false;
  dispatch(node.type.spec.code ? state.tr.insertText('\n') : state.tr.replaceSelectionWith(n.hard_break.create()).scrollIntoView());
  return true;
};

/* ---------- typing shortcuts ---------- */
export function shortcuts(options) {
  const lone = (state, start) => { const $s = state.doc.resolve(start); return $s.parent.type === n.narration && start === $s.start() ? $s : null; };
  return inputRules({ rules: [
    // "Name: " at the head of a paragraph is that person speaking. The name is the bracket of one of the cast ("makinami: "),
    // their whole name, or a name that is nobody's.
    new InputRule(/^([^:\n]{1,40}): $/, (state, match, start, end) => {
      const $s = lone(state, start), who = $s && (options.resolve ? options.resolve(match[1].trim(), start) : namelike(match[1].trim()) ? { name: match[1].trim() } : null);
      if (!who) return null;
      options.onSpeaker?.(who);
      return state.tr.delete(start, end).setBlockType(start, start, n.speech, { speaker: who.name, tag: who.tag || '' });
    }),
    // ": " is whoever spoke last, ":: " the one before them: two people talking are ": " and ":: " by turns.
    new InputRule(/^(::?) $/, (state, match, start, end) => {
      const who = lone(state, start) && options.spoken?.(start)?.[match[1].length - 1];
      return who ? state.tr.delete(start, end).setBlockType(start, start, n.speech, { speaker: who.name, tag: who.tag || '' }) : null;
    }),
    // "# " opens a scene; "---" is a scene break.
    new InputRule(/^# $/, (state, match, start, end) => {
      const $s = lone(state, start);
      if (!$s || $s.parent.content.size !== end - start) return null;
      const at = $s.before(), tr = state.tr.replaceWith(at, $s.after(), [n.scene.create(), n.narration.create()]);
      setTimeout(() => options.view()?.nodeDOM(at)?.querySelector('.time')?.focus(), 0);
      return tr.setSelection(TextSelection.create(tr.doc, at + 2));
    }),
    new InputRule(/^---$/, (state, match, start, end) => {
      const $s = lone(state, start);
      if (!$s || $s.parent.content.size !== end - start) return null;
      const at = $s.before(), tr = state.tr.replaceWith(at, $s.after(), [n.rule.create(), n.narration.create()]);
      return tr.setSelection(TextSelection.create(tr.doc, at + 2));
    }),
  ] });
}

/* ---------- what the page shows that is not in it ---------- */
const hints = (options) => new Plugin({ props: { decorations(state) {
  const out = [];
  let last = null;
  state.doc.forEach((node, pos) => {
    // A speaker's name on every line of a run is dimmed after the first: the reader shows it once.
    if (node.type === n.speech) {
      const as = `${node.attrs.speaker} ~${node.attrs.tag}`, face = node.attrs.speaker && options.face?.(node.attrs.speaker, node.attrs.tag);
      if (node.attrs.speaker && as === last) out.push(Decoration.node(pos, pos + node.nodeSize, { class: 'again' }));
      // The face they speak under, beside the name as the reader shows it (text.css).
      if (face) out.push(Decoration.node(pos, pos + node.nodeSize, { 'data-faced': '', style: `--face: url("${face}")` }));
      last = as;
    } else last = null;
    if (node.isTextblock && node.content.size === 0 && !node.type.spec.code) out.push(Decoration.node(pos, pos + node.nodeSize, { class: 'blank', 'data-blank': LABEL[node.type.name] }));
  });
  // Who a name being typed is, shown after its colon before the space takes it.
  const name = typing(state, options);
  if (name) out.push(Decoration.widget(state.selection.from, () => el('span', { className: 'ghost', textContent: name }), { side: 1, key: `ghost:${name}`, ignoreSelection: true }));
  return DecorationSet.create(state.doc, out);
} } });
/** The name a line will be under once the space is typed, where it is not the name as typed: null otherwise. */
export function typing(state, options) {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type !== n.narration) return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, null, '\ufffc');
  if (/^::?$/.test(before)) return options.spoken?.($from.start())?.[before.length - 1]?.name || null;
  const m = before.match(/^([^:\n\ufffc]{1,40}):$/), who = m && options.resolve?.(m[1].trim(), $from.start());
  if (who?.hint) return who.hint;
  if (!who || !who.who || who.name === m[1].trim()) return null;
  return who.name;
}

/**
 * The page. options:
 *   blocks          what to open with
 *   onChange(api)   after anything changes: the text, or where the caret is
 *   people(q, pos)  those to offer a line of speech at pos, best first: [{ name, tag, note, face }]
 *   known(name)     is this a name the site has seen speak
 *   resolve(typed, pos)  who a name typed at the head of a line at pos is: { name, tag?, who? } or null (cast.js)
 *   exact(name)     who a pasted name is: { name, tag? }
 *   spoken(pos)     who has spoken above pos, latest first: [{ name, tag }]
 *   tag(name, tag)  what to type to give a line to the one who says this
 *   face(name, tag) the address of the picture that one speaks under, or ''
 *   onSpeaker(who)  a line was given to someone by typing
 *   pasted()        words were pasted in
 *   show(src)       the address to show a picture by
 *   choosePicture() -> a picture's src once the writer has chosen a file, or null
 */
export function make(mount, options) {
  let view = null;
  const plugins = [
    shortcuts({ ...options, view: () => view }),
    keymap({
      Enter: enter(options), 'Shift-Enter': softBreak, 'Mod-Enter': softBreak,
      Backspace: chainCommands(undoInputRule, unkind(options)),
      'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo,
      'Mod-b': toggleMark(schema.marks.b), 'Mod-i': toggleMark(schema.marks.em),
    }),
    keymap(baseKeymap), history(), dropCursor({ color: '#7fa8ff', width: 2 }), gapCursor(), hints(options),
  ];
  const state = (blocks) => EditorState.create({ doc: toDoc(blocks || []), plugins });
  const insertBlocks = (blocks) => {
    const doc = toDoc(blocks), first = doc.firstChild, last = doc.lastChild, { $from } = view.state.selection;
    // Words pasted into a paragraph join it; whole pieces pasted on an empty line take its place.
    const open = first.isTextblock && last.isTextblock && !first.type.spec.code && !last.type.spec.code && $from.parent.isTextblock && $from.parent.content.size > 0 && doc.childCount === 1 ? 1 : 0;
    view.dispatch(view.state.tr.replaceSelection(new Slice(doc.content, open, open)).scrollIntoView());
  };
  view = new EditorView(mount, {
    state: state(options.blocks),
    nodeViews: { speech: speechView(options), scene: sceneView(), picture: pictureView(options), paper: paperView(), verse: verseView(), attendees: sheetView(), fixed: fixedView() },
    attributes: { class: 'pm', spellcheck: 'true' },
    dispatchTransaction(tr) { view.updateState(view.state.apply(tr)); options.onChange?.(api, tr.docChanged); },
    handlePaste(v, ev) {
      const data = ev.clipboardData;
      if (!data) return false;
      const file = [...data.files].find((f) => f.type.startsWith('image/'));
      if (file && options.addPicture) { options.addPicture(file).then((src) => src && api.insert('picture', { src })); return true; }
      const html = data.getData('text/html'), text = data.getData('text/plain');
      if (html && html.includes('data-pm-slice')) return false;   // copied from this page: as it is
      if (textblock(v.state)?.type.spec.code) { if (text) v.dispatch(v.state.tr.insertText(text)); return true; }
      const words = html && /<(p|br|div|span|b|i|em|strong|h[1-6])\b/i.test(html) && !/^\s*<meta[^>]*>\s*[^<]+$/.test(html) ? htmlToText(html) : text;
      if (!words?.trim()) return false;
      insertBlocks(textToBlocks(words, options.known, options.exact));
      options.pasted?.();
      return true;
    },
    handleDrop(v, ev) {
      const file = [...(ev.dataTransfer?.files || [])].find((f) => f.type.startsWith('image/'));
      if (!file || !options.addPicture) return false;
      ev.preventDefault();
      const at = v.posAtCoords({ left: ev.clientX, top: ev.clientY });
      options.addPicture(file).then((src) => { if (!src) return; const $p = v.state.doc.resolve(at ? at.pos : v.state.selection.to), pos = $p.depth ? $p.after(1) : $p.pos; v.dispatch(v.state.tr.insert(pos, n.picture.create({ src }))); });
      return true;
    },
  });
  const api = {
    view,
    blocks: () => fromDoc(view.state.doc),
    load(blocks) { view.updateState(state(blocks)); options.onChange?.(api, false); },
    focus: () => view.focus(),
    undo: () => undo(view.state, view.dispatch), redo: () => redo(view.state, view.dispatch),
    canUndo: () => undoDepth(view.state) > 0, canRedo: () => redoDepth(view.state) > 0,
    mark(name) { toggleMark(schema.marks[name])(view.state, view.dispatch); view.focus(); },
    marked(name) { const { from, $from, to, empty } = view.state.selection, type = schema.marks[name]; return empty ? !!type.isInSet(view.state.storedMarks || $from.marks()) : view.state.doc.rangeHasMark(from, to, type); },
    /** The kind of piece the caret is in. */
    kind() { const sel = view.state.selection; return sel instanceof NodeSelection ? sel.node.type.name : sel.$from.parent.type.name; },
    /** The piece the caret is in: where it starts, what it is, and its place on the screen. */
    here() {
      const sel = view.state.selection, $f = sel.$from, own = sel instanceof NodeSelection;
      if (!own && !$f.depth) return null;
      const pos = own ? sel.from : $f.before(1), node = view.state.doc.nodeAt(pos), dom = view.nodeDOM(pos);
      return node && dom?.getBoundingClientRect ? { pos, type: node.type.name, words: isWords(node.type), rect: dom.getBoundingClientRect() } : null;
    },
    /** The scenes, in order, each with where it starts. */
    scenes() { const out = []; view.state.doc.forEach((node, pos) => { if (node.type === n.scene) out.push({ pos, place: node.attrs.place, time: node.attrs.time }); }); return out; },
    /** Goes to a piece: it is brought to the top of the screen and the caret is put after it. */
    goto(pos) {
      view.nodeDOM(pos)?.scrollIntoView({ block: 'start' });
      try { const node = view.state.doc.nodeAt(pos); view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos + node.nodeSize), 1))); view.focus(); } catch { /* the caret stays where it was */ }
    },
    /** Where what is selected stands on the screen, or null when nothing is. */
    selected() {
      const sel = view.state.selection;
      if (sel.empty || sel instanceof NodeSelection || !view.hasFocus()) return null;
      const a = view.coordsAtPos(sel.from), b = view.coordsAtPos(sel.to);
      return { top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom), left: Math.min(a.left, b.left), right: Math.max(a.right, b.right) };
    },
    /** Whether the piece the caret is in is subtext: prose set small, or a line said quietly. */
    subtext() { const node = textblock(view.state); return !!node && (node.type === n.small || (node.type === n.speech && node.attrs.hush)); },
    /** Turns subtext on or off for the pieces the selection touches. */
    setSubtext() {
      const { $from, $to } = view.state.selection, tr = view.state.tr, on = !api.subtext();
      view.state.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
        if (node.type === n.speech) tr.setNodeMarkup(pos, null, { ...node.attrs, hush: on });
        else if (node.type === n.narration && on) tr.setNodeMarkup(pos, n.small, null);
        else if (node.type === n.small && !on) tr.setNodeMarkup(pos, n.narration, null);
      });
      view.dispatch(tr); view.focus();
    },
    /** Makes the pieces the selection touches this kind of words. */
    setKind(type) {
      const { $from, $to } = view.state.selection, tr = view.state.tr;
      view.state.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
        if (!node.isTextblock) return;
        if (node.type.spec.code) tr.setNodeMarkup(pos, n[type], null);   // a letter's words become words of this kind
        else tr.setNodeMarkup(pos, n[type], type === 'speech' ? { speaker: node.attrs.speaker || '', tag: node.attrs.tag || '', hush: false } : null);
      });
      view.dispatch(tr);
      view.focus();
      if (type === 'speech') { const at = view.state.selection.$from.before(1), node = view.state.doc.nodeAt(at); if (node?.type === n.speech && !node.attrs.speaker) setTimeout(() => view.nodeDOM(at)?.pick?.(true), 0); }
    },
    /** Puts a piece in after the one the caret is in; on an empty line it takes the line's place. */
    insert(type, attrs = {}) {
      const sel = view.state.selection, $from = sel.$from, here = textblock(view.state);
      const empty = here && here.content.size === 0 && !here.type.spec.code;
      const node = type === 'paper' ? n.paper.create(attrs) : n[type].create(attrs);
      const at = sel instanceof NodeSelection ? sel.to : empty ? $from.before(1) : $from.depth ? $from.after(1) : $from.pos;
      let tr = empty ? view.state.tr.replaceWith(at, $from.after(1), node) : view.state.tr.insert(at, node);
      const end = at + node.nodeSize;
      if (!node.isTextblock && !tr.doc.nodeAt(end)?.isTextblock) tr = tr.insert(end, n.narration.create());
      tr = tr.setSelection(TextSelection.create(tr.doc, node.isTextblock ? at + 1 : end + 1)).scrollIntoView();
      view.dispatch(tr);
      if (type === 'scene') setTimeout(() => view.nodeDOM(at)?.querySelector('.time')?.focus(), 0);
      else if (type === 'attendees') setTimeout(() => view.nodeDOM(at)?.querySelector('input')?.focus(), 0);
      else view.focus();
    },
    /** Gives every line of speech that `match(attrs)` takes a new name and bracket: one of the cast was renamed. */
    relabel(match, attrs) {
      const tr = view.state.tr;
      view.state.doc.forEach((node, pos) => { if (node.type === n.speech && match(node.attrs)) tr.setNodeMarkup(pos, null, { ...node.attrs, ...attrs }); });
      if (tr.docChanged) view.dispatch(tr);
    },
    /** Draws what stands beside the words again: the cast changed. */
    refresh() { view.dispatch(view.state.tr.setMeta('cast', true)); },
    insertBlocks,
    destroy: () => { shut(); view.destroy(); },
  };
  return api;
}
