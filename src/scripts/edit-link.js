// At the foot of an episode, Edit: shown to whoever may change it (src/lib/rules.mjs), and to nobody else.
import accounts from '../data/accounts.json';
import { session, standing } from './account.js';
import { scopeOf, mayEdit } from '../lib/rules.mjs';
import { SERVER } from '../lib/server.mjs';

document.addEventListener('astro:page-load', () => {
  const a = document.getElementById('edit-link');
  if (!a) return;
  const s = session(), dev = import.meta.env.DEV && !SERVER;
  // On this machine the editor saves as the overseer. On the site it is open only once its server is there.
  const scope = dev ? { role: 'overseer', nations: [] } : s && SERVER ? scopeOf(s.login, accounts, standing(s.login).overseer ? [s.login] : []) : { role: 'reader', nations: [] };
  a.hidden = !mayEdit(scope, { authors: JSON.parse(a.dataset.authors) }, JSON.parse(a.dataset.series));
});
