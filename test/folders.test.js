import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPath, leaf, parentOf, inFolder, withAncestors, folderTree, addFolder, renameFolder, deleteFolder, findFolder, pathLabel, toneOf, folderColour, liftKindFolders, splitFolders, MAX_DEPTH } from '../www/js/folders.js';
import { blank, normalize } from '../www/js/store.js';
import { newTask, filterTasks } from '../www/js/tasks.js';

const data = () => ({ ...blank(), lists: ['Inbox', 'Work', 'Personal', 'Work/Verite', 'Work/Verite/Pensions', 'Work/Acme'], tasks: [
  newTask({ id: 'a', title: 'Model', list: 'Work/Verite/Pensions' }),
  newTask({ id: 'b', title: 'Brief', list: 'Work/Verite' }),
  newTask({ id: 'c', title: 'Invoice', list: 'Work/Acme' }),
  newTask({ id: 'd', title: 'Gym', list: 'Personal' }),
] });

test('paths are tidied: trimmed parts, no empty parts, limited depth and length', () => {
  assert.equal(cleanPath(' Work / Verite //Pensions '), 'Work/Verite/Pensions');
  assert.equal(cleanPath('a/b/c/d/e/f').split('/').length, MAX_DEPTH);
  assert.equal(cleanPath('x'.repeat(80)).length, 40);
  assert.equal(cleanPath('  / '), '');
  assert.equal(leaf('Work/Verite'), 'Verite');
  assert.equal(parentOf('Work/Verite'), 'Work');
  assert.equal(parentOf('Work'), '');
  assert.equal(pathLabel('Work/Verite/Pensions'), 'Work › Verite › Pensions');
});

test('inFolder includes subfolders but not lookalike names', () => {
  assert.ok(inFolder('Work/Verite/Pensions', 'Work'));
  assert.ok(inFolder('Work', 'Work'));
  assert.ok(!inFolder('Workshop', 'Work'));
  assert.ok(!inFolder('Work', 'Work/Verite'));
});

test('a folder view lists the tasks in it and in its subfolders', () => {
  const ids = f => filterTasks(data().tasks, { kind: 'list', value: f }).map(t => t.id).sort();
  assert.deepEqual(ids('Work'), ['a', 'b', 'c']);
  assert.deepEqual(ids('Work/Verite'), ['a', 'b']);
});

test('withAncestors adds missing parents; normalize keeps the tree whole', () => {
  assert.deepEqual(withAncestors(['Inbox', 'Home/Garden/Pots']), ['Inbox', 'Home', 'Home/Garden', 'Home/Garden/Pots']);
  const n = normalize({ lists: ['Work'], tasks: [{ id: 'x', title: 'X', list: ' Study / Stats ' }] });
  assert.equal(n.tasks[0].list, 'Study/Stats');
  assert.ok(n.lists.includes('Study') && n.lists.includes('Study/Stats'));
});

test('folderTree: parents before children, depth, counts include subfolders', () => {
  const tree = folderTree(data());
  assert.deepEqual(tree.map(f => [f.path, f.depth, f.hasKids]), [
    ['Work', 0, true], ['Work/Verite', 1, true], ['Work/Verite/Pensions', 2, false], ['Work/Acme', 1, false], ['Personal', 0, false],
  ]);
  assert.equal(tree.find(f => f.path === 'Work').count, 3);
});

test('addFolder makes a folder inside another; refuses duplicates, the Inbox and too deep', () => {
  const r = addFolder(data(), 'Work', 'Client X');
  assert.equal(r.path, 'Work/Client X');
  assert.ok(r.data.lists.includes('Work/Client X'));
  assert.match(addFolder(data(), 'Work', 'verite').error, /already/);
  assert.match(addFolder(data(), 'Inbox', 'x').error, /Inbox/);
  assert.match(addFolder(data(), '', ' ').error, /name/);
  assert.equal(addFolder(data(), '', 'Study').path, 'Study');
  const deep = { ...blank(), lists: ['a', 'a/b', 'a/b/c', 'a/b/c/d'] };
  assert.match(addFolder(deep, 'a/b/c/d', 'e').error, /deep/);
});

