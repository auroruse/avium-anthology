// The editor's desk (DESIGN.md section 5): the tool row, the details beside the page, opening and saving an episode, the
// pictures added to it, and the draft kept in the browser while it is being written. The page itself is view.js.
import { cropFace } from './crop.js';
import { make, namelike } from './view.js';
import { index, resolve as find, exact as same, entry as one, offer, tag as tagOf, fold } from './cast.js';
import { dressAll } from './pick.js';
import { LABEL } from './schema.js';
import { hold } from './hold.js';
import { readHead } from '../../lib/heads.mjs';
import { LIVE } from '../../lib/server.mjs';
import { read, details, file as fileText } from '../../lib/script.mjs';
import { lineKey } from '../../lib/lines.mjs';
import { plain } from '../../lib/plain.mjs';
import { scopeOf, mayEdit, mayAdd, maySet, slug, episodeSlug } from '../../lib/rules.mjs';
import { session, standing, signIn } from '../account.js';
import { SERVER } from '../../lib/server.mjs';
import { url } from '../../lib/base.mjs';
import { span } from '../../lib/dates.mjs';

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids.filter((k) => k != null)); return node; };
const hex = () => Math.random().toString(16).slice(2, 8).padEnd(6, '0');
const NEW = '+new';

let data, scope, page, cur, ix, all, timer = 0, bound = false;
// In a live session the cast is this writer's own: it is drawn in their row of the session's panel (castBox) and told to
// the session whenever it changes (onCast).
let castBox = null, onCast = null;
// all: every character of the site (cast.js). ix: the ones in the cast of the episode on the desk, whose brackets work in it.
// cur: the episode on the desk. { was, front, pictures: Map(name -> { blob, type, url }), still, newSeries, key, dirty, dates,
//        roster: its cast, [{ name, bracket, face, is }] (cast.js), made: the characters made for it and not yet on the site }

/* ---------- telling the writer ---------- */
/** A message over the page: an error stays until it is put away, anything else goes after a few seconds. */
export function note(text, bad = false) {
  const box = $('#ed-notes');
  if (!box) return;
  const shut = el('button', { type: 'button', textContent: 'Close' }), n = el('div', { className: `ed-note${bad ? ' bad' : ''}` }, el('p', { textContent: text }), shut);
  n.setAttribute('role', bad ? 'alert' : 'status');
  shut.onclick = () => n.remove();
  box.append(n);
  if (!bad) setTimeout(() => n.remove(), 4200);
}
/** A save that cannot go: says what is missing and goes to its field. */
function need(field, text) { const f = $(field); f?.scrollIntoView({ block: 'center' }); f?.focus(); note(text, true); }
/** A question over the page, answered by one of two buttons. */
function ask(text, yes, no = 'Cancel') {
  return new Promise((done) => {
    const a = el('button', { type: 'button', className: 'primary', textContent: yes }), b = el('button', { type: 'button', textContent: no });
    const box = el('div', { className: 'ed-ask' }, el('div', { className: 'ed-ask-box' }, el('p', { textContent: text }), el('p', { className: 'ed-ask-row' }, b, a)));
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.dataset.lenisPrevent = '';
    const end = (v) => { box.remove(); done(v); };
    a.onclick = () => end(true); b.onclick = () => end(false);
    box.onkeydown = (ev) => { if (ev.key === 'Escape') end(false); };
    document.body.append(box); b.focus();
  });
}

/* ---------- the server, or on this machine the dev server ---------- */
async function send(path, body) {
  const dev = data.dev && !SERVER, s = session();
  const r = await fetch(dev ? `/__editor/${path}` : `${SERVER}/${path}`, {
    method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(!dev && s ? { Authorization: `Bearer ${s.token}` } : {}) },
  }).catch(() => null);
  if (!r) throw new Error('Server Unreachable');
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((out.errors || [out.error || 'Failed']).join('. '));
  return out;
}

/* ---------- drafts, kept in the browser ---------- */
const db = () => new Promise((done, fail) => { const r = indexedDB.open('aa-editor', 2); r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('drafts')) r.result.createObjectStore('drafts', { keyPath: 'key' }); if (!r.result.objectStoreNames.contains('pics')) r.result.createObjectStore('pics', { keyPath: 'name' }); }; r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
const store = async (mode, run, name = 'drafts') => { try { const d = await db(); return await new Promise((done, fail) => { const t = d.transaction(name, mode), q = run(t.objectStore(name)); t.oncomplete = () => done(q?.result); t.onerror = () => fail(t.error); }); } catch { return null; } };
// Every picture uploaded here is kept under its name, so an episode file that names it (staged:<name>) finds it again whenever it is imported (Kirin, 15 December 2026: import is never destructive).
const kept = { put: (name, p) => store('readwrite', (s) => s.put({ name, type: p.type, blob: p.blob }), 'pics'), get: (name) => store('readonly', (s) => s.get(name), 'pics') };
const drafts = { get: (key) => store('readonly', (s) => s.get(key)), all: () => store('readonly', (s) => s.getAll()), put: (v) => store('readwrite', (s) => s.put(v)), drop: (key) => store('readwrite', (s) => s.delete(key)) };
function keep() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!cur?.dirty) return;
    await drafts.put({ key: cur.key, at: Date.now(), was: cur.was, front: collect(), blocks: page.blocks(), newSeries: cur.newSeries, dates: cur.dates, made: cur.made, session: cur.session,
      pictures: [...cur.pictures].map(([name, p]) => ({ name, type: p.type, blob: p.blob })), still: cur.still?.src ? { src: cur.still.src } : cur.still ? { name: cur.still.name, type: cur.still.type, blob: cur.still.blob } : null });
    for (const [name, p] of cur.pictures) kept.put(name, p);
    state('Draft'); removable();
    localStorage.setItem('aa:editor-last', cur.key);
  }, 900);
}

/* ---------- pictures ---------- */
/** A chosen picture as what is sent: WebP at most 2560 wide where the browser can make one, else the file as it came. */
async function prepare(f) {
  if (!f.type.startsWith('image/')) throw new Error('Not An Image');
  try {
    const bmp = await createImageBitmap(f), w = Math.min(2560, bmp.width), h = Math.round(bmp.height * (w / bmp.width));
    const c = el('canvas', { width: w, height: h });
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((done) => c.toBlob(done, 'image/webp', 0.86));
    if (blob?.type === 'image/webp') return { blob, type: 'image/webp' };
    if (['image/jpeg', 'image/png'].includes(f.type) && f.size < 9_000_000) return { blob: f, type: f.type };
    const jpg = await new Promise((done) => c.toBlob(done, 'image/jpeg', 0.9));
    return { blob: jpg, type: 'image/jpeg' };
  } catch { throw new Error('Unreadable Image'); }
}
async function stage(f, kind = 'image') {
  const p = await prepare(f), name = `${kind}-${hex()}`;
  cur.pictures.set(name, { ...p, url: URL.createObjectURL(p.blob) });
  kept.put(name, p);
  return `staged:${name}`;
}
// A picture is shown from where it is: one added here and not yet sent, one a live session keeps, or one the site has.
const show = (src) => (!src ? '' : src.startsWith('staged:') ? cur.pictures.get(src.slice(7))?.url || '' : src.startsWith('live:') ? (cur.live ? `${LIVE}/live/${cur.live}/picture/${src.slice(5)}` : '') : url(src));
const chooseFile = (input) => new Promise((done) => { input.value = ''; input.onchange = () => done(input.files[0] || null); input.oncancel = () => done(null); input.click(); });
async function choosePicture(kind = 'image') {
  const f = await chooseFile($('#pick-image'));
  if (!f) return null;
  try { return await stage(f, kind); } catch (e) { note(e.message, true); return null; }
}
const base64 = (blob) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(',')[1]); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });

