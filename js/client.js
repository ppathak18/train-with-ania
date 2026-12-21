import { html, raw, mount, loading, toast, formData, num, icon, back, tabBar, avatar, fmtDay, fmtTime, ago, daysAgo, todayISO, longDate, lineChart, shrinkImage, onLeave } from './ui.js';
import { sb, state, go, q, photoUrl } from './state.js';
import { chatView } from './chat.js';

const tabs = (badge) => [
  { id: 'today', href: '#/me', label: 'Today', icon: icon.today },
  { id: 'progress', href: '#/me/progress', label: 'Progress', icon: icon.trend },
  { id: 'checkin', href: '#/me/checkin', label: 'Check-in', icon: icon.clip },
  { id: 'chat', href: '#/me/chat', label: 'Ania', icon: icon.chat, badge },
];
const me = () => state.profile;
const unreadCount = async () => (await sb.from('messages').select('id', { count: 'exact', head: true })
  .eq('client_id', me().id).neq('sender_id', me().id).is('read_at', null)).count || 0;

export async function route(parts) {
  loading();
  if (!parts[0]) return today();
  if (parts[0] === 'workout') return workout(parts[1]);
  if (parts[0] === 'workouts') return allWorkouts();
  if (parts[0] === 'checkin') return checkin();
  if (parts[0] === 'progress') return progress();
  if (parts[0] === 'chat') return chatView({ clientId: me().id, title: state.coach?.full_name || 'Ania', backHref: '#/me', tabs: tabBar(tabs(0), 'chat') });
  go('#/me');
}

// ── Today ──
async function today() {
  const p = me();
  const [upcoming, lastCheckin, lastMsg, unread] = await Promise.all([
    q(sb.from('workouts').select('id, title, scheduled_on, note, completed_at, workout_items(exercise)').eq('client_id', p.id)
      .is('completed_at', null).order('scheduled_on').limit(5)),
    q(sb.from('checkins').select('created_at, coach_reply, reviewed_at').eq('client_id', p.id).order('created_at', { ascending: false }).limit(1)),
    q(sb.from('messages').select('body, created_at, sender_id').eq('client_id', p.id).neq('sender_id', p.id).order('created_at', { ascending: false }).limit(1)),
    unreadCount(),
  ]);
  const next = upcoming[0];
  const lc = lastCheckin[0];
  const checkinDue = !lc || daysAgo(lc.created_at) >= 7;
  const first = (p.full_name || '').split(' ')[0];
  mount(html`<div class="page">
    <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px">
      <div><div class="kicker">${longDate()}</div><h1>Hi${first ? ', ' + first : ''}</h1></div>
      <a href="#/me/profile" aria-label="Your details and sign out" style="margin-bottom:2px">${avatar(p.full_name, p.id, 44)}</a>
    </div>

    ${next ? html`<a href="#/me/workout/${next.id}" class="card" style="background:var(--accent);padding:20px;display:flex;flex-direction:column;gap:12px;text-decoration:none">
      <div style="font-size:13px;font-weight:600;color:#FFE3D3;text-transform:uppercase;letter-spacing:.02em">${next.scheduled_on < todayISO() ? 'Missed · ' + fmtDay(next.scheduled_on) : 'Next workout · ' + fmtDay(next.scheduled_on)}</div>
      <div style="font-size:28px;line-height:34px;font-weight:700;color:#fff">${next.title}</div>
      ${next.workout_items.length ? html`<div style="display:flex;flex-wrap:wrap;gap:6px">${next.workout_items.slice(0, 5).map((i) => html`<span style="font-size:13px;font-weight:600;color:#fff;background:rgba(255,255,255,.18);border-radius:8px;padding:4px 9px">${i.exercise}</span>`)}</div>` : ''}
      <span class="btn" style="background:#fff;color:var(--accent);height:46px">Start workout</span>
    </a>` : html`<div class="card pad"><div class="t" style="font-weight:600">No workout planned yet</div><div class="s">Ania will add your next one here.</div></div>`}

    ${next?.note ? html`<div class="card pad" style="display:flex;gap:12px">${avatar(state.coach?.full_name || 'Ania', state.coach?.id, 36)}<div class="grow"><div class="xs" style="font-weight:600">Ania’s note</div><div class="t" style="font-size:15px;line-height:21px">${next.note}</div></div></div>` : ''}

    ${checkinDue ? html`<a href="#/me/checkin" class="card row" style="min-height:68px"><span class="av">${icon.clip({ size: 20 })}</span><div class="grow"><div class="t" style="font-weight:600">Weekly check-in is due</div><div class="s">Weight, measurements and photos · 3 min</div></div>${raw('<span class="chev">')}${icon.chev()}${raw('</span>')}</a>` : ''}

    ${lc?.coach_reply ? html`<div><h2 class="sh">Ania on your last check-in</h2><div class="card pad"><p class="t" style="margin:0;font-size:15px;line-height:21px;white-space:pre-wrap">${lc.coach_reply}</p></div></div>` : ''}

    ${lastMsg[0] ? html`<div><h2 class="sh">Latest from Ania${unread ? ` · ${unread} new` : ''}</h2>
      <a href="#/me/chat" class="card row"><div class="grow"><div class="t" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${lastMsg[0].body}</div><div class="s">${fmtDay(lastMsg[0].created_at)} · ${fmtTime(lastMsg[0].created_at)}</div></div><span class="chev">${icon.chev()}</span></a></div>` : ''}

    ${upcoming.length > 1 ? html`<div><h2 class="sh">Coming up</h2><div class="card">${upcoming.slice(1).map((w) => html`
      <a class="row" href="#/me/workout/${w.id}"><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div><span class="chev">${icon.chev()}</span></a>`)}</div></div>` : ''}
    <a class="link" href="#/me/workouts" style="align-self:center">All workouts</a>
  </div>${tabBar(tabs(unread), 'today')}`);
}

