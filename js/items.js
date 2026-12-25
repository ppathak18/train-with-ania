// The list of exercises Ania fills in, shared by single workouts and program days.
import { html, num, icon } from './ui.js';
import { pickExercises, same } from './library.js';
import { DEFAULT, trackOf, tidyPlan, marks, planSecs } from './track.js';

const blank = () => ({ exercise: '', sets: 3, reps: '10', load: '', rest_s: 90, cue: '', track: 'reps', with_next: false });
// Cardio and holds start with a time, so Ania doesn't have to change them each time.
const isHold = (name) => /\b(plank|hold|hang|wall sit|l-sit)\b/i.test(name || '');
const fresh = (exercise, area) => ({ ...blank(), exercise, ...(area === 'Cardio' ? { track: 'time', sets: 1, reps: '20 min' } : isHold(exercise) ? { track: 'time', reps: DEFAULT.time } : {}) });
// AI drafts write a time as "30 s" and don't say how it is counted.
const guess = (it) => (it.track ? it : { ...it, track: /^\s*\d/.test(it.reps || '') && planSecs(it.reps) != null ? 'time' : 'reps' });
const byPlace = (a, b) => (a.position ?? 0) - (b.position ?? 0);
// A copy goes back to the exercise Ania planned: its weight and tip don't fit the one a client swapped in.
export const copyItems = (list, keepId) => [...list].sort(byPlace).map(({ id, exercise, swapped_from, sets, reps, load, rest_s, cue, track, with_next }) => ({ ...(keepId ? { id } : {}), exercise: (!keepId && swapped_from) || exercise, sets, reps, load: load || '', rest_s, cue: cue || '', track: track || 'reps', with_next: Boolean(with_next) }));

