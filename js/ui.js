// Small helpers: safe HTML templates, mounting, icons, tab bars, charts, dates.

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);
const escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => escMap[c]);
const part = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(part).join('') : v === false || v == null ? '' : esc(v));
export const html = (strings, ...vals) => raw(strings.reduce((a, s, i) => a + s + (i < vals.length ? part(vals[i]) : ''), ''));

const app = () => document.getElementById('app');
let cleanup = [];
export const onLeave = (fn) => cleanup.push(fn);

// Render a view. handlers: { name: (el, event) => … } bound to data-act="name" (click) and data-form="name" (submit).
// Pass { keep: true } to redraw in place: no scroll jump, no page fade, no focus move.
let shownHash = null, skTimer = null, lastTab = null;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Buttons show a spinner while their work runs, ignore repeat taps, and never fail silently.
function run(btn, fn) {
  if (btn?.getAttribute('aria-busy') === 'true') return;
  const r = fn();
  if (typeof r?.then !== 'function') return;
  btn?.setAttribute('aria-busy', 'true');
  r.catch((e) => { console.error(e); toast(e.message || 'That didn’t work. Please try again.'); }).finally(() => btn?.removeAttribute('aria-busy'));
}

// Slide the highlight from the previous tab to the current one.
function markTab(nav) {
  if (!nav) { lastTab = null; return; }
  const tabs = [...nav.querySelectorAll('.tab')];
  const i = tabs.findIndex((t) => t.getAttribute('aria-current') === 'page');
  if (i >= 0 && lastTab != null && lastTab !== i && tabs[lastTab] && !reduced()) {
    tabs[i].animate([{ transform: `translateX(${tabs[lastTab].offsetLeft - tabs[i].offsetLeft}px)` }, { transform: 'none' }],
      { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::before' });
  }
  if (i >= 0) lastTab = i;
}

export function mount(view, handlers = {}, { keep = false } = {}) {
  clearTimeout(skTimer);
  cleanup.forEach((f) => { try { f(); } catch (e) { /* ignore */ } });
  cleanup = [];
  const root = app();
  root.inert = false;
  root.innerHTML = String(view);
  root.onclick = (e) => {
    const el = e.target.closest('[data-act]');
    if (el && handlers[el.dataset.act]) { e.preventDefault(); run(el.matches('.btn') ? el : null, () => handlers[el.dataset.act](el, e)); }
  };
  root.onsubmit = (e) => {
    const f = e.target.closest('[data-form]');
    if (f && handlers[f.dataset.form]) { e.preventDefault(); run(f.querySelector('.btn[type=submit]'), () => handlers[f.dataset.form](f, e)); }
  };
  root.onchange = (e) => {
    const el = e.target.closest('[data-change]');
    if (el && handlers[el.dataset.change]) run(null, () => handlers[el.dataset.change](el, e));
  };
  markTab(root.querySelector('.tabs'));
  if (keep) { root.querySelector('.page')?.classList.add('still'); return; }
  window.scrollTo(0, 0);
  // Tell the browser tab and screen readers which page this is.
  const h1 = root.querySelector('h1');
  if (h1) {
    const name = h1.textContent.trim();
    document.title = name === 'Train with Ania' ? name : `${name} · Train with Ania`;
    if (shownHash != null && shownHash !== location.hash) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
    shownHash = location.hash;
  }
}

// The tapped tab lights up at once. Placeholders appear only if the page takes a moment,
// so quick loads go straight from one page to the next without a flash.
export function loading() {
  const root = app(), nav = root.querySelector('.tabs');
  const hit = nav && [...nav.querySelectorAll('.tab')].find((t) => t.getAttribute('href') === location.hash);
  if (hit) {
    nav.querySelectorAll('.tab').forEach((t) => t.removeAttribute('aria-current'));
    hit.setAttribute('aria-current', 'page');
    markTab(nav);
  }
  clearTimeout(skTimer);
  const paint = () => {
    const bar = hit ? nav.outerHTML : '';
    cleanup.forEach((f) => { try { f(); } catch (e) { /* ignore */ } });
    cleanup = [];
    root.inert = false;
    root.innerHTML = String(skeleton()) + bar;
    window.scrollTo(0, 0);
  };
  if (root.querySelector('.loading')) return paint();
  root.inert = true;
  skTimer = setTimeout(paint, 200);
}

export function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  const close = () => { t.classList.remove('open'); setTimeout(() => t.remove(), 220); };
  t.onclick = close; // tap to dismiss
  toasts.replaceChildren(t);
  void t.offsetWidth;
  t.classList.add('open');
  setTimeout(close, Math.min(8000, Math.max(2600, String(msg).length * 70))); // longer messages stay longer
}
// One standing live region, so screen readers announce each message.
const toasts = document.createElement('div');
toasts.className = 'toasts'; toasts.setAttribute('role', 'status');
document.body.appendChild(toasts);

export const formData = (f) => Object.fromEntries(new FormData(f).entries());
// Reads "62,5" and "62.5 kg". Empty gives null; anything unreadable gives NaN, so forms can say so.
export const num = (v) => {
  const s = String(v ?? '').trim().replace(',', '.');
  return s === '' ? null : parseFloat(/^\d*\.?\d+\s*[a-z]*\.?$/i.test(s) ? s : 'x');
};
// WhatsApp needs the full number with country code. Returns its digits, or null if the code is missing.
export const waNumber = (phone) => {
  const s = String(phone || '').trim().replace(/\(0\)/, '').replace(/^00/, '+');
  const digits = s.replace(/\D/g, '');
  return s.startsWith('+') && /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
};

// ── icons (stroke SVG) ──
const svg = (d, { size = 24, stroke = 'currentColor', w = 2, fill = 'none' } = {}) =>
  raw(`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`);
// Icons8 (ios-filled, free with a link to icons8.com, shown in Settings and on the sign-in screen).
// Drawn as a mask so the colour follows currentColor or the old `stroke` option.
const i8 = (name) => ({ size = 24, stroke = 'currentColor' } = {}) =>
  raw(`<span aria-hidden="true" class="i8" style="width:${size}px;height:${size}px;background-color:${stroke};-webkit-mask-image:url(assets/icons8/${name}.png);mask-image:url(assets/icons8/${name}.png)"></span>`);
export const icon3d = (name, size = 28) => raw(`<img src="assets/icons8/3d-${name}.png" width="${size}" height="${size}" alt="" style="flex:none">`);
export const icons8Credit = () => html`<p class="xs" style="text-align:center;margin:0">Icons by <a href="https://icons8.com" target="_blank" rel="noopener" style="color:var(--accent)">Icons8</a></p>`;
export const icon = {
  today: i8('today'),
  people: i8('people'),
  chat: i8('chat'),
  gear: i8('gear'),
  trend: i8('trend'),
  clip: i8('clip'),
  dumbbell: i8('dumbbell'),
  chev: (o) => svg('<path d="M9 5l7 7-7 7"/>', { size: 14, w: 3, ...o }),
  back: (o) => svg('<path d="M15 5l-7 7 7 7"/>', { size: 22, w: 2.6, ...o }),
  plus: (o) => svg('<path d="M12 5v14M5 12h14"/>', o),
  check: (o) => svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', { size: 16, w: 3.2, stroke: '#fff', ...o }),
  up: (o) => svg('<path d="M12 19V5M6 11l6-6 6 6"/>', { size: 18, w: 2.6, stroke: '#fff', ...o }),
  trash: (o) => svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', o),
  bell: i8('bell'),
  trophy: i8('trophy'),
  flame: i8('flame'),
  scale: i8('scale'),
  timer: i8('timer'),
  bolt: i8('bolt'),
  sparkle: i8('sparkle'),
};

export const back = (href, label) => html`<a class="back" href="${href}">${icon.back()}${label}</a>`;

export function tabBar(tabs, current) {
  return html`<nav class="tabs glass" aria-label="Sections">${tabs.map((t) => html`
    <a class="tab" href="${t.href}" ${t.id === current ? raw('aria-current="page"') : ''}>${t.icon()}${t.label}${t.badge ? html`<span class="badge" aria-label="${t.badge} new">${t.badge}</span>` : ''}</a>`)}</nav>`;
}

export const initials = (name) => (name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const avColors = [['#FDEBDF', '#8A3B00'], ['#E6F4EA', '#1B6B30'], ['#F3E8FB', '#6B2A8F'], ['#FFF4D6', '#7A5200'], ['#E8EEFB', '#2647A8'], ['#E3F4F4', '#11605F']];
export function avatar(name, id = '', size = 40) {
  const n = [...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % avColors.length;
  return html`<span class="av" style="width:${size}px;height:${size}px;background:${avColors[n][0]};color:${avColors[n][1]};font-size:${Math.round(size * 0.38)}px">${initials(name)}</span>`;
}

// ── dates ──
export const todayISO = () => new Date().toLocaleDateString('en-CA');
export const addDays = (iso, d) => { const x = new Date(iso + 'T12:00:00'); x.setDate(x.getDate() + d); return x.toLocaleDateString('en-CA'); };
// The day on this phone: timestamps are stored in UTC, plain dates stay as they are.
export const dayOf = (v) => (String(v).length > 10 ? new Date(v).toLocaleDateString('en-CA') : String(v));
export const fmtDay = (iso) => {
  if (!iso) return '';
  const d = dayOf(iso);
  if (d === todayISO()) return 'Today';
  if (d === addDays(todayISO(), 1)) return 'Tomorrow';
  if (d === addDays(todayISO(), -1)) return 'Yesterday';
  return new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
};
export const fmtTime = (ts) => new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
export const daysAgo = (ts) => Math.floor((Date.now() - new Date(ts).getTime()) / 86400000);
export const ago = (ts) => {
  if (!ts) return 'never';
  const d = daysAgo(ts);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago';
};
export const longDate = () => new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

// ── line chart (SVG) ──
export function lineChart(points, { unit = '', label = 'Chart' } = {}) {
  if (points.length < 2) return html`<p class="s" style="margin:0">Two or more check-ins will draw a chart here.</p>`;
  const W = 320, H = 140, P = 14;
  const ys = points.map((p) => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (max - min < 1) { max += 0.5; min -= 0.5; }
  const x = (i) => P + (i * (W - 2 * P)) / (points.length - 1);
  const y = (v) => P + ((max - v) * (H - 2 * P)) / (max - min);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  const alt = `${label}: ` + points.map((p) => `${p.label} ${p.y}${unit}`).join(', ');
  return raw(`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}" preserveAspectRatio="none">
    <path d="${d}" fill="none" stroke="#C4410C" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${x(points.length - 1)}" cy="${y(last.y)}" r="5" fill="#C4410C"/></svg>`);
}

// ── photos: shrink before upload ──
export async function shrinkImage(file, maxSide = 1400) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return file;
  const s = Math.min(1, maxSide / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return await new Promise((r) => c.toBlob((b) => r(b || file), 'image/jpeg', 0.82));
}


// ── engagement pieces ──
const ringsSeen = new Set();
export function ring(pct, { size = 64, stroke = 8, color = '#C4410C', track = '#EFE7E2', label = '', inner = '' } = {}) {
  const seen = ringsSeen.has(label); ringsSeen.add(label); // draw a ring in only when its value is new
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, pct || 0));
  return raw(`<span style="position:relative;width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;flex:none" role="img" aria-label="${esc(label)}">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true" style="position:absolute;inset:0;transform:rotate(-90deg)">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
      ${v > 0 ? '' : '<!--'}<circle class="${seen ? '' : 'ringv'}" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${(c * v).toFixed(1)} ${c.toFixed(1)}"/>${v > 0 ? '' : '-->'}
    </svg><span style="position:relative;text-align:center;line-height:1">${inner}</span></span>`);
}

// Small vertical bar chart; last bar highlighted.
export function bars(values, { labels = [], label = 'Chart', height = 96, unit = '' } = {}) {
  const max = Math.max(1, ...values);
  return html`<div role="img" aria-label="${label}: ${values.map((v, i) => `${labels[i] || ''} ${v}${unit}`).join(', ')}" style="display:flex;align-items:flex-end;gap:6px;height:${height + 18}px">
    ${values.map((v, i) => html`<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;justify-content:flex-end;height:100%">
      <div style="width:100%;border-radius:6px;height:${Math.max(4, Math.round((v / max) * height))}px;background:${i === values.length - 1 ? 'var(--accent)' : '#F2C6AE'}"></div>
      <span style="font-size:11px;color:var(--muted);height:14px">${labels[i] || ''}</span></div>`)}</div>`;
}

const toneStyle = { risk: ['#FDE7EA', '#A3001A'], win: ['#E6F4EA', '#1B6B30'], plan: ['#FDEBDF', '#8A3B00'] };
export function insightRows(list, { showWho = false } = {}) {
  return html`<div class="card">${list.map((i) => html`
    <div class="row ins" style="align-items:center;min-height:64px">
      ${showWho && i.who ? avatar(i.who.full_name, i.who.id, 40) : html`<span class="av i3d">${icon3d(i.icon, 28)}</span>`}
      <div class="grow"><div class="t" style="font-weight:600;font-size:16px;line-height:21px">${i.title}</div><div class="s" style="font-size:14px;line-height:19px">${i.detail}</div></div>
      ${i.action ? html`<a class="chip" href="${i.action.href}" style="background:${toneStyle[i.tone][0]};color:${toneStyle[i.tone][1]}">${i.action.label}</a>` : ''}
    </div>`)}</div>`;
}

export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:30';
  const cols = ['#C4410C', '#F2C6AE', '#1B7F3B', '#FFB020', '#8A3B00'];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('i');
    const x = Math.random() * 100, d = 1.6 + Math.random() * 1.4, s = 6 + Math.random() * 6;
    p.style.cssText = `position:absolute;top:-20px;left:${x}%;width:${s}px;height:${s * 0.5}px;background:${cols[i % cols.length]};border-radius:2px;animation:fall ${d}s ${Math.random() * 0.4}s cubic-bezier(.2,.6,.4,1) forwards;transform:rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3500);
}

export const skeleton = () => html`<div class="page" aria-busy="true" aria-label="Loading">
  <div class="sk" style="width:40%;height:16px"></div><div class="sk" style="width:60%;height:34px"></div>
  <div class="sk" style="height:150px;border-radius:22px"></div><div class="sk" style="height:96px;border-radius:22px"></div><div class="sk" style="height:180px;border-radius:22px"></div></div>`;

export const kg = (v) => (Math.round(v) >= 1000 ? (v / 1000).toFixed(1) + ' t' : Math.round(v) + ' kg');


// ── artwork (assets/art) ──
export const art = (name, size = 120, alt = '') => html`<img src="assets/art/${name}.webp" width="${size}" height="${size}" alt="${alt}" loading="lazy" style="width:${size}px;height:${size}px;object-fit:contain;flex:none;border-radius:16px">`;
const exerciseArt = ['band-assisted-pull-up', 'box-squat', 'burpee', 'dead-hang', 'deadlift', 'glute-bridge', 'goblet-squat', 'hip-thrust', 'jumping-jack', 'lunge', 'mountain-climber', 'plank', 'pull-up', 'push-up', 'row', 'shoulder-press', 'squat', 'stretch'];
export function exerciseImage(name) {
  const slug = String(name || '').toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  if (exerciseArt.includes(slug)) return slug;
  return [...exerciseArt].sort((a, b) => b.length - a.length).find((k) => slug.includes(k)) || (slug.includes('stretch') || slug.includes('mobility') ? 'stretch' : null);
}
export const emptyState = (name, title, text) => html`<div class="card pad" style="display:flex;gap:16px;align-items:center">${art(name, 84)}<div><div class="t" style="font-weight:600">${title}</div><div class="s">${text}</div></div></div>`;
