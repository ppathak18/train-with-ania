import { html, mount, loading, toast, formData, num, waNumber, back, startVisit, thisVisit } from './ui.js';
import { sb, state, link, configured, go, q, loadProfile, forgetPhotos } from './state.js';
import * as client from './client.js';
import * as coach from './coach.js';
import { onboarding } from './onboarding.js';
import { pwField, pictureCard, pictureHandlers, passwordPage } from './account.js';
import { pushCard, pushHandlers, fillPush, turnOff, keepPush } from './push.js';
import { send, settle, noSignal, forgetKept, keepFiles } from './offline.js';
import { privacyPage, consentPage, deletePage, needsConsent, privacyCard, togglePhotos, toggleAi } from './privacy.js';

// ── auth & profile screens ──

function welcome() {
  mount(html`<div class="page notabs welcome">
    <div class="shot"><h1>Train <br><span>with Ania</span></h1><p>Your workouts, check-ins and coach, in one place.</p></div>
    <form data-form="login" class="card pad" style="display:flex;flex-direction:column;gap:14px">
      <label class="field"><span>Email</span><input class="in" name="email" type="email" autocomplete="email" required></label>
      ${pwField('Password')}
      <p class="err" id="err" role="alert">${link.failed ? 'That email link has expired or was already used. Try signing in, or tap Forgot password for a new link.' : ''}</p>
      <button class="btn primary" type="submit">Sign in</button>
      <button class="link" type="button" data-act="forgot" style="align-self:center">Forgot password?</button>
    </form>
    <a class="btn ghost" href="#/signup">I'm new: join with a code</a>
  </div>`, {
    async login(f) {
      const d = formData(f), err = f.querySelector('#err');
      err.textContent = '';
      const { error } = await sb.auth.signInWithPassword({ email: d.email.trim(), password: d.password });
      if (error) { err.textContent = error.message === 'Invalid login credentials' ? 'That email and password don’t match.' : error.message; return; }
      route();
    },
    async forgot(el) {
      const email = el.form.email.value.trim();
      const err = el.form.querySelector('#err');
      if (!email) { err.textContent = 'Type your email above first.'; return; }
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); // no #page here: the app opens the new-password screen itself
      err.textContent = '';
      toast(error ? error.message : 'Check your email for a reset link.');
    },
  });
}

function signup() {
  const code = new URLSearchParams(location.hash.split('?')[1] || '').get('code') || '';
  mount(html`<div class="page notabs">
    ${back('#/', 'Sign in')}
    <div><h1 class="sm">Join Ania’s coaching</h1>
    <p class="s" style="margin:6px 0 0">Ania gave you a join code or an invite link.</p></div>
    <form data-form="signup" class="card pad" style="display:flex;flex-direction:column;gap:14px">
      <label class="field"><span>Your name</span><input class="in" name="full_name" autocomplete="name" required></label>
      <label class="field"><span>Email</span><input class="in" name="email" type="email" autocomplete="email" required></label>
      ${pwField('Password (8 or more characters)', { auto: 'new-password', min: 8 })}
      <label class="field"><span>Join code</span><input class="in" name="join_code" value="${code}" autocapitalize="characters" style="text-transform:uppercase"></label>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Create account</button>
      <a class="link" href="#/privacy" style="align-self:center">How your data is used</a>
    </form>
  </div>`, {
    async signup(f) {
      const d = formData(f), err = f.querySelector('#err');
      err.textContent = '';
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        if (d.join_code) {
          const ok = await q(sb.rpc('check_join_code', { code: d.join_code }));
          if (!ok) { err.textContent = 'That join code doesn’t match. Check it with Ania.'; return; }
        }
        const { data, error } = await sb.auth.signUp({
          email: d.email.trim(), password: d.password,
          options: { data: { full_name: d.full_name.trim(), join_code: d.join_code.trim() }, emailRedirectTo: location.origin + location.pathname },
        });
        if (error) {
          err.textContent = /database error/i.test(error.message) ? 'That join code doesn’t match. Check it with Ania.' : error.message;
          return;
        }
        if (!data.session) {
          mount(html`<div class="page notabs" style="padding-top:120px"><h1 class="sm">Check your email</h1>
            <p class="t" style="margin:0">We sent a link to <b>${d.email}</b>. Open it on this phone to finish joining.</p>
            <a class="btn ghost" href="#/">Back to sign in</a></div>`);
          return;
        }
        route();
      } catch (e) { err.textContent = e.message; } finally { btn.disabled = false; }
    },
  });
}

