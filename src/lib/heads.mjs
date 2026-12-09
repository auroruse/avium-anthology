/**
 * What a header in an episode is, and its one standard form (DESIGN.md section 3).
 * Writers head their scenes many ways: "Akenau | 18:56, 14 February 1930", "Emmerich Institute. June 12th, 1930 12.32 PM.",
 * "DIRECTOR GENERAL'S OFFICE", "14 minutes later". Every one is read into a place and a time, and the time is written one way:
 * the clock as 18:56, the date as 14 February 1930.
 *
 *   readHead(text) -> { kind, place, time }
 *   kind: 'scene' (a place, a time, or both), 'sound' (CRACK!), 'said' (a line the writer set large),
 *         'quote' (an epigraph), 'close' (To be continued), 'rule' (a row of dashes)
 */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const month = (word) => MONTHS[MONTHS.findIndex((m) => m.toLowerCase().startsWith(word.toLowerCase().replace('.', '').slice(0, 3)))];
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const YEAR = '((?:18|19)\\d{2})';
const WEEKDAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';
const PART = '(?:(?:early|late|mid)[ -]?)?(?:morning|afternoon|evening|night|dawn|dusk|noon|midnight|sunrise|sunset|twilight)';
const COUNT = '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|some|a few|few|many)';
const UNIT = '(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)';
const NTH = '(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|final)';
const sentence = (s) => { const t = s.trim().replace(/[.…\s]+$/, ''), set = t.split(/\s+/).filter((w) => /\p{L}/u.test(w)).every((w) => /^\P{L}*\p{Lu}/u.test(w)); return set ? t[0].toUpperCase() + t.slice(1).toLowerCase() : t[0].toUpperCase() + t.slice(1); };
const two = (n) => String(n).padStart(2, '0');

