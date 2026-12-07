#!/usr/bin/env node
/**
 * Replaces an imported episode's text with a newer copy held elsewhere, keeping what only
 * Discord has: the frontmatter, the speakers' full names and where the images sit.
 *
 *   node scripts/overlay.mjs            every episode with a newer copy
 *   node scripts/overlay.mjs --dry      report only, write nothing
 *
 * Newer copies are found in the vault (Avium/Episodes/<Series>/S1E2 — Title.md) and in
 * import/sources/<series>/<episode>.md, for a newer copy put there by hand. Writes
 * import/overlay-report.json: per episode, how many blocks were the same, changed, added or
 * dropped, and the changed pairs themselves.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EPISODES = path.join(ROOT, 'src', 'content', 'episodes');
const VAULT = path.resolve(ROOT, '..', '..', 'Avium', 'Episodes');
const SOURCES = path.join(ROOT, 'import', 'sources');
const DRY = process.argv.includes('--dry');

const slug = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const DIVIDER = /^~~-{3,}~~$/;
const plain = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();
/** A vault copy is an Obsidian note: its frontmatter, its rules between scenes and its wikilinks are not the story. */
const fromVault = (s) => s.replace(/\r/g, '').replace(/^---\n(?:[\w-]+:.*\n)+---\n/, '').replace(/^---[ \t]*$/gm, '')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
  // The same code-block repair the import makes: fences on lines of their own.
  .replace(/```([\s\S]*?)```/g, (_, inner) => '```\n' + inner.replace(/^\n+|\n+$/g, '') + '\n```');
const words =(s) => new Set(plain(s).split(' '));
const alike = (a, b) => { const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(A.size, B.size, 1); };

