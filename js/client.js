import { html, raw, mount, openPage, loading, toast, formData, num, icon, back, tabBar, avatar, fmtDay, fmtTime, daysAgo, todayISO, addDays, dayOf, longDate, lineChart, shrinkImage, onLeave, ring, bars, insightRows, confetti, kg, emptyState, icon3d, mark, countUp } from './ui.js';
import { sb, state, go, q, photoUrl } from './state.js';
import { clientPrograms, programLine, myProgram } from './programs.js';
import { pushAsk, fillAsk, askHandlers } from './push.js';
import { howButton, showHow, swapSheet, loadLibrary } from './library.js';
import { habitsToday } from './habits.js';
import { put, waiting, onBox, settle, withWaiting, orKept, keptWorkout, keptWorkouts, keepWorkout, checkinDraft, keepCheckin } from './offline.js';
import { doneWorkouts, streakOf, lifts, levelledUp, strengthCard, nearly, nearCard, WORKOUTS } from './levels.js';
import { shareWin } from './share.js';
import { weeksText, liftedText, weightText } from './words.js';
import { chatView } from './chat.js';
import { myFood, foodDetailsPage, foodToday } from './nutrition.js';
import { loadData, computeClient, clientInsights, weekStart, beats, setText, autoNote, toReview, DELETED } from './insights.js';
import { trackOf, boxes, planSecs, planMetres, readTime, writeTime, writeMetres, metresText, isLift, groups, groupName, marks, inOrder, minutesOf } from './track.js';

const tabs = (badge) => [
  { id: 'today', href: '#/me', label: 'Today', icon: icon.today },
  { id: 'food', href: '#/me/food', label: 'Food', icon: icon.bowl },
  { id: 'progress', href: '#/me/progress', label: 'Progress', icon: icon.trend },
  { id: 'checkin', href: '#/me/checkin', label: 'Check-in', icon: icon.clip },
  { id: 'chat', href: '#/me/chat', label: 'Ania', icon: icon.chat, badge },
];
const me = () => state.profile;
const coachName = () => state.coach?.full_name || 'Ania';
const unreadCount = async () => (await sb.from('messages').select('id', { count: 'exact', head: true })
  .eq('client_id', me().id).neq('sender_id', me().id).is('read_at', null)).count || 0;
const chev = () => html`<span class="chev">${icon.chev()}</span>`;

export async function route(parts) {
  loading();
  if (!parts[0]) return today();
  if (parts[0] === 'workout') return workout(parts[1]);
  if (parts[0] === 'program') return myProgram(me().id, parts[1]);
  if (parts[0] === 'workouts') return allWorkouts();
  if (parts[0] === 'checkin') return checkin(parts[1]);
  if (parts[0] === 'food') return parts[1] === 'details' ? foodDetailsPage() : myFood(tabBar(tabs(0), 'food'), parts[1]);
  if (parts[0] === 'progress') return progress();
  if (parts[0] === 'chat') return chatView({ clientId: me().id, title: coachName(), subtitle: 'Your coach', backHref: '#/me', face: state.coach?.id });
  go('#/me');
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

// ── Today ──
async function today() {
  const { mount } = openPage();
  const p = me();
  if (waiting().length) await settle(3000);
  const [data, upcoming, lastMsg, unread, programs, food, done] = await Promise.all([
    loadData(p.id),
    q(sb.from('workouts').select('id, title, scheduled_on, note, completed_at, workout_items(exercise, sets, reps, track, rest_s)').eq('client_id', p.id)
      .is('completed_at', null).gte('scheduled_on', addDays(todayISO(), -7)).order('scheduled_on').limit(20)),
    q(sb.from('messages').select('body, created_at, read_at').eq('client_id', p.id).neq('sender_id', p.id).neq('body', DELETED).order('created_at', { ascending: false }).limit(8)),
    unreadCount(),
    clientPrograms(p.id),
    foodToday(),
    doneWorkouts(p.id),
  ]);
  const s = computeClient(p, data), run = streakOf(done);
  s.streak = run.n;
  const ins = clientInsights(s);
  // Today's workout first. Without one: a missed one from the last week, then what comes next.
  const next = upcoming.find((w) => w.scheduled_on === todayISO()) || upcoming[0], later = upcoming.filter((w) => w !== next && w.scheduled_on >= todayISO()).slice(0, 2);
  const lastReply = data.checkins.find((c) => c.coach_reply);
  // Ania's own words come before messages the app wrote for her. Feedback already shown below isn't repeated.
  const news = lastMsg.filter((m) => !lastReply || !['I reviewed your check-in: ', 'I updated my feedback on your check-in: '].some((x) => m.body === x + lastReply.coach_reply));
  const fresh = news.filter((m) => !m.read_at), own = fresh.filter((m) => !autoNote(m.body));
  const say = [...own, ...fresh.filter((m) => !own.includes(m))].slice(0, 2);
  const first = (p.full_name || '').split(' ')[0];
  const ws0 = weekStart();
  const days = Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(ws0, i), at = new Date(iso + 'T12:00:00');
    return { l: at.toLocaleDateString(undefined, { weekday: 'narrow' }), name: at.toLocaleDateString(undefined, { weekday: 'long' }), now: iso === todayISO(),
      done: data.workouts.some((w) => w.completed_at && dayOf(w.completed_at) === iso), plan: data.workouts.some((w) => !w.completed_at && w.scheduled_on === iso) };
  });
  const habits = habitsToday(data.habits, data.ticks);
  const mins = next ? Math.max(15, Math.round(minutesOf(next.workout_items) / 5) * 5) : 0;
  const weekLine = s.weekPlanned ? (s.weekDone >= s.weekPlanned ? 'Week complete. Brilliant.' : `${s.weekPlanned - s.weekDone} to go this week`) : 'Ania will plan your week soon';

  const weekCard = html`<section class="hero hero-week ${s.weekPlanned && s.weekDone >= s.weekPlanned ? 'full' : ''}" aria-label="This week">
      <div class="lab">This week</div>
      <div class="score" style="margin-top:14px"><span class="num" role="img" aria-label="${s.weekDone} of ${s.weekPlanned} workouts done">${s.weekDone}<small>/${s.weekPlanned || 0}</small></span>
        <div class="big grow">${weekLine}</div></div>
      <div class="week">${days.map((d) => html`<span class="${d.done ? 'done' : d.plan ? 'plan' : ''} ${d.now ? 'now' : ''}"><i>${d.done ? icon.check() : ''}</i><b aria-hidden="true">${d.l}</b><em class="sr">${d.name}${d.done ? ', trained' : d.plan ? ', workout planned' : ', rest'}</em></span>`)}</div>
      <div class="dim">${s.streak ? `${s.streak}-week streak` : 'Finish one workout to start a streak'}${s.volNow ? ` · ${kg(s.volNow)} lifted` : ''}</div>
    </section>`;
  const nextCard = next ? html`<a href="#/me/workout/${next.id}" class="hero hero-photo" style="display:flex;flex-direction:column;gap:8px;text-decoration:none">
      <div class="lab">${next.scheduled_on < todayISO() ? 'Catch up · ' + fmtDay(next.scheduled_on) : 'Next workout · ' + fmtDay(next.scheduled_on)}</div>
      <div><div class="big">${next.title}</div><div class="dim" style="color:#fff;margin-top:4px">${next.workout_items.length} exercise${next.workout_items.length === 1 ? '' : 's'} · about ${mins} min</div></div>
      ${next.workout_items.length ? html`<div class="exnames">${next.workout_items.map((i) => i.exercise).join(', ')}</div>` : ''}
      <span class="btn primary" style="margin-top:4px">${raw('<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12-7.5z"/></svg>')}${data.logs.some((l) => l.workout_id === next.id) ? 'Continue' : 'Start'} workout</span>
    </a>` : emptyState('dumbbell', 'No workout planned yet', `${coachName()} will add your next one. You’ll get a message.`);
  const lines = say.length ? say : news.filter((m) => !autoNote(m.body)).slice(0, 1);
  const fromCoach = lines.length ? html`<div><h2 class="sh">Latest from ${coachName()}${fresh.length ? ` · ${fresh.length} new` : ''}</h2>
      <a href="#/me/chat" class="card row said-row">${avatar(coachName(), state.coach?.id, 40)}<div class="grow">${lines.map((m) => html`<div class="oneline"><div class="t">${m.body}</div><div class="s">${fmtDay(m.created_at)} · ${fmtTime(m.created_at)}</div></div>`)}</div>${chev()}</a></div>` : '';
  const reply = lastReply ? html`<div class="card pad" style="display:flex;gap:12px">${avatar(coachName(), state.coach?.id, 36)}<div class="grow"><div class="xs" style="font-weight:500">${coachName()} on your check-in</div><p class="t" style="margin:0;font-size:15px;line-height:21px;white-space:pre-wrap">${lastReply.coach_reply}</p></div></div>` : '';
  // What comes next, the program and all workouts sit together, high on the page.
  const soon = html`<div><h2 class="sh">${later.length || programs[0] ? 'Coming up' : 'Workouts'}</h2><div class="card">${later.map((w) => html`
      <a class="row" href="#/me/workout/${w.id}"><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div>${chev()}</a>`)}
      ${programs[0] ? html`<a class="row" href="#/me/program/${programs[0].id}"><div class="grow"><div class="t">${programs[0].name}</div><div class="s">${programLine(programs[0])}</div></div>${chev()}</a>` : ''}
      <a class="row" href="#/me/workouts"><div class="grow"><div class="t">All workouts</div></div>${chev()}</a></div></div>`;
  // A workout due today comes first, so Start shows without scrolling.
  mount(html`<div class="page">
    <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px">
      <div><div class="kicker">${longDate()}</div><h1 class="hi">${greeting()}${first ? ', ' + first : ''}</h1></div>
      <a href="#/me/profile" aria-label="Your details and sign out" style="margin-bottom:2px">${avatar(p.full_name, p.id, 44)}</a>
    </div>

    ${next && next.scheduled_on <= todayISO() ? [nextCard, weekCard] : [weekCard, nextCard]}

    ${own.length ? fromCoach : ''}

    ${soon}

    ${food.view}

    ${nearCard(nearly(done, run))}

    ${pushAsk()}

    ${habits.view}

    ${next?.note ? html`<div class="card pad" style="display:flex;gap:12px">${avatar(coachName(), state.coach?.id, 36)}<div class="grow"><div class="xs" style="font-weight:500">${coachName()}’s note</div><div class="t" style="font-size:15px;line-height:21px">${next.note}</div></div></div>` : ''}

    ${ins.length ? html`<div><h2 class="sh">For you</h2>${insightRows(ins.slice(0, 4), { tap: true })}</div>` : ''}

    ${own.length ? '' : fromCoach}

    ${reply}
  </div>${tabBar(tabs(unread), 'today')}`, { ...askHandlers, ...habits.handlers, ...food.handlers });
  fillAsk();
  const stop = habits.start(); if (stop) onLeave(stop);
  if (next) loadWorkout(next.id).then(keepWorkout).catch(() => {}); // so it opens in a gym without signal
}

