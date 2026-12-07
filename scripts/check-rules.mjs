#!/usr/bin/env node
/**
 * Proves who may do what (src/lib/rules.mjs), what a save comes to (src/lib/saving.mjs) and what the server would commit
 * for it (server/worker.js), against the repository as it stands, with nothing written and nothing sent.
 *
 *   node scripts/check-rules.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scopeOf, mayEdit, mayAdd, maySet } from '../src/lib/rules.mjs';
import { plan, planDelete } from '../src/lib/saving.mjs';
import { read as readEpisode } from '../src/lib/script.mjs';
import { entriesOf } from '../server/worker.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = async (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch { return null; } };
const list = async (dir) => { try { return fs.readdirSync(path.join(ROOT, dir)).map((name) => ({ name, path: `${dir}/${name}`, sha: 'sha-' + name })); } catch { return []; } };
const accounts = JSON.parse(await read('src/data/accounts.json'));
let failed = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`}`); };

const overseer = scopeOf('auroruse', accounts, ['auroruse']), seal = scopeOf(accounts.esu, accounts, ['auroruse']), varah = scopeOf(accounts.varahmehr, accounts, ['auroruse']), nobody = scopeOf('someone-else', accounts, ['auroruse']);
check('the overseer is the overseer', overseer.role, 'overseer');
check('a writer holds their nation', [seal.role, seal.nations], ['writer', ['esu']]);
check('anyone else is a reader', nobody.role, 'reader');
const S = { esu: { kind: 'main', owner: 'esu' }, btnw: { kind: 'main', owner: 'nichirin' }, shelf: { kind: 'standalone' }, meetings: { kind: 'meeting' }, war: { kind: 'war' } };
check('a writer may change their own story', mayEdit(seal, { authors: ['esu'] }, S.esu), true);
check('a writer may not change another writer’s story', mayEdit(seal, { authors: ['nichirin'] }, S.btnw), false);
check('a crossover belongs to whoever owns its arc, not its co-author', [mayEdit(seal, { authors: ['nichirin', 'esu'] }, S.btnw), mayEdit(overseer, { authors: ['nichirin', 'esu'] }, S.btnw)], [false, true]);
check('a crossover in their own arc is theirs', mayEdit(seal, { authors: ['esu', 'nichirin'] }, S.esu), true);
check('on a shared shelf a story is its first author’s', [mayEdit(seal, { authors: ['esu'] }, S.shelf), mayEdit(seal, { authors: ['rudania'] }, S.shelf)], [true, false]);
check('a nation’s own meeting is its writer’s', mayEdit(seal, { authors: ['esu'] }, S.meetings), true);
check('a meeting of several nations is the overseer’s', [mayEdit(seal, { authors: ['esu', 'nichirin'] }, S.meetings), mayEdit(overseer, { authors: ['esu', 'nichirin'] }, S.meetings)], [false, true]);
check('the War Room is the overseer’s', [mayEdit(seal, { authors: ['esu'] }, S.war), mayAdd(seal, S.war), mayAdd(overseer, S.war)], [false, false, true]);
check('a writer may add to their own series, a new one, and the meetings', [mayAdd(seal, S.esu), mayAdd(seal, null), mayAdd(seal, S.meetings), mayAdd(seal, S.btnw)], [true, true, true, false]);
check('a writer may change their series’ still and nothing else of it', [maySet(seal, S.esu, 'cover'), maySet(seal, S.esu, 'cloth'), maySet(seal, S.btnw, 'cover'), maySet(overseer, S.btnw, 'spine')], [true, false, false, true]);
check('a reader may do nothing', [mayEdit(nobody, { authors: ['esu'] }, S.esu), mayAdd(nobody, null)], [false, false]);

// Saves, against the episodes as they stand.
const today = '2026-12-07', opened = (id) => readEpisode(fs.readFileSync(path.join(ROOT, 'src/content/episodes', id + '.md'), 'utf8'), {});
const ep = opened('e-s-u/s1e01');
const own = await plan({ was: 'e-s-u/s1e01', front: ep.front, blocks: ep.blocks }, { scope: seal, read, today });
check('a writer saves their own episode', [own.errors || null, own.id, own.files.map((f) => f.path), own.front.posted === ep.front.posted], [null, 'e-s-u/s1e01', ['src/content/episodes/e-s-u/s1e01.md'], true]);
const other = await plan({ was: 'e-s-u/s1e01', front: ep.front, blocks: ep.blocks }, { scope: varah, read, today });
check('another writer is refused', other.errors, ['That episode is not yours to change']);
const fresh = await plan({ was: null, front: { title: 'A New Story', series: 'the-new-arc', authors: ['varahmehr'], tags: ['Violence', 'Not A Tag'] }, blocks: [{ type: 'narration', text: [{ t: 'It began.', m: [] }] }], series: { name: 'The New Arc' } }, { scope: varah, read, today });
check('a writer opens a new series with a new story', [fresh.errors || null, fresh.id, fresh.files.map((f) => f.path), fresh.front.tags, fresh.files[0].text], [null, 'the-new-arc/a-new-story', ['src/content/series/the-new-arc.yaml', 'src/content/episodes/the-new-arc/a-new-story.md'], ['Violence'], 'name: "The New Arc"\nkind: side\nowner: varahmehr\n']);
const steal = await plan({ was: null, front: { title: 'Mine Now', series: 'nichirin', season: 9, episode: 1, authors: ['varahmehr'] }, blocks: [{ type: 'narration', text: [{ t: 'x', m: [] }] }] }, { scope: varah, read, today });
check('a writer cannot add to another’s series', steal.errors, ['That series is not yours to add to']);
const forged = await plan({ was: null, front: { title: 'Forged', series: 'the-new-arc', authors: ['nichirin'] }, blocks: [{ type: 'narration', text: [{ t: 'x', m: [] }] }], series: { name: 'The New Arc' } }, { scope: varah, read, today });
check('a writer cannot file a story under another nation alone', forged.errors, ['The byline must name your own nation']);
const clash = await plan({ was: null, front: { ...ep.front, title: 'Another First' }, blocks: ep.blocks }, { scope: seal, read, today });
check('two episodes cannot share an address', clash.errors, ['There is already an episode at e-s-u/s1e01']);
const stray = await plan({ was: 'e-s-u/s1e01', front: { ...ep.front, banner: '/media/nichirin/s3e03/banner.webp' }, blocks: ep.blocks }, { scope: seal, read, today });
check('a picture must be the episode’s own', stray.errors, ['A picture is not one of this episode’s own']);
const meeting = await plan({ was: null, front: { title: 'Cabinet', series: 'meetings', authors: ['esu', 'nichirin'] }, blocks: [{ type: 'narration', text: [{ t: 'x', m: [] }] }] }, { scope: seal, read, today });
check('a writer cannot file a meeting of several nations', meeting.errors, ['A meeting of several nations is the overseer’s']);
const gone = await planDelete('e-s-u/s1e01', { scope: varah, read });
check('another writer cannot delete it', gone.errors, ['That episode is not yours to change']);

// What the server would commit for a save that moves an episode and changes its banner.
const moved = await plan({ was: 'nichirin/s3e03', front: { ...opened('nichirin/s3e03').front, episode: 30, banner: '/media/nichirin/s3e30/banner-abc123.webp' }, blocks: opened('nichirin/s3e03').blocks, pictures: [{ name: 'banner-abc123', type: 'image/webp', data: 'AAAA' }] }, { scope: overseer, read, today });
const entries = await entriesOf({ read, list }, moved), at = (p) => entries.find((e) => e.path === p);
check('a moved episode: its text at the new address and gone from the old', [moved.id, !!at('src/content/episodes/nichirin/s3e30.md')?.text, at('src/content/episodes/nichirin/s3e03.md')?.gone], ['nichirin/s3e30', true, true]);
check('its pictures go with it, by what they already are', [at('public/media/nichirin/s3e30/image-2.webp')?.sha, at('public/media/nichirin/s3e03/image-2.webp')?.gone, at('public/media/nichirin/s3e30/image-2-800.webp')?.sha], ['sha-image-2.webp', true, 'sha-image-2-800.webp']);
check('the banner it no longer uses is not carried over, and the new one is put in', [at('public/media/nichirin/s3e30/banner.webp') || null, at('public/media/nichirin/s3e03/banner.webp')?.gone, at('public/media/nichirin/s3e30/banner-abc123.webp')?.data], [null, true, 'AAAA']);
const media = JSON.parse(at('src/data/media.json').text);
check('the record of sizes follows', [!!media['/media/nichirin/s3e30/image-2.webp'], media['/media/nichirin/s3e03/image-2.webp'] || null, media['/media/nichirin/s3e30/banner.webp'] || null], [true, null, null]);

console.log(failed ? `\n${failed} failed` : '\nAll as it should be');
process.exit(failed ? 1 : 0);
