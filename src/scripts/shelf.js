// The shelf (DESIGN.md section 2): every series as a clothbound book, drawn over the series ledger.
// It is moved sideways by hand; the book at the centre turns from spine to cover. Scrolling the page leaves it behind.
import { WebGLRenderer, Scene, PerspectiveCamera, SpotLight, Mesh, Group, PlaneGeometry, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, CanvasTexture,
  SRGBColorSpace, RepeatWrapping, Raycaster, Vector2, Vector3, PMREMGenerator, Color } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { navigate } from 'astro:transitions/client';
import { still } from './site.js';

const FOV = 32;
const RATIO = 0.69;     // a cover's width over its height
const FRONT = 0.36;     // how far in front of the spines the focused cover stands
const TURN = 84 * Math.PI / 180;   // how far it turns: not quite square to the reader, so its depth still shows
const GAP = 0.012;      // the extra room its neighbours give it, each side
const SEAM = 0.046;     // the gap between one book and the next: each stands apart, so its side shows
const FOIL = '#efe4c8';
// A second sheet under each face says how the surface takes light: green is roughness, blue is metal.
const MATT = 'rgb(0,238,0)', STAMPED = 'rgb(0,92,150)', PRINT = 'rgb(0,165,0)';
const LAMP = 3.4, ROOM = 0.22;
const CELLS = 16;       // weave tiles down a face
// Under the pointer: how far a spine comes forward and tips out, how far along the row its neighbours follow,
// how much brighter it gets, and how far the focused cover turns to face the pointer.
const PULL = 0.15, TIP = 0.1, REACH = 0.2, BESIDE = 0.55, SHINE = 0.34, FACE = [0.13, 0.075];
const MARK = ['M1 1h4.4v20H1zM7.2 4.4h5.6V21H7.2z', 'm15 3.4 4.3-1.1L22 20l-4.3 1.1z'];
const READ = '"Literata Variable", Georgia, serif', UI = '"Neue Montreal", Helvetica, Arial, sans-serif';

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (t) => t * t * (3 - 2 * t);

/** The cloth's weave: one thread over, one under, laid over the cloth's colour. */
function weave() {
  const [c, g] = sheet(64, 64);
  for (let y = 0; y < 64; y += 2) for (let x = 0; x < 64; x += 2) {
    const v = (((x + y) / 2) % 2 ? 214 : 255) - Math.random() * 22;
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 2, 2);
  }
  return c;
}
let threads = null;
/** Cloth: the colour, then the weave over it. */
function clothed(g, w, h, colour) {
  g.fillStyle = colour; g.fillRect(0, 0, w, h);
  g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(threads, 'repeat'); g.fillRect(0, 0, w, h); g.restore();
}
/** Lettering stamped into the cloth: a shadow where it is pressed in, then the foil. */
function stamp(g, light, draw) {
  if (!light) { g.save(); g.fillStyle = 'rgba(0,0,0,0.38)'; g.translate(0, 1.6); draw(); g.restore(); }
  g.fillStyle = light ? STAMPED : FOIL; draw();
}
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
  const h = 1024, w = Math.max(40, Math.round(h * b.t / b.h)), [c, g] = sheet(w, h);
  if (light) { g.fillStyle = MATT; g.fillRect(0, 0, w, h); } else {
    clothed(g, w, h, b.cloth);
    // The spine is rounded: darker toward both edges, a little light where it faces the lamp.
    const round = g.createLinearGradient(0, 0, w, 0);
    [[0, 'rgba(0,0,0,0.36)'], [0.17, 'rgba(0,0,0,0.07)'], [0.4, 'rgba(255,255,255,0.06)'], [0.8, 'rgba(0,0,0,0.09)'], [1, 'rgba(0,0,0,0.4)']].forEach(([at, c]) => round.addColorStop(at, c));
    g.fillStyle = round; g.fillRect(0, 0, w, h);
  }
  g.textBaseline = 'middle';
  const mark = Math.min(w * 0.5, 46), markTop = h - 58 - mark, head = 70;
  stamp(g, light, () => { g.save(); g.translate((w - mark) / 2, markTop); g.scale(mark / 22, mark / 22); MARK.forEach((d) => g.fill(new Path2D(d))); g.restore(); });
  const small = clamp(w * 0.26, 15, 24);
  let end = markTop - 44;
  if (b.nation) {
    g.font = `500 ${small}px ${UI}`;
    g.save(); g.globalAlpha = light ? 1 : 0.78;
    stamp(g, light, () => { g.save(); g.translate(w / 2, end); g.rotate(Math.PI / 2); g.textAlign = 'right'; g.fillText(b.nation, 0, 1); g.restore(); });
    g.restore();
    end -= g.measureText(b.nation).width + 40;
  }
  let size = clamp(w * 0.44, 20, 56);
  g.font = `400 ${size}px ${READ}`;
  const wide = g.measureText(b.name).width;
  if (wide > end - head) { size *= (end - head) / wide; g.font = `400 ${size}px ${READ}`; }
  stamp(g, light, () => { g.save(); g.translate(w / 2, head); g.rotate(Math.PI / 2); g.fillText(b.name, 0, size * 0.04); g.restore(); });
  return c;
}

