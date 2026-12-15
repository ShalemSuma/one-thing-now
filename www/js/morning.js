// The morning: what was left over from before (to move or drop), then what is due today, or, with nothing due
// today, the next tasks by deadline. Also the 8:30 notification that opens it. Pure.
import { iso, parseD, startOfDay, isIsoDate } from './dates.js';
import { isAway } from './waiting.js';

export const NEXT_SHOWN = 5;
const NAMES_IN_NOTE = 2;
const DAY3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Tue 8 Dec". */
export const shortDay = dateIso => { const d = parseD(dateIso); return `${DAY3[d.getDay()]} ${d.getDate()} ${MON3[d.getMonth()]}`; };

// Tasks waiting on someone until a later day are left out of the morning until their check-in day.
const open = (data, now = new Date()) => (Array.isArray(data.tasks) ? data.tasks : []).filter(t => t && !t.done && isIsoDate(t.due || '') && !isAway(t, iso(startOfDay(now))));
const byStakes = (a, b) => (b.stakes || 2) - (a.stakes || 2);

/** Open tasks whose date has passed, oldest first. */
export const leftOver = (data, now = new Date()) => {
  const today = iso(startOfDay(now));
  return open(data, now).filter(t => t.due < today).sort((a, b) => a.due.localeCompare(b.due) || byStakes(a, b));
};

/** Open tasks due today: the ones with a time first (by time), then the rest by stakes. */
export const dueToday = (data, now = new Date()) => {
  const today = iso(startOfDay(now));
  return open(data, now).filter(t => t.due === today)
    .sort((a, b) => (!!b.time - !!a.time) || (a.time || '').localeCompare(b.time || '') || byStakes(a, b));
};

/** The next open tasks after today, by deadline then stakes. */
export const nextUp = (data, now = new Date(), n = NEXT_SHOWN) => {
  const today = iso(startOfDay(now));
  return open(data, now).filter(t => t.due > today).sort((a, b) => a.due.localeCompare(b.due) || byStakes(a, b)).slice(0, n);
};

const names = ts => ts.slice(0, NAMES_IN_NOTE).map(t => t.title).join(', ') + (ts.length > NAMES_IN_NOTE ? ` +${ts.length - NAMES_IN_NOTE}` : '');
const TAP = 'Tap to plan your day.';

/** The morning notification's words for a day, or null when there is nothing to say. */
export function morningNote(data, day = new Date()) {
  const late = leftOver(data, day), today = dueToday(data, day);
  const lateBit = late.length ? `${late.length} left over` : '';
  if (today.length) return { title: [`${today.length} for today`, lateBit].filter(Boolean).join(' · '), body: `${names(today)}. ${TAP}` };
  const next = nextUp(data, day, 1)[0];
  if (late.length) return { title: lateBit, body: `${names(late)}. Move or drop ${late.length === 1 ? 'it' : 'them'}, then ${TAP.toLowerCase()}` };
  if (next) return { title: 'Nothing due today', body: `Next: ${next.title} (${shortDay(next.due)}). ${TAP}` };
  return null;
}

/** Give a task a new date (a valid YYYY-MM-DD only). */
export function moveTo(data, id, due) {
  if (!isIsoDate(due)) return data;
  return { ...data, tasks: data.tasks.map(t => (t.id === id ? { ...t, due } : t)) };
}
