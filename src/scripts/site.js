// What every page shares: smooth scrolling, and a name too long for its place sliding on hover.
import Lenis from 'lenis';
import { navigate } from 'astro:transitions/client';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let lenis, watch;
function start() {
  if (!still() && !lenis) {
    lenis = new Lenis({ lerp: 0.12 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    window.lenis = lenis;
  }
  lenis?.resize();
  sized.disconnect();
  fit(document);
  // The footer's icons are as tall as the notice beside them, however it wraps.
  watch?.disconnect();
  const notice = document.querySelector('.foot .small p');
  if (notice) { watch = new ResizeObserver(() => notice.parentElement.style.setProperty('--tall', `${notice.offsetHeight}px`)); watch.observe(notice); }
}
// Each name is measured again whenever its place changes width: a window resized, a list shown that was put away.
const sized = new ResizeObserver((all) => all.forEach((one) => size(one.target)));
function size(name) {
  const over = name.firstElementChild.offsetWidth - name.clientWidth;
  name.classList.toggle('long', over > 0);
  name.style.setProperty('--slide', `${-(over + 32)}px`);
  // About 18px a second each way, with a rest at both ends.
  name.style.setProperty('--dur', `${Math.max(8, ((over + 32) / 18) * 2 / 0.72).toFixed(1)}s`);
}
function fit(root) {
  for (const name of root.querySelectorAll('.row .name, .cell .name')) { size(name); sized.observe(name); }
}
// A run of meetings is one row; pressing it shows the meetings in it, pressing again puts them away.
document.addEventListener('click', (ev) => {
  const set = ev.target.closest?.('.row.set');
  if (!set) return;
  const open = set.getAttribute('aria-expanded') !== 'true', rows = [...set.parentElement.querySelectorAll('.member')].filter((r) => r.dataset.in === set.dataset.set);
  set.setAttribute('aria-expanded', String(open));
  rows.forEach((r) => { r.hidden = !open; });
  if (open) { fit(set.parentElement); if (!still()) gsap.from(rows, { opacity: 0, y: -10, duration: 0.32, stagger: 0.04, ease: 'power2.out', clearProps: 'opacity,transform' }); }
  lenis?.resize();
});
document.addEventListener('astro:page-load', start);
// Into an episode, the picture that was pressed grows into its opening still. Only that one picture is named, at the press:
// a page with hundreds of named pictures has every one of them photographed before it can change.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const parts = (path) => path.slice(BASE.length).split('/').filter(Boolean);
document.addEventListener('astro:before-preparation', (ev) => {
  const shot = document.querySelector('.ep > .shot'), to = ev.to.pathname, episode = parts(to).length === 2;
  const link = ev.sourceElement?.closest?.('a') || [...document.querySelectorAll('.ep a.next')].find((a) => new URL(a.href).pathname === to);
  const from = episode && link && (link.matches('.next') ? link.querySelector('.frame') : link.matches('.reel .shot') ? link : link.querySelector('.pic'));
  // Leaving an episode by anything but its own still, the still goes out with the page.
  if (shot && (from || !episode)) shot.style.viewTransitionName = 'none';
  if (from) from.style.viewTransitionName = 'still';
});
// The next episode's still, pressed before it has opened, opens the rest of the way first.
document.addEventListener('click', (ev) => {
  const next = ev.target.closest?.('.ep a.next');
  if (!next || still() || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button) return;
  const read = (name, or) => { const v = parseFloat(getComputedStyle(next).getPropertyValue(name)); return Number.isNaN(v) ? or : v; };
  const at = { y: read('--in-y', 22), x: read('--in-x', 26) };
  if (at.y < 0.5) return;
  ev.preventDefault();
  const set = () => { next.style.setProperty('--in-y', `${at.y}%`); next.style.setProperty('--in-x', `${at.x}%`); };
  gsap.to(at, { x: 0, y: 0, duration: 0.55, ease: 'power2.inOut', onUpdate: set, onComplete: () => navigate(next.getAttribute('href')) });
}, true);
// The footer's button for the page you are on goes back to its top.
document.addEventListener('click', (ev) => {
  const here = ev.target.closest?.('.ways a[aria-current]');
  if (!here) return;
  ev.preventDefault(); lenis ? lenis.scrollTo(0, { duration: 1.1 }) : scrollTo({ top: 0, behavior: 'smooth' });
});
// A page's scroll-linked pieces belong to that page; the next one makes its own.
document.addEventListener('astro:before-swap', () => { ScrollTrigger.getAll().forEach((t) => t.kill()); lenis?.scrollTo(0, { immediate: true }); });
