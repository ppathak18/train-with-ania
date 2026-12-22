// Client onboarding: one question per screen, Typeform style.
// Keyboard: Enter continues (Shift+Enter for a new line), letters pick options, Esc goes back.
// Answers are kept on this device until the last step, so a reload carries on where it left off.
import { html, raw, mount, waNumber, onLeave, toast, num, art, confetti, icon3d } from './ui.js';
import { sb, state, go, q } from './state.js';

const LETTERS = 'ABCDEFGHIJ';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const steps = [
  { id: 'intro', type: 'intro' },
  { id: 'full_name', type: 'text', q: 'First, what should Ania call you?', ph: 'Your name', required: true, auto: 'name' },
  { id: 'goal_type', type: 'choice', q: (a) => `Nice to meet you, ${first(a)}. What’s your main goal?`, sub: 'Pick the one that matters most right now.',
    options: [['Lose fat', 'scale'], ['Build muscle', 'dumbbell'], ['Get stronger', 'trophy'], ['More energy and fitness', 'bolt'], ['Something else', 'sparkle']] },
  { id: 'goal_detail', type: 'textarea', q: 'Tell Ania a bit more. What would success look like?', sub: 'A number and a date help, like “lose 6 kg by June” or “my first pull-up”.', ph: 'Type your answer here…', required: true },
  { id: 'experience', type: 'choice', q: 'How much training have you done before?',
    options: [['New to this', 'today', 'Never trained, or not for years'], ['Some experience', 'trend', 'I’ve trained on and off'], ['I train regularly', 'flame', 'Most weeks for 6+ months']] },
  { id: 'train_where', type: 'choice', q: 'Where will you train?',
    options: [['At a gym', 'dumbbell'], ['At home', 'today'], ['Both', 'sparkle'], ['Outdoors', 'bolt']] },
  { id: 'days', type: 'days', q: 'Which days can you usually train?', sub: 'Choose as many as you like.', required: true },
  { id: 'time_of_day', type: 'choice', q: 'And what time of day suits you best?',
    options: [['Early morning', 'today'], ['Midday', 'today'], ['Evening', 'today'], ['It changes', 'trend']] },
  { id: 'body', type: 'body', q: 'Your starting point', sub: 'Only Ania sees this. It sets the start of your progress chart.' },
  { id: 'diet_pref', type: 'choice', q: 'How do you eat?', options: [['Vegetarian', 'sparkle'], ['Eggetarian', 'sparkle'], ['Non-vegetarian', 'sparkle'], ['Vegan', 'sparkle']] },
  { id: 'has_injury', type: 'choice', q: 'Any injuries, pain or health conditions Ania should know about?', options: [['No, all good', 'trophy'], ['Yes', 'bell']] },
  { id: 'injuries', type: 'textarea', q: 'What should Ania work around?', sub: 'For example: “left knee hurts on deep squats”, or a condition your doctor mentioned.', ph: 'Type your answer here…', required: true, when: (a) => a.has_injury === 'Yes' },
  { id: 'phone', type: 'text', q: 'Last one: your phone number, for WhatsApp?', sub: 'Optional. Start with your country code, like +31. Ania uses it only for quick check-ins.', ph: '+31 6 1234 5678', input: 'tel', auto: 'tel', optional: true },
  { id: 'review', type: 'review' },
];

const empty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
const first = (a) => (a.full_name || '').trim().split(/\s+/)[0] || 'there';
const key = () => `onb:${state.profile.id}`;
const load = () => { try { return JSON.parse(localStorage.getItem(key())) || {}; } catch { return {}; } };
const save = (a) => { try { localStorage.setItem(key(), JSON.stringify(a)); } catch { /* private mode */ } };
const visible = (a) => steps.filter((s) => !s.when || s.when(a));

let answers, idx, picking;

export function onboarding() {
  answers = { full_name: state.profile.full_name || '', ...load() };
  const v = visible(answers);
  idx = Math.min(answers._step || 0, v.length - 1);
  render(1);
}

