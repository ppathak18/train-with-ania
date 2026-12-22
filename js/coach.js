import { html, raw, mount, loading, toast, formData, num, icon, back, tabBar, avatar, fmtDay, fmtTime, ago, daysAgo, todayISO, addDays, dayOf, waNumber, longDate, ring, insightRows, emptyState, icon3d, mark } from './ui.js';
import { loadData, computeClient, coachInsights, scoreBand, weekStart } from './insights.js';
import { sb, state, go, q, photoUrl, seePeople } from './state.js';
import { chatView } from './chat.js';
import { progressBlocks } from './client.js';
import { signout } from './main.js';
import { pictureCard, pictureHandlers } from './account.js';
import { libraryRoute, loadLibrary, pickExercises, same } from './library.js';

let badge = 0;
const tabs = () => [
  { id: 'today', href: '#/coach', label: 'Today', icon: icon.today },
  { id: 'clients', href: '#/coach/clients', label: 'Clients', icon: icon.people },
  { id: 'messages', href: '#/coach/messages', label: 'Messages', icon: icon.chat, badge },
  { id: 'settings', href: '#/coach/settings', label: 'Settings', icon: icon.gear },
];
const bar = (id) => tabBar(tabs(), id);
const chev = () => html`<span class="chev">${icon.chev()}</span>`;
const meId = () => state.profile.id;

async function refreshBadge() {
  badge = (await sb.from('messages').select('id', { count: 'exact', head: true }).neq('sender_id', meId()).is('read_at', null)).count || 0;
}

export async function route(parts) {
  loading();
  await refreshBadge();
  const [a, b, c] = parts;
  if (!a) return today();
  if (a === 'clients') return clients();
  if (a === 'client' && c === 'new') return builder(b);
  if (a === 'client') return clientPage(b);
  if (a === 'workout') return c === 'edit' ? builder(null, b) : workoutPage(b);
  if (a === 'checkin') return checkinPage(b);
  if (a === 'messages') return inbox();
  if (a === 'chat') {
    const p = await q(sb.from('profiles').select('*').eq('id', b).single());
    seePeople([p]);
    return chatView({ clientId: b, title: p.full_name || 'Client', subtitle: p.goal || '', backHref: '#/coach/messages' });
  }
  if (a === 'library') return libraryRoute(parts.slice(1));
  if (a === 'settings') return settings();
  go('#/coach');
}

async function clientList() {
  return seePeople(await q(sb.from('profiles').select('*').eq('role', 'client').order('full_name')));
}
async function lastActivity() {
  const rows = await q(sb.from('set_logs').select('client_id, done_at').gte('done_at', new Date(Date.now() - 60 * 86400000).toISOString()).order('done_at', { ascending: false }).limit(3000));
  const m = {};
  for (const r of rows) if (!m[r.client_id]) m[r.client_id] = r.done_at;
  return m;
}

