// What a war room is made of besides its telling: dice rolls and lists of forces. The importer runs a roleplay thread's
// messages through here, and each roll or list leaves as one fenced block the reader sets as its own piece (remark-script.mjs).
//
// A roll is spread over several posts: the writer says what is rolled for and lists the modifiers, the dice bot (Dot) posts the
// throw, and the writer posts the result. They are gathered into:
//
//   ```roll
//   for: Is the personnel infiltration successful?
//   mod: +3 Trained operatives
//   net: +2
//   target: Airfields
//   odds: 10+ = Yes
//   by: Nichirin
//   dice: 18, 11
//   result: Airfields = 20+5
//   note: Overclock
//   ```
//
// and a list of forces into ```forces, its first line the name, then `group:`, `row: label = number (note)` and `item:` lines.

const bare = (s) => s.replace(/\*\*|__|(?<![\w*])\*(?!\s)|(?<!\s)\*(?![\w*])|^#+\s*|`/g, '').replace(/\s+/g, ' ').trim();
const ROLLS = /rolls ((?:\d+(?:, | and |, and )?)+)\.?\*?\s*$/;
const isDot = (m) => m.webhook_id && m.author.username === 'Dot';
const human = (m) => m && !m.webhook_id && !m.author.bot && !m.fence;

const SIGN = '[+\\-−–]';
const MOD = new RegExp(`^(${SIGN}\\s?\\d+)\\s*:?\\s+(.+)$`);
const MOD_AFTER = new RegExp(`^(.{2,60}?)\\s*:?\\s+(${SIGN}\\s?\\d+)$`);
const LONE = new RegExp(`^${SIGN}?\\s?\\d+$`);
const NET = new RegExp(`^(?:net|total)\\b\\s*:?\\s*(${SIGN}?\\s?\\d+)\\s*$`, 'i');
const MODS = new RegExp(`^mods?\\b[^:]*:?\\s*(${SIGN}?\\s?\\d+)?\\s*$`, 'i');
const ODDS = /^(\d+\s*[-–]\s*\d+|\d+\+)\s*:\s*(.+)$/;
const FOR = /^rolling for\b\s*[:\-–]?\s*(.*)$/i;
const TARGET = /^\d+[.)]\s+(.+)$/;
const sign = (s) => s.replace(/\s/g, '').replace(/[−–]/, '-').replace(/^(\d)/, '+$1');

