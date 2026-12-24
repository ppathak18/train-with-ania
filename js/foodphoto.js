// Calories from a photo of food. The photo is read by our "ai" function; nothing is saved until the client taps Add.
import { html, icon, toast, num, shrinkImage } from './ui.js';
import { sheet } from './library.js';
import { askAi } from './ai.js';

const PARTS = [['kcal', 'Calories (kcal)', 7000], ['protein_g', 'Protein (g)', 500], ['carbs_g', 'Carbs (g)', 1000], ['fat_g', 'Fat (g)', 500]];
const toText = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(new Error('That photo can’t be opened. Try another one.')); r.readAsDataURL(blob); });

// meals: planned meals not ticked yet. save(row, blob) stores it. dayText: "today" or a date.
export async function foodPhoto(file, { meals, dayText, save }) {
  const blob = await shrinkImage(file, 1200), image = await toText(blob), src = URL.createObjectURL(blob);
  const d = sheet('Food photo', html`<div class="platepic"><img src="${src}" alt="Your food photo"></div><div class="plate"></div>`);
  d.addEventListener('close', () => URL.revokeObjectURL(src));
  const box = d.querySelector('.plate');
  let items = [], hint = '', name = '', note = '', mealId = '';

  const total = (k) => Math.round(items.reduce((a, i) => a + i[k] * i.times, 0));
  const fill = () => PARTS.forEach(([k,, max]) => { box.querySelector(`[name=${k}]`).value = Math.min(max, total(k)); });
  const list = () => String(html`${items.map((i, at) => html`<div class="row"><div class="grow"><div class="t">${i.food}</div><div class="s">${i.amount}${i.times === 1 ? '' : ` × ${i.times}`} · ${Math.round(i.kcal * i.times).toLocaleString()} kcal</div></div>
    <button type="button" class="chip" data-less="${at}" aria-label="${i.times > 0.5 ? 'Less' : 'Remove'} ${i.food}">${i.times > 0.5 ? '−' : icon.trash({ size: 18 })}</button><button type="button" class="chip" data-plus="${at}" aria-label="More ${i.food}">+</button></div>`)}`);

  function draw() {
    box.innerHTML = String(html`<form>
      <label class="field"><span>Food</span><input class="in" name="name" maxlength="200" value="${name}" required></label>
      <div><h3 class="sh">On the plate</h3><div class="card" data-list></div><p class="xs" style="margin:8px 0 0">Tap − or + to change a portion by half.</p></div>
      ${note ? html`<p class="note" style="margin:0">${note}</p>` : ''}
      <div class="grid2">${PARTS.map(([k, label]) => html`<label class="field"><span>${label}</span><input class="in" name="${k}" inputmode="numeric" maxlength="5"></label>`)}</div>
      ${meals.length ? html`<label class="field"><span>Count it as</span><select class="in" name="meal"><option value="">Extra food or drink</option>${meals.map((m) => html`<option value="${m.id}" ${m.id === mealId ? 'selected' : ''}>${m.name}</option>`)}</select></label>` : ''}
      <button class="btn primary" type="submit">Add to ${dayText}</button>
      <label class="field"><span>Something wrong or not visible?</span><input class="in" name="hint" maxlength="300" value="${hint}" placeholder="e.g. cooked in butter, oat milk"></label>
      <button class="btn ghost" type="button" data-again>Estimate again</button>
      <p class="xs" style="margin:0">An AI estimate, so it can be wrong. It can’t check food for allergies.</p></form>`);
    box.querySelector('[data-list]').innerHTML = list();
    fill();
  }
  async function read() {
    box.innerHTML = String(html`<p class="s reading" role="status">Looking at your food…</p>`);
    try {
      const got = await askAi('plate', { image, hint });
      if (!d.open) return;
      name = got.name; note = got.note; items = got.items.map((i) => ({ ...i, times: 1 }));
      draw();
    } catch (e) {
      if (!d.open) return;
      box.innerHTML = String(html`<form><p class="s" role="alert" style="margin:0">${e.message}</p>
        <label class="field"><span>What is it? (optional)</span><input class="in" name="hint" maxlength="300" value="${hint}" placeholder="e.g. chicken curry with rice"></label>
        <button class="btn primary" type="button" data-again>Try again</button></form>`);
    }
  }

  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'), f = box.querySelector('form'); if (!b) return;
    if ('again' in b.dataset) { hint = f.elements.hint.value.trim(); mealId = f.elements.meal?.value || ''; return read(); }
    const at = Number(b.dataset.less ?? b.dataset.plus); if (Number.isNaN(at)) return;
    const more = 'plus' in b.dataset, i = items[at];
    if (more) i.times = Math.min(5, i.times + 0.5); else if (i.times > 0.5) i.times -= 0.5; else items.splice(at, 1);
    box.querySelector('[data-list]').innerHTML = list(); fill();
    (box.querySelector(`[data-${more ? 'plus' : 'less'}="${at}"]`) || f.elements.name).focus({ preventScroll: true });
  });
  // Handled here, not by the page underneath.
  box.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const f = e.target, go = f.querySelector('[type=submit]'); if (!go || !f.elements.kcal || go.disabled) return;
    const row = { name: f.elements.name.value.trim(), meal_id: f.elements.meal?.value || null, detail: items.map((i) => `${i.food}${i.amount ? ` (${i.amount}${i.times === 1 ? '' : ` × ${i.times}`})` : ''}`).join(', ').slice(0, 1000) || null };
    if (!row.name) { f.elements.name.focus(); return toast('Give the food a name.'); }
    for (const [k, label, max] of PARTS) {
      const v = num(f.elements[k].value);
      if (Number.isNaN(v) || v < 0 || v > max) { f.elements[k].focus(); return toast(`Use a number from 0 to ${max.toLocaleString()} for ${label.split(' (')[0].toLowerCase()}.`); }
      row[k] = v == null ? null : Math.round(v);
    }
    go.disabled = true; go.textContent = 'Saving…';
    try { await save(row, blob); d.close(); } catch (err) { toast(`That didn’t save. ${err.message}`); go.disabled = false; go.textContent = `Add to ${dayText}`; }
  });
  read();
}
