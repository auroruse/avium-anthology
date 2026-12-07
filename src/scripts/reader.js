// The reader (DESIGN.md section 3): the opening, the cuts, the scene headers, the page's colour, and Next.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { navigate } from 'astro:transitions/client';
import { still } from './site.js';

gsap.registerPlugin(ScrollTrigger, SplitText);
const store = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window */ } };
const SIZES = [16, 18, 20, 22, 24];

function read() {
  const ep = document.querySelector('.ep');
  document.documentElement.classList.toggle('motion', !!ep && !still());
  if (!ep) return;
  const text = ep.querySelector('.text'), where = document.getElementById('where'), bar = document.getElementById('progress');
  const moving = !still();

  // Text size, kept between visits.
  let size = store('aa:size', 2);
  const setSize = () => { document.documentElement.style.setProperty('--size', SIZES[size] + 'px'); ScrollTrigger.refresh(); };
  if (size !== 2) document.documentElement.style.setProperty('--size', SIZES[size] + 'px');
  ep.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => { size = Math.min(SIZES.length - 1, Math.max(0, size + +b.dataset.size)); keep('aa:size', size); setSize(); }));

  // Where the reader is: the scene in the bar, the line under it, and the place to come back to.
  const say = (t) => { if (where) where.textContent = t; };
  const name = (h) => [...h.childNodes].map((n) => n.textContent.trim()).filter(Boolean).join(', ');
  say(ep.dataset.where);
  ScrollTrigger.create({ trigger: text, start: 'top bottom', end: 'bottom bottom', onUpdate: (t) => {
    gsap.set(bar, { scaleX: t.progress });
    const at = store('aa:at', {}); at[ep.dataset.id] = +t.progress.toFixed(3); keep('aa:at', at);
  } });
  ep.querySelectorAll('.text .scene').forEach((h, i, all) => ScrollTrigger.create({ trigger: h, start: 'top 40%', endTrigger: all[i + 1] || text, end: all[i + 1] ? 'top 40%' : 'bottom top',
    onToggle: (t) => say(t.isActive ? name(h) : (t.direction < 0 && i === 0 ? ep.dataset.where : where?.textContent)) }));

  const tint = (c) => ep.style.setProperty('--tint', c);
  if (moving) {
    // The opening: the title sets line by line, then the still eases back into the backdrop as the text rises.
    const lines = SplitText.create(ep.querySelector('.open h1'), { type: 'lines', mask: 'lines' });
    gsap.from(lines.lines, { yPercent: 105, duration: 0.9, ease: 'power3.out', stagger: 0.09, delay: 0.15 });
    gsap.from(ep.querySelectorAll('.open .over, .open .facts'), { opacity: 0, duration: 0.8, delay: 0.5 });
    const sharp = ep.querySelector('.shot .sharp');
    // The still opens at full strength; the page's wash comes in as it eases back.
    gsap.fromTo(ep.querySelector('.glow'), { opacity: 0 }, { opacity: 1, ease: 'none', scrollTrigger: { trigger: ep.querySelector('.open'), start: 'top top', end: 'bottom 35%', scrub: true } });
    if (sharp) gsap.fromTo(sharp, { opacity: 1, scale: 1.05 }, { opacity: 0, scale: 1, ease: 'none', scrollTrigger: { trigger: ep.querySelector('.open'), start: 'top top', end: 'bottom 35%', scrub: true } });
    gsap.to(ep.querySelector('.open'), { opacity: 0, y: -60, ease: 'none', scrollTrigger: { trigger: ep.querySelector('.open'), start: '55% top', end: 'bottom 20%', scrub: true } });

    // Scene headers set themselves letter by letter, once.
    ep.querySelectorAll('.text .scene').forEach((h) => {
      const s = SplitText.create(h, { type: 'chars,words' });
      gsap.from(s.chars, { opacity: 0, duration: 0.02, stagger: 0.018, ease: 'none', scrollTrigger: { trigger: h, start: 'top 82%', once: true } });
    });

    // Cuts open to the full screen as they cross the centre, and the page takes their colour.
    ep.querySelectorAll('.text .cut').forEach((cut) => {
      const img = cut.querySelector('img');
      ScrollTrigger.create({ trigger: cut, start: 'top 70%', end: 'bottom 30%', onToggle: (t) => tint(t.isActive ? cut.dataset.color : ep.dataset.color) });
      if (!cut.classList.contains('wide')) return;
      const inset = () => Math.max(0, (img.offsetWidth - text.offsetWidth) / 2);
      const set = (p) => cut.style.setProperty('--clip', `${inset() * (1 - p)}px`);
      set(0);
      ScrollTrigger.create({ trigger: cut, start: 'top 92%', end: 'bottom 8%', onUpdate: (t) => set(Math.min(1, Math.sin(t.progress * Math.PI) * 1.9)), onRefresh: (t) => set(Math.min(1, Math.sin(t.progress * Math.PI) * 1.9)) });
    });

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
