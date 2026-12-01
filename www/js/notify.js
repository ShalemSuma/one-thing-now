// Reminders via native local notifications (fire even when the app is closed).
import { plugin } from './native.js';
import { parseD } from './dates.js';
import { rank } from './plan.js';

export const REMINDERS = { none: 'No reminder', at: 'At due time', '10m': '10 min before', '1h': '1 hour before', '1d': '1 day before', morning: 'Morning of (8:00)' };
const DEFAULT_TIME = '09:00', MORNING = '08:00', START_NUDGE = '09:00', MAX_SCHEDULED = 200;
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

/** Build the full list of notifications we want in the future. Pure. */
export function wanted(data, now = new Date()) {
  const out = [];
  for (const t of data.tasks) {
    const when = reminderAt(t);
    if (when && when > now) out.push({ id: hashId(t.id + ':r'), title: t.title, body: t.time ? `Due ${t.time}` : 'Due today', schedule: { at: when, allowWhileIdle: true } });
  }
  for (const { t, p } of rank(data)) {
    const when = at(`${p.startBy.getFullYear()}-${String(p.startBy.getMonth() + 1).padStart(2, '0')}-${String(p.startBy.getDate()).padStart(2, '0')}`, START_NUDGE);
    if (when > now) out.push({ id: hashId(t.id + ':s'), title: `Start today: ${t.title}`, body: 'Open the app for the first small step.', schedule: { at: when, allowWhileIdle: true } });
  }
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
    const list = wanted(data);
    if (list.length) await ln.schedule({ notifications: list });
  } catch (e) { console.error('reminder scheduling failed', e); }
}
