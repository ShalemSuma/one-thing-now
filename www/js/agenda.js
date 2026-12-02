// Which tasks go into which block on a given day. The plan (schedule.js) decides how many minutes each task
// gets that day; this lays them into that day's blocks in plan order, filling each block up to its size.
import { iso, holidaySet, startOfDay } from './dates.js';
import { cleanBlocks, blocksOn, openBlock } from './blocks.js';
import { modeOf, roomToday } from './daymode.js';

const EPS = 0.5;

/** [{ ...block, items: [{ id, mins }] }] for `day`, only blocks with something in them. `now` closes today's past blocks. */
export function agenda(data, plan, day, now = new Date()) {
  const date = iso(day), hs = holidaySet(data.holidays || '');
  const blocks = cleanBlocks(data.settings && data.settings.blocks);
  const mode = modeOf(data, day), isToday = date === iso(startOfDay(now));
  const kindById = new Map(data.tasks.map(t => [t.id, t.kind === 'life' ? 'life' : 'work']));
  const queue = { work: [], life: [] };
  for (const id of plan.order) {
    const mins = plan.byId[id] && plan.byId[id].days && plan.byId[id].days[date];
    if (mins > EPS) queue[kindById.get(id)].push({ id, mins });
  }
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const open = isToday ? openBlock(blocks, now, hs, data.log, id => kindById.get(id), mode) : null;
  const out = [];
  for (const b of blocksOn(blocks, day, hs)) {
    if (isToday && nowMin >= b.to) continue;
    let room = open && open.id === b.id ? open.left : roomToday(b.min, mode);
    const items = [];
    const q = queue[b.kind];
    while (room > EPS && q.length) {
      const take = Math.min(room, q[0].mins);
      items.push({ id: q[0].id, mins: take });
      room -= take;
      q[0] = { ...q[0], mins: q[0].mins - take };
      if (q[0].mins <= EPS) q.shift();
    }
    if (items.length) out.push({ ...b, items });
  }
  return out;
}
