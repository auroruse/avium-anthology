import { defineConfig } from 'astro/config';
import fs from 'node:fs';
import net from 'node:net';
import remarkScript from './src/lib/remark-script.mjs';
import { faces, posted } from './src/lib/faces.mjs';
import devEditor from './scripts/dev-editor.mjs';
import { accountsModule } from './scripts/accounts.mjs';
import { placesModule } from './scripts/places.mjs';

// A build rewrites what a running dev server works from (.astro and node_modules/.vite) and leaves it broken until it is
// restarted: on 8 December 2026 the shelf on localhost lost three.js that way. So a build refuses to start while the dev
// server is up; a page is checked on the dev server itself.
const up = (port) => new Promise((done) => { const s = net.connect({ port, host: 'localhost' }); s.setTimeout(500); s.once('connect', () => { s.destroy(); done(true); }).once('error', () => done(false)).once('timeout', () => { s.destroy(); done(false); }); });
if (process.argv.includes('build') && !process.env.CI && ((await up(4331)) || (await up(4330)))) throw new Error('The dev server is running, and a build would break it. Stop it first, or check the page on the dev server.');

// What the reader is handed (src/lib/remark-script.mjs): each picture's size and colour, and who is at each meeting.
const data = (name) => JSON.parse(fs.readFileSync(new URL(`./src/data/${name}.json`, import.meta.url), 'utf8'));
// The pictures' record is read again when it changes: the editor adds to it while the dev server runs.
let sizes = null, sizesAt = 0;
const media = () => { const at = fs.statSync(new URL('./src/data/media.json', import.meta.url)).mtimeMs; if (at !== sizesAt) { sizesAt = at; sizes = data('media'); } return sizes; };

export default defineConfig({
  // Where the site is served from. The deploy sets both (.github/workflows/deploy.yml); at home it is the root.
  site: process.env.SITE_URL || 'http://localhost:4331',
  base: process.env.BASE_PATH || '/',
  // A code block in an episode is a telegram or a letter, never code, so nothing highlights it.
  markdown: { remarkPlugins: [[remarkScript, { media, faces, posted, attendees: data('attendees'), kinds: data('kinds'), base: process.env.BASE_PATH || '/' }]], syntaxHighlight: false },
  // On the dev server the editor saves straight to the files (scripts/dev-editor.mjs).
  integrations: [devEditor()],
  devToolbar: { enabled: false },
  // Who writes for which nation, from the Talopedia's list (scripts/accounts.mjs): `import accounts from 'virtual:accounts'`.
  vite: { plugins: [accountsModule(), placesModule()] },
  // Addresses that moved, so old links still land: Akane Shikinami-Hoffmann became Akane Shikigami-Hoffmann (Kirin, 9 December 2026).
  redirects: Object.fromEntries([['', ''], ...fs.readdirSync(new URL('./src/content/episodes/akane-shikigami-hoffmann/', import.meta.url)).filter((f) => f.endsWith('.md')).map((f) => [`/${f.slice(0, -3)}`, `/${f.slice(0, -3)}/`])]
    .map(([from, to]) => [`/akane-shikinami-hoffmann${from}`, `${(process.env.BASE_PATH || '').replace(/\/$/, '')}/akane-shikigami-hoffmann${to || '/'}`])),
});
