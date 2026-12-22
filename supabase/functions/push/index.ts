// Train with Ania · sends phone notifications.
// Deploy in Supabase: Edge Functions › name it "push" › turn OFF "Verify JWT" (the database signs its calls with its own secret).
// GET gives the app the public key. POST { people, title, body, url, tag } is only for the database.
// The signing keys are made on first use and kept in push_config, which nobody signed in to the app can read.
const API = Deno.env.get('SUPABASE_URL') + '/rest/v1/';
const KEY = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const CORS = { 'access-control-allow-origin': '*' };
const SITE = 'https://ppathak18.github.io/train-with-ania/'; // push services ask who is sending

async function db(path, init = {}) {
  const headers = { apikey: KEY, 'content-type': 'application/json', prefer: 'return=representation' };
  if (KEY.startsWith('eyJ')) headers.authorization = 'Bearer ' + KEY; // older style of key
  const r = await fetch(API + path, { ...init, headers });
  if (!r.ok) throw new Error(`database ${r.status}: ${await r.text()}`);
  return r.json();
}

const utf8 = (s) => new TextEncoder().encode(s);
export const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
const EC = { name: 'ECDH', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', namedCurve: 'P-256' };

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

// Encrypts for one phone (RFC 8291), so Apple, Google and Mozilla only pass on what they can't read.
export async function encrypt(text, p256dh, auth, own, salt = crypto.getRandomValues(new Uint8Array(16))) {
  own ||= await crypto.subtle.generateKey(EC, true, ['deriveBits']);
  const theirs = unb64(p256dh), mine = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, EC, false, []) }, own.privateKey, 256));
  const ikm = await hkdf(unb64(auth), shared, join(utf8('WebPush: info\0'), theirs, mine), 32);
  const aes = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, join(utf8(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body);
}

async function config() {
  let [c] = await db('push_config?id=eq.1');
  if (!c) throw new Error('push_config is empty: run the database file first');
  if (!c.public_key) {
    const k = await crypto.subtle.generateKey(SIGN, true, ['sign']);
    // Only the first of two calls at once gets to save its keys.
    await db('push_config?id=eq.1&public_key=is.null', { method: 'PATCH', body: JSON.stringify({ public_key: b64(await crypto.subtle.exportKey('raw', k.publicKey)), private_key: await crypto.subtle.exportKey('jwk', k.privateKey) }) });
    [c] = await db('push_config?id=eq.1');
  }
  return c;
}

async function send(sub, text, c, key) {
  const head = b64(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + b64(utf8(JSON.stringify({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE })));
  const sig = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(head)));
  const r = await fetch(sub.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), body: await encrypt(text, sub.p256dh, sub.auth),
    headers: { authorization: `vapid t=${head}.${sig}, k=${c.public_key}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' } });
  await r.body?.cancel();
  if (r.status === 404 || r.status === 410) await db('push_subs?id=eq.' + sub.id, { method: 'DELETE' }); // the phone turned them off
  else if (!r.ok) console.error('push service said', r.status, new URL(sub.endpoint).host);
  return r.ok;
}

export async function handle(req) {
  try {
    const c = await config();
    if (req.method === 'GET') return Response.json({ key: c.public_key }, { headers: CORS });
    if (req.method !== 'POST' || req.headers.get('x-push-secret') !== c.secret) return new Response('No', { status: 401 });
    const { people, title, body, url, tag } = await req.json();
    const subs = await db(`push_subs?person_id=in.(${people.map(encodeURIComponent).join(',')})`);
    const key = await crypto.subtle.importKey('jwk', c.private_key, SIGN, false, ['sign']);
    const done = await Promise.allSettled(subs.map((s) => send(s, JSON.stringify({ title, body, url, tag }), c, key)));
    for (const d of done) if (d.status === 'rejected') console.error(d.reason?.message);
    return Response.json({ sent: done.filter((d) => d.value).length, of: subs.length });
  } catch (e) { console.error(e.message); return new Response('Something went wrong', { status: 500, headers: CORS }); }
}
Deno.serve(handle);
