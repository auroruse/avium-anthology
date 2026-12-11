// Quotation marks in a line of speech (Kirin, 11 December 2026: "How do you propose we handle someone quoting someone else"
// "Go ahead."). The page sets the outer marks round what is said, so a line's own are never wanted, and a quotation inside it is
// the second level: single marks. Given the line's words, this says which marks to take off and which to turn single:
//   - one pair round the whole line is the writer's habit (Discord): taken off;
//   - two pairs, one inside the other, round the whole line (""Will ratify.""): the outer is the habit, the inner is a quotation
//     (the line is someone else's words read out);
//   - a line that does not open with a mark and has marks in it: they are a quotation, all single;
//   - any other line is left as typed.
// Used by the build (remark-script.mjs, on the words) and by the editor (view.js, to show typed text as the page will set it).
const MARK = /["“”]/g;
/** { drop: [index], single: [[index, 'open' | 'close']] } for the words of one line of speech. Indexes are into the string. */
export function quoteMarks(t) {
  const marks = [...t.matchAll(MARK)].map((m) => m.index), none = { drop: [], single: [] };
  if (!marks.length) return none;
  const first = t.search(/\S/), last = t.length - 1 - [...t].reverse().join('').search(/\S/);
  if (first < 0) return none;
  const opens = marks[0] === first, closes = marks.at(-1) === last;
  // One pair round everything.
  if (marks.length === 2 && opens && closes && t.trim().length > 2) return { drop: [marks[0], marks[1]], single: [] };
  // Two pairs, one inside the other, round everything.
  if (marks.length === 4 && opens && closes && !t.slice(marks[0] + 1, marks[1]).trim() && !t.slice(marks[2] + 1, marks[3]).trim()) return { drop: [marks[0], marks[3]], single: [[marks[1], 'open'], [marks[2], 'close']] };
  // A line that is not itself in marks, with a quotation in it.
  // (Only where the marks pair up: a lone mark is a writer's stray outer one, and is left as typed.)
  if (!opens) {
    let inside = false;
    const single = [];
    for (const i of marks) {
      const c = t[i], open = c === '“' ? true : c === '”' ? false : !inside;
      if (open === inside) return none;
      inside = open; single.push([i, open ? 'open' : 'close']);
    }
    return inside ? none : { drop: [], single };
  }
  return none;
}
export const SINGLE = { open: '‘', close: '’' };