/** A cover: the key still set in as a plate, the name under it, the nation and the years at the foot.
    A series with no still has the name alone, set large. */
function cover(b, img, light) {
  const h = 1024, w = Math.round(h * RATIO), m = Math.round(w * 0.105), room = w - 2 * m, [c, g] = sheet(w, h);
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
  let size = img ? 84 : 128, lines;
  for (;;) {
    g.font = `300 ${size}px ${READ}`;
    lines = [];
    for (const word of b.name.split(' ')) {
      const last = lines.at(-1);
      if (last != null && g.measureText(`${last} ${word}`).width <= room) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word);
    }
    if ((lines.length <= (img ? 3 : 5) && lines.every((l) => g.measureText(l).width <= room)) || size <= 34) break;
    size -= 4;
  }
  stamp(g, light, () => lines.forEach((l, i) => g.fillText(l, m - size * 0.03, y + size * 0.8 + i * size * 1.1)));
  const foot = h - m;
  if (!img) stamp(g, light, () => { g.save(); g.translate(m, foot - 148); g.scale(3, 3); MARK.forEach((d) => g.fill(new Path2D(d))); g.restore(); });
  g.save(); g.globalAlpha = light ? 1 : 0.5; stamp(g, light, () => g.fillRect(m, foot - 46, room, 1.5)); g.restore();
  g.font = `500 25px ${UI}`; g.globalAlpha = light ? 1 : 0.82;
  stamp(g, light, () => {
    g.textAlign = 'left'; if (b.nation) g.fillText(b.nation, m, foot);
    g.textAlign = 'right'; g.fillText(b.years, w - m, foot);
  });
  return c;
}

let live = null;

