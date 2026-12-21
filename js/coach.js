import { html, raw, mount, loading, toast, formData, num, icon, back, tabBar, avatar, fmtDay, fmtTime, ago, daysAgo, todayISO, addDays, longDate } from './ui.js';
import { sb, state, go, q, photoUrl } from './state.js';
import { chatView } from './chat.js';
import { progressBlocks } from './client.js';
import { signout } from './main.js';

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
  if (a === 'workout') return workoutPage(b);
  if (a === 'checkin') return checkinPage(b);
  if (a === 'messages') return inbox();
  if (a === 'chat') {
    const p = await q(sb.from('profiles').select('full_name, goal').eq('id', b).single());
    return chatView({ clientId: b, title: p.full_name || 'Client', subtitle: p.goal || '', backHref: '#/coach/messages' });
  }
  if (a === 'settings') return settings();
  go('#/coach');
}

async function clientList() {
  return q(sb.from('profiles').select('*').eq('role', 'client').order('full_name'));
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
  const [people, act, toReview, todays, unread] = await Promise.all([
    clientList(), lastActivity(),
    q(sb.from('checkins').select('id, client_id, created_at, weight_kg').is('reviewed_at', null).order('created_at')),
    q(sb.from('workouts').select('id, client_id, title, completed_at').eq('scheduled_on', t)),
    q(sb.from('messages').select('client_id').neq('sender_id', meId()).is('read_at', null)),
  ]);
  const name = Object.fromEntries(people.map((p) => [p.id, p]));
  const active = people.filter((p) => p.status === 'active');
  const quiet = active.filter((p) => p.onboarded_at && daysAgo(act[p.id] || p.onboarded_at) >= 5);
  const fresh = active.filter((p) => !p.onboarded_at);
  const unreadBy = [...new Set(unread.map((m) => m.client_id))];

  mount(html`<div class="page">
    <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px">
      <div><div class="kicker">${longDate()}</div><h1>Today</h1></div>
      <a href="#/coach/settings" aria-label="Settings" style="margin-bottom:2px">${avatar(state.profile.full_name || 'Ania', meId(), 44)}</a>
    </div>
    <div style="display:flex;gap:10px">
      <a class="stat" href="#/coach/clients" style="text-decoration:none;color:inherit"><b>${active.length}</b><span class="xs">Active clients</span></a>
      <div class="stat"><b>${toReview.length}</b><span class="xs">Check-ins to review</span></div>
      <a class="stat" href="#/coach/messages" style="text-decoration:none;color:inherit"><b>${unreadBy.length}</b><span class="xs">Unread chats</span></a>
    </div>

    ${toReview.length ? html`<div><h2 class="sh">Check-ins to review</h2><div class="card">${toReview.map((c) => html`
      <a class="row" href="#/coach/checkin/${c.id}">${avatar(name[c.client_id]?.full_name, c.client_id)}<div class="grow"><div class="t">${name[c.client_id]?.full_name || 'Client'}</div><div class="s">${fmtDay(c.created_at)}${c.weight_kg ? ' · ' + c.weight_kg + ' kg' : ''}</div></div>${chev()}</a>`)}</div></div>` : ''}

    ${unreadBy.length ? html`<div><h2 class="sh">Waiting for your reply</h2><div class="card">${unreadBy.map((id) => html`
      <a class="row" href="#/coach/chat/${id}">${avatar(name[id]?.full_name, id)}<div class="grow t">${name[id]?.full_name || 'Client'}</div><span class="pill acc">New</span></a>`)}</div></div>` : ''}

    <div><h2 class="sh">Workouts today · ${todays.length}</h2>
      ${todays.length ? html`<div class="card">${todays.map((w) => html`
        <a class="row" href="#/coach/workout/${w.id}">${avatar(name[w.client_id]?.full_name, w.client_id, 36)}<div class="grow"><div class="t">${name[w.client_id]?.full_name || 'Client'}</div><div class="s">${w.title}</div></div>${w.completed_at ? html`<span class="pill ok">Done</span>` : ''}</a>`)}</div>`
      : html`<div class="card pad s">Nothing scheduled for today.</div>`}</div>

    ${quiet.length ? html`<div><h2 class="sh">Needs a nudge</h2><div class="card">${quiet.map((p) => html`
      <a class="row" href="#/coach/chat/${p.id}">${avatar(p.full_name, p.id)}<div class="grow"><div class="t">${p.full_name}</div><div class="s" style="color:var(--danger)">Last logged ${ago(act[p.id])}</div></div>${chev()}</a>`)}</div></div>` : ''}

    ${fresh.length ? html`<div><h2 class="sh">Joined, form not filled yet</h2><div class="card">${fresh.map((p) => html`
      <div class="row">${avatar(p.full_name, p.id)}<div class="grow"><div class="t">${p.full_name || p.email}</div><div class="s">${p.email}</div></div></div>`)}</div></div>` : ''}

    ${people.length ? '' : html`<div class="note">No clients yet. Open <a href="#/coach/settings" style="color:inherit;font-weight:600">Settings</a> to share your invite link.</div>`}
  </div>${bar('today')}`);
}

