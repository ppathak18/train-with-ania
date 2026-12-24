// Badges, streaks and strength levels. Everyone is compared only with themselves, never with other people.
import { html, icon, addDays, dayOf, todayISO } from './ui.js';
import { sb, q, qAll } from './state.js';
import { weekStart } from './insights.js';

// Every finished workout ever, so badges and streaks never go away again.
export const doneWorkouts = (id) => qAll(() => sb.from('workouts').select('id, completed_at').eq('client_id', id).not('completed_at', 'is', null).order('id'));
export function streakOf(done) {
  const weeks = new Set(done.map((w) => weekStart(dayOf(w.completed_at)))), now = weekStart();
  let n = 0, wk = weeks.has(now) ? now : addDays(now, -7);
  while (weeks.has(wk)) { n++; wk = addDays(wk, -7); }
  return { n, thisWeek: weeks.has(now) };
}

// ── strength levels ──
// Percent stronger than the first session. Level 1 is where they started.
const STEPS = [0, 5, 10, 20, 30, 45, 60, 80, 100, 125];
export function levelOf(l) {
  const start = Number(l.start_e), gain = Math.max(0, (Number(l.best_e) / start - 1) * 100 + 1e-6);
  const at = STEPS.findLastIndex((x) => gain >= x), next = STEPS[at + 1];
  const reps = l.best_reps || 1;
  return { exercise: l.exercise, level: at + 1, gain: Math.floor(gain), sessions: l.sessions, top: `${Number(l.top_kg)} kg${l.top_reps ? ` × ${l.top_reps}` : ''}`,
    toNext: next == null ? 1 : (gain - STEPS[at]) / (next - STEPS[at]),
    // The weight that reaches the next level with the same reps, in steps of half a kilo.
    next: next == null ? null : `${Math.ceil(((start * (1 + next / 100)) / (1 + Math.min(reps, 12) / 30)) * 2 - 1e-6) / 2} kg × ${reps}` };
}
export const lifts = async (id, without = null) => (await q(sb.rpc('lifts', { p_client: id, p_without: without }))).map(levelOf);
export const levelledUp = (now, before) => now.filter((l) => { const b = before.find((x) => x.exercise === l.exercise); return b && l.level > b.level; });

export function strengthCard(list, own) {
  if (!list.length) return '';
  const rows = [...list].sort((a, b) => b.level - a.level || b.gain - a.gain);
  return html`<div><div class="habithead"><h2 class="sh">Strength levels</h2>${own && rows[0].level > 1 ? html`<button class="chip" type="button" data-act="sharelift">${icon.share({ size: 16 })}&nbsp;Share</button>` : ''}</div>
    <div class="card">${rows.map((l) => html`<div class="row lift"><div class="grow"><div class="lifttop"><span class="t">${l.exercise}</span><span class="pill ${l.level > 1 ? 'ok' : 'acc'}">Level ${l.level}</span></div>
      <div class="s">Best ${l.top}${l.gain ? ` · ${l.gain}% stronger than at the start` : l.sessions > 1 ? '' : ' · the starting point'}</div>
      <div class="band" role="img" aria-label="${Math.round(l.toNext * 100)}% of the way to the next level"><span style="width:${Math.round(l.toNext * 100)}%;background:var(--green)"></span></div>
      ${l.next ? html`<div class="xs">Next level: ${l.next}</div>` : html`<div class="xs">Top level reached</div>`}</div></div>`)}</div>
    <p class="xs" style="margin:8px 4px 0">${own ? 'Compared only with your own first session. Add weight when your technique is steady and Ania’s plan says so.' : 'Compared only with their own first session.'}</p></div>`;
}

// ── nearly there ──
export const WORKOUTS = [1, 5, 10, 25, 50, 100], STREAKS = [4, 12];
// The closest badge, only when it is really close. Null when there is nothing worth saying.
export function nearly(done, streak) {
  const out = [], n = done.length;
  const w = WORKOUTS.find((x) => x > n), s = STREAKS.find((x) => x > streak.n);
  if (s && streak.n >= 2 && s - streak.n <= 2) {
    const left = s - streak.n;
    out.push({ left, have: streak.n, of: s, title: left === 1 && !streak.thisWeek ? `Train once this week to reach a ${s}-week streak` : `${left} more week${left > 1 ? 's' : ''} to your ${s}-week streak` });
  }
  if (w && n && w - n <= Math.max(2, Math.floor(w / 5))) out.push({ left: w - n, have: n, of: w, title: `${w - n} more workout${w - n > 1 ? 's' : ''} to your ${w}-workout badge` });
  return out.sort((a, b) => a.left - b.left)[0] || null;
}
export const nearCard = (x) => (x ? html`<a class="card row" href="#/me/progress" data-near><span class="ic-wrap">${icon.flame()}</span><div class="grow"><div class="t">${x.title}</div>
  <div class="band" role="img" aria-label="${x.have} of ${x.of}" style="margin-top:8px"><span style="width:${Math.round((x.have / x.of) * 100)}%;background:var(--green)"></span></div></div><span class="chev">${icon.chev()}</span></a>` : '');
