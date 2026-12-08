/**
 * A spoken line, as it is known again: its first letters and figures, with everything else left out. A past episode that
 * changes a character's picture part way through names the lines that have the other picture this way (src/data/posted.json,
 * scripts/pictures.mjs --posted), so the reader and the editor find them whatever was done to their marks since.
 */
export const lineKey = (text) => String(text || '').split(/\n\s*\n/)[0].normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 40);
