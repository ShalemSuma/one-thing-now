export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const unit = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const $ = id => document.getElementById(id);
export const val = id => ($(id) ? $(id).value : '');
export const options = (map, sel) => Object.entries(map).map(([k, v]) => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
export const status = msg => `<p class="status${msg && msg.err ? ' err' : ''}" id="status" role="status">${esc(msg ? msg.text : '')}</p>`;
