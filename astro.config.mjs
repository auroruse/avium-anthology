import { defineConfig } from 'astro/config';
import fs from 'node:fs';
import remarkScript from './src/lib/remark-script.mjs';
import { faces, posted } from './src/lib/faces.mjs';
import devEditor from './scripts/dev-editor.mjs';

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
});
