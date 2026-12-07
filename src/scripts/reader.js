// The reader (DESIGN.md section 3): the opening, the scene headers, the sounds, the pictures, the page's colour, and Next.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { navigate } from 'astro:transitions/client';
import { still } from './site.js';

gsap.registerPlugin(ScrollTrigger, SplitText);
const store = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window */ } };
const SIZES = [16, 18, 20, 22, 24];
// The Reading panel's choices: the typeface the text is set in, its line spacing, and how wide its column is.
const FACES = [`'Literata Variable', Georgia, serif`, `'Neue Montreal', 'Helvetica Neue', Helvetica, Arial, sans-serif`, `OpenDyslexic, 'Neue Montreal', sans-serif`];
const LEADS = [1.5, 1.7, 1.95];
const COLUMNS = ['34rem', '41rem', '50rem'];
// The colour of the light at each hour. Avium's star is white-blue: the low hours are violet and platinum, never gold.
const LIGHT = [[4, '#131a38'], [7, '#4d5f92'], [11, '#5c80b2'], [16, '#7f9fc8'], [19, '#5a69a8'], [22, '#3a3d7c'], [24, '#131a38']];
const light = (hour) => LIGHT.find(([until]) => hour < until)[1];
const root = document.documentElement;
let refit = null, leave = null;