// ── Clients ──
async function clients() {
  const [people, act] = await Promise.all([clientList(), lastActivity()]);
  let filter = 'active', text = '';
  const draw = () => {
    const list = people.filter((p) => (filter === 'all' || p.status === filter) && (!text || (p.full_name + ' ' + p.email).toLowerCase().includes(text)));
    document.getElementById('list').innerHTML = list.length ? String(html`<div class="card">${list.map((p) => html`
      <a class="row" href="#/coach/client/${p.id}">${avatar(p.full_name, p.id)}<div class="grow"><div class="t">${p.full_name || p.email}</div>
      <div class="s" ${act[p.id] && daysAgo(act[p.id]) < 5 ? '' : raw('style="color:var(--danger)"')}>${p.onboarded_at ? 'Last logged ' + ago(act[p.id]) : 'Hasn’t filled in the form yet'}</div></div>${chev()}</a>`)}</div>`)
      : String(html`<p class="empty">No clients here.</p>`);
  };
  mount(html`<div class="page">
    <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px"><h1>Clients</h1>
      <a href="#/coach/settings" class="btn primary" style="width:auto;height:40px;font-size:15px">Invite</a></div>
    <input class="in" type="search" placeholder="Search clients" aria-label="Search clients" id="search" style="background:#E3E3E8;border:0">
    <div class="seg" role="radiogroup" aria-label="Show">${[['active', 'Active'], ['paused', 'Paused'], ['all', 'All · ' + people.length]].map(([v, l]) => html`
      <label><input type="radio" name="f" value="${v}" data-change="filter" ${v === 'active' ? 'checked' : ''}><span>${l}</span></label>`)}</div>
    <div id="list"></div>
  </div>${bar('clients')}`, { filter(el) { filter = el.value; draw(); } });
  document.getElementById('search').addEventListener('input', (e) => { text = e.target.value.toLowerCase().trim(); draw(); });
  draw();
}

