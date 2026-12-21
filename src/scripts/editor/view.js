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
import { schema, toDoc, fromDoc, isWords, PAPERS, LABEL } from './schema.js';
import { read } from '../../lib/script.mjs';
import { readHead, spot } from '../../lib/heads.mjs';
import { block as setBlock } from '../../lib/blocks.mjs';
import { facesFor, face, faceStyle } from '../../lib/hands.mjs';
import { quoteMarks } from '../../lib/quotes.mjs';
import { thumb } from '../../lib/thumb.mjs';
import { drag } from './sortable.js';
import { readTime, writeTime, mapped, mapLink, keepLinks, addLink, addPlace, placeChoice, tidy, offer, clock, TIME } from './scene.js';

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

/**
 * A scene heading: its time, as fields or, switched to Custom, as words typed as they are (scene.js), and its place, which is
 * words as typed with a list beside them to link a city or a nation (Kirin, 11 December 2026). Time is Hour, Day, Month, Year; any
 * may be left empty. Each is kept as the one line the reader shows, written as it is typed. A name is linked to the map only by that
 * list, and the links stand under the place as tags, each of which takes its link off (scene.js).
 */
function sceneView() {
  return (node, view, getPos) => {
    const field = (cls, ph) => { const f = el('input', { className: `f ${cls}`, type: 'text', placeholder: ph, spellcheck: false, autocomplete: 'off' }); f.setAttribute('aria-label', ph); return f; };
    const fit = (f) => { f.size = Math.max(1, (f.value || f.placeholder).length); };
    const row = (key, keys, labels, read, write, extra) => {
      const fields = Object.fromEntries(keys.map((k, i) => [k, field(k, labels[i])]));
      const custom = field('custom', key === 'time' ? 'Time' : 'Place');
      const box = el('span', { className: `part ${key}` });
      const toggle = el('button', { type: 'button', className: 'mode', tabIndex: -1 });
      // Custom and whatever goes with it stand at the line's right end, where the words typed before them do not move them.
      const tail = el('span', { className: 'tail' }, toggle, extra);
      // Each field stands in a slot with what comes before it. Away from the heading only the filled ones show, so it reads as
      // the reader will set it; in it, every field shows, empty ones by their names.
      const seps = Object.fromEntries(keys.map((k) => [k, el('span', { className: 'sep' })]));
      const slots = Object.fromEntries(keys.map((k) => [k, el('span', { className: 'slot' }, seps[k], fields[k])]));
      const kids = keys.map((k) => slots[k]);
      const mark = () => {
        const editing = box.contains(document.activeElement) && !tail.contains(document.activeElement), none = keys.every((k) => !fields[k].value.trim());
        let prev = null;
        for (const k of keys) {
          const on = editing || none || !!fields[k].value.trim();
          slots[k].hidden = !on;
          seps[k].textContent = !prev ? '' : prev === 'hour' ? ', ' : ' ';
          if (on) prev = k;
        }
      };
      box.addEventListener('focusin', mark);
      box.addEventListener('focusout', () => setTimeout(mark));
      let mode = 'fields';
      const set = (value) => setAttrs(view, getPos, { time: value });
      // how: 'auto' picks fields where the line reads as them; 'keep' stays as it is unless it cannot; 'force' stays as it is.
      const show = (value, how = 'auto') => {
        const f = read(value);
        if (how === 'auto' || (how === 'keep' && mode === 'fields' && !f)) mode = f ? 'fields' : 'custom';
        if (mode === 'fields' && f) for (const k of keys) fields[k].value = f[k];
        if (mode === 'fields' && !f) for (const k of keys) fields[k].value = '';
        custom.value = value;
        box.replaceChildren(...(mode === 'fields' ? kids : [custom]), tail);
        toggle.textContent = mode === 'fields' ? 'Custom' : 'Fields';
        toggle.title = mode === 'fields' ? 'Custom Words' : 'Fields';
        [...keys.map((k) => fields[k]), custom].forEach(fit);
        box.classList.toggle('custom', mode === 'custom');
        mark();
      };
      const now = () => write(Object.fromEntries(keys.map((k) => [k, fields[k].value])));
      for (const k of keys) {
        fields[k].oninput = () => { fit(fields[k]); fields[k].classList.remove('bad'); set(now()); };
        fields[k].onblur = () => {
          const t = tidy[k] ? tidy[k](fields[k].value) : fields[k].value.trim();
          if (t == null) { fields[k].classList.add('bad'); return; }
          if (t !== fields[k].value) { fields[k].value = t; fit(fields[k]); set(now()); }
        };
      }
      custom.oninput = () => { fit(custom); set(custom.value); };
      // Words typed in Custom that turn out to be a time or a place go into the fields.
      custom.onblur = () => {
        let v = custom.value.trim();
        if (key === 'time') { const r = readHead(v); if (r.kind === 'scene' && r.time && !r.place) v = r.time; }
        if (v !== custom.value) set(v);
        if (v && read(v)) show(v);
      };
      toggle.onclick = () => { mode = mode === 'fields' ? 'custom' : 'fields'; show(node.attrs[key], 'force'); (mode === 'fields' ? fields[keys[0]] : custom).focus(); };
      if (fields.hour) clock(fields.hour, (v) => { fields.hour.value = v; fit(fields.hour); fields.hour.classList.remove('bad'); set(now()); mark(); });
      offer(fields.month, 'month', () => '', (w) => { fields.month.value = w; fit(fields.month); fields.month.classList.remove('bad'); set(now()); });
      const order = () => (mode === 'fields' ? keys.map((k) => fields[k]) : [custom]);
      return { box, show, order, get mode() { return mode; }, set node(nd) { node = nd; } };
    };
    // The place has no fields: one line of words. The list to pick a city or a nation from stands on the time's line, by Custom.
    const placeRow = () => {
      const input = el('textarea', { className: 'f custom', rows: 1, placeholder: 'Place', spellcheck: false, autocomplete: 'off', ariaLabel: 'Place' }), mirror = el('span', { className: 'place-mirror', ariaHidden: 'true' }), field2 = el('span', { className: 'place-field' }, mirror, input), box = el('span', { className: 'part place custom' }, field2);
      const pick = placeChoice((kind, name) => { const v = addPlace(input.value, kind, name); input.value = v; paint(); setAttrs(view, getPos, { place: v, links: addLink(keepLinks(v, node.attrs.links), mapLink(kind, name)) }); input.focus(); });
      // What is linked to the map is underlined in the line itself: a copy of the line sits behind the input, its words invisible and
      // the linked ones underlined. A link goes when its words are taken out of the place (keepLinks).
      let held = null;
      const ranges = () => {
        const spans = [];
        for (const l of (held || []).filter(mapped)) { const at = spot(input.value, l.words); if (at >= 0) spans.push([at, at + l.words.length]); }
        return spans.sort((x, y) => x[0] - y[0]);
      };
      const paint = (links) => {
        if (links !== undefined) held = links;
        const text = input.value, spans = ranges();
        const parts = []; let from = 0;
        for (const [x, y] of spans) { if (x < from) continue; if (x > from) parts.push(text.slice(from, x)); parts.push(el('u', { textContent: text.slice(x, y) })); from = y; }
        if (from < text.length) parts.push(text.slice(from));
        mirror.replaceChildren(...parts);
      };
      const show = (value) => { input.value = value; paint(); };
      // Linked words go as a whole: Backspace into one (or Delete up to one) selects it, and the next press takes it out.
      input.addEventListener('keydown', (ev) => {
        if ((ev.key !== 'Backspace' && ev.key !== 'Delete') || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
        const a = input.selectionStart, b = input.selectionEnd;
        if (a !== b) return;
        const hit = ranges().find(([x, y]) => (ev.key === 'Backspace' ? a > x && a <= y : a >= x && a < y));
        if (hit) { ev.preventDefault(); ev.stopPropagation(); input.setSelectionRange(hit[0], hit[1]); }
      });
      input.oninput = () => { if (/\n/.test(input.value)) input.value = input.value.replace(/\s*\n\s*/g, ' '); const links = keepLinks(input.value, node.attrs.links); paint(links); setAttrs(view, getPos, { place: input.value, links }); };
      return { box, pick, show, paint, order: () => [input], get mode() { return 'custom'; }, set node(nd) { node = nd; } };
    };
    const place = placeRow();
    const time = row('time', TIME, ['Hour', 'Day', 'Month', 'Year'], readTime, writeTime, place.pick);
    time.show(node.attrs.time); place.show(node.attrs.place); place.paint(node.attrs.links);
    const dom = el('h2', { className: 'scene scene-edit', contentEditable: 'false' }, time.box, place.box);
    // Enter goes on to the next field, and from the last out of the heading; Backspace in an empty heading makes it prose.
    dom.addEventListener('keydown', (ev) => {
      const all = [...time.order(), ...place.order()], i = all.indexOf(ev.target);
      if (i < 0) return;
      if (ev.key === 'Enter') { ev.preventDefault(); ev.target.blur(); if (i < all.length - 1) all[i + 1].focus(); else caretAfter(view, getPos); }
      else if (ev.key === 'Backspace' && !ev.target.value && i > 0 && ev.target.selectionStart === 0) { ev.preventDefault(); all[i - 1].focus(); }
      else if (ev.key === 'Backspace' && i === 0 && !node.attrs.time && !node.attrs.place) { ev.preventDefault(); const pos = getPos(); view.dispatch(view.state.tr.replaceWith(pos, pos + 1, n.narration.create())); view.focus(); }
    });
    return {
      dom,
      update(nd) {
        if (nd.type !== n.scene) return false;
        node = nd; time.node = nd; place.node = nd; place.paint(nd.attrs.links);
        // Changed from outside (undo, a paste): shown again, unless it is being typed in.
        if (!time.box.contains(document.activeElement)) time.show(nd.attrs.time, 'keep');
        if (!place.box.contains(document.activeElement)) place.show(nd.attrs.place, 'keep');
        return true;
      },
      selectNode() { dom.classList.add('chosen'); }, deselectNode() { dom.classList.remove('chosen'); },
      stopEvent: (ev) => ev.target !== dom && dom.contains(ev.target), ignoreMutation: () => true,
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
    // The typeface, beside the kind (Kirin, 11 December 2026): the faces for that kind, each in its own, under its script.
    const font = el('select', { className: 'paper-kind paper-font' });
    const option = (f) => { const o = el('option', { value: f.id, textContent: f.name }); Object.assign(o.dataset, { font: `'${f.family}'`, fx: f.fx, sample: f.sample, find: f.script }); return o; };
    // Only the faces for this kind, and where they are of several scripts, under the script.
    const fill = (kind) => {
      const list = facesFor(kind), scripts = [...new Set(list.map((f) => f.script))];
      font.replaceChildren(el('option', { value: '', textContent: 'Default' }), ...(scripts.length > 1 ? scripts.map((sc) => el('optgroup', { label: sc }, ...list.filter((f) => f.script === sc).map(option))) : list.map(option)));
      font.firstChild.dataset.top = '';
    };
    font.setAttribute('aria-label', 'Typeface');
    const body = el('div', {}), dom = el('div', { className: 'paper-edit' }, el('div', { className: 'paper-head', contentEditable: 'false' }, kind, font), body);
    let filled = null;
    const draw = (nd) => { if (filled !== nd.attrs.kind) fill(filled = nd.attrs.kind); kind.value = nd.attrs.kind; font.value = face(nd.attrs.font) ? nd.attrs.font : ''; body.className = `paper ${nd.attrs.kind}`; body.setAttribute('style', faceStyle(nd.attrs.font)); };
    draw(node);
    // A face belongs to the kind it was chosen for: a new kind starts in its own.
    kind.onchange = () => setAttrs(view, getPos, { kind: kind.value, font: '' });
    font.onchange = () => setAttrs(view, getPos, { font: font.value });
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
    // A written or sent thing (handwriting, telegram, document, signage, transmission) is left with Enter, as prose under it, and
    // Shift+Enter is the new line inside it (Kirin, 11 December 2026). Enter mid-way splits it, the rest becoming prose.
    // Markdown kept as it stands (a list) still takes Enter as a new line.
    if (type.spec.code && type !== n.paper) { dispatch(state.tr.insertText('\n').scrollIntoView()); return true; }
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

/* ---------- the line under the last piece ---------- */
/**
 * The page always ends in a line of prose to type in (Kirin, 11 December 2026: "What is this weird selectable area below dividers?").
 * After a divider, a picture or a heading at the very end there was nowhere to put the caret, and the editor showed a gap cursor, a
 * white bar at the left; the gap cursor is gone, and an empty line stands there instead (an empty line is not written to the file).
 */
const trailing = () => new Plugin({
  appendTransaction(trs, old, state) {
    const last = state.doc.lastChild;
    return !last || last.isTextblock ? null : state.tr.insert(state.doc.content.size, n.narration.create());
  },
});

/* ---------- what the page shows that is not in it ---------- */
/** Decorations that show a line of speech's typed quotation marks as the page sets them (quotes.mjs). */
function quotes(node, pos) {
  const runs = []; let text = '';
  node.descendants((c, at) => { if (c.isText) { runs.push([text.length, pos + 1 + at]); text += c.text; } });
  const { drop, single } = quoteMarks(text);
  const where = (i) => { let r = runs[0]; for (const run of runs) if (run[0] <= i) r = run; return r[1] + (i - r[0]); };
  return [...drop.map((i) => [i, 'qhide']), ...single.map(([i, w]) => [i, w === 'open' ? 'qopen' : 'qclose'])].map(([i, cls]) => Decoration.inline(where(i), where(i) + 1, { class: cls }));
}
const hints = (options) => new Plugin({ props: { decorations(state) {
  const out = [];
  let last = null;
  state.doc.forEach((node, pos) => {
    // A speaker's name on every line of a run is dimmed after the first: the reader shows it once.
    if (node.type === n.speech) {
      const as = `${node.attrs.speaker} ~${node.attrs.tag}`, face = node.attrs.speaker && options.face?.(node.attrs.speaker, node.attrs.tag);
      if (node.attrs.speaker && as === last) out.push(Decoration.node(pos, pos + node.nodeSize, { class: 'again' }));
      // The face they speak under, beside the name as the reader shows it (text.css).
      if (face) out.push(Decoration.node(pos, pos + node.nodeSize, { 'data-faced': '', style: `--face: url("${thumb(face)}")` }));
      last = as;
      // Its quotation marks as the reader will have them (quotes.mjs): the writer's own round the line out of sight, a quotation in it
      // single. Not on the line the caret is in, where what is typed is shown as it is.
      if (!(state.selection.from >= pos && state.selection.to <= pos + node.nodeSize)) out.push(...quotes(node, pos));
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
    keymap(baseKeymap), history(), dropCursor({ color: '#7fa8ff', width: 2 }), trailing(), hints(options),
  ];
  const state = (blocks) => { const doc = toDoc(blocks || []); return EditorState.create({ doc: doc.lastChild && !doc.lastChild.isTextblock ? doc.copy(doc.content.addToEnd(n.narration.create())) : doc, plugins }); };
  // A line of speech keeps its speaker whatever is pasted into it (Kirin, 9 December 2026: "Have the bracket or whatever stay
  // static once typed in so that whatever is done to its textbox doesn't remove it"): words go into the line, paragraphs
  // kept apart by line breaks, and whole pieces (a picture, a document, someone else's lines) go in after it.
  const inSpeech = (state) => state.selection.$from.parent.type === n.speech && state.selection.$to.parent === state.selection.$from.parent;
  const flat = (content) => { const parts = []; content.forEach((b) => { if (parts.length) parts.push(n.hard_break.create()); b.content.forEach((c) => parts.push(c)); }); return Fragment.from(parts); };
  const wordsOnly = (content) => { let ok = true; content.forEach((b) => { if (!b.isTextblock || b.type.spec.code) ok = false; }); return ok; };
  const intoSpeech = (content, words) => {
    const { state } = view, { $from } = state.selection;
    if (words) return view.dispatch(state.tr.replaceSelection(new Slice(flat(content), 0, 0)).scrollIntoView());
    const at = $from.after($from.depth);
    const tr = state.tr.insert(at, content);
    view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at + content.size), -1)).scrollIntoView());
  };
  const insertBlocks = (blocks) => {
    const doc = toDoc(blocks), first = doc.firstChild, last = doc.lastChild, { $from } = view.state.selection;
    if (inSpeech(view.state)) return intoSpeech(doc.content, blocks.every((b) => b.type === 'narration'));
    // Words pasted into a paragraph join it; whole pieces pasted on an empty line take its place.
    const open = first.isTextblock && last.isTextblock && !first.type.spec.code && !last.type.spec.code && $from.parent.isTextblock && $from.parent.content.size > 0 && doc.childCount === 1 ? 1 : 0;
    view.dispatch(view.state.tr.replaceSelection(new Slice(doc.content, open, open)).scrollIntoView());
  };
  view = new EditorView(mount, {
    state: state(options.blocks),
    nodeViews: { speech: speechView(options), scene: sceneView(), picture: pictureView(options), paper: paperView(), verse: verseView(), attendees: sheetView(), fixed: fixedView() },
    attributes: { class: 'pm', id: `${mount.id || 'page'}-text`, spellcheck: 'true' },
    dispatchTransaction(tr) { view.updateState(view.state.apply(tr)); options.onChange?.(api, tr.docChanged); },
    handlePaste(v, ev) {
      const data = ev.clipboardData;
      if (!data) return false;
      const file = [...data.files].find((f) => f.type.startsWith('image/'));
      if (file && options.addPicture) { options.addPicture(file).then((src) => src && api.insert('picture', { src })); return true; }
      const html = data.getData('text/html'), text = data.getData('text/plain');
      // Copied from this page: as it is, but words go into a line of speech as words.
      if (html && html.includes('data-pm-slice')) return false;
      if (textblock(v.state)?.type.spec.code) { if (text) v.dispatch(v.state.tr.insertText(text)); return true; }
      const words = html && /<(p|br|div|span|b|i|em|strong|h[1-6])\b/i.test(html) && !/^\s*<meta[^>]*>\s*[^<]+$/.test(html) ? htmlToText(html) : text;
      if (!words?.trim()) return false;
      // One line pasted into a line of speech is words, even one that reads as "Name: words".
      if (inSpeech(v.state) && !/\n/.test(words.trim())) { v.dispatch(v.state.tr.insertText(words.trim()).scrollIntoView()); options.pasted?.(); return true; }
      insertBlocks(textToBlocks(words, options.known, options.exact));
      options.pasted?.();
      return true;
    },
    transformPasted(slice, v) {
      if (!inSpeech(v.state) || !slice.content.firstChild?.isBlock || !wordsOnly(slice.content)) return slice;
      return new Slice(flat(slice.content), 0, 0);
    },
    handleDOMEvents: {
      // A selected piece is not dragged by the browser's own drag, which moved it by the old way (Kirin, 11 December 2026): pieces are
      // moved by the grip (sortable.js). Selected words still can be.
      dragstart(v, ev) { if (v.state.selection instanceof NodeSelection) { ev.preventDefault(); return true; } return false; },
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
    /** Shown as the reader will have it: nothing can be typed or moved on it. */
    preview(on) { view.setProps({ editable: () => !on }); if (on) view.dom.blur(); },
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
  grip(view, mount);
  return api;
}

/**
 * Moving a piece of the page (Kirin, 9 December 2026: "Why isn't it... in the fucking normal editor?"; then "unresponsive as
 * fuck and the swapping hitboxes are tiny ... why isn't it smooth drag and drop???"). With the pointer anywhere on a piece's
 * rows, across the page's whole width, a grip stands at the right of the text against it, as tall as the piece; dragged, the piece lifts and the
 * others slide aside (sortable.js), and it is put where the gap is. The grip is outside the page's text, so typing never meets it.
 */
function grip(view, mount) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'); svg.append(path);
  const handle = el('button', { type: 'button', className: 'pm-grip', title: 'Drag', hidden: true }, svg);
  handle.setAttribute('aria-label', 'Drag');
  const host = mount.parentNode;
  host.append(handle);
  let at = -1, busy = false;
  /** The page's pieces as the page shows them, in order. */
  const pieces = () => { const out = []; view.state.doc.forEach((_, off) => out.push(view.nodeDOM(off))); return out.every((d) => d?.parentNode === view.dom) ? out : []; };
  /** The piece whose rows a height falls in: the one it is in, else the nearest. */
  const pieceAt = (y) => {
    let best = -1, far = Infinity;
    pieces().forEach((d, i) => { const r = d.getBoundingClientRect(), gap = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; if (gap < far) { far = gap; best = i; } });
    return far < 40 ? best : -1;
  };
  const place = (i) => {
    at = i;
    const d = pieces()[i];
    if (!d) { handle.hidden = true; return; }
    const box = host.getBoundingClientRect(), text = view.dom.getBoundingClientRect(), r = d.getBoundingClientRect();
    handle.hidden = false;
    // At the right of the piece, which for a picture or a sheet is wider than the text (Kirin, 11 December 2026: "Reorder for large images is broken"); never off the edge.
    handle.style.left = `${Math.min(Math.max(text.right, r.right) - box.left + 16, box.width - 34)}px`;
    // As tall as the piece, from its top to its bottom (Kirin, 11 December 2026: "span the entire height of the block exactly, for consistency").
    handle.style.top = `${r.top - box.top}px`;
    handle.style.height = `${r.height}px`;
  };
  host.addEventListener('pointermove', (e) => { if (!busy && e.target !== handle && !handle.contains(e.target)) place(pieceAt(e.clientY)); });
  host.addEventListener('pointerleave', () => { if (!busy) place(-1); });
  handle.addEventListener('pointerdown', (e) => {
    const list = pieces();
    if (!list[at]) return;
    busy = true; handle.hidden = true;
    drag(e, {
      box: view.dom, pieces: list, from: at,
      done(from, to) {
        const doc = view.state.doc, node = doc.child(from);
        let pos = 0; for (let k = 0; k < from; k++) pos += doc.child(k).nodeSize;
        const tr = view.state.tr.delete(pos, pos + node.nodeSize);
        let into = 0; for (let k = 0; k < to; k++) into += tr.doc.child(k).nodeSize;
        tr.insert(into, node);
        const $in = tr.doc.resolve(into + 1);
        // The caret goes to the end of a moved paragraph, or just after a moved heading, picture or document: never round the
        // piece itself, which the browser shows as all of it selected (Kirin, 9 December 2026: "Moving scene header still selects everything?").
        tr.setSelection(node.isTextblock ? TextSelection.create(tr.doc, $in.end()) : (TextSelection.findFrom(tr.doc.resolve(into + node.nodeSize), 1, true) || TextSelection.findFrom(tr.doc.resolve(into), -1, true) || tr.selection));
        view.dispatch(tr.scrollIntoView());
        view.focus();
      },
    });
    const free = () => { busy = false; removeEventListener('pointerup', free); };
    addEventListener('pointerup', free);
  });
}
