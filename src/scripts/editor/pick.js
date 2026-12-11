// The editor's own lists (Kirin, 7 December 2026: "Don't use browser dropdowns. Make your own."). Every <select> in the
// editor is dressed: the browser's control is put away and in its place stand a button showing what is chosen and, when
// pressed, a list in the editor's own look, with a search field where the list is long or asks for one. The <select> stays
// in the page and keeps its value and its change event, so whatever reads or sets it goes on working.
//   an option with data-top stands first, over a rule (New Series); one with data-none is only what the button says when
//   nothing is chosen, and is not in the list. Options in an <optgroup> stand under its label as a heading. An option with
//   data-face is set with that picture before its words (an empty one, with the place of a picture), data-note is said small
//   after them, and data-find is more to find it by than its words (a character's bracket and other names). An option with
//   data-font is set in that typeface (at data-fx times the size) with data-sample, a word in its script, after it.
import { plain } from '../../lib/plain.mjs';

const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids.filter((k) => k != null)); return node; };
const own = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
let open = null;
const shut = () => { if (!open) return; open.list.remove(); open.btn.setAttribute('aria-expanded', 'false'); open = null; };

export function dress(sel) {
  if (sel.dataset.dressed) return;
  sel.dataset.dressed = '1';
  const label = el('span', { className: 'sel-label' }), btn = el('button', { type: 'button', className: 'sel-now' }, label, el('span', { className: 'caret' }));
  const wrap = el('span', { className: `sel${sel.classList.contains('live-only') ? ' live-only' : ''}` }, btn);
  btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
  if (sel.getAttribute('aria-label')) btn.setAttribute('aria-label', sel.getAttribute('aria-label'));
  sel.classList.add('sel-native'); sel.tabIndex = -1;
  sel.after(wrap);
  const paint = () => { const o = sel.selectedOptions[0]; label.textContent = o ? o.textContent : ''; wrap.classList.toggle('none', !o || o.dataset.none != null); wrap.hidden = sel.hidden; };
  // Whatever sets the list's value or its options, the button says what is chosen.
  Object.defineProperty(sel, 'value', { configurable: true, get() { return own.get.call(sel); }, set(v) { own.set.call(sel, v); paint(); } });
  new MutationObserver(paint).observe(sel, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  sel.addEventListener('change', paint);
  sel.focus = () => btn.focus();
  paint();

  const pick = (o) => { shut(); if (own.get.call(sel) !== o.value) { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); sel.dispatchEvent(new Event('input', { bubbles: true })); } btn.focus(); };
  btn.onclick = () => {
    if (open?.btn === btn) return shut();
    shut();
    const all = [...sel.options].filter((o) => o.dataset.none == null), top = all.filter((o) => o.dataset.top != null), rest = all.filter((o) => o.dataset.top == null);
    const find = sel.dataset.search != null || all.length > 8 ? el('input', { type: 'text', className: 'sel-find', placeholder: 'Search', spellcheck: false, autocomplete: 'off' }) : null;
    find?.setAttribute('aria-label', 'Search');
    const items = el('div', { className: 'sel-items' }), list = el('div', { className: 'sel-list' }, find, items);
    list.setAttribute('role', 'listbox');
    // The list is outside the editor's page: without this the site's eased scrolling takes the wheel and the list stays still.
    list.dataset.lenisPrevent = '';
    let at = -1, shown = [];
    const draw = () => {
      const want = plain((find?.value || '').trim()), hit = (o) => !want || plain(`${o.textContent} ${o.dataset.find || ''}`).includes(want);
      const a = top.filter(hit), b = rest.filter(hit);
      shown = [...a, ...b];
      at = Math.max(0, shown.findIndex((o) => o.value === own.get.call(sel) && !want));
      const row = (o) => {
        const r = el('button', { type: 'button' });
        if (o.dataset.font) {
          // A typeface is shown in itself, with a word in its script where it is not Latin.
          r.className = 'typed'; r.style.fontFamily = `${o.dataset.font}, 'Neue Montreal', sans-serif`; r.style.fontSize = `${o.dataset.fx || 1}em`;
          r.append(el('span', { textContent: o.textContent }), ...(o.dataset.sample ? [el('small', { textContent: o.dataset.sample })] : []));
        } else if (o.dataset.face == null && o.dataset.note) {
          r.className = 'noted'; r.append(el('span', { textContent: o.textContent }), el('small', { textContent: o.dataset.note }));
        } else if (o.dataset.face == null) r.textContent = o.textContent;
        else { r.className = 'faced'; r.append(o.dataset.face ? el('img', { src: o.dataset.face, alt: '', loading: 'lazy' }) : el('i'), el('span', { textContent: o.textContent }), ...(o.dataset.note ? [el('small', { textContent: o.dataset.note })] : [])); }
        r.setAttribute('role', 'option'); if (o.value === own.get.call(sel)) r.setAttribute('aria-selected', 'true'); r.onclick = () => pick(o); return r;
      };
      // The rest stand under the headings of their groups, where they have them.
      const under = []; let group = null;
      for (const o of b) { const g = o.parentElement.tagName === 'OPTGROUP' ? o.parentElement.label : ''; if (g !== group) { group = g; if (g) under.push(el('span', { className: 'sel-head', textContent: g })); } under.push(row(o)); }
      items.replaceChildren(...[...a.map(row), a.length && b.length ? el('span', { className: 'sel-rule' }) : null, ...under, shown.length ? null : el('p', { className: 'sel-none', textContent: 'None' })].filter(Boolean));
      mark();
    };
    const mark = () => { [...items.querySelectorAll('button')].forEach((r, i) => { r.classList.toggle('on', i === at); if (i === at) r.scrollIntoView({ block: 'nearest' }); }); };
    list.onkeydown = (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); at = Math.max(0, Math.min(shown.length - 1, at + (ev.key === 'ArrowDown' ? 1 : -1))); mark(); }
      else if (ev.key === 'Enter') { ev.preventDefault(); if (shown[at]) pick(shown[at]); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); shut(); btn.focus(); }
      else if (ev.key === 'Tab') shut();
    };
    if (find) find.oninput = draw;
    document.body.append(list);
    open = { btn, list };
    btn.setAttribute('aria-expanded', 'true');
    draw();
    // Under the button, as wide as it at least; over it where there is no room below; never off the screen.
    const r = btn.getBoundingClientRect(), w = Math.max(r.width, Math.min(320, innerWidth - 20)), h = Math.min(list.offsetHeight, 360);
    list.style.width = `${Math.round(Math.max(200, Math.min(w, 420)))}px`;
    const below = innerHeight - r.bottom - 14, up = below < Math.min(h, 220) && r.top > below;
    list.style.maxHeight = `${Math.round(Math.max(140, Math.min(360, up ? r.top - 14 : below)))}px`;
    list.style.left = `${Math.round(Math.max(10, Math.min(r.left, innerWidth - list.offsetWidth - 10)))}px`;
    if (up) list.style.bottom = `${Math.round(innerHeight - r.top + 6)}px`; else list.style.top = `${Math.round(r.bottom + 6)}px`;
    (find || items.querySelector('.on') || items.querySelector('button') || list).focus?.();
    if (!find) list.tabIndex = -1;
  };
  btn.onkeydown = (ev) => { if (ev.key === 'ArrowDown' && open?.btn !== btn) { ev.preventDefault(); btn.click(); } };
}

/** Dresses every list in the editor, now and as more are made. */
let watching = false;
export function dressAll() {
  const mine = (node) => node.closest?.('#ed, .ed-bar, .ed-ask');
  document.querySelectorAll('#ed select, .ed-bar select, .ed-ask select').forEach(dress);
  if (watching) return;
  watching = true;
  new MutationObserver((changes) => { for (const c of changes) for (const node of c.addedNodes) { if (node.nodeType !== 1) continue; if (node.matches?.('select') && mine(node)) dress(node); else if (mine(node) || node.matches?.('.ed-ask')) node.querySelectorAll?.('select').forEach(dress); } }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('mousedown', (ev) => { if (open && !open.list.contains(ev.target) && !open.btn.contains(ev.target)) shut(); }, true);
  addEventListener('resize', shut);
  addEventListener('scroll', (ev) => { if (open && !open.list.contains(ev.target)) shut(); }, true);
  document.addEventListener('astro:before-swap', shut);
}