function read() {
  leave?.abort(); leave = null;
  const ep = document.querySelector('.ep');
  root.classList.toggle('motion', !!ep && !still());
  root.classList.remove('deep', 'down');
  if (refit) ScrollTrigger.removeEventListener('refreshInit', refit);
  refit = null;
  if (!ep) { ['--column', '--face', '--lead'].forEach((v) => root.style.removeProperty(v)); return; }
  const text = ep.querySelector('.text'), where = document.getElementById('where'), bar = document.getElementById('progress');
  const moving = !still();

  // How the text is set, kept between visits: its size (the two As on the rail), and in the Reading panel its typeface,
  // line spacing and column width. The line being read stays where it is on the screen while the page around it changes.
  const set = { size: store('aa:size', 2), face: store('aa:face', 0), lead: store('aa:lead', 1), col: store('aa:col', 1), ruler: store('aa:ruler', 0) };
  const dress = () => {
    root.style.setProperty('--size', SIZES[set.size] + 'px');
    root.style.setProperty('--face', FACES[set.face] || FACES[0]);
    root.style.setProperty('--lead', LEADS[set.lead] ?? LEADS[1]);
    root.style.setProperty('--column', COLUMNS[set.col] || COLUMNS[1]);
  };
  const held = (change) => {
    const eye = innerHeight * 0.3, at = (scrollY + eye - text.offsetTop) / text.offsetHeight;
    change(); dress(); ScrollTrigger.refresh();
    if (at > 0 && at < 1) { const y = text.offsetTop + at * text.offsetHeight - eye; window.lenis ? window.lenis.scrollTo(y, { immediate: true }) : scrollTo(0, y); }
  };
  dress();
  const steps = [...document.querySelectorAll('[data-size]')];
  const ends = () => steps.forEach((b) => { b.disabled = +b.dataset.size < 0 ? set.size === 0 : set.size === SIZES.length - 1; });
  steps.forEach((b) => b.addEventListener('click', () => { held(() => { set.size = Math.min(SIZES.length - 1, Math.max(0, set.size + +b.dataset.size)); keep('aa:size', set.size); }); ends(); }));
  ends();

  // The line reader: a band three lines deep stays lit. It follows a mouse, and without one stands a little above the middle.
  const ruler = document.getElementById('ruler');
  const rule = () => { ruler.hidden = !set.ruler; if (!set.ruler) ruler.style.removeProperty('--ry'); };
  let ry = 0, due = 0;
  addEventListener('pointermove', (ev) => {
    if (!set.ruler || ev.pointerType !== 'mouse' || !document.body.contains(ruler)) return;
    ry = ev.clientY; due ||= requestAnimationFrame(() => { due = 0; ruler.style.setProperty('--ry', `${ry}px`); });
  }, { passive: true, signal: (leave = new AbortController()).signal });
  rule();

  // The Reading panel opens beside the rail and the list of scenes drops from the bar; pressing outside either, or Escape, puts it away.
  const panel = document.getElementById('reading'), opener = document.getElementById('reading-open'), list = document.getElementById('scenes');
  const picks = [...panel.querySelectorAll('.pick')];
  const mark = () => picks.forEach((p) => p.dataset.set === 'size' || p.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(p.dataset.set === 'ruler' ? !!set.ruler : set[p.dataset.set] === +b.dataset.v))));
  picks.forEach((p) => p.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'), key = p.dataset.set; if (!b || key === 'size') return;
    if (key === 'ruler') { set.ruler = set.ruler ? 0 : 1; keep('aa:ruler', set.ruler); rule(); }
    else held(() => { set[key] = +b.dataset.v; keep(`aa:${key}`, set[key]); });
    mark();
  }));
  mark();
  const drops = [[opener, panel], [where, list]];
  const shut = (but) => drops.forEach(([b, d]) => { if (d !== but) { d.hidden = true; b.setAttribute('aria-expanded', 'false'); } });
  drops.forEach(([b, d]) => b.addEventListener('click', () => { const open = d.hidden; shut(); d.hidden = !open; b.setAttribute('aria-expanded', String(open)); if (open && d === list) list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }));
  addEventListener('pointerdown', (ev) => { if (!ev.target.closest?.('.drop, #where, #reading-open')) shut(); }, { signal: leave.signal });
  addEventListener('keydown', (ev) => { if (ev.key === 'Escape') shut(); }, { signal: leave.signal });

  // The scenes of the episode, to jump between: the one being read is marked.
  const scenes = [...ep.querySelectorAll('.text .scene')];
  where.disabled = !scenes.length;
  list.replaceChildren(...scenes.map((h, i) => {
    const b = document.createElement('button'), n = document.createElement('span'), t = document.createElement('span');
    b.type = 'button'; n.textContent = String(i + 1).padStart(2, '0'); t.textContent = h.dataset.where; b.append(n, t);
    b.addEventListener('click', () => { shut(); window.lenis ? window.lenis.scrollTo(h, { offset: -innerHeight * 0.18, duration: moving ? 1 : 0, immediate: !moving }) : h.scrollIntoView(); });
    return b;
  }));
  const here = (i) => [...list.children].forEach((b, j) => (j === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));

  // Where the reader is: the scene in the bar, the line under it, and the place to come back to.
  const say = (t) => { if (where) where.textContent = t; };
  say(ep.dataset.where);
  ScrollTrigger.create({ trigger: text, start: 'top bottom', end: 'bottom bottom', onUpdate: (t) => {
    gsap.set(bar, { scaleX: t.progress });
    const at = store('aa:at', {}); at[ep.dataset.id] = +t.progress.toFixed(3); keep('aa:at', at);
  } });
  // The page's colour: the hour of the scene being read, or the episode's own still; a picture on the screen has it while it is there.
  const tint = (c) => ep.style.setProperty('--tint', c);
  let ground = ep.dataset.color, shown = null;
  const colour = () => tint(shown || ground);
  ep.querySelectorAll('.text .scene').forEach((h, i, all) => ScrollTrigger.create({ trigger: h, start: 'top 40%', endTrigger: all[i + 1] || text, end: all[i + 1] ? 'top 40%' : 'bottom top',
    onToggle: (t) => {
      say(t.isActive ? h.dataset.where : (t.direction < 0 && i === 0 ? ep.dataset.where : where?.textContent));
      if (t.isActive) here(i); else if (t.direction < 0 && i === 0) here(-1);
      if (t.isActive) ground = h.dataset.hour ? light(+h.dataset.hour) : ep.dataset.color;
      else if (t.direction < 0 && i === 0) ground = ep.dataset.color;
      colour();
    } }));
  ep.querySelectorAll('.text .cut').forEach((cut) => ScrollTrigger.create({ trigger: cut, start: 'top 70%', end: 'bottom 30%',
    onToggle: (t) => { if (t.isActive) shown = cut.dataset.color; else if (shown === cut.dataset.color) shown = null; colour(); } }));

  // What has to fit: a speaker's name too long for the margin goes under a fade, and a sound stays on one line, as large as its room allows.
  const sounds = [...ep.querySelectorAll('.text .sound')];
  const fit = () => {
    ep.querySelectorAll('.text .who').forEach((w) => w.classList.toggle('long', w.scrollWidth > w.clientWidth + 1));
    sounds.forEach((el) => {
      el.style.whiteSpace = 'nowrap'; el.style.fontSize = '';
      const pad = parseFloat(getComputedStyle(el).paddingLeft) * 2, room = el.clientWidth - pad, need = el.scrollWidth - pad;
      if (need > room) el.style.fontSize = `${Math.max(16, parseFloat(getComputedStyle(el).fontSize) * room / need * 0.98)}px`;
    });
  };
  fit();
  document.fonts?.ready.then(fit);
  refit = fit;
  ScrollTrigger.addEventListener('refreshInit', fit);

  if (moving) {
    // The opening: the title sets line by line, then the still eases back into the backdrop as the text rises.
    const lines = SplitText.create(ep.querySelector('.open h1'), { type: 'lines', mask: 'lines' });
    // Each line's window reaches below the line, so a tail (y, g, p) is not cut off at the title's tight leading.
    gsap.set(lines.masks, { paddingBottom: '0.22em', marginBottom: '-0.22em' });
    gsap.from(lines.lines, { yPercent: 130, duration: 0.9, ease: 'power3.out', stagger: 0.09, delay: 0.15 });
    gsap.from(ep.querySelectorAll('.open .over, .open .facts'), { opacity: 0, duration: 0.8, delay: 0.5 });
    const sharp = ep.querySelector('.shot .sharp');
    // The still opens at full strength; the page's wash comes in as it eases back.
    gsap.fromTo(ep.querySelector('.glow'), { opacity: 0 }, { opacity: 1, ease: 'none', scrollTrigger: { trigger: ep.querySelector('.open'), start: 'top top', end: 'bottom 35%', scrub: true } });
    if (sharp) gsap.fromTo(sharp, { opacity: 1, scale: 1.05 }, { opacity: 0, scale: 1, ease: 'none', scrollTrigger: { trigger: ep.querySelector('.open'), start: 'top top', end: 'bottom 35%', scrub: true } });
    gsap.to(ep.querySelector('.open'), { opacity: 0, y: -60, ease: 'none', scrollTrigger: { trigger: ep.querySelector('.open'), start: '55% top', end: 'bottom 20%', scrub: true } });

    // While the text is being read the screen closes in on it, and going down the page the bar steps back.
    ScrollTrigger.create({ trigger: text, start: 'top 55%', end: 'bottom 80%', onToggle: (t) => root.classList.toggle('deep', t.isActive), onUpdate: (t) => root.classList.toggle('down', t.direction > 0) });

    const once = (el, start = 'top 84%') => gsap.timeline({ scrollTrigger: { trigger: el, start, once: true } });
    // A sound drawn out ("SCREEEEE!", "creaaaak...") is set a letter at a time; any other, a word at a time.
    const pieces = (el) => (/(\p{L})\1{3}/u.test(el.textContent) ? SplitText.create(el, { type: 'chars' }).chars : SplitText.create(el, { type: 'words' }).words);

    // A scene header: the hairline is drawn, the time comes up, the place sets itself letter by letter. Once.
    ep.querySelectorAll('.text .scene').forEach((h) => {
      const time = h.querySelector('.time'), place = h.querySelector('.place'), tl = once(h);
      tl.fromTo(h, { '--drawn': 0 }, { '--drawn': 1, duration: 0.9, ease: 'power3.inOut' }, 0);
      if (time) tl.from(time, { opacity: 0, y: 8, duration: 0.6, ease: 'power2.out' }, 0.2);
      if (place) tl.from(SplitText.create(place, { type: 'chars,words' }).chars, { opacity: 0, duration: 0.02, stagger: 0.018, ease: 'none' }, 0.45);
    });
    // A sound lands: each word hits in turn and the line shakes with the last. A long one streaks across.
    sounds.forEach((el) => {
      const parts = pieces(el), long = parts.length > 6, tl = once(el, 'top 72%');
      if (long) tl.from(parts, { opacity: 0, duration: 0.03, stagger: 0.022, ease: 'none' });
      else tl.from(parts, { opacity: 0, scale: 1.8, duration: 0.16, ease: 'power3.in', stagger: 0.17 });
      tl.fromTo(el, { x: long ? 5 : 9 }, { x: 0, duration: 0.5, ease: 'elastic.out(1.1, 0.16)' }, '>-0.02');
    });
    // A small sound comes a beat at a time.
    ep.querySelectorAll('.text .sfx').forEach((el) => {
      const parts = pieces(el), long = parts.length > 6;
      once(el, 'top 76%').from(parts, { opacity: 0, duration: long ? 0.25 : 0.5, stagger: long ? 0.07 : 0.34, ease: 'power1.out' });
    });
    // A line set large, an epigraph and its credit, and the ending come up out of the dark.
    ep.querySelectorAll('.text .said, .text .quote, .text .verse').forEach((el) => once(el).from(el, { opacity: 0, y: 14, duration: 1.1, ease: 'power2.out' }));
    ep.querySelectorAll('.text .credit').forEach((el) => once(el, 'top 90%').from(el, { opacity: 0, duration: 0.9, delay: 0.5 }));
    ep.querySelectorAll('.text .close').forEach((el) => once(el, 'top 88%').from(el, { opacity: 0, letterSpacing: '0.5em', duration: 1.6, ease: 'power2.out' }));
    // A picture rises into its place once, and then stands still.
    ep.querySelectorAll('.text .cut img').forEach((img) => once(img.parentNode, 'top 90%').from(img, { opacity: 0, y: 32, duration: 1.1, ease: 'power3.out' }));

    // Next: the still opens as the reader scrolls on, and at the end the next episode begins.
    const next = ep.querySelector('.next');
    if (next) {
      let gone = false;
      ScrollTrigger.create({ trigger: next, start: 'top 60%', end: 'bottom bottom', onUpdate: (t) => {
        const p = gsap.parseEase('power2.inOut')(t.progress);
        next.style.setProperty('--in-y', `${22 * (1 - p)}%`); next.style.setProperty('--in-x', `${26 * (1 - p)}%`);
        if (t.progress > 0.995 && !gone) { gone = true; navigate(next.getAttribute('href')); }
      } });
    }
  }

  // Coming back to an episode part read: return to the place.
  const at = store('aa:at', {})[ep.dataset.id];
  if (at > 0.03 && at < 0.97 && !location.hash) requestAnimationFrame(() => {
    const y = text.offsetTop + at * text.offsetHeight - innerHeight;
    (window.lenis ? window.lenis.scrollTo(y, { immediate: true }) : scrollTo(0, y));
  });
}
document.addEventListener('astro:page-load', read);
// Left and right turn to the previous and next episode.
document.addEventListener('keydown', (e) => {
  const ep = document.querySelector('.ep');
  if (!ep || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  const to = e.key === 'ArrowRight' ? ep.dataset.next : e.key === 'ArrowLeft' ? ep.dataset.prev : '';
  if (to) navigate(to);
});
