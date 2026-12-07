// The timeline: the page's scroll scrubs the reel sideways; the year above it and the line on the axis follow.
import { still } from './site.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const RATE = 2;
let done = null;

function timeline() {
  done?.abort(); done = null;
  const root = document.getElementById('time');
  if (!root) return;
  done = new AbortController();
  const on = (el, ev, fn, opt) => el.addEventListener(ev, fn, { signal: done.signal, ...opt });
  const strip = root.querySelector('.strip'), reel = root.querySelector('.reel'), frames = [...reel.querySelectorAll('.cell')];
  const axis = root.querySelector('.axis'), now = axis.querySelector('.now'), digits = [...root.querySelectorAll('.year .d > span')];
  const at = frames.map((f) => +f.dataset.at), years = frames.map((f) => f.dataset.year);
  const scrub = !still();
  root.classList.toggle('scrub', scrub);

  let travel = 0, centres = [], shown = '', bent = [];
  const top = () => root.offsetTop;
  // Two pixels of reel for each pixel of scroll: the page is long enough as it is.
  const where = () => (scrub ? clamp((scrollY - top()) * RATE, 0, travel) : strip.scrollLeft);
  const jump = (x) => {
    x = clamp(x, 0, travel);
    if (!scrub) strip.scrollLeft = x; else if (window.lenis) window.lenis.scrollTo(top() + x / RATE, { immediate: true }); else scrollTo(0, top() + x / RATE);
  };
  const glide = (x) => {
    x = clamp(x, 0, travel);
    if (!scrub) strip.scrollTo({ left: x, behavior: 'smooth' }); else if (window.lenis) window.lenis.scrollTo(top() + x / RATE, { duration: 0.8, easing: (t) => 1 - (1 - t) ** 3 }); else scrollTo({ top: top() + x / RATE, behavior: 'smooth' });
  };
  // The frame nearest the centre of the screen.
  const near = (x) => {
    const c = x + strip.clientWidth / 2;
    let lo = 0, hi = centres.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (centres[mid] < c) lo = mid + 1; else hi = mid; }
    return lo > 0 && c - centres[lo - 1] < centres[lo] - c ? lo - 1 : lo;
  };
  function update() {
    const x = where();
    if (scrub) reel.style.transform = `translate3d(${-x}px,0,0)`;
    const c = x + strip.clientWidth / 2, i = near(x), j = clamp(c < centres[i] ? i - 1 : i + 1, 0, frames.length - 1);
    const k = j === i ? 0 : clamp((c - centres[i]) / (centres[j] - centres[i]), 0, 1);
    now.style.left = `${((at[i] + (at[j] - at[i]) * k) * 100).toFixed(3)}%`;
    // The edges of the screen: a frame crossing one is pressed thin toward the middle and dimmed.
    if (scrub) {
      const w = strip.clientWidth, zone = Math.min(280, w * 0.17), next = [];
      for (let n = Math.max(0, i - 9); n <= Math.min(frames.length - 1, i + 9); n++) {
        const cx = centres[n] - x, e = clamp(1 - Math.min(cx, w - cx) / zone, 0, 1);
        if (!e) continue;
        const f = frames[n]; next.push(f);
        f.style.transformOrigin = cx < w / 2 ? '100% 50%' : '0 50%';
        f.style.transform = `scaleX(${(1 - 0.34 * e * e).toFixed(3)})`;
        f.style.filter = `blur(${(2.4 * e * e).toFixed(2)}px) brightness(${(1 - 0.4 * e).toFixed(3)})`;
      }
      for (const f of bent) if (!next.includes(f)) { f.style.transform = ''; f.style.filter = ''; }
      bent = next;
    }
    if (years[i] !== shown) { shown = years[i]; digits.forEach((d, n) => { d.style.transform = `translateY(${-shown[n] * 10}%)`; }); }
  }
  function measure() {
    travel = Math.max(0, reel.scrollWidth - strip.clientWidth);
    root.style.setProperty('--travel', `${travel}px`);
    centres = frames.map((f) => f.parentElement.offsetLeft + f.offsetLeft + f.offsetWidth / 2);
    window.lenis?.resize();
    update();
  }
  const to = (i) => glide(centres[clamp(i, 0, frames.length - 1)] - strip.clientWidth / 2);

  on(window, 'scroll', update, { passive: true });
  on(strip, 'scroll', update, { passive: true });
  on(window, 'resize', measure);

  // Dragging the reel moves it; a drag is not a click on the frame under it.
  let drag = null, dragged = false;
  on(strip, 'pointerdown', (ev) => { if (!ev.button) { drag = { x: ev.clientX, from: where(), moved: false }; dragged = false; } });
  on(window, 'pointermove', (ev) => {
    if (!drag) return;
    const dx = ev.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 6) { drag.moved = dragged = true; root.classList.add('held'); }
    if (drag.moved) jump(drag.from - dx);
  });
  const release = () => { drag = null; root.classList.remove('held'); };
  on(window, 'pointerup', release); on(window, 'pointercancel', release);
  on(strip, 'click', (ev) => { if (dragged) { ev.preventDefault(); ev.stopPropagation(); dragged = false; } }, { capture: true });
  on(strip, 'dragstart', (ev) => ev.preventDefault());
  on(root, 'wheel', (ev) => { if (scrub && Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) { ev.preventDefault(); jump(where() + ev.deltaX); } }, { passive: false });

  // The axis: press or drag along it to go to that date.
  let seeking = false;
  const seek = (ev) => {
    const r = axis.getBoundingClientRect(), want = clamp((ev.clientX - r.left) / r.width, 0, 1);
    let i = at.findIndex((a) => a >= want);
    if (i < 0) i = frames.length - 1;
    if (i > 0 && want - at[i - 1] < at[i] - want) i--;
    jump(centres[i] - strip.clientWidth / 2);
  };
  on(axis, 'pointerdown', (ev) => { seeking = true; axis.setPointerCapture(ev.pointerId); seek(ev); });
  on(axis, 'pointermove', (ev) => { if (seeking) seek(ev); });
  on(axis, 'pointerup', () => { seeking = false; }); on(axis, 'pointercancel', () => { seeking = false; });

  on(document, 'keydown', (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft')) return;
    ev.preventDefault(); to(near(where()) + (ev.key === 'ArrowRight' ? 1 : -1));
  });

  measure();
  document.fonts.ready.then(() => done && !done.signal.aborted && measure());
}
document.addEventListener('astro:page-load', timeline);
document.addEventListener('astro:before-swap', () => { done?.abort(); done = null; });
