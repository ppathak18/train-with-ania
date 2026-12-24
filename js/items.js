// The list of exercises Ania fills in, shared by single workouts and program days.
import { html, num, icon } from './ui.js';
import { pickExercises, same } from './library.js';

const blank = () => ({ exercise: '', sets: 3, reps: '10', load: '', rest_s: 90, cue: '' });
const byPlace = (a, b) => (a.position ?? 0) - (b.position ?? 0);
// A copy goes back to the exercise Ania planned: its weight and tip don't fit the one a client swapped in.
export const copyItems = (list, keepId) => [...list].sort(byPlace).map(({ id, exercise, swapped_from, sets, reps, load, rest_s, cue }) => ({ ...(keepId ? { id } : {}), exercise: (!keepId && swapped_from) || exercise, sets, reps, load: load || '', rest_s, cue: cue || '' }));

// mayRemove(item) can stop a removal, for example when sets were already logged.
export function itemsEditor(start, lib, mayRemove = () => true) {
  let items = start.length ? start : [blank()];
  const inLib = (name) => { const x = lib.find((e) => same(e.name, name)); return !x ? '' : x.video_url ? 'From your library, with video' : 'From your library, no video yet'; };
  const row = (it, i) => html`<div class="card pad" style="display:flex;flex-direction:column;gap:10px">
    <div style="display:flex;gap:10px;align-items:center"><span class="av" style="width:28px;height:28px;font-size:13px">${i + 1}</span>
      <input class="in grow" data-i="${i}" data-k="exercise" value="${it.exercise}" placeholder="Exercise name" aria-label="Exercise ${i + 1} name" list="lib" data-change="named" autocomplete="off" required>
      <button type="button" class="tick" data-act="remove" data-i="${i}" aria-label="Remove exercise ${i + 1}" style="color:var(--muted)">${icon.trash({ size: 20 })}</button></div>
    <div class="xs inlib" id="lib-${i}">${inLib(it.exercise)}</div>
    <div class="plan4">
      <label class="field"><span>Sets</span><input class="in" data-i="${i}" data-k="sets" inputmode="numeric" value="${it.sets}"></label>
      <label class="field"><span>Reps</span><input class="in" data-i="${i}" data-k="reps" value="${it.reps}"></label>
      <label class="field"><span>Load</span><input class="in" data-i="${i}" data-k="load" value="${it.load}" placeholder="20 kg"></label>
      <label class="field"><span>Rest s</span><input class="in" data-i="${i}" data-k="rest_s" inputmode="numeric" value="${it.rest_s ?? ''}"></label>
    </div>
    <input class="in" data-i="${i}" data-k="cue" value="${it.cue || ''}" placeholder="Coaching cue (optional)" aria-label="Exercise ${i + 1} cue">
  </div>`;
  const draw = () => { document.getElementById('items').innerHTML = items.map((it, i) => String(row(it, i))).join(''); };
  const read = () => document.querySelectorAll('#items [data-k]').forEach((el) => { items[+el.dataset.i][el.dataset.k] = el.value; });
  return {
    draw,
    set(list) { items = list.length ? list : [blank()]; draw(); },
    // The filled-in exercises, and the same ones cleaned up for the database.
    result() {
      read();
      const clean = items.filter((it) => it.exercise.trim());
      return { clean, rows: clean.map((it, i) => ({
        position: i, exercise: it.exercise.trim(), sets: Math.max(1, Math.min(20, parseInt(it.sets, 10) || 3)),
        reps: String(it.reps || '10').trim(), load: String(it.load || '').trim() || null, rest_s: num(it.rest_s), cue: String(it.cue || '').trim() || null,
      })) };
    },
    view: html`<div id="items" style="display:flex;flex-direction:column;gap:12px"></div>
      <datalist id="lib">${lib.map((x) => html`<option value="${x.name}"></option>`)}</datalist>
      <button type="button" class="btn ghost" data-act="pick">${icon.dumbbell({ size: 20 })} Choose from library</button>
      <button type="button" class="btn ghost" data-act="add" style="border:1px dashed var(--edge-strong)">${icon.plus({ size: 18 })} Add exercise</button>`,
    handlers: {
      add() { read(); items.push(blank()); draw(); document.getElementById('items').lastElementChild.classList.add('add-in'); document.querySelector(`[data-i="${items.length - 1}"][data-k=exercise]`).focus(); },
      named(el) { document.getElementById('lib-' + el.dataset.i).textContent = inLib(el.value); },
      pick() {
        pickExercises(lib, (names) => {
          read(); items = items.filter((it) => it.id || it.exercise.trim());
          items.push(...names.map((exercise) => ({ ...blank(), exercise }))); draw();
          document.querySelector(`[data-i="${items.length - names.length}"][data-k=sets]`).scrollIntoView({ block: 'center' });
        });
      },
      remove(el) {
        read();
        if (!mayRemove(items[+el.dataset.i])) return;
        items.splice(+el.dataset.i, 1); if (!items.length) items.push(blank()); draw();
      },
    },
  };
}
