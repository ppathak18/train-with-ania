// Small helpers: safe HTML templates, mounting, icons, tab bars, charts, dates.

import { picOf, fillPics, go } from './state.js';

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
let shownHash = null, skTimer = null, lastTab = null;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Buttons show a spinner while their work runs, ignore repeat taps, and never fail silently.
function run(btn, fn) {
  if (btn?.getAttribute('aria-busy') === 'true') return;
  const r = fn();
  if (typeof r?.then !== 'function') return;
  btn?.setAttribute('aria-busy', 'true');
  r.catch((e) => { if (e === MOVED) return; console.error(e); toast(e.message || 'That didn’t work. Please try again.'); }).finally(() => btn?.removeAttribute('aria-busy'));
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

// A page that is still loading when the person opens another one must not draw over it. The router starts a
// visit for every page it opens; a page that waits for data takes its own `mount` and `go` first. Once a
// newer visit has started, that `mount` stops the page with MOVED and that `go` does nothing.
let visit = 0;
export const MOVED = new Error('Another page was opened');
export const startVisit = () => ++visit;
export function thisVisit() { const mine = visit; return () => { if (mine !== visit) throw MOVED; }; }
export function openPage() {
  const mine = visit, check = thisVisit();
  return { mount: (view, handlers) => { check(); mount(view, handlers); }, go: (hash) => { if (mine === visit) go(hash); } };
}

export function mount(view, handlers = {}) {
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
  window.scrollTo(0, 0);
  // Tell the browser tab and screen readers which page this is.
  const h1 = root.querySelector('h1');
  if (h1) {
    const name = h1.innerText.replace(/\s+/g, ' ').trim();
    document.title = name === 'Train with Ania' ? name : `${name} · Train with Ania`;
    if (shownHash != null && shownHash !== location.hash) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
    shownHash = location.hash;
  }
}

// Redraw the page that is already open, changing only what differs. Buttons and boxes stay the same objects,
// so a tap, a half-typed word or an open photo menu isn't lost. Give repeated or optional parts a data-key.
export function refresh(view) {
  const t = document.createElement('template'); t.innerHTML = String(view);
  same(app(), t.content);
}
const keyOf = (x) => x.dataset?.key;
function same(old, now) {
  let at = old.firstChild;
  for (const want of [...now.childNodes]) {
    let hit = at;
    while (hit && (hit.nodeName !== want.nodeName || keyOf(hit) !== keyOf(want))) hit = hit.nextSibling;
    if (!hit) { old.insertBefore(want, at); continue; }
    while (at !== hit) { const gone = at; at = at.nextSibling; gone.remove(); }
    at = hit.nextSibling;
    if (hit.nodeType !== 1) { if (hit.data !== want.data) hit.data = want.data; continue; }
    if (hit.inert || hit.disabled) continue; // still saving: it is redrawn when that ends
    for (const a of [...hit.attributes]) if (!want.hasAttribute(a.name)) hit.removeAttribute(a.name);
    for (const a of want.attributes) if (hit.getAttribute(a.name) !== a.value) hit.setAttribute(a.name, a.value);
    same(hit, want);
  }
  while (at) { const gone = at; at = at.nextSibling; gone.remove(); }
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

export function toast(msg) { if (msg === MOVED.message) return;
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

// ── icons ──
// Small controls (arrows, plus, tick, bin) are drawn here; the rest are Ania's own set in assets/icons.
const svg = (d, { size = 24, stroke = 'currentColor', w = 2, fill = 'none' } = {}) =>
  raw(`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`);
// White PNGs used as a mask, so each icon takes the colour of the text around it.
const own = (name) => ({ size = 24, stroke = 'currentColor' } = {}) =>
  raw(`<span aria-hidden="true" class="ic" style="width:${size}px;height:${size}px;background-color:${stroke};-webkit-mask-image:url(assets/icons/${name}.png);mask-image:url(assets/icons/${name}.png)"></span>`);
export const icon3d = (name, size = 28) => icon[name]({ size: size });
export const icon = {
  today: own('today'),
  people: own('people'),
  chat: own('chat'),
  gear: own('gear'),
  trend: own('trend'),
  clip: own('clip'),
  dumbbell: own('dumbbell'),
  chev: (o) => svg('<path d="M9 5l7 7-7 7"/>', { size: 14, w: 3, ...o }),
  back: (o) => svg('<path d="M15 5l-7 7 7 7"/>', { size: 22, w: 2.6, ...o }),
  share: (o) => svg('<path d="M12 15V4M8 7.5L12 3.5l4 4M6 11H5v9h14v-9h-1"/>', o),
  plus: (o) => svg('<path d="M12 5v14M5 12h14"/>', o),
  check: (o) => svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', { size: 16, w: 3.2, ...o }),
  up: (o) => svg('<path d="M12 19V5M6 11l6-6 6 6"/>', { size: 18, w: 2.6, ...o }),
  play: (o) => svg('<path d="M7 4.5v15l12-7.5z"/>', { fill: 'currentColor', ...o }),
  trash: (o) => svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', o),
  camera: (o) => svg('<path d="M4 8h3.2l1.6-2.5h6.4L16.8 8H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.2" r="3.3"/>', o),
  bell: own('bell'),
  trophy: own('trophy'),
  flame: own('flame'),
  scale: own('scale'),
  timer: own('timer'),
  bolt: own('bolt'),
  sparkle: own('sparkle'),
  home: own('home'),
  sun: own('sun'),
  moon: own('moon'),
  bowl: own('bowl'),
};

export const back = (href, label) => html`<a class="back" href="${href}">${icon.back()}${label}</a>`;

export function tabBar(tabs, current) {
  return html`<nav class="tabs glass" aria-label="Sections">${tabs.map((t) => html`
    <a class="tab" href="${t.href}" ${t.id === current ? raw('aria-current="page"') : ''}>${t.icon()}${t.label}${t.badge ? html`<span class="badge" aria-label="${t.badge} new">${t.badge}</span>` : ''}</a>`)}</nav>`;
}

export const initials = (name) => (name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const avColors = [['#1D4A5E', '#D5EFFB'], ['#6B352A', '#FFDFD5'], ['#3A4347', '#FFFFFF'], ['#5A4522', '#FBE7BF'], ['#3C3866', '#E0DCFF'], ['#26502F', '#D3F3CC']];
export function avatar(name, id = '', size = 40) {
  const n = [...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % avColors.length;
  const pic = picOf(id);
  if (pic && !pic.url) fillPics();
  return html`<span class="av" style="width:${size}px;height:${size}px;background:${avColors[n][0]};color:${avColors[n][1]};font-size:${Math.round(size * 0.38)}px">${initials(name)}${pic ? html`<img alt="" data-pic="${pic.path}" ${pic.url ? html`src="${pic.url}"` : ''}>` : ''}</span>`;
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
// A date that stays right when a message is read later, like "Sat 26 Dec".
export const dateOf = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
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
  const gid = 'fill' + Math.random().toString(36).slice(2, 8);
  return raw(`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}" preserveAspectRatio="none">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5DCE40" stop-opacity=".34"/><stop offset="1" stop-color="#5DCE40" stop-opacity="0"/></linearGradient></defs>
    <path d="${d} L${x(points.length - 1).toFixed(1)},${H} L${P},${H} Z" fill="url(#${gid})"/>
    <path d="${d}" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${x(points.length - 1)}" cy="${y(last.y)}" r="6" fill="#5DCE40"/></svg><div class="chartdays xs" aria-hidden="true"><span>${esc(points[0].label)}</span><span>${esc(last.label)}</span></div>`);
}

// ── photos: shrink before upload ──
export async function shrinkImage(file, maxSide = 1400) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw new Error('One photo can’t be opened. Try a JPEG or PNG.'); // never send the original: it can hold the location
  const s = Math.min(1, maxSide / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('One photo can’t be opened. Try another one.'))), 'image/jpeg', 0.82));
}

// A small square for a profile picture, cut from the middle (a little higher on tall photos, where faces are).
export async function squareImage(file, side = 512) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw new Error('That picture can’t be opened. Try a JPEG or PNG.');
  const s = Math.min(img.width, img.height), c = document.createElement('canvas');
  c.width = c.height = Math.min(side, s);
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) * 0.35, s, s, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('That picture can’t be opened. Try another one.'))), 'image/jpeg', 0.85));
}

