/**
 * What a save from the editor comes to: which files are written, moved and removed (DESIGN.md section 5).
 * The dev server (scripts/dev-editor.mjs) and the server (server/worker.js) both ask this, then one writes to the disk and
 * the other commits. Nothing here touches a file: what it needs to read is handed in.
 *
 * A save is { was, front, blocks, pictures, series, still }:
 *   was       the episode's address as it was opened ("nichirin/s3e03"), null for a new one
 *   front     what the writer set: title, series, season, episode, authors, nation, tags, banner, as, its cast (`roster`:
 *             [{ name, bracket, face?, is? }], a face being one of the site's under /cast/ or a picture of this episode's),
 *             and its dates if given by hand
 *   blocks    the text (src/lib/script.mjs)
 *   pictures  [{ name: "image-4f2a10", type: "image/webp", data: base64 }] the pictures added in this save; the text and
 *             the banner name each as /media/<address>/<name>.webp
 *   series    { name } when the series is new
 *   still     { name, type, data } a new still for the series (its `cover`)
 *   characters [{ name, bracket }] the characters made for this episode: each who speaks in it and is not yet one of the
 *             site's is added to src/data/characters.json with the bracket their lines are typed under
 *
 * plan(save, { scope, read, today }) -> { errors } or { id, files, moves, removes, keep, front }
 *   read(path) -> the text of a file of the repository, or null        (async)
 *   files   [{ path, text } | { path, data }]      moves [[from folder, to folder]]      removes [paths]
 *   keep    the pictures the episode still uses, as paths without ".webp": every other picture in its folder goes
 */
import { load } from 'js-yaml';
import { file, split, castOf, TEXT, KINDS } from './script.mjs';
import { face } from './hands.mjs';
import { refusal, maySet, slug, episodeSlug } from './rules.mjs';

export const TAGS = ['Early Work', 'Crossover', 'Violence', 'Gore', 'Sexual Violence', 'Sexual Content', 'Suicide and Self-Harm', 'Abuse', 'Discrimination', 'Substance Use', 'Strong Language'];
const EPISODES = 'src/content/episodes/', SERIES = 'src/content/series/', MEDIA = 'public/media/', CHARACTERS = 'src/data/characters.json', BRACKETS = 'src/data/brackets.json', PICTURES = 'src/data/pictures.json';
const fold = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const TYPES = { 'image/webp': 'webp', 'image/jpeg': 'upload.jpg', 'image/png': 'upload.png', 'image/gif': 'upload.gif', 'image/avif': 'upload.avif' };
const NAME = /^[a-z0-9][a-z0-9-]{0,40}$/, DATE = /^(?:18|19)\d{2}(?:-\d{2}(?:-\d{2})?)?$/;
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const BLOCKS = new Set([...TEXT, 'scene', 'break', 'picture', 'paper', 'attendees', 'roll', 'forces', 'raw']);

