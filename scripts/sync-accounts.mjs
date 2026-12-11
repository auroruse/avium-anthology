#!/usr/bin/env node
/**
 * Copies what the Talopedia already keeps, so the two sites never hold separate lists:
 * who writes for which nation (src/data/accounts.json: nation id -> GitHub account), and the
 * nations themselves (src/data/nations.json: id -> name), with a small flag in public/flags/
 * for each nation an episode here names.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIKI = path.resolve(ROOT, '..', 'the-talopedia');
const block = fs.readFileSync(path.join(WIKI, 'src', 'lib', 'contributors.mjs'), 'utf8').match(/export const ACCOUNT_OF = \{([\s\S]*?)\};/);
if (!block) throw new Error('ACCOUNT_OF not found in the Talopedia');
const accounts = {};
for (const m of block[1].matchAll(/^\s*'?([\w-]+)'?:\s*'([^']+)'/gm)) accounts[m[1]] = m[2];
fs.mkdirSync(path.join(ROOT, 'src', 'data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'src', 'data', 'accounts.json'), JSON.stringify(accounts, null, 1) + '\n');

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
console.log(`${Object.keys(accounts).length} accounts and ${Object.keys(nations).length} nations copied from the Talopedia`);
