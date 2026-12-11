// The site's entrance (Kirin, 11 December 2026: "an expanding hero section. A short animated logo, followed by a short frame that
// grows into the hero section (the shelf). Smooth animations, smooth expand. Acts as the loading screen, essentially"; then "Make
// the animation play for opening the app from anywhere else but not switching between stuff").
// Opening the site on any page, at any address, the screen is black and the wordmark is drawn on; when the page is ready a
// hairline opens into a small frame and the frame grows to the window, and the page is there inside it, already finished. Moving
// from one page to another inside the site never plays it. It plays under reduced motion too. The black is a veil with a hole
// cut in it, so it works on every page whatever its markup (src/layouts/Base.astro puts the `intro` class on the page before it
// is painted, and the markup and its style are the layout's).
import { gsap } from 'gsap';

let started = false, active = null, over = false;
/**
 * Starts the wordmark and returns { ready, abort }, or null where the entrance is not being played. Called once, by the first
 * thing that wants it. The shelf (shelf.js) says when it is built; any other page is ready when its fonts, its load and its
 * picture are.
 *   ready()  the page is finished, and the frame may open on it
 *   abort()  the entrance is over at once and the page is shown as it is
 */
export function intro() {
  if (started) return over ? null : active;
  started = true;
  const html = document.documentElement, ui = document.querySelector('.intro-ui');
  if (!html.classList.contains('intro') || !ui) { html.classList.remove('intro'); return null; }
  const logo = ui.querySelector('.logo'), mark = logo.querySelector('img'), frame = ui.querySelector('.frame'), veil = ui.querySelector('.veil');
  let ready;
  const built = new Promise((r) => { ready = r; });
  let line = null;

  const finish = () => {
    if (over) return;
    over = true; active = null; line?.kill();
    gsap.killTweensOf([mark, logo, frame]);
    ui.hidden = true; html.classList.remove('intro');
  };

  // One size drives the frame's line and the hole in the veil, so the line is always exactly the hole's edge.
  const W = () => innerWidth, H = () => innerHeight;
  const box = { w: 0, h: 1, r: 4 };
  const apply = () => {
    const w = W(), h = H(), x = (w - box.w) / 2, y = (h - box.h) / 2, r = Math.max(0, Math.min(box.r, box.w / 2, box.h / 2));
    veil.style.clipPath = `path(evenodd, 'M0 0H${w}V${h}H0Z M${x + r} ${y}H${x + box.w - r}A${r} ${r} 0 0 1 ${x + box.w} ${y + r}V${y + box.h - r}A${r} ${r} 0 0 1 ${x + box.w - r} ${y + box.h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + box.h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z')`;
    Object.assign(frame.style, { left: `${x}px`, top: `${y}px`, width: `${box.w}px`, height: `${box.h}px`, borderRadius: `${r}px` });
  };
  apply();

  // A page that is not the shelf is ready when it has loaded: its fonts, and its first picture, a few seconds at most.
  if (!document.getElementById('shelf')) {
    const first = document.querySelector('.ep img.sharp, main img');
    Promise.race([
      Promise.all([document.fonts.ready, document.readyState === 'complete' ? 0 : new Promise((r) => addEventListener('load', r, { once: true })), first?.decode?.().catch(() => {})]),
      new Promise((r) => setTimeout(r, 3000)),
    ]).then(ready);
  }

  (async () => {
    // The wordmark is one picture, wiped on left to right under a single soft edge, so AVIUM and Anthology, which are not the same
    // height or weight, arrive together at one pace; it settles out of a slight blur and scale.
    try { await mark.decode(); } catch { /* it is shown as it loads */ }
    gsap.set(mark, { '--p': 0, opacity: 1, filter: 'blur(6px)', scale: 0.97, transformOrigin: '50% 50%' });
    const draw = gsap.timeline()
      .to(mark, { '--p': 114, duration: 1.35, ease: 'power2.inOut' }, 0.1)
      .to(mark, { filter: 'blur(0px)', scale: 1, duration: 1.2, ease: 'power2.out' }, 0.1);
    // It is never taken away before it has been seen whole, however quickly the page is built.
    await Promise.all([new Promise((r) => draw.eventCallback('onComplete', r)), built, new Promise((r) => setTimeout(r, 1800))]);
    if (over) return;

    const small = { w: Math.min(320, W() * 0.64), h: Math.min(200, H() * 0.3) };
    line = gsap.timeline({ onComplete: finish });
    // The wordmark goes, a hairline is drawn where it was, and opens into a small frame with the page in it.
    line.set(frame, { opacity: 1 }, 0.3)
      .to(logo, { opacity: 0, y: -10, duration: 0.45, ease: 'power2.in' }, 0)
      .to(box, { w: small.w, duration: 0.55, ease: 'expo.out', onUpdate: apply }, 0.3)
      .to(box, { h: small.h, duration: 0.6, ease: 'power3.inOut', onUpdate: apply }, 0.7)
    // It grows to the window. The page inside it is already finished (Kirin, 11 December 2026: "Why doesn't the thing just open with the
    // page already loaded actually"), so the frame is the only thing that moves and sets the pace of everything.
      .to(box, { w: W(), h: H(), r: 0, duration: 1.25, ease: 'power4.inOut', onUpdate: apply }, 1.4)
      .to(frame, { opacity: 0, duration: 0.5, ease: 'power1.in' }, 2.15);
  })();

  // If the page is never ready, or the visitor moves on, the entrance is over.
  const give = setTimeout(finish, 12000);
  document.addEventListener('astro:before-swap', () => { clearTimeout(give); finish(); }, { once: true });
  active = { ready, abort: () => { clearTimeout(give); finish(); } };
  return active;
}
document.addEventListener('astro:page-load', () => { intro(); }, { once: true });