async function make(root) {
  const stage = root.querySelector('.stage'), canvas = stage.querySelector(':scope > canvas'), well = stage.querySelector('.well');
  const run = stage.querySelector('.run'), titles = [...run.children], group = stage.querySelector('#shelf-group'), ghost = stage.querySelector('.ghost');
  const backs = [...stage.querySelectorAll('.back i')];
  const field = (k) => stage.querySelector(`[data-f="${k}"]`);
  const books = JSON.parse(root.querySelector('#shelf-data').textContent), N = books.length;

  let renderer;
  try { renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  const sharpest = renderer.capabilities.getMaxAnisotropy();

  const done = new AbortController(), on = (el, ev, fn, opt) => el.addEventListener(ev, fn, { signal: done.signal, ...opt });
  let alive = true, dirty = true, tick = null, watch = null, idle = 0;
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
    const m = new MeshPhysicalMaterial({ roughness: 0.95, metalness: 0, sheen: 0.22, sheenRoughness: 0.6, sheenColor: new Color(b.cloth).lerp(new Color('#ffffff'), 0.3), ...o });
    tidy.push(m); return m;
  };
  const stamped = (sheetOf) => { const t = texture(sheetOf, null, true); return { roughnessMap: t, metalnessMap: t, roughness: 1, metalness: 1 }; };
  threads = threads || weave();
  const plain = texture(threads, [CELLS * RATIO, CELLS]); plain.colorSpace = SRGBColorSpace;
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
    const face = texture(spine(b)), back = b.back = fabric(b, { map: face, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0, ...stamped(spine(b, true)) });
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
    const put = (img) => {
      if (!alive) return;
      const map = new CanvasTexture(cover(b, img)); map.colorSpace = SRGBColorSpace; map.anisotropy = sharpest;
      const how = new CanvasTexture(cover(b, img, true)); how.anisotropy = sharpest;
      b.cover = new MeshPhysicalMaterial({ map, roughnessMap: how, metalnessMap: how, roughness: 1, metalness: 1, sheen: 0.22, sheenRoughness: 0.6, sheenColor: b.cloth3.sheenColor,
        emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0 });
      b.mesh.material[0] = b.cover; wake();
    };
    if (!b.still) return put(null);
    const img = new Image(); img.onload = () => put(img); img.onerror = () => put(null); img.src = b.still.src;
  };
  const strip = (b) => { if (!b.cover) return; b.mesh.material[0] = b.cloth3; b.cover.map.dispose(); b.cover.roughnessMap.dispose(); b.cover.dispose(); b.cover = null; b.dressing = false; };
  tidy.push({ dispose: () => books.forEach(strip) });

  // The stage: where the books stand on the screen, and how many pixels a unit of shelf is.
  let unit = 300, shown = -1, f = 0, lit = 0, dim = 0, gone = 0;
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
    const tan = Math.tan(FOV * Math.PI / 360), part = Math.min(0.5, 0.66 * (w / h) / RATIO, 0.74 * room.height / h), far = 1 / (part * 2 * tan);
    camera.aspect = w / h; camera.position.set(0, 0.5, far + FRONT); camera.lookAt(0, 0.5, 0);
    camera.setViewOffset(w, h, 0, Math.round(h / 2 - (room.top - box.top + room.height * 0.45)), w, h);
    camera.updateProjectionMatrix();
    unit = h / (2 * tan * (far + FRONT));
    tw = titles.map((t) => t.offsetWidth); tg = gap();
    // A name wider than the screen slides from end to end while its book is in focus.
    const fits = w - 2 * parseFloat(getComputedStyle(group).marginLeft || 0) - 8;
    titles.forEach((t, i) => { const over = Math.max(0, (tw[i] - fits) / 2); t.classList.toggle('long', over > 0); t.style.setProperty('--over', `${over.toFixed(0)}px`); });
    wake();
  }

  // The shelf is a ring: the last book stands to the left of the first, so both sides are always full.
  // Each book's place is counted outward from the one at the centre.
  const around = (i) => { const d = i - f; return d - N * Math.round(d / N); };
  const ring = (width, set) => {
    const i0 = Math.floor(f), k = f - i0, right = Math.ceil((N - 1) / 2), left = N - 1 - right, at = new Array(N);
    at[i0] = 0;
    for (let n = 1, x = 0, last = i0; n <= right; n++) { const i = (i0 + n) % N; x += (width(last) + width(i)) / 2; at[i] = x; last = i; }
    for (let n = 1, x = 0, last = i0; n <= left; n++) { const i = (i0 - n + N * 2) % N; x -= (width(last) + width(i)) / 2; at[i] = x; last = i; }
    const mid = at[(i0 + 1) % N] * k;
    for (let i = 0; i < N; i++) set(i, at[i] - mid);
  };
  const gap = () => parseFloat(getComputedStyle(run).columnGap) || 60;
  let tw = [], tg = 60;

  function place() {
    f = wrap(pos.f);
    feel();
    const facing = hot.i >= 0 && books[hot.i].e > 0.5;
    const tx = facing ? (hot.v - 0.5) * 2 * FACE[1] : 0, ty = facing ? (hot.u - 0.5) * 2 * FACE[0] : 0;
    if (Math.abs(tx - tilt.x) + Math.abs(ty - tilt.y) > 0.0004) { tilt.x += (tx - tilt.x) * 0.16; tilt.y += (ty - tilt.y) * 0.16; wake(); }
    for (let i = 0; i < N; i++) {
      const b = books[i], d = Math.abs(around(i));
      b.e = ease(Math.max(0, 1 - d)); b.a = b.e * TURN;
      b.slot = b.t * Math.cos(b.a) + b.w * Math.sin(b.a) + 2 * GAP * b.e + SEAM;
      // Books left of the centre show their front covers through the gaps, so those are drawn further out.
      const side = around(i);
      if (side > -9 && side < 3) dress(b); else if (d > 12) strip(b);
    }
    ring((i) => books[i].slot, (i, x) => {
      const b = books[i]; b.x = x;
      // The book under the pointer answers in full, the ones beside it by how near they stand. It comes quickly and goes slowly.
      let want = 0;
      if (hot.i === i || called === i) want = 1;
      else if (hot.i >= 0 && !facing) { const d = Math.max(0, Math.abs(x - hot.x) - b.t / 2) / REACH; if (d < 1) want = BESIDE * (1 - d) ** 2; }
      const more = want - b.hov;
      if (Math.abs(more) > 0.002) { b.hov += more * (more > 0 ? 0.28 : 0.12); wake(); } else b.hov = want;
      const out = b.hov * (1 - b.e);
      b.outer.position.set(x, b.rise, b.e * (FRONT - b.t / 2 + b.w / 2) + out * PULL + b.hov * b.e * 0.05);
      b.outer.rotation.x = out * TIP + tilt.x * b.e;
      b.turn.rotation.y = -b.a + tilt.y * b.e;
      b.cloth3.emissiveIntensity = b.back.emissiveIntensity = b.hov * SHINE; if (b.cover) b.cover.emissiveIntensity = b.hov * SHINE * 0.5;
      b.outer2.position.copy(b.outer.position); b.outer2.rotation.x = b.outer.rotation.x; b.turn2.rotation.y = b.turn.rotation.y;
    });
    // The reader's pointer shifts the eye a little, so the shelf has depth to look into.
    eye.x += (aim.x - eye.x) * 0.08; eye.y += (aim.y - eye.y) * 0.08;
    camera.position.x = eye.x; camera.position.y = 0.5 + eye.y; camera.lookAt(eye.x * 0.35, 0.5 + eye.y * 0.35, 0);
    if (Math.abs(aim.x - eye.x) + Math.abs(aim.y - eye.y) > 0.0005) wake();

    // The title row rides the same ring: the focused name upright, its neighbours dimmed and in italics.
    const half = stage.clientWidth / 2;
    ring((i) => tw[i] + tg, (i, x) => {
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

  // The foot row: the book in focus, and where Read and Episodes go.
  function show(i) {
    const b = books[i]; shown = i;
    group.textContent = b.main ? 'Main Line' : 'All Series';
    field('name').textContent = b.name;
    const who = field('nation'); who.replaceChildren();
    if (b.nation) { if (b.flag) { const img = new Image(); img.src = b.flag; img.alt = ''; who.append(img); } who.append(b.nation); }
    field('years').textContent = b.years;
    field('count').textContent = `${b.count} ${b.count === 1 ? 'episode' : 'episodes'}`;
    let at = {}, last = -1;
    try { at = JSON.parse(localStorage.getItem('aa:at')) || {}; } catch { /* private window */ }
    b.episodes.forEach(([id], j) => { if (at[id] >= 0.97) last = j; });
    field('read').href = (b.episodes[last + 1] || b.episodes[0])[1];
    field('episodes').href = b.href;
    // The room behind the shelf takes the colour of the focused book's still, once the shelf has stopped on it.
    clearTimeout(dim);
    dim = setTimeout(() => {
      if (!alive) return;
      backs[lit].classList.remove('on');
      if (!b.thumb) return;
      lit = 1 - lit; backs[lit].style.backgroundImage = `url("${b.thumb}")`; backs[lit].classList.add('on');
    }, 260);
  }

  tick = () => {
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
  const wrap = (v) => ((v % N) + N) % N;
  const keep = () => { pos.f = wrap(pos.f); try { sessionStorage.setItem('aa:shelf', books[Math.round(pos.f) % N].id); } catch { /* private window */ } };
  const glide = (to, duration = 0.7) => { gsap.killTweensOf(pos); gsap.to(pos, { f: to, duration, ease: 'power3.out', onUpdate: wake, onComplete: keep }); };
  const go = (i) => { const d = i - pos.f; glide(pos.f + d - N * Math.round(d / N)); };   // the short way round the ring
  const settle = () => { if (!drag) glide(Math.round(pos.f), 0.45); };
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
    pos.f = drag.from - dx / (pace * unit); wake();
  });
  const release = (ev) => {
    if (!drag) return;
    const was = drag; drag = null; canvas.classList.remove('held');
    if (was.moved) {
      const thrown = ev.timeStamp - was.when < 80 ? clamp(was.speed * 260, -7, 7) : 0;
      return glide(Math.round(pos.f + thrown), 0.5 + Math.min(0.7, Math.abs(thrown) * 0.1));
    }
    if (ev.type === 'pointercancel') return settle();
    const i = pick(ev);
    if (i >= 0) i === Math.round(f) % N ? open(i, true) : go(i);
  };
  on(window, 'pointerup', release); on(window, 'pointercancel', release);
  // A sideways wheel or swipe turns the shelf; an upright one is the page's, and is left alone.
  on(stage, 'wheel', (ev) => {
    if (Math.abs(ev.deltaX) <= Math.abs(ev.deltaY)) return;
    ev.preventDefault(); ev.stopPropagation();
    gsap.killTweensOf(pos); pos.f += ev.deltaX / (pace * unit); wake();
    clearTimeout(idle); idle = setTimeout(settle, 140);
  }, { passive: false });
  on(document, 'keydown', (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || !seen()) return;
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
    ev.preventDefault(); go(Math.round(pos.f) + (ev.key === 'ArrowRight' ? 1 : -1));
  });
  on(run, 'click', (ev) => { const t = ev.target.closest('.t'); if (t) go(titles.indexOf(t)); });
  on(run, 'pointerover', (ev) => { const t = ev.pointerType === 'mouse' && ev.target.closest('.t'); called = t ? titles.indexOf(t) : -1; wake(); });
  on(run, 'pointerout', (ev) => { if (!ev.relatedTarget?.closest?.('.t')) { called = -1; wake(); } });
  // The series ledger under the shelf is what the keyboard walks: the shelf follows it.
  const rows = [...document.querySelectorAll('main .fallback a.row')];
  rows.forEach((row, i) => on(row, 'focus', () => go(i)));

  // Opening a book: the plate on its cover is the picture the series page opens on, so it travels there.
  function open(i, leave, name) {
    const b = books[i];
    if (b.plate && b.cover && document.startViewTransition) {
      const corner = (u, v) => {
        const q = b.mesh.localToWorld(new Vector3(b.t / 2, (0.5 - v) * b.h, (0.5 - u) * b.w)).project(camera);
        return [(q.x + 1) / 2 * stage.clientWidth, (1 - q.y) / 2 * stage.clientHeight];
      };
      const [l, t] = corner(b.plate.x, b.plate.y), [r, u] = corner(b.plate.x + b.plate.w, b.plate.y + b.plate.h);
      Object.assign(ghost.style, { width: `${r - l}px`, height: `${u - t}px`, transform: `translate(${l}px, ${t}px)`, viewTransitionName: name || `cover-${b.id}` });
      ghost.src = b.still.src; ghost.hidden = false;
    }
    if (leave) navigate(b.href);
  }
  on(field('episodes'), 'click', () => open(shown, false));
  // Read, when it opens the episode the plate was taken from: the plate becomes that episode's opening still.
  on(field('read'), 'click', () => { const b = books[shown]; if (b.plateOf && field('read').getAttribute('href') === b.plateOf[1]) open(shown, false, `still-${b.plateOf[0]}`); });

  watch = new ResizeObserver(frame);
  watch.observe(stage);
  // A link to the shelf can name a book: /#nichirin opens on it. Otherwise it opens where this visit left it.
  let kept = ''; try { kept = sessionStorage.getItem('aa:shelf') || ''; } catch { /* private window */ }
  const named = books.findIndex((b) => b.id === location.hash.slice(1)), left = books.findIndex((b) => b.id === kept);
  pos.f = Math.max(0, named >= 0 ? named : left);
  frame(); leave(); place();

  // The one entrance: the lamp comes up and the books in view settle onto the board, left to right.
  const reach = stage.clientWidth / unit / 2 + 0.4;
  books.filter((b) => Math.abs(b.x) < reach).sort((a, b) => a.x - b.x).forEach((b, k) => {
    b.rise = 0.16;
    gsap.to(b, { rise: 0, duration: 1.2, ease: 'power3.out', delay: 0.05 + k * 0.035, onUpdate: wake });
  });
  gsap.to(glow, { v: 1, duration: 1.6, ease: 'power2.out', onUpdate: wake });
  tidy.push({ dispose: () => gsap.killTweensOf(glow) });
  gsap.ticker.add(tick);
  stage.classList.add('lit');
  return stop;
}

let turn = 0;
async function start() {
  const mine = ++turn;
  live?.(); live = null;
  const root = document.getElementById('shelf'), html = document.documentElement;
  html.classList.remove('no-shelf');
  if (!root) return;
  const made = !still() && await make(root).catch((e) => { console.error(e); return null; });
  if (mine !== turn || made) return;
  // No WebGL, or reduced motion: the series ledger is the page.
  live?.(); live = null; html.classList.add('no-shelf');
}
document.addEventListener('astro:page-load', start);
document.addEventListener('astro:before-swap', () => { turn++; live?.(); live = null; });