// Shown when a page can't load because there is no signal.
export function offlinePage() {
  const ws = keptWorkouts(), n = waiting().length;
  mount(html`<div class="page" data-offline>
    <div style="padding:0 4px"><div class="kicker">${longDate()}</div><h1>No signal</h1></div>
    <p class="s" style="margin:0;padding:0 4px">${ws.length ? 'You can still train. Your sets are saved on this phone and sent when the signal is back.' : 'This page needs a connection. Your next workout is kept on this phone once you’ve opened Today with signal.'}</p>
    ${ws.length ? html`<div><h2 class="sh">On this phone</h2><div class="card">${ws.map(({ w }) => html`<a class="row" href="#/me/workout/${w.id}"><span class="ic-wrap">${icon.dumbbell()}</span><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div>${chev()}</a>`)}</div></div>` : ''}
    ${n ? html`<p class="s" style="margin:0;padding:0 4px">${n} tick${n > 1 ? 's' : ''} waiting to be sent.</p>` : ''}
    <button class="btn ghost" data-act="again">Try again</button>
  </div>${tabBar(tabs(0), '')}`, { again() { if (state.offline) state.profile = null; go(location.hash || '#/me'); } });
}

async function allWorkouts() {
  const { mount } = openPage();
  const get = (b) => q(b(sb.from('workouts').select('id, title, scheduled_on, completed_at').eq('client_id', me().id)).limit(60)), t = todayISO();
  const [soon, past] = await Promise.all([get((b) => b.gt('scheduled_on', t).order('scheduled_on')), get((b) => b.lte('scheduled_on', t).order('scheduled_on', { ascending: false }))]);
  const list = (title, ws) => (ws.length ? html`<div><h2 class="sh">${title}</h2><div class="card">${ws.map((w) => html`<a class="row" href="#/me/workout/${w.id}"><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div>${w.completed_at ? html`<span class="pill ok">Done</span>` : w.scheduled_on < t ? html`<span class="pill bad">Missed</span>` : ''}${chev()}</a>`)}</div></div>` : '');
  mount(html`<div class="page">${back('#/me', 'Today')}<h1 class="sm">Workouts</h1>
    ${soon.length || past.length ? html`${list('Coming up', soon)}${list('Today and earlier', past)}` : html`<p class="empty">No workouts yet.</p>`}
  </div>${tabBar(tabs(0), 'today')}`);
}

