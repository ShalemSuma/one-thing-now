// Reminders via native local notifications (fire even when the app is closed).
import { plugin } from './native.js';
import { parseD } from './dates.js';
import { modeOf } from './daymode.js';
import { habitNotifications, cleanHabits, dueNow, slotsOf, habitDay, breakId } from './habits.js';
import { deferred, activePause } from './pause.js';
import { morningNote, dueToday } from './morning.js';
import { isAway } from './waiting.js';
import { iso, addDays, startOfDay } from './dates.js';

export const REMINDERS = { none: 'No reminder', at: 'At due time', '10m': '10 min before', '1h': '1 hour before', '1d': '1 day before', morning: 'In the morning card (8:30, if on)' };
const DEFAULT_TIME = '09:00', CARD_TIME = '08:30', CHECKIN_TIME = '10:00', CARD_DAYS = 7, MAX_SCHEDULED = 200;
const OFFSET_MIN = { at: 0, '10m': -10, '1h': -60, '1d': -1440 };

const at = (dateIso, hhmm) => { const d = parseD(dateIso); const [h, m] = hhmm.split(':').map(Number); d.setHours(h, m, 0, 0); return d; };
export function reminderAt(t) {
  if (!t.due || !t.remind || t.remind === 'none' || t.done) return null;
  if (t.remind === 'morning') return at(t.due, CARD_TIME);
  const off = OFFSET_MIN[t.remind];
  if (off === undefined) return null;
  return new Date(at(t.due, t.time || DEFAULT_TIME).getTime() + off * 60000);
}

const hashId = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) % 2000000000; };

/** Whether the 8:30 card is switched on (Settings → Reminders). Off by default. */
export const cardOn = data => !!(data.settings && data.settings.morningCard);

/** The 8:30 card: today's tasks and anything left over (or the next deadline). Tapping it opens the Morning screen. */
function morningCard(data, date) {
  const note = morningNote(data, parseD(date));
  return note && { id: hashId(`morning:${date}`), kind: 'morning', ...note, extra: { open: 'morning' }, schedule: { at: at(date, CARD_TIME), allowWhileIdle: true } };
}

/**
 * For each of the coming days: one 8:30 card (what's due, what's left over). A pause day gets it only if something
 * is due. (There used to be a reminder as each block started, "After lunch → Essay"; it was taken out as too much.)
 */
export function dayNotifications(data, now = new Date()) {
  if (!cardOn(data)) return []; // switched off in Settings: the morning brief comes from elsewhere
  const out = [];
  for (let i = 0; i < CARD_DAYS; i++) {
    const day = addDays(startOfDay(now), i), date = iso(day);
    const paused = modeOf(data, day) === 'pause';
    // A day off gets the card only when something is actually due that day.
    const card = at(date, CARD_TIME) > now && (!paused || dueToday(data, day).length) && morningCard(data, date);
    if (card) out.push(card);
  }
  return out;
}

/** One reminder on each check-in day: "Heard back from Priya?". Tapping it opens Now, where the question waits. */
const checkinNotes = (data, now) => data.tasks.filter(t => !t.done && t.wait && at(t.wait.back, CHECKIN_TIME) > now)
  .map(t => ({ id: hashId(`${t.id}:w`), title: `Heard back from ${t.wait.on}?`, body: t.title, schedule: { at: at(t.wait.back, CHECKIN_TIME), allowWhileIdle: true } }));

/** Build the full list of notifications we want in the future. Pure. */
export function wanted(data, now = new Date()) {
  const out = [];
  for (const t of data.tasks) {
    // Folded into the 8:30 card; and while waiting on someone, the check-in reminder stands in for the deadline's.
    const when = t.remind === 'morning' || isAway(t, iso(now)) ? null : reminderAt(t);
    if (when && when > now) out.push({ id: hashId(t.id + ':r'), title: t.title, body: t.time ? `Due ${t.time}` : 'Due today', schedule: { at: when, allowWhileIdle: true } });
  }
  out.push(...dayNotifications(data, now), ...checkinNotes(data, now), ...habitNotifications(data, now, hashId));
  // Nothing rings while paused: what falls inside a pause waits for its end (habits have already moved on by then).
  const later = out.map(n => ({ ...n, schedule: { ...n.schedule, at: deferred(data.pauses, n.schedule.at) } }));
  return later.sort((a, b) => a.schedule.at - b.schedule.at).slice(0, MAX_SCHEDULED);
}

