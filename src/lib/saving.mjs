/**
 * What a save from the editor comes to: which files are written, moved and removed (DESIGN.md section 5).
 * The dev server (scripts/dev-editor.mjs) and the server (server/worker.js) both ask this, then one writes to the disk and
 * the other commits. Nothing here touches a file: what it needs to read is handed in.
 *
 * A save is { was, front, blocks, pictures, series, still }:
 *   was       the episode's address as it was opened ("nichirin/s3e03"), null for a new one
 *   front     what the writer set: title, series, season, episode, authors, nation, tags, banner, as, and its dates if given by hand
 *   blocks    the text (src/lib/script.mjs)
 *   pictures  [{ name: "image-4f2a10", type: "image/webp", data: base64 }] the pictures added in this save; the text and
 *             the banner name each as /media/<address>/<name>.webp
 *   series    { name } when the series is new
 *   still     { name, type, data } a new still for the series (its `cover`)
 *
 * plan(save, { scope, read, today }) -> { errors } or { id, files, moves, removes, keep, front }
 *   read(path) -> the text of a file of the repository, or null        (async)
 *   files   [{ path, text } | { path, data }]      moves [[from folder, to folder]]      removes [paths]
 *   keep    the pictures the episode still uses, as paths without ".webp": every other picture in its folder goes
 */
import { load } from 'js-yaml';
import { file, split, TEXT, KINDS } from './script.mjs';
import { refusal, maySet, slug, episodeSlug } from './rules.mjs';

export const TAGS = ['Early Work', 'Crossover', 'Violence', 'Gore', 'Sexual Violence', 'Sexual Content', 'Suicide and Self-Harm', 'Abuse', 'Discrimination', 'Substance Use', 'Strong Language'];
const EPISODES = 'src/content/episodes/', SERIES = 'src/content/series/', MEDIA = 'public/media/';
const TYPES = { 'image/webp': 'webp', 'image/jpeg': 'upload.jpg', 'image/png': 'upload.png', 'image/gif': 'upload.gif', 'image/avif': 'upload.avif' };
const NAME = /^[a-z0-9][a-z0-9-]{0,40}$/, DATE = /^(?:18|19)\d{2}(?:-\d{2}(?:-\d{2})?)?$/;
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const BLOCKS = new Set([...TEXT, 'scene', 'break', 'picture', 'paper', 'attendees', 'roll', 'forces', 'raw']);

/** The front matter a save may set, and nothing else it sent. */
function tidy(front, errors) {
  const out = {};
  if (!str(front.title, 200)) errors.push('Give the episode a title'); else out.title = front.title.trim();
  if (!str(front.series, 60) || !NAME.test(front.series)) errors.push('Choose a series'); else out.series = front.series;
  const numbered = front.season != null || front.episode != null;
  if (numbered) {
    if (!(Number.isInteger(front.season) && front.season > 0 && front.season < 100 && Number.isInteger(front.episode) && front.episode >= 0 && front.episode < 1000)) errors.push('Season and episode are whole numbers, both or neither');
    else { out.season = front.season; out.episode = front.episode; }
  }
  const ids = (v) => Array.isArray(v) && v.length <= 12 && v.every((n) => typeof n === 'string' && NAME.test(n));
  if (!ids(front.authors) || !front.authors.length) errors.push('Name at least one author'); else out.authors = [...new Set(front.authors)];
  if (front.nation != null) { const n = [].concat(front.nation); if (!ids(n)) errors.push('The nation is not one the site knows'); else out.nation = n.length === 1 ? n[0] : n; }
  out.tags = Array.isArray(front.tags) ? TAGS.filter((t) => front.tags.includes(t)) : [];
  if (front.banner != null) { if (typeof front.banner !== 'string' || !/^\/media\/[a-z0-9/-]+\.webp$/.test(front.banner)) errors.push('The banner is not a picture of this episode'); else out.banner = front.banner; }
  if (front.ic_dates != null) {
    if (!(Array.isArray(front.ic_dates) && front.ic_dates.length <= 60 && front.ic_dates.every((d) => DATE.test(d)))) errors.push('A date is written as 1930, 1930-07 or 1930-07-19');
    else if (front.ic_dates.length) { const s = [...front.ic_dates].sort(); out.ic_dates = front.ic_dates; out.set_from = DATE.test(front.set_from || '') ? front.set_from : s[0]; out.set_to = DATE.test(front.set_to || '') ? front.set_to : s.at(-1); }
  }
  if (front.as != null) {
    const pairs = Object.entries(front.as || {});
    if (pairs.length > 60 || !pairs.every(([k, v]) => str(k, 60) && str(v, 60))) errors.push('A name someone speaks under needs who they are');
    else if (pairs.length) out.as = Object.fromEntries(pairs.map(([k, v]) => [k.trim(), v.trim()]));
  }
  return out;
}
const checked = (blocks, errors) => {
  if (!Array.isArray(blocks) || !blocks.length) { errors.push('The episode has no text'); return false; }
  if (JSON.stringify(blocks).length > 3_000_000) { errors.push('The episode is too long to save in one piece'); return false; }
  const bad = blocks.find((b) => !b || !BLOCKS.has(b.type) || (TEXT.includes(b.type) && !Array.isArray(b.text)) || (b.type === 'paper' && !KINDS.includes(b.kind)));
  if (bad) { errors.push('The text has a piece the site does not know'); return false; }
  return true;
};
const record = (text) => { try { return text == null ? null : load(text) || {}; } catch { return null; } };
/** A series' record with one line set, the rest left as it was typed. */
const withLine = (text, key, value) => { const line = `${key}: ${JSON.stringify(value)}`, re = new RegExp(`^${key}:.*$`, 'm'); return re.test(text) ? text.replace(re, line) : text.replace(/\n*$/, '\n') + line + '\n'; };

