#!/usr/bin/env node
/**
 * Copies the nations from the Talopedia (src/data/nations.json: id -> name), with a small flag in
 * public/flags/ for each nation an episode here names. Who writes for which nation is not copied:
 * the site and the server read the Talopedia's list itself (src/lib/accounts.mjs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIKI = path.resolve(ROOT, '..', 'the-talopedia');

const used = new Set();
const episodes = path.join(ROOT, 'src', 'content', 'episodes');
for (const dir of fs.readdirSync(episodes)) for (const f of fs.readdirSync(path.join(episodes, dir))) {
  const front = fs.readFileSync(path.join(episodes, dir, f), 'utf8').split('\n---')[0];
  for (const m of front.matchAll(/^(?:authors|nation): (.+)$/gm)) for (const id of m[1].match(/[a-z][a-z-]+/g) || []) used.add(id);
}
const nations = {};
fs.mkdirSync(path.join(ROOT, 'public', 'flags'), { recursive: true });
for (const n of load(fs.readFileSync(path.join(WIKI, 'src', 'content', 'data', 'nations.yaml'), 'utf8'))) {
  if (!used.has(n.id)) continue;
  nations[n.id] = { name: n.name };
  if (n.flag) await sharp(path.join(WIKI, 'public', n.flag)).resize({ height: 48 }).webp({ quality: 85 }).toFile(path.join(ROOT, 'public', 'flags', n.id + '.webp'));
}
fs.writeFileSync(path.join(ROOT, 'src', 'data', 'nations.json'), JSON.stringify(nations, null, 1) + '\n');
console.log(`${Object.keys(nations).length} nations copied from the Talopedia`);
