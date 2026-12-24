// Weekly programs: Ania's plans, giving one to a client, and the client's own view of it.
import { html, openPage, toast, formData, icon, back, avatar, fmtDay, dateOf, todayISO, addDays, emptyState } from './ui.js';
import { sb, state, go, q, seePeople } from './state.js';
import { loadLibrary } from './library.js';
import { workoutDraft, workoutDraftHandler } from './ai.js';
import { itemsEditor, copyItems } from './items.js';
import { isNone } from './food.js';
import { weekStart } from './insights.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const chev = () => html`<span class="chev">${icon.chev()}</span>`;
const between = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const weekOf = (cp, iso) => Math.floor(between(cp.starts_on, iso) / 7) + 1;
const byDay = (a, b) => a.week - b.week || a.day - b.day;

// "Week 3 of 8 · until Sun 28 Feb"
export const programLine = (cp) => {
  const t = todayISO();
  return cp.starts_on > t ? `${many(cp.weeks, 'week')} · starts ${dateOf(cp.starts_on)}` : `Week ${weekOf(cp, t)} of ${cp.weeks} · until ${dateOf(cp.ends_on)}`;
};
export const clientPrograms = (clientId) => q(sb.from('client_programs').select('*').eq('client_id', clientId).gte('ends_on', todayISO()).order('starts_on'));

export async function programsRoute([id, sub, day]) {
  if (!id) return listPage();
  if (id === 'new') return detailsPage(null);
  if (sub === 'edit') return detailsPage(id);
  if (sub === 'give') return givePage(id);
  if (day) return dayPage(id, +sub, +day);
  return programPage(id, +sub || 1);
}

async function listPage() {
  const { mount } = openPage();
  const ps = await q(sb.from('programs').select('*, program_days(week, day), client_programs(starts_on, ends_on)').order('name'));
  const t = todayISO();
  mount(html`<div class="page notabs">${back('#/coach/plan', 'Plan')}
    <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:12px;padding:0 4px"><h1 class="sm">Programs</h1>
      <a href="#/coach/programs/new" class="chip light" style="height:44px;padding:0 18px">${icon.plus({ size: 16 })}&nbsp;New</a></div>
    ${ps.length ? html`<div class="card">${ps.map((p) => { const on = p.client_programs.filter((c) => c.ends_on >= t).length; return html`
      <a class="row" href="#/coach/programs/${p.id}"><div class="grow"><div class="t">${p.name}</div><div class="s">${many(p.weeks, 'week')} · ${many(p.program_days.length, 'workout')}${on ? ` · ${many(on, 'client')} on it` : ''}</div></div>${chev()}</a>`; })}</div>`
    : emptyState('today', 'No programs yet', 'Plan several weeks once, then give the plan to any client.')}
  </div>`);
}

async function detailsPage(id) {
  const { mount, go } = openPage();
  const p = id ? await q(sb.from('programs').select('*, program_days(week)').eq('id', id).single()) : { name: '', weeks: 4, note: '', program_days: [] };
  mount(html`<div class="page notabs">${id ? back('#/coach/programs/' + id, p.name) : back('#/coach/programs', 'Programs')}
    <h1 class="sm">${id ? 'Program details' : 'New program'}</h1>
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px">
      <div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        <label class="field"><span>Name</span><input class="in" name="name" value="${p.name}" maxlength="80" placeholder="e.g. Strength base" required></label>
        <label class="field"><span>Length</span><select class="in" name="weeks">${Array.from({ length: 16 }, (_, i) => html`<option value="${i + 1}" ${p.weeks === i + 1 ? 'selected' : ''}>${many(i + 1, 'week')}</option>`)}</select></label>
        <label class="field"><span>Note to client (optional)</span><textarea class="in" name="note" maxlength="1000" placeholder="What this program is for and what to expect">${p.note || ''}</textarea></label>
      </div>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">${id ? 'Save' : 'Next: plan the weeks'}</button>
    </form></div>`, {
    async save(f) {
      const d = formData(f), row = { name: d.name.trim(), weeks: +d.weeks, note: d.note.trim() || null };
      if (!row.name) { f.querySelector('#err').textContent = 'Give the program a name.'; f.elements.name.focus(); return; }
      const lost = p.program_days.filter((x) => x.week > row.weeks).length;
      if (lost && !confirm(`Shorten to ${many(row.weeks, 'week')}? ${many(lost, 'workout')} in the later weeks will be deleted from this program.`)) return;
      const saved = await q(id ? sb.from('programs').update(row).eq('id', id).select().single() : sb.from('programs').insert(row).select().single());
      if (lost) await q(sb.from('program_days').delete().eq('program_id', id).gt('week', row.weeks));
      if (id) toast('Program saved');
      go('#/coach/programs/' + saved.id);
    },
  });
}

