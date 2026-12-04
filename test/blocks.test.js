import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BLOCKS, cleanBlocks, blocksOn, capacity, roomLeftToday, openBlock, addTime } from '../www/js/blocks.js';

const hs = new Set(['2026-12-07']);
const WED = new Date(2026, 11, 2), SAT = new Date(2026, 11, 5), HOLIDAY = new Date(2026, 11, 7);
const at = (h, m = 0, d = WED) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);

test('the default day: three blocks on weekdays; weekends and holidays skip breakfast', () => {
  assert.deepEqual(DEFAULT_BLOCKS.map(b => [b.name, b.start, b.min, b.weekday, b.weekend]), [
    ['After breakfast', '09:00', 120, 'on', 'off'],
    ['After lunch', '13:30', 180, 'on', 'on'],
    ['After dinner', '20:00', 60, 'on', 'on'],
  ]);
  assert.equal(capacity(DEFAULT_BLOCKS, WED, hs), 360);
  assert.equal(capacity(DEFAULT_BLOCKS, SAT, hs), 240);
  assert.equal(capacity(DEFAULT_BLOCKS, HOLIDAY, hs), 240, 'holidays are weekend days');
  assert.deepEqual(blocksOn(DEFAULT_BLOCKS, SAT, hs).map(b => b.name), ['After lunch', 'After dinner']);
});

test('cleanBlocks validates untrusted settings; old work and personal blocks just run', () => {
  assert.deepEqual(cleanBlocks(undefined), DEFAULT_BLOCKS);
  assert.deepEqual(cleanBlocks([]), DEFAULT_BLOCKS);
  const c = cleanBlocks([{ id: 'x', name: '', start: '25:00', min: 9999, weekday: 'bogus', weekend: 'work' }, { start: '07:15', min: '45', weekday: 'life' }]);
  assert.equal(c.length, 2);
  assert.deepEqual([c[0].start, c[0].min, c[0].weekday, c[0].weekend, c[0].name], ['07:15', 45, 'on', 'off', 'Block']);
  assert.deepEqual([c[1].start, c[1].min, c[1].weekday, c[1].weekend], ['09:00', 600, 'off', 'on']); // sorted by start, clamped
  assert.ok(c[0].id && c[0].id !== c[1].id);
});

test('unused time is gone once the next block starts', () => {
  const room = (now, log = [], mode = 'normal') => roomLeftToday(DEFAULT_BLOCKS, now, hs, log, mode);
  assert.equal(room(at(7)), 360);
  assert.equal(room(at(11)), 360);
  assert.equal(room(at(13, 30)), 240); // breakfast block closed
  assert.equal(room(at(20)), 60);
  assert.equal(room(at(21), [], 'low'), 30);
  assert.equal(room(at(7), [], 'low'), 180);
  assert.equal(room(at(7), [], 'pause'), 0);
});

test('time spent counts against the block that was open when it was done', () => {
  const log = [
    { taskId: 'w', est: 30, actual: 50, date: '2026-12-02', at: at(10).getTime() }, // breakfast
    { taskId: 'w', est: 20, actual: null, date: '2026-12-02', at: at(8).getTime() }, // before breakfast: counts there
    { taskId: 'w', est: 40, actual: 40, date: '2026-12-02', at: at(14).getTime() }, // lunch
    { taskId: 'w', est: 40, actual: 40, date: '2026-12-01', at: at(14, 0, new Date(2026, 11, 1)).getTime() }, // yesterday
  ];
  const room = now => roomLeftToday(DEFAULT_BLOCKS, now, hs, log, 'normal');
  assert.equal(room(at(12)), 120 - 70 + 180 - 40 + 60);
  assert.equal(room(at(15)), 180 - 40 + 60);
  const old = [{ taskId: 'w', est: 30, date: '2026-12-02' }]; // no time stamp: counted in the open block
  assert.equal(roomLeftToday(DEFAULT_BLOCKS, at(14), hs, old, 'normal'), 150 + 60);
});

test('openBlock names the block you are in and what is left of it', () => {
  const ob = openBlock(DEFAULT_BLOCKS, at(14), hs, [{ taskId: 'w', est: 40, date: '2026-12-02', at: at(14).getTime() }], 'normal');
  assert.deepEqual([ob.name, ob.left], ['After lunch', 140]);
  assert.equal(openBlock(DEFAULT_BLOCKS, at(7), hs, [], 'normal').name, 'After breakfast');
  assert.equal(openBlock([], at(7), hs, [], 'normal'), null);
});

test('addTime lengthens the last weekday block', () => {
  const b = addTime(DEFAULT_BLOCKS, 30);
  assert.equal(b.find(x => x.name === 'After dinner').min, 90);
  assert.equal(DEFAULT_BLOCKS[2].min, 60);
  const weekendOnly = cleanBlocks([{ id: 'a', name: 'Sat', start: '10:00', min: 60, weekday: 'off', weekend: 'on' }]);
  assert.equal(addTime(weekendOnly, 15)[0].min, 75);
});

test('time spent away (paused) is gone from the block it fell in', () => {
  const away = [{ from: at(14).getTime(), to: at(15).getTime() }];
  assert.equal(roomLeftToday(DEFAULT_BLOCKS, at(15, 30), hs, [], 'normal', away), 180 - 60 + 60);
  assert.equal(roomLeftToday(DEFAULT_BLOCKS, at(14, 10), hs, [], 'normal', away), 180 - 60 + 60, 'while away, the whole pause counts');
  assert.equal(openBlock(DEFAULT_BLOCKS, at(15, 30), hs, [], 'normal', away).left, 120);
  assert.equal(roomLeftToday(DEFAULT_BLOCKS, at(15, 30), hs, [], 'normal'), 240, 'no pauses, no change');
});
