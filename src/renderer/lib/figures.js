import { isNum } from './format.js';

/** Names, units and directions of the company figures; the list comes from src/core/quality.js via `meta`. */
let META = {};
export const setFigures = (m) => { META = m || {}; };
export const figure = (id) => META[id] || { label: id, short: id, unit: 'n', dir: 0 };

const SYM = { EUR: '€', USD: '$', GBP: '£', JPY: '¥' };
export const sym = (c) => SYM[c] || c || '';
const f = (v, d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v).replace('-', '−');

/** 163,7 Mrd. $ */
export function amount(v, cur = '') {
  if (!isNum(v)) return '–';
  const a = Math.abs(v);
  const [x, u, d] = a >= 1e12 ? [v / 1e12, ' Bio.', 2] : a >= 1e10 ? [v / 1e9, ' Mrd.', 1] : a >= 1e9 ? [v / 1e9, ' Mrd.', 2] : a >= 1e6 ? [v / 1e6, ' Mio.', 0] : [v, '', 0];
  return `${f(x, d)}${u}${cur ? ' ' + sym(cur) : ''}`;
}
/** Short for axes: 164 Mrd. */
export function axisAmount(v) {
  if (!isNum(v)) return '';
  const a = Math.abs(v);
  const [x, u] = a >= 1e12 ? [v / 1e12, ' Bio.'] : a >= 1e9 ? [v / 1e9, ' Mrd.'] : a >= 1e6 ? [v / 1e6, ' Mio.'] : [v, ''];
  return `${f(x, Math.abs(x) >= 10 || x === Math.round(x) ? 0 : 1)}${u}`;
}
export const percent = (v, d = 1, sign = false) => (isNum(v) ? `${sign && v > 0 ? '+' : ''}${f(v, d)} %` : '–');
export const plain = (v, d = 1) => (isNum(v) ? f(v, d) : '–');
export const cash = (v, cur, d = 2) => (isNum(v) ? `${f(v, d)}${cur ? ' ' + sym(cur) : ''}` : '–');

/** One figure as text, like the engine writes it. */
export function show(id, v, { currency = '', quote = '' } = {}) {
  const m = figure(id);
  if (!isNum(v)) return '–';
  if (m.unit === '%') return percent(v, 1, m.sign);
  if (m.unit === 'big') return amount(v, currency);
  if (m.unit === 'cur') return cash(v, quote);
  if (m.unit === 'eps') return cash(v, currency);
  if (m.unit === 'rank') return `${Math.round(v)} von 100`;
  return f(v, Math.abs(v) >= 100 ? 0 : 1);
}

/** A threshold in words: "mindestens 8 %", "mindestens 15 % unter dem Hoch". */
export function limit(x) {
  const m = figure(x.figure), n = (v) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(v).replace('-', '−'), unit = m.unit === '%' ? ' %' : m.unit === 'rank' ? ' von 100' : '';
  if (x.figure === 'fromHigh' && x.value < 0) return x.op === '<=' ? `mindestens ${n(-x.value)} % unter dem Hoch` : `höchstens ${n(-x.value)} % unter dem Hoch`;
  return `${x.op === '>=' ? 'mindestens' : 'höchstens'} ${n(x.value)}${unit}`;
}