/** Splits a body into blocks. A dialogue block is `Name: line` where the name is one of `names`. */
function blocksOf(text, names) {
  return text.replace(/\r/g, '').split(/\n{2,}/).map((raw) => {
    const t = raw.split('\n').filter((l) => !DIVIDER.test(l.trim())).join('\n').trim();
    if (!t) return null;
    // A picture and a scene break are both kept from Discord, each after the block it followed there.
    if (t.startsWith('![') || t === '***') return { kind: 'image', text: t, key: t };
    if (t.startsWith('#')) return { kind: 'head', text: t, key: plain(t.replace(/^#+\s*/, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')) };
    const m = t.match(/^([^:\n]{1,40}): ([\s\S]+)$/);
    if (m && names.has(plain(m[1]))) return { kind: 'line', who: m[1], said: m[2], text: t, key: plain(m[2]) };
    return { kind: 'prose', text: t, key: plain(t) };
  }).filter(Boolean);
}

/** Longest common subsequence over block keys: the pairs that are the same in both copies. */
function anchors(a, b) {
  const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = a[i].key === b[j].key ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i].key === b[j].key) out.push([i++, j++]);
    else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  return out;
}

function overlay(episodeText, newerText) {
  const [, front, body] = episodeText.match(/^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/);
  const cast = JSON.parse((front.match(/^cast: (.*)$/m) || [, '[]'])[1]);
  // A speaker is written by full name on Discord and usually by one name in the newer copy.
  const full = new Map();
  for (const name of cast) { full.set(plain(name), name); for (const part of name.split(/\s+/)) if (!full.has(plain(part))) full.set(plain(part), name); }
  const names = new Set(full.keys());
  const old = blocksOf(body, names), neu = blocksOf(fromVault(newerText), names);
  const pairs = anchors(old, neu);
  const partner = new Map(pairs.map(([i, j]) => [j, i]));
  const stats = { same: pairs.length, changed: 0, added: 0, dropped: 0, unknownSpeakers: [], changes: [] };

  // Between two anchors, pair off what is left where the two sides read alike.
  let pi = 0, pj = 0;
  for (const [ai, aj] of [...pairs, [old.length, neu.length]]) {
    const left = []; for (let i = pi; i < ai; i++) if (old[i].kind !== 'image') left.push(i);
    for (let j = pj; j < aj; j++) {
      const k = left.findIndex((i) => old[i].kind === neu[j].kind && alike(old[i].key, neu[j].key) >= 0.5);
      if (k >= 0) { partner.set(j, left[k]); left.splice(k, 1); stats.changed++; stats.changes.push({ was: old[partner.get(j)].text.slice(0, 300), now: neu[j].text.slice(0, 300) }); }
      else stats.added++;
    }
    stats.dropped += left.length;
    pi = ai + 1; pj = aj + 1;
  }

  // The newer copy sets the text and the order. Images sit after the block they followed on Discord.
  const imageAfter = new Map(); let last = -1;
  old.forEach((b, i) => { if (b.kind === 'image') (imageAfter.get(last) || imageAfter.set(last, []).get(last)).push(b.text); else last = i; });
  const out = [...(imageAfter.get(-1) || [])];
  neu.forEach((b, j) => {
    if (b.kind === 'line') {
      const name = full.get(plain(b.who));
      if (!name) stats.unknownSpeakers.push(b.who);
      out.push(`${name || b.who}: ${b.said}`);
    } else if (b.kind === 'head' && partner.has(j)) {
      // A header keeps Discord's level, and Discord's own text (its map links) unless the header itself changed.
      const was = old[partner.get(j)];
      out.push(was.key === b.key ? was.text : was.text.match(/^#+/)[0] + b.text.replace(/^#+/, ''));
    } else out.push(b.text);
    if (partner.has(j)) out.push(...(imageAfter.get(partner.get(j)) || []));
  });
  const text = out.join('\n\n') + '\n';
  const count = text.split(/\s+/).filter(Boolean).length;
  return { stats, text: `---\n${front.replace(/^words: .*$/m, `words: ${count}`)}\n---\n\n${text}` };
}

// A vault folder whose episodes are filed here under another series: Mandatum Oculi Mundi is NICHIRIN's fourth season.
const FILED = { 'mandatum-oculi-mundi': (season, episode) => ['nichirin', 4, episode] };
/** Newer copies on disk, keyed "series/s1e02". */
function newerCopies() {
  const found = new Map();
  if (fs.existsSync(VAULT)) for (const dir of fs.readdirSync(VAULT)) {
    const d = path.join(VAULT, dir);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d)) {
      const m = f.match(/^S(\d+)E(\d+)\b.*\.md$/);
      if (!m) continue;
      const [series, season, episode] = FILED[slug(dir)]?.(+m[1], +m[2]) || [slug(dir), +m[1], +m[2]];
      found.set(`${series}/s${season}e${String(episode).padStart(2, '0')}`, path.join(d, f));
    }
  }
  if (fs.existsSync(SOURCES)) for (const dir of fs.readdirSync(SOURCES)) {
    const d = path.join(SOURCES, dir);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d)) if (f.endsWith('.md')) found.set(`${dir}/${f.replace(/\.md$/, '')}`, path.join(d, f));
  }
  return found;
}

const copies = newerCopies();
const report = [];
for (const series of fs.readdirSync(EPISODES)) {
  for (const f of fs.readdirSync(path.join(EPISODES, series))) {
    const id = `${series}/${f.replace(/\.md$/, '')}`;
    const key = [...copies.keys()].find((k) => id === k || id.startsWith(k + '-'));
    if (!key) continue;
    const file = path.join(EPISODES, series, f);
    const { stats, text } = overlay(fs.readFileSync(file, 'utf8'), fs.readFileSync(copies.get(key), 'utf8'));
    if (!DRY) fs.writeFileSync(file, text);
    report.push({ episode: id, from: path.relative(path.resolve(ROOT, '..', '..'), copies.get(key)), ...stats });
    console.log(`${id}: ${stats.same} same, ${stats.changed} changed, ${stats.added} added, ${stats.dropped} dropped` +
      (stats.unknownSpeakers.length ? `, ${new Set(stats.unknownSpeakers).size} speakers not in the cast` : ''));
  }
}
fs.writeFileSync(path.join(ROOT, 'import', 'overlay-report.json'), JSON.stringify(report, null, 1));
console.log(`${report.length} episodes ${DRY ? 'compared' : 'overlaid'}`);
