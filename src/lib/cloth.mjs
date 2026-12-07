// The colour of a book's cloth (DESIGN.md section 2): the hue of the series' key still, muted.
// A black and white still, or no still, takes one of eight bookcloth colours, fixed per series.
import sharp from 'sharp';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The site's public folder: beside the working directory in a build, beside this file when the dev server is started from elsewhere.
const PUBLIC = [join(process.cwd(), 'public'), fileURLToPath(new URL('../../public', import.meta.url))].find((d) => existsSync(join(d, 'media'))) || 'public';

const CLOTHS = ['#5c2126', '#1f4034', '#1d2f52', '#6e5521', '#3b414b', '#46294e', '#6d3719', '#1c4c55'];
const hex = (h, s, l) => {
  const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
};
const seen = new Map();

export async function cloth(id, thumb) {
  if (seen.has(id)) return seen.get(id);
  let out = CLOTHS[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % CLOTHS.length];
  if (thumb) try {
    const data = await sharp(join(PUBLIC, thumb)).resize(32, 18, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    let x = 0, y = 0, weight = 0;
    for (let i = 0; i < data.length; i += 3) {
      const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
      if (c < 0.05) continue;
      const h = (max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4) * Math.PI / 3;
      x += Math.cos(h) * c; y += Math.sin(h) * c; weight += c;
    }
    // The hues have to agree with each other, and there has to be enough colour to call it one.
    const strength = Math.hypot(x, y) / (data.length / 3);
    if (strength > 0.045) out = hex(((Math.atan2(y, x) / (2 * Math.PI)) + 1) % 1, Math.min(0.58, 0.34 + strength * 1.6), 0.26);
  } catch { /* the bookcloth colour stands */ }
  seen.set(id, out);
  return out;
}
