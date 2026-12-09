// A face uploaded for one of the cast is cut to the frame every profile picture has (Kirin, 9 December 2026: "Make uploaded
// portraits automatically fitted to fit the standard zoom, but make an adjusting cropping page before it's finalized too"):
// a square with the face 46% of its side, its middle halfway across and 47% down (scripts/pictures.mjs, FRAME). It opens
// fitted, and is moved by dragging and sized by the wheel or the slider before it is taken.
//
// Where no face can be found (or the detector cannot be had), the square is the picture's width cut from its top, as
// scripts/pictures.mjs cuts one.

export const FRAME = { face: 0.46, x: 0.5, y: 0.47 };
const OUT = 640;

// The face is found by MediaPipe's face detector (Kirin, 9 December 2026: "Install it"), fetched the first time a face is
// uploaded: its program from jsDelivr at the version installed, its model from Google. Its box is the one the Mac's own
// face detection gives scripts/pictures.mjs, a little smaller: over the 26 pictures supplied on 9 December 2026 the Mac's was
// 1.02 times as tall (0.93 to 1.10), on the same middle to within 3% of the face. So it is grown by that before framing.
const TASKS = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
const AS_MAC = 1.02;
let detector = null;
/** Where the face is in a picture, { x, y, w, h } in its pixels as the Mac would give it, or null. */
async function findFace(bmp) {
  try {
    detector ||= (async () => {
      const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');
      return FaceDetector.createFromOptions(await FilesetResolver.forVisionTasks(TASKS), { baseOptions: { modelAssetPath: MODEL }, runningMode: 'IMAGE', minDetectionConfidence: 0.5 });
    })();
    const hits = (await detector).detect(bmp).detections;
    const best = hits.sort((a, b) => b.boundingBox.width * b.boundingBox.height - a.boundingBox.width * a.boundingBox.height)[0]?.boundingBox;
    if (!best) return null;
    const side = best.height * AS_MAC, cx = best.originX + best.width / 2, cy = best.originY + best.height / 2;
    return { x: cx - side / 2, y: cy - side / 2, w: side, h: side };
  } catch { detector = null; return null; }
}

/** The standard square for a picture { w, h } with a face, or the square from its top where there is none. */
export function fit(w, h, face) {
  if (!face) { const side = Math.min(w, h); return { x: (w - side) / 2, y: 0, side }; }
  const side = Math.min(face.h / FRAME.face, w, h), cx = face.x + face.w / 2, cy = face.y + face.h / 2;
  return clamp({ x: cx - FRAME.x * side, y: cy - FRAME.y * side, side }, w, h);
}
const clamp = (c, w, h) => { const side = Math.max(16, Math.min(c.side, w, h)); return { side, x: Math.max(0, Math.min(w - side, c.x)), y: Math.max(0, Math.min(h - side, c.y)) }; };

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; };

/**
 * Opens the cropping page for a picture file. Answers { blob, type } for the square as taken (640 wide, WebP where the
 * browser makes it), or null where it was left. `dialog` is the editor's own box (desk.js).
 */
export async function cropFace(file, dialog) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('Unreadable Image'); }
  const W = bmp.width, H = bmp.height, face = await findFace(bmp), auto = fit(W, H, face);
  let c = { ...auto };
  const url = URL.createObjectURL(file);
  const img = el('img', { src: url, alt: '', draggable: false });
  const view = el('div', { className: 'crop-view' }, img);
  const least = Math.max(16, Math.min(W, H) / 12), most = Math.min(W, H);
  // The slider runs from the whole picture to a twelfth of it, evenly by ratio.
  const zoom = el('input', { type: 'range', min: '0', max: '1000', step: '1' });
  zoom.setAttribute('aria-label', 'Zoom');
  const toSlider = (side) => String(Math.round((1000 * Math.log(most / side)) / Math.log(most / least || 2)));
  const fromSlider = (v) => most / Math.pow(most / least || 2, v / 1000);
  const draw = () => {
    const V = view.clientWidth || 360, k = V / c.side;
    Object.assign(img.style, { width: `${W * k}px`, height: `${H * k}px`, transform: `translate(${-c.x * k}px, ${-c.y * k}px)` });
    zoom.value = toSlider(c.side);
  };
  // Sizing keeps the point under the pointer (or the middle) where it is.
  const size = (side, at = { x: 0.5, y: 0.5 }) => {
    const px = c.x + at.x * c.side, py = c.y + at.y * c.side, s = Math.max(least, Math.min(most, side));
    c = clamp({ x: px - at.x * s, y: py - at.y * s, side: s }, W, H); draw();
  };
  zoom.oninput = () => size(fromSlider(+zoom.value));
  view.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = view.getBoundingClientRect();
    size(c.side * Math.exp(e.deltaY * 0.0015), { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  }, { passive: false });
  view.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); view.setPointerCapture(e.pointerId); view.classList.add('held');
    const from = { x: e.clientX, y: e.clientY, c: { ...c } }, k = c.side / view.clientWidth;
    const move = (ev) => { c = clamp({ ...from.c, x: from.c.x - (ev.clientX - from.x) * k, y: from.c.y - (ev.clientY - from.y) * k }, W, H); draw(); };
    const up = () => { view.removeEventListener('pointermove', move); view.removeEventListener('pointerup', up); view.removeEventListener('pointercancel', up); view.classList.remove('held'); };
    view.addEventListener('pointermove', move); view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  });
  view.tabIndex = 0;
  view.setAttribute('aria-label', 'Crop');
  view.addEventListener('keydown', (e) => {
    const step = c.side / 40, by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (by) { e.preventDefault(); c = clamp({ ...c, x: c.x + by[0], y: c.y + by[1] }, W, H); draw(); }
    else if (e.key === '+' || e.key === '=') size(c.side / 1.1);
    else if (e.key === '-') size(c.side * 1.1);
  });

  const reset = el('button', { type: 'button', textContent: 'Auto Fit' }), no = el('button', { type: 'button', textContent: 'Cancel' }), ok = el('button', { type: 'button', className: 'primary', textContent: 'Done' });
  const d = dialog('Crop Face', [el('p', { textContent: 'Crop Face' }), view, zoom, el('p', { className: 'ed-ask-row' }, reset, no, ok)], { cls: 'ed-crop', enter: () => ok.click() });
  reset.onclick = () => { c = { ...auto }; draw(); };
  no.onclick = () => d.shut(null);
  ok.onclick = async () => {
    const cv = el('canvas', { width: OUT, height: OUT }), side = Math.round(c.side);
    cv.getContext('2d').drawImage(bmp, Math.round(c.x), Math.round(c.y), side, side, 0, 0, OUT, OUT);
    let blob = await new Promise((done) => cv.toBlob(done, 'image/webp', 0.86));
    if (blob?.type !== 'image/webp') blob = await new Promise((done) => cv.toBlob(done, 'image/jpeg', 0.9));
    d.shut(blob ? { blob, type: blob.type } : null);
  };
  const ro = new ResizeObserver(draw);
  ro.observe(view);
  requestAnimationFrame(() => { draw(); view.focus(); });
  const out = await d.done;
  ro.disconnect(); URL.revokeObjectURL(url); bmp.close?.();
  return out;
}