// ── Workout logger ──
// A weight Ania planned as one clear number ("45 kg" or "45"). Not "RPE 8", "70%" or a range.
const plannedKg = (s) => String(s ?? '').trim().match(/^(\d+(?:[.,]\d+)?)\s*(?:kg)?$/i)?.[1].replace(',', '.');
const firstNum = (s) => { const m = String(s ?? '').match(/[\d.,]+/); return m ? m[0].replace(',', '.') : ''; };
// Everything the workout page needs, in one piece that can also be kept on the phone.
async function loadWorkout(id) {
  const w = await q(sb.from('workouts').select('*, workout_items(*, exercises(name, how, video_url))').eq('id', id).single());
  w.workout_items.sort((a, b) => a.position - b.position);
  const names = [...new Set(w.workout_items.map((i) => i.exercise))];
  const [logs, prev] = await Promise.all([
    q(sb.from('set_logs').select('*').eq('workout_id', id)),
    names.length ? q(sb.from('set_logs').select('kg, reps, secs, metres, set_no, done_at, workout_id, workout_items!inner(exercise)').eq('client_id', me().id).neq('workout_id', id).in('workout_items.exercise', names).order('done_at', { ascending: false }).limit(400)) : [],
  ]);
  const lastTime = {}, bestBefore = {};
  for (const r of prev) {
    const ex = r.workout_items?.exercise;
    if (!lastTime[ex]) lastTime[ex] = { workout_id: r.workout_id, sets: [] };
    if (lastTime[ex].workout_id === r.workout_id) lastTime[ex].sets.push(r);
    if (Number(r.kg) && isLift(r) && (!bestBefore[ex] || beats(r, bestBefore[ex]))) bestBefore[ex] = r;
  }
  for (const ex in lastTime) lastTime[ex].sets.sort((a, b) => a.set_no - b.set_no);
  return { w, logs: withWaiting(id, logs), lastTime, bestBefore };
}

// The rest clock lives outside the page, so it keeps running when an exercise is swapped or the page is opened again.
const rest = { workout: null, endAt: 0, next: '' };
const quiet = { get on() { try { return localStorage.getItem('restsound') === 'off'; } catch { return false; } }, set on(v) { try { v ? localStorage.setItem('restsound', 'off') : localStorage.removeItem('restsound'); } catch { /* ignore */ } } };
let audio = null;
// Phones only allow sound that was prepared during a tap.
const readySound = () => { if (quiet.on) return; try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { /* no sound on this phone */ } };
function beep() {
  if (quiet.on || !audio) return;
  try {
    for (const at of [0, 0.22]) {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
      o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.18);
    }
  } catch { /* ignore */ }
}

// What stands in the two boxes before a set is done: the plan first, then last time.
function startA(it, box, l, lp) {
  if (box.a !== 'kg') return writeMetres(l ? l.metres : trackOf(it) === 'distance' ? planMetres(it.reps) ?? lp?.metres : null, box.a);
  if (l) return l.kg ?? '';
  return it.swapped_from ? lp?.kg ?? '' : plannedKg(it.load) ?? lp?.kg ?? (/kg/i.test(it.load) ? firstNum(it.load) : '');
}
function startB(it, box, l, lp) {
  if (box.b !== 'reps') return writeTime(l ? l.secs : trackOf(it) === 'time' ? planSecs(it.reps) ?? lp?.secs : null, box.b); // a run's time is only known afterwards
  if (l) return l.reps ?? '';
  return /^\d+$/.test(String(it.reps ?? '').trim()) && !it.swapped_from ? String(it.reps).trim() : lp?.reps ?? firstNum(it.reps);
}
function lastCell(lp, box) {
  if (box.b === 'reps') return html`<span class="last" aria-label="Last time ${lp ? `${lp.kg ?? 'no'} kg, ${lp.reps ?? 'no'} reps` : 'nothing'}">${lp ? html`${lp.kg ?? '–'}<small>× ${lp.reps ?? '–'}</small>` : '–'}</span>`;
  const time = lp?.secs != null ? writeTime(lp.secs, box.b) + (box.b === 'sec' ? ' s' : '') : '', far = lp?.metres != null ? `${writeMetres(lp.metres, box.a === 'm' ? 'm' : 'km')} ${box.a === 'm' ? 'm' : 'km'}` : '', kilos = Number(lp?.kg) ? `${Number(lp.kg)} kg` : '';
  const [big, small] = (box.a === 'kg' ? [time, kilos] : [far, time]).filter(Boolean);
  return html`<span class="last" aria-label="Last time ${big ? [big, small].filter(Boolean).join(', ') : 'nothing'}">${big || '–'}${small ? html`<small>${small}</small>` : ''}</span>`;
}