// Each way a time is written, most exact first, and what it is read as. A match is taken out of the header; what is left is the place.
const TIMES = [
  // 17/11/1929
  [new RegExp(`\\b(\\d{1,2})/(\\d{1,2})/${YEAR}\\b`, 'i'), (m) => ({ date: `${+m[1]} ${MONTHS[+m[2] - 1]} ${m[3]}` })],
  // 1923 OCT 23
  [new RegExp(`\\b${YEAR} (${MON}) ${DAY}\\b`, 'i'), (m) => ({ date: `${+m[3]} ${month(m[2])} ${m[1]}` })],
  // 9th of September, 1928 · 14 February 1930 · 9 February, 1933 · 6. June 1932
  [new RegExp(`\\b${DAY}\\.?(?: of)? (${MON}),? ${YEAR}\\b`, 'i'), (m) => ({ date: `${+m[1]} ${month(m[2])} ${m[3]}` })],
  // June 5th, 1929 · November 1, 1929 · AUGUST 17TH 1920
  [new RegExp(`\\b(${MON}) ${DAY},? ${YEAR}\\b`, 'i'), (m) => ({ date: `${+m[2]} ${month(m[1])} ${m[3]}` })],
  // Autumn, 1920 · summer of 1920
  [new RegExp(`\\b(spring|summer|autumn|fall|winter)(?: of)?,? ${YEAR}\\b`, 'i'), (m) => ({ date: `${sentence(m[1])} ${m[2]}` })],
  // early April · late March
  [new RegExp(`\\b(early|mid|late)[ -](${MON})(?:,? ${YEAR})?\\b`, 'i'), (m) => ({ date: `${sentence(m[1])} ${month(m[2])}${m[3] ? ' ' + m[3] : ''}` })],
  // December, 1930 · MARCH 1928
  [new RegExp(`\\b(${MON}),? ${YEAR}\\b`, 'i'), (m) => ({ date: `${month(m[1])} ${m[2]}` })],
  // August 17th · 17th of August, with no year
  [new RegExp(`\\b(${MON}) ${DAY}\\b(?!:)`, 'i'), (m) => ({ date: `${+m[2]} ${month(m[1])}` })],
  [new RegExp(`\\b${DAY} of (${MON})\\b`, 'i'), (m) => ({ date: `${+m[1]} ${month(m[2])}` })],
  // 2206 HRS · 0915 hours
  [/\b([01]\d|2[0-3])([0-5]\d) ?(?:hrs|hours)\b\.?/i, (m) => ({ clock: `${m[1]}:${m[2]}` })],
  // 12.32 PM · 7:42 AM · 10 PM
  [/(~\s*)?\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m\b\.?/i, (m) => ({ clock: `${m[1] ? '~' : ''}${two((+m[2] % 12) + (m[4].toLowerCase() === 'p' ? 12 : 0))}:${m[3] || '00'}` })],
  // 18:56 · ~09:10
  [/(~\s*)?\b(\d{1,2}):(\d{2})\b/, (m) => ({ clock: `${m[1] ? '~' : ''}${two(m[2])}:${m[3]}` })],
  // 14 minutes later · several hours later · 3 days before the conference
  [new RegExp(`\\b${COUNT} ${UNIT} (?:later|earlier|ago|before[^,.|]*|after[^,.|]*)`, 'i'), (m) => ({ when: sentence(m[0]) })],
  // the next day · that evening · the same dawn · later that day
  [new RegExp(`\\b(?:later )?(?:the |that )?(?:next|following|same|previous) (?:${PART}|day|week|month|year)\\b`, 'i'), (m) => ({ when: sentence(m[0]) })],
  [new RegExp(`\\b(?:later )?that (?:${PART}|day|week)\\b`, 'i'), (m) => ({ when: sentence(m[0]) })],
  [new RegExp(`\\b(?:the )?${NTH} (?:day|week|month|year)\\b`, 'i'), (m) => ({ when: sentence(m[0]) })],
  [/\bhour (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i, (m) => ({ when2: m[0].toLowerCase() })],
  [/\bday (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i, (m) => ({ when: sentence(m[0]) })],
  [/\bsome time (?:later|earlier|after|before)\b/i, (m) => ({ when: sentence(m[0]) })],
  [/\bpresent day\b/i, () => ({ when: 'Present day' })],
  [/^\W*later\W*$/i, () => ({ when: 'Later' })],
  // Friday · Evening · Late afternoon
  [new RegExp(`\\b${WEEKDAY}\\b`, 'i'), (m) => ({ weekday: sentence(m[0]) })],
  [new RegExp(`\\b${PART}\\b`, 'i'), (m) => ({ part: sentence(m[0]) })],
  // a year standing alone, last of all: "Camp Charlie, Near Moose Pen, 1920"
  [new RegExp(`(?:^|[\\s,])${YEAR}(?=\\W*$)`, 'i'), (m) => ({ date: m[1] })],
];

// The hour a part of the day stands for, the longer names first.
const HOURS = [['midnight', 0], ['early morning', 5], ['late morning', 11], ['morning', 9], ['late afternoon', 17], ['afternoon', 15], ['late evening', 22], ['evening', 19], ['late night', 2], ['night', 23], ['sunrise', 6], ['dawn', 6], ['noon', 12], ['sunset', 19], ['dusk', 20], ['twilight', 20]];
const CLOSE = /^\W*(?:to be continued|continued in\b|the end\b|end\b|fin\b|finis\b|insequenti tempore continuandum|see you\b)|\bwill return\b|^\W*you.re gonna carry that weight/i;
const KEEP = new Set(['SEELE', 'NCH', 'ESU', 'GEN', 'USE', 'USS', 'SS', 'SIS', 'SED', 'HQ', 'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'AET', 'ARL', 'SKJ', 'NL1', 'NL2']);
const MINOR = new Set(['a', 'an', 'and', 'at', 'by', 'de', 'der', 'di', 'du', 'for', 'from', 'in', 'la', 'le', 'near', 'of', 'off', 'on', 'or', 'the', 'to', 'van', 'von', 'with', 'km', 'm']);

/** A place written all in capitals is set in capital case; initials and ship prefixes keep theirs. */
function proper(s) {
  if (/\p{Ll}/u.test(s) || !/\p{Lu}{2}/u.test(s)) return s;
  return s.split(/(\s+|-|\/)/).map((w, i) => {
    if (!/\p{L}/u.test(w)) return w;
    const bare = w.replace(/[^\p{L}\d]/gu, '');
    if (KEEP.has(bare) || /^(?:\p{Lu}\.)+\p{Lu}?\.?,?$/u.test(w)) return w;
    const low = w.toLowerCase();
    if (i && MINOR.has(low.replace(/[^\p{L}]/gu, ''))) return low;
    return low.replace(/\p{L}/u, (c) => c.toUpperCase());
  }).join('');
}

/** The words of a header, with the marks a writer put round them taken off. */
const bare = (t) => t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[\s*_`]+|[\s*_`]+$/g, '').replace(/\*\*|__|~~/g, '').trim();

export function readHead(raw, { last = false, slanted = /^\s*[*_](?![*_])[^]*[*_]\s*$/.test(raw) } = {}) {
  const t = bare(raw);
  if (!/[\p{L}\d?]/u.test(t)) return { kind: 'rule' };
  if (CLOSE.test(t) || /^\[?(?:end|to be continued)/i.test(t)) return { kind: 'close' };
  const words = t.split(/\s+/);
  // An epigraph is a header that is one quotation from end to end; a place can open with a name in quotation marks.
  if (/^["“‘«][^"“”«»]*["”’»]?[.…]*$/.test(t)) return { kind: words.length >= 4 ? 'quote' : 'sound' };

  // Take each time out, in order of exactness, and keep what is left as the place.
  let rest = t; const got = {};
  for (const [re, read] of TIMES) {
    const m = rest.match(re);
    if (!m) continue;
    for (const [k, v] of Object.entries(read(m))) got[k] ??= v;
    rest = rest.slice(0, m.index) + ' \u0000 ' + rest.slice(m.index + m[0].length);
  }
  if (Object.keys(got).length) {
    // What stands between two times is punctuation; a place is what is left at one end.
    const pieces = rest.split('\u0000').map((p) => p.replace(/^[\s,.;:|()\-–—]+|[\s,;:|(\-–—]+$/g, '').replace(/\.$/, '')).filter((p) => /[\p{L}\d]/u.test(p));
    // The hour says the part of the day already.
    const time = [got.when, got.when2, got.clock, got.clock ? '' : got.part, got.weekday, got.date].filter(Boolean).join(', ');
    return { kind: 'scene', place: proper(pieces.join(', ')) || '', time, hour: got.clock ? +got.clock.replace('~', '').slice(0, 2) : got.part ? HOURS.find(([word]) => got.part.toLowerCase().includes(word))?.[1] ?? null : null };
  }

  // No time in it: a sound, a line set large, or a place.
  const letters = words.filter((w) => /\p{L}/u.test(w) && !/\d/.test(w));
  const lower = letters.filter((w) => /^\p{Ll}/u.test(w) && !MINOR.has(w.toLowerCase().replace(/[^\p{L}]/gu, '')));
  if (/[!]$/.test(t) && words.length <= 4 && !/,/.test(t)) return { kind: 'sound' };
  if (/^\p{Lu}[\p{Lu}\-]*[.!…]+$/u.test(t) && words.length === 1) return { kind: 'sound' };
  if (/^\?+$/.test(t)) return last ? { kind: 'close' } : { kind: 'scene', place: t, time: '' };
  if (/[?…]$|\.\.\.$/.test(t) || lower.length || /^\W*\.\.\./.test(t) || slanted || /["“”]/.test(t)) return { kind: 'said' };
  if (/[!]$/.test(t)) return { kind: 'said' };
  // A card after the last scene, with nothing under it, is the ending: "SEE YOU SPACE COWBOY".
  if (last) return { kind: 'close' };
  return { kind: 'scene', place: proper(t.replace(/[.:]$/, '')), time: '' };
}

/**
 * A short paragraph set all in bold is often a header the writer did not mark as one: "**7:45 PM**", "**Kitta's House, Evening**",
 * "**CRACK!**". It is read as a header only when it is a time (with a place that reads as a place), a sound, or an ending.
 */
export function readLoose(raw) {
  if (raw.length > 120) return null;
  const head = readHead(raw, { slanted: false });
  if (head.kind === 'sound' || head.kind === 'close') return head;
  if (head.kind !== 'scene' || !head.time) return null;
  const words = head.place.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const plain = words.filter((w) => /^\p{Ll}/u.test(w) && !MINOR.has(w.toLowerCase().replace(/[^\p{L}]/gu, '')));
  return plain.length || /[?!…]$/.test(head.place) ? null : head;
}

/** A small line that is a sound: "Thud. Thud. Thud.", "Pfft!", "creaaaaak..." */
export function isSound(raw) {
  const t = bare(raw), words = t.split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 8 || !/\p{L}/u.test(t)) return false;
  const stems = new Set(words.map((w) => w.toLowerCase().replace(/[^\p{L}]/gu, '')));
  return (stems.size === 1 && (words.length > 1 || /[!…]$|\.\.\.$/.test(t))) || (words.length <= 2 && /(\p{L})\1\1/u.test(t));
}

/**
 * Where a link's words stand in a heading's place: the words as a whole part of it ("Shinkeisei" in "Shinkeisei Central
 * Hospital, Shinkeisei" is the last part, not the start of the first), else where they first stand; -1 where they are not in it.
 */
export function spot(place, words) {
  if (!words) return -1;
  const low = place.toLowerCase(), w = words.toLowerCase();
  let at = low.indexOf(w), first = at;
  while (at >= 0) {
    const before = low.slice(0, at), after = low.slice(at + w.length);
    if ((!before || /,\s*$/.test(before)) && (!after || /^\s*,/.test(after))) return at;
    at = low.indexOf(w, at + 1);
  }
  return first;
}
