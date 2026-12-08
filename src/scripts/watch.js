// Watching a live session (DESIGN.md section 5). Anyone with the link sees the episode being written, set as the reader
// sets it, each beat arriving as it is posted. Watchers see the page and nothing else: no names, no hands.
import { LIVE } from '../lib/server.mjs';
import { url } from '../lib/base.mjs';
import { beatHtml } from './editor/live.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids); return node; };
let ws = null;

export async function watch() {
  ws?.close(); ws = null;
  if (!$('watch')) return;
  const id = new URLSearchParams(location.search).get('id'), text = $('w-text'), list = $('w-list');
  if (!id || !LIVE) {
    // No session named: the ones running now.
    let rooms = [];
    try { if (LIVE) rooms = await (await fetch(`${LIVE}/live`)).json(); } catch { /* none */ }
    $('w-dot').hidden = true; list.hidden = false;
    list.replaceChildren(...(Array.isArray(rooms) && rooms.length ? rooms.map((r) => el('li', {}, el('a', { href: `${url('/live/')}?id=${r.id}` }, el('b', { textContent: r.title }), el('span', { textContent: r.name || '' })))) : [el('li', { className: 'none', textContent: 'None' })]));
    return;
  }
  let beats = [], tries = 0, gone = false;
  const draw = (b) => { const s = el('section', {}); s.dataset.n = b.n; s.innerHTML = beatHtml(b.blocks, id, b.cast); return s; };
  const meta = (m) => { $('w-title').textContent = m.title; $('w-series').textContent = m.name || ''; $('w-dot').textContent = m.ended ? 'Ended' : 'Live'; $('w-dot').classList.toggle('off', !!m.ended); document.title = `Avium Anthology - ${m.title}`; };
  function connect() {
    const sock = ws = new WebSocket(`${LIVE.replace(/^http/, 'ws')}/live/${id}/socket`);
    sock.onopen = () => { tries = 0; sock.send(JSON.stringify({ t: 'hello' })); };
    sock.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      // The page follows the newest beat while the reader is at the foot of it, and stays put when they have gone back up.
      const near = innerHeight + scrollY > document.documentElement.scrollHeight - 500;
      if (m.t === 'state') { beats = m.beats; meta(m.meta); text.replaceChildren(...beats.map(draw)); }
      else if (m.t === 'beat') { beats.push(m.beat); text.append(draw(m.beat)); if (near) scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' }); }
      else if (m.t === 'fixed') { const i = beats.findIndex((b) => b.n === m.beat.n); if (i >= 0) { beats[i] = m.beat; text.querySelector(`[data-n="${m.beat.n}"]`)?.replaceWith(draw(m.beat)); } }
      else if (m.t === 'dropped') { beats = beats.filter((b) => b.n !== m.n); text.querySelector(`[data-n="${m.n}"]`)?.remove(); }
      else if (m.t === 'order') { const by = new Map(beats.map((b) => [b.n, b])); beats = m.order.map((n) => by.get(n)).filter(Boolean); text.replaceChildren(...beats.map(draw)); }
      else if (m.t === 'meta') meta(m.meta);
    };
    sock.onclose = () => { if (gone || ws !== sock) return; if (tries++ < 60) setTimeout(connect, Math.min(8000, 800 * tries)); };
  }
  document.addEventListener('astro:before-swap', () => { gone = true; ws?.close(); }, { once: true });
  connect();
}
