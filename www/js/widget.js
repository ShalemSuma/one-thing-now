// Home-screen widget feed. The Android widget cannot run this app's code, so after every change
// the app writes a small summary to shared storage ("onething.widget") and asks the widget to redraw.
import { openSteps, minsOf } from './plan.js';
import { upNext } from './schedule.js';
import { activeTask } from './focus.js';
import { leaf, folderColour } from './folders.js';

// The folder colours as the widget draws them (the dark-theme values in app.css); [0] is the Inbox.
const WIDGET_COLOURS = ['#9aa3b5', '#5cc8be', '#c4a7ff', '#7cc0ea', '#eca6e4', '#e8c07a', '#a6d67c'];
import { plugin } from './native.js';
import { activePause } from './pause.js';

export const WIDGET_KEY = 'onething.widget';
export const WIDGET_BGS = { midnight: '#1B1D22', soft: '#262C44', accent: '#3D56D6' };
export const WIDGET_ALPHA = { min: 20, max: 100, def: 92 };
const TEXT = 120, SYNC_DELAY = 400;

const cut = s => String(s || '').slice(0, TEXT);
const clampAlpha = a => Math.min(WIDGET_ALPHA.max, Math.max(WIDGET_ALPHA.min, Math.round(Number(a) || WIDGET_ALPHA.def)));

/**
 * What the widget shows: only the step to do now (no backlog, by design), where it sits in its task,
 * and the widget's background. Dates stay ISO; the widget words them relative to the day it draws.
 */
export function widgetSnapshot(data, now = new Date(), at = Date.now()) {
  const first = activeTask(data) || upNext(data, now)[0]; // a task you switched to shows here too
  const step = first ? openSteps(first)[0] : null;
  const s = data.settings || {};
  return {
    v: 2,
    at,
    now: first ? {
      task: cut(first.title), step: cut(step.text), stepId: step.id, est: minsOf(step),
      stepNo: first.steps.length ? first.steps.filter(x => x.done).length + 1 : 0, stepCount: first.steps.length,
      due: first.due || '', time: first.time || '', list: cut(leaf(first.list)), colour: WIDGET_COLOURS[folderColour(data.lists, first.list)], kind: 'work', // kind: for widgets built before colour
    } : null,
    style: { alpha: clampAlpha(s.widgetAlpha), bg: WIDGET_BGS[s.widgetBg] || WIDGET_BGS.midnight },
    ...pausedPart(data, now),
  };
}

/** While paused, the widget says so until the pause ends (it checks the time itself, as the app may be closed then). */
function pausedPart(data, now) {
  const p = activePause(data, now);
  return p ? { pausedUntil: p.to, pausedLabel: new Date(p.to).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) } : {};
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

/**
 * Null in the normal app. In the widget's pop-up: { doneStep } where doneStep is the step id when the
 * widget's Done button opened it (else ''). In a browser, ?quick or ?quick&done=<stepId> for testing.
 */
export async function quickMode() {
  if (typeof location !== 'undefined' && /[?&]quick\b/.test(location.search)) {
    const q = new URLSearchParams(location.search);
    return { doneStep: q.get('done') || '', pause: q.has('pause') };
  }
  const bridge = plugin('WidgetBridge');
  if (!bridge) return null;
  try {
    const m = await bridge.mode();
    return m.quickAdd ? { doneStep: String(m.doneStep || ''), pause: m.pause === true } : null;
  } catch (e) { console.error('widget mode failed', e); return null; }
}

/** Close the pop-up after saving everything. */
export async function closeQuickAdd(data, flush) {
  await flush();
  await syncWidget(data, 0);
  const bridge = plugin('WidgetBridge');
  if (bridge) await bridge.close().catch(e => console.error('close failed', e));
}
