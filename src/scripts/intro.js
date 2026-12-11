// The shelf's entrance (Kirin, 11 December 2026: "an expanding hero section. A short animated logo, followed by a short frame
// that grows into the hero section (the shelf). Smooth animations, smooth expand. Acts as the loading screen, essentially").
// On a page load of the front page the screen is black and the wordmark is drawn on; when the shelf is built, a hairline
// opens into a small frame with the shelf inside it, and the frame grows to fill the window while the books settle. The frame is
// the page's own clip, so what is shown is the real page, not a picture of it. It plays on a page load, never on a move within
// the site, and under reduced motion too (Kirin, 11 December 2026), where it opens on the series ledger, the page there being no
// shelf (src/pages/index.astro puts the `intro` class on the page before it is painted).
import { gsap } from 'gsap';

/**
 * Starts the wordmark at once and returns { ready, abort }, or null where the entrance is not being played.
 *   ready()  the page is built, finished, and can be shown: the frame opens on it
 *   abort()  the entrance is over at once and the page is shown as it is
 */
export function intro() {
  const html = document.documentElement, ui = document.querySelector('.intro-ui'), page = document.querySelector('main');
  if (!html.classList.contains('intro') || !ui || !page) { html.classList.remove('intro'); return null; }
  const logo = ui.querySelector('.logo'), mark = logo.querySelector('img'), frame = ui.querySelector('.frame'), bar = document.querySelector('.bar');
  let ready;
  const built = new Promise((r) => { ready = r; });
  let line = null, over = false;

  const finish = () => {
    if (over) return;
    over = true; line?.kill();
    gsap.killTweensOf([mark, logo, frame, bar]);
    page.style.clipPath = ''; ui.hidden = true; bar && gsap.set(bar, { clearProps: 'opacity' });
    html.classList.remove('intro');
  };

  // The frame is a window onto the top of the page: the size drives the frame's line and the page's clip, so the line round the
  // picture is always exactly its edge. (The page is taller than the window; the clip's foot is the rest of it.)
  const W = () => page.clientWidth, H = () => innerHeight;
  const box = { w: 0, h: 1, r: 4 };
  const apply = () => {
    const w = W(), h = H(), top = (h - box.h) / 2, side = (w - box.w) / 2, foot = Math.max(0, page.clientHeight - top - box.h);
    page.style.clipPath = `inset(${top}px ${side}px ${foot}px ${side}px round ${box.r}px)`;
    Object.assign(frame.style, { left: `${side}px`, top: `${top}px`, width: `${box.w}px`, height: `${box.h}px`, borderRadius: `${box.r}px` });
  };
  apply();
  scrollTo(0, 0);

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
    if (bar) line.fromTo(bar, { opacity: 0 }, { opacity: 1, duration: 0.7, ease: 'power1.out' }, 2.1);
  })();

  // If the page is never built, the entrance is over after a while.
  const give = setTimeout(finish, 12000);
  return { ready, abort: () => { clearTimeout(give); finish(); } };
}
