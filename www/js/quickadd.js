// TickTick-style quick add: "Pay rent fri 5pm #home ~Personal !3 every month"
import { iso, addDays, startOfDay } from './dates.js';

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// Whole words only, so "Sunil", "monitor" or "market" are never read as dates.
const DAY_WORDS = '(sun|sunday|mon|monday|tue|tues|tuesday|wed|weds|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday)';
const MONTH_WORDS = '(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)';
const monthOf = w => MONTHS.indexOf(w.slice(0, 3).toLowerCase());
const STAKE_WORDS = { low: 1, med: 2, medium: 2, high: 3 };
const REPEAT_PATTERNS = [
  [/\b(every ?day|daily)\b/i, 'daily'],
  [/\b(every ?(week ?day|business ?day)|weekdays)\b/i, 'weekdays'],
  [/\b(every ?week|weekly)\b/i, 'weekly'],
  [/\b(every ?month|monthly)\b/i, 'monthly'],
  [/\b(every ?year|yearly|annually)\b/i, 'yearly'],
];

function take(state, re, fn) {
  const m = state.text.match(re);
  if (!m) return;
  fn(m);
  state.text = (state.text.slice(0, m.index) + ' ' + state.text.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
}

function futureDate(now, month, day) {
  const d = new Date(now.getFullYear(), month, day);
  return d < now ? new Date(now.getFullYear() + 1, month, day) : d;
}

function parseDate(state, now) {
  const rules = [
    [/\b(today|tod)\b/i, () => now],
    [/\b(tomorrow|tmr|tmrw)\b/i, () => addDays(now, 1)],
    [/\bin (\d{1,3}) (day|days|week|weeks)\b/i, m => addDays(now, Number(m[1]) * (/week/i.test(m[2]) ? 7 : 1))],
    [/\b(\d{4})-(\d{2})-(\d{2})\b/, m => new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))],
    [/\b(\d{1,2})\/(\d{1,2})\b/, m => futureDate(now, Number(m[2]) - 1, Number(m[1]))],
    [new RegExp(`\\b${MONTH_WORDS} (\\d{1,2})\\b`, 'i'), m => futureDate(now, monthOf(m[1]), Number(m[2]))],
    [new RegExp(`\\b(\\d{1,2}) ${MONTH_WORDS}\\b`, 'i'), m => futureDate(now, monthOf(m[2]), Number(m[1]))],
    [new RegExp(`\\b(next )?${DAY_WORDS}\\b`, 'i'), m => {
      const want = DAYS.indexOf(m[2].slice(0, 3).toLowerCase());
      const diff = (want - now.getDay() + 7) % 7;
      return addDays(now, diff + (m[1] ? 7 : 0));
    }],
  ];
  for (const [re, fn] of rules) {
    let found = null;
    take(state, re, m => { found = fn(m); });
    if (found && !Number.isNaN(found.getTime())) return iso(found);
  }
  return '';
}

function parseTime(state) {
  let time = '';
  take(state, /\b(?:at )?(\d{1,2})(?::(\d{2}))? ?(am|pm)\b/i, m => {
    let h = Number(m[1]) % 12;
    if (m[3].toLowerCase() === 'pm') h += 12;
    time = `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
  });
  if (!time) take(state, /\b(?:at )?([01]?\d|2[0-3]):([0-5]\d)\b/, m => { time = `${m[1].padStart(2, '0')}:${m[2]}`; });
  return time;
}

export function quickParse(input, now = startOfDay(new Date())) {
  const state = { text: String(input || '').replace(/\s+/g, ' ').trim() };
  const tags = [];
  let list = '', stakes = 0, repeat = 'none';
  for (const [re, rule] of REPEAT_PATTERNS) take(state, re, () => { repeat = rule; });
  let m;
  while ((m = state.text.match(/(^|\s)#([\p{L}\p{N}_-]+)/u))) { tags.push(m[2].toLowerCase()); take(state, /(^|\s)#[\p{L}\p{N}_-]+/u, () => {}); }
  take(state, /(^|\s)~([\p{L}\p{N}_/-]+)/u, mm => { list = mm[2]; });
  take(state, /(^|\s)!(1|2|3|low|med|medium|high)\b/i, mm => { stakes = STAKE_WORDS[mm[2].toLowerCase()] || Number(mm[2]); });
  let est = null; // minutes the task takes, if they said so ("5m", "10 min", "1h", "1.5h"); "0 min" makes it a quick task
  take(state, /(^|\s)(\d{1,3})\s?(?:m|min|mins|minutes)\b/i, mm => { est = Number(mm[2]); });
  if (est === null) take(state, /(^|\s)(\d(?:\.\d)?)\s?(?:h|hr|hrs|hours?)\b/i, mm => { est = Math.round(Number(mm[2]) * 60); });
  const time = parseTime(state);
  const due = parseDate(state, now);
  return { title: state.text, due, time, tags, list, stakes, repeat, est };
}
