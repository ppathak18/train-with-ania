// Daily habits. Ania picks up to five per client; clients tick them off each day.
import { html, openPage, toast, icon, back, todayISO, addDays, dayOf } from './ui.js';
import { sb, state, q } from './state.js';
import { put, waiting, onBox } from './offline.js';

export const MOST = 5;
const IDEAS = [['Steps', '8,000 steps'], ['Water', '2 litres'], ['Sleep', '7 hours or more'], ['Protein', 'At every meal'], ['Vegetables', '3 portions'], ['Stretching', '10 minutes'], ['Fresh air', '15 minutes outside']];
const low = (s) => String(s || '').trim().toLowerCase();

// The last seven days of each habit. Today only counts once it is ticked: until midnight it isn't missed.
export function habitWeek(habits, logs) {
  const t = todayISO();
  return habits.map((h) => {
    const born = dayOf(h.created_at), on = new Set(logs.filter((l) => l.habit_id === h.id).map((l) => l.day));
    const days = Array.from({ length: 7 }, (_, i) => { const iso = addDays(t, i - 6); return { iso, on: on.has(iso), before: iso < born && !on.has(iso) }; });
    const due = days.filter((d) => !d.before && (d.iso !== t || d.on));
    return { h, days, done: due.filter((d) => d.on).length, of: due.length };
  });
}
// Days in a row with every habit ticked. Today joins once it is complete.
function fullDays(habits, logs) {
  const has = new Set(logs.map((l) => l.habit_id + l.day));
  const full = (iso) => { const due = habits.filter((h) => dayOf(h.created_at) <= iso); return due.length > 0 && due.every((h) => has.has(h.id + iso)); };
  let day = todayISO(), count = 0;
  if (!full(day)) day = addDays(day, -1);
  while (full(day)) { count++; day = addDays(day, -1); }
  return count;
}
const dots = (days) => html`<span class="dots" role="img" aria-label="Done on ${days.filter((d) => d.on).length} of the last 7 days">${days.map((d) => html`<i class="${d.on ? 'on' : d.before ? 'before' : ''}"></i>`)}</span>`;

// ── Client: the card on Today ──
export function habitsToday(habits, saved) {
  if (!habits.length) return { view: '', handlers: {}, start() {} };
  let day = todayISO();
  const logs = saved.map((l) => ({ habit_id: l.habit_id, day: l.day }));
  const find = (h, d) => logs.findIndex((l) => l.habit_id === h && l.day === d);
  const mark = (h, d, on) => { const i = find(h, d); if (on && i < 0) logs.push({ habit_id: h, day: d }); if (!on && i >= 0) logs.splice(i, 1); };
  for (const o of waiting()) if (o.kind === 'habit') mark(o.row.habit_id, o.row.day, o.on);

  const card = () => {
    const isToday = day === todayISO(), done = habits.filter((h) => find(h.id, day) >= 0).length, streak = fullDays(habits, logs);
    return html`<div data-habits><div class="habithead"><h2 class="sh">Daily habits</h2>
        <button class="chip" type="button" data-act="habitday" aria-pressed="${isToday ? 'false' : 'true'}">Yesterday</button></div>
      <div class="card">${habitWeek(habits, logs).map(({ h, days }) => html`<div class="row habit"><div class="grow"><div class="t">${h.name}</div>
          <div class="s">${h.target || ''}</div>${dots(days)}</div>
        <button class="tick" type="button" data-act="habit" data-id="${h.id}" aria-pressed="${find(h.id, day) >= 0 ? 'true' : 'false'}" aria-label="${h.name}, ${isToday ? 'today' : 'yesterday'}"><i>${icon.check()}</i></button></div>`)}
        <div class="row s" role="status">${done === habits.length ? `All done ${isToday ? 'today' : 'yesterday'}.` : `${done} of ${habits.length} done ${isToday ? 'today' : 'yesterday'}.`}${streak > 1 ? ` ${streak} full days in a row.` : ''}</div></div></div>`;
  };
  const draw = (focus) => {
    const el = document.querySelector('[data-habits]'); if (!el) return;
    el.outerHTML = String(card());
    if (focus) document.querySelector(`[data-habits] ${focus}`)?.focus({ preventScroll: true });
  };
  return {
    view: card(),
    handlers: {
      habitday() { day = day === todayISO() ? addDays(todayISO(), -1) : todayISO(); draw('[data-act=habitday]'); },
      habit(el) {
        const hid = el.dataset.id, on = find(hid, day) < 0;
        mark(hid, day, on); draw(`[data-id="${hid}"]`);
        put(`h|${hid}|${day}`, { kind: 'habit', on, row: { habit_id: hid, client_id: state.profile.id, day } });
      },
    },
    // Undo a tick the database refused, for example when Ania removed the habit meanwhile.
    start() {
      return onBox((r) => {
        if (!r || r.op.kind !== 'habit') return;
        mark(r.op.row.habit_id, r.op.row.day, !r.op.on); draw();
        toast('That tick couldn’t be saved. Open Today again to see your latest habits.');
      });
    },
  };
}

