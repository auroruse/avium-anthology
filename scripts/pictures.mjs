#!/usr/bin/env node
/**
 * Brings character pictures into the site (DESIGN.md section 3, Characters).
 *
 *   node scripts/pictures.mjs <folder> [<folder> ...]      npm run pictures -- <folder> ...
 *   node scripts/pictures.mjs --talopedia                  the picture at the head of a character's Talopedia article
 *   node scripts/pictures.mjs --tuppers                    the pictures each character posted under in the stories channel
 *   node scripts/pictures.mjs --posted                     which of those each episode's lines were posted under
 *   node scripts/pictures.mjs --refit                      every profile picture cut again to the standard frame, from its Discord original where there is one
 *   node scripts/pictures.mjs --twins                      which of the pictures episodes keep are copies of a listed one (--posted runs it too)
 *
 * A file is matched to a character by its name: "Suiren Makinami Portrait.jpg", "Suiren Makinami Headshot.jpg",
 * "[ESU] George Elwood.jpg", "GeorgeElwood_Coat.png", "Conway_Vest.png". A name ending in Portrait is the character's
 * portrait; every other file is one of their profile pictures, the plain one first and the rest (a coat, a disguise) after
 * it, saved as <character>-1.webp, <character>-2.webp and so on. A name is looked for whole, then among the other labels the character speaks under, then as a surname or given
 * name only one character has. NAMES settles the ones a name alone cannot, and leaves out the files that are no one.
 *
 * Each picture is written under public/cast/<character>/ as WebP (a portrait at 1200 wide with a 480 for the cards, a
 * profile picture within 640), and src/data/pictures.json records which belong to whom. A run replaces the portrait, or
 * the profile pictures, of the characters it brings in and leaves everyone else's alone.
 *
 * Every profile picture of a person is framed alike (Kirin, 7 December 2026: "cropped to standard. Chest-up, kind of like
 * the Nichirin ones"): a square with the face as large and as high in it as in the Nichirin headshots, cut from whatever
 * was sent, a full figure included. scripts/faces.swift finds the face (macOS); a picture with no face to find (a mask, a
 * cat) is cut square from its top, and one already framed that way is left as it came. Someone with a portrait and no profile
 * picture gets one cut from the portrait, for the cards that show a face.
 *
 * --tuppers reads what Avium Archivist saved (../discord-story-export/export/avatars.json, made by `export.py avatars`; and
 * export-meetings/avatars.json, the meetings channel, for a character with no picture from anywhere else) and
 * gives every character the pictures their lines were posted under, the most used first, framed like any other profile
 * picture. A picture that repeats one the character already has is left out (Kirin, 7 December 2026: "don't bring in
 * redundant ones"): two pictures are the same when, framed and shrunk to a small grey square, they barely differ. These are
 * kept apart from the pictures that came as files (`tupper` beside `pictures`), so bringing a folder in again leaves them be.
 *
 * --posted keeps every past episode on the pictures it was posted under (Kirin, 8 December 2026: "Are the portraits from past
 * episodes accurate to the characters' actual appearances from back then?"), so that a new portrait changes nothing already
 * told. For each episode it reads the thread Avium Archivist saved and gives each character the picture most of their lines
 * there were posted under: Discord keeps no picture on a line, only when each picture was first and last used, so a line is
 * given the picture in use when it was posted, and where a character went between two in the same weeks, the one first used in
 * that thread, or else the one used most, unless src/data/posted-chosen.json names the one (chosen by reading the episode
 * against the two pictures). Discord also keeps how many lines each picture had, which settles most of those for certain.
 * Where a character changes picture part way through an episode, the lines that had the other one are recorded by their
 * first words (src/lib/lines.mjs). A character whose lines in an episode were typed and not posted by a tupper is given
 * the picture they were posting under nearest the day it was posted. src/data/posted.json records it, by thread: the reader and
 * the editor show that picture for an episode that names none of its own. A picture kept here is its own file (`<character>-was-<hash>`, or the
 * tupper picture it is) and never one of the files Kirin supplies, so replacing those leaves the past as it was.
 *
 * --talopedia gives a portrait to every character who has an article with a picture and no portrait of their own from
 * Kirin's files (Kirin, 7 December 2026). A portrait from a file always replaces one from the Talopedia.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { tally } from '../src/lib/characters.mjs';
import { slug } from '../src/lib/rules.mjs';
import { lineKey } from '../src/lib/lines.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAST = path.join(ROOT, 'public', 'cast'), RECORD = path.join(ROOT, 'src', 'data', 'pictures.json');
// Pictures put in place of others, and ones kept for the stories but not offered (src/data/picture-swaps.json): { swap: { old:
// new }, hide: [picture] }. Kirin replaced Akane's on 9 December 2026 ("New Akane profile pictures. Remap existing ones to these
// ones"; "Exclude the glitchy one and the Harada picture from the pfp list then, but keep in stories"). A rebuild from Discord
// keeps both: a swapped picture is never brought back, the lines it was posted on show its replacement, and a hidden one stays
// on those lines and off the character's list.
const SWAPS = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'picture-swaps.json'), 'utf8')); } catch { return { swap: {}, hide: [] }; } })();
// Matched by the character and the picture's Discord hash, so a picture brought back as <character>-t-<hash> or <character>-was-<hash> (or as t-<hash>, as they were once named) is the same one.
const byHash = (p) => (p || '').replace(/\/(?:[^/]*-)?(?:t|was)-([0-9a-f]{10})\.webp$/, '/#$1');
const SWAP = new Map(Object.entries(SWAPS.swap || {}).map(([old, to]) => [byHash(old), to])), HIDE = new Set((SWAPS.hide || []).map(byHash));
const swapped = (p) => SWAP.get(byHash(p)) || p, offered = (p) => !SWAP.has(byHash(p)) && !HIDE.has(byHash(p));
// Pictures that are no one's face (the VOICE ONLY placeholder), by Discord hash: `drop` in picture-swaps.json (Kirin, 12 December 2026:
// "I do want that actually"). An import never brings one in, and a line posted under one has the character's own picture.
const DROP = new Set((SWAPS.drop || []).map((h) => h.slice(0, 10)));
const TALOPEDIA = path.resolve(ROOT, '..', 'the-talopedia');
// A portrait fills a plate three wide and four tall, so it is kept large enough to cover one whatever its own shape.
const portray = async (from, dir) => {
  await sharp(from).rotate().resize({ width: 1200, height: 1600, fit: 'outside', withoutEnlargement: true }).webp({ quality: 84 }).toFile(path.join(dir, 'portrait.webp'));
  await sharp(from).rotate().resize({ width: 480, height: 640, fit: 'outside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(dir, 'portrait-480.webp'));
};

// A file's name, lowered to its letters, and whose it is. null is a file that is no character's.
const NAMES = {
  katsuragi: 'Hideaki Katsuragi',
  eric: "Eric D'Angelo", ericbeige: "Eric D'Angelo",
  miw: 'Cassandra Conway',
  naandersen: 'Nicholas A. Andersen',
  robyncoat: 'Robyn Tivruski',
  redacteddoctor: 'Dr. ■■■■■■',
  hndel: 'Peter Händel',
  // Kirin, 7 December 2026: Maxwell the cat is Max, and the lone Dumier and Miller are Richard and Karl.
  maxwell: 'Max', dumier: 'Richard Dumier', miller: 'Karl Miller',
  blank: null, esu: null, majestyemblem: null, squire: null, ranger: null,
};

// Files left out on Kirin's word (7 December 2026: the drawings of Sebastian Henderson and Amber Gripen).
const LEFT_OUT = new Set(['SebastianHenderson1.png', 'AmberGripen.png']);

const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const { characters, minor } = tally(ROOT);
const whole = new Map(), part = new Map();
const put = (map, key, name) => { if (key) (map.get(key) || map.set(key, new Set()).get(key)).add(name); };
for (const c of [...characters, ...minor]) for (const n of [c.name, ...(c.also || [])]) {
  put(whole, plain(n), c.name);
  const words = n.split(/\s+/);
  if (words.length > 1) { put(part, plain(words.at(-1)), c.name); put(part, plain(words[0]), c.name); }
}
const one = (set) => (set?.size === 1 ? [...set][0] : null);

// The standard frame, measured from the Nichirin headshots: the face is this much of the square's side, and its middle sits
// this far across and down it.
const FRAME = { face: 0.46, x: 0.5, y: 0.47 };
/** Where each of these pictures has its face, by file: { w, h, face: { x, y, w, h } }, or nothing where none could be looked for. */
function faces(files) {
  if (!files.length || process.platform !== 'darwin') return {};
  try {
    const source = path.join(ROOT, 'scripts', 'faces.swift'), tool = path.join(ROOT, 'node_modules', '.cache', 'avium', 'faces');
    if (!fs.existsSync(tool) || fs.statSync(tool).mtimeMs < fs.statSync(source).mtimeMs) {
      fs.mkdirSync(path.dirname(tool), { recursive: true });
      execFileSync('swiftc', ['-O', source, '-o', tool], { stdio: 'ignore' });
    }
    const lines = execFileSync(tool, files, { maxBuffer: 1 << 26 }).toString().split('\n').filter(Boolean).map((l) => JSON.parse(l));
    return Object.fromEntries(lines.map((l) => [l.file, l]));
  } catch (err) { console.error(`The faces could not be looked for (${err.message}); the pictures are left as they came.`); return {}; }
}
/** The square to cut from a picture so its face sits as the standard has it, or nothing where it already does. One with no face
 *  to find (a mask, a cat) is cut square from its top, where a head is.
 *
 *  A studio headshot on white (`white`, its backdrop's colour) is cut to the standard wherever the picture reaches it, and where it
 *  does not the square shrinks to the picture and slides to keep the face as near the standard as it can; it never reaches past
 *  the picture, so no cut carries a padded edge (14 December 2026: padding with the backdrop left white gaps beside the shoulders,
 *  and drawing the foot out streaked it). Anything else that sits near the standard is left as it came. (Drawing out every edge
 *  of every picture was tried on 9 December and streaked them all.) */