async function newPassword() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    link.recovery = false;
    return mount(html`<div class="page notabs" style="padding-top:100px"><h1 class="sm">This link has expired</h1>
      <p class="t" style="margin:0">Go to sign in, type your email and tap “Forgot password?” to get a new one.</p>
      <a class="btn primary" href="#/">Go to sign in</a></div>`);
  }
  mount(html`<div class="page notabs" style="padding-top:100px">
    <h1 class="sm">Choose a new password</h1>
    <form data-form="save" class="card pad" style="display:flex;flex-direction:column;gap:14px">
      ${pwField('New password (8 or more characters)', { auto: 'new-password', min: 8 })}
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Save password</button>
    </form></div>`, {
    async save(f) {
      const { error } = await sb.auth.updateUser({ password: formData(f).password });
      if (error) { f.querySelector('#err').textContent = error.message; return; }
      link.recovery = false; toast('Password saved'); go('#/');
    },
  });
}

const diets = ['Vegetarian', 'Eggetarian', 'Non-vegetarian', 'Vegan'];
export function profileForm(first) {
  const p = state.profile;
  mount(html`<div class="page notabs">
    ${first ? '' : back('#/me', 'Today')}
    <div><h1 class="sm">${first ? 'Tell Ania about you' : 'Your details'}</h1>
    <p class="s" style="margin:6px 0 0">Ania uses this to plan your training. Other clients never see it.</p></div>
    ${first ? '' : pictureCard()}
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px">
      <div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        <label class="field"><span>Name</span><input class="in" name="full_name" value="${p.full_name}" required></label>
        <label class="field"><span>Phone with country code, like +31 (for WhatsApp)</span><input class="in" name="phone" type="tel" value="${p.phone || ''}"></label>
        <label class="field"><span>Your main goal</span><textarea class="in" name="goal" required placeholder="For example: lose 6 kg by June, or my first pull-up">${p.goal || ''}</textarea></label>
        <div class="grid2">
          <label class="field"><span>Height (cm)</span><input class="in" name="height_cm" inputmode="decimal" value="${p.height_cm ?? ''}"></label>
          <label class="field"><span>Weight now (kg)</span><input class="in" name="start_weight_kg" inputmode="decimal" value="${p.start_weight_kg ?? ''}"></label>
        </div>
        <label class="field"><span>Food preference</span><select class="in" name="diet_pref">
          ${diets.map((d) => html`<option ${p.diet_pref === d ? 'selected' : ''}>${d}</option>`)}</select></label>
        <label class="field"><span>Injuries or health conditions</span><textarea class="in" name="injuries" placeholder="Anything Ania should work around. Write “none” if nothing.">${p.injuries || ''}</textarea></label>
        <label class="field"><span>Days and times you can train</span><input class="in" name="training_days" value="${p.training_days || ''}" placeholder="For example: Mon, Wed, Sat evenings"></label>
      </div>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">${first ? 'Start training' : 'Save'}</button>
      ${first ? '' : html`<div>${pushCard()}</div><div><h2 class="sh">Sign-in</h2><div class="card"><a class="row" href="#/password"><div class="grow"><div class="t">Change password</div><div class="s">${p.email}</div></div></a></div></div>`}
      ${first ? '' : privacyCard()}
      ${first ? '' : html`<button class="btn danger" type="button" data-act="signout">Sign out</button>`}
    </form></div>`, {
    async save(f) {
      const d = formData(f), err = f.querySelector('#err');
      const h = num(d.height_cm), w = num(d.start_weight_kg);
      err.textContent = d.phone.trim() && !waNumber(d.phone) ? 'Start your phone number with the country code, for example +31 6 1234 5678.'
        : h !== null && !(h >= 100 && h <= 250) ? 'Height looks off: enter it in cm, for example 170.'
        : w !== null && !(w >= 25 && w <= 350) ? 'Weight looks off: enter it in kg, for example 65.' : '';
      if (err.textContent) return;
      try {
        state.profile = await q(sb.from('profiles').update({
          full_name: d.full_name.trim(), phone: d.phone.trim() || null, goal: d.goal.trim(),
          height_cm: h, start_weight_kg: w, diet_pref: d.diet_pref,
          injuries: d.injuries.trim() || null, training_days: d.training_days.trim() || null,
          onboarded_at: p.onboarded_at || new Date().toISOString(),
        }).eq('id', p.id).select().single());
        toast('Saved'); go('#/me');
      } catch (e) { f.querySelector('#err').textContent = e.message; }
    },
    ...pictureHandlers,
    ...pushHandlers,
    async ai(el) { if (await toggleAi()) el.closest('[data-privacy]').outerHTML = String(privacyCard()); },
    async photos(el) { if (await togglePhotos()) el.closest('[data-privacy]').outerHTML = String(privacyCard()); },
    signout,
  });
  if (!first) fillPush();
}

