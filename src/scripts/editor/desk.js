// The editor's desk (DESIGN.md section 5): the tool row, the details beside the page, opening and saving an episode, the
// pictures added to it, and the draft kept in the browser while it is being written. The page itself is view.js.
import { make } from './view.js';
import { LABEL } from './schema.js';
import { read, details, file as fileText } from '../../lib/script.mjs';
import { scopeOf, mayEdit, mayAdd, maySet, slug, episodeSlug } from '../../lib/rules.mjs';
import { session, standing, signIn } from '../account.js';
import { SERVER } from '../../lib/server.mjs';
import { url } from '../../lib/base.mjs';
import { span } from '../../lib/dates.mjs';

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids.filter((k) => k != null)); return node; };
const hex = () => Math.random().toString(16).slice(2, 8).padEnd(6, '0');
const NEW = '+new';

let data, scope, page, cur, timer = 0, bound = false;
// cur: the episode on the desk. { was, front, pictures: Map(name -> { blob, type, url }), still, newSeries, key, dirty, dates }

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
/** A question over the page, answered by one of two buttons. */
function ask(text, yes, no = 'Cancel') {
  return new Promise((done) => {
    const a = el('button', { type: 'button', className: 'primary', textContent: yes }), b = el('button', { type: 'button', textContent: no });
    const box = el('div', { className: 'ed-ask' }, el('div', { className: 'ed-ask-box' }, el('p', { textContent: text }), el('p', { className: 'ed-ask-row' }, b, a)));
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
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
  if (!r) throw new Error('The server could not be reached');
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((out.errors || [out.error || 'That could not be done']).join('. '));
  return out;
}

/* ---------- drafts, kept in the browser ---------- */
const db = () => new Promise((done, fail) => { const r = indexedDB.open('aa-editor', 1); r.onupgradeneeded = () => r.result.createObjectStore('drafts', { keyPath: 'key' }); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
const store = async (mode, run) => { try { const d = await db(); return await new Promise((done, fail) => { const t = d.transaction('drafts', mode), q = run(t.objectStore('drafts')); t.oncomplete = () => done(q?.result); t.onerror = () => fail(t.error); }); } catch { return null; } };
const drafts = { get: (key) => store('readonly', (s) => s.get(key)), all: () => store('readonly', (s) => s.getAll()), put: (v) => store('readwrite', (s) => s.put(v)), drop: (key) => store('readwrite', (s) => s.delete(key)) };
function keep() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!cur?.dirty) return;
    await drafts.put({ key: cur.key, at: Date.now(), was: cur.was, front: collect(), blocks: page.blocks(), newSeries: cur.newSeries, dates: cur.dates,
      pictures: [...cur.pictures].map(([name, p]) => ({ name, type: p.type, blob: p.blob })), still: cur.still ? { name: cur.still.name, type: cur.still.type, blob: cur.still.blob } : null });
    state('Draft Kept'); $('[data-do="drop-draft"]').disabled = false;
    localStorage.setItem('aa:editor-last', cur.key);
  }, 900);
}

/* ---------- pictures ---------- */
/** A chosen picture as what is sent: WebP at most 2560 wide where the browser can make one, else the file as it came. */
async function prepare(f) {
  if (!f.type.startsWith('image/')) throw new Error('That file is not a picture');
  try {
    const bmp = await createImageBitmap(f), w = Math.min(2560, bmp.width), h = Math.round(bmp.height * (w / bmp.width));
    const c = el('canvas', { width: w, height: h });
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((done) => c.toBlob(done, 'image/webp', 0.86));
    if (blob?.type === 'image/webp') return { blob, type: 'image/webp' };
    if (['image/jpeg', 'image/png'].includes(f.type) && f.size < 9_000_000) return { blob: f, type: f.type };
    const jpg = await new Promise((done) => c.toBlob(done, 'image/jpeg', 0.9));
    return { blob: jpg, type: 'image/jpeg' };
  } catch { throw new Error('That picture could not be read'); }
}
async function stage(f, kind = 'image') {
  const p = await prepare(f), name = `${kind}-${hex()}`;
  cur.pictures.set(name, { ...p, url: URL.createObjectURL(p.blob) });
  return `staged:${name}`;
}
const show = (src) => (!src ? '' : src.startsWith('staged:') ? cur.pictures.get(src.slice(7))?.url || '' : url(src));
const chooseFile = (input) => new Promise((done) => { input.value = ''; input.onchange = () => done(input.files[0] || null); input.oncancel = () => done(null); input.click(); });
async function choosePicture(kind = 'image') {
  const f = await chooseFile($('#pick-image'));
  if (!f) return null;
  try { return await stage(f, kind); } catch (e) { note(e.message, true); return null; }
}
const base64 = (blob) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(',')[1]); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });

