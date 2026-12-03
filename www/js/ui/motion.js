// Motion helpers: completion and collapse animations, row swipes, undo snackbar, sheet/drawer dismissal.
// Only transform/opacity are animated (plus one height collapse), so the WebView stays smooth.
import { icon } from './icons.js';
import { esc } from './util.js';
import { plugin } from '../native.js';

/** Short vibration on the phone (light: tick/swipe, medium: step or plan done). Silent elsewhere. */
export function haptic(kind = 'light') {
  const H = plugin('Haptics');
  if (!H) return; // vibration is not motion, so reduced-motion does not turn it off
  H.impact({ style: kind === 'medium' ? 'MEDIUM' : 'LIGHT' }).catch(() => { /* older APK without the plugin */ });
}

const g = typeof window === 'undefined' ? null : window;
export const reduced = () => !!(g && g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches);
export const wait = ms => new Promise(r => setTimeout(r, reduced() ? 0 : ms));

export const T = { tick: 380, collapse: 240, close: 200, snack: 4500 };
const SWIPE_COMMIT = 0.38, SWIPE_START = 12, SHEET_DISMISS = 90, DRAWER_DISMISS = 70, CLICK_GUARD = 400;

/* ---------- clicks right after a drag should not open things ---------- */
let guardUntil = 0;
const guardClicks = () => { guardUntil = Date.now() + CLICK_GUARD; };
if (g) g.addEventListener('click', e => { if (Date.now() < guardUntil) { e.stopPropagation(); e.preventDefault(); } }, true);

/* ---------- row completion ---------- */
export async function collapse(li) {
  if (!li) return;
  li.style.height = `${li.offsetHeight}px`;
  void li.offsetHeight; // commit the start height before transitioning
  li.classList.add('leaving');
  li.style.height = '0px';
  await wait(T.collapse);
}

/** Checkbox fills, title strikes through, short pause, then the row folds away. */
export async function completeRow(li) {
  if (!li || li.classList.contains('completing')) return false;
  li.classList.add('completing');
  haptic('light');
  await wait(T.tick);
  await collapse(li);
  return true;
}

/* ---------- undo snackbar (lives outside #app so re-renders don't kill it) ---------- */
let snackTimer = null, snackUndo = null;
export function snack(text, undo = null) {
  const el = document.getElementById('snack');
  if (!el) return;
  clearTimeout(snackTimer);
  snackUndo = undo;
  el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button data-snack="undo">Undo</button>' : ''}`;
  el.classList.remove('out'); el.classList.add('on');
  snackTimer = setTimeout(hideSnack, T.snack);
}
export function hideSnack() {
  const el = document.getElementById('snack');
  if (!el || !el.classList.contains('on')) return;
  el.classList.add('out');
  setTimeout(() => { el.classList.remove('on', 'out'); }, reduced() ? 0 : 160);
  snackUndo = null;
}
if (g) g.addEventListener('click', e => {
  if (!e.target.closest('[data-snack="undo"]')) return;
  const fn = snackUndo; hideSnack(); if (fn) fn();
});

/* ---------- swipe on task rows: right = complete, left = tomorrow ---------- */
export function enableRowSwipe(onCommit) {
  let s = null;
  document.addEventListener('pointerdown', e => {
    const fg = e.target.closest('.trow > .fg');
    if (!fg || e.button > 0 || e.target.closest('.cb')) return;
    s = { fg, li: fg.parentElement, x: e.clientX, y: e.clientY, dx: 0, active: false, pid: e.pointerId };
  });
  document.addEventListener('pointermove', e => {
    if (!s || e.pointerId !== s.pid) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.active) {
      if (Math.abs(dy) > SWIPE_START && Math.abs(dy) > Math.abs(dx)) { s = null; return; }
      if (Math.abs(dx) < SWIPE_START) return;
      s.active = true; s.li.classList.add('swiping');
      try { s.fg.setPointerCapture(e.pointerId); } catch (err) { /* capture is optional */ }
    }
    const w = s.li.offsetWidth;
    s.dx = dx;
    s.fg.style.transform = `translateX(${dx}px)`;
    s.li.dataset.dir = dx > 0 ? 'r' : 'l';
    const armed = Math.abs(dx) > w * SWIPE_COMMIT;
    if (armed !== s.li.classList.contains('armed')) { s.li.classList.toggle('armed', armed); if (armed) haptic('light'); }
  });
  const end = e => {
    if (!s || (e && e.pointerId !== s.pid)) return;
    const cur = s; s = null;
    if (!cur.active) return;
    guardClicks();
    const w = cur.li.offsetWidth;
    const dir = cur.dx > w * SWIPE_COMMIT ? 'right' : cur.dx < -w * SWIPE_COMMIT ? 'left' : null;
    cur.li.classList.remove('swiping');
    if (!dir) { cur.fg.style.transform = ''; cur.li.classList.remove('armed'); return; }
    cur.fg.style.transform = `translateX(${dir === 'right' ? w : -w}px)`;
    onCommit(cur.li.dataset.id, dir, cur.li);
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
}

