import { html, raw, openPage, loading, toast, formData, num, icon, back, tabBar, avatar, fmtDay, fmtTime, daysAgo, todayISO, addDays, dayOf, longDate, lineChart, shrinkImage, onLeave, ring, bars, insightRows, confetti, kg, emptyState, icon3d, mark } from './ui.js';
import { sb, state, go, q, photoUrl } from './state.js';
import { clientPrograms, programLine, myProgram } from './programs.js';
import { pushAsk, fillAsk, askHandlers } from './push.js';
import { howButton, showHow } from './library.js';
import { chatView } from './chat.js';
import { myFood, foodDetailsPage, foodToday } from './nutrition.js';
import { loadData, computeClient, clientInsights, weekStart, beats, setText } from './insights.js';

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
  if (parts[0] === 'chat') return chatView({ clientId: me().id, title: coachName(), subtitle: 'Your coach', backHref: '#/me' });
  go('#/me');
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

// ── Today ──
async function today() {
  const { mount } = openPage();
  const p = me();
  const [data, upcoming, lastMsg, unread, programs, food] = await Promise.all([
    loadData(p.id),
    q(sb.from('workouts').select('id, title, scheduled_on, note, completed_at, workout_items(exercise, sets)').eq('client_id', p.id)
      .is('completed_at', null).gte('scheduled_on', addDays(todayISO(), -7)).order('scheduled_on').limit(5)),
    q(sb.from('messages').select('body, created_at').eq('client_id', p.id).neq('sender_id', p.id).order('created_at', { ascending: false }).limit(1)),
    unreadCount(),
    clientPrograms(p.id),
    foodToday(),
  ]);
  const s = computeClient(p, data);
  const ins = clientInsights(s);
  const next = upcoming[0];
  const lastReply = data.checkins.find((c) => c.coach_reply);
  const first = (p.full_name || '').split(' ')[0];
  const ws0 = weekStart();
  const days = Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(ws0, i), at = new Date(iso + 'T12:00:00');
    return { l: at.toLocaleDateString(undefined, { weekday: 'narrow' }), name: at.toLocaleDateString(undefined, { weekday: 'long' }), now: iso === todayISO(),
      done: data.workouts.some((w) => w.completed_at && dayOf(w.completed_at) === iso), plan: data.workouts.some((w) => !w.completed_at && w.scheduled_on === iso) };
  });
  const mins = next ? Math.max(15, Math.round(next.workout_items.reduce((a, i) => a + i.sets, 0) * 2.5)) : 0;
  const weekLine = s.weekPlanned ? (s.weekDone >= s.weekPlanned ? 'Week complete. Brilliant.' : `${s.weekPlanned - s.weekDone} to go this week`) : 'Ania will plan your week soon';

  mount(html`<div class="page">
    <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px">
      <div><div class="kicker">${longDate()}</div><h1>${greeting()}${first ? ', ' + first : ''}</h1></div>
      <a href="#/me/profile" aria-label="Your details and sign out" style="margin-bottom:2px">${avatar(p.full_name, p.id, 44)}</a>
    </div>

    <section class="hero" aria-label="This week">
      <div class="lab">This week</div>
      <div class="score" style="margin-top:14px"><span class="num" role="img" aria-label="${s.weekDone} of ${s.weekPlanned} workouts done">${s.weekDone}<small>/${s.weekPlanned || 0}</small></span>
        <div class="big grow" style="font-size:22px">${weekLine}</div></div>
      <div class="week">${days.map((d) => html`<span class="${d.done ? 'done' : d.plan ? 'plan' : ''} ${d.now ? 'now' : ''}"><i>${d.done ? icon.check() : ''}</i><b aria-hidden="true">${d.l}</b><em class="sr">${d.name}${d.done ? ', trained' : d.plan ? ', workout planned' : ', rest'}</em></span>`)}</div>
      <div class="dim">${s.streak ? `${s.streak}-week streak` : 'Finish one workout to start a streak'}${s.volNow ? ` · ${kg(s.volNow)} lifted` : ''}</div>
    </section>

    ${pushAsk()}

    ${programs[0] ? html`<a href="#/me/program/${programs[0].id}" class="card row"><span class="ic-wrap">${icon.today()}</span><div class="grow"><div class="t">${programs[0].name}</div><div class="s">${programLine(programs[0])}</div></div>${chev()}</a>` : ''}

    ${next ? html`<a href="#/me/workout/${next.id}" class="hero hero-photo" style="display:flex;flex-direction:column;gap:12px;text-decoration:none">
      <div class="lab">${next.scheduled_on < todayISO() ? 'Catch up · ' + fmtDay(next.scheduled_on) : 'Next workout · ' + fmtDay(next.scheduled_on)}</div>
      <div><div class="big">${next.title}</div><div class="dim" style="color:#fff;margin-top:6px">${next.workout_items.length} exercises · about ${mins} min</div></div>
      ${next.workout_items.length ? html`<div style="display:flex;flex-wrap:wrap;gap:6px">${next.workout_items.slice(0, 5).map((i) => html`<span style="font-size:14px;font-weight:500;color:#fff;background:rgba(255,255,255,.2);border-radius:99px;padding:5px 11px">${i.exercise}</span>`)}</div>` : ''}
      <span class="btn primary" style="margin-top:4px">${raw('<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12-7.5z"/></svg>')}Start workout</span>
    </a>` : emptyState('dumbbell', 'No workout planned yet', `${coachName()} will add your next one. You’ll get a message.`)}

    ${food}

    ${next?.note ? html`<div class="card pad" style="display:flex;gap:12px">${avatar(coachName(), state.coach?.id, 36)}<div class="grow"><div class="xs" style="font-weight:500">${coachName()}’s note</div><div class="t" style="font-size:15px;line-height:21px">${next.note}</div></div></div>` : ''}

    ${ins.length ? html`<div><h2 class="sh">For you</h2>${insightRows(ins.slice(0, 4))}</div>` : ''}

    ${lastReply ? html`<div><h2 class="sh">${coachName()} on your check-in</h2><div class="card pad" style="display:flex;gap:12px">${avatar(coachName(), state.coach?.id, 36)}<p class="t grow" style="margin:0;font-size:15px;line-height:21px;white-space:pre-wrap">${lastReply.coach_reply}</p></div></div>` : ''}

    ${lastMsg[0] ? html`<div><h2 class="sh">Latest from ${coachName()}${unread ? ` · ${unread} new` : ''}</h2>
      <a href="#/me/chat" class="card row"><div class="grow"><div class="t" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${lastMsg[0].body}</div><div class="s">${fmtDay(lastMsg[0].created_at)} · ${fmtTime(lastMsg[0].created_at)}</div></div>${chev()}</a></div>` : ''}

    ${upcoming.length > 1 ? html`<div><h2 class="sh">Coming up</h2><div class="card">${upcoming.slice(1).map((w) => html`
      <a class="row" href="#/me/workout/${w.id}"><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div>${chev()}</a>`)}</div></div>` : ''}
    <a class="link" href="#/me/workouts" style="align-self:center">All workouts</a>
  </div>${tabBar(tabs(unread), 'today')}`, askHandlers);
  fillAsk();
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
const firstNum = (s) => { const m = String(s ?? '').match(/[\d.,]+/); return m ? m[0].replace(',', '.') : ''; };
async function workout(id) {
  const { mount, go } = openPage();
  const w = await q(sb.from('workouts').select('*, workout_items(*, exercises(name, how, video_url))').eq('id', id).single());
  const items = w.workout_items.sort((a, b) => a.position - b.position);
  const names = [...new Set(items.map((i) => i.exercise))];
  const [logs, prev] = await Promise.all([
    q(sb.from('set_logs').select('*').eq('workout_id', id)),
    names.length ? q(sb.from('set_logs').select('kg, reps, set_no, done_at, workout_id, workout_items!inner(exercise)').eq('client_id', me().id).neq('workout_id', id).in('workout_items.exercise', names).order('done_at', { ascending: false }).limit(400)) : [],
  ]);
  const lastTime = {}, bestBefore = {};
  for (const r of prev) {
    const ex = r.workout_items?.exercise;
    if (!lastTime[ex]) lastTime[ex] = { workout_id: r.workout_id, sets: [] };
    if (lastTime[ex].workout_id === r.workout_id) lastTime[ex].sets.push(r);
    if (Number(r.kg) && (!bestBefore[ex] || beats(r, bestBefore[ex]))) bestBefore[ex] = r;
  }
  for (const ex in lastTime) lastTime[ex].sets.sort((a, b) => a.set_no - b.set_no);
  const logged = (itemId, n) => logs.find((l) => l.item_id === itemId && l.set_no === n);
  const total = items.reduce((a, i) => a + i.sets, 0);
  const pctDone = () => (total ? Math.round((logs.length / total) * 100) : 0);

  let lock = null;
  navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
  let timer = null, closer = null;
  const saving = new Set();
  onLeave(() => { lock?.release?.(); clearInterval(timer); clearTimeout(closer); });

  mount(html`<div class="page notabs" style="padding-top:0">
    <div class="progress" aria-hidden="true"><i id="bar" style="--p:${pctDone() / 100}"></i></div>
    <div style="padding-top:calc(env(safe-area-inset-top) + 14px)">${back('#/me', 'Today')}</div>
    <div style="padding:0 4px"><div class="kicker">${fmtDay(w.scheduled_on)}${w.completed_at ? ' · Done' : ''}</div><h1 class="sm">${w.title}</h1>
      <div class="s" id="count">${logs.length} of ${total} sets · ${pctDone()}%</div></div>
    ${w.note ? html`<div class="card pad" style="display:flex;gap:12px">${avatar(coachName(), state.coach?.id, 32)}<div class="t grow" style="font-size:15px;line-height:21px">${w.note}</div></div>` : ''}
    ${items.map((it, idx) => { const lt = lastTime[it.exercise]; return html`<section class="card" style="padding:14px 0 8px" aria-label="${it.exercise}">
      <div style="padding:0 16px 8px;display:flex;gap:12px;align-items:flex-start">
        <span class="exno">${idx + 1}</span>
        <div class="grow"><div class="t" style="font-weight:500">${it.exercise}</div>
        <div class="s">${it.sets} × ${it.reps}${it.load ? ' · ' + it.load : ''}${it.rest_s ? ` · rest ${it.rest_s} s` : ''}</div>
        ${it.cue ? html`<div class="xs" style="margin-top:4px;color:#fff;background:var(--accent-soft);display:inline-block;padding:3px 8px;border-radius:8px">${it.cue}</div>` : ''}
        ${lt ? html`<div class="xs" style="margin-top:4px">Last time: ${lt.sets.map((x) => `${x.kg ?? '–'}×${x.reps ?? '–'}`).join(', ')}</div>` : ''}
        ${howButton(it.exercises, idx)}</div></div>
      <div class="sets"><span class="hd">Set</span><span class="hd">kg</span><span class="hd">Reps</span><span></span></div>
      ${Array.from({ length: it.sets }, (_, k) => k + 1).map((n) => { const l = logged(it.id, n); const lp = lt?.sets.find((x) => x.set_no === n); return html`
      <div class="sets">
        <span class="t" style="font-weight:500;padding-left:6px">${n}</span>
        <input aria-label="${it.exercise} set ${n} kg" inputmode="decimal" id="kg-${it.id}-${n}" value="${l ? l.kg ?? '' : lp?.kg ?? firstNum(it.load)}">
        <input aria-label="${it.exercise} set ${n} reps" inputmode="numeric" id="r-${it.id}-${n}" value="${l ? l.reps ?? '' : lp?.reps ?? firstNum(it.reps)}">
        <button class="tick" data-act="tick" data-item="${it.id}" data-n="${n}" data-rest="${it.rest_s || 90}" aria-pressed="${l ? 'true' : 'false'}" aria-label="Set ${n} of ${it.exercise} done"><i>${icon.check()}</i></button>
      </div>`; })}
    </section>`; })}
    ${items.length ? '' : html`<p class="empty">${coachName()} hasn’t added exercises yet.</p>`}
    <button class="btn primary" data-act="finish">${w.completed_at ? 'Done · back to Today' : 'Finish workout'}</button>
    <div style="height:70px"></div>
  </div>
  <div class="restbar" id="rest" role="timer" inert>
    ${icon.timer({ size: 24, stroke: '#5DCE40' })}<div class="grow"><div style="font-size:14px;color:var(--muted)">Rest</div><div id="restt" style="font-size:22px;font-weight:500;font-variant-numeric:tabular-nums">1:30</div></div>
    <button class="chip" data-act="more" style="background:rgba(255,255,255,.14);color:#fff">+15 s</button>
    <button class="chip" data-act="skip" style="background:#fff;color:var(--on-light)">Skip</button>
  </div><p class="sr" role="status" id="restsay"></p>`, {
    // Shows at once and saves in the background; a failed save undoes itself and says so.
    async tick(el) {
      const item = el.dataset.item, n = Number(el.dataset.n);
      const ex = logged(item, n);
      const show = (on) => {
        el.setAttribute('aria-pressed', String(on));
        document.getElementById('count').textContent = `${logs.length} of ${total} sets · ${pctDone()}%`;
        document.getElementById('bar').style.setProperty('--p', pctDone() / 100);
      };
      const drop = (l) => { const i = logs.indexOf(l); if (i >= 0) logs.splice(i, 1); };
      el.disabled = true;
      let job, undo;
      if (ex) {
        drop(ex); show(false);
        job = q(sb.from('set_logs').delete().eq('id', ex.id));
        undo = () => { logs.push(ex); show(true); };
      } else {
        const kgIn = num(document.getElementById(`kg-${item}-${n}`).value), repsIn = num(document.getElementById(`r-${item}-${n}`).value);
        if (Number.isNaN(kgIn) || Number.isNaN(repsIn)) { el.disabled = false; toast('Use numbers only for kg and reps, for example 40 and 8.'); return; }
        const row = { item_id: item, workout_id: w.id, client_id: me().id, set_no: n,
          kg: kgIn, reps: repsIn };
        const temp = { ...row, done_at: new Date().toISOString() };
        logs.push(temp); show(true);
        if (logs.length < total) startRest(Number(el.dataset.rest)); else stopRest();
        job = q(sb.from('set_logs').upsert(row, { onConflict: 'item_id,set_no' }).select().single()).then((saved) => Object.assign(temp, saved));
        undo = () => { drop(temp); show(false); stopRest(); };
      }
      const done = job.catch((e) => { if (el.isConnected) undo(); toast(`That set didn’t save. ${e.message}`); })
        .finally(() => { el.disabled = false; saving.delete(done); });
      saving.add(done);
    },
    how(el) { showHow(items[+el.dataset.i].exercises); },
    more() { endAt += 15000; paint(); },
    skip() { stopRest(); },
    async finish() {
      stopRest();
      await Promise.all(saving);
      if (!w.completed_at) await q(sb.from('workouts').update({ completed_at: new Date().toISOString() }).eq('id', w.id));
      if (w.completed_at) return go('#/me');
      summary();
    },
  });

  // Counts to a clock time, so it stays right if the phone locks or the app is in the background.
  let endAt = 0;
  const restEl = document.getElementById('rest'), restT = document.getElementById('restt'), restSay = document.getElementById('restsay');
  const paint = () => {
    const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    restT.textContent = left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Go!';
    return left;
  };
  const openRest = (on) => { restEl.classList.toggle('open', on); restEl.inert = !on; };
  function startRest(sec) {
    clearInterval(timer); clearTimeout(closer); endAt = Date.now() + sec * 1000; restSay.textContent = ''; paint(); openRest(true);
    timer = setInterval(() => {
      if (paint() > 0) return;
      clearInterval(timer); restSay.textContent = 'Rest over. Next set.'; navigator.vibrate?.(200); closer = setTimeout(stopRest, 2500);
    }, 250);
  }
  function stopRest() { clearInterval(timer); clearTimeout(closer); openRest(false); }

  function summary() {
    const vol = logs.reduce((a, l) => a + (Number(l.kg) || 0) * (Number(l.reps) || 0), 0);
    const startTs = logs.map((l) => l.done_at).sort()[0];
    let mins = startTs ? Math.max(1, Math.round((Date.now() - new Date(startTs)) / 60000)) : null;
    if (mins > 240) mins = null;
    const pbs = [];
    for (const it of items) {
      const top = logs.filter((l) => l.item_id === it.id && Number(l.kg)).reduce((a, l) => (!a || beats(l, a) ? l : a), null);
      if (top && bestBefore[it.exercise] && beats(top, bestBefore[it.exercise])) pbs.push(`${it.exercise}: ${setText(top)}`);
    }
    const msg = `Finished ${w.title}! ${logs.length} sets${vol ? `, ${Math.round(vol)} kg lifted` : ''}${pbs.length ? `. New best: ${pbs.join(', ')}` : ''}.`;
    mount(html`<div class="page notabs stage" style="padding-top:calc(env(safe-area-inset-top) + 60px);align-items:center;text-align:center">
      ${mark(pbs.length ? 'trophy' : 'check', 112, 'go')}
      <div><h1 class="sm">Workout complete</h1><p class="s" style="margin:6px 0 0">${w.title} · ${fmtDay(todayISO())}</p></div>
      <div class="kpis" style="width:100%">
        <div class="kpi"><b>${logs.length}</b><span class="xs">Sets</span></div>
        <div class="kpi"><b>${vol ? kg(vol) : '–'}</b><span class="xs">Lifted</span></div>
        <div class="kpi"><b>${mins ? mins + ' min' : '–'}</b><span class="xs">Time</span></div>
      </div>
      ${pbs.length ? html`<div class="card pad" style="width:100%;display:flex;gap:12px;align-items:center;text-align:left">${mark('trophy', 48, 'go')}<div><div class="t" style="font-weight:500">New personal best${pbs.length > 1 ? 's' : ''}</div><div class="s">${pbs.join(' · ')}</div></div></div>` : ''}
      <div style="display:flex;flex-direction:column;gap:10px;width:100%">
        <a class="btn primary" data-act="tell" href="#">Tell ${coachName()} how it went</a>
        <a class="btn ghost" href="#/me">Back to Today</a>
      </div></div>`, {
      async tell() { await sb.from('messages').insert({ client_id: me().id, sender_id: me().id, body: msg }); go('#/me/chat'); },
    });
    confetti();
  }
}