async function workout(id, at) {
  const { mount, go } = openPage();
  const data = await orKept(() => loadWorkout(id), keptWorkout(id));
  const { w, lastTime, bestBefore } = data, logs = withWaiting(id, data.logs);
  const ended = waiting().find((o) => o.kind === 'finish' && o.workout === id);
  if (ended) w.completed_at ||= ended.at;
  const items = w.workout_items;
  const order = inOrder(items), labels = marks(items), groupOf = (id) => groups(items).find((g) => g.some((it) => it.id === id));
  const keep = () => keepWorkout({ w, logs, lastTime, bestBefore });
  keep();
  const logged = (itemId, n) => logs.find((l) => l.item_id === itemId && l.set_no === n);
  const total = items.reduce((a, i) => a + i.sets, 0);
  const pctDone = () => (total ? Math.round((logs.length / total) * 100) : 0);
  const drop = (item, n) => { const i = logs.findIndex((l) => l.item_id === item && l.set_no === n); if (i >= 0) logs.splice(i, 1); };

  let lock = null;
  navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
  let timer = null, closer = null, sayLater = null;
  onLeave(() => { lock?.release?.(); clearInterval(timer); clearTimeout(closer); clearTimeout(sayLater); });

  mount(html`<div class="page notabs" style="padding-top:0">
    <div class="progress" aria-hidden="true"><i id="bar" style="--p:${pctDone() / 100}"></i></div>
    <div style="padding-top:calc(env(safe-area-inset-top) + 14px)">${back('#/me', 'Today')}</div>
    <div class="wohead"><div class="grow"><div class="kicker">${fmtDay(w.scheduled_on)}${w.completed_at ? ' · Done' : ''}</div><h1 class="sm">${w.title}</h1>
      <div class="s" id="count">${logs.length} of ${total} sets · ${pctDone()}%</div>
      <div class="s" id="sync" role="status"></div></div>
      <button class="chip sound" type="button" data-act="sound" aria-pressed="${quiet.on ? 'false' : 'true'}">Rest sound ${quiet.on ? 'off' : 'on'}</button></div>
    ${w.note ? html`<div class="card pad" style="display:flex;gap:12px">${avatar(coachName(), state.coach?.id, 32)}<div class="t grow" style="font-size:15px;line-height:21px">${w.note}</div></div>` : ''}
    ${groups(items).map((g) => (g.length > 1 ? html`<div class="superset" role="group" aria-label="${groupName(g)}: ${g.map((it) => it.exercise).join(', ')}">
      <div class="ssname"><b>${groupName(g)}</b> One set of each, then rest</div>${g.map(card)}</div>` : card(g[0])))}
    ${items.length ? '' : html`<p class="empty">${coachName()} hasn’t added exercises yet.</p>`}
    <button class="btn primary" data-act="finish">${w.completed_at ? 'Done · back to Today' : 'Finish workout'}</button>
    <div style="height:70px"></div>
  </div>
  <div class="restbar" id="rest" role="timer" inert>
    ${icon.timer({ size: 24, stroke: '#5DCE40' })}<div class="grow"><div class="restnext" id="restnext">Rest</div><div id="restt" style="font-size:22px;font-weight:500;font-variant-numeric:tabular-nums">1:30</div></div>
    <button class="chip" data-act="less" aria-label="15 seconds less" style="background:rgba(255,255,255,.14);color:#fff">−15</button>
    <button class="chip" data-act="more" aria-label="15 seconds more" style="background:rgba(255,255,255,.14);color:#fff">+15</button>
    <button class="chip" data-act="skip" style="background:#fff;color:var(--on-light)">Skip</button>
  </div><p class="sr" role="status" id="restsay"></p>`, {
    // Saved on this phone at once, then sent. Without signal it waits and is sent later.
    tick(el) {
      const { item } = el.dataset, n = Number(el.dataset.n);
      readySound();
      if (logged(item, n)) {
        drop(item, n); show(item, n);
        return put(`s|${item}|${n}`, { kind: 'set', workout: w.id, item, no: n, row: null });
      }
      const row = readRow(item, n);
      if (!row) return toast(wrong(item));
      logs.push(row); show(item, n);
      const now = groupOf(item).find((it) => it.id !== item && it.sets >= n && !logged(it.id, n)); // still to do in this round
      if (logs.length >= total) stopRest(); else if (now) goNow(now, n); else startRest(Number(el.dataset.rest), nextAfter(item, n));
      put(`s|${item}|${n}`, { kind: 'set', workout: w.id, item, no: n, row });
    },
    // Changing the numbers of a set that is already ticked saves the new ones.
    fix(el) {
      const { item } = el.dataset, n = Number(el.dataset.n), was = logged(item, n);
      if (!was) return;
      const row = readRow(item, n);
      if (!row) return toast(wrong(item));
      if (['kg', 'reps', 'secs', 'metres'].every((k) => (row[k] ?? null) === (was[k] ?? null))) return;
      row.done_at = was.done_at;
      drop(item, n); logs.push(row); keep();
      put(`s|${item}|${n}`, { kind: 'set', workout: w.id, item, no: n, row });
    },
    how(el) { showHow(items[+el.dataset.i].exercises); },
    async swap(el) {
      const it = items[+el.dataset.i];
      if (logs.some((l) => l.item_id === it.id)) return toast('Untick its sets first, then swap.');
      if (state.offline || !navigator.onLine) return toast('Swapping needs a connection. You can still do and tick the other exercises.');
      if (el.disabled) return;
      el.disabled = true;
      let lib;
      try { lib = await loadLibrary(); } finally { el.disabled = false; }
      if (!el.isConnected) return;
      swapSheet(lib, it, async (x) => {
        try {
          await settle(3000); // an untick may still be on its way
          await q(sb.rpc('swap_item', { p_item: it.id, p_exercise: x?.id ?? null }));
          if (!el.isConnected) return;
          // Numbers typed for the other exercises stay.
          const typed = [...document.querySelectorAll('.sets input')].filter((i) => i.dataset.item !== it.id).map((i) => [i.id, i.value]);
          await workout(id, it.id);
          for (const [k, v] of typed) { const i = document.getElementById(k); if (i) i.value = v; }
          toast(x ? `Swapped to ${x.name}` : 'Back to the planned exercise');
        } catch (e) { toast(e.message); }
      });
    },
    sound(el) {
      quiet.on = !quiet.on; readySound(); beep();
      el.textContent = `Rest sound ${quiet.on ? 'off' : 'on'}`; el.setAttribute('aria-pressed', String(!quiet.on));
    },
    less() { rest.endAt = Math.max(Date.now(), rest.endAt - 15000); paint(); },
    more() { rest.endAt = Math.max(Date.now(), rest.endAt) + 15000; runRest(); },
    skip() { stopRest(); },
    async finish() {
      stopRest();
      if (w.completed_at) return go('#/me');
      w.completed_at = new Date().toISOString(); keep();
      put(`f|${w.id}`, { kind: 'finish', workout: w.id, at: w.completed_at });
      const sent = await settle(4000);
      summary(sent);
    },
  });

  function card(it) {
    const idx = items.indexOf(it), g = groupOf(it.id), box = boxes(it), lt = lastTime[it.exercise], old = it.swapped_from;
    return html`<section class="card exc" aria-label="${it.exercise}" data-at="${it.id}">
      <div class="exhead"><span class="exno">${labels[idx]}</span><div class="t grow">${it.exercise}</div><div class="exbtns">${howButton(it.exercises, idx)}${w.completed_at ? '' : html`<button type="button" class="chip howto" data-act="swap" data-i="${idx}" aria-label="Swap ${it.exercise}">Swap</button>`}</div></div>
      <div class="exinfo">
        <div class="s">${it.sets} × ${it.reps}${it.load && !old ? ' · ' + it.load : ''}${it.rest_s && it === g.at(-1) ? ` · rest ${it.rest_s} s` : ''}</div>
        ${old ? html`<div class="xs" style="margin-top:4px">Instead of ${old}</div>` : ''}
        ${it.cue && !old ? html`<div class="xs" style="margin-top:4px;color:#fff;background:var(--accent-soft);display:inline-block;padding:3px 8px;border-radius:8px">${it.cue}</div>` : ''}
      </div>
      <div class="sets"><span class="hd">Set</span><span class="hd">Last</span><span class="hd">${box.a}</span><span class="hd">${{ reps: 'Reps', sec: 'Sec', min: 'Min' }[box.b]}</span><span></span></div>
      ${Array.from({ length: it.sets }, (_, k) => k + 1).map((n) => { const l = logged(it.id, n); const lp = lt?.sets.find((x) => x.set_no === n); return html`
      <div class="sets">
        <span class="t" style="font-weight:500;padding-left:6px">${n}</span>
        ${lastCell(lp, box)}
        <input data-change="fix" data-item="${it.id}" data-n="${n}" aria-label="${it.exercise} set ${n} ${{ kg: 'kg', km: 'kilometres', m: 'metres' }[box.a]}" inputmode="decimal" id="kg-${it.id}-${n}" value="${startA(it, box, l, lp)}">
        <input data-change="fix" data-item="${it.id}" data-n="${n}" aria-label="${it.exercise} set ${n} ${{ reps: 'reps', sec: 'seconds', min: 'minutes' }[box.b]}" inputmode="${box.b === 'min' ? 'text' : 'numeric'}" ${box.b === 'min' ? raw('placeholder="0:00"') : ''} id="r-${it.id}-${n}" value="${startB(it, box, l, lp)}">
        <button class="tick" data-act="tick" data-item="${it.id}" data-n="${n}" data-rest="${g.at(-1).rest_s || 90}" aria-pressed="${l ? 'true' : 'false'}" aria-label="Set ${n} of ${it.exercise} done"><i>${icon.check()}</i></button>
      </div>`; })}
    </section>`;
  }

  function readRow(item, n) {
    const box = boxes(items.find((it) => it.id === item)), a = num(document.getElementById(`kg-${item}-${n}`).value), typed = document.getElementById(`r-${item}-${n}`).value;
    const b = box.b === 'reps' ? num(typed) : readTime(typed, box.b), metres = box.a === 'kg' || a == null ? null : Math.round(a * (box.a === 'km' ? 1000 : 1));
    if (Number.isNaN(a) || Number.isNaN(b) || (box.b !== 'reps' && b > 86400) || metres > 1000000) return null;
    if (box.b !== 'reps' && b == null && metres == null) return null; // nothing to save
    return { item_id: item, workout_id: w.id, client_id: me().id, set_no: n, kg: box.a === 'kg' ? a : null, reps: box.b === 'reps' && b != null ? Math.round(b) : null, secs: box.b === 'reps' ? null : b, metres, done_at: new Date().toISOString() };
  }
  function wrong(item) {
    const box = boxes(items.find((it) => it.id === item));
    if (box.b === 'reps') return 'Use numbers only for kg and reps, for example 40 and 8.';
    if (box.b === 'sec') return 'Fill in the seconds, for example 40. Or write 1:10.';
    return box.a === 'kg' ? 'Fill in the minutes, for example 2 or 1:30.' : 'Fill in the distance or the time, for example 5 and 31:20.';
  }
  function show(item, n) {
    document.querySelector(`[data-act=tick][data-item="${item}"][data-n="${n}"]`)?.setAttribute('aria-pressed', String(Boolean(logged(item, n))));
    document.getElementById('count').textContent = `${logs.length} of ${total} sets · ${pctDone()}%`;
    document.getElementById('bar').style.setProperty('--p', pctDone() / 100);
    keep();
  }
  // The next set that isn't ticked yet: first in this exercise or superset, then further down, then from the top.
  function nextAfter(item, n) {
    const here = order.findIndex((x) => x.it.id === item && x.n === n);
    const x = [...order.slice(here + 1), ...order.slice(0, here)].find((y) => !logged(y.it.id, y.n));
    return x ? `Next: set ${x.n}, ${x.it.exercise}` : 'Rest';
  }

  // Says so when ticks have been waiting for more than a moment.
  const sync = () => {
    clearTimeout(sayLater);
    const say = () => {
      const n = waiting().length, el = document.getElementById('sync');
      if (el) el.textContent = n ? `No signal: ${n} change${n > 1 ? 's' : ''} saved on this phone, sent when you’re back online.` : '';
    };
    if (waiting().length) sayLater = setTimeout(say, 1500); else say();
  };
  onLeave(onBox((refused) => {
    sync();
    if (!refused || refused.op.kind !== 'set' || refused.op.workout !== w.id) return;
    const { item, no } = refused.op;
    drop(item, no); show(item, no); stopRest();
    toast('That set couldn’t be saved. Ania may have changed this workout: go back and open it again.');
  }));
  sync();

  // Counts to a clock time, so it stays right if the phone locks or the app is in the background.
  const restEl = document.getElementById('rest'), restT = document.getElementById('restt'), restSay = document.getElementById('restsay');
  const paint = () => {
    const left = Math.max(0, Math.ceil((rest.endAt - Date.now()) / 1000));
    const text = left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Go!';
    if (restT.textContent !== text) restT.textContent = text; // drawing more often than once a second holds up the keyboard on iPhone
    return left;
  };
  const openRest = (on) => { restEl.classList.toggle('open', on); restEl.inert = !on; };
  // Inside a superset there is no rest: it says what to do now and brings it into view.
  function goNow(it, n) {
    stopRest(); restEl.classList.add('now'); rest.next = `Now: set ${n}, ${it.exercise}`;
    document.getElementById('restnext').textContent = rest.next; restT.textContent = 'No rest'; restSay.textContent = `No rest. ${rest.next}`; openRest(true);
    document.getElementById(`kg-${it.id}-${n}`).closest('.sets').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    closer = setTimeout(stopRest, 5000);
  }
  function startRest(sec, next) { Object.assign(rest, { workout: w.id, endAt: Date.now() + sec * 1000, next }); runRest(); }
  function runRest() {
    clearInterval(timer); clearTimeout(closer); restSay.textContent = ''; restEl.classList.remove('now');
    document.getElementById('restnext').textContent = rest.next; paint(); openRest(true);
    timer = setInterval(() => {
      if (paint() > 0) return;
      clearInterval(timer); restSay.textContent = `Rest over. ${rest.next}`; navigator.vibrate?.(200); beep(); rest.workout = null; closer = setTimeout(stopRest, 2500);
    }, 250);
  }
  function stopRest() { clearInterval(timer); clearTimeout(closer); rest.workout = null; openRest(false); }
  if (rest.workout === w.id && rest.endAt > Date.now()) runRest();
  if (at) document.querySelector(`[data-at="${at}"]`)?.scrollIntoView({ block: 'center' });

  function summary(sent) {
    const vol = logs.reduce((a, l) => a + (Number(l.kg) || 0) * (Number(l.reps) || 0), 0), far = logs.reduce((a, l) => a + (l.metres || 0), 0);
    const startTs = logs.map((l) => l.done_at).sort()[0];
    let mins = startTs ? Math.max(1, Math.round((Date.now() - new Date(startTs)) / 60000)) : null;
    if (mins > 240) mins = null;
    const pbs = [];
    for (const ex of new Set(items.map((i) => i.exercise))) { // the same exercise can be planned twice
      const ids = items.filter((i) => i.exercise === ex).map((i) => i.id);
      const top = logs.filter((l) => ids.includes(l.item_id) && Number(l.kg) && isLift(l)).reduce((a, l) => (!a || beats(l, a) ? l : a), null);
      if (top && bestBefore[ex] && beats(top, bestBefore[ex])) pbs.push({ ex, text: setText(top) });
    }
    const pbText = pbs.map((x) => `${x.ex}: ${x.text}`), setWord = logs.length === 1 ? 'set' : 'sets';
    const win = (weights) => ({ label: pbs.length ? 'New personal best' : 'Workout complete', title: pbs.length ? pbs[0].ex : w.title,
      line: pbs.length ? (weights ? pbs[0].text : 'Stronger than ever before') : `${items.length} exercise${items.length === 1 ? '' : 's'} done`,
      stats: [[String(logs.length), setWord], weights && vol && [kg(vol), 'lifted'], far && [metresText(far), 'covered'], mins && [`${mins}`, mins === 1 ? 'minute' : 'minutes']].filter(Boolean) });
    const msg = `Finished ${w.title}! ${logs.length} ${setWord}${vol ? `, ${Math.round(vol)} kg lifted` : ''}${far ? `, ${metresText(far)} covered` : ''}${pbs.length ? `. New best: ${pbText.join(', ')}` : ''}.`;
    mount(html`<div class="page notabs stage" style="padding-top:calc(env(safe-area-inset-top) + 60px);align-items:center;text-align:center">
      ${mark(pbs.length ? 'trophy' : 'check', 112, 'go')}
      <div><h1 class="sm">Workout complete</h1><p class="s" style="margin:6px 0 0">${w.title} · ${fmtDay(todayISO())}</p>
        <p class="t" style="margin:12px 0 0">${pbs.length ? `You beat your best on ${pbs[0].ex}.` : logs.length >= total ? 'Every set done. That’s how progress is made.' : 'You showed up, and that counts.'}</p></div>
      <div class="kpis" style="width:100%">
        <div class="kpi"><b data-up>${logs.length}</b><span class="xs">${logs.length === 1 ? 'Set' : 'Sets'}</span></div>
        <div class="kpi"><b data-up>${vol || !far ? (vol ? kg(vol) : '–') : metresText(far)}</b><span class="xs">${vol || !far ? 'Lifted' : 'Distance'}</span></div>
        <div class="kpi"><b data-up>${mins ? mins + ' min' : '–'}</b><span class="xs">Time</span></div>
      </div>
      ${pbs.length ? html`<div class="card pad" style="width:100%;display:flex;gap:12px;align-items:center;text-align:left">${mark('trophy', 48, 'go')}<div><div class="t" style="font-weight:500">New personal best${pbs.length > 1 ? 's' : ''}</div><div class="s">${pbText.join(' · ')}</div></div></div>` : ''}
      <div id="after" style="width:100%;display:flex;flex-direction:column;gap:12px;text-align:left"></div>
      ${sent ? '' : html`<p class="s" style="margin:0">Saved on this phone. ${coachName()} sees it once you have signal and the app is open.</p>`}
      <div style="display:flex;flex-direction:column;gap:10px;width:100%">
        <a class="btn primary" data-act="tell" href="#">Tell ${coachName()} how it went</a>
        ${logs.length ? html`<button class="btn ghost" type="button" data-act="share">${icon.share({ size: 20 })} Share your win</button>` : ''}
        <a class="btn ghost" href="#/me">Back to Today</a>
      </div></div>`, {
      async tell() { await q(sb.from('messages').insert({ client_id: me().id, sender_id: me().id, body: msg })); go('#/me/chat'); },
      share() { return shareWin(win, vol > 0); },
    });
    confetti(); countUp();
    // What this workout changed: new levels and the next badge. Needs the sets to be in the database.
    if (sent) Promise.all([lifts(me().id), lifts(me().id, w.id), doneWorkouts(me().id)]).then(([now, before, done]) => {
      const box = document.getElementById('after'), up = levelledUp(now, before); if (!box) return;
      box.innerHTML = String(html`${up.length ? html`<div class="card">${up.slice(0, 3).map((l) => html`<div class="row"><span class="ic-wrap">${icon.bolt()}</span><div class="grow"><div class="t">${l.exercise} is now level ${l.level}</div><div class="s">${l.gain}% stronger than at the start</div></div></div>`)}</div>` : ''}${nearCard(nearly(done, streakOf(done)))}`);
    }).catch(() => {});
  }
}

