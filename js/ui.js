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
export function mount(view, handlers = {}) {
  cleanup.forEach((f) => { try { f(); } catch (e) { /* ignore */ } });
  cleanup = [];
  const root = app();
  root.innerHTML = String(view);
  root.onclick = (e) => {
    const el = e.target.closest('[data-act]');
    if (el && handlers[el.dataset.act]) { e.preventDefault(); handlers[el.dataset.act](el, e); }
  };
  root.onsubmit = (e) => {
    const f = e.target.closest('[data-form]');
    if (f && handlers[f.dataset.form]) { e.preventDefault(); handlers[f.dataset.form](f, e); }
  };
  root.onchange = (e) => {
    const el = e.target.closest('[data-change]');
    if (el && handlers[el.dataset.change]) handlers[el.dataset.change](el, e);
  };
  window.scrollTo(0, 0);
}

export const loading = () => mount(html`<div class="loading">Loading…</div>`);

export function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

export const formData = (f) => Object.fromEntries(new FormData(f).entries());
export const num = (v) => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));

// ── icons (stroke SVG) ──
const svg = (d, { size = 24, stroke = 'currentColor', w = 2, fill = 'none' } = {}) =>
  raw(`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`);
export const icon = {
  today: (o) => svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>', o),
  people: (o) => svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14.5a5 5 0 0 1 4.5 5"/>', o),
  chat: (o) => svg('<path d="M4 5h16v11H9l-5 4z"/>', o),
  gear: (o) => svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', o),
  trend: (o) => svg('<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>', o),
  clip: (o) => svg('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>', o),
  dumbbell: (o) => svg('<path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12"/>', o),
  chev: (o) => svg('<path d="M9 5l7 7-7 7"/>', { size: 14, w: 3, ...o }),
  back: (o) => svg('<path d="M15 5l-7 7 7 7"/>', { size: 22, w: 2.6, ...o }),
  plus: (o) => svg('<path d="M12 5v14M5 12h14"/>', o),
  check: (o) => svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', { size: 16, w: 3.2, stroke: '#fff', ...o }),
  up: (o) => svg('<path d="M12 19V5M6 11l6-6 6 6"/>', { size: 18, w: 2.6, stroke: '#fff', ...o }),
  trash: (o) => svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', o),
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
export const fmtDay = (iso) => {
  if (!iso) return '';
  const d = String(iso).slice(0, 10);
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
