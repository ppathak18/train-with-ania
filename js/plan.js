// The Plan tab: who still needs a week of workouts, "repeat last week", and the way to programs and the library.
import { html, openPage, toast, icon, back, avatar, dateOf, todayISO, addDays, emptyState } from './ui.js';
import { sb, state, q, qAll, seePeople } from './state.js';
import { weekStart, repeatWeek, nextLoad } from './insights.js';
import { injuryNote } from './programs.js';

const chev = () => html`<span class="chev">${icon.chev()}</span>`;
const first = (p) => (p.full_name || 'Client').split(' ')[0];
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const dayName = (iso, weekday = 'short') => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { weekday });
const weekName = (ws) => { const d = Math.round((new Date(ws + 'T12:00:00') - new Date(weekStart() + 'T12:00:00')) / 864e5); return d === 0 ? 'this week' : d === 7 ? 'next week' : `the week of ${dateOf(ws).replace(/^\S+ /, '')}`; };
const andList = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]);

let shown = null; // the week she looked at last, so coming back from a client keeps it
export async function planPage(bar) {
  const { mount } = openPage();
  const now = weekStart(), next = addDays(now, 7);
  const [people, ws, programs, exercises] = await Promise.all([
    q(sb.from('profiles').select('*').eq('role', 'client').eq('status', 'active').order('full_name')).then(seePeople),
    qAll(() => sb.from('workouts').select('id, client_id, title, scheduled_on, completed_at').gte('scheduled_on', addDays(now, -28)).lte('scheduled_on', addDays(next, 6)).order('scheduled_on').order('id')),
    sb.from('programs').select('id', { count: 'exact', head: true }), sb.from('exercises').select('id', { count: 'exact', head: true }),
  ]);
  const ready = people.filter((p) => p.onboarded_at), waiting = people.length - ready.length;
  // From Thursday on, planning is usually about next week.
  if (shown !== now && shown !== next) shown = [4, 5, 6, 0].includes(new Date().getDay()) ? next : now;
  const draw = (keep) => {
    const rows = ready.map((p) => {
      const mine = ws.filter((w) => w.client_id === p.id), inWeek = mine.filter((w) => w.scheduled_on >= shown && w.scheduled_on <= addDays(shown, 6));
      const last = mine.filter((w) => w.scheduled_on < shown).at(-1), from = last && weekStart(last.scheduled_on);
      return { p, inWeek, from, before: from ? mine.filter((w) => weekStart(w.scheduled_on) === from) : [] };
    });
    const empty = rows.filter((r) => !r.inWeek.length), planned = rows.filter((r) => r.inWeek.length), name = weekName(shown);
    const lastText = (r) => (r.from ? `${r.from === addDays(shown, -7) ? 'Week before' : 'Week of ' + dateOf(r.from).replace(/^\S+ /, '')}: ${many(r.before.length, 'workout')}, ${r.before.filter((w) => w.completed_at).length} done` : 'No earlier workouts');
    mount(html`<div class="page"><h1 style="padding:0 4px">Plan</h1>
      <div class="seg" role="radiogroup" aria-label="Week">${[[now, 'This week'], [next, 'Next week']].map(([v, l]) => html`<label><input type="radio" name="week" value="${v}" data-change="week" ${v === shown ? 'checked' : ''}><span>${l}</span></label>`)}</div>
      ${!ready.length ? emptyState('people', 'No clients to plan for yet', waiting ? 'They show here once they’ve filled in the welcome form.' : 'Invite someone from Settings.') : html`
      <section class="hero hero-coach planhero" aria-label="${planned.length} of ${ready.length} clients planned for ${name}">
        <div class="score"><span class="num">${planned.length}<small>/${ready.length}</small></span><div class="grow"><div class="big" style="font-size:22px">${empty.length ? `${many(empty.length, 'client')} to plan` : 'Everyone is planned'}</div>
          <div class="dim" style="margin-top:4px">${dateOf(shown)} – ${dateOf(addDays(shown, 6))}</div></div></div></section>
      ${empty.length ? html`<div><h2 class="sh">Nothing planned · ${empty.length}</h2><div class="card">${empty.map((r) => html`
        <div class="row ins"><a class="planwho" href="#/coach/client/${r.p.id}">${avatar(r.p.full_name, r.p.id, 40)}<span class="grow"><span class="t">${r.p.full_name || r.p.email}</span><span class="s">${lastText(r)}</span></span></a>
          ${r.from ? html`<a class="chip light" href="#/coach/client/${r.p.id}/repeat/${shown}" aria-label="Repeat ${first(r.p)}’s last week">Repeat</a>` : html`<a class="chip soft" href="#/coach/client/${r.p.id}/new" aria-label="Plan a workout for ${first(r.p)}">Plan</a>`}</div>`)}</div></div>` : ''}
      ${planned.length ? html`<div><h2 class="sh">Planned · ${planned.length}</h2><div class="card">${planned.map((r) => html`
        <a class="row" href="#/coach/client/${r.p.id}">${avatar(r.p.full_name, r.p.id, 40)}<div class="grow"><div class="t">${r.p.full_name || r.p.email}</div><div class="s">${[...new Set(r.inWeek.map((w) => dayName(w.scheduled_on)))].join(', ')}</div></div><span class="s">${r.inWeek.length}</span>${chev()}</a>`)}</div></div>` : ''}`}
      ${waiting && ready.length ? html`<p class="s" style="margin:0;padding:0 4px">${many(waiting, 'client')} still ${waiting === 1 ? 'has' : 'have'} to fill in the welcome form.</p>` : ''}
      <div><h2 class="sh">Your building blocks</h2><div class="card">
        <a class="row" href="#/coach/programs"><span class="ic-wrap">${icon.today()}</span><div class="grow"><div class="t">Programs</div><div class="s">${programs.count ? many(programs.count, 'program') : 'Plan weeks once, give them to any client'}</div></div>${chev()}</a>
        <a class="row" href="#/coach/library"><span class="ic-wrap">${icon.dumbbell()}</span><div class="grow"><div class="t">Exercise library</div><div class="s">${exercises.count ? many(exercises.count, 'exercise') : 'Your exercises and how-to videos'}</div></div>${chev()}</a></div></div>
    </div>${bar('plan')}`, { week(el) { shown = el.value; draw(true); document.querySelector('[name=week]:checked')?.focus({ preventScroll: true }); } }, { keep });
  };
  draw();
}

