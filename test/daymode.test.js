import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modeOf, setMode, roomToday, LOW_STEP_MAX } from '../www/js/daymode.js';
import { schedule } from '../www/js/schedule.js';

const TODAY = new Date(2026, 11, 2);
const dayOf = (work, life) => [{ id: 'w', name: 'W', start: '00:00', min: work, weekday: 'work', weekend: 'off' }, { id: 'l', name: 'L', start: '00:00', min: life, weekday: 'life', weekend: 'life' }];
const base = (days = {}) => ({ tasks: [], log: [], holidays: '', days, settings: { blocks: dayOf(180, 90) } });

test('mode is per day and keeps the review notes', () => {
  const d = base({ '2026-12-02': { reasons: ['Avoided it'], note: 'x' } });
  assert.equal(modeOf(d, TODAY), 'normal');
  const low = setMode(d, 'low', TODAY);
  assert.equal(modeOf(low, TODAY), 'low');
  assert.deepEqual(low.days['2026-12-02'].reasons, ['Avoided it']);
  assert.equal(modeOf(low, new Date(2026, 11, 3)), 'normal');
  assert.equal(modeOf(setMode(low, 'normal', TODAY), TODAY), 'normal');
  assert.equal(modeOf(setMode(d, 'weird', TODAY), TODAY), 'normal');
  assert.equal(d.days['2026-12-02'].mode, undefined);
});

test('room today: half on a low-energy day, none on a pause day', () => {
  assert.equal(roomToday(180, 'normal'), 180);
  assert.equal(roomToday(180, 'low'), 90);
  assert.equal(roomToday(180, 'pause'), 0);
  assert.equal(LOW_STEP_MAX, 15);
});

test('the plan uses today\'s mode: a pause day moves everything to tomorrow', () => {
  const t = { id: 'A', title: 'A', list: 'P', stakes: 2, due: '2026-12-10', time: '', done: false, created: 1, steps: [{ id: 's', text: 'x', est: 60, done: false }] };
  const d = { ...base(), tasks: [t] };
  assert.equal(schedule(d, TODAY).byId.A.start, '2026-12-02');
  assert.equal(schedule(setMode(d, 'pause', TODAY), TODAY).byId.A.start, '2026-12-03');
  const low = schedule(setMode(d, 'low', TODAY), TODAY);
  assert.equal(low.today.room, 135, 'half of 4 h 30');
  assert.equal(low.byId.A.finish, '2026-12-02', 'the hour still fits in half a day');
});
