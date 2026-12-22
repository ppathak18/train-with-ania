import { html, raw, mount, loading, toast, formData, num, icon, back, tabBar, avatar, fmtDay, fmtTime, daysAgo, todayISO, addDays, dayOf, longDate, lineChart, shrinkImage, onLeave, ring, bars, insightRows, confetti, kg, art, exerciseImage, emptyState , icon3d} from './ui.js';
import { sb, state, go, q, photoUrl } from './state.js';
import { chatView } from './chat.js';
import { loadData, computeClient, clientInsights, weekStart } from './insights.js';

const tabs = (badge) => [
  { id: 'today', href: '#/me', label: 'Today', icon: icon.today },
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
  if (parts[0] === 'workouts') return allWorkouts();
  if (parts[0] === 'checkin') return checkin();
  if (parts[0] === 'progress') return progress();
  if (parts[0] === 'chat') return chatView({ clientId: me().id, title: coachName(), subtitle: 'Your coach', backHref: '#/me' });
  go('#/me');
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

// ── Today ──
async function today() {
  const p = me();
  const [data, upcoming, lastMsg, unread] = await Promise.all([
    loadData(p.id),
    q(sb.from('workouts').select('id, title, scheduled_on, note, completed_at, workout_items(exercise, sets)').eq('client_id', p.id)
      .is('completed_at', null).gte('scheduled_on', addDays(todayISO(), -7)).order('scheduled_on').limit(5)),
    q(sb.from('messages').select('body, created_at').eq('client_id', p.id).neq('sender_id', p.id).order('created_at', { ascending: false }).limit(1)),
    unreadCount(),
  ]);
  const s = computeClient(p, data);
  const ins = clientInsights(s);
  const next = upcoming[0];
  const lastReply = data.checkins.find((c) => c.coach_reply);
  const first = (p.full_name || '').split(' ')[0];
  const pct = s.weekPlanned ? s.weekDone / s.weekPlanned : 0;
  const mins = next ? Math.max(15, Math.round(next.workout_items.reduce((a, i) => a + i.sets, 0) * 2.5)) : 0;
  const weekLine = s.weekPlanned ? (s.weekDone >= s.weekPlanned ? 'Week complete. Brilliant.' : `${s.weekPlanned - s.weekDone} to go this week`) : 'Ania will plan your week soon';

  mount(html`<div class="page">
    <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px">
      <div><div class="kicker">${longDate()}</div><h1>${greeting()}${first ? ', ' + first : ''}</h1></div>
      <a href="#/me/profile" aria-label="Your details and sign out" style="margin-bottom:2px">${avatar(p.full_name, p.id, 44)}</a>
    </div>

    <section class="hero" aria-label="This week">
      <div style="display:flex;align-items:center;gap:18px">
        ${ring(pct, { size: 92, stroke: 10, color: '#FF7A3D', track: 'rgba(255,255,255,.14)', label: `${s.weekDone} of ${s.weekPlanned} workouts this week`, inner: `<b style="font-size:24px;color:#fff">${s.weekDone}</b><span style="font-size:15px;color:#D9CFC9">/${s.weekPlanned || 0}</span>` })}
        <div class="grow" style="display:flex;flex-direction:column;gap:4px">
          <div class="lab">This week</div>
          <div class="big" style="font-size:22px;line-height:28px">${weekLine}</div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:4px">
            <span class="dim" style="display:inline-flex;align-items:center;gap:5px">${icon.flame({ size: 16, stroke: '#FF7A3D' })}${s.streak} wk streak</span>
            ${s.volNow ? html`<span class="dim" style="display:inline-flex;align-items:center;gap:5px">${icon.bolt({ size: 16, stroke: '#FF7A3D' })}${kg(s.volNow)} lifted</span>` : ''}
          </div>
        </div>
      </div>
    </section>

    ${next ? html`<a href="#/me/workout/${next.id}" class="hero hero-photo" style="display:flex;flex-direction:column;gap:12px;text-decoration:none">
      <div class="lab" style="color:#FFE3D3">${next.scheduled_on < todayISO() ? 'Catch up · ' + fmtDay(next.scheduled_on) : 'Next workout · ' + fmtDay(next.scheduled_on)}</div>
      <div><div class="big">${next.title}</div><div class="dim" style="color:#FFE3D3">${next.workout_items.length} exercises · about ${mins} min</div></div>
      ${next.workout_items.length ? html`<div style="display:flex;flex-wrap:wrap;gap:6px">${next.workout_items.slice(0, 5).map((i) => html`<span style="font-size:13px;font-weight:600;color:#fff;background:rgba(255,255,255,.18);border-radius:8px;padding:4px 9px">${i.exercise}</span>`)}</div>` : ''}
      <span class="btn" style="background:var(--accent);color:#fff;height:48px;width:auto;align-self:flex-start;padding:0 24px">${raw('<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="#fff"><path d="M7 4.5v15l12-7.5z"/></svg>')}Start workout</span>
    </a>` : emptyState('empty-no-workout', 'No workout planned yet', `${coachName()} will add your next one. You’ll get a message.`)}

    ${next?.note ? html`<div class="card pad" style="display:flex;gap:12px">${avatar(coachName(), state.coach?.id, 36)}<div class="grow"><div class="xs" style="font-weight:600">${coachName()}’s note</div><div class="t" style="font-size:15px;line-height:21px">${next.note}</div></div></div>` : ''}

    ${ins.length ? html`<div><h2 class="sh">For you</h2>${insightRows(ins.slice(0, 4))}</div>` : ''}

    ${lastReply ? html`<div><h2 class="sh">${coachName()} on your check-in</h2><div class="card pad" style="display:flex;gap:12px">${avatar(coachName(), state.coach?.id, 36)}<p class="t grow" style="margin:0;font-size:15px;line-height:21px;white-space:pre-wrap">${lastReply.coach_reply}</p></div></div>` : ''}

    ${lastMsg[0] ? html`<div><h2 class="sh">Latest from ${coachName()}${unread ? ` · ${unread} new` : ''}</h2>
      <a href="#/me/chat" class="card row"><div class="grow"><div class="t" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${lastMsg[0].body}</div><div class="s">${fmtDay(lastMsg[0].created_at)} · ${fmtTime(lastMsg[0].created_at)}</div></div>${chev()}</a></div>` : ''}

    ${upcoming.length > 1 ? html`<div><h2 class="sh">Coming up</h2><div class="card">${upcoming.slice(1).map((w) => html`
      <a class="row" href="#/me/workout/${w.id}"><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div>${chev()}</a>`)}</div></div>` : ''}
    <a class="link" href="#/me/workouts" style="align-self:center">All workouts</a>
  </div>${tabBar(tabs(unread), 'today')}`);
}

const emptyArt = () => raw(`<svg aria-hidden="true" width="64" height="64" viewBox="0 0 64 64" style="flex:none"><circle cx="32" cy="32" r="30" fill="#FDEBDF"/><path d="M18 26v12M46 26v12M13 29v6M51 29v6M18 32h28" stroke="#C4410C" stroke-width="4" stroke-linecap="round" fill="none"/></svg>`);

async function allWorkouts() {
  const ws = await q(sb.from('workouts').select('id, title, scheduled_on, completed_at').eq('client_id', me().id).order('scheduled_on', { ascending: false }).limit(60));
  mount(html`<div class="page">${back('#/me', 'Today')}<h1 class="sm">Workouts</h1>
    ${ws.length ? html`<div class="card">${ws.map((w) => html`<a class="row" href="#/me/workout/${w.id}"><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div>${w.completed_at ? html`<span class="pill ok">Done</span>` : w.scheduled_on < todayISO() ? html`<span class="pill bad">Missed</span>` : ''}${chev()}</a>`)}</div>` : html`<p class="empty">No workouts yet.</p>`}
  </div>${tabBar(tabs(0), 'today')}`);
}

// ── Workout logger ──
const firstNum = (s) => { const m = String(s ?? '').match(/[\d.,]+/); return m ? m[0].replace(',', '.') : ''; };
async function workout(id) {
  const w = await q(sb.from('workouts').select('*, workout_items(*)').eq('id', id).single());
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
    if (r.kg != null && (bestBefore[ex] == null || Number(r.kg) > bestBefore[ex])) bestBefore[ex] = Number(r.kg);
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
        ${exerciseImage(it.exercise) ? html`<span style="position:relative;flex:none">${art(exerciseImage(it.exercise), 64, '')}<span class="av" style="position:absolute;left:-4px;top:-4px;width:22px;height:22px;font-size:12px;background:var(--accent);color:#fff">${idx + 1}</span></span>` : html`<span class="av" style="width:30px;height:30px;font-size:14px">${idx + 1}</span>`}
        <div class="grow"><div class="t" style="font-weight:600">${it.exercise}</div>
        <div class="s">${it.sets} × ${it.reps}${it.load ? ' · ' + it.load : ''}${it.rest_s ? ` · rest ${it.rest_s} s` : ''}</div>
        ${it.cue ? html`<div class="xs" style="margin-top:4px;color:var(--accent-ink);background:var(--accent-soft);display:inline-block;padding:3px 8px;border-radius:8px">${it.cue}</div>` : ''}
        ${lt ? html`<div class="xs" style="margin-top:4px">Last time: ${lt.sets.map((x) => `${x.kg ?? '–'}×${x.reps ?? '–'}`).join(', ')}</div>` : ''}</div></div>
      <div class="sets"><span class="hd">Set</span><span class="hd">kg</span><span class="hd">Reps</span><span></span></div>
      ${Array.from({ length: it.sets }, (_, k) => k + 1).map((n) => { const l = logged(it.id, n); const lp = lt?.sets.find((x) => x.set_no === n); return html`
      <div class="sets">
        <span class="t" style="font-weight:600;padding-left:6px">${n}</span>
        <input aria-label="${it.exercise} set ${n} kg" inputmode="decimal" id="kg-${it.id}-${n}" value="${l ? l.kg ?? '' : lp?.kg ?? firstNum(it.load)}">
        <input aria-label="${it.exercise} set ${n} reps" inputmode="numeric" id="r-${it.id}-${n}" value="${l ? l.reps ?? '' : lp?.reps ?? firstNum(it.reps)}">
        <button class="tick" data-act="tick" data-item="${it.id}" data-n="${n}" data-rest="${it.rest_s || 90}" aria-pressed="${l ? 'true' : 'false'}" aria-label="Set ${n} of ${it.exercise} done"><i>${icon.check()}</i></button>
      </div>`; })}
    </section>`; })}
    ${items.length ? '' : html`<p class="empty">${coachName()} hasn’t added exercises yet.</p>`}
    <button class="btn primary" data-act="finish" style="height:54px">${w.completed_at ? 'Done · back to Today' : 'Finish workout'}</button>
    <div style="height:70px"></div>
  </div>
  <div class="restbar" id="rest" role="timer" inert>
    ${icon.timer({ size: 22, stroke: '#FF7A3D' })}<div class="grow"><div style="font-size:13px;color:#D9CFC9">Rest</div><div id="restt" style="font-size:22px;font-weight:700;font-variant-numeric:tabular-nums">1:30</div></div>
    <button class="chip" data-act="more" style="background:rgba(255,255,255,.14);color:#fff">+15 s</button>
    <button class="chip" data-act="skip" style="background:#fff;color:#1F1A17">Skip</button>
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
      const top = Math.max(0, ...logs.filter((l) => l.item_id === it.id).map((l) => Number(l.kg) || 0));
      if (top && bestBefore[it.exercise] != null && top > bestBefore[it.exercise]) pbs.push(`${it.exercise}: ${top} kg`);
    }
    const msg = `Finished ${w.title}! ${logs.length} sets${vol ? `, ${Math.round(vol)} kg lifted` : ''}${pbs.length ? `. New best: ${pbs.join(', ')}` : ''}.`;
    mount(html`<div class="page notabs stage" style="padding-top:calc(env(safe-area-inset-top) + 60px);align-items:center;text-align:center">
      ${art(pbs.length ? 'success-personal-best' : 'success-workout-finished', 180, '')}
      <div><h1 class="sm">Workout complete</h1><p class="s" style="margin:6px 0 0">${w.title} · ${fmtDay(todayISO())}</p></div>
      <div class="kpis" style="width:100%">
        <div class="kpi" style="position:relative"><span style="position:absolute;right:10px;top:10px">${icon3d('dumbbell', 24)}</span><b>${logs.length}</b><span class="xs">Sets</span></div>
        <div class="kpi" style="position:relative"><span style="position:absolute;right:10px;top:10px">${icon3d('bolt', 24)}</span><b>${vol ? kg(vol) : '–'}</b><span class="xs">Lifted</span></div>
        <div class="kpi" style="position:relative"><span style="position:absolute;right:10px;top:10px">${icon3d('today', 24)}</span><b>${mins ? mins + ' min' : '–'}</b><span class="xs">Time</span></div>
      </div>
      ${pbs.length ? html`<div class="card pad" style="width:100%;display:flex;gap:12px;align-items:center;text-align:left">${art('badge-first-personal-best', 52)}<div><div class="t" style="font-weight:600">New personal best${pbs.length > 1 ? 's' : ''}</div><div class="s">${pbs.join(' · ')}</div></div></div>` : ''}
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
const scale = (name, label, lo, hi) => html`<div class="field"><span>${label} <span style="font-weight:400">(1 ${lo} – 5 ${hi})</span></span>
  <div class="seg" role="radiogroup" aria-label="${label}">${[1, 2, 3, 4, 5].map((v) => html`<label><input type="radio" name="${name}" value="${v}" ${v === 3 ? 'checked' : ''}><span>${v}</span></label>`)}</div></div>`;

async function checkin() {
  const files = {};
  const last = (await q(sb.from('checkins').select('weight_kg, waist_cm, hips_cm, chest_cm, created_at').eq('client_id', me().id).order('created_at', { ascending: false }).limit(1)))[0];
  const ph = (k) => (last?.[k] != null ? `Last: ${last[k]}` : '');
  mount(html`<div class="page">
    <div style="padding:0 4px"><div class="kicker">${last ? 'Last one: ' + fmtDay(last.created_at) : 'Your first one'}</div><h1>Check-in</h1></div>
    <form data-form="send" style="display:flex;flex-direction:column;gap:16px">
      <div><h2 class="sh">1 · Body</h2><div class="card pad"><div class="grid2">
        <label class="field"><span>Weight (kg)</span><input class="in" name="weight_kg" inputmode="decimal" placeholder="${ph('weight_kg')}" required></label>
        <label class="field"><span>Waist (cm)</span><input class="in" name="waist_cm" inputmode="decimal" placeholder="${ph('waist_cm')}"></label>
        <label class="field"><span>Hips (cm)</span><input class="in" name="hips_cm" inputmode="decimal" placeholder="${ph('hips_cm')}"></label>
        <label class="field"><span>Chest (cm)</span><input class="in" name="chest_cm" inputmode="decimal" placeholder="${ph('chest_cm')}"></label>
      </div></div></div>
      <div><h2 class="sh">2 · How the week felt</h2><div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        ${scale('energy', 'Energy', 'low', 'great')}
        ${scale('sleep', 'Sleep', 'poor', 'great')}
        ${scale('hunger', 'Hunger', 'starving', 'full')}
        ${scale('adherence', 'Stuck to the plan', 'not at all', 'fully')}
      </div></div>
      <div><h2 class="sh">3 · Photos</h2><div class="card pad" style="display:flex;flex-direction:column;gap:10px">
        <div class="xs">Same spot, same light, same time of day. Only you and ${coachName()} see them.</div>
        <div class="photos">${['front', 'side', 'back'].map((k) => html`<label class="photo" id="ph-${k}" style="background:#fff;border:1.5px dashed #D1D1D6"><img src="assets/art/pose-${k}.webp" alt="" style="object-fit:contain;padding:8px 8px 26px"><span style="position:absolute;bottom:8px;left:0;right:0;font-weight:600">${k[0].toUpperCase() + k.slice(1)}</span><input type="file" accept="image/*" data-change="pick" data-k="${k}" aria-label="${k} photo"></label>`)}</div>
      </div></div>
      <div><h2 class="sh">4 · Notes</h2><label class="field"><textarea class="in" name="notes" aria-label="Anything to tell ${coachName()}" placeholder="Wins, struggles, questions for ${coachName()}"></textarea></label></div>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Send to ${coachName()}</button>
    </form>
  </div>${tabBar(tabs(0), 'checkin')}`, {
    pick(el) {
      const f = el.files[0]; if (!f) return;
      files[el.dataset.k] = f;
      const box = document.getElementById('ph-' + el.dataset.k);
      box.querySelectorAll('img').forEach((x) => x.remove());
      const img = document.createElement('img'); img.alt = ''; img.src = URL.createObjectURL(f);
      box.prepend(img);
    },
    async send(f) {
      const d = formData(f), btn = f.querySelector('button[type=submit]'), err = f.querySelector('#err');
      const body = {};
      for (const [k, label, lo, hi, eg] of [['weight_kg', 'Weight', 25, 350, '62.5'], ['waist_cm', 'Waist', 30, 250, '80'], ['hips_cm', 'Hips', 30, 250, '98'], ['chest_cm', 'Chest', 30, 250, '92']]) {
        body[k] = num(d[k]);
        if (body[k] === null ? k === 'weight_kg' : !(body[k] >= lo && body[k] <= hi)) { err.textContent = `${label} looks off: enter a number, for example ${eg}.`; f[k].focus(); return; }
      }
      btn.disabled = true; btn.textContent = 'Sending…'; err.textContent = '';
      try {
        const paths = {};
        for (const [k, file] of Object.entries(files)) {
          const blob = await shrinkImage(file);
          const path = `${me().id}/${Date.now()}-${k}.jpg`;
          await q(sb.storage.from('checkins').upload(path, blob, { contentType: 'image/jpeg' }));
          paths['photo_' + k] = path;
        }
        await q(sb.from('checkins').insert({
          client_id: me().id, ...body,
          energy: +d.energy, sleep: +d.sleep, hunger: +d.hunger, adherence: +d.adherence, notes: d.notes.trim() || null, ...paths,
        }));
        mount(html`<div class="page notabs stage" style="padding-top:calc(env(safe-area-inset-top) + 60px);align-items:center;text-align:center">
          ${art('success-check-in-sent', 200)}
          <div><h1 class="sm">Check-in sent</h1><p class="s" style="margin:6px 0 0">${coachName()} will review it and reply here. Nice work showing up.</p></div>
          <a class="btn primary" href="#/me/progress">See your progress</a><a class="btn ghost" href="#/me">Back to Today</a></div>`);
        confetti();
      } catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = `Send to ${coachName()}`; }
    },
  });
}

// Simple pose guide silhouettes for the photo slots.
const poseArt = (k) => raw(`<svg aria-hidden="true" viewBox="0 0 60 100" width="54%" style="opacity:.55">${{
  front: '<circle cx="30" cy="14" r="8"/><path d="M18 28h24l4 30h-6l-2-18v54h-8V64h-0v30h-8V40l-2 18h-6z"/>',
  side: '<circle cx="30" cy="14" r="8"/><path d="M25 28h10l3 28h-4l-1-12v50h-8V44l-1 12h-3z"/>',
  back: '<circle cx="30" cy="14" r="8"/><path d="M18 28h24l4 30h-6l-2-18v54h-8V64h0v30h-8V40l-2 18h-6z"/><path d="M30 30v26" stroke="#E3E3E8" stroke-width="1.5"/>',
}[k]}</svg>`.replace('<svg', '<svg fill="#AEAEB2"'));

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
    if (!pbs[ex] || Number(l.kg) > Number(pbs[ex].kg)) pbs[ex] = l;
  }
  const full = await q(sb.from('checkins').select('created_at, photo_front, photo_side, photo_back, waist_cm, hips_cm, chest_cm').eq('client_id', p.id).order('created_at'));
  const withPhotos = full.filter((c) => c.photo_front || c.photo_side || c.photo_back);
  const firstP = withPhotos[0], lastP = withPhotos[withPhotos.length - 1];
  const pick = (c) => c.photo_front || c.photo_side || c.photo_back;
  const pair = firstP && lastP && firstP !== lastP ? await Promise.all([photoUrl(pick(firstP)), photoUrl(pick(lastP))]) : null;
  const lastM = [...full].reverse().find((c) => c.waist_cm || c.hips_cm || c.chest_cm);
  return html`
    <div class="kpis">
      <div class="kpi" style="position:relative"><span style="position:absolute;right:10px;top:10px">${icon3d('dumbbell', 26)}</span><b>${s.totalDone}</b><span class="xs">Workouts done</span></div>
      <div class="kpi" style="position:relative"><span style="position:absolute;right:10px;top:10px">${icon3d('flame', 26)}</span><b>${s.streak}</b><span class="xs">Week streak</span></div>
      <div class="kpi" style="position:relative"><span style="position:absolute;right:10px;top:10px">${icon3d('scale', 26)}</span><b>${s.sinceStart == null ? '–' : (s.sinceStart > 0 ? '+' : '') + s.sinceStart}</b><span class="xs">kg since start</span></div>
    </div>
    <div class="card pad" style="display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;justify-content:space-between;align-items:baseline"><span class="t" style="font-weight:600">Workouts per week</span><span class="xs">8 weeks</span></div>
      ${bars(perWeek, { labels: weeks.map((w, i) => (i === 7 ? 'Now' : new Date(w + 'T12:00:00').getDate())), label: 'Workouts per week' })}
    </div>
    <div class="card pad" style="display:flex;justify-content:space-between;align-items:center;gap:12px">
      <div><div class="xs" style="font-weight:600">Lifted this week</div><div style="font-size:24px;font-weight:700">${kg(s.volNow)}</div></div>
      ${volDelta != null && s.volNow > 0 ? html`<span class="pill ${volDelta >= 0 ? 'ok' : 'acc'}">${volDelta >= 0 ? '▲' : '▼'} ${Math.abs(volDelta)}% vs last week</span>` : s.volPrev ? html`<span class="xs">Last week: ${kg(s.volPrev)}</span>` : html`<span class="xs">Total kg × reps</span>`}
    </div>
    <div class="card pad" style="display:flex;flex-direction:column;gap:8px"><div style="display:flex;justify-content:space-between"><span class="t" style="font-weight:600">Weight</span>${s.nowW != null ? html`<span class="t" style="font-weight:600">${s.nowW} kg</span>` : ''}</div>${lineChart(pts, { unit: ' kg', label: 'Weight' })}</div>
    ${pair ? html`<div><h2 class="sh">Then and now</h2><div class="card pad" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      ${[[pair[0], firstP], [pair[1], lastP]].map(([u, c]) => html`<figure style="margin:0"><div class="photo">${u ? html`<img src="${u}" alt="Progress photo, ${fmtDay(c.created_at)}">` : ''}</div><figcaption class="xs" style="text-align:center;margin-top:4px">${fmtDay(c.created_at)}</figcaption></figure>`)}
    </div></div>` : ''}
    ${lastM ? html`<div><h2 class="sh">Measurements</h2><div class="card">
      ${[['Waist', 'waist_cm'], ['Hips', 'hips_cm'], ['Chest', 'chest_cm']].filter(([, k]) => lastM[k]).map(([n, k]) => {
        const firstV = full.find((c) => c[k])?.[k]; const dlt = firstV ? lastM[k] - firstV : 0;
        return html`<div class="row"><div class="grow t">${n}</div><span class="t" style="font-weight:600">${lastM[k]} cm</span>${dlt ? html`<span class="pill ${dlt < 0 ? 'ok' : 'acc'}">${dlt > 0 ? '+' : ''}${dlt.toFixed(1)}</span>` : ''}</div>`; })}
    </div></div>` : ''}
    ${achievements(s, data)}
    ${Object.keys(pbs).length ? html`<div><h2 class="sh">Personal bests</h2><div class="card">${Object.entries(pbs).sort().map(([ex, l]) => html`<div class="row">${icon.trophy({ size: 20, stroke: '#C4410C' })}<div class="grow t">${ex}</div><span class="t" style="font-weight:600">${l.kg} kg${l.reps ? ' × ' + l.reps : ''}</span></div>`)}</div></div>` : ''}`;
}

