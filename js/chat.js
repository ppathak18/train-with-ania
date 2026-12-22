import { html, mount, toast, icon, back, avatar, fmtDay, fmtTime, onLeave } from './ui.js';
import { sb, state, q } from './state.js';

// One chat thread per client. Used by both the client and Ania.
export async function chatView({ clientId, title, subtitle = '', backHref, tabs = '' }) {
  const meId = state.profile.id;
  const prefill = new URLSearchParams(location.hash.split('?')[1] || '').get('text') || '';
  const msgs = await q(sb.from('messages').select('*').eq('client_id', clientId).order('created_at', { ascending: false }).limit(300));
  msgs.reverse(); // newest 300, oldest first

  const bubble = (m, prev, fresh = false) => {
    const day = fmtDay(m.created_at);
    const gap = !prev || fmtDay(prev.created_at) !== day || new Date(m.created_at) - new Date(prev.created_at) > 3600000;
    return html`${gap ? html`<div class="when">${day} · ${fmtTime(m.created_at)}</div>` : ''}<div class="msg ${m.sender_id === meId ? 'me' : 'them'} ${fresh ? 'new' : ''}" title="${fmtTime(m.created_at)}">${m.body}</div>`;
  };

  mount(html`<div style="position:sticky;top:0;z-index:4;padding:calc(env(safe-area-inset-top) + 8px) 16px 10px;display:flex;align-items:center;gap:10px;background:rgba(249,249,251,.92);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border-bottom:.5px solid var(--line)">
      <a href="${backHref}" aria-label="Back" style="width:44px;height:44px;display:flex;align-items:center;justify-content:center;margin-left:-12px;color:var(--accent)">${icon.back()}</a>
      ${avatar(title, clientId, 40)}
      <div class="grow"><h1 style="font-size:17px;line-height:22px;font-weight:600">${title}</h1>${subtitle ? html`<div class="xs">${subtitle}</div>` : ''}</div>
    </div>
    <div class="chat" id="thread" role="log">
      ${msgs.length ? msgs.map((m, i) => bubble(m, msgs[i - 1])) : html`<div id="empty" style="display:flex;flex-direction:column;align-items:center;text-align:center;padding:30px 0"><img src="assets/art/empty-no-messages.webp" width="150" height="150" alt=""><p class="s">No messages yet. Say hello!</p></div>`}
    </div>
    <form data-form="send" class="composer glass">
      <textarea name="body" rows="1" aria-label="Message ${title}" placeholder="Message ${title}" id="box">${prefill}</textarea>
      <button class="send" type="submit" aria-label="Send">${icon.up()}</button>
    </form>`, {
    async send(f) {
      const box = f.body, body = box.value.trim();
      if (!body) return;
      box.value = ''; box.style.height = '';
      try {
        const m = await q(sb.from('messages').insert({ client_id: clientId, sender_id: meId, body }).select().single());
        add(m);
      } catch (e) { box.value = body; toast(e.message); }
    },
  });

  const thread = document.getElementById('thread');
  const seen = new Set(msgs.map((m) => m.id));
  let lastMsg = msgs[msgs.length - 1];
  function add(m) {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    // Follow new messages, unless you have scrolled up to read older ones.
    const near = window.innerHeight + window.scrollY > document.body.scrollHeight - 160;
    document.getElementById('empty')?.remove();
    thread.insertAdjacentHTML('beforeend', String(bubble(m, lastMsg, true)));
    lastMsg = m;
    if (near || m.sender_id === meId) window.scrollTo(0, document.body.scrollHeight);
    if (m.sender_id !== meId) markRead();
  }
  const markRead = () => sb.from('messages').update({ read_at: new Date().toISOString() })
    .eq('client_id', clientId).neq('sender_id', meId).is('read_at', null).then(() => {});
  markRead();
  window.scrollTo(0, document.body.scrollHeight);

  const box = document.getElementById('box');
  if (prefill) { box.style.height = Math.min(box.scrollHeight, 120) + 'px'; box.focus(); }
  box.addEventListener('input', () => { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 120) + 'px'; });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); box.form.requestSubmit(); } });

  const ch = sb.channel('thread-' + clientId)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `client_id=eq.${clientId}` }, (p) => add(p.new))
    .subscribe();
  onLeave(() => sb.removeChannel(ch));
}
