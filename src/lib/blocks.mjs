/**
 * The pieces of an episode that are not prose or speech, each set as its own thing (DESIGN.md section 3):
 * - a dice roll (a ```roll block the importer gathers from a war room's posts: scripts/rp-blocks.mjs);
 * - a list of forces (a ```forces block, the same way);
 * - who is at a meeting and where it is held: the "Attendees" or "Venue" a writer typed above a scene and the lines under it,
 *   found here in the text and set as one sheet: the venue, then each person as occupation, name and nation. The people come
 *   from src/data/attendees.json where the meeting is listed there, and from the typed lines otherwise.
 */
// Who is at each meeting, checked by hand, is src/data/attendees.json, by episode file name: a row is [occupation, name, nation]
// (the nation may be several), and a line of text alone is a heading over the rows under it. Whoever runs this hands it in
// (astro.config.mjs for the site, the editor for itself), so nothing here reads a file and the same code runs in a browser.
import { faceStyle } from './hands.mjs';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fields = (value) => value.split('\n').map((l) => l.match(/^(\w+): ?(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]);
// A heading typed in capitals is set as a sentence; one typed in mixed case is left as it is.
const calm = (s) => (/\p{Ll}/u.test(s) ? s : s.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/\b(Of|The|And|In|On|To|For|A|An|At|By|Is)\b/g, (w, _, i) => (i ? w.toLowerCase() : w)));

function roll(value) {
  const f = fields(value), all = (k) => f.filter(([key]) => key === k).map(([, v]) => v);
  const steps = f.filter(([k]) => k === 'mod' || k === 'net').map(([k, v]) => {
    if (k === 'net') return `<li class="net"><b>${esc(v)}</b><span>Net</span></li>`;
    const [, n, label] = v.match(/^(\S+) (.*)$/) || [0, '', v];
    return `<li><b>${esc(n)}</b><span>${esc(label)}</span></li>`;
  });
  const odds = all('odds').flatMap((o) => o.split('; ')).map((o) => { const [a, ...b] = o.split(' = '); return `<li><b>${esc(a)}</b><span>${esc(b.join(' = '))}</span></li>`; });
  const dice = all('dice').flatMap((d) => d.split(',').map((n) => n.trim())).filter(Boolean);
  const targets = all('target');
  const results = all('result').map((r) => { const at = r.lastIndexOf(' = '); return at < 0 ? { value: r } : { label: r.slice(0, at), value: r.slice(at + 3) }; });
  const rows = [];
  for (let i = 0; i < Math.max(dice.length, results.length, targets.length); i++) {
    const label = results[i]?.label || targets[i] || '', die = dice[i], got = results[i]?.value;
    rows.push(`<li><span class="what">${esc(calm(label))}</span><b class="die${die === '20' ? ' top' : die === '1' ? ' low' : ''}">${die ? esc(die) : ''}</b><b class="got${got ? '' : ' none'}">${got ? esc(got) : ''}</b></li>`);
  }
  const note = all('note')[0];
  return `<div class="roll"><div class="roll-head"><p class="roll-for">${all('for').map((q) => `<span>${esc(calm(q))}</span>`).join('') || '<span>Roll</span>'}</p><p class="roll-by">${esc(all('by')[0] || '')}</p></div>`
    + `<div class="roll-body"><div class="roll-in">${steps.length ? `<ul class="roll-mods">${steps.join('')}</ul>` : ''}${odds.length ? `<ul class="roll-mods odds">${odds.join('')}</ul>` : ''}</div>`
    + `<ul class="roll-out"><li class="heads"><span></span><span>Die</span><span>Result</span></li>${rows.join('')}${note ? `<li class="note"><span>${esc(note)}</span></li>` : ''}</ul></div></div>`;
}

