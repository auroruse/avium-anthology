#!/usr/bin/env node
/**
 * Turns the Discord forum export (one JSON per thread) into episode files.
 *
 *   node scripts/import-discord.mjs                    every exported thread
 *   node scripts/import-discord.mjs --only Sundown     threads whose title contains the text
 *   node scripts/import-discord.mjs --from <dir>       an export folder other than the default
 *   node scripts/import-discord.mjs --from <dir> --rp --series Meetings --map import/meetings-map.json --name meetings
 *                                                      a forum of roleplay threads (meetings, war rooms): see below
 *
 * A roleplay thread (--rp) is written by everyone in it, so every person who posts is a writer and nobody is a reader
 * commenting. Its title is taken whole (the map gives the clean one), it is filed under --series, and what is not the
 * scene comes out: a reply's quoted line, a message that is only a mention or an emoji, a remark in brackets, the
 * line that closes a meeting. Each dice roll and each list of forces is gathered into one block (scripts/rp-blocks.mjs).
 * A thread is left out when none of its writers has an account. --map names the thread map to read (only its listed
 * threads are imported when it has "only": true) and --name the report it writes (import/report-<name>.json).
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
import { correct } from './corrections.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const FROM = path.resolve(arg('--from') || path.join(ROOT, '..', 'discord-story-export', 'export'));
const ONLY = arg('--only');
const RP = process.argv.includes('--rp');
// --pictures makes every picture again from its source and writes nothing else: no episode text is touched.
// --missing-pictures makes only the ones that are not there, and likewise writes nothing else.
const MISSING = process.argv.includes('--missing-pictures');
const PICS = process.argv.includes('--pictures') || MISSING;
const SERIES = arg('--series');
const NAME = arg('--name');
// --out <folder> writes the episode text there and nothing else: no picture, no record. For comparing against what stands.
const TRIAL = arg('--out');
const OUT = TRIAL || path.join(ROOT, 'src', 'content', 'episodes');
const MEDIA = path.join(ROOT, 'public', 'media');
const readJson = (p, fallback) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fallback);
const SERIES_MAP = readJson(path.resolve(ROOT, arg('--map') || path.join('import', 'series-map.json')), {});
const ACCOUNTS = readJson(path.join(ROOT, 'import', 'accounts.json'), {});
const NATIONS = readJson(path.join(ROOT, 'src', 'data', 'nations.json'), {});
import { tidy } from './tidy-marks.mjs';
import { rolls, forces } from './rp-blocks.mjs';
// What each episode is marked as (import/warnings.json, by its address; Early Work is set here too): read from the episodes themselves on 7 December 2026, and the writers' to correct.
const WARNINGS = readJson(path.join(ROOT, 'import', 'warnings.json'), {});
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

/**
 * A thread whose speakers are typed as "[ELWOOD]:" on a line, with what they say in quotation marks under it, becomes
 * speech like the rest ("George Elwood: ..."). The series map names them (`speakers`: tag -> name, and `_` for whoever
 * speaks before the first tag). Where two people trade lines under their tags, one in plain quotation marks and one in
 * italics, each keeps the style of the first line under their own tag. A quoted line nobody owns is left as typed.
 */
