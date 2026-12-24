// One plain sentence beside a number: what it means. "own" is true when clients read about themselves.
const n = (v) => Number(v).toLocaleString();

export function weeksText(perWeek, own) {
  const avg = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;
  const now = avg(perWeek.slice(-5, -1)), before = avg(perWeek.slice(0, 3)); // this week isn't over, so it isn't counted
  if (!now) return perWeek.at(-1) ? (own ? 'A good start this week.' : 'Started this week.') : '';
  const sum = Math.round(now * 4);
  const often = now < 1 ? `${own ? 'You trained' : 'Trained'} ${sum === 1 ? 'once' : sum === 2 ? 'twice' : sum + ' times'} in the 4 weeks before this one` : `${own ? 'You trained' : 'Trained'} about ${now === 1 ? 'once' : `${now % 1 ? now.toFixed(1) : now} times`} a week over the last 4 weeks`;
  return often + (before && now >= before + 0.5 ? ', more than before.' : before && now <= before - 0.5 ? ', less than before.' : '.');
}
export function liftedText(s, own) {
  if (!s.volNow) return s.volPrev ? (own ? 'Nothing logged yet this week. Your next workout starts the count.' : 'Nothing logged yet this week.') : '';
  if (!s.volPrev) return 'That’s weight × reps, added up over every set.';
  return s.volNow >= s.volPrev ? 'Already past last week. Steady steps are what build strength.' : 'The week isn’t over, so this can still grow.';
}
// Says "good" only about a change the client asked for.
export function weightText(s, own) {
  if (s.nowW == null || !s.sinceStart) return '';
  const size = `${Math.abs(s.sinceStart)} kg ${s.sinceStart < 0 ? 'down' : 'up'} since the start`;
  if (s.plateau) return `Steady for the last 3 check-ins. ${own ? 'That happens. Ania can adjust the plan.' : 'The plan may need a change.'}`;
  if (s.way === (s.sinceStart < 0 ? 'down' : 'up')) return `${size}, the way ${own ? 'you' : 'they'} want it. Small ups and downs are normal.`;
  return `${size}. Day-to-day changes are mostly water, so look at the line, not one number.`;
}
export function foodText(plan, sum) {
  if (!plan.kcal) return '';
  if (!sum.known) return 'Tick what you eat and you’ll see what is left for today.';
  const kcal = plan.kcal - sum.kcal, protein = (plan.protein_g || 0) - sum.protein_g;
  if (kcal <= 0) return 'You’ve reached today’s calorie target.';
  return `About ${n(kcal)} kcal${protein > 0 ? ` and ${n(protein)} g protein` : ''} left for today.`;
}
// Why Ania sees this score, from the part that pulls it down most.
export function scoreText(s) {
  if (s.concerns.length) return s.concerns.map((c) => c.text).join('. ') + '.';
  if (s.score == null) return 'A score appears after their first planned week.';
  const low = s.parts.filter((x) => x.v != null && x.v < 0.8).sort((a, b) => b.w * (1 - b.v) - a.w * (1 - a.v))[0];
  if (!low) return 'Keeping up with everything over the last 2 weeks.';
  return { workouts: `Mostly because ${low.detail} planned workouts were done.`, sets: `Mostly because ${low.detail} planned sets were logged.`,
    checkin: low.detail === 'never' ? 'Mostly because there is no check-in yet.' : `Mostly because the last check-in was ${low.detail}.`,
    active: low.detail === 'not yet' ? 'Mostly because nothing is logged yet.' : `Mostly because they were last active ${low.detail}.` }[low.key];
}
