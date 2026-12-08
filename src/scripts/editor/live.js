// A live session in the editor (DESIGN.md section 5): several writers writing one episode together while anyone watches.
// The page shows the beats posted so far; the editor's own page under them is where this writer writes the next one.
// Nothing is enforced: anyone posts whenever they like. A ping, a raised hand and who is writing now are how writers tell
// each other who is next. The session itself lives on the server (server/worker.js, Room).
import { page as render, file } from '../../lib/script.mjs';
import { LIVE } from '../../lib/server.mjs';
import { session } from '../account.js';
import { url } from '../../lib/base.mjs';

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids.filter((k) => k != null)); return node; };
const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
const local = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(LIVE);

/** The session a writer is signed in with. A server run on this machine hands one out for any name, to try a session with. */
async function ticket() {
  if (!local) return session()?.token || null;
  const name = new URLSearchParams(location.search).get('as') || session()?.login || 'auroruse';
  try { return (await (await fetch(`${LIVE}/trial-session?login=${encodeURIComponent(name)}`)).json()).session; } catch { return null; }
}
/** Where one of a session's own pictures is: a beat names it "live:name", and the session keeps it until it is an episode. */
export const pictureAt = (id, src) => (src?.startsWith('live:') ? `${LIVE}/live/${id}/picture/${src.slice(5)}` : src);
/** A beat's blocks as the reader would set them. */
export const beatHtml = (blocks, id) => { try { return render(file({ title: 'Live', series: 'live', authors: [] }, blocks.map((b) => (b.type === 'picture' ? { ...b, src: pictureAt(id, b.src) } : b))), {}); } catch { return ''; } };
/** Hands the session one picture ({ blob, type }) under a name. */
async function upload(id, name, p) {
  const r = await fetch(`${LIVE}/live/${id}/picture/${name}`, { method: 'POST', headers: { 'Content-Type': p.type, Authorization: `Bearer ${await ticket()}` }, body: p.blob }).catch(() => null);
  if (!r) throw new Error('Server Unreachable');
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))).errors || ['Image Failed']).join('. '));
}

/**
 * Opening a session. The host has set the episode up on its own opening first (desk.js): its series, number, title, banner
 * and authors. body is { series, name, title, writers, front }; pictures are the ones its details name, [{ name, blob, type }].
 * Answers the session's id.
 */
