/** Hold to confirm, for what cannot be taken back (the Avium Football Engine's Hold To Reset, ported). The colour rises
 *  through the button while it is held, its leading edge a small wave, and drains back if it is let go early; Space or Enter
 *  held does the same and Escape lets go. A click does nothing, so a misclick cannot publish or delete. The look is in
 *  editor.css (.hold); the button's own text is left alone, so it can be changed while this is on it. */
const HOLD_MS = 1200, BACK_MS = 200;
const out = (x) => 1 - Math.pow(1 - x, 3);
export function hold(button, onHold) {
  const m = { p: 0, raf: 0, phase: 'idle', pid: null };
  button.classList.add('hold'); button.dataset.hold = '';
  const paint = () => button.style.setProperty('--hold-p', m.p.toFixed(4));
  const fit = () => { button.style.setProperty('--hold-w', `${button.offsetWidth}px`); button.style.setProperty('--hold-h', `${button.offsetHeight}px`); };
  const drive = (to, ms, ease) => {
    cancelAnimationFrame(m.raf);
    const from = m.p, t0 = performance.now();
    const step = (now) => {
      const t = ms > 0 ? Math.min(1, (now - t0) / ms) : 1;
      m.p = from + (to - from) * ease(t); paint();
      if (t < 1) { m.raf = requestAnimationFrame(step); return; }
      m.raf = 0;
      if (to === 1 && m.phase === 'holding') { m.phase = 'done'; onHold(); setTimeout(() => { m.phase = 'idle'; drive(0, BACK_MS, out); }, 600); }
    };
    m.raf = requestAnimationFrame(step);
  };
  const begin = () => { if (button.disabled || m.phase !== 'idle') return false; fit(); m.phase = 'holding'; drive(1, HOLD_MS, (x) => x); return true; };
  const release = () => { if (m.phase !== 'holding') return; m.phase = 'idle'; drive(0, BACK_MS, out); };
  button.addEventListener('pointerdown', (e) => { if (e.button !== 0 || !begin()) return; m.pid = e.pointerId; try { button.setPointerCapture(e.pointerId); } catch { /* released on its own */ } });
  button.addEventListener('pointerup', (e) => { if (e.pointerId === m.pid) { m.pid = null; release(); } });
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  button.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { release(); return; }
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) begin(); }
  });
  button.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } });
  button.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('blur', release);
}
