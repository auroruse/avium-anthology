/**
 * The writers list for a build or a check, read from the Talopedia's main (src/lib/accounts.mjs). With no network it
 * falls back, with a warning, to the Talopedia's checkout beside this one; with neither it stops.
 */
import fs from 'node:fs';
import { ACCOUNTS_URL, accountsFrom } from '../src/lib/accounts.mjs';

const SIBLING = new URL('../../the-talopedia/src/lib/accounts.json', import.meta.url);

export async function readAccounts() {
  try {
    const r = await fetch(ACCOUNTS_URL, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return accountsFrom(await r.text());
  } catch (e) {
    if (!fs.existsSync(SIBLING)) throw new Error(`Could not read the writers list from the Talopedia (${ACCOUNTS_URL}): ${e.message}`);
    console.warn(`[accounts] the Talopedia's main could not be read (${e.message}); using the local checkout's list`);
    return accountsFrom(fs.readFileSync(SIBLING, 'utf8'));
  }
}

/** The list as a Vite module, `import accounts from 'virtual:accounts'`, read once when the server or build starts. */
export function accountsModule() {
  const id = 'virtual:accounts', resolved = '\0' + id;
  let list = null;
  return {
    name: 'anthology-accounts',
    async buildStart() { list = await readAccounts(); },
    resolveId: (s) => (s === id ? resolved : null),
    async load(s) { if (s !== resolved) return null; list ||= await readAccounts(); return `export default ${JSON.stringify(list)};`; },
  };
}
