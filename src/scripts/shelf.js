// The shelf (DESIGN.md section 2): every series as a clothbound book, drawn over the series ledger.
// It is moved sideways by hand; the book at the centre turns from spine to cover. Scrolling the page leaves it behind.
import { WebGLRenderer, Scene, PerspectiveCamera, SpotLight, Mesh, Group, PlaneGeometry, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, CanvasTexture,
  SRGBColorSpace, RepeatWrapping, Raycaster, Vector2, Vector3, PMREMGenerator, Color } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { navigate } from 'astro:transitions/client';
import { still } from './site.js';
import { intro } from './intro.js';

const FOV = 22;         // a long lens, so a book at the edge of the screen is not pulled out of shape
const RATIO = 2 / 3;    // a cover's width over its height: the proportions cover art is made at
const FRONT = 0.12;     // how far in front of the spines the focused cover stands: enough to read as lifted, about a twentieth larger
const TURN = Math.PI / 2;   // how far it turns: square to the reader, so the cover is not skewed wherever it stands
const GAP = 0.012;      // the extra room its neighbours give it, each side
const SEAM = 0.046;     // the gap between one book and the next: each stands apart, so its side shows
const FOIL = '#efe4c8';
// A second sheet under each face says how the surface takes light: green is roughness, blue is metal.
const MATT = 'rgb(0,238,0)', STAMPED = 'rgb(0,92,150)', PRINT = 'rgb(0,165,0)';
const LAMP = 3.4, ROOM = 0.22;
const CELLS = 2;        // weave tiles down a face
const PITCH = 4, TILE = 512;   // a thread's width and the weave tile's side, in a face sheet's pixels
const BUMP = 1;         // how far the threads stand up off the board
// Under the pointer: how far a spine comes forward and tips out, how far along the row its neighbours follow,
// how much brighter it gets, and how far the focused cover turns to face the pointer.
const PULL = 0.15, TIP = 0.1, REACH = 0.2, BESIDE = 0.55, SHINE = 0.34, FACE = [0.13, 0.075];
const MARK = ['M1 1h4.4v20H1zM7.2 4.4h5.6V21H7.2z', 'm15 3.4 4.3-1.1L22 20l-4.3 1.1z'];
const READ = '"Literata Variable", Georgia, serif', UI = '"Neue Montreal", Helvetica, Arial, sans-serif';

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// How a book turns as it nears the centre: no speed and no pull at either end, so the turn has no start or stop to see.
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
// A move that starts from rest: it gathers speed early, then takes most of its time to come to a stop.
const sweep = (t) => 1 - (1 - t ** 1.7) ** 3;
// The fastest the row is ever shown moving, in books a second (Kirin, 8 December 2026: "The animations for side-scrolling fast on
// the shelf is goofy. Add a speed cap."): past it the books turn faster than they can be seen turning. Whatever asks the row to go
// faster (a hard swipe, a throw, a name pressed at its far end) is followed on a curve ("It's not smooth enough, there's no curve"):
// the row gathers speed over about half a second, holds FAST, and takes about a second to come to rest, as a weight would.
// LEAD is how far ahead of what is shown a wheel or swipe may ask: far enough to reach FAST, and no further, so the row comes to
// rest soon after the hand does.
const FAST = 9, SOFT = 0.4, LEAD = FAST * SOFT, GATHER = 20;   // GATHER: how fast it may gather speed, in books a second each second
/** Moves s[key] toward `to` so it would arrive in about `time` seconds, keeping its speed in s[key + 'v']: it starts from rest,
    never overshoots, and takes the same time on every screen. Says whether it is still moving. */
function damp(s, key, to, time, dt) {
  const w = 2 / time, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), off = s[key] - to, v = key + 'v', t = ((s[v] || 0) + w * off) * dt;
  s[v] = ((s[v] || 0) - w * t) * e; s[key] = to + (off + t) * e;
  if (Math.abs(s[key] - to) < 0.0005 && Math.abs(s[v]) < 0.002) { s[key] = to; s[v] = 0; return false; }
  return true;
}

/** Bookcloth: a plain weave, one thread over and one under. Two sheets come out of it: the shade each thread lays
    over the cloth's colour, and how high it stands, which is what the lamp catches. */
function weave() {
  const [shade, gs] = sheet(TILE, TILE), [high, gh] = sheet(TILE, TILE), a = gs.createImageData(TILE, TILE), b = gh.createImageData(TILE, TILE), n = TILE / PITCH;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // No two threads are spun alike: each has its own weight the whole way along it, and now and then one is a slub, thicker and paler.
  const spun = () => Array.from({ length: n }, () => (rnd() < 0.12 ? 1 : 0.6 + rnd() * 0.28));
  const warp = spun(), weft = spun(), round = (t) => Math.pow(Math.sin(Math.PI * t), 0.6);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const i = (x / PITCH) | 0, j = (y / PITCH) | 0, u = (x % PITCH + 0.5) / PITCH, v = (y % PITCH + 0.5) / PITCH;
    // Each thread runs the whole way, round across its width, rising over one thread and dipping under the next.
    const down = warp[i] * round(u) * (0.25 + 0.375 * (1 + Math.cos(Math.PI * (j + v - 0.5 + i))));
    const along = weft[j] * round(v) * (0.25 + 0.375 * (1 + Math.cos(Math.PI * (i + u + 0.5 + j))));
    const up = Math.max(down, along) * (0.93 + rnd() * 0.07);
    const at = (y * TILE + x) * 4, s = Math.round(255 * (0.74 + 0.26 * up)), r = Math.round(255 * up);
    a.data[at] = a.data[at + 1] = a.data[at + 2] = s; b.data[at] = b.data[at + 1] = b.data[at + 2] = r; a.data[at + 3] = b.data[at + 3] = 255;
  }
  gs.putImageData(a, 0, 0); gh.putImageData(b, 0, 0);
  return [shade, high];
}
let threads = null, relief = null;
/** Cloth: the colour, then the weave over it. */
function clothed(g, w, h, colour) {
  g.fillStyle = colour; g.fillRect(0, 0, w, h);
  g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(threads, 'repeat'); g.fillRect(0, 0, w, h); g.restore();
}
/** Lettering on the cloth, in the book's own ink. A pale ink is foil: pressed in, with a shadow under it, and bright in the lamp.
    A dark or coloured ink is pigment, flat on the cloth, so the second sheet leaves it matt. */
