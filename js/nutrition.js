// Nutrition. Ania: targets, meals and comments. Clients: their food details, today's meals and photos.
import { html, raw, openPage, refresh, toast, formData, num, icon, back, avatar, fmtDay, todayISO, addDays, dayOf, shrinkImage, emptyState, mark } from './ui.js';
import { sb, state, go, q, photoUrl, photoUrls, emptyFolder } from './state.js';
import { aiOn, askAi, spark } from './ai.js';
import { foodText } from './words.js';
import { foodPhoto } from './foodphoto.js';
import { sheet } from './library.js';
import { toggleAi } from './privacy.js';
import { weightGoal } from './insights.js';
import { ACTIVITY, AIM, suggest, cautions, lowest, macroKcal, eaten, isNone } from './food.js';

const one = async (table, id) => (await q(sb.from(table).select('*').eq('client_id', id).limit(1)))[0] || null;
const chev = () => html`<span class="chev">${icon.chev()}</span>`;
const n = (v) => Number(v).toLocaleString();
const me = () => state.profile;
const coachName = () => state.coach?.full_name || 'Ania';
const dateOf = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const thisYear = () => new Date().getFullYear();
// Someone born this many years ago may not have had their birthday yet, so take the lower age.
const ageOf = (year) => (year ? thisYear() - year - 1 : null);

const macros = (p) => [['Protein', p.protein_g], ['Carbs', p.carbs_g], ['Fat', p.fat_g]];
const hasTargets = (p) => p.kcal != null || macros(p).some(([, v]) => v != null);
const targetCard = (p, inner = '') => html`<section class="hero hero-food" aria-label="Daily targets"><div class="lab">Daily target</div>
  ${p.kcal != null ? html`<div class="score" style="margin-top:6px"><span class="num" style="font-size:56px">${n(p.kcal)}<small> kcal</small></span></div>` : ''}
  ${inner}
  <div class="macros">${macros(p).map(([k, v]) => html`<div><b>${v == null ? '–' : v + ' g'}</b><span class="xs">${k}</span></div>`)}</div></section>`;

const nums = (x) => (x.estimated ? 'About ' : '') + [x.kcal != null && n(x.kcal) + ' kcal', x.protein_g != null && x.protein_g + ' g protein', x.carbs_g != null && x.carbs_g + ' g carbs', x.fat_g != null && x.fat_g + ' g fat'].filter(Boolean).join(' · ') + (x.estimated ? ' · AI estimate' : '');

// ───────────── Client ─────────────

// ── Food photo: the button is always there, and says what is missing ──
// Numbers from a photo need three things first: food details, the client's yes to AI, and a calorie target from Ania.
const photoSteps = (details, plan) => [
  { id: 'details', done: Boolean(details), title: 'Fill in your food details', text: 'Allergies, health and a few basics' },
  { id: 'ai', done: aiOn(me()), title: 'Allow AI help', text: 'It reads your photo and estimates the numbers' },
  { id: 'target', done: plan?.kcal != null, title: `${coachName()} sets your daily calories`, text: details ? `Only ${coachName()} can do this` : 'After your food details' },
];
const photoReady = (details, plan) => photoSteps(details, plan).every((s) => s.done);
const stepsLeft = (details, plan) => {
  const mine = photoSteps(details, plan).filter((s) => !s.done && s.id !== 'target').length;
  return mine ? `${mine} quick step${mine === 1 ? '' : 's'} first` : `Ready once ${coachName()} sets your daily calories`;
};
const snapButton = (details, plan, look = 'primary') => (photoReady(details, plan)
  ? html`<label class="btn ${look} snap">${icon.camera({ size: 20 })} <span>Track food with a photo</span><input type="file" accept="image/*" data-change="snap" aria-label="Track food with a photo"></label>`
  : html`<button type="button" class="btn ${look}" data-act="snapsteps">${icon.camera({ size: 20 })} <span>Track food with a photo</span></button>`);

// What to do before the first photo. allowed() runs after they say yes to AI help.
function showSteps(details, plan, allowed) {
  const ask = `#/me/chat?text=${encodeURIComponent('Hi! Could you set my daily calories, so I can track my food with photos?')}`;
  const todo = { details: html`<a class="chip" href="#/me/food/details" aria-label="Fill in your food details">Fill in</a>`, ai: html`<button type="button" class="chip" data-allow aria-label="Allow AI help">Allow</button>`,
    target: details ? html`<a class="chip" href="${ask}" aria-label="Ask ${coachName()} to set your daily calories">Ask</a>` : '' };
  const d = sheet('Track food with a photo', html`<p class="s" style="margin:0">Take a photo of your meal and see its calories, protein, carbs and fat. First:</p>
    <ol class="card steps">${photoSteps(details, plan).map((s, i) => html`<li class="row"><span class="stepno ${s.done ? 'done' : ''}">${s.done ? icon.check() : i + 1}</span><div class="grow"><div class="t">${s.title}</div><div class="s">${s.done ? 'Done' : s.text}</div></div>${s.done ? '' : todo[s.id]}</li>`)}</ol>`);
  d.addEventListener('click', async (e) => {
    if (e.target.closest('a')) return d.close();
    const b = e.target.closest('[data-allow]'); if (!b) return;
    b.disabled = true;
    try {
      if (!await toggleAi()) { b.disabled = false; return; }
      d.close(); allowed();
      if (!photoReady(details, plan)) showSteps(details, plan, allowed);
    } catch (err) { b.disabled = false; toast(`That didn’t save. ${err.message}`); }
  });
}
let picked = null; // a photo chosen on Today, opened on the Food page