/* ---------- who speaks ---------- */
const lower = (s) => s.toLowerCase();
/** The names to offer a line at `pos`: who spoke just before the last speaker (lines alternate), then this episode's, this series', then everyone. */
function people(q, pos) {
  const here = [];
  page.view.state.doc.forEach((node, at) => { if (node.type.name === 'speech' && node.attrs.speaker && at < pos) here.push(node.attrs.speaker); });
  const recent = [...new Set(here.reverse())], turn = recent.length > 1 ? [recent[1], recent[0], ...recent.slice(2)] : recent;
  const sid = $('#f-series').value, mine = new Set(scope.nations);
  const rest = data.cast.filter((p) => !recent.includes(p.name)).sort((a, b) => (b.series.includes(sid) - a.series.includes(sid)) || (mine.has(b.nation) - mine.has(a.nation)) || b.n - a.n);
  const all = [...turn.map((name) => data.cast.find((p) => p.name === name) || { name, n: 0 }), ...rest];
  const want = lower(q), hit = (p) => lower(p.name).includes(want) || (p.is && lower(p.is).includes(want));
  const found = want ? [...all.filter((p) => lower(p.name).startsWith(want)), ...all.filter((p) => !lower(p.name).startsWith(want) && hit(p))] : all;
  return found.map((p) => ({ name: p.name, note: p.is ? `As ${p.is}` : data.nations[p.nation] || '' }));
}
const known = (name) => data.cast.some((p) => p.name === name) || page?.blocks().some((b) => b.type === 'speech' && b.speaker === name);