function stamp(g, light, draw, b) {
  if (light) { if (b.foil) { g.fillStyle = STAMPED; draw(); } return; }
  if (b.foil) { g.save(); g.fillStyle = 'rgba(0,0,0,0.38)'; g.translate(0, 1.6); draw(); g.restore(); }
  g.fillStyle = b.ink; draw();
}
// The faces a spine's name can be set in: family, weight, and how large it stands against the spine's width.
const FACES = {
  literata: [READ, 400, 0.44], caslon: [`"Libre Caslon Condensed Variable", ${READ}`, 500, 0.64], grotesk: [UI, 500, 0.4],
  mono: [`"IBM Plex Mono", ui-monospace, monospace`, 400, 0.36], cardo: [`Cardo, ${READ}`, 400, 0.48], gothic: [`"League Gothic", ${UI}`, 400, 0.74],
};
const bright = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
/** The edges of the pages. */
function pages() {
  const [c, g] = sheet(256, 4);
  for (let x = 0; x < 256; x++) { const v = 196 + Math.random() * 40; g.fillStyle = `rgb(${v},${v - 6},${v - 22})`; g.fillRect(x, 0, 1, 4); }
  return c;
}
/** The board the books stand on: dark and polished. It lets their reflections through at their feet
    and closes over them toward the reader, so the reflection fades with height. */
function board() {
  const [c, g] = sheet(4, 256), fall = g.createLinearGradient(0, 0, 0, 256);
  fall.addColorStop(0, '#000'); fall.addColorStop(0.245, '#000'); fall.addColorStop(0.252, 'rgba(0,0,0,0.5)');
  fall.addColorStop(0.3, 'rgba(0,0,0,0.74)'); fall.addColorStop(0.38, 'rgba(0,0,0,0.9)'); fall.addColorStop(0.5, '#000');
  g.fillStyle = fall; g.fillRect(0, 0, 4, 256);
  return c;
}

/** A spine: the name running down it, the nation below, the mark at the foot. */
function spine(b, light) {
  const h = 1024, w = Math.max(40, Math.round(h * b.t / b.h)), [c, g] = sheet(w, h), ink = (draw) => stamp(g, light, draw, b);
  if (light) { g.fillStyle = MATT; g.fillRect(0, 0, w, h); } else {
    clothed(g, w, h, b.cloth);
    // The spine is rounded: darker toward both edges, a little light where it faces the lamp.
    const round = g.createLinearGradient(0, 0, w, 0);
    [[0, 'rgba(0,0,0,0.36)'], [0.17, 'rgba(0,0,0,0.07)'], [0.4, 'rgba(255,255,255,0.06)'], [0.8, 'rgba(0,0,0,0.09)'], [1, 'rgba(0,0,0,0.4)']].forEach(([at, c]) => round.addColorStop(at, c));
    g.fillStyle = round; g.fillRect(0, 0, w, h);
  }
  g.textBaseline = 'middle';
  const mark = Math.min(w * 0.5, 46), markTop = h - 58 - mark, head = 70;
  ink(() => { g.save(); g.translate((w - mark) / 2, markTop); g.scale(mark / 22, mark / 22); MARK.forEach((d) => g.fill(new Path2D(d))); g.restore(); });
  const small = clamp(w * 0.26, 15, 24);
  let end = markTop - 44;
  if (b.nation) {
    g.font = `500 ${small}px ${UI}`;
    g.save(); g.globalAlpha = light ? 1 : 0.78;
    ink(() => { g.save(); g.translate(w / 2, end); g.rotate(Math.PI / 2); g.textAlign = 'right'; g.fillText(b.nation, 0, 1); g.restore(); });
    g.restore();
    end -= g.measureText(b.nation).width + 40;
  }
  // The name, in the book's own face: as large as the spine's width and length allow, and centred across it by its own ink.
  const set = b.spine, [family, weight, share] = FACES[set.face] || FACES.literata, name = set.caps ? b.name.toUpperCase() : b.name;
  const face = (px) => { g.font = `${set.italic ? 'italic ' : ''}${weight} ${px}px ${family}`; g.letterSpacing = `${(set.track || 0) * px}px`; return g.measureText(name); };
  let size = clamp(w * share, 20, 78), q = face(size);
  if (q.width > end - head) { size *= (end - head) / q.width; q = face(size); }
  g.textBaseline = 'alphabetic';
  const from = set.place === 'middle' ? head + (end - head - q.width) / 2 : head, drop = (q.actualBoundingBoxAscent - q.actualBoundingBoxDescent) / 2;
  ink(() => { g.save(); g.translate(w / 2, from); g.rotate(Math.PI / 2); g.textAlign = 'left'; g.fillText(name, 0, drop); g.restore(); });
  g.letterSpacing = '0px';
  return c;
}

/** A cover: the key still set in as a plate, the name under it, the nation and the years at the foot.
    A series with no still has the name alone, set large. */