let visit = 0;
export async function myFood(bar, day) {
  const { mount } = openPage();
  const mine = ++visit, here = location.hash, fromToday = picked;
  picked = null;
  const t = todayISO(), days = Array.from({ length: 7 }, (_, i) => addDays(t, -i));
  if (!days.includes(day)) day = t;
  const [details, plan] = await Promise.all([one('food_details', me().id), one('nutrition_plans', me().id)]);
  if (!details) {
    mount(html`<div class="page"><h1 style="padding:0 4px">Food</h1>
      <div class="hero hero-ember" style="display:flex;flex-direction:column;align-items:flex-start;gap:14px">${mark('bowl', 56)}
        <div class="big">Food that fits your goal</div>
        <div class="dim">Tell ${coachName()} what you can’t eat and anything about your health that matters. Then ${coachName()} can plan your meals.</div>
        <a class="btn primary" href="#/me/food/details" style="align-self:stretch">Fill in food details</a></div>
      ${snapButton(details, plan, 'ghost')}
      <p class="s" style="margin:0;padding:0 4px">This is optional. Your training works without it.</p>
    </div>${bar}`, { snapsteps: () => showSteps(details, plan, () => {}) });
    return;
  }
  const all = await q(sb.from('meal_logs').select('*').eq('client_id', me().id).gte('day', days[6]).order('created_at'));
  const urls = {};
  const load = async (list) => { Object.assign(urls, await photoUrls(list.map((l) => l.photo_path).filter(Boolean), 'meals').catch(() => ({}))); };
  await load(all);

  const logsOf = (d) => all.filter((l) => l.day === d);
  const planned = () => { const logs = logsOf(day); return (plan?.meals || []).map((m) => ({ m, log: logs.find((l) => l.meal_id === m.id) })); };
  // Extra meals, and meals ticked before the plan changed.
  const others = () => logsOf(day).filter((l) => !(plan?.meals || []).some((m) => m.id === l.meal_id));
  const canGuess = aiOn(me()) && plan?.kcal != null;
  const photo = (l) => (l?.photo_path ? html`<div class="mealpic" data-key="photo">${urls[l.photo_path] ? html`<img src="${urls[l.photo_path]}" alt="Your photo of ${l.name}">` : html`<span class="xs">Photo can’t load</span>`}</div>` : '');
  const said = (l) => (l?.coach_comment ? html`<div class="said" data-key="said">${avatar(coachName(), state.coach?.id, 28)}<p class="grow">${l.coach_comment}</p></div>` : '');
  const photoBtns = (l, attr, name) => html`<div class="picbtns" data-key="buttons"><label class="chip">${l?.photo_path ? 'Change photo' : 'Add photo'}<input type="file" accept="image/*" data-change="photo" ${attr} aria-label="${l?.photo_path ? 'Change' : 'Add'} photo of ${name}"></label>${l?.photo_path ? html`<button class="chip" data-act="nophoto" data-id="${l.id}" aria-label="Remove photo of ${name}">Remove photo</button>` : ''}${canGuess && l && !l.meal_id && (l.kcal == null || l.estimated) ? html`<button class="chip" data-act="guess" data-id="${l.id}" aria-label="Estimate calories in ${name}">${spark(l.estimated ? 'Estimate again' : 'Estimate calories')}</button>` : ''}</div>`;

  // The week in photos, newest first. A tap opens that day.
  const plates = () => {
    const list = all.filter((l) => urls[l.photo_path]).reverse(); if (list.length < 2) return '';
    return html`<div data-key="plates"><h2 class="sh">Your week in food</h2><div class="plates">${list.map((l) => html`<button type="button" class="plateshot" data-act="day" data-d="${l.day}" aria-label="${l.name}, ${fmtDay(l.day)}"><img src="${urls[l.photo_path]}" alt="" loading="lazy"><span><b>${l.name}</b>${fmtDay(l.day)}</span></button>`)}</div></div>`;
  };

  const snap = () => html`<div data-key="snap">${snapButton(details, plan)}<p class="xs" style="margin:8px 4px 0">${photoReady(details, plan) ? 'See the calories, protein, carbs and fat, then change them if needed.' : stepsLeft(details, plan)}</p></div>`;

  // The total is there before the first tick too, so ticking doesn't move the meals under their finger.
  const view = () => {
    const logs = logsOf(day), sum = eaten(logs), rows = planned(), extra = others(), ticked = rows.filter((r) => r.log).length;
    return html`<div class="page"><h1 style="padding:0 4px">Food</h1>
      <div class="weeks" role="group" aria-label="Day">${days.map((d) => html`<button class="chip" data-act="day" data-d="${d}" aria-pressed="${d === day}">${fmtDay(d)}</button>`)}</div>
      ${plan && hasTargets(plan) ? targetCard(plan, plan.kcal && (sum.known || plan.meals.some((m) => m.kcal != null)) ? html`<div class="band" style="margin-top:14px" role="img" aria-label="${n(sum.kcal)} of ${n(plan.kcal)} kcal logged"><span style="width:${Math.min(100, Math.round((sum.kcal / plan.kcal) * 100))}%;background:var(--green)"></span></div>
        <div class="dim" style="margin-top:8px">${n(sum.kcal)} kcal${sum.protein_g ? ` and ${sum.protein_g} g protein` : ''} so far</div>${sum.carbs_g || sum.fat_g ? html`<div class="dim">AI estimates include ${sum.carbs_g} g carbs and ${sum.fat_g} g fat</div>` : ''}${day === t && foodText(plan, sum) ? html`<div style="margin-top:8px;min-height:2lh">${foodText(plan, sum)}</div>` : ''}` : '') : ''}
      ${snap()}
      ${plan ? '' : emptyState('bowl', 'Your plan is on its way', `${coachName()} has your food details and will plan your meals. You can already log what you eat.`)}
      ${plan?.note ? html`<div class="card pad" style="display:flex;gap:12px">${avatar(coachName(), state.coach?.id, 36)}<div class="grow"><div class="xs" style="font-weight:500">${coachName()}’s note</div><div class="t" style="font-size:15px;line-height:21px;white-space:pre-wrap">${plan.note}</div></div></div>` : ''}
      ${rows.length ? html`<div data-key="meals"><h2 class="sh">Meals · ${ticked} of ${rows.length}</h2><div class="card">${rows.map(({ m, log }) => html`
        <div class="meal" data-key="${m.id}"><div class="mealtop"><div class="grow"><div class="t" style="font-weight:500">${m.name}</div>${nums(log?.estimated ? log : m) ? html`<div class="xs">${nums(log?.estimated ? log : m)}</div>` : ''}</div>
          <button class="tick" data-act="tick" data-m="${m.id}" aria-pressed="${log ? 'true' : 'false'}" aria-label="${m.name} eaten"><i>${icon.check()}</i></button></div>
          ${m.food ? html`<p class="mealtext">${m.food}</p>` : ''}${m.swap ? html`<p class="mealtext swap"><b>Or:</b> ${m.swap}</p>` : ''}
          ${log?.detail ? html`<p class="mealtext"><b>You ate:</b> ${log.detail}</p>` : ''}${photo(log)}${said(log)}${photoBtns(log, html`data-m="${m.id}"`, m.name)}</div>`)}</div></div>` : ''}
      ${extra.length ? html`<div data-key="extra"><h2 class="sh">${rows.length ? 'Also eaten' : 'Eaten'}</h2><div class="card">${extra.map((l) => html`
        <div class="meal" data-key="${l.id}"><div class="mealtop"><div class="grow"><div class="t" style="font-weight:500;overflow-wrap:anywhere">${l.name}</div>${nums(l) ? html`<div class="xs">${nums(l)}</div>` : ''}</div>
          <button class="tick" data-act="drop" data-id="${l.id}" aria-label="Remove ${l.name}" style="color:var(--muted)">${icon.trash({ size: 20 })}</button></div>
          ${l.detail ? html`<p class="mealtext swap">${l.detail}</p>` : ''}${photo(l)}${said(l)}${photoBtns(l, html`data-id="${l.id}"`, l.name)}</div>`)}</div></div>` : ''}
      ${plates()}
      <form data-form="extra"><h2 class="sh">${rows.length ? 'Something else?' : 'What did you eat?'}</h2><div class="card pad" style="display:flex;flex-direction:column;gap:10px">
        <input class="in" name="name" maxlength="200" placeholder="e.g. Cappuccino and a banana" aria-label="What did you eat?" required>
        <button class="btn ghost" type="submit">Add to ${day === t ? 'today' : dateOf(day)}</button></div></form>
      <div class="card"><a class="row" href="#/me/food/details"><div class="grow"><div class="t">Food details</div><div class="s">Allergies, health and what you don’t like</div></div>${chev()}</a></div>
    </div>${bar}`;
  };

  const put = (row) => { const i = all.findIndex((l) => l.id === row.id); if (i < 0) all.push(row); else all[i] = row; };
  const save = async (m, day) => { const row = await q(sb.from('meal_logs').upsert({ client_id: me().id, day, meal_id: m.id, name: m.name, kcal: m.kcal ?? null, protein_g: m.protein_g ?? null }, { onConflict: 'client_id,day,meal_id' }).select().single()); put(row); return row; };
  const drop = async (l) => {
    if ((l.photo_path || l.coach_comment) && !confirm(`Remove ${l.name}? ${l.photo_path ? 'Its photo' : `${coachName()}’s comment`} goes too.`)) return false;
    // The photo first: if that fails, the meal still points to it and they can try again.
    if (l.photo_path) await q(sb.storage.from('meals').remove([l.photo_path]));
    await q(sb.from('meal_logs').delete().eq('id', l.id));
    all.splice(all.indexOf(l), 1);
    return true;
  };
  // Saving can finish after they went to another page: leave that page alone.
  const redraw = (focus) => {
    if (mine !== visit || location.hash !== here) return;
    refresh(view());
    if (focus && document.activeElement === document.body) document.querySelector(focus)?.focus({ preventScroll: true });
  };
  const mealOf = (el) => plan?.meals.find((m) => m.id === el.dataset.m);
  const readPhoto = async (f) => {
    const on = day;
    await foodPhoto(f, {
      meals: planned().filter((r) => !r.log).map((r) => r.m), dayText: on === t ? 'today' : dateOf(on),
      async save(row, blob) {
        const path = `${me().id}/${crypto.randomUUID()}.jpg`;
        await q(sb.storage.from('meals').upload(path, blob, { contentType: 'image/jpeg' }));
        try {
          const full = { ...row, client_id: me().id, day: on, estimated: row.kcal != null, photo_path: path };
          put(await q((row.meal_id ? sb.from('meal_logs').upsert(full, { onConflict: 'client_id,day,meal_id' }) : sb.from('meal_logs').insert(full)).select().single()));
        } catch (e) { await sb.storage.from('meals').remove([path]).catch(() => {}); throw e; }
        urls[path] = await photoUrl(path, 'meals').catch(() => null);
        redraw(); toast('Added');
      },
    });
  };
  const handlers = {
    async day(el) { day = el.dataset.d; await load(logsOf(day)); const jump = el.matches('.plateshot'); redraw(`.weeks [data-d="${day}"]`); if (jump) scrollTo(0, 0); },
    async tick(el) {
      const m = mealOf(el), on = day, log = logsOf(on).find((l) => l.meal_id === m.id), was = el.getAttribute('aria-pressed');
      el.disabled = true; el.setAttribute('aria-pressed', String(!log));
      try { if (log ? await drop(log) : await save(m, on)) { el.disabled = false; return redraw(`[data-act=tick][data-m="${m.id}"]`); } } catch (e) { toast(`That didn’t save. ${e.message}`); }
      el.disabled = false; el.setAttribute('aria-pressed', was); if (day !== on) redraw();
    },
    async drop(el) { if (await drop(all.find((l) => l.id === el.dataset.id))) redraw(); },
    async photo(el) {
      const f = el.files[0]; if (!f) return;
      const on = day, { id, m } = el.dataset, meal = mealOf(el), chip = el.closest('label'); el.value = ''; chip.inert = true; chip.firstChild.textContent = 'Saving…';
      let path;
      try {
        const blob = await shrinkImage(f, 1000), to = `${me().id}/${crypto.randomUUID()}.jpg`;
        await q(sb.storage.from('meals').upload(to, blob, { contentType: 'image/jpeg' })); path = to;
        const log = id ? all.find((l) => l.id === id) : logsOf(on).find((l) => l.meal_id === m) || await save(meal, on); // a photo ticks the meal
        const before = log.photo_path;
        put(await q(sb.from('meal_logs').update({ photo_path: path }).eq('id', log.id).select().single()));
        urls[path] = await photoUrl(path, 'meals'); path = null;
        if (before) await q(sb.storage.from('meals').remove([before])).catch(() => {});
        toast('Photo saved');
      } catch (e) {
        if (path) await sb.storage.from('meals').remove([path]);
        toast(`The photo didn’t save. ${e.message}`);
      }
      chip.inert = false; redraw();
    },
    snapsteps: () => showSteps(details, plan, () => redraw()),
    async snap(el) { const f = el.files[0]; el.value = ''; if (f) await readPhoto(f); },
    async nophoto(el) {
      const l = all.find((x) => x.id === el.dataset.id);
      await q(sb.storage.from('meals').remove([l.photo_path]));
      put(await q(sb.from('meal_logs').update({ photo_path: null }).eq('id', l.id).select().single()));
      redraw();
    },
    // Reads the name, and the photo if there is one. Only extra foods: planned meals have Ania's numbers.
    async guess(el) {
      const { id } = el.dataset, was = el.innerHTML; el.disabled = true; el.textContent = 'Estimating…';
      try { put(await q(sb.from('meal_logs').update({ detail: null, ...await askAi('meal', { meal: id }), estimated: true }).eq('id', id).select().single())); }
      catch (e) { toast(e.message); }
      el.disabled = false; el.innerHTML = was; redraw(`[data-act=guess][data-id="${id}"]`);
    },
    async extra(f) {
      const name = formData(f).name.trim(); if (!name) return;
      put(await q(sb.from('meal_logs').insert({ client_id: me().id, day, name }).select().single()));
      f.elements.name.value = ''; redraw(); toast('Added');
    },
  };
  mount(view(), handlers);
  if (fromToday && photoReady(details, plan)) readPhoto(fromToday).catch((e) => toast(e.message));
}

