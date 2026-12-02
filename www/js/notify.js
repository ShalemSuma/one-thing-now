// Reminders via native local notifications (fire even when the app is closed).
import { plugin } from './native.js';
import { parseD } from './dates.js';
import { schedule } from './schedule.js';
import { openSteps, speedFactor } from './plan.js';
import { modeOf } from './daymode.js';
import { iso, addDays, startOfDay } from './dates.js';

export const REMINDERS = { none: 'No reminder', at: 'At due time', '10m': '10 min before', '1h': '1 hour before', '1d': '1 day before', morning: 'Morning of (8:00)' };
const DEFAULT_TIME = '09:00', MORNING = '08:00', CARD_TIME = '09:00', CARD_DAYS = 7, MAX_SCHEDULED = 200;
const OFFSET_MIN = { at: 0, '10m': -10, '1h': -60, '1d': -1440 };

const at = (dateIso, hhmm) => { const d = parseD(dateIso); const [h, m] = hhmm.split(':').map(Number); d.setHours(h, m, 0, 0); return d; };
export function reminderAt(t) {
  if (!t.due || !t.remind || t.remind === 'none' || t.done) return null;
  if (t.remind === 'morning') return at(t.due, MORNING);
  const off = OFFSET_MIN[t.remind];
  if (off === undefined) return null;
  return new Date(at(t.due, t.time || DEFAULT_TIME).getTime() + off * 60000);
}

const hashId = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) % 2000000000; };

/** What the plan has on a given day, in plan order. */
const plannedOn = (plan, date) => plan.order.filter(id => { const p = plan.byId[id]; return p.start && p.start <= date && (p.finish || p.start) >= date; });

/** One 9:00 card per day for the next week: the first thing planned and how many things are on. Skips pause days. */
export function morningCards(data, now = new Date()) {
  const plan = schedule(data, now), f = speedFactor(data.log).f;
  const byId = new Map(data.tasks.map(t => [t.id, t]));
  const out = [];
  for (let i = 0; i < CARD_DAYS; i++) {
    const day = addDays(startOfDay(now), i), date = iso(day), when = at(date, CARD_TIME);
    if (when <= now || modeOf(data, day) === 'pause') continue;
    const ids = plannedOn(plan, date);
    if (!ids.length) continue;
    const t = byId.get(ids[0]), more = ids.length > 1 ? ` · ${ids.length} things planned` : '';
    const s = openSteps(t)[0];
    const body = i === 0 && s ? `First step: ${s.text} · about ${Math.round((s.est || 15) * f)} min${more}` : `Open the app for the first small step${more}`;
    out.push({ id: hashId(`morning:${date}`), kind: 'morning', title: `Today: ${t.title}`, body, schedule: { at: when, allowWhileIdle: true } });
  }
  return out;
}

/** Build the full list of notifications we want in the future. Pure. */
export function wanted(data, now = new Date()) {
  const out = [];
  for (const t of data.tasks) {
    const when = reminderAt(t);
    if (when && when > now) out.push({ id: hashId(t.id + ':r'), title: t.title, body: t.time ? `Due ${t.time}` : 'Due today', schedule: { at: when, allowWhileIdle: true } });
  }
  out.push(...morningCards(data, now));
  return out.sort((a, b) => a.schedule.at - b.schedule.at).slice(0, MAX_SCHEDULED);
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
}
