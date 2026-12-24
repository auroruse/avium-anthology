// Tells the Discord channel behind the DISCORD_WEBHOOK secret about every episode that has come out since the last good
// deploy, once the site carrying it is live: one message each, with its picture, its series and number, when it is set,
// its length, who wrote it, its warnings, the opening of its text, and a link to it.
//
//   node scripts/announce.mjs <site address> [--from <commit>] [--only <series/episode>] [--dry]
//
// The deploy workflow runs it after the deploy, from the commit of the last deploy that went through, so an episode whose
// own deploy was cancelled by a later push is told of by the next one. An episode moved to a new address, or changed, is
// not new. More than MOST in one go is an import of old work, and nothing is posted. --only posts one episode whatever the
// history says (to see how a message looks); --dry prints the messages and posts nothing.
// A webhook cannot react, so Little Bird (the bot behind DISCORD_BOT_TOKEN) puts the first REACTION on each message; without
// the token, or if Discord refuses, the message stands without one.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { load } from 'js-yaml';
import sharp from 'sharp';
import { span } from '../src/lib/dates.mjs';
import { opening } from '../src/lib/opening.mjs';
import { MARKS } from '../src/lib/marks.mjs';

const MOST = 4, ACCENT = '#7fa8ff', REACTION = 'talofire:1585670463554592878';
const argv = process.argv.slice(2), flag = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const dry = argv.includes('--dry'), only = flag('--only'), from = flag('--from');
const site = (argv.find((a, i) => !a.startsWith('--') && !['--from', '--only'].includes(argv[i - 1])) || '').replace(/\/?$/, '/');
const hook = process.env.DISCORD_WEBHOOK, bot = process.env.DISCORD_BOT_TOKEN;
if (!/^https?:\/\//.test(site)) { console.error('announce: give the site address'); process.exit(1); }
if (!hook && !dry) { console.log('announce: no DISCORD_WEBHOOK secret, nothing posted'); process.exit(0); }

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const at = (path) => new URL(path.replace(/^\//, ''), site).href;
const read = (path) => (fs.existsSync(path) ? fs.readFileSync(path, 'utf8') : null);
const nations = JSON.parse(read('src/data/nations.json')), covers = JSON.parse(read('src/data/covers.json'));
const kinds = Object.fromEntries(MARKS.map(([m, kind]) => [m, kind]));
const WARNINGS = new Set(['blood', 'sex', 'harm', 'mild']);

/** The episodes added since `from`, as ids ("e-s-u/s2e07"). */
function added() {
  if (only) return [only];
  if (!from) { console.log('announce: no earlier deploy to compare with, nothing posted'); return []; }
  try { git('cat-file', '-e', `${from}^{commit}`); } catch { console.log(`announce: ${from} is not in the history, nothing posted`); return []; }
  return git('diff', '--diff-filter=A', '--find-renames', '--name-only', from, 'HEAD', '--', 'src/content/episodes')
    .split('\n').filter((f) => f.endsWith('.md')).map((f) => f.replace(/^src\/content\/episodes\//, '').replace(/\.md$/, ''));
}

const bright = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
const hexOf = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null);
async function colourOf(file) {
  try { const { dominant: d } = await sharp(file).stats(); return `#${[d.r, d.g, d.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`; } catch { return null; }
}

/** One episode's message. */
async function message(id) {
  const text = read(`src/content/episodes/${id}.md`);
  if (!text) throw new Error(`no episode ${id}`);
  const [, front, body] = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/) || [];
  const d = load(front), record = load(read(`src/content/series/${d.series}.yaml`) || '') || {};
  const name = record.name || d.series, cover = covers[d.series];
  const code = d.episode != null ? `S${d.season}E${d.episode}` : '';
  const whose = [].concat(d.nation || d.authors || []);
  const by = (d.authors || []).map((n) => nations[n]?.name || n);
  const warnings = (d.tags || []).filter((t) => WARNINGS.has(kinds[t]));

  // Its picture: its own banner, else its series' still.
  const banner = d.banner && fs.existsSync(`public${d.banner}`) ? d.banner : null;
  const picture = banner || cover?.still?.src || null;
  // Its colour, down the message's edge: the series' spine ink, its cloth, or its picture's, whichever is not too dark to see.
  const tones = [hexOf(record.spine?.ink), hexOf(cover?.cloth || record.cloth), picture && await colourOf(`public${picture}`)];
  const colour = tones.find((c) => c && bright(c) > 0.18) || ACCENT;

  const fields = [];
  if (d.set_from) fields.push({ name: 'Set', value: span(d.set_from, d.set_to), inline: true });
  if (d.words) fields.push({ name: 'Length', value: `${d.words.toLocaleString('en')} words`, inline: true });
  if (by.length) fields.push({ name: by.length > 1 ? 'Writers' : 'Writer', value: by.join(', '), inline: true });
  if (warnings.length) fields.push({ name: 'Content Warnings', value: warnings.join(', ') });

  const lede = opening(body, 300);
  return {
    username: 'Avium Anthology',
    avatar_url: at('/avatar.png'),
    allowed_mentions: { parse: [] },
    embeds: [{
      author: { name: [name, code].filter(Boolean).join('  ·  '), url: at(`/${d.series}/`), ...(nations[whose[0]] ? { icon_url: at(`/flags/${whose[0]}.webp`) } : {}) },
      title: String(d.title).slice(0, 256),
      url: at(`/${id}/`),
      ...(lede ? { description: `*${lede.replace(/\*/g, '')}*` } : {}),
      color: parseInt(colour.slice(1), 16),
      fields,
      ...(picture ? { image: { url: at(picture) } } : {}),
      ...(cover?.src ? { thumbnail: { url: at(cover.src) } } : {}),
      footer: { text: 'New on the Avium Anthology', icon_url: at('/avatar.png') },
      timestamp: new Date().toISOString(),
    }],
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Waits until the episode's page is served, so the link and the pictures work when the message lands. */
async function live(url) {
  for (let i = 0; i < 24; i++) { try { if ((await fetch(url, { method: 'HEAD' })).ok) return true; } catch { /* not yet */ } await sleep(5000); }
  return false;
}
/** Posts a message and gives back Discord's record of it. */
async function post(payload) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`${hook}?wait=true`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (r.ok) return r.json();
    if (r.status === 429) { await sleep(Math.ceil(((await r.json().catch(() => ({}))).retry_after || 2) * 1000)); continue; }
    throw new Error(`Discord ${r.status}: ${(await r.text()).slice(0, 300)}`);
  }
  throw new Error('Discord kept refusing for too many requests');
}

/** Puts the first reaction on a message. A failure is said and passed over: the message is already up. */
async function react({ id, channel_id }) {
  if (!bot) { console.log('announce: no DISCORD_BOT_TOKEN secret, no reaction added'); return; }
  try {
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`https://discord.com/api/v10/channels/${channel_id}/messages/${id}/reactions/${encodeURIComponent(REACTION)}/@me`, {
        method: 'PUT', headers: { Authorization: `Bot ${bot}`, 'User-Agent': 'DiscordBot (https://discord.com, 1)' },
      });
      if (r.ok) return;
      if (r.status !== 429) throw new Error(`Discord ${r.status}: ${(await r.text()).slice(0, 300)}`);
      await sleep(Math.ceil(((await r.json().catch(() => ({}))).retry_after || 2) * 1000));
    }
    throw new Error('too many requests');
  } catch (e) { console.log(`::warning::announce: no reaction added: ${e.message}`); }
}

const ids = added();
if (ids.length > MOST) { console.log(`announce: ${ids.length} episodes in one go is an import, nothing posted:\n  ${ids.join('\n  ')}`); process.exit(0); }
if (!ids.length && !only) console.log('announce: no new episodes');
for (const id of ids) {
  const payload = await message(id);
  if (dry) { console.log(JSON.stringify(payload, null, 2)); continue; }
  if (!await live(payload.embeds[0].url)) console.log(`announce: ${payload.embeds[0].url} is not up yet, posting anyway`);
  await react(await post(payload));
  console.log(`announce: posted ${id}`);
  await sleep(1500);
}