function render(dir) {
  clearTimeout(picking);
  const list = visible(answers);
  const s = list[idx];
  answers._step = idx; save(answers);
  const qn = list.filter((x) => !['intro', 'review'].includes(x.type));
  const n = qn.indexOf(s) + 1;
  const pct = s.type === 'intro' ? 0 : s.type === 'review' ? 100 : Math.round(((n - 1) / qn.length) * 100);
  const title = typeof s.q === 'function' ? s.q(answers) : s.q;

  mount(html`<div class="ob">
    <div class="ob-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Setup progress"><i style="width:${pct}%"></i></div>
    <div class="ob-top">
      ${idx > 0 ? html`<button class="ob-back" data-act="prev" aria-label="Back"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>` : html`<span></span>`}
      <span class="ob-brand"><img src="icon-192.png" width="24" height="24" alt="" style="border-radius:7px">Train with Ania</span>
      <span class="ob-count">${n > 0 ? `${n} / ${qn.length}` : ''}</span>
    </div>
    <form class="ob-step ${dir < 0 ? 'back' : ''}" data-form="next" novalidate>
      ${body(s, title, n)}
    </form>
  </div>`, {
    next: () => next(),
    prev: () => prev(),
    pick: (el) => pick(s, el.dataset.v),
    day: (el) => toggleDay(el),
    edit: (el) => { idx = visible(answers).findIndex((x) => x.id === el.dataset.id); answers._review = true; render(-1); },
    finish: (el) => finish(el),
  });

  const input = document.querySelector('.ob-step [data-focus]');
  if (input) setTimeout(() => { input.focus(); if (input.setSelectionRange && input.value) input.setSelectionRange(input.value.length, input.value.length); }, 50);

  const onKey = (e) => {
    if (e.isComposing) return;
    const tag = e.target.tagName;
    if (e.key === 'Escape' && idx > 0) { e.preventDefault(); prev(); return; }
    if (e.key === 'Enter' && tag === 'TEXTAREA' && !e.shiftKey) { e.preventDefault(); next(); return; }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter' && e.target.closest?.('a,[data-act=edit],[data-act=prev]')) return; // let the focused control act
    if (e.key === 'Enter') { e.preventDefault(); s.type === 'review' ? finish(document.querySelector('[data-act=finish]')) : next(); return; }
    const L = e.key.toUpperCase();
    if (s.type === 'choice' && L.length === 1 && LETTERS.slice(0, s.options.length).includes(L)) pick(s, s.options[LETTERS.indexOf(L)][0]);
    if (s.type === 'days' && /^[1-7]$/.test(e.key)) toggleDay(document.querySelector(`[data-act=day][data-v="${DAYS[+e.key - 1]}"]`));
  };
  document.addEventListener('keydown', onKey);
  onLeave(() => document.removeEventListener('keydown', onKey));
}

const num_ = (n) => html`<span class="ob-num">${n}${raw('<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>')}</span>`;
const ok = (label = 'OK') => html`<div class="ob-ok"><button class="btn primary" type="submit" style="width:auto;padding:0 26px">${label} ${raw('<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>')}</button>
  <span class="ob-hint">press <b>Enter ↵</b></span></div>`;
const err = () => html`<p class="ob-err" id="ob-err" role="alert"></p>`;