const loadProgram = async (id) => { const p = await q(sb.from('programs').select('*, program_days(*)').eq('id', id).single()); p.program_days.sort(byDay); return p; };
const plain = ({ program_id, week, day, title, note, items }) => ({ program_id, week, day, title, note, items });

async function programPage(id, week) {
  const { mount, go } = openPage();
  const p = await loadProgram(id);
  week = Math.min(p.weeks, Math.max(1, week));
  const inWeek = (w) => p.program_days.filter((d) => d.week === w);
  const draw = () => {
    const days = inWeek(week), before = week > 1 && !days.length && inWeek(week - 1).length;
    document.querySelectorAll('#weeks button').forEach((b) => { b.setAttribute('aria-pressed', +b.dataset.w === week); });
    document.getElementById('days').innerHTML = String(html`<div class="card">${DAYS.map((name, i) => { const d = days.find((x) => x.day === i + 1); return html`
      <a class="row" href="#/coach/programs/${id}/${week}/${i + 1}"><div class="s" style="width:44px;flex:none">${name.slice(0, 3)}</div><div class="grow">${d ? html`<div class="t">${d.title}</div><div class="s">${many(d.items.length, 'exercise')}</div>` : html`<div class="s">Rest</div>`}</div>${d ? chev() : html`<span style="color:var(--muted)" aria-label="Add a workout">${icon.plus({ size: 18 })}</span>`}</a>`; })}</div>
      ${before ? html`<button class="btn ghost" data-act="prev">Copy week ${week - 1} here</button>` : ''}
      ${days.length && week < p.weeks ? html`<button class="btn ghost" data-act="later">Copy week ${week} to ${week + 1 === p.weeks ? `week ${p.weeks}` : `weeks ${week + 1}–${p.weeks}`}</button>` : ''}`);
  };
  // Makes the target weeks the same as the source week.
  const copyWeek = async (source, targets) => {
    const src = inWeek(source), rows = targets.flatMap((w) => src.map((d) => ({ ...plain(d), week: w })));
    await q(sb.from('program_days').upsert(rows, { onConflict: 'program_id,week,day' }));
    const extra = p.program_days.filter((d) => targets.includes(d.week) && !src.some((x) => x.day === d.day)).map((d) => d.id);
    if (extra.length) await q(sb.from('program_days').delete().in('id', extra));
    p.program_days = (await loadProgram(id)).program_days;
    document.getElementById('sum').textContent = sum(); draw();
  };
  const sum = () => `${many(p.weeks, 'week')} · ${many(p.program_days.length, 'workout')}`;
  mount(html`<div class="page notabs">${back('#/coach/programs', 'Programs')}
    <div style="padding:0 4px"><h1 class="sm">${p.name}</h1><div class="s" id="sum" role="status">${sum()}</div></div>
    ${p.note ? html`<div class="note">${p.note}</div>` : ''}
    <div class="btns"><a class="btn ghost" href="#/coach/programs/${id}/edit">Edit details</a><button class="btn primary" data-act="give">Give to a client</button></div>
    <div class="weeks" id="weeks" role="group" aria-label="Week">${Array.from({ length: p.weeks }, (_, i) => html`<button class="chip" data-act="week" data-w="${i + 1}">Week ${i + 1}</button>`)}</div>
    <div id="days" style="display:flex;flex-direction:column;gap:12px"></div>
    <button class="btn ghost" data-act="copy">Make a copy of this program</button>
    <button class="btn danger" data-act="del">Delete program</button>
  </div>`, {
    week(el) { week = +el.dataset.w; draw(); },
    give() { if (!p.program_days.length) return toast('Add at least one workout first'); go(`#/coach/programs/${id}/give`); },
    async prev() { await copyWeek(week - 1, [week]); toast(`Week ${week} filled in`); },
    async later() {
      const targets = Array.from({ length: p.weeks - week }, (_, i) => week + 1 + i);
      if (targets.some((w) => inWeek(w).length) && !confirm(`Replace what’s in ${targets.length > 1 ? `weeks ${targets[0]}–${p.weeks}` : `week ${p.weeks}`} with week ${week}?`)) return;
      await copyWeek(week, targets); toast('Weeks copied');
    },
    async copy() {
      const n = await q(sb.from('programs').insert({ name: `${p.name.slice(0, 73)} (copy)`, weeks: p.weeks, note: p.note }).select().single());
      if (p.program_days.length) await q(sb.from('program_days').insert(p.program_days.map((d) => ({ ...plain(d), program_id: n.id }))));
      toast('Copy made'); go(`#/coach/programs/${n.id}/edit`);
    },
    async del() {
      if (!confirm(`Delete ${p.name}? Clients who are on it keep their workouts.`)) return;
      await q(sb.from('programs').delete().eq('id', id)); toast('Deleted'); go('#/coach/programs');
    },
  });
  draw();
  document.querySelector('#weeks [aria-pressed=true]').scrollIntoView({ block: 'nearest', inline: 'center' });
}

