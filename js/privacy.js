// Privacy notice, consent, and deleting photos or a whole account.
import { html, mount, toast, back } from './ui.js';
import { sb, state, go, q, emptyFolder } from './state.js';
import { removePicture } from './account.js';
import { turnOff } from './push.js';
import { forgetAll } from './offline.js';

// ── Fill these in before launch. Empty ones are left off the page. ──
const OWNER = { name: '', address: '', email: '' };
// Change this when the notice changes in a way people must agree to again.
export const NOTICE_VERSION = '2026-12';
const UPDATED = '25 December 2026';

const me = () => state.profile;
export const needsConsent = (p) => p.role === 'client' && (!p.consent_health_at || p.consent_version !== NOTICE_VERSION);
const now = () => new Date().toISOString();

const sections = () => [
  ['Who is responsible', html`<p>Train with Ania is Ania’s private coaching app. ${OWNER.name ? html`The person responsible for your data is ${OWNER.name}${OWNER.address ? ', ' + OWNER.address : ''}.` : 'Ania is responsible for your data.'} ${OWNER.email ? html`Questions? Email <a href="mailto:${OWNER.email}">${OWNER.email}</a> or message Ania in the app.` : 'Questions? Message Ania in the app.'}</p>`],
  ['What the app keeps', html`<ul>
    <li><b>Your account:</b> name, email, and phone number if you give it. Your password is stored scrambled, so nobody can read it.</li>
    <li><b>Health details:</b> your goal, height, weight, measurements, injuries or conditions, food preference, and how you slept and felt.</li>
    <li><b>Training:</b> your workouts, the sets you log, the daily habits you tick and your check-ins.</li>
    <li><b>Food:</b> only if you fill in the food details: allergies, health conditions, year of birth and activity, your nutrition plan, the meals you log and any meal photos.</li>
    <li><b>Progress photos:</b> only if you agree and add them.</li>
    <li><b>Profile picture:</b> only if you add one. Only you and Ania see it.</li>
    <li><b>Notifications:</b> only if you turn them on, your phone’s notification address and time zone. Signing out removes them.</li>
    <li><b>Messages</b> between you and Ania, with any photos you send each other there, and Ania’s own coaching notes about you.</li></ul>`],
  ['Why', html`<p>To plan your training and, if you want, your food, follow your progress and answer you. Health details, food details and photos are used only because you agree to it. The app shows no adverts, does not track you for marketing and does not sell your data.</p>`],
  ['Who can see it', html`<p>You and Ania. Other clients never can. Whoever looks after the app for Ania can also reach the data when they need to fix a problem.</p>
    <p>These companies help run the app:</p><ul>
    <li><b>Supabase</b> stores the data and photos in the EU (Ireland) and sends sign-in emails.</li>
    <li><b>GitHub</b> and <b>esm.sh</b> deliver the app’s files to your phone. They see technical details such as your internet address, not your coaching data.</li>
    <li><b>Apple, Google, Mozilla or Microsoft</b> deliver notifications, only if you turn them on. The text is scrambled on the way, so they can’t read it.</li>
    <li><b>Anthropic</b> (USA) runs Claude, the AI that helps Ania prepare plans and replies. Only if you allow AI help, as described below.</li>
    <li><b>YouTube</b> or <b>Vimeo</b> play Ania’s exercise videos. They are contacted only when you tap to watch one, and then see technical details such as your internet address. Their own privacy terms apply.</li></ul>
    <p>Some of these companies are based outside the EU or use suppliers there. If you and Ania also chat on WhatsApp, WhatsApp’s own privacy terms apply.</p>`],
  ['AI help', html`<p>AI help is optional and off until you allow it. If you do, Claude, an AI made by Anthropic, can read your answers to the welcome questions (such as your goal, height, weight and injuries), workouts, check-ins and recent messages when Ania asks it for a summary or a draft. Ania reads and changes every draft herself, and the AI makes no decisions about you.</p>
    <p>If you ask it to estimate the calories in a food, or track food with a photo, it reads what you wrote and the photo of that food. You see the numbers straight away, and they are only a rough guess. The app keeps the photo only if you add the food to your day.</p>
    <p>Progress photos, photos in your messages, Ania’s private notes, your food details, your email and your phone number are never sent. Your name isn’t added either, but it can appear in messages you wrote. Anthropic can keep what it receives for about 30 days, and longer if the law or its safety rules require it. The app counts AI requests for two days to limit them. You can switch AI help off at any time under Your details.</p>`],
  ['How long', html`<p>For as long as you have an account. When you delete it, your details, workouts, check-ins, food, photos, messages and Ania’s notes about you are removed from the app straight away. If backups are switched on, copies there disappear within about a week.</p>`],
  ['Your choices', html`<ul>
    <li><b>See or correct it:</b> most of it is in the app under Your details. Ask Ania for a copy of everything.</li>
    <li><b>Photos:</b> say yes or no at any time. Saying no deletes the progress photos you sent. To delete a message or photo you sent, tap it in the chat. You can remove your profile picture under Your details.</li>
    <li><b>AI help:</b> say yes or no at any time under Your details. Your coaching works without it.</li>
    <li><b>Food:</b> optional. Delete your food details at any time under Food, and your nutrition plan, logged meals and meal photos go too.</li>
    <li><b>Withdraw or delete:</b> the app can’t coach you without health details, so to withdraw that, delete your account under Your details.</li>
    <li><b>Complain:</b> you can go to the data protection authority where you live.</li></ul>`],
  ['On your phone', html`<p>The app saves your sign-in, and your welcome answers until you send them. So that it works without signal, it also keeps its own files, your name, your next workouts with your earlier weights, any ticks not sent yet, and a check-in you started but haven’t sent (for two days, without its photos). Signing out removes the workouts and the unsent check-in. Ticks not sent yet stay until you sign in again. It uses no advertising or tracking cookies.</p>`],
];

