// Where the Anthology's own server is (server/worker.js): it signs nobody in (the registry does that) but takes the editor's
// saves and holds the live sessions. Until it is deployed AT is empty: the published editor stays shut, and the dev server
// saves to the files itself (scripts/dev-editor.mjs). Once it is deployed, its address goes here.
const AT = 'https://avium-anthology.avium.workers.dev';
const env = import.meta.env || {};
/** Where saves go. Empty on the dev server unless PUBLIC_ANTHOLOGY_SERVER says otherwise. */
export const SERVER = env.PUBLIC_ANTHOLOGY_SERVER ?? (env.DEV ? '' : AT);
/** Where the live sessions are. On this machine PUBLIC_ANTHOLOGY_LIVE (.env.development.local) can name a server run here. */
export const LIVE = env.PUBLIC_ANTHOLOGY_LIVE || SERVER || AT;