async function progress() {
  const data = await loadData(me().id);
  const blocks = await progressBlocks(me(), data);
  const cis = data.checkins.slice(0, 12);
  mount(html`<div class="page"><h1 style="padding:0 4px">Progress</h1>
    ${me().goal ? html`<div class="hero" style="padding:16px 18px"><div class="lab">Your goal</div><div class="t" style="color:#fff;font-weight:600;margin-top:2px">${me().goal}</div></div>` : ''}
    ${blocks}
    ${cis.length ? html`<div><h2 class="sh">Check-ins</h2><div class="card">${cis.map((c) => html`<div class="row"><div class="grow"><div class="t">${fmtDay(c.created_at)}${c.weight_kg ? ' · ' + c.weight_kg + ' kg' : ''}</div>${c.reviewed_at ? html`<div class="s">Reviewed by ${coachName()}</div>` : html`<div class="s">Waiting for ${coachName()}</div>`}</div>${c.reviewed_at ? html`<span class="pill ok">Reviewed</span>` : ''}</div>`)}</div></div>` : html`<a href="#/me/checkin" style="color:inherit">${emptyState('empty-no-check-ins', 'Send your first check-in', 'It starts your weight chart and photos.')}</a>`}
  </div>${tabBar(tabs(0), 'progress')}`);
}