export function privacyPage() {
  const p = me();
  const [href, label] = !p ? ['#/signup', 'Join'] : p.role === 'coach' ? ['#/coach/settings', 'Settings'] : needsConsent(p) ? ['#/', 'Back'] : ['#/me/profile', 'Your details'];
  mount(html`<div class="page notabs">${back(href, label)}
    <div><h1 class="sm">Privacy notice</h1><p class="s" style="margin:6px 0 0">Updated ${UPDATED}</p></div>
    <div class="card pad legal">${sections().map(([t, body]) => html`<section><h2>${t}</h2>${body}</section>`)}</div>
  </div>`);
}

const check = (name, title, text) => html`<label class="consent"><input type="checkbox" name="${name}"><span><b>${title}</b><span class="s">${text}</span></span></label>`;

const AI_TEXT = 'I agree that Claude, an AI from Anthropic in the USA, can read my health details, training, check-ins and messages to help Ania prepare plans and replies, which she checks first. It can also estimate calories when I ask. I can change this later.';

// Asked once, before the welcome questions (and again if the notice changes).
export function consentPage(signout) {
  mount(html`<div class="page notabs" style="padding-top:calc(env(safe-area-inset-top) + 32px)">
    <div><h1 class="sm">Your data, your choice</h1>
      <p class="s" style="margin:6px 0 0">Ania needs some personal details to coach you. Please choose what you’re happy to share.</p></div>
    <form data-form="agree" style="display:flex;flex-direction:column;gap:14px">
      <div class="card pad" style="display:flex;flex-direction:column;gap:6px">
        ${check('health', 'Health details (needed)', 'I agree that Ania can use my weight, measurements, injuries and how I feel to coach me.')}
        ${check('photos', 'Progress photos (optional)', 'I agree that Ania can see the progress photos I choose to send. I can change this later.')}
        ${check('ai', 'AI help (optional)', AI_TEXT)}
      </div>
      <p class="s" style="margin:0;padding:0 4px">You can change your mind at any time. <a href="#/privacy" style="color:var(--accent-text)">Read the privacy notice</a></p>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Agree and continue</button>
      <button class="btn ghost" type="button" data-act="signout">Not now, sign out</button>
      <a class="link" href="#/delete" style="align-self:center">Delete my account</a>
    </form></div>`, {
    async agree(f) {
      if (!f.health.checked) { f.querySelector('#err').textContent = 'Ania can’t coach you without your health details. Tick the first box to continue, or sign out.'; return; }
      // Someone who said yes to photos before and now leaves it empty is saying no: their photos go too.
      if (!f.photos.checked && me().consent_photos_at) await removePhotos();
      state.profile = await q(sb.from('profiles').update({ consent_health_at: now(), consent_photos_at: f.photos.checked ? now() : null, consent_ai_at: f.ai.checked ? now() : null, consent_version: NOTICE_VERSION }).eq('id', me().id).select().single());
      go('#/me');
    },
    signout,
  });
}