/** Which habit each reminder id (today's and yesterday's, at full or half pace) was for. */
function habitIds(data, now) {
  const today = startOfDay(now), dates = [...new Set([iso(today), iso(addDays(today, -1)), habitDay(now)])];
  const out = new Map();
  for (const h of cleanHabits(data.habits)) {
    for (const date of dates) {
      out.set(hashId(`habit:${h.id}:${date}`), h.id);
      out.set(breakId(h, date), h.id);
      if (h.type !== 'every') continue;
      for (const every of [h.every, h.every * 2]) slotsOf({ ...h, every }).forEach(m => out.set(hashId(`habit:${h.id}:${date}:${m}`), h.id));
    }
  }
  return out;
}

/**
 * Habit reminders still on screen for habits that are no longer due (done or skipped in the app, or their time
 * has gone): these are taken off. Task reminders and anything not ours stay. While paused, nothing is touched.
 */
export function staleHabitAlerts(data, delivered, now = new Date()) {
  if (activePause(data, now)) return [];
  const owner = habitIds(data, now), due = new Set(dueNow(data, now).map(h => h.id));
  return (delivered || []).filter(n => owner.has(n.id) && !due.has(owner.get(n.id)));
}

/** The Done button on habit reminders. */
export async function registerActions() {
  const ln = plugin('LocalNotifications');
  if (!ln || !ln.registerActionTypes) return;
  try { await ln.registerActionTypes({ types: [{ id: 'HABIT', actions: [{ id: 'done', title: 'Done' }] }] }); } catch (e) { console.error('notification actions failed', e); }
}

export async function permissionState() {
  const ln = plugin('LocalNotifications');
  if (!ln) return { available: false };
  try {
    const p = await ln.checkPermissions();
    const ex = ln.checkExactNotificationSetting ? await ln.checkExactNotificationSetting() : { exact_alarm: 'granted' };
    return { available: true, display: p.display, exact: ex.exact_alarm };
  } catch (e) { console.error('permission check failed', e); return { available: false }; }
}
export async function requestPermission() { const ln = plugin('LocalNotifications'); return ln ? ln.requestPermissions() : null; }
export async function openExactSetting() { const ln = plugin('LocalNotifications'); return ln && ln.changeExactNotificationSetting ? ln.changeExactNotificationSetting() : null; }

/** Show one notification now (a break offered after a step ticked off in the widget). Never throws. */
export async function notifyNow(n) {
  const ln = plugin('LocalNotifications');
  if (!ln || !n) return;
  try { await ln.schedule({ notifications: [n] }); } catch (e) { console.error('could not show the notification', e); }
}

/** Replace every pending notification with the current wanted set. */
export async function reconcile(data) {
  const ln = plugin('LocalNotifications');
  if (!ln) return;
  try {
    const pending = await ln.getPending();
    if (pending.notifications.length) await ln.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) });
    const list = wanted(data).map(({ kind, ...n }) => n); // `kind` is ours, not the plugin's
    if (list.length) await ln.schedule({ notifications: list });
  } catch (e) { console.error('reminder scheduling failed', e); }
  await clearAnswered(ln, data);
}

/** Take done habits' reminders off the notification screen. Never throws. */
async function clearAnswered(ln, data) {
  if (!ln.getDeliveredNotifications || !ln.removeDeliveredNotifications) return;
  try {
    const shown = await ln.getDeliveredNotifications();
    const stale = staleHabitAlerts(data, shown.notifications);
    if (stale.length) await ln.removeDeliveredNotifications({ notifications: stale });
  } catch (e) { console.error('clearing done habit reminders failed', e); }
}