/** The front matter a save may set, and nothing else it sent. */
function tidy(front, errors) {
  const out = {};
  if (!str(front.title, 200)) errors.push('Title Required'); else out.title = front.title.trim();
  if (!str(front.series, 60) || !NAME.test(front.series)) errors.push('Series Required'); else out.series = front.series;
  const numbered = front.season != null || front.episode != null;
  if (numbered) {
    if (!(Number.isInteger(front.season) && front.season > 0 && front.season < 100 && Number.isInteger(front.episode) && front.episode >= 0 && front.episode < 1000)) errors.push('Invalid Episode Number');
    else { out.season = front.season; out.episode = front.episode; }
  }
  const ids = (v) => Array.isArray(v) && v.length <= 12 && v.every((n) => typeof n === 'string' && NAME.test(n));
  if (!ids(front.authors) || !front.authors.length) errors.push('Author Required'); else out.authors = [...new Set(front.authors)];
  if (front.nation != null) { const n = [].concat(front.nation); if (!ids(n)) errors.push('Unknown Nation'); else out.nation = n.length === 1 ? n[0] : n; }
  // More than one author is a crossover, whether the mark was sent or not.
  const crossed = (out.authors || []).length > 1;
  out.tags = TAGS.filter((t) => (Array.isArray(front.tags) && front.tags.includes(t)) || (t === 'Crossover' && crossed));
  if (front.banner != null) { if (typeof front.banner !== 'string' || !/^\/media\/[a-z0-9/-]+\.webp$/.test(front.banner)) errors.push('Invalid Banner'); else out.banner = front.banner; }
  if (front.ic_dates != null) {
    if (!(Array.isArray(front.ic_dates) && front.ic_dates.length <= 60 && front.ic_dates.every((d) => DATE.test(d)))) errors.push('Invalid Date');
    else if (front.ic_dates.length) { const s = [...front.ic_dates].sort(); out.ic_dates = front.ic_dates; out.set_from = DATE.test(front.set_from || '') ? front.set_from : s[0]; out.set_to = DATE.test(front.set_to || '') ? front.set_to : s.at(-1); }
  }
  if (front.as != null) {
    const pairs = Object.entries(front.as || {});
    if (pairs.length > 60 || !pairs.every(([k, v]) => str(k, 60) && str(v, 60))) errors.push('Alias Needs Character');
    else if (pairs.length) out.as = Object.fromEntries(pairs.map(([k, v]) => [k.trim(), v.trim()]));
  }
  if (front.roster != null) {
    const face = (f) => f == null || (typeof f === 'string' && f.length <= 200 && /^\/(?:cast|media)\/[A-Za-z0-9/._-]+\.webp$/.test(f) && !f.includes('..'));
    const ok = Array.isArray(front.roster) && front.roster.length <= 80 && front.roster.every((e) => e && str(e.name, 60) && str(e.bracket, 40) && !/[:\n~]/.test(e.name) && !/[:\n~+]/.test(e.bracket) && face(e.face) && (e.is == null || str(e.is, 60)));
    if (!ok) errors.push('Invalid Cast');
    else if (new Set(front.roster.map((e) => fold(e.bracket))).size !== front.roster.length) errors.push('Bracket Taken');
    else if (front.roster.length) out.roster = front.roster.map((e) => ({ name: e.name.trim(), bracket: e.bracket.trim(), ...(e.face ? { face: e.face } : {}), ...(e.is && e.is.trim() !== e.name.trim() ? { is: e.is.trim() } : {}) }));
  }
  return out;
}
const checked = (blocks, errors) => {
  if (!Array.isArray(blocks) || !blocks.length) { errors.push('Empty Episode'); return false; }
  if (JSON.stringify(blocks).length > 3_000_000) { errors.push('Too Large'); return false; }
  const bad = blocks.find((b) => !b || !BLOCKS.has(b.type) || (TEXT.includes(b.type) && !Array.isArray(b.text)) || (b.type === 'paper' && (!KINDS.includes(b.kind) || (b.font && !face(b.font)))));
  if (bad) { errors.push('Unknown Block'); return false; }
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
  if (was && wasText == null) return { errors: ['Episode Not Found'] };
  const wasFront = wasText ? split(wasText).front : null;
  const seriesText = await read(`${SERIES}${front.series}.yaml`), seriesWas = wasFront ? record(await read(`${SERIES}${wasFront.series}.yaml`)) : null;
  let series = record(seriesText);
  const files = [], moves = [], removes = [];
  if (!series) {
    if (!str(save.series?.name, 80)) return { errors: ['Series Name Required'] };
    if (slug(save.series.name) !== front.series) return { errors: ['Series URL Mismatch'] };
    const owner = scope.role === 'overseer' ? (front.authors[0] || null) : scope.nations.includes(front.authors[0]) ? front.authors[0] : scope.nations[0];
    series = { name: save.series.name.trim(), kind: 'side', owner };
    files.push({ path: `${SERIES}${front.series}.yaml`, text: `name: ${JSON.stringify(series.name)}\nkind: side\n${owner ? `owner: ${owner}\n` : ''}` });
  }
  const no = refusal(scope, wasFront, front, seriesWas, series);
  if (no) return { errors: [no] };
  const part = episodeSlug(front);
  if (!part) return { errors: ['Title Required'] };
  const id = `${front.series}/${part}`;
  if (id !== was && await read(`${EPISODES}${id}.md`) != null) return { errors: [`URL Taken: ${id}`] };

  // What the episode keeps from before: the day it went up, and the thread it came from.
  const kept = { ...front, posted: wasFront?.posted || today, ...(wasFront?.discord ? { discord: wasFront.discord } : {}) };
  // Its pictures live in its own folder, which moves with it.
  const there = `/media/${id}/`, from = was ? `/media/${was}/` : null;
  const moved = (src) => (from && from !== there && typeof src === 'string' && src.startsWith(from) ? there + src.slice(from.length) : src);
  if (kept.banner) kept.banner = moved(kept.banner);
  if (kept.roster) kept.roster = kept.roster.map((e) => (e.face ? { ...e, face: moved(e.face) } : e));
  const blocks = save.blocks.map((b) => (b.type === 'picture' ? { ...b, src: moved(b.src) } : b));
  // A face uploaded for one of the cast joins that character's own pictures (Kirin, 9 December 2026: "user uploads are
  // automatically added to the pfps list right" / "Yes"): it is kept under /cast/<character>/ as u-<name>.webp, put on the
  // end of their list in pictures.json, and the cast names it there, so every later episode is offered it too.
  const fresh = new Map([].concat(save.pictures || []).filter((p) => p && NAME.test(p.name || '') && p.type === 'image/webp' && typeof p.data === 'string' && p.data.length <= 14_000_000).map((p) => [`${there}${p.name}.webp`, p]));
  const joined = new Map();
  let pics = null;
  for (const e of kept.roster || []) {
    const p = e.face && fresh.get(e.face);
    if (!p) continue;
    if (!joined.has(e.face)) {
      const who = (e.is || e.name).trim(), at = `/cast/${slug(who)}/u-${p.name.replace(/^face-/, '')}.webp`;
      if (!pics) { try { pics = JSON.parse((await read(PICTURES)) || '{}'); } catch { return { errors: ['Invalid Image'] }; } }
      const r = (pics[who] ||= {});
      r.pictures = [...(r.pictures || []).filter((x) => x !== at), at];
      files.push({ path: `public${at}`, data: p.data });
      joined.set(e.face, at);
    }
    e.face = joined.get(e.face);
  }
  if (pics) files.push({ path: PICTURES, text: `${JSON.stringify(Object.fromEntries(Object.keys(pics).sort((a, b) => a.localeCompare(b)).map((k) => [k, pics[k]])), null, 2)}\n` });
  // A face added for this episode is one of its pictures, kept with it; one of the site's own (/cast/) stays where it is.
  const used = [kept.banner, ...blocks.filter((b) => b.type === 'picture').map((b) => b.src), ...(kept.roster || []).map((e) => e.face).filter((f) => f?.startsWith('/media/'))].filter(Boolean);
  const stray = used.find((src) => !src.startsWith(there) || !/^[a-z0-9-]+\.webp$/.test(src.slice(there.length)));
  if (stray) return { errors: ['Invalid Image'] };
  if (was && was !== id) { moves.push([`${MEDIA}${was}`, `${MEDIA}${id}`]); removes.push(`${EPISODES}${was}.md`); }

  for (const p of [].concat(save.pictures || [])) {
    if (!p || !NAME.test(p.name || '') || !TYPES[p.type] || typeof p.data !== 'string' || p.data.length > 14_000_000) return { errors: ['Unreadable Image'] };
    if (!used.includes(`${there}${p.name}.webp`)) continue;   // added and then taken out again, or a face now the character's
    files.push({ path: `${MEDIA}${id}/${p.name}.${TYPES[p.type]}`, data: p.data });
  }
  if (save.still) {
    const s = save.still;
    if (!maySet(scope, series, 'cover')) return { errors: ['No Permission'] };
    // A picture the series already has is named by where it is; a new one is sent.
    const had = typeof s.src === 'string' && s.src.startsWith(`/media/${front.series}/`) && /^[\w./-]+\.webp$/.test(s.src) && !s.src.includes('..');
    if (s.src != null && !had) return { errors: ['Invalid Image'] };
    if (!had && (!NAME.test(s.name || '') || !TYPES[s.type] || typeof s.data !== 'string' || s.data.length > 14_000_000)) return { errors: ['Unreadable Image'] };
    if (!had) files.push({ path: `${MEDIA}${front.series}/${s.name}.${TYPES[s.type]}`, data: s.data });
    const at = files.find((f) => f.path === `${SERIES}${front.series}.yaml`);
    const text = withLine(at ? at.text : seriesText, 'cover', had ? s.src : `/media/${front.series}/${s.name}.webp`);
    if (at) at.text = text; else files.push({ path: `${SERIES}${front.series}.yaml`, text });
  }
  // The characters made for it: each is kept with their bracket, which nobody else may have.
  if (save.characters != null) {
    const made = save.characters;
    if (!Array.isArray(made) || made.length > 40 || !made.every((c) => c && str(c.name, 60) && str(c.bracket, 40) && !/[:\n]/.test(c.name) && !/[:\n+]/.test(c.bracket))) return { errors: ['Invalid Character'] };
    const speaks = new Set(castOf(blocks)), text = await read(CHARACTERS);
    let known = {}, brackets = {};
    try { known = JSON.parse(text || '{}'); brackets = JSON.parse(await read(BRACKETS) || '{}'); } catch { return { errors: ['Invalid Character'] }; }
    const taken = new Map([...Object.entries(brackets), ...Object.entries(known).filter(([, c]) => c.bracket).map(([n, c]) => [n, c.bracket])].map(([n, b]) => [fold(b), n]));
    let added = false;
    for (const c of made) {
      const name = c.name.trim().replace(/\s+/g, ' '), bracket = c.bracket.trim();
      if (!speaks.has(name) || known[name] || brackets[name]) continue;
      if (taken.has(fold(bracket))) return { errors: [`Bracket Taken: ${bracket}`] };
      known[name] = { bracket, full: true }; taken.set(fold(bracket), name); added = true;
    }
    if (added) files.push({ path: CHARACTERS, text: JSON.stringify(known, null, 1) + '\n' });
  }
  files.push({ path: `${EPISODES}${id}.md`, text: file(kept, blocks) });
  return { id, files, moves, removes, keep: used.map((src) => 'public' + src.replace(/\.webp$/, '')), front: kept };
}

/** Taking an episode down: its file and its pictures. */
export async function planDelete(id, { scope, read }) {
  if (typeof id !== 'string' || !/^[a-z0-9-]+\/[a-z0-9-]+$/.test(id)) return { errors: ['Episode Not Found'] };
  const text = await read(`${EPISODES}${id}.md`);
  if (text == null) return { errors: ['Episode Not Found'] };
  const front = split(text).front, series = record(await read(`${SERIES}${front.series}.yaml`));
  const no = refusal(scope, front, front, series, series);
  if (no) return { errors: [no] };
  return { id, removes: [`${EPISODES}${id}.md`], folder: `${MEDIA}${id}` };
}