function framed(seen, white = null) {
  if (!seen) return null;
  if (!seen.face) { const side = Math.min(seen.w, seen.h); return seen.w === seen.h ? null : { left: Math.round((seen.w - side) / 2), top: 0, width: side, height: side }; }
  const { w, h, face } = seen, cx = face.x + face.w / 2, cy = face.y + face.h / 2;
  if (white) {
    // The face is fitted as the standard has it wherever the picture reaches; where it does not the square shrinks to the
    // picture and slides to keep the face as near the standard as it can. It never reaches past the picture (Kirin, 14 December
    // 2026: some headshots showed white edges where the cut had been padded; "keep the face fitting, no white gaps").
    const side = Math.round(Math.min(face.h / FRAME.face, w, h));
    // Only headroom may be short: a head cut at the top looks worse than the backdrop above it, which cutOut() fills.
    const left = Math.round(Math.max(0, Math.min(w - side, cx - FRAME.x * side))), top = Math.round(Math.min(h - side, cy - FRAME.y * side));
    return w === h && side === w && top === 0 ? null : { left, top, width: side, height: side };
  }
  const fits = w === h && Math.abs(face.h / h - FRAME.face) < 0.06 && Math.abs(cx / w - FRAME.x) < 0.04 && Math.abs(cy / h - FRAME.y) < 0.05;
  if (fits) return null;
  const side = Math.round(Math.min(face.h / FRAME.face, w, h));
  const left = Math.round(Math.max(0, Math.min(w - side, cx - FRAME.x * side))), top = Math.round(Math.max(0, Math.min(h - side, cy - FRAME.y * side)));
  if (w === h && side === w) return null;
  return { left, top, width: side, height: side };
}
/** A studio headshot's backdrop colour, { r, g, b }, where its two top corners (which a close cut's hair does not reach) are
 *  near-white and colourless; null for anything else. */