async function dayPage(id, week, day) {
  const { mount, go } = openPage();
  const [p, lib, recent] = await Promise.all([loadProgram(id), loadLibrary(),
    q(sb.from('workouts').select('id, title, scheduled_on, profiles(full_name)').is('client_program_id', null).order('created_at', { ascending: false }).limit(20))]);
  if (!(week >= 1 && week <= p.weeks && day >= 1 && day <= 7)) return go('#/coach/programs/' + id);
  const old = p.program_days.find((d) => d.week === week && d.day === day), others = p.program_days.filter((d) => d !== old);
  const home = `#/coach/programs/${id}/${week}`, ed = itemsEditor(copyItems(old?.items || []), lib);
  const lastWeeks = week + 1 === p.weeks ? `week ${p.weeks}` : `weeks ${week + 1}–${p.weeks}`;
  mount(html`<div class="page notabs">${back(home, p.name)}
    <div style="padding:0 4px"><div class="kicker">Week ${week} of ${p.weeks}</div><h1 class="sm">${DAYS[day - 1]}</h1></div>
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px">
      ${others.length || recent.length ? html`<label class="field"><span>Start from another workout (optional)</span><select class="in" data-change="copy"><option value="">Choose</option>
        ${others.length ? html`<optgroup label="This program">${others.map((d) => html`<option value="d${d.id}">Week ${d.week} ${DAYS[d.day - 1].slice(0, 3)} · ${d.title}</option>`)}</optgroup>` : ''}
        ${recent.length ? html`<optgroup label="Client workouts">${recent.map((w) => html`<option value="w${w.id}">${w.title} · ${w.profiles?.full_name || ''} · ${fmtDay(w.scheduled_on)}</option>`)}</optgroup>` : ''}</select></label>` : ''}
      ${workoutDraft()}
      <div class="card pad" style="display:flex;flex-direction:column;gap:12px">
        <label class="field"><span>Name</span><input class="in" name="title" id="title" value="${old?.title || ''}" maxlength="120" placeholder="e.g. Lower body A" required></label>
        <label class="field"><span>Note to client (optional)</span><textarea class="in" name="note" id="note" maxlength="2000" placeholder="Focus for this day, how it should feel">${old?.note || ''}</textarea></label>
      </div>
      ${ed.view}
      ${week < p.weeks ? html`<label class="card row" style="cursor:pointer"><input type="checkbox" name="later" style="width:24px;height:24px;margin:0;flex:none;accent-color:var(--accent-text)"><span class="grow"><span class="t" style="display:block">Use it in ${lastWeeks} too</span><span class="s" style="display:block">Replaces ${DAYS[day - 1]} in ${week + 1 === p.weeks ? 'that week' : 'those weeks'}</span></span></label>` : ''}
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Save ${DAYS[day - 1]}</button>
      ${old ? html`<button class="btn danger" type="button" data-act="rest">Make it a rest day</button>` : ''}
    </form></div>`, {
    ...ed.handlers,
    ...workoutDraftHandler(ed, null),
    async copy(el) {
      if (!el.value) return;
      const src = el.value[0] === 'd' ? others.find((d) => d.id === el.value.slice(1)) : await q(sb.from('workouts').select('title, note, workout_items(*)').eq('id', el.value.slice(1)).single());
      ed.set(copyItems(src.items || src.workout_items));
      document.getElementById('title').value = src.title; document.getElementById('note').value = src.note || '';
    },
    async save(f) {
      const d = formData(f), err = f.querySelector('#err'), { rows } = ed.result();
      err.textContent = '';
      if (!d.title.trim()) { err.textContent = 'Give the workout a name.'; return; }
      if (!rows.length || rows.length > 40) { err.textContent = rows.length ? 'Use 40 exercises or fewer.' : 'Add at least one exercise.'; return; }
      const weeks = d.later ? Array.from({ length: p.weeks - week + 1 }, (_, i) => week + i) : [week];
      const items = rows.map(({ position, ...it }) => it);
      try { await q(sb.from('program_days').upsert(weeks.map((w) => ({ program_id: id, week: w, day, title: d.title.trim(), note: d.note.trim() || null, items })), { onConflict: 'program_id,week,day' })); }
      catch (e) { err.textContent = e.message; return; }
      toast(`${DAYS[day - 1]} saved`); go(home);
    },
    async rest() { await q(sb.from('program_days').delete().eq('id', old.id)); toast(`${DAYS[day - 1]} is a rest day`); go(home); },
  });
  ed.draw();
}

