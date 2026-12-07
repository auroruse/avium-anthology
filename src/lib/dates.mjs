// Dates as the site writes them. Nothing here needs the site's records, so the editor uses it in the browser too.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const parts = (d) => d.split('-').map(Number);
const one = (d, short) => { const [y, m, day] = parts(d); const mon = m && (short ? MONTHS[m - 1].slice(0, 3) : MONTHS[m - 1]); return [day, mon, y].filter(Boolean).join(' '); };
/** "18–19 July 1930", "22 Aug – 20 Dec 1927", "1905–1916", from two dates of any precision. */
export function span(from, to) {
  if (!from) return '';
  if (!to || to === from) return one(from);
  const [y1, m1, d1] = parts(from), [y2, m2, d2] = parts(to);
  if (y1 !== y2) return m1 || m2 ? `${one(from, true)} – ${one(to, true)}` : `${y1}–${y2}`;
  if (m1 && m1 === m2 && d1 && d2) return `${d1}–${d2} ${MONTHS[m1 - 1]} ${y1}`;
  if (m1 && m2) return `${[d1, MONTHS[m1 - 1].slice(0, 3)].filter(Boolean).join(' ')} – ${[d2, MONTHS[m2 - 1].slice(0, 3)].filter(Boolean).join(' ')} ${y1}`;
  return String(y1);
}
