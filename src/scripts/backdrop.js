// The moving grounds behind four pages (DESIGN.md section 4): an element marked data-backdrop is given the one it names.
// Each is loaded only by the page that uses it, stops when it is out of sight, and is left out under reduced motion.
import { mount } from './backdrops/plain.js';
import { still } from './site.js';

const KINDS = {
  // The shelf: the lamp over it, as light in the air.
  rays: [() => import('./backdrops/rays.js'), { raysOrigin: 'top-center', raysColor: '#fff0da', lightSpread: 0.75, rayLength: 1.5, raySharpness: 0.3,
    glow: 0.3, haze: 0.45, atmosphere: 0, intensity: 0.75, raysSpeed: 0.5, mouseInfluence: 0.07, cursorShadow: false, clickPulse: false, opacity: 0.55 }, true],
  // The Compendium: the country in contour lines, rising under the pointer.
  topography: [() => import('./backdrops/topography.js'), { color: '#8792a6', lineCount: 20, lineWidth: 1, glow: 0.25, brightness: 0.75, fog: 0.5,
    speed: 0.15, opacity: 0.55, clickEffect: 'none', parallax: 0.3 }, true],
  // The Timeline: threads running the way the reel runs.
  threads: [() => import('./backdrops/threads.js'), { color: [1, 1, 1], angle: 6, speed: 0.35, lineCount: 70, brightness: 1, opacity: 0.32, enableMouseInteraction: true }, true],
  // The Editor: a halftone surface, like print, moving like cloth.
  pattern: [() => import('./backdrops/pattern.js'), { preset: 'silk', color: '#c9cfda', backgroundColor: '#000000', opacity: 0.5, fade: 'edges', cursorStrength: 0.4 }, false],
};

let live = [], turn = 0;
function clear() { turn++; live.splice(0).forEach((undo) => undo()); }
function start() {
  clear();
  if (still()) return;
  const mine = turn;
  for (const host of document.querySelectorAll('[data-backdrop]')) {
    const kind = KINDS[host.dataset.backdrop];
    if (!kind) continue;
    kind[0]().then((m) => { if (mine === turn && host.isConnected) { live.push(mount(m.default, host, kind[1], { ownCanvas: kind[2] })); host.classList.add('on'); } })
      .catch((e) => console.error(e));
  }
}
document.addEventListener('astro:page-load', start);
document.addEventListener('astro:before-swap', clear);