// ── Weekly check-in ──
const scale = (name, label, lo, hi, now) => html`<div class="field"><span>${label} <span style="font-weight:400">(1 ${lo} – 5 ${hi})</span></span>
  <div class="seg" role="radiogroup" aria-label="${label}">${[1, 2, 3, 4, 5].map((v) => html`<label><input type="radio" name="${name}" value="${v}" ${v === now ? 'checked' : ''}><span>${v}</span></label>`)}</div></div>`;

// With an id it opens one already sent, to read Ania's reply or fix a mistake.
async function checkin(id) {
  const { mount, go } = openPage();
  const files = {}, gone = new Set();
  let sent = false;
  const old = id ? await q(sb.from('checkins').select('*').eq('id', id).single()) : null;
  const shown = old ? Object.fromEntries(await Promise.all(['front', 'side', 'back'].map(async (k) => [k, await photoUrl(old['photo_' + k])]))) : {};
  const has = (k) => Boolean(old?.['photo_' + k]);
  const draft = old ? null : checkinDraft();
  const val = (k) => old?.[k] ?? draft?.[k] ?? '', mark5 = (k) => old?.[k] ?? (Number(draft?.[k]) || undefined);
  const last = old ? null : (await q(sb.from('checkins').select('weight_kg, waist_cm, hips_cm, chest_cm, created_at').eq('client_id', me().id).order('created_at', { ascending: false }).limit(1)))[0];
  const sendLabel = old ? 'Save changes' : `Send to ${coachName()}`;
  const ph = (k) => (last?.[k] != null ? `Last: ${last[k]}` : '');
  mount(html`<div class="page ${old ? 'notabs' : ''}">
    ${old ? html`${back('#/me/progress', 'Progress')}<div style="padding:0 4px"><div class="kicker">Sent ${fmtDay(old.created_at)}${old.edited_at ? ` · changed ${fmtDay(old.edited_at)}` : ''}</div><h1 class="sm">Your check-in</h1></div>
    ${old.coach_reply ? html`<div class="card pad" style="display:flex;gap:12px">${avatar(coachName(), state.coach?.id, 36)}<div class="grow"><div class="xs" style="font-weight:500">${coachName()}’s feedback</div><p class="t" style="margin:4px 0 0;white-space:pre-wrap">${old.coach_reply}</p></div></div>` : ''}` : html`<div style="padding:0 4px"><div class="kicker">${last ? 'Last one: ' + fmtDay(last.created_at) : 'Your first one'}</div><h1>Check-in</h1></div>`}
    <form data-form="send" style="display:flex;flex-direction:column;gap:16px">
      <div><h2 class="sh">1 · Body</h2><div class="card pad"><div class="grid2">
        <label class="field"><span>Weight (kg)</span><input class="in" name="weight_kg" inputmode="decimal" value="${val('weight_kg')}" placeholder="${ph('weight_kg')}" required></label>
        <label class="field"><span>Waist (cm)</span><input class="in" name="waist_cm" inputmode="decimal" value="${val('waist_cm')}" placeholder="${ph('waist_cm')}"></label>
        <label class="field"><span>Hips (cm)</span><input class="in" name="hips_cm" inputmode="decimal" value="${val('hips_cm')}" placeholder="${ph('hips_cm')}"></label>
        <label class="field"><span>Chest (cm)</span><input class="in" name="chest_cm" inputmode="decimal" value="${val('chest_cm')}" placeholder="${ph('chest_cm')}"></label>
      </div></div></div>
      <div><h2 class="sh">2 · How the week felt</h2><div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        ${scale('energy', 'Energy', 'low', 'great', mark5('energy'))}
        ${scale('sleep', 'Sleep', 'poor', 'great', mark5('sleep'))}
        ${scale('hunger', 'Hunger', 'starving', 'full', mark5('hunger'))}
        ${scale('adherence', 'Stuck to the plan', 'not at all', 'fully', mark5('adherence'))}
      </div></div>
      <div><h2 class="sh">3 · Photos</h2><div class="card pad" style="display:flex;flex-direction:column;gap:10px">
        ${me().consent_photos_at ? html`<div class="xs">Same spot, same light, same time of day. Other clients never see them.</div>
        <div class="photos">${['front', 'side', 'back'].map((k) => html`<div class="photocol"><label class="photo" id="ph-${k}">${shown[k] ? html`<img alt="" src="${shown[k]}">` : ''}<span class="hint">${icon.plus({ size: 24 })}${k[0].toUpperCase() + k.slice(1)}</span><input type="file" accept="image/*" data-change="pick" data-k="${k}" aria-label="${k} photo"></label><button class="chip" type="button" data-act="unpick" data-k="${k}" aria-label="Remove ${k} photo" ${has(k) ? '' : 'hidden'}>Remove</button></div>`)}</div>` : html`<p class="s" style="margin:0">Photos are off. You can allow them under <a href="#/me/profile" style="color:var(--accent-text)">Your details</a>.</p>`}
      </div></div>
      <div><h2 class="sh">4 · Notes</h2><label class="field"><textarea class="in" name="notes" aria-label="Anything to tell ${coachName()}" placeholder="Wins, struggles, questions for ${coachName()}">${val('notes')}</textarea></label></div>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">${sendLabel}</button>
      ${old ? html`<p class="s" style="margin:0;text-align:center">${coachName()} sees that you changed it.</p>` : ''}
    </form>
  </div>${old ? '' : tabBar(tabs(0), 'checkin')}`, {
    pick(el) {
      const f = el.files[0]; if (!f) return;
      files[el.dataset.k] = f;
      const box = document.getElementById('ph-' + el.dataset.k);
      box.querySelectorAll('img').forEach((x) => x.remove());
      const img = document.createElement('img'); img.alt = ''; img.src = URL.createObjectURL(f);
      box.prepend(img);
      document.querySelector(`[data-act=unpick][data-k=${el.dataset.k}]`).hidden = false;
    },
    unpick(el) {
      const { k } = el.dataset, box = document.getElementById('ph-' + k);
      delete files[k]; if (has(k)) gone.add(k);
      box.querySelectorAll('img').forEach((x) => x.remove());
      box.querySelector('input').value = '';
      el.hidden = true; box.querySelector('input').focus();
    },
    async send(f) {
      const d = formData(f), btn = f.querySelector('button[type=submit]'), err = f.querySelector('#err');
      const body = {};
      for (const [k, label, lo, hi, eg] of [['weight_kg', 'Weight', 25, 350, '62.5'], ['waist_cm', 'Waist', 30, 250, '80'], ['hips_cm', 'Hips', 30, 250, '98'], ['chest_cm', 'Chest', 30, 250, '92']]) {
        body[k] = num(d[k]);
        if (body[k] === null ? k === 'weight_kg' : !(body[k] >= lo && body[k] <= hi)) { err.textContent = `${label} looks off: enter a number, for example ${eg}.`; f[k].focus(); return; }
      }
      // Nothing is picked for them, so Ania never reads an answer they didn't give.
      const blank = [['energy', 'Energy'], ['sleep', 'Sleep'], ['hunger', 'Hunger'], ['adherence', 'Stuck to the plan']].filter(([k]) => !d[k]);
      if (blank.length) { err.textContent = `Pick a number for ${blank.map(([, l]) => l).join(', ')}.`; f[blank[0][0]][0].focus(); return; }
      btn.disabled = true; btn.textContent = old ? 'Saving…' : 'Sending…'; err.textContent = '';
      try {
        const paths = {};
        for (const [k, file] of Object.entries(files)) {
          const blob = await shrinkImage(file);
          const path = `${me().id}/${Date.now()}-${k}.jpg`;
          await q(sb.storage.from('checkins').upload(path, blob, { contentType: 'image/jpeg' }));
          paths['photo_' + k] = path;
        }
        const row = {
          ...body,
          energy: +d.energy, sleep: +d.sleep, hunger: +d.hunger, adherence: +d.adherence, notes: d.notes.trim() || null, ...paths,
        };
        if (old) {
          for (const k of gone) if (!paths['photo_' + k]) row['photo_' + k] = null;
          await q(sb.from('checkins').update(row).eq('id', old.id).select('id').single());
          const unused = ['front', 'side', 'back'].filter((k) => has(k) && 'photo_' + k in row).map((k) => old['photo_' + k]);
          if (unused.length) await q(sb.storage.from('checkins').remove(unused)).catch(() => toast('Saved, but the old photo couldn’t be deleted yet.'));
          toast('Check-in updated');
          return go('#/me/progress');
        }
        await q(sb.from('checkins').insert({ client_id: me().id, ...row }));
        sent = true; keepCheckin(null);
        mount(html`<div class="page notabs stage" style="padding-top:calc(env(safe-area-inset-top) + 60px);align-items:center;text-align:center">
          ${mark('check', 112, 'go')}
          <div><h1 class="sm">Check-in sent</h1><p class="s" style="margin:6px 0 0">${coachName()} will review it and reply here. Nice work showing up.</p></div>
          <a class="btn primary" href="#/me/progress">See your progress</a><a class="btn ghost" href="#/me">Back to Today</a></div>`);
        confetti();
      } catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = sendLabel; }
    },
  });
  if (old) return;
  const form = document.querySelector('[data-form=send]');
  const keep = () => { if (sent) return; const { weight_kg, waist_cm, hips_cm, chest_cm, energy, sleep, hunger, adherence, notes } = formData(form); keepCheckin({ weight_kg, waist_cm, hips_cm, chest_cm, energy, sleep, hunger, adherence, notes }); };
  form.addEventListener('input', keep);
}

