// Ania's exercise library: its pages, the picker used when making a workout, and the "how to" sheet clients see.
import { html, openPage, toast, formData, icon, back, emptyState } from './ui.js';
import { sb, go, q } from './state.js';

const AREAS = ['Legs', 'Glutes', 'Push', 'Pull', 'Core', 'Full body', 'Cardio', 'Mobility'];
// Names only: Ania adds her own videos and words.
const COMMON = {
  Legs: ['Back squat', 'Goblet squat', 'Leg press', 'Walking lunge', 'Split squat', 'Step-up', 'Leg curl', 'Calf raise'],
  Glutes: ['Hip thrust', 'Glute bridge', 'Romanian deadlift', 'Cable kickback'],
  Push: ['Push-up', 'Bench press', 'Dumbbell shoulder press', 'Incline dumbbell press', 'Lateral raise', 'Triceps pushdown'],
  Pull: ['Lat pulldown', 'Seated cable row', 'Dumbbell row', 'Pull-up', 'Face pull', 'Biceps curl'],
  Core: ['Plank', 'Side plank', 'Dead bug', 'Bird dog'],
  'Full body': ['Deadlift', 'Kettlebell swing', 'Burpee'],
  Cardio: ['Incline walk', 'Rowing machine', 'Cycling'],
  Mobility: ['Cat-cow', 'Hip flexor stretch', 'World’s greatest stretch'],
};

export const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
export const loadLibrary = () => q(sb.from('exercises').select('*').order('name'));
const byName = (a, b) => a.name.localeCompare(b.name);

// Reads a pasted link. YouTube and Vimeo play inside the app; any other https link opens in a new tab.
export function parseVideo(link) {
  const s = String(link || '').trim();
  if (!s) return null;
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  if (!u.hostname.includes('.') || u.username || /\s/.test(s)) return null;
  u.protocol = 'https:';
  const host = u.hostname.replace(/^(www|m|music)\./, ''), path = u.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? path[0] : path[0] === 'watch' ? u.searchParams.get('v') : ['shorts', 'embed', 'live'].includes(path[0]) ? path[1] : null;
    if (!/^[\w-]{11}$/.test(id || '')) return null;
    const start = parseInt(u.searchParams.get('t') || u.searchParams.get('start'), 10);
    return { url: u.href, site: 'YouTube', tall: path[0] === 'shorts', embed: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0${start > 0 ? '&start=' + start : ''}` };
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const at = path.findIndex((x) => /^\d+$/.test(x)), hash = u.searchParams.get('h') || path[at + 1];
    if (at < 0) return null;
    return { url: u.href, site: 'Vimeo', embed: `https://player.vimeo.com/video/${path[at]}?dnt=1${/^[0-9a-f]+$/i.test(hash || '') ? '&h=' + hash : ''}` };
  }
  return { url: u.href, site: host };
}

// ── sheets that open over the page, so nothing typed underneath is lost ──
export function sheet(title, body) {
  const d = document.createElement('dialog'), from = document.activeElement;
  d.className = 'sheet'; d.setAttribute('aria-label', title);
  d.innerHTML = String(html`<div class="sheethead"><h2 tabindex="-1" autofocus>${title}</h2><button type="button" class="chip" data-close>Close</button></div>${body}`);
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  d.addEventListener('close', () => { d.remove(); if (from?.isConnected) from.focus({ preventScroll: true }); });
  document.getElementById('app').append(d);
  d.showModal();
  return d;
}

