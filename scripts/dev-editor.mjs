/**
 * The editor's saves on the dev server (DESIGN.md section 5): on this machine there is no server to ask, so the dev server
 * itself writes what src/lib/saving.mjs plans, straight to the files, as the overseer. On the published site the same saves
 * go to server/worker.js, which commits them.
 *
 *   GET  /__editor/file?id=series/episode   the episode file as it stands
 *   POST /__editor/save     a save (src/lib/saving.mjs)        -> { id } or 422 { errors }
 *   POST /__editor/delete   { id }                              -> { id } or 422 { errors }
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plan, planDelete } from '../src/lib/saving.mjs';
import { finish } from './media.mjs';
import { make as thumb } from './face-thumbs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (p) => { const full = path.resolve(ROOT, p); if (!full.startsWith(ROOT + path.sep)) throw new Error('Invalid Path'); return full; };
const read = async (p) => { try { return fs.readFileSync(at(p), 'utf8'); } catch { return null; } };
const scope = { role: 'overseer', nations: [] };
const body = (req) => new Promise((done, fail) => { const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => { try { done(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch (e) { fail(e); } }); req.on('error', fail); });
const send = (res, status, value) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); };
/** The pictures of a folder that nothing names any more go, each with its smaller versions, and the record forgets them. */
function prune(folder, keep) {
  if (!fs.existsSync(folder)) return;
  const record = at('src/data/media.json'), media = JSON.parse(fs.readFileSync(record, 'utf8'));
  let changed = false;
  for (const name of fs.readdirSync(folder)) {
    const base = path.join(folder, name).replace(/(?:-(?:800|1600|thumb))?\.webp$|\.upload\.\w+$/, '');
    if (keep.some((k) => at(k) === base)) continue;
    fs.rmSync(path.join(folder, name), { force: true });
    const key = '/' + path.relative(at('public'), base).split(path.sep).join('/') + '.webp';
    if (media[key]) { delete media[key]; changed = true; }
  }
  if (changed) fs.writeFileSync(record, JSON.stringify(media));
  if (!fs.readdirSync(folder).length) fs.rmdirSync(folder);
}

/** A series whose last episode has gone goes with it, unless it has been given a look of its own (a cover, a cloth, a spine). */
function emptied(series) {
  const folder = at(`src/content/episodes/${series}`), record = at(`src/content/series/${series}.yaml`);
  if (!fs.existsSync(folder) || fs.readdirSync(folder).length) return;
  fs.rmdirSync(folder);
  const media = at(`public/media/${series}`);
  if (fs.existsSync(media) && !fs.readdirSync(media).length) fs.rmdirSync(media);
  if (fs.existsSync(record) && !/^(cover|cloth|spine):/m.test(fs.readFileSync(record, 'utf8'))) fs.rmSync(record);
}

export default function devEditor() {
  return {
    name: 'anthology-dev-editor',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use(async (req, res, next) => {
          const url = new URL(req.url, 'http://localhost');
          if (!url.pathname.startsWith('/__editor/')) return next();
          try {
            if (url.pathname === '/__editor/file' && req.method === 'GET') {
              const id = url.searchParams.get('id') || '';
              const text = /^[a-z0-9-]+\/[a-z0-9-]+$/.test(id) ? await read(`src/content/episodes/${id}.md`) : null;
              return text == null ? send(res, 404, { errors: ['Episode Not Found'] }) : send(res, 200, { id, text });
            }
            if (url.pathname === '/__editor/save' && req.method === 'POST') {
              const p = await plan(await body(req), { scope, read, today: new Date().toISOString().slice(0, 10) });
              if (p.errors) return send(res, 422, { errors: p.errors });
              for (const [from, to] of p.moves) if (fs.existsSync(at(from))) { fs.mkdirSync(path.dirname(at(to)), { recursive: true }); fs.renameSync(at(from), at(to)); }
              // A folder that moved takes its pictures' records with it.
              if (p.moves.length) { const record = at('src/data/media.json'); let text = fs.readFileSync(record, 'utf8'); for (const [from, to] of p.moves) text = text.split(`"/${from.slice('public/'.length)}/`).join(`"/${to.slice('public/'.length)}/`); fs.writeFileSync(record, text); }
              // The pictures go first and are finished before the text is written: the page is made the moment the text
              // changes, and it needs each picture's size by then.
              const put = (f) => { fs.mkdirSync(path.dirname(at(f.path)), { recursive: true }); fs.writeFileSync(at(f.path), f.data != null ? Buffer.from(f.data, 'base64') : f.text); };
              const text = p.files.filter((f) => f.path.startsWith('src/content/'));
              p.files.filter((f) => !text.includes(f)).forEach(put);
              // A picture kept for the cast gets its small copy (face-thumbs.mjs), since faces are shown from it.
              for (const f of p.files) if (f.path.startsWith('public/cast/')) await thumb(f.path.slice('public'.length));
              const folder = at(`public/media/${p.id}`);
              await finish(folder);
              prune(folder, p.keep);
              if (p.files.some((f) => f.path.startsWith(`public/media/${p.front.series}/`) && !f.path.startsWith(`public/media/${p.id}/`))) await finish(at(`public/media/${p.front.series}`));
              for (const r of p.removes) fs.rmSync(at(r), { force: true });
              text.forEach(put);
              if (p.removes.length) emptied(p.removes[0].split('/').at(-2));
              return send(res, 200, { id: p.id });
            }
            if (url.pathname === '/__editor/delete' && req.method === 'POST') {
              const p = await planDelete((await body(req)).id, { scope, read });
              if (p.errors) return send(res, 422, { errors: p.errors });
              for (const r of p.removes) fs.rmSync(at(r), { force: true });
              prune(at(p.folder), []);
              emptied(p.id.split('/')[0]);
              return send(res, 200, { id: p.id });
            }
            return send(res, 404, { errors: ['Not Found'] });
          } catch (e) { return send(res, 500, { errors: [String(e.message || e)] }); }
        });
      },
    },
  };
}