async function backdrop(file) {
  try {
    const n = 48, px = await sharp(file).rotate().flatten({ background: '#ffffff' }).resize(n, n, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    let all = 0, white = 0;
    const sum = [0, 0, 0];
    for (let y = 0; y < 10; y++) for (let x = 0; x < n; x++) {
      if (!(x < 7 || x >= n - 7)) continue;
      const i = (y * n + x) * 3, lo = Math.min(px[i], px[i + 1], px[i + 2]), hi = Math.max(px[i], px[i + 1], px[i + 2]);
      all++;
      if (lo > 200 && hi - lo < 22) { white++; for (let c = 0; c < 3; c++) sum[c] += px[i + c]; }
    }
    return white / all > 0.75 ? { r: Math.round(sum[0] / white), g: Math.round(sum[1] / white), b: Math.round(sum[2] / white) } : null;
  } catch { return null; }
}
/** A picture cut to a square from framed(), or the picture as it is. Where the square reaches past the picture, its top and
 *  sides are the backdrop and its foot the picture's own foot drawn out. */
async function cutOut(file, square, white = null) {
  if (!square) return sharp(file).rotate();
  const { width: w, height: h } = await sharp(file).rotate().metadata();
  const pad = { left: Math.max(0, -square.left), top: Math.max(0, -square.top), right: Math.max(0, square.left + square.width - w), bottom: Math.max(0, square.top + square.height - h) };
  if (!pad.left && !pad.top && !pad.right && !pad.bottom) return sharp(file).extract(square);
  let img = await sharp(file).rotate().flatten({ background: '#ffffff' }).png().toBuffer();
  if (pad.bottom) img = await sharp(img).extend({ bottom: pad.bottom, extendWith: 'copy' }).png().toBuffer();
  if (pad.left || pad.top || pad.right) img = await sharp(img).extend({ left: pad.left, top: pad.top, right: pad.right, background: { ...(white || { r: 255, g: 255, b: 255 }), alpha: 1 } }).png().toBuffer();
  return sharp(img).extract({ left: square.left + pad.left, top: square.top + pad.top, width: square.width, height: square.height });
}

const folders = process.argv.slice(2).filter((a) => !a.startsWith('--')), articles = process.argv.includes('--talopedia'), tuppers = process.argv.includes('--tuppers'), posted = process.argv.includes('--posted'), twins = posted || process.argv.includes('--twins'), refit = process.argv.includes('--refit');
if (!folders.length && !articles && !tuppers && !twins && !refit) { console.error('Which folders?'); process.exit(1); }
const found = {}, left = [];
for (const folder of folders) for (const file of fs.readdirSync(folder).sort()) {
  if (file.startsWith('.') || LEFT_OUT.has(file) || !/\.(jpe?g|png|webp)$/i.test(file)) continue;
  let base = file.replace(/\.[^.]+$/, '').replace(/^\[\w+\]\s*/, ''), variant = '';
  const portrait = /\sPortrait$/.test(base), headshot = /\sHeadshot$/.test(base);
  base = base.replace(/\s+(Headshot|Portrait)$/, '');
  let name = one(whole.get(plain(base)));
  if (!name) {
    const cut = base.indexOf('_');
    if (cut > 0) { variant = base.slice(cut + 1); base = base.slice(0, cut); }
    const key = plain(base.replace(/[-\d]+$/, ''));
    if (key in NAMES) { if (!NAMES[key]) continue; name = NAMES[key]; } else name = one(whole.get(key)) || one(part.get(key));
  }
  if (!name) { left.push(path.join(path.basename(folder), file)); continue; }
  (found[name] ||= []).push({ from: path.join(folder, file), file, portrait, order: `${headshot ? 0 : variant ? 2 : 1}${file.toLowerCase()}` });
}

const record = fs.existsSync(RECORD) ? JSON.parse(fs.readFileSync(RECORD, 'utf8')) : {};
const seen = faces(Object.values(found).flat().filter((f) => !f.portrait).map((f) => f.from));
let made = 0, cut = 0;
const uncut = [];
for (const [name, files] of Object.entries(found)) {
  const id = slug(name), dir = path.join(CAST, id), mine = (record[name] ||= {});
  fs.mkdirSync(dir, { recursive: true });
  const face = files.find((f) => f.portrait), rest = files.filter((f) => !f.portrait).sort((a, b) => a.order.localeCompare(b.order));
  if (face) {
    await portray(face.from, dir);
    mine.portrait = `/cast/${id}/portrait.webp`; delete mine.from; made++;
  }
  if (rest.length) {
    // A face uploaded in the editor (u-) stays: it is not one of the files a folder brings.
    const uploaded = (mine.pictures || []).filter((p) => /\/u-[^/]+$/.test(p));
    for (const old of (mine.pictures || []).filter((p) => !uploaded.includes(p))) fs.rmSync(path.join(ROOT, 'public', old), { force: true });
    mine.pictures = [];
    // Named for the character and numbered in the order they are listed (Kirin, 12 December 2026), so one search finds them all.
    let n = 0;
    for (const f of rest) {
      const as = `${id}-${++n}.webp`;
      const white = await backdrop(f.from), square = framed(seen[f.from], white);
      if (square) cut++;
      if (seen[f.from] && !seen[f.from].face) uncut.push(f.file);
      await (await cutOut(f.from, square, white)).resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(dir, as));
      mine.pictures.push(`/cast/${id}/${as}`); made++;
    }
    mine.pictures.push(...uploaded);
  }
}
// The tuppers' pictures. What a picture looks like, small, and how far two of them are apart: the worst of sixteen patches of
// the middle of one against the other, at the best of a few small shifts. Two copies of one picture differ a little everywhere,
// however they were cut; two pictures differ a lot somewhere. Under SAME they are one picture at the size they are shown.
const look = async (img) => [...await img.clone().flatten({ background: '#808080' }).removeAlpha().resize(40, 40, { fit: 'fill' }).blur(0.8).raw().toBuffer()];
const apart = (a, b) => {
  let best = Infinity;
  for (let dy = -4; dy <= 4; dy += 2) for (let dx = -4; dx <= 4; dx += 2) {
    let worst = 0;
    for (let gy = 0; gy < 4 && worst < best; gy++) for (let gx = 0; gx < 4; gx++) {
      let sum = 0;
      for (let y = 4 + gy * 8; y < 12 + gy * 8; y++) for (let x = 4 + gx * 8; x < 12 + gx * 8; x++) for (let c = 0; c < 3; c++) sum += Math.abs(a[(y * 40 + x) * 3 + c] - b[((y + dy) * 40 + x + dx) * 3 + c]);
      worst = Math.max(worst, sum / 192);
    }
    best = Math.min(best, worst);
  }
  return best;
};
const SAME = Number(process.env.SAME || 24);
let repeats = 0, strangers = 0;
const fromMeetings = [];
if (tuppers) {
  // The stories channel gives everyone their pictures; the meetings channel is asked only for a character who has none from
  // anywhere (Kirin, 8 December 2026: "Scrape meetings for portraits too actually, just the missing ones").
  const saved = (folder, count) => {
    const from = path.resolve(ROOT, '..', 'discord-story-export', folder), file = path.join(from, 'avatars.json'), out = {};
    if (!fs.existsSync(file)) return out;
    for (const [label, pics] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) {
      const name = one(whole.get(plain(label)));
      if (!name) { if (count) strangers++; continue; }
      for (const [hash, use] of Object.entries(pics)) if (use.local && fs.existsSync(path.join(from, use.local))) (out[name] ||= []).push({ hash, count: use.count, from: path.join(from, use.local) });
    }
    return out;
  };
  const stories = saved('export', true), meetings = saved('export-meetings', false), mine = {};
  for (const name of new Set([...Object.keys(stories), ...Object.keys(meetings)])) {
    const rec = record[name] || {}, bare = !rec.portrait && !(rec.pictures || []).length;
    const pics = stories[name] || (bare ? meetings[name] : null);
    if (pics) mine[name] = pics;
    if (!stories[name] && bare) fromMeetings.push(name);
  }
  const seenT = faces(Object.values(mine).flat().map((p) => p.from));
  const gaps = [];
  for (const [name, pics] of Object.entries(mine)) {
    const id = slug(name), dir = path.join(CAST, id), rec = (record[name] ||= {});
    fs.mkdirSync(dir, { recursive: true });
    for (const old of rec.tupper || []) fs.rmSync(path.join(ROOT, 'public', old), { force: true });
    rec.tupper = [];
    const have = [];
    for (const p of rec.pictures || []) have.push(await look(sharp(path.join(ROOT, 'public', p))));
    for (const p of pics.sort((a, b) => b.count - a.count || a.hash.localeCompare(b.hash))) {
      if (DROP.has(p.hash.slice(0, 10))) continue;
      const white = await backdrop(p.from), square = framed(seenT[p.from], white), img = await cutOut(p.from, square, white);
      const small = await look(sharp(await img.clone().png().toBuffer())), near = Math.min(255, ...have.map((h) => apart(h, small)));
      gaps.push(near);
      if (near < SAME) { repeats++; continue; }
      have.push(small);
      const as = `${id}-t-${p.hash.slice(0, 10)}.webp`;
      await img.resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(dir, as));
      rec.tupper.push(`/cast/${id}/${as}`); made++;
    }
    for (const p of rec.tupper.filter((x) => SWAP.has(byHash(x)))) fs.rmSync(path.join(ROOT, 'public', p), { force: true });
    rec.tupper = rec.tupper.filter(offered);
    if (!rec.tupper.length) delete rec.tupper;
  }
  if (process.env.GAPS) console.log('how far each picture was from the nearest one already kept:', [0, 4, 10, 16, 20, 24, 30, 40, 60, 256].map((t, i, all) => i ? `${all[i - 1]}-${t}: ${gaps.filter((g) => g >= all[i - 1] && g < t).length}` : '').filter(Boolean).join('  '));
}

