// The REBUILD OF NICHIRIN cover's art: the Original's sun, the table standing round it, and their shadows as its rays.
//   node build.mjs [scale]        writes ../rebuild-of-nichirin-art.svg (and a 1x preview beside this file)
// Five places round the sun, four people. Each figure is traced from a flat black render in src/ (the swordsman from
// the Original's own art), and each shadow is that figure's outline laid along the line from the sun through the feet.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from '../../node_modules/sharp/lib/index.js';

const HERE = dirname(fileURLToPath(import.meta.url)), S = Number(process.argv[2] || 4);
// The Original's own sun, at the Original's distance from the left edge, raised until its top bites a fiftieth of the
// page's height into the feet of THE REBUILD OF NICHIRIN: y = base2 / scale - H * 0.02 + ring, base2 as rebuild.mjs reports it.
const W = 1696, H = 2528, SUN = { x: 439.78, y: Number(process.env.SUN_Y || 1022), ring: 250.18, disc: 221.07 };
// Ignis Prime's daylight: a cold grey ground, blue shadows. The shadow with nobody on it keeps the Original's crimson.
const INK = { ground: process.env.GROUND || '#8e9bae', ray: process.env.RAYINK || '#d6e3f3', petal: process.env.PETALINK || '#c6d4e6', behind: process.env.BEHINDINK || '#34405a', bed: process.env.BED || '#b2c1d5', black: '#0b0b0b', shadow: '#1f3a73', gone: '#b62042', disc: '#e3f0ff', ring: '#ffffff' };
// The ground is the flag, cold: sixteen flat rays from the sun's centre, and the sixteen-petal chrysanthemum with the
// sun as its heart. The rays are solid: ruled lines in them were tried and taken out.
const E = (k, d) => Number(process.env[k] || d);
const PITCH = Math.PI / 8;
const PETAL = { R: E('PETAL_R', 420), gap: E('PETAL_GAP', 0.9) * Math.PI / 180, edge: E('PETAL_EDGE', 3) };
const at = (ang, d) => (SUN.x + d * Math.cos(ang)).toFixed(2) + ' ' + (SUN.y + d * Math.sin(ang)).toFixed(2);
let beds = '';
for (let i = 0; i < 16; i++) { const a = -Math.PI / 2 + i * PITCH; beds += `M${at(0, 0)}L${at(a - PITCH / 4, 3400)}L${at(a + PITCH / 4, 3400)}Z`; }
// A petal: two straight sides from the centre, closed by the circle that touches both.
const petal = (axis) => { const h = PITCH / 2 - PETAL.gap, c = PETAL.R / (1 + Math.sin(h)), r = (c * Math.sin(h)).toFixed(2), t = c * Math.cos(h);
  return `M${at(0, 0)}L${at(axis - h, t)}A${r} ${r} 0 1 1 ${at(axis + h, t)}Z`; };
const flower = (turn) => Array.from({ length: 16 }, (_, i) => petal(-Math.PI / 2 + turn + i * PITCH)).join('');
const RAYS = `<path d="${beds}" fill="${INK.bed}"/>`, FLOWER = `<g fill="${INK.petal}" stroke="${INK.ray}" stroke-width="${PETAL.edge}" stroke-linejoin="round"><path d="${flower(PITCH / 2)}"/><path d="${flower(0)}"/></g>`;