async function givePage(id) {
  const { mount } = openPage();
  const [p, people] = await Promise.all([q(sb.from('programs').select('name').eq('id', id).single()),
    q(sb.from('profiles').select('id, full_name, email, goal, avatar_path').eq('role', 'client').eq('status', 'active').order('full_name')).then(seePeople)]);
  mount(html`<div class="page notabs">${back('#/coach/programs/' + id, p.name)}<h1 class="sm">Who is it for?</h1>
    ${people.length ? html`<div class="card">${people.map((c) => html`<a class="row" href="#/coach/client/${c.id}/program/${id}">${avatar(c.full_name, c.id, 40)}<div class="grow"><div class="t">${c.full_name || c.email}</div><div class="s">${c.goal || 'No goal yet'}</div></div>${chev()}</a>`)}</div>` : emptyState('people', 'No active clients yet', 'Invite a client from Settings first.')}
  </div>`);
}

// ── Give a program to one client ──
// Shown wherever Ania plans training, so an injury is never missed.
export const injuryNote = (p) => (isNone(p.injuries) ? '' : html`<div class="card pad careful"><div class="xs">Injuries</div><p class="t">${p.injuries}</p></div>`);

export async function startPage(clientId, programId) {
  const { mount, go } = openPage();
  const [c, all, now] = await Promise.all([q(sb.from('profiles').select('id, full_name, training_days, injuries').eq('id', clientId).single()),
    q(sb.from('programs').select('*, program_days(week, day)').order('name')), clientPrograms(clientId)]);
  const ps = all.filter((p) => p.program_days.length), home = '#/coach/client/' + clientId, name1 = (c.full_name || 'Client').split(' ')[0];
  if (!ps.length) {
    mount(html`<div class="page notabs">${back(home, c.full_name || 'Client')}<h1 class="sm">Start a program</h1>${emptyState('today', 'No program is ready yet', 'Make a program with at least one workout first.')}<a class="btn primary" href="#/coach/programs">Go to programs</a></div>`);
    return;
  }
  const t = todayISO(), ws0 = weekStart(t), mondays = Array.from({ length: 9 }, (_, i) => addDays(ws0, i * 7));
  let p = ps.find((x) => x.id === programId) || ps[0], moved = {};
  const used = () => [...new Set(p.program_days.map((d) => d.day))].sort();
  const f = () => document.querySelector('[data-form=start]');
  const plan = () => {
    const start = f().start.value;
    const dates = p.program_days.map((d) => addDays(start, (d.week - 1) * 7 + (moved[d.day] || d.day) - 1)).filter((x) => x >= t).sort();
    const end = addDays(start, p.weeks * 7 - 1);
    return { start, dates, clash: now.find((x) => x.starts_on <= end && x.ends_on >= start), double: new Set(used().map((d) => moved[d] || d)).size < used().length };
  };
  const say = () => {
    const { start, dates, clash, double } = plan(), box = document.getElementById('plan');
    box.textContent = double ? 'Two workouts are on the same day. Choose a different day for each one.' : !dates.length ? 'All of its workouts are already in the past. Choose a later week.'
      : `${many(dates.length, 'workout')}, ${dateOf(dates[0])}${dates.length > 1 ? ' to ' + dateOf(dates.at(-1)) : ''}.${dates.length < p.program_days.length ? ' Days already past are skipped.' : ''}`;
    const w = document.getElementById('clash'); w.hidden = !clash;
    if (clash) w.textContent = `${name1} is on ${clash.name} until ${dateOf(clash.ends_on)}. This one replaces its planned workouts from ${dateOf(start > t ? start : t)}. Logged workouts stay.`;
    f().querySelector('[type=submit]').disabled = double || !dates.length;
  };
  const drawDays = () => {
    document.getElementById('move').innerHTML = String(html`${used().map((d, i) => html`<label class="field"><span>Workout ${i + 1} (${DAYS[d - 1]} in the program)</span>
      <select class="in" data-change="move" data-d="${d}">${DAYS.map((n, j) => html`<option value="${j + 1}" ${(moved[d] || d) === j + 1 ? 'selected' : ''}>${n}</option>`)}</select></label>`)}`);
  };
  mount(html`<div class="page notabs">${back(home, c.full_name || 'Client')}<h1 class="sm">Start a program for ${name1}</h1>
    ${injuryNote(c)}
    <form data-form="start" style="display:flex;flex-direction:column;gap:14px">
      <div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        <label class="field"><span>Program</span><select class="in" data-change="program">${ps.map((x) => html`<option value="${x.id}" ${x === p ? 'selected' : ''}>${x.name} · ${many(x.weeks, 'week')}</option>`)}</select></label>
        <label class="field"><span>Start</span><select class="in" name="start" data-change="say">${mondays.map((m, i) => html`<option value="${m}" ${i === (ws0 === t ? 0 : 1) ? 'selected' : ''}>${i === 0 ? 'This week' : i === 1 ? 'Next week' : 'Week'} from ${dateOf(m)}</option>`)}</select></label>
      </div>
      <div><h2 class="sh">Training days</h2><div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        ${c.training_days ? html`<p class="s" style="margin:0">${name1} can train: ${c.training_days}</p>` : ''}<div id="move" style="display:flex;flex-direction:column;gap:14px"></div></div></div>
      <p class="note" id="clash" style="margin:0" hidden></p>
      <p class="s" id="plan" role="status" style="margin:0;padding:0 4px"></p>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Start program and tell ${name1}</button>
    </form></div>`, {
    program(el) { p = ps.find((x) => x.id === el.value); moved = {}; drawDays(); say(); },
    move(el) { moved[el.dataset.d] = +el.value; say(); },
    say,
    async start(form) {
      const { start, dates, clash } = plan();
      if (clash && !confirm(`Replace ${clash.name} with ${p.name}? ${name1}’s planned workouts from ${dateOf(start > t ? start : t)} are swapped.`)) return;
      const message = `Your new program is ready: ${p.name}, ${many(p.weeks, 'week')}. First workout: ${dateOf(dates[0])}.`;
      try { await q(sb.rpc('start_program', { p_client: clientId, p_program: p.id, p_start: start, p_today: t, p_days: moved, p_replace: Boolean(clash), p_message: message })); }
      catch (e) { form.querySelector('#err').textContent = e.message; return; }
      toast(`${name1} is on ${p.name}`); go(home);
    },
  });
  drawDays(); say();
}