// The pictures each episode was posted under.
if (posted) {
  const EXPORT = path.resolve(ROOT, '..', 'discord-story-export'), EPISODES = path.join(ROOT, 'src', 'content', 'episodes');
  const sources = ['export', 'export-meetings'].map((f) => { const from = path.join(EXPORT, f), file = path.join(from, 'avatars.json'); return { from, avatars: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {} }; });
  const uses = {};
  for (const src of sources) for (const [label, pics] of Object.entries(src.avatars)) {
    const name = one(whole.get(plain(label)));
    if (!name) continue;
    for (const [hash, u] of Object.entries(pics)) if (u.local && fs.existsSync(path.join(src.from, u.local))) (uses[name] ||= []).push({ hash, label, src, file: path.join(src.from, u.local), first: Date.parse(u.first), last: Date.parse(u.last), count: u.count, thread: u.thread });
  }
  // Every episode: its thread and the day it was posted.
  const eps = {};
  for (const series of fs.readdirSync(EPISODES)) {
    if (!fs.statSync(path.join(EPISODES, series)).isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(EPISODES, series)).filter((n) => n.endsWith('.md'))) {
      const head = fs.readFileSync(path.join(EPISODES, series, f), 'utf8').split(/^---$/m)[1] || '';
      eps[`${series}/${f.replace(/\.md$/, '')}`] = { thread: head.match(/^discord:\s*"?(\d+)"?/m)?.[1] || null, day: Date.parse(head.match(/^posted:\s*"?([\d-]+)"?/m)?.[1] || '') + 12 * 3600e3, own: /^roster:/m.test(head) };
    }
  }
  // Where the dates leave two pictures open, the one chosen by reading the episode: { thread: { character: picture's hash } }.
  const CHOSEN = path.join(ROOT, 'src', 'data', 'posted-chosen.json'), chosen = fs.existsSync(CHOSEN) ? JSON.parse(fs.readFileSync(CHOSEN, 'utf8')) : {};
  const pins = {}, tally2 = { lines: 0, date: 0, unsure: new Set(), read: 0, turns: 0 }, open = {};
  // Every line a tupper posted in every thread saved, with the pictures in use when it was posted.
  const MAP = path.join(ROOT, 'import', 'series-map.json'), into = fs.existsSync(MAP) ? JSON.parse(fs.readFileSync(MAP, 'utf8')) : {};
  const said = {};
  for (const src of sources) {
    const dir = path.join(src.from, 'threads');
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.json')) : []) {
      const thread = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), to = into[thread.id]?.into || thread.id;
      for (const m of thread.messages || []) {
        const label = m.webhook_id && m.author?.username, name = label && one(whole.get(plain(label)));
        if (!name) continue;
        const t = Date.parse(m.timestamp), line = { name, at: m.timestamp, thread: thread.id, key: lineKey((m.content || '').replace(/<a?:(\w+):\d+>/g, ':$1:')), in: (uses[name] || []).filter((u) => u.src === src && u.label === label && u.first <= t && t <= u.last) };
        if (!line.in.length) continue;
        (said[to] ||= []).push(line);
        for (const u of line.in) (u.lines ||= []).push(line);
      }
    }
  }
  // Discord keeps how many lines each picture had. Where the lines a picture could have had are just that many, it had them
  // all; where it already has that many for certain, it had no others. Said again until nothing more follows.
  for (let more = true; more;) {
    more = false;
    for (const u of Object.values(uses).flat()) {
      const could = (u.lines || []).filter((l) => l.in.includes(u)), has = could.filter((l) => l.in.length === 1);
      if (could.length === has.length) continue;
      if (could.length === u.count) { for (const l of could) l.in = [u]; more = true; }
      else if (has.length === u.count) { for (const l of could) if (l.in.length > 1) l.in = l.in.filter((x) => x !== u); more = true; }
    }
  }
  // By the lines themselves: each line's picture is the one in use when it was posted.
  for (const e of Object.values(eps)) {
    if (!e.thread || e.own || pins[e.thread] || !said[e.thread]) continue;
    const votes = {};
    for (const l of said[e.thread]) {
      const { name } = l, set = l.in.length > 1 && l.in.find((u) => u.hash === chosen[e.thread]?.[name]);
      if (l.in.length > 1 && !set) tally2.unsure.add(`${name} (${e.thread})`);
      if (l.in.length > 1) { const o = ((open[name] ||= {})[e.thread] ||= { lines: 0, from: l.at, to: l.at, pictures: {} }); o.lines++; o.to = l.at; for (const u of l.in) o.pictures[u.hash] = { file: u.file, first: new Date(u.first).toISOString(), last: new Date(u.last).toISOString(), lines: u.count, firstThread: u.thread }; }
      const here = l.in.filter((u) => u.thread === l.thread);
      l.use = set || (here.length ? here : l.in).sort((a, b) => b.count - a.count)[0];
      ((votes[name] ||= new Map()).get(l.use) || votes[name].set(l.use, { n: 0 }).get(l.use)).n++;
    }
    pins[e.thread] = {};
    for (const [name, v] of Object.entries(votes)) {
      const most = [...v].sort((a, b) => b[1].n - a[1].n)[0][0], pin = (pins[e.thread][name] = { most });
      if (open[name]?.[e.thread]) { open[name][e.thread].given = most.hash; open[name][e.thread].linesInAll = [...v.values()].reduce((n, x) => n + x.n, 0); if (chosen[e.thread]?.[name] === most.hash) tally2.read++; }
      if (v.size < 2) continue;
      // The lines that had another picture, by their first words; lines that begin alike are told apart by their order.
      const by = {};
      for (const l of said[e.thread]) if (l.name === name && l.key) (by[l.key] ||= []).push(l.use);
      const lines = Object.fromEntries(Object.entries(by).filter(([, us]) => us.some((u) => u !== most)).map(([key, us]) => [key, us.every((u) => u === us[0]) ? us[0] : us]));
      if (Object.keys(lines).length) { pin.lines = lines; tally2.turns++; }
    }
    tally2.lines += Object.keys(votes).length;
  }
  // By the day: whoever speaks in an episode and has no picture from its lines.
  for (const c of [...characters, ...minor]) {
    if (!uses[c.name]) continue;
    for (const id of Object.keys(c.eps)) {
      const e = eps[id];
      if (!e?.thread || e.own || !Number.isFinite(e.day) || pins[e.thread]?.[c.name]) continue;
      const far = (u) => (e.day < u.first ? u.first - e.day : e.day > u.last ? e.day - u.last : 0);
      (pins[e.thread] ||= {})[c.name] = { most: [...uses[c.name]].sort((a, b) => far(a) - far(b) || b.count - a.count)[0] };
      tally2.date++;
    }
  }
  // Each picture as a file: the tupper picture it already is, the one it repeats, or a small one of its own.
  const need = new Map();
  const every = (pin) => [pin.most, ...Object.values(pin.lines || {}).flat()];
  for (const of of Object.values(pins)) for (const [name, pin] of Object.entries(of)) for (const use of every(pin)) need.set(`${name}\n${use.hash}`, { name, use });
  const mine = (name, hash) => path.join(CAST, slug(name), `${slug(name)}-t-${hash.slice(0, 10)}.webp`);
  const toCut = [...need.values()].filter(({ name, use }) => !fs.existsSync(mine(name, use.hash)));
  const seenP = faces([...new Set(toCut.map(({ use }) => use.file))]), looks = {}, at = new Map(), keep = new Set();
  let own = 0;
  for (const { name, use } of need.values()) {
    const id = slug(name), key = `${name}\n${use.hash}`;
    if (DROP.has(use.hash.slice(0, 10))) { at.set(key, null); continue; }
    if (fs.existsSync(mine(name, use.hash))) { at.set(key, `/cast/${id}/${id}-t-${use.hash.slice(0, 10)}.webp`); continue; }
    // A copy removed as a duplicate (picture-swaps.json) is not made again: the lines show what replaced it.
    const was = `/cast/${id}/${id}-was-${use.hash.slice(0, 10)}.webp`;
    if (SWAP.has(byHash(was))) { at.set(key, SWAP.get(byHash(was))); continue; }
    const white = await backdrop(use.file), square = framed(seenP[use.file], white), img = await cutOut(use.file, square, white);
    const small = await look(sharp(await img.clone().png().toBuffer()));
    looks[name] ||= await Promise.all((record[name]?.tupper || []).map(async (p) => ({ p, small: await look(sharp(path.join(ROOT, 'public', p))) })));
    const twin = looks[name].map((l) => ({ p: l.p, d: apart(l.small, small) })).sort((a, b) => a.d - b.d)[0];
    if (twin && twin.d < SAME) { at.set(key, twin.p); continue; }
    const as = `${id}-was-${use.hash.slice(0, 10)}.webp`;
    fs.mkdirSync(path.join(CAST, id), { recursive: true });
    await img.resize({ width: 256, height: 256, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(CAST, id, as));
    at.set(key, `/cast/${id}/${as}`); keep.add(path.join(CAST, id, as)); own++;
  }
  for (const id of fs.readdirSync(CAST)) { const dir = path.join(CAST, id); if (fs.statSync(dir).isDirectory()) for (const f of fs.readdirSync(dir)) if (/(^|-)was-[0-9a-f]{10}(-s)?\.webp$/.test(f) && !keep.has(path.join(dir, f))) fs.rmSync(path.join(dir, f)); }
  // What is recorded: the picture, or where it changes part way, the one most lines had and the lines that had another.
  const where = (name, use) => { const f = at.get(`${name}\n${use.hash}`); return f ? swapped(f) : null; };
  const told = (name, pin) => {
    // A picture dropped (DROP) is left out; where it was the one most lines had, the one most of the rest had stands in, and a character left with none has no entry.
    const lines = {};
    for (const [key, u] of Object.entries(pin.lines || {})) { const f = (Array.isArray(u) ? u : [u]).map((x) => where(name, x)).filter(Boolean); if (f.length) lines[key] = Array.isArray(u) && f.length > 1 ? f : f[0]; }
    let most = where(name, pin.most);
    if (!most) { const n = {}; for (const f of Object.values(lines).flat()) n[f] = (n[f] || 0) + 1; most = Object.keys(n).sort((a, b) => n[b] - n[a])[0] || null; }
    if (!most) return null;
    const rest = Object.entries(lines).filter(([, f]) => (Array.isArray(f) ? f.some((x) => x !== most) : f !== most));
    return rest.length ? { most, lines: Object.fromEntries(rest) } : most;
  };
  const out = Object.fromEntries(Object.keys(pins).sort().filter((t) => Object.keys(pins[t]).length).map((t) => [t, Object.fromEntries(Object.keys(pins[t]).sort((a, b) => a.localeCompare(b)).map((name) => [name, told(name, pins[t][name])]).filter(([, v]) => v))]).filter(([, v]) => Object.keys(v).length));
  // A character's pictures set by hand for one episode (picture-swaps.json "episodes": { thread: { name: picture, or { most,
  // lines } } }) stand in for what the thread says, as where a picture spans arcs it is to be shown in only some of.
  for (const [t, set] of Object.entries(SWAPS.episodes || {})) for (const [name, pin] of Object.entries(set)) if (out[t]?.[name]) out[t][name] = pin;
  const POSTED = path.join(ROOT, 'src', 'data', 'posted.json');
  fs.writeFileSync(`${POSTED}.tmp`, `${JSON.stringify(out, null, 1)}\n`);
  fs.renameSync(`${POSTED}.tmp`, POSTED);
  // What that changes on the page: against the picture each of them is shown with where an episode names none.
  const now = (name) => { const r = record[name] || {}; return r.pictures?.[0] || r.tupper?.[0] || null; };
  let pairs = 0, differ = 0;
  const changed = new Set(), unlike = {}, seenL = {};
  const lookAt = async (p) => (seenL[p] ||= await look(sharp(path.join(ROOT, 'public', p))));
  let turns = 0;
  for (const of of Object.values(out)) for (const [name, pin] of Object.entries(of)) {
    const face = pin.most || pin;
    if (pin.most) turns++;
    pairs++;
    const cur = now(name);
    if (face === cur) continue;
    unlike[`${face}\n${cur}`] ??= !cur || apart(await lookAt(face), await lookAt(cur)) >= SAME;
    if (unlike[`${face}\n${cur}`]) { differ++; changed.add(name); }
  }
  console.log(`${Object.keys(out).length} episodes keep the pictures they were posted under: ${pairs} characters in episodes, ${tally2.lines} by their lines and ${tally2.date} by the day; ${differ} of them, of ${changed.size} characters, look unlike the picture shown now; ${own} pictures kept as files of their own`);
  console.log(`${turns} of them change picture part way through an episode, and are shown line by line`);
  if (process.env.WHO) console.log([...changed].sort((a, b) => a.localeCompare(b)).join(', '));
  if (process.env.WHO && tally2.unsure.size) console.log([...tally2.unsure].join('; '));
  if (tally2.read) console.log(`${tally2.read} of those were chosen by reading the episode (src/data/posted-chosen.json)`);
  if (process.env.OPEN) fs.writeFileSync(process.env.OPEN, JSON.stringify({ open, episodes: Object.fromEntries(Object.entries(eps).map(([id, e]) => [id, e.thread])) }, null, 1));
  if (tally2.unsure.size) console.log(`${tally2.unsure.size} could have been either of two pictures in use at once: ${[...new Set([...tally2.unsure].map((s) => s.replace(/ \(\d+\)$/, '')))].join(', ')}`);
}