// Achievements: earned badges in colour, the rest greyed out.
function achievements(s, data) {
  const done = data.workouts.filter((w) => w.completed_at);
  const hours = done.map((w) => new Date(w.completed_at).getHours());
  const days = done.map((w) => dayOf(w.completed_at)).sort();
  const comeback = days.some((d, i) => i && (new Date(d) - new Date(days[i - 1])) / 86400000 >= 14);
  const list = [
    ['badge-first-workout', 'First workout', done.length >= 1],
    ['badge-5-workouts', '5 workouts', done.length >= 5],
    ['badge-10-workouts', '10 workouts', done.length >= 10],
    ['badge-25-workouts', '25 workouts', done.length >= 25],
    ['badge-50-workouts', '50 workouts', done.length >= 50],
    ['badge-100-workouts', '100 workouts', done.length >= 100],
    ['badge-first-check-in', 'First check-in', data.checkins.length >= 1],
    ['badge-first-personal-best', 'First PB', s.pbs.length > 0 || data.logs.length > 20],
    ['badge-4-week-streak', '4-week streak', s.streak >= 4],
    ['badge-12-week-streak', '12-week streak', s.streak >= 12],
    ['badge-early-bird', 'Early bird', hours.some((h) => h < 7)],
    ['badge-comeback', 'Comeback', comeback],
  ];
  const got = list.filter((b) => b[2]).length;
  return html`<div><h2 class="sh">Achievements · ${got} of ${list.length}</h2><div class="card pad" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 6px">
    ${list.map(([k, label, on]) => html`<div style="display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center">
      <img src="assets/art/${k}.webp" width="60" height="60" alt="" loading="lazy" style="${on ? '' : 'filter:grayscale(1);opacity:.35'}">
      <span style="font-size:11px;line-height:13px;color:${on ? '#000' : 'var(--muted)'}">${label}${on ? '' : raw('<span class="sr"> (not yet)</span>')}</span></div>`)}
  </div></div>`;
}
