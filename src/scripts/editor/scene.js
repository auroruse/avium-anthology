// A scene heading's time as fields (Kirin, 9 December 2026: "Standardize time and place in scene heading? Time: optional
// standardized hour, day, month, year fields, or custom"). The episode keeps it as the one line the reader shows ("14:30, 6 July
// 1930"): the fields are read out of that line and written back into it, so a file is the same either way. The place is words
// as typed, with no template (Kirin, 11 December 2026: "location shouldn't have a set template"), and a picker adds a city or a
// nation to it.
import BUILT from 'virtual:places';
import { placesFrom, fromAtlas } from '../../lib/places.mjs';
import { plain } from '../../lib/plain.mjs';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const TIME = ['hour', 'day', 'month', 'year'];

const M = MONTHS.join('|');
const CLOCK = new RegExp(`^(?:(\\d{1,2}:\\d{2})(?:,\\s*(?=\\S)|$))?(?:(\\d{1,2})\\s+(?=(?:${M})\\b))?(?:(${M})(?:\\s+(?=\\d)|$))?(\\d{1,4})?$`);
/** A heading's time as fields, or null where it is not one (it is then written as it stands: "Two hours later"). */
export function readTime(s) {
  const t = (s || '').trim();
  if (!t) return { hour: '', day: '', month: '', year: '' };
  const m = t.match(CLOCK);
  return m && m.slice(1).some(Boolean) ? { hour: m[1] || '', day: m[2] || '', month: m[3] || '', year: m[4] || '' } : null;
}
export const writeTime = (f) => [f.hour, [f.day, f.month, f.year].filter(Boolean).join(' ')].filter(Boolean).join(', ');

const low = (s) => plain(s).replace(/\.$/, '');
// The Atlas's list as it stood when the site was built, then as it stands now: read when the editor opens, and again when a
// tab left open is come back to after five minutes. If the Atlas cannot be reached, the list in hand stays.
let PLACES, NATION, readAt = 0;
function have(list) {
  PLACES = list;
  NATION = new Set(list.nations.flat().filter(Boolean).map(low));
  document.querySelectorAll('select.place-pick').forEach(fill);
}
async function refresh() {
  if (Date.now() - readAt < 300_000) return;
  readAt = Date.now();
  try { have(await placesFrom(fromAtlas)); } catch (e) { readAt = 0; console.warn(`The Atlas's places could not be read: ${e.message}`); }
}
// A city and a nation on the map are linked to it (Kirin, 9 December 2026: "City can have a link to its Talopedia link. As
// can nation", with the map's own addresses as the examples), and only by the editor's City / Nation list (Kirin, 11 December
// 2026: "cities/nations should only be linked if added thru the dropdown, and it should be made clear"): a name typed is words.
// A link belongs to the words it was made on, so it goes if they are taken out of the place; any other link a writer gave the
// place's words is kept the same way.
const MAP = 'https://auroruse.github.io/avium-atlas/';
export const mapped = (l) => l.url.startsWith(`${MAP}#city=`) || l.url.startsWith(`${MAP}#nation=`);
/** The link the list makes for a picked city or nation. */
export const mapLink = (kind, name) => ({ words: name, url: `${MAP}#${kind}=${encodeURIComponent(name)}` });
/** The links that still have their words in the place, or null. */
export function keepLinks(place, links) {
  const t = (place || '').toLowerCase(), out = (links || []).filter((l) => t.includes(l.words.toLowerCase()));
  return out.length ? out : null;
}
/** The links with one more (a name linked twice is linked once). */
export const addLink = (links, link) => [...(links || []).filter((l) => l.words.toLowerCase() !== link.words.toLowerCase()), link];
/** The place with a city or a nation added to it: after what is there, but a city goes before the nation that ends it. */
export function addPlace(place, kind, name) {
  const parts = (place || '').split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.some((p) => plain(p) === plain(name))) return parts.join(', ');
  if (kind === 'city' && parts.length && NATION.has(low(parts.at(-1)))) parts.splice(-1, 0, name); else parts.push(name);
  return parts.join(', ');
}
/** The list for the place: every nation, then every city (largest first) with its nation beside it. A <select> the editor dresses (pick.js); `take(kind, name)` is told what is picked. */
export function placeChoice(take) {
  const sel = el('select', { className: 'place-pick' });
  sel.setAttribute('aria-label', 'Link a city or nation'); sel.dataset.search = '';
  fill(sel);
  sel.onchange = () => { const [kind, ...name] = sel.value.split(':'); sel.value = ''; if (kind && name.length) take(kind, name.join(':')); };
  return sel;
}
function fill(sel) {
  const none = el('option', { value: '', textContent: 'Link City / Nation' });
  none.dataset.none = '';
  const opt = (value, text, note, find) => { const o = el('option', { value, textContent: text }); if (note) o.dataset.note = note; if (find) o.dataset.find = find; return o; };
  sel.replaceChildren(none,
    el('optgroup', { label: 'Nations' }, ...PLACES.nations.map(([common, official]) => opt(`nation:${common}`, common, '', official || ''))),
    el('optgroup', { label: 'Cities' }, ...PLACES.cities.map(([name, nation]) => opt(`city:${name}`, name, nation, nation))));
}

