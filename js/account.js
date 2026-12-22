// Things people manage about their own account: profile picture and password.
import { html, raw, mount, toast, back, avatar, squareImage } from './ui.js';
import { sb, state, go, q, seePeople } from './state.js';

const me = () => state.profile;

// A password box with a Show / Hide button.
export const pwField = (label, { name = 'password', auto = 'current-password', min = 0 } = {}) => html`<div class="field"><label for="pw-${name}">${label}</label>
  <div class="pw"><input class="in" id="pw-${name}" name="${name}" type="password" autocomplete="${auto}" autocapitalize="none" autocorrect="off" spellcheck="false" ${min ? raw(`minlength="${min}"`) : ''} required><button type="button" class="peek" data-peek="pw-${name}" aria-label="Show password">Show</button></div></div>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-peek]'); if (!b) return;
  const i = document.getElementById(b.dataset.peek), show = i.type === 'password';
  i.type = show ? 'text' : 'password';
  b.textContent = show ? 'Hide' : 'Show';
  b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});

// ── Profile picture ──
export const pictureCard = () => html`<div class="card pad piccard" data-picture>${avatar(me().full_name || 'A', me().id, 76)}
  <div class="grow"><div class="t">Profile picture</div><div class="s">${me().role === 'coach' ? 'Your clients see this' : 'Only you and Ania see this'}</div>
  <div class="picbtns"><label class="chip"><span data-say>${me().avatar_path ? 'Change' : 'Add picture'}</span><input type="file" accept="image/*" data-change="picture" aria-label="${me().avatar_path ? 'Change' : 'Add'} profile picture"></label>
  ${me().avatar_path ? html`<button class="chip" type="button" data-act="nopicture">Remove</button>` : ''}</div></div></div>`;

const box = () => sb.storage.from('avatars');
async function clearPictures(keep) {
  const id = me().id;
  const old = (await q(box().list(id, { limit: 100 }))).map((x) => `${id}/${x.name}`).filter((p) => p !== keep);
  if (old.length) await q(box().remove(old));
}
async function savePath(path) {
  state.profile = await q(sb.from('profiles').update({ avatar_path: path }).eq('id', me().id).select().single());
  seePeople([me()]);
}
const redraw = () => { const c = document.querySelector('[data-picture]'); if (c) c.outerHTML = String(pictureCard()); };

export const pictureHandlers = {
  async picture(el) {
    const file = el.files[0]; if (!file) return;
    const card = el.closest('[data-picture]');
    if (card.inert) return;
    card.inert = true; card.querySelector('[data-say]').textContent = 'Saving…';
    try {
      const blob = await squareImage(file);
      const path = `${me().id}/${Date.now()}.jpg`;
      await q(box().upload(path, blob, { contentType: 'image/jpeg' }));
      try { await savePath(path); } catch (e) { box().remove([path]).catch(() => {}); throw e; }
      clearPictures(path).catch(() => {}); // the old one; tried again next time if this fails
      toast('Picture saved');
    } finally { redraw(); }
  },
  async nopicture() {
    if (!confirm('Remove your profile picture?')) return;
    await clearPictures(); // first, so a failure leaves the button here to try again
    await savePath(null);
    redraw(); toast('Picture removed');
  },
};
export const removePicture = () => clearPictures();

// ── Change password while signed in ──
export function passwordPage() {
  const coach = me().role === 'coach', home = coach ? '#/coach/settings' : '#/me/profile';
  mount(html`<div class="page notabs">${back(home, coach ? 'Settings' : 'Your details')}
    <h1 class="sm">Change password</h1>
    <form data-form="save" class="card pad" style="display:flex;flex-direction:column;gap:14px">
      <input type="email" name="email" autocomplete="username" value="${me().email}" hidden>
      ${pwField('Password now', { name: 'old' })}
      ${pwField('New password (8 or more characters)', { name: 'password', auto: 'new-password', min: 8 })}
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Save new password</button>
    </form>
    <p class="s" style="margin:0;padding:0 4px">Forgot it? Sign out, then tap “Forgot password?” on the sign-in page.</p></div>`, {
    async save(f) {
      const err = f.querySelector('#err'); err.textContent = '';
      if (f.old.value === f.password.value) { err.textContent = 'Choose a password that’s different from the one you have now.'; return; }
      const check = await sb.auth.signInWithPassword({ email: me().email, password: f.old.value });
      if (check.error) { err.textContent = check.error.message === 'Invalid login credentials' ? 'That isn’t your password now.' : check.error.message; return; }
      const { error } = await sb.auth.updateUser({ password: f.password.value });
      if (error) { err.textContent = error.message; return; }
      toast('Password changed'); go(home);
    },
  });
}