// ── Weekly check-in ──
const scale = (name, label, lo, hi, now = 3) => html`<div class="field"><span>${label} <span style="font-weight:400">(1 ${lo} – 5 ${hi})</span></span>
  <div class="seg" role="radiogroup" aria-label="${label}">${[1, 2, 3, 4, 5].map((v) => html`<label><input type="radio" name="${name}" value="${v}" ${v === now ? 'checked' : ''}><span>${v}</span></label>`)}</div></div>`;

// With an id it opens one already sent, to read Ania's reply or fix a mistake.
async function checkin(id) {
  const { mount, go } = openPage();
  const files = {}, gone = new Set();
  const old = id ? await q(sb.from('checkins').select('*').eq('id', id).single()) : null;
  const shown = old ? Object.fromEntries(await Promise.all(['front', 'side', 'back'].map(async (k) => [k, await photoUrl(old['photo_' + k])]))) : {};
  const has = (k) => Boolean(old?.['photo_' + k]);
  const val = (k) => old?.[k] ?? '';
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
        ${scale('energy', 'Energy', 'low', 'great', old?.energy)}
        ${scale('sleep', 'Sleep', 'poor', 'great', old?.sleep)}
        ${scale('hunger', 'Hunger', 'starving', 'full', old?.hunger)}
        ${scale('adherence', 'Stuck to the plan', 'not at all', 'fully', old?.adherence)}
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
        mount(html`<div class="page notabs stage" style="padding-top:calc(env(safe-area-inset-top) + 60px);align-items:center;text-align:center">
          ${mark('check', 112, 'go')}
          <div><h1 class="sm">Check-in sent</h1><p class="s" style="margin:6px 0 0">${coachName()} will review it and reply here. Nice work showing up.</p></div>
          <a class="btn primary" href="#/me/progress">See your progress</a><a class="btn ghost" href="#/me">Back to Today</a></div>`);
        confetti();
      } catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = sendLabel; }
    },
  });
}