const say = (text, style = '') => (text ? html`<p class="s" style="margin:0;${style}">${text}</p>` : '');

// ── Progress (shared with Ania's client view) ──
export async function progressBlocks(p, data) {
  const own = p.id === me().id, s = computeClient(p, data);
  const [done, strong] = await Promise.all([doneWorkouts(p.id), lifts(p.id)]), run = streakOf(done);
  s.streak = run.n; s.totalDone = done.length;
  const cis = [...data.checkins].reverse();
  const pts = cis.filter((c) => c.weight_kg != null).map((c) => ({ y: Number(c.weight_kg), label: fmtDay(c.created_at) }));
  if (p.start_weight_kg && pts.length) pts.unshift({ y: Number(p.start_weight_kg), label: 'Start' });
  // workouts per week, last 8 weeks
  const ws0 = weekStart();
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(ws0, -7 * (7 - i)));
  const perWeek = weeks.map((wk) => data.workouts.filter((w) => w.completed_at && weekStart(new Date(w.completed_at).toLocaleDateString('en-CA')) === wk).length);
  const volDelta = s.volPrev ? Math.round(((s.volNow - s.volPrev) / s.volPrev) * 100) : null;
  const full = await q(sb.from('checkins').select('created_at, photo_front, photo_side, photo_back, waist_cm, hips_cm, chest_cm').eq('client_id', p.id).order('created_at'));
  const withPhotos = full.filter((c) => c.photo_front || c.photo_side || c.photo_back);
  const firstP = withPhotos[0], lastP = withPhotos[withPhotos.length - 1];
  const pick = (c) => c.photo_front || c.photo_side || c.photo_back;
  const pair = firstP && lastP && firstP !== lastP ? await Promise.all([photoUrl(pick(firstP)), photoUrl(pick(lastP))]) : null;
  const lastM = [...full].reverse().find((c) => c.waist_cm || c.hips_cm || c.chest_cm);
  return html`
    ${own ? html`<section class="hero hero-ember hero-total" aria-label="Your progress">
      ${p.goal ? html`<div class="lab">Your goal</div><div class="big">${p.goal}</div>` : ''}
      <div class="score"><span class="num" data-up>${s.totalDone}</span><div class="grow"><div class="big">workout${s.totalDone === 1 ? '' : 's'} done</div><div class="dim">${s.streak ? `${s.streak}-week streak` : 'One this week starts a streak'}</div></div></div>
    </section>` : html`<div class="kpis">
      <div class="kpi"><b>${s.totalDone}</b><span class="xs">Workouts done</span></div>
      <div class="kpi"><b>${s.streak}</b><span class="xs">Week streak</span></div>
      <div class="kpi"><b>${s.sinceStart == null ? '–' : (s.sinceStart > 0 ? '+' : '') + s.sinceStart}</b><span class="xs">kg since start</span></div>
    </div>`}
    <div class="card pad" style="display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;justify-content:space-between;align-items:baseline"><span class="t" style="font-weight:500">Workouts per week</span><span class="xs">8 weeks</span></div>
      ${bars(perWeek, { labels: weeks.map((w, i) => (i === 7 ? 'Now' : new Date(w + 'T12:00:00').getDate())), label: 'Workouts per week', height: 128 })}
      ${say(weeksText(perWeek, own))}
    </div>
    <div class="card pad"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
      <div><div class="xs" style="font-weight:500">Lifted this week</div><div class="num" style="font-size:46px;margin-top:8px">${kg(s.volNow)}</div></div>
      ${volDelta != null && s.volNow > 0 ? html`<span class="pill ${volDelta >= 0 ? 'ok' : 'acc'}">${volDelta >= 0 ? '▲' : '▼'} ${Math.abs(volDelta)}% vs last week</span>` : s.volPrev ? html`<span class="xs">Last week: ${kg(s.volPrev)}</span>` : html`<span class="xs">Total kg × reps</span>`}</div>
      ${say(liftedText(s, own), 'margin-top:12px')}
    </div>
    <div class="card pad" style="display:flex;flex-direction:column;gap:8px"><div style="display:flex;justify-content:space-between"><span class="t" style="font-weight:500">Weight</span>${s.nowW != null ? html`<span class="t" style="font-weight:500">${s.nowW} kg</span>` : ''}</div>${lineChart(pts, { unit: ' kg', label: 'Weight' })}${say(weightText(s, own))}</div>
    ${pair ? html`<div><h2 class="sh">Then and now</h2><div class="card pad" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      ${[[pair[0], firstP], [pair[1], lastP]].map(([u, c]) => html`<figure style="margin:0"><div class="photo">${u ? html`<img src="${u}" alt="Progress photo, ${fmtDay(c.created_at)}">` : ''}</div><figcaption class="xs" style="text-align:center;margin-top:4px">${fmtDay(c.created_at)}</figcaption></figure>`)}
    </div></div>` : ''}
    ${lastM ? html`<div><h2 class="sh">Measurements</h2><div class="card">
      ${[['Waist', 'waist_cm'], ['Hips', 'hips_cm'], ['Chest', 'chest_cm']].filter(([, k]) => lastM[k]).map(([n, k]) => {
        const firstV = full.find((c) => c[k])?.[k]; const dlt = firstV ? lastM[k] - firstV : 0;
        return html`<div class="row"><div class="grow t">${n}</div><span class="t" style="font-weight:500">${lastM[k]} cm</span>${dlt ? html`<span class="pill ${dlt < 0 ? 'ok' : 'acc'}">${dlt > 0 ? '+' : ''}${dlt.toFixed(1)}</span>` : ''}</div>`; })}
    </div></div>` : ''}
    ${strengthCard(strong, own)}
    ${achievements(s, data, done, strong)}`;
}