test('renameFolder renames the folder, its subfolders and their tasks', () => {
  const r = renameFolder(data(), 'Work/Verite', 'Verité Research');
  assert.equal(r.path, 'Work/Verité Research');
  assert.ok(r.data.lists.includes('Work/Verité Research/Pensions'));
  assert.ok(!r.data.lists.some(l => l.startsWith('Work/Verite/') || l === 'Work/Verite'));
  assert.equal(r.data.tasks.find(t => t.id === 'a').list, 'Work/Verité Research/Pensions');
  assert.match(renameFolder(data(), 'Work/Verite', 'Acme').error, /already/);
  assert.match(renameFolder(data(), 'Inbox', 'X').error, /Inbox/);
});

test('deleteFolder moves its tasks up to the parent and removes subfolders', () => {
  const d = deleteFolder(data(), 'Work/Verite');
  assert.deepEqual(d.tasks.filter(t => t.list === 'Work').map(t => t.id).sort(), ['a', 'b']);
  assert.ok(!d.lists.some(l => l.startsWith('Work/Verite')));
  const top = deleteFolder(data(), 'Personal');
  assert.equal(top.tasks.find(t => t.id === 'd').list, 'Inbox');
  const d0 = data();
  assert.equal(deleteFolder(d0, 'Inbox'), d0, 'the Inbox cannot be deleted');
});

test('findFolder: typed ~verite finds Work/Verite; full paths and new names pass through', () => {
  const lists = data().lists;
  assert.equal(findFolder(lists, 'verite'), 'Work/Verite');
  assert.equal(findFolder(lists, 'work/verite/pensions'), 'Work/Verite/Pensions');
  assert.equal(findFolder(lists, 'Gifts'), 'Gifts');
  assert.equal(findFolder([...lists, 'Personal/Verite'], 'verite'), 'Work/Verite', 'two matches: the first one');
  assert.equal(findFolder(lists, ''), '');
});

test('toneOf: top folders keep the base colour; subfolders take one of three shades, folders inside follow theirs', () => {
  const lists = ['Inbox', 'Work', 'Personal', 'Work/Verite', 'Personal/Philosophy', 'Personal/Coursera', 'Personal/Job hunting', 'Personal/Philosophy/Kant', 'Personal/Extra'];
  const t = p => toneOf(lists, p);
  assert.deepEqual([t('Inbox'), t('Work'), t('Personal'), t('')], [0, 0, 0, 0]);
  assert.deepEqual([t('Work/Verite'), t('Personal/Philosophy'), t('Personal/Coursera'), t('Personal/Job hunting')], [1, 1, 2, 3]);
  assert.equal(t('Personal/Philosophy/Kant'), 1);
  assert.equal(t('Personal/Extra'), 1, 'a fourth subfolder starts the shades again');
  assert.equal(t('Personal/New'), 2, 'a folder not in the list yet goes after the others');
});

test('folderColour: each top folder its own colour, in the order made; subfolders share it; the Inbox has none', () => {
  const lists = ['Inbox', 'Verite', 'Personal', 'Coursera', 'Verite/Pensions', 'A', 'B', 'C', 'D'];
  const c = p => folderColour(lists, p);
  assert.deepEqual([c('Inbox'), c(''), c('Verite'), c('Personal'), c('Coursera'), c('Verite/Pensions')], [0, 0, 1, 2, 3, 1]);
  assert.equal(c('D'), 1, 'a seventh top folder starts the colours again');
  assert.equal(c('New/Thing'), 2, 'a folder not made yet goes after the others');
  assert.equal(folderColour(undefined, 'X'), 1);
});

