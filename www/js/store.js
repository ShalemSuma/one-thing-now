// Persistence: Capacitor Preferences on the phone, localStorage in a browser.
import { plugin } from './native.js';
import { DEFAULT_HOLIDAYS } from './holidays.js';
import { isIsoDate } from './dates.js';
import { cleanBlocks, DEFAULT_BLOCKS } from './blocks.js';
import { cleanHabits, cleanOffers } from './habits.js';
import { cleanChecklists } from './checklists.js';
import { cleanPauses } from './pause.js';
import { cleanPath, withAncestors, liftKindFolders } from './folders.js';
import { cleanFiles } from './files.js';
import { foldOld, cleanTotals } from './stats.js';
import { cleanWait } from './waiting.js';

const KEY = 'onething.data.v1';
export const SCHEMA_VERSION = 2; // 2: no more Work/Personal top folders or work/personal tasks
export const DEFAULT_LISTS = ['Inbox'];

export const blank = () => ({
  version: SCHEMA_VERSION, tasks: [], lists: [...DEFAULT_LISTS], habits: [], habitLog: [], checklists: [], log: [], days: {}, pauses: [], totals: { upTo: 0, since: '', months: {} },
  holidays: DEFAULT_HOLIDAYS, settings: { blocks: DEFAULT_BLOCKS, aiKey: '', inboxCode: '', inboxSeen: [], syncToken: '', widgetAlpha: 92, widgetBg: 'midnight', morningCard: false }, active: null,
});

const arr = v => (Array.isArray(v) ? v : []);
const str = (v, max) => String(v ?? '').slice(0, max);
/** Minutes 0..max; 0 means a quick task, anything missing or invalid means 15. */
const cleanEst = (v, max) => { const n = v === '' || v == null ? NaN : Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(max, n) : 15; };

function cleanTask(t) {
  if (!t || typeof t !== 'object' || !t.id) return null;
  const task = {
    id: str(t.id, 40), title: str(t.title, 200) || 'Untitled', list: cleanPath(t.list) || 'Inbox',
    tags: arr(t.tags).map(x => str(x, 40)).filter(Boolean), due: isIsoDate(t.due) ? t.due : '',
    time: /^\d{2}:\d{2}$/.test(t.time || '') ? t.time : '', remind: str(t.remind, 10) || 'none',
    repeat: str(t.repeat, 10) || 'none', stakes: [1, 2, 3].includes(t.stakes) ? t.stakes : 2,
    anxious: !!t.anxious, noDeadline: !!t.noDeadline && !isIsoDate(t.due), notes: str(t.notes, 5000), done: !!t.done, doneAt: t.doneAt || null, dropped: !!t.dropped, nudged: !!t.nudged, checklist: str(t.checklist, 40), created: t.created || Date.now(),
    est: cleanEst(t.est, 240),
    steps: arr(t.steps).filter(s => s && s.text).map(s => ({ id: str(s.id, 40), text: str(s.text, 200), est: cleanEst(s.est, 240), done: !!s.done, actual: s.actual || null })),
  };
  return { ...task, wait: task.done ? null : cleanWait(t.wait), files: cleanFiles(t.files, task.steps.map(s => s.id)) };
}

/** The old Parking lot became the Inbox: each parked thought turns into an Inbox task with no date. */
const parkedToInbox = parking => arr(parking).filter(p => p && p.text).map(p => cleanTask({ id: `p-${str(p.id, 36)}`, title: str(p.text, 200), list: 'Inbox', created: p.at || Date.now() }));