// ── Ania: the card on a client's page ──
export function habitCard(clientId, name, habits, logs) {
  const href = `#/coach/client/${clientId}/habits`;
  if (!habits.length) return html`<a class="card row" href="${href}"><span class="ic-wrap">${icon.check({ size: 22 })}</span><div class="grow"><div class="t">Set daily habits</div><div class="s">Up to ${MOST} small goals ${name} ticks off each day</div></div><span class="chev">${icon.chev()}</span></a>`;
  return html`<div><div class="habithead"><h2 class="sh">Daily habits</h2><a class="chip" href="${href}">Change</a></div>
    <div class="card">${habitWeek(habits, logs).map(({ h, days, done, of }) => html`<div class="row habit"><div class="grow"><div class="t">${h.name}</div><div class="s">${h.target || ''}</div>${dots(days)}</div>
      <span class="pill ${of && done / of < 0.5 ? 'bad' : of && done / of >= 0.8 ? 'ok' : 'acc'}">${of ? `${done} of ${of} days` : 'New'}</span></div>`)}</div></div>`;
}

// ── Ania: choose the habits ──
export async function habitsPage(clientId) {
  const { mount, go: leave } = openPage();
  const [p, old] = await Promise.all([
    q(sb.from('profiles').select('full_name').eq('id', clientId).single()),
    q(sb.from('habits').select('*').eq('client_id', clientId).is('archived_at', null).order('position')),
  ]);
  const first = (p.full_name || '').split(' ')[0] || 'client', home = '#/coach/client/' + clientId;
  let list = old.map(({ id, name, target }) => ({ id, name, target: target || '' }));
  const read = () => document.querySelectorAll('#habits [data-k]').forEach((el) => { list[+el.dataset.i][el.dataset.k] = el.value; });
  const draw = () => {
    document.getElementById('habits').innerHTML = String(html`${list.map((h, i) => html`<div class="card pad" style="display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;gap:10px;align-items:center"><input class="in grow" data-i="${i}" data-k="name" value="${h.name}" maxlength="40" placeholder="Habit, e.g. Steps" aria-label="Habit ${i + 1}">
        <button type="button" class="tick" data-act="remove" data-i="${i}" aria-label="Remove ${h.name || 'habit ' + (i + 1)}" style="color:var(--muted)">${icon.trash({ size: 20 })}</button></div>
      <input class="in" data-i="${i}" data-k="target" value="${h.target}" maxlength="60" placeholder="Goal, e.g. 8,000 steps (optional)" aria-label="Goal for habit ${i + 1}"></div>`)}
      ${list.length ? '' : html`<p class="empty">No habits yet. Add one below.</p>`}`);
    const ideas = IDEAS.filter(([name]) => !list.some((h) => low(h.name) === low(name)));
    document.getElementById('ideas').innerHTML = String(list.length >= MOST ? html`<p class="s" style="margin:0">That’s the most: ${MOST} habits.</p>`
      : html`${ideas.map(([name]) => html`<button type="button" class="chip" data-act="idea" data-name="${name}">${icon.plus({ size: 14 })}&nbsp;${name}</button>`)}<button type="button" class="chip" data-act="idea" data-name="">${icon.plus({ size: 14 })}&nbsp;Your own</button>`);
  };
  mount(html`<div class="page notabs">${back(home, p.full_name || 'Client')}
    <div><h1 class="sm">Daily habits for ${first}</h1><p class="s" style="margin:6px 0 0">Two or three small ones work best. Changing a goal keeps the days already ticked.</p></div>
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px">
      <div id="habits" style="display:flex;flex-direction:column;gap:12px"></div>
      <div id="ideas" class="ideas"></div>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Save and tell ${first}</button>
    </form></div>`, {
    idea(el) {
      read();
      const { name } = el.dataset, idea = IDEAS.find(([x]) => x === name);
      list.push({ name, target: idea ? idea[1] : '' }); draw();
      document.querySelector(`#habits [data-i="${list.length - 1}"][data-k=${name ? 'target' : 'name'}]`).focus();
    },
    remove(el) { read(); list.splice(+el.dataset.i, 1); draw(); },
    async save(f) {
      read();
      const err = f.querySelector('#err'); err.textContent = '';
      const want = list.filter((h) => h.name.trim() || h.target.trim()).map((h) => ({ ...h, name: h.name.trim(), target: h.target.trim() || null }));
      if (want.some((h) => !h.name)) { err.textContent = 'Give each habit a name.'; return; }
      if (new Set(want.map((h) => low(h.name))).size < want.length) { err.textContent = 'Two habits have the same name.'; return; }
      const was = (h) => old.find((o) => o.id === h.id);
      const gone = old.filter((o) => !want.some((h) => h.id === o.id));
      const changed = gone.length || want.some((h, i) => { const o = was(h); return !o || o.name !== h.name || (o.target || null) !== h.target || o.position !== i; });
      if (!changed) return leave(home);
      // New ones get their id here, so saving again after a lost connection can't add them twice.
      want.forEach((h) => { h.id ||= crypto.randomUUID(); });
      list = want.map((h) => ({ ...h, target: h.target || '' })); draw();
      if (gone.length) await q(sb.from('habits').update({ archived_at: new Date().toISOString() }).in('id', gone.map((o) => o.id)));
      if (want.length) await q(sb.from('habits').upsert(want.map((h, i) => ({ id: h.id, client_id: clientId, name: h.name, target: h.target, position: i }))));
      const names = want.map((h) => h.name).join(', ') || 'none for now';
      const told = await sb.from('messages').insert({ client_id: clientId, sender_id: state.profile.id, body: old.length ? `I changed your daily habits: ${names}` : `Your daily habits are ready: ${names}` });
      toast(told.error ? `Saved, but the message to ${first} didn’t send` : 'Habits saved'); leave(home);
    },
  });
  draw();
}
