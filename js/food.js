// The sums behind nutrition plans: suggested targets, and when to be careful. No screens here.

// Exercise is already counted in these, so training isn't added again on top.
export const ACTIVITY = {
  low: ['Mostly sitting, little exercise', 1.2],
  light: ['Mostly sitting, training 1–3 times a week', 1.375],
  high: ['Training 3–5 times a week, or on my feet a lot', 1.55],
  very: ['Training most days, or physical work', 1.725],
};
export const AIM = { down: ['Lose weight steadily (15% less)', 0.85], same: ['Keep weight the same', 1], up: ['Gain slowly (10% more)', 1.1] };

export const isNone = (s) => /^\s*(no|none|nothing|nope|nil|n\/?a|-)?[\s.!]*$/i.test(s || '');
export const lowest = (sex) => (sex === 'female' ? 1200 : 1500);
export const macroKcal = (p, c, f) => (p || 0) * 4 + (c || 0) * 4 + (f || 0) * 9;
const to = (n, step) => Math.round(n / step) * step;

// A starting point for Ania to adjust: Mifflin-St Jeor for resting energy, times activity, times the goal.
// Without a sex given it uses the middle of the two formulas. Never suggests less than the "very low" line.
export function suggest({ kg, cm, age, sex, activity = 'light', aim = 'same' }) {
  if (!(kg > 0 && cm > 0 && age > 0)) return null;
  const rest = 10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : sex === 'female' ? -161 : -78);
  const keep = rest * ACTIVITY[activity][1];
  const kcal = to(Math.max(lowest(sex), keep * AIM[aim][1]), 10);
  // Protein follows body weight, capped where extra weight no longer needs more.
  const protein = to(Math.min(kg, 30 * (cm / 100) ** 2) * 1.8, 5), fat = to((kcal * 0.3) / 9, 5);
  return { keep: to(keep, 10), kcal, protein_g: protein, fat_g: fat, carbs_g: Math.max(0, to((kcal - protein * 4 - fat * 9) / 4, 5)) };
}

// Reasons to stop and think before a plan is saved.
export function cautions({ kcal, kg, cm, age, sex, keep }) {
  const out = [], under = keep ? kcal < keep * 0.97 : false;
  if (kcal && kcal < lowest(sex)) out.push(`${kcal.toLocaleString()} kcal a day is very low. Below ${lowest(sex).toLocaleString()}, a doctor or dietitian should be involved.`);
  if (age && age < 18) out.push('This client may be under 18. Involve a parent and a doctor or dietitian before changing how they eat.');
  if (kg && cm && kg / (cm / 100) ** 2 < 18.5 && under) out.push('This client is already below the usual healthy weight range, so a plan to lose weight isn’t safe for them.');
  return out;
}

// What the ticked meals add up to. Meals without a number are left out, and "known" says how many had one.
// Carbs and fat are only known for food the AI estimated, so they are shown as a part, not as the day's total.
export const eaten = (logs) => logs.reduce((a, l) => ({ kcal: a.kcal + (l.kcal || 0), protein_g: a.protein_g + (l.protein_g || 0), carbs_g: a.carbs_g + (l.carbs_g || 0), fat_g: a.fat_g + (l.fat_g || 0), known: a.known + (l.kcal != null ? 1 : 0) }), { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, known: 0 });
