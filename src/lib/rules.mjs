/**
 * Who may do what in the editor (DESIGN.md section 5). The editor asks these to show only what a person can do, and the
 * server (server/worker.js) asks the same ones before it commits anything, so the two never disagree.
 *
 *   scopeOf(login, accounts, overseers) -> { role: 'overseer' | 'writer' | 'reader', nations: [nation ids] }
 *   mayEdit(scope, episode, series)     -> may this person change (or delete) this episode
 *   mayAdd(scope, series)               -> may this person add an episode to this series
 *   maySet(scope, series, field)        -> may this person change this field of a series record
 *
 * The rules (Kirin, 7 December 2026):
 * - the overseer may do anything;
 * - a writer may add a story or a series, and change their own stories. A story belongs to whoever owns its arc (the series'
 *   `owner`); in a shelf with no owner (one-offs by several writers) it belongs to its first-named author;
 * - a writer may add and change their own nation's meetings: a meeting whose only authors are their nations;
 * - a meeting of several nations and the War Room are the overseer's;
 * - of a series' record a writer may change its still (`cover`), and nothing else: its book's cover, cloth and spine,
 *   where it stands in the Compendium and its name are the overseer's;
 * - a writer's byline names their own nation, with whoever else wrote.
 */
const low = (s) => String(s || '').toLowerCase();

/** What a person is here. `accounts` is nation id -> GitHub account (src/data/accounts.json). */
export function scopeOf(login, accounts = {}, overseers = []) {
  if (!login) return { role: 'reader', nations: [] };
  if (overseers.some((o) => low(o) === low(login))) return { role: 'overseer', nations: Object.keys(accounts).filter((n) => low(accounts[n]) === low(login)) };
  const nations = Object.keys(accounts).filter((n) => low(accounts[n]) === low(login));
  return { role: nations.length ? 'writer' : 'reader', nations };
}
const holds = (scope, nation) => !!nation && scope.nations.includes(nation);
/** A meeting is a nation's own when nobody else wrote in it. */
const own = (scope, authors = []) => authors.length > 0 && authors.every((a) => holds(scope, a));

export function mayEdit(scope, episode, series) {
  if (scope.role === 'overseer') return true;
  if (scope.role !== 'writer' || !series) return false;
  if (series.kind === 'war') return false;
  if (series.kind === 'meeting') return own(scope, episode.authors);
  return series.owner ? holds(scope, series.owner) : holds(scope, (episode.authors || [])[0]);
}
export function mayAdd(scope, series) {
  if (scope.role === 'overseer') return true;
  if (scope.role !== 'writer') return false;
  if (!series) return true;                       // a new series, which will be theirs
  if (series.kind === 'war') return false;
  if (series.kind === 'meeting') return true;     // their own nation's meeting; mayEdit holds the byline to that
  return series.owner ? holds(scope, series.owner) : true;
}
export function maySet(scope, series, field) {
  if (scope.role === 'overseer') return true;
  return scope.role === 'writer' && field === 'cover' && !!series?.owner && holds(scope, series.owner);
}
/** Why a save is refused, or null. `was` is the episode as it stands (null for a new one), `now` as it would be saved. */
export function refusal(scope, was, now, seriesWas, seriesNow) {
  if (scope.role === 'reader') return 'Sign in as a writer to save';
  if (was && !mayEdit(scope, was, seriesWas)) return 'That episode is not yours to change';
  if (!mayAdd(scope, seriesNow)) return 'That series is not yours to add to';
  // A writer's story names the writer: nobody files a story under another nation alone.
  if (scope.role === 'writer' && seriesNow?.kind !== 'meeting' && !(now.authors || []).some((a) => holds(scope, a))) return 'The byline must name your own nation';
  if (!mayEdit(scope, now, seriesNow || { kind: 'side', owner: scope.nations[0] })) return seriesNow?.kind === 'meeting' ? 'A meeting of several nations is the overseer’s' : 'The byline must be your own nation';
  return null;
}

/** An address for a name: "The Engawa" -> "the-engawa". */
export const slug = (s) => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/** An episode's address inside its series: s3e03 where it is numbered, its title otherwise. */
export const episodeSlug = (front) => (front.episode != null && front.season != null ? `s${front.season}e${String(front.episode).padStart(2, '0')}` : slug(front.title || ''));
