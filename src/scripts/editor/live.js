// A live session in the editor (DESIGN.md section 5): several writers writing one episode together while anyone watches.
// The page shows the beats posted so far; the editor's own page under them is where this writer writes the next one.
// Nothing is enforced: anyone posts whenever they like. A ping, a raised hand and who is writing now are how writers tell
// each other who is next. The session itself lives on the server (server/worker.js, LiveRoom).
import { page as render, file } from '../../lib/script.mjs';
import { LIVE } from '../../lib/server.mjs';
import { session } from '../account.js';
import { url, BASE } from '../../lib/base.mjs';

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
/** A beat's blocks as the reader would set them: its pictures from the session, and each speaker's face from the cast it was posted with (else the site's own for them). */
export const beatHtml = (blocks, id, cast = [], faces = {}) => {
  try { return render(file({ title: 'Live', series: 'live', authors: [], ...(cast?.length ? { roster: cast } : {}) }, blocks.map((b) => (b.type === 'picture' ? { ...b, src: pictureAt(id, b.src) } : b))), { base: BASE, faces, live: `${LIVE}/live/${id}/picture/` }); }
  catch { return ''; }
};
/** Hands the session one picture ({ blob, type }) under a name. */
async function upload(id, name, p) {
  const r = await fetch(`${LIVE}/live/${id}/picture/${name}`, { method: 'POST', headers: { 'Content-Type': p.type, Authorization: `Bearer ${await ticket()}` }, body: p.blob }).catch(() => null);
  if (!r) throw new Error('Server Unreachable');
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))).errors || ['Image Failed']).join('. '));
}

/**
 * The sessions there are: `live`, the ones running now, which anyone may watch; `mine`, the ones this person hosts or writes
 * in, ended ones too. A session is kept until it is made an episode or deleted.
 */
