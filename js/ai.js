// AI help. The app asks our own "ai" server function; the Claude key lives there, never here.
import { html, icon, toast } from './ui.js';
import { sb } from './state.js';

export const aiOn = (p) => Boolean(p?.consent_ai_at);

export async function askAi(kind, body = {}) {
  const { data, error } = await sb.functions.invoke('ai', { body: { kind, ...body } });
  if (!error) return data;
  const said = await error.context?.json?.().catch(() => null);
  throw new Error(said?.error || 'AI help can’t be reached right now. Check your signal and try again.');
}

export const spark = (label) => html`${icon.sparkle({ size: 18 })} ${label}`;

// Fills a message box with a draft. Words already in the box are used as rough notes.
export async function draftInto(box, kind, body) {
  const notes = box.value.trim();
  box.readOnly = true;
  try {
    const { message } = await askAi(kind, { ...body, notes });
    if (!box.isConnected) return;
    box.value = message;
    box.dispatchEvent(new Event('input'));
    toast('Draft ready. Check it before you send it.');
  } finally { box.readOnly = false; }
}

// ── "Draft with AI" in the workout editor ──
export const workoutDraft = () => html`<div class="card pad" style="display:flex;flex-direction:column;gap:12px">
  <label class="field"><span>Draft with AI (optional)</span><textarea class="in" id="wish" maxlength="1000" style="min-height:72px" placeholder="e.g. 45 minutes, lower body, dumbbells only"></textarea></label>
  <p class="xs" style="margin:0">Leave out names and health details.</p>
  <button class="btn ghost" type="button" data-act="aiworkout">${spark('Draft workout')}</button>
  <p class="s" id="why" role="status" style="margin:0" hidden></p></div>`;

export const workoutDraftHandler = (ed, clientId) => ({
  async aiworkout() {
    const wish = document.getElementById('wish'), why = document.getElementById('why');
    if (!wish.value.trim()) { toast('Write what the workout should be first'); wish.focus(); return; }
    if (ed.result().clean.length && !confirm('Replace the exercises below with a new draft?')) return;
    const d = await askAi('workout', { client: clientId, wish: wish.value.trim() });
    if (!wish.isConnected) return; // they went to another page
    ed.set(d.items.map((i) => ({ ...i })));
    document.getElementById('title').value = d.title;
    document.getElementById('note').value = d.note;
    why.textContent = `${d.why}${clientId && !d.knows ? ' This client hasn’t allowed AI help, so the draft doesn’t know their injuries or history.' : ''}`;
    why.hidden = false;
    toast('Draft ready. Check every exercise before you save.');
  },
});

// ── "How are they doing?" on a client's page ──
const points = (title, list) => (list.length ? html`<div><div class="xs" style="font-weight:500">${title}</div><ul class="aipoints">${list.map((x) => html`<li>${x}</li>`)}</ul></div>` : '');
export function summaryCard(p) {
  const first = (p.full_name || 'This client').split(' ')[0];
  if (!aiOn(p)) {
    const ask = `Hi ${first}! The app can now use AI to help me prepare your plans and replies. I check everything myself. If that’s OK with you, open Your details in the app and tap Allow next to AI help. It’s optional.`;
    return html`<div><h2 class="sh">AI help</h2><div class="card"><a class="row" href="#/coach/chat/${p.id}?text=${encodeURIComponent(ask)}"><div class="grow"><div class="t">Ask ${first} to allow AI help</div><div class="s">Summaries and drafts need their yes first</div></div><span class="chev">${icon.chev()}</span></a></div></div>`;
  }
  return html`<div><h2 class="sh">AI help</h2><div class="card pad" style="display:flex;flex-direction:column;gap:14px">
    <div id="ai-sum" role="status"><p class="s" style="margin:0">Reads the last 4 weeks of workouts, check-ins and chat, and suggests what to do next.</p></div>
    <button class="btn ghost" data-act="summary">${spark(`Sum up ${first}’s month`)}</button></div></div>`;
}
export const summaryHandler = (p) => ({
  async summary() {
    const d = await askAi('summary', { client: p.id }), box = document.getElementById('ai-sum');
    if (!box) return;
    box.innerHTML = String(html`<div style="display:flex;flex-direction:column;gap:14px">
      ${points('Going well', d.well)}${points('Needs attention', d.watch)}${points('What you could do', d.next)}
      ${d.message ? html`<div><div class="xs" style="font-weight:500">A message you could send</div><p class="t" style="margin:4px 0 10px;font-size:15px;line-height:21px;white-space:pre-wrap">${d.message}</p>
        <a class="btn primary" href="#/coach/chat/${p.id}?text=${encodeURIComponent(d.message)}">Edit and send</a></div>` : ''}
      <p class="xs" style="margin:0">Written by AI, so it can be wrong. Check it against the numbers on this page.</p></div>`);
  },
});