async function allWorkouts() {
  const ws = await q(sb.from('workouts').select('id, title, scheduled_on, completed_at').eq('client_id', me().id).order('scheduled_on', { ascending: false }).limit(60));
  mount(html`<div class="page">${back('#/me', 'Today')}<h1 class="sm">Workouts</h1>
    ${ws.length ? html`<div class="card">${ws.map((w) => html`<a class="row" href="#/me/workout/${w.id}"><div class="grow"><div class="t">${w.title}</div><div class="s">${fmtDay(w.scheduled_on)}</div></div>${w.completed_at ? html`<span class="pill ok">Done</span>` : ''}<span class="chev">${icon.chev()}</span></a>`)}</div>` : html`<p class="empty">No workouts yet.</p>`}
  </div>${tabBar(tabs(0), 'today')}`);
}

// ── Workout logger ──
const firstNum = (s) => { const m = String(s ?? '').match(/[\d.,]+/); return m ? m[0].replace(',', '.') : ''; };
async function workout(id) {
  const w = await q(sb.from('workouts').select('*, workout_items(*)').eq('id', id).single());
  const logs = await q(sb.from('set_logs').select('*').eq('workout_id', id));
  const items = w.workout_items.sort((a, b) => a.position - b.position);
  const logged = (item, n) => logs.find((l) => l.item_id === item.id && l.set_no === n);
  const total = items.reduce((a, i) => a + i.sets, 0);

  const view = () => html`<div class="page notabs">
    ${back('#/me', 'Today')}
    <div style="padding:0 4px"><div class="kicker">${fmtDay(w.scheduled_on)}${w.completed_at ? ' · Done' : ''}</div><h1 class="sm">${w.title}</h1></div>
    ${w.note ? html`<div class="note">${w.note}</div>` : ''}
    <div class="xs" id="count" style="padding:0 4px">${logs.length} of ${total} sets done</div>
    ${items.map((it) => html`<div class="card" style="padding:12px 0 8px">
      <div style="padding:0 16px 6px"><div class="t" style="font-weight:600">${it.exercise}</div>
      <div class="s">${it.sets} × ${it.reps}${it.load ? ' · ' + it.load : ''}${it.rest_s ? ` · rest ${it.rest_s} s` : ''}</div>
      ${it.cue ? html`<div class="xs" style="margin-top:2px">${it.cue}</div>` : ''}</div>
      <div class="sets"><span class="hd">Set</span><span class="hd">kg</span><span class="hd">Reps</span><span></span></div>
      ${Array.from({ length: it.sets }, (_, k) => k + 1).map((n) => { const l = logged(it, n); return html`
      <div class="sets">
        <span class="t" style="font-weight:600;padding-left:6px">${n}</span>
        <input aria-label="${it.exercise} set ${n} kg" inputmode="decimal" id="kg-${it.id}-${n}" value="${l ? l.kg ?? '' : firstNum(it.load)}">
        <input aria-label="${it.exercise} set ${n} reps" inputmode="numeric" id="r-${it.id}-${n}" value="${l ? l.reps ?? '' : firstNum(it.reps)}">
        <button class="tick" data-act="tick" data-item="${it.id}" data-n="${n}" aria-pressed="${l ? 'true' : 'false'}" aria-label="Set ${n} of ${it.exercise} done"><i>${icon.check()}</i></button>
      </div>`; })}
    </div>`)}
    ${items.length ? '' : html`<p class="empty">Ania hasn’t added exercises yet.</p>`}
    <button class="btn primary" data-act="finish">${w.completed_at ? 'Done · back to Today' : 'Finish workout'}</button>
  </div>`;

  mount(view(), {
    async tick(el) {
      const item = el.dataset.item, n = Number(el.dataset.n);
      const ex = logged({ id: item }, n);
      el.disabled = true;
      try {
        if (ex) {
          await q(sb.from('set_logs').delete().eq('id', ex.id));
          logs.splice(logs.indexOf(ex), 1);
          el.setAttribute('aria-pressed', 'false');
        } else {
          const row = await q(sb.from('set_logs').upsert({
            item_id: item, workout_id: w.id, client_id: me().id, set_no: n,
            kg: num(document.getElementById(`kg-${item}-${n}`).value), reps: num(document.getElementById(`r-${item}-${n}`).value),
          }, { onConflict: 'item_id,set_no' }).select().single());
          logs.push(row);
          el.setAttribute('aria-pressed', 'true');
        }
        document.getElementById('count').textContent = `${logs.length} of ${total} sets done`;
      } catch (e) { toast(e.message); } finally { el.disabled = false; }
    },
    async finish() {
      if (!w.completed_at) {
        await q(sb.from('workouts').update({ completed_at: new Date().toISOString() }).eq('id', w.id));
        toast('Workout saved. Nice work!');
      }
      go('#/me');
    },
  });
}