export async function signout() {
  if (!(await settle(3000)) && !confirm('Some ticks haven’t been sent yet. They stay on this phone and are sent when you sign in here again. Sign out?')) return;
  forgetKept();
  await turnOff();
  await sb.auth.signOut();
  state.profile = null; state.coach = null; forgetPhotos();
  go('#/');
}

function notConfigured() {
  mount(html`<div class="page notabs" style="padding-top:100px"><h1 class="sm">Almost ready</h1>
    <p class="t" style="margin:0">This app isn’t connected to its database yet. Add the Supabase details to <code>js/config.js</code>.</p></div>`);
}

// ── router ──
async function route() {
  startVisit(); const check = thisVisit();
  if (!configured) return notConfigured();
  const [path] = location.hash.replace(/^#/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  if (link.recovery && parts[0] !== 'new-password') { await sb.auth.getSession(); return go('#/new-password'); }
  if (parts[0] === 'new-password') return newPassword();
  if (!state.profile) { loading(); try { await loadProfile(); } catch (e) { toast(e.message); } if (state.profile && !state.offline) { keepPush(); send(); } try { check(); } catch { return; } }
  const p = state.profile;
  if (parts[0] === 'privacy') return privacyPage();
  if (p && state.offline && !(parts[0] === 'me' && parts[1] === 'workout')) return client.offlinePage();
  if (!p) return parts[0] === 'signup' ? signup() : welcome();
  if (parts[0] === 'password') return passwordPage();
  try {
    if (p.role === 'coach') {
      if (parts[0] !== 'coach') return go('#/coach');
      return await coach.route(parts.slice(1));
    }
    if (parts[0] === 'delete') return deletePage();
    if (needsConsent(p)) return consentPage(signout);
    if (!p.onboarded_at) return onboarding();
    if (parts[0] !== 'me') return go('#/me');
    if (parts[1] === 'profile') return profileForm(false);
    return await client.route(parts.slice(1));
  } catch (e) {
    try { check(); } catch { return; } // they already opened another page
    if (p.role === 'client' && noSignal(e)) return client.offlinePage();
    console.error(e);
    mount(html`<div class="page notabs" style="padding-top:100px"><h1 class="sm">Something went wrong</h1><p class="err">${e.message}</p><a class="btn ghost" href="#/">Start again</a></div>`);
  }
}

window.addEventListener('hashchange', route);
// A tapped notification says which page to open.
navigator.serviceWorker?.addEventListener('message', (e) => { if (String(e.data?.open).startsWith('#/')) go(e.data.open); });
// A link to the address you're already on changes nothing in the browser, so open the page ourselves
// (for example "Go to Today" after the welcome questions).
// Tapping a number box selects what is in it, so typing 57.5 replaces the 55 that was there.
// iPhone Safari puts the cursor back after the tap, so it is selected again a moment later.
document.addEventListener('focusin', (e) => {
  const i = e.target;
  if (!i.matches?.('input[inputmode=decimal],input[inputmode=numeric]') || !i.value) return;
  const was = i.value, all = () => { if (document.activeElement === i && i.value === was) i.setSelectionRange(0, was.length); };
  all(); setTimeout(all, 60);
});
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  const a = e.target.closest?.('a[href^="#/"]');
  if (a && a.getAttribute('href') === location.hash) { e.preventDefault(); route(); }
});
if (configured) {
  sb.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') go('#/new-password');
    if (event === 'SIGNED_OUT') { state.profile = null; forgetKept(); }
  });
  // Signal is back after opening the app without it: get the real profile, and leave an open workout as it is.
  window.addEventListener('online', async () => {
    if (state.offline) await loadProfile().catch(() => {});
    if (state.offline) return;
    send();
    if (document.querySelector('[data-offline]')) route();
  });
  window.addEventListener('load', () => setTimeout(keepFiles, 1500));
  if (document.readyState === 'complete') setTimeout(keepFiles, 1500);
}
route();
