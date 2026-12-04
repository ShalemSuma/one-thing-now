// Reminders via native local notifications (fire even when the app is closed).
import { plugin } from './native.js';
import { parseD } from './dates.js';
import { schedule } from './schedule.js';
import { openSteps, minsOf } from './plan.js';
import { modeOf } from './daymode.js';
import { agenda } from './agenda.js';
import { habitNotifications, cleanHabits, dueNow, slotsOf, habitDay, breakId } from './habits.js';
import { deferred, activePause } from './pause.js';
import { iso, addDays, startOfDay } from './dates.js';

export const REMINDERS = { none: 'No reminder', at: 'At due time', '10m': '10 min before', '1h': '1 hour before', '1d': '1 day before', morning: 'In the morning card (8:30)' };
const DEFAULT_TIME = '09:00', CARD_TIME = '08:30', CARD_DAYS = 7, MAX_SCHEDULED = 200;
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

const MAX_NAMES = 2;
const words = m => (m < 60 ? `${Math.round(m)} min` : `${Math.round(m / 6) / 10} h`.replace('.0 h', ' h'));
const names = (items, byId) => {
  const titles = [...new Set(items.map(x => byId.get(x.id).title))];
  return titles.slice(0, MAX_NAMES).join(', ') + (titles.length > MAX_NAMES ? ` +${titles.length - MAX_NAMES}` : '');
};

/** First open step of a task, with the minutes the app would show for it. */
function firstStep(t) {
  const s = openSteps(t)[0];
  return s ? `${s.text} · about ${minsOf(s)} min` : '';
}

/** Open tasks due on `date` whose reminder is the morning card. */
const dueInCard = (data, date) => data.tasks.filter(t => !t.done && t.due === date && t.remind === 'morning');

/** The one 8:30 card: what's due today first, then the day's blocks. */
function morningCard(date, due, blocks, byId) {
  const dueLine = due.length ? `Due today: ${names(due, byId)}` : '';
  const title = blocks.length ? `Today: ${byId.get(blocks[0].items[0].id).title}` : dueLine;
  const body = [dueLine, ...blocks.map(b => `${b.name}: ${names(b.items, byId)}`)].filter(Boolean).join(' · ');
  return { id: hashId(`morning:${date}`), kind: 'morning', title, body, schedule: { at: at(date, CARD_TIME), allowWhileIdle: true } };
}

function blockReminders(date, blocks, byId, now) {
  return blocks.flatMap((b, k) => {
    const when = at(date, b.start);
    if (when <= now) return [];
    const t = byId.get(b.items[0].id), total = b.items.reduce((a, x) => a + x.mins, 0);
    const step = k === 0 || !blocks.slice(0, k).some(p => p.items.some(x => x.id === t.id)) ? firstStep(t) : '';
    return [{ id: hashId(`block:${date}:${b.id}`), kind: 'block', title: `${b.name} → ${t.title}`,
      body: step ? `Open: ${step}` : `About ${words(total)} planned in this block`, schedule: { at: when, allowWhileIdle: true } }];
  });
}

/**
 * For each of the coming days: one 8:30 card (what's due that day, then the day's blocks) and a reminder
 * as each block starts ("After lunch → Eval set"). A pause day gets only the card, and only if something is due.
 */
export function dayNotifications(data, now = new Date()) {
  const plan = schedule(data, now);
  const byId = new Map(data.tasks.map(t => [t.id, t]));
  const out = [];
  for (let i = 0; i < CARD_DAYS; i++) {
    const day = addDays(startOfDay(now), i), date = iso(day);
    const paused = modeOf(data, day) === 'pause';
    const blocks = paused ? [] : agenda(data, plan, day, i === 0 ? now : day);
    const due = dueInCard(data, date);
    if ((blocks.length || due.length) && at(date, CARD_TIME) > now) out.push(morningCard(date, due, blocks, byId));
    out.push(...blockReminders(date, blocks, byId, now));
  }
  return out;
}

/** Build the full list of notifications we want in the future. Pure. */
export function wanted(data, now = new Date()) {
  const out = [];
  for (const t of data.tasks) {
    const when = t.remind === 'morning' ? null : reminderAt(t); // folded into the 8:30 card
    if (when && when > now) out.push({ id: hashId(t.id + ':r'), title: t.title, body: t.time ? `Due ${t.time}` : 'Due today', schedule: { at: when, allowWhileIdle: true } });
  }
  out.push(...dayNotifications(data, now), ...habitNotifications(data, now, hashId));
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
