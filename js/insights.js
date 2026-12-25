// Turns raw logs into scores and "do this next" insights, for Ania and for each client.
import { isLift } from './track.js';
import { sb, q, qAll, seePeople } from './state.js';
import { todayISO, addDays, daysAgo } from './ui.js';
import { habitWeek } from './habits.js';
import { isNone } from './food.js';

export const weekStart = (iso = todayISO()) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toLocaleDateString('en-CA'); };
const dayOf = (ts) => new Date(ts).toLocaleDateString('en-CA');
const maxTs = (...xs) => xs.filter(Boolean).sort().pop() || null;
const first = (name) => (name || 'Client').split(' ')[0];
const ago = (d) => `${d} day${d === 1 ? '' : 's'} ago`;
const after = (a, b) => Boolean(a) && (!b || new Date(a) > new Date(b));

// Load everything needed for insights. clientId limits it to one client (the client app uses this too).
export async function loadData(clientId) {
  const since = addDays(todayISO(), -120);
  const recent = addDays(todayISO(), -35);
  const own = (b, col = 'client_id') => (clientId ? b.eq(col, clientId) : b);
  const [people, workouts, items, logs, checkins, msgs, habits, ticks, foods, plans, meals] = await Promise.all([
    clientId ? Promise.resolve([]) : q(sb.from('profiles').select('*').eq('role', 'client').order('full_name')).then(seePeople),
    qAll(() => own(sb.from('workouts').select('id, client_id, title, scheduled_on, completed_at').gte('scheduled_on', since).lte('scheduled_on', addDays(todayISO(), 21))).order('id')),
    qAll(() => own(sb.from('workout_items').select('id, workout_id, sets, exercise, workouts!inner(client_id, scheduled_on)').gte('workouts.scheduled_on', recent), 'workouts.client_id').order('id')),
    qAll(() => own(sb.from('set_logs').select('client_id, workout_id, item_id, kg, reps, secs, metres, done_at, workout_items(exercise)').gte('done_at', since + 'T00:00:00')).order('done_at', { ascending: false }).order('id')),
    qAll(() => own(sb.from('checkins').select('id, client_id, created_at, weight_kg, waist_cm, reviewed_at, edited_at, coach_reply, adherence, energy, sleep')).order('created_at', { ascending: false }).order('id')),
    qAll(() => own(sb.from('messages').select('client_id, sender_id, created_at, read_at, body, photo_path').neq('body', DELETED).gte('created_at', recent + 'T00:00:00')).order('created_at', { ascending: false }).order('id')),
    qAll(() => own(sb.from('habits').select('id, client_id, name, target, position, created_at').is('archived_at', null)).order('position').order('id')),
    qAll(() => own(sb.from('habit_logs').select('habit_id, client_id, day, done_at').gte('day', addDays(todayISO(), clientId ? -60 : -14))).order('day').order('habit_id')),
    // Only Ania's advice needs these.
    ...(clientId ? [] : [q(sb.from('food_details').select('client_id, updated_at')), q(sb.from('nutrition_plans').select('client_id, updated_at')),
      qAll(() => sb.from('meal_logs').select('client_id, day').gte('day', addDays(todayISO(), -3)).order('id'))]),
  ]);
  return { people, workouts, items, logs, checkins, msgs, habits, ticks, foods, plans, meals };
}

// Volume (kg × reps) between two dates, inclusive.
const volume = (logs, from, to) => logs.filter((l) => { const d = dayOf(l.done_at); return d >= from && d <= to; })
  .reduce((a, l) => a + (Number(l.kg) || 0) * (Number(l.reps) || 0), 0);