function cover(b, img, light) {
  const h = 1024, w = Math.round(h * RATIO), m = Math.round(w * 0.105), room = w - 2 * m, [c, g] = sheet(w, h), ink = (draw) => stamp(g, light, draw, b);
  if (light) { g.fillStyle = MATT; g.fillRect(0, 0, w, h); } else {
    clothed(g, w, h, b.cloth);
    // The hinge: the groove a hardback's cover folds along, beside the spine.
    const hinge = g.createLinearGradient(0, 0, w * 0.085, 0);
    [[0, 'rgba(0,0,0,0.26)'], [0.45, 'rgba(0,0,0,0.04)'], [0.6, 'rgba(0,0,0,0.3)'], [0.74, 'rgba(255,255,255,0.05)'], [1, 'rgba(0,0,0,0)']].forEach(([at, c]) => hinge.addColorStop(at, c));
    g.fillStyle = hinge; g.fillRect(0, 0, w * 0.085, h);
  }
  let y = Math.round(h * 0.1);
  if (img) {
    // The still keeps its own proportions; a tall one is made narrower, never cropped.
    const tall = img.naturalHeight / img.naturalWidth, ph = Math.min(room * tall, h * 0.46), pw = ph / tall;
    if (light) { g.fillStyle = PRINT; g.fillRect(m, y, pw, ph); } else {
      g.fillStyle = 'rgba(0,0,0,0.34)'; g.fillRect(m - 7, y - 7, pw + 14, ph + 14);
      g.drawImage(img, m, y, pw, ph);
    }
    b.plate = { x: m / w, y: y / h, w: pw / w, h: ph / h };
    y += ph + Math.round(h * 0.065);
  } else y = Math.round(h * 0.12);
  g.textBaseline = 'alphabetic';
  // The name on the cover is in the face its spine is set in.
  const set = b.spine, [family, weight, share] = FACES[set.face] || FACES.literata, name = set.caps ? b.name.toUpperCase() : b.name;
  let size = Math.round((img ? 84 : 128) * Math.min(1.4, share / 0.44)), lines;
  for (;;) {
    g.font = `${set.italic ? 'italic ' : ''}${family === READ ? 300 : weight} ${size}px ${family}`; g.letterSpacing = `${(set.track || 0) * size}px`;
    lines = [];
    for (const word of name.split(' ')) {
      const last = lines.at(-1);
      if (last != null && g.measureText(`${last} ${word}`).width <= room) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word);
    }
    if ((lines.length <= (img ? 3 : 5) && lines.every((l) => g.measureText(l).width <= room)) || size <= 34) break;
    size -= 4;
  }
  ink(() => lines.forEach((l, i) => g.fillText(l, m - size * 0.03, y + size * 0.8 + i * size * 1.1)));
  g.letterSpacing = '0px';
  const foot = h - m;
  if (!img) ink(() => { g.save(); g.translate(m, foot - 148); g.scale(3, 3); MARK.forEach((d) => g.fill(new Path2D(d))); g.restore(); });
  g.save(); g.globalAlpha = light ? 1 : 0.5; ink(() => g.fillRect(m, foot - 46, room, 1.5)); g.restore();
  g.font = `500 25px ${UI}`; g.globalAlpha = light ? 1 : 0.82;
  ink(() => {
    g.textAlign = 'left'; if (b.nation) g.fillText(b.nation, m, foot);
    g.textAlign = 'right'; g.fillText(b.years, w - m, foot);
  });
  return c;
}

