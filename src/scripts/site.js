// What every page shares: smooth scrolling, and a name too long for its place sliding on hover.
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let lenis;
function start() {
  if (!still() && !lenis) {
    lenis = new Lenis({ lerp: 0.12 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    window.lenis = lenis;
  }
  lenis?.resize();
  for (const name of document.querySelectorAll('.row .name, .cell .name')) {
    const over = name.firstElementChild.offsetWidth - name.clientWidth;
    name.classList.toggle('long', over > 0);
    name.style.setProperty('--slide', `${-(over + 32)}px`);
  }
}
document.addEventListener('astro:page-load', start);
// The footer's button for the page you are on goes back to its top.
document.addEventListener('click', (ev) => {
  const here = ev.target.closest?.('.ways a[aria-current]');
  if (!here) return;
  ev.preventDefault(); lenis ? lenis.scrollTo(0, { duration: 1.1 }) : scrollTo({ top: 0, behavior: 'smooth' });
});
// A page's scroll-linked pieces belong to that page; the next one makes its own.
document.addEventListener('astro:before-swap', () => { ScrollTrigger.getAll().forEach((t) => t.kill()); lenis?.scrollTo(0, { immediate: true }); });
