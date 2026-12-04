// Your day as blocks of time: when each starts, how much it holds, and whether it runs on weekdays and on
// weekends (holidays count as weekends). Every task shares them; the planner's daily time comes from here.
// A block's unused time is gone once the next block starts (the last block runs to midnight).
import { iso, isBusinessDay } from './dates.js';
import { roomToday } from './daymode.js';
import { awayMinutes } from './pause.js';

export const BLOCK_ON = ['on', 'off'];
export const MAX_BLOCKS = 6;
const MIN_LEN = 15, MAX_LEN = 600, DEF_LEN = 60, DEF_START = '09:00', DAY_END = 24 * 60;

export const DEFAULT_BLOCKS = [
  { id: 'breakfast', name: 'After breakfast', start: '09:00', min: 120, weekday: 'on', weekend: 'off' },
  { id: 'lunch', name: 'After lunch', start: '13:30', min: 180, weekday: 'on', weekend: 'on' },
  { id: 'dinner', name: 'After dinner', start: '20:00', min: 60, weekday: 'on', weekend: 'on' },
];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const minOfDay = d => d.getHours() * 60 + d.getMinutes();
// Blocks used to be for work or personal tasks; either now just means the block runs that day.
const onOr = v => (v === 'on' || v === 'work' || v === 'life' ? 'on' : 'off');
let seq = 0;
const newId = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Validate blocks from settings or a backup. Sorted by start time; the defaults when there are none. */
export function cleanBlocks(raw) {
  if (!Array.isArray(raw) || !raw.length) return DEFAULT_BLOCKS;
  return raw.slice(0, MAX_BLOCKS).filter(b => b && typeof b === 'object').map(b => ({
    id: typeof b.id === 'string' && b.id ? b.id.slice(0, 30) : newId(),
    name: String(b.name ?? '').trim().slice(0, 40) || 'Block',
    start: HHMM.test(b.start || '') ? b.start : DEF_START,
    min: Math.min(MAX_LEN, Math.max(MIN_LEN, Math.round(Number(b.min)) || DEF_LEN)),
    weekday: onOr(b.weekday), weekend: onOr(b.weekend),
  })).sort((a, b) => a.start.localeCompare(b.start));
}

/** The blocks that run on this date, with the minutes they cover (window). */
export function blocksOn(blocks, d, hs) {
  const type = isBusinessDay(d, hs) ? 'weekday' : 'weekend';
  const on = blocks.filter(b => b[type] === 'on').sort((a, b) => a.start.localeCompare(b.start));
  return on.map((b, i) => {
    const next = on.slice(i + 1).find(x => toMin(x.start) > toMin(b.start));
    return { ...b, from: i === 0 ? 0 : toMin(b.start), to: next ? toMin(next.start) : DAY_END };
  });
}

/** Minutes of blocks on a date (a whole day, as planned ahead). */
export const capacity = (blocks, d, hs) => blocksOn(blocks, d, hs).reduce((a, b) => a + b.min, 0);

/** Minutes logged today inside a block's window. Entries without a time count in the block open now. */
function usedIn(block, log, today, nowMin) {
  return log.filter(l => l.date === today).reduce((a, l) => {
    const t = l.at ? minOfDay(new Date(l.at)) : nowMin;
    return t >= block.from && t < block.to ? a + (l.actual || l.est || 0) : a;
  }, 0);
}

/** Minutes spent away (paused) inside a block's window today, the rest of a pause going on now included. */
function awayIn(block, now, pauses) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return awayMinutes(pauses, day + block.from * 60000, day + block.to * 60000);
}

const left = (b, now, log, mode, pauses) => Math.max(0, roomToday(b.min, mode) - usedIn(b, log, iso(now), minOfDay(now)) - awayIn(b, now, pauses));

/** What is left today: closed blocks give nothing, the open one gives what is unused. */
export function roomLeftToday(blocks, now, hs, log, mode, pauses = []) {
  const nowMin = minOfDay(now);
  return blocksOn(blocks, now, hs).filter(b => nowMin < b.to).reduce((a, b) => a + left(b, now, log || [], mode, pauses), 0);
}

/** The block you are in now and how much of it is left, or null on a day without blocks. */
export function openBlock(blocks, now, hs, log, mode, pauses = []) {
  const nowMin = minOfDay(now);
  const b = blocksOn(blocks, now, hs).find(x => nowMin >= x.from && nowMin < x.to);
  return b ? { ...b, left: left(b, now, log || [], mode, pauses) } : null;
}

/** More time each day: the last weekday block (else the last weekend one) gets longer. */
export function addTime(blocks, extra) {
  const pick = [...blocks].reverse().find(b => b.weekday === 'on') || [...blocks].reverse().find(b => b.weekend === 'on');
  if (!pick) return blocks;
  return blocks.map(b => (b === pick ? { ...b, min: Math.min(MAX_LEN, b.min + extra) } : b));
}
