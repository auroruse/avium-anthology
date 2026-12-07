// Signing in (DESIGN.md section 1): with GitHub, through the registry server the Football Engine signs its editors in with
// (Avium Football Engine/server/worker.js). The session is the same one, kept under the same name, so on the same site
// signing in to either signs in to both. It says who the person is and when it runs out; the server is asked again on
// every page whether it still stands.
import accounts from '../data/accounts.json';
import nations from '../data/nations.json';

const REGISTRY = 'https://avium-registry.avium.workers.dev', SESSION = 'avium-session', SCOPE = 'avium-scope';

// Coming back from GitHub, the address carries the session (#avium_session=...): it is taken out, and the address put back.
function arrive() {
  try {
    const h = location.hash, i = h.indexOf('avium_session=');
    if (i < 0) return;
    localStorage.setItem(SESSION, decodeURIComponent(h.slice(i + 'avium_session='.length).split(/[&#]/)[0]));
    history.replaceState(history.state, '', location.pathname + location.search + h.slice(0, i).replace(/[#&?]+$/, ''));
  } catch { /* private window */ }
}
/** Who is signed in: { token, login }, or null. */
export function session() {
  try {
    const token = localStorage.getItem(SESSION), b = (token || '').split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    if (!b) return null;
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b + '==='.slice((b.length + 3) % 4)), (c) => c.charCodeAt(0))));
    if (!o.login || !(o.exp > Date.now() / 1000)) { localStorage.removeItem(SESSION); return null; }
    return { token, login: String(o.login) };
  } catch { return null; }
}
/** What the person is here: the overseer, a writer for the nations their account holds, or a reader. */
export function standing(login) {
  let scope = null;
  try { const c = JSON.parse(localStorage.getItem(SCOPE)); if (c && c.login === login) scope = c; } catch { /* nothing kept */ }
  const held = Object.entries(accounts).filter(([, who]) => String(who).toLowerCase() === login.toLowerCase()).map(([id]) => nations[id]?.name || id);
  return { overseer: scope?.role === 'overseer', nations: held, label: scope?.role === 'overseer' ? 'Overseer' : held.length ? `Writer \u00b7 ${held.join(', ')}` : 'Reader' };
}
export const signIn = () => { location.href = `${REGISTRY}/login?return=${encodeURIComponent(location.href)}`; };
function signOut() {
  try { localStorage.removeItem(SESSION); localStorage.removeItem(SCOPE); } catch { /* private window */ }
  draw();
}

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
let asked = '';
function draw() {
  const box = document.getElementById('acct'), s = session();
  document.documentElement.classList.toggle('signed', !!s);
  if (!box) return;
  if (!s) {
    // The Sign In button is in the page as it is served: put it back if an account was drawn over it.
    if (!box.querySelector('.signin')) { box.replaceChildren(box.keep); }
    box.querySelector('.signin').onclick = signIn;
    return;
  }
  box.keep ||= box.querySelector('.signin');
  const role = el('span', { textContent: standing(s.login).label });
  const menu = el('div', { className: 'menu', hidden: true }, el('p', { className: 'who' }, el('b', { textContent: s.login }), role),
    el('button', { type: 'button', textContent: 'Sign Out', onclick: signOut }));
  menu.setAttribute('role', 'menu'); menu.lastChild.setAttribute('role', 'menuitem');
  const face = el('button', { type: 'button', className: 'me', title: s.login }, el('img', { src: `https://github.com/${encodeURIComponent(s.login)}.png?size=60`, alt: '' }));
  face.setAttribute('aria-haspopup', 'menu'); face.setAttribute('aria-label', `Signed In As ${s.login}`);
  const open = (yes) => { menu.hidden = !yes; face.setAttribute('aria-expanded', String(yes)); if (yes) menu.lastChild.focus(); };
  open(false); face.setAttribute('aria-expanded', 'false');
  face.onclick = () => open(menu.hidden);
  box.onkeydown = (ev) => { if (ev.key === 'Escape') { open(false); face.focus(); } };
  box.replaceChildren(face, menu);
  // The server says whether the session still stands, and whether this is the overseer. Once a page is enough.
  if (asked === s.token) return;
  asked = s.token;
  fetch(`${REGISTRY}/me`, { headers: { Authorization: `Bearer ${s.token}` } })
    .then((r) => { if (r.status === 401) signOut(); return r.ok ? r.json() : null; })
    .then((scope) => { if (!scope?.role) return; try { localStorage.setItem(SCOPE, JSON.stringify(scope)); } catch { /* private window */ } role.textContent = standing(s.login).label; })
    .catch(() => {});
}
document.addEventListener('click', (ev) => { const box = document.getElementById('acct'), menu = box?.querySelector('.menu'); if (menu && !menu.hidden && !box.contains(ev.target)) { menu.hidden = true; box.querySelector('.me')?.setAttribute('aria-expanded', 'false'); } });
arrive();
document.addEventListener('astro:after-swap', () => document.documentElement.classList.toggle('signed', !!session()));
document.addEventListener('astro:page-load', () => { arrive(); asked = ''; draw(); });
