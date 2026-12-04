import { icon } from './icons.js';
import { toneOf, folderColour } from '../folders.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const unit = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const $ = id => document.getElementById(id);
export const val = id => ($(id) ? $(id).value : '');
export const options = (map, sel) => Object.entries(map).map(([k, v]) => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
export const status = msg => `<p class="status${msg && msg.err ? ' err' : ''}" id="status" role="status">${esc(msg ? msg.text : '')}</p>`;

/** Sticky header: left button (menu/back), title, right-hand icon buttons. */
export function topbar(title, { left = null, right = '' } = {}) {
  const l = left ? `<button class="ib" data-act="${left.act}"${left.v ? ` data-v="${left.v}"` : ''} aria-label="${esc(left.label)}">${icon(left.icon)}</button>` : '';
  return `<header class="top">${l}<h1>${esc(title)}</h1>${right}</header>`;
}
export const MENU = { act: 'drawer:open', icon: 'menu', label: 'Lists' };
export const BACK = v => ({ act: 'go', v, icon: 'back', label: 'Back' });

/** Colour classes for a task: its top folder's colour (fc0 for the Inbox), plus a shade (t1..t3) in a subfolder. */
export function folderClass(t, lists = []) {
  const n = toneOf(lists, t.list || '');
  return `fc${folderColour(lists, t.list || '')}${n ? ` t${n}` : ''}`;
}