// Nothing is loaded from the video site until this opens.
export function showHow(ex) {
  const v = parseVideo(ex.video_url);
  sheet(ex.name, html`
    ${v?.embed ? html`<div class="video ${v.tall ? 'tall' : ''}"><iframe src="${v.embed}" title="${ex.name} video" allow="fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : ''}
    ${ex.how ? html`<p class="how">${ex.how}</p>` : ''}
    ${v ? html`<a class="${v.embed ? 'link' : 'btn primary'}" style="align-self:center" target="_blank" rel="noopener" href="${v.url}">${v.embed ? 'Video not playing? Open it in ' + v.site : 'Watch on ' + v.site}</a>` : ''}`);
}
export const howButton = (ex, i) => (ex && (ex.video_url || ex.how) ? html`<button type="button" class="chip howto" data-act="how" data-i="${i}" aria-label="How to do ${ex.name}">${ex.video_url ? icon.play({ size: 14 }) : ''}${ex.video_url ? 'Watch how' : 'How to'}</button>` : '');

// Choose one or more exercises; onAdd gets their names in the order they were ticked.
export function pickExercises(lib, onAdd) {
  const chosen = [];
  let text = '';
  const d = sheet('Choose exercises', html`${lib.length ? html`<input class="in" type="search" placeholder="Search your library" aria-label="Search your library">
    <div class="picklist"></div><button type="button" class="btn primary" data-add disabled>Add</button>`
    : html`<p class="how">Your library is empty. Save this workout first, then add exercises in Settings, under Exercise library.</p>`}`);
  if (!lib.length) return;
  const list = d.querySelector('.picklist'), add = d.querySelector('[data-add]');
  const draw = () => {
    const hit = lib.filter((x) => (x.name + ' ' + (x.area || '')).toLowerCase().includes(text));
    list.innerHTML = String(hit.length ? html`<div class="card">${hit.map((x) => html`<label class="row"><input type="checkbox" value="${x.id}" ${chosen.includes(x.id) ? 'checked' : ''}><span class="grow"><span class="t">${x.name}</span><span class="s">${[x.area, x.video_url && 'Video'].filter(Boolean).join(' · ')}</span></span></label>`)}</div>` : html`<p class="empty">Nothing matches “${text}”.</p>`);
  };
  d.querySelector('[type=search]').addEventListener('input', (e) => { text = e.target.value.trim().toLowerCase(); draw(); });
  list.addEventListener('change', (e) => {
    const { value, checked } = e.target;
    if (checked) chosen.push(value); else chosen.splice(chosen.indexOf(value), 1);
    add.disabled = !chosen.length; add.textContent = chosen.length ? `Add ${chosen.length} exercise${chosen.length > 1 ? 's' : ''}` : 'Add';
  });
  add.addEventListener('click', () => { d.close(); onAdd(chosen.map((id) => lib.find((x) => x.id === id).name)); });
  draw();
}

// Swap one exercise in a workout: the same area first, then the rest. onPick gets an exercise, or null for the planned one.
export function swapSheet(lib, item, onPick) {
  const planned = item.swapped_from || item.exercise, area = lib.find((x) => same(x.name, planned))?.area;
  const rest = lib.filter((x) => !same(x.name, item.exercise) && !same(x.name, planned));
  let text = '';
  const d = sheet('Swap ' + item.exercise, html`<p class="s" style="margin:0">Only for this workout. If something hurts, stop and message Ania.</p>
    ${item.swapped_from ? html`<button type="button" class="btn ghost" data-pick="">Back to ${planned}</button>` : ''}
    ${rest.length ? html`<input class="in" type="search" placeholder="Search exercises" aria-label="Search exercises"><div class="picklist"></div>` : html`<p class="how">There is nothing to swap with yet. Ask Ania for another exercise.</p>`}`);
  const list = d.querySelector('.picklist');
  const rows = (title, xs) => (xs.length ? html`<h3 class="sh">${title}</h3><div class="card">${xs.map((x) => html`<button type="button" class="row pickrow" data-pick="${x.id}"><span class="grow"><span class="t">${x.name}</span><span class="s">${[x.area, x.video_url && 'Video'].filter(Boolean).join(' · ')}</span></span></button>`)}</div>` : '');
  const draw = () => {
    const hit = rest.filter((x) => (x.name + ' ' + (x.area || '')).toLowerCase().includes(text)), near = area ? hit.filter((x) => x.area === area) : [];
    list.innerHTML = String(hit.length ? html`${rows('Also ' + (area || '').toLowerCase(), near)}${rows(near.length ? 'Other exercises' : 'Exercises', hit.filter((x) => !near.includes(x)))}` : html`<p class="empty">Nothing matches “${text}”.</p>`);
  };
  d.querySelector('[type=search]')?.addEventListener('input', (e) => { text = e.target.value.trim().toLowerCase(); draw(); });
  d.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (!b) return; d.close(); onPick(lib.find((x) => x.id === b.dataset.pick) || null); });
  if (list) draw();
}

// ── pages ──
export async function libraryRoute([id]) {
  if (id) return editPage(id === 'new' ? null : id);
  return listPage();
}

async function listPage() {
  const { mount } = openPage();
  let lib = await loadLibrary(), text = '', show = 'all';
  const missing = () => Object.entries(COMMON).flatMap(([area, names]) => names.map((name) => ({ name, area }))).filter((c) => !lib.some((x) => same(x.name, c.name)));
  const draw = () => {
    const hit = lib.filter((x) => (show === 'all' || (show === 'none' ? !x.video_url : x.area === show)) && (x.name + ' ' + (x.area || '')).toLowerCase().includes(text));
    document.getElementById('list').innerHTML = String(hit.length ? html`<div class="card">${hit.map((x) => html`
      <a class="row" href="#/coach/library/${x.id}"><div class="grow"><div class="t">${x.name}</div><div class="s">${[x.area, x.video_url ? 'Video' : 'No video yet'].filter(Boolean).join(' · ')}</div></div><span class="chev">${icon.chev()}</span></a>`)}</div>`
      : lib.length ? html`<p class="empty">No exercises match.</p>` : emptyState('dumbbell', 'Your library is empty', 'Add your own exercises, or start with common ones and add videos later.'));
    document.getElementById('sum').textContent = lib.length ? `${lib.length} exercise${lib.length > 1 ? 's' : ''} · ${lib.filter((x) => x.video_url).length} with video` : '';
    document.getElementById('find').hidden = !lib.length;
    const n = missing().length, c = document.getElementById('common');
    c.hidden = !n; c.textContent = `Add ${n} common exercises`;
  };
  mount(html`<div class="page notabs">${back('#/coach/settings', 'Settings')}
    <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:12px;padding:0 4px"><h1 class="sm">Exercise library</h1>
      <a href="#/coach/library/new" class="chip light" style="height:44px;padding:0 18px">${icon.plus({ size: 16 })}&nbsp;Add</a></div>
    <div id="find" style="display:flex;flex-direction:column;gap:14px"><input class="in" type="search" id="search" placeholder="Search exercises" aria-label="Search exercises">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:0 4px"><span class="xs" id="sum" role="status"></span>
      <select class="chip" data-change="show" aria-label="Show" style="background:var(--fill);color:var(--ink)"><option value="all">All</option><option value="none">No video yet</option>${AREAS.map((a) => html`<option>${a}</option>`)}</select></div></div>
    <div id="list"></div>
    <button class="btn ghost" id="common" data-act="common" hidden></button>
  </div>`, {
    show(el) { show = el.value; draw(); },
    async common() {
      const add = missing();
      lib = [...lib, ...await q(sb.from('exercises').insert(add).select())].sort(byName);
      draw(); toast(`${add.length} exercises added. Tap one to add its video.`);
    },
  });
  document.getElementById('search').addEventListener('input', (e) => { text = e.target.value.trim().toLowerCase(); draw(); });
  draw();
}

async function editPage(id) {
  const { mount, go } = openPage();
  const x = id ? await q(sb.from('exercises').select('*').eq('id', id).single()) : { name: '', area: '', how: '', video_url: '' };
  mount(html`<div class="page notabs">${back('#/coach/library', 'Exercise library')}
    <h1 class="sm">${id ? x.name : 'New exercise'}</h1>
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px">
      <div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        <label class="field"><span>Name</span><input class="in" name="name" value="${x.name}" maxlength="80" placeholder="e.g. Goblet squat" required></label>
        <label class="field"><span>Area</span><select class="in" name="area"><option value="">Not set</option>${AREAS.map((a) => html`<option ${x.area === a ? 'selected' : ''}>${a}</option>`)}</select></label>
        <div class="field"><label for="video">Video link (optional)</label><input class="in" name="video_url" id="video" inputmode="url" autocapitalize="none" autocorrect="off" value="${x.video_url || ''}" placeholder="Paste a YouTube or Vimeo link" aria-describedby="vsay">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:36px"><span class="xs" id="vsay" role="status"></span><button type="button" class="chip" data-act="preview" id="preview" hidden>${icon.play({ size: 14 })}&nbsp;Preview</button></div></div>
        <label class="field"><span>How to do it (optional)</span><textarea class="in" name="how" maxlength="1000" placeholder="Set-up, what to feel, common mistakes">${x.how || ''}</textarea></label>
      </div>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Save exercise</button>
      ${id ? html`<button class="btn danger" type="button" data-act="del">Delete exercise</button>` : ''}
    </form></div>`, {
    preview(el) { const f = el.form; showHow({ name: f.name.value.trim() || 'Video', video_url: f.video_url.value, how: f.how.value.trim() }); },
    async save(f) {
      const d = formData(f), err = f.querySelector('#err'), v = parseVideo(d.video_url), name = d.name.trim();
      err.textContent = '';
      if (!name) { err.textContent = 'Give the exercise a name.'; f.elements.name.focus(); return; }
      if (d.video_url.trim() && !v) { err.textContent = 'That video link doesn’t work. Copy it again from YouTube or Vimeo.'; f.video_url.focus(); return; }
      const row = { name, area: d.area || null, how: d.how.trim() || null, video_url: v?.url || null };
      try { await q(id ? sb.from('exercises').update(row).eq('id', id).select().single() : sb.from('exercises').insert(row).select().single()); }
      catch (e) { err.textContent = /duplicate|unique/i.test(e.message) ? `You already have an exercise called ${name}.` : e.message; return; }
      toast('Exercise saved'); go('#/coach/library');
    },
    async del() {
      if (!confirm(`Delete ${x.name}? Workouts keep the name but lose its video.`)) return;
      await q(sb.from('exercises').delete().eq('id', id)); toast('Deleted'); go('#/coach/library');
    },
  });
  const box = document.getElementById('video');
  const say = () => {
    const v = parseVideo(box.value);
    document.getElementById('vsay').textContent = !box.value.trim() ? 'For a private video, set it to Unlisted on YouTube.' : !v ? 'This link isn’t complete yet.' : v.embed ? `${v.site} video. It plays inside the app.` : `Opens on ${v.site}.`;
    document.getElementById('preview').hidden = !v;
  };
  box.addEventListener('input', () => { document.getElementById('err').textContent = ''; say(); }); say();
}
