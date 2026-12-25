import { html, raw, openPage, loading, toast, formData, num, icon, back, tabBar, avatar, fmtDay, dateOf, fmtTime, ago, daysAgo, todayISO, addDays, dayOf, waNumber, longDate, ring, insightRows, emptyState, icon3d, mark, thisVisit, clientTasks } from './ui.js';
import { loadData, computeClient, coachInsights, byClient, bandOf, weekStart, toReview, changedAfter } from './insights.js';
import { sb, state, go, q, photoUrl, photoUrls, seePeople } from './state.js';
import { chatView } from './chat.js';
import { progressBlocks } from './client.js';
import { signout } from './main.js';
import { pushAsk, fillAsk, askHandlers, pushCard, pushHandlers, fillPush } from './push.js';
import { pictureCard, pictureHandlers } from './account.js';
import { libraryRoute, loadLibrary, same } from './library.js';
import { foodCard, clientFood, editPlan } from './nutrition.js';
import { itemsEditor, copyItems } from './items.js';
import { marks, logText } from './track.js';
import { scoreText } from './words.js';
import { habitCard, habitsPage } from './habits.js';
import { aiOn, draftInto, spark, workoutDraft, workoutDraftHandler, summaryCard, summaryHandler } from './ai.js';
import { planPage, repeatPage } from './plan.js';
import { programsRoute, startPage, programCard, clientPrograms, stopProgram, injuryNote } from './programs.js';
import { isNone } from './food.js';

let badge = 0;
const tabs = () => [
  { id: 'today', href: '#/coach', label: 'Today', icon: icon.today },
  { id: 'clients', href: '#/coach/clients', label: 'Clients', icon: icon.people },
  { id: 'plan', href: '#/coach/plan', label: 'Plan', icon: icon.dumbbell },
  { id: 'messages', href: '#/coach/messages', label: 'Messages', icon: icon.chat, badge },
  { id: 'settings', href: '#/coach/settings', label: 'Settings', icon: icon.gear },
];
const bar = (id) => tabBar(tabs(), id);
const chev = () => html`<span class="chev">${icon.chev()}</span>`;
const meId = () => state.profile.id;
const inText = (at) => fmtDay(at).replace(/^(Today|Yesterday|Tomorrow)$/, (x) => x.toLowerCase());

async function refreshBadge() {
  badge = (await sb.from('messages').select('id', { count: 'exact', head: true }).neq('sender_id', meId()).is('read_at', null)).count || 0;
}