// ── Progress (shared with Ania's client view) ──
export async function progressBlocks(p, data) {
  const s = computeClient(p, data);
  const cis = [...data.checkins].reverse();
  const pts = cis.filter((c) => c.weight_kg != null).map((c) => ({ y: Number(c.weight_kg), label: fmtDay(c.created_at) }));
  if (p.start_weight_kg && pts.length) pts.unshift({ y: Number(p.start_weight_kg), label: 'Start' });
  // workouts per week, last 8 weeks
  const ws0 = weekStart();
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(ws0, -7 * (7 - i)));
  const perWeek = weeks.map((wk) => data.workouts.filter((w) => w.completed_at && weekStart(new Date(w.completed_at).toLocaleDateString('en-CA')) === wk).length);
  const volDelta = s.volPrev ? Math.round(((s.volNow - s.volPrev) / s.volPrev) * 100) : null;
  const pbs = {};
  for (const l of data.logs) {
    const ex = l.workout_items?.exercise; if (!ex || l.kg == null) continue;
    if (!pbs[ex] || beats(l, pbs[ex])) pbs[ex] = l;
  }
  const full = await q(sb.from('checkins').select('created_at, photo_front, photo_side, photo_back, waist_cm, hips_cm, chest_cm').eq('client_id', p.id).order('created_at'));
  const withPhotos = full.filter((c) => c.photo_front || c.photo_side || c.photo_back);
  const firstP = withPhotos[0], lastP = withPhotos[withPhotos.length - 1];
  const pick = (c) => c.photo_front || c.photo_side || c.photo_back;
  const pair = firstP && lastP && firstP !== lastP ? await Promise.all([photoUrl(pick(firstP)), photoUrl(pick(lastP))]) : null;
  const lastM = [...full].reverse().find((c) => c.waist_cm || c.hips_cm || c.chest_cm);
  return html`
    <div class="kpis">
      <div class="kpi"><b>${s.totalDone}</b><span class="xs">Workouts done</span></div>
      <div class="kpi"><b>${s.streak}</b><span class="xs">Week streak</span></div>
      <div class="kpi"><b>${s.sinceStart == null ? '–' : (s.sinceStart > 0 ? '+' : '') + s.sinceStart}</b><span class="xs">kg since start</span></div>
    </div>
    <div class="card pad" style="display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;justify-content:space-between;align-items:baseline"><span class="t" style="font-weight:500">Workouts per week</span><span class="xs">8 weeks</span></div>
      ${bars(perWeek, { labels: weeks.map((w, i) => (i === 7 ? 'Now' : new Date(w + 'T12:00:00').getDate())), label: 'Workouts per week' })}
    </div>
    <div class="card pad" style="display:flex;justify-content:space-between;align-items:center;gap:12px">
      <div><div class="xs" style="font-weight:500">Lifted this week</div><div class="num" style="font-size:46px;margin-top:8px">${kg(s.volNow)}</div></div>
      ${volDelta != null && s.volNow > 0 ? html`<span class="pill ${volDelta >= 0 ? 'ok' : 'acc'}">${volDelta >= 0 ? '▲' : '▼'} ${Math.abs(volDelta)}% vs last week</span>` : s.volPrev ? html`<span class="xs">Last week: ${kg(s.volPrev)}</span>` : html`<span class="xs">Total kg × reps</span>`}
    </div>
    <div class="card pad" style="display:flex;flex-direction:column;gap:8px"><div style="display:flex;justify-content:space-between"><span class="t" style="font-weight:500">Weight</span>${s.nowW != null ? html`<span class="t" style="font-weight:500">${s.nowW} kg</span>` : ''}</div>${lineChart(pts, { unit: ' kg', label: 'Weight' })}</div>
    ${pair ? html`<div><h2 class="sh">Then and now</h2><div class="card pad" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      ${[[pair[0], firstP], [pair[1], lastP]].map(([u, c]) => html`<figure style="margin:0"><div class="photo">${u ? html`<img src="${u}" alt="Progress photo, ${fmtDay(c.created_at)}">` : ''}</div><figcaption class="xs" style="text-align:center;margin-top:4px">${fmtDay(c.created_at)}</figcaption></figure>`)}
    </div></div>` : ''}
    ${lastM ? html`<div><h2 class="sh">Measurements</h2><div class="card">
      ${[['Waist', 'waist_cm'], ['Hips', 'hips_cm'], ['Chest', 'chest_cm']].filter(([, k]) => lastM[k]).map(([n, k]) => {
        const firstV = full.find((c) => c[k])?.[k]; const dlt = firstV ? lastM[k] - firstV : 0;
        return html`<div class="row"><div class="grow t">${n}</div><span class="t" style="font-weight:500">${lastM[k]} cm</span>${dlt ? html`<span class="pill ${dlt < 0 ? 'ok' : 'acc'}">${dlt > 0 ? '+' : ''}${dlt.toFixed(1)}</span>` : ''}</div>`; })}
    </div></div>` : ''}
    ${achievements(s, data)}
    ${Object.keys(pbs).length ? html`<div><h2 class="sh">Personal bests</h2><div class="card">${Object.entries(pbs).sort().map(([ex, l]) => html`<div class="row">${icon.trophy({ size: 20, stroke: '#fff' })}<div class="grow t">${ex}</div><span class="t" style="font-weight:500">${l.kg} kg${l.reps ? ' × ' + l.reps : ''}</span></div>`)}</div></div>` : ''}`;
}