function forces(value) {
  const [name, ...rest] = value.split('\n');
  const rows = fields(rest.join('\n')).map(([k, v]) => {
    if (k === 'group') return `<li class="grp">${esc(calm(v))}</li>`;
    if (k === 'item') return `<li class="item">${esc(v)}</li>`;
    const at = v.lastIndexOf(' = '), [, n, note] = v.slice(at + 3).match(/^(\S[^(]*?)\s*(\(.*\))?$/) || [0, v.slice(at + 3), ''];
    return `<li><span>${esc(v.slice(0, at))}${note ? `<i>${esc(note.slice(1, -1))}</i>` : ''}</span><b>${esc(n)}</b></li>`;
  });
  return `<div class="forces${rows.some((r) => r.includes('class="item"')) ? ' deep' : ''}"><p class="forces-name">${esc(calm(name))}</p><ul>${rows.join('')}</ul></div>`;
}

/** A fenced block the importer made, as the HTML it is set in; null for any other code block. */
export const block = (lang, value, meta) => (lang === 'roll' ? roll(value) : lang === 'forces' ? forces(value) : lang === 'attendees' ? sheet(curled(readSheet(value))) : KINDS.includes(lang) ? paper(lang, value, meta) : null);

// Words that are not narration or speech but a thing in the story, written or sent: a ```wire (telegram, cable, signal),
// ```hand (a letter, a note, a diary or log entry), ```document (a report, an order, a ruling, an article),
// ```label (a sign, a file tab, a crate marking, a letterhead) or ```radio (a broadcast, radio traffic). Each kind has one look.
export const KINDS = ['wire', 'hand', 'document', 'label', 'radio'];
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<em>$1</em>');
function paper(kind, value, font) {
  const parts = value.trim().split(/\n[ \t]*\n/).map((part) => part.trim()).filter(Boolean);
  const body = parts.map((part) => {
    if (/^(\*{3,}|-{3,}|_{3,})$/.test(part)) return '<hr>';
    const lines = part.split('\n').map((l) => l.trim());
    // A line signed off with a dash ("– M.") is the hand that wrote it.
    const by = /^[-–—]\s*\S/.test(lines.at(-1)) && lines.at(-1).length <= 40;
    return (by && lines.length > 1 ? `<p>${lines.slice(0, -1).map(inline).join('<br>')}</p>` : '') + (by ? `<p class="by">${inline(lines.at(-1))}</p>` : `<p>${lines.map(inline).join('<br>')}</p>`);
  }).join('');
  const style = faceStyle(font?.trim());
  return `<div class="paper ${kind}"${style ? ` style="${style}"` : ''}>${body}</div>`;
}

const text = (node) => (node.value ?? (node.children || []).map(text).join(''));
const LABEL = /^(attendees|attendance|in attendance|participants|delegations|delegates|present|venue|location)(?: of the meeting)?\s*:?$/i;
const PLACE = /^(venue|location)/i;
/** The rows of a paragraph (it is split at its line breaks), each as its pieces: { bold, text }. */
function rowsOf(p) {
  const rows = [[]];
  const walk = (n, bold) => {
    if (n.type === 'break') return rows.push([]);
    if (n.type === 'text') return n.value && rows.at(-1).push({ bold, text: n.value });
    (n.children || []).forEach((c) => walk(c, bold || n.type === 'strong'));
  };
  p.children.forEach((c) => walk(c, false));
  return rows.map((r) => r.filter((x) => x.text.trim())).filter((r) => r.length);
}
const said = (r) => r.map((x) => x.text).join('').replace(/\*+/g, '').replace(/\s+/g, ' ').trim();
/** One line under "Attendees": an office and a name, a delegation and its people, or a name alone. */
function person(row) {
  const whole = said(row);
  const tagged = (s) => { const m = s.match(/^(.*?)\s*[([]([^()[\]]{1,24})[)\]]\s*$/); return m && m[1] ? [m[1].trim(), m[2].trim()] : [s.trim(), '']; };
  if (row.length > 1 && row.some((x) => x.bold) && row.some((x) => !x.bold)) {
    // The office comes first and the name after it, whichever of the two the writer set in bold.
    const first = row[0].bold, cut = row.findIndex((x) => x.bold !== first);
    const [name, tag] = tagged(said(row.slice(cut)));
    return { role: said(row.slice(0, cut)).replace(/:$/, ''), name, tag };
  }
  let m;
  if ((m = whole.match(/^(.+?)\s*\((.+)\)$/)) && !/^\p{Lu}{2,4}$/u.test(m[2])) return { role: m[1], name: m[2] };
  if ((m = whole.match(/^(.{2,40}?):\s+(.+)$/))) return { role: m[1], name: m[2] };
  if ((m = whole.match(/^(.+?)\s*\[(.+)\]$/))) return { role: m[2], name: m[1] };
  const [name, tag] = tagged(whole);
  return { role: '', name, tag };
}
const listed = (p) => p.type === 'paragraph' && rowsOf(p).every((r) => { const t = said(r); return t.length <= 96 && !/[.!?…"”]$/.test(t.replace(/\.\)$/, ')')); });

/**
 * Finds each "Attendees" or "Venue" a writer typed, with the lines under it, and puts one sheet in their place.
 * Runs after the paragraphs' single line breaks have been made into breaks.
 */
const line = (role, name, nations) => `<li><span class="role">${esc(role || '')}</span><span class="who">${esc(name || '')}</span><span class="nats">${[].concat(nations || []).filter(Boolean).map((n) => `<i class="nat">${esc(n)}</i>`).join('')}</span></li>`;
// A list in which nobody's occupation is given has no column for it.
const people = (rows) => `<ul${rows.some((r) => typeof r !== 'string' && r[0]) ? '' : ' class="bare"'}>${rows.map((r) => (typeof r === 'string' ? `<li class="grp">${esc(r)}</li>` : line(...r))).join('')}</ul>`;

/** A sheet as it is set: the venue first, then one roll of occupation, name and nation. */
export const sheet = ({ venue = [], rows = [] }) => `<div class="sheet">${venue.length ? `<div class="sheet-part"><p class="sheet-label">Venue</p><p class="sheet-place">${esc(venue.join(', '))}</p></div>` : ''}${rows.length ? `<div class="sheet-part"><p class="sheet-label">Attendees</p>${people(rows)}</div>` : ''}</div>`;
/**
 * A sheet as the editor writes it, an ```attendees block: "venue: the place", then a line for each person as
 * "occupation | name | nation, nation" (any of the three may be empty), and "= Observers" for a heading over the rows under it.
 */
export function readSheet(value) {
  const venue = [], rows = [];
  for (const l of value.split('\n').map((x) => x.trim()).filter(Boolean)) {
    const v = l.match(/^venue:\s*(.*)$/i);
    if (v) { if (v[1]) venue.push(v[1]); continue; }
    if (l.startsWith('=')) { rows.push(l.slice(1).trim()); continue; }
    const [role = '', name = '', nats = ''] = l.split('|').map((x) => x.trim());
    rows.push([role, name, nats.split(',').map((x) => x.trim()).filter(Boolean)]);
  }
  return { venue, rows };
}
// A sheet from a block has its words as they were typed: its quotation marks are set as the page sets every other.
const curl = (s) => String(s).replace(/(^|[\s(\[{\u2014\u2013-])"/g, '$1\u201c').replace(/"/g, '\u201d').replace(/(^|[\s(\[{\u2014\u2013-])'/g, '$1\u2018').replace(/'/g, '\u2019');
const curled = ({ venue, rows }) => ({ venue: venue.map(curl), rows: rows.map((r) => (typeof r === 'string' ? curl(r) : [curl(r[0]), curl(r[1]), r[2].map(curl)])) });
export const writeSheet = ({ venue = [], rows = [] }) => [...venue.map((v) => `venue: ${v}`), ...rows.map((r) => (typeof r === 'string' ? `= ${r}` : [r[0] || '', r[1] || '', [].concat(r[2] || []).filter(Boolean).join(', ')].join(' | ')))].join('\n');

export function sheets(tree, slug, attendees = {}) {
  const known = attendees[slug];
  let set = false;
  const kids = tree.children;
  // A list with no label over it, at the head of an episode: three or more lines, each an office and then a name in bold.
  const top = kids.findIndex((n) => n.type !== 'heading' && n.type !== 'thematicBreak');
  if (top >= 0 && kids[top].type === 'paragraph') {
    const rows = rowsOf(kids[top]);
    if (rows.length >= 3 && rows.every((r) => r.length > 1 && !r[0].bold && r.at(-1).bold && said(r).length <= 96)) {
      const made = { venue: [], rows: known || rows.map((r) => { const who = person(r); return [who.role, who.name, who.tag]; }) };
      kids.splice(top, 1, { type: 'html', value: sheet(made), data: { sheet: made } });
      set = true;
    }
  }
  for (let i = 0; i < kids.length; i++) {
    const parts = [];
    let j = i;
    for (;;) {
      const n = kids[j];
      if (!n || (n.type !== 'paragraph' && n.type !== 'heading')) break;
      const rows = rowsOf(n);
      if (!rows.length || !LABEL.test(said(rows[0]))) break;
      const label = said(rows[0]).replace(/:$/, '').replace(/ of the meeting$/i, '').trim(), place = PLACE.test(label);
      let lines = rows.slice(1).map((r) => (/:$/.test(said(r)) && said(r).length <= 40 ? { group: said(r).slice(0, -1) } : { row: r }));
      j++;
      // A second label typed straight under the first one's lines ("Venue: ... Delegates: ...") opens its own part.
      const next = lines.findIndex((l) => l.group && LABEL.test(l.group));
      let more = null;
      if (next > 0) { more = { label: lines[next].group, place: PLACE.test(lines[next].group), lines: lines.slice(next + 1) }; lines = lines.slice(0, next); }
      // The lines may stand in the paragraphs after the label: a delegation's name alone, then its people.
      while (kids[j] && listed(kids[j]) && !LABEL.test(said(rowsOf(kids[j])[0] || [])) && (!place || !lines.length)) {
        const rs = rowsOf(kids[j]);
        if (!rs.length) break;
        if (rs.length === 1 && rs[0].every((x) => x.bold) && !place) lines.push({ group: said(rs[0]).replace(/:$/, '') });
        else rs.forEach((r) => lines.push(/:$/.test(said(r)) && said(r).length <= 40 ? { group: said(r).slice(0, -1) } : { row: r }));
        j++;
      }
      if (!lines.some((l) => l.row)) { j = i; parts.length = 0; break; }
      parts.push({ place, lines });
      if (more && more.lines.some((l) => l.row)) parts.push(more);
    }
    if (!parts.length) continue;
    // Every list is set the same way: the venue first, then one roll of occupation, name and nation.
    const place = parts.filter((p) => p.place).flatMap((p) => p.lines.filter((l) => l.row).map((l) => said(l.row))).filter((t) => !/^https?:/.test(t));
    const typed = parts.filter((p) => !p.place).flatMap((p) => p.lines).map((l) => { if (l.group) return l.group; const who = person(l.row); return [who.role, who.name, who.tag]; });
    const rows = known && !set ? known : known ? [] : typed;
    set = true;
    const made = { venue: place, rows };
    kids.splice(i, j - i, { type: 'html', value: sheet(made), data: { sheet: made } });
  }
}