export async function foodDetailsPage() {
  const { mount, go } = openPage();
  const old = await one('food_details', me().id), d = old || {};
  const pick = (name, label, options, now) => html`<label class="field"><span>${label}</span><select class="in" name="${name}"><option value="">Choose</option>${options.map(([v, l]) => html`<option value="${v}" ${now === v ? 'selected' : ''}>${l}</option>`)}</select></label>`;
  mount(html`<div class="page notabs">${back('#/me/food', 'Food')}
    <div><h1 class="sm">Food details</h1><p class="s" style="margin:6px 0 0">Only you and ${coachName()} see this.</p></div>
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px">
      <div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        <label class="field"><span>Allergies, or foods you can’t eat</span><textarea class="in" name="allergies" maxlength="1000" placeholder="For example: peanuts, lactose. Write “none” if nothing." required>${d.allergies || ''}</textarea></label>
        <label class="field"><span>Health that affects your food</span><textarea class="in" name="conditions" maxlength="1000" placeholder="Conditions like diabetes, medicines, pregnancy or breastfeeding, or a hard time with food in the past. Write “none” if nothing." style="min-height:156px" required>${d.conditions || ''}</textarea></label>
        <label class="field"><span>Foods you don’t like (optional)</span><textarea class="in" name="dislikes" maxlength="1000" style="min-height:64px">${d.dislikes || ''}</textarea></label>
      </div>
      <div><h2 class="sh">To work out your targets</h2><div class="card pad" style="display:flex;flex-direction:column;gap:14px">
        <label class="field"><span>Year you were born</span><input class="in" name="birth_year" inputmode="numeric" maxlength="4" value="${d.birth_year ?? ''}" placeholder="e.g. 1994" required></label>
        <div class="field"><span>Sex, for the calorie formula</span><div class="seg" role="radiogroup" aria-label="Sex, for the calorie formula">${[['female', 'Female'], ['male', 'Male'], ['', 'Skip']].map(([v, l]) => html`<label><input type="radio" name="sex" value="${v}" ${(d.sex || '') === v ? 'checked' : ''}><span>${l}</span></label>`)}</div></div>
        ${pick('activity', 'A normal week', Object.entries(ACTIVITY).map(([k, [l]]) => [k, l]), d.activity)}
      </div></div>
      ${old ? '' : html`<div class="card pad"><label class="consent"><input type="checkbox" name="agree"><span><b>Use my food details</b><span class="s">I agree that ${coachName()} can use these answers, the meals I log and any meal photos I add to plan my food. I can delete them at any time.</span></span></label></div>`}
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">${old ? 'Save' : `Send to ${coachName()}`}</button>
      <p class="s" style="margin:0;padding:0 4px">${coachName()}’s plans are general coaching, not medical advice. If you have a health condition, ask your doctor first.</p>
      ${old ? html`<button class="btn danger" type="button" data-act="stop">Delete my food details</button>` : ''}
    </form></div>`, {
    async save(f) {
      const x = formData(f), err = f.querySelector('#err'), year = Number(x.birth_year.trim());
      err.textContent = '';
      const stop = (msg, el) => { err.textContent = msg; el?.focus(); };
      if (!x.allergies.trim()) return stop('Write your allergies, or “none”.', f.allergies);
      if (!x.conditions.trim()) return stop('Write anything about your health that matters for food, or “none”.', f.conditions);
      if (!/^\d{4}$/.test(x.birth_year.trim()) || year < thisYear() - 110 || year > thisYear()) return stop('Enter the year you were born, for example 1994.', f.birth_year);
      if (thisYear() - year < 16) return stop(`You need to be 16 or older to use this part of the app. Ask a parent to talk to ${coachName()}.`, f.birth_year);
      if (!old && !f.agree.checked) return stop('Tick the box to send your food details, or go back.', f.agree);
      const row = { client_id: me().id, allergies: x.allergies.trim(), conditions: x.conditions.trim(), dislikes: x.dislikes.trim() || null, birth_year: year, sex: x.sex || null, activity: x.activity || null };
      try {
        const saved = await q(old ? sb.from('food_details').update(row).eq('client_id', me().id).select().single() : sb.from('food_details').insert(row).select().single());
        // Ania gets a message (and so a notification) only when there is something new to read.
        if (!old || saved.updated_at !== old.updated_at) await sb.from('messages').insert({ client_id: me().id, sender_id: me().id, body: old ? 'I changed my food details.' : 'My food details are ready.' });
      } catch (e) { return stop(e.message); }
      toast(old ? 'Food details saved' : `Sent to ${coachName()}`); go('#/me/food');
    },
    async stop() {
      if (!confirm('Delete your food details? Your nutrition plan, logged meals and meal photos are deleted too. This can’t be undone.')) return;
      await emptyFolder('meals', me().id);
      await q(sb.rpc('stop_nutrition'));
      toast('Food details deleted'); go('#/me/food');
    },
  });
}

