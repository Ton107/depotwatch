import { h, clear } from './dom.js';

export function toast(msg, kind = '') {
  const t = h('div', { class: 'toast ' + kind, role: 'status' }, msg);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), kind === 'bad' ? 7000 : 3500);
}

/** Runs an API call, shows errors as a toast and returns undefined on failure. */
export async function attempt(fn, okMsg) {
  try {
    const r = await fn();
    if (okMsg) toast(okMsg);
    return r;
  } catch (e) {
    toast(String(e?.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, ''), 'bad');
    return undefined;
  }
}

/** Modal with custom content; resolves with the value passed to close(). */
export function modal(build, { wide = false } = {}) {
  const dlg = document.getElementById('dialog');
  clear(dlg);
  dlg.classList.toggle('wide', wide);
  return new Promise((resolve) => {
    const close = (v) => { dlg.close(); resolve(v); };
    dlg.append(h('div', { class: 'dlg' }, build(close)));
    dlg.onclose = () => resolve(undefined);
    dlg.showModal();
  });
}

export function confirmBox(title, text, okLabel = 'OK', danger = false) {
  return modal((close) => [
    h('h2', null, title),
    h('p', null, text),
    h('footer', null,
      h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Abbrechen'),
      h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), type: 'button', onclick: () => close(true) }, okLabel)),
  ]);
}

export function logo(item, size = '') {
  if (item?.logo && /^data:image\//.test(item.logo)) return h('img', { class: 'logo ' + size, src: item.logo, alt: '' });
  const ini = String(item?.name || item?.key || '?').replace(/[^A-Za-zÄÖÜäöü0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  return h('span', { class: 'logo ' + size, 'aria-hidden': 'true' }, ini);
}

export function kpi(label, value, sub, valueClass = '', extra = '') {
  return h('div', { class: 'kpi ' + extra }, h('span', null, label), h('b', { class: valueClass }, value), sub ? h('small', null, sub) : null);
}

export function card(title, actions, ...body) {
  return h('section', { class: 'card' }, title || actions ? h('header', null, title ? h('h2', null, title) : null, h('div', { class: 'grow' }), actions) : null, ...body);
}

export function seg(options, current, onPick, label) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': label || '' },
    options.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(v === current), onclick: () => onPick(v) }, l)));
}

export function emptyState(title, text, ...actions) {
  return h('div', { class: 'card empty-state' }, h('h2', null, title), h('p', null, text), actions.length ? h('div', { class: 'actions' }, actions) : null);
}

export function spinner() { return h('span', { class: 'spin', 'aria-hidden': 'true' }); }

/** Reads a dropped or picked file as text (UTF-8, with a Windows-1252 fallback). */
export async function readFile(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('\ufffd')) text = new TextDecoder('windows-1252').decode(buf);
  return text;
}

export const RISK_NAMES = { 1: 'Basis', 2: 'Kern', 3: 'Wachstum', 4: 'Offensiv', 5: 'Spekulativ' };

/** Small badge for a risk class 1–5. */
export function riskBadge(risk, { short = false, onclick } = {}) {
  const c = typeof risk === 'number' ? risk : risk?.cls;
  if (!c) return null;
  const title = typeof risk === 'object' ? `${risk.manual ? 'Von dir festgelegt. ' : ''}${risk.reason || ''}` : '';
  return h(onclick ? 'button' : 'span', { class: `rc c${c}`, title, type: onclick ? 'button' : null, onclick }, short ? String(c) : `${c} ${RISK_NAMES[c]}`, typeof risk === 'object' && risk.manual ? ' ✎' : '');
}

export const STATUS_ICON = { ok: '✓', info: 'i', warn: '!', stop: '✕' };

/** Progress bar 0–100. */
export function progress(pctValue, kind = '') {
  return h('div', { class: 'bar progress ' + kind }, h('i', { style: { width: Math.max(0, Math.min(100, pctValue)).toFixed(1) + '%' } }));
}

/** Copies text to the clipboard; resolves true on success. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