// The Talopedia's pictures: the one at the head of the article, from its own files or from where the article keeps it.
const failed = [];
// Every studio headshot on white cut again to the standard frame (Kirin, 9 December 2026: "Use vision and refit everything right
// now"; "Maybe only use it for the white background proper headshots?"): a tupper picture and an episode's own copy (`<character>-t-<hash>`, `<character>-was-<hash>`) from the picture Discord has, as far as it reaches. A picture Kirin
// supplied was cut from the full picture when it came in, and is cut again from itself only where it sits well off the
// standard: Vision measures a face a little differently in every cut, so a small difference is the measuring.
if (refit) {
  const original = {};
  for (const folder of ['export', 'export-meetings', 'export-warroom']) {
    const from = path.resolve(ROOT, '..', 'discord-story-export', folder), file = path.join(from, 'avatars.json');
    if (!fs.existsSync(file)) continue;
    for (const pics of Object.values(JSON.parse(fs.readFileSync(file, 'utf8')))) for (const [hash, u] of Object.entries(pics)) if (u.local && fs.existsSync(path.join(from, u.local))) original[hash.slice(0, 10)] ||= path.join(from, u.local);
  }
  const all = [];
  for (const id of fs.readdirSync(CAST)) { const dir = path.join(CAST, id); if (fs.statSync(dir).isDirectory()) for (const f of fs.readdirSync(dir)) if (f.endsWith('.webp') && !/^(portrait|portrait-480|face)\.webp$/.test(f)) all.push(path.join(dir, f)); }
  const sourceOf = (f) => original[path.basename(f).match(/(?:^|-)(?:t|was)-([0-9a-f]{10})\.webp$/)?.[1]] || null;
  const now = faces(all), src = faces([...new Set(all.map(sourceOf).filter(Boolean))]);
  const off = (l, by) => !l?.face || Math.abs(l.face.h / l.h - FRAME.face) > by || Math.abs((l.face.x + l.face.w / 2) / l.w - FRAME.x) > by || Math.abs((l.face.y + l.face.h / 2) / l.h - FRAME.y) > by;
  let redone = 0, faceless = 0, short = 0, other = 0;
  for (const f of all) {
    const from = sourceOf(f) || f, seenS = from === f ? now[f] : src[from];
    if (!seenS?.face) { faceless++; continue; }
    const white = await backdrop(from);
    if (!white) { other++; continue; }
    // A picture cut from itself is cut again only where it is clearly off: Vision measures a face a little differently in every cut.
    if (from === f) continue; // a picture is not cut again from itself (each cut softens it, and the first --refit did it)
    const square = framed(seenS, white);
    if (!square) continue;
    if (square.left < 0 || square.top < 0 || square.left + square.width > seenS.w || square.top + square.height > seenS.h) short++;
    const most = /(^|-)was-[0-9a-f]{10}\.webp$/.test(path.basename(f)) ? 256 : 640;
    await (await cutOut(from, square, white)).resize({ width: most, height: most, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(`${f}.tmp`);
    fs.renameSync(`${f}.tmp`, f); redone++;
  }
  console.log(`${redone} profile pictures cut again to the standard frame, ${short} of them reaching past the picture they were cut from; ${faceless} have no face to frame by and ${other} are not headshots on white, and are left as they are`);
}

// A picture an episode keeps as a file of its own (a `<character>-was-<hash>`, or a tupper picture since swapped) that is a copy of one of the
// character's listed pictures, by name: src/data/picture-twins.json, { kept: listed }. A character's pictures are listed
// latest first (src/lib/characters.mjs), and a listed picture is as recent as its latest copy.
if (twins) {
  const told = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'posted.json'), 'utf8')), kept = {};
  const had = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'picture-twins.json'), 'utf8')); } catch { return {}; } })();
  for (const set of Object.values(told)) for (const [name, pin] of Object.entries(set)) for (const f of typeof pin === 'string' ? [pin] : [pin.most, ...Object.values(pin.lines || {}).flat()]) (kept[name] ||= new Set()).add(f);
  const out = {}, seen = {};
  const at = async (p) => (seen[p] ||= await look(sharp(path.join(ROOT, 'public', p))));
  for (const [name, files] of Object.entries(kept)) {
    const listed = [...(record[name]?.pictures || []), ...(record[name]?.tupper || [])];
    for (const f of files) {
      if (listed.includes(f) || !fs.existsSync(path.join(ROOT, 'public', f))) continue;
      // A copy once matched keeps its match while both are there: a picture cut again (--refit) looks a little unlike its copy.
      if (had[f] && listed.includes(had[f])) { out[f] = had[f]; continue; }
      let best = null;
      for (const l of listed) { const d = apart(await at(l), await at(f)); if (d < SAME && (!best || d < best.d)) best = { l, d }; }
      if (best) out[f] = best.l;
    }
  }
  const TWINS = path.join(ROOT, 'src', 'data', 'picture-twins.json');
  fs.writeFileSync(`${TWINS}.tmp`, `${JSON.stringify(Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]])), null, 1)}\n`);
  fs.renameSync(`${TWINS}.tmp`, TWINS);
  console.log(`${Object.keys(out).length} pictures kept by episodes are copies of a listed one`);
}

