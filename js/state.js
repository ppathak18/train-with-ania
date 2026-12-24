import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { keepMe, keptMe, forgetKept, noSignal } from './offline.js';

// Email links land here with their result in the address. Read it before Supabase clears it.
const fromLink = new URLSearchParams(location.hash.slice(1));
export const link = {
  recovery: fromLink.get('type') === 'recovery' && fromLink.has('access_token'),
  failed: fromLink.has('error') || fromLink.has('error_code'),
};

export const configured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
// Without signal, phones only say "Load failed" or "Failed to fetch". Say it so people know what to do.
const plainFetch = async (...a) => {
  try { return await fetch(...a); }
  catch (e) { throw e.name === 'TypeError' ? new TypeError('No connection. Check your signal and try again.') : e; }
};
export const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { fetch: plainFetch } }) : null;

// The signed-in person's profile row (or null). offline: the app was opened without signal, so the profile is the small copy on this phone.
export const state = { profile: null, coach: null, offline: false };

export const go = (hash) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };

// Throw on Supabase errors so callers can show them.
export async function q(promise) {
  const { data, error } = await promise;
  if (error) { if (error.message) error.message = error.message.replace(/^TypeError: /, ''); throw error; }
  return data;
}

// The database returns at most 1000 rows at a time, so read long lists page by page.
// make() must build a fresh query with a fixed order each time.
const PAGE = 1000;
export async function qAll(make) {
  const page = (n) => q(make().range(n * PAGE, (n + 1) * PAGE - 1));
  const rows = await page(0);
  let last = rows.length, n = 1;
  while (last === PAGE) {
    const more = await Promise.all([0, 1, 2, 3].map((i) => page(n + i)));
    for (const m of more) { rows.push(...m); last = m.length; if (last < PAGE) break; }
    n += 4;
  }
  return rows;
}

export async function loadProfile() {
  const copy = keptMe();
  const useCopy = () => { state.offline = true; state.profile = copy; return copy; };
  if (copy && !navigator.onLine) return useCopy();
  const real = readProfile();
  if (!copy) return real;
  // With hardly any signal, signing in again can take half a minute. Don't make someone in a gym wait for it.
  real.catch(() => {});
  try {
    if (await Promise.race([real, new Promise((r) => setTimeout(r, 6000, 'slow'))]) !== 'slow') return state.profile;
    real.then(() => window.dispatchEvent(new Event('online')), () => {}); // it arrived after all
    return useCopy();
  } catch (e) { if (noSignal(e)) return useCopy(); throw e; }
}
async function readProfile() {
  const { data: { session }, error } = await sb.auth.getSession();
  if (!session && error && noSignal(error)) throw error;
  if (!session) { state.profile = null; state.offline = false; forgetKept(); return null; }
  state.profile = await q(sb.from('profiles').select('*').eq('id', session.user.id).single());
  if (state.profile.role === 'client' && !state.coach) {
    state.coach = (await q(sb.from('profiles').select('id, full_name, avatar_path').eq('role', 'coach').limit(1)))[0] || null;
  }
  seePeople([state.profile, state.coach]);
  state.offline = false;
  keepMe(state.profile);
  return state.profile;
}

// Photo links from Supabase work for an hour, so ask for a new one a little before that.
const FRESH = 50 * 60000;
const urlCache = new Map();
export const forgetPhotos = () => { urlCache.clear(); pics.clear(); };
const cached = (path) => { const c = urlCache.get(path); return c && Date.now() - c.at < FRESH ? c.u : null; };
export async function photoUrl(path, box = 'checkins') {
  if (!path) return null;
  if (cached(path)) return cached(path);
  const { data } = await sb.storage.from(box).createSignedUrl(path, 3600);
  const u = data?.signedUrl || null;
  if (u) urlCache.set(path, { u, at: Date.now() });
  return u;
}

// Many links in one request. Returns { path: link }; a photo that can't be opened is left out.
export async function photoUrls(paths, box) {
  const need = [...new Set(paths)].filter((p) => p && !cached(p));
  if (need.length) {
    const { data } = await sb.storage.from(box).createSignedUrls(need, 3600);
    for (const d of data || []) if (d.signedUrl) urlCache.set(d.path, { u: d.signedUrl, at: Date.now() });
  }
  return Object.fromEntries(paths.map((p) => [p, cached(p)]).filter(([, u]) => u));
}

// Deletes every file a person has in one photo box.
export async function emptyFolder(name, id) {
  const box = sb.storage.from(name);
  for (let left = 200; left > 0; left--) {
    const files = await q(box.list(id, { limit: 100 }));
    if (!files.length) break;
    const gone = await q(box.remove(files.map((x) => `${id}/${x.name}`)));
    if (!gone?.length) throw new Error('The photos couldn’t be deleted. Please try again.');
  }
  forgetPhotos();
}

// ── profile pictures ──
// Remember who has one, so avatar() can show it anywhere with just the person's id.
const pics = new Map();
export const seePeople = (rows) => { for (const p of rows) if (p) p.avatar_path ? pics.set(p.id, p.avatar_path) : pics.delete(p.id); return rows; };
export const picOf = (id) => { const path = pics.get(id); return path ? { path, url: cached('pic:' + path) } : null; };
let picTimer;
export function fillPics() {
  clearTimeout(picTimer);
  picTimer = setTimeout(async () => {
    const imgs = [...document.querySelectorAll('img[data-pic]:not([src])')];
    const need = [...new Set(imgs.map((i) => i.dataset.pic))].filter((p) => !cached('pic:' + p));
    if (need.length) {
      const { data } = await sb.storage.from('avatars').createSignedUrls(need, 3600).catch(() => ({}));
      for (const d of data || []) if (d.signedUrl) urlCache.set('pic:' + d.path, { u: d.signedUrl, at: Date.now() });
    }
    for (const i of imgs) { const u = cached('pic:' + i.dataset.pic); if (u) i.src = u; }
  }, 0);
}
// A picture that won't load leaves the initials showing.
document.addEventListener('error', (e) => { const i = e.target; if (i.matches?.('img[data-pic]')) { urlCache.delete('pic:' + i.dataset.pic); i.removeAttribute('src'); } }, true);