export async function open(body, pictures = []) {
  if (!LIVE) throw new Error('Server Required');
  const r = await fetch(`${LIVE}/live`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await ticket()}` }, body: JSON.stringify(body) }).catch(() => null);
  if (!r) throw new Error('Server Unreachable');
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((out.errors || ['Session Failed']).join('. '));
  for (const p of pictures) await upload(out.id, p.name, p);
  return out.id;
}

/** Joining a session as one of its writers. */
export async function join(id, { data, note, page, put, staged }) {
  if (!LIVE) return note('Server Required', true);
  const root = $('#ed-open'), beatsBox = $('#live-beats'), panel = $('#live-panel'), post = $('#save'), hand = $('#live-hand'), then = $('#live-then');
  const watchAt = `${location.origin}${url('/live/')}?id=${id}`;
  let ws = null, me = null, meta = null, beats = [], here = [], fixing = null, tries = 0, wrote = false, idle = 0, left = false, shown = false;
  const say = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  const nation = (id2) => data.nations[id2] || id2 || '';

  /* the page: the beats so far, each with whose it is and what may be done to it */
  function drawBeat(b) {
    const body = el('div', { className: 'beat-body' });
    body.innerHTML = beatHtml(b.blocks, id);
    const mine = me && (me.host || same(b.by, me.login)), tools = el('span', { className: 'beat-tools' });
    if (mine && !meta.ended) {
      const fix = el('button', { type: 'button', textContent: 'Edit' }), drop = el('button', { type: 'button', textContent: 'Remove' });
      fix.onclick = () => { fixing = b.n; page.load(b.blocks); page.focus(); drawTools(); $('#pm').scrollIntoView({ block: 'center' }); };
      drop.onclick = () => say({ t: 'drop', n: b.n });
      tools.append(fix, drop);
      if (me.host) { const up = el('button', { type: 'button', textContent: 'Up' }), down = el('button', { type: 'button', textContent: 'Down' }); const at = () => beats.findIndex((x) => x.n === b.n); up.onclick = () => say({ t: 'move', n: b.n, to: at() - 1 }); down.onclick = () => say({ t: 'move', n: b.n, to: at() + 1 }); tools.append(up, down); }
    }
    const sec = el('section', { className: `beat${fixing === b.n ? ' fixing' : ''}` }, el('p', { className: 'beat-by' }, el('span', { textContent: [nation(b.nation), b.by].filter(Boolean).join(' · ') }), tools), body);
    sec.dataset.n = b.n;
    return sec;
  }
  function drawBeats(stay = false) {
    const near = innerHeight + scrollY > document.documentElement.scrollHeight - 320;
    beatsBox.replaceChildren(...beats.map(drawBeat));
    // The newest beat and the writer's own stay on the screen together.
    if (near && !stay) $('#ed-where').scrollIntoView({ block: 'center' });
  }
  /* the side: who is here, and what a writer may do */
  function drawPanel() {
    const rows = here.map((w) => {
      const marks = [w.writing && 'Writing', w.hand && 'Hand Raised', !w.on && 'Away'].filter(Boolean).join(' · ');
      const ping = el('button', { type: 'button', textContent: 'Ping', disabled: same(w.login, me.login) || !w.on });
      ping.onclick = () => { say({ t: 'ping', to: w.login }); note(`Pinged ${w.login}`); };
      const out = me.host && !same(w.login, meta.host) ? el('button', { type: 'button', textContent: 'Remove' }) : null;
      if (out) out.onclick = () => say({ t: 'writers', remove: w.login });
      return el('li', { className: `${w.writing ? 'writing' : ''}${w.hand ? ' hand' : ''}${w.on ? '' : ' away'}` }, el('span', { className: 'w-name' }, el('b', { textContent: nation(w.nation) || w.login }), el('small', { textContent: [same(w.login, meta.host) && 'Host', w.login].filter(Boolean).join(' · ') })), el('span', { className: 'w-marks', textContent: marks }), el('span', { className: 'w-tools' }, ping, out));
    });
    const others = Object.entries(data.accounts).filter(([, login]) => !here.some((w) => same(w.login, login)));
    const add = me.host && others.length ? el('select', {}, el('option', { value: '', textContent: 'Add Writer' }), ...others.map(([n, login]) => el('option', { value: login, textContent: `${nation(n)} · ${login}` }))) : null;
    if (add) { add.setAttribute('aria-label', 'Writer'); add.onchange = () => { if (add.value) say({ t: 'writers', add: add.value }); }; }
    const copy = el('button', { type: 'button', textContent: 'Copy Watch Link' });
    copy.onclick = () => navigator.clipboard?.writeText(watchAt).then(() => note('Copied'), () => note(watchAt));
    const leaveB = el('button', { type: 'button', textContent: 'Leave Session' });
    leaveB.onclick = () => { left = true; ws?.close(); location.href = location.pathname; };
    const end = me.host ? el('button', { type: 'button', className: meta.ended ? '' : 'danger', textContent: meta.ended ? 'Resume Session' : 'End Session' }) : null;
    if (end) end.onclick = () => say({ t: meta.ended ? 'resume' : 'end' });
    const take = me.host && meta.ended ? el('button', { type: 'button', className: 'primary', textContent: 'Convert To Episode' }) : null;
    if (take) take.onclick = finish;
    panel.replaceChildren(...[
      el('p', { className: 'live-title' }, el('span', { className: `live-dot${meta.ended ? ' off' : ''}`, textContent: meta.ended ? 'Ended' : 'Live' }), el('b', { textContent: meta.title })),
      el('p', { className: 'live-sub', textContent: meta.name || 'New Series' }),
      el('ul', { className: 'live-here' }, ...rows),
      add, el('div', { className: 'live-acts' }, copy, end, take, leaveB)].filter(Boolean));
    then.replaceChildren(el('option', { value: '', textContent: 'No Ping' }), ...here.filter((w) => !same(w.login, me.login)).map((w) => el('option', { value: w.login, textContent: `Ping ${nation(w.nation) || w.login}` })));
  }
  function drawTools() {
    post.textContent = fixing != null ? 'Save' : 'Post';
    post.disabled = !!meta?.ended && fixing == null;
    hand.setAttribute('aria-pressed', String(!!here.find((w) => same(w.login, me?.login))?.hand));
    $('#ed-where').textContent = fixing != null ? 'Editing' : 'Beat';
    $('#ed-state').textContent = meta?.ended ? 'Ended' : ws?.readyState === 1 ? 'Live' : 'Reconnecting';
    document.querySelectorAll('.beat').forEach((b) => b.classList.toggle('fixing', Number(b.dataset.n) === fixing));
  }
  /** A ping: a message over the page, the tab's title, and the browser's own notice when the tab is not being looked at. */
  function pinged(by) {
    note(`Ping: ${by}`);
    const was = document.title; document.title = `Ping · ${meta.title}`;
    const back = () => { document.title = was; removeEventListener('focus', back); };
    if (document.hidden) addEventListener('focus', back); else setTimeout(back, 5000);
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification(meta.title, { body: `Ping: ${by}` });
    page.focus();
  }
  /** The session as an episode on the desk: everything posted, in order, with the details it was opened with and its pictures. */
  async function finish() {
    const names = new Set(), mine = (src) => { if (!src?.startsWith('live:')) return src; names.add(src.slice(5)); return `staged:${src.slice(5)}`; };
    const front = meta.front || {}, banner = mine(front.banner), blocks = beats.flatMap((b) => b.blocks).map((b) => (b.type === 'picture' ? { ...b, src: mine(b.src) } : b));
    let pictures;
    // The pictures leave the session with it: each is fetched as it was sent (not from the browser's own copy, which a page may not read).
    try { pictures = await Promise.all([...names].map(async (name) => { const r = await fetch(pictureAt(id, `live:${name}`), { cache: 'no-store' }); if (!r.ok) throw new Error('Image Unreachable'); const blob = await r.blob(); return { name, type: blob.type, blob }; })); }
    catch (e) { return note(e instanceof TypeError ? 'Server Unreachable' : e.message, true); }
    const authors = [...new Set([...(front.authors || []), me.nation, ...beats.map((b) => b.nation)].filter(Boolean))];
    left = true; ws?.close();
    root.classList.remove('live'); document.documentElement.classList.remove('live-on');
    history.replaceState(history.state, '', location.pathname);
    $('#save').onclick = joinEnd.save;
    put({ front: { ...front, title: meta.title, series: meta.series || undefined, authors, tags: front.tags || [], banner: banner || undefined }, blocks, pictures, newSeries: meta.series ? '' : meta.newSeries || meta.name || '', dirty: true });
    note('Converted To Draft');
  }

  function got(m) {
    if (m.t === 'state') {
      if (!m.you) { note(m.asked ? 'Writers Only' : 'Sign In Required', true); $('#ed-state').textContent = ''; const a = el('a', { className: 'tool', href: watchAt, textContent: 'Watch' }); $('#ed-state').after(a); left = true; ws.close(); return; }
      me = m.you; meta = m.meta; beats = m.beats; here = m.here || [];
      root.classList.add('live'); document.documentElement.classList.add('live-on');
      // The opening shows what the host set before the session began: read here, not set. Once: a socket that comes back
      // sends the state again, and the page being written must not be emptied by it.
      if (!shown) { shown = true; const f = meta.front || {}; put({ front: { ...f, title: meta.title, series: meta.series || undefined, authors: f.authors || [], tags: f.tags || [] }, newSeries: meta.series ? '' : meta.newSeries || meta.name || '', live: id }); }
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
      drawBeats(); drawPanel(); drawTools();
    }
    else if (!me) return;
    else if (m.t === 'beat') { beats.push(m.beat); drawBeats(); }
    else if (m.t === 'fixed') { const i = beats.findIndex((b) => b.n === m.beat.n); if (i >= 0) beats[i] = m.beat; drawBeats(true); }
    else if (m.t === 'dropped') { beats = beats.filter((b) => b.n !== m.n); if (fixing === m.n) { fixing = null; page.load([]); } drawBeats(true); drawTools(); }
    else if (m.t === 'order') { const by = new Map(beats.map((b) => [b.n, b])); beats = m.order.map((n) => by.get(n)).filter(Boolean); drawBeats(true); }
    else if (m.t === 'here') { here = m.here; drawPanel(); drawTools(); }
    else if (m.t === 'meta') { meta = { ...meta, ...m.meta }; drawBeats(true); drawPanel(); drawTools(); }
    else if (m.t === 'pinged') pinged(m.by);
    else if (m.t === 'posted') { page.load([]); wrote = false; page.focus(); }
    else if (m.t === 'refused') note(m.why, true);
    else if (m.t === 'removed') { note('Removed By Host', true); left = true; ws.close(); location.href = watchAt; }
  }
  async function connect() {
    const t = await ticket();
    ws = new WebSocket(`${LIVE.replace(/^http/, 'ws')}/live/${id}/socket`);
    ws.onopen = () => { tries = 0; say({ t: 'hello', session: t }); };
    ws.onmessage = (ev) => { try { got(JSON.parse(ev.data)); } catch { /* not ours */ } };
    ws.onclose = () => { if (left) return; drawTools(); if (tries++ < 40) setTimeout(connect, Math.min(8000, 800 * tries)); else note('Session Unreachable', true); };
  }

  // What the tool row does while a session is on.
  const joinEnd = { save: post.onclick };
  post.onclick = async () => {
    let blocks = page.blocks();
    if (!blocks.length) return note('Empty Beat', true);
    // A picture added to this beat goes to the session first, and the beat names it there.
    post.disabled = true;
    try {
      for (const b of blocks.filter((x) => x.type === 'picture' && x.src?.startsWith('staged:'))) { const name = b.src.slice(7), p = staged(name); if (!p) throw new Error('Image Failed'); await upload(id, name, p); }
      blocks = blocks.map((b) => (b.type === 'picture' && b.src?.startsWith('staged:') ? { ...b, src: `live:${b.src.slice(7)}` } : b));
    } catch (e) { drawTools(); return note(e.message, true); }
    drawTools();
    if (fixing != null) { say({ t: 'fix', n: fixing, blocks }); fixing = null; page.load([]); drawTools(); return; }
    say({ t: 'post', blocks, ...(then.value ? { ping: then.value } : {}) });
    then.value = '';
  };
  hand.onclick = () => say({ t: 'hand', up: hand.getAttribute('aria-pressed') !== 'true' });
  // Writers see who is writing: said when the page is first typed on, and taken back after a quiet while or when it is emptied.
  page.view.dom.addEventListener('input', () => {
    const has = page.blocks().length > 0;
    if (has !== wrote) { wrote = has; say({ t: 'writing', on: has }); }
    clearTimeout(idle);
    if (has) idle = setTimeout(() => { wrote = false; say({ t: 'writing', on: false }); }, 12000);
  });
  $('#ed-where').textContent = 'Joining';
  connect();
}