/* ---------- who speaks ---------- */
// It works the way Tupperbox does (Kirin, 8 December 2026: "Rework entire character/dialogue system to be just like
// Tupperbox, with the cast stuff"; "Before every story, characters need to be added. Either from the existing list, or new
// characters. Only then do their brackets register for the episode."). The episode has a cast (cur.roster); each of the cast
// has a name, a bracket and a face; "makinami: " at the head of a line gives it to whoever has that bracket (cast.js). A
// character may be in the cast again under another name or another face, with a bracket of its own, and that is how either
// changes in mid-story. In a live session each writer has a cast of their own, set in their row of the session's panel.
const cast = () => (cur ? ix : all);
const lower = (s) => s.toLowerCase();
const speech = (list) => { const seen = new Set(), out = []; for (const w of list) { const k = `${w.name} ~${w.tag}`; if (!seen.has(k)) { seen.add(k); out.push(w); } } return out; };
/** Who has spoken above `pos`, latest first: [{ name, tag }]. */
function spoken(pos = Infinity) {
  const here = [];
  page?.view.state.doc.forEach((node, at) => { if (node.type.name === 'speech' && node.attrs.speaker && at < pos) here.push({ name: node.attrs.speaker, tag: node.attrs.tag || '' }); });
  return speech(here.reverse());
}
const names = (list) => [...new Set(list.map((w) => w.name))];
const around = (pos) => ({ recent: spoken(pos), said: names(spoken()), series: $('#f-series')?.value || '', namelike });
/** The character one of the cast is. */
const charOf = (e) => all.name.get(fold(e.is || e.name)) || cur?.made.find((p) => p.name === (e.is || e.name)) || null;
/** The character a line under this name is, where the name is theirs or one their lines have stood under. A bracket says nothing here. */
const whoIs = (label, as = {}) => all.name.get(fold(label)) || all.alias.get(fold(label))?.p || (as[label] && all.name.get(fold(as[label]))) || cur?.made.find((p) => p.name === label) || null;
/** A bracket nobody else in the cast has: the one asked for, or it with a number. */
const free = (b, but = null) => !cur.roster.some((e) => e !== but && fold(e.bracket) === fold(b));
function unique(b, but = null) { if (free(b, but)) return b; for (let i = 2; ; i++) if (free(`${b}${i}`, but)) return `${b}${i}`; }
/** The bracket a name is offered: its last word, its first, any other, then the whole of it; the first that `ok` takes. */
function suggest(name, ok) {
  const words = name.trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w)).map((w) => w.replace(/[.,]+$/, ''));
  return [words.at(-1), words[0], ...words.slice(1, -1), name.trim()].filter(Boolean).find(ok) || '';
}
/** Who a name typed at the head of a line is. "+name" puts them in the cast first: a character the site has, or a new one. */
function resolve(typed, pos) {
  const c = around(pos);
  if (!typed.startsWith('+')) return find(cast(), typed, c);
  const want = typed.slice(1).trim(), here = want && same(cast(), want, c);
  if (!want || here?.who) return here || null;
  const who = same(all, want)?.who;
  if (who) return cur.roster.some((e) => !e.is && e.name === who.name) ? null : { name: who.name, tag: unique(who.bracket), who, add: who };
  const made = cur && namelike(want) ? character(want, '') : null;
  return made && typeof made !== 'string' ? { name: made.name, tag: unique(made.bracket), hint: 'New Character', make: made } : null;
}
/** A line was given to someone by typing: "+name" has put them in the cast. */
function onSpeaker(who) {
  if (!cur || !(who.make || who.add)) return;
  if (who.make) cur.made.push(who.make);
  enter(who.make || who.add);
  // The line is being made as this is told: the cast is ready for it now, and the row is drawn once it stands.
  ix = index(cur.roster, data.labels);
  setTimeout(() => { drawCast(); changed(); onCast?.(); }, 0);
}
const exact = (name) => { const who = same(cast(), name, { said: names(spoken()) }); return who ? { name: who.name, tag: who.tag || '' } : { name }; };
const known = (name) => !!same(cast(), name, { said: names(spoken()) }) || !!whoIs(name, cur?.front.as);
/** The picture one of the cast speaks under, as an address the page can show; where the episode has no cast, the character's own. */
function face(name, tag) {
  const e = cur && cast() === ix ? one(ix, name, tag) : null;
  return show(e ? e.face : whoIs(name, cur?.front.as)?.face || '');
}

/* ---------- the cast ---------- */
function recast() { ix = index(cur.roster, data.labels); drawCast(); page?.refresh(); onCast?.(); }
/** Puts a character in the cast as themselves, with their own bracket and first picture. */
function enter(p) {
  const had = cur.roster.find((e) => !e.is && e.name === p.name);
  if (had) return had;
  const e = { name: p.name, bracket: unique(p.bracket), face: p.face || null };
  cur.roster.push(e);
  return e;
}
/** The cast an episode opens with: the one it was saved with, and whoever else speaks in it. Its lines are told whose they are.
 *  One posted before it had a cast opens with the pictures it was posted under (data.posted), so saving it keeps them: a
 *  character who changed picture part way through is in the cast once for each picture, and each line is given to the one it had. */