/* ---------- the details beside the page ---------- */
const seriesOf = (id) => data.series.find((s) => s.id === id) || null;
/** What the details say, as an episode's front matter. */
function collect() {
  const sid = $('#f-series').value, fresh = sid === NEW, name = $('#f-new-series').value.trim();
  const num = (id) => { const v = $(id).value.trim(); return v === '' ? null : Number(v); };
  const season = num('#f-season'), episode = num('#f-episode');
  const as = Object.fromEntries([...document.querySelectorAll('#f-cast input')].filter((i) => i.value.trim() && i.value.trim() !== i.dataset.name).map((i) => [i.dataset.name, i.value.trim()]));
  return {
    ...cur.front,
    title: $('#f-title').value.trim(), series: fresh ? slug(name) : sid,
    season: season != null || episode != null ? season ?? 1 : undefined, episode: episode ?? (season != null ? 1 : undefined),
    authors: [...document.querySelectorAll('#f-authors [data-id]')].map((c) => c.dataset.id),
    nation: $('#f-nation').value || undefined,
    tags: [...document.querySelectorAll('#f-tags input:checked')].map((c) => c.value),
    banner: cur.banner || undefined, as: Object.keys(as).length ? as : undefined,
    ...(cur.dates ? {} : { ic_dates: undefined, set_from: undefined, set_to: undefined }),
  };
}
function drawAuthors(ids) {
  const box = $('#f-authors');
  const add = el('select', {}, el('option', { value: '', textContent: 'Add' }), ...Object.entries(data.nations).filter(([id]) => !ids.includes(id)).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => el('option', { value: id, textContent: name })));
  add.setAttribute('aria-label', 'Add an author');
  add.onchange = () => { if (add.value) { drawAuthors([...ids, add.value]); changed(); } };
  box.replaceChildren(...ids.map((id) => {
    const out = el('button', { type: 'button', textContent: 'Remove' });
    out.setAttribute('aria-label', `Remove ${data.nations[id] || id}`);
    out.onclick = () => { drawAuthors(ids.filter((x) => x !== id)); changed(); };
    const chip = el('span', { className: 'chip' }, el('b', { textContent: data.nations[id] || id }), out);
    chip.dataset.id = id;
    return chip;
  }), add);
}
/** The speakers in the text, each with who they are when they speak under another name. */
function drawCast() {
  const box = $('#f-cast'), names = details(page.blocks()).cast, typed = Object.fromEntries([...box.querySelectorAll('input')].map((i) => [i.dataset.name, i.value]));
  if (!names.length) { box.replaceChildren(el('em', { textContent: 'None' })); return; }
  if (names.join('\n') === [...box.querySelectorAll('input')].map((i) => i.dataset.name).join('\n')) return;
  const list = el('datalist', { id: 'cast-names' }, ...data.cast.filter((p) => !p.is).map((p) => el('option', { value: p.name })));
  box.replaceChildren(list, ...names.map((name) => {
    const who = el('input', { type: 'text', placeholder: 'Themself', value: typed[name] ?? cur.front.as?.[name] ?? data.cast.find((p) => p.name === name)?.is ?? '' });
    who.dataset.name = name; who.setAttribute('list', 'cast-names'); who.setAttribute('aria-label', `Who ${name} is`);
    who.oninput = changed;
    return el('label', { className: 'cast-row' }, el('span', { textContent: name, title: name }), who);
  }));
}
function drawPic(box, src, none) {
  const img = $('img', box), em = $('em', box);
  img.hidden = !src; em.hidden = !!src; em.textContent = none;
  if (src) img.src = show(src);
  $('[data-pic="remove"]', box).disabled = !src;
}
/** What follows from the details and the text: the address, when it is set, how long it is, and what may be done. */
function drawFacts() {
  const front = collect(), said = details(page.blocks());
  const id = front.series && (front.title || front.episode != null) ? `${front.series}/${episodeSlug(front)}` : '';
  $('#d-address').textContent = id || 'None';
  const from = cur.dates ? front.set_from : said.set_from, to = cur.dates ? front.set_to : said.set_to;
  $('#d-set').textContent = from ? span(from, to) : 'None';
  $('#d-words').textContent = said.words.toLocaleString('en');
  const s = seriesOf(front.series), code = front.episode != null ? `S${front.season}E${front.episode}` : '';
  $('#ed-where').textContent = [[s?.name || $('#f-new-series').value.trim(), code].filter(Boolean).join(' '), front.title].filter(Boolean).join(' · ') || 'New Episode';
  $('#row-new-series').hidden = $('#f-series').value !== NEW;
  $('#row-still').hidden = !(s && maySet(scope, s, 'cover')) && $('#f-series').value !== NEW;
  drawCast();
}
/** Fills the details from an episode's front matter. */
function fill(front) {
  const open = data.series.filter((s) => mayAdd(scope, s) || s.id === front.series);
  $('#f-series').replaceChildren(el('option', { value: '', textContent: 'Choose' }), ...open.map((s) => el('option', { value: s.id, textContent: s.name })), el('option', { value: NEW, textContent: 'New Series' }));
  $('#f-series').value = cur.newSeries ? NEW : front.series || '';
  $('#f-new-series').value = cur.newSeries || '';
  $('#f-season').value = front.season ?? ''; $('#f-episode').value = front.episode ?? '';
  $('#f-title').value = front.title || '';
  drawAuthors(front.authors || []);
  $('#f-nation').replaceChildren(el('option', { value: '', textContent: 'The Authors’ Own' }), ...Object.entries(data.nations).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => el('option', { value: id, textContent: name })));
  $('#f-nation').value = [].concat(front.nation || [])[0] || '';
  $('#f-tags').replaceChildren(...data.tags.map((t) => { const box = el('input', { type: 'checkbox', value: t, checked: (front.tags || []).includes(t) }); return el('label', {}, box, el('span', { textContent: t })); }));
  $('#f-cast').replaceChildren();
  drawPic($('#f-banner'), cur.banner, 'None');
  drawPic($('#f-still'), cur.still ? `staged:${cur.still.name}` : '', 'Unchanged');
  drawFacts();
}