// ── Today ──
async function today() {
  const t = todayISO();
  const data = await loadData();
  const stats = data.people.map((p) => computeClient(p, data));
  const active = stats.filter((s) => s.p.status === 'active');
  const scored = active.filter((s) => s.score != null);
  const avg = scored.length ? Math.round(scored.reduce((a, s) => a + s.score, 0) / scored.length) : null;
  const band = { on: scored.filter((s) => s.score >= 80).length, watch: scored.filter((s) => s.score >= 50 && s.score < 80).length, risk: scored.filter((s) => s.score < 50).length };
  const ws0 = weekStart(t);
  const doneThis = data.workouts.filter((w) => w.completed_at && dayOf(w.completed_at) >= ws0).length;
  const doneLast = data.workouts.filter((w) => w.completed_at && dayOf(w.completed_at) >= addDays(ws0, -7) && dayOf(w.completed_at) < ws0).length;
  const plannedThis = data.workouts.filter((w) => w.scheduled_on >= ws0 && w.scheduled_on <= addDays(ws0, 6)).length;
  const delta = doneThis - doneLast;
  const todays = data.workouts.filter((w) => w.scheduled_on === t);
  const ins = coachInsights(stats);
  const name = Object.fromEntries(data.people.map((p) => [p.id, p]));
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  let showAll = false;

  const draw = (keep = false) => mount(html`<div class="page">
    <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px">
      <div><div class="kicker">${longDate()}</div><h1>${hello}, ${(state.profile.full_name || 'Ania').split(' ')[0]}</h1></div>
      <a href="#/coach/settings" aria-label="Settings" style="margin-bottom:2px">${avatar(state.profile.full_name || 'Ania', meId(), 44)}</a>
    </div>

    <section class="hero" aria-label="Your coaching this week">
      <div class="lab">Average client score</div>
      <div class="score" style="margin-top:14px"><span class="num">${avg ?? '–'}</span>
        <div class="grow"><div class="big" style="font-size:22px">${doneThis} workout${doneThis === 1 ? '' : 's'} done this week</div>
          <div class="dim" style="margin-top:6px">${plannedThis ? `${plannedThis} planned · ` : ''}${delta === 0 ? 'same as last week' : `${Math.abs(delta)} ${delta > 0 ? 'more' : 'fewer'} than last week`}</div></div></div>
      ${scored.length ? html`<div style="margin-top:22px;display:flex;flex-direction:column;gap:8px">
        <div class="band" style="background:rgba(255,255,255,.12)" role="img" aria-label="${band.on} on track, ${band.watch} to watch, ${band.risk} at risk">
          <span style="width:${(band.on / scored.length) * 100}%;background:#5DCE40"></span><span style="width:${(band.watch / scored.length) * 100}%;background:#F5C65B"></span><span style="width:${(band.risk / scored.length) * 100}%;background:#FF8A8A"></span></div>
        <div class="legend" style="color:#fff"><span><i style="background:#5DCE40"></i>${band.on} on track</span><span><i style="background:#F5C65B"></i>${band.watch} watch</span><span><i style="background:#FF8A8A"></i>${band.risk} at risk</span></div>
      </div>` : ''}
    </section>

    <div class="kpis">
      <a class="kpi" href="#/coach/clients"><b>${active.length}</b><span class="xs">Active clients</span></a>
      <div class="kpi"><b>${stats.reduce((a, s) => a + s.pendingCheckins.length, 0)}</b><span class="xs">Check-ins to review</span></div>
      <a class="kpi" href="#/coach/messages"><b>${badge}</b><span class="xs">Unread messages</span></a>
    </div>

    <div><h2 class="sh" style="display:flex;align-items:center;gap:6px">Do these next${ins.length ? ' · ' + ins.length : ''}</h2>
      ${ins.length ? html`${insightRows(showAll ? ins : ins.slice(0, 6), { showWho: true })}
        ${ins.length > 6 ? html`<button class="link" data-act="more" style="display:block;margin:6px auto 0">${showAll ? 'Show fewer' : `Show all ${ins.length}`}</button>` : ''}`
      : emptyState('check', 'All caught up', 'Nothing needs you right now. Nice.')}
    </div>

    <div><h2 class="sh">Training today · ${todays.length}</h2>
      ${todays.length ? html`<div class="card">${todays.map((w) => html`
        <a class="row" href="#/coach/workout/${w.id}">${avatar(name[w.client_id]?.full_name, w.client_id, 36)}<div class="grow"><div class="t">${name[w.client_id]?.full_name || 'Client'}</div><div class="s">${w.title}</div></div>${w.completed_at ? html`<span class="pill ok">Done</span>` : html`<span class="pill acc">Planned</span>`}</a>`)}</div>`
      : html`<div class="card pad s">Nothing scheduled for today.</div>`}</div>

    ${data.people.length ? '' : html`<div class="hero hero-ember" style="display:flex;flex-direction:column;align-items:flex-start">${mark('people', 56)}<div class="big" style="font-size:22px">Invite your first client</div><div class="dim" style="margin:4px 0 12px">Share your link on WhatsApp. They join in a minute.</div><a class="btn" href="#/coach/settings" style="background:#fff;color:var(--on-light)">Get invite link</a></div>`}
  </div>${bar('today')}`, { more() { showAll = !showAll; draw(true); document.querySelector('[data-act=more]')?.focus({ preventScroll: true }); } }, { keep });
  draw();
}

const scoreRing = (s, size = 44) => {
  const b = scoreBand(s.score);
  return ring(s.score == null ? 0 : s.score / 100, { size, stroke: size > 60 ? 9 : 5, color: b.color, track: b.soft, label: s.score == null ? 'New client, no score yet' : `Score ${s.score}, ${b.label}`, inner: `<b style="font-size:${size > 60 ? 26 : 14}px;color:${b.color}">${s.score ?? '·'}</b>` });
};

