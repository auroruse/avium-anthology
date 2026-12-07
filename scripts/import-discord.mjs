#!/usr/bin/env node
/**
 * Turns the Discord forum export (one JSON per thread) into episode files.
 *
 *   node scripts/import-discord.mjs                    every exported thread
 *   node scripts/import-discord.mjs --only Sundown     threads whose title contains the text
 *   node scripts/import-discord.mjs --from <dir>       an export folder other than the default
 *
 * Writes src/content/episodes/<series>/<episode>.md, saves each image to public/media/ as a
 * WebP no wider than 1600 px (an image already converted is left alone), and
 * writes import/report.json: what each thread became and what in it still needs a rule.
 * Hand corrections live in import/series-map.json (thread id -> series, season, episode,
 * title, and ic_dates for an episode whose text never states its date) and import/accounts.json
 * (Discord username -> Talopedia nation id, { nation, for } when the writer's stories belong to
 * another nation, or false to leave that writer's threads out). import/fixes.json corrects the
 * text itself (thread id -> [{ from, to, why }]): each `from` must occur exactly once in the thread.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const FROM = path.resolve(arg('--from') || path.join(ROOT, '..', 'Discord Story Export', 'export'));
const ONLY = arg('--only');
const OUT = path.join(ROOT, 'src', 'content', 'episodes');
const MEDIA = path.join(ROOT, 'public', 'media');
const readJson = (p, fallback) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fallback);
const SERIES_MAP = readJson(path.join(ROOT, 'import', 'series-map.json'), {});
const ACCOUNTS = readJson(path.join(ROOT, 'import', 'accounts.json'), {});
const FIXES = readJson(path.join(ROOT, 'import', 'fixes.json'), {});

const slug = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const ROMAN = { i: 1, v: 5, x: 10 };
const roman = (s) => [...s.toLowerCase()].reduce((n, c, i, a) => n + (ROMAN[c] < (ROMAN[a[i + 1]] || 0) ? -ROMAN[c] : ROMAN[c]), 0);

/** "Sundown | S1E2: Kakugi V" and its cousins. Anything it cannot read is one for the series map. */
function readTitle(name) {
  const bar = name.indexOf('|');
  if (bar < 0) return { series: null, title: name.trim() };
  const series = name.slice(0, bar).trim();
  const rest = name.slice(bar + 1).replace(/^\|/, '').trim();
  let m;
  if ((m = rest.match(/^S(\d+)\s*E(\d+)\s*[:.]\s*(.+)$/i))) return { series, season: +m[1], episode: +m[2], title: m[3].trim() };
  if ((m = rest.match(/^E(\d+)\s*[:.]\s*(.+)$/i))) return { series, season: 1, episode: +m[1], title: m[2].trim() };
  if ((m = rest.match(/^([IVX]+)\s*[:.]\s*(.+)$/i))) return { series, season: 1, episode: roman(m[1]), title: m[2].trim() };
  return { series, title: rest };
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON = MONTHS.map((m) => (m.length > 3 ? `${m}|${m.slice(0, 3)}\\.?` : m)).join('|') + '|sept\\.?';
const two = (n) => String(n).padStart(2, '0');
const monthOf = (word) => two(MONTHS.findIndex((m) => m.startsWith(word.toLowerCase().slice(0, 3))) + 1);
/**
 * The in-world dates a scene header names, most exact reading first: a full date as
 * YYYY-MM-DD ("29 June, 1935", "June 23rd, 1926", "1923 OCT 22", "17/11/1929"), a month as
 * YYYY-MM ("March, 1928"), and a season or a bare year as YYYY ("Winter, 1905").
 */
function datesIn(text) {
  const out = [];
  // Underlining and the bars some writers frame a header with would otherwise glue onto the year.
  let rest = text.replace(/[_|]/g, ' ');
  const take = (pattern, read) => { rest = rest.replace(new RegExp(pattern, 'gi'), (...m) => { out.push(read(m)); return ' '; }); };
  take(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+(${MON}),?\\s+(\\d{4})\\b`, (m) => `${m[3]}-${monthOf(m[2])}-${two(m[1])}`);
  take(`\\b(${MON})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, (m) => `${m[3]}-${monthOf(m[1])}-${two(m[2])}`);
  take(`\\b(\\d{4})\\s+(${MON})\\s+(\\d{1,2})\\b`, (m) => `${m[1]}-${monthOf(m[2])}-${two(m[3])}`);
  take('\\b(\\d{1,2})/(\\d{1,2})/(\\d{4})\\b', (m) => (+m[2] > 12 ? `${m[3]}-${two(m[1])}-${two(m[2])}` : `${m[3]}-${two(m[2])}-${two(m[1])}`));
  take(`\\b(${MON})(?:\\s+of)?,?\\s+(\\d{4})\\b`, (m) => `${m[2]}-${monthOf(m[1])}`);
  take('\\b(?:winter|spring|summer|autumn|fall)(?:\\s+of)?,?\\s+(\\d{4})\\b', (m) => m[1]);
  take('\\b(1[89]\\d{2})\\b(?!\\s*(?:hrs|hours|h\\b|m\\b|km))', (m) => m[1]);
  return out;
}

const BREAK = '***';   // a scene break, as markdown writes one
const DIVIDER = /^#*\s*[~=*_\-—–]{5,}\s*$/;   // a drawn rule: ~~-----~~, ==-----==, a row of dashes
const QUOTES = '"“”';
/** A line that is one quoted span loses the quotes: the speaker's name already says it is speech. */
function unquote(s) {
  const t = s.trim();
  if (t.length < 2 || !QUOTES.includes(t[0]) || !QUOTES.includes(t.at(-1))) return s;
  const inner = t.slice(1, -1);
  return [...inner].some((c) => QUOTES.includes(c)) ? s : inner;
}
const yaml = (v) => (Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(', ')}]` : JSON.stringify(v));

function convert(thread) {
  const meta = { ...readTitle(thread.name), ...(SERIES_MAP[thread.id] || {}) };
  const seriesSlug = slug(meta.series || 'standalone');
  const num = meta.episode != null ? `s${meta.season}e${String(meta.episode).padStart(2, '0')}-` : '';
  const epSlug = num + slug(meta.title);
  const notes = { comments: 0, unquoted: 0, spoilers: 0, mentions: 0, subtext: 0, underline: 0, undatedHeaders: [] };

  // Who wrote it: the account that opened the thread, and any other account that posted a
  // scene header or more than a few messages. Everybody else is a reader commenting.
  const people = thread.messages.filter((m) => !m.webhook_id && !m.author.bot);
  const tally = {};
  for (const m of people) (tally[m.author.username] ||= { n: 0, head: false, id: m.author.id }).n++, tally[m.author.username].head ||= m.content.startsWith('#');
  const writers = Object.entries(tally).filter(([, t]) => t.id === thread.owner_id || t.head || t.n >= 5).map(([u]) => u);

  const blocks = [], cast = [], dates = [], loose = [], images = [];
  for (const m of thread.messages) {
    if (m.author.bot && !m.webhook_id) continue;
    if (!m.webhook_id && !writers.includes(m.author.username)) { notes.comments++; continue; }
    for (const a of m.attachments) {
      if (!a.local) continue;
      // A picture many times wider than tall is a divider strip a writer posted between scenes.
      if (a.width && a.height && a.width / a.height > 6) { blocks.push(BREAK); continue; }
      const file = images.length ? `image-${images.length + 1}.webp` : 'banner.webp';
      images.push({ from: path.join(FROM, a.local), file });
      if (images.length > 1) blocks.push(`![](/media/${seriesSlug}/${epSlug}/${file})`);
    }
    let text = m.content.replace(/<a?:(\w+):\d+>/g, ':$1:').trim()
      // Discord lets a code block start and end mid-line. Markdown reads the words after an opening
      // fence as a language and drops them, and wants the closing fence alone, so both go on their own lines.
      .replace(/```([\s\S]*?)```/g, (_, inner) => '```\n' + inner.replace(/^\n+|\n+$/g, '') + '\n```');
    if (!text) continue;
    notes.spoilers += (text.match(/\|\|.+?\|\|/gs) || []).length;
    notes.mentions += (text.match(/<[@#][!&]?\d+>/g) || []).length;
    notes.subtext += (text.match(/^-# /gm) || []).length;
    notes.underline += (text.match(/(?<![\w_])__[^_]+__(?![\w_])/g) || []).length;
    if (m.webhook_id) {
      const who = m.author.username;
      if (!cast.includes(who)) cast.push(who);
      const said = unquote(text);
      if (said !== text) notes.unquoted++;
      blocks.push(`${who}: ${said}`);
      continue;
    }
    const rows = text.split('\n');
    const lines = rows.filter((l) => !DIVIDER.test(l.trim()));
    if (!lines.length) { if (rows.length) blocks.push(BREAK); continue; }
    // A scene header is a heading, or a short block that is nothing but bold: some writers set the place and date that way.
    const head = lines.some((l) => /^#{1,3}\s/.test(l)) || (text.length <= 200 && /^\*\*[^*]+\*\*$/.test(lines.join(' ').trim()));
    if (head) {
      const found = datesIn(lines.join(' '));
      if (found.length) dates.push(...found); else notes.undatedHeaders.push(lines[0].slice(0, 80));
    }
    // A short line set apart by emphasis or bars, or the line an episode opens on, is often the place and date.
    else lines.forEach((l, i) => {
      const t = l.trim();
      const opens = i === 0 && !blocks.some((b) => !b.startsWith('!['));
      if (t.length <= 120 && (opens || /^(\*+|_+|\|).+(\*+|_+|\|)$/.test(t))) loose.push(...datesIn(t));
    });
    // A drawn rule inside a message splits it at that point.
    const parts = [[]];
    for (const l of rows) (DIVIDER.test(l.trim()) ? parts.push([]) : parts.at(-1).push(l));
    parts.map((part) => part.join('\n').trim()).forEach((part, i) => { if (i) blocks.push(BREAK); if (part) blocks.push(part); });
  }
  // A break means something only between two stretches of text: none at either end, beside a header or twice running.
  const kept = blocks.filter((b, i) => b !== BREAK || (i > 0 && i < blocks.length - 1
    && blocks[i - 1] !== BREAK && !blocks[i - 1].startsWith('#') && !blocks[i + 1].startsWith('#')
    && blocks.slice(0, i).some((x) => !x.startsWith('![')) && blocks.slice(i + 1).some((x) => x !== BREAK)));
  // Scene headers say when it is set. Failing those, the set-apart lines, then the title. A date given by hand wins.
  const icDates = meta.ic_dates || [...new Set(dates.length ? dates : loose.length ? loose : datesIn(meta.title))];

  // When an episode is set: the year most of its dated headers fall in, so a flashback or an epilogue does not move it.
  const all = meta.ic_dates || (dates.length ? dates : icDates);
  const years = {};
  for (const d of all) years[d.slice(0, 4)] = (years[d.slice(0, 4)] || 0) + 1;
  const ranked = Object.entries(years).sort((a, b) => b[1] - a[1]);
  const main = ranked.length > 1 && ranked[0][1] > ranked[1][1] && !meta.ic_dates ? all.filter((d) => d.startsWith(ranked[0][0])) : all;
  const sorted = [...main].sort();
  const body = kept.join('\n\n') + '\n';
  const front = {
    title: meta.title,
    series: seriesSlug,
    ...(meta.episode != null ? { season: meta.season, episode: meta.episode } : {}),
    // A byline is a Talopedia nation id. A writer with no nation on record gets none; the handle stays in the report.
    authors: [...new Set(writers.map((u) => ACCOUNTS[u]?.nation || ACCOUNTS[u]).filter((n) => typeof n === 'string'))],
    // Set when the story belongs to a nation other than its writer's own.
    // The series map can say so for one thread ("for"): a writer who has played more than one nation.
    ...(meta.for ? { nation: meta.for } : writers.some((u) => ACCOUNTS[u]?.for) ? { nation: writers.map((u) => ACCOUNTS[u]?.for).find(Boolean) } : {}),
    posted: thread.created.slice(0, 10),
    ...(icDates.length ? { ic_dates: icDates, set_from: sorted[0], set_to: sorted.at(-1) } : {}),
    tags: thread.tags.filter((t) => !/^\d+$/.test(t)),
    ...(images.length ? { banner: `/media/${seriesSlug}/${epSlug}/${images[0].file}` } : {}),
    cast,
    words: body.split(/\s+/).filter(Boolean).length,
    discord: thread.id,
  };
  const text = `---\n${Object.entries(front).map(([k, v]) => `${k}: ${yaml(v)}`).join('\n')}\n---\n\n${body}`;
  notes.unmapped = writers.filter((u) => !ACCOUNTS[u]);
  return { seriesSlug, epSlug, text, images, front, notes, seriesName: meta.series };
}

const report = [], names = {}, failed = [], left = [], media = {};
let converted = 0;
const files =fs.readdirSync(path.join(FROM, 'threads')).filter((f) => f.endsWith('.json'));
for (const f of files) {
  const thread = JSON.parse(fs.readFileSync(path.join(FROM, 'threads', f), 'utf8'));
  if (ONLY && !thread.name.toLowerCase().includes(ONLY.toLowerCase())) continue;
  if (!thread.messages.length || SERIES_MAP[thread.id]?.skip) continue;
  const owner = thread.messages.find((m) => m.author.id === thread.owner_id)?.author.username;
  if (ACCOUNTS[owner] === false) { left.push(thread.name); continue; }
  for (const fix of FIXES[thread.id] || []) {
    const hits = thread.messages.filter((m) => m.content.includes(fix.from));
    if (hits.length !== 1 || hits[0].content.split(fix.from).length !== 2) { failed.push(`fix not applied in "${thread.name}": "${fix.from}" found ${hits.length} times`); continue; }
    hits[0].content = hits[0].content.replace(fix.from, fix.to);
  }
  const c = convert(thread);
  const dir = path.join(OUT, c.seriesSlug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, c.epSlug + '.md'), c.text);
  for (const img of c.images) {
    const to = path.join(MEDIA, c.seriesSlug, c.epSlug);
    fs.mkdirSync(to, { recursive: true });
    const dest = path.join(to, img.file);
    const key = `/media/${c.seriesSlug}/${c.epSlug}/${img.file}`;
    if (!fs.existsSync(img.from)) continue;
    try {
      if (!fs.existsSync(dest)) {
        const src = sharp(img.from).rotate();
        await src.clone().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toFile(dest);
        await src.clone().resize({ width: 800, withoutEnlargement: true }).webp({ quality: 78 }).toFile(dest.replace(/\.webp$/, '-800.webp'));
        if (img.file === 'banner.webp') await src.clone().resize(640, 360, { fit: 'cover', position: 'attention' }).webp({ quality: 76 }).toFile(dest.replace(/\.webp$/, '-thumb.webp'));
        converted++;
      }
      // Its size, so the page can hold its place before it loads, and its colour, which the page around it takes.
      const { width, height } = await sharp(dest).metadata();
      const { dominant: d } = await sharp(dest).resize(64, 64, { fit: 'inside' }).stats();
      media[key] = { w: width, h: height, color: '#' + [d.r, d.g, d.b].map((v) => v.toString(16).padStart(2, '0')).join('') };
    } catch (e) { failed.push(`${img.from}: ${e.message}`); }
  }
  report.push({ thread: thread.name, file: `${c.seriesSlug}/${c.epSlug}.md`, authors: c.front.authors, words: c.front.words,
    ic_dates: c.front.ic_dates || [], ...c.notes });
  names[c.seriesSlug] ||= c.seriesName || 'Standalone';
  console.log(`${c.seriesSlug}/${c.epSlug}.md${c.front.words} words  ${c.front.authors.join(', ')}`);
}
fs.mkdirSync(path.join(ROOT, 'import'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'import', 'report.json'), JSON.stringify(report, null, 1));
fs.mkdirSync(path.join(ROOT, 'src', 'data'), { recursive: true });
if (!ONLY) fs.writeFileSync(path.join(ROOT, 'src', 'data', 'media.json'), JSON.stringify(media, null, 0));
// A series record is made once, from the thread titles; after that it is edited by hand and never overwritten.
const seriesDir = path.join(ROOT, 'src', 'content', 'series');
fs.mkdirSync(seriesDir, { recursive: true });
for (const [id, name] of Object.entries(names)) {
  const file = path.join(seriesDir, id + '.yaml');
  if (!fs.existsSync(file)) fs.writeFileSync(file, `name: ${JSON.stringify(id === 'standalone' ? 'One-offs' : name)}\n`);
}
if (left.length) console.log(`left out, by writer: ${left.join('; ')}`);
console.log(`${report.length} episodes written, ${converted} images converted${failed.length ? `, ${failed.length} failed:\n${failed.join('\n')}` : ''}`);