// ── One client ──
async function clientPage(id) {
  const p = await q(sb.from('profiles').select('*').eq('id', id).single());
  const [ws, cis, blocks] = await Promise.all([
    q(sb.from('workouts').select('id, title, scheduled_on, completed_at').eq('client_id', id).order('scheduled_on', { ascending: false }).limit(20)),
    q(sb.from('checkins').select('id, created_at, weight_kg, reviewed_at').eq('client_id', id).order('created_at', { ascending: false }).limit(10)),
    progressBlocks(id, p.start_weight_kg),
  ]);
  const info = [['Goal', p.goal], ['Height', p.height_cm && p.height_cm + ' cm'], ['Start weight', p.start_weight_kg && p.start_weight_kg + ' kg'], ['Food', p.diet_pref], ['Injuries', p.injuries], ['Can train', p.training_days], ['Phone', p.phone], ['Email', p.email], ['Joined', fmtDay(p.created_at)]].filter(([, v]) => v);
  const wa = p.phone ? 'https://wa.me/' + p.phone.replace(/[^\d]/g, '') : null;
  mount(html`<div class="page notabs">
    ${back('#/coach/clients', 'Clients')}
    <div style="display:flex;align-items:center;gap:14px;padding:0 4px">${avatar(p.full_name, p.id, 64)}
      <div class="grow"><h1 class="sm">${p.full_name || p.email}</h1><div class="s">${p.status === 'active' ? 'Active' : p.status === 'paused' ? 'Paused' : 'Archived'} · joined ${fmtDay(p.created_at)}</div></div></div>
    <div class="btns">
      <a class="btn ghost" href="#/coach/chat/${p.id}">Message</a>
      <a class="btn primary" href="#/coach/client/${p.id}/new">New workout</a>
    </div>
    ${blocks}
    <div><h2 class="sh">Workouts</h2>${ws.length ? html`<div class="card">${ws.map((w) => html`
      <a class="row" href="#/coach/workout/${w.id}"><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div>${w.completed_at ? html`<span class="pill ok">Done</span>` : w.scheduled_on < todayISO() ? html`<span class="pill bad">Missed</span>` : ''}${chev()}</a>`)}</div>` : html`<div class="card pad s">No workouts yet.</div>`}</div>
    ${cis.length ? html`<div><h2 class="sh">Check-ins</h2><div class="card">${cis.map((c) => html`
      <a class="row" href="#/coach/checkin/${c.id}"><div class="grow"><div class="t">${fmtDay(c.created_at)}</div><div class="s">${c.weight_kg ? c.weight_kg + ' kg' : ''}</div></div>${c.reviewed_at ? '' : html`<span class="pill acc">To review</span>`}${chev()}</a>`)}</div></div>` : ''}
    <div><h2 class="sh">About</h2><div class="card">${info.map(([k, v]) => html`<div class="row" style="align-items:flex-start"><div class="s" style="width:104px;flex:none">${k}</div><div class="grow t" style="font-size:15px;line-height:20px;white-space:pre-wrap">${v}</div></div>`)}
      ${wa ? html`<a class="row" href="${wa}" target="_blank" rel="noopener"><div class="grow t" style="color:var(--accent)">Open WhatsApp</div></a>` : ''}</div></div>
    <form data-form="notes"><h2 class="sh">Your private notes</h2>
      <textarea class="in" name="coach_notes" style="min-height:110px" placeholder="Only you see these">${p.coach_notes || ''}</textarea>
      <button class="btn ghost" type="submit" style="margin-top:10px">Save notes</button></form>
    <button class="btn danger" data-act="status">${p.status === 'active' ? 'Pause this client' : 'Make active again'}</button>
  </div>`, {
    async notes(f) { await q(sb.from('profiles').update({ coach_notes: formData(f).coach_notes }).eq('id', id)); toast('Notes saved'); },
    async status() { await q(sb.from('profiles').update({ status: p.status === 'active' ? 'paused' : 'active' }).eq('id', id)); go('#/coach/client/' + id); },
  });
}

