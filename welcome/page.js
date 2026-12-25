// The landing page. Everything here is an extra: without it the page is complete and still, and the Instagram links work.
const root = document.documentElement, $ = (x) => document.getElementById(x), all = (x, y = document) => [...y.querySelectorAll(x)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
root.classList.add('js');

// ── Language: the last choice, otherwise Polish for Polish browsers and English for the rest ──
const pics = all('img[data-pl]'); for (const i of pics) i.dataset.en = i.alt;
const setLang = (l) => { root.lang = root.dataset.lang = l; for (const i of pics) i.alt = i.dataset[l]; for (const x of all('[data-set]')) x.setAttribute('aria-pressed', x.dataset.set === l); if (step === 3) result(); };
for (const x of all('[data-set]')) x.onclick = () => { setLang(x.dataset.set); try { localStorage.setItem('ania-lang', x.dataset.set); } catch {} };

// ── Three questions that write the message. The answers stay on this page: nothing is saved or sent. ──
const SAY = {
  goal: { belly: ['płaski brzuch', 'a flat stomach'], glutes: ['jędrne pośladki', 'firm glutes'], strength: ['siła i energia', 'strength and energy'], confidence: ['pewność siebie', 'confidence'] },
  place: { home: ['Chcę trenować w domu.', 'I want to train at home.'], gym: ['Chcę trenować na siłowni.', 'I want to train at the gym.'], new: ['Jeszcze nie trenuję.', 'I don’t train yet.'] },
  block: { time: ['brak czasu', 'not enough time'], motivation: ['motywacja znika', 'my motivation fades'], food: ['nie wiem, co jeść', 'I’m not sure what to eat'], pain: ['ból lub urazy', 'pain or injuries'] },
};
const PLAN = {
  goal: { belly: ['Trening siłowy i zdrowy deficyt', 'Strength training and a healthy deficit'], glutes: ['Pośladki w tempie 2-1-3', 'Glutes in the 2-1-3 tempo'], strength: ['Progresywny plan siłowy', 'A progressive strength plan'], confidence: ['Proces mentalny i trening', 'Mindset work and training'] },
  place: { home: ['Plan na dom, z minimalnym sprzętem', 'A home plan with minimal equipment'], gym: ['Plan na siłownię z jasną progresją', 'A gym plan with clear progression'], new: ['Spokojny start od podstaw techniki', 'A calm start with technique basics'] },
  block: { time: ['Krótkie treningi 3 razy w tygodniu', 'Short workouts 3 times a week'], motivation: ['Cotygodniowa praca z głową i wsparcie', 'Weekly mindset work and support'], food: ['Proste zasady jedzenia bez głodzenia', 'Simple food rules, no starving'], pain: ['Ćwiczenia, które omijają ból', 'Exercises that avoid the pain'] },
};
let step = 0, motion = null; const answer = {}, steps = all('.q');
const now = () => (root.lang === 'pl' ? 0 : 1);
const result = () => {
  const i = now(), t = (k) => SAY[k][answer[k]][i];
  $('msg').textContent = i ? `STRONG! Hi Ania, I’d like a free call. My goal: ${t('goal')}. ${t('place')} What holds me back: ${t('block')}.` : `SIŁA! Cześć Aniu, chcę umówić darmową rozmowę. Mój cel: ${t('goal')}. ${t('place')} Blokuje mnie: ${t('block')}.`;
  $('plan').replaceChildren(...['goal', 'place', 'block'].map((k) => { const li = document.createElement('li'); li.textContent = PLAN[k][answer[k]][i]; return li; }));
};
const show = (n, focus = true) => {
  const back = n < step; step = n; if (n === 3) result();
  steps.forEach((s, i) => { s.classList.toggle('on', i === n); s.inert = i !== n; });
  all('.track i').forEach((x, i) => x.classList.toggle('done', i < n)); $('back').hidden = n === 0; $('direct').hidden = n === 3;
  if (focus) steps[n].querySelector('h3').focus({ preventScroll: true });
  if (motion && focus) {
    motion.animate(steps[n], { opacity: [0, 1] }, { duration: .25 });
    motion.animate(n === 3 ? [...steps[n].children] : all('.tile', steps[n]), { opacity: [0, 1], x: [back ? -16 : 16, 0] }, { duration: .4, ease: [.2, .75, .2, 1], delay: motion.stagger(.05) });
  }
  // On a phone a taller step must not start above the screen.
  const top = $('start').getBoundingClientRect().top; if (focus && top < 60) $('start').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' });
};
for (const x of all('.tile')) x.onclick = () => { answer[x.dataset.q] = x.dataset.v; for (const y of all(`[data-q=${x.dataset.q}]`)) y.setAttribute('aria-pressed', y === x); show(step + 1); };
$('back').onclick = () => show(step - 1);
$('send').addEventListener('click', () => { // The link itself opens Instagram.
  const said = (pl, en) => { $('tip').textContent = now() ? en : pl; };
  const no = () => said('Nie udało się skopiować. Przytrzymaj wiadomość powyżej, skopiuj ją i wklej na czacie.', 'Copying didn’t work. Press and hold the message above, copy it and paste it in the chat.');
  try { navigator.clipboard.writeText($('msg').textContent).then(() => said('Skopiowane! Wklej na czacie z Anią i wyślij.', 'Copied! Paste it in the chat with Ania and send it.'), no); } catch { no(); }
});
show(0, false); setLang(root.dataset.lang);

// ── The button at the bottom of a phone, while no other button like it is in sight ──
if ('IntersectionObserver' in window) { const seen = new Map(), w = new IntersectionObserver((es) => { for (const e of es) seen.set(e.target, e.isIntersecting); $('bar').classList.toggle('up', ![...seen.values()].some(Boolean)); }); w.observe(document.querySelector('.hero .btns')); w.observe($('start')); w.observe(document.querySelector('.end .btns')); }

// ── 2-1-3: the bar goes up in 2 seconds, holds for 1 and comes down in 3 ──
{
  const parts = [[0, 2], [2, 1], [3, 3]], rows = all('#beat div'), bar = $('lift'), ease = (x) => x * x * (3 - 2 * x); let on = false, shown = false, t = 0, was = 0, frame = 0;
  const draw = () => {
    const at = t < 2 ? 0 : t < 3 ? 1 : 2, [a, n] = parts[at], f = (t - a) / n, u = at === 0 ? ease(f) : at === 1 ? 1 : 1 - ease(f);
    bar.style.transform = `translateY(${(12 - 24 * u).toFixed(2)}%)`;
    const left = String(Math.max(1, Math.ceil(n - (t - a)))); if ($('num').textContent !== left) $('num').textContent = left;
    rows.forEach((x, j) => { x.classList.toggle('on', j === at); x.style.setProperty('--f', j < at ? 1 : j === at ? f : 0); });
  };
  const tick = (n) => { t = (t + Math.min(.1, (n - was) / 1000)) % 6; was = n; draw(); frame = requestAnimationFrame(tick); };
  const go = () => { cancelAnimationFrame(frame); if (on && shown) { was = performance.now(); frame = requestAnimationFrame(tick); } };
  const run = (x) => { on = x; $('stop').querySelector('.p').hidden = !x; $('stop').querySelector('.g').hidden = x; go(); };
  $('stop').hidden = false; $('stop').onclick = () => run(!on); draw();
  if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { shown = e.isIntersecting; go(); }, { threshold: .2 }).observe($('beat').parentNode); else shown = true;
  run(!calm.matches); calm.addEventListener('change', () => { if (calm.matches) run(false); });
}