function castOf(front, blocks) {
  cur.roster = (Array.isArray(front.roster) ? front.roster : []).map((e) => ({ name: e.name, bracket: e.bracket, face: e.face || null, ...(e.is ? { is: e.is } : {}) }));
  const then = (!cur.roster.length && front.discord && data.posted?.[front.discord]) || {}, given = new Map(), met = {};
  const words = (b) => (Array.isArray(b.text) ? b.text.map((r) => r.t ?? r.text ?? '').join('') : String(b.text || ''));
  for (const b of blocks) {
    if (b.type !== 'speech' || !b.speaker) continue;
    const p = whoIs(b.speaker, front.as), pin = p && then[p.name], most = pin && (pin.most || pin);
    if (!p) continue;
    if (!cur.roster.some((e) => e.name === b.speaker)) {
      if (p.name === b.speaker) { const e = enter(p); if (most) e.face = most; }
      else cur.roster.push({ name: b.speaker, bracket: unique(suggest(b.speaker, (w) => free(w)) || b.speaker), face: most || p.face || null, is: p.name });
    }
    if (!pin?.lines) continue;
    // The picture this line had, where it is not the one most of them had: lines that begin alike are told apart by their order.
    const key = lineKey(words(b)), at = `${b.speaker} ${key}`, other = pin.lines[key];
    const face = Array.isArray(other) ? other[Math.min((met[at] = (met[at] ?? -1) + 1), other.length - 1)] : other;
    if (!face || face === most) continue;
    const first = cur.roster.find((e) => e.name === b.speaker);
    let e = cur.roster.find((x) => x.name === b.speaker && x.face === face);
    if (!e) { e = { name: b.speaker, bracket: unique(first.bracket), face, ...(first.is ? { is: first.is } : {}) }; cur.roster.splice(cur.roster.indexOf(first) + 1, 0, e); }
    given.set(b, e.bracket);
  }
  ix = index(cur.roster, data.labels);
  return blocks.map((b) => { const e = b.type === 'speech' && b.speaker ? one(ix, b.speaker, given.get(b) || b.tag) : null; return e && b.tag !== e.bracket ? { ...b, tag: e.bracket } : b; });
}
/** Words were pasted in: whoever speaks in them by name joins the cast. */
function pasted() {
  if (!cur) return;
  const before = cur.roster.length;
  for (const w of spoken().reverse()) {
    if (cur.roster.some((e) => e.name === w.name)) continue;
    const p = whoIs(w.name, cur.front.as);
    if (p && p.name === w.name) enter(p); else if (p) cur.roster.push({ name: w.name, bracket: unique(suggest(w.name, (b) => free(b)) || w.name), face: p.face || null, is: p.name });
  }
  if (cur.roster.length !== before) recast();
}
/** A new character, or the reason there cannot be one. Their bracket is theirs on the whole site. */
function character(name, bracket) {
  name = name.trim().replace(/\s+/g, ' ');
  const taken = (b) => all.bracket.has(fold(b)) || cur.made.some((p) => fold(p.bracket) === fold(b));
  if (!name || name.length > 60 || /[:\n~]/.test(name)) return 'Name Required';
  if (all.name.has(fold(name)) || all.alias.has(fold(name)) || cur.made.some((p) => fold(p.name) === fold(name))) return 'Name Taken';
  bracket = bracket.trim() || suggest(name, (w) => !taken(w));
  if (!bracket || bracket.length > 40 || /[:\n~+]/.test(bracket)) return 'Bracket Required';
  if (taken(bracket)) return 'Bracket Taken';
  return { name, bracket, also: [], lines: 0, series: {}, nation: scope.nations[0] || null, face: null, pics: [] };
}
const field = (placeholder, value, max) => { const f = el('input', { type: 'text', placeholder, value, maxLength: max, spellcheck: false, autocomplete: 'off' }); f.setAttribute('aria-label', placeholder); return f; };
/** A box over the page with fields and buttons, shut by Escape: its `end(value)` answers whoever opened it. */
function dialog(label, kids, { enter: onEnter, cls = '' } = {}) {
  let end;
  const done = new Promise((answer) => { end = answer; });
  const box = el('div', { className: `ed-ask ${cls}` }, el('div', { className: 'ed-ask-box' }, ...kids));
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', label); box.dataset.lenisPrevent = '';
  const shut = (v) => { box.remove(); end(v); };
  box.onkeydown = (ev) => { if (ev.key === 'Escape') shut(null); else if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && onEnter) { ev.preventDefault(); onEnter(); } };
  document.body.append(box);
  return { box, shut, done };
}
/** Asks for a new character's name and bracket. */
function newCharacter() {
  const name = field('Name', '', 60), bracket = field('Bracket', '', 40);
  const a = el('button', { type: 'button', className: 'primary', textContent: 'Add' }), b = el('button', { type: 'button', textContent: 'Cancel' });
  // The bracket follows the name until it is typed over.
  let own = false;
  name.oninput = () => { if (!own) bracket.value = suggest(name.value, (w) => !all.bracket.has(fold(w)) && !cur.made.some((p) => fold(p.bracket) === fold(w))); };
  bracket.oninput = () => { own = !!bracket.value.trim(); };
  const take = () => { const made = character(name.value, bracket.value); if (typeof made === 'string') { note(made, true); (made.startsWith('Name') ? name : bracket).focus(); } else d.shut(made); };
  const d = dialog('New Character', [el('p', { textContent: 'New Character' }), name, bracket, el('p', { className: 'ed-ask-row' }, b, a)], { enter: take });
  a.onclick = take; b.onclick = () => d.shut(null);
  name.focus();
  return d.done;
}
/** One of the cast, opened: the name and bracket their lines go under here, and the face beside them. */
function openEntry(e) {
  const who = charOf(e), was = { name: e.name, bracket: e.bracket }, first = cur.roster.find((x) => x.name === e.name) === e;
  const name = field('Name', e.name, 60), bracket = field('Bracket', e.bracket, 40);
  let chosen = e.face;
  const faces = el('div', { className: 'faces' });
  const draw = () => {
    const list = [...new Set([...(who?.pics || []), who?.face, chosen].filter(Boolean))];
    faces.replaceChildren(...list.map((src) => { const b = el('button', { type: 'button' }, el('img', { src: show(src), alt: '', loading: 'lazy' })); b.setAttribute('aria-pressed', String(src === chosen)); b.setAttribute('aria-label', 'Face'); b.onclick = () => { chosen = src; draw(); }; return b; }));
    faces.hidden = !list.length;
  };
  const up = el('button', { type: 'button', textContent: 'Upload' }), twin = el('button', { type: 'button', textContent: 'Add Variant' }), out = el('button', { type: 'button', textContent: 'Remove' }), ok = el('button', { type: 'button', className: 'primary', textContent: 'Done' });
  /** What the fields say, put on the one opened; false where it cannot stand. */
  const take = () => {
    const n = name.value.trim().replace(/\s+/g, ' '), b = bracket.value.trim();
    if (!n || /[:\n~]/.test(n)) { note('Name Required', true); name.focus(); return false; }
    if (!b || /[:\n~+]/.test(b)) { note('Bracket Required', true); bracket.focus(); return false; }
    if (!free(b, e)) { note('Bracket Taken', true); bracket.focus(); return false; }
    const mine = who?.name || e.is || was.name;
    Object.assign(e, { name: n, bracket: b, face: chosen || null });
    if (n !== mine) e.is = mine; else delete e.is;
    // Their lines follow them: the ones given to this bracket, and those under the name alone where it was the first so named.
    if (n !== was.name || b !== was.bracket) page.relabel((a) => a.speaker === was.name && (fold(a.tag) === fold(was.bracket) || (!a.tag && first)), { speaker: n, tag: b });
    return true;
  };
  const d = dialog(who?.name || e.name, [el('p', { textContent: who?.name || e.name }), name, bracket, faces, el('p', { className: 'ed-ask-row' }, up, twin, out, ok)], { cls: 'ed-cast', enter: () => ok.click() });
  // A face uploaded is cut to the standard frame on the cropping page before it is taken (crop.js).
  up.onclick = async () => {
    const f = await chooseFile($('#pick-image')); if (!f) return;
    try {
      if (!f.type.startsWith('image/')) throw new Error('Not An Image');
      const cut = await cropFace(f, dialog); if (!cut) return;
      chosen = await stage(cut.blob, 'face'); draw();
    } catch (err) { note(err.message, true); }
  };
  ok.onclick = () => { if (take()) { d.shut(true); recast(); changed(); } };
  // Another of the same character: the same face and name to begin with, and a bracket of its own.
  twin.onclick = () => { if (!take()) return; const v = { name: e.name, bracket: unique(e.bracket), face: e.face, ...(e.is ? { is: e.is } : {}) }; cur.roster.splice(cur.roster.indexOf(e) + 1, 0, v); d.shut(true); recast(); changed(); openEntry(v); };
  out.onclick = () => { cur.roster = cur.roster.filter((x) => x !== e); if (who && !cur.roster.some((x) => charOf(x) === who)) cur.made = cur.made.filter((m) => m !== who); d.shut(true); recast(); changed(); };
  draw();
  ok.focus();
  return d.done;
}
/** The cast in the opening: each with their face, name and bracket, pressed to change them, and the list to add another from. */
function drawCast() {
  const box = castBox || $('#f-cast');
  if (!box || !cur) return;
  // The list to add from is in order (Kirin, 8 December 2026, of the plain run of names it was: "a disorganized ass browser
  // dropdown"): New Character, then who speaks in this series, most lines first, then everyone else by nation, this
  // writer's own first, each nation's major characters before its supporting and minor ones and by name within those. Each
  // is shown with their face and bracket, and is found by name, bracket or any other name they go by.
  const sid = $('#f-series').value, TIER = { major: 0, supporting: 1, minor: 2 }, mine = (n) => (scope.nations.includes(n) ? 0 : 1), called = (n) => data.nations[n] || n || 'Other';
  const rest = all.cast.filter((p) => !cur.roster.some((e) => !e.is && e.name === p.name));
  const here = rest.filter((p) => p.series?.[sid]).sort((a, b) => b.series[sid] - a.series[sid] || a.name.localeCompare(b.name)), others = rest.filter((p) => !here.includes(p));
  const option = (p) => { const o = el('option', { value: p.name, textContent: p.name }); o.dataset.face = p.face ? show(p.face) : ''; o.dataset.note = p.bracket; o.dataset.find = [p.bracket, ...(p.also || [])].join(' '); return o; };
  const group = (label, list) => (list.length ? el('optgroup', { label }, ...list.map(option)) : null);
  const add = el('select', {}, el('option', { value: '', textContent: cur.roster.length ? 'Add' : 'Cast' }), el('option', { value: NEW, textContent: 'New Character' }), group('This Series', here),
    ...[...new Set(others.map((p) => p.nation || ''))].sort((a, b) => mine(a) - mine(b) || called(a).localeCompare(called(b)))
      .map((n) => group(called(n), others.filter((p) => (p.nation || '') === n).sort((a, b) => (TIER[a.tier] ?? 3) - (TIER[b.tier] ?? 3) || a.name.localeCompare(b.name)))));
  add.setAttribute('aria-label', 'Cast'); add.dataset.search = ''; add.options[0].dataset.none = ''; add.options[1].dataset.top = '';
  add.onchange = async () => {
    const v = add.value;
    if (!v) return;
    if (v === NEW) { add.value = ''; const p = await newCharacter(); if (!p) return; cur.made.push(p); enter(p); } else enter(all.name.get(fold(v)));
    recast(); changed();
  };
  box.replaceChildren(...cur.roster.map((e) => {
    const open = el('button', { type: 'button', className: 'chip-open' }, e.face ? el('img', { src: show(e.face), alt: '' }) : el('span', { className: 'no-face' }), el('b', { textContent: e.name }), el('i', { textContent: e.bracket }));
    open.setAttribute('aria-label', `${e.name}, ${e.bracket}`);
    open.onclick = () => openEntry(e);
    return el('span', { className: 'chip' }, open);
  }), add);
}
/** Those the list under a line offers at `pos`: the cast, and with nothing typed whoever spoke before the last speaker first (lines alternate). */
function people(q, pos) {
  const c = around(pos), typed = q.trim(), want = fold(typed), ix = cast();
  const row = (p) => ({ name: p.name, tag: p.bracket, note: p.bracket === p.name ? '' : p.bracket, face: show(p.face || '') });
  const role = (name) => ({ name, tag: '', note: '', face: '' });
  const named = (w) => { const p = one(ix, w.name, w.tag); return p ? row(p) : role(w.name); };
  const turn = (c.recent.length > 1 ? [c.recent[1], c.recent[0], ...c.recent.slice(2)] : c.recent).map(named);
  const offered = offer(ix, typed, c).map(row);
  const rows = want
    ? [...offered, ...c.said.filter((name) => fold(name).startsWith(want) && !one(ix, name)).map(role), ...data.labels.filter((name) => fold(name).startsWith(want)).map(role), ...(same(ix, typed, c) ? [] : [{ name: typed, tag: '', note: 'New', face: '' }])]
    : [...turn, ...offered];
  return rows.filter((r, i) => rows.findIndex((x) => x.name === r.name && x.tag === r.tag) === i);
}