/* ---------- bottom sheet and drawer: animate out, drag to dismiss ---------- */
async function animateOut(selectors) {
  const els = selectors.map(sel => document.querySelector(sel)).filter(Boolean);
  if (!els.length) return;
  els.forEach(el => el.classList.add('closing'));
  await wait(T.close);
}
export const closeSheet = () => animateOut(['.sheet', '.sheet-scrim']);
export const closeDrawer = () => animateOut(['.drawer', '.drawer-scrim']);

/** Drag the sheet's handle down, or the drawer left, to dismiss it. */
export function enableOverlayDrag({ onSheetClose, onDrawerClose }) {
  let d = null;
  document.addEventListener('pointerdown', e => {
    const grab = e.target.closest('.grab');
    const drawer = !grab && e.target.closest('.drawer');
    if (grab) d = { el: grab.closest('.sheet'), axis: 'y', start: e.clientY, delta: 0, pid: e.pointerId };
    else if (drawer) d = { el: drawer, axis: 'x', start: e.clientX, startY: e.clientY, delta: 0, pid: e.pointerId, active: false };
  });
  document.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.pid) return;
    if (d.axis === 'y') {
      d.delta = Math.max(0, e.clientY - d.start);
      d.el.style.transition = 'none'; d.el.style.transform = `translateY(${d.delta}px)`;
      return;
    }
    const dx = e.clientX - d.start;
    if (!d.active) { if (Math.abs(e.clientY - d.startY) > SWIPE_START) { d = null; return; } if (dx > -SWIPE_START) return; d.active = true; }
    d.delta = Math.min(0, dx);
    d.el.style.transition = 'none'; d.el.style.transform = `translateX(${d.delta}px)`;
  });
  const end = async e => {
    if (!d || e.pointerId !== d.pid) return;
    const cur = d; d = null;
    if (Math.abs(cur.delta) > 4) guardClicks();
    cur.el.style.transition = '';
    const dismiss = cur.axis === 'y' ? cur.delta > SHEET_DISMISS : cur.delta < -DRAWER_DISMISS;
    if (!dismiss) { cur.el.style.transform = ''; return; }
    cur.el.style.transform = cur.axis === 'y' ? 'translateY(110%)' : 'translateX(-110%)';
    await wait(T.close);
    (cur.axis === 'y' ? onSheetClose : onDrawerClose)();
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
}

/** Wrap a screen change in a View Transition where the WebView supports it. */
export function transition(update) {
  if (reduced() || !g || !document.startViewTransition) return update();
  document.startViewTransition(update);
}

export const swipeBg = () => `<div class="sbg" aria-hidden="true"><span class="sr">${icon('check', 20)}Done</span><span class="sl">Tomorrow${icon('sunrise', 20)}</span></div>`;

/* ---------- swipe the Now card: right = earlier, left = what comes next ---------- */
const CARD_COMMIT_PX = 56, CARD_DAMP = 0.6;
export function enableCardSwipe(onSwipe) {
  let s = null;
  document.addEventListener('pointerdown', e => {
    const card = e.target.closest('.fcard');
    if (!card || e.button > 0 || e.target.closest('button, a, input, textarea, .nowlist')) return;
    s = { card, x: e.clientX, y: e.clientY, dx: 0, active: false, pid: e.pointerId };
  });
  document.addEventListener('pointermove', e => {
    if (!s || e.pointerId !== s.pid) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.active) {
      if (Math.abs(dy) > SWIPE_START && Math.abs(dy) > Math.abs(dx)) { s = null; return; }
      if (Math.abs(dx) < SWIPE_START) return;
      s.active = true; s.card.classList.add('dragging');
      try { s.card.setPointerCapture(e.pointerId); } catch (err) { /* capture is optional */ }
    }
    s.dx = dx;
    s.card.style.transform = `translateX(${dx * CARD_DAMP}px)`;
    s.card.style.opacity = String(Math.max(0.4, 1 - Math.abs(dx) / 400));
  });
  const end = e => {
    if (!s || (e && e.pointerId !== s.pid)) return;
    const cur = s; s = null;
    if (!cur.active) return;
    guardClicks();
    cur.card.classList.remove('dragging');
    cur.card.style.transform = ''; cur.card.style.opacity = '';
    if (Math.abs(cur.dx) < CARD_COMMIT_PX) return;
    haptic('light');
    onSwipe(cur.dx > 0 ? -1 : 1);
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
}