// ── Clients ──
async function clients() {
  const data = await loadData();
  const stats = data.people.map((p) => computeClient(p, data));
  let filter = 'active', text = '', sort = 'attention';
  const draw = () => {
    let list = stats.filter((s) => (filter === 'all' || s.p.status === filter) && (!text || (s.p.full_name + ' ' + s.p.email).toLowerCase().includes(text)));
    list = sort === 'attention' ? list.sort((a, b) => (a.score ?? 101) - (b.score ?? 101)) : list.sort((a, b) => (a.p.full_name || '').localeCompare(b.p.full_name || ''));
    document.getElementById('list').innerHTML = list.length ? String(html`<div class="card">${list.map((s) => { const b = scoreBand(s.score); return html`
      <a class="row" href="#/coach/client/${s.p.id}">${avatar(s.p.full_name, s.p.id)}<div class="grow"><div class="t">${s.p.full_name || s.p.email}</div>
      <div class="s">${!s.p.onboarded_at ? 'Hasn’t filled in the form yet' : `${s.weekDone}/${s.weekPlanned} this week · active ${s.idle == null ? 'not yet' : s.idle === 0 ? 'today' : s.idle + 'd ago'}`}</div></div>
      <div style="display:flex;flex-direction:column;align-items:center;gap:2px">${scoreRing(s, 40)}<span style="font-size:12px;font-weight:500;color:${b.color}">${b.label}</span></div></a>`; })}</div>`)
      : String(emptyState('people', 'No clients here', 'Invite someone from Settings.'));
  };
  mount(html`<div class="page">
    <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px"><h1>Clients</h1>
      <a href="#/coach/settings" class="chip light" style="height:44px;padding:0 18px">${icon.plus({ size: 16 })}&nbsp;Invite</a></div>
    <input class="in" type="search" placeholder="Search clients" aria-label="Search clients" id="search">
    <div class="seg" role="radiogroup" aria-label="Show">${[['active', 'Active'], ['paused', 'Paused'], ['all', 'All · ' + stats.length]].map(([v, l]) => html`
      <label><input type="radio" name="f" value="${v}" data-change="filter" ${v === 'active' ? 'checked' : ''}><span>${l}</span></label>`)}</div>
    <div style="display:flex;justify-content:space-between;align-items:center;padding:0 4px">
      <span class="xs">Score = workouts done, sets logged, check-ins and activity over 2 weeks</span>
      <select class="chip" data-change="sort" aria-label="Sort clients" style="background:var(--fill);color:var(--ink)"><option value="attention">Needs attention</option><option value="name">Name</option></select>
    </div>
    <div id="list"></div>
  </div>${bar('clients')}`, { filter(el) { filter = el.value; draw(); }, sort(el) { sort = el.value; draw(); } });
  document.getElementById('search').addEventListener('input', (e) => { text = e.target.value.toLowerCase().trim(); draw(); });
  draw();
}