async function progress() {
  const { mount } = openPage();
  const data = await loadData(me().id);
  const blocks = await progressBlocks(me(), data);
  const cis = data.checkins.slice(0, 12);
  setTimeout(() => countUp()); // once the page is on screen
  mount(html`<div class="page"><h1 style="padding:0 4px">Progress</h1>
    ${blocks}
    ${cis.length ? html`<div><h2 class="sh">Check-ins</h2><div class="card">${cis.map((c) => html`<a class="row" href="#/me/checkin/${c.id}"><div class="grow"><div class="t">${fmtDay(c.created_at)}${c.weight_kg ? ' · ' + c.weight_kg + ' kg' : ''}</div>${!toReview(c) ? html`<div class="s">Reviewed by ${coachName()}</div>` : html`<div class="s">Waiting for ${coachName()}</div>`}</div>${!toReview(c) ? html`<span class="pill ok">Reviewed</span>` : ''}${chev()}</a>`)}</div></div>` : html`<a href="#/me/checkin" style="color:inherit">${emptyState('clip', 'Send your first check-in', 'It starts your weight chart and photos.')}</a>`}
  </div>${tabBar(tabs(0), 'progress')}`, {
    async sharelift(el) {
      el.disabled = true;
      try {
        const [l] = (await lifts(me().id)).sort((a, b) => b.level - a.level || b.gain - a.gain);
        await shareWin((weights) => ({ label: `Level ${l.level}`, title: l.exercise, line: `${l.gain}% stronger than when I started`, stats: weights ? [[l.top, 'best set'], [String(l.sessions), 'sessions']] : [[String(l.sessions), 'sessions']] }), true);
      } finally { el.disabled = false; }
    },
  });
}

