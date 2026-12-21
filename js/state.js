import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const configured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// The signed-in person's profile row (or null).
export const state = { profile: null, coach: null };

export const go = (hash) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };

// Throw on Supabase errors so callers can show them.
export async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

export async function loadProfile() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { state.profile = null; return null; }
  state.profile = await q(sb.from('profiles').select('*').eq('id', session.user.id).single());
  if (state.profile.role === 'client' && !state.coach) {
    state.coach = (await q(sb.from('profiles').select('id, full_name').eq('role', 'coach').limit(1)))[0] || null;
  }
  return state.profile;
}

const urlCache = new Map();
export async function photoUrl(path) {
  if (!path) return null;
  if (urlCache.has(path)) return urlCache.get(path);
  const { data } = await sb.storage.from('checkins').createSignedUrl(path, 3600);
  const u = data?.signedUrl || null;
  urlCache.set(path, u);
  return u;
}