if (articles) for (const c of [...characters, ...minor]) {
  const mine = record[c.name] || {};
  if (!c.article || (mine.portrait && mine.from !== 'talopedia')) continue;
  const file = path.join(TALOPEDIA, 'src', 'content', 'articles', `${c.article}.md`);
  const at = fs.existsSync(file) && fs.readFileSync(file, 'utf8').split(/^---$/m)[1]?.match(/image:\s*"([^"]+)"/)?.[1];
  if (!at) continue;
  try {
    let from;
    if (at.startsWith('/')) from = fs.readFileSync(path.join(TALOPEDIA, 'public', at));
    else {
      if (!/^https:\/\/(lh3\.googleusercontent\.com|i\.imgur\.com)\//.test(at)) throw new Error('kept somewhere this does not fetch from');
      const got = await fetch(at);
      if (!got.ok || !/^image\//.test(got.headers.get('content-type') || '')) throw new Error(`${got.status} ${got.headers.get('content-type')}`);
      from = Buffer.from(await got.arrayBuffer());
    }
    const dir = path.join(CAST, slug(c.name));
    fs.mkdirSync(dir, { recursive: true });
    await portray(from, dir);
    record[c.name] = { ...mine, portrait: `/cast/${slug(c.name)}/portrait.webp`, from: 'talopedia' }; made++;
  } catch (err) { failed.push(`${c.name}: ${err.message}`); }
}
// A face for the cards of anyone who has a portrait and no profile picture: cut from the portrait.
const lone = Object.entries(record).filter(([, p]) => p.portrait && !p.pictures?.length && !p.tupper?.length);
const looked = faces(lone.map(([, p]) => path.join(ROOT, 'public', p.portrait)));
for (const [name, p] of lone) {
  const from = path.join(ROOT, 'public', p.portrait), square = framed(looked[from]);
  if (!looked[from]?.face || !square) { delete p.face; continue; }
  await (await cutOut(from, square)).resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(CAST, slug(name), 'face.webp'));
  p.face = `/cast/${slug(name)}/face.webp`;
}
for (const p of Object.values(record)) if (p.pictures?.length || p.tupper?.length) delete p.face;
const sorted = Object.fromEntries(Object.keys(record).sort((a, b) => a.localeCompare(b)).map((k) => [k, record[k]]));
fs.writeFileSync(`${RECORD}.tmp`, `${JSON.stringify(sorted, null, 2)}\n`);
fs.renameSync(`${RECORD}.tmp`, RECORD);
console.log(`${made} pictures brought in; ${Object.values(sorted).filter((p) => p.portrait).length} characters have a portrait and ${Object.values(sorted).filter((p) => p.pictures?.length || p.tupper?.length).length} have profile pictures`);
if (cut || uncut.length) console.log(`${cut} profile pictures cut to the standard frame${uncut.length ? `; no face found in ${uncut.length}, cut square from the top: ${uncut.join(', ')}` : ''}`);
if (tuppers) console.log(`${repeats} tupper pictures left out as repeats; ${strangers} tupper names are no character; ${fromMeetings.length} characters with no other picture took theirs from the meetings: ${fromMeetings.join(', ')}`);
if (failed.length) console.log(`\nNo picture could be had for ${failed.length}:\n  ${failed.join('\n  ')}`);
if (left.length) console.log(`\nNo character found for ${left.length}:\n  ${left.join('\n  ')}`);
