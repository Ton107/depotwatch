/** Number and date formatting (German conventions). */
const SYM = { EUR: '€', USD: '$', GBP: '£', CHF: 'CHF', JPY: '¥' };
const nf = (min, max) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: min, maximumFractionDigits: max });
const NF = { 0: nf(0, 0), 2: nf(2, 2), p: nf(2, 2), q: nf(0, 6), x: nf(0, 4) };

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const cls = (v) => (!isNum(v) || Math.abs(v) < 1e-9 ? '' : v > 0 ? 'up' : 'down');
/** Sign of a number shown with d decimals: what rounds to zero has none ("±0", never "−0"). */
const sgn = (v, d = 2) => (Math.abs(v) < 0.5 * 10 ** -d ? '±' : v > 0 ? '+' : '−');

export function money(v, cur = 'EUR', { sign = false, decimals } = {}) {
  if (!isNum(v)) return '–';
  const d = decimals ?? (Math.abs(v) >= 10000 ? 0 : 2);
  const s = (d === 0 ? NF[0] : NF[2]).format(Math.abs(v));
  return `${sign ? sgn(v, d === 0 ? 0 : 2) : v < 0 ? '−' : ''}${s} ${SYM[cur] || cur}`;
}

export function pct(v, { sign = true, decimals = 2 } = {}) {
  if (!isNum(v)) return '–';
  return `${sign ? sgn(v, decimals) : v < 0 ? '−' : ''}${nf(decimals, decimals).format(Math.abs(v))} %`;
}

export function num(v, max = 4) {
  if (!isNum(v)) return '–';
  return nf(0, max).format(v);
}

export function price(v, cur) {
  if (!isNum(v)) return '–';
  const d = Math.abs(v) >= 1000 ? 2 : Math.abs(v) >= 1 ? 2 : 4;
  return `${nf(d, d).format(v)} ${SYM[cur] || cur || ''}`.trim();
}

export function date(iso, opts = { day: '2-digit', month: '2-digit', year: 'numeric' }) {
  if (!iso) return '–';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  return Number.isNaN(d.getTime()) ? '–' : d.toLocaleDateString('de-DE', opts);
}

export function dayName(day) {
  return date(day, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function time(ms) {
  return new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

export function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function daysUntil(day) {
  const [y, m, d] = day.split('-').map(Number);
  const a = new Date(y, m - 1, d);
  const n = new Date();
  return Math.round((a - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
}

export function relDay(day) {
  const n = daysUntil(day);
  if (n === 0) return 'heute';
  if (n === 1) return 'morgen';
  if (n === -1) return 'gestern';
  return n > 0 ? `in ${n} Tagen` : `vor ${-n} Tagen`;
}

export function ago(ms) {
  if (!ms) return 'nie';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
  return date(new Date(ms).toISOString());
}

export function holding(days) {
  if (!isNum(days)) return '–';
  if (days < 60) return `${days} Tage`;
  if (days < 730) return `${Math.round(days / 30.4)} Monate`;
  return `${(days / 365).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Jahre`;
}

export const CLASS_NAMES = { STOCK: 'Aktie', FUND: 'ETF/Fonds', CRYPTO: 'Krypto', DERIVATIVE: 'Derivat', BOND: 'Anleihe', OTHER: 'Sonstiges' };
export const TYPE_NAMES = { BUY: 'Kauf', SELL: 'Verkauf', DIVIDEND: 'Dividende', INTEREST: 'Zinsen', DEPOSIT: 'Einzahlung', WITHDRAWAL: 'Auszahlung', FEE: 'Gebühr', TAX: 'Steuer', TAX_REFUND: 'Steuererstattung', TRANSFER_IN: 'Einlieferung', TRANSFER_OUT: 'Auslieferung' };
export const STATUS_NAMES = { betroffen: 'Neu bewerten', beobachten: 'Beobachten', rauschen: 'Nur Rauschen', ruhig: 'Ruhig', offen: 'Nicht geprüft' };
export const TYP_NAMES = { zahlen: 'Quartalszahlen', prognose: 'Prognose', regulierung: 'Regulierung', recht: 'Recht', management: 'Management', uebernahme: 'Übernahme/Fusion', kapital: 'Kapitalmaßnahme', auftrag: 'Auftrag/Kunde', produkt: 'Produkt/Zulassung', analyst: 'Analystenmeinung', kurs: 'Kursbewegung', markt: 'Markt/Sektor', sonstiges: 'Sonstiges' };
export const RULE_TEXT = {
  'severe-confirmed': (t) => `Bestätigte, gravierende Meldung direkt zum Unternehmen (${TYP_NAMES[t] || t}). Prüfe, ob deine langfristige These noch greift.`,
  'severe-open': (t) => `Mögliche gravierende Entwicklung, aber noch offen (${TYP_NAMES[t] || t}).`,
  'severe-sector': (t) => `Gravierende bestätigte Meldung zu Branche oder Wettbewerbern (${TYP_NAMES[t] || t}).`,
  noise: () => 'Nur Kursbewegungen, Marktlage oder Analystenmeinungen. Die langfristige These ist nicht berührt.',
  routine: (t) => `Nur Routine-Meldungen (z. B. ${TYP_NAMES[t] || t}), nichts Gravierendes für die langfristige These.`,
  'routine-none': () => 'Keine gravierenden Meldungen und keine reinen Kursmeldungen.',
  'no-news': () => 'Keine Schlagzeilen in den letzten 7 Tagen.',
};

/** Headline without the " - Source" suffix Google News adds. */
export function headline(title, source) {
  const t = String(title || '');
  if (source && t.endsWith(' - ' + source)) return t.slice(0, -(source.length + 3));
  const m = t.match(/^(.*\S)\s+[-–|]\s+(\S.{0,58})$/);
  return m && m[1].length >= 12 && !/\s[-–|]\s/.test(m[2]) ? m[1] : t;
}

/** Large amounts like revenue: 39,2 Mrd. $ */
export function big(v, cur) {
  if (!isNum(v)) return '–';
  const a = Math.abs(v);
  const s = a >= 1e9 ? `${nf(0, 1).format(v / 1e9)} Mrd.` : a >= 1e6 ? `${nf(0, 0).format(v / 1e6)} Mio.` : nf(0, 0).format(v);
  return `${s} ${SYM[cur] || cur || ''}`.trim();
}

export function addMonths(day, n) {
  const d = new Date((day || todayKey()) + 'T12:00:00');
  d.setMonth(d.getMonth() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
