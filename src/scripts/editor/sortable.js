// Moving one of a column of pieces by dragging it (Kirin, 9 December 2026: "why isn't it smooth drag and drop???"): the
// piece lifts and follows the pointer, the others slide aside to open the place it would land, and the page scrolls when the
// pointer nears its top or bottom. The editor's page and a live session's beats both use it.
//
// The pieces are never touched while they move: they are moved by a style sheet of their own, by their place among the
// box's children, so an editor watching its page for changes (ProseMirror) sees none.

let sheet = null;
const style = () => sheet || (sheet = document.head.appendChild(document.createElement('style')));

/**
 * Starts a drag from a pointerdown.
 *   box      the element the pieces are children of (it needs an id)
 *   pieces   the pieces, in order (children of box)
 *   from     the index of the one being dragged
 *   done(from, to)   called when it is dropped somewhere else; to is its index once it is there
 *   look     the classes of the box the lifted copy is shown in (the box's own, else)
 */
export function drag(e, { box, pieces, from, done, look = box.className }) {
  if (e.button !== 0 || !pieces[from]) return;
  e.preventDefault();
  // The pointer is the grip's until it is let go, so passing over the text never starts a selection there, and no selection
  // is begun anywhere while a piece is held.
  const grip = e.currentTarget;
  try { grip?.setPointerCapture?.(e.pointerId); } catch { /* the pointer is already gone */ }
  const noSelect = (ev) => ev.preventDefault();
  document.addEventListener('selectstart', noSelect, true);
  const kids = [...box.children], at = pieces.map((p) => kids.indexOf(p) + 1);
  const top = (r) => r.top + scrollY;
  const rects = pieces.map((p) => { const r = p.getBoundingClientRect(); return { top: top(r), bottom: r.bottom + scrollY, mid: top(r) + r.height / 2 }; });
  const me = pieces[from], r0 = me.getBoundingClientRect();
  // The room it takes: its height and the space after it, so the others close up by exactly as much.
  const step = from < pieces.length - 1 ? rects[from + 1].top - rects[from].top : rects[from].bottom - rects[from].top + (from ? rects[from].top - rects[from - 1].bottom : 0);
  // The lifted copy stands beside the box, never in it (the editor would read it as text), in a box of the same kind so the
  // page's own type and widths still apply to it.
  const copy = me.cloneNode(true), ghost = document.createElement('div');
  copy.removeAttribute('id'); copy.style.margin = '0';
  ghost.className = `${look} sort-ghost`;
  ghost.append(copy);
  Object.assign(ghost.style, { position: 'fixed', left: `${r0.left}px`, top: `${r0.top}px`, width: `${r0.width}px`, margin: '0', padding: '0', pointerEvents: 'none', zIndex: '90' });
  box.parentNode.append(ghost);
  document.documentElement.classList.add('sorting');
  const startY = e.clientY + scrollY, startClient = e.clientY;
  let y = e.clientY, to = from, raf = 0, over = false;

  const draw = () => {
    const centre = rects[from].mid + (y + scrollY - startY);
    let t = from;
    const rules = [`#${box.id} > :nth-child(${at[from]}) { opacity: 0; }`];
    pieces.forEach((_, i) => {
      if (i < from && centre < rects[i].mid) { t--; rules.push(`#${box.id} > :nth-child(${at[i]}) { transform: translateY(${step}px); }`); }
      if (i > from && centre > rects[i].mid) { t++; rules.push(`#${box.id} > :nth-child(${at[i]}) { transform: translateY(${-step}px); }`); }
    });
    rules.push(`#${box.id} > * { transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1); }`);
    to = t;
    style().textContent = rules.join('\n');
    ghost.style.transform = `translateY(${y - startClient}px)`;
  };
  // Near the top or bottom of the window the page scrolls, faster the nearer the pointer is.
  const edge = 90;
  const tick = () => {
    const v = y < edge ? -(edge - y) / 4 : y > innerHeight - edge ? (y - innerHeight + edge) / 4 : 0;
    if (v) { scrollBy(0, v); draw(); }
    raf = requestAnimationFrame(tick);
  };
  const move = (ev) => { y = ev.clientY; draw(); };
  const end = (drop) => {
    cancelAnimationFrame(raf);
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', key, true);
    document.removeEventListener('selectstart', noSelect, true);
    try { grip?.releasePointerCapture?.(e.pointerId); } catch { /* already let go */ }
    if (over) return;
    over = true;
    const finish = () => { ghost.remove(); style().textContent = ''; document.documentElement.classList.remove('sorting'); if (drop && to !== from) done(from, to); };
    if (!drop) return finish();
    // The piece settles into its place before the page is changed under it.
    const land = to === from ? rects[from].top : to < from ? rects[to].top : rects[to].bottom - (rects[from].bottom - rects[from].top);
    ghost.style.transition = 'transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1)';
    ghost.style.transform = `translateY(${land - scrollY - r0.top}px)`;
    setTimeout(finish, 170);
  };
  const up = () => end(true), cancel = () => end(false);
  const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); end(false); } };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', cancel);
  addEventListener('keydown', key, true);
  draw();
  raf = requestAnimationFrame(tick);
}
