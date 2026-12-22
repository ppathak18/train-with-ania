// Phone notifications: turning them on or off for this phone, and the card that does it.
import { html, toast, icon } from './ui.js';
import { sb, state, go, q } from './state.js';
import { SUPABASE_URL } from './config.js';

const me = () => state.profile;
const isIphone = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const able = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ } } };

const current = async () => (able() ? (await (await navigator.serviceWorker.getRegistration('./'))?.pushManager.getSubscription()) || null : null);

// 'on' | 'off' | 'blocked' | 'install' (iPhone: add to the Home Screen first) | 'none'
async function status() {
  if (!able()) return isIphone() && !installed() ? 'install' : 'none';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && store.get('push') === me().id && await current() ? 'on' : 'off';
}

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const same = (a, b) => a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

async function save(sub) {
  const { endpoint, keys } = sub.toJSON();
  await q(sb.rpc('save_push', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }));
  store.set('push', me().id); store.set('pushsaved', String(Date.now()));
}

async function turnOn() {
  // Ask first: iPhones only allow the question straight after a tap.
  if (await Notification.requestPermission() !== 'granted') return false;
  const r = await fetch(SUPABASE_URL + '/functions/v1/push').catch(() => null);
  if (!r?.ok) throw new Error('Notifications couldn’t be turned on. Please try again later.');
  const key = bytes((await r.json()).key);
  await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await save(sub);
  await sb.rpc('test_push');
  return true;
}

// Also used when signing out, so the next person on this phone never sees someone else's.
export async function turnOff() {
  store.set('push', null);
  try {
    const sub = await current();
    if (!sub) return;
    await Promise.allSettled([sb.rpc('remove_push', { p_endpoint: sub.endpoint }), sub.unsubscribe()]);
  } catch (e) { console.warn(e); }
}

// Phones sometimes change their address, so send it again once a day.
export async function keepPush() {
  try {
    // Someone else signed in here after the last person's session ran out: stop that person's notifications.
    if (store.get('push') && store.get('push') !== me()?.id) return void await turnOff();
    if (!able() || Notification.permission !== 'granted' || store.get('push') !== me()?.id || Date.now() - Number(store.get('pushsaved') || 0) < 86400000) return;
    const sub = await current();
    if (sub) await save(sub); else store.set('push', null);
  } catch (e) { console.warn(e); }
}

// ── The card in Settings and Your details ──
const what = () => (me().role === 'coach' ? 'When a client writes or sends a check-in' : 'New workouts, messages and check-in replies');
const steps = () => html`<ol class="steps"><li>Tap <b>Share</b> in Safari, then <b>Add to Home Screen</b></li><li>Open <b>Ania</b> from your Home Screen and sign in</li><li>Come back here and turn notifications on</li></ol>`;
const line = (s) => ({
  on: 'On for this phone', off: what(), install: 'On iPhone, first add the app to your Home Screen:',
  blocked: 'Blocked. Allow notifications for this app in your phone’s settings, then come back.', none: 'This browser can’t show notifications. Try Chrome, or Safari on a newer iPhone.',
}[s]);
const inside = (s) => html`<div class="row"><span class="ic-wrap">${icon.bell()}</span><div class="grow"><div class="t">Notifications</div><div class="s">${line(s)}</div></div>
    ${s === 'on' || s === 'off' ? html`<button class="chip" type="button" data-act="push" aria-label="${s === 'on' ? 'Turn notifications off' : 'Turn notifications on'}">${s === 'on' ? 'Turn off' : 'Turn on'}</button>` : ''}</div>
  ${s === 'install' ? steps() : ''}
  ${s === 'on' && me().role === 'client' ? html`<div class="row"><div class="grow"><div class="t">Morning reminder</div><div class="s">At 8:00 when you have a workout or check-in due</div></div>
    <button class="chip" type="button" data-act="reminders" aria-label="${me().reminders === false ? 'Turn morning reminders on' : 'Turn morning reminders off'}">${me().reminders === false ? 'Turn on' : 'Turn off'}</button></div>` : ''}`;
export const pushCard = () => html`<div class="card" data-push></div>`;
let jump = false; // "Show me how" goes straight to the steps
export async function fillPush() {
  const s = await status(), el = document.querySelector('[data-push]');
  if (!el) return;
  el.innerHTML = String(inside(s));
  if (jump) { jump = false; el.scrollIntoView({ block: 'center' }); }
}

const busy = async (el, fn) => { if (el.disabled) return; el.disabled = true; try { await fn(); } finally { el.disabled = false; } };
export const pushHandlers = {
  push: (el) => busy(el, async () => {
    if (await status() === 'on') { await turnOff(); toast('Notifications are off on this phone'); } else if (await turnOn()) toast('Notifications are on');
    await fillPush();
  }),
  reminders: (el) => busy(el, async () => {
    const on = me().reminders === false;
    state.profile = await q(sb.from('profiles').update({ reminders: on }).eq('id', me().id).select().single());
    await fillPush(); toast(on ? 'Morning reminders are on' : 'Morning reminders are off');
  }),
};

// ── The question on Today, until it is answered ──
export const pushAsk = () => html`<div data-ask hidden></div>`;
export async function fillAsk() {
  const s = await status(), el = document.querySelector('[data-ask]');
  if (!el || store.get('pushask') === me().id || (s !== 'off' && s !== 'install')) return;
  el.innerHTML = String(html`<div class="card pad ask"><div style="display:flex;gap:14px"><span class="ic-wrap">${icon.bell()}</span><div class="grow"><div class="t">${me().role === 'coach' ? 'Know when a client needs you' : 'Never miss a workout'}</div>
    <div class="s">${me().role === 'coach' ? 'Get a notification when a client writes or sends a check-in.' : 'Get a notification when Ania plans a workout or replies.'}</div></div></div>
    <div class="btns"><button class="btn ghost" type="button" data-act="pushlater">Not now</button><button class="btn primary" type="button" data-act="pushyes">${s === 'install' ? 'Show me how' : 'Turn on'}</button></div></div>`);
  el.hidden = false;
}
const answered = () => { store.set('pushask', me().id); const el = document.querySelector('[data-ask]'); if (el) el.hidden = true; };
export const askHandlers = {
  pushlater: answered,
  async pushyes() {
    if (await status() === 'install') { jump = true; return go(me().role === 'coach' ? '#/coach/settings' : '#/me/profile'); }
    if (await turnOn()) toast('Notifications are on');
    answered();
  },
};
