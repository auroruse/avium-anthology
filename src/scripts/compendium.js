// The Compendium (DESIGN.md section 5): the side list, the sortable tables, and the turn between the arcs and the reading order.
// The side list is after React Bits' Line Sidebar and the way rows arrive is after its Animated List, both written here by hand.
import { gsap } from 'gsap';
import { still } from './site.js';

const store = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window */ } };
let done = null;

function compendium() {
  done?.abort(); done = null;
  const root = document.getElementById('comp');
  if (!root) return;
  done = new AbortController();
  const on = (el, ev, fn, opt) => el.addEventListener(ev, fn, { signal: done.signal, ...opt });
  const moving = !still();
  const nav = root.querySelector('.lines'), lists = Object.fromEntries([...nav.children].map((l) => [l.dataset.for, l]));
  const views = Object.fromEntries([...root.querySelectorAll('.view')].map((v) => [v.dataset.view, v]));
  const flip = root.querySelector('#order');

  // The side list: the lines near the pointer lengthen, by how near they are.
  const links = () => [...nav.querySelectorAll('div:not([hidden]) a')];
  on(nav, 'pointermove', (ev) => {
    const reach = 96;
    for (const a of links()) {
      const r = a.getBoundingClientRect(), d = Math.abs(ev.clientY - (r.top + r.height / 2)), k = Math.max(0, 1 - d / reach);
      a.style.setProperty('--k', a.hasAttribute('aria-current') ? 1 : (k * k * (3 - 2 * k)).toFixed(3));
    }
  });
  on(nav, 'pointerleave', () => links().forEach((a) => a.style.removeProperty('--k')));
  on(nav, 'click', (ev) => {
    const a = ev.target.closest('a'); if (!a) return;
    ev.preventDefault();
    const to = document.getElementById(a.getAttribute('href').slice(1));
    if (window.lenis) window.lenis.scrollTo(to, { offset: -76, duration: 0.9 }); else to.scrollIntoView({ behavior: moving ? 'smooth' : 'auto' });
  });
  // The section on the screen is marked in the side list.
  const spy = new IntersectionObserver((seen) => {
    for (const s of seen) {
      if (!s.isIntersecting) continue;
      const a = nav.querySelector(`a[href="#${s.target.id}"]`); if (!a || a.closest('[hidden]')) continue;
      a.parentElement.querySelectorAll('[aria-current]').forEach((x) => x.removeAttribute('aria-current'));
      a.setAttribute('aria-current', 'true');
    }
  }, { rootMargin: '-25% 0px -65% 0px' });
  root.querySelectorAll('.group, .part').forEach((s) => spy.observe(s));
  done.signal.addEventListener('abort', () => spy.disconnect());

  // Tables sort by the column pressed; pressing it again turns it round. Rows slide to their new places.
  root.querySelectorAll('[data-sortable]').forEach((table) => {
    const heads = [...table.querySelectorAll('.heads button')];
    heads.forEach((b) => on(b, 'click', () => {
      const dir = b.getAttribute('aria-pressed') === 'true' ? -(+b.dataset.dir || 1) : (b.dataset.key === 'eps' || b.dataset.key === 'words' ? -1 : 1);
      heads.forEach((h) => h.setAttribute('aria-pressed', h === b ? 'true' : 'false')); b.dataset.dir = dir;
      // A run of meetings is one row; the meetings inside it go wherever it goes.
      const rows = [...table.querySelectorAll('.row:not(.heads):not(.member)')], all = [...table.querySelectorAll('.row:not(.heads)')], was = new Map(all.map((r) => [r, r.getBoundingClientRect().top]));
      const key = b.dataset.key, text = key === 'name' || key === 'nation' || key === 'set';
      const at = (r) => (key === 'set' ? r.dataset.setFrom ?? r.dataset.set : r.dataset[key]);
      rows.sort((p, q) => dir * (text ? at(p).localeCompare(at(q)) : at(p) - at(q)) || p.dataset.rank - q.dataset.rank);
      rows.forEach((r) => { table.append(r); if (r.classList.contains('set')) all.filter((m) => m.dataset.in === r.dataset.set).forEach((m) => table.append(m)); });
      // The covers above the table stand in the order of its rows.
      const shelf = table.closest('.group')?.querySelector('.books');
      if (shelf) {
        const books = [...shelf.children], at = new Map(books.map((k) => [k, k.getBoundingClientRect().left]));
        const place = (k) => rows.findIndex((r) => r.getAttribute('href') === k.getAttribute('href'));
        books.sort((p, q) => place(p) - place(q)).forEach((k) => shelf.append(k));
        if (moving) books.forEach((k) => { const dx = at.get(k) - k.getBoundingClientRect().left; if (dx) gsap.fromTo(k, { x: dx }, { x: 0, duration: 0.6, ease: 'power3.out', overwrite: true, clearProps: 'transform' }); });
      }
      if (moving) all.filter((r) => !r.hidden).forEach((r) => { const dy = was.get(r) - r.getBoundingClientRect().top; if (dy) gsap.fromTo(r, { y: dy }, { y: 0, duration: 0.6, ease: 'power3.out', overwrite: true }); });
    }));
  });

  // The checklist, kept in this browser.
  const read = new Set(store('aa:done', []));
  const tally = nav.querySelector('[data-done]');
  const mark = (step) => { const yes = read.has(step.dataset.id); step.classList.toggle('done', yes); step.querySelector('.tick').setAttribute('aria-checked', yes ? 'true' : 'false'); };
  const steps = [...root.querySelectorAll('.step[data-id]')];
  const count = () => { tally.textContent = steps.filter((s) => read.has(s.dataset.id)).length; };
  steps.forEach((step) => { mark(step); on(step.querySelector('.tick'), 'click', () => {
    if (read.has(step.dataset.id)) read.delete(step.dataset.id); else read.add(step.dataset.id);
    keep('aa:done', [...read]); mark(step); count();
  }); });
  count();

  // The tiers shown: Required, Recommended, Optional, each on or off, kept in this browser. A part left empty goes with its rows.
  const off = new Set(store('aa:tiers-off', []));
  const picks = [...nav.querySelectorAll('.tiers button')];
  const sift = () => {
    picks.forEach((b) => b.setAttribute('aria-pressed', off.has(b.dataset.tier) ? 'false' : 'true'));
    steps.forEach((s) => { s.hidden = off.has(s.dataset.tier); });
    root.querySelectorAll('.part').forEach((p) => {
      const none = !p.querySelector('.step:not([hidden])');
      p.hidden = none; nav.querySelector(`a[href="#${p.id}"]`).hidden = none;
    });
    window.lenis?.resize();
  };
  picks.forEach((b) => on(b, 'click', () => {
    if (off.has(b.dataset.tier)) off.delete(b.dataset.tier); else if (off.size < 2) off.add(b.dataset.tier);
    keep('aa:tiers-off', [...off]); sift();
  }));
  sift();

  // The turn: what is on the screen leaves a row at a time, the other arrangement arrives a row at a time.
  let busy = false;
  const seen = (view) => [...view.querySelectorAll('.group > h2, .part > h2, .books, .row, .step, .none')].filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).filter((el) => !el.parentElement.closest('.step'));
  function show(name, animate) {
    const to = views[name], from = views[name === 'order' ? 'arcs' : 'order'];
    flip.setAttribute('aria-checked', name === 'order' ? 'true' : 'false');
    keep('aa:order', name === 'order');
    const swap = () => {
      from.hidden = true; to.hidden = false;
      for (const [k, l] of Object.entries(lists)) l.hidden = k !== name;
      window.lenis?.resize();
    };
    if (!animate || !moving) return swap();
    busy = true;
    const top = root.querySelector('.cols').getBoundingClientRect().top + scrollY - 76;
    gsap.to([...seen(from), ...links()], { opacity: 0, x: -28, duration: 0.28, ease: 'power2.in', stagger: { amount: 0.3 }, onComplete: () => {
      gsap.set([...from.querySelectorAll('*'), ...nav.querySelectorAll('a')], { clearProps: 'opacity,transform' });
      swap();
      if (scrollY > top) { if (window.lenis) window.lenis.scrollTo(top, { immediate: true }); else scrollTo(0, top); }
      gsap.fromTo([...links(), ...seen(to)], { opacity: 0, y: 22, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: 'power3.out', stagger: { amount: 0.6 }, clearProps: 'opacity,transform', onComplete: () => { busy = false; } });
    } });
  }
  on(flip, 'click', () => { if (!busy) show(flip.getAttribute('aria-checked') === 'true' ? 'arcs' : 'order', true); });
  if (store('aa:order', false)) show('order', false);
}
document.addEventListener('astro:page-load', compendium);
document.addEventListener('astro:before-swap', () => { done?.abort(); done = null; });