/* ---------- the tool row ---------- */
function state(text) { const s = $('#ed-state'); if (s) s.textContent = text; }
let facts = 0;
/** Something changed. What follows from the text is worked out a moment after the typing stops. */
function changed(text = false) { if (!cur || document.documentElement.classList.contains('live-on')) return; cur.dirty = true; state('Not Saved'); clearTimeout(facts); if (text) facts = setTimeout(drawFacts, 300); else drawFacts(); keep(); }
function tools(api, docChanged) {
  const kind = api.kind();
  $('#kind-now').textContent = LABEL[kind] || 'Narration';
  document.querySelectorAll('.ed-tools [data-mark]').forEach((b) => b.setAttribute('aria-pressed', String(api.marked(b.dataset.mark))));
  $('[data-do="undo"]').disabled = !api.canUndo(); $('[data-do="redo"]').disabled = !api.canRedo();
  if (docChanged) changed(true);
  if (document.documentElement.classList.contains('live-on')) return;
}
function menus() {
  const once = !bound;
  const shutAll = (but) => document.querySelectorAll('.ed-menu').forEach((m) => { if (m !== but) { m.hidden = true; m.previousElementSibling?.setAttribute('aria-expanded', 'false'); } });
  document.querySelectorAll('.ed-tools [data-menu]').forEach((b) => {
    const menu = $(`#menu-${b.dataset.menu}`);
    b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
    b.onmousedown = (ev) => ev.preventDefault();
    b.onclick = () => { shutAll(menu); menu.hidden = !menu.hidden; b.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden && b.dataset.menu === 'file') { listOpen(''); $('#open-q').value = ''; } };
  });
  if (once) document.addEventListener('mousedown', (ev) => { if (!ev.target.closest?.('.drop-wrap')) document.querySelectorAll('.ed-menu').forEach((m) => { m.hidden = true; }); });
  if (once) document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') document.querySelectorAll('.ed-menu').forEach((m) => { m.hidden = true; }); });
  $('#ed-open').addEventListener('mousedown', (ev) => { if (ev.target.closest('.ed-tools button:not([data-menu])')) ev.preventDefault(); });
  $('#ed-open').addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b || !page) return;
    if (b.closest('.ed-menu') && !b.closest('.menu-list')) shutAll(null);
    if (b.dataset.mark) page.mark(b.dataset.mark);
    else if (b.dataset.kind) page.setKind(b.dataset.kind);
    else if (b.dataset.insert === 'picture') { const src = await choosePicture(); if (src) page.insert('picture', { src }); }
    else if (b.dataset.insert === 'paper') page.insert('paper', { kind: b.dataset.paper });
    else if (b.dataset.insert) page.insert(b.dataset.insert);
    else if (b.dataset.do === 'undo') page.undo();
    else if (b.dataset.do === 'redo') page.redo();
    else if (b.dataset.do === 'new') leave().then((ok) => ok && fresh());
    else if (b.dataset.do === 'import') importFile();
    else if (b.dataset.do === 'download') download();
    else if (b.dataset.do === 'delete') remove();
    else if (b.dataset.do === 'drop-draft') dropDraft();
    else if (b.dataset.do === 'live') import('./live.js').then((m) => m.host({ data, scope, note })).catch(() => note('Live sessions need the server', true));
  });
  $('#save').onclick = save;
  $('#side-toggle').onclick = () => { const open = $('#ed-open').classList.toggle('side-shut'); $('#side-toggle').setAttribute('aria-expanded', String(!open)); };
  $('#open-q').oninput = () => listOpen($('#open-q').value);
  $('#ed-form').addEventListener('input', (ev) => { if (!ev.target.closest('#f-cast')) changed(); });
  $('#f-series').addEventListener('change', () => {
    const s = seriesOf($('#f-series').value);
    cur.newSeries = $('#f-series').value === NEW ? $('#f-new-series').value : '';
    // A story in someone's arc is theirs unless the byline says otherwise: the owner is named first.
    if (s?.owner && !document.querySelector('#f-authors [data-id]')) drawAuthors([s.owner]);
    drawFacts();
  });
  $('#f-new-series').addEventListener('input', () => { cur.newSeries = $('#f-new-series').value; });
  for (const [box, kind] of [[$('#f-banner'), 'banner'], [$('#f-still'), 'still']]) box.onclick = async (ev) => {
    const what = ev.target.closest('button')?.dataset.pic;
    if (!what) return;
    if (what === 'remove') { if (kind === 'banner') cur.banner = null; else cur.still = null; }
    else if (kind === 'banner') { const src = await choosePicture('banner'); if (!src) return; cur.banner = src; }
    else { const f = await chooseFile($('#pick-image')); if (!f) return; try { const p = await prepare(f), name = `still-${hex()}`; cur.still = { ...p, name }; cur.pictures.set(name, { ...p, url: URL.createObjectURL(p.blob), still: true }); } catch (e) { return note(e.message, true); } }
    drawPic($('#f-banner'), cur.banner, 'None'); drawPic($('#f-still'), cur.still ? `staged:${cur.still.name}` : '', 'Unchanged');
    changed();
  };
  if (once) addEventListener('beforeunload', () => { if (cur?.dirty) leave(); });
}
/** The episodes a person may open, under File: the ones whose title or series holds what is typed. */
async function listOpen(q) {
  const want = lower(q.trim()), box = $('#open-list');
  const mine = data.episodes.filter((e) => mayEdit(scope, e, seriesOf(e.series)));
  const kept = (await drafts.all() || []).filter((d) => !d.was).sort((a, b) => b.at - a.at);
  const name = (e) => `${seriesOf(e.series)?.name || e.series}${e.episode != null ? ` S${e.season}E${e.episode}` : ''}`;
  const rows = [
    ...kept.filter((d) => !want || lower(d.front.title || '').includes(want)).map((d) => ({ label: d.front.title || 'Untitled', sub: 'Draft', go: () => leave().then((ok) => ok && openDraft(d)) })),
    ...mine.filter((e) => !want || lower(e.title).includes(want) || lower(name(e)).includes(want)).sort((a, b) => name(a).localeCompare(name(b), 'en', { numeric: true })).map((e) => ({ label: e.title, sub: name(e), go: () => leave().then((ok) => ok && open(e.id)) })),
  ];
  box.replaceChildren(...(rows.length ? rows.slice(0, 400).map((r) => { const b = el('button', { type: 'button' }, el('span', { textContent: r.label }), el('small', { textContent: r.sub })); b.onclick = () => { $('#menu-file').hidden = true; r.go(); }; return b; }) : [el('p', { className: 'menu-none', textContent: 'None' })]));
}

