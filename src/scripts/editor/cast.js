// Who a line is given to, from what is typed at its head (DESIGN.md section 5). It works the way Tupperbox does: an episode
// has a cast, each of the cast has a bracket, and "makinami: " at the head of a line gives it to whoever has that bracket.
// One of the cast is { name, bracket, face, is }: the name their lines stand under, the bracket, the picture beside the name,
// and the character they are where the name is not that character's own. One character may be in the cast more than once,
// under another name or another face, each with a bracket of its own: that is how a name or a face changes in mid-story.
// Nothing here touches the page: desk.js hands it the cast and where the writer is, view.js asks it what a typed name means.

/** A name as it is compared: no case, no accents. */
export const fold = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/**
 * A cast, ready to be asked: an episode's, or the site's characters ([{ name, bracket, also, lines, series, face }], where
 * `also` is the other names a character's lines have stood under). labels: the names that are a role and not a person.
 */
export function index(cast, labels = []) {
  const bracket = new Map(), name = new Map(), alias = new Map(), word = new Map(), label = new Map();
  for (const p of cast) {
    bracket.set(fold(p.bracket), p);
    if (!name.has(fold(p.name))) name.set(fold(p.name), p);
    for (const a of p.also || []) alias.set(fold(a), { p, shown: a });
  }
  // A word of a name that only one name carries finds them too ("Suiren").
  for (const p of name.values()) for (const w of p.name.split(/[\s-]+/).map(fold).filter((w) => w.length > 2)) word.set(w, word.has(w) && word.get(w) !== p ? null : p);
  for (const l of labels) label.set(fold(l), l);
  return { cast, bracket, name, alias, word, label };
}

/** A cast, most likely first: who has just spoken here, then who speaks most in this series, then who speaks most. */
export function ranked(ix, { recent = [], series = '' } = {}) {
  const at = (p) => { const i = recent.findIndex((r) => r.name === p.name && (!r.tag || fold(r.tag) === fold(p.bracket))); return i < 0 ? 1e6 : i; };
  return [...ix.cast].sort((a, b) => at(a) - at(b) || (b.series?.[series] || 0) - (a.series?.[series] || 0) || (b.lines || 0) - (a.lines || 0) || ix.cast.indexOf(a) - ix.cast.indexOf(b));
}

const one = (p) => ({ name: p.name, tag: p.bracket, who: p });
/** Who this is, said exactly: a bracket, a whole name, a name they also go by, a role, or a word only they carry. */
export function exact(ix, typed, { said = [] } = {}) {
  const q = fold(typed);
  if (!q) return null;
  if (ix.bracket.has(q)) return one(ix.bracket.get(q));
  if (ix.name.has(q)) return one(ix.name.get(q));
  if (ix.alias.has(q)) return { name: ix.alias.get(q).shown, who: ix.alias.get(q).p };
  const here = said.find((n) => fold(n) === q);
  if (here) return { name: here };
  if (ix.label.has(q)) return { name: ix.label.get(q) };
  if (ix.word.get(q)) return one(ix.word.get(q));
  return null;
}

/** Those of a cast a few typed letters could mean, best first: brackets that begin with them, then names. */
export function offer(ix, typed, ctx = {}) {
  const q = fold(typed), all = ranked(ix, ctx);
  if (!q) return all;
  const first = all.filter((p) => fold(p.bracket).startsWith(q));
  const next = all.filter((p) => !first.includes(p) && [p.name, ...(p.also || [])].some((n) => fold(n).split(/[\s-]+/).some((w) => w.startsWith(q)) || fold(n).startsWith(q)));
  return [...first, ...next];
}

/**
 * What is typed before a line's colon, as who says it: { name, tag?, who? } or null where it is no name at all.
 *   name  the name the line is under        tag  the bracket of the one of the cast who says it        who  that one
 * ctx: { recent: who has spoken above, latest first, [{ name, tag }]; said: every name in the text; series; namelike(name) }
 */
export function resolve(ix, typed, ctx = {}) {
  const tag = typed.trim(), hit = exact(ix, tag, ctx);
  if (hit) return hit;
  const q = fold(tag), who = q.length < 3 ? null : ranked(ix, ctx).find((p) => fold(p.bracket).startsWith(q));
  if (who) return one(who);
  return ctx.namelike?.(tag) ? { name: tag } : null;
}

/** The one of a cast a line under this name and bracket is said by. */
export function entry(ix, name, tag = '') {
  const mine = ix.cast.filter((p) => p.name === name);
  return (tag && mine.find((p) => fold(p.bracket) === fold(tag))) || mine[0] || null;
}
/** What to type to give a line to this name again: the bracket of the one of the cast who says it, or the name where it is nobody's. */
export const tag = (ix, name, bracket = '') => entry(ix, name, bracket)?.bracket || name;
