import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BLOCKS, cleanBlocks, blocksOn, capacity, roomLeftToday, openBlock, addTime } from '../www/js/blocks.js';

const hs = new Set(['2026-12-07']);
const WED = new Date(2026, 11, 2), SAT = new Date(2026, 11, 5), HOLIDAY = new Date(2026, 11, 7);
const at = (h, m = 0, d = WED) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);

test('the default day: breakfast and lunch for work, dinner personal; weekends drop breakfast and lunch turns personal', () => {
  assert.deepEqual(DEFAULT_BLOCKS.map(b => [b.name, b.start, b.min, b.weekday, b.weekend]), [
    ['After breakfast', '09:00', 120, 'work', 'off'],
    ['After lunch', '13:30', 180, 'work', 'life'],
    ['After dinner', '20:00', 60, 'life', 'life'],
  ]);
  assert.deepEqual([capacity(DEFAULT_BLOCKS, WED, hs, 'work'), capacity(DEFAULT_BLOCKS, WED, hs, 'life')], [300, 60]);
  assert.deepEqual([capacity(DEFAULT_BLOCKS, SAT, hs, 'work'), capacity(DEFAULT_BLOCKS, SAT, hs, 'life')], [0, 240]);
  assert.equal(capacity(DEFAULT_BLOCKS, HOLIDAY, hs, 'work'), 0); // holidays are weekend days
  assert.deepEqual(blocksOn(DEFAULT_BLOCKS, SAT, hs).map(b => [b.name, b.kind]), [['After lunch', 'life'], ['After dinner', 'life']]);
});

test('cleanBlocks validates untrusted settings and falls back to the defaults', () => {
  assert.deepEqual(cleanBlocks(undefined), DEFAULT_BLOCKS);
  assert.deepEqual(cleanBlocks([]), DEFAULT_BLOCKS);
  const c = cleanBlocks([{ id: 'x', name: '', start: '25:00', min: 9999, weekday: 'bogus', weekend: 'work' }, { start: '07:15', min: '45', weekday: 'life' }]);
  assert.equal(c.length, 2);
  assert.deepEqual([c[0].start, c[0].min, c[0].weekday, c[0].weekend, c[0].name], ['07:15', 45, 'life', 'off', 'Block']);
  assert.deepEqual([c[1].start, c[1].min, c[1].weekday, c[1].weekend], ['09:00', 600, 'off', 'work']); // sorted by start, clamped
  assert.ok(c[0].id && c[0].id !== c[1].id);
});

test('unused time is gone once the next block starts', () => {
  const room = (now, kind, log = [], mode = 'normal') => roomLeftToday(DEFAULT_BLOCKS, now, hs, kind, log, () => kind, mode);
  assert.equal(room(at(7), 'work'), 300);
  assert.equal(room(at(11), 'work'), 300);
  assert.equal(room(at(13, 30), 'work'), 180); // breakfast block closed
  assert.equal(room(at(20), 'work'), 0);
  assert.equal(room(at(20), 'life'), 60);
  assert.equal(room(at(21), 'work', [], 'low'), 0);
  assert.equal(room(at(7), 'work', [], 'low'), 150);
  assert.equal(room(at(7), 'life', [], 'pause'), 0);
});

test('work done counts against the block that was open when it was done', () => {
  const log = [
    { taskId: 'w', est: 30, actual: 50, date: '2026-12-02', at: at(10).getTime() }, // breakfast
    { taskId: 'w', est: 20, actual: null, date: '2026-12-02', at: at(8).getTime() }, // before breakfast: counts there
    { taskId: 'w', est: 40, actual: 40, date: '2026-12-02', at: at(14).getTime() }, // lunch
    { taskId: 'w', est: 40, actual: 40, date: '2026-12-01', at: at(14, 0, new Date(2026, 11, 1)).getTime() }, // yesterday
  ];
  const room = now => roomLeftToday(DEFAULT_BLOCKS, now, hs, 'work', log, () => 'work', 'normal');
  assert.equal(room(at(12)), 120 - 70 + 180 - 40);
  assert.equal(room(at(15)), 180 - 40);
  const old = [{ taskId: 'w', est: 30, date: '2026-12-02' }]; // no time stamp: counted in the open block
  assert.equal(roomLeftToday(DEFAULT_BLOCKS, at(14), hs, 'work', old, () => 'work', 'normal'), 150);
});

test('openBlock names the block you are in and what is left of it', () => {
  const ob = openBlock(DEFAULT_BLOCKS, at(14), hs, [{ taskId: 'w', est: 40, date: '2026-12-02', at: at(14).getTime() }], () => 'work', 'normal');
  assert.deepEqual([ob.name, ob.kind, ob.left], ['After lunch', 'work', 140]);
  assert.equal(openBlock(DEFAULT_BLOCKS, at(7), hs, [], () => 'work', 'normal').name, 'After breakfast');
  assert.equal(openBlock([], at(7), hs, [], () => 'work', 'normal'), null);
});

test('addTime lengthens the last weekday block of that kind', () => {
  const b = addTime(DEFAULT_BLOCKS, 'work', 30);
  assert.equal(b.find(x => x.name === 'After lunch').min, 210);
  assert.equal(DEFAULT_BLOCKS[1].min, 180);
  assert.equal(addTime(DEFAULT_BLOCKS, 'life', 15).find(x => x.name === 'After dinner').min, 75);
});