function body(s, title, n) {
  const a = answers;
  if (s.type === 'intro') return html`
    <div style="display:flex;justify-content:center">${art('welcome-train-with-ania', 190)}</div>
    <h1 class="ob-q" style="text-align:center">Let’s build your plan${a.full_name ? html`, ${first(a)}` : ''}</h1>
    <p class="ob-sub" style="text-align:center">A few quick questions so Ania can shape your training around your goal, your week and your body.</p>
    <ul class="ob-perks">
      <li>${icon3d('today', 26)}<span>Takes about 2 minutes</span></li>
      <li>${icon3d('people', 26)}<span>Only Ania sees your answers</span></li>
      <li>${icon3d('chat', 26)}<span>You can change them any time</span></li>
    </ul>
    <div class="ob-ok" style="justify-content:center"><button class="btn primary" type="submit" style="width:auto;padding:0 30px">Let’s go</button><span class="ob-hint">press <b>Enter ↵</b></span></div>`;

  if (s.type === 'review') {
    const rows = summary();
    return html`
      <h1 class="ob-q">All set, ${first(a)}. Does this look right?</h1>
      <p class="ob-sub">Tap anything to change it.</p>
      <div class="card">${rows.map(([id, k, v]) => html`<button type="button" class="row" data-act="edit" data-id="${id}" style="align-items:flex-start;cursor:pointer">
        <div class="s" style="width:96px;flex:none">${k}</div><div class="grow t" style="font-size:16px">${v || html`<span class="s">Skipped</span>`}</div>
        <span class="xs" style="color:var(--accent);font-weight:600">Edit</span></button>`)}</div>
      ${err()}
      <button class="btn primary" type="button" data-act="finish">Send to Ania and start</button>
      <p class="xs" style="text-align:center;margin:0">Only Ania can see your answers.</p>`;
  }

  const head = html`<label class="ob-qwrap" for="ob-in">${n ? num_(n) : ''}<span><span class="ob-q">${title}${s.required ? raw('<span class="ob-req" aria-hidden="true"> *</span>') : ''}</span>
    ${s.sub ? html`<span class="ob-sub">${s.sub}</span>` : ''}</span></label>`;

  if (s.type === 'text') return html`${head}
    <input id="ob-in" class="ob-in" name="v" data-focus type="${s.input || 'text'}" autocomplete="${s.auto || 'off'}" placeholder="${s.ph}" value="${a[s.id] || ''}">
    ${err()}${ok(s.optional && !a[s.id] ? 'Skip' : 'OK')}`;

  if (s.type === 'textarea') return html`${head}
    <textarea id="ob-in" class="ob-in" name="v" data-focus rows="1" placeholder="${s.ph}" oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px'">${a[s.id] || ''}</textarea>
    <span class="ob-hint" style="margin-top:-8px"><b>Shift ⇧ + Enter ↵</b> for a new line</span>
    ${err()}${ok()}`;

  if (s.type === 'choice') return html`${head}
    <div class="ob-opts" role="radiogroup" aria-label="${title}">${s.options.map(([label, ic, hint], i) => html`
      <button type="button" class="ob-opt" role="radio" aria-checked="${a[s.id] === label}" data-act="pick" data-v="${label}">
        <kbd>${LETTERS[i]}</kbd>${icon3d(ic, 26)}<span class="grow"><span style="display:block">${label}</span>${hint ? html`<span class="xs">${hint}</span>` : ''}</span>
        ${a[s.id] === label ? raw('<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#C4410C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>') : ''}
      </button>`)}</div>${err()}`;

  if (s.type === 'days') {
    const sel = a.days || [];
    return html`${head}
      <div class="ob-days" role="group" aria-label="${title}">${DAYS.map((d, i) => html`<button type="button" class="ob-day" aria-pressed="${sel.includes(d)}" data-act="day" data-v="${d}"><kbd>${i + 1}</kbd>${d}</button>`)}</div>
      <p class="ob-sub" id="ob-dcount" style="margin:0">${sel.length ? `${sel.length} day${sel.length > 1 ? 's' : ''} a week` : 'Most people start with 2 or 3.'}</p>
      ${err()}${ok()}`;
  }

  if (s.type === 'body') return html`${head}
    <div class="grid2">
      <label class="ob-field"><span>Height</span><span class="ob-unit"><input id="ob-in" class="ob-in" name="h" data-focus inputmode="decimal" placeholder="170" value="${a.height_cm ?? ''}"><b>cm</b></span></label>
      <label class="ob-field"><span>Weight</span><span class="ob-unit"><input class="ob-in" name="w" inputmode="decimal" placeholder="65" value="${a.start_weight_kg ?? ''}"><b>kg</b></span></label>
    </div>${err()}${ok()}`;
  return '';
}

function showErr(msg) {
  const e = document.getElementById('ob-err');
  if (e) e.textContent = msg;
  const f = document.querySelector('.ob-step');
  if (f && !matchMedia('(prefers-reduced-motion: reduce)').matches) { f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); }
}

function collect(s) {
  const f = document.querySelector('.ob-step');
  if (s.type === 'text' || s.type === 'textarea') {
    const v = f.v.value.trim();
    if (s.required && !v) return 'Please fill this in';
    if (s.id === 'full_name' && v.length < 2) return 'Please enter your name';
    if (s.id === 'phone' && v && !waNumber(v)) return 'Start with your country code, for example +31 6 1234 5678';
    answers[s.id] = v;
  }
  if (s.type === 'choice' && !answers[s.id]) return 'Please pick an option';
  if (s.type === 'days' && !(answers.days || []).length) return 'Pick at least one day';
  if (s.type === 'body') {
    const h = num(f.h.value), w = num(f.w.value);
    if (f.h.value && !(h >= 100 && h <= 250)) return 'Height looks off: enter it in cm, for example 170';
    if (f.w.value && !(w >= 30 && w <= 300)) return 'Weight looks off: enter it in kg, for example 65';
    answers.height_cm = h; answers.start_weight_kg = w;
  }
  return null;
}

