// THE ANTHOLOGY'S SERVER (Cloudflare Workers; wrangler.toml beside this; DESIGN.md section 5).
// It signs nobody in: the registry server does that (avium-football-engine/server/worker.js), and this one reads the same
// session with the same secret. It does two things:
//
// 1. Takes the editor's saves. A save is checked against src/lib/rules.mjs, worked out by src/lib/saving.mjs (the same
//    code the dev server runs), and committed to main as the registry's GitHub App, which redeploys the site.
//      GET  /me                 { login, role, nations }
//      GET  /file?id=a/b        { id, text }: the episode file as main has it
//      POST /save               a save (src/lib/saving.mjs)        -> { id, sha } or 422 { errors }
//      POST /delete             { id }                              -> { id, sha } or 422 { errors }
//
// 2. Holds the live sessions (LiveRoom, below): one Durable Object for each, with a socket to every writer and watcher.
//      GET  /live               the sessions running now: [{ id, title, series, name }]
//      POST /live               { series, title, writers: [logins] } the arc's owner or the overseer -> { id }
//      GET  /live/<id>/socket   the session's socket (a writer sends its session first; anyone else watches)
//
// Secrets (wrangler secret put): PRIVATE_KEY (the App's key), SESSION_SECRET (the registry's own).
// Vars (wrangler.toml): REPO, APP_ID, APP_ORIGINS, OVERSEERS. Who writes for which nation is the Talopedia's list, read
// from its main as the server runs (src/lib/accounts.mjs). On this machine (.dev.vars) ACCOUNTS may stand in for it, and TRIAL=1 hands out a session for any name (GET /trial-session?login=),
// so a live session can be tried with no GitHub App and no sign-in. Neither is ever set on the deployed server.
import { load } from 'js-yaml';
import { plan, planDelete } from '../src/lib/saving.mjs';
import { scopeOf, mayAdd } from '../src/lib/rules.mjs';
import { ACCOUNTS_URL, accountsFrom } from '../src/lib/accounts.mjs';

const API = 'https://api.github.com', UA = 'avium-anthology', MAX_BODY = 40 * 1024 * 1024;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/* ---------- who is asking: the registry's session ---------- */
const hmacKey = (secret) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
async function unsign(secret, token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || !secret) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), unb64url(sig), enc.encode(body)).catch(() => false);
  if (!ok) return null;
  try { const obj = JSON.parse(dec.decode(unb64url(body))); return obj.exp > Date.now() / 1000 ? obj : null; } catch { return null; }
}
const loginOf = async (env, token) => (await unsign(env.SESSION_SECRET, token))?.login || null;
async function sign(secret, obj) {
  const body = b64url(enc.encode(JSON.stringify(obj)));
  return body + '.' + b64url(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)));
}

