import { getCollection } from 'astro:content';
import media from '../data/media.json';
import nations from '../data/nations.json';
import { url } from './base.mjs';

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
export const years = (from, to) => (!from ? '' : from.slice(0, 4) === (to || from).slice(0, 4) ? from.slice(0, 4) : `${from.slice(0, 4)}–${to.slice(0, 4)}`);
export const count = (n) => n.toLocaleString('en');
// A still's three sizes as addresses, and the file it is (raw) as the records name it.
export const still = (src) => (src ? { raw: src, src: url(src), mid: url(src.replace(/\.webp$/, '-800.webp')), thumb: url(src.replace(/\.webp$/, '-thumb.webp')), ...media[src] } : null);
export const nation = (id) => ({ id, name: nations[id]?.name || id || '', flag: nations[id] ? url(`/flags/${id}.webp`) : null });
export const code = (d) => (d.episode != null ? `S${d.season}E${d.episode}` : '');
export const href = (e) => url(`/${e.id}/`);
/** Whose story an episode is: the nation it is written for, else the nations that wrote it. */
export const of = (d) => (d.nation ? [].concat(d.nation) : d.authors);

/** The books on the shelf, in the order they stand (orders/shelf.yaml), and every series: the shelf's first, then the rest by nation. */
export function shelved({ series, orders }) {
  const shelf = [...new Set(orders.shelf.rows.filter((r) => r.series && series[r.series]).map((r) => r.series))].map((id) => series[id]);
  const weight = {};
  for (const s of Object.values(series)) weight[s.nation] = (weight[s.nation] || 0) + s.words;
  const rest = Object.values(series).filter((s) => !shelf.includes(s))
    .sort((a, b) => (weight[b.nation] - weight[a.nation]) || String(a.nation).localeCompare(String(b.nation)) || (a.from || '9').localeCompare(b.from || '9'));
  return { shelf, all: [...shelf, ...rest] };
}
/** An episode's opening lines: its first paragraph of narration, cut at a sentence. */
export function opening(body, most = 250) {
  for (const block of (body || '').split(/\n\s*\n/)) {
    const p = block.trim().replace(/\s+/g, ' ');
    if (!p || /^(#|\*\*|!\[|>|<|-{3}|\[)/.test(p) || /^[^.!?]{1,48}: /.test(p)) continue;
    const text = p.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '');
    if (text.length < 60) continue;
    if (text.length <= most) return text;
    const cut = text.slice(0, most), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    return end > 90 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
  }
  return '';
}

let cache;
/** Everything the pages draw from, built once: episodes in order, series with their figures, and the reading orders. */
export async function catalog() {
  if (cache) return cache;
  const episodes = (await getCollection('episodes')).sort((a, b) => a.data.series.localeCompare(b.data.series)
    || (a.data.season ?? 99) - (b.data.season ?? 99) || (a.data.episode ?? 999) - (b.data.episode ?? 999) || a.data.posted.localeCompare(b.data.posted));
  const records = Object.fromEntries((await getCollection('series')).map((s) => [s.id, s.data]));
  const series = {};
  for (const e of episodes) {
    const s = (series[e.data.series] ||= { id: e.data.series, name: records[e.data.series]?.name || e.data.series, episodes: [], words: 0, tally: {} });
    s.episodes.push(e); s.words += e.data.words;
    for (const n of of(e.data)) s.tally[n] = (s.tally[n] || 0) + 1;
  }
  for (const s of Object.values(series)) {
    // A series belongs to a nation when most of it is that nation's; a volume of many hands belongs to none.
    const [lead, share] = Object.entries(s.tally).sort((a, b) => b[1] - a[1])[0] || [];
    s.nation = share * 2 > s.episodes.length ? lead : null;
    const dated = s.episodes.filter((e) => e.data.set_from);
    s.from = dated.map((e) => e.data.set_from).sort()[0];
    s.to = dated.map((e) => e.data.set_to).sort().at(-1);
    s.cover = still(records[s.id]?.cover || s.episodes.find((e) => e.data.banner)?.data.banner);
    s.cloth = records[s.id]?.cloth; s.spine = records[s.id]?.spine;
    s.seasons = [...new Set(s.episodes.map((e) => e.data.season).filter((n) => n != null))];
    s.posted = s.episodes.map((e) => e.data.posted).sort().at(-1);
  }
  const byId = Object.fromEntries(episodes.map((e) => [e.id, e]));
  const orders = {};
  for (const o of await getCollection('orders')) {
    const rows = o.data.entries.map((x) => {
      if (x.title) return { ...x, episodes: [] };
      if (x.episode) return { ...x, episodes: [byId[x.episode]].filter(Boolean), title: byId[x.episode]?.data.title, one: true };
      const s = series[x.series];
      const eps = (s?.episodes || []).filter((e) => (x.season == null ? (x.from == null || (e.data.season ?? 1) === 1) : e.data.season === x.season)
        && (x.from == null || (e.data.episode >= x.from && e.data.episode <= x.to)));
      const part = [x.season != null && s.seasons.length > 1 ? `S${x.season}` : '', x.from != null ? (x.from === x.to ? `E${x.from}` : `E${x.from}–E${x.to}`) : ''].filter(Boolean).join(' ');
      return { ...x, episodes: eps, title: s?.name || x.series, part };
    });
    orders[o.id] = { id: o.id, name: o.data.name, rows, sequence: rows.flatMap((r) => r.episodes) };
  }
  return (cache = { episodes, series, orders, byId });
}