test('liftKindFolders: Work and Personal folders become top folders; Work or Personal stays only with a task right in it', () => {
  const lists = ['Inbox', 'Work', 'Personal', 'Work/Verite', 'Personal/Coursera', 'Personal/Philosophy', 'Work/Verite/Pensions', 'Personal/Philosophy/Kant'];
  const tasks = [{ id: 'a', list: 'Work/Verite/Pensions' }, { id: 'b', list: 'Personal' }, { id: 'c', list: 'Personal/Coursera' }, { id: 'd', list: 'Inbox' }];
  const r = liftKindFolders(lists, tasks);
  assert.deepEqual(r.lists, ['Verite', 'Verite/Pensions', 'Inbox', 'Personal', 'Coursera', 'Philosophy', 'Philosophy/Kant']);
  assert.deepEqual(r.tasks.map(t => t.list), ['Verite/Pensions', 'Personal', 'Coursera', 'Inbox']);
  assert.equal(folderColour(r.lists, 'Verite'), 1, "the old work folder keeps work's teal");
  assert.equal(tasks[0].list, 'Work/Verite/Pensions', 'the input is not changed');
  const same = liftKindFolders(['Work/X', 'Personal/X'], []);
  assert.deepEqual(same.lists, ['X'], 'two folders with one name become one');
});

test('normalize lifts the old folders once (version 1), never again', () => {
  const old = { version: 1, lists: ['Inbox', 'Work', 'Personal', 'Work/Verite'], tasks: [{ id: 'a', title: 'x', list: 'Work/Verite', kind: 'work' }] };
  const d = normalize(old);
  assert.deepEqual([d.lists, d.tasks[0].list, 'kind' in d.tasks[0], d.version], [['Inbox', 'Verite'], 'Verite', false, 2]);
  const kept = normalize({ ...d, lists: [...d.lists, 'Personal', 'Personal/Gym'], tasks: [{ id: 'b', title: 'y', list: 'Personal/Gym' }] });
  assert.deepEqual(kept.tasks[0].list, 'Personal/Gym', 'a new Personal folder made later stays as it is');
});

test('splitFolders: folders whose tasks are all done move to Finished; new empty folders stay out in the open', () => {
  const done = (id, list, at) => ({ ...newTask({ id, title: id, list }), done: true, doneAt: at });
  const d = { ...blank(), lists: ['Inbox', 'Verite', 'Verite/Old', 'Verite/Live', 'Coursera', 'Course 2', 'Fresh'], tasks: [
    newTask({ id: 'a', title: 'a', list: 'Verite/Live' }), done('b', 'Verite/Old', 5), done('c', 'Coursera', 9), done('e', 'Course 2', 7), done('f', 'Verite/Live', 1)] };
  const { active, finished } = splitFolders(d);
  assert.deepEqual(active.map(f => [f.path, f.depth, f.hasKids]), [['Verite', 0, true], ['Verite/Live', 1, false], ['Fresh', 0, false]]);
  assert.deepEqual(finished.map(f => [f.path, f.done]), [['Coursera', 1], ['Course 2', 1], ['Verite/Old', 1]], 'most recently finished first');
  const again = splitFolders({ ...d, tasks: [...d.tasks, newTask({ id: 'g', title: 'g', list: 'Coursera' })] });
  assert.ok(again.active.some(f => f.path === 'Coursera'), 'a new task brings it back');
});

test('byTopFolder groups open tasks under their top folder, Inbox first, soonest deadline first', async () => {
  const { byTopFolder } = await import('../www/js/folders.js');
  const d = { ...data(), tasks: [
    ...data().tasks,
    newTask({ id: 'e', title: 'Later', list: 'Work/Acme', due: '2026-12-20' }),
    newTask({ id: 'f', title: 'Soon', list: 'Work', due: '2026-12-08', time: '09:00' }),
    newTask({ id: 'g', title: 'Loose', list: 'Inbox' }),
  ] };
  const g = byTopFolder(d.tasks, d.lists);
  assert.deepEqual(g.map(x => x.path), ['Inbox', 'Work', 'Personal']);
  assert.deepEqual(g[1].tasks.map(t => t.id), ['f', 'e', 'a', 'b', 'c']);
  assert.deepEqual(byTopFolder([newTask({ id: 'z', title: 'Orphan', list: 'New/Sub' })], ['Inbox']).map(x => x.path), ['New']);
});