/* ---------- opening, saving, taking down ---------- */
/** Before what is on the desk is put away: unsaved work is kept as a draft, so nothing is asked and nothing is lost. */
async function leave() {
  if (cur?.dirty) { clearTimeout(timer); await drafts.put({ key: cur.key, at: Date.now(), was: cur.was, front: collect(), blocks: page.blocks(), newSeries: cur.newSeries, dates: cur.dates, pictures: [...cur.pictures].map(([name, p]) => ({ name, type: p.type, blob: p.blob })), still: cur.still ? { name: cur.still.name, type: cur.still.type, blob: cur.still.blob } : null }); }
  return true;
}
function put({ was = null, front = {}, blocks = [], pictures = [], still = null, newSeries = '', key, dirty = false, dates = false }) {
  for (const p of cur?.pictures?.values() || []) URL.revokeObjectURL(p.url);
  cur = { was, front, pictures: new Map(pictures.map((p) => [p.name, { blob: p.blob, type: p.type, url: URL.createObjectURL(p.blob) }])), still, newSeries, key: key || was || `new:${hex()}${hex()}`, dirty, banner: front.banner || null, dates };
  page.load(blocks);
  fill(front);
  state(dirty ? 'Draft Kept' : was ? 'Saved' : '');
  $('[data-do="delete"]').disabled = !was; $('[data-do="drop-draft"]').disabled = !dirty;
  $('#save').textContent = data.dev && !SERVER ? 'Save' : 'Publish';
  localStorage.setItem('aa:editor-last', cur.key);
  scrollTo(0, 0);
}
function fresh() {
  const own = scope.nations[0];
  put({ front: { authors: own ? [own] : [], tags: [] } });
  page.focus();
}
function openDraft(d) { put({ was: d.was, front: d.front, blocks: d.blocks, pictures: d.pictures || [], still: d.still, newSeries: d.newSeries, key: d.key, dirty: true, dates: d.dates }); }
async function open(id) {
  const draft = await drafts.get(id);
  if (draft) { openDraft(draft); note('Your unsaved draft of this episode is open. Delete Draft under File goes back to the published one.'); return; }
  try {
    const { text } = await send(`file?id=${encodeURIComponent(id)}`);
    const { front, blocks } = read(text, { media: data.media, attendees: data.attendees, path: `${id.split('/')[1]}.md` });
    // When it is set is the text's own unless it was given by hand: it is by hand where the two differ.
    const said = details(blocks), dates = !!front.ic_dates?.length && JSON.stringify(front.ic_dates) !== JSON.stringify(said.ic_dates || []);
    put({ was: id, front, blocks, dates });
  } catch (e) { note(e.message, true); }
}
async function save() {
  if (!cur) return;
  const front = collect(), blocks = page.blocks();
  if (!front.series) return note('Choose a series', true);
  if (!front.title) return note('Give the episode a title', true);
  const id = `${front.series}/${episodeSlug(front)}`, fix = (src) => (src?.startsWith('staged:') ? `/media/${id}/${src.slice(7)}.webp` : src);
  const used = new Set([front.banner, ...blocks.filter((b) => b.type === 'picture').map((b) => b.src)].filter((s) => s?.startsWith('staged:')).map((s) => s.slice(7)));
  const body = {
    was: cur.was, front: { ...front, banner: fix(front.banner) }, blocks: blocks.map((b) => (b.type === 'picture' ? { ...b, src: fix(b.src) } : b)),
    pictures: await Promise.all([...used].map(async (name) => ({ name, type: cur.pictures.get(name).type, data: await base64(cur.pictures.get(name).blob) }))),
    ...(cur.newSeries ? { series: { name: cur.newSeries.trim() } } : {}),
    ...(cur.still ? { still: { name: cur.still.name, type: cur.still.type, data: await base64(cur.still.blob) } } : {}),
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
    const entry = { id: out.id, title: front.title, series: front.series, season: front.season ?? null, episode: front.episode ?? null, authors: front.authors };
    data.episodes = [...data.episodes.filter((e) => e.id !== cur.was && e.id !== out.id), entry];
    if (cur.newSeries && !seriesOf(front.series)) data.series.push({ id: front.series, name: cur.newSeries.trim(), kind: 'side', owner: front.authors[0] || null });
    const sel = page.view.state.selection.anchor;
    put({ was: out.id, front: { ...body.front, banner: moved(body.front.banner) }, blocks: body.blocks.map((b) => (b.type === 'picture' ? { ...b, src: moved(b.src) } : b)), dates: cur.dates });
    try { page.view.dispatch(page.view.state.tr.setSelection(page.view.state.selection.constructor.near(page.view.state.doc.resolve(Math.min(sel, page.view.state.doc.content.size))))); } catch { /* the caret stays at the top */ }
    state(data.dev && !SERVER ? 'Saved' : 'Published');
    note(data.dev && !SERVER ? 'Saved' : 'Published. It is on the site in a few minutes.');
  } catch (e) { state('Not Saved'); note(e.message, true); }
  sessionStorage.removeItem('aa:editor-saving');
  button.disabled = false;
}
async function remove() {
  if (!cur?.was) return;
  if (!await ask(`Delete ${cur.front.title}? Its text and its pictures are taken off the site.`, 'Delete')) return;
  try {
    await send('delete', { id: cur.was });
    await drafts.drop(cur.key);
    data.episodes = data.episodes.filter((e) => e.id !== cur.was);
    cur.dirty = false; fresh(); note('Deleted');
  } catch (e) { note(e.message, true); }
}
/** The draft on the desk is thrown away: the published episode comes back, or an empty page. */
async function dropDraft() {
  if (!cur || !await ask('Delete this draft? What you have written since it was last saved is lost.', 'Delete Draft')) return;
  await drafts.drop(cur.key);
  const was = cur.was; cur.dirty = false;
  if (was) open(was); else fresh();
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
  await leave();
  try {
    if (/^---\n[\s\S]*?\n---/.test(text)) { const { front, blocks } = read(text, { media: data.media, attendees: data.attendees }); put({ front: { ...front, banner: undefined }, blocks, dirty: true }); }
    else { const { textToBlocks } = await import('./view.js'); put({ front: { authors: scope.nations.slice(0, 1), tags: [], title: f.name.replace(/\.\w+$/, '') }, blocks: textToBlocks(text, known), dirty: true }); }
    changed();
  } catch { note('That file could not be read', true); }
}