// Food on the client's Today page: how the day is going, and the photo button.
export async function foodToday() {
  const [details, plan, logs] = await Promise.all([one('food_details', me().id), one('nutrition_plans', me().id), q(sb.from('meal_logs').select('meal_id, kcal').eq('client_id', me().id).eq('day', todayISO()))]);
  const view = () => {
    const kcal = eaten(logs).kcal, sum = plan?.kcal && kcal ? `${n(kcal)} of ${n(plan.kcal)} kcal` : '';
    const done = plan ? plan.meals.filter((m) => logs.some((l) => l.meal_id === m.id)).length : 0;
    const line = plan ? html`<a href="#/me/food" class="row"><span class="ic-wrap">${icon.bowl()}</span><div class="grow"><div class="t">Food today</div><div class="s">${plan.meals.length ? `${done} of ${plan.meals.length} meals ticked${sum && ' · ' + sum}` : sum ? sum : plan.kcal ? `Target ${n(plan.kcal)} kcal` : 'See your plan'}</div></div>${chev()}</a>` : '';
    if (photoReady(details, plan)) return html`<div class="card">${line}<div class="foodsnap">${snapButton(details, plan, 'ghost')}</div></div>`;
    // A plan without calories may be Ania's choice, so Today doesn't push counting them.
    if (plan && plan.kcal == null) return html`<div class="card">${line}</div>`;
    return html`<div class="card">${line}<button type="button" class="row" data-act="snapsteps"><span class="ic-wrap">${icon.camera()}</span><div class="grow"><div class="t">Track food with a photo</div><div class="s">${stepsLeft(details, plan)}</div></div>${chev()}</button></div>`;
  };
  return {
    view: html`<div data-food>${view()}</div>`,
    handlers: {
      snapsteps: () => showSteps(details, plan, () => { const el = document.querySelector('[data-food]'); if (el) el.innerHTML = String(view()); }),
      snap(el) { picked = el.files[0] || null; if (picked) go('#/me/food'); },
    },
  };
}