// One figure: its black (with the cuts in it) and its filled outline, as lists of closed curves in source pixels.
async function trace(name, file, erase = [], close = 5) {
  const cache = join(HERE, 'src', name + '.json');
  if (existsSync(cache)) return JSON.parse(readFileSync(cache, 'utf8'));
  const UP = 2, meta = await sharp(file).metadata(), w = meta.width * UP, h = meta.height * UP;
  const lum = await sharp(file).flatten({ background: '#fff' }).greyscale().resize(w, h, { kernel: 'cubic' }).blur(1).raw().toBuffer();
  const N = w * h, black = new Uint8Array(N);
  for (let i = 0; i < N; i++) black[i] = lum[i] < 128 ? 1 : 0;
  for (const [x0, y0, x1, y1] of erase) for (let y = y0 * UP; y < Math.min(h, y1 * UP); y++) for (let x = x0 * UP; x < x1 * UP; x++) black[y * w + x] = 0;
  // The filled outline: the thin cuts closed (grown then shrunk by the same amount), then everything the white
  // outside cannot reach.
  // sharp thresholds before it blurs whatever order they are asked in, so each blur is its own pass and the cut is made here.
  const raw = { raw: { width: w, height: h, channels: 1 } }, soft = async (bits) => sharp(Buffer.from(bits.map((v) => v * 255)), raw).blur(close).extractChannel(0).raw().toBuffer();
  const grown = (await soft(black)).map((v) => (v >= 24 ? 1 : 0)), closed = (await soft(grown)).map((v) => (v >= 231 ? 255 : 0)), solid = new Uint8Array(N);
  if (grown.length !== N || closed.length !== N) throw new Error('closing: expected one channel');
  for (let i = 0; i < N; i++) solid[i] = black[i] || closed[i] > 127 ? 1 : 0;
  const out = new Uint8Array(N), stack = new Int32Array(N); let top = 0;
  const push = (i) => { if (!out[i] && !solid[i]) { out[i] = 1; stack[top++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (top) { const i = stack[--top], x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < N - w) push(i + w); }
  const curves = (bit, turd) => { const bytes = Math.ceil(w / 8), pbm = Buffer.alloc(bytes * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (bit(y * w + x)) pbm[y * bytes + (x >> 3)] |= 0x80 >> (x & 7);
    const p = join(HERE, 'src', name + '.pbm'), s = join(HERE, 'src', name + '.trace.svg');
    writeFileSync(p, Buffer.concat([Buffer.from(`P4\n${w} ${h}\n`), pbm]));
    execFileSync('/opt/homebrew/bin/potrace', ['-s', '-t', String(turd), '-O', '0.2', '-o', s, p]);
    const ds = [...readFileSync(s, 'utf8').matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
    execFileSync('rm', ['-f', p, s]);
    return ds.flatMap((d) => parse(d, h, UP)); };
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (black[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  // Where the figure stands: the middle of the ink in its lowest twentieth.
  let fx0 = w, fx1 = 0; for (let y = Math.round(y1 - (y1 - y0) * 0.05); y <= y1; y++) for (let x = 0; x < w; x++) if (black[y * w + x]) { if (x < fx0) fx0 = x; if (x > fx1) fx1 = x; }
  const got = { ink: curves((i) => black[i], 12), fill: curves((i) => !out[i], 12), box: [x0 / UP, y0 / UP, x1 / UP, y1 / UP], feet: [(fx0 + fx1) / 2 / UP, y1 / UP] };
  writeFileSync(cache, JSON.stringify(got));
  return got;
}
// potrace's path (tenths of a pixel, y upward, relative commands) as closed curves of absolute points in source pixels:
// each curve is [start, [c1, c2, end], ...].
function parse(d, h, up) {
  const tok = d.match(/[MmclzZ]|-?\d+(?:\.\d+)?/g), curves = []; let i = 0, x = 0, y = 0, sx = 0, sy = 0, cur = null, cmd = '';
  const P = (X, Y) => [X / 10 / up, (h - Y / 10) / up], num = () => Number(tok[i++]);
  while (i < tok.length) {
    if (/[MmclzZ]/.test(tok[i])) cmd = tok[i++];
    if (cmd === 'M' || cmd === 'm') { const a = num(), b = num(); if (cmd === 'M') { x = a; y = b; } else { x += a; y += b; } sx = x; sy = y; cur = [P(x, y)]; curves.push(cur); cmd = cmd === 'M' ? 'L' : 'l'; }
    else if (cmd === 'c') { const p = [num(), num(), num(), num(), num(), num()]; cur.push([P(x + p[0], y + p[1]), P(x + p[2], y + p[3]), P(x + p[4], y + p[5])]); x += p[4]; y += p[5]; }
    else if (cmd === 'l') { const a = num(), b = num(), nx = x + a, ny = y + b; cur.push([P(x + a / 3, y + b / 3), P(x + 2 * a / 3, y + 2 * b / 3), P(nx, ny)]); x = nx; y = ny; }
    else if (cmd === 'z' || cmd === 'Z') { x = sx; y = sy; }
    else throw new Error('path command ' + cmd);
  }
  return curves;
}
const draw = (curves, f) => curves.map((c) => { const q = (p) => { const [X, Y] = f(p); return X.toFixed(1) + ' ' + Y.toFixed(1); };
  return 'M' + q(c[0]) + c.slice(1).map((s) => 'C' + s.map(q).join(' ')).join('') + 'Z'; }).join('');

const FIG = {
  masashi: await trace('masashi', join(HERE, 'style-swordsman.png'), [[745, 2191, 990, 2328], [660, 2222, 745, 2328]], 12),
  makinami: await trace('makinami', join(HERE, 'src/makinami.jpg')),
  akane: await trace('akane', join(HERE, 'src/akane.jpg')),
  kanade: await trace('kanade', join(HERE, 'src/kanade.jpg'), [], 8),
  kitta: await trace('kitta', join(HERE, 'src/kitta.jpg')),
};
// Behind the dark wedges: studio photographs of the supporting cast, each laid into one wedge as a single faint tone
// (the darker the photograph, the more of the tone; its white backdrop vanishes) and clipped to that wedge. They lie
// under the flower, so nothing of them shows inside the petals.
// behind.json lists the pieces. `src` is a render in src/behind, `crop` an optional part of it and `keep` an optional
// polygon inside it, both in fractions of the render. `a` and `b` are two points on the render, in fractions, and
// `da`, `db` how far along the wedge's axis each lands, with `oa`, `ob` their offsets across it: the two points fix
// the piece's size, turn and place. `fade` lets a piece die away along the line from a through b: full strength up to
// the first number and gone by the second, counted in lengths of a-to-b from a. Every piece also softens toward the
// render's own edges, so a body that runs off the photograph does not end in a straight cut. `wedge` counts the dark wedges clockwise from the one just right of straight up.
const BEHIND = JSON.parse(readFileSync(resolve(HERE, process.env.BEHIND || 'behind.json'), 'utf8'));
const TONE = [...(INK.behind.match(/\w\w/g))].map((h) => parseInt(h, 16)), STRENGTH = E('BEHIND_STRENGTH', 0.44), GROUNDRGB = [...(INK.ground.match(/\w\w/g))].map((h) => parseInt(h, 16));
// Nothing of the photographs shows beyond this distance from the sun's centre, so their far ends are cut on one circle.
const REACH = E('BEHIND_REACH', 905);
let behind = '', clips = '';
for (const [i, b] of BEHIND.entries()) {
  const file = join(HERE, 'src/behind', b.src + '.jpg'), meta = await sharp(file).metadata(), [c0, c1, c2, c3] = b.crop ?? [0, 0, 1, 1];
  const cut = { left: Math.round(c0 * meta.width), top: Math.round(c1 * meta.height), width: Math.round((c2 - c0) * meta.width), height: Math.round((c3 - c1) * meta.height) };
  const k = Math.min(1, 1600 / Math.max(cut.width, cut.height)), w = Math.round(cut.width * k), h = Math.round(cut.height * k);
  const lum = await sharp(file).extract(cut).resize(w, h).greyscale().raw().toBuffer(), px = Buffer.alloc(w * h * 4);
  const poly = b.keep?.map(([x, y]) => [(x * meta.width - cut.left) * k, (y * meta.height - cut.top) * k]);
  const within = (x, y) => { if (!poly) return true; let on = false; for (let m = 0, n = poly.length - 1; m < poly.length; n = m++) { const [xa, ya] = poly[m], [xb, yb] = poly[n];
    if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) on = !on; } return on; };
  const fa = [(b.a[0] * meta.width - cut.left) * k, (b.a[1] * meta.height - cut.top) * k], fb = [(b.b[0] * meta.width - cut.left) * k, (b.b[1] * meta.height - cut.top) * k];
  const fl = (fb[0] - fa[0]) ** 2 + (fb[1] - fa[1]) ** 2, soft = 0.07 * Math.min(w, h), ramp = (t) => Math.max(0, Math.min(1, t));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = lum[y * w + x] / 255, j = (y * w + x) * 4;
    let al = v > 0.92 || !within(x, y) ? 0 : STRENGTH * Math.min(1, ((0.92 - v) / 0.8) ** 0.7) * ramp(Math.min(x, y, w - 1 - x, h - 1 - y) / soft);
    if (al && b.fade) al *= ramp((b.fade[1] - ((x - fa[0]) * (fb[0] - fa[0]) + (y - fa[1]) * (fb[1] - fa[1])) / fl) / (b.fade[1] - b.fade[0]));
    px[j] = TONE[0]; px[j + 1] = TONE[1]; px[j + 2] = TONE[2]; px[j + 3] = Math.round(255 * al); }
  // A piece marked `over` stands in front of whatever was laid before it: its figure (all that the white backdrop
  // cannot reach from the render's edge) is first painted out in the ground colour.
  let matte = '';
  if (b.over) { const out = new Uint8Array(w * h), stack = new Int32Array(w * h), mt = Buffer.alloc(w * h * 4); let top = 0;
    const push = (q) => { if (!out[q] && lum[q] > 232) { out[q] = 1; stack[top++] = q; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (top) { const q = stack[--top], x = q % w; if (x > 0) push(q - 1); if (x < w - 1) push(q + 1); if (q >= w) push(q - w); if (q < w * h - w) push(q + w); }
    // Within MATTE_EDGE render pixels of the backdrop, the matte is only as solid as the figure is dark there: where the
    // render fades out (hair, antialiasing) its own tone is faint, and a solid matte showed as a pale outline over the
    // piece behind it.
    const near = new Uint8Array(w * h); let ring = out.slice();
    for (let r = E('MATTE_EDGE', 6); r > 0; r--) { const was = ring.slice();
      for (let q = 0; q < w * h; q++) if (!was[q]) { const x = q % w; if ((x > 0 && was[q - 1]) || (x < w - 1 && was[q + 1]) || (q >= w && was[q - w]) || (q < w * h - w && was[q + w])) { ring[q] = 1; near[q] = 1; } } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = y * w + x, j = q * 4; let al = out[q] || !within(x, y) ? 0 : ramp(Math.min(x, y, w - 1 - x, h - 1 - y) / soft);
      if (al && near[q]) al *= ramp((0.92 - lum[q] / 255) / 0.3);
      if (al && b.fade) al *= ramp((b.fade[1] - ((x - fa[0]) * (fb[0] - fa[0]) + (y - fa[1]) * (fb[1] - fa[1])) / fl) / (b.fade[1] - b.fade[0]));
      mt[j] = GROUNDRGB[0]; mt[j + 1] = GROUNDRGB[1]; mt[j + 2] = GROUNDRGB[2]; mt[j + 3] = Math.round(255 * al); }
    matte = (await sharp(mt, { raw: { width: w, height: h, channels: 4 } }).blur(0.6).png({ compressionLevel: 9 }).toBuffer()).toString('base64'); }
  const png = (await sharp(px, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer()).toString('base64');
  const axis = -Math.PI / 2 + PITCH / 2 + b.wedge * PITCH, u = [Math.cos(axis), Math.sin(axis)], n = [-u[1], u[0]];
  const land = (d, o = 0) => [SUN.x + u[0] * d + n[0] * o, SUN.y + u[1] * d + n[1] * o], pt = ([x, y]) => [(x * meta.width - cut.left) * k, (y * meta.height - cut.top) * k];
  const A = pt(b.a), B = pt(b.b), TA = land(b.da, b.oa), TB = land(b.db ?? b.da + 1, b.ob);
  // A piece that gives `s` (page units to one pixel of the render) and `turn` (degrees) is set by those and by `a` alone;
  // its `b` then only aims the fade.
  const sc = b.s != null ? b.s / k : Math.hypot(TB[0] - TA[0], TB[1] - TA[1]) / Math.hypot(B[0] - A[0], B[1] - A[1]);
  const turn = b.s != null ? (b.turn ?? 0) * Math.PI / 180 : Math.atan2(TB[1] - TA[1], TB[0] - TA[0]) - Math.atan2(B[1] - A[1], B[0] - A[0]);
  const ca = sc * Math.cos(turn), sa = sc * Math.sin(turn), tx = TA[0] - (ca * A[0] - sa * A[1]), ty = TA[1] - (sa * A[0] + ca * A[1]);
  clips += `<clipPath id="w${i}"><path d="M${at(0, 0)}L${at(axis - PITCH / 4, 3400)}L${at(axis + PITCH / 4, 3400)}Z"/></clipPath>`;
  const mx = `matrix(${ca.toFixed(5)} ${sa.toFixed(5)} ${(-sa).toFixed(5)} ${ca.toFixed(5)} ${tx.toFixed(2)} ${ty.toFixed(2)})`, img = (data) => `<image href="data:image/png;base64,${data}" width="${w}" height="${h}" transform="${mx}"/>`;
  behind += `<g clip-path="url(#w${i})">${matte ? img(matte) : ''}${img(png)}</g>`;
  console.log(b.src, 'wedge', b.wedge, 'scale', (sc * k).toFixed(3), 'units per render pixel, turned', (turn * 180 / Math.PI).toFixed(1));
}
// The five places. Each is where the feet stand, as `x` and `y` on the page (or as `at`, degrees below the
// horizontal, and `r`, the distance from the sun's centre); `tall` the figure's height, `flip` turns it to face the other way,
// `short` stops the shadow that many units before the page's edge.
// `gone` leaves the place empty and keeps the shadow.
const PLACES = JSON.parse(readFileSync(join(HERE, 'places.json'), 'utf8'));
let shadows = '', figures = '';
for (const p of PLACES) {
  const f = FIG[p.who], [bx0, by0, bx1, by1] = f.box, h = by1 - by0, s = p.tall / h, m = p.flip ? -1 : 1;
  if (p.x != null) { p.at = Math.atan2(p.y - SUN.y, p.x - SUN.x) * 180 / Math.PI; p.r = Math.hypot(p.x - SUN.x, p.y - SUN.y); }
  const a = p.at * Math.PI / 180, feet = [SUN.x + p.r * Math.cos(a), SUN.y + p.r * Math.sin(a)], dir = [Math.cos(a), Math.sin(a)], perp = [-dir[1], dir[0]];
  // The shadow: the outline laid down along the line from the sun, feet at the feet, head farthest out and widest.
  // It runs until its head just meets the edge of the page.
  const edge = Math.min(...[[W - SUN.x, dir[0]], [-SUN.x, dir[0]], [H - SUN.y, dir[1]], [-SUN.y, dir[1]]].filter(([, d]) => Math.abs(d) > 1e-9).map(([n, d]) => n / d).filter((v) => v > 0));
  const len = edge - p.r - (p.short ?? 0), wide = p.widen ?? 0.3, side = p.shadowFlip ? -1 : 1;
  shadows += `<path fill="${p.gone ? INK.gone : INK.shadow}" d="${draw(f.fill, ([x, y]) => { const u = (x - f.feet[0]) * s * side, t = (f.feet[1] - y) / h, along = len * t - p.tall * 0.03, k = 1 + wide * t;
    return [feet[0] + dir[0] * along + perp[0] * u * k, feet[1] + dir[1] * along + perp[1] * u * k]; })}"/>`;
  if (p.gone) continue;
  const stand = ([x, y]) => [feet[0] + (x - f.feet[0]) * s * m, feet[1] + (y - f.feet[1]) * s];
  figures += `<path fill="${INK.ground}" d="${draw(f.fill, stand)}"/><path fill="${INK.black}" d="${draw(f.ink, stand)}"/>`;
}
const svg = (k) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W * k}" height="${H * k}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="${INK.ground}"/>
<defs>${clips}<clipPath id="reach"><circle cx="${SUN.x}" cy="${SUN.y}" r="${REACH}"/></clipPath></defs>
${RAYS}
<g clip-path="url(#reach)">${behind}</g>
${FLOWER}
${shadows}
<circle id="sun" cx="${SUN.x}" cy="${SUN.y}" r="${SUN.ring}" fill="${INK.ring}"/>
<circle cx="${SUN.x}" cy="${SUN.y}" r="${SUN.disc}" fill="${INK.disc}"/>
${figures}
</svg>`;
writeFileSync(join(HERE, '..', 'rebuild-of-nichirin-art.svg'), svg(S));
await sharp(Buffer.from(svg(1))).png().toFile(join(HERE, 'preview.png'));
console.log('art', W * S, H * S, 'bytes', svg(S).length);