// Messages the app writes by itself. They don't answer a client's question, and "Finished …" isn't one.
const AUTO_COACH = /^(New workouts? for [^:]+: |I changed your workout for [^:]+: |I removed your workout for [^:]+: |I stopped your program: |Your new program is ready: |I reviewed your check-in: |I updated my feedback on your check-in: |Your nutrition plan is (ready|updated)\. |About your meal on [^,]+, |Your daily habits are ready: |I changed your daily habits: )/;
// The same messages as a title, the rest of the text, an icon and the page they are about. Null for a normal message.
const NOTE_KINDS = [[/^(New workout|I (changed|removed) your workout)/, 'dumbbell', '#/me/workouts'], [/^(Your new program|I stopped your program)/, 'today', '#/me'], [/^I (reviewed|updated my feedback)/, 'clip', '#/me/progress'], [/daily habits/, 'check', '#/me'], [/^(Your nutrition|About your meal)/, 'bowl', '#/me/food']];
export function autoNote(body) {
  if (!AUTO_COACH.test(body)) return null;
  const [, icon, href] = NOTE_KINDS.find(([re]) => re.test(body));
  const cut = /^Your nutrition/.test(body) ? body.indexOf('. ') : body.indexOf(': ');
  return cut < 0 ? { title: body, text: '', icon, href } : { title: body.slice(0, cut), text: body.slice(cut + 2), icon, href };
}
// What a photo without words says in lists and notifications.
export const PHOTO = 'Sent a photo';
// What is left of a message after its sender deleted it. The database writes the same words.
export const DELETED = 'Message deleted';
const AUTO_CLIENT = /^Finished .+! \d+ sets/;
// Sent by the food details page; "Do these next" already asks Ania to look at them.
const FOOD_NOTE = /^(My food details are ready|I changed my food details)\.$/;
const JUST_THANKS = /^(ok(ay)?|great|perfect|cool|got it|will do|(ok(ay)?,? )?(many )?(thanks|thank you|thx)( so much| a lot| ania)?)?[\s!.\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]*$/iu;

// "That felt much better, thank you!" needs no answer, "Thanks, but my knee hurts" does. So every word has to be a kind one.
const THANK_WORDS = /^(thanks?|thx|thankyou|you|so|very|much|many|a|lot|ania|for|the|this|that|it|its|it's|that's|was|is|felt|feels|i|i'm|really|all|and|again|great|good|better|best|perfect|super|amazing|awesome|lovely|nice|happy|love|loved|help|helped|helpful|workout|session|plan|feedback|reply|ok|okay|dank|je|wel|dankje|dankjewel|bedankt|dziękuję|dzięki)$/u;
const kindThanks = (body) => {
  const words = body.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}'?]+/gu, ' ').trim().split(' ');
  return words.length <= 14 && words.some((w) => /^(thank|thx|dank|bedankt|dzi[eę]k)/.test(w)) && words.every((w) => THANK_WORDS.test(w));
};

// A check-in is Ania's to look at when it is new, or changed after her feedback.
export const changedAfter = (c) => Boolean(c.reviewed_at && c.edited_at && new Date(c.edited_at) > new Date(c.reviewed_at));
export const toReview = (c) => !c.reviewed_at || changedAfter(c);

// The client's message that still needs an answer from Ania, or null. msgs are newest first.
export function waitingFor(clientId, msgs) {
  let finished = null;
  for (const m of msgs) {
    if (m.sender_id !== clientId) { if (AUTO_COACH.test(m.body)) continue; break; }
    if ((!m.photo_path && (JUST_THANKS.test(m.body.trim()) || kindThanks(m.body))) || FOOD_NOTE.test(m.body)) continue;
    if (!AUTO_CLIENT.test(m.body)) return m;
    finished ||= m;
  }
  return finished;
}