/** Validate untrusted data (storage or an imported backup) into the current schema. */
export function normalize(raw) {
  const b = blank();
  if (!raw || typeof raw !== 'object') return b;
  const kept = arr(raw.tasks).map(cleanTask).filter(Boolean), ids = new Set(kept.map(t => t.id));
  const all = [...kept, ...parkedToInbox(raw.parking).filter(t => !ids.has(t.id))];
  const rawLists = arr(raw.lists).map(cleanPath).filter(Boolean);
  const old = !(Number(raw.version) >= 2); // from before folders replaced work/personal
  const moved = old ? liftKindFolders(rawLists, all) : { lists: rawLists, tasks: all };
  const tasks = moved.tasks;
  const lists = withAncestors([...new Set([...DEFAULT_LISTS, ...moved.lists, ...tasks.map(t => t.list)])]);
  const s = raw.settings || {};
  const checklists = cleanChecklists(raw.checklists), listIds = new Set(checklists.map(l => l.id));
  const logs = foldOld({ tasks, totals: cleanTotals(raw.totals),
    log: arr(raw.log).filter(l => l && l.text), habitLog: arr(raw.habitLog).filter(l => l && l.habitId && typeof l.date === 'string') });
  return {
    ...b, lists, checklists,
    tasks: tasks.map(t => (t.checklist && !listIds.has(t.checklist) ? { ...t, checklist: '' } : t)),
    habits: cleanHabits(raw.habits),
    habitLog: logs.habitLog, totals: logs.totals,
    habitOffers: cleanOffers(raw.habitOffers),
    pauses: cleanPauses(raw.pauses),
    log: logs.log,
    days: raw.days && typeof raw.days === 'object' ? raw.days : {},
    holidays: typeof raw.holidays === 'string' ? raw.holidays : b.holidays,
    settings: { blocks: cleanBlocks(s.blocks), aiKey: str(s.aiKey, 300).trim(),
      inboxCode: str(s.inboxCode, 200).trim(), syncToken: str(s.syncToken, 300).trim(), inboxSeen: arr(s.inboxSeen).filter(x => typeof x === 'string' && x.length <= 64).slice(-300),
      widgetAlpha: Math.min(100, Math.max(20, Number(s.widgetAlpha) || 92)), widgetBg: ['midnight', 'soft', 'accent'].includes(s.widgetBg) ? s.widgetBg : 'midnight',
      morningCard: s.morningCard === true }, // the 8:30 card: off unless switched on (the morning brief comes from Claude Duet)
    active: raw.active && typeof raw.active.taskId === 'string' ? { taskId: str(raw.active.taskId, 64), at: Number(raw.active.at) || 0 } : null,
  };
}

async function readRaw() {
  const prefs = plugin('Preferences');
  return prefs ? (await prefs.get({ key: KEY })).value : localStorage.getItem(KEY);
}

export async function load() {
  try {
    const raw = await readRaw();
    return raw ? normalize(JSON.parse(raw)) : blank();
  } catch (e) {
    console.error('load failed', e);
    return blank();
  }
}

/** Re-read saved data (another screen may have changed it). Null when it cannot be read: keep what is in memory. */
export async function reload() {
  try {
    const raw = await readRaw();
    return raw ? normalize(JSON.parse(raw)) : null;
  } catch (e) {
    console.error('reload failed', e);
    return null;
  }
}

let timer = null, chain = Promise.resolve(), pending = null, errorHandler = null;
const SAVE_DELAY = 300;

function write() {
  if (!pending) return chain;
  const value = JSON.stringify(pending);
  pending = null;
  const prefs = plugin('Preferences');
  if (!prefs) { try { localStorage.setItem(KEY, value); } catch (e) { console.error('save failed', e); errorHandler && errorHandler('Could not save. Try again.'); } return chain; }
  chain = chain.then(() => prefs.set({ key: KEY, value }))
    .catch(e => { console.error('save failed', e); errorHandler && errorHandler('Could not save. Try again.'); });
  return chain;
}

export function save(data, onError) {
  pending = data; errorHandler = onError || null;
  clearTimeout(timer);
  timer = setTimeout(write, SAVE_DELAY);
}

/** Write any pending change now (app going to background, leaving the page). */
export function flush() { clearTimeout(timer); return write(); }