/* ---------- the details beside the page ---------- */
const seriesOf = (id) => data.series.find((s) => s.id === id) || null;
/** What the details say, as an episode's front matter. */
function collect() {
  const sid = $('#f-series').value, fresh = sid === NEW, name = $('#f-new-series').value.trim();
  const num = (id) => { const v = $(id).value.replace(/\D/g, ''); return v === '' ? null : Number(v); };
  const season = num('#f-season'), episode = num('#f-episode');
  // Who a line is, where it is under another name: the ones of the cast who are, and what the file said of anyone else.
  const said = new Set(names(spoken()));
  const as = { ...Object.fromEntries(Object.entries(cur.front.as || {}).filter(([shown, who]) => said.has(shown) && who && who !== shown && !cur.roster.some((e) => e.name === shown))), ...Object.fromEntries(cur.roster.filter((e) => e.is && said.has(e.name)).map((e) => [e.name, e.is])) };
  return {
    ...cur.front,
    title: $('#f-title').value.trim(), series: fresh ? slug(name) : sid,
    season: season != null || episode != null ? season ?? 1 : undefined, episode: episode ?? (season != null ? 1 : undefined),
    authors: [...document.querySelectorAll('#f-authors [data-id]')].map((c) => c.dataset.id),
    nation: $('#f-nation').value || undefined,
    tags: [...document.querySelectorAll('#f-tags input:checked')].map((c) => c.value),   // a held mark is disabled and still counted
    banner: cur.banner || undefined, as: Object.keys(as).length ? as : undefined,
    roster: cur.roster.length ? cur.roster.map((e) => ({ name: e.name, bracket: e.bracket, ...(e.face ? { face: e.face } : {}), ...(e.is ? { is: e.is } : {}) })) : undefined,
    ...(cur.dates ? {} : { ic_dates: undefined, set_from: undefined, set_to: undefined }),
  };
}
function drawAuthors(ids) {
  const box = $('#f-authors');
  // More than one author is a crossover: the mark is on and cannot be taken off.
  const cross = $('#f-tags input[value="Crossover"]');
  if (cross) { if (ids.length > 1) cross.checked = true; cross.disabled = ids.length > 1; cross.closest('label')?.classList.toggle('held', ids.length > 1); }
  const add = el('select', {}, el('option', { value: '', textContent: ids.length ? 'Add' : 'Author' }), ...Object.entries(data.nations).filter(([id]) => !ids.includes(id)).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => el('option', { value: id, textContent: name })));
  add.setAttribute('aria-label', 'Author'); add.options[0].dataset.none = '';
  add.onchange = () => { if (add.value) { drawAuthors([...ids, add.value]); changed(); } };
  box.replaceChildren(...ids.map((id) => {
    const out = el('button', { type: 'button', textContent: '×' });
    out.setAttribute('aria-label', `Remove ${data.nations[id] || id}`); out.title = 'Remove';
    out.onclick = () => { drawAuthors(ids.filter((x) => x !== id)); changed(); };
    const chip = el('span', { className: 'chip' }, el('b', { textContent: data.nations[id] || id }), out);
    chip.dataset.id = id;
    return chip;
  }), add);
}
/** The still behind the opening, and what can be done with it and with the series' own. */
function drawPics() {
  const img = $('#shot-img'), src = show(cur.banner);
  img.hidden = !src; if (src) img.src = src; else img.removeAttribute('src');
  $('#ed-shot').classList.toggle('none', !src);
  $('[data-pic="remove"]', $('#f-banner')).disabled = !cur.banner;
  $('[data-pic="choose"]', $('#f-banner')).textContent = cur.banner ? 'Replace' : 'Upload';
  // The series' banner as it stands (its own, else its first episode's), or the one chosen here.
  const sid = $('#f-series').value, s = seriesOf(sid), was = $('#still-img'), own = s?.book || '';
  // A series with a book cover of its own takes its picture from that cover (Kirin, 8 December 2026): nothing is set here.
  if (own) cur.still = null;
  const now = own || cur.still?.src || (cur.still ? `staged:${cur.still.name}` : s?.cover || data.pics[sid]?.[0]?.pics[0] || '');
  was.hidden = !now; if (now) was.src = now.startsWith('staged:') ? show(now) : own ? url(own) : url(now.replace(/\.webp$/, '-800.webp')); else was.removeAttribute('src');
  $('[data-pic="remove"]', $('#f-still')).disabled = !cur.still;
  $('[data-pic="pick"]', $('#f-still')).disabled = !!own || !data.pics[sid]?.length;
  $('[data-pic="choose"]', $('#f-still')).disabled = !!own;
}
/** The pictures a series already has, by season and episode and then down each episode: one is pressed to choose it. */
function pickPicture(sid) {
  return new Promise((done) => {
    const shut = el('button', { type: 'button', textContent: 'Cancel' });
    // One grid, in reading order: each picture under its episode and its place in it.
    const tiles = (data.pics[sid] || []).flatMap((g) => g.pics.map((src, n) => {
      const b = el('button', { type: 'button' }, el('img', { src: url(src.replace(/\.webp$/, '-800.webp')), alt: '', loading: 'lazy' }), el('span', { textContent: `${g.at || g.title} (${n + 1})` }));
      b.title = g.title;
      b.onclick = () => end(src);
      return b;
    }));
    const box = el('div', { className: 'ed-ask ed-pics' }, el('div', { className: 'ed-ask-box' }, el('div', { className: 'pics-head' }, el('b', { textContent: seriesOf(sid)?.name || '' }), shut), el('div', { className: 'pics-body pick-grid' }, ...tiles)));
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Series Banner');
    box.dataset.lenisPrevent = '';
    const end = (v) => { box.remove(); done(v); };
    shut.onclick = () => end(null);
    box.onmousedown = (ev) => { if (ev.target === box) end(null); };
    box.onkeydown = (ev) => { if (ev.key === 'Escape') end(null); };
    document.body.append(box); shut.focus();
  });
}
/** The title is typed as it will stand: the field is as tall as its lines. */
function fit() { const t = $('#f-title'); t.style.height = '0'; t.style.height = `${t.scrollHeight}px`; }
/** What follows from the details and the text: the address, when it is set, how long it is, and what may be done. */
function drawFacts() {
  const front = collect(), said = details(page.blocks());
  const id = front.series && (front.title || front.episode != null) ? `${front.series}/${episodeSlug(front)}` : '';
  $('#d-address').textContent = id ? `/${id}/` : '';
  const from = cur.dates ? front.set_from : said.set_from, to = cur.dates ? front.set_to : said.set_to;
  $('#d-set').textContent = from ? span(from, to).toUpperCase() : ''; $('#d-set').hidden = !from;
  $('#d-words').textContent = said.words.toLocaleString('en');
  const s = seriesOf(front.series), code = front.episode != null ? `S${front.season}E${front.episode}` : '';
  cur.name = [s?.name || $('#f-new-series').value.trim(), code].filter(Boolean).join(' ') || 'New Episode';
  $('#f-new-series').hidden = $('#f-series').value !== NEW;
  $('#f-still').hidden = !(s && maySet(scope, s, 'cover')) && $('#f-series').value !== NEW;
  $('[data-insert="attendees"]').hidden = s?.kind !== 'meeting';
  drawPics();
  if (page) where(page);
}
/** Fills the details from an episode's front matter. */
function fill(front) {
  // Meetings and the War Room are not arcs: they are listed only for an episode already in them.
  const open = data.series.filter((s) => (mayAdd(scope, s) && s.kind !== 'meeting' && s.kind !== 'war') || s.id === front.series);
  $('#f-series').replaceChildren(Object.assign(el('option', { value: '', textContent: 'Series' }), { hidden: true }), ...open.map((s) => el('option', { value: s.id, textContent: s.name })), el('option', { value: NEW, textContent: 'New Series' }));
  $('#f-series').options[0].dataset.none = ''; $('#f-series').querySelector(`option[value="${NEW}"]`).dataset.top = '';
  $('#f-series').value = cur.newSeries ? NEW : front.series || '';
  $('#f-new-series').value = cur.newSeries || '';
  $('#f-season').value = front.season ?? ''; $('#f-episode').value = front.episode ?? '';
  $('#f-title').value = front.title || '';
  drawAuthors(front.authors || []);
  $('#f-nation').replaceChildren(el('option', { value: '', textContent: 'Authors’' }), ...Object.entries(data.nations).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => el('option', { value: id, textContent: name })));
  $('#f-nation').value = [].concat(front.nation || [])[0] || '';
  document.querySelectorAll('#f-tags input').forEach((box) => { box.checked = box.disabled || (front.tags || []).includes(box.value); });
  drawPics(); fit();
  drawFacts();
}