// ── Workout builder ──
async function builder(clientId) {
  const [p, recent] = await Promise.all([
    q(sb.from('profiles').select('full_name').eq('id', clientId).single()),
    q(sb.from('workouts').select('id, title, client_id, scheduled_on, profiles(full_name)').order('created_at', { ascending: false }).limit(30)),
  ]);
  let items = [{ exercise: '', sets: 3, reps: '10', load: '', rest_s: 90, cue: '' }];
  const itemRow = (it, i) => html`<div class="card pad" style="display:flex;flex-direction:column;gap:10px">
    <div style="display:flex;gap:10px;align-items:center"><span class="av" style="width:28px;height:28px;font-size:13px">${i + 1}</span>
      <input class="in grow" data-i="${i}" data-k="exercise" value="${it.exercise}" placeholder="Exercise, e.g. Goblet squat" aria-label="Exercise ${i + 1} name" required>
      <button type="button" class="tick" data-act="remove" data-i="${i}" aria-label="Remove exercise ${i + 1}" style="color:var(--muted)">${icon.trash({ size: 20 })}</button></div>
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
    ${back('#/coach/client/' + clientId, p.full_name || 'Client')}
    <h1 class="sm">New workout for ${(p.full_name || '').split(' ')[0] || 'client'}</h1>
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px">
      ${recent.length ? html`<label class="field"><span>Start from an earlier workout (optional)</span><select class="in" data-change="copy"><option value="">Blank workout</option>
        ${recent.map((w) => html`<option value="${w.id}">${w.title} · ${w.profiles?.full_name || ''} · ${fmtDay(w.scheduled_on)}</option>`)}</select></label>` : ''}
      <div class="card pad" style="display:flex;flex-direction:column;gap:12px">
        <label class="field"><span>Name</span><input class="in" name="title" id="title" placeholder="e.g. Full body A" required></label>
        <label class="field"><span>Date</span><input class="in" name="scheduled_on" type="date" value="${addDays(todayISO(), 1)}" required></label>
        <label class="field"><span>Note to client (optional)</span><textarea class="in" name="note" id="note" placeholder="Focus for today, how it should feel"></textarea></label>
      </div>
      <div id="items" style="display:flex;flex-direction:column;gap:12px"></div>
      <button type="button" class="btn ghost" data-act="add" style="border:1.5px dashed var(--accent)">${icon.plus({ size: 18 })} Add exercise</button>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Save and send to client</button>
    </form></div>`, {
    add() { read(); items.push({ exercise: '', sets: 3, reps: '10', load: '', rest_s: 90, cue: '' }); drawItems(); document.querySelector(`[data-i="${items.length - 1}"][data-k=exercise]`).focus(); },
    remove(el) { read(); items.splice(+el.dataset.i, 1); if (!items.length) items.push({ exercise: '', sets: 3, reps: '10', load: '', rest_s: 90 }); drawItems(); },
    async copy(el) {
      if (!el.value) return;
      const w = await q(sb.from('workouts').select('title, note, workout_items(*)').eq('id', el.value).single());
      items = w.workout_items.sort((a, b) => a.position - b.position).map(({ exercise, sets, reps, load, rest_s, cue }) => ({ exercise, sets, reps, load: load || '', rest_s, cue: cue || '' }));
      document.getElementById('title').value = w.title; document.getElementById('note').value = w.note || '';
      drawItems();
    },
    async save(f) {
      read();
      const d = formData(f), err = f.querySelector('#err');
      const clean = items.filter((it) => it.exercise.trim());
      if (!clean.length) { err.textContent = 'Add at least one exercise.'; return; }
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const w = await q(sb.from('workouts').insert({ client_id: clientId, title: d.title.trim(), scheduled_on: d.scheduled_on, note: d.note.trim() || null }).select().single());
        await q(sb.from('workout_items').insert(clean.map((it, i) => ({
          workout_id: w.id, position: i, exercise: it.exercise.trim(), sets: Math.max(1, Math.min(20, parseInt(it.sets, 10) || 3)),
          reps: String(it.reps || '10').trim(), load: String(it.load || '').trim() || null, rest_s: num(it.rest_s), cue: String(it.cue || '').trim() || null,
        }))));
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
      <div class="card pad"><div class="t" style="font-weight:600">${it.exercise}</div><div class="s">Planned ${it.sets} × ${it.reps}${it.load ? ' · ' + it.load : ''}</div>
      <div class="xs" style="margin-top:6px">${ls.length ? 'Logged: ' + ls.map((l) => `${l.kg ?? '–'} kg × ${l.reps ?? '–'}`).join(', ') : 'Nothing logged'}</div></div>`; })}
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
    <div style="padding:0 4px"><div class="kicker">Check-in · ${fmtDay(c.created_at)}</div><h1 class="sm">${c.profiles?.full_name}</h1></div>
    <div class="card">${rows.map(([k, v, u, p]) => html`<div class="row"><div class="grow t">${k}</div><span class="t" style="font-weight:600">${v} ${u}</span>${p != null ? html`<span class="xs">${delta(Number(v), Number(p))}</span>` : ''}</div>`)}</div>
    ${urls.some(Boolean) ? html`<div class="photos">${urls.map((u, i) => html`<div class="photo">${u ? html`<a href="${u}" target="_blank" rel="noopener" style="display:contents"><img src="${u}" alt="${['Front', 'Side', 'Back'][i]} photo"></a>` : html`<span>No ${['front', 'side', 'back'][i]}</span>`}</div>`)}</div>` : ''}
    ${c.notes ? html`<div class="card pad"><div class="xs" style="font-weight:600">From ${c.profiles?.full_name?.split(' ')[0]}</div><p class="t" style="margin:4px 0 0;white-space:pre-wrap">${c.notes}</p></div>` : ''}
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
      <a class="row" href="#/coach/chat/${p.id}">${avatar(p.full_name, p.id)}<div class="grow"><div style="display:flex;justify-content:space-between;gap:8px"><span class="t" style="${unread[p.id] ? 'font-weight:600' : ''}">${p.full_name || p.email}</span>${m ? html`<span class="xs">${fmtDay(m.created_at)}</span>` : ''}</div>
      <div class="s" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${m ? (m.sender_id === meId() ? 'You: ' : '') + m.body : 'No messages yet'}</div></div>${unread[p.id] ? html`<span class="pill acc">${unread[p.id]}</span>` : ''}</a>`; })}</div>` : html`<p class="empty">Messages with clients will show here.</p>`}
  </div>${bar('messages')}`);
}