// mayRemove(item) can stop a removal, for example when sets were already logged.
export function itemsEditor(start, lib, mayRemove = () => true) {
  let items = start.length ? start : [blank()];
  const inLib = (name) => { const x = lib.find((e) => same(e.name, name)); return !x ? '' : x.video_url ? 'From your library, with video' : 'From your library, no video yet'; };
  const row = (it, i, mark, last) => html`<div class="card pad" style="display:flex;flex-direction:column;gap:10px">
    <div style="display:flex;gap:10px;align-items:center"><span class="av" style="width:28px;height:28px;font-size:13px">${mark}</span>
      <input class="in grow" data-i="${i}" data-k="exercise" value="${it.exercise}" placeholder="Exercise name" aria-label="Exercise ${i + 1} name" list="lib" data-change="named" autocomplete="off" required>
      ${i ? html`<button type="button" class="tick" data-act="moveup" data-i="${i}" aria-label="Move exercise ${i + 1} up" style="color:var(--muted);margin-right:-8px">${icon.up({ size: 18 })}</button>` : ''}
      <button type="button" class="tick" data-act="remove" data-i="${i}" aria-label="Remove exercise ${i + 1}" style="color:var(--muted)">${icon.trash({ size: 20 })}</button></div>
    <div class="xs inlib" id="lib-${i}">${inLib(it.exercise)}</div>
    <div class="seg mini" role="radiogroup" aria-label="Count exercise ${i + 1} in">${[['reps', 'Reps'], ['time', 'Time'], ['distance', 'Distance']].map(([k, l]) => html`<label><input type="radio" name="track-${i}" value="${k}" data-i="${i}" data-change="track" ${trackOf(it) === k ? 'checked' : ''}><span>${l}</span></label>`)}</div>
    <div class="plan4">
      <label class="field"><span>Sets</span><input class="in" data-i="${i}" data-k="sets" inputmode="numeric" value="${it.sets}"></label>
      <label class="field"><span>${{ reps: 'Reps', time: 'Time', distance: 'Distance' }[trackOf(it)]}</span><input class="in" data-i="${i}" data-k="reps" value="${it.reps}" placeholder="${DEFAULT[trackOf(it)]}"></label>
      <label class="field"><span>Load</span><input class="in" data-i="${i}" data-k="load" value="${it.load}" placeholder="20 kg"></label>
      <label class="field"><span>Rest s</span>${it.with_next && !last ? html`<input class="in" value="none" disabled>` : html`<input class="in" data-i="${i}" data-k="rest_s" inputmode="numeric" value="${it.rest_s ?? ''}">`}</label>
    </div>
    <input class="in" data-i="${i}" data-k="cue" value="${it.cue || ''}" placeholder="Coaching cue (optional)" aria-label="Exercise ${i + 1} cue">
  </div>
  ${last ? '' : html`<button type="button" class="chip tie" data-act="link" data-i="${i}" aria-pressed="${it.with_next ? 'true' : 'false'}" aria-label="Exercise ${i + 1} and ${i + 2} back to back">${it.with_next ? 'Back to back, no rest' : 'Superset with the next'}</button>`}`;
  const draw = () => { const names = marks(items); document.getElementById('items').innerHTML = items.map((it, i) => String(row(it, i, names[i], i === items.length - 1))).join(''); };
  const read = () => document.querySelectorAll('#items [data-k]').forEach((el) => { items[+el.dataset.i][el.dataset.k] = el.value; });
  // Taking out the last one of a superset must not tie the one before it to a stranger.
  const cut = (i) => { if (i && !items[i].with_next) items[i - 1].with_next = false; items.splice(i, 1); };
  const at = (sel) => document.querySelector(`#items ${sel}`);
  return {
    draw,
    set(list) { items = list.length ? list.map(guess) : [blank()]; draw(); },
    // The filled-in exercises, and the same ones cleaned up for the database.
    result() {
      read();
      const before = items.length;
      for (let i = items.length - 1; i >= 0; i--) if (!items[i].exercise.trim()) cut(i);
      const clean = [...items]; if (!items.length) items.push(blank());
      if (items.length !== before) draw(); // the boxes on the page must keep matching the list
      return { clean, rows: clean.map((it, i) => ({
        position: i, exercise: it.exercise.trim(), sets: Math.max(1, Math.min(20, parseInt(it.sets, 10) || 3)),
        reps: tidyPlan(trackOf(it), it.reps), load: String(it.load || '').trim() || null, rest_s: num(it.rest_s), cue: String(it.cue || '').trim() || null, track: trackOf(it), with_next: Boolean(it.with_next) && i < clean.length - 1,
      })) };
    },
    view: html`<div id="items" style="display:flex;flex-direction:column;gap:12px"></div>
      <datalist id="lib">${lib.map((x) => html`<option value="${x.name}"></option>`)}</datalist>
      <button type="button" class="btn ghost" data-act="pick">${icon.dumbbell({ size: 20 })} Choose from library</button>
      <button type="button" class="btn ghost" data-act="add" style="border:1px dashed var(--edge-strong)">${icon.plus({ size: 18 })} Add exercise</button>`,
    handlers: {
      add() { read(); items.push(blank()); draw(); document.getElementById('items').lastElementChild.classList.add('add-in'); document.querySelector(`[data-i="${items.length - 1}"][data-k=exercise]`).focus(); },
      named(el) {
        const i = +el.dataset.i; read(); document.getElementById('lib-' + i).textContent = inLib(el.value);
        // A new exercise that is clearly cardio or a hold starts with a time.
        const x = fresh(el.value.trim(), lib.find((e) => same(e.name, el.value))?.area), it = items[i];
        if (it.id || x.track === 'reps' || trackOf(it) !== 'reps' || it.reps !== '10') return;
        Object.assign(it, { track: x.track, reps: x.reps, sets: x.sets }); draw(); at(`[data-i="${i}"][data-k=sets]`).focus();
      },
      track(el) {
        const i = +el.dataset.i; read();
        Object.assign(items[i], { track: el.value, reps: DEFAULT[el.value], ...(el.value === 'distance' && String(items[i].sets) === '3' ? { sets: 1 } : {}) }); draw(); at(`input[name="track-${i}"]:checked`).focus();
      },
      link(el) { const i = +el.dataset.i; read(); items[i].with_next = !items[i].with_next; draw(); at(`[data-act=link][data-i="${i}"]`).focus(); },
      // The links stay where they are, so an exercise can be moved into a superset.
      moveup(el) {
        const i = +el.dataset.i, a = items[i - 1], b = items[i]; read();
        [a.with_next, b.with_next] = [b.with_next, a.with_next]; items[i - 1] = b; items[i] = a; draw();
        (at(`[data-act=moveup][data-i="${i - 1}"]`) || at(`[data-act=link][data-i="0"]`)).focus();
      },
      pick() {
        pickExercises(lib, (names) => {
          read(); for (let i = items.length - 1; i >= 0; i--) if (!items[i].id && !items[i].exercise.trim()) cut(i);
          items.push(...names.map((name) => fresh(name, lib.find((x) => x.name === name)?.area))); draw();
          document.querySelector(`[data-i="${items.length - names.length}"][data-k=sets]`).scrollIntoView({ block: 'center' });
        });
      },
      remove(el) {
        read();
        if (!mayRemove(items[+el.dataset.i])) return;
        cut(+el.dataset.i); if (!items.length) items.push(blank()); draw();
      },
    },
  };
}