export async function route(parts) {
  loading();
  const check = thisVisit();
  await refreshBadge(); check();
  const [a, b, c, d] = parts;
  if (!a) return today();
  if (a === 'clients') return clients();
  if (a === 'client' && c === 'new') return builder(b);
  if (a === 'plan') return planPage(bar);
  if (a === 'client' && c === 'repeat') return repeatPage(b, d);
  if (a === 'client' && c === 'program') return startPage(b, d);
  if (a === 'client' && c === 'food') return d === 'edit' ? editPlan(b) : clientFood(b);
  if (a === 'client' && c === 'habits') return habitsPage(b);
  if (a === 'client') return clientPage(b);
  if (a === 'workout') return c === 'edit' ? builder(null, b) : workoutPage(b);
  if (a === 'checkin') return checkinPage(b);
  if (a === 'checkins') return waitingCheckins();
  if (a === 'messages') return inbox();
  if (a === 'chat') {
    const p = await q(sb.from('profiles').select('*').eq('id', b).single()); check();
    seePeople([p]);
    return chatView({ clientId: b, title: p.full_name || 'Client', subtitle: p.goal || '', backHref: '#/coach/messages', ai: aiOn(p) });
  }
  if (a === 'programs') return programsRoute(parts.slice(1));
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
  const { mount } = openPage();
  const t = todayISO();
  const data = await loadData();
  const stats = data.people.map((p) => computeClient(p, data));
  const active = stats.filter((s) => s.p.status === 'active');
  const scored = active.filter((s) => s.score != null);
  const avg = scored.length ? Math.round(scored.reduce((a, s) => a + s.score, 0) / scored.length) : null;
  const count = (l) => active.filter((s) => bandOf(s).label === l).length;
  const band = { on: count('On track'), watch: count('Watch'), risk: count('At risk') }, banded = band.on + band.watch + band.risk;
  const on = new Set(active.map((s) => s.p.id)); // paused clients don't count here
  const ws0 = weekStart(t);
  const doneThis = data.workouts.filter((w) => w.completed_at && dayOf(w.completed_at) >= ws0).length;
  const doneLast = data.workouts.filter((w) => w.completed_at && dayOf(w.completed_at) >= addDays(ws0, -7) && w.completed_at <= new Date(Date.now() - 7 * 864e5).toISOString()).length; // up to this same moment last week, so a Monday morning isn't compared with a whole Monday
  const plannedThis = data.workouts.filter((w) => on.has(w.client_id) && w.scheduled_on >= ws0 && w.scheduled_on <= addDays(ws0, 6)).length;
  const delta = doneThis - doneLast;
  const todays = data.workouts.filter((w) => w.scheduled_on === t && (w.completed_at || on.has(w.client_id)));
  const ins = byClient(coachInsights(stats));
  const name = Object.fromEntries(data.people.map((p) => [p.id, p]));
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  let showAll = false, plates = [];
  // Everyone at a glance: who needs her comes first, and the ring says how they are doing.
  const tone = { 'At risk': 'risk', Watch: 'watch', 'On track': 'on' }, order = ['risk', 'watch', 'on', ''];
  const faces = active.map((s) => ({ p: s.p, label: bandOf(s).label, tone: tone[bandOf(s).label] || '' })).sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone));

  const draw = (keep = false) => mount(html`<div class="page">
    <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px">
      <div><div class="kicker">${longDate()}</div><h1 class="hi">${hello}, ${(state.profile.full_name || 'Ania').split(' ')[0]}</h1></div>
      <a href="#/coach/settings" aria-label="Settings" style="margin-bottom:2px">${avatar(state.profile.full_name || 'Ania', meId(), 44)}</a>
    </div>

    <section class="hero hero-coach" aria-label="Your coaching this week">
      <div class="lab">Average client score</div>
      <div class="score" style="margin-top:4px"><span class="num">${avg ?? '–'}</span>
        <div class="grow"><div class="big" style="font-size:22px">${doneThis} workout${doneThis === 1 ? '' : 's'} done this week</div>
          <div class="dim" style="margin-top:6px">${plannedThis ? `${plannedThis} planned · ` : ''}${delta === 0 ? 'same as this time last week' : `${Math.abs(delta)} ${delta > 0 ? 'more' : 'fewer'} than this time last week`}</div></div></div>
      ${banded ? html`<div style="margin-top:12px;display:flex;flex-direction:column;gap:8px">
        <div class="band" style="background:rgba(255,255,255,.12)" role="img" aria-label="${band.on} on track, ${band.watch} to watch, ${band.risk} at risk">
          <span style="width:${(band.on / banded) * 100}%;background:#5DCE40"></span><span style="width:${(band.watch / banded) * 100}%;background:#F5C65B"></span><span style="width:${(band.risk / banded) * 100}%;background:#FF8A8A"></span></div>
        <div class="legend" style="color:#fff"><span><i style="background:#5DCE40"></i>${band.on} on track</span><span><i style="background:#F5C65B"></i>${band.watch} watch</span><span><i style="background:#FF8A8A"></i>${band.risk} at risk</span></div>
      </div>` : ''}
      ${faces.length ? html`<div class="faces">${faces.slice(0, 20).map((f) => html`<a href="#/coach/client/${f.p.id}" aria-label="${f.p.full_name || 'Client'}, ${f.label}"><span class="face ${f.tone}">${avatar(f.p.full_name, f.p.id, 44)}</span><span>${(f.p.full_name || 'Client').split(' ')[0]}</span></a>`)}</div>` : ''}
    </section>

    <div class="kpis">
      <a class="kpi" href="#/coach/clients"><b>${active.length}</b><span class="xs">Active clients</span></a>
      <a class="kpi" href="#/coach/checkins"><b>${active.reduce((a, s) => a + s.pendingCheckins.length, 0)}</b><span class="xs">Check-ins to review</span></a>
      <a class="kpi" href="#/coach/messages"><b>${badge}</b><span class="xs">Unread messages</span></a>
    </div>

    <div><h2 class="sh" style="display:flex;align-items:center;gap:6px">Do these next${ins.length ? ' · ' + ins.length : ''}</h2>
      ${ins.length ? html`${clientTasks(showAll ? ins : ins.slice(0, 6))}
        ${ins.length > 6 ? html`<button class="link" data-act="more" style="display:block;margin:6px auto 0">${showAll ? 'Show fewer' : `Show all ${ins.length}`}</button>` : ''}`
      : emptyState('check', 'All caught up', 'Nothing needs you right now. Nice.')}
    </div>

    ${plates.length ? html`<div><h2 class="sh">On their plates</h2><div class="plates">${plates.map((l) => html`<a class="plateshot" href="#/coach/client/${l.client_id}/food"><img src="${l.url}" alt="${l.name}"><span><b>${(name[l.client_id]?.full_name || 'Client').split(' ')[0]}</b>${fmtDay(l.day)}</span></a>`)}</div></div>` : ''}

    ${pushAsk()}

    <div><h2 class="sh">Training today · ${todays.length}</h2>
      ${todays.length ? html`<div class="card">${todays.map((w) => html`
        <a class="row" href="#/coach/workout/${w.id}">${avatar(name[w.client_id]?.full_name, w.client_id, 36)}<div class="grow"><div class="t">${name[w.client_id]?.full_name || 'Client'}</div><div class="s">${w.title}</div></div>${w.completed_at ? html`<span class="pill ok">Done</span>` : html`<span class="pill acc">Planned</span>`}</a>`)}</div>`
      : html`<div class="card pad s">Nothing scheduled for today.</div>`}</div>

    ${data.people.length ? '' : html`<div class="hero hero-ember" style="display:flex;flex-direction:column;align-items:flex-start">${mark('people', 56)}<div class="big" style="font-size:22px">Invite your first client</div><div class="dim" style="margin:4px 0 12px">Share your link on WhatsApp. They join in a minute.</div><a class="btn" href="#/coach/settings" style="background:#fff;color:var(--on-light)">Get invite link</a></div>`}
  </div>${bar('today')}`, { ...askHandlers, more() { showAll = !showAll; draw(true); document.querySelector('[data-act=more]')?.focus({ preventScroll: true }); } }, { keep });
    fillAsk();
  draw();
  // Food photos from today and yesterday. They come in after the page, so it never waits for them.
  const here = thisVisit();
  (async () => {
    const rows = (await q(sb.from('meal_logs').select('client_id, name, day, photo_path, created_at').not('photo_path', 'is', null).gte('day', addDays(t, -1)).order('created_at', { ascending: false }).limit(12))).filter((l) => on.has(l.client_id));
    if (!rows.length) return;
    const urls = await photoUrls(rows.map((l) => l.photo_path), 'meals');
    here();
    plates = rows.filter((l) => urls[l.photo_path]).map((l) => ({ ...l, url: urls[l.photo_path] }));
    if (plates.length) draw(true);
  })().catch(() => {});
}

