import { icon } from './icons.js';
import { toneOf } from '../folders.js';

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

/** Colour classes for a task: work or personal, plus its folder's shade (t1..t3) when it sits in a subfolder. */
export function kindClass(t, lists = []) {
  const n = toneOf(lists, t.list || '');
  return `k-${t.kind === 'life' ? 'life' : 'work'}${n ? ` t${n}` : ''}`;
}
