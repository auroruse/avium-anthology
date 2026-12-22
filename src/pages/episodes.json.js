// Every episode as Avium's Discord bot shows it: its name, its series and number, its opening lines, its picture, and its
// place in the Main Line reading order (`order`, counted from 0) when it is in it. `days` are the full dates it is set on.
import { catalog, opening, nation, code, of, span, href } from '../lib/catalog.mjs';
import { url } from '../lib/base.mjs';

export async function GET() {
  const { episodes, series, orders } = await catalog();
  const line = orders['main-line'].rows.filter((r) => r.one && r.episodes.length);
  const place = new Map(line.map((r, i) => [r.episodes[0].id, { order: i, tier: r.tier }]));
  return new Response(JSON.stringify(episodes.map((e) => {
    const d = e.data, n = nation(of(d)[0]);
    return {
      id: e.id, title: d.title, series: series[d.series].name, code: code(d), url: href(e), lede: opening(e.body, 300),
      picture: d.banner ? url(d.banner) : series[d.series].cover?.src || null, flag: n.flag, writers: d.authors.map((a) => nation(a).name),
      set: span(d.set_from, d.set_to), days: (d.ic_dates || []).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)), words: d.words, posted: d.posted, ...place.get(e.id),
    };
  })), { headers: { 'content-type': 'application/json' } });
}