// ── One client ──
async function clientPage(id) {
  const all = await loadData();
  const p = all.people.find((x) => x.id === id) || await q(sb.from('profiles').select('*').eq('id', id).single());
  const data = { ...all, workouts: all.workouts.filter((w) => w.client_id === id), logs: all.logs.filter((l) => l.client_id === id), checkins: all.checkins.filter((c) => c.client_id === id), msgs: all.msgs.filter((m) => m.client_id === id) };
  const s = computeClient(p, data);
  const b = scoreBand(s.score);
  const ins = coachInsights([s]);
  const [blocks, saved] = await Promise.all([progressBlocks(p, data), q(sb.from('client_notes').select('notes').eq('client_id', id).limit(1))]);
  const ws = [...data.workouts].sort((a, b2) => b2.scheduled_on.localeCompare(a.scheduled_on)).slice(0, 20);
  const cis = data.checkins.slice(0, 10);
  const info = [['Goal', p.goal], ['Height', p.height_cm && p.height_cm + ' cm'], ['Start weight', p.start_weight_kg && p.start_weight_kg + ' kg'], ['Experience', p.experience], ['Trains', p.train_where], ['Food', p.diet_pref], ['Injuries', p.injuries], ['Can train', p.training_days], ['Phone', p.phone], ['Email', p.email], ['Joined', fmtDay(p.created_at)]].filter(([, v]) => v);
  const wa = waNumber(p.phone) ? 'https://wa.me/' + waNumber(p.phone) : null;
  mount(html`<div class="page notabs">
    ${back('#/coach/clients', 'Clients')}
    <div style="display:flex;align-items:center;gap:14px;padding:0 4px">${avatar(p.full_name, p.id, 64)}
      <div class="grow"><h1 class="sm">${p.full_name || p.email}</h1><div class="s">${p.goal || 'No goal yet'}</div></div></div>
    <div class="btns">
      <a class="btn ghost" href="#/coach/chat/${p.id}">${icon.chat({ size: 18 })} Message</a>
      <a class="btn primary" href="#/coach/client/${p.id}/new">${icon.plus({ size: 18 })} Workout</a>
    </div>

    <section class="card pad" style="display:flex;flex-direction:column;gap:14px" aria-label="Score">
      <div style="display:flex;align-items:center;gap:16px">${scoreRing(s, 84)}
        <div class="grow"><div class="t" style="font-weight:500;color:${b.color}">${b.label}</div>
        <div class="s">${s.score == null ? 'A score appears after their first planned week.' : 'Last 2 weeks. Tap the advice below to act.'}</div></div></div>
      ${s.parts.map((x) => html`<div style="display:grid;grid-template-columns:120px minmax(0,1fr) auto;gap:10px;align-items:center">
        <span class="xs" style="font-weight:500">${x.label}</span>
        <div class="band"><span style="width:${x.v == null ? 0 : Math.round(x.v * 100)}%;background:${x.v == null ? '#6C777C' : x.v >= 0.8 ? '#5DCE40' : x.v >= 0.5 ? '#F5C65B' : '#FF8A8A'}"></span></div>
        <span class="xs">${x.detail}</span></div>`)}
    </section>

    ${ins.length ? html`<div><h2 class="sh">Advice</h2>${insightRows(ins)}</div>` : ''}
    ${blocks}
    <div><h2 class="sh">Workouts</h2>${ws.length ? html`<div class="card">${ws.map((w) => html`
      <a class="row" href="#/coach/workout/${w.id}"><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div>${w.completed_at ? html`<span class="pill ok">Done</span>` : w.scheduled_on < todayISO() ? html`<span class="pill bad">Missed</span>` : html`<span class="pill acc">Planned</span>`}${chev()}</a>`)}</div>` : html`<div class="card pad s">No workouts yet.</div>`}</div>
    ${cis.length ? html`<div><h2 class="sh">Check-ins</h2><div class="card">${cis.map((c) => html`
      <a class="row" href="#/coach/checkin/${c.id}"><div class="grow"><div class="t">${fmtDay(c.created_at)}</div><div class="s">${c.weight_kg ? c.weight_kg + ' kg' : ''}${c.adherence ? ` · plan ${c.adherence}/5` : ''}</div></div>${c.reviewed_at ? html`<span class="pill ok">Reviewed</span>` : html`<span class="pill acc">To review</span>`}${chev()}</a>`)}</div></div>` : ''}
    <div><h2 class="sh">About</h2><div class="card">${info.map(([k, v]) => html`<div class="row" style="align-items:flex-start"><div class="s" style="width:104px;flex:none">${k}</div><div class="grow t" style="font-size:15px;line-height:20px;white-space:pre-wrap">${v}</div></div>`)}
      ${wa ? html`<a class="row" href="${wa}" target="_blank" rel="noopener"><div class="grow t" style="color:var(--green-text)">Open WhatsApp</div></a>` : p.phone ? html`<div class="row s">To open WhatsApp from here, ask for the number with its country code, like +31.</div>` : ''}</div></div>
    <form data-form="notes"><h2 class="sh">Your private notes</h2>
      <textarea class="in" name="coach_notes" style="min-height:110px" aria-label="Your private notes" placeholder="Only you see these">${saved[0]?.notes || ''}</textarea>
      <button class="btn ghost" type="submit" style="margin-top:10px">Save notes</button></form>
    <button class="btn danger" data-act="status">${p.status === 'active' ? 'Pause this client' : 'Make active again'}</button>
  </div>`, {
    async notes(f) { await q(sb.from('client_notes').upsert({ client_id: id, notes: formData(f).coach_notes, updated_at: new Date().toISOString() })); toast('Notes saved'); },
    async status() { await q(sb.from('profiles').update({ status: p.status === 'active' ? 'paused' : 'active' }).eq('id', id)); go('#/coach/client/' + id); },
  });
}