/** What one line of a post says about a roll, or null when it is telling. */
function setupLine(raw) {
  const t = bare(raw);
  if (!t || /^[_\-—–=~\s]+$/.test(raw.trim()) || /^and$/i.test(t) || /^-# /.test(raw.trim())) return { skip: true };
  if (/^multi-?roll\b/i.test(t)) return { skip: true, multi: true };
  let m;
  if ((m = t.match(FOR))) return m[1] ? { for: m[1] } : { skip: true };
  if ((m = t.match(NET))) return { net: sign(m[1]) };
  if (/^(?:net|total)\s*:?$/i.test(t)) return { skip: true };
  if (LONE.test(t)) return { net: sign(t) };
  if ((m = t.match(MODS))) return m[1] ? { net: sign(m[1]) } : { skip: true };
  if ((m = t.match(MOD))) return { mod: `${sign(m[1])} ${m[2]}` };
  if ((m = t.match(MOD_AFTER))) return { mod: `${sign(m[2])} ${m[1]}` };
  if ((m = t.match(ODDS))) return { odds: `${m[1].replace(/\s/g, '')} = ${m[2]}` };
  if (/^\d+\s*[-–]\s*\d+ \w+(?:, \d+\s*[-–]\s*\d+ \w+)+$/.test(t)) return { odds: t.split(', ').map((o) => o.replace(/^(\S+) /, '$1 = ')).join('; ') };
  if ((m = t.match(/^(\d+)\s*:\s*(\D.+)$/))) return { odds: `${m[1]} = ${m[2]}` };
  if ((m = t.match(TARGET))) return { target: m[1] };
  // A question, or a line the writer set as a heading or all in bold, names what is rolled for.
  if (t.length <= 160 && (/\?$/.test(t) || /^#+\s/.test(raw.trim()) || /^(\*\*|__).+(\*\*|__)$/.test(raw.trim()))) return { for: t };
  return null;
}

const VALUE = '\\d+(?:\\s*\\+\\s*\\d+)?(?:\\s*\\(\\+?\\d+\\))?';
const NOTE = '(overclock|overkill)';
const RESULT = new RegExp(`^(?:result\\s*:?\\s*)?(${VALUE}(?:\\s*,\\s*${VALUE})*)\\s*${NOTE}?\\s*[.!]?$`, 'i');
const LABELLED = new RegExp(`^(.{1,48}?)\\s*[=–\\-:]\\s*(${VALUE})\\s*${NOTE}?$`, 'i');
/** The result a writer posts after the throw: its leading lines, as { results, note }, and how many lines they took. */
function resultLines(content) {
  const rows = content.split('\n');
  const results = []; let note = '', used = 0;
  for (let i = 0; i < rows.length; i++) {
    const t = bare(rows[i]);
    if (!t) { if (results.length) { used = i + 1; } continue; }
    if (/^result\s*:?$/i.test(t)) { used = i + 1; continue; }
    let m;
    if ((m = t.match(RESULT))) { m[1].split(',').forEach((v) => results.push(v.replace(/\s/g, ''))); if (m[2]) note = m[2][0].toUpperCase() + m[2].slice(1).toLowerCase(); used = i + 1; continue; }
    if ((m = t.match(LABELLED)) && !/^[+\-−–]/.test(t) && /\p{L}/u.test(m[1])) { results.push(`${m[1]} = ${m[2].replace(/\s/g, '')}`); if (m[3]) note = m[3][0].toUpperCase() + m[3].slice(1).toLowerCase(); used = i + 1; continue; }
    break;
  }
  return results.length ? { results, note, used } : null;
}

/** Gathers every roll in a thread's messages into a block on the dice bot's message. */
export function rolls(messages, nationOf = () => null) {
  // The bot's other posts (an emoji) are not part of anything.
  for (const m of messages) if ((isDot(m) && !ROLLS.test(m.content)) || (human(m) && /^-# [^\n]*$/.test(m.content.trim()) && m.content.length < 80)) { m.content = ''; m.gone = true; }
  const back = (j) => { while (j >= 0 && messages[j].gone) j--; return j; };
  for (let i = 0; i < messages.length; i++) {
    const dot = messages[i];
    if (!isDot(dot)) continue;
    const thrown = dot.content.match(ROLLS);
    if (!thrown || dot.fence) continue;
    // Whose roll it is: the bot names the roller by the nickname worn that day ("Elysian State of Poo"), so the roll is given
    // to the nation of the account that posted last before it. The nickname stands only where that account has no nation.
    let who = i - 1;
    while (who >= 0 && (messages[who].author.bot || messages[who].webhook_id)) who--;
    const by = (who >= 0 && nationOf(messages[who].author.username)) || bare(dot.content.replace(ROLLS, '')).replace(/\[[^\]]*\]/g, '').split(' / ').pop().trim();
    const out = [];
    // What is rolled for: the posts just before the throw, back to the first line of setup.
    const setup = [];
    for (let j = back(i - 1), n = 0; j >= 0 && n < 3 && human(messages[j]) && !messages[j].taken; j = back(j - 1), n++) {
      const rows = messages[j].content.split('\n');
      // Under "Multi-Roll" every line names one thing rolled for.
      let multi = false;
      const read = rows.map((l) => { if (multi && bare(l)) return { target: bare(l).replace(/^\d+[.)]\s+/, '') }; const r = setupLine(l); if (r?.multi) multi = true; return r; });
      // The setup is the tail of the post: from the first line that is setup with nothing but setup after it.
      let from = rows.length;
      while (from > 0 && read[from - 1]) from--;
      const real = read.slice(from).filter((r) => !r.skip);
      if (!real.length || !real.some((r) => r.mod || r.net || r.odds || r.for)) break;
      // A post headed with what is rolled for, then telling, then the modifiers: the heading goes with the roll.
      let head = null;
      if (from > 0 && !real.some((r) => r.for)) {
        const first = setupLine(rows[0]);
        if (first?.for && (/^#+\s/.test(rows[0].trim()) || FOR.test(bare(rows[0])))) { head = first; rows.shift(); from--; }
      }
      setup.unshift(...(head ? [head] : []), ...real);
      messages[j].content = rows.slice(0, from).join('\n').trim();
      if (from > 0) break;   // telling stands above it: the setup began in this post
    }
    for (const r of setup) for (const [k, v] of Object.entries(r)) out.push(`${k}: ${v}`);
    const dice = (t) => `dice: ${t.replace(/,? and /g, ', ').replace(/\s+/g, ' ').trim()}`;
    out.push(`by: ${by}`, dice(thrown[1]));
    // A second throw straight after the first belongs to the same roll.
    let k = i + 1;
    while (messages[k] && (messages[k].gone || (isDot(messages[k]) && ROLLS.test(messages[k].content)))) { if (!messages[k].gone) { out.push(dice(messages[k].content.match(ROLLS)[1])); messages[k].content = ''; messages[k].gone = true; } k++; }
    // The result: the head of the next post.
    while (messages[k] && messages[k].gone) k++;
    const after = messages[k];
    if (human(after)) {
      const got = resultLines(after.content);
      if (got) {
        got.results.forEach((r) => out.push(`result: ${r}`));
        if (got.note) out.push(`note: ${got.note}`);
        after.content = after.content.split('\n').slice(got.used).join('\n').trim();
        after.taken = !after.content;
      }
    }
    dot.fence = '```roll\n' + out.join('\n') + '\n```';
    dot.content = '';
  }
}

const NUMBER = /^(.{2,70}?)\s*[:–\-]\s*~?([\d][\d,. ]*\+?(?:\s?(?:k|m|million|thousand))?)\s*(\(.+\))?$/i;
/** A post that is a list of forces (a name, then lines of things and how many) becomes one block. */
export function forces(messages) {
  for (const m of messages) {
    if (!human(m) || !m.content) continue;
    const rows = m.content.split('\n').map((l) => l.trim()).filter(Boolean);
    if (rows.length < 5 || !/^#{1,3}\s/.test(rows[0]) || rows.some((l) => l.length > 110)) continue;
    const body = rows.slice(1);
    const counted = body.filter((l) => NUMBER.test(bare(l))).length;
    if (counted < 3 || counted / body.length < 0.4) continue;
    const out = [bare(rows[0])];
    body.forEach((l, i) => {
      const t = bare(l), n = t.match(NUMBER);
      if (n) return out.push(`row: ${n[1]} = ${n[2].trim()}${n[3] ? ' ' + n[3] : ''}`);
      const next = body[i + 1] && NUMBER.test(bare(body[i + 1]));
      const before = i > 0 && out.at(-1).startsWith('row:') || out.at(-1).startsWith('item:');
      // A line with no number is a heading for the lines under it, or a name under the line above (a ship of a class).
      out.push(/^#+\s/.test(l) || (next && (!before || t === t.toUpperCase() || /:$/.test(t))) ? `group: ${t.replace(/:$/, '')}` : before ? `item: ${t}` : `group: ${t.replace(/:$/, '')}`);
    });
    m.fence = '```forces\n' + out.join('\n') + '\n```';
    m.content = '';
  }
}