// ───────────── Ania ─────────────

const askText = (name) => `Hi ${name}! I’d like to plan your food too. Please open Food in the app and fill in your food details, so I know about allergies and anything health-related.`;
const askHref = (p) => `#/coach/chat/${p.id}?text=${encodeURIComponent(askText((p.full_name || 'there').split(' ')[0]))}`;
const changed = (details, plan) => Boolean(details && plan && new Date(details.updated_at) > new Date(plan.updated_at));

// The nutrition part of a client's page.
export async function foodCard(p) {
  const [details, plan] = await Promise.all([one('food_details', p.id), one('nutrition_plans', p.id)]);
  const first = (p.full_name || 'This client').split(' ')[0];
  return html`<div><h2 class="sh">Nutrition</h2><div class="card">${details ? html`<a class="row" href="#/coach/client/${p.id}/food${plan ? '' : '/edit'}"><div class="grow"><div class="t">${plan ? (plan.kcal ? `${n(plan.kcal)} kcal a day` : 'Meal plan') : 'Make a nutrition plan'}</div><div class="s">${changed(details, plan) ? `${first} changed the food details. Check the plan.` : plan ? 'Plan, meals and photos' : `${first}’s food details are in`}</div></div>${chev()}</a>`
    : html`<a class="row" href="${askHref(p)}"><div class="grow"><div class="t">Ask for food details</div><div class="s">${first} fills them in first: allergies, health and dislikes</div></div>${chev()}</a>`}</div></div>`;
}

const detailCard = (d, diet) => html`<div class="card">
  ${[['Can’t eat', d.allergies, !isNone(d.allergies)], ['Health', d.conditions, !isNone(d.conditions)], ['Dislikes', d.dislikes], ['Eats', diet]].filter(([, v]) => v).map(([k, v, alert]) => [k, /^none$/i.test(v.trim()) ? 'None' : v, alert]).map(([k, v, alert]) => html`
    <div class="row"><div class="s" style="width:84px;flex:none">${k}</div><div class="grow t" style="font-size:15px;line-height:20px;white-space:pre-wrap;overflow-wrap:anywhere;${alert ? 'color:#FFA9A9;font-weight:500' : ''}">${v}</div></div>`)}</div>
  ${isNone(d.conditions) ? '' : html`<p class="note" style="margin:0">There is a health note. If it affects food, ask for advice from their doctor or a dietitian before changing what they eat.</p>`}`;

const person = async (id) => q(sb.from('profiles').select('id, full_name, email, goal, height_cm, start_weight_kg, diet_pref').eq('id', id).single());