/* ---------- the tool row ---------- */
function state(text) { const s = $('#ed-state'); if (s) s.textContent = text; }
let facts = 0;
/** Something changed. What follows from the text is worked out a moment after the typing stops. */
function changed(text = false) { if (!cur || document.documentElement.classList.contains('live-on')) return; cur.dirty = true; state('Unsaved'); removable(); clearTimeout(facts); if (text) facts = setTimeout(drawFacts, 300); else drawFacts(); keep(); }
// The colour of the light at each hour, as the reader has it: the page takes the hour of the scene being written.
const LIGHT = [[4, '#131a38'], [7, '#4d5f92'], [11, '#5c80b2'], [16, '#7f9fc8'], [19, '#5a69a8'], [22, '#3a3d7c'], [24, '#131a38']];
/** The bar says where the caret is, and the page takes that scene's hour. */
function where(api) {
  if (document.documentElement.classList.contains('live-on')) return;   // a live session says its own
  const at = api.view.state.selection.from, scenes = api.scenes(), now = scenes.filter((s) => s.pos <= at).at(-1);
  const scene = now && [now.place, now.time].filter(Boolean).join(', ');
  $('#ed-where').textContent = [cur?.name, scene].filter(Boolean).join(' · ');
  $('#ed-where').disabled = !scenes.length;
  const hour = now?.time ? readHead(now.time).hour : null;
  $('#ed-ep').style.setProperty('--tint', hour == null ? '#20242c' : LIGHT.find(([until]) => hour < until)[1]);
}
function tools(api, docChanged) {
  const kind = api.kind();
  document.querySelectorAll('[data-do="subtext"]').forEach((b) => { b.setAttribute('aria-pressed', String(api.subtext())); b.disabled = !['narration', 'small', 'speech'].includes(kind); });
  $('[data-do="undo"]').disabled = !api.canUndo(); $('[data-do="redo"]').disabled = !api.canRedo();
  const loud = kind === 'sound' || kind === 'sfx';
  $('#kind-now').textContent = LABEL[kind] || 'Prose';
  document.querySelectorAll('#menu-text [data-kind]').forEach((b) => (b.dataset.kind === kind ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
  $('#menu-text [data-sub]').toggleAttribute('aria-current', loud);
  document.querySelectorAll('#ed-rail [data-mark]').forEach((b) => b.setAttribute('aria-pressed', String(api.marked(b.dataset.mark))));
  // Italics are for upright words: where the words are italic already, stress is Bold.
  $('#ed-rail [data-mark="em"]').disabled = ['narration', 'small', 'large', 'verse', 'sfx'].includes(kind);
  if (cur) where(api);
  if (docChanged) changed(true);
}
/** One list at a time: opening one puts the others away. */
function shutAll(but) {
  document.querySelectorAll('.ed-menu').forEach((m) => { if (m !== but) { m.hidden = true; m.previousElementSibling?.setAttribute('aria-expanded', 'false'); } });
  document.querySelectorAll('.sub-wrap.sub-on').forEach((w) => { w.classList.remove('sub-on'); w.firstElementChild.setAttribute('aria-expanded', 'false'); });
  for (const [id, by] of [['#ed-details', null], ['#ed-scenes', '#ed-where']]) if ($(id) !== but) { $(id).hidden = true; if (by) $(by).setAttribute('aria-expanded', 'false'); }
}
function listScenes() {
  const at = page.view.state.selection.from, scenes = page.scenes(), now = scenes.filter((s) => s.pos <= at).at(-1);
  $('#ed-scenes').replaceChildren(...scenes.map((sc, i) => {
    const b = el('button', { type: 'button' }, el('span', { textContent: String(i + 1) }), el('span', { textContent: [sc.place, sc.time].filter(Boolean).join(', ') || 'Scene Heading' }));
    if (sc === now) b.setAttribute('aria-current', 'true');
    b.onclick = () => { shutAll(null); page.goto(sc.pos); };
    return b;
  }));
}
function menus() {
  document.querySelectorAll('[data-menu]').forEach((b) => {
    const menu = $(`#menu-${b.dataset.menu}`);
    b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
    b.onmousedown = (ev) => ev.preventDefault();
    b.onclick = () => { shutAll(menu); menu.hidden = !menu.hidden; b.setAttribute('aria-expanded', String(!menu.hidden)); };
  });
  const toggle = (drop, by, fill) => { $(by).onmousedown = (ev) => ev.preventDefault(); $(by).onclick = () => { const d = $(drop); shutAll(d); d.hidden = !d.hidden; $(by).setAttribute('aria-expanded', String(!d.hidden)); if (!d.hidden) fill?.(); }; };
  toggle('#ed-scenes', '#ed-where', listScenes);
  // Publishing and deleting cannot be taken back, so each is held rather than clicked (a misclick on Preview's neighbour published a scene).
  const saveBtn = $('#save');
  saveBtn.onclick = () => { if (!publishing()) save(); };
  hold(saveBtn, () => { if (publishing()) save(); });
  hold($('#ed-bar [data-do="remove"]'), () => { if (cur?.dirty) dropDraft(); else remove(); });
  $('#open-q').oninput = () => listOpen($('#open-q').value);
  for (const b of document.querySelectorAll('#open-sort button')) b.onclick = () => {
    order = b.dataset.sort;
    for (const o of document.querySelectorAll('#open-sort button')) o.setAttribute('aria-pressed', String(o === b));
    listOpen($('#open-q').value);
  };
  document.querySelectorAll('.ed-fields').forEach((box) => { box.oninput = (ev) => { if (ev.target.id === 'f-title') fit(); changed(); }; });
  // A title is one line of words: Enter goes to the page.
  $('#f-title').onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); page.focus(); } };
  $('#f-series').onchange = () => {
    const s = seriesOf($('#f-series').value);
    cur.newSeries = $('#f-series').value === NEW ? $('#f-new-series').value : '';
    // A story in someone's arc is theirs unless the byline says otherwise: the owner is named first.
    if (s?.owner && !document.querySelector('#f-authors [data-id]')) drawAuthors([s.owner]);
    // A new episode in a series that is numbered is the next one: the latest season, and the number after its last.
    // Numbers the writer typed are left alone; the ones put here follow the series as it is changed.
    const typed = `${$('#f-season').value}/${$('#f-episode').value}`;
    if (!cur.was && (typed === '/' || typed === cur.numbered)) {
      const own = data.episodes.filter((e) => e.series === s?.id && e.episode != null), season = Math.max(0, ...own.map((e) => e.season));
      const next = own.length ? [season, Math.max(...own.filter((e) => e.season === season).map((e) => e.episode)) + 1] : ['', ''];
      $('#f-season').value = next[0]; $('#f-episode').value = next[1]; cur.numbered = `${next[0]}/${next[1]}`;
    }
    drawFacts();
    if ($('#f-series').value === NEW) $('#f-new-series').focus();
  };
  $('#f-new-series').oninput = () => { cur.newSeries = $('#f-new-series').value; drawFacts(); changed(); };
  const banner = async (f) => { try { cur.banner = await stage(f, 'banner'); drawPics(); changed(); } catch (e) { note(e.message, true); } };
  for (const [box, kind] of [[$('#f-banner'), 'banner'], [$('#f-still'), 'still']]) box.onclick = async (ev) => {
    const what = ev.target.closest('button')?.dataset.pic;
    if (!what) return;
    if (what === 'remove') { if (kind === 'banner') cur.banner = null; else cur.still = null; }
    else if (what === 'pick') { const src = await pickPicture($('#f-series').value); if (!src) return; cur.still = { src }; }
    else if (kind === 'banner') { const src = await choosePicture('banner'); if (!src) return; cur.banner = src; }
    else { const f = await chooseFile($('#pick-image')); if (!f) return; try { const p = await prepare(f), name = `still-${hex()}`; cur.still = { ...p, name }; cur.pictures.set(name, { ...p, url: URL.createObjectURL(p.blob), still: true }); } catch (e) { return note(e.message, true); } }
    drawPics();
    changed();
  };
  // A picture dropped on the opening is the banner.
  const open = $('#ed-form');
  open.ondragover = (ev) => { if ([...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); open.classList.add('over-drop'); } };
  open.ondragleave = () => open.classList.remove('over-drop');
  open.ondrop = (ev) => { const f = [...ev.dataTransfer.files].find((x) => x.type.startsWith('image/')); open.classList.remove('over-drop'); if (f) { ev.preventDefault(); banner(f); } };
  if (bound) return;
  document.addEventListener('mousedown', (ev) => {
    if (!$('#ed')) return;
    if (!ev.target.closest?.('.drop-wrap, .drop, #ed-where')) shutAll(null);
    // A press on a tool leaves the caret and what is selected where they are.
    if (ev.target.closest?.('.ed-ui button:not([data-menu])') && !ev.target.closest('.ed-desk')) ev.preventDefault();
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && $('#ed')) shutAll(null); });
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest?.('.ed-ui button');
    if (!b || !page || !$('#ed') || b.dataset.hold != null) return;
    // A row with an arrow opens the list beside it.
    if (b.hasAttribute('data-sub')) { const w = b.parentElement, on = !w.classList.contains('sub-on'); w.parentElement.querySelectorAll('.sub-wrap.sub-on').forEach((o) => o.classList.remove('sub-on')); w.classList.toggle('sub-on', on); b.setAttribute('aria-expanded', String(on)); return; }
    if (b.closest('.ed-menu')) shutAll(null);
    if (b.dataset.mark) page.mark(b.dataset.mark);
    else if (b.dataset.kind) page.setKind(b.dataset.kind);
    else if (b.dataset.insert === 'picture') { const src = await choosePicture(); if (src) page.insert('picture', { src }); }
    else if (b.dataset.insert === 'paper') page.insert('paper', { kind: b.dataset.paper });
    else if (b.dataset.insert) page.insert(b.dataset.insert);
    else if (b.dataset.do === 'subtext') page.setSubtext();
    else if (b.dataset.do === 'undo') page.undo();
    else if (b.dataset.do === 'redo') page.redo();
    else if (b.dataset.do === 'desk') leave().then(desk);
    else if (b.dataset.do === 'new') leave().then((ok) => ok && fresh());
    else if (b.dataset.do === 'import') importFile();
    else if (b.dataset.do === 'download') download();
    else if (b.dataset.do === 'remove') { if (cur?.dirty) dropDraft(); else remove(); }
    else if (b.dataset.do === 'preview') preview(!document.documentElement.classList.contains('previewing'));
    else if (b.dataset.do === 'live') leave().then((ok) => ok && sessionSetup());
  });
  addEventListener('beforeunload', () => { if (cur?.dirty) leave(); });
}

