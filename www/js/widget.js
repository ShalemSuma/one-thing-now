// Home-screen widget feed. The Android widget cannot run this app's code, so after every change
// the app writes a small summary to shared storage ("onething.widget") and asks the widget to redraw.
import { openSteps } from './plan.js';
import { upNext } from './schedule.js';
import { plugin } from './native.js';

export const WIDGET_KEY = 'onething.widget';
const MAX_ITEMS = 8, TEXT = 120, SYNC_DELAY = 400;

const cut = s => String(s || '').slice(0, TEXT);

/** What the widget shows: the step to do now and the tasks after it. Dates stay ISO; the widget words them. */
export function widgetSnapshot(data, now = new Date(), at = Date.now()) {
  const order = upNext(data, now);
  const first = order[0];
  const step = first ? openSteps(first)[0] : null;
  const done = t => (t.steps.length ? `${t.steps.filter(x => x.done).length}/${t.steps.length}` : '');
  return {
    v: 1,
    at,
    now: first ? { task: cut(first.title), step: cut(step.text), est: step.est || 15, due: first.due || '', time: first.time || '', list: cut(first.list) } : null,
    next: order.slice(1, 1 + MAX_ITEMS).map(t => ({ title: cut(t.title), due: t.due || '', progress: done(t) })),
    more: Math.max(0, order.length - 1 - MAX_ITEMS),
  };
}

let timer = null, last = '';

/** Write the summary and redraw the widget (debounced; skipped when nothing changed). */
export function syncWidget(data, delay = SYNC_DELAY) {
  clearTimeout(timer);
  return new Promise(resolve => { timer = setTimeout(() => resolve(pushNow(data)), delay); });
}

async function pushNow(data) {
  const prefs = plugin('Preferences'), bridge = plugin('WidgetBridge');
  if (!prefs) return;
  const { at, ...rest } = widgetSnapshot(data);
  const key = JSON.stringify(rest);
  if (key === last) return;
  try {
    await prefs.set({ key: WIDGET_KEY, value: JSON.stringify({ ...rest, at }) });
    last = key;
    if (bridge) await bridge.refresh();
  } catch (e) { console.error('widget update failed', e); }
}

/** True when this screen is the home-screen quick-add pop-up (or ?quick in a browser, for testing). */
export async function isQuickAdd() {
  if (typeof location !== 'undefined' && /[?&]quick\b/.test(location.search)) return true;
  const bridge = plugin('WidgetBridge');
  if (!bridge) return false;
  try { return !!(await bridge.mode()).quickAdd; } catch (e) { console.error('widget mode failed', e); return false; }
}

/** Close the pop-up after saving everything. */
export async function closeQuickAdd(data, flush) {
  await flush();
  await syncWidget(data, 0);
  const bridge = plugin('WidgetBridge');
  if (bridge) await bridge.close().catch(e => console.error('close failed', e));
}