// ── Workout builder ──
// With a workout id it changes that workout. Exercises keep their ids, so sets already logged stay with them.
async function builder(clientId, editId) {
  const old = editId ? await q(sb.from('workouts').select('*, workout_items(*)').eq('id', editId).single()) : null;
  if (old?.completed_at) return go('#/coach/workout/' + editId);
  if (old) clientId = old.client_id;
  const logs = old ? await q(sb.from('set_logs').select('item_id, set_no').eq('workout_id', editId)) : [];
  const logged = (itemId) => Math.max(0, ...logs.filter((l) => l.item_id === itemId).map((l) => l.set_no));
  const [p, lib, recent] = await Promise.all([
    q(sb.from('profiles').select('full_name').eq('id', clientId).single()),
    loadLibrary(),
    old ? [] : q(sb.from('workouts').select('id, title, client_id, scheduled_on, profiles(full_name)').order('created_at', { ascending: false }).limit(30)),
  ]);
  const inLib = (name) => { const x = lib.find((e) => same(e.name, name)); return !x ? '' : x.video_url ? 'From your library, with video' : 'From your library, no video yet'; };
  const blank = () => ({ exercise: '', sets: 3, reps: '10', load: '', rest_s: 90, cue: '' });
  const from = (w, keepId) => w.workout_items.sort((x, y) => x.position - y.position).map(({ id, exercise, sets, reps, load, rest_s, cue }) => ({ ...(keepId ? { id } : {}), exercise, sets, reps, load: load || '', rest_s, cue: cue || '' }));
  let items = old ? from(old, true) : [blank()];
  const name1 = (p.full_name || '').split(' ')[0] || 'client';
  const itemRow = (it, i) => html`<div class="card pad" style="display:flex;flex-direction:column;gap:10px">
    <div style="display:flex;gap:10px;align-items:center"><span class="av" style="width:28px;height:28px;font-size:13px">${i + 1}</span>
      <input class="in grow" data-i="${i}" data-k="exercise" value="${it.exercise}" placeholder="Exercise, e.g. Goblet squat" aria-label="Exercise ${i + 1} name" list="lib" data-change="named" autocomplete="off" required>
      <button type="button" class="tick" data-act="remove" data-i="${i}" aria-label="Remove exercise ${i + 1}" style="color:var(--muted)">${icon.trash({ size: 20 })}</button></div>
    <div class="xs inlib" id="lib-${i}">${inLib(it.exercise)}</div>
    <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">
      <label class="field"><span>Sets</span><input class="in" data-i="${i}" data-k="sets" inputmode="numeric" value="${it.sets}"></label>
      <label class="field"><span>Reps</span><input class="in" data-i="${i}" data-k="reps" value="${it.reps}"></label>
      <label class="field"><span>Load</span><input class="in" data-i="${i}" data-k="load" value="${it.load}" placeholder="20 kg"></label>
      <label class="field"><span>Rest s</span><input class="in" data-i="${i}" data-k="rest_s" inputmode="numeric" value="${it.rest_s ?? ''}"></label>
    </div>
    <input class="in" data-i="${i}" data-k="cue" value="${it.cue || ''}" placeholder="Coaching cue (optional)" aria-label="Exercise ${i + 1} cue">
  </div>`;
  const drawItems = () => { document.getElementById('items').innerHTML = items.map((it, i) => String(itemRow(it, i))).join(''); };
  const read = () => document.querySelectorAll('#items [data-k]').forEach((el) => { items[+el.dataset.i][el.dataset.k] = el.value; });

  mount(html`<div class="page notabs">
    ${old ? back('#/coach/workout/' + editId, old.title) : back('#/coach/client/' + clientId, p.full_name || 'Client')}
    <h1 class="sm">${old ? 'Edit' : 'New'} workout for ${name1}</h1>
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px">
      ${recent.length ? html`<label class="field"><span>Start from an earlier workout (optional)</span><select class="in" data-change="copy"><option value="">Blank workout</option>
        ${recent.map((w) => html`<option value="${w.id}">${w.title} · ${w.profiles?.full_name || ''} · ${fmtDay(w.scheduled_on)}</option>`)}</select></label>` : ''}
      <div class="card pad" style="display:flex;flex-direction:column;gap:12px">
        <label class="field"><span>Name</span><input class="in" name="title" id="title" value="${old?.title || ''}" placeholder="e.g. Full body A" required></label>
        <label class="field"><span>Date</span><input class="in" name="scheduled_on" type="date" value="${old?.scheduled_on || addDays(todayISO(), 1)}" required></label>
        <label class="field"><span>Note to client (optional)</span><textarea class="in" name="note" id="note" placeholder="Focus for today, how it should feel">${old?.note || ''}</textarea></label>
      </div>
      <div id="items" style="display:flex;flex-direction:column;gap:12px"></div>
      <datalist id="lib">${lib.map((x) => html`<option value="${x.name}"></option>`)}</datalist>
      <button type="button" class="btn ghost" data-act="pick">${icon.dumbbell({ size: 20 })} Choose from library</button>
      <button type="button" class="btn ghost" data-act="add" style="border:1px dashed var(--edge-strong)">${icon.plus({ size: 18 })} Add exercise</button>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">${old ? `Save and tell ${name1}` : 'Save and send to client'}</button>
    </form></div>`, {
    add() { read(); items.push(blank()); drawItems(); document.getElementById('items').lastElementChild.classList.add('add-in'); document.querySelector(`[data-i="${items.length - 1}"][data-k=exercise]`).focus(); },
    named(el) { document.getElementById('lib-' + el.dataset.i).textContent = inLib(el.value); },
    pick() {
      pickExercises(lib, (names) => {
        read(); items = items.filter((it) => it.id || it.exercise.trim());
        items.push(...names.map((exercise) => ({ ...blank(), exercise }))); drawItems();
        document.querySelector(`[data-i="${items.length - names.length}"][data-k=sets]`).scrollIntoView({ block: 'center' });
      });
    },
    remove(el) {
      read();
      const it = items[+el.dataset.i];
      if (it.id && logged(it.id) && !confirm(`${name1} already logged sets for ${it.exercise}. If you remove it and save, those sets are deleted too.`)) return;
      items.splice(+el.dataset.i, 1); if (!items.length) items.push(blank()); drawItems();
    },
    async copy(el) {
      if (!el.value) return;
      const w = await q(sb.from('workouts').select('title, note, workout_items(*)').eq('id', el.value).single());
      items = from(w);
      document.getElementById('title').value = w.title; document.getElementById('note').value = w.note || '';
      drawItems();
    },
    async save(f) {
      read();
      const d = formData(f), err = f.querySelector('#err');
      const clean = items.filter((it) => it.exercise.trim());
      if (!clean.length) { err.textContent = 'Add at least one exercise.'; return; }
      const rows = clean.map((it, i) => ({
        position: i, exercise: it.exercise.trim(), sets: Math.max(1, Math.min(20, parseInt(it.sets, 10) || 3)),
        reps: String(it.reps || '10').trim(), load: String(it.load || '').trim() || null, rest_s: num(it.rest_s), cue: String(it.cue || '').trim() || null,
      }));
      const short = clean.findIndex((it, i) => it.id && logged(it.id) > rows[i].sets);
      if (short >= 0) { const n = logged(clean[short].id); err.textContent = `${name1} already logged set ${n} of ${rows[short].exercise}. Keep at least ${n} set${n > 1 ? 's' : ''}.`; return; }
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        if (old) {
          // New exercises get their id here, so saving again after a lost connection can't add them twice.
          clean.forEach((it) => { it.id ||= crypto.randomUUID(); });
          await q(sb.from('workout_items').upsert(rows.map((r, i) => ({ id: clean[i].id, workout_id: editId, ...r }))));
          const dropped = old.workout_items.map((x) => x.id).filter((x) => !clean.some((it) => it.id === x));
          if (dropped.length) await q(sb.from('workout_items').delete().in('id', dropped));
          await q(sb.from('workouts').update({ title: d.title.trim(), scheduled_on: d.scheduled_on, note: d.note.trim() || null }).eq('id', editId));
          await sb.from('messages').insert({ client_id: clientId, sender_id: meId(), body: `I changed your workout for ${fmtDay(d.scheduled_on).toLowerCase()}: ${d.title.trim()}` });
          toast('Workout updated'); return go('#/coach/workout/' + editId);
        }
        const w = await q(sb.from('workouts').insert({ client_id: clientId, title: d.title.trim(), scheduled_on: d.scheduled_on, note: d.note.trim() || null }).select().single());
        await q(sb.from('workout_items').insert(rows.map((r) => ({ workout_id: w.id, ...r }))));
        await sb.from('messages').insert({ client_id: clientId, sender_id: meId(), body: `New workout for ${fmtDay(d.scheduled_on).toLowerCase()}: ${d.title.trim()}` });
        toast('Workout sent'); go('#/coach/client/' + clientId);
      } catch (e) { err.textContent = e.message; btn.disabled = false; }
    },
  });
  drawItems();
}