export async function clientFood(id) {
  const { mount, go } = openPage();
  const t = todayISO(), from = addDays(t, -6);
  const [p, details, plan, logs] = await Promise.all([person(id), one('food_details', id), one('nutrition_plans', id),
    q(sb.from('meal_logs').select('*').eq('client_id', id).gte('day', from).order('created_at'))]);
  if (!details) return go('#/coach/client/' + id);
  if (!plan && !logs.length) return go(`#/coach/client/${id}/food/edit`);
  const first = (p.full_name || 'Client').split(' ')[0], urls = {};
  await Promise.all(logs.filter((l) => l.photo_path).map(async (l) => { urls[l.id] = await photoUrl(l.photo_path, 'meals'); }));
  const days = [...new Set(logs.map((l) => l.day))].sort().reverse();
  const place = (l) => { const i = (plan?.meals || []).findIndex((m) => m.id === l.meal_id); return i < 0 ? 99 : i; };
  mount(html`<div class="page notabs">${back('#/coach/client/' + id, p.full_name || 'Client')}
    <h1 class="sm">${first}’s food</h1>
    ${changed(details, plan) ? html`<div class="card pad" style="display:flex;flex-direction:column;gap:12px;border-color:#FF8A8A"><div><div class="t" style="font-weight:500">${first} changed the food details</div><div class="s">Read them below and check that every meal is still safe.</div></div>
      <div class="btns"><button class="btn ghost" data-act="fits">Still fits</button><a class="btn primary" href="#/coach/client/${id}/food/edit">Change plan</a></div></div>` : ''}
    ${detailCard(details, p.diet_pref)}
    ${plan ? html`${hasTargets(plan) ? targetCard(plan) : ''}
      ${plan.meals.length ? html`<div><h2 class="sh">Meals</h2><div class="card">${plan.meals.map((m) => html`<div class="meal"><div class="t" style="font-weight:500">${m.name}</div>${m.food ? html`<p class="mealtext">${m.food}</p>` : ''}${m.swap ? html`<p class="mealtext swap"><b>Or:</b> ${m.swap}</p>` : ''}</div>`)}</div></div>` : ''}
      ${plan.note ? html`<div class="note" style="white-space:pre-wrap">${plan.note}</div>` : ''}` : ''}
    <a class="btn primary" href="#/coach/client/${id}/food/edit">${plan ? 'Change plan' : 'Make a plan'}</a>
    <div><h2 class="sh">Last 7 days</h2>${days.length ? '' : html`<div class="card pad s">${first} hasn’t logged any meals yet.</div>`}</div>
    ${days.map((day) => { const ls = logs.filter((l) => l.day === day).sort((a, b) => place(a) - place(b)), sum = eaten(ls); return html`<div><h3 class="dayhead"><span>${fmtDay(day)}</span><span class="xs">${plan?.meals.length ? `${ls.filter((l) => place(l) < 99).length} of ${plan.meals.length} meals` : `${ls.length} logged`}${sum.known ? ` · ${n(sum.kcal)} kcal` : ''}</span></h3>
      <div class="card">${ls.map((l) => html`<div class="meal"><div class="mealtop"><div class="grow t" style="overflow-wrap:anywhere">${l.name}${place(l) === 99 ? raw(' <span class="xs">not in the plan</span>') : ''}${l.estimated ? html`<div class="xs">${nums(l)}</div>` : ''}${l.detail ? html`<div class="xs">${l.detail}</div>` : ''}</div><button class="chip" data-act="say" data-id="${l.id}" aria-expanded="false">${l.coach_comment ? 'Edit' : 'Comment'}</button></div>
        ${urls[l.id] ? html`<div class="mealpic"><img src="${urls[l.id]}" alt="${first}’s photo of ${l.name}"></div>` : ''}
        <p class="mealtext" id="said-${l.id}" ${l.coach_comment ? '' : 'hidden'}><b>You:</b> <span>${l.coach_comment || ''}</span></p>
        <form data-form="comment" data-id="${l.id}" hidden style="display:flex;flex-direction:column;gap:8px;margin-top:10px"><textarea class="in" name="text" maxlength="1000" style="min-height:72px" aria-label="Comment on ${l.name}" required>${l.coach_comment || ''}</textarea><button class="btn ghost" type="submit">Send comment</button></form></div>`)}</div></div>`; })}
    ${plan ? html`<button class="btn danger" data-act="remove">Remove this plan</button>` : ''}
  </div>`, {
    say(el) { const f = document.querySelector(`form[data-id="${el.dataset.id}"]`); f.hidden = !f.hidden; el.setAttribute('aria-expanded', String(!f.hidden)); if (!f.hidden) f.text.focus(); },
    async comment(f) {
      const text = formData(f).text.trim(), l = logs.find((x) => x.id === f.dataset.id);
      if (!text || text === l.coach_comment) { f.hidden = true; return; }
      const done = await q(sb.from('meal_logs').update({ coach_comment: text }).eq('id', l.id).select('id'));
      if (!done.length) throw new Error(`${first} removed this meal, so the comment wasn’t saved.`);
      l.coach_comment = text;
      await sb.from('messages').insert({ client_id: id, sender_id: me().id, body: `About your meal on ${dateOf(l.day)}, ${l.name}: ${text}` });
      const box = document.getElementById('said-' + l.id); box.hidden = false; box.querySelector('span').textContent = text;
      f.hidden = true; const b = document.querySelector(`[data-act=say][data-id="${l.id}"]`); b.textContent = 'Edit'; b.setAttribute('aria-expanded', 'false'); b.focus();
      toast('Comment sent');
    },
    async fits() { await q(sb.from('nutrition_plans').update({ note: plan.note }).eq('client_id', id)); toast('Checked'); go(`#/coach/client/${id}/food`); },
    async remove() {
      if (!confirm(`Remove ${first}’s nutrition plan? Meals already logged stay.`)) return;
      await q(sb.from('nutrition_plans').delete().eq('client_id', id)); toast('Plan removed'); go('#/coach/client/' + id);
    },
  });
}