export async function plan(save, { scope, read, today }) {
  const errors = [];
  const front = tidy(save.front || {}, errors), ok = checked(save.blocks, errors);
  if (errors.length || !ok) return { errors };
  const was = typeof save.was === 'string' && /^[a-z0-9-]+\/[a-z0-9-]+$/.test(save.was) ? save.was : null;
  const wasText = was ? await read(`${EPISODES}${was}.md`) : null;
  if (was && wasText == null) return { errors: ['The episode this was opened from is no longer there'] };
  const wasFront = wasText ? split(wasText).front : null;
  const seriesText = await read(`${SERIES}${front.series}.yaml`), seriesWas = wasFront ? record(await read(`${SERIES}${wasFront.series}.yaml`)) : null;
  let series = record(seriesText);
  const files = [], moves = [], removes = [];
  if (!series) {
    if (!str(save.series?.name, 80)) return { errors: ['Give the new series a name'] };
    if (slug(save.series.name) !== front.series) return { errors: ['The new series and its address do not match'] };
    const owner = scope.role === 'overseer' ? (front.authors[0] || null) : scope.nations.includes(front.authors[0]) ? front.authors[0] : scope.nations[0];
    series = { name: save.series.name.trim(), kind: 'side', owner };
    files.push({ path: `${SERIES}${front.series}.yaml`, text: `name: ${JSON.stringify(series.name)}\nkind: side\n${owner ? `owner: ${owner}\n` : ''}` });
  }
  const no = refusal(scope, wasFront, front, seriesWas, series);
  if (no) return { errors: [no] };
  const part = episodeSlug(front);
  if (!part) return { errors: ['Give the episode a title'] };
  const id = `${front.series}/${part}`;
  if (id !== was && await read(`${EPISODES}${id}.md`) != null) return { errors: [`There is already an episode at ${id}`] };

  // What the episode keeps from before: the day it went up, and the thread it came from.
  const kept = { ...front, posted: wasFront?.posted || today, ...(wasFront?.discord ? { discord: wasFront.discord } : {}) };
  // Its pictures live in its own folder, which moves with it.
  const there = `/media/${id}/`, from = was ? `/media/${was}/` : null;
  const moved = (src) => (from && from !== there && typeof src === 'string' && src.startsWith(from) ? there + src.slice(from.length) : src);
  if (kept.banner) kept.banner = moved(kept.banner);
  const blocks = save.blocks.map((b) => (b.type === 'picture' ? { ...b, src: moved(b.src) } : b));
  const used = [kept.banner, ...blocks.filter((b) => b.type === 'picture').map((b) => b.src)].filter(Boolean);
  const stray = used.find((src) => !src.startsWith(there) || !/^[a-z0-9-]+\.webp$/.test(src.slice(there.length)));
  if (stray) return { errors: ['A picture is not one of this episode’s own'] };
  if (was && was !== id) { moves.push([`${MEDIA}${was}`, `${MEDIA}${id}`]); removes.push(`${EPISODES}${was}.md`); }

  for (const p of [].concat(save.pictures || [])) {
    if (!p || !NAME.test(p.name || '') || !TYPES[p.type] || typeof p.data !== 'string' || p.data.length > 14_000_000) return { errors: ['A picture could not be read'] };
    if (!used.includes(`${there}${p.name}.webp`)) continue;   // added and then taken out again
    files.push({ path: `${MEDIA}${id}/${p.name}.${TYPES[p.type]}`, data: p.data });
  }
  if (save.still) {
    const s = save.still;
    if (!maySet(scope, series, 'cover')) return { errors: ['That series’ still is not yours to change'] };
    if (!NAME.test(s.name || '') || !TYPES[s.type] || typeof s.data !== 'string' || s.data.length > 14_000_000) return { errors: ['The still could not be read'] };
    files.push({ path: `${MEDIA}${front.series}/${s.name}.${TYPES[s.type]}`, data: s.data });
    const at = files.find((f) => f.path === `${SERIES}${front.series}.yaml`);
    const text = withLine(at ? at.text : seriesText, 'cover', `/media/${front.series}/${s.name}.webp`);
    if (at) at.text = text; else files.push({ path: `${SERIES}${front.series}.yaml`, text });
  }
  files.push({ path: `${EPISODES}${id}.md`, text: file(kept, blocks) });
  return { id, files, moves, removes, keep: used.map((src) => 'public' + src.replace(/\.webp$/, '')), front: kept };
}

/** Taking an episode down: its file and its pictures. */
export async function planDelete(id, { scope, read }) {
  if (typeof id !== 'string' || !/^[a-z0-9-]+\/[a-z0-9-]+$/.test(id)) return { errors: ['No such episode'] };
  const text = await read(`${EPISODES}${id}.md`);
  if (text == null) return { errors: ['No such episode'] };
  const front = split(text).front, series = record(await read(`${SERIES}${front.series}.yaml`));
  const no = refusal(scope, front, front, series, series);
  if (no) return { errors: [no] };
  return { id, removes: [`${EPISODES}${id}.md`], folder: `${MEDIA}${id}` };
}