/* ---------- GitHub, as the App ---------- */
function pkcs8(pem) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  if (/BEGIN PRIVATE KEY/.test(pem)) return der;
  const len = (n) => (n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255]);
  const alg = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const inner = [0x02, 0x01, 0x00, ...alg, 0x04, ...len(der.length), ...der];
  return new Uint8Array([0x30, ...len(inner.length), ...inner]);
}
async function appJwt(env) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const body = b64url(enc.encode(JSON.stringify({ iat: now - 60, exp: now + 540, iss: env.APP_ID })));
  const key = await crypto.subtle.importKey('pkcs8', pkcs8(env.PRIVATE_KEY), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return `${head}.${body}.${b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${head}.${body}`)))}`;
}
let install = null;
async function ghRaw(url, token, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(token ? { Authorization: `Bearer ${token}` } : null), ...(opts.headers || {}) } });
  if (r.status === 404 && opts.missing) return null;
  if (!r.ok) { let msg = ''; try { msg = (await r.json()).message || ''; } catch { /* no body */ } throw Object.assign(new Error(`GitHub ${r.status}${msg ? ': ' + msg : ''}`), { status: r.status }); }
  return opts.raw ? r.text() : r.status === 204 ? null : r.json();
}
async function appToken(env) {
  if (install && install.until > Date.now() + 60_000) return install.token;
  const jwt = await appJwt(env);
  const { id } = await ghRaw(`${API}/repos/${env.REPO}/installation`, jwt);
  const t = await ghRaw(`${API}/app/installations/${id}/access_tokens`, jwt, { method: 'POST' });
  install = { token: t.token, until: Date.parse(t.expires_at) };
  return t.token;
}
const gh = async (env, path, opts) => ghRaw(API + path, await appToken(env), opts);
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
/** Main as it stands, and a way to read a file or list a folder of it. What is read at a commit never changes, so it is kept. */
const kept = new Map();
async function main(env) {
  const head = (await gh(env, `/repos/${env.REPO}/git/ref/heads/main`)).object.sha;
  const keep = (key, make) => { const k = `${head}:${key}`; if (!kept.has(k)) { kept.set(k, make()); if (kept.size > 200) kept.delete(kept.keys().next().value); } return kept.get(k); };
  return {
    head,
    read: (path) => keep(`f:${path}`, () => gh(env, `/repos/${env.REPO}/contents/${encPath(path)}?ref=${head}`, { raw: true, missing: true, headers: { Accept: 'application/vnd.github.raw+json' } })),
    list: (dir) => keep(`d:${dir}`, async () => { const out = await gh(env, `/repos/${env.REPO}/contents/${encPath(dir)}?ref=${head}`, { missing: true }); return Array.isArray(out) ? out.filter((e) => e.type === 'file').map((e) => ({ name: e.name, path: e.path, sha: e.sha })) : []; }),
  };
}
/** One commit on main: entries are { path, text } | { path, data (base64) } | { path, sha } (a file already there, at a new place) | { path, gone: true }. */
async function commit(env, head, entries, message) {
  const tree = [];
  for (const e of entries) {
    if (e.gone) tree.push({ path: e.path, mode: '100644', type: 'blob', sha: null });
    else if (e.sha) tree.push({ path: e.path, mode: '100644', type: 'blob', sha: e.sha });
    else if (e.data != null) tree.push({ path: e.path, mode: '100644', type: 'blob', sha: (await gh(env, `/repos/${env.REPO}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: e.data, encoding: 'base64' }) })).sha });
    else tree.push({ path: e.path, mode: '100644', type: 'blob', content: e.text });
  }
  const base = (await gh(env, `/repos/${env.REPO}/git/commits/${head}`)).tree.sha;
  const t = await gh(env, `/repos/${env.REPO}/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: base, tree }) });
  const c = await gh(env, `/repos/${env.REPO}/git/commits`, { method: 'POST', body: JSON.stringify({ message, tree: t.sha, parents: [head] }) });
  await gh(env, `/repos/${env.REPO}/git/refs/heads/main`, { method: 'PATCH', body: JSON.stringify({ sha: c.sha, force: false }) });
  return c.sha;
}
/** Work a change out against main and commit it; if main moved underneath, read again and redo (three tries). */
async function onMain(env, work) {
  for (let i = 0; ; i++) {
    const m = await main(env), out = await work(m);
    if (out.errors) return out;
    try { return { ...out.result, sha: await commit(env, m.head, out.entries, out.message) }; }
    catch (e) { if (e.status !== 422 || i === 2) throw e; }
  }
}

/* ---------- who may do what ---------- */
const overseers = (env) => String(env.OVERSEERS || '').split(',').map((s) => s.trim()).filter(Boolean);
// The Talopedia's writers list, kept a minute (GitHub's own copy of a file on main can be up to five minutes old). When it
// cannot be read, nothing is saved: a 503, never everyone a reader.
let writers = null;
async function accountsOf(env) {
  if (env.ACCOUNTS) return JSON.parse(env.ACCOUNTS);
  if (writers && writers.until > Date.now()) return writers.list;
  try {
    const r = await fetch(ACCOUNTS_URL, { headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    writers = { list: accountsFrom(await r.text()), until: Date.now() + 60_000 };
    return writers.list;
  } catch { throw Object.assign(new Error('Writers List Unavailable'), { status: 503 }); }
}
const SIZED = /(?:-(?:800|1600|thumb))?\.webp$|\.upload\.\w+$/;
const record = (text) => { try { return text == null ? null : load(text) || {}; } catch { return null; } };

/** The entries a save comes to: its files, its folder moved, the pictures it no longer uses taken out, and the record of sizes kept true. */
export async function entriesOf(m, p) {
  const entries = [], gone = new Set(), renamed = [];
  // What stands in the episode's folder after the move: each file's base (without its size or ".webp"), for pruning.
  let there = await m.list(`public/media/${p.id}`);
  for (const [from, to] of p.moves) {
    for (const f of await m.list(from)) { entries.push({ path: `${to}/${f.name}`, sha: f.sha }, { path: f.path, gone: true }); there = [...there, { name: f.name, path: `${to}/${f.name}`, sha: f.sha, moved: f.path }]; }
    renamed.push([`"/${from.slice('public/'.length)}/`, `"/${to.slice('public/'.length)}/`]);
  }
  for (const f of there) {
    const base = f.path.replace(SIZED, '');
    if (p.keep.includes(base)) continue;
    // A picture nothing names any more: it goes (a moved one is simply not put at its new place).
    const at = entries.findIndex((e) => e.path === f.path && e.sha);
    if (at >= 0) entries.splice(at, 1); else entries.push({ path: f.path, gone: true });
    gone.add('/' + base.slice('public/'.length) + '.webp');
  }
  for (const r of p.removes) entries.push({ path: r, gone: true });
  for (const f of p.files) entries.push(f);
  if (gone.size || renamed.length) {
    let text = await m.read('src/data/media.json');
    if (text) {
      for (const [a, b] of renamed) text = text.split(a).join(b);
      const media = JSON.parse(text); let changed = renamed.length > 0;
      for (const key of gone) if (media[key]) { delete media[key]; changed = true; }
      if (changed) entries.push({ path: 'src/data/media.json', text: JSON.stringify(media) });
    }
  }
  return entries;
}
/** A series whose last episode goes is taken off with it, unless it has a look of its own. */
async function emptied(m, series, leaving) {
  const left = (await m.list(`src/content/episodes/${series}`)).filter((f) => f.path !== leaving);
  if (left.length) return [];
  const text = await m.read(`src/content/series/${series}.yaml`);
  return text != null && !/^(cover|cloth|spine):/m.test(text) ? [{ path: `src/content/series/${series}.yaml`, gone: true }] : [];
}

/* ---------- the web ---------- */
const origins = (env) => String(env.APP_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
function cors(req, env, res) {
  const o = req.headers.get('Origin');
  if (o && origins(env).includes(o)) {
    res.headers.set('Access-Control-Allow-Origin', o);
    res.headers.set('Access-Control-Allow-Headers', 'authorization, content-type');
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.headers.set('Vary', 'Origin');
  }
  return res;
}
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
async function body(req) {
  const text = await req.text();
  if (text.length > MAX_BODY) throw Object.assign(new Error('Too Large'), { status: 413 });
  return JSON.parse(text || '{}');
}
const ID = /^[a-z0-9-]+\/[a-z0-9-]+$/;

async function handle(req, env) {
  const url = new URL(req.url), path = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });

  // The live sessions.
  const room = path.match(/^\/live\/([a-z0-9]{6,20})\/socket$/);
  if (room) return env.ROOMS.get(env.ROOMS.idFromName(room[1])).fetch(new Request(`https://room/socket?id=${room[1]}`, req));
  if (path === '/live' && req.method === 'GET') return env.ROOMS.get(env.ROOMS.idFromName('index')).fetch('https://room/index');
  // A session's pictures are read by anyone who can watch it, and added by its writers (below, once it is known who asks).
  const pic = path.match(/^\/live\/([a-z0-9]{6,20})\/picture\/([a-z0-9][a-z0-9-]{0,40})$/);
  if (pic && req.method === 'GET') return env.ROOMS.get(env.ROOMS.idFromName(pic[1])).fetch(`https://room/picture?name=${pic[2]}`);

  // On this machine only (TRIAL in .dev.vars, never in wrangler.toml): a session for any name, so a live session can be
  // tried with several writers and no GitHub sign-in.
  if (path === '/trial-session' && env.TRIAL === '1') return json({ session: await sign(env.SESSION_SECRET, { login: url.searchParams.get('login') || 'auroruse', exp: Math.floor(Date.now() / 1000) + 86400 }) });

  const login = await loginOf(env, (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
  if (!login) return json({ errors: ['Sign In Required'] }, 401);
  if (path === '/me') return json({ login, ...scopeOf(login, await accountsOf(env), overseers(env)) });
  // The sessions this person hosts or writes in, running or ended: they are kept until one is made an episode or deleted.
  if (path === '/live/mine' && req.method === 'GET') return env.ROOMS.get(env.ROOMS.idFromName('index')).fetch(`https://room/index?login=${encodeURIComponent(login)}`);
  if (pic && req.method === 'POST') {
    const bytes = await req.arrayBuffer();
    if (bytes.byteLength > PIC_MAX) return json({ errors: ['Too Large'] }, 413);
    return env.ROOMS.get(env.ROOMS.idFromName(pic[1])).fetch(new Request(`https://room/picture?name=${pic[2]}&login=${encodeURIComponent(login)}`, { method: 'POST', headers: { 'Content-Type': req.headers.get('Content-Type') || '' }, body: bytes }));
  }

  if (path === '/live' && req.method === 'POST') {
    const b = await body(req), accounts = await accountsOf(env), scope = scopeOf(login, accounts, overseers(env));
    if (scope.role === 'reader') return json({ errors: ['Writers Only'] }, 422);
    if (typeof b.title !== 'string' || !b.title.trim() || b.title.length > 200) return json({ errors: ['Title Required'] }, 422);
    let series = null;
    if (!env.ACCOUNTS || env.PRIVATE_KEY) {
      const text = /^[a-z0-9-]+$/.test(b.series || '') ? await (await main(env)).read(`src/content/series/${b.series}.yaml`) : null;
      series = record(text);
      if (b.series && !series) return json({ errors: ['Series Required'] }, 422);
    }
    // A session is hosted by whoever owns its arc; in a new series, by whoever opens it.
    if (series && !mayAdd(scope, series)) return json({ errors: ['No Permission'] }, 422);
    if (series && (series.kind === 'meeting' || series.kind === 'war')) return json({ errors: ['Stories Only'] }, 422);
    const id = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => (x % 36).toString(36)).join('');
    const writers = [...new Set([login, ...(Array.isArray(b.writers) ? b.writers : [])].filter((w) => typeof w === 'string' && w.length <= 60))].slice(0, 16);
    const nationOf = (w) => Object.keys(accounts).find((n) => String(accounts[n]).toLowerCase() === w.toLowerCase()) || null;
    // The episode's details as the host set them before it began (its number, authors, marks and banner): kept as they
    // came and handed back when the session becomes an episode, where a save reads them as it reads any episode's.
    const front = b.front && typeof b.front === 'object' && !Array.isArray(b.front) && JSON.stringify(b.front).length <= 60_000 ? b.front : {};
    const made = await env.ROOMS.get(env.ROOMS.idFromName(id)).fetch('https://room/open', { method: 'POST', body: JSON.stringify({
      id, host: login, title: b.title.trim(), series: b.series || '', name: series?.name || b.name || '', newSeries: !series && b.name ? String(b.name).slice(0, 80) : '', front,
      writers: writers.map((w) => ({ login: w, nation: nationOf(w) })) }) });
    return made.ok ? json({ id }) : json({ errors: ['Failed'] }, 500);
  }

  // The editor's saves.
  if (path === '/file' && req.method === 'GET') {
    const id = url.searchParams.get('id') || '';
    const text = ID.test(id) ? await (await main(env)).read(`src/content/episodes/${id}.md`) : null;
    return text == null ? json({ errors: ['Episode Not Found'] }, 404) : json({ id, text });
  }
  if (path === '/save' && req.method === 'POST') {
    const save = await body(req);
    const out = await onMain(env, async (m) => {
      const scope = scopeOf(login, await accountsOf(env), overseers(env));
      const p = await plan(save, { scope, read: m.read, today: new Date().toISOString().slice(0, 10) });
      if (p.errors) return p;
      const entries = await entriesOf(m, p);
      if (p.removes.length) entries.push(...await emptied(m, p.removes[0].split('/').at(-2), p.removes[0]));
      return { entries, message: `Editor: ${login}, ${p.id}`, result: { id: p.id } };
    });
    return out.errors ? json({ errors: out.errors }, 422) : json(out);
  }
  if (path === '/delete' && req.method === 'POST') {
    const { id } = await body(req);
    const out = await onMain(env, async (m) => {
      const scope = scopeOf(login, await accountsOf(env), overseers(env));
      const p = await planDelete(id, { scope, read: m.read });
      if (p.errors) return p;
      const entries = [...p.removes.map((r) => ({ path: r, gone: true })), ...(await m.list(p.folder)).map((f) => ({ path: f.path, gone: true })), ...await emptied(m, p.id.split('/')[0], p.removes[0])];
      const text = await m.read('src/data/media.json');
      if (text) { const media = JSON.parse(text), before = Object.keys(media).length; for (const k of Object.keys(media)) if (k.startsWith(`/media/${p.id}/`)) delete media[k]; if (Object.keys(media).length !== before) entries.push({ path: 'src/data/media.json', text: JSON.stringify(media) }); }
      return { entries, message: `Editor: ${login} deleted ${p.id}`, result: { id: p.id } };
    });
    return out.errors ? json({ errors: out.errors }, 422) : json(out);
  }
  return json({ errors: ['Not Found'] }, 404);
}

export default {
  async fetch(req, env) {
    // An answer that came from a session's own object has headers that cannot be added to, so it is made again.
    try { const res = await handle(req, env); return res.webSocket ? res : cors(req, env, new Response(res.body, res)); }
    catch (e) { return cors(req, env, json({ errors: [e.status === 413 ? 'Too Large' : String(e.message || e)] }, e.status && e.status < 600 ? e.status : 500)); }
  },
};

/* ================================================================================================================
 * A LIVE SESSION (DESIGN.md section 5; Kirin, 7 December 2026).
 *
 * Several writers write one episode together while anyone watches. Nothing is enforced: every writer may post whenever
 * they like, and the beats stand in the order they arrived. What writers have is how they tell each other who is next:
 * a ping ("over to you"), a raised hand ("I want in"), and who is writing now. The host is whoever opened the session:
 * they add and remove writers, may fix, move or remove any beat, and end it. A writer may fix or remove their own beats.
 * Watchers see the page and nothing else.
 *
 * A socket's first message says who it is: { t: 'hello', session } for a writer, { t: 'hello' } to watch.
 * A session is opened with its episode's details (meta.front: number, authors, marks, banner), set by the host before it
 * begins. Its pictures are kept with it until it is an episode: POST /live/<id>/picture/<name> from a writer, GET by anyone;
 * a beat or the banner names one as "live:<name>".
 * From a writer:  { t: 'cast', cast, made } their own cast, kept for them and shown to the other writers; a beat is posted
 *                 with the ones of it who speak in the beat ({ t: 'post', blocks, cast })
 * From a writer:  { t: 'post', blocks, ping? }   { t: 'ping', to }   { t: 'hand', up }   { t: 'writing', on }
 *                 { t: 'fix', n, blocks }   { t: 'drop', n }
 * From the host:  { t: 'move', n, to }   { t: 'writers', add | remove }   { t: 'title', title }   { t: 'end' }   { t: 'resume' }
 *                 { t: 'done' } it has been made an episode   { t: 'delete' }
 * A session is kept, and listed for its writers (GET /live/mine), until it is done or deleted; GET /live lists the running ones.
 * To everyone:    { t: 'state', meta, beats, you, here }   { t: 'beat', beat }   { t: 'fixed', beat }   { t: 'dropped', n }
 *                 { t: 'order', order }   { t: 'meta', meta }
 * To writers:     { t: 'here', here }   { t: 'pinged', by }
 *
 * The object named "index" is not a session: it keeps the list of the ones running, for the Live mark on the site.
 * ================================================================================================================ */
const pad = (n) => String(n).padStart(6, '0');
const BEAT_MAX = 400_000, BEATS_MAX = 4000;
// A session's pictures are kept with it until it is an episode: each in pieces, since one stored value has a size it may not pass.
const PIC_MAX = 9_000_000, PIC_PART = 1_000_000, PICS_MAX = 80, PIC_TYPES = ['image/webp', 'image/jpeg', 'image/png'];
// A picture in a beat is one of the session's own (live:name) or one the site already has.
// One of a writer's cast as it is kept: the name their lines stand under, the bracket, the face, and who they are.
const faceOk = (f) => f == null || (typeof f === 'string' && (/^live:[a-z0-9][a-z0-9-]{0,40}$/.test(f) || (/^\/(?:cast|media)\/[\w./-]+\.webp$/.test(f) && !f.includes('..'))));
const short = (s, n) => typeof s === 'string' && s.trim().length > 0 && s.length <= n && !/[\n:~]/.test(s);
function castOf(list, max = 60) {
  if (!Array.isArray(list) || list.length > max) return null;
  const out = [];
  for (const e of list) {
    if (!e || !short(e.name, 60) || !short(e.bracket, 40) || !faceOk(e.face) || (e.is != null && !short(e.is, 60))) return null;
    out.push({ name: e.name, bracket: e.bracket, ...(e.face ? { face: e.face } : {}), ...(e.is ? { is: e.is } : {}) });
  }
  return out;
}
const srcOk = (src) => typeof src === 'string' && (/^live:[a-z0-9][a-z0-9-]{0,40}$/.test(src) || (/^\/media\/[\w./-]+$/.test(src) && !src.includes('..')));

export class LiveRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.meta = null; }

  async load() { this.meta ??= (await this.ctx.storage.get('meta')) || null; return this.meta; }
  async beats() { const all = await this.ctx.storage.list({ prefix: 'b:' }), byN = new Map([...all.values()].map((b) => [b.n, b])); return (this.meta?.order || []).map((n) => byN.get(n)).filter(Boolean); }
  seat(ws) { try { return ws.deserializeAttachment() || {}; } catch { return {}; } }
  send(ws, msg) { try { ws.send(JSON.stringify(msg)); } catch { /* gone */ } }
  all(msg, only = () => true) { for (const ws of this.ctx.getWebSockets()) if (only(this.seat(ws))) this.send(ws, msg); }
  /** Who is in the session now, for the writers' list: each writer once, with whether they are writing and whether their hand is up. */
  here() {
    const seats = this.ctx.getWebSockets().map((ws) => this.seat(ws)).filter((s) => s.login);
    return (this.meta?.writers || []).map((w) => { const mine = seats.filter((s) => s.login === w.login), kept = this.meta.casts?.[w.login.toLowerCase()] || {}; return { login: w.login, nation: w.nation, on: mine.length > 0, writing: mine.some((s) => s.writing), hand: mine.some((s) => s.hand), cast: kept.cast || [], made: kept.made || [] }; });
  }
  told() { this.all({ t: 'here', here: this.here() }, (s) => !!s.login); }
  /** What a watcher may know of the session. */
  open() { const m = this.meta, f = m.front || {}; return { id: m.id, title: m.title, series: m.series, name: m.name, ended: !!m.ended, started: m.started, season: f.season ?? null, episode: f.episode ?? null, banner: f.banner || null }; }
  /** Keeps the list of sessions right about this one: it is listed, ended or not, until it is made an episode or deleted. */
  async listed(on = !this.meta.done) { const m = this.meta; await this.env.ROOMS.get(this.env.ROOMS.idFromName('index')).fetch('https://room/list', { method: 'POST', body: JSON.stringify({ on, room: { ...this.open(), host: m.host, writers: m.writers.map((w) => w.login) } }) }); }

  async fetch(req) {
    const url = new URL(req.url);
    // The index: the sessions running now.
    // Asked by nobody in particular: the ones running, as a watcher may know them. Asked by a writer: theirs, ended ones too.
    if (url.pathname === '/index') {
      const all = Object.values((await this.ctx.storage.get('rooms')) || {}).sort((a, b) => b.started - a.started), login = (url.searchParams.get('login') || '').toLowerCase();
      if (login) return json(all.filter((r) => [r.host, ...(r.writers || [])].some((w) => String(w || '').toLowerCase() === login)));
      return json(all.filter((r) => !r.ended).map(({ host, writers, ...seen }) => seen));
    }
    if (url.pathname === '/list') { const { on, room } = await req.json(), rooms = (await this.ctx.storage.get('rooms')) || {}; if (on) rooms[room.id] = room; else delete rooms[room.id]; await this.ctx.storage.put('rooms', rooms); return json({}); }

    if (url.pathname === '/open') {
      if (await this.load()) return json({ errors: ['Session Exists'] }, 409);
      const b = await req.json();
      this.meta = { ...b, started: Date.now(), ended: false, order: [], next: 1 };
      await this.ctx.storage.put('meta', this.meta);
      await this.listed(true);
      return json({ id: b.id });
    }
    if (url.pathname === '/picture') {
      if (!await this.load()) return json({ errors: ['Session Not Found'] }, 404);
      const name = url.searchParams.get('name') || '', part = (i) => `q:${name}:${pad(i)}`;
      if (req.method === 'POST') {
        const login = (url.searchParams.get('login') || '').toLowerCase(), type = req.headers.get('Content-Type') || '';
        if (!this.meta.writers.some((w) => w.login.toLowerCase() === login)) return json({ errors: ['Writers Only'] }, 403);
        if (!PIC_TYPES.includes(type)) return json({ errors: ['Unreadable Image'] }, 422);
        const bytes = new Uint8Array(await req.arrayBuffer());
        if (!bytes.length || bytes.length > PIC_MAX) return json({ errors: [bytes.length ? 'Too Large' : 'Unreadable Image'] }, bytes.length ? 413 : 422);
        const had = await this.ctx.storage.get(`p:${name}`);
        if (!had && (this.meta.pictures || 0) >= PICS_MAX) return json({ errors: ['Too Many Images'] }, 422);
        const parts = Math.ceil(bytes.length / PIC_PART);
        for (let i = 0; i < parts; i++) await this.ctx.storage.put(part(i), bytes.slice(i * PIC_PART, (i + 1) * PIC_PART));
        await this.ctx.storage.put(`p:${name}`, { type, size: bytes.length, parts });
        if (!had) { this.meta.pictures = (this.meta.pictures || 0) + 1; await this.ctx.storage.put('meta', this.meta); }
        return json({ name });
      }
      const at = await this.ctx.storage.get(`p:${name}`);
      if (!at) return json({ errors: ['Not Found'] }, 404);
      const keys = Array.from({ length: at.parts }, (_, i) => part(i)), got = await this.ctx.storage.get(keys), out = new Uint8Array(at.size);
      let to = 0;
      for (const k of keys) { const piece = new Uint8Array(got.get(k) || []); out.set(piece, to); to += piece.length; }
      return new Response(out, { headers: { 'Content-Type': at.type, 'Cache-Control': 'public, max-age=31536000, immutable' } });
    }
    if (url.pathname === '/socket') {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ errors: ['WebSocket Required'] }, 426);
      if (!await this.load()) return json({ errors: ['Session Not Found'] }, 404);
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      pair[1].serializeAttachment({});
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return json({ errors: ['Not Found'] }, 404);
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > BEAT_MAX + 2000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    await this.load();
    if (!this.meta) return;
    const seat = this.seat(ws), meta = this.meta, host = seat.login && seat.login.toLowerCase() === meta.host.toLowerCase();
    const save = () => this.ctx.storage.put('meta', meta);

    if (m.t === 'hello') {
      const login = m.session ? await loginOf(this.env, m.session) : null;
      const writer = login && meta.writers.find((w) => w.login.toLowerCase() === login.toLowerCase());
      const mine = writer ? { login: writer.login, nation: writer.nation, writing: false, hand: false } : {};
      ws.serializeAttachment(mine);
      this.send(ws, { t: 'state', meta: writer ? { ...this.open(), host: meta.host, newSeries: meta.newSeries, front: meta.front || {} } : this.open(), beats: (await this.beats()).map((b) => (writer ? b : { n: b.n, blocks: b.blocks, cast: b.cast || [] })),
        you: writer ? { login: writer.login, nation: writer.nation, host: writer.login.toLowerCase() === meta.host.toLowerCase() } : null, here: writer ? this.here() : null, asked: login && !writer ? login : null });
      // A session from before the list kept ended ones is put back on it when one of its writers comes in.
      if (writer) { this.told(); if (!meta.done) await this.listed(); }
      return;
    }
    if (!seat.login) return;   // a watcher says nothing
    const mayTouch = (beat) => beat && (host || beat.by.toLowerCase() === seat.login.toLowerCase());
    const blocksOk = (b) => Array.isArray(b) && b.length > 0 && b.length <= 200 && JSON.stringify(b).length <= BEAT_MAX && b.every((x) => x && typeof x.type === 'string' && (x.type !== 'picture' || srcOk(x.src)));

    if (m.t === 'writing') { ws.serializeAttachment({ ...seat, writing: !!m.on }); this.told(); }
    else if (m.t === 'hand') { ws.serializeAttachment({ ...seat, hand: !!m.up }); this.told(); }
    else if (m.t === 'cast') {
      // A writer's own cast: kept for them, and shown to the other writers.
      const cast = castOf(m.cast), made = castOf((Array.isArray(m.made) ? m.made : []).map((p) => ({ name: p?.name, bracket: p?.bracket })), 40);
      if (!cast || !made) return;
      meta.casts = { ...(meta.casts || {}), [seat.login.toLowerCase()]: { cast, made } };
      await save();
      this.told();
    }
    else if (m.t === 'ping') { if (typeof m.to === 'string') this.all({ t: 'pinged', by: seat.login }, (s) => s.login?.toLowerCase() === m.to.toLowerCase()); }
    else if (m.t === 'post') {
      if (meta.ended || !blocksOk(m.blocks) || meta.order.length >= BEATS_MAX) return this.send(ws, { t: 'refused', why: meta.ended ? 'Session Ended' : 'Post Failed' });
      // A beat keeps the ones of its writer's cast who speak in it, so its faces stay as they were when it was posted.
      const beat = { n: meta.next++, by: seat.login, nation: seat.nation, at: Date.now(), blocks: m.blocks, cast: castOf(m.cast) || [] };
      meta.order.push(beat.n);
      await this.ctx.storage.put({ [`b:${pad(beat.n)}`]: beat, meta });
      // Posting puts the writer's hand down and ends their writing.
      ws.serializeAttachment({ ...seat, writing: false, hand: false });
      this.all({ t: 'beat', beat }, (s) => !!s.login);
      this.all({ t: 'beat', beat: { n: beat.n, blocks: beat.blocks, cast: beat.cast } }, (s) => !s.login);
      this.send(ws, { t: 'posted', n: beat.n });
      if (typeof m.ping === 'string') this.all({ t: 'pinged', by: seat.login }, (s) => s.login?.toLowerCase() === m.ping.toLowerCase());
      this.told();
    }
    else if (m.t === 'fix') {
      const beat = await this.ctx.storage.get(`b:${pad(m.n)}`);
      if (!mayTouch(beat) || !blocksOk(m.blocks)) return;
      beat.blocks = m.blocks; beat.fixed = Date.now(); if (m.cast) beat.cast = castOf(m.cast) || beat.cast || [];
      await this.ctx.storage.put(`b:${pad(beat.n)}`, beat);
      this.all({ t: 'fixed', beat }, (s) => !!s.login);
      this.all({ t: 'fixed', beat: { n: beat.n, blocks: beat.blocks, cast: beat.cast || [] } }, (s) => !s.login);
    }
    else if (m.t === 'drop') {
      const beat = await this.ctx.storage.get(`b:${pad(m.n)}`);
      if (!mayTouch(beat)) return;
      meta.order = meta.order.filter((n) => n !== beat.n);
      await this.ctx.storage.delete(`b:${pad(beat.n)}`); await save();
      this.all({ t: 'dropped', n: beat.n });
    }
    else if (!host) return;
    else if (m.t === 'move') {
      const at = meta.order.indexOf(m.n), to = Math.max(0, Math.min(meta.order.length - 1, m.to | 0));
      if (at < 0) return;
      meta.order.splice(at, 1); meta.order.splice(to, 0, m.n);
      await save();
      this.all({ t: 'order', order: meta.order });
    }
    else if (m.t === 'writers') {
      const accounts = await accountsOf(this.env).catch(() => ({}));
      if (typeof m.add === 'string' && m.add.length <= 60 && meta.writers.length < 16 && !meta.writers.some((w) => w.login.toLowerCase() === m.add.toLowerCase()))
        meta.writers.push({ login: m.add, nation: Object.keys(accounts).find((n) => String(accounts[n]).toLowerCase() === m.add.toLowerCase()) || null });
      if (typeof m.remove === 'string' && m.remove.toLowerCase() !== meta.host.toLowerCase()) {
        meta.writers = meta.writers.filter((w) => w.login.toLowerCase() !== m.remove.toLowerCase());
        for (const s of this.ctx.getWebSockets()) if (this.seat(s).login?.toLowerCase() === m.remove.toLowerCase()) { s.serializeAttachment({}); this.send(s, { t: 'removed' }); }
      }
      await save();
      await this.listed();
      this.told();
      // Someone added while they watch becomes a writer where they sit.
      for (const s of this.ctx.getWebSockets()) if (!this.seat(s).login) this.send(s, { t: 'writers' });
    }
    else if (m.t === 'title') { if (typeof m.title === 'string' && m.title.trim() && m.title.length <= 200) { meta.title = m.title.trim(); await save(); this.all({ t: 'meta', meta: this.open() }); await this.listed(); } }
    else if (m.t === 'end' || m.t === 'resume') {
      meta.ended = m.t === 'end';
      await save();
      await this.listed();
      this.all({ t: 'meta', meta: this.open() });
    }
    // Made an episode: it is done with and leaves the lists, with what was written in it still kept.
    else if (m.t === 'done') { meta.done = true; meta.ended = true; await save(); await this.listed(false); this.all({ t: 'meta', meta: this.open() }); }
    // Deleted: everything it held goes, its pictures too.
    else if (m.t === 'delete') {
      await this.listed(false);
      this.all({ t: 'gone' });
      await this.ctx.storage.deleteAll();
      this.meta = null;
      for (const s of this.ctx.getWebSockets()) { try { s.close(); } catch { /* closed */ } }
    }
  }
  async webSocketClose(ws) { const was = this.seat(ws); try { ws.close(); } catch { /* closed */ } if (was.login) { await this.load(); this.told(); } }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}