// ── Weekly check-in ──
const scale = (name, label, lo, hi) => html`<div class="field"><span>${label} <span style="font-weight:400">(1 ${lo} – 5 ${hi})</span></span>
  <div class="seg" role="radiogroup" aria-label="${label}">${[1, 2, 3, 4, 5].map((v) => html`<label><input type="radio" name="${name}" value="${v}" ${v === 3 ? 'checked' : ''}><span>${v}</span></label>`)}</div></div>`;

async function checkin() {
  const files = {};
  mount(html`<div class="page">
    <div style="padding:0 4px"><div class="kicker">Once a week</div><h1>Check-in</h1></div>
    <form data-form="send" style="display:flex;flex-direction:column;gap:16px">
      <div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        <div class="grid2">
          <label class="field"><span>Weight (kg)</span><input class="in" name="weight_kg" inputmode="decimal" required></label>
          <label class="field"><span>Waist (cm)</span><input class="in" name="waist_cm" inputmode="decimal"></label>
          <label class="field"><span>Hips (cm)</span><input class="in" name="hips_cm" inputmode="decimal"></label>
          <label class="field"><span>Chest (cm)</span><input class="in" name="chest_cm" inputmode="decimal"></label>
        </div>
      </div>
      <div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        ${scale('energy', 'Energy', 'low', 'great')}
        ${scale('sleep', 'Sleep', 'poor', 'great')}
        ${scale('hunger', 'Hunger', 'starving', 'full')}
        ${scale('adherence', 'Stuck to the plan', 'not at all', 'fully')}
      </div>
      <div class="card pad" style="display:flex;flex-direction:column;gap:10px">
        <div class="t" style="font-weight:600">Progress photos</div>
        <div class="xs">Same spot, same light each week. Only you and Ania see them.</div>
        <div class="photos">${['front', 'side', 'back'].map((k) => html`<label class="photo" id="ph-${k}"><span>${k[0].toUpperCase() + k.slice(1)}</span><input type="file" accept="image/*" data-change="pick" data-k="${k}" aria-label="${k} photo"></label>`)}</div>
      </div>
      <label class="field"><span>Anything to tell Ania?</span><textarea class="in" name="notes" placeholder="Wins, struggles, questions"></textarea></label>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Send to Ania</button>
    </form>
  </div>${tabBar(tabs(0), 'checkin')}`, {
    pick(el) {
      const f = el.files[0]; if (!f) return;
      files[el.dataset.k] = f;
      const box = document.getElementById('ph-' + el.dataset.k);
      box.querySelector('span')?.remove();
      box.querySelector('img')?.remove();
      const img = document.createElement('img'); img.alt = ''; img.src = URL.createObjectURL(f);
      box.prepend(img);
    },
    async send(f) {
      const d = formData(f), btn = f.querySelector('button[type=submit]'), err = f.querySelector('#err');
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
          client_id: me().id, weight_kg: num(d.weight_kg), waist_cm: num(d.waist_cm), hips_cm: num(d.hips_cm), chest_cm: num(d.chest_cm),
          energy: +d.energy, sleep: +d.sleep, hunger: +d.hunger, adherence: +d.adherence, notes: d.notes.trim() || null, ...paths,
        }));
        toast('Check-in sent to Ania');
        go('#/me/progress');
      } catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = 'Send to Ania'; }
    },
  });
}