// The program part of a client's page, and what its Stop button does.
export const programCard = (clientId, list) => html`<div><h2 class="sh">Program</h2><div class="card">${list.map((cp) => html`
    <div class="row"><div class="grow"><div class="t">${cp.name}</div><div class="s">${programLine(cp)}</div></div><button class="chip" data-act="stopprogram" data-id="${cp.id}" style="background:rgba(255,255,255,.12)" aria-label="Stop ${cp.name}">Stop</button></div>`)}
    <a class="row" href="#/coach/client/${clientId}/program"><div class="grow t">${list.length ? 'Start another program' : 'Start a program'}</div>${chev()}</a></div></div>`;
export async function stopProgram(cp, who) {
  if (!confirm(`Stop ${cp.name} for ${who}? Planned workouts from today on are deleted. Workouts with logged sets stay. ${who} gets a message.`)) return false;
  const n = await q(sb.rpc('stop_program', { p_id: cp.id, p_from: todayISO() }));
  const told = await sb.from('messages').insert({ client_id: cp.client_id, sender_id: state.profile.id, body: `I stopped your program: ${cp.name}` });
  toast(told.error ? `${cp.name} stopped, but the message to ${who} didn’t send` : `${cp.name} stopped. ${many(n, 'planned workout')} removed.`);
  return true;
}