const START = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const blank = (name = '') => ({ id: crypto.randomUUID(), name, food: '', swap: '', kcal: null, protein_g: null });

export async function editPlan(id) {
  const { mount, go } = openPage();
  const [p, details, old, cis, others] = await Promise.all([person(id), one('food_details', id), one('nutrition_plans', id),
    q(sb.from('checkins').select('weight_kg').eq('client_id', id).not('weight_kg', 'is', null).order('created_at', { ascending: false }).limit(1)),
    q(sb.from('nutrition_plans').select('client_id, meals, note, profiles(full_name)').neq('client_id', id))]);
  if (!details) return go('#/coach/client/' + id);
  const first = (p.full_name || 'Client').split(' ')[0], age = ageOf(details.birth_year), usable = others.filter((o) => o.meals.length);
  let meals = old ? structuredClone(old.meals) : START.map((x) => blank(x));
  const row = (m, i) => html`<div class="card pad" style="display:flex;flex-direction:column;gap:10px">
    <div style="display:flex;gap:10px;align-items:center"><input class="in grow" data-i="${i}" data-k="name" value="${m.name}" maxlength="60" placeholder="Meal name" aria-label="Meal ${i + 1} name">
      <button type="button" class="tick" data-act="less" data-i="${i}" aria-label="Remove meal ${i + 1}" style="color:var(--muted)">${icon.trash({ size: 20 })}</button></div>
    <textarea class="in" data-i="${i}" data-k="food" maxlength="1000" placeholder="What to eat, with amounts" aria-label="Meal ${i + 1}, what to eat" style="min-height:76px">${m.food || ''}</textarea>
    <textarea class="in" data-i="${i}" data-k="swap" maxlength="1000" placeholder="Swap: what to eat instead (optional)" aria-label="Meal ${i + 1}, swap" style="min-height:52px">${m.swap || ''}</textarea>
    <div class="grid2"><label class="field"><span>kcal</span><input class="in" data-i="${i}" data-k="kcal" inputmode="numeric" value="${m.kcal ?? ''}"></label>
      <label class="field"><span>Protein g</span><input class="in" data-i="${i}" data-k="protein_g" inputmode="numeric" value="${m.protein_g ?? ''}"></label></div></div>`;
  const read = () => document.querySelectorAll('#meals [data-k]').forEach((el) => { meals[+el.dataset.i][el.dataset.k] = el.value; });
  const draw = () => { document.getElementById('meals').innerHTML = meals.map((m, i) => String(row(m, i))).join(''); document.querySelector('[data-act=more]').hidden = meals.length >= 10; say(); };
  const form = () => document.querySelector('[data-form=save]');
  const val = (k) => { const v = num(form()[k].value); return v == null ? null : v; };
  // What the calculator knows right now, including what Ania changed in it.
  const inputs = () => ({ kg: val('c_kg'), cm: val('c_cm'), age: val('c_age'), sex: form().c_sex.value || null, activity: form().c_act.value, aim: form().c_aim.value });
  const careful = () => { const x = inputs(); return cautions({ ...x, kcal: val('kcal'), keep: suggest({ ...x, aim: 'same' })?.keep }); };
  const say = () => {
    const kcal = val('kcal'), sum = macroKcal(val('protein_g'), val('carbs_g'), val('fat_g')), lines = [];
    const full = ['protein_g', 'carbs_g', 'fat_g'].every((k) => val(k) != null);
    if (kcal && full && Math.abs(sum - kcal) > kcal * 0.05) lines.push(`Protein, carbs and fat add up to ${n(sum)} kcal, not ${n(kcal)}.`);
    read();
    const known = meals.map((m) => num(m.kcal)).filter((v) => v > 0), total = known.reduce((a, b) => a + b, 0);
    if (known.length) lines.push(`${known.length === meals.filter((m) => m.name.trim()).length ? 'The meals add' : 'Meals with a number add'} up to ${n(total)} kcal${kcal ? ` of ${n(kcal)}` : ''}.`);
    document.getElementById('sums').textContent = lines.join(' ');
    const c = careful(), box = document.getElementById('careful'); box.hidden = !c.length; box.textContent = c.join(' ');
  };
  const field = (k, label, v, attr = '') => html`<label class="field"><span>${label}</span><input class="in" name="${k}" inputmode="decimal" value="${v ?? ''}" data-change="say" ${attr}></label>`;
  const pick = (k, label, options, now) => html`<label class="field"><span>${label}</span><select class="in" name="${k}" data-change="say">${options.map(([v, l]) => html`<option value="${v}" ${v === now ? 'selected' : ''}>${l}</option>`)}</select></label>`;
  mount(html`<div class="page notabs">${old ? back(`#/coach/client/${id}/food`, `${first}’s food`) : back('#/coach/client/' + id, p.full_name || 'Client')}
    <h1 class="sm">${old ? 'Change' : 'New'} nutrition plan for ${first}</h1>
    ${detailCard(details, p.diet_pref)}
    <form data-form="save" style="display:flex;flex-direction:column;gap:14px" novalidate>
      <div><h2 class="sh">Work out targets</h2><div class="card pad" style="display:flex;flex-direction:column;gap:12px">
        <div class="grid3">${field('c_kg', 'Weight kg', cis[0]?.weight_kg ?? p.start_weight_kg)}${field('c_cm', 'Height cm', p.height_cm)}${field('c_age', 'Age', age)}</div>
        ${pick('c_sex', 'Formula', [['female', 'Female'], ['male', 'Male'], ['', 'Not given: middle of both']], details.sex || '')}
        ${pick('c_act', 'Activity', Object.entries(ACTIVITY).map(([k, [l]]) => [k, l.replace('my', 'their')]), details.activity || 'light')}
        ${pick('c_aim', 'Goal', Object.entries(AIM).map(([k, [l]]) => [k, l]), weightGoal(p.goal) || 'same')}
        <button class="btn ghost" type="button" data-act="suggest">Suggest targets</button>
        <p class="s" id="how" role="status" style="margin:0">An estimate to start from. ${first} sees nothing until you save.</p></div></div>
      <div><h2 class="sh">Daily targets</h2><div class="card pad" style="display:flex;flex-direction:column;gap:12px">
        ${field('kcal', 'Calories (kcal)', old?.kcal)}
        <div class="grid3">${field('protein_g', 'Protein g', old?.protein_g)}${field('carbs_g', 'Carbs g', old?.carbs_g)}${field('fat_g', 'Fat g', old?.fat_g)}</div>
        <p class="s" id="sums" role="status" style="margin:0"></p></div></div>
      <p class="note bad" id="careful" role="status" style="margin:0" hidden></p>
      <h2 class="sh" style="margin-bottom:-2px">Meals</h2>
      ${usable.length ? html`<label class="field"><span>Start from another client’s meals (optional)</span><select class="in" data-change="copy"><option value="">Choose</option>${usable.map((o) => html`<option value="${o.client_id}">${o.profiles?.full_name || 'Client'} · ${o.meals.length} meals</option>`)}</select></label>` : ''}
      <div id="meals" data-change="say" style="display:flex;flex-direction:column;gap:12px"></div>
      <button type="button" class="btn ghost" data-act="more" style="border:1px dashed var(--edge-strong)">${icon.plus({ size: 18 })} Add meal</button>
      <label class="field"><span>Note to ${first} (optional)</span><textarea class="in" name="note" maxlength="2000" placeholder="Water, eating out, what matters most this week">${old?.note || ''}</textarea></label>
      <p class="err" id="err" role="alert"></p>
      <button class="btn primary" type="submit">Save and tell ${first}</button>
    </form></div>`, {
    say,
    more() { read(); meals.push(blank()); draw(); document.querySelector(`[data-i="${meals.length - 1}"][data-k=name]`).focus(); },
    less(el) { read(); meals.splice(+el.dataset.i, 1); draw(); },
    copy(el) {
      const o = usable.find((x) => x.client_id === el.value); if (!o) return;
      read();
      if (meals.some((m) => (m.food || '').trim()) && !confirm('Replace the meals below with these?')) { el.value = ''; return; }
      meals = o.meals.map((m) => ({ ...m, id: crypto.randomUUID() })); draw();
      toast(`Check every meal against what ${first} can’t eat.`);
    },
    suggest() {
      const s = suggest(inputs()), how = document.getElementById('how');
      if (!s) { how.textContent = 'Fill in weight, height and age first.'; return; }
      for (const k of ['kcal', 'protein_g', 'carbs_g', 'fat_g']) form()[k].value = s[k];
      how.textContent = `About ${n(s.keep)} kcal keeps their weight the same.${s.kcal === lowest(inputs().sex) ? ' The suggestion never goes below this, even if the sum does.' : ''} Real needs can differ by a few hundred, so adjust after two weeks of check-ins.`;
      say();
    },
    async save(f) {
      const err = f.querySelector('#err'); err.textContent = ''; read();
      const bad = (msg, el) => { err.textContent = msg; el?.focus(); };
      const plan = { client_id: id, note: f.note.value.trim() || null };
      for (const [k, label, lo, hi] of [['kcal', 'Calories', 800, 7000], ['protein_g', 'Protein', 0, 500], ['carbs_g', 'Carbs', 0, 1200], ['fat_g', 'Fat', 0, 400]]) {
        const v = val(k);
        if (v !== null && !(v >= lo && v <= hi)) return bad(k === 'kcal' && v < 800 ? 'The app doesn’t send plans under 800 kcal. Those need a doctor.' : `${label} should be a number from ${lo} to ${n(hi)}.`, f[k]);
        plan[k] = v === null ? null : Math.round(v);
      }
      // The four starting meals are left out when nothing was filled in.
      const filled = (m) => [m.food, m.swap, m.kcal, m.protein_g].some((x) => String(x ?? '').trim());
      const kept = meals.filter((m) => filled(m) || (m.name.trim() && (old || !START.includes(m.name.trim()))));
      for (const m of kept) {
        const i = meals.indexOf(m), at = (k) => document.querySelector(`[data-i="${i}"][data-k=${k}]`);
        if (!m.name.trim()) return bad('Give each meal a name.', at('name'));
        for (const [k, hi] of [['kcal', 7000], ['protein_g', 500]]) { const v = num(m[k]); if (v !== null && !(v >= 0 && v <= hi)) return bad(`${m.name}: use a number from 0 to ${n(hi)}.`, at(k)); }
      }
      plan.meals = kept.map((m) => ({ id: m.id, name: m.name.trim(), food: (m.food || '').trim(), swap: (m.swap || '').trim(), ...Object.fromEntries(['kcal', 'protein_g'].map((k) => { const v = num(m[k]); return [k, v === null ? null : Math.round(v)]; })) }));
      if (!hasTargets(plan) && !plan.meals.length) return bad('Add a daily target or at least one meal.', f.kcal);
      const c = careful();
      if (c.length && !confirm(`${c.join('\n\n')}\n\nSave this plan anyway?`)) return;
      // The details may have changed while this page was open.
      const now = await one('food_details', id);
      if (!now) return bad(`${first} deleted the food details, so this plan can’t be saved.`);
      if (now.updated_at !== details.updated_at) { details.updated_at = now.updated_at; return bad(`${first} just changed the food details. Can’t eat: ${now.allergies}. Health: ${now.conditions}. Check the meals, then save again.`); }
      try { await q(sb.from('nutrition_plans').upsert(plan)); } catch (e) { return bad(e.message); }
      await sb.from('messages').insert({ client_id: id, sender_id: me().id, body: `Your nutrition plan is ${old ? 'updated' : 'ready'}. Open Food to see it.` });
      toast('Plan saved'); go(`#/coach/client/${id}/food`);
    },
  });
  draw();
}
