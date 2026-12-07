// Latest (DESIGN.md section 1): six stills in a row. Pressing one chooses it; pressing the chosen one opens it.
let live = null;

function make(root) {
  const reel = root.querySelector('.reel'), shots = [...root.querySelectorAll('.shot')], ones = [...root.querySelectorAll('.one')];
  const count = root.querySelector('[data-count]'), steps = [...root.querySelectorAll('[data-step]')], n = shots.length;
  const done = new AbortController(), on = (el, ev, fn, opt) => el.addEventListener(ev, fn, { signal: done.signal, ...opt });
  let at = 0, drag = null, dragged = false, turned = 0, busy = 0;

  // The chosen still stands at the left edge of the page; at the end of the row, the last one stands at the right edge.
  const rest = () => Math.min(shots[at].parentElement.offsetLeft, Math.max(0, reel.scrollWidth - reel.parentElement.clientWidth));
  const lay = (extra = 0) => { reel.style.transform = `translate3d(${(extra - rest()).toFixed(1)}px,0,0)`; };
  function choose(i) {
    i = Math.min(n - 1, Math.max(0, i));
    if (i !== at) {
      at = i;
      shots.forEach((s, k) => s.classList.toggle('on', k === i));
      ones.forEach((o, k) => { o.classList.toggle('on', k === i); o.inert = k !== i; });
      count.textContent = `${i + 1} / ${n}`;
      steps[0].disabled = i === 0; steps[1].disabled = i === n - 1;
    }
    lay();
  }
  // The chosen still is the picture its episode opens on, so it travels there.
  const carry = () => { const img = shots[at].querySelector('img'); if (img) img.style.viewTransitionName = `still-${shots[at].dataset.key}`; };

  shots.forEach((shot, i) => on(shot, 'click', (ev) => {
    if (dragged) { dragged = false; return ev.preventDefault(); }
    if (i === at) return carry();
    ev.preventDefault(); choose(i);
  }));
  ones.forEach((one) => { const read = one.querySelector('.read'); if (read) on(read, 'click', carry); });
  steps.forEach((b) => on(b, 'click', () => choose(at + Number(b.dataset.step))));

  on(reel, 'pointerdown', (ev) => { if (!ev.button) { drag = { x: ev.clientX, id: ev.pointerId, moved: false }; dragged = false; } });
  on(window, 'pointermove', (ev) => {
    if (!drag) return;
    const dx = ev.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 8) { drag.moved = true; reel.setPointerCapture(drag.id); reel.classList.add('held'); }
    // Past either end it follows the hand by a third.
    if (drag.moved) lay((at === 0 && dx > 0) || (at === n - 1 && dx < 0) ? dx / 3 : dx);
  });
  const release = (ev) => {
    if (!drag) return;
    const was = drag, dx = ev.clientX - was.x; drag = null; reel.classList.remove('held');
    if (!was.moved) return;
    dragged = ev.type === 'pointerup';
    choose(at + (dx < -60 ? 1 : dx > 60 ? -1 : 0));
    setTimeout(() => { dragged = false; }, 0);
  };
  on(window, 'pointerup', release); on(window, 'pointercancel', release);
  // A sideways wheel or swipe moves one still at a time.
  on(root, 'wheel', (ev) => {
    if (Math.abs(ev.deltaX) <= Math.abs(ev.deltaY)) return;
    ev.preventDefault(); ev.stopPropagation();
    const now = performance.now();
    if (now < busy) return;
    turned += ev.deltaX;
    if (Math.abs(turned) > 40) { choose(at + Math.sign(turned)); turned = 0; busy = now + 520; }
  }, { passive: false });
  on(document, 'keydown', (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft')) return;
    const box = root.getBoundingClientRect(), mid = innerHeight / 2;
    if (box.top > mid || box.bottom < mid) return;
    ev.preventDefault(); choose(at + (ev.key === 'ArrowRight' ? 1 : -1));
  });

  const watch = new ResizeObserver(() => lay());
  watch.observe(reel.parentElement);
  steps[0].disabled = true;
  return () => { done.abort(); watch.disconnect(); };
}

document.addEventListener('astro:page-load', () => { live?.(); const root = document.getElementById('latest'); live = root ? make(root) : null; });
document.addEventListener('astro:before-swap', () => { live?.(); live = null; });