// ── One workout (what the client logged) ──
async function workoutPage(id) {
  const w = await q(sb.from('workouts').select('*, workout_items(*), profiles(full_name)').eq('id', id).single());
  const logs = await q(sb.from('set_logs').select('*').eq('workout_id', id).order('set_no'));
  mount(html`<div class="page notabs">
    ${back('#/coach/client/' + w.client_id, w.profiles?.full_name || 'Client')}
    <div style="padding:0 4px"><div class="kicker">${fmtDay(w.scheduled_on)} · ${w.completed_at ? 'Finished ' + fmtDay(w.completed_at) + ' ' + fmtTime(w.completed_at) : 'Not finished'}</div><h1 class="sm">${w.title}</h1></div>
    ${w.note ? html`<div class="note">${w.note}</div>` : ''}
    ${w.workout_items.sort((a, b) => a.position - b.position).map((it) => { const ls = logs.filter((l) => l.item_id === it.id); return html`
      <div class="card pad"><div class="t" style="font-weight:500">${it.exercise}</div><div class="s">Planned ${it.sets} × ${it.reps}${it.load ? ' · ' + it.load : ''}</div>
      <div class="xs" style="margin-top:6px">${ls.length ? 'Logged: ' + ls.map((l) => `${l.kg ?? '–'} kg × ${l.reps ?? '–'}`).join(', ') : 'Nothing logged'}</div></div>`; })}
    ${w.completed_at ? '' : html`<a class="btn primary" href="#/coach/workout/${id}/edit">Edit workout</a>`}
    <button class="btn danger" data-act="del">Delete workout</button>
  </div>`, {
    async del() { if (!confirm('Delete this workout and its logged sets?')) return; await q(sb.from('workouts').delete().eq('id', id)); toast('Deleted'); go('#/coach/client/' + w.client_id); },
  });
}