// ── The client's own program ──
export async function myProgram(clientId, id) {
  const { mount } = openPage();
  const [cp, ws] = await Promise.all([q(sb.from('client_programs').select('*').eq('id', id).eq('client_id', clientId).single()),
    q(sb.from('workouts').select('id, title, scheduled_on, completed_at').eq('client_program_id', id).order('scheduled_on'))]);
  const t = todayISO(), nowWeek = cp.starts_on > t ? 0 : weekOf(cp, t), done = ws.filter((w) => w.completed_at).length;
  const weeks = Array.from({ length: cp.weeks }, (_, i) => ({ n: i + 1, ws: ws.filter((w) => Math.min(cp.weeks, Math.max(1, weekOf(cp, w.scheduled_on))) === i + 1) })).filter((w) => w.ws.length);
  mount(html`<div class="page notabs">${back('#/me', 'Today')}
    <div style="padding:0 4px"><div class="kicker">${programLine(cp)}</div><h1 class="sm">${cp.name}</h1></div>
    <div class="card pad"><div class="t">${done} of ${many(ws.length, 'workout')} done</div><div class="band" style="margin-top:10px"><span style="width:${ws.length ? Math.round((done / ws.length) * 100) : 0}%;background:var(--green)"></span></div></div>
    ${cp.note ? html`<div class="note">${cp.note}</div>` : ''}
    ${weeks.map((w) => html`<div ${w.n === nowWeek ? html`id="now"` : ''}><h2 class="sh">Week ${w.n}${w.n === nowWeek ? ' · this week' : ''}</h2><div class="card">${w.ws.map((x) => html`
      <a class="row" href="#/me/workout/${x.id}"><div class="grow"><div class="t">${x.title}</div><div class="s">${fmtDay(x.scheduled_on)}</div></div>${x.completed_at ? html`<span class="pill ok">Done</span>` : x.scheduled_on < t ? html`<span class="pill bad">Missed</span>` : ''}${chev()}</a>`)}</div></div>`)}
  </div>`);
  if (nowWeek > 1) document.getElementById('now')?.scrollIntoView({ block: 'center' });
}