// ── engagement pieces ──
const ringsSeen = new Set();
export function ring(pct, { size = 64, stroke = 8, color = '#5DCE40', track = 'rgba(255,255,255,.12)', label = '', inner = '' } = {}) {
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
      <div class="bar" style="width:100%;border-radius:8px;height:${Math.max(4, Math.round((v / max) * height))}px;background:${i === values.length - 1 ? 'var(--green)' : 'rgba(255,255,255,.28)'}"></div>
      <span style="font-size:12px;color:var(--muted);height:14px">${labels[i] || ''}</span></div>`)}</div>`;
}

const toneStyle = { risk: ['#fff', '#09090A'], win: ['var(--green-soft)', 'var(--green-text)'], plan: ['rgba(255,255,255,.12)', '#fff'] };
export function insightRows(list, { showWho = false, tap = false } = {}) {
  // tap: the whole row opens the page, which leaves the full width for the words.
  if (tap) return html`<div class="card">${list.map((i) => { const inner = html`<span class="av i3d ${i.tone}">${icon3d(i.icon, 24)}</span><div class="grow"><div class="t" style="font-weight:500">${i.title}</div><div class="s">${i.detail}</div></div>`; return i.action ? html`<a class="row ins" href="${i.action.href}">${inner}<span class="chev">${icon.chev()}</span></a>` : html`<div class="row ins">${inner}</div>`; })}</div>`;
  return html`<div class="card">${list.map((i) => html`
    <div class="row ins" style="align-items:center;min-height:64px">
      ${showWho && i.who ? avatar(i.who.full_name, i.who.id, 40) : html`<span class="av i3d">${icon3d(i.icon, 24)}</span>`}
      <div class="grow"><div class="t" style="font-weight:500;font-size:16px;line-height:21px">${i.title}</div><div class="s" style="font-size:14px;line-height:19px">${i.detail}</div></div>
      ${i.action ? html`<a class="chip" href="${i.action.href}" style="background:${toneStyle[i.tone][0]};color:${toneStyle[i.tone][1]}">${i.action.label}</a>` : ''}
    </div>`)}</div>`;
}

