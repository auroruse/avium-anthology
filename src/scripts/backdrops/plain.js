// Runs a React Bits background without React. Each was written as a component whose work is all in its effects, so here
// the component is called once with stand-ins for the hooks it uses, its effects are run, and what they return undoes them.
export function mount(component, container, props = {}, { ownCanvas = true } = {}) {
  let canvas = null, undo = [], dead = false, generation = 0;
  if (ownCanvas) { canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); container.append(canvas); }
  const kept = [];   // what useRef and useMemo hold, by the order they are asked for, as React keeps them
  const stop = () => { undo.splice(0).reverse().forEach((fn) => fn()); };
  const start = () => {
    const effects = []; let at = 0;
    component(props, {
      container, canvas,
      useRef: (first) => (kept[at] ??= { current: first }, kept[at++]),
      useMemo: (make) => (kept[at] ??= { current: make() }, kept[at++].current),
      useEffect: (fn) => { effects.push(fn); },
      // The one state these keep is a count that goes up when the drawing context comes back: everything is started again.
      useState: (first) => [generation || first, () => { if (dead) return; stop(); generation++; start(); }],
    });
    undo = effects.map((fn) => fn()).filter((fn) => typeof fn === 'function');
  };
  start();
  return () => {
    dead = true;
    canvas?.remove(); stop();
    canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  };
}
