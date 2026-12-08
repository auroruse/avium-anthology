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
/** A beat's blocks as the reader would set them. */
export const beatHtml = (blocks) => { try { return render(file({ title: 'Live', series: 'live', authors: [] }, blocks), {}); } catch { return ''; } };

/**
 * Opening a session: a screen in the opening's own look, where a new episode's details are typed. Its series, its title typed
 * large, and who writes in it as chips with a list beside them, the way an episode's authors are set.
 */
export async function host({ data, scope, note }) {
  if (!LIVE) return note('Server Required', true);
  if ($('.live-set')) return;
  const mine = data.series.filter((s) => s.kind !== 'meeting' && s.kind !== 'war' && (scope.role === 'overseer' || (s.owner && scope.nations.includes(s.owner))));
  const fresh = el('option', { value: '', textContent: 'New Series' });
  fresh.dataset.top = '';
  const series = el('select', {}, ...mine.map((s) => el('option', { value: s.id, textContent: s.name })), fresh);
  series.setAttribute('aria-label', 'Series');
  const name = el('input', { type: 'text', className: 'set-name', placeholder: 'Series Name', maxLength: 80, hidden: mine.length > 0, spellcheck: false, autocomplete: 'off' });
  name.setAttribute('aria-label', 'Series Name');
  const title = el('textarea', { className: 'set-title', rows: 1, maxLength: 200, placeholder: 'Title', spellcheck: false });
  title.setAttribute('aria-label', 'Title');
  title.oninput = () => { title.style.height = '0'; title.style.height = `${title.scrollHeight}px`; };
  series.onchange = () => { name.hidden = series.value !== ''; if (!name.hidden) name.focus(); };
  const me = session()?.login;
  const all = Object.entries(data.accounts).filter(([, login]) => !same(login, me)).map(([nation, login]) => ({ login, name: data.nations[nation] || nation })).sort((x, y) => x.name.localeCompare(y.name));
  let writers = [];
  const chips = el('span', { className: 'chips' });
  const draw = (focus = false) => {
    const add = el('select', {}, el('option', { value: '', textContent: writers.length ? 'Add' : 'Writers' }), ...all.filter((w) => !writers.includes(w.login)).map((w) => el('option', { value: w.login, textContent: `${w.name} · ${w.login}` })));
    add.setAttribute('aria-label', 'Writer'); add.options[0].dataset.none = '';
    add.onchange = () => { if (add.value) { writers.push(add.value); draw(true); } };
    chips.replaceChildren(...writers.map((login) => {
      const w = all.find((x) => x.login === login), out = el('button', { type: 'button', textContent: '×' });
      out.setAttribute('aria-label', `Remove ${w.name}`); out.title = 'Remove';
      out.onclick = () => { writers = writers.filter((x) => x !== login); draw(true); };
      return el('span', { className: 'chip' }, el('b', { textContent: w.name }), el('i', { textContent: w.login }), out);
    }), add);
    // The new list is dressed as it lands on the page; the caret goes back to it once it is.
    if (focus) setTimeout(() => add.focus(), 0);
  };
  const go = el('button', { type: 'button', className: 'tool primary', textContent: 'Start Session' }), no = el('button', { type: 'button', className: 'tool line', textContent: 'Cancel' });
  const box = el('section', { className: 'live-set ed-ui' }, el('form', { className: 'open wrap' },
    el('p', { className: 'over' }, series, name), title, el('p', { className: 'facts' }, chips), el('p', { className: 'desk-acts' }, go, no)));
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'New Live Session');
  // Inside the editor's page, so its lists are the editor's own and it scrolls as the browser scrolls it.
  $('#ed').append(box); draw(); title.focus();
  // Pressing anything outside it (the bar's File, say) puts it away.
  const away = (ev) => { if (!box.contains(ev.target) && !ev.target.closest?.('.sel-list, .ed-notes')) shut(); };
  const shut = () => { box.remove(); document.removeEventListener('mousedown', away, true); };
  document.addEventListener('mousedown', away, true);
  no.onclick = shut;
  box.onkeydown = (ev) => { if (ev.key === 'Escape') shut(); };
  title.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); go.click(); } };
  name.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); title.focus(); } };
  $('form', box).onsubmit = (ev) => ev.preventDefault();
  go.onclick = async () => {
    if (!title.value.trim()) return note('Title Required', true);
    if (!series.value && !name.value.trim()) return note('Series Name Required', true);
    go.disabled = true;
    try {
      const r = await fetch(`${LIVE}/live`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await ticket()}` },
        body: JSON.stringify({ series: series.value, name: series.value ? '' : name.value.trim(), title: title.value.trim(), writers }) });
      const out = await r.json();
      if (!r.ok) throw new Error((out.errors || ['The session Failed']).join('. '));
      const q = new URLSearchParams(location.search); q.set('live', out.id);
      location.href = `${location.pathname}?${q}`;
    } catch (e) { note(e instanceof TypeError ? 'Server Unreachable' : e.message, true); go.disabled = false; }
  };
}

/** Joining a session as one of its writers. */
export async function join(id, { data, note, page, put }) {
  if (!LIVE) return note('Server Required', true);
  const root = $('#ed-open'), beatsBox = $('#live-beats'), panel = $('#live-panel'), post = $('#save'), hand = $('#live-hand'), then = $('#live-then');
  const watchAt = `${location.origin}${url('/live/')}?id=${id}`;
  let ws = null, me = null, meta = null, beats = [], here = [], fixing = null, tries = 0, wrote = false, idle = 0, left = false;
  const say = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  const nation = (id2) => data.nations[id2] || id2 || '';

  /* the page: the beats so far, each with whose it is and what may be done to it */
  function drawBeat(b) {
    const body = el('div', { className: 'beat-body' });
    body.innerHTML = beatHtml(b.blocks);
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
    beatsBox.replaceChildren(...(beats.length ? beats.map(drawBeat) : [el('p', { className: 'beat-none', textContent: 'None' })]));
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
  /** The session as an episode on the desk: everything posted, in order, bylined to everyone who posted. */
  function finish() {
    const authors = [...new Set([me.nation, ...beats.map((b) => b.nation)].filter(Boolean))];
    left = true; ws?.close();
    root.classList.remove('live'); document.documentElement.classList.remove('live-on');
    history.replaceState(history.state, '', location.pathname);
    $('#save').onclick = joinEnd.save;
    put({ front: { title: meta.title, series: meta.series || undefined, authors, tags: [] }, blocks: beats.flatMap((b) => b.blocks), newSeries: meta.series ? '' : meta.newSeries || meta.name || '', dirty: true });
    note('Converted To Draft');
  }

  function got(m) {
    if (m.t === 'state') {
      if (!m.you) { note(m.asked ? 'Writers Only' : 'Sign In Required', true); $('#ed-state').textContent = ''; const a = el('a', { className: 'tool', href: watchAt, textContent: 'Watch' }); $('#ed-state').after(a); left = true; ws.close(); return; }
      me = m.you; meta = m.meta; beats = m.beats; here = m.here || [];
      root.classList.add('live'); document.documentElement.classList.add('live-on');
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
  post.onclick = () => {
    const blocks = page.blocks();
    if (!blocks.length) return note('Empty Beat', true);
    if (blocks.some((b) => b.type === 'picture')) return note('No Images In Session', true);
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