// ── Check-in review ──
async function checkinPage(id) {
  const c = await q(sb.from('checkins').select('*, profiles(full_name)').eq('id', id).single());
  const prev = (await q(sb.from('checkins').select('weight_kg, waist_cm').eq('client_id', c.client_id).lt('created_at', c.created_at).order('created_at', { ascending: false }).limit(1)))[0];
  const urls = await Promise.all(['photo_front', 'photo_side', 'photo_back'].map((k) => photoUrl(c[k])));
  const delta = (a, b) => (a != null && b != null ? ` (${a - b > 0 ? '+' : ''}${(a - b).toFixed(1)})` : '');
  const rows = [['Weight', c.weight_kg, 'kg', prev?.weight_kg], ['Waist', c.waist_cm, 'cm', prev?.waist_cm], ['Hips', c.hips_cm, 'cm'], ['Chest', c.chest_cm, 'cm'],
    ['Energy', c.energy, '/ 5'], ['Sleep', c.sleep, '/ 5'], ['Hunger', c.hunger, '/ 5'], ['Stuck to plan', c.adherence, '/ 5']].filter(([, v]) => v != null);
  mount(html`<div class="page notabs">
    ${back('#/coach/client/' + c.client_id, c.profiles?.full_name || 'Client')}
    <div style="padding:0 4px"><div class="kicker">Check-in · ${fmtDay(c.created_at)}${c.edited_at ? ` · changed by ${(c.profiles?.full_name || 'client').split(' ')[0]} ${fmtDay(c.edited_at)} ${fmtTime(c.edited_at)}` : ''}</div><h1 class="sm">${c.profiles?.full_name}</h1></div>
    <div class="card">${rows.map(([k, v, u, p]) => html`<div class="row"><div class="grow t">${k}</div><span class="t" style="font-weight:500">${v} ${u}</span>${p != null ? html`<span class="xs">${delta(Number(v), Number(p))}</span>` : ''}</div>`)}</div>
    ${urls.some(Boolean) ? html`<div class="photos">${urls.map((u, i) => html`<div class="photo">${u ? html`<a href="${u}" target="_blank" rel="noopener" style="display:contents"><img src="${u}" alt="${['Front', 'Side', 'Back'][i]} photo"></a>` : html`<span>No ${['front', 'side', 'back'][i]}</span>`}</div>`)}</div>` : ''}
    ${c.notes ? html`<div class="card pad"><div class="xs" style="font-weight:500">From ${c.profiles?.full_name?.split(' ')[0]}</div><p class="t" style="margin:4px 0 0;white-space:pre-wrap">${c.notes}</p></div>` : ''}
    <form data-form="reply" style="display:flex;flex-direction:column;gap:10px">
      <label class="field"><span>Your feedback</span><textarea class="in" name="reply" style="min-height:120px" placeholder="What went well, what to change this week" required>${c.coach_reply || ''}</textarea></label>
      <button class="btn primary" type="submit">${c.reviewed_at ? 'Update feedback' : 'Send feedback'}</button>
    </form>
  </div>`, {
    async reply(f) {
      const text = formData(f).reply.trim();
      await q(sb.from('checkins').update({ coach_reply: text, reviewed_at: new Date().toISOString() }).eq('id', id));
      if (!c.reviewed_at) await sb.from('messages').insert({ client_id: c.client_id, sender_id: meId(), body: 'I reviewed your check-in: ' + text });
      toast('Feedback sent'); go('#/coach');
    },
  });
}

