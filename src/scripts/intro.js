// The site's entrance, a loading screen (Kirin, 11 December 2026: "Acts as the loading screen, essentially"; "Make the animation play
// for opening the app from anywhere else but not switching between stuff"; 12 December: "It just needs to be as fast as the page
// loading itself, with a minimum", then "Copy the Atlas's animation again. No frame expand"). Opening the site on any page, at any
// address, the screen is black with the wordmark and a bar under it that fills as the page's own steps finish. It lasts as long as the
// page takes, never less than MIN_HOLD; once the page is ready it waits DELAY and fades into it, the page already finished behind the
// black. Moving from one page to another inside the site never plays it. It plays under reduced motion too. It is a full-screen veil, so
// it works on every page whatever its markup (src/layouts/Base.astro puts the `intro` class on the page before it is painted, and the
// markup and its style are the layout's). The Avium Atlas's (src/intro.ts) is the same.

// Seconds. A page slower than the layout's own timer is shown as it stands.
const MIN_HOLD = 1.0, DELAY = 0.35, FADE = 0.45;

let started = false, active = null, over = false;
/**
 * Starts the entrance and returns { ready, abort, progress }, or null where it is not being played. Called once, by the first thing
 * that wants it. The shelf (shelf.js) says when it is built; any other page is ready when its fonts, its load and its picture are.
 *   ready()     the page is finished, and the black may fade off it
 *   progress(p) how far the page is, 0 to 1; the bar only moves forward
 *   abort()     the entrance is over at once and the page is shown as it is
 */
export function intro() {
  if (started) return over ? null : active;
  started = true;
  const html = document.documentElement, ui = document.querySelector('.intro-ui');
  if (!html.classList.contains('intro') || !ui) { html.classList.remove('intro'); return null; }
  const mark = ui.querySelector('.logo img'), fill = ui.querySelector('.meter i');
  let ready, shown = 0;
  const progress = (p) => { if (!over && p > shown) { shown = Math.min(1, p); fill.style.transform = `scaleX(${shown})`; } };
  const built = new Promise((r) => { ready = r; });

  const finish = () => {
    if (over) return;
    over = true; active = null;
    ui.hidden = true; html.classList.remove('intro');
  };

  // A page that is not the shelf is ready when it has loaded: its fonts, and its first picture, a few seconds at most.
  if (!document.getElementById('shelf')) {
    const first = document.querySelector('.ep img.sharp, main img');
    let done = 0;
    const step = (p) => Promise.resolve(p).then(() => progress(++done / 3));
    Promise.race([
      Promise.all([step(document.fonts.ready), step(document.readyState === 'complete' ? 0 : new Promise((r) => addEventListener('load', r, { once: true }))), step(first?.decode?.().catch(() => {}))]),
      new Promise((r) => setTimeout(r, 3000)),
    ]).then(ready);
  }

  (async () => {
    // The wordmark is simply there, as soon as its picture is decoded.
    try { await mark.decode(); } catch { /* it is shown as it loads */ }
    mark.style.opacity = '1';
    await Promise.all([built, new Promise((r) => setTimeout(r, MIN_HOLD * 1000))]);
    if (over) return;
    progress(1);
    await new Promise((r) => setTimeout(r, DELAY * 1000));
    if (over) return;
    ui.style.transition = `opacity ${FADE}s ease`;
    ui.style.opacity = '0';
    setTimeout(finish, FADE * 1000);
  })();

  // If the page is never ready, or the visitor moves on, the entrance is over.
  const give = setTimeout(finish, 12000);
  document.addEventListener('astro:before-swap', () => { clearTimeout(give); finish(); }, { once: true });
  active = { ready, progress, abort: () => { clearTimeout(give); finish(); } };
  return active;
}
document.addEventListener('astro:page-load', () => { intro(); }, { once: true });