const scoreRing = (s, size = 44) => {
  const b = bandOf(s);
  return ring(s.score == null ? 0 : s.score / 100, { size, stroke: size > 60 ? 9 : 5, color: b.color, track: b.soft, label: s.score == null ? 'New client, no score yet' : `Score ${s.score}, ${b.label}`, inner: `<b style="font-size:${size > 60 ? 26 : 14}px;color:${b.color}">${s.score ?? '·'}</b>` });
};

// ── Clients ──
async function clients() {
  const { mount } = openPage();
  const data = await loadData();
  const stats = data.people.map((p) => computeClient(p, data));
  let filter = 'active', text = '', sort = 'attention';
  const place = (s) => ['At risk', 'Watch', 'On track', 'New'].indexOf(bandOf(s).label);
  const draw = () => {
    let list = stats.filter((s) => (filter === 'all' || s.p.status === filter) && (!text || (s.p.full_name + ' ' + s.p.email).toLowerCase().includes(text)));
    list = sort === 'attention' ? list.sort((a, b) => place(a) - place(b) || b.concerns.length - a.concerns.length || (a.score ?? 101) - (b.score ?? 101)) : list.sort((a, b) => (a.p.full_name || '').localeCompare(b.p.full_name || ''));
    document.getElementById('list').innerHTML = list.length ? String(html`<div class="card">${list.map((s) => { const b = bandOf(s); return html`
      <a class="row" href="#/coach/client/${s.p.id}">${avatar(s.p.full_name, s.p.id)}<div class="grow"><div class="t">${s.p.full_name || s.p.email}</div>
      <div class="s">${!s.p.onboarded_at ? 'Hasn’t filled in the form yet' : s.concerns.length ? s.concerns[0].text : `${s.weekDone}/${s.weekPlanned} this week · active ${s.idle == null ? 'not yet' : s.idle === 0 ? 'today' : s.idle + 'd ago'}`}</div></div>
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

// A closed section that opens on tap.
const fold = (title, body, sub = '') => html`<details class="fold"><summary class="row"><div class="grow"><div class="t">${title}</div>${sub ? html`<div class="s">${sub}</div>` : ''}</div>${chev()}</summary>${body}</details>`;
const workoutRow = (w) => html`<a class="row" href="#/coach/workout/${w.id}"><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div>${w.completed_at ? html`<span class="pill ok">Done</span>` : w.scheduled_on < todayISO() ? html`<span class="pill bad">Missed</span>` : html`<span class="pill acc">Planned</span>`}${chev()}</a>`;
const checkinRow = (c) => html`<a class="row" href="#/coach/checkin/${c.id}"><div class="grow"><div class="t">${fmtDay(c.created_at)}</div><div class="s">${[c.weight_kg && c.weight_kg + ' kg', c.adherence && `plan ${c.adherence}/5`].filter(Boolean).join(' · ')}</div></div>${!toReview(c) ? html`<span class="pill ok">Reviewed</span>` : html`<span class="pill acc">${changedAfter(c) ? 'Changed' : 'To review'}</span>`}${chev()}</a>`;

// ── One client ──
async function clientPage(id) {
  const { mount, go } = openPage();
  const all = await loadData();
  const p = all.people.find((x) => x.id === id) || await q(sb.from('profiles').select('*').eq('id', id).single());
  const data = { ...all, workouts: all.workouts.filter((w) => w.client_id === id), logs: all.logs.filter((l) => l.client_id === id), checkins: all.checkins.filter((c) => c.client_id === id), msgs: all.msgs.filter((m) => m.client_id === id),
    habits: all.habits.filter((h) => h.client_id === id), ticks: all.ticks.filter((l) => l.client_id === id) };
  const s = computeClient(p, data);
  const b = bandOf(s);
  const ins = coachInsights([s]);
  const [blocks, programs, saved, food] = await Promise.all([progressBlocks(p, data), clientPrograms(id), q(sb.from('client_notes').select('notes').eq('client_id', id).limit(1)), foodCard(p)]);
  // What's next and what just happened first; the rest folds away.
  const t = todayISO(), byDay = [...data.workouts].sort((a, b2) => a.scheduled_on.localeCompare(b2.scheduled_on));
  const next = byDay.filter((w) => !w.completed_at && w.scheduled_on >= t), past = byDay.filter((w) => w.completed_at || w.scheduled_on < t).reverse();
  const ws = [...next.slice(0, 2), ...past.slice(0, 3)], more = [...next.slice(2), ...past.slice(3)].slice(0, 40);
  const cis = data.checkins.slice(0, 10);
  const info = [['Goal', p.goal], ['Height', p.height_cm && p.height_cm + ' cm'], ['Start weight', p.start_weight_kg && p.start_weight_kg + ' kg'], ['Experience', p.experience], ['Trains', p.train_where], ['Food', p.diet_pref], ['Injuries', p.injuries], ['Can train', p.training_days], ['Phone', p.phone], ['Email', p.email], ['Joined', fmtDay(p.created_at)]].filter(([, v]) => v);
  const first = (p.full_name || 'this client').split(' ')[0];
  const wa = waNumber(p.phone) ? 'https://wa.me/' + waNumber(p.phone) : null;
  mount(html`<div class="page notabs">
    ${back('#/coach/clients', 'Clients')}
    <div style="display:flex;align-items:center;gap:14px;padding:0 4px">${avatar(p.full_name, p.id, 64)}
      <div class="grow"><h1 class="sm">${p.full_name || p.email}</h1><div class="s">${p.goal || 'No goal yet'}</div></div></div>
    <div class="btns">
      <a class="btn ghost" href="#/coach/chat/${p.id}">${icon.chat({ size: 18 })} Message</a>
      <a class="btn primary" href="#/coach/client/${p.id}/new">${icon.plus({ size: 18 })} Workout</a>
    </div>
    ${p.health_changed_at ? html`<div class="card pad careful"><div class="xs">Injuries, changed ${inText(p.health_changed_at)}</div><p class="t">${isNone(p.injuries) ? 'None now' : p.injuries}</p><button class="btn ghost" type="button" data-act="seen" style="margin-top:12px">I’ve seen this</button></div>` : injuryNote(p)}

    <section class="card" aria-label="Score">
      <div class="pad" style="display:flex;align-items:center;gap:16px">${scoreRing(s, 84)}
        <div class="grow"><div class="t" style="font-weight:500;color:${b.color}">${b.label}</div>
        <div class="s">${scoreText(s)}</div></div></div>
      ${fold('How the score is made', html`<div class="pad" style="display:flex;flex-direction:column;gap:14px;padding-top:4px">${s.parts.map((x) => html`<div style="display:grid;grid-template-columns:120px minmax(0,1fr) auto;gap:10px;align-items:center">
        <span class="xs" style="font-weight:500">${x.label}</span>
        <div class="band"><span style="width:${x.v == null ? 0 : Math.round(x.v * 100)}%;background:${x.v == null ? '#6C777C' : x.v >= 0.8 ? '#5DCE40' : x.v >= 0.5 ? '#F5C65B' : '#FF8A8A'}"></span></div>
        <span class="xs">${x.detail}</span></div>`)}</div>`)}
    </section>

    ${ins.length ? html`<div><h2 class="sh">Do next</h2>${insightRows(ins)}</div>` : ''}
    ${programCard(id, programs)}
    ${food}
    ${habitCard(id, first, data.habits, data.ticks)}
    <div><h2 class="sh">Workouts</h2>${ws.length ? html`<div class="card">${ws.map(workoutRow)}${more.length ? fold(`${more.length} more`, more.map(workoutRow)) : ''}</div>` : html`<div class="card pad s">No workouts yet.</div>`}</div>
    ${cis.length ? html`<div><h2 class="sh">Check-ins</h2><div class="card">${cis.slice(0, 2).map(checkinRow)}${cis.length > 2 ? fold(`${cis.length - 2} more`, cis.slice(2).map(checkinRow)) : ''}</div></div>` : ''}
    <div class="card">${fold('Progress', html`<div class="folded">${blocks}</div>`, 'Weight, strength, photos and weekly training')}
      ${fold(`About ${first}`, html`${info.map(([k, v]) => html`<div class="row" style="align-items:flex-start"><div class="s" style="width:104px;flex:none">${k}</div><div class="grow t" style="font-size:15px;line-height:20px;white-space:pre-wrap;overflow-wrap:anywhere">${v}</div></div>`)}
      ${wa ? html`<a class="row" href="${wa}" target="_blank" rel="noopener"><div class="grow t" style="color:var(--green-text)">Open WhatsApp</div></a>` : p.phone ? html`<div class="row s">To open WhatsApp from here, ask for the number with its country code, like +31.</div>` : ''}`, 'Goal, experience, training days and contact')}</div>
    ${summaryCard(p)}
    <form data-form="notes"><h2 class="sh">Your private notes</h2>
      <textarea class="in" name="coach_notes" style="min-height:110px" aria-label="Your private notes" placeholder="Only you see these">${saved[0]?.notes || ''}</textarea>
      <button class="btn ghost" type="submit" style="margin-top:10px">Save notes</button></form>
    <button class="btn danger" data-act="status">${p.status === 'active' ? 'Pause this client' : 'Make active again'}</button>
  </div>`, {
    ...summaryHandler(p),
    async notes(f) { await q(sb.from('client_notes').upsert({ client_id: id, notes: formData(f).coach_notes, updated_at: new Date().toISOString() })); toast('Notes saved'); },
    async seen() {
      // Only this version: if it changed again meanwhile, the page shows the new words.
      await q(sb.from('profiles').update({ health_changed_at: null }).eq('id', id).eq('health_changed_at', p.health_changed_at)); go('#/coach/client/' + id);
    },
    async stopprogram(el) { if (await stopProgram(programs.find((x) => x.id === el.dataset.id), first)) go('#/coach/client/' + id); },
    async status() { await q(sb.from('profiles').update({ status: p.status === 'active' ? 'paused' : 'active' }).eq('id', id)); go('#/coach/client/' + id); },
  });
}

// ── Workout builder ──
// With a workout id it changes that workout. Exercises keep their ids, so sets already logged stay with them.
async function builder(clientId, editId) {
  const { mount, go } = openPage();
  const old = editId ? await q(sb.from('workouts').select('*, workout_items(*)').eq('id', editId).single()) : null;
  if (old?.completed_at) return go('#/coach/workout/' + editId);
  if (old) clientId = old.client_id;
  const logs = old ? await q(sb.from('set_logs').select('item_id, set_no').eq('workout_id', editId)) : [];
  const logged = (itemId) => Math.max(0, ...logs.filter((l) => l.item_id === itemId).map((l) => l.set_no));
  const [p, lib, own, others] = await Promise.all([
    q(sb.from('profiles').select('full_name, injuries').eq('id', clientId).single()),
    loadLibrary(),
    old ? [] : q(sb.from('workouts').select('id, title, scheduled_on').eq('client_id', clientId).order('scheduled_on', { ascending: false }).limit(60)),
    old ? [] : q(sb.from('workouts').select('id, title, client_id, scheduled_on, profiles(full_name)').neq('client_id', clientId).order('created_at', { ascending: false }).limit(30)),
  ]);
  // Their own workouts come first, only the newest of each name, and the date starts on a day without one.
  const mine = own.filter((w, i) => own.findIndex((x) => same(x.title, w.title)) === i);
  let free = addDays(todayISO(), 1);
  while (own.some((w) => w.scheduled_on === free)) free = addDays(free, 1);
  const name1 = (p.full_name || '').split(' ')[0] || 'client';
  const ed = itemsEditor(old ? copyItems(old.workout_items, true) : [], lib, (it) => !(it.id && logged(it.id)) || confirm(`${name1} already logged sets for ${it.exercise}. If you remove it and save, those sets are deleted too.`));

  mount(html`<div class="page notabs">
    ${old ? back('#/coach/workout/' + editId, old.title) : back('#/coach/client/' + clientId, p.full_name || 'Client')}
    <h1 class="sm">${old ? 'Edit' : 'New'} workout for ${name1}</h1>
    ${injuryNote(p)}
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px">
      ${own.length || others.length ? html`<label class="field"><span>Start from an earlier workout (optional)</span><select class="in" data-change="copy"><option value="">Blank workout</option>
        ${mine.length ? html`<optgroup label="${name1}">${mine.map((w) => html`<option value="${w.id}">${w.title} · ${fmtDay(w.scheduled_on)}</option>`)}</optgroup>` : ''}
        ${others.length ? html`<optgroup label="Other clients">${others.map((w) => html`<option value="${w.id}">${w.title} · ${w.profiles?.full_name || ''} · ${fmtDay(w.scheduled_on)}</option>`)}</optgroup>` : ''}</select></label>` : ''}
      ${old ? '' : workoutDraft()}
      <div class="card pad" style="display:flex;flex-direction:column;gap:12px">
        <label class="field"><span>Name</span><input class="in" name="title" id="title" value="${old?.title || ''}" placeholder="e.g. Full body A" required></label>
        <label class="field"><span>Date</span><input class="in" name="scheduled_on" type="date" value="${old?.scheduled_on || free}" required></label>
        <label class="field"><span>Note to client (optional)</span><textarea class="in" name="note" id="note" placeholder="Focus for today, how it should feel">${old?.note || ''}</textarea></label>
      </div>
      ${ed.view}
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">${old ? `Save and tell ${name1}` : 'Save and send to client'}</button>
    </form></div>`, {
    ...ed.handlers,
    ...workoutDraftHandler(ed, clientId),
    async copy(el) {
      if (!el.value) return;
      const w = await q(sb.from('workouts').select('title, note, workout_items(*)').eq('id', el.value).single());
      ed.set(copyItems(w.workout_items));
      document.getElementById('title').value = w.title; document.getElementById('note').value = w.note || '';
    },
    async save(f) {
      const d = formData(f), err = f.querySelector('#err'), { clean, rows } = ed.result();
      if (!clean.length) { err.textContent = 'Add at least one exercise.'; return; }
      const short = clean.findIndex((it, i) => it.id && logged(it.id) > rows[i].sets);
      if (short >= 0) { const n = logged(clean[short].id); err.textContent = `${name1} already logged set ${n} of ${rows[short].exercise}. Keep at least ${n} set${n > 1 ? 's' : ''}.`; return; }
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        if (old) {
          // New exercises get their id here, so saving again after a lost connection can't add them twice.
          clean.forEach((it) => { it.id ||= crypto.randomUUID(); });
          // A client's swap is forgotten only when Ania chooses another exercise herself.
          const was = (id) => old.workout_items.find((x) => x.id === id);
          await q(sb.from('workout_items').upsert(rows.map((r, i) => ({ id: clean[i].id, workout_id: editId, ...r, swapped_from: same(was(clean[i].id)?.exercise, r.exercise) ? was(clean[i].id).swapped_from ?? null : null }))));
          const dropped = old.workout_items.map((x) => x.id).filter((x) => !clean.some((it) => it.id === x));
          if (dropped.length) await q(sb.from('workout_items').delete().in('id', dropped));
          await q(sb.from('workouts').update({ title: d.title.trim(), scheduled_on: d.scheduled_on, note: d.note.trim() || null }).eq('id', editId));
          await sb.from('messages').insert({ client_id: clientId, sender_id: meId(), body: `I changed your workout for ${dateOf(d.scheduled_on)}: ${d.title.trim()}` });
          toast('Workout updated'); return go('#/coach/workout/' + editId);
        }
        const w = await q(sb.from('workouts').insert({ client_id: clientId, title: d.title.trim(), scheduled_on: d.scheduled_on, note: d.note.trim() || null }).select().single());
        await q(sb.from('workout_items').insert(rows.map((r) => ({ workout_id: w.id, ...r }))));
        await sb.from('messages').insert({ client_id: clientId, sender_id: meId(), body: `New workout for ${dateOf(d.scheduled_on)}: ${d.title.trim()}` });
        toast('Workout sent'); go('#/coach/client/' + clientId);
      } catch (e) { err.textContent = e.message; btn.disabled = false; }
    },
  });
  ed.draw();
}

// ── One workout (what the client logged) ──
async function workoutPage(id) {
  const { mount, go } = openPage();
  const w = await q(sb.from('workouts').select('*, workout_items(*), profiles(full_name)').eq('id', id).single());
  const logs = await q(sb.from('set_logs').select('*').eq('workout_id', id).order('set_no'));
  const names = marks([...w.workout_items].sort((a, b) => a.position - b.position)); // 2A and 2B are done back to back
  mount(html`<div class="page notabs">
    ${back('#/coach/client/' + w.client_id, w.profiles?.full_name || 'Client')}
    <div style="padding:0 4px"><div class="kicker">${fmtDay(w.scheduled_on)} · ${w.completed_at ? 'Finished ' + fmtDay(w.completed_at) + ' ' + fmtTime(w.completed_at) : 'Not finished'}</div><h1 class="sm">${w.title}</h1></div>
    ${w.note ? html`<div class="note">${w.note}</div>` : ''}
    ${w.workout_items.sort((a, b) => a.position - b.position).map((it, i) => { const ls = logs.filter((l) => l.item_id === it.id); return html`
      <div class="card pad"><div class="t" style="font-weight:500">${names[i]} · ${it.exercise}</div>${it.swapped_from ? html`<div class="s" style="color:#F5C65B">Swapped by the client. You planned ${it.swapped_from}.</div>` : ''}<div class="s">Planned ${it.sets} × ${it.reps}${it.load ? ' · ' + it.load : ''}</div>
      <div class="xs" style="margin-top:6px">${ls.length ? 'Logged: ' + ls.map(logText).join(', ') : 'Nothing logged'}</div></div>`; })}
    ${w.completed_at ? '' : html`<a class="btn primary" href="#/coach/workout/${id}/edit">Edit workout</a>`}
    <button class="btn danger" data-act="del">Delete workout</button>
  </div>`, {
    async del() {
      // A workout still ahead would just vanish from the client's phone, so they are told.
      const tell = !w.completed_at && w.scheduled_on >= todayISO(), who = (w.profiles?.full_name || 'The client').split(' ')[0];
      if (!confirm(`Delete this workout and its logged sets?${tell ? ` ${who} gets a message.` : ''}`)) return;
      await q(sb.from('workouts').delete().eq('id', id));
      const told = tell ? await sb.from('messages').insert({ client_id: w.client_id, sender_id: meId(), body: `I removed your workout for ${dateOf(w.scheduled_on)}: ${w.title}` }) : {};
      toast(told.error ? `Deleted, but the message to ${who} didn’t send` : 'Deleted'); go('#/coach/client/' + w.client_id); },
  });
}

// ── Check-ins waiting for feedback, longest wait first ──
async function waitingCheckins() {
  const { mount } = openPage();
  const [people, cis] = await Promise.all([clientList(), q(sb.from('checkins').select('id, client_id, created_at, reviewed_at, edited_at').or('reviewed_at.is.null,edited_at.not.is.null').order('created_at'))]);
  const list = cis.filter(toReview).map((c) => ({ c, p: people.find((p) => p.id === c.client_id) })).filter((x) => x.p?.status === 'active');
  mount(html`<div class="page notabs">${back('#/coach', 'Today')}<h1 class="sm">Check-ins to review</h1>
    ${list.length ? html`<div class="card">${list.map(({ c, p }) => html`<a class="row" href="#/coach/checkin/${c.id}">${avatar(p.full_name, p.id)}<div class="grow"><div class="t">${p.full_name || p.email}</div><div class="s">${changedAfter(c) ? `Changed ${inText(c.edited_at)}, after your feedback` : `Sent ${inText(c.created_at)}`}</div></div>${chev()}</a>`)}</div>` : emptyState('check', 'All caught up', 'New check-ins show here.')}
  </div>`);
}

// ── Check-in review ──
async function checkinPage(id) {
  const { mount, go } = openPage();
  const c = await q(sb.from('checkins').select('*, profiles(full_name, consent_ai_at, injuries)').eq('id', id).single());
  const VIEWS = [['photo_front', 'Front'], ['photo_side', 'Side'], ['photo_back', 'Back']], hasPhoto = (x) => VIEWS.some(([k]) => x[k]);
  const before = await q(sb.from('checkins').select('created_at, weight_kg, waist_cm, hips_cm, chest_cm, energy, sleep, hunger, adherence, photo_front, photo_side, photo_back').eq('client_id', c.client_id).lt('created_at', c.created_at).order('created_at', { ascending: false }));
  const prev = before[0], shot = hasPhoto(c) ? before.filter(hasPhoto) : [], links = async (x) => Object.fromEntries(await Promise.all(VIEWS.map(async ([k]) => [k, x[k] ? await photoUrl(x[k]) : null])));
  const [now, last, start] = await Promise.all([links(c), shot[0] && links(shot[0]), shot.length > 1 && links(shot.at(-1))]);
  let view = VIEWS.find(([k]) => c[k])?.[0], since = 'last';
  const pic = (u, label, date) => html`<figure style="margin:0"><div class="photo">${u ? html`<a href="${u}" target="_blank" rel="noopener" style="display:contents"><img src="${u}" alt="${label}, ${VIEWS.find(([k]) => k === view)[1].toLowerCase()}"></a>` : html`<span>No photo</span>`}</div><figcaption class="xs" style="text-align:center;margin-top:6px">${label} · ${fmtDay(date)}</figcaption></figure>`;
  const seg = (name, label, options, on) => html`<div class="seg" role="radiogroup" aria-label="${label}">${options.map(([v, l]) => html`<label><input type="radio" name="${name}" value="${v}" data-change="${name}" ${v === on ? 'checked' : ''}><span>${l}</span></label>`)}</div>`;
  const pair = () => { const old = since === 'last' ? last : start, x = since === 'last' ? shot[0] : shot.at(-1); return html`${pic(old[view], since === 'last' ? 'Last time' : 'First', x.created_at)}${pic(now[view], 'Now', c.created_at)}`; };
  const drawPair = () => { document.getElementById('pair').innerHTML = String(pair()); };
  const photos = !hasPhoto(c) ? '' : shot.length ? html`<div><h2 class="sh">Then and now</h2><div style="display:flex;flex-direction:column;gap:12px">
      ${seg('view', 'Photo', VIEWS.filter(([k]) => c[k] || last[k]), view)}<div id="pair" class="pair">${pair()}</div>
      ${start ? seg('since', 'Compare with', [['last', 'Last time'], ['first', 'First photo']], since) : ''}</div></div>`
    : html`<div><h2 class="sh">Photos</h2><div class="photos">${VIEWS.map(([k, l]) => html`<div class="photo">${now[k] ? html`<a href="${now[k]}" target="_blank" rel="noopener" style="display:contents"><img src="${now[k]}" alt="${l} photo"></a>` : html`<span>No ${l.toLowerCase()}</span>`}</div>`)}</div></div>`;
  const change = (k, u) => { const a = c[k], b = prev?.[k]; if (b == null) return ''; if (Number(a) === Number(b)) return 'same'; return u === '/ 5' ? `was ${b}` : `${a - b > 0 ? '+' : '−'}${Math.abs(a - b).toFixed(1)}`; };
  const rows = [['Weight', 'weight_kg', 'kg'], ['Waist', 'waist_cm', 'cm'], ['Hips', 'hips_cm', 'cm'], ['Chest', 'chest_cm', 'cm'], ['Energy', 'energy', '/ 5'], ['Sleep', 'sleep', '/ 5'], ['Hunger', 'hunger', '/ 5'], ['Stuck to plan', 'adherence', '/ 5']].filter(([, k]) => c[k] != null);
  const low = (k) => ['energy', 'sleep', 'adherence'].includes(k) && c[k] <= 2;
  mount(html`<div class="page notabs">
    ${back('#/coach/client/' + c.client_id, c.profiles?.full_name || 'Client')}
    <div style="padding:0 4px"><div class="kicker">Check-in · ${fmtDay(c.created_at)}${c.edited_at ? ` · changed by ${(c.profiles?.full_name || 'client').split(' ')[0]} ${fmtDay(c.edited_at)} ${fmtTime(c.edited_at)}` : ''}</div><h1 class="sm">${c.profiles?.full_name}</h1></div>
    <div>${prev ? html`<h2 class="sh">Compared with ${inText(prev.created_at)}</h2>` : ''}<div class="card facts">${rows.map(([l, k, u]) => html`<div class="row"><div class="grow t">${l}</div><span class="xs">${change(k, u)}</span><span class="t" style="font-weight:500;min-width:72px;text-align:right${low(k) ? ';color:#F5C65B' : ''}">${c[k]} ${u}</span></div>`)}</div></div>
    ${photos}
    ${c.notes ? html`<div class="card pad"><div class="xs" style="font-weight:500">From ${c.profiles?.full_name?.split(' ')[0]}</div><p class="t" style="margin:4px 0 0;white-space:pre-wrap">${c.notes}</p></div>` : ''}
    ${injuryNote(c.profiles || {})}
    <form data-form="reply" style="display:flex;flex-direction:column;gap:10px">
      <label class="field"><span>Your feedback</span><textarea class="in" name="reply" style="min-height:120px" placeholder="What went well, what to change this week" required>${c.coach_reply || ''}</textarea></label>
      ${aiOn(c.profiles) ? html`<button class="btn ghost" type="button" data-act="draft">${spark('Draft with AI')}</button>` : ''}
      <button class="btn primary" type="submit">${changedAfter(c) ? 'Save as reviewed' : c.reviewed_at ? 'Update feedback' : 'Send feedback'}</button>
    </form>
  </div>`, {
    view(el) { view = el.value; drawPair(); }, since(el) { since = el.value; drawPair(); },
    draft: () => draftInto(document.querySelector('[name=reply]'), 'feedback', { checkin: id }),
    async reply(f) {
      const text = formData(f).reply.trim();
      // Only the version on this screen counts as reviewed: a change made meanwhile must not slip by.
      const same = sb.from('checkins').update({ coach_reply: text, reviewed_at: new Date().toISOString() }).eq('id', id);
      const done = await q((c.edited_at ? same.eq('edited_at', c.edited_at) : same.is('edited_at', null)).select('id'));
      if (!done.length) return toast(`${(c.profiles?.full_name || 'The client').split(' ')[0]} just changed this check-in. Copy your text, then open it again.`);
      const news = text !== (c.coach_reply || '').trim(); // nothing to tell when only the change was looked at
      const told = news ? await sb.from('messages').insert({ client_id: c.client_id, sender_id: meId(), body: (c.reviewed_at ? 'I updated my feedback on your check-in: ' : 'I reviewed your check-in: ') + text }) : {};
      toast(told.error ? 'Saved, but the message didn’t send' : news ? 'Feedback sent' : 'Marked as reviewed'); go('#/coach');
    },
  });
}

// ── Messages inbox ──
async function inbox() {
  const { mount } = openPage();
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
  const { mount } = openPage();
  const s = (await q(sb.from('settings').select('*').limit(1)))[0];
  const link = () => `${location.origin}${location.pathname}#/signup?code=${encodeURIComponent(s.join_code)}`;
  mount(html`<div class="page"><h1 style="padding:0 4px">Settings</h1>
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
    ${pushCard()}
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
    ...pushHandlers,
    async name(f) { state.profile = await q(sb.from('profiles').update({ full_name: formData(f).full_name.trim() }).eq('id', meId()).select().single()); toast('Saved'); },
    signout,
  });
  fillPush();
}