// ── Settings ──
async function settings() {
  const s = (await q(sb.from('settings').select('*').limit(1)))[0];
  const link = () => `${location.origin}${location.pathname}#/signup?code=${encodeURIComponent(s.join_code)}`;
  mount(html`<div class="page"><h1 style="padding:0 4px">Settings</h1>
    <div><h2 class="sh">Invite clients</h2><div class="card pad" style="display:flex;flex-direction:column;gap:12px">
      <p class="s" style="margin:0">Send this link to a new client. It fills in your join code for them.</p>
      <div class="in" id="link" style="display:flex;align-items:center;font-size:15px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;background:#F7F7FA">${link()}</div>
      <div class="btns"><button class="btn ghost" data-act="copy" style="border:1px solid #E3E3E8">Copy link</button>
      <a class="btn primary" id="wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Join my coaching app: ' + link())}">WhatsApp</a></div>
    </div></div>
    <form data-form="code"><h2 class="sh">Join code</h2><div class="card pad" style="display:flex;flex-direction:column;gap:10px">
      <input class="in" name="join_code" value="${s.join_code}" required minlength="4" style="text-transform:uppercase" aria-label="Join code">
      <p class="xs" style="margin:0">Change it to stop old links from working. People who already joined stay.</p>
      <button class="btn ghost" type="submit" style="border:1px solid #E3E3E8">Save code</button></div></form>
    <form data-form="name"><h2 class="sh">Your name in the app</h2><div class="card pad" style="display:flex;flex-direction:column;gap:10px">
      <input class="in" name="full_name" value="${state.profile.full_name}" required aria-label="Your name">
      <button class="btn ghost" type="submit" style="border:1px solid #E3E3E8">Save name</button></div></form>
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
    async name(f) { state.profile = await q(sb.from('profiles').update({ full_name: formData(f).full_name.trim() }).eq('id', meId()).select().single()); toast('Saved'); },
    signout,
  });
}
