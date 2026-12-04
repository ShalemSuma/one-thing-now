import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startPause, endPause, extendPause, activePause, cleanPauses, deferred, awayMinutes, PAUSE_DEFAULT } from '../www/js/pause.js';

const at = (h, m = 0) => new Date(2026, 11, 4, h, m);
const base = () => ({ tasks: [], pauses: [] });

test('a pause lasts an hour by default, can be longer, and ends early when you are back', () => {
  assert.equal(PAUSE_DEFAULT, 60);
  const d = startPause(base(), undefined, at(10));
  assert.deepEqual(activePause(d, at(10, 30)), { from: at(10).getTime(), to: at(11).getTime() });
  assert.equal(activePause(d, at(11)), null, 'over at its end');
  const long = startPause(base(), 150, at(10));
  assert.equal(activePause(long, at(12, 20)).to, at(12, 30).getTime());
  const back = endPause(d, at(10, 20));
  assert.equal(activePause(back, at(10, 21)), null);
  assert.deepEqual(back.pauses, [{ from: at(10).getTime(), to: at(10, 20).getTime() }], 'the time away is kept');
  assert.deepEqual(endPause(startPause(base(), 60, at(10)), at(10)).pauses, [], 'a pause ended at once leaves nothing');
  assert.equal(activePause(extendPause(d, 30, at(10, 40)), at(11, 10)).to, at(11, 30).getTime());
  assert.equal(base().pauses.length, 0, 'never changes its input');
});

test('starting again while paused just sets a new end', () => {
  const d = startPause(startPause(base(), 60, at(10)), 30, at(10, 10));
  assert.deepEqual(d.pauses, [{ from: at(10).getTime(), to: at(10, 40).getTime() }]);
});

test('cleanPauses keeps sane spans from the last three days, in order', () => {
  const now = at(12);
  const p = cleanPauses([{ from: at(11).getTime(), to: at(11, 30).getTime() }, { from: 5, to: 4 }, 'x', { from: at(9).getTime(), to: at(10).getTime() },
    { from: now.getTime() - 5 * 864e5, to: now.getTime() - 5 * 864e5 + 6e4 }, { from: at(1).getTime(), to: at(1).getTime() + 30 * 3600e3 }], now);
  assert.deepEqual(p.map(x => new Date(x.from).getHours()), [9, 11]);
});

test('a reminder that falls while away waits for the end of the pause', () => {
  const d = startPause(base(), 60, at(10));
  assert.equal(deferred(d.pauses, at(10, 30)).getTime(), at(11).getTime());
  assert.equal(deferred(d.pauses, at(9, 59)).getTime(), at(9, 59).getTime());
  assert.equal(deferred(d.pauses, at(11)).getTime(), at(11).getTime());
});

test('awayMinutes: how much of a window was spent away', () => {
  const p = [{ from: at(10).getTime(), to: at(11).getTime() }, { from: at(14).getTime(), to: at(14, 30).getTime() }];
  assert.equal(awayMinutes(p, at(9).getTime(), at(13, 30).getTime()), 60);
  assert.equal(awayMinutes(p, at(10, 30).getTime(), at(20).getTime()), 60);
  assert.equal(awayMinutes([], at(9).getTime(), at(20).getTime()), 0);
});
