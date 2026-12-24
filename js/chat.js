import { html, openPage, toast, icon, back, avatar, fmtDay, fmtTime, onLeave, mark } from './ui.js';
import { sb, state, q } from './state.js';
import { draftInto } from './ai.js';
import { autoNote } from './insights.js';

// One chat thread per client. Used by both the client and Ania.
export async function chatView({ clientId, title, subtitle = '', backHref, tabs = '', ai = false, face = clientId }) {
  const { mount } = openPage();
  const meId = state.profile.id;
  const prefill = new URLSearchParams(location.hash.split('?')[1] || '').get('text') || '';
  const msgs = await q(sb.from('messages').select('*').eq('client_id', clientId).order('created_at', { ascending: false }).limit(300));
  msgs.reverse(); // newest 300, oldest first

  const bubble = (m, prev, fresh = false) => {
    const day = fmtDay(m.created_at);
    const gap = !prev || fmtDay(prev.created_at) !== day || new Date(m.created_at) - new Date(prev.created_at) > 3600000;
    const when = gap ? html`<div class="when">${day} · ${fmtTime(m.created_at)}</div>` : '';
    // What the app wrote for Ania (a new workout, a reviewed check-in) is a small card, so her own words stand out.
    const note = m.sender_id !== clientId && autoNote(m.body), side = m.sender_id === meId ? 'me' : 'them';
    if (note) {
      const inner = html`<span class="ic-wrap">${icon[note.icon]({ size: 20 })}</span><span class="grow"><span class="xs">${note.title}</span>${note.text ? html`<span class="autotext">${note.text}</span>` : ''}</span>`;
      return meId === clientId ? html`${when}<a class="msg auto ${side} ${fresh ? 'new' : ''}" href="${note.href}">${inner}</a>` : html`${when}<div class="msg auto ${side} ${fresh ? 'new' : ''}">${inner}</div>`;
    }
    return html`${when}<div class="msg ${m.sender_id === meId ? 'me' : 'them'} ${fresh ? 'new' : ''}" title="${fmtTime(m.created_at)}">${m.body}</div>`;
  };

  mount(html`<div id="chat-top" style="position:sticky;top:0;z-index:4;padding:calc(env(safe-area-inset-top) + 8px) 16px 10px;display:flex;align-items:center;gap:10px;background:rgba(0,5,4,.86);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border-bottom:1px solid var(--line)">
      <a href="${backHref}" aria-label="Back" style="width:44px;height:44px;display:flex;align-items:center;justify-content:center;margin-left:-12px;color:var(--ink)">${icon.back()}</a>
      ${avatar(title, face, 40)}
      <div class="grow"><h1 style="font-size:20px;line-height:24px">${title}</h1>${subtitle ? html`<div class="xs">${subtitle}</div>` : ''}</div>
    </div>
    <div class="chat" id="thread" role="log">
      ${msgs.length ? msgs.map((m, i) => bubble(m, msgs[i - 1])) : html`<div id="empty" style="display:flex;flex-direction:column;align-items:center;text-align:center;padding:30px 0">${mark('chat', 72)}<p class="s">No messages yet. Say hello!</p></div>`}
    </div>
    <form data-form="send" class="composer glass">
      ${ai ? html`<button class="send aidraft" type="button" data-act="draft" aria-label="Draft a reply with AI">${icon.sparkle({ size: 20 })}</button>` : ''}
      <textarea name="body" rows="1" aria-label="Message ${title}" placeholder="Message ${title}" id="box">${prefill}</textarea>
      <button class="send" type="submit" aria-label="Send">${icon.up()}</button>
    </form>`, {
    // Whatever is typed already becomes the rough notes for the draft.
    async draft(btn) {
      if (btn.getAttribute('aria-busy') === 'true') return;
      btn.setAttribute('aria-busy', 'true');
      try { await draftInto(document.getElementById('box'), 'reply', { client: clientId }); } finally { btn.removeAttribute('aria-busy'); }
    },
    async send(f) {
      const box = f.body, body = box.value.trim();
      if (!body || box.readOnly) return;
      box.value = ''; box.style.height = '';
      try {
        const m = await q(sb.from('messages').insert({ client_id: clientId, sender_id: meId, body }).select().single());
        add(m);
      } catch (e) { box.value = body; toast(e.message); }
    },
  });

  const thread = document.getElementById('thread');
  const seen = new Set(msgs.map((m) => m.id));
  let left = false;
  function add(m) {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    // Follow new messages, unless you have scrolled up to read older ones.
    const near = window.innerHeight + window.scrollY > document.body.scrollHeight - 160;
    document.getElementById('empty')?.remove();
    const prev = msgs[msgs.length - 1];
    msgs.push(m);
    if (!prev || new Date(m.created_at) >= new Date(prev.created_at)) thread.insertAdjacentHTML('beforeend', String(bubble(m, prev, true)));
    else { // an earlier message that arrived late: put it in its place
      msgs.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      thread.innerHTML = msgs.map((x, i) => String(bubble(x, msgs[i - 1]))).join('');
    }
    if (near || m.sender_id === meId) window.scrollTo(0, document.body.scrollHeight);
    if (m.sender_id !== meId && !document.hidden) markRead();
  }
  const markRead = () => sb.from('messages').update({ read_at: new Date().toISOString() })
    .eq('client_id', clientId).neq('sender_id', meId).is('read_at', null).then(() => {});
  markRead();
  window.scrollTo(0, document.body.scrollHeight);

  const box = document.getElementById('box');
  if (prefill) { box.style.height = Math.min(box.scrollHeight, 120) + 'px'; box.focus(); }
  box.addEventListener('input', () => { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 120) + 'px'; });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); box.form.requestSubmit(); } });

  // iPhone Safari slides the whole page up when the keyboard opens, which hides the name and leaves the
  // message box in mid-screen. Hold both to the part of the screen you can see.
  const vv = window.visualViewport, top = document.getElementById('chat-top'), bar = box.form;
  const moved = new Map();
  const hold = (el, edge, want) => {
    const was = moved.get(el) || 0, by = Math.round(want - (el.getBoundingClientRect()[edge] - was));
    const next = Math.abs(by) > 24 ? by : 0;
    if (next !== was) { moved.set(el, next); el.style.translate = next ? `0 ${next}px` : ''; }
  };
  const fit = () => {
    const on = document.activeElement === box && vv.scale < 1.01;
    if (on) { hold(top, 'top', vv.offsetTop); hold(bar, 'bottom', vv.offsetTop + vv.height - 10); }
    else for (const el of [top, bar]) { moved.delete(el); el.style.translate = ''; }
  };
  if (vv) {
    for (const e of ['resize', 'scroll']) { vv.addEventListener(e, fit); onLeave(() => vv.removeEventListener(e, fit)); }
    box.addEventListener('focus', fit); box.addEventListener('blur', fit);
  }

  // The live connection drops when a phone locks or loses signal, so also fetch anything it missed:
  // when it connects again, when the app is back on screen or online, and every 30 seconds while the chat is open.
  let synced = msgs[msgs.length - 1]?.created_at || null, busy = false;
  async function catchUp() {
    if (left || busy || document.hidden) return;
    busy = true;
    try {
      let ask = sb.from('messages').select('*').eq('client_id', clientId);
      if (synced) ask = ask.gte('created_at', new Date(new Date(synced) - 10000).toISOString()); // a little overlap, repeats are skipped
      const rows = await q(ask.order('created_at', { ascending: false }).limit(300));
      if (left) return;
      if (rows.length) synced = rows[0].created_at;
      rows.reverse().forEach(add);
    } catch { /* still offline: the next try gets them */ } finally { busy = false; }
  }
  const onShow = () => { if (!document.hidden) { catchUp(); markRead(); } };
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener('online', catchUp);
  const poll = setInterval(catchUp, 30000);
  const ch = sb.channel('thread-' + clientId)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `client_id=eq.${clientId}` }, (p) => add(p.new))
    .subscribe((status) => { if (status === 'SUBSCRIBED') catchUp(); });
  onLeave(() => {
    left = true; clearInterval(poll);
    document.removeEventListener('visibilitychange', onShow); window.removeEventListener('online', catchUp);
    sb.removeChannel(ch);
  });
}