// Which way the client wants their weight to go: 'down', 'up', 'same', or null when the goal doesn't say.
// Goals from the welcome questions start with the choice, like "Lose fat: 6 kg by June". Others are typed freely.
export function weightGoal(goal) {
  const g = (goal || '').toLowerCase().replace(/’/g, "'");
  if (/\b(maintain|keep|stay|same)\b[^.,;]*\bweight\b|\bweight\b[^.,;]*\b(the same|stable|steady)\b|\b(without|not|don't want to|avoid) (losing|gaining|lose|gain|putting on|put on)\b[^.,;]*\b(weight|kg|kilos?)\b/.test(g)) return 'same';
  if (g.startsWith('lose fat')) return 'down';
  if (g.startsWith('build muscle')) return 'up';
  // "Add 20 kg to my deadlift" is about the bar, not the body.
  const body = g.split(/[.,;:]| and /).filter((x) => !/\b(squats?|deadlifts?|bench|press|lifts?|rows?|thrusts?|curls?|pull-?ups?|chin-?ups?|1rm|pb)\b/.test(x)).join('; ');
  const down = /\b(lose|losing|drop|shed)\b[^.,;]*\b(\d+ ?kg|kg|kilos?|weight|fat|pounds|lbs?)\b|\b(fat|weight) loss\b|\bslim/.test(body);
  const up = /\b(gain|gaining|put on|add)\b[^.,;]*\b(\d+ ?kg|kg|kilos?|weight|muscle|mass)\b|\b(build|building) (some |more )?muscle\b|\bbulk/.test(body);
  return down === up ? null : down ? 'down' : 'up';
}

// A set beats another when it is heavier, or the same weight for more reps.
export const beats = (a, b) => Number(a.kg) > Number(b.kg) || (Number(a.kg) === Number(b.kg) && Number(a.reps || 0) > Number(b.reps || 0));
export const pbGain = (pb, was) => (Number(pb.kg) > Number(was.kg) ? `${+(pb.kg - was.kg).toFixed(1)} kg` : `${pb.reps - (was.reps || 0)} rep${pb.reps - (was.reps || 0) === 1 ? '' : 's'}`);
export const setText = (s) => `${Number(s.kg)} kg${s.reps ? ` × ${s.reps}` : ''}`;

export function computeClient(p, data) {
  const t = todayISO(), from14 = addDays(t, -13), ws0 = weekStart(t);
  const ws = data.workouts.filter((w) => w.client_id === p.id);
  const logs = data.logs.filter((l) => l.client_id === p.id);
  const cis = data.checkins.filter((c) => c.client_id === p.id);
  const msgs = data.msgs.filter((m) => m.client_id === p.id);

  // Adherence parts (last 14 days)
  // Today's workout counts once it is done. Until midnight it isn't late.
  const due = ws.filter((w) => w.scheduled_on >= from14 && (w.scheduled_on < t || (w.scheduled_on === t && w.completed_at)));
  const done = due.filter((w) => w.completed_at);
  const dueIds = new Set(due.map((w) => w.id));
  const plannedSets = data.items.filter((i) => dueIds.has(i.workout_id)).reduce((a, i) => a + i.sets, 0);
  const loggedSets = logs.filter((l) => dueIds.has(l.workout_id)).length;
  const lastCi = cis[0];
  const ciAge = lastCi ? daysAgo(lastCi.created_at) : null;
  const lastFromClient = msgs.find((m) => m.sender_id === p.id);
  const ticks = data.ticks.filter((l) => l.client_id === p.id);
  const lastActive = maxTs(logs[0]?.done_at, ...ticks.map((l) => l.done_at), lastFromClient?.created_at, lastCi?.created_at, ws.map((w) => w.completed_at).filter(Boolean).sort().pop());
  const idle = lastActive ? daysAgo(lastActive) : null;
  const parts = [
    { key: 'workouts', label: 'Workouts done', w: 0.5, v: due.length ? done.length / due.length : null, detail: due.length ? `${done.length} of ${due.length}` : 'none planned' },
    { key: 'sets', label: 'Sets logged', w: 0.2, v: plannedSets ? Math.min(1, loggedSets / plannedSets) : null, detail: plannedSets ? `${loggedSets} of ${plannedSets}` : '–' },
    { key: 'checkin', label: 'Weekly check-in', w: 0.2, v: ciAge == null ? 0 : ciAge <= 8 ? 1 : ciAge <= 14 ? 0.5 : 0, detail: ciAge == null ? 'never' : ciAge === 0 ? 'today' : ago(ciAge) },
    { key: 'active', label: 'Active lately', w: 0.1, v: idle == null ? 0 : idle <= 3 ? 1 : idle <= 7 ? 0.5 : 0, detail: idle == null ? 'not yet' : idle === 0 ? 'today' : ago(idle) },
  ];
  const counted = parts.filter((x) => x.v != null);
  const wsum = counted.reduce((a, x) => a + x.w, 0);
  const isNew = !p.onboarded_at || daysAgo(p.created_at) < 4 && !ws.length;
  const score = isNew || !wsum || !due.length && !lastCi ? null : Math.round((100 * counted.reduce((a, x) => a + x.w * x.v, 0)) / wsum);

  // This week
  const thisWeek = ws.filter((w) => w.scheduled_on >= ws0 && w.scheduled_on <= addDays(ws0, 6));
  const weekDone = ws.filter((w) => w.completed_at && dayOf(w.completed_at) >= ws0).length;
  const weekPlanned = Math.max(thisWeek.length, weekDone);

  // Streak: weeks in a row with at least one finished workout
  const doneWeeks = new Set(ws.filter((w) => w.completed_at).map((w) => weekStart(dayOf(w.completed_at))));
  let streak = 0, wk = doneWeeks.has(ws0) ? ws0 : addDays(ws0, -7);
  while (doneWeeks.has(wk)) { streak++; wk = addDays(wk, -7); }

  // Volume this week vs last week
  const volNow = volume(logs, ws0, t), volPrev = volume(logs, addDays(ws0, -7), addDays(ws0, -1));

  // New personal bests in the last 7 days
  const cut = addDays(t, -6), best = {}, recentBest = {};
  for (const l of logs) {
    const ex = l.workout_items?.exercise, kg = Number(l.kg);
    if (!ex || !kg || !isLift(l)) continue;
    const bucket = dayOf(l.done_at) >= cut ? recentBest : best;
    const set = { kg, reps: l.reps, at: l.done_at };
    if (!bucket[ex] || beats(set, bucket[ex])) bucket[ex] = set;
  }
  const pbs = Object.entries(recentBest).filter(([ex, r]) => best[ex] && beats(r, best[ex]))
    .map(([exercise, r]) => ({ exercise, kg: r.kg, reps: r.reps, at: r.at, heavier: r.kg > best[exercise].kg, gain: pbGain(r, best[exercise]) }))
    .sort((a, b) => b.heavier - a.heavier);

  // Weight
  const weights = cis.filter((c) => c.weight_kg != null).map((c) => ({ kg: Number(c.weight_kg), at: c.created_at }));
  const startW = p.start_weight_kg != null ? Number(p.start_weight_kg) : weights[weights.length - 1]?.kg;
  const nowW = weights[0]?.kg;
  const sinceStart = nowW != null && startW != null ? +(nowW - startW).toFixed(1) : null;
  const last3 = weights.slice(0, 3).map((w) => w.kg);
  const way = weightGoal(p.goal);
  // Flat weight is only a problem for someone who wants it to change.
  const plateau = (way === 'down' || way === 'up') && last3.length === 3 && Math.max(...last3) - Math.min(...last3) < 0.4;

  const upcoming = ws.filter((w) => !w.completed_at && w.scheduled_on >= t && w.scheduled_on <= addDays(t, 7));
  const missed = ws.filter((w) => !w.completed_at && w.scheduled_on < t && w.scheduled_on >= addDays(t, -7));
  const pendingCheckins = cis.filter(toReview);
  const unanswered = waitingFor(p.id, msgs);

  // Food, for Ania: 'plan' when details came in without a plan, 'check' when they changed after it, 'quiet' when no meal was logged for 3 days.
  const food = data.foods?.find((f) => f.client_id === p.id), plan = data.plans?.find((f) => f.client_id === p.id);
  const foodNext = !food ? null : !plan ? 'plan' : new Date(food.updated_at) > new Date(plan.updated_at) ? 'check'
    : daysAgo(plan.updated_at) >= 4 && !data.meals.some((m) => m.client_id === p.id) ? 'quiet' : null;

  // The habit that needs a word from Ania: due at least 4 times in the last 7 days and done less than half of them.
  const habitSlip = habitWeek(data.habits.filter((h) => h.client_id === p.id), ticks).filter((x) => x.of >= 4 && x.done / x.of < 0.5)
    .sort((a, b) => a.done / a.of - b.done / b.of)[0] || null;

  // When Ania last wrote to them herself (not a message the app sent for her).
  const wrote = msgs.find((m) => m.sender_id !== p.id && !AUTO_COACH.test(m.body))?.created_at || null;

  // Reasons to look closer, whatever the score says. Most urgent first.
  const concerns = [], fresh = lastCi && ciAge <= 10;
  if (p.status === 'active' && p.onboarded_at) {
    if (idle != null && idle >= 5) concerns.push({ key: 'quiet', text: `Nothing logged for ${idle} days` });
    const trained = ws.some((w) => w.completed_at && dayOf(w.completed_at) >= addDays(t, -7));
    if (missed.length >= 3 || (missed.length === 2 && !trained)) concerns.push({ key: 'missed', text: `Missed ${missed.length} workouts in the last 7 days` });
    const low = fresh ? [['energy', lastCi.energy], ['sleep', lastCi.sleep]].filter(([, v]) => v && v <= 2) : [];
    if (low.length) { const x = low.map(([k, v]) => `${k} ${v}`).join(' and '); concerns.push({ key: 'low', text: `${x[0].toUpperCase()}${x.slice(1)} out of 5` }); }
    if (fresh && lastCi.adherence && lastCi.adherence <= 2) concerns.push({ key: 'plan', text: `Rated sticking to the plan ${lastCi.adherence} out of 5` });
    // Weight jumps around from day to day, so compare with a check-in 10 to 42 days earlier and ignore small changes.
    const now = fresh && lastCi.weight_kg != null ? weights[0] : null, days = (w) => (new Date(now.at) - new Date(w.at)) / 864e5;
    const then = now && weights.find((w) => days(w) >= 10 && days(w) <= 42), diff = then ? +(now.kg - then.kg).toFixed(1) : 0;
    if ((way === 'down' && diff >= 1.5) || (way === 'up' && diff <= -1.5)) concerns.push({ key: 'weight', text: `${diff > 0 ? 'Up' : 'Down'} ${Math.abs(diff)} kg in ${Math.round(days(then))} days, wants to ${way === 'down' ? 'lose' : 'gain'}` });
  }

  return { p, wrote, repeat: repeatWeek(ws), concerns, foodNext, habitSlip, score, parts, idle, lastActive, weekDone, weekPlanned, streak, volNow, volPrev, pbs, sinceStart, nowW, startW, way, plateau,
    upcoming, missed, pendingCheckins, unanswered, lastCi, ciAge, totalDone: ws.filter((w) => w.completed_at).length, isNew };
}

export const scoreBand = (s) => s == null ? { label: 'New', color: '#BBC8CF', soft: 'rgba(255,255,255,.12)' }
  : s >= 80 ? { label: 'On track', color: '#86E36C', soft: 'rgba(93,206,64,.18)' }
  : s >= 50 ? { label: 'Watch', color: '#F5C65B', soft: 'rgba(245,198,91,.18)' }
  : { label: 'At risk', color: '#FF8A8A', soft: 'rgba(255,138,138,.18)' };

// What Ania sees: someone with a reason to look closer is never "On track", however high the score.
export const bandOf = (s) => (s.concerns.length && (s.score == null || s.score >= 80) ? scoreBand(79) : scoreBand(s.score));

const chat = (id, text) => `#/coach/chat/${id}?text=${encodeURIComponent(text)}`;

// Insights for Ania: what to do next, most urgent first.
export function coachInsights(stats) {
  const out = [];
  for (const s of stats) {
    const { p } = s, n = first(p.full_name), why = (k) => s.concerns.find((c) => c.key === k)?.text;
    if (p.status !== 'active') continue;
    // Once Ania has written, a task rests for 3 days. It comes back if nothing changed.
    const resting = Boolean(s.wrote) && daysAgo(s.wrote) < 3;
    if (!p.onboarded_at) {
      if (daysAgo(p.created_at) >= 2 && !resting) out.push({ rank: 5, tone: 'plan', icon: 'clip', who: p, title: `${n} hasn’t filled in the welcome form`, short: 'Welcome form', detail: `Joined ${daysAgo(p.created_at)} days ago`, action: { label: 'Remind', href: chat(p.id, `Hi ${n}! Welcome aboard. When you get a minute, please fill in the short form in the app so I can plan your training.`) } });
      continue;
    }
    if (p.health_changed_at) out.push({ rank: 0, tone: 'risk', icon: 'bell', who: p, title: `${n} changed the injuries or health details`, short: 'Check injuries', detail: isNone(p.injuries) ? 'Now says: none' : `“${p.injuries.slice(0, 80)}${p.injuries.length > 80 ? '…' : ''}”`, action: { label: 'Check', href: `#/coach/client/${p.id}` } });
    for (const c of s.pendingCheckins) {
      if (changedAfter(c)) { out.push({ rank: 1, tone: 'plan', icon: 'clip', who: p, title: `${n} changed a check-in`, short: 'Changed check-in', detail: 'Changed after your feedback', action: { label: 'Review', href: `#/coach/checkin/${c.id}` } }); continue; }
      const age = daysAgo(c.created_at), worry = c === s.lastCi ? s.concerns.filter((x) => ['low', 'plan', 'weight'].includes(x.key)).map((x) => x.text).join(' · ') : '';
      out.push({ rank: worry || age >= 2 ? 1 : 3, tone: worry ? 'risk' : 'plan', icon: 'clip', who: p, title: `Review ${n}’s check-in`, short: 'Review check-in', detail: worry || (age ? `Waiting ${age} day${age > 1 ? 's' : ''}` : 'Sent today'), action: { label: 'Review', href: `#/coach/checkin/${c.id}` } });
    }
    if (s.unanswered && daysAgo(s.unanswered.created_at) >= 0) out.push({ rank: 2, tone: 'plan', icon: 'chat', who: p, title: `${n} is waiting for a reply`, short: 'Reply', detail: s.unanswered.body === PHOTO ? PHOTO : `“${s.unanswered.body.slice(0, 60)}${s.unanswered.body.length > 60 ? '…' : ''}”`, action: { label: 'Reply', href: `#/coach/chat/${p.id}` } });
    if (resting) { /* she is already in touch */ }
    else if (why('quiet')) out.push({ rank: 1, tone: 'risk', icon: 'bell', who: p, title: `${n} has gone quiet`, short: 'Gone quiet', detail: `${why('quiet')}${after(s.wrote, s.lastActive) ? ` · you wrote ${ago(daysAgo(s.wrote))}` : ''}`, action: { label: 'Nudge', href: chat(p.id, `Hey ${n}, missing you! How are things going? Even a 20-minute session this week keeps the momentum going. Want me to make it easier?`) } });
    else if (why('missed')) out.push({ rank: 1, tone: 'risk', icon: 'today', who: p, title: `${n} is missing workouts`, short: 'Missed workouts', detail: why('missed'), action: { label: 'Ask', href: chat(p.id, `Hi ${n}, I saw a few workouts didn’t happen this week. No stress! Shall I move them, or make them shorter?`) } });
    else if (s.score != null && s.score < 50) out.push({ rank: 2, tone: 'risk', icon: 'bell', who: p, title: `${n} is falling behind`, short: 'Falling behind', detail: `Score ${s.score} · ${s.parts[0].detail} workouts in 2 weeks`, action: { label: 'Check in', href: chat(p.id, `Hi ${n}, I noticed the last two weeks have been tough to fit in. What’s getting in the way? Let’s adjust the plan together.`) } });
    if (s.foodNext === 'check') out.push({ rank: 1, tone: 'risk', icon: 'bowl', who: p, title: `${n} changed the food details`, short: 'Check food details', detail: 'Check that the nutrition plan is still safe', action: { label: 'Check', href: `#/coach/client/${p.id}/food` } });
    if (s.foodNext === 'plan') out.push({ rank: 3, tone: 'plan', icon: 'bowl', who: p, title: `Plan ${n}’s food`, short: 'Plan food', detail: 'The food details are in', action: { label: 'Plan', href: `#/coach/client/${p.id}/food/edit` } });
    if (s.foodNext === 'quiet' && !resting) out.push({ rank: 5, tone: 'plan', icon: 'bowl', who: p, title: `${n} hasn’t logged meals lately`, short: 'No meals logged', detail: 'Nothing for 3 days', action: { label: 'Ask', href: chat(p.id, `Hi ${n}, how is the food plan going? If something in it doesn’t suit you, tell me and we’ll change it.`) } });
    if (s.habitSlip && !(s.idle >= 5) && !resting) { const { h, done, of } = s.habitSlip; out.push({ rank: 4, tone: 'plan', icon: 'bell', who: p, title: `${n} is slipping on ${h.name}`, short: `Habit: ${h.name}`, detail: `Done on ${done} of the last ${of} days`, action: { label: 'Nudge', href: chat(p.id, `Hi ${n}, how is “${h.name}” going? If the goal is too much right now, tell me and we’ll make it smaller.`) } }); }
    if (!s.upcoming.length) out.push({ rank: 3, tone: 'plan', icon: 'today', who: p, title: `Plan ${n}’s next workout`, short: 'Plan workouts', detail: 'Nothing scheduled for the next 7 days', action: s.repeat.from ? { label: 'Repeat', href: `#/coach/client/${p.id}/repeat/${s.repeat.week}` } : { label: 'Plan', href: `#/coach/client/${p.id}/new` } });
    for (const pb of s.pbs.filter((x) => !after(s.wrote, x.at)).slice(0, 1)) out.push({ rank: 4, tone: 'win', icon: 'trophy', who: p, title: `${n} set a new best`, short: 'New best', detail: `${pb.exercise}: ${setText(pb)} (+${pb.gain})`, action: { label: 'Celebrate', href: chat(p.id, `New personal best on ${pb.exercise}: ${setText(pb)}! That’s ${pb.gain} more than before. So proud of you 💪`) } });
    if (s.plateau && !after(s.wrote, s.lastCi.created_at)) out.push({ rank: 4, tone: 'plan', icon: 'trend', who: p, title: `${n}’s weight is flat`, short: 'Weight is flat', detail: `Wants to ${s.way === 'down' ? 'lose' : 'gain'} · same for 3 check-ins`, action: { label: 'Review plan', href: `#/coach/client/${p.id}` } });
    if (s.streak >= 4 && s.streak % 4 === 0 && s.weekDone > 0 && !(s.wrote && dayOf(s.wrote) >= weekStart())) out.push({ rank: 5, tone: 'win', icon: 'flame', who: p, title: `${n} is on a ${s.streak}-week streak`, short: `${s.streak}-week streak`, detail: 'Trained every week', action: { label: 'Celebrate', href: chat(p.id, `${s.streak} weeks in a row, ${n}! That consistency is what changes everything.`) } });
  }
  return out.sort((a, b) => a.rank - b.rank);
}

// Insights for a client about themselves.
export function clientInsights(s) {
  const out = [];
  const left = s.weekPlanned - s.weekDone;
  if (s.missed.length) out.push({ tone: 'risk', icon: 'today', title: `You missed ${s.missed[0].title}`, detail: 'It’s not too late: do it today', action: { label: 'Start', href: `#/me/workout/${s.missed[0].id}` } });
  if (s.ciAge == null || s.ciAge >= 7) out.push({ tone: 'plan', icon: 'clip', title: 'Your weekly check-in is due', detail: 'Weight, measurements and photos · 3 min', action: { label: 'Check in', href: '#/me/checkin' } });
  for (const pb of s.pbs.slice(0, 2)) out.push({ tone: 'win', icon: 'trophy', title: `New best: ${pb.exercise}`, detail: `${setText(pb)}, ${pb.gain} more than before`, action: { label: 'See progress', href: '#/me/progress' } });
  if (s.volPrev && s.volNow > s.volPrev) out.push({ tone: 'win', icon: 'trend', title: `You’ve lifted ${Math.round(((s.volNow - s.volPrev) / s.volPrev) * 100)}% more than last week`, detail: `${Math.round(s.volNow).toLocaleString()} kg moved so far`, action: { label: 'Progress', href: '#/me/progress' } });
  // Celebrate only a change they want, say it plainly when the goal isn't about weight, and stay quiet otherwise.
  const moved = s.sinceStart > 0 ? 'up' : 'down', wanted = s.way === moved;
  if (s.sinceStart && s.nowW != null && (wanted || !s.way)) out.push({ tone: wanted ? 'win' : 'plan', icon: 'scale', title: `${s.sinceStart < 0 ? 'Down' : 'Up'} ${Math.abs(s.sinceStart)} kg since you started`, detail: `From ${s.startW} kg to ${s.nowW} kg`, action: { label: 'Progress', href: '#/me/progress' } });
  if (left === 1) out.push({ tone: 'plan', icon: 'flame', title: 'One more workout to complete your week', detail: s.streak ? `Keep your ${s.streak}-week streak going` : 'Start a streak this week' });
  return out;
}

// One entry per client: the most urgent task first, the rest under it.
export function byClient(ins) {
  const people = new Map();
  for (const i of ins) people.has(i.who.id) ? people.get(i.who.id).also.push(i) : people.set(i.who.id, { ...i, also: [] });
  return [...people.values()];
}

// Which week to plan next, and the latest earlier week that has workouts to repeat.
export function repeatWeek(ws, week) {
  const now = weekStart(), early = [1, 2, 3].includes(new Date().getDay());
  week ||= early && !ws.some((w) => weekStart(w.scheduled_on) === now) ? now : addDays(now, 7);
  const last = ws.map((w) => w.scheduled_on).filter((d) => d < week && d >= addDays(week, -35)).sort().pop();
  return { week, from: last ? weekStart(last) : null };
}

// The load for next time, from what was really lifted. Only goes up when every planned set reached all its reps.
// Loads it can't read ("red band", "20-25 kg") and timed sets stay as they are.
export function nextLoad(item, logs) {
  const load = item.load || '', same = (why) => ({ load, why });
  if (!logs.length) return same('not done last time');
  if (item.track && item.track !== 'reps') return same('as last time');
  const reps = String(item.reps || '').match(/^\s*(\d+)(?:\s*[-–]\s*(\d+))?(?!\s*(?:\d|[-–]|s\b|sec|min|m\b))/i);
  const m = load.match(/\d+(?:[.,]\d+)?(?=\s*kg)/i), planned = m ? Number(m[0].replace(',', '.')) : null;
  if (!reps || (load.trim() && !m) || /\d\s*[-–]\s*\d/.test(load)) return same('as last time');
  const sets = logs.filter((l) => Number(l.kg) > 0 && l.reps != null);
  if (sets.length < item.sets) return same(sets.length ? 'not every set done' : 'as last time');
  const low = +reps[1], top = +(reps[2] || reps[1]), used = Math.min(...sets.map((l) => Number(l.kg)));
  const write = (kg) => (m ? load.replace(m[0], String(kg)) : `${kg} kg`);
  if (sets.every((l) => l.reps >= top)) {
    if (planned && used < planned) return { load: write(used), why: `lifted ${used} kg, not ${planned}` };
    return { load: write(+(used + (used >= 20 ? 2.5 : used >= 10 ? 2 : 1)).toFixed(2)), why: `all reps done at ${used} kg` };
  }
  if (planned && used < planned) return { load: write(used), why: `lifted ${used} kg, not ${planned}` };
  return same(sets.some((l) => l.reps < low) ? 'some reps were short' : 'reps still growing');
}