/** A field as the reader's form, or null where it cannot be one: 1430 and 14.30 are 14:30, jul and 7 are July. */
export const tidy = {
  hour: (v) => { const m = v.trim().match(/^(\d{1,2})[:.h]?(\d{2})$/); return !v.trim() ? '' : m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : null; },
  day: (v) => { const d = v.trim().replace(/(st|nd|rd|th)$/i, ''); return !d ? '' : /^\d{1,2}$/.test(d) && +d >= 1 && +d <= 31 ? String(+d) : null; },
  month: (v) => { const t = v.trim().toLowerCase(); if (!t) return ''; if (/^\d{1,2}$/.test(t)) return MONTHS[+t - 1] || null; return MONTHS.find((m) => t.length >= 3 && m.toLowerCase().startsWith(t)) || null; },
  year: (v) => { const t = v.trim(); return !t ? '' : /^\d{1,4}$/.test(t) ? t : null; },
};

/** What a field offers as it is typed: [words, note] pairs, the likeliest first. */
export function offers(kind, typed, near = '') {
  const t = plain(typed.trim());
  const rank = (list, name) => { const starts = [], has = []; for (const x of list) { const n = plain(name(x)); if (n.startsWith(t)) starts.push(x); else if (t && n.includes(t)) has.push(x); } return [...starts, ...has]; };
  if (kind === 'month') return rank(MONTHS, (m) => m).map((m) => [m, '']);
  return [];
}