function next() {
  const list = visible(answers);
  const s = list[idx];
  const problem = s.type === 'intro' || s.type === 'review' ? null : collect(s);
  if (problem) return showErr(problem);
  if (answers._review && s.type !== 'intro') { // came from the review screen: go straight back
    const v = visible(answers);
    const needsMore = v.find((x) => x.type !== 'intro' && x.type !== 'review' && x.required && empty(answers[x.id]));
    idx = needsMore ? v.indexOf(needsMore) : v.length - 1;
    if (!needsMore) answers._review = false;
  } else idx = Math.min(idx + 1, visible(answers).length - 1);
  render(1);
}
function prev() { if (idx > 0) { idx -= 1; render(-1); } }

function pick(s, v) {
  answers[s.id] = v; save(answers);
  document.querySelectorAll('.ob-opt').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === v)));
  clearTimeout(picking); // a double tap must not skip a question
  picking = setTimeout(next, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280);
}

function toggleDay(el) {
  if (!el) return;
  const d = el.dataset.v, sel = new Set(answers.days || []);
  sel.has(d) ? sel.delete(d) : sel.add(d);
  answers.days = DAYS.filter((x) => sel.has(x)); save(answers);
  el.setAttribute('aria-pressed', String(sel.has(d)));
  const c = document.getElementById('ob-dcount');
  if (c) c.textContent = sel.size ? `${sel.size} day${sel.size > 1 ? 's' : ''} a week` : 'Most people start with 2 or 3.';
}

function summary() {
  const a = answers;
  return [
    ['full_name', 'Name', a.full_name],
    ['goal_type', 'Goal', [a.goal_type, a.goal_detail].filter(Boolean).join(': ')],
    ['experience', 'Experience', a.experience],
    ['train_where', 'Trains', a.train_where],
    ['days', 'When', [(a.days || []).join(', '), a.time_of_day].filter(Boolean).join(' · ')],
    ['body', 'Start', [a.height_cm && `${a.height_cm} cm`, a.start_weight_kg && `${a.start_weight_kg} kg`].filter(Boolean).join(' · ')],
    ['diet_pref', 'Food', a.diet_pref],
    ['has_injury', 'Injuries', a.has_injury === 'Yes' ? a.injuries : a.has_injury ? 'None' : ''],
    ['phone', 'Phone', a.phone],
  ];
}

async function finish(btn) {
  const a = answers;
  const missing = visible(a).find((x) => x.type !== 'intro' && x.type !== 'review' && ((x.required && empty(a[x.id])) || (x.type === 'choice' && empty(a[x.id]))));
  if (missing) { idx = visible(a).indexOf(missing); answers._review = true; return render(-1); }
  if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
  try {
    state.profile = await q(sb.from('profiles').update({
      full_name: a.full_name,
      goal: `${a.goal_type}: ${a.goal_detail}`,
      experience: a.experience,
      train_where: a.train_where,
      training_days: [(a.days || []).join(', '), a.time_of_day].filter(Boolean).join(' · '),
      height_cm: a.height_cm ?? null,
      start_weight_kg: a.start_weight_kg ?? null,
      diet_pref: a.diet_pref,
      injuries: a.has_injury === 'Yes' ? a.injuries : 'None',
      phone: a.phone || null,
      onboarded_at: new Date().toISOString(),
    }).eq('id', state.profile.id).select().single());
    try { localStorage.removeItem(key()); } catch { /* ignore */ }
    done();
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Send to Ania and start'; }
    showErr(/column/i.test(e.message) ? 'The app needs a quick database update. Please tell Ania.' : e.message);
  }
}

function done() {
  const coach = (state.coach && state.coach.full_name) || 'Ania';
  mount(html`<div class="ob"><div class="ob-step" style="align-items:center;text-align:center;justify-content:center;min-height:90dvh">
    ${art('success-check-in-sent', 200)}
    <h1 class="ob-q" style="text-align:center">You’re in, ${first(answers)}!</h1>
    <p class="ob-sub" style="text-align:center">${coach} has your answers and will build your first workout. You’ll get a message here when it’s ready.</p>
    <a class="btn primary" href="#/me" style="width:auto;padding:0 30px">Go to Today</a>
  </div></div>`);
  confetti();
}
