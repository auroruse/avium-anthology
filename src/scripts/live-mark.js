// The Live mark in the bar (DESIGN.md section 5): while a session is being written, a mark that opens it.
// The server is asked once a page, and not at all until it is deployed.
import { LIVE } from '../lib/server.mjs';
import { url } from '../lib/base.mjs';

let asked = 0, rooms = [];
async function mark() {
  const a = document.getElementById('live-mark');
  if (!a || !LIVE) return;
  if (Date.now() - asked > 30000) { asked = Date.now(); try { rooms = await (await fetch(`${LIVE}/live`)).json(); } catch { rooms = []; } }
  if (!Array.isArray(rooms)) rooms = [];
  a.hidden = !rooms.length;
  a.href = rooms.length === 1 ? `${url('/live/')}?id=${rooms[0].id}` : url('/live/');
  if (rooms.length) a.title = rooms.map((r) => r.title).join(', ');
}
document.addEventListener('astro:page-load', mark);