// Last week's workouts on the same days of the chosen week. Ania sees every change before anything is sent.
export async function repeatPage(id, week) {
  const { mount, go } = openPage();
  const t = todayISO(), ws0 = /^\d{4}-\d\d-\d\d$/.test(week || '') && weekStart(week) >= weekStart() ? weekStart(week) : addDays(weekStart(), 7);
  const [p, all] = await Promise.all([
    q(sb.from('profiles').select('*').eq('id', id).single()),
    q(sb.from('workouts').select('*, workout_items(*)').eq('client_id', id).gte('scheduled_on', addDays(ws0, -35)).lte('scheduled_on', addDays(ws0, 6)).order('scheduled_on')),
  ]);
  seePeople([p]);
  const { from } = repeatWeek(all, ws0), name = weekName(ws0), who = first(p);
  const old = all.filter((w) => weekStart(w.scheduled_on) === from && w.workout_items.length), there = all.filter((w) => w.scheduled_on >= ws0);
  if (!old.length) return mount(html`<div class="page notabs">${back('#/coach/plan', 'Plan')}<h1 class="sm">Repeat a week</h1>${emptyState('today', 'Nothing to repeat yet', `${who} has no workouts from the last weeks.`)}<a class="btn primary" href="#/coach/client/${id}/new">Plan a workout</a></div>`);
  const logs = await q(sb.from('set_logs').select('item_id, kg, reps').in('workout_id', old.map((w) => w.id)));

  // Same weekday. A day that is already over, or taken, moves to the next free one.
  const taken = new Set(there.map((w) => w.scheduled_on)), end = addDays(ws0, 6);
  const plan = old.map((w) => {
    let day = addDays(ws0, (new Date(w.scheduled_on + 'T12:00:00').getDay() + 6) % 7);
    if (day < t) day = t;
    while (taken.has(day) && day < end) day = addDays(day, 1);
    const fits = !taken.has(day); taken.add(day);
    return { w, day, on: fits, items: [...w.workout_items].sort((a, b) => a.position - b.position).map((it) => (it.swapped_from
      // Back to what Ania planned: the client's swap was lifted with other weights.
      ? { it: { ...it, exercise: it.swapped_from }, load: it.load || '', why: `${who} swapped it for ${it.exercise}`, swapped: true }
      : { it, ...nextLoad(it, logs.filter((l) => l.item_id === it.id)) })) };
  });
  const moved = plan.flatMap((x) => x.items).filter((x) => x.load !== (x.it.load || '')).length;

  mount(html`<div class="page notabs">${back('#/coach/plan', 'Plan')}
    <div style="display:flex;align-items:center;gap:12px;padding:0 4px">${avatar(p.full_name, id, 48)}<div class="grow"><h1 class="sm">Repeat for ${who}</h1><p class="s" style="margin:2px 0 0">${from === addDays(ws0, -7) ? 'The week before' : `The week of ${dateOf(from).replace(/^\S+ /, '')}`}, moved to ${name}</p></div></div>
    ${injuryNote(p)}
    ${there.length ? html`<div class="note" role="note">${who} already has ${many(there.length, 'workout')} ${name}: ${there.map((w) => `${w.title} (${dayName(w.scheduled_on)})`).join(', ')}. These come on top.</div>` : ''}
    <div class="card pad" style="display:flex;align-items:center;gap:12px"><div class="grow s">${moved ? `${many(moved, 'weight')} adjusted from what ${who} lifted. Change anything you like.` : 'The weights stay the same. Change anything you like.'}</div>${moved ? html`<button class="chip" type="button" data-act="same" aria-pressed="false">Use old weights</button>` : ''}</div>
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px">
      ${plan.map((x, i) => html`<section class="card pad rep" data-w="${i}">
        <label class="repon"><input type="checkbox" data-on="${i}" data-change="count" ${x.on ? 'checked' : ''}><span class="grow"><b class="t">${x.w.title}</b><span class="xs">${x.w.completed_at ? 'Done last time' : 'Not done last time'}</span></span></label>
        <label class="field"><span>Date</span><input class="in" type="date" data-day="${i}" value="${x.day}" min="${t}" required></label>
        ${x.items.map((r, k) => html`<div class="replift"><div class="grow"><div class="t">${r.it.exercise}</div><div class="s">${r.it.sets} × ${r.it.reps}${r.it.with_next ? ' · superset with the next' : ''} · <span data-why="${i}-${k}">${r.why}</span></div></div>
          <input class="in" data-load="${i}-${k}" value="${r.load}" placeholder="Load" aria-label="${x.w.title}: ${r.it.exercise} load"></div>`)}
      </section>`)}
      <p class="s" style="margin:0;padding:0 4px">Want other exercises? Send it first, then open the workout and edit it.</p>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit" id="send"></button>
    </form></div>`, {
    count,
    same(btn) {
      const was = btn.getAttribute('aria-pressed') === 'true'; btn.setAttribute('aria-pressed', String(!was)); btn.textContent = was ? 'Use old weights' : 'Use new weights';
      plan.forEach((x, i) => x.items.forEach((r, k) => {
        document.querySelector(`[data-load="${i}-${k}"]`).value = was ? r.load : r.it.load || '';
        document.querySelector(`[data-why="${i}-${k}"]`).textContent = was || r.swapped ? r.why : 'as last time';
      }));
    },
    async save(f) {
      const err = f.querySelector('#err'), btn = f.querySelector('#send'); err.textContent = '';
      const go1 = picked().map((i) => ({ x: plan[i], i, id: crypto.randomUUID(), day: f.querySelector(`[data-day="${i}"]`).value }));
      if (!go1.length) { err.textContent = 'Tick at least one workout.'; return; }
      if (go1.some((g) => !g.day || g.day < t)) { err.textContent = 'Pick a date from today on for every workout.'; return; }
      btn.disabled = true;
      try {
        await q(sb.from('workouts').insert(go1.map((g) => ({ id: g.id, client_id: id, title: g.x.w.title, scheduled_on: g.day, note: g.x.w.note || null }))));
        try {
          await q(sb.from('workout_items').insert(go1.flatMap((g) => g.x.items.map((r, k) => ({ workout_id: g.id, position: k, exercise: r.it.exercise, sets: r.it.sets, reps: r.it.reps, track: r.it.track, with_next: r.it.with_next, load: f.querySelector(`[data-load="${g.i}-${k}"]`).value.trim() || null, rest_s: r.it.rest_s, cue: r.it.cue })))));
        } catch (e) { await sb.from('workouts').delete().in('id', go1.map((g) => g.id)); throw e; } // never leave empty workouts behind
        const by = [...go1].sort((a, b) => a.day.localeCompare(b.day)), titles = [...new Set(by.map((g) => g.x.w.title))];
        const when = by.every((g) => g.day >= ws0 && g.day <= end) ? `the week of ${dateOf(ws0).replace(/^\S+ /, '')}` : `${dateOf(by[0].day)} to ${dateOf(by.at(-1).day)}`;
        await sb.from('messages').insert({ client_id: id, sender_id: state.profile.id, body: go1.length === 1 ? `New workout for ${dateOf(by[0].day)}: ${titles[0]}` : `New workouts for ${when}: ${andList(titles)}` });
        toast(`${many(go1.length, 'workout')} sent to ${who}`); go('#/coach/plan');
      } catch (e) { err.textContent = e.message; btn.disabled = false; }
    },
  });
  function picked() { return [...document.querySelectorAll('[data-on]:checked')].map((el) => +el.dataset.on); }
  function count() {
    const n = picked().length; document.getElementById('send').textContent = n ? `Send ${many(n, 'workout')} to ${who}` : 'Tick a workout';
    document.querySelectorAll('[data-w]').forEach((el) => el.classList.toggle('off', !el.querySelector('[data-on]').checked));
  }
  count();
}
