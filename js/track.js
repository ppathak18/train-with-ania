// How an exercise is counted (reps, time or distance), and which exercises are done back to back.
// The plan itself stays plain text in "reps": "10", "40 s", "20 min" or "5 km".
export const trackOf = (it) => (it.track === 'time' || it.track === 'distance' ? it.track : 'reps');
const n = (s) => Number(String(s).replace(',', '.'));

// "40 s", "1:30", "20 min", "1 h" → seconds. "30-40 s" counts as 30.
export function planSecs(text) {
  const t = String(text ?? ''), c = t.match(/(\d+):(\d\d)(?::(\d\d))?/);
  if (c) return c[3] ? +c[1] * 3600 + +c[2] * 60 + +c[3] : +c[1] * 60 + +c[2];
  const m = t.match(/(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(h|min|m|s)(?=$|[^a-z]|ours?|rs?\b|ins?\b|utes?|ecs?\b|econds?)/i);
  return m ? Math.round(n(m[1]) * { h: 3600, min: 60, m: 60, s: 1 }[m[2].toLowerCase()]) : null;
}
// "400 m", "5 km" → metres.
export function planMetres(text) {
  const m = String(text ?? '').match(/(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(km|m)(?![a-z])/i);
  return m ? Math.round(n(m[1]) * (m[2].toLowerCase() === 'km' ? 1000 : 1)) : null;
}
// A bare number gets the unit people mean: 40 is seconds, 5 is kilometres and 400 is metres.
export function tidyPlan(track, text) {
  const t = String(text || '').trim();
  if (track === 'reps') return t || '10';
  if (!t) return DEFAULT[track];
  if (!/^\d+(?:[.,]\d+)?$/.test(t)) return t;
  return track === 'time' ? `${t} s` : `${t} ${n(t) > 50 ? 'm' : 'km'}`;
}
export const DEFAULT = { reps: '10', time: '40 s', distance: '1 km' };

// The two boxes a client fills in: weight and reps, weight and seconds, or distance and minutes.
export function boxes(it) {
  const track = trackOf(it);
  if (track === 'reps') return { a: 'kg', b: 'reps' };
  const secs = planSecs(it.reps) ?? 0, long = secs >= 120 || /min|:/i.test(it.reps || '');
  if (track === 'time' && (secs < 300 || /kg/i.test(it.load || ''))) return { a: 'kg', b: long ? 'min' : 'sec' }; // a plank or a carry, not cardio
  return { a: track === 'distance' && (planMetres(it.reps) ?? 1000) < 1000 ? 'm' : 'km', b: 'min' };
}

// What a client types → seconds. "1:10" always works. NaN when it isn't a time.
export function readTime(text, unit) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  if (/^\d+(:[0-5]\d){1,2}$/.test(t)) return t.split(':').reduce((a, x) => a * 60 + +x, 0);
  return /^\d+(?:[.,]\d+)?$/.test(t) ? Math.round(n(t) * (unit === 'min' ? 60 : 1)) : NaN;
}
const clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}`) + ':' + String(s % 60).padStart(2, '0');
export const writeTime = (secs, unit) => (secs == null ? '' : unit === 'sec' ? String(secs) : secs % 60 || secs >= 3600 ? clock(secs) : String(secs / 60));
export const writeMetres = (m, unit) => (m == null ? '' : unit === 'm' ? String(m) : String(+(m / 1000).toFixed(3)));
export const timeText = (s) => (s < 120 ? `${s} s` : s % 60 || s >= 3600 ? `${clock(s)}${s >= 3600 ? ' h' : ' min'}` : `${s / 60} min`);
export const metresText = (m) => (m < 1000 ? `${m} m` : `${+(m / 1000).toFixed(2)} km`);

// Only sets counted in reps belong in records, strength levels and kilos lifted.
export const isLift = (l) => l.secs == null && l.metres == null;
// One logged set in words.
export function logText(l) {
  if (isLift(l)) return `${l.kg ?? '–'} kg × ${l.reps ?? '–'}`;
  return [l.metres != null && metresText(l.metres), l.secs != null && timeText(l.secs), Number(l.kg) && `${Number(l.kg)} kg`].filter(Boolean).join(' · ');
}

// ── back to back ──
// Exercises linked with "with_next" become one group. A normal exercise is a group of one.
export function groups(items) {
  const out = [];
  items.forEach((it, i) => { if (i && items[i - 1].with_next) out.at(-1).push(it); else out.push([it]); });
  return out;
}
export const groupName = (g) => (g.length > 2 ? 'Circuit' : 'Superset');
// "1", "2A", "2B", "3" … in the same order as the items.
export const marks = (items) => groups(items).flatMap((g, i) => g.map((_, k) => String(i + 1) + (g.length > 1 ? String.fromCharCode(65 + k) : '')));
// Every set in the order it is done: a group goes round by round.
export const inOrder = (items) => groups(items).flatMap((g) => Array.from({ length: Math.max(...g.map((it) => it.sets)) }, (_, k) => k + 1)
  .flatMap((no) => g.filter((it) => it.sets >= no).map((it) => ({ it, n: no, g }))));

// Roughly how long a workout takes, in minutes.
export function minutesOf(items) {
  return items.reduce((a, it) => {
    const s = trackOf(it) === 'time' ? planSecs(it.reps) : null, m = trackOf(it) === 'distance' ? planMetres(it.reps) : null;
    const each = s != null ? (s + (it.rest_s ?? 60)) / 60 : m != null ? m / 160 + (it.rest_s ?? 60) / 60 : 2.5;
    return a + it.sets * each;
  }, 0);
}