function tagged(blocks, names, cast) {
  const bound = names._ ? { plain: names._ } : {};
  let fresh = null;
  blocks.forEach((b, i) => {
    if (b === BREAK || /^(#|!\[|```)/.test(b)) return;
    const out = [];
    for (const row of b.split('\n')) {
      let t = row.trim();
      if (!t) continue;
      const tag = t.match(/^\[([A-Z][A-Z .'-]*)\]:\s*(.*)$/);
      if (tag && names[tag[1]]) { fresh = names[tag[1]]; t = tag[2].trim(); if (!t) continue; }
      const q = t.match(/^["“](.+)["”]$/);
      const style = !q || /^\*\*/.test(q[1]) ? null : /^\*[^*].*\*$/.test(q[1]) ? 'italic' : 'plain';
      if (style && fresh) { bound[style] = fresh; fresh = null; }
      if (!style || !bound[style]) { out.push(t); continue; }
      if (!cast.includes(bound[style])) cast.push(bound[style]);
      out.push(`${bound[style]}: ${style === 'italic' ? q[1].slice(1, -1) : q[1]}`);
    }
    blocks[i] = out.join('\n\n');
  });
}

function convert(thread) {
  const meta = { ...(RP ? { series: SERIES, title: thread.name } : readTitle(thread.name)), ...(SERIES_MAP[thread.id] || {}) };
  const seriesSlug = slug(meta.series || 'standalone');
  // A numbered episode's address is its number alone (nichirin/s1e01), so a new title never moves it (Kirin, 7 December 2026).
  // Two episodes of one series with the same number are told apart by the series map's `tail` (s1e03-the-letter).
  // One with no number goes by its title; a title set right in the series map keeps the address it already has (`slug`).
  const epSlug = meta.episode != null ? `s${meta.season}e${String(meta.episode).padStart(2, '0')}${meta.tail ? `-${meta.tail}` : ''}` : (meta.slug || slug(meta.title));
  const notes = { comments: 0, unquoted: 0, spoilers: 0, mentions: 0, subtext: 0, underline: 0, undatedHeaders: [] };

  // Who wrote it: the account that opened the thread, and any other account that posted a
  // scene header or more than a few messages. Everybody else is a reader commenting.
  const people = thread.messages.filter((m) => !m.webhook_id && !m.author.bot);
  const tally = {};
  for (const m of people) (tally[m.author.username] ||= { n: 0, head: false, id: m.author.id }).n++, tally[m.author.username].head ||= m.content.startsWith('#');
  const writers = Object.entries(tally).filter(([, t]) => RP || t.id === thread.owner_id || t.head || t.n >= 5).map(([u]) => u);

  // The series map's `cast` names the speakers of lines a fix has set as speech (speech the writer typed as prose).
  const blocks = [], cast = [...(meta.cast || [])], dates = [], loose = [], images = [];
  // A picture given by hand (the series map's `banner`, a file in this repository) stands first, as the episode's opening still.
  if (meta.banner) images.push({ from: path.join(ROOT, meta.banner), file: 'banner.webp' });
  // It takes the place of the thread's own first picture, so the pictures after it keep their numbers.
  let seen = 0;
  const ownerNation = ACCOUNTS[Object.entries(tally).find(([, t]) => t.id === thread.owner_id)?.[0]];
  for (const m of thread.messages) {
    if (m.author.bot && !m.webhook_id) continue;
    if (!m.webhook_id && !writers.includes(m.author.username)) { notes.comments++; continue; }
    for (const a of m.attachments) {
      if (!a.local) continue;
      // A picture many times wider than tall is a divider strip a writer posted between scenes.
      if (a.width && a.height && a.width / a.height > 6) { blocks.push(BREAK); continue; }
      // Each picture keeps the number of its place among those posted, whether or not it is kept.
      const n = seen++, file = n ? `image-${n + 1}.webp` : 'banner.webp';
      if (!n && meta.banner) continue;
      // Nichirin's own pictures that would show blurred are left out, to be made again (Kirin, 7 December 2026): an opening
      // still fills the screen and wants 2400 across, a picture in the text 1600. Other writers' pictures stay whatever their size.
      const mine = (RP ? ACCOUNTS[m.author.username] : ownerNation) === 'nichirin';
      if (mine && a.width && a.width < (n ? 1600 : 2400)) { small.push(`${seriesSlug}/${epSlug}/${file} ${a.width}`); continue; }
      images.push({ from: path.join(FROM, a.local), file });
      if (n) blocks.push(`![](/media/${seriesSlug}/${epSlug}/${file})`);
    }
    if (m.fence) blocks.push(m.fence);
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
      // A line filed under a stand-in ("Side Character(s)") belongs to the name typed at its head: "Overseer: ...".
      let who = m.author.username;
      const inner = /^Side Character/.test(who) && text.match(/^(\p{Lu}[^:\n\[\]]{0,30}):\s*/u);
      if (inner) { who = inner[1]; text = text.slice(inner[0].length); }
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
  if (meta.speakers) tagged(kept, meta.speakers, cast);
  // Scene headers say when it is set. Failing those, the set-apart lines, then the title. A date given by hand wins.
  const icDates = meta.ic_dates || [...new Set(dates.length ? dates : loose.length ? loose : datesIn(meta.title).length ? datesIn(meta.title) : datesIn(thread.name))];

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
    // In a meeting or war room every writer keeps a place: each one's nation, the one written for where that differs.
    ...(meta.for ? { nation: meta.for } : RP ? (writers.some((u) => ACCOUNTS[u]?.for) ? { nation: [...new Set(writers.map((u) => ACCOUNTS[u]?.for || ACCOUNTS[u]?.nation || ACCOUNTS[u]).filter((n) => typeof n === 'string'))] } : {}) : writers.some((u) => ACCOUNTS[u]?.for) ? { nation: writers.map((u) => ACCOUNTS[u]?.for).find(Boolean) } : {}),
    posted: thread.created.slice(0, 10),
    ...(icDates.length ? { ic_dates: icDates, set_from: sorted[0], set_to: sorted.at(-1) } : {}),
    // Certified Cinema and Story of the Week were given up (Kirin, 7 December 2026): threads that still carry them lose them here.
    // Sensitive Content and PG-16 gave way to the warnings the same day.
    tags: [...new Set([...thread.tags.filter((t) => !/^\d+$/.test(t) && !['Certified Cinema', 'Story of the Week', 'Sensitive Content', 'PG-16'].includes(t)), ...(WARNINGS[`${seriesSlug}/${epSlug}`] || [])])],
    ...(images[0]?.file === 'banner.webp' ? { banner: `/media/${seriesSlug}/${epSlug}/banner.webp` } : {}),
    cast,
    words: body.split(/\s+/).filter(Boolean).length,
    discord: thread.id,
  };
  const text = `---\n${Object.entries(front).map(([k, v]) => `${k}: ${yaml(v)}`).join('\n')}\n---\n\n${body}`;
  notes.unmapped = writers.filter((u) => !ACCOUNTS[u]);
  return { seriesSlug, epSlug, text, images, front, notes, seriesName: meta.series };
}

const report = [], names = {}, failed = [], left = [];
// The record of every picture is added to, so an import of one forum keeps the pictures of another.
const mediaFile = path.join(ROOT, 'src', 'data', 'media.json');
const media = RP || ONLY ? readJson(mediaFile, {}) : {};
const small = [];
const taken = new Set();
/** What in a roleplay thread is not the scene. */
function scene(thread) {
  thread.messages = thread.messages.filter((m) => m.type === 0 || m.type === 19 || m.type === 20);   // a post, a reply, a roll called by command
  for (const m of thread.messages) {
    m.content = m.content.replace(/^> \[Reply to\][^\n]*\n(?:>[^\n]*\n?)*/, '').replace(/<@[!&]?\d+>/g, '').replace(/^https:\/\/discord\.com\/channels\/\S+\s*/gm, '').trim();
    const c = m.content;
    if (/^(?:<a?:\w+:\d+>\s*)+$/.test(c) || (!m.webhook_id && /^\([^()]*\)$/.test(c)) || /^[-–—\s*_]*end (?:of )?(?:the )?meeting[-–—\s*_.!]*$/i.test(c)) m.content = '';
  }
  // A message that only repeats the thread's own name is its title, typed again.
  for (const m of thread.messages) if (!m.webhook_id && m.content.replace(/[*_#\s]/g, '').toLowerCase() === thread.name.replace(/[*_#\s]/g, '').toLowerCase()) m.content = '';
  rolls(thread.messages, (user) => { const a = ACCOUNTS[user], id = a && (a.for || a.nation || a); return NATIONS[id]?.name; });
  forces(thread.messages);
  thread.messages = thread.messages.filter((m) => m.content || m.fence || m.attachments.length);
}
let converted = 0;
const files =fs.readdirSync(path.join(FROM, 'threads')).filter((f) => f.endsWith('.json'));
// A thread the series map sends `into` another is the rest of that episode, posted as a thread of its own: its messages follow the other's.
const joined = {};
for (const f of files) { const to = SERIES_MAP[f.replace(/\.json$/, '')]?.into; if (to) (joined[to] ||= []).push(...JSON.parse(fs.readFileSync(path.join(FROM, 'threads', f), 'utf8')).messages); }
for (const f of files) {
  const thread = JSON.parse(fs.readFileSync(path.join(FROM, 'threads', f), 'utf8'));
  if (SERIES_MAP[thread.id]?.into) continue;
  thread.messages.push(...(joined[thread.id] || []));
  if (ONLY && !thread.name.toLowerCase().includes(ONLY.toLowerCase())) continue;
  if (!thread.messages.length || SERIES_MAP[thread.id]?.skip || (SERIES_MAP.only && !SERIES_MAP[thread.id])) continue;
  if (RP) {
    scene(thread);
    const who = new Set(thread.messages.filter((m) => !m.webhook_id && !m.author.bot).map((m) => m.author.username));
    if (![...who].some((u) => ACCOUNTS[u])) { left.push(thread.name); continue; }
  }
  const owner = thread.messages.find((m) => m.author.id === thread.owner_id)?.author.username;
  if (!RP && ACCOUNTS[owner] === false) { left.push(thread.name); continue; }
  for (const fix of FIXES[thread.id] || []) {
    const hits = thread.messages.filter((m) => m.content.includes(fix.from));
    // A fix marked `all` is for a line posted more than once (a chant): every message that is exactly that line takes it.
    if (fix.all) { hits.filter((m) => m.content.trim() === fix.from).forEach((m) => { m.content = fix.to; }); continue; }
    if (hits.length !== 1 || hits[0].content.split(fix.from).length !== 2) { failed.push(`fix not applied in "${thread.name}": "${fix.from}" found ${hits.length} times`); continue; }
    hits[0].content = hits[0].content.replace(fix.from, fix.to);
  }
  const c = convert(thread);
  if (taken.has(`${c.seriesSlug}/${c.epSlug}`)) throw new Error(`two threads make ${c.seriesSlug}/${c.epSlug}: give one a "tail" in import/series-map.json`);
  taken.add(`${c.seriesSlug}/${c.epSlug}`);
  const dir = path.join(OUT, c.seriesSlug);
  fs.mkdirSync(dir, { recursive: true });
  // Emphasis typed the way Discord allows and Markdown does not is closed up (scripts/tidy-marks.mjs).
  const cut = c.text.indexOf('\n---\n', 3) + 5;
  if (!PICS) fs.writeFileSync(path.join(dir, c.epSlug + '.md'), correct(`${c.seriesSlug}/${c.epSlug}`, c.text.slice(0, cut) + tidy(c.text.slice(cut))));
  for (const img of TRIAL ? [] : c.images) {
    const to = path.join(MEDIA, c.seriesSlug, c.epSlug);
    fs.mkdirSync(to, { recursive: true });
    const dest = path.join(to, img.file);
    const key = `/media/${c.seriesSlug}/${c.epSlug}/${img.file}`;
    if (!fs.existsSync(img.from)) continue;
    // Made again only where it stands now: an episode renamed or taken out since is left alone.
    if (PICS && !MISSING && !fs.existsSync(dest)) continue;
    try {
      if (!fs.existsSync(dest) || (PICS && !MISSING)) {
        const src = sharp(img.from).rotate();
        // The opening still fills the screen and a picture in the text is 984 wide: on a screen of double density that is 2000 and more across.
        const { width: full } = await src.metadata();
        await src.clone().resize({ width: 2560, withoutEnlargement: true }).webp({ quality: 86 }).toFile(dest);
        const mid = dest.replace(/\.webp$/, '-1600.webp');
        if (full > 1600) await src.clone().resize({ width: 1600 }).webp({ quality: 82 }).toFile(mid); else fs.rmSync(mid, { force: true });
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
if (!PICS && !TRIAL) fs.writeFileSync(path.join(ROOT, 'import', NAME ? `report-${NAME}.json` : 'report.json'), JSON.stringify(report, null, 1));
fs.mkdirSync(path.join(ROOT, 'src', 'data'), { recursive: true });
if ((!ONLY || RP || PICS) && !TRIAL) fs.writeFileSync(mediaFile, JSON.stringify(media, null, 0));
// A series record is made once, from the thread titles; after that it is edited by hand and never overwritten.
const seriesDir = path.join(ROOT, 'src', 'content', 'series');
fs.mkdirSync(seriesDir, { recursive: true });
for (const [id, name] of TRIAL ? [] : Object.entries(names)) {
  const file = path.join(seriesDir, id + '.yaml');
  if (!fs.existsSync(file)) fs.writeFileSync(file, `name: ${JSON.stringify(id === 'standalone' ? 'Standalones' : name)}\n`);
}
if (small.length) console.log(`Nichirin pictures left out as too small (${small.length}):\n${small.join('\n')}`);
if (left.length) console.log(`left out, by writer: ${left.join('; ')}`);
console.log(`${report.length} episodes written, ${converted} images converted${failed.length ? `, ${failed.length} failed:\n${failed.join('\n')}` : ''}`);