/** A series' own cover: the picture as it was made, filling the board. One of other proportions is cut to fit, from the middle. */
function own(img) {
  const h = 1536, w = Math.round(h * RATIO), [c, g] = sheet(w, h), k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, (w - img.naturalWidth * k) / 2, (h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
  // Printed on cloth, as the drawn covers are: the weave shades the picture, and the hinge folds beside the spine.
  const tile = (src) => { const p = g.createPattern(src, 'repeat'); p.setTransform(new DOMMatrix().scale(h / CELLS / TILE)); return p; };
  g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.55; g.fillStyle = tile(threads); g.fillRect(0, 0, w, h); g.restore();
  const hinge = g.createLinearGradient(0, 0, w * 0.04, 0);
  [[0, 'rgba(0,0,0,0.26)'], [0.45, 'rgba(0,0,0,0.04)'], [0.6, 'rgba(0,0,0,0.3)'], [0.74, 'rgba(255,255,255,0.05)'], [1, 'rgba(0,0,0,0)']].forEach(([at, c]) => hinge.addColorStop(at, c));
  g.fillStyle = hinge; g.fillRect(0, 0, w * 0.04, h);
  return c;
}
/** The relief under such a cover: the weave, with the hinge's groove cut into it. */
function ownRelief(w, h) {
  const [c, g] = sheet(w, h), p = g.createPattern(relief, 'repeat'); p.setTransform(new DOMMatrix().scale(h / CELLS / TILE));
  g.fillStyle = p; g.fillRect(0, 0, w, h);
  const groove = g.createLinearGradient(0, 0, w * 0.04, 0);
  [[0, 'rgba(128,128,128,0)'], [0.3, 'rgba(190,190,190,0.9)'], [0.6, 'rgba(20,20,20,0.95)'], [0.8, 'rgba(128,128,128,0.8)'], [1, 'rgba(128,128,128,0)']].forEach(([at, col]) => groove.addColorStop(at, col));
  g.fillStyle = groove; g.fillRect(0, 0, w * 0.04, h);
  return c;
}

let live = null;

async function make(root, entrance) {
  const stage = root.querySelector('.stage'), canvas = stage.querySelector(':scope > canvas'), well = stage.querySelector('.well');
  const run = stage.querySelector('.run'), titles = [...run.children], ghost = stage.querySelector('.ghost');
  const backs = [...stage.querySelectorAll('.back i')];
  const field = (k) => stage.querySelector(`[data-f="${k}"]`);
  const books = JSON.parse(root.querySelector('#shelf-data').textContent), N = books.length;

  let renderer;
  try { renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  const sharpest = renderer.capabilities.getMaxAnisotropy();

  const done = new AbortController(), on = (el, ev, fn, opt) => el.addEventListener(ev, fn, { signal: done.signal, ...opt });
  let alive = true, dirty = true, tick = null, watch = null, idle = 0, step = 1 / 60;
  let bound = 0;   // where the shelf is going
  const pos = { f: 0 }, glow = { v: 0 };   // where the shelf is turned to, counted in books, and how far up the lamp is
  const wake = () => { dirty = true; };
  const tidy = [];
  const stop = () => {
    alive = false; done.abort(); if (tick) gsap.ticker.remove(tick); gsap.killTweensOf(books); gsap.killTweensOf(pos); watch?.disconnect(); clearTimeout(idle);
    clearTimeout(dim); tidy.forEach((t) => t.dispose()); renderer.dispose(); stage.classList.remove('lit'); stage.style.transform = '';
  };
  live = stop;

  // The title row is measured, so its face has to be in before the first frame.
  const type = getComputedStyle(titles[0]).fontFamily, names = books.map((b) => b.name).join(' ');
  await Promise.all([`300 80px ${READ}`, `400 40px ${READ}`, `500 24px ${UI}`].map((f) => document.fonts.load(f)).concat([`400 60px ${type}`, `italic 400 60px ${type}`].map((f) => document.fonts.load(f, names))));
  // Every book's ink, and the faces their spines are set in.
  books.forEach((b) => { b.spine ||= {}; b.ink = b.spine.ink || FOIL; b.foil = bright(b.ink) > 0.55; });
  const used = [...new Set(books.map((b) => b.spine.face || 'literata'))].flatMap((f) => [`${FACES[f][1]} 40px ${FACES[f][0]}`, `italic ${FACES[f][1]} 40px ${FACES[f][0]}`]);
  await Promise.all(used.map((f) => document.fonts.load(f, names + names.toUpperCase())));
  if (!alive) return null;

  // One lamp over the centre of the shelf, so the books at the edges fall away into the dark,
  // and a dim room around it for the foil lettering to catch.
  const scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, 0.1, 40);
  const room = new PMREMGenerator(renderer), air = room.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = air.texture; scene.environmentIntensity = 0; room.dispose(); tidy.push(air);
  const lamp = new SpotLight(0xfff6ea, 0, 0, 0.44, 1, 0);
  lamp.position.set(-1.7, 3.1, 5.8); lamp.target.position.set(0, 0.45, 0);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.bias = -0.0006; lamp.shadow.radius = 6;
  lamp.shadow.camera.near = 2; lamp.shadow.camera.far = 14;
  scene.add(lamp, lamp.target);

  const texture = (c, repeat, plain) => {
    const t = new CanvasTexture(c); t.colorSpace = repeat || plain ? '' : SRGBColorSpace; t.anisotropy = sharpest;
    if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(...repeat); }
    tidy.push(t); return t;
  };
  const material = (o) => { const m = new MeshStandardMaterial({ roughness: 0.93, metalness: 0, ...o }); tidy.push(m); return m; };
  // Bookcloth: matt, with the pale bloom woven cloth shows at a glancing angle.
  const fabric = (b, o) => {
    const m = new MeshPhysicalMaterial({ roughness: 0.95, metalness: 0, sheen: 0.22, sheenRoughness: 0.6, sheenColor: new Color(b.cloth).lerp(new Color('#ffffff'), 0.3), bumpMap: grain, bumpScale: BUMP, ...o });
    tidy.push(m); return m;
  };
  const stamped = (sheetOf) => { const t = texture(sheetOf, null, true); return { roughnessMap: t, metalnessMap: t, roughness: 1, metalness: 1 }; };
  if (!threads) [threads, relief] = weave();
  const plain = texture(threads, [CELLS * RATIO, CELLS]); plain.colorSpace = SRGBColorSpace;
  // The weave's relief, laid thread for thread over the shade drawn into each face. A spine is narrower, so it has its own count across.
  const grain = texture(relief, [CELLS * RATIO, CELLS]);
  const narrow = (b) => { const t = grain.clone(); t.repeat.set(Math.max(40, Math.round(1024 * b.t / b.h)) / TILE, CELLS); t.needsUpdate = true; tidy.push(t); return t; };
  const edgeMap = texture(pages()); edgeMap.wrapS = RepeatWrapping;
  const paper = material({ map: edgeMap, roughness: 1 });

  const dark = new MeshBasicMaterial({ map: texture(board()), color: 0x000000, transparent: true }); tidy.push(dark);
  const floor = new Mesh(new PlaneGeometry(60, 6), dark);
  floor.rotation.x = -Math.PI / 2; floor.position.z = 1.5;
  tidy.push(floor.geometry); scene.add(floor);
  // Everything on the shelf has a twin below the board: its reflection.
  const below = new Group(); below.scale.y = -1; scene.add(below);

  const meshes = [];
  books.forEach((b, i) => {
    b.w = b.h * RATIO; b.hov = 0; b.rise = 0; b.e = 0; b.x = 0;
    // Each face can give off a little of its own colour, which is how a book under the pointer brightens.
    b.cloth3 = fabric(b, { color: b.cloth, map: plain, emissive: b.cloth, emissiveMap: plain, emissiveIntensity: 0 });
    const face = texture(spine(b)), back = b.back = fabric(b, { map: face, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0, bumpMap: narrow(b), ...stamped(spine(b, true)) });
    const shape = new RoundedBoxGeometry(b.t, b.h, b.w, 3, 0.007); tidy.push(shape);
    const faces = [b.cloth3, b.cloth3, paper, paper, back, paper];
    b.mesh = new Mesh(shape, faces);
    b.mesh.castShadow = b.mesh.receiveShadow = true; b.mesh.userData.i = i;
    b.turn = new Group(); b.turn.position.set(0, b.h / 2, -b.w / 2); b.turn.add(b.mesh);
    b.outer = new Group(); b.outer.add(b.turn); scene.add(b.outer); meshes.push(b.mesh);
    b.turn2 = new Group(); b.turn2.position.copy(b.turn.position); b.turn2.add(new Mesh(shape, faces));
    b.outer2 = new Group(); b.outer2.add(b.turn2); below.add(b.outer2);
  });
  const pace = books.reduce((n, b) => n + b.t + SEAM, 0) / N;

  // A cover is drawn when its book comes near the centre and let go when it is far away.
  const dress = (b) => {
    if (b.cover || b.dressing) return;
    b.dressing = true;
    const wear = (sheetOf, how) => {
      const map = new CanvasTexture(sheetOf); map.colorSpace = SRGBColorSpace; map.anisotropy = sharpest;
      b.cover = new MeshPhysicalMaterial({ map, sheen: 0.22, sheenRoughness: 0.6, sheenColor: b.cloth3.sheenColor, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0, bumpMap: grain, bumpScale: BUMP, ...how });
      b.mesh.material[0] = b.cover; wake();
    };
    const load = (src, then, otherwise) => { const img = new Image(); img.onload = () => { if (alive) then(img); }; img.onerror = () => { if (alive) otherwise(); }; img.src = src; };
    // The drawn cover: cloth, the still as a plate, and foil that shines where the second sheet says it is stamped.
    const put = (img) => {
      const how = new CanvasTexture(cover(b, img, true)); how.anisotropy = sharpest;
      const face = cover(b, img), extra = { roughnessMap: how, metalnessMap: how, roughness: 1, metalness: 1 };
      // The plate is a print set into the cloth, so the weave stops at its edge: this cover has its own relief, flat under the picture.
      if (b.plate) {
        const [c, g] = sheet(face.width, face.height); g.fillStyle = g.createPattern(relief, 'repeat'); g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#808080'; g.fillRect(b.plate.x * c.width, b.plate.y * c.height, b.plate.w * c.width, b.plate.h * c.height);
        extra.bumpMap = new CanvasTexture(c); extra.bumpMap.anisotropy = sharpest;
      }
      wear(face, extra);
    };
    const drawn = () => (b.still ? load(b.still.src, put, () => put(null)) : put(null));
    // Its own cover, when the series has one: printed paper, matt all over. If the picture will not load, the drawn cover stands in.
    // The part of it that the series' picture is cut from is its plate: what travels when the book is opened.
    if (b.art) load(b.art, (img) => { const face = own(img), bump = new CanvasTexture(ownRelief(face.width, face.height)); bump.anisotropy = sharpest; wear(face, { roughness: 0.88, metalness: 0, sheen: 0, bumpMap: bump }); if (b.cut) b.plate = { x: b.cut[0], y: b.cut[1], w: b.cut[2], h: b.cut[3] }; }, drawn); else drawn();
  };
  const strip = (b) => { if (!b.cover) return; b.mesh.material[0] = b.cloth3; b.cover.map.dispose(); b.cover.roughnessMap?.dispose(); if (b.cover.bumpMap !== grain) b.cover.bumpMap?.dispose(); b.cover.dispose(); b.cover = null; b.dressing = false; };
  tidy.push({ dispose: () => books.forEach(strip) });

  // The stage: where the books stand on the screen, and how many pixels a unit of shelf is.
  let unit = 300, away = 4, edge = 0, reach = 4, focus = 0, shown = -1, f = 0, lit = 0, dim = 0, gone = 0, placed = false, behind = false, fv = 0;
  const eye = { x: 0, y: 0 }, aim = { x: 0, y: 0 };
  // The pointer: where it is, the book it is on (and where on that book), and the name it is on in the title row.
  const at = { x: 0, y: 0, in: false }, hot = { i: -1, x: 0, u: 0.5, v: 0.5 }, tilt = { x: 0, y: 0 };
  let called = -1, drag = null;
  const ray = new Raycaster(), point = new Vector2(), spot = new Vector3();
  const strike = (x, y) => {
    const r = canvas.getBoundingClientRect();
    point.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2);
    ray.setFromCamera(point, camera);
    return ray.intersectObjects(meshes, false)[0];
  };
  // Asked again on every drawn frame, so the book under a still pointer changes as the shelf moves.
  function feel() {
    const hit = at.in && !drag?.moved && strike(at.x, at.y), was = hot.i;
    hot.i = hit ? hit.object.userData.i : -1;
    if (hit) {
      const b = books[hot.i], p = b.mesh.worldToLocal(spot.copy(hit.point));
      hot.x = hit.point.x; hot.u = clamp(0.5 - p.z / b.w, 0, 1); hot.v = clamp(0.5 - p.y / b.h, 0, 1);
    }
    if ((was >= 0) !== (hot.i >= 0)) canvas.classList.toggle('over', hot.i >= 0);
  }
  function frame() {
    const w = stage.clientWidth, h = stage.clientHeight, room = well.getBoundingClientRect(), box = stage.getBoundingClientRect();
    renderer.setSize(w, h, false);
    const tan = Math.tan(FOV * Math.PI / 360), part = Math.min(0.64, 0.66 * (w / h) / RATIO, 0.84 * room.height / h), far = 1 / (part * 2 * tan);
    camera.aspect = w / h; camera.position.set(0, 0.5, far + FRONT); camera.lookAt(0, 0.5, 0);
    camera.setViewOffset(w, h, 0, Math.round(h / 2 - (room.top - box.top + room.height * 0.47)), w, h);
    camera.updateProjectionMatrix();
    unit = h / (2 * tan * (far + FRONT));
    away = far + FRONT;   // how far the eye is from the spines
    reach = w / unit / 2 + 0.5;   // half the screen in shelf units, and a book over
    tw = titles.map((t) => t.offsetWidth); tg = gap();
    // A name wider than the screen slides from end to end while its book is in focus.
    edge = Math.max(0, stage.querySelector('.at').getBoundingClientRect().left - box.left);   // the page's margin
    const fits = w - 2 * edge - 8;
    titles.forEach((t, i) => { const over = Math.max(0, (tw[i] - fits) / 2); t.classList.toggle('long', over > 0); t.style.setProperty('--over', `${over.toFixed(0)}px`); });
    wake();
  }

  // The shelf is a row with two ends, as on stripe.press (Kirin, 7 December 2026: "Don't make it endless, have edges").
  const around = (i) => i - f;
  // Things standing in a row, each with a width: where the middle of each is, counted from the middle of the one in focus,
  // and where the row's two ends are.
  const line = (width) => {
    const at = new Array(N);
    for (let i = 0, x = 0; i < N; i++) { if (i) x += (width(i - 1) + width(i)) / 2; at[i] = x; }
    const i0 = Math.min(N - 1, Math.floor(f)), k = f - i0, c = at[i0] + (k ? (at[i0 + 1] - at[i0]) * k : 0);
    for (let i = 0; i < N; i++) at[i] -= c;
    return { at, left: at[0] - width(0) / 2, right: at[N - 1] + width(N - 1) / 2, i0, k };
  };
  const gap = () => parseFloat(getComputedStyle(run).columnGap) || 60;
  let tw = [], tg = 60;

  function place() {
    // Where the row is shown is where it has been asked to be, unless that would mean moving faster than FAST. Then it follows
    // as a weight would (the same motion as `damp`, with its pull held to what FAST allows): from the speed it has, up to FAST on
    // a curve, and down to rest on a longer one, never past where it was asked to be. Once there it is on its place again.
    const want = hold(pos.f);
    if (!placed) { f = want; fv = 0; placed = true; }
    else if (!behind && Math.abs(want - f) <= FAST * step) { fv = (want - f) / step; f = want; }
    else {
      behind = true;
      const w = 2 / SOFT, x = w * step, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), off = clamp(f - want, -FAST * SOFT, FAST * SOFT), t = (fv + w * off) * step;
      let v = (fv - w * t) * e, next = f - off + (off + t) * e;
      // It gathers speed no faster than GATHER allows, so a move begins gently; slowing is left to the pull, which never overshoots.
      if (Math.abs(v) > Math.abs(fv) + GATHER * step) { v = fv + Math.sign(v - fv) * GATHER * step; next = f + v * step; }
      fv = v;
      if ((want > f) === (next > want)) { next = want; fv = 0; }
      f = next;
      if (Math.abs(want - f) < 0.001 && Math.abs(fv) < 0.02) { f = want; fv = 0; behind = false; } else wake();
    }
    feel();
    const facing = hot.i >= 0 && books[hot.i].e > 0.5;
    const tx = facing ? (hot.v - 0.5) * 2 * FACE[1] : 0, ty = facing ? (hot.u - 0.5) * 2 * FACE[0] : 0;
    if (damp(tilt, 'x', tx, 0.16, step) | damp(tilt, 'y', ty, 0.16, step)) wake();
    for (let i = 0; i < N; i++) {
      const b = books[i], d = Math.abs(around(i));
      b.e = ease(Math.max(0, 1 - d)); b.a = b.e * TURN;
      b.slot = b.t * Math.cos(b.a) + b.w * Math.sin(b.a) + 2 * GAP * b.e + SEAM;
    }
    // A row longer than the screen has its first book at the left margin when that book is in focus and its last at the right margin
    // when that one is, and moves evenly between, so the book in focus crosses the screen. A shorter row stands in the middle.
    // The focused cover stands nearer the eye than the spines and is turned a little, so its two edges are drawn at different depths:
    // where a point of the shelf lands on the screen, and where the shelf must be for the cover's edge to land on the margin.
    const cw = books[0].w * Math.sin(TURN) / 2, cz = books[0].w * Math.cos(TURN) / 2, room = Math.max(0, stage.clientWidth / 2 - edge) / unit;
    const lands = (x, z) => x * unit * away / (away - z), first = cw - room * (away - FRONT - cz) / away, last = room * (away - FRONT + cz) / away - cw;
    const row = line((i) => books[i].slot);
    focus = row.right - row.left <= last - first + 2 * cw ? -(row.left + row.right) / 2 : first + (last - first) * (N > 1 ? f / (N - 1) : 0.5);
    // The lamp stays over the book in focus.
    lamp.position.x = focus - 1.7; lamp.target.position.x = focus; lamp.target.updateMatrixWorld();
    row.at.forEach((x, i) => {
      const b = books[i], d = Math.abs(around(i)); x += focus; b.x = x;
      // Books left of the eye show their front covers through the gaps, so those are drawn as well as the ones near the focus.
      if (d < 3 || (x < 0.5 && x > -reach)) dress(b); else if (d > 12 && Math.abs(x) > reach + 1) strip(b);
      // The book under the pointer answers in full, the ones beside it by how near they stand. It comes quickly and goes slowly.
      let want = 0;
      if (hot.i === i || called === i) want = 1;
      else if (hot.i >= 0 && !facing) { const d = Math.max(0, Math.abs(x - hot.x) - b.t / 2) / REACH; if (d < 1) want = BESIDE * (1 - d) ** 2; }
      if (damp(b, 'hov', want, want > b.hov ? 0.13 : 0.3, step)) wake();
      const out = b.hov * (1 - b.e);
      b.outer.position.set(x, b.rise, b.e * (FRONT - b.t / 2 + b.w / 2) + out * PULL + b.hov * b.e * 0.05);
      b.outer.rotation.x = out * TIP + tilt.x * b.e;
      b.turn.rotation.y = -b.a + tilt.y * b.e;
      b.cloth3.emissiveIntensity = b.back.emissiveIntensity = b.hov * SHINE; if (b.cover) b.cover.emissiveIntensity = b.hov * SHINE * 0.5;
      b.outer2.position.copy(b.outer.position); b.outer2.rotation.x = b.outer.rotation.x; b.turn2.rotation.y = b.turn.rotation.y;
    });
    // The reader's pointer shifts the eye a little, so the shelf has depth to look into.
    const shifting = damp(eye, 'x', aim.x, 0.35, step) | damp(eye, 'y', aim.y, 0.35, step);
    camera.position.x = eye.x; camera.position.y = 0.5 + eye.y; camera.lookAt(eye.x * 0.35, 0.5 + eye.y * 0.35, 0);
    if (shifting) wake();

    // The title row is a row of its own: the focused name upright, starting where its book's cover starts, as far as the margins let it,
    // its neighbours dimmed and in italics.
    const half = stage.clientWidth / 2, names = line((i) => tw[i] + tg);
    const wide = tw[names.i0] + (names.k ? (tw[names.i0 + 1] - tw[names.i0]) * names.k : 0), give = half - edge - wide / 2;
    const over = give > 0 ? clamp(lands(focus - cw, FRONT + cz) + wide / 2, -give, give) : 0;
    names.at.forEach((x, i) => {
      x += over;
      const t = titles[i], e = books[i].e, seen = Math.abs(x) - tw[i] / 2 < half;
      if (seen !== t.seen) { t.seen = seen; t.style.visibility = seen ? '' : 'hidden'; }
      if (!seen) return;
      t.style.transform = `translate3d(${(half + x - tw[i] / 2).toFixed(1)}px,0,0)`;
      const k = e * 2 + books[i].hov;
      if (t.k !== k) { t.k = k; t.classList.toggle('on', e > 0.999); t.children[1].style.opacity = Math.max(0, (e - 0.4) / 0.6); t.children[0].style.opacity = (0.44 + 0.5 * books[i].hov) * Math.max(0, 1 - 1.7 * e); }
    });
    const now = Math.round(f) % N;
    if (now !== shown) show(now);
  }

  // The foot row: the book in focus, and where Read goes.
  function show(i) {
    const b = books[i]; shown = i;
    field('name').textContent = b.name;
    const who = field('nation'); who.replaceChildren();
    if (b.nation) { if (b.flag) { const img = new Image(); img.src = b.flag; img.alt = ''; who.append(img); } who.append(b.nation); }
    field('years').textContent = b.years;
    // A book with episodes still to come says how many are out of how many; one with nothing out has no words to count and nothing to read yet.
    field('count').textContent = b.planned > b.count ? `${b.count} OF ${b.planned} EPISODES` : `${b.count} ${b.count === 1 ? 'EPISODE' : 'EPISODES'}`;
    field('words').textContent = b.count ? `${b.words} WORDS` : '';
    field('read').href = b.href; field('read').textContent = b.count ? 'Read' : 'Coming Soon';
    // The room behind the shelf takes the colour of the focused book's still, once the shelf has stopped on it.
    clearTimeout(dim);
    dim = setTimeout(() => {
      if (!alive) return;
      // What opening this book needs, its page and its picture, is fetched while it stands in focus, so the opening starts at the press.
      if (!b.warm) { b.warm = true; if (b.still) new Image().src = b.still.full; document.head.append(Object.assign(document.createElement('link'), { rel: 'prefetch', href: b.href })); }
      backs[lit].classList.remove('on');
      if (!b.thumb) return;
      lit = 1 - lit; backs[lit].style.backgroundImage = `url("${b.thumb}")`; backs[lit].classList.add('on');
    }, 260);
  }

  tick = (time, delta) => {
    step = Math.min((delta || 16.7) / 1000, 1 / 30);   // the time since the last frame, never more than a slow frame's worth
    if (!dirty) return; dirty = false;
    if (gone >= 1) return;   // scrolled out of sight
    lamp.intensity = LAMP * glow.v * (1 - 0.8 * gone); scene.environmentIntensity = ROOM * glow.v * (1 - 0.8 * gone);
    place(); renderer.render(scene, camera);
  };
  // Scrolling down leaves the shelf behind: it falls back a little slower than the page, and its lamp goes down.
  const leave = () => {
    const was = gone; gone = clamp(scrollY / stage.clientHeight, 0, 1);
    if (was === gone) return;
    stage.style.transform = gone ? `translate3d(0,${(gone * stage.clientHeight * 0.3).toFixed(1)}px,0)` : '';
    stage.style.setProperty('--gone', gone.toFixed(3));
    wake();
  };
  on(window, 'scroll', leave, { passive: true });
  on(stage, 'pointermove', (ev) => {
    if (ev.pointerType !== 'mouse') return;
    aim.x = (ev.clientX / stage.clientWidth - 0.5) * 0.16; aim.y = (0.5 - ev.clientY / stage.clientHeight) * 0.08; wake();
  });
  on(stage, 'pointerleave', () => { aim.x = aim.y = 0; wake(); });

  // Travel: the shelf has its own place, apart from the page's scroll. Left alone, it settles with one book centred.
  const hold = (v) => clamp(v, 0, N - 1);   // the row has ends
  const keep = () => { pos.f = hold(pos.f); try { sessionStorage.setItem('aa:shelf', books[Math.round(pos.f) % N].id); } catch { /* private window */ } };
  // From rest the shelf gathers speed and then slows, longer for a longer way; already moving (a throw, a key held down) it only slows.
  const glide = (to, duration, moving = gsap.isTweening(pos)) => {
    gsap.killTweensOf(pos); bound = to = hold(to);
    gsap.to(pos, { f: to, duration: duration ?? 0.58 + 0.17 * Math.sqrt(Math.abs(to - pos.f)), ease: moving ? 'power3.out' : sweep, onUpdate: wake, onComplete: keep });
  };
  const go = (i) => glide(i);
  const settle = () => { if (!drag) glide(Math.round(pos.f), 0.5); };
  const seen = () => scrollY < stage.clientHeight * 0.5;

  const pick = (ev) => { const hit = strike(ev.clientX, ev.clientY); return hit ? hit.object.userData.i : -1; };
  on(canvas, 'pointerdown', (ev) => { if (!ev.button) drag = { x: ev.clientX, from: pos.f, id: ev.pointerId, moved: false, last: ev.clientX, when: ev.timeStamp, speed: 0 }; });
  on(canvas, 'pointermove', (ev) => { if (ev.pointerType !== 'mouse') return; at.x = ev.clientX; at.y = ev.clientY; at.in = true; wake(); });
  on(canvas, 'pointerleave', () => { at.in = false; wake(); });
  on(window, 'pointermove', (ev) => {
    if (!drag) return;
    const dx = ev.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 6) { drag.moved = true; canvas.setPointerCapture(drag.id); canvas.classList.add('held'); gsap.killTweensOf(pos); clearTimeout(idle); }
    if (!drag.moved) return;
    // Its speed at the moment of letting go, in books a millisecond, is how far it is thrown.
    const dt = Math.max(1, ev.timeStamp - drag.when), now = -(ev.clientX - drag.last) / (pace * unit) / dt;
    drag.speed += (now - drag.speed) * 0.5; drag.last = ev.clientX; drag.when = ev.timeStamp;
    pos.f = hold(drag.from - dx / (pace * unit)); wake();
  });
  const release = (ev) => {
    if (!drag) return;
    const was = drag; drag = null; canvas.classList.remove('held');
    if (was.moved) {
      const thrown = ev.timeStamp - was.when < 80 ? clamp(was.speed * 260, -7, 7) : 0;
      return glide(Math.round(pos.f + thrown), 0.5 + Math.min(0.7, Math.abs(thrown) * 0.1), thrown !== 0);
    }
    if (ev.type === 'pointercancel') return settle();
    const i = pick(ev);
    if (i >= 0) i === Math.round(f) % N ? open(i) : go(i);
  };
  on(window, 'pointerup', release); on(window, 'pointercancel', release);
  // A sideways wheel or swipe turns the shelf; an upright one is the page's, and is left alone.
  on(stage, 'wheel', (ev) => {
    if (Math.abs(ev.deltaX) <= Math.abs(ev.deltaY)) return;
    ev.preventDefault(); ev.stopPropagation();
    // It may ask no further ahead of what is shown than LEAD: a hard swipe moves the row at its fastest and no further than it was pushed.
    gsap.killTweensOf(pos); pos.f = hold(clamp(pos.f + ev.deltaX / (pace * unit), f - LEAD, f + LEAD)); wake();
    clearTimeout(idle); idle = setTimeout(settle, 140);
  }, { passive: false });
  on(document, 'keydown', (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || !seen()) return;
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
    // A key pressed while the shelf is still moving counts from where it is going, so quick presses are not lost.
    ev.preventDefault(); go((gsap.isTweening(pos) ? bound : Math.round(pos.f)) + (ev.key === 'ArrowRight' ? 1 : -1));
  });
  on(run, 'click', (ev) => { const t = ev.target.closest('.t'); if (t) go(titles.indexOf(t)); });
  on(run, 'pointerover', (ev) => { const t = ev.pointerType === 'mouse' && ev.target.closest('.t'); called = t ? titles.indexOf(t) : -1; wake(); });
  on(run, 'pointerout', (ev) => { if (!ev.relatedTarget?.closest?.('.t')) { called = -1; wake(); } });
  // The series ledger under the shelf is what the keyboard walks: the shelf follows it.
  const rows = [...document.querySelectorAll('main .fallback a.row')];
  rows.forEach((row) => { const i = books.findIndex((b) => b.href === row.getAttribute('href')); if (i >= 0) on(row, 'focus', () => go(i)); });

  // Opening a book: the picture on its cover is the one its page opens on, so it comes off the cover and grows into that page's
  // top (the page change itself is in global.css, "opening a book"). What travels is the part of the picture the page will
  // show, cut to the proportions of the page's picture, so on the way it only grows: it is never squeezed and never cut again.
  let opening = false;
  async function open(i) {
    const b = books[i];
    if (opening) return;
    if (!(b.plate && b.cover && b.still && document.startViewTransition)) return navigate(b.href);
    opening = true;
    const corner = (u, v) => {
      const q = b.mesh.localToWorld(new Vector3(b.t / 2, (0.5 - v) * b.h, (0.5 - u) * b.w)).project(camera);
      return [(q.x + 1) / 2 * stage.clientWidth, (1 - q.y) / 2 * stage.clientHeight];
    };
    const [l, t] = corner(b.plate.x, b.plate.y), [r, u] = corner(b.plate.x + b.plate.w, b.plate.y + b.plate.h);
    // The proportions of a page's picture, read from the rule that sets them.
    const probe = Object.assign(document.createElement('div'), { className: 'cover' });
    probe.style.cssText = 'position: absolute; inset: 0 0 auto 0; visibility: hidden; pointer-events: none;';
    document.body.append(probe);
    const to = probe.offsetWidth / (probe.offsetHeight || 1); probe.remove();
    const w = Math.min(r - l, (u - t) * to), h = w / to;
    Object.assign(ghost.style, { width: `${w}px`, height: `${h}px`, transform: `translate(${(l + r - w) / 2}px, ${(t + u - h) / 2}px)` });
    ghost.src = b.still.full; ghost.hidden = false;
    try { await ghost.decode(); } catch { /* it travels as it is */ }
    // The press is answered at once: the picture comes up on the cover, flat and unlit, and then the page changes.
    const root = document.documentElement, mark = [];
    const name = (el, as) => { if (el) { el.style.viewTransitionName = as; mark.push(el); } };
    ghost.classList.add('on'); name(ghost, 'book'); name(document.querySelector('.bar'), 'bar'); root.dataset.open = 'book';
    // The page it opens: its picture takes the travelling one's name, and its name and facts stand over that picture.
    document.addEventListener('astro:after-swap', () => {
      const page = document.querySelector('main > .cover');
      root.dataset.open = 'book'; name(page, 'book'); name(page?.nextElementSibling, 'book-head'); name(document.querySelector('.bar'), 'bar');
      page?.querySelector('img')?.setAttribute('decoding', 'sync');
    }, { once: true });
    document.addEventListener('astro:before-swap', (ev) => {
      const done = () => { delete root.dataset.open; mark.forEach((el) => { el.style.viewTransitionName = ''; }); };
      ev.viewTransition?.finished ? ev.viewTransition.finished.then(done, done) : done();
    }, { once: true });
    await new Promise((r) => setTimeout(r, 170));
    navigate(b.href);
  }
  on(field('read'), 'click', (ev) => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return; ev.preventDefault(); open(shown); });

  watch = new ResizeObserver(frame);
  watch.observe(stage);
  // A link to the shelf can name a book: /#nichirin opens on it. Otherwise it opens where this visit left it.
  let kept = ''; try { kept = sessionStorage.getItem('aa:shelf') || ''; } catch { /* private window */ }
  const named = books.findIndex((b) => b.id === location.hash.slice(1)), left = books.findIndex((b) => b.id === kept);
  pos.f = named >= 0 ? named : left >= 0 ? left : Math.floor(N / 2);   // the middle book, the most important, unless one is named or remembered
  frame(); leave(); place();
  const standing = books.filter((b) => Math.abs(b.x) < reach).sort((a, b) => a.x - b.x);
  if (entrance) {
    // The page is finished before the black fades off it (intro.js; Kirin, 11 December 2026: "Why doesn't the thing just open with the
    // page already loaded actually"): the lamp is up, the books are on the board, the titles and the facts are in. It is drawn from now,
    // so the shaders are compiled and the pictures are on the books, and the loading screen is the wait.
    glow.v = 1; standing.forEach((b) => { b.rise = 0; });
    gsap.ticker.add(tick);
    stage.classList.add('lit');
    // The covers near the middle, which are being fetched, have to be on the books (a few seconds at most). The bar is how many of them are:
    // the Atlas's, which counts its tiles. The titles fade in over the entrance's own minimum and delay, so they are in when it lifts.
    const dressing = () => books.filter((b) => b.dressing && !b.cover).length, wanted = dressing() || 1;
    for (const t0 = performance.now(); alive && performance.now() - t0 < 3000 && dressing();) { entrance.progress(1 - dressing() / wanted); await new Promise((r) => setTimeout(r, 40)); }
    if (!alive) return null;
    entrance.ready();
    return stop;
  } else {
    // The one entrance: the lamp comes up and the books in view settle onto the board, left to right.
    standing.forEach((b, k) => {
      b.rise = 0.16;
      gsap.to(b, { rise: 0, duration: 1.2, ease: 'power3.out', delay: 0.05 + k * 0.035, onUpdate: wake });
    });
    gsap.to(glow, { v: 1, duration: 1.6, ease: 'power2.out', onUpdate: wake });
    tidy.push({ dispose: () => gsap.killTweensOf(glow) });
    gsap.ticker.add(tick);
  }
  stage.classList.add('lit');
  return stop;
}

let turn = 0, entranceNow = null;
async function start() {
  const mine = ++turn;
  live?.(); live = null;
  const root = document.getElementById('shelf'), html = document.documentElement;
  html.classList.remove('no-shelf');
  const entrance = entranceNow = intro();
  if (!root) return;
  const made = !still() && await make(root, entrance).catch((e) => { console.error(e); return null; });
  if (mine !== turn || made) { if (mine !== turn) entrance?.abort(); return; }
  // Where the shelf is not drawn (motion is reduced, or no WebGL) the entrance still plays, and opens on the page as it is.
  if (still()) entrance?.ready(); else entrance?.abort();
  // No WebGL, or reduced motion: the series ledger is the page.
  live?.(); live = null; html.classList.add('no-shelf');
}
document.addEventListener('astro:page-load', start);
document.addEventListener('astro:before-swap', () => { turn++; live?.(); live = null; entranceNow?.abort(); entranceNow = null; });