/* ---------- the desk: what can be opened, as a ledger ---------- */
const code = (e) => (e.episode != null ? `S${e.season}E${e.episode}` : '');
function ledger(box, heading, rows) {
  if (!rows.length) { box.replaceChildren(); return; }
  box.replaceChildren(...(heading ? [el('h2', { textContent: heading })] : []), el('div', { className: 'desk-rows' }, ...rows.map((r) => {
    const b = el('button', { type: 'button', className: 'drow' }, el('span', { className: 'num', textContent: r.code || '' }), el('span', { className: 'name', textContent: r.title }), el('span', { textContent: r.series || '' }), el('span', { className: 'num', textContent: r.state || '' }));
    b.onclick = r.go;
    return b;
  })));
}
/** Shows the desk in place of an episode. */
async function desk() {
  cur = null;
  document.documentElement.classList.remove('editing', 'live-setup', 'previewing');
  $('#ed-open').hidden = true; $('#ed-bar').hidden = true; $('#ed-rail').hidden = true;
  $('#ed-desk').hidden = false;
  $('#open-q').value = '';
  scrollTo(0, 0);
  const day = (at) => { const t = new Date(at); return `${t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; };
  // Last touched: saved or opened, whichever is later.
  const touched = (d) => Math.max(d.at || 0, d.opened || 0);
  const kept = (await drafts.all() || []).sort((a, b) => touched(b) - touched(a));
  ledger($('#desk-drafts'), 'Drafts', kept.map((d) => ({ code: code(d.front), title: d.front.title || 'Untitled', series: seriesOf(d.front.series)?.name || d.newSeries || '', state: day(touched(d)), go: () => openDraft(d) })));
  listOpen('');
  const { mine } = await liveNow($('#desk-live'));
  if ($('#ed-desk').hidden) return;
  // This person's sessions that are not running: kept until one is made an episode or deleted, and apart from the drafts.
  ledger($('#desk-sessions'), 'Sessions', mine.filter((r) => r.ended).map((r) => ({ code: code(r), title: r.title, series: r.name || '', state: 'Ended', go: () => { location.href = `${url('/editor/')}?live=${r.id}`; } })));
}
/**
 * The sessions being written now, at the head of the editor's page for anyone (Kirin, 8 December 2026: "display it at the
 * top of editor list as a live event that's watchable for everyone"): each with its banner, title and series, Watch, and
 * Write for one of its writers. Answers what the server said.
 */
async function liveNow(box) {
  box.replaceChildren();
  if (!LIVE) return { live: [], mine: [] };
  const found = await import('./live.js').then((m) => m.sessions()).catch(() => ({ live: [], mine: [] }));
  if (!box.isConnected) return found;
  box.replaceChildren(...found.live.map((r) => {
    const writes = found.mine.some((m) => m.id === r.id), banner = r.banner?.startsWith('live:') ? `${LIVE}/live/${r.id}/picture/${r.banner.slice(5)}` : r.banner ? url(r.banner) : '';
    const watch = el('a', { className: `tool ${writes ? 'line' : 'primary'}`, href: `${url('/live/')}?id=${r.id}`, textContent: 'Watch' });
    const write = writes ? el('a', { className: 'tool primary', href: `${url('/editor/')}?live=${r.id}`, textContent: 'Write' }) : null;
    return el('article', { className: 'live-event ed-ui' }, banner ? el('img', { src: banner, alt: '', loading: 'lazy' }) : el('span', { className: 'no-pic' }),
      el('div', { className: 'ev-words' }, el('span', { className: 'live-dot', textContent: 'Live' }), el('b', { textContent: r.title }), el('span', { className: 'ev-sub', textContent: [r.name, code(r)].filter(Boolean).join(' · ') })),
      el('p', { className: 'ev-acts' }, watch, write));
  }));
  return found;
}
/**
 * The episodes a person may open: the ones whose title or series holds what is typed. Their own come first (the ones they
 * could change as a writer of their nation), and whatever else they may change (an overseer's case) sits below.
 */
let order = 'new';
function listOpen(q) {
  const want = plain(q.trim());
  const name = (e) => seriesOf(e.series)?.name || e.series;
  const inStory = (a, b) => `${name(a)} ${code(a)}`.localeCompare(`${name(b)} ${code(b)}`, 'en', { numeric: true }) || a.title.localeCompare(b.title);
  const byPosted = (a, b) => String(a.posted || '').localeCompare(String(b.posted || ''));
  const sorts = { new: (a, b) => byPosted(b, a) || inStory(b, a), old: (a, b) => byPosted(a, b) || inStory(a, b), series: inStory };
  const found = data.episodes.filter((e) => mayEdit(scope, e, seriesOf(e.series)))
    .filter((e) => !want || plain(e.title).includes(want) || plain(`${name(e)} ${code(e)}`).includes(want))
    .sort(sorts[order]);
  const own = (e) => mayEdit({ role: 'writer', nations: scope.nations }, e, seriesOf(e.series));
  const mine = found.filter(own), others = found.filter((e) => !own(e));
  const date = (p) => p ? new Date(`${p}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const rows = (list) => list.map((e) => ({ code: code(e), title: e.title, series: name(e), state: date(e.posted), go: () => open(e.id) }));
  const box = $('#open-list');
  const part = (heading, list) => { const div = el('div'); ledger(div, heading, rows(list)); return div; };
  // Headed only where there are two lists to tell apart.
  const split = scope.nations.length && data.episodes.some((e) => mayEdit(scope, e, seriesOf(e.series)) && !own(e));
  $('#open-head').textContent = split ? 'My Episodes' : 'Episodes';
  box.replaceChildren(...(split ? [part('', mine), part('Other Episodes', others)] : [part('', found)]));
  if (!found.length) box.replaceChildren(el('p', { className: 'desk-none', textContent: 'None' }));
}

/* ---------- opening, saving, taking down ---------- */
/** Before what is on the desk is put away: unsaved work is kept as a draft, so nothing is asked and nothing is lost. */
async function leave() {
  if (cur?.dirty) { clearTimeout(timer); await drafts.put({ key: cur.key, at: Date.now(), was: cur.was, front: collect(), blocks: page.blocks(), newSeries: cur.newSeries, dates: cur.dates, made: cur.made, session: cur.session, pictures: [...cur.pictures].map(([name, p]) => ({ name, type: p.type, blob: p.blob })), still: cur.still?.src ? { src: cur.still.src } : cur.still ? { name: cur.still.name, type: cur.still.type, blob: cur.still.blob } : null }); }
  return true;
}
function put({ was = null, front = {}, blocks = [], pictures = [], still = null, newSeries = '', key, dirty = false, dates = false, made = [], session: setup = false, live = null }) {
  preview(false);
  for (const p of cur?.pictures?.values() || []) URL.revokeObjectURL(p.url);
  cur = { was, front, pictures: new Map(pictures.map((p) => [p.name, { blob: p.blob, type: p.type, url: URL.createObjectURL(p.blob) }])), still, newSeries, key: key || was || `new:${hex()}${hex()}`, dirty, banner: front.banner || null, dates, roster: [], made: [...made], session: setup, live };
  // The episode takes the desk's place, and the bar becomes its own.
  $('#ed-desk').hidden = true; $('#ed-open').hidden = false; $('#ed-bar').hidden = false; $('#ed-rail').hidden = false;
  document.documentElement.classList.add('editing');
  // A session being set up shows its opening alone; one being written in shows its opening to be read, not set.
  document.documentElement.classList.toggle('live-setup', setup);
  $('#ed-form').inert = !!live;
  if (!live) { castBox = null; onCast = null; }
  // Its cast: the one it was saved with, and whoever else speaks in it.
  page.load(castOf(front, blocks));
  fill(front);
  drawCast();
  state(dirty ? 'Draft' : was ? 'Saved' : '');
  removable();
  const saveBtn = $('#save');
  saveBtn.textContent = setup ? 'Start Session' : data.dev && !SERVER ? 'Save' : 'Hold To Publish';
  saveBtn.classList.toggle('hold', publishing(setup));
  localStorage.setItem('aa:editor-last', cur.key);
  scrollTo(0, 0);
}
function fresh() {
  const own = scope.nations[0];
  put({ front: { authors: own ? [own] : [], tags: [] } });
  page.focus();
}
/**
 * A live session is set up as its episode is (Kirin, 8 December 2026: "the host should be setting the episode details up
 * before the live session begins"): the opening, with its series, number, title, banner and authors, and Start Session
 * where Save is. Whoever has an account among the authors writes in it.
 */
function sessionSetup() {
  if (!LIVE) return note('Server Required', true);
  const own = scope.nations[0];
  put({ front: { authors: own ? [own] : [], tags: [] }, session: true });
  $('#f-title').focus();
}
async function startSession() {
  const front = collect(), fresh = $('#f-series').value === NEW;
  if (!front.series) return need(fresh ? '#f-new-series' : '#f-series', fresh ? 'Series Name Required' : 'Series Required');
  if (!front.title) return need('#f-title', 'Title Required');
  const me = lower(session()?.login || '');
  const writers = [...new Set(front.authors.map((n) => data.accounts[n]).filter((login) => login && lower(login) !== me))];
  const banner = front.banner?.startsWith('staged:') ? front.banner.slice(7) : null;
  // A session has no cast, and when it is set is read from what gets written.
  const { roster, as, ic_dates, set_from, set_to, ...rest } = front;
  const body = { series: fresh ? '' : front.series, name: fresh ? $('#f-new-series').value.trim() : '', title: front.title, writers, front: { ...rest, banner: banner ? `live:${banner}` : front.banner } };
  const button = $('#save');
  button.disabled = true; state('Starting');
  try {
    const id = await (await import('./live.js')).open(body, banner ? [{ name: banner, ...cur.pictures.get(banner) }] : []);
    clearTimeout(timer); cur.dirty = false; await drafts.drop(cur.key);
    const q = new URLSearchParams(location.search); q.set('live', id);
    location.href = `${location.pathname}?${q}`;
  } catch (e) { state(''); note(e.message, true); button.disabled = false; }
}
function openDraft(d) { drafts.put({ ...d, opened: Date.now() }); put({ was: d.was, front: d.front, blocks: d.blocks, pictures: d.pictures || [], still: d.still, newSeries: d.newSeries, key: d.key, dirty: true, dates: d.dates, made: d.made || [], session: !!d.session }); }
async function open(id) {
  const draft = await drafts.get(id);
  if (draft) { openDraft(draft); note('Draft Open'); return; }
  try {
    const { text } = await send(`file?id=${encodeURIComponent(id)}`);
    const { front, blocks } = read(text, { media: data.media, attendees: data.attendees, kinds: data.kinds, path: `${id}.md` });
    // When it is set is the text's own unless it was given by hand: it is by hand where the two differ.
    const said = details(blocks), dates = !!front.ic_dates?.length && JSON.stringify(front.ic_dates) !== JSON.stringify(said.ic_dates || []);
    put({ was: id, front, blocks, dates });
  } catch (e) { note(e.message, true); }
}
/** Publishing goes to the live site: that is the Save that is held. A save on the dev server and a session's start are clicked. */
const publishing = (setup = !!cur?.session) => !setup && !(data.dev && !SERVER);
async function save() {
  if (!cur) return;
  if (cur.session) return startSession();
  const front = collect(), blocks = page.blocks();
  if (!front.series) return need('#f-series', 'Series Required');
  if (!front.title) return need('#f-title', 'Title Required');
  const id = `${front.series}/${episodeSlug(front)}`, fix = (src) => (src?.startsWith('staged:') ? `/media/${id}/${src.slice(7)}.webp` : src);
  const used = new Set([front.banner, ...blocks.filter((b) => b.type === 'picture').map((b) => b.src), ...(front.roster || []).map((e) => e.face)].filter((s) => s?.startsWith('staged:')).map((s) => s.slice(7)));
  // The characters made for this episode who speak in it go to the site with it.
  const speaks = new Set(cur.roster.filter((e) => names(spoken()).includes(e.name)).map((e) => e.is || e.name)), born = cur.made.filter((p) => speaks.has(p.name));
  const body = {
    ...(born.length ? { characters: born.map(({ name, bracket }) => ({ name, bracket })) } : {}),
    was: cur.was, front: { ...front, banner: fix(front.banner), ...(front.roster ? { roster: front.roster.map((e) => (e.face ? { ...e, face: fix(e.face) } : e)) } : {}) }, blocks: blocks.map((b) => (b.type === 'picture' ? { ...b, src: fix(b.src) } : b)),
    pictures: await Promise.all([...used].map(async (name) => ({ name, type: cur.pictures.get(name).type, data: await base64(cur.pictures.get(name).blob) }))),
    ...(cur.newSeries ? { series: { name: cur.newSeries.trim() } } : {}),
    ...(cur.still?.src ? { still: { src: cur.still.src } } : cur.still ? { still: { name: cur.still.name, type: cur.still.type, data: await base64(cur.still.blob) } } : {}),
  };
  const button = $('#save');
  button.disabled = true; state('Saving');
  // On the dev server a save changes the site's own files, and the page is loaded again before the answer comes back:
  // what is being saved is noted, so the page that comes back opens it as saved (start, below).
  sessionStorage.setItem('aa:editor-saving', JSON.stringify({ key: cur.key, id }));
  try {
    const out = await send('save', body), from = cur.was ? `/media/${cur.was}/` : null, to = `/media/${out.id}/`;
    await drafts.drop(cur.key);
    const moved = (src) => (from && from !== to && src?.startsWith(from) ? to + src.slice(from.length) : src);
    // What was saved is what is on the desk now: its pictures at their own addresses, and its place in the lists.
    const entry = { id: out.id, title: front.title, series: front.series, season: front.season ?? null, episode: front.episode ?? null, authors: front.authors, posted: data.episodes.find((e) => e.id === cur.was)?.posted || cur.front.posted || new Date().toISOString().slice(0, 10) };
    data.episodes = [...data.episodes.filter((e) => e.id !== cur.was && e.id !== out.id), entry];
    if (cur.newSeries && !seriesOf(front.series)) data.series.push({ id: front.series, name: cur.newSeries.trim(), kind: 'side', owner: front.authors[0] || null });
    const sel = page.view.state.selection.anchor, previewing = document.documentElement.classList.contains('previewing');
    // The characters that went with it are the site's now.
    if (born.length) { data.cast.push(...born); all = index(data.cast, data.labels); }
    put({ was: out.id, front: { ...body.front, banner: moved(body.front.banner), ...(body.front.roster ? { roster: body.front.roster.map((e) => (e.face ? { ...e, face: moved(e.face) } : e)) } : {}) }, blocks: body.blocks.map((b) => (b.type === 'picture' ? { ...b, src: moved(b.src) } : b)), dates: cur.dates, made: cur.made.filter((p) => !born.includes(p)) });
    try { page.view.dispatch(page.view.state.tr.setSelection(page.view.state.selection.constructor.near(page.view.state.doc.resolve(Math.min(sel, page.view.state.doc.content.size))))); } catch { /* the caret stays at the top */ }
    state(data.dev && !SERVER ? 'Saved' : 'Published');
    if (previewing) preview(true);
    note(data.dev && !SERVER ? 'Saved' : 'Published');
  } catch (e) { state('Unsaved'); note(e.message, true); }
  sessionStorage.removeItem('aa:editor-saving');
  button.disabled = false;
}
/** Delete, on the bar, says what it will delete: the draft where there is one, else the episode; with neither it is off. */
function removable() {
  const b = $('#ed-bar [data-do="remove"]');
  if (!b) return;
  const what = cur?.dirty ? 'Delete Draft' : cur?.was ? 'Delete Episode' : 'Delete';
  b.title = `Hold To ${what}`;
  b.disabled = !cur?.dirty && !cur?.was; b.setAttribute('aria-label', `Hold To ${what}`);
}
/** Preview: the page as a reader will have it, nothing on it to change, until Preview is pressed again or the episode is left. */
function preview(on) {
  document.documentElement.classList.toggle('previewing', on);
  $('#ed-bar [data-do="preview"]')?.setAttribute('aria-pressed', String(on));
  page?.preview(on);
  // The opening cannot be changed in a preview; afterwards it is as it was (a live session's stays shut).
  const form = $('#ed-form');
  if (form && on && !('wasInert' in form.dataset)) { form.dataset.wasInert = String(form.inert); form.inert = true; }
  if (form && !on && 'wasInert' in form.dataset) { form.inert = form.dataset.wasInert === 'true'; delete form.dataset.wasInert; }
  if (on) scrollTo({ top: 0 });
}
async function remove() {
  if (!cur?.was) return;
    try {
    await send('delete', { id: cur.was });
    await drafts.drop(cur.key);
    data.episodes = data.episodes.filter((e) => e.id !== cur.was);
    cur.dirty = false; desk(); note('Deleted');
  } catch (e) { note(e.message, true); }
}
/** The draft on the desk is thrown away: the published episode comes back, or an empty page. */
async function dropDraft() {
  if (!cur) return;
  await drafts.drop(cur.key);
  const was = cur.was; cur.dirty = false;
  if (was) open(was); else desk();
}
function download() {
  const front = collect(), text = fileText({ ...front, posted: cur.front.posted || new Date().toISOString().slice(0, 10) }, page.blocks());
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: `${episodeSlug(front) || 'episode'}.md` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** A file from the writer's own machine: an episode file opens as it is, plain text is read as a posted story. */
async function importFile() {
  const f = await chooseFile($('#pick-file'));
  if (!f) return;
  const text = await f.text();
  // The pictures uploaded on the desk so far, by name, before it is put away (they go with it).
  const had = new Map([...(cur?.pictures || [])].map(([name, p]) => [name, { name, type: p.type, blob: p.blob }]));
  // And what else the desk holds that the file cannot: the characters made here and not yet published, the series being made, the series' still.
  const desk = cur ? { made: [...cur.made], newSeries: cur.newSeries, series: collect().series, still: cur.still } : null;
  await leave();
  try {
    if (/^---\n[\s\S]*?\n---/.test(text)) {
      const { front, blocks } = read(text, { media: data.media, attendees: data.attendees });
      const { pictures, lost } = await carried(front, blocks, had);
      const said = details(blocks), dates = !!front.ic_dates?.length && JSON.stringify(front.ic_dates) !== JSON.stringify(said.ic_dates || []);
      // A series the file names that is not the site's yet is the one being made on the desk, or else is made from its name.
      const have = data.series.some((s) => s.id === front.series);
      const newSeries = have || !front.series ? '' : desk?.newSeries && slug(desk.newSeries) === front.series ? desk.newSeries : front.series.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      // Characters made here and not yet published stay made; so does anyone the file's cast has that the site does not know.
      const used = new Set([...(front.roster || []).map((e) => e.is || e.name), ...blocks.filter((b) => b.type === 'speech' && b.speaker).map((b) => b.speaker)]);
      const made = (desk?.made || []).filter((m) => used.has(m.name));
      for (const e of front.roster || []) if (!e.is && !made.some((m) => m.name === e.name) && !data.cast.some((c) => c.name === e.name)) made.push({ name: e.name, bracket: e.bracket });
      const still = desk?.still && desk.series === front.series ? desk.still : null;
      put({ front, blocks: lost.images ? blocks.filter((b) => !(b.type === 'picture' && b.src?.startsWith('staged:') && !pictures.some((p) => `staged:${p.name}` === b.src))) : blocks, pictures, still, newSeries, made, dates, dirty: true });
      if (lost.faces.length || lost.images || lost.banner) note([lost.faces.length ? `Faces Missing: ${lost.faces.join(', ')}` : '', lost.images ? `Images Missing: ${lost.images}` : '', lost.banner ? 'Banner Missing' : ''].filter(Boolean).join('. '), true);
    }
    else { const { textToBlocks } = await import('./view.js'); put({ front: { authors: scope.nations.slice(0, 1), tags: [], title: f.name.replace(/\.\w+$/, '') }, blocks: textToBlocks(text, known, exact), dirty: true }); }
    changed();
  } catch { note('Unreadable File', true); }
}
/**
 * An episode file names the pictures uploaded for it (staged:<name>) but cannot hold them, so an imported one takes them
 * from where they are kept: the episode that was on the desk, else any draft, matched by name (Kirin, 11 December 2026,
 * through the NICHIRIN session: importing an episode cleared the faces uploaded for it). A face found nowhere is taken off
 * its character and an image found nowhere is taken out, and the writer is told which.
 */
async function carried(front, blocks, had) {
  const want = new Set([front.banner, ...(front.roster || []).map((e) => e.face), ...blocks.filter((b) => b.type === 'picture').map((b) => b.src)].filter((s) => s?.startsWith('staged:')).map((s) => s.slice(7)));
  const found = new Map([...had].filter(([name]) => want.has(name)));
  for (const name of want) if (!found.has(name)) { const p = await kept.get(name); if (p?.blob) found.set(name, { name, type: p.type, blob: p.blob }); }
  if ([...want].some((name) => !found.has(name))) for (const d of (await drafts.all()) || []) for (const p of d.pictures || []) if (want.has(p.name) && !found.has(p.name) && p.blob) found.set(p.name, { name: p.name, type: p.type, blob: p.blob });
  for (const p of found.values()) kept.put(p.name, p);   // whatever was found is kept for good
  const lost = { faces: [], images: 0, banner: false };
  if (front.banner?.startsWith('staged:') && !found.has(front.banner.slice(7))) { lost.banner = true; delete front.banner; }
  for (const e of front.roster || []) if (e.face?.startsWith('staged:') && !found.has(e.face.slice(7))) { lost.faces.push(e.is ? `${e.name} (${e.is})` : e.name); delete e.face; }
  lost.images = blocks.filter((b) => b.type === 'picture' && b.src?.startsWith('staged:') && !found.has(b.src.slice(7))).length;
  return { pictures: [...found.values()], lost };
}

/* ---------- starting ---------- */
export async function start() {
  const root = $('#ed');
  if (!root) { page?.destroy(); page = null; cur = null; return; }
  data = JSON.parse($('#ed-data').textContent);
  all = index(data.cast, data.labels); ix = index([], data.labels);
  const s = session(), dev = data.dev && !SERVER;
  // Who this is. On this machine the dev server saves as the overseer; on the site the server says.
  // The dev server is the overseer's own machine, signed in or not (OVERSEERS, server/wrangler.toml).
  scope = dev ? { role: 'overseer', nations: scopeOf(s?.login || 'auroruse', data.accounts).nations } : { role: 'reader', nations: [] };
  if (!dev && s && SERVER) { try { scope = await send('me'); } catch { /* a reader */ } }
  const shut = $('#ed-shut'), who = $('#desk');
  if (scope.role === 'reader') {
    // The editor is shut to this person: who is signed in, or Sign In.
    if (s) who.replaceChildren(el('span', { className: 'who', textContent: s.login }), el('span', { textContent: standing(s.login).label }));
    else { const go = el('button', { type: 'button', className: 'signin', textContent: 'Sign In' }); go.onclick = signIn; who.replaceChildren(go); }
    liveNow($('#shut-live'));
    return;
  }
  shut.hidden = true;
  page?.destroy();
  page = make($('#pm'), { blocks: [], onChange: tools, people, known, resolve, exact, spoken, tag: (name, tag) => tagOf(cast(), name, tag), face, onSpeaker, pasted, show, choosePicture: () => choosePicture(), addPicture: (f) => stage(f).catch((e) => { note(e.message, true); return null; }) });
  if (data.dev) window.__desk = { page, get cur() { return cur; }, collect, save, open, stage, fresh, remove };   // for trying things from the console
  menus(); dressAll();
  if (!bound) { bound = true; document.addEventListener('astro:before-swap', () => { document.documentElement.classList.remove('editing', 'live-setup'); }); }

  // A live session's address opens the session; an episode's opens that episode; else what was last on the desk, or a new one.
  const q = new URLSearchParams(location.search);
  if (q.get('live')) { fresh(); import('./live.js').then((m) => m.join(q.get('live'), { data, note, page, put, show, ask, staged: (name) => cur?.pictures.get(name) || null,
    cast: { into(box) { castBox = box; drawCast(); }, get: () => ({ cast: cur?.roster || [], made: cur?.made || [] }), watch(fn) { onCast = fn; } } })).catch(() => note('Server Required', true)); return; }
  // The page was loaded again in the middle of a save (the dev server does that): if the episode is there, it was saved.
  const saving = JSON.parse(sessionStorage.getItem('aa:editor-saving') || 'null');
  sessionStorage.removeItem('aa:editor-saving');
  if (saving) {
    // The text is the last thing a save writes, so it is waited for a little while.
    state('Saving');
    let there = null;
    for (let i = 0; i < 24 && !there; i++) { there = await send(`file?id=${encodeURIComponent(saving.id)}`).catch(() => null); if (!there) await new Promise((r) => setTimeout(r, 500)); }
    if (there) {
      await drafts.drop(saving.key); await drafts.drop(saving.id);
      const { front } = read(there.text, {});
      if (!data.episodes.some((e) => e.id === saving.id)) data.episodes.push({ id: saving.id, title: front.title, series: front.series, season: front.season ?? null, episode: front.episode ?? null, authors: front.authors || [], posted: front.posted || '' });
      await open(saving.id); note('Saved'); return;
    }
    const kept = await drafts.get(saving.key);
    if (kept) { openDraft(kept); note('Save Failed', true); return; }
  }
  // An episode's address opens that episode; with none, the desk.
  const want = q.get('open');
  if (want) history.replaceState(history.state, '', location.pathname);
  if (want && data.episodes.some((e) => e.id === want && mayEdit(scope, e, seriesOf(e.series)))) return open(want);
  desk();
}
