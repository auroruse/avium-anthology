/**
 * The editor's words (Kirin, 7 December 2026, the rule the Football Engine keeps): every label, state, notice and refusal
 * names the thing with its own term, in Title Case, in one to five words. It never narrates ("Open A File", "Fixing A Beat",
 * "That episode is not yours to change"), never frames ("As X", "Go To X") and never runs as a sentence.
 *
 *   node scripts/check-labels.mjs      exit 1 on a breach
 *
 * scripts/labels-allow.txt holds reviewed exceptions, one string a line.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FILES = ['src/pages/editor.astro', 'src/pages/live.astro', 'src/scripts/editor/desk.js', 'src/scripts/editor/live.js', 'src/scripts/editor/view.js', 'src/scripts/editor/pick.js', 'src/scripts/editor/schema.js',
  'src/scripts/watch.js', 'src/scripts/live-mark.js', 'src/scripts/edit-link.js', 'src/lib/rules.mjs', 'src/lib/saving.mjs', 'server/worker.js', 'scripts/dev-editor.mjs'];
const allowAt = path.join(ROOT, 'scripts', 'labels-allow.txt');
const allow = new Set((fs.existsSync(allowAt) ? fs.readFileSync(allowAt, 'utf8') : '').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#')));

// Names this editor gave things before they were given their own, and phrases that narrate.
const BANNED = [
  /\bSet Apart\b/i, /\bUnder The Breath\b/i, /\bSmall Text\b/i, /\bQuiet Sound\b/i, /\bAfter The Ending\b/i, /\bScene Break\b/i, /\bStress\b/, /\bUpright\b/,
  /\bNarration\b/, /\bSpeech\b/, /\bSpeakers?\b/, /\bPictures?\b/, /\bEpigraph\b/, /\bThemself\b/i, /\bNo Name\b/i,
  /\bOpen A\b/i, /\bDownload File\b/i, /\bOpen As\b/i, /\bFix(ing)?\b/, /\bThen Ping\b/i, /\bHand Up\b/i, /\bWritten For\b/i, /\bSeries Still\b/i,
  /^As [A-Z]/, /^(Viewing|Switch To|Go To) /i, /^Who \w+ Is/i, /\bNot Yours\b/i, /\bCould Not\b/i, /\bNo Such\b/i, /\bNothing\b/i, /\bGive The\b/i, /\bChoose A\b/i,
  /\b(That|This|Your|You|Its|It|Is|Are|Was|Were)\b/, /\byet\b/i, /\bplease\b/i, /\bclick\b/i, /\btap\b/i, /\bFirst$/,
];
const OK_LOWER = /^(of|and|or|to|in|on|at|by|for|vs|a|an|the|with|from|per|into|up)$/;

const pats = (astro) => (astro
  ? [/>([A-Za-z][^<>{}\n]*[A-Za-z.:?])</g, /(?:title|aria-label|placeholder)="([^"]{2,})"/g]
  : [/(?:textContent|placeholder|title|label|body):\s*(['`])((?:(?!\1).)+)\1/g, /(?:note|ask|state|need|Error)\((?:'[^']*',\s*)?(['`])((?:(?!\1).)+)\1(?:,\s*(['`])((?:(?!\3).)+)\3)?/g,
    /setAttribute\('(?:aria-label|title)',\s*(['`])((?:(?!\1).)+)\1/g, /errors:\s*\[(['`])((?:(?!\1).)+)\1/g, /return\s+(')([A-Z][^']+)'/g,
    /\?\s*(')([A-Z][^']+)'\s*:\s*(')([A-Z][^']+)'/g, /\[\s*'[a-z]+',\s*(?:'[a-z]+',\s*)?(')([A-Z][^']+)'\s*\]/g, /\|\|\s*(')([A-Z][^']+)'/g]);

const out = []; let n = 0;
for (const f of FILES) {
  const astro = f.endsWith('.astro');
  fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((l, i) => {
    const t = l.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('import ')) return;
    const seen = new Set();
    for (const p of pats(astro)) for (const m of l.matchAll(p)) for (const s0 of m.slice(1)) {
      if (!s0 || s0.length < 2 || s0 === "'" || s0 === '`' || seen.has(s0)) continue;
      seen.add(s0);
      const s = s0.replace(/\$\{[^}]*\}/g, 'N').trim();
      if (!/[a-z]/.test(s) || /[\\{}=<>]|https?:|^[a-z][a-z0-9-]*$|\.(png|webp|md|json|mjs|js)\b|^[A-Za-z]+-[A-Za-z-]+$/.test(s0) || allow.has(s0.trim())) continue;   // codes, class names, keys
      const why = [], words = s.split(/\s+/);
      const b = BANNED.find((r) => r.test(s)); if (b) why.push('narrates: ' + b.source);
      if (words.length > 5) why.push(`sentence, ${words.length} words`);
      if (/[a-z]\.$/.test(s)) why.push('ends in a full stop');
      if (words.some((w, k) => /^[a-z]/.test(w) && !(k && OK_LOWER.test(w)))) why.push('not Title Case');
      n++; if (why.length) out.push(`${f}:${i + 1}  "${s0.trim()}"  (${why.join('; ')})`);
    }
  });
}
if (out.length) { console.log(out.join('\n')); console.log(`\n${out.length} label${out.length === 1 ? '' : 's'} to fix (or review into scripts/labels-allow.txt)`); process.exit(1); }
console.log(`labels: ${n} read, all clean`);
