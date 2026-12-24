// A picture of a win that clients can post. It is made on the phone and goes nowhere until they share it.
// It never holds their name, their body weight or the join code.
import { html, icon, toast } from './ui.js';
import { sheet } from './library.js';

const W = 1080, H = 1350, PAD = 88;
const font = (size, weight = 500) => `${weight} ${size}px "Public Sans", -apple-system, system-ui, sans-serif`;
const picture = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

function wrap(g, text, width, most) {
  const lines = []; let line = '';
  for (const word of String(text).split(/\s+/)) {
    if (line && g.measureText(line + ' ' + word).width > width) { lines.push(line); line = word; } else line = line ? line + ' ' + word : word;
  }
  lines.push(line);
  const out = lines.slice(0, most);
  if (lines.length > most) out[most - 1] += '…';
  return out.map((l) => { let x = l; while (x.length > 2 && g.measureText(x).width > width) x = x.replace(/…$/, '').slice(0, -1) + '…'; return x; });
}

// win: { label, title, line, stats: [[number, word], …] }
export async function draw(win) {
  await Promise.all([300, 400, 500].map((w) => document.fonts.load(font(40, w)).catch(() => {})));
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H;
  g.fillStyle = '#000504'; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W, 0, 0, W, 0, 1100); glow.addColorStop(0, '#13709F'); glow.addColorStop(0.45, '#0A3D5A'); glow.addColorStop(1, 'rgba(0,5,4,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic'; if ('letterSpacing' in g) g.letterSpacing = '-1px';

  const logo = await picture('icon-192.png');
  if (logo) { g.save(); g.beginPath(); g.roundRect(PAD, PAD, 96, 96, 24); g.clip(); g.drawImage(logo, PAD, PAD, 96, 96); g.restore(); }
  g.fillStyle = '#fff'; g.font = font(40); g.fillText('Train with Ania', PAD + (logo ? 124 : 0), PAD + 62);

  // Built upwards from the numbers, so short and long titles both sit well.
  let y = H - PAD;
  if (win.stats.length) {
    // Columns follow the width of what is in them, so a long number never runs into the next one.
    const wide = win.stats.map(([num, word]) => { g.font = font(84, 400); const a = g.measureText(num).width; g.font = font(36, 400); return Math.max(a, g.measureText(word).width); });
    const gap = 72, room = W - PAD * 2 - gap * (wide.length - 1), fit = Math.min(1, room / wide.reduce((a, x) => a + x, 0));
    let x = PAD;
    win.stats.forEach(([num, word], i) => {
      g.fillStyle = '#fff'; g.font = font(84, 400); g.fillText(num, x, y - 56, wide[i] * fit);
      g.fillStyle = '#BBC8CF'; g.font = font(36, 400); g.fillText(word, x, y, wide[i] * fit);
      x += wide[i] * fit + gap;
    });
    y -= 184; g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(PAD, y, W - PAD * 2, 2); y -= 64;
  }
  if (win.line) { g.font = font(48, 400); g.fillStyle = '#BBC8CF'; for (const l of wrap(g, win.line, W - PAD * 2, 3).reverse()) { g.fillText(l, PAD, y); y -= 62; } y -= 22; }
  if ('letterSpacing' in g) g.letterSpacing = '-5px';
  g.font = font(128); g.fillStyle = '#fff';
  for (const l of wrap(g, win.title, W - PAD * 2, 3).reverse()) { g.fillText(l, PAD, y); y -= 132; }
  if ('letterSpacing' in g) g.letterSpacing = '-1px';
  y -= 36; g.font = font(40); const w = g.measureText(win.label).width + 104;
  g.fillStyle = '#5DCE40'; g.beginPath(); g.roundRect(PAD, y - 52, w, 76, 38); g.fill();
  g.strokeStyle = '#09090A'; g.lineWidth = 7; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(PAD + 30, y - 14); g.lineTo(PAD + 41, y - 3); g.lineTo(PAD + 61, y - 26); g.stroke();
  g.fillStyle = '#09090A'; g.fillText(win.label, PAD + 76, y);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The picture couldn’t be made. Try again.'))), 'image/png'));
}

// make(showWeights) returns the win. hasWeights: whether there is anything to hide.
export async function shareWin(make, hasWeights) {
  const d = sheet('Share your win', html`<div class="sharepic" role="status"><span class="s">Making your picture…</span></div>
    ${hasWeights ? html`<label class="consent"><input type="checkbox" data-kg checked><span><b>Show the weights</b><span class="s">Untick to keep the kilos to yourself.</span></span></label>` : ''}
    <button class="btn primary" type="button" data-share hidden>${icon.share({ size: 20 })} Share</button>
    <a class="btn ghost" data-save hidden download="train-with-ania.png">Save picture</a>
    <p class="xs" style="margin:0">Only this picture is shared. Your name isn’t on it.</p>`);
  const box = d.querySelector('.sharepic'), share = d.querySelector('[data-share]'), save = d.querySelector('[data-save]');
  let file = null, url = null, turn = 0;
  async function paint() {
    const mine = ++turn, win = make(d.querySelector('[data-kg]')?.checked ?? true);
    share.disabled = true;
    try {
      const blob = await draw(win);
      if (mine !== turn || !d.open) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob); file = new File([blob], 'train-with-ania.png', { type: 'image/png' });
      box.innerHTML = String(html`<img src="${url}" alt="${[win.label, win.title, win.line, ...win.stats.map((x) => x.join(' '))].filter(Boolean).join('. ')}">`);
      save.href = url; save.hidden = false;
      share.hidden = !navigator.canShare?.({ files: [file] }); share.disabled = false;
      if (share.hidden) save.classList.replace('ghost', 'primary');
    } catch (e) { box.textContent = e.message; }
  }
  d.addEventListener('close', () => { if (url) URL.revokeObjectURL(url); });
  d.querySelector('[data-kg]')?.addEventListener('change', paint);
  share.addEventListener('click', async () => {
    try { await navigator.share({ files: [file] }); d.close(); } catch (e) { if (e.name !== 'AbortError') toast('Sharing didn’t work. Save the picture and post it yourself.'); }
  });
  await paint();
}
