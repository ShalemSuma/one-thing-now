// Pure date helpers. All dates are local-time "YYYY-MM-DD" strings at the edges.
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const startOfDay = d => parseD(iso(d));
export const isIsoDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parseD(s).getTime());

export function holidaySet(text) {
  return new Set(String(text || '').split('\n').map(l => l.trim().slice(0, 10)).filter(isIsoDate));
}

export const isWeekend = d => d.getDay() === 0 || d.getDay() === 6;
export const isBusinessDay = (d, hs) => !isWeekend(d) && !hs.has(iso(d));
/** Does this day count as available time for a task of this kind? */
export const counts = (d, kind, hs) => kind !== 'work' || isBusinessDay(d, hs);

/** Number of counting days in the closed range [from, to]. */
export function countDays(from, to, kind, hs) {
  let n = 0;
  for (let d = new Date(from); d <= to; d = addDays(d, 1)) if (counts(d, kind, hs)) n++;
  return n;
}

/** Move back n counting days from `from` (exclusive). */
export function stepBack(from, n, kind, hs) {
  let d = new Date(from);
  let left = n;
  while (left > 0) { d = addDays(d, -1); if (counts(d, kind, hs)) left--; }
  return d;
}

export const fmtDay = d => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtTime = hhmm => {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};