// ── Messages inbox ──
async function inbox() {
  const [people, msgs] = await Promise.all([clientList(), q(sb.from('messages').select('client_id, sender_id, body, created_at, read_at').order('created_at', { ascending: false }).limit(1000))]);
  const latest = {}, unread = {};
  for (const m of msgs) {
    if (!latest[m.client_id]) latest[m.client_id] = m;
    if (m.sender_id !== meId() && !m.read_at) unread[m.client_id] = (unread[m.client_id] || 0) + 1;
  }
  const sorted = [...people].sort((a, b) => (latest[b.id]?.created_at || '').localeCompare(latest[a.id]?.created_at || ''));
  mount(html`<div class="page"><h1 style="padding:0 4px">Messages</h1>
    ${sorted.length ? html`<div class="card">${sorted.map((p) => { const m = latest[p.id]; return html`
      <a class="row" href="#/coach/chat/${p.id}">${avatar(p.full_name, p.id)}<div class="grow"><div style="display:flex;justify-content:space-between;gap:8px"><span class="t" style="${unread[p.id] ? 'font-weight:500' : ''}">${p.full_name || p.email}</span>${m ? html`<span class="xs">${fmtDay(m.created_at)}</span>` : ''}</div>
      <div class="s" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${m ? (m.sender_id === meId() ? 'You: ' : '') + m.body : 'No messages yet'}</div></div>${unread[p.id] ? html`<span class="pill acc">${unread[p.id]}</span>` : ''}</a>`; })}</div>` : emptyState('chat', 'No messages yet', 'Chats with your clients will show here.')}
  </div>${bar('messages')}`);
}

// ── Settings ──
async function settings() {
  const s = (await q(sb.from('settings').select('*').limit(1)))[0];
  const link = () => `${location.origin}${location.pathname}#/signup?code=${encodeURIComponent(s.join_code)}`;
  mount(html`<div class="page"><h1 style="padding:0 4px">Settings</h1>
    <div class="card"><a class="row" href="#/coach/library"><span class="ic-wrap">${icon.dumbbell()}</span><div class="grow"><div class="t">Exercise library</div><div class="s">Your exercises and how-to videos</div></div>${chev()}</a></div>
    <div><h2 class="sh">Invite clients</h2><div class="card pad" style="display:flex;flex-direction:column;gap:12px">
      <p class="s" style="margin:0">Send this link to a new client. It fills in your join code for them.</p>
      <div class="in" id="link" style="display:flex;align-items:center;font-size:15px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;background:var(--fill)">${link()}</div>
      <div class="btns"><button class="btn ghost" data-act="copy" style="">Copy link</button>
      <a class="btn primary" id="wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Join my coaching app: ' + link())}">WhatsApp</a></div>
    </div></div>
    <form data-form="code"><h2 class="sh">Join code</h2><div class="card pad" style="display:flex;flex-direction:column;gap:10px">
      <input class="in" name="join_code" value="${s.join_code}" required minlength="4" style="text-transform:uppercase" aria-label="Join code">
      <p class="xs" style="margin:0">Change it to stop old links from working. People who already joined stay.</p>
      <button class="btn ghost" type="submit" style="">Save code</button></div></form>
    <form data-form="name"><h2 class="sh">Your name in the app</h2><div class="card pad" style="display:flex;flex-direction:column;gap:10px">
      <input class="in" name="full_name" value="${state.profile.full_name}" required aria-label="Your name">
      <button class="btn ghost" type="submit" style="">Save name</button></div></form>
    ${pictureCard()}
    <div class="card"><a class="row" href="#/password"><div class="grow"><div class="t">Change password</div><div class="s">${state.profile.email}</div></div></a></div>
    <a class="link" href="#/privacy" style="align-self:center">Privacy notice for clients</a>
    <button class="btn danger" data-act="signout">Sign out</button>
  </div>${bar('settings')}`, {
    async copy() { await navigator.clipboard.writeText(link()); toast('Link copied'); },
    async code(f) {
      s.join_code = formData(f).join_code.trim().toUpperCase();
      await q(sb.from('settings').update({ join_code: s.join_code }).eq('id', 1));
      document.getElementById('link').textContent = link();
      document.getElementById('wa').href = 'https://wa.me/?text=' + encodeURIComponent('Join my coaching app: ' + link());
      toast('Join code saved');
    },
    ...pictureHandlers,
    async name(f) { state.profile = await q(sb.from('profiles').update({ full_name: formData(f).full_name.trim() }).eq('id', meId()).select().single()); toast('Saved'); },
    signout,
  });
}
