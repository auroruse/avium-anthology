import { defineConfig } from 'astro/config';
import remarkScript from './src/lib/remark-script.mjs';

export default defineConfig({
  // Where the site is served from. The deploy sets both (.github/workflows/deploy.yml); at home it is the root.
  site: process.env.SITE_URL || 'http://localhost:4331',
  base: process.env.BASE_PATH || '/',
  // A code block in an episode is a telegram or a letter, never code, so nothing highlights it.
  markdown: { remarkPlugins: [remarkScript], syntaxHighlight: false },
  devToolbar: { enabled: false },
});