export async function sessions() {
  if (!LIVE) return { live: [], mine: [] };
  const list = (r) => (r?.ok ? r.json().then((x) => (Array.isArray(x) ? x : []), () => []) : []), t = await ticket();
  const [live, mine] = await Promise.all([fetch(`${LIVE}/live`).then(list, () => []), t ? fetch(`${LIVE}/live/mine`, { headers: { Authorization: `Bearer ${t}` } }).then(list, () => []) : []]);
  return { live, mine };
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

/* ---------- the session's own marks: drawn here, in the line the tool row's are drawn in ---------- */
const NS = 'http://www.w3.org/2000/svg';
const icon = (d) => { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
const ICON = {
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  hand: 'M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 0 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15',
  leave: 'M9 21H5V3h4M16 17l5-5-5-5M21 12H9',
  end: 'M6 6h12v12H6z',
  resume: 'M7 4l13 8-13 8z',
  episode: 'M14 3H5v18h14V8zM14 3v5h5M9 13h6M9 17h6',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  crown: 'M3 18h18M4 15 2.5 7l5.5 4L12 4l4 7 5.5-4L20 15z',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a2 2 0 0 0 3.4 0',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
};

/** Joining a session as one of its writers. */
export async function join(id, { data, note, page, put, staged, show, cast, ask }) {
  if (!LIVE) return note('Server Required', true);
  const root = $('#ed-open'), beatsBox = $('#live-beats'), panel = $('#live-panel'), post = $('#save'), acts = $('#live-acts');
  const watchAt = `${location.origin}${url('/live/')}?id=${id}`, writeAt = `${location.origin}${url('/editor/')}?live=${id}`;
  let ws = null, me = null, meta = null, beats = [], here = [], fixing = null, tries = 0, wrote = false, idle = 0, left = false, shown = false, told = '', down = false;
  const say = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  const nation = (id2) => data.nations[id2] || id2 || '';
  const low = (s) => String(s || '').toLowerCase();
  // The faces of the site's characters, by every name they go by: for a line whose speaker is in nobody's cast.
  const faces = {};
  for (const p of data.cast) if (p.face) for (const n of [p.name, ...(p.also || [])]) faces[n] ??= p.face;
  const opened = new Set(), mineBox = el('span', { className: 'chips' });   // whose cast is open in the panel; this writer's own, drawn by the desk
  const kept = (e) => ({ name: e.name, bracket: e.bracket, ...(e.face ? { face: e.face } : {}), ...(e.is ? { is: e.is } : {}) });

  /* this writer's cast: told to the session whenever it changes, a face added here sent to it first */
  async function tell() {
    const { cast: list, made } = cast.get();
    try {
      let sent = false;
      for (const e of list) if (e.face?.startsWith('staged:')) { const name = e.face.slice(7), p = staged(name); if (p) { await upload(id, name, p); e.face = `live:${name}`; sent = true; } else e.face = null; }
      if (sent) cast.into(mineBox);
    } catch (e) { note(e.message, true); return false; }
    const now = JSON.stringify([list.map(kept), made.map((p) => [p.name, p.bracket])]);
    if (now !== told && ws?.readyState === 1) { told = now; say({ t: 'cast', cast: list.map(kept), made: made.map((p) => ({ name: p.name, bracket: p.bracket })) }); }
    drawPanel();
    return true;
  }

  /* the page: the beats so far, each with whose it is and what may be done to it */
  function drawBeat(b) {
    const body = el('div', { className: 'beat-body' });
    body.innerHTML = beatHtml(b.blocks, id, b.cast, faces);
    const mine = me && (me.host || same(b.by, me.login)), tools = el('span', { className: 'beat-tools' });
    if (mine && !meta.ended) {
      const fix = el('button', { type: 'button', textContent: 'Edit' }), drop = el('button', { type: 'button', textContent: 'Remove' });
      fix.onclick = () => { fixing = b.n; page.load(b.blocks); page.focus(); drawTools(); $('#pm').scrollIntoView({ block: 'center' }); };
      drop.onclick = () => say({ t: 'drop', n: b.n });
      tools.append(fix, drop);
      if (me.host) { const up = el('button', { type: 'button', textContent: 'Up' }), dn = el('button', { type: 'button', textContent: 'Down' }); const at = () => beats.findIndex((x) => x.n === b.n); up.onclick = () => say({ t: 'move', n: b.n, to: at() - 1 }); dn.onclick = () => say({ t: 'move', n: b.n, to: at() + 1 }); tools.append(up, dn, grip(b.n)); }
    }
    const sec = el('section', { className: `beat${fixing === b.n ? ' fixing' : ''}` }, el('p', { className: 'beat-by' }, el('span', { textContent: b.by }), tools), body);
    sec.dataset.n = b.n;
    return sec;
  }
  /* The host moves a beat by dragging it by its grip, to the line drawn where it would land. */
  const BEAT = 'application/x-avium-beat';
  let dropAt = null;
  function grip(n) {
    const g = el('button', { type: 'button', className: 'beat-grip', title: 'Drag', draggable: true }, icon(ICON.grip));
    g.setAttribute('aria-label', 'Drag');
    g.ondragstart = (e) => {
      const sec = g.closest('.beat');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData(BEAT, String(n));
      e.dataTransfer.setDragImage(sec, e.clientX - sec.getBoundingClientRect().left, e.clientY - sec.getBoundingClientRect().top);
      requestAnimationFrame(() => sec.classList.add('dragged'));
    };
    g.ondragend = () => { g.closest('.beat')?.classList.remove('dragged'); mark(null); };
    return g;
  }
  /** Draws the line before the i-th beat (after the last when i is their count); null takes it away. */
  function mark(i) {
    dropAt = i;
    const secs = [...beatsBox.querySelectorAll('.beat')];
    secs.forEach((sec, k) => { sec.classList.toggle('drop-before', k === i); sec.classList.toggle('drop-after', i === secs.length && k === secs.length - 1); });
  }
  beatsBox.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes(BEAT)) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const secs = [...beatsBox.querySelectorAll('.beat')], i = secs.findIndex((sec) => { const r = sec.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    mark(i < 0 ? secs.length : i);
  });
  beatsBox.addEventListener('dragleave', (e) => { if (!beatsBox.contains(e.relatedTarget)) mark(null); });
  beatsBox.addEventListener('drop', (e) => {
    if (!e.dataTransfer.types.includes(BEAT)) return;
    e.preventDefault();
    const n = Number(e.dataTransfer.getData(BEAT)), from = beats.findIndex((x) => x.n === n), i = dropAt;
    mark(null);
    if (from < 0 || i == null) return;
    const to = i > from ? i - 1 : i;
    if (to !== from) say({ t: 'move', n, to });
  });
  /** Who is typing now, this writer among them: said under what has been posted. */
  function drawTyping() {
    const who = here.filter((w) => w.writing).map((w) => w.login), was = $('.live-typing', beatsBox);
    const names = who.length < 3 ? who.join(' and ') : `${who.slice(0, -1).join(', ')} and ${who.at(-1)}`;
    const now = who.length ? el('p', { className: 'live-typing' }, el('span', { className: 'dots' }, el('i'), el('i'), el('i')), `${names} ${who.length > 1 ? 'are' : 'is'} typing…`) : null;
    if (was && now) was.replaceWith(now); else if (was) was.remove(); else if (now) beatsBox.append(now);
  }
  function drawBeats(stay = false) {
    const near = innerHeight + scrollY > document.documentElement.scrollHeight - 320;
    beatsBox.replaceChildren(...beats.map(drawBeat));
    drawTyping();
    // The newest beat and the writer's own stay on the screen together.
    if (near && !stay) $('#pm').scrollIntoView({ block: 'center' });
  }

  /* the side: who is here */
  const chip = (e) => el('span', { className: 'chip' }, el('span', { className: 'chip-open' }, e.face ? el('img', { src: show(e.face), alt: '' }) : el('span', { className: 'no-face' }), el('b', { textContent: e.name }), el('i', { textContent: e.bracket })));
  function drawPanel() {
    if (!me) return;
    const rows = here.map((w) => {
      const host = same(w.login, meta.host), own = same(w.login, me.login), on = opened.has(low(w.login));
      // Someone who is not in is known by their name being grey, and by nothing else.
      const marks = [w.writing && 'Typing', w.hand && 'Hand Raised'].filter(Boolean).join(' · ');
      const face = el('img', { className: 'w-face', src: `https://github.com/${encodeURIComponent(w.login)}.png?size=80`, alt: '', loading: 'lazy' });
      const flag = w.nation ? el('img', { src: url(`/flags/${w.nation}.webp`), alt: '' }) : null;
      if (flag) flag.onerror = () => flag.remove();
      const role = el('span', { className: `w-role${host ? ' host' : ''}` }, host ? icon(ICON.crown) : null, host ? 'Host' : 'Writer');
      const ping = el('button', { type: 'button', className: 'w-ping', title: 'Ping', disabled: own || !w.on }, icon(ICON.bell), 'Ping');
      ping.onclick = () => { say({ t: 'ping', to: w.login }); note(`Pinged ${w.login}`); };
      // The host takes a writer out by pressing their name, which is struck through under the pointer.
      const name = me.host && !host ? el('button', { type: 'button', className: 'w-name out', title: 'Remove', textContent: w.login }) : el('b', { className: 'w-name', textContent: w.login });
      if (me.host && !host) name.onclick = () => say({ t: 'writers', remove: w.login });
      const theirs = own ? cast.get().cast : w.cast || [];
      const more = el('button', { type: 'button', className: 'w-more' }, 'Cast', el('small', { textContent: String(theirs.length) }), el('span', { className: 'caret' }));
      more.setAttribute('aria-expanded', String(on));
      more.onclick = () => { if (on) opened.delete(low(w.login)); else opened.add(low(w.login)); drawPanel(); };
      const box = !on ? null : el('div', { className: 'w-cast' }, own ? mineBox : theirs.length ? el('span', { className: 'chips' }, ...theirs.map(chip)) : el('span', { className: 'w-none', textContent: 'No Cast' }));
      return el('li', { className: `${w.writing ? 'writing' : ''}${w.hand ? ' hand' : ''}${w.on ? '' : ' away'}` },
        el('div', { className: 'w-row' }, face,
          el('div', { className: 'w-who' }, name, el('span', { className: 'w-sub' }, role, w.nation ? el('span', { className: 'w-nation' }, flag, nation(w.nation)) : null), marks ? el('span', { className: 'w-marks', textContent: marks }) : null),
          el('span', { className: 'w-tools' }, ping)),
        more, box);
    });
    const others = Object.entries(data.accounts).filter(([, login]) => !here.some((w) => same(w.login, login)));
    const add = me.host && others.length ? el('select', {}, el('option', { value: '', textContent: 'Add Writer' }), ...others.map(([n, login]) => el('option', { value: login, textContent: `${nation(n)} · ${login}` }))) : null;
    if (add) { add.setAttribute('aria-label', 'Writer'); add.onchange = () => { if (add.value) say({ t: 'writers', add: add.value }); }; }
    panel.replaceChildren(...[
      el('p', { className: 'live-title' }, el('span', { className: `live-dot${meta.ended ? ' off' : ''}`, textContent: meta.ended ? 'Ended' : 'Live' }), el('b', { textContent: meta.title })),
      el('p', { className: 'live-sub', textContent: meta.name || 'New Series' }),
      el('ul', { className: 'live-here' }, ...rows), add].filter(Boolean));
  }

  /* the bar: Copy Link, Raise Hand, Leave Session, End Session, then Post */
  const tool = (label, d, cls = '') => el('button', { type: 'button', className: `tool line ${cls}`.trim(), title: label }, icon(d), el('span', { textContent: label }));
  const copy = (text) => navigator.clipboard?.writeText(text).then(() => note('Copied'), () => note(text)) ?? note(text);
  const hand = tool('Raise Hand', ICON.hand), leaveB = tool('Leave Session', ICON.leave), end = tool('End Session', ICON.end, 'danger'), take = tool('Convert To Episode', ICON.episode), bin = tool('Delete Session', ICON.bin, 'danger');
  function build() {
    const link = tool('Copy Link', ICON.link), forWriters = el('button', { type: 'button', textContent: 'Editor Link' }), forWatchers = el('button', { type: 'button', textContent: 'Viewer Link' });
    const menu = el('div', { className: 'ed-menu', hidden: true }, forWriters, forWatchers);
    link.append(el('span', { className: 'caret' })); link.setAttribute('aria-haspopup', 'true'); link.setAttribute('aria-expanded', 'false');
    // The editor's own menus shut this one with the rest (desk.js): a press anywhere else, Escape, or a choice made in it.
    link.onclick = () => { menu.hidden = !menu.hidden; link.setAttribute('aria-expanded', String(!menu.hidden)); };
    forWriters.onclick = () => copy(writeAt); forWatchers.onclick = () => copy(watchAt);
    hand.setAttribute('aria-pressed', 'false');
    hand.onclick = () => say({ t: 'hand', up: hand.getAttribute('aria-pressed') !== 'true' });
    leaveB.onclick = () => { left = true; ws?.close(); location.href = location.pathname; };
    end.onclick = () => say({ t: meta.ended ? 'resume' : 'end' });
    take.onclick = finish;
    bin.onclick = async () => { if (await ask(`Delete ${meta.title}`, 'Confirm Delete')) say({ t: 'delete' }); };
    acts.replaceChildren(...[el('div', { className: 'drop-wrap' }, link, menu), hand, leaveB, me.host ? end : null, me.host ? take : null, me.host ? bin : null].filter(Boolean));
  }
  function drawTools() {
    post.textContent = fixing != null ? 'Save' : 'Post';
    post.disabled = !!meta?.ended && fixing == null;
    hand.setAttribute('aria-pressed', String(!!here.find((w) => same(w.login, me?.login))?.hand));
    const label = meta?.ended ? 'Resume Session' : 'End Session';
    end.title = label; end.classList.toggle('danger', !meta?.ended); end.replaceChildren(icon(meta?.ended ? ICON.resume : ICON.end), el('span', { textContent: label }));
    take.hidden = !meta?.ended; bin.hidden = !meta?.ended;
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
  /** The session as an episode on the desk: everything posted, in order, with the details it was opened with, its pictures and everyone's cast. */
  async function finish() {
    const names = new Set(), mine = (src) => { if (!src?.startsWith('live:')) return src; names.add(src.slice(5)); return `staged:${src.slice(5)}`; };
    const front = meta.front || {}, banner = mine(front.banner), blocks = beats.flatMap((b) => b.blocks).map((b) => (b.type === 'picture' ? { ...b, src: mine(b.src) } : b));
    // One cast from every writer's: this writer's first, and a bracket two of them share stays with whoever had it first.
    const roster = [], made = [];
    for (const w of [...here].sort((a, b) => same(b.login, me.login) - same(a.login, me.login))) {
      for (const e of same(w.login, me.login) ? cast.get().cast : w.cast || []) if (!roster.some((x) => low(x.bracket) === low(e.bracket))) roster.push({ ...kept(e), ...(e.face ? { face: mine(e.face) } : {}) });
      for (const p of same(w.login, me.login) ? cast.get().made : w.made || []) if (!made.some((x) => x.name === p.name)) made.push(p);
    }
    let pictures;
    // The pictures leave the session with it: each is fetched as it was sent (not from the browser's own copy, which a page may not read).
    try { pictures = await Promise.all([...names].map(async (name) => { const r = await fetch(pictureAt(id, `live:${name}`), { cache: 'no-store' }); if (!r.ok) throw new Error('Image Unreachable'); const blob = await r.blob(); return { name, type: blob.type, blob }; })); }
    catch (e) { return note(e instanceof TypeError ? 'Server Unreachable' : e.message, true); }
    const authors = [...new Set([...(front.authors || []), me.nation, ...beats.map((b) => b.nation)].filter(Boolean))];
    // It is done with as a session: it leaves the lists, and what was written in it is still kept there.
    say({ t: 'done' });
    left = true; ws?.close();
    root.classList.remove('live'); document.documentElement.classList.remove('live-on');
    history.replaceState(history.state, '', location.pathname);
    $('#save').onclick = joinEnd.save;
    put({ front: { ...front, title: meta.title, series: meta.series || undefined, authors, tags: front.tags || [], banner: banner || undefined, roster: roster.length ? roster : undefined }, blocks, pictures, made, newSeries: meta.series ? '' : meta.newSeries || meta.name || '', dirty: true });
    note('Converted To Draft');
  }

  function got(m) {
    if (m.t === 'state') {
      if (!m.you) { note(m.asked ? 'Writers Only' : 'Sign In Required', true); const a = el('a', { className: 'tool line', href: watchAt, textContent: 'Watch' }); acts.replaceChildren(a); document.documentElement.classList.add('live-on'); post.style.display = 'none'; left = true; ws.close(); return; }
      me = m.you; meta = m.meta; beats = m.beats; here = m.here || [];
      root.classList.add('live'); document.documentElement.classList.add('live-on');
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
      // The opening shows what the host set before the session began: read here, not set. Once: a socket that comes back
      // sends the state again, and the page being written must not be emptied by it. This writer's cast comes back with it.
      if (!shown) {
        shown = true;
        const f = meta.front || {}, mine = here.find((w) => same(w.login, me.login)) || {};
        put({ front: { ...f, title: meta.title, series: meta.series || undefined, authors: f.authors || [], tags: f.tags || [], roster: mine.cast || [] }, made: mine.made || [], newSeries: meta.series ? '' : meta.newSeries || meta.name || '', live: id });
        cast.into(mineBox); cast.watch(tell);
        build();
      }
      if (down) { down = false; note('Reconnected'); }
      told = ''; tell();
      drawBeats(); drawPanel(); drawTools();
    }
    else if (!me) return;
    else if (m.t === 'beat') { beats.push(m.beat); drawBeats(); }
    else if (m.t === 'fixed') { const i = beats.findIndex((b) => b.n === m.beat.n); if (i >= 0) beats[i] = m.beat; drawBeats(true); }
    else if (m.t === 'dropped') { beats = beats.filter((b) => b.n !== m.n); if (fixing === m.n) { fixing = null; page.load([]); } drawBeats(true); drawTools(); }
    else if (m.t === 'order') { const by = new Map(beats.map((b) => [b.n, b])); beats = m.order.map((n) => by.get(n)).filter(Boolean); drawBeats(true); }
    else if (m.t === 'here') { here = m.here; drawPanel(); drawTools(); drawTyping(); }
    else if (m.t === 'meta') { meta = { ...meta, ...m.meta }; drawBeats(true); drawPanel(); drawTools(); }
    else if (m.t === 'pinged') pinged(m.by);
    else if (m.t === 'posted') { page.load([]); wrote = false; page.focus(); }
    else if (m.t === 'refused') note(m.why, true);
    else if (m.t === 'gone') { left = true; note('Session Deleted'); setTimeout(() => { location.href = location.pathname; }, 900); }
    else if (m.t === 'removed') { note('Removed By Host', true); left = true; ws.close(); location.href = watchAt; }
  }
  async function connect() {
    const t = await ticket();
    ws = new WebSocket(`${LIVE.replace(/^http/, 'ws')}/live/${id}/socket`);
    ws.onopen = () => { tries = 0; say({ t: 'hello', session: t }); };
    ws.onmessage = (ev) => { try { got(JSON.parse(ev.data)); } catch { /* not ours */ } };
    // A lost line is said once, in a pop-up, and tried again.
    ws.onclose = () => { if (left) return; if (me && !down) { down = true; note('Reconnecting', true); } if (tries++ < 40) setTimeout(connect, Math.min(8000, 800 * tries)); else note('Session Unreachable', true); };
  }

  // What Post does while a session is on.
  const joinEnd = { save: post.onclick };
  post.onclick = async () => {
    let blocks = page.blocks();
    if (!blocks.length) return note('Empty Beat', true);
    // A picture added to this beat goes to the session first, and the beat names it there; so does a face added to the cast.
    post.disabled = true;
    try {
      for (const b of blocks.filter((x) => x.type === 'picture' && x.src?.startsWith('staged:'))) { const name = b.src.slice(7), p = staged(name); if (!p) throw new Error('Image Failed'); await upload(id, name, p); }
      blocks = blocks.map((b) => (b.type === 'picture' && b.src?.startsWith('staged:') ? { ...b, src: `live:${b.src.slice(7)}` } : b));
      if (!await tell()) throw new Error('Image Failed');
    } catch (e) { drawTools(); return note(e.message, true); }
    drawTools();
    // The beat carries the ones of this writer's cast who speak in it.
    const speaks = new Set(blocks.filter((b) => b.type === 'speech').map((b) => b.speaker)), mine = cast.get().cast.filter((e) => speaks.has(e.name)).map(kept);
    // A beat being fixed keeps the faces it was posted with, for whoever in it is not of this writer's cast (the host fixing another's).
    if (fixing != null) { const had = (beats.find((b) => b.n === fixing)?.cast || []).filter((e) => speaks.has(e.name) && !mine.some((x) => x.name === e.name && low(x.bracket) === low(e.bracket))); say({ t: 'fix', n: fixing, blocks, cast: [...mine, ...had] }); fixing = null; page.load([]); drawTools(); return; }
    say({ t: 'post', blocks, cast: mine });
  };
  // Writers see who is typing: said when the page is first typed on, and taken back after a quiet while or when it is emptied.
  page.view.dom.addEventListener('input', () => {
    const has = page.blocks().length > 0;
    if (has !== wrote) { wrote = has; say({ t: 'writing', on: has }); }
    clearTimeout(idle);
    if (has) idle = setTimeout(() => { wrote = false; say({ t: 'writing', on: false }); }, 12000);
  });
  connect();
}