// Deletes every photo in this client's folder, then clears them from the check-ins.
export async function removePhotos() {
  const id = me().id;
  await emptyFolder('checkins', id);
  await q(sb.from('checkins').update({ photo_front: null, photo_side: null, photo_back: null }).eq('client_id', id));
}

// The privacy card on "Your details".
export const privacyCard = () => html`<div data-privacy><h2 class="sh">Privacy</h2><div class="card">
  <div class="row"><div class="grow"><div class="t">Progress photos</div><div class="s">${me().consent_photos_at ? 'You agreed to share them with Ania' : 'You’re not sharing photos'}</div></div>
    <button class="chip" type="button" data-act="photos">${me().consent_photos_at ? 'Stop' : 'Allow'}</button></div>
  <div class="row"><div class="grow"><div class="t">AI help</div><div class="s">${me().consent_ai_at ? 'You allowed Claude, an AI, to help Ania' : 'Off. Ania does everything without AI'}</div></div>
    <button class="chip" type="button" data-act="ai" aria-label="${me().consent_ai_at ? 'Stop' : 'Allow'} AI help">${me().consent_ai_at ? 'Stop' : 'Allow'}</button></div>
  <a class="row" href="#/privacy"><div class="grow t">Privacy notice</div></a>
  <a class="row" href="#/delete"><div class="grow t" style="color:var(--danger)">Delete my account</div></a></div></div>`;

export async function togglePhotos() {
  const on = Boolean(me().consent_photos_at);
  if (on && !confirm('Stop sharing photos? This permanently deletes all the progress photos you’ve sent.')) return false;
  if (on) await removePhotos(); // first, so a failure leaves the button on Stop and they can try again
  state.profile = await q(sb.from('profiles').update({ consent_photos_at: on ? null : now() }).eq('id', me().id).select().single());
  toast(on ? 'Photos deleted' : 'You can add photos to your check-ins now');
  return true;
}

export async function toggleAi() {
  const on = Boolean(me().consent_ai_at);
  if (!on && !confirm(`Allow AI help?\n\n${AI_TEXT}`)) return false;
  state.profile = await q(sb.from('profiles').update({ consent_ai_at: on ? null : now() }).eq('id', me().id).select().single());
  toast(on ? 'AI help is off' : 'AI help is on');
  return true;
}

export function deletePage() {
  mount(html`<div class="page notabs">${back(needsConsent(me()) ? '#/' : '#/me/profile', needsConsent(me()) ? 'Back' : 'Your details')}
    <div><h1 class="sm">Delete my account</h1><p class="s" style="margin:6px 0 0">This can’t be undone. Ania won’t be able to bring it back.</p></div>
    <div class="card pad legal"><section><h2>What gets deleted</h2><ul><li>Your details, profile picture and sign-in</li><li>Workouts, logged sets, habits and personal bests</li><li>Check-ins, measurements and photos</li><li>Food details, nutrition plan, logged meals and their photos</li><li>All messages with Ania and the photos in them, and her notes about you</li></ul></section></div>
    <form data-form="del" style="display:flex;flex-direction:column;gap:14px">
      <label class="field"><span>Type DELETE to confirm</span><input class="in" name="word" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"></label>
      <p class="err" id="err" role="alert"></p>
      <button class="btn danger" type="submit">Delete everything</button>
      <a class="btn ghost" href="${needsConsent(me()) ? '#/' : '#/me/profile'}">Keep my account</a>
    </form></div>`, {
    async del(f) {
      const err = f.querySelector('#err'); err.textContent = '';
      if (f.word.value.trim().toUpperCase() !== 'DELETE') { err.textContent = 'Type DELETE in the box first.'; return; }
      const id = me().id;
      try {
        await removePhotos();
        await emptyFolder('meals', id);
        await emptyFolder('chat', id);
        await removePicture();
        await q(sb.rpc('delete_my_account'));
      } catch (e) { err.textContent = `Your account is still here. ${e.message}`; return; }
      await turnOff();
      try { localStorage.removeItem(`onb:${id}`); } catch { /* ignore */ }
      forgetAll();
      await sb.auth.signOut({ scope: 'local' }).catch(() => {});
      state.profile = null; state.coach = null;
      mount(html`<div class="page notabs" style="padding-top:120px"><h1 class="sm">Your account is deleted</h1>
        <p class="t" style="margin:0">Your details, check-ins, photos and messages are gone from the app. Take care!</p><a class="btn ghost" href="#/">Done</a></div>`);
    },
  });
}
