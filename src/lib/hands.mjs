// The typefaces a written or sent thing can be set in (Kirin, 11 December 2026: a letter in kanji "doesn't really look like
// handwriting at all"; "a font picker aligned with the handwriting/telegram/signage/transmission swapper that has all of the fonts").
// A block's face is the word after its kind in the fence ("```hand caveat"); no word is the kind's own face (text.css).
// Handwriting is set in the chosen face, and where that has no letter for a character the next script's hand takes it
// (text.css, --hand-stack), so a letter in one script with a word of another never falls back to a printed face.
//   kind: the kind of block it is offered for (wire is a telegram, radio a transmission); script: what its list is divided by;
//   id: what the fence says; name: what the list says; family: the CSS family (src/styles/hands.css loads it);
//   fx: how much to scale the kind's size by, since a hand's letters are small for their em; sample: a word in the script, for the list.
const F = (kind, script, id, name, family, fx = 1, sample = '') => ({ kind, script, id, name, family, fx, sample });
export const FACES = [
  F('hand', 'Latin', 'caveat', 'Caveat', 'Caveat', 1.2),
  F('hand', 'Latin', 'reenie-beanie', 'Reenie Beanie', 'Reenie Beanie', 1.4),
  F('hand', 'Latin', 'homemade-apple', 'Homemade Apple', 'Homemade Apple', 0.85),
  F('hand', 'Latin', 'la-belle-aurore', 'La Belle Aurore', 'La Belle Aurore', 1.2),
  F('hand', 'Latin', 'nothing-you-could-do', 'Nothing You Could Do', 'Nothing You Could Do', 1.1),
  F('hand', 'Latin', 'covered-by-your-grace', 'Covered By Your Grace', 'Covered By Your Grace', 1.25),
  F('hand', 'Latin', 'zeyada', 'Zeyada', 'Zeyada', 1.35),
  F('hand', 'Latin', 'cedarville-cursive', 'Cedarville Cursive', 'Cedarville Cursive', 1.1),
  F('hand', 'Latin', 'patrick-hand', 'Patrick Hand', 'Patrick Hand', 1.05),
  F('hand', 'Cyrillic', 'marck-script', 'Marck Script', 'Marck Script', 1.1, 'Письмо'),
  F('hand', 'Cyrillic', 'bad-script', 'Bad Script', 'Bad Script', 1, 'Письмо'),
  F('hand', 'Cyrillic', 'pangolin', 'Pangolin', 'Pangolin', 1, 'Письмо'),
  F('hand', 'Greek', 'mynerve', 'Mynerve', 'Mynerve', 1.15, 'Γράμμα'),
  F('hand', 'Greek', 'mansalva', 'Mansalva', 'Mansalva', 1.2, 'Γράμμα'),
  F('hand', 'Japanese', 'klee-one', 'Klee One', 'Klee One', 1, '手紙'),
  F('hand', 'Japanese', 'yomogi', 'Yomogi', 'Yomogi', 1, '手紙'),
  F('hand', 'Japanese', 'zen-kurenaido', 'Zen Kurenaido', 'Zen Kurenaido', 1, '手紙'),
  F('hand', 'Chinese (Simplified)', 'ma-shan-zheng', 'Ma Shan Zheng', 'Ma Shan Zheng', 1.1, '书信'),
  F('hand', 'Chinese (Simplified)', 'long-cang', 'Long Cang', 'Long Cang', 1.2, '书信'),
  F('hand', 'Chinese (Simplified)', 'zhi-mang-xing', 'Zhi Mang Xing', 'Zhi Mang Xing', 1.2, '书信'),
  F('hand', 'Chinese (Traditional)', 'lxgw-wenkai-tc', 'LXGW WenKai TC', 'LXGW WenKai TC', 1, '書信'),
  F('hand', 'Chinese (Traditional)', 'iansui', 'Iansui', 'Iansui', 1, '書信'),
  F('hand', 'Korean', 'nanum-pen-script', 'Nanum Pen Script', 'Nanum Pen Script', 1.35, '편지'),
  F('hand', 'Korean', 'gaegu', 'Gaegu', 'Gaegu', 1.1, '편지'),
  F('hand', 'Korean', 'hi-melody', 'Hi Melody', 'Hi Melody', 1.15, '편지'),
  F('hand', 'Arabic', 'aref-ruqaa', 'Aref Ruqaa', 'Aref Ruqaa', 1, 'رسالة'),
  F('hand', 'Arabic', 'lateef', 'Lateef', 'Lateef', 1.3, 'رسالة'),
  F('hand', 'Arabic', 'katibeh', 'Katibeh', 'Katibeh', 1.1, 'رسالة'),
  F('hand', 'Hebrew', 'gveret-levin', 'Gveret Levin', 'Gveret Levin', 1.2, 'מכתב'),
  F('hand', 'Hebrew', 'playpen-sans-hebrew', 'Playpen Sans Hebrew', 'Playpen Sans Hebrew', 1, 'מכתב'),
  F('hand', 'Devanagari', 'kalam', 'Kalam', 'Kalam', 1, 'पत्र'),
  F('hand', 'Devanagari', 'amita', 'Amita', 'Amita', 1, 'पत्र'),
  F('hand', 'Bengali', 'galada', 'Galada', 'Galada', 1, 'চিঠি'),
  F('hand', 'Tamil', 'kavivanar', 'Kavivanar', 'Kavivanar', 1, 'கடிதம்'),
  F('hand', 'Telugu', 'lakki-reddy', 'Lakki Reddy', 'Lakki Reddy', 1.1, 'లేఖ'),
  F('hand', 'Malayalam', 'chilanka', 'Chilanka', 'Chilanka', 1.1, 'കത്ത്'),
  F('hand', 'Thai', 'mali', 'Mali', 'Mali', 1, 'จดหมาย'),
  F('hand', 'Thai', 'itim', 'Itim', 'Itim', 1, 'จดหมาย'),
  F('hand', 'Thai', 'sriracha', 'Sriracha', 'Sriracha', 1, 'จดหมาย'),
  F('wire', 'Latin', 'courier-prime', 'Courier Prime', 'Courier Prime', 1),
  F('wire', 'Latin', 'special-elite', 'Special Elite', 'Special Elite', 0.95),
  F('wire', 'Latin', 'cutive-mono', 'Cutive Mono', 'Cutive Mono', 1.05),
  F('wire', 'Latin', 'ibm-plex-mono', 'IBM Plex Mono', 'IBM Plex Mono', 1),
  F('radio', 'Latin', 'share-tech-mono', 'Share Tech Mono', 'Share Tech Mono', 1.05),
  F('radio', 'Latin', 'space-mono', 'Space Mono', 'Space Mono', 0.95),
  F('radio', 'Latin', 'vt323', 'VT323', 'VT323', 1.3),
  F('document', 'Latin', 'neue-montreal', 'Neue Montreal', 'Neue Montreal', 1),
  F('document', 'Latin', 'literata', 'Literata', 'Literata Variable', 1),
  F('document', 'Latin', 'eb-garamond', 'EB Garamond', 'EB Garamond', 1.1),
  F('document', 'Latin', 'libre-baskerville', 'Libre Baskerville', 'Libre Baskerville', 0.92),
  F('label', 'Latin', 'bebas-neue', 'Bebas Neue', 'Bebas Neue', 1.2),
  F('label', 'Latin', 'league-gothic', 'League Gothic', 'League Gothic', 1.25),
  F('label', 'Latin', 'allerta-stencil', 'Allerta Stencil', 'Allerta Stencil', 1),
  F('label', 'Latin', 'libre-caslon-condensed', 'Libre Caslon Condensed', 'Libre Caslon Condensed Variable', 1.1),
];
const byId = new Map(FACES.map((f) => [f.id, f]));
/** The faces offered for a kind of block, in the order of the list. */
export const facesFor = (kind) => FACES.filter((f) => f.kind === kind);
export const face = (id) => byId.get(id) || null;
/** The style a block is set with, or '' for its kind's own face. */
export const faceStyle = (id) => { const f = byId.get(id); return f ? `--pf:'${f.family}';--fx:${f.fx}` : ''; };