/* ---------- starting ---------- */
export async function start() {
  const root = $('#ed');
  if (!root) { page?.destroy(); page = null; cur = null; return; }
  data = JSON.parse($('#ed-data').textContent);
  const s = session(), dev = data.dev && !SERVER;
  // Who this is. On this machine the dev server saves as the overseer; on the site the server says.
  scope = dev ? { role: 'overseer', nations: s ? scopeOf(s.login, data.accounts).nations : [] } : { role: 'reader', nations: [] };
  if (!dev && s && SERVER) { try { scope = await send('me'); } catch { /* a reader */ } }
  const shut = $('#ed-shut'), desk = $('#desk');
  if (scope.role === 'reader') {
    // The editor is shut to this person: who is signed in, or Sign In.
    if (s) desk.replaceChildren(el('span', { className: 'who', textContent: s.login }), el('span', { textContent: standing(s.login).label }));
    else { const go = el('button', { type: 'button', className: 'signin', textContent: 'Sign In' }); go.onclick = signIn; desk.replaceChildren(go); }
    return;
  }
  shut.hidden = true; $('#ed-open').hidden = false;
  if (innerWidth <= 1040) { $('#ed-open').classList.add('side-shut'); $('#side-toggle').setAttribute('aria-expanded', 'false'); }
  document.documentElement.classList.add('editing');
  page?.destroy();
  page = make($('#pm'), { blocks: [], onChange: tools, people, known, show, choosePicture: () => choosePicture(), addPicture: (f) => stage(f).catch((e) => { note(e.message, true); return null; }) });
  if (data.dev) window.__desk = { page, get cur() { return cur; }, collect, save, open, stage, fresh, remove };   // for trying things from the console
  menus();
  if (!bound) { bound = true; document.addEventListener('astro:before-swap', () => { document.documentElement.classList.remove('editing'); }); }
  // A live session's address opens the session; an episode's opens that episode; else what was last on the desk, or a new one.
  const q = new URLSearchParams(location.search);
  if (q.get('live')) { fresh(); import('./live.js').then((m) => m.join(q.get('live'), { data, note, page, put })).catch(() => note('Live sessions need the server', true)); return; }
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
      if (!data.episodes.some((e) => e.id === saving.id)) data.episodes.push({ id: saving.id, title: front.title, series: front.series, season: front.season ?? null, episode: front.episode ?? null, authors: front.authors || [] });
      await open(saving.id); note('Saved'); return;
    }
    const kept = await drafts.get(saving.key);
    if (kept) { openDraft(kept); note('The save did not finish. Your draft is open.', true); return; }
  }
  const want = q.get('open'), last = localStorage.getItem('aa:editor-last');
  if (want) history.replaceState(history.state, '', location.pathname);
  if (want && data.episodes.some((e) => e.id === want && mayEdit(scope, e, seriesOf(e.series)))) return open(want);
  const draft = last && await drafts.get(last);
  if (draft) return openDraft(draft);
  if (last && data.episodes.some((e) => e.id === last && mayEdit(scope, e, seriesOf(e.series)))) return open(last);
  fresh();
}
