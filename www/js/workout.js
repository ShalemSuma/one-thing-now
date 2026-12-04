// A habit can follow a list on each weekday (a workout plan), so each time it comes up it names the set to do.
// List items read like "Bulgarian split squat ×3"; "Push-up / Incline press ×3" switches between the two each time
// that day comes round; "Suitcase hold ×1-2" makes the second set optional. Pure: no habit log here.
import { parseD, addDays } from './dates.js';

const MAX_SETS = 20, ID_MAX = 40, DAY_MS = 86400000;
const COUNT = /(?:^|\s)[×x]\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*$/i;
const EPOCH_MONDAY = new Date(2024, 0, 1); // any Monday; weeks are counted from it
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];

const cap = n => Math.min(MAX_SETS, Math.max(1, n));

/** "Push-up / Incline press ×2-3" → { names: ['Push-up', 'Incline press'], sets: 2, most: 3 }. */
export function parseItem(text) {
  const s = String(text ?? '').trim(), m = s.match(COUNT);
  const name = m ? s.slice(0, m.index).trim() : s;
  const sets = m ? cap(Number(m[1])) : 1, most = m && m[2] ? Math.max(sets, cap(Number(m[2]))) : sets;
  const names = name.split(/\s+\/\s+/).map(x => x.trim()).filter(Boolean);
  return { names: names.length ? names : [s], sets, most };
}

/** A clean plan: seven list ids, Sunday first ('' for none); undefined when there is none. */
export function cleanPlan(raw) {
  if (!Array.isArray(raw) || raw.length !== 7) return undefined;
  const plan = raw.map(v => (typeof v === 'string' ? v.trim().slice(0, ID_MAX) : ''));
  return plan.some(Boolean) ? plan : undefined;
}

export const hasPlan = h => !!(h && cleanPlan(h.plan));

/** How many times this weekday's list has come round before, so alternatives switch each time. */
function turnOf(plan, date) {
  const d = parseD(date), id = plan[d.getDay()];
  const days = MON_FIRST.filter(k => plan[k] === id);
  const monday = addDays(d, -((d.getDay() + 6) % 7));
  const week = Math.round((monday - EPOCH_MONDAY) / (7 * DAY_MS));
  return week * days.length + days.indexOf(d.getDay());
}

/** The sets for a habit day, in order: [{ name, set, of, optional }]. Empty when that day has no list. */
export function setsFor(data, h, date) {
  const plan = cleanPlan(h && h.plan);
  if (!plan) return [];
  const id = plan[parseD(date).getDay()];
  const list = id && (data.checklists || []).find(l => l.id === id && l.type !== 'note');
  if (!list) return [];
  const turn = turnOf(plan, date);
  return list.items.flatMap(i => {
    const { names, sets, most } = parseItem(i.text), name = names[((turn % names.length) + names.length) % names.length];
    return Array.from({ length: most }, (_, k) => ({ name, set: k + 1, of: most, optional: k + 1 > sets }));
  });
}

export const setLabel = s => `Set ${s.set} of ${s.of}${s.optional ? ' · optional' : ''}`;