async function progress() {
  const { mount } = openPage();
  const data = await loadData(me().id);
  const blocks = await progressBlocks(me(), data);
  const cis = data.checkins.slice(0, 12);
  mount(html`<div class="page"><h1 style="padding:0 4px">Progress</h1>
    ${me().goal ? html`<div class="hero hero-ember"><div class="lab">Your goal</div><div class="big" style="margin-top:8px">${me().goal}</div></div>` : ''}
    ${blocks}
    ${cis.length ? html`<div><h2 class="sh">Check-ins</h2><div class="card">${cis.map((c) => html`<a class="row" href="#/me/checkin/${c.id}"><div class="grow"><div class="t">${fmtDay(c.created_at)}${c.weight_kg ? ' · ' + c.weight_kg + ' kg' : ''}</div>${c.reviewed_at ? html`<div class="s">Reviewed by ${coachName()}</div>` : html`<div class="s">Waiting for ${coachName()}</div>`}</div>${c.reviewed_at ? html`<span class="pill ok">Reviewed</span>` : ''}${chev()}</a>`)}</div></div>` : html`<a href="#/me/checkin" style="color:inherit">${emptyState('clip', 'Send your first check-in', 'It starts your weight chart and photos.')}</a>`}
  </div>${tabBar(tabs(0), 'progress')}`);
}

// Achievements: earned badges in colour, the rest greyed out.
function achievements(s, data) {
  const done = data.workouts.filter((w) => w.completed_at);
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
    ['trophy', 'First PB', s.pbs.length > 0 || data.logs.length > 20],
    ['flame', '4-week streak', s.streak >= 4],
    ['flame', '12-week streak', s.streak >= 12],
    ['bell', 'Early bird', hours.some((h) => h < 7)],
    ['bolt', 'Comeback', comeback],
  ];
  const got = list.filter((b) => b[2]).length;
  return html`<div><h2 class="sh">Achievements · ${got} of ${list.length}</h2><div class="card pad awards">
    ${list.map(([k, label, on]) => html`<div class="${on ? 'on' : 'off'}"><i aria-hidden="true">${icon[k] ? icon[k]({ size: 22, stroke: 'currentColor' }) : k}</i><span>${label}${on ? '' : raw('<span class="sr"> (not yet)</span>')}</span></div>`)}
  </div></div>`;
}
