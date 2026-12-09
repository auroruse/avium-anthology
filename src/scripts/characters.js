// The Characters page (DESIGN.md section 3): a light that follows the pointer over the cast, the search and the order,
// and a character opened as a sheet over the page.
//
// The light is Chroma Grid, and the turning card on the sheet Profile Card's tilt, both from React Bits (reactbits.dev),
// ported to run without React and set in this site's own look: no rounded corners, no tints, no foil.
// Copyright (c) 2026 David Haz. MIT + Commons Clause: free to use as part of a website; the components themselves are
// not to be sold or redistributed.
import { gsap } from 'gsap';
import { still } from './site.js';
import { plain } from '../lib/plain.mjs';

const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids.filter((k) => k != null)); return node; };
const count = (n) => n.toLocaleString('en');
let undo = [];
const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); undo.push(() => target.removeEventListener(type, fn, opts)); };

/** The light over the cast: it goes after the pointer and fades when the pointer leaves. */
function light(root) {
  const state = { x: 0, y: 0, tx: 0, ty: 0, power: 0, target: 0, primed: false, cx: 0, cy: 0 };
  let raf = 0, last = 0;
  const calm = still();
  const place = () => {
    const box = root.getBoundingClientRect();
    for (const node of root.querySelectorAll('[data-area]')) {
      if (!node.offsetParent) continue;
      const r = node.getBoundingClientRect();
      node.style.setProperty('--ox', `${(r.left - box.left).toFixed(1)}px`);
      node.style.setProperty('--oy', `${(r.top - box.top).toFixed(1)}px`);
    }
  };
  const frame = (now) => {
    raf = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    const follow = calm ? 1 : 1 - Math.exp(-dt / 0.144);
    state.x += (state.tx - state.x) * follow; state.y += (state.ty - state.y) * follow;
    state.power += (state.target - state.power) * (calm ? 1 : 1 - Math.exp(-dt / (state.target > state.power ? 0.1 : 0.21)));
    const settled = Math.abs(state.tx - state.x) < 0.1 && Math.abs(state.ty - state.y) < 0.1 && Math.abs(state.target - state.power) < 0.002;
    if (settled) { state.power = state.target; last = 0; } else raf = requestAnimationFrame(frame);
    root.style.setProperty('--cx', `${state.x.toFixed(1)}px`); root.style.setProperty('--cy', `${state.y.toFixed(1)}px`);
    root.style.setProperty('--power', state.power.toFixed(3));
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const aim = () => {
    const box = root.getBoundingClientRect();
    state.tx = state.cx - box.left; state.ty = state.cy - box.top;
    if (!state.primed || state.power < 0.02) { state.x = state.tx; state.y = state.ty; state.primed = true; }
    wake();
  };
  const move = (ev) => { if (ev.pointerType === 'touch') return; state.cx = ev.clientX; state.cy = ev.clientY; state.target = 1; aim(); };
  const leave = () => { state.target = 0; wake(); };
  on(root, 'pointermove', move); on(root, 'pointerdown', move); on(root, 'pointerleave', leave); on(root, 'pointercancel', leave);
  // The page scrolls under a pointer that has not moved: the light stays with the pointer.
  on(window, 'scroll', () => { if (state.target) aim(); }, { passive: true });
  const sized = new ResizeObserver(place);
  sized.observe(root);
  undo.push(() => { cancelAnimationFrame(raf); sized.disconnect(); });
  place();
  return place;
}

function start() {
  undo.splice(0).forEach((fn) => fn());
  document.querySelector('.sheet')?.remove();
  const page = document.querySelector('#folk'), roots = [...document.querySelectorAll('#folk .cast')], store = document.querySelector('#folk-data');
  if (!roots.length || !store) return;
  const data = JSON.parse(store.textContent), cards = roots.flatMap((r) => [...r.children]);
  // The light is for the cards; the index of minor characters goes without it (it stalled the page).
  const lights = roots.filter((r) => !r.closest('.minor')).map(light), place = () => lights.forEach((fn) => fn());

  // Search and order.
  const find = document.querySelector('#folk-find'), none = document.querySelector('#folk-none');
  const sift = () => {
    const want = plain(find.value.trim());
    let shown = 0;
    for (const li of cards) { li.hidden = !!want && !plain(li.dataset.name).includes(want); if (!li.hidden) shown++; }
    for (const r of roots) r.closest('.group').hidden = ![...r.children].some((li) => !li.hidden);
    none.hidden = shown > 0;
    place(); window.lenis?.resize();
  };
  on(find, 'input', sift);
  for (const b of document.querySelectorAll('.folk .order button')) on(b, 'click', () => {
    document.querySelectorAll('.folk .order button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    const by = b.dataset.order;
    for (const r of roots) r.append(...[...r.children].sort((x, y) => (by === 'name' ? x.dataset.name.localeCompare(y.dataset.name) : x.dataset.rank - y.dataset.rank)));
    place();
  });

  // A character, opened.
  let sheet = null, from = null;
  const shut = (keep) => {
    if (!sheet) return;
    const gone = sheet; sheet = null;
    if (!keep && location.hash) history.replaceState(null, '', location.pathname + location.search);
    window.lenis?.start();
    const end = () => gone.remove();
    if (still()) end(); else gsap.to(gone, { opacity: 0, duration: 0.2, ease: 'power1.out', onComplete: end });
    from?.focus({ preventScroll: true });
  };
  const open = (i, card) => {
    const p = data.people[i];
    if (!p) return;
    shut(true);
    from = card || page.querySelector(`.who[data-i="${i}"]`);
    // Only a portrait is shown large: a profile picture is too small for it (Kirin, 7 December 2026).
    const plate = p.portrait ? el('div', { className: 'sheet-plate' }, el('div', { className: 'card' }, el('img', { src: p.portrait, alt: '' }), el('span', { className: 'glare' }))) : null;
    const closer = el('button', { type: 'button', className: 'sheet-shut', textContent: 'Close' });
    // What a line is given to them by in the editor, and the names they also go by.
    const names = el('p', { className: 'sheet-names' }, el('span', {}, 'Bracket', el('b', { textContent: p.bracket })), p.also.length ? el('span', {}, 'Aliases', el('b', { textContent: p.also.join(', ') })) : null);
    const facts = el('p', { className: 'sheet-facts' },
      el('span', {}, el('b', { textContent: count(p.lines) }), 'Lines'),
      el('span', {}, el('b', { textContent: count(p.at.length) }), 'Appearances'),
      p.article ? el('a', { href: p.article, target: '_blank', rel: 'noopener' }, el('img', { src: data.icon, alt: '' }), 'Talopedia') : null);
    const pics = p.pics.length ? el('div', { className: 'sheet-pics' }, ...p.pics.map((src) => el('img', { src, alt: '', loading: 'lazy' }))) : null;
    const list = el('div', { className: 'sheet-list' }, el('p', { className: 'cols' }, el('span', { textContent: 'Appearances' }), el('span', { textContent: 'Lines' })));
    list.dataset.lenisPrevent = '';
    let series = -1;
    for (const [at, n] of p.at) {
      const [title, code, href, s] = data.eps[at];
      if (s !== series) { series = s; list.append(el('h3', { textContent: data.series[s] })); }
      list.append(el('a', { href }, el('span', { className: 'c num', textContent: code }), el('span', { className: 't', textContent: title }), el('span', { className: 'n num', textContent: count(n) })));
    }
    const side = el('div', { className: 'sheet-side' }, el('div', { className: 'sheet-top' }, el('h2', { textContent: p.name }), closer), names, facts, pics, list);
    sheet = el('div', { className: 'sheet' }, el('div', { className: plate ? 'sheet-box' : 'sheet-box lone' }, plate, side));
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', p.name);
    document.body.append(sheet);
    history.replaceState(null, '', `#${p.slug}`);
    window.lenis?.stop();
    closer.onclick = () => shut();
    sheet.onmousedown = (ev) => { if (ev.target === sheet) shut(); };
    sheet.onkeydown = (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); shut(); }
      // The sheet keeps the keyboard while it is open.
      if (ev.key === 'Tab') { const stops = [...sheet.querySelectorAll('a, button')], a = stops[0], z = stops.at(-1); if (ev.shiftKey && document.activeElement === a) { ev.preventDefault(); z.focus(); } else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); } }
    };
    closer.focus({ preventScroll: true });
    // The card turns a little toward the pointer.
    if (plate && !still() && matchMedia('(hover: hover)').matches) {
      plate.onpointermove = (ev) => {
        const r = plate.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
        plate.classList.add('held');
        plate.style.setProperty('--ry', `${((x - 0.5) * 12).toFixed(2)}deg`); plate.style.setProperty('--rx', `${((0.5 - y) * 9).toFixed(2)}deg`);
        plate.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`); plate.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
      };
      plate.onpointerleave = () => { plate.classList.remove('held'); plate.style.setProperty('--rx', '0deg'); plate.style.setProperty('--ry', '0deg'); };
    }
    // The plate that was pressed grows into the sheet's, and the rest comes up after it.
    if (!still()) {
      gsap.from(sheet, { backgroundColor: '#00000000', duration: 0.25, ease: 'power1.out', clearProps: 'backgroundColor' });
      const a = from?.querySelector('.plate')?.getBoundingClientRect(), b = plate?.getBoundingClientRect();
      if (plate && a && a.width && b.width) gsap.from(plate, { x: a.left - b.left, y: a.top - b.top, scaleX: a.width / b.width, scaleY: a.height / b.height, transformOrigin: '0 0', duration: 0.55, ease: 'power3.out', clearProps: 'transform' });
      gsap.from(side.children, { opacity: 0, y: 14, duration: 0.4, stagger: 0.05, delay: plate ? 0.12 : 0, ease: 'power2.out', clearProps: 'opacity,transform' });
    }
  };
  on(page, 'click', (ev) => {
    const card = ev.target.closest?.('.who');
    if (!card || ev.metaKey || ev.ctrlKey) return;
    ev.preventDefault();
    open(+card.dataset.i, card);
  });
  // An address that names a character opens them.
  const named = () => { const i = data.people.findIndex((p) => `#${p.slug}` === decodeURIComponent(location.hash)); if (i >= 0) open(i); else shut(true); };
  on(window, 'hashchange', named);
  undo.push(() => { sheet?.remove(); sheet = null; window.lenis?.start(); });
  if (location.hash) named();
}
document.addEventListener('astro:page-load', start);
document.addEventListener('astro:before-swap', () => undo.splice(0).forEach((fn) => fn()));
