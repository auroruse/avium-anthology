/**
 * Who writes for which nation: the Talopedia keeps the one list (its src/lib/accounts.json, nation id -> GitHub account),
 * and the Anthology reads it rather than keeping a copy (Kirin, 18 December 2026: "keep the editors in the Talopedia, and
 * nations in the Atlas"). The server reads it from main as it runs (server/worker.js); the site reads it as it is built
 * (scripts/accounts.mjs), so a writer added or taken out there shows in the site's own Edit links at its next build.
 */
export const ACCOUNTS_URL = 'https://raw.githubusercontent.com/auroruse/the-talopedia/main/src/lib/accounts.json';

/** The list as read, checked: an object of nation id -> account, never empty. Anything else throws. */
export function accountsFrom(text) {
  const list = JSON.parse(text);
  if (!list || typeof list !== 'object' || Array.isArray(list)) throw new Error('The writers list is not a list');
  const entries = Object.entries(list);
  if (!entries.length) throw new Error('The writers list is empty');
  for (const [nation, login] of entries) if (!/^[a-z][a-z0-9-]*$/.test(nation) || typeof login !== 'string' || !login) throw new Error(`The writers list has a bad entry: ${nation}`);
  return list;
}