/* ---------- the list a field offers, in the editor's own look ---------- */
const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids.filter((k) => k != null)); return node; };
have(BUILT); refresh();
addEventListener('focus', refresh);
let shown = null;
const shut = () => { shown?.list.remove(); shown = null; };
/** Gives an input a list of what it may be: shown as it is typed or focused, moved through with the arrows, taken with Enter or Tab or a press. */
export function offer(input, kind, near, take) {
  const draw = () => {
    const list = offers(kind, input.value, near());
    if (!list.length || (list.length === 1 && list[0][0] === input.value.trim())) return shut();
    const items = el('div', { className: 'sel-items' }), box = el('div', { className: 'sel-list scene-offers' }, items);
    box.setAttribute('data-lenis-prevent', '');
    list.forEach(([words, note], i) => {
      const b = el('button', { type: 'button', className: `faced${i === 0 ? ' on' : ''}`, tabIndex: -1 }, el('span', { textContent: words }), note ? el('small', { textContent: note }) : null);
      b.onpointerdown = (e) => { e.preventDefault(); shut(); take(words); };
      items.append(b);
    });
    const r = input.getBoundingClientRect();
    Object.assign(box.style, { left: `${r.left}px`, top: `${r.bottom + 6}px`, minWidth: `${Math.max(200, r.width)}px`, maxHeight: '300px' });
    shut(); document.body.append(box); shown = { list: box, input, items: [...items.children], list2: list, at: 0 };
  };
  input.addEventListener('input', draw);
  input.addEventListener('focus', () => { draw(); });
  input.addEventListener('blur', () => { if (shown?.input === input) shut(); });
  input.addEventListener('keydown', (e) => {
    if (shown?.input !== input) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation();
      shown.items[shown.at].classList.remove('on');
      shown.at = (shown.at + (e.key === 'ArrowDown' ? 1 : -1) + shown.items.length) % shown.items.length;
      shown.items[shown.at].classList.add('on'); shown.items[shown.at].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      const words = shown.list2[shown.at][0];
      shut();
      if (words !== input.value.trim()) take(words);
    } else if (e.key === 'Escape') { e.stopPropagation(); shut(); }
  }, true);
}

/* ---------- the hour: a 24-hour clock, picked ---------- */
// (Kirin, 9 December 2026: "Standardize hour to a 24-hour & minute selector".) The field is not typed in: pressed, it opens
// two columns, the hours 00 to 23 and the minutes 00 to 59. An hour picked keeps the minute (00 if there was none) and the
// list stays open for the minute; a minute picked shuts it. Backspace or Delete on the field empties it.
const two = (k) => String(k).padStart(2, '0');
export function clock(input, take) {
  input.readOnly = true;
  let box = null;
  const close = () => { box?.remove(); box = null; removeEventListener('pointerdown', away, true); };
  const away = (e) => { if (box && !box.contains(e.target) && e.target !== input) close(); };
  const draw = () => {
    const [h, m] = (input.value.match(/^(\d{2}):(\d{2})$/) || []).slice(1);
    const column = (n, now, label, pick) => {
      const items = el('div', { className: 'sel-items clock-col' });
      items.setAttribute('aria-label', label);
      for (let k = 0; k < n; k++) { const b = el('button', { type: 'button', textContent: two(k), tabIndex: -1, className: two(k) === now ? 'on' : '' }); b.onpointerdown = (e) => { e.preventDefault(); pick(two(k)); }; items.append(b); }
      return items;
    };
    const hours = column(24, h, 'Hour', (v) => { take(`${v}:${m || '00'}`); draw(); });
    const mins = column(60, m, 'Minute', (v) => { take(`${h || '00'}:${v}`); close(); });
    const clear = el('button', { type: 'button', className: 'clock-clear', textContent: 'Clear', tabIndex: -1 });
    clear.onpointerdown = (e) => { e.preventDefault(); take(''); close(); };
    const next = el('div', { className: 'sel-list clock' }, el('div', { className: 'clock-cols' }, hours, mins), clear);
    next.setAttribute('data-lenis-prevent', '');
    const r = input.getBoundingClientRect();
    Object.assign(next.style, { left: `${r.left}px`, top: `${r.bottom + 6}px` });
    if (box) box.replaceWith(next); else { document.body.append(next); addEventListener('pointerdown', away, true); }
    box = next;
    for (const col of [hours, mins]) col.querySelector('.on')?.scrollIntoView({ block: 'center' });
  };
  input.addEventListener('pointerdown', (e) => { e.preventDefault(); input.focus(); if (box) close(); else draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' || e.key === 'Delete') { if (input.value) { e.preventDefault(); e.stopPropagation(); take(''); close(); } }
    else if (e.key === 'Escape') { if (box) { e.stopPropagation(); close(); } }
    else if (e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); if (!box) draw(); }
  });
  input.addEventListener('blur', () => setTimeout(() => { if (box && !box.contains(document.activeElement)) close(); }, 0));
}