// Ania's list: one row per client. The main task has the button, the others are small links under it.
export const clientTasks = (list) => html`<div class="card">${list.map((i) => html`
  <div class="row ins tasks">${avatar(i.who.full_name, i.who.id, 40)}<div class="grow"><div class="t">${i.title}</div><div class="s">${i.detail}</div></div>
    ${i.action ? html`<a class="chip" href="${i.action.href}" style="background:${toneStyle[i.tone][0]};color:${toneStyle[i.tone][1]}">${i.action.label}</a>` : ''}
    ${i.also.length ? html`<div class="also">${i.also.map((x) => html`<a class="chip" href="${x.action.href}" aria-label="${x.title}. ${x.detail}">${x.short}</a>`)}</div>` : ''}</div>`)}</div>`;

// Numbers marked data-up count up once. Screen readers and anyone who prefers less motion get the final number at once.
export function countUp(root = document) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const el of root.querySelectorAll('[data-up]')) {
    const final = el.textContent, m = final.match(/\d+(\.\d+)?/);
    if (!m || !Number(m[0])) continue;
    const digits = (m[1] || '').length ? 1 : 0, t0 = performance.now();
    el.setAttribute('aria-label', final);
    const step = (now) => {
      const x = Math.min(1, (now - t0) / 800);
      el.textContent = x < 1 ? final.replace(m[0], (Number(m[0]) * (1 - (1 - x) ** 3)).toFixed(digits)) : final;
      if (x < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:30';
  const cols = ['#FFFFFF', '#5DCE40', '#BBC8CF', '#86E36C', '#3C7F9C'];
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


// A round mark for empty states and finished moments: an icon, no artwork.
export const mark = (name, size = 64, tone = '') => html`<span class="mark ${tone}" style="--d:${size}px">${icon[name]({ size: Math.round(size * 0.44), stroke: 'currentColor' })}</span>`;
export const emptyState = (name, title, text) => html`<div class="card pad" style="display:flex;gap:16px;align-items:center">${mark(name, 56)}<div><div class="t" style="font-weight:500">${title}</div><div class="s">${text}</div></div></div>`;