// ── Movement with Motion (motion.dev), kept quiet, unless the visitor asked for less ──
if (!calm.matches && 'IntersectionObserver' in window) {
  root.classList.add('move');
  const { animate, inView, scroll, stagger } = motion = await import('./motion.js'), soft = [.2, .75, .2, 1];
  for (const x of all('.rise')) { const r = x.getBoundingClientRect(); if (r.top < innerHeight) continue; x.style.opacity = 0; inView(x, () => { const near = [...x.parentNode.children].indexOf(x); animate(x, { opacity: [0, 1], y: [28, 0] }, { duration: .7, ease: soft, delay: Math.min(.24, near * .08) }); }, { margin: '0px 0px -8% 0px' }); }
  if (scrollY < 40) animate(all('.hero .in > *'), { opacity: [0, 1], y: [24, 0] }, { duration: .8, ease: soft, delay: stagger(.09) });
  scroll(animate(document.querySelector('.hero .pic img'), { scale: [1, 1.08] }, { ease: 'linear' }), { target: document.querySelector('.hero'), offset: ['start start', 'end start'] });
  for (const p of all('.won img')) scroll(animate(p, { scale: [1.1, 1] }, { ease: 'linear' }), { target: p.closest('figure'), offset: ['start end', 'end start'] });
  for (const p of all('.phone')) inView(p, () => { p.classList.add('play'); }, { amount: .55 });
}
