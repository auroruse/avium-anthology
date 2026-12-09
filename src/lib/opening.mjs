// Nothing here needs the site's records, so scripts outside the site (scripts/announce.mjs) use it too.
/** An episode's opening lines: its first paragraph of narration, cut at a sentence. */
export function opening(body, most = 250) {
  for (const block of (body || '').split(/\n\s*\n/)) {
    const p = block.trim().replace(/\s+/g, ' ');
    if (!p || /^(#|\*\*|!\[|>|<|-{3}|\[)/.test(p) || /^[^.!?]{1,48}: /.test(p)) continue;
    const text = p.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '');
    if (text.length < 60) continue;
    if (text.length <= most) return text;
    const cut = text.slice(0, most), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    return end > 90 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
  }
  return '';
}