// ── Progress ──
export async function progressBlocks(clientId, startWeight) {
  const [cis, logs, done] = await Promise.all([
    q(sb.from('checkins').select('*').eq('client_id', clientId).order('created_at')),
    q(sb.from('set_logs').select('kg, reps, workout_items(exercise)').eq('client_id', clientId).not('kg', 'is', null).limit(2000)),
    sb.from('workouts').select('id', { count: 'exact', head: true }).eq('client_id', clientId).not('completed_at', 'is', null),
  ]);
  const pts = cis.filter((c) => c.weight_kg != null).map((c) => ({ y: Number(c.weight_kg), label: fmtDay(c.created_at) }));
  if (startWeight && pts.length) pts.unshift({ y: Number(startWeight), label: 'Start' });
  const last = cis[cis.length - 1];
  const change = pts.length > 1 ? (pts[pts.length - 1].y - pts[0].y) : null;
  const pbs = {};
  for (const l of logs) {
    const ex = l.workout_items?.exercise; if (!ex) continue;
    if (!pbs[ex] || Number(l.kg) > Number(pbs[ex].kg)) pbs[ex] = l;
  }
  const withPhotos = cis.filter((c) => c.photo_front || c.photo_side || c.photo_back);
  const firstP = withPhotos[0], lastP = withPhotos[withPhotos.length - 1];
  const pair = firstP && lastP && firstP !== lastP ? await Promise.all([photoUrl(firstP.photo_front || firstP.photo_side || firstP.photo_back), photoUrl(lastP.photo_front || lastP.photo_side || lastP.photo_back)]) : null;
  return html`
    <div style="display:flex;gap:10px">
      <div class="stat"><b>${last?.weight_kg != null ? last.weight_kg + ' kg' : '–'}</b><span class="xs">Latest weight</span></div>
      <div class="stat"><b>${change == null ? '–' : (change > 0 ? '+' : '') + change.toFixed(1) + ' kg'}</b><span class="xs">Since start</span></div>
      <div class="stat"><b>${done.count ?? 0}</b><span class="xs">Workouts done</span></div>
    </div>
    <div class="card pad" style="display:flex;flex-direction:column;gap:8px"><div class="t" style="font-weight:600">Weight</div>${lineChart(pts, { unit: ' kg', label: 'Weight' })}</div>
    ${pair ? html`<div><h2 class="sh">Then and now</h2><div class="card pad" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      ${[[pair[0], firstP], [pair[1], lastP]].map(([u, c]) => html`<figure style="margin:0"><div class="photo">${u ? html`<img src="${u}" alt="Progress photo, ${fmtDay(c.created_at)}">` : ''}</div><figcaption class="xs" style="text-align:center;margin-top:4px">${fmtDay(c.created_at)}</figcaption></figure>`)}
    </div></div>` : ''}
    ${last && (last.waist_cm || last.hips_cm || last.chest_cm) ? html`<div><h2 class="sh">Measurements</h2><div class="card">
      ${[['Waist', 'waist_cm'], ['Hips', 'hips_cm'], ['Chest', 'chest_cm']].filter(([, k]) => last[k]).map(([n, k]) => {
        const firstV = cis.find((c) => c[k])?.[k]; const dlt = firstV ? (last[k] - firstV) : 0;
        return html`<div class="row"><div class="grow t">${n}</div><span class="t" style="font-weight:600">${last[k]} cm</span>${dlt ? html`<span class="xs">${dlt > 0 ? '+' : ''}${dlt.toFixed(1)}</span>` : ''}</div>`; })}
    </div></div>` : ''}
    ${Object.keys(pbs).length ? html`<div><h2 class="sh">Personal bests</h2><div class="card">${Object.entries(pbs).sort().map(([ex, l]) => html`<div class="row"><div class="grow t">${ex}</div><span class="t" style="font-weight:600">${l.kg} kg${l.reps ? ' × ' + l.reps : ''}</span></div>`)}</div></div>` : ''}
    ${cis.length ? '' : html`<p class="empty">Send your first check-in to start tracking.</p>`}`;
}

async function progress() {
  const blocks = await progressBlocks(me().id, me().start_weight_kg);
  const cis = await q(sb.from('checkins').select('id, created_at, coach_reply').eq('client_id', me().id).order('created_at', { ascending: false }).limit(12));
  mount(html`<div class="page"><h1 style="padding:0 4px">Progress</h1>
    ${me().goal ? html`<div class="card pad"><div class="xs" style="font-weight:600">Your goal</div><div class="t">${me().goal}</div></div>` : ''}
    ${blocks}
    ${cis.length ? html`<div><h2 class="sh">Check-ins</h2><div class="card">${cis.map((c) => html`<div class="row"><div class="grow"><div class="t">${fmtDay(c.created_at)}</div>${c.coach_reply ? html`<div class="s" style="white-space:pre-wrap">Ania: ${c.coach_reply}</div>` : html`<div class="s">Waiting for Ania</div>`}</div></div>`)}</div></div>` : ''}
  </div>${tabBar(tabs(0), 'progress')}`);
}