// What a page has to load to set a block (Kirin, 11 December 2026: "episodes should only load the fonts that they require").
// The faces already on every page (the reading and interface faces, Plex Mono) have no sheet of their own; the rest are one sheet
// each, src/styles/hands/<id>.css, made by scripts/hands-css.mjs from the parts listed here.
const OWN = new Set(['ibm-plex-mono', 'neue-montreal', 'literata', 'libre-caslon-condensed']);
const PARTS = { caveat: ['latin-400', 'latin-ext-400', 'cyrillic-400'], 'playpen-sans-hebrew': ['hebrew-400', 'latin-400'] };
/** The sheets of a face, as parts of its package, or null where it is already on the page. */
export const parts = (id) => (OWN.has(id) || !byId.has(id) ? null : PARTS[id] || ['400']);
// Handwriting falls from its own face to the hand of the script a character is of (text.css, --hand-stack): so a block needs
// those hands as well, but only for the scripts its words are in.
const SCRIPTS = [
  [/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u{20000}-\u{323af}]/u, ['klee-one', 'ma-shan-zheng', 'lxgw-wenkai-tc']],
  [/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/, ['nanum-pen-script']],
  [/[\u0600-\u06ff\u0750-\u077f]/, ['aref-ruqaa']], [/[\u0590-\u05ff]/, ['gveret-levin']], [/[\u0900-\u097f]/, ['kalam']],
  [/[\u0980-\u09ff]/, ['galada']], [/[\u0b80-\u0bff]/, ['kavivanar']], [/[\u0c00-\u0c7f]/, ['lakki-reddy']], [/[\u0d00-\u0d7f]/, ['chilanka']],
  [/[\u0e00-\u0e7f]/, ['mali']], [/[\u0370-\u03ff]/, ['mynerve']],
];
/** The sheets a block of this kind, in this face, with these words, needs. */
export function needs(kind, id, text) {
  const out = new Set(id ? [id] : kind === 'hand' ? ['caveat'] : []);
  if (kind === 'hand') { out.add('caveat'); for (const [re, ids] of SCRIPTS) if (re.test(text)) ids.forEach((i) => out.add(i)); }
  return [...out].filter(parts);
}