// Achievements: earned badges in colour, the rest greyed out.
function achievements(s, data, done, strong) {
  const hours = done.map((w) => new Date(w.completed_at).getHours());
  const days = done.map((w) => dayOf(w.completed_at)).sort();
  const comeback = days.some((d, i) => i && (new Date(d) - new Date(days[i - 1])) / 86400000 >= 14);
  const list = [
    ['1', 'First workout', done.length >= 1],
    ['5', '5 workouts', done.length >= 5],
    ['10', '10 workouts', done.length >= 10],
    ['25', '25 workouts', done.length >= 25],
    ['50', '50 workouts', done.length >= 50],
    ['100', '100 workouts', done.length >= 100],
    ['clip', 'First check-in', data.checkins.length >= 1],
    ['trophy', 'First PB', strong.some((l) => l.gain > 0)],
    ['flame', '4-week streak', s.streak >= 4],
    ['flame', '12-week streak', s.streak >= 12],
    ['bell', 'Early bird', hours.some((h) => h < 7)],
    ['bolt', 'Comeback', comeback],
  ];
  const got = list.filter((b) => b[2]).length, next = WORKOUTS.find((x) => x > done.length);
  return html`<div><h2 class="sh">Achievements · ${got} of ${list.length}</h2><div class="card pad">${next ? html`<div style="margin-bottom:18px"><div class="s">${done.length} of ${next} workout${next === 1 ? '' : 's'} to the next badge</div><div class="band" aria-hidden="true" style="margin-top:8px"><span style="width:${Math.round((done.length / next) * 100)}%;background:var(--green)"></span></div></div>` : ''}<div class="awards">
    ${list.map(([k, label, on]) => html`<div class="${on ? 'on' : 'off'}"><i aria-hidden="true">${icon[k] ? icon[k]({ size: 22, stroke: 'currentColor' }) : k}</i><span>${label === 'First check-in' ? raw('First <span class="nb">check-in</span>') : label}${on ? '' : raw('<span class="sr"> (not yet)</span>')}</span></div>`)}
  </div></div></div>`;
}
