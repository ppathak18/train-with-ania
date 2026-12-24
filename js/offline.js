// Working without signal. Ticks are written to this phone first and sent as soon as there is a connection.
// It also keeps the next workouts here, so one can be opened in a gym with no signal.
import { sb, state } from './state.js';

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked: it still works until the app closes */ } },
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const noSignal = (e) => !navigator.onLine || /No connection|AuthRetryableFetchError/.test(`${e?.name} ${e?.message}`);

// ── ticks waiting to be sent ──
// One entry per set, habit day or finished workout, so changing your mind replaces the earlier tick.
let owner = null, box = {}, n = 0, running = null, again = false, timer = null;
const listeners = new Set();
const id = () => state.profile?.id;
function open() {
  if (owner === id()) return;
  owner = id() || null;
  box = (owner && store.get('box:' + owner)) || {};
  n = Math.max(0, ...Object.values(box).map((o) => o.n));
}
const save = () => store.set('box:' + owner, Object.keys(box).length ? box : null);
const tell = (refused) => listeners.forEach((fn) => fn(refused));

export const waiting = () => { open(); return Object.values(box); };
// fn(refused) runs after every change; refused is { op, message } when the database said no for good.
export function onBox(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function put(key, op) {
  open();
  box[key] = { ...op, n: ++n };
  save(); tell(); send();
}

const jobs = {
  set: (o) => (o.row ? sb.from('set_logs').upsert(o.row, { onConflict: 'item_id,set_no' }) : sb.from('set_logs').delete().eq('item_id', o.item).eq('set_no', o.no)),
  habit: (o) => (o.on ? sb.from('habit_logs').upsert(o.row, { onConflict: 'habit_id,day', ignoreDuplicates: true }) : sb.from('habit_logs').delete().eq('habit_id', o.row.habit_id).eq('day', o.row.day)),
  finish: (o) => sb.from('workouts').update({ completed_at: o.at }).eq('id', o.workout),
};
// Only a clear "no" from the database (wrong value, or no longer allowed) drops a tick. Anything else is tried again.
const forGood = (e) => /^(22|23|42501|P0001)/.test(e?.code || '');

async function one(key) {
  const o = box[key], me = owner;
  const { error } = await Promise.resolve(jobs[o.kind](o)).catch((e) => ({ error: e }));
  if (owner !== me) return true;
  if (error && !forGood(error)) return false;
  if (box[key]?.n === o.n) { delete box[key]; save(); }
  tell(error ? { op: o, message: error.message } : null);
  return true;
}
async function run() {
  open();
  if (!owner || !Object.keys(box).length) return;
  if (!navigator.onLine) return;
  // Signed out in the background: keep everything until they sign in again.
  if (!(await sb.auth.getSession()).data?.session) return;
  const keys = (kind) => Object.keys(box).filter((k) => (box[k].kind === 'finish') === kind);
  const sent = await Promise.all(keys(false).map(one));
  if (sent.every(Boolean)) await Promise.all(keys(true).map(one)); // a workout is finished after its sets
}
export function send() {
  clearTimeout(timer);
  if (running) { again = true; return running; }
  running = run().catch((e) => console.warn(e)).finally(() => {
    running = null;
    if (again) { again = false; send(); } else if (waiting().length) timer = setTimeout(send, 15000);
  });
  return running;
}
// Give ticks a moment to arrive before showing a page that counts them.
export async function settle(ms = 4000) {
  const end = Date.now() + ms;
  for (let i = 0; i < 3 && waiting().length && navigator.onLine && Date.now() < end; i++) await Promise.race([send(), wait(end - Date.now())]);
  return !waiting().length;
}
window.addEventListener('online', () => send());
document.addEventListener('visibilitychange', () => { if (!document.hidden) send(); });

// The logged sets of a workout as this phone knows them: what the database has, plus what is still waiting.
export function withWaiting(workoutId, logs) {
  const out = [...logs];
  for (const o of waiting()) {
    if (o.kind !== 'set' || o.workout !== workoutId) continue;
    const i = out.findIndex((l) => l.item_id === o.item && l.set_no === o.no);
    if (i >= 0) out.splice(i, 1);
    if (o.row) out.push(o.row);
  }
  return out;
}

// ── copies for opening the app without signal ──
const KEEP = 3;
const kept = () => store.get('kept') || {};
// Only what is needed to open a workout: no goal, weight, injuries or email.
export function keepMe(p) {
  if (p.role !== 'client' || !p.onboarded_at) return store.set('kept', null);
  const k = kept();
  store.set('kept', { me: { id: p.id, full_name: p.full_name, role: p.role, onboarded_at: p.onboarded_at, consent_health_at: p.consent_health_at, consent_version: p.consent_version }, workouts: k.me?.id === p.id ? k.workouts || {} : {} });
}
export const keptMe = () => kept().me || null;
export const keptWorkout = (wid) => { const k = kept(); return k.me && (!id() || k.me.id === id()) ? k.workouts?.[wid] || null : null; };
export const keptWorkouts = () => Object.values(kept().workouts || {}).filter((x) => !x.w.completed_at).sort((a, b) => a.w.scheduled_on.localeCompare(b.w.scheduled_on));
export function keepWorkout(data) {
  const k = kept();
  if (!k.me || k.me.id !== id()) return;
  const all = { ...k.workouts, [data.w.id]: { ...data, at: Date.now() } };
  const newest = Object.values(all).sort((a, b) => b.at - a.at).slice(0, KEEP);
  store.set('kept', { ...k, workouts: Object.fromEntries(newest.map((x) => [x.w.id, x])) });
}
export const forgetKept = () => { store.set('kept', null); store.set('checkin', null); };

// ── a check-in that isn't sent yet ──
// Kept for two days, so a call or a look at another page doesn't lose it. Photos aren't kept.
export const checkinDraft = () => { const d = store.get('checkin'); return d && d.by === id() && Date.now() - d.at < 2 * 864e5 ? d.a : null; };
export const keepCheckin = (a) => store.set('checkin', a && { by: id(), at: Date.now(), a });
export function forgetAll() { open(); if (owner) store.set('box:' + owner, null); box = {}; forgetKept(); }

// Ask for the real thing, but use the copy on this phone when there is no signal or it takes too long.
export async function orKept(ask, copy, ms = 6000) {
  if (copy && (state.offline || !navigator.onLine)) return copy;
  const real = ask();
  if (!copy) return real;
  real.catch(() => {});
  try { return (await Promise.race([real, wait(ms)])) || copy; } catch (e) { if (noSignal(e)) return copy; throw e; }
}

// ── the app's own files ──
// The service worker keeps the files this page is using, so the app opens without signal.
export async function keepFiles() {
  if (!navigator.serviceWorker || !navigator.onLine) return;
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
    const reg = await navigator.serviceWorker.ready;
    const used = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith('https://esm.sh/') || (u.startsWith(location.origin) && /\.(js|css|woff2|png|webp)(\?|$)/.test(u)));
    const icons = ['today', 'dumbbell', 'timer', 'bowl', 'trend', 'clip', 'chat', 'trophy'].map((x) => new URL(`assets/icons/${x}.png`, location.href).href);
    const v = document.querySelector('script[type=module][src*="v="]')?.src.match(/v=(\w+)/)?.[1];
    if (v) reg.active?.postMessage({ keep: [...new Set([...used, ...icons])], v });
  } catch (e) { console.warn(e); }
}
