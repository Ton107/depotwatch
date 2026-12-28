import { h } from '../dom.js';
import { card, seg, spinner } from '../ui.js';
import { isNum, date } from '../format.js';
import { amount, axisAmount, percent, plain, cash, sym } from '../figures.js';
import { bars, lines, beats, parts } from '../finviz.js';

const PERIODS = [['years', 'Jahre'], ['quarters', 'Quartale'], ['ttm', '12 Monate rollend']];
const SPAN = { years: 11, quarters: 16, ttm: 20 };

/** Rows of the table; `f` formats one value. */
const TABLE = [
  ['Ergebnis', [['revenue', 'Umsatz', 'big'], ['revenueYoY', 'Veränderung zum Vorjahr', '±'], ['grossProfit', 'Bruttogewinn', 'big'], ['grossMargin', 'Bruttomarge', '%'], ['ebitda', 'EBITDA', 'big'], ['operatingIncome', 'Operatives Ergebnis', 'big'], ['operatingMargin', 'Operative Marge', '%'], ['netIncome', 'Nettogewinn', 'big'], ['netMargin', 'Nettomarge', '%'], ['rnd', 'Forschung und Entwicklung', 'big'], ['sbc', 'Aktienvergütung', 'big']]],
  ['Cashflow', [['ocf', 'Operativer Cashflow', 'big'], ['capex', 'Investitionen', 'big'], ['fcf', 'Freier Cashflow', 'big'], ['fcfMargin', 'Cashflow-Marge', '%'], ['cashConversion', 'Cashflow zu Gewinn', '%'], ['dividends', 'Dividenden', 'big'], ['buyback', 'Aktienrückkäufe', 'big']]],
  ['Bilanz', [['cash', 'Kasse und Anlagen', 'big'], ['debt', 'Finanzschulden', 'big'], ['netDebt', 'Nettoschulden', 'big'], ['netDebtEbitda', 'Nettoschulden zu EBITDA', 'x'], ['equity', 'Eigenkapital', 'big'], ['equityRatio', 'Eigenkapitalquote', '%'], ['goodwill', 'Firmenwert', 'big'], ['inventory', 'Vorräte', 'big'], ['receivables', 'Forderungen', 'big'], ['currentRatio', 'Kurzfristige Deckung', 'x'], ['interestCover', 'Zinsdeckung', 'x']]],
  ['Rendite', [['roic', 'Kapitalrendite (ROIC)', '%'], ['roe', 'Eigenkapitalrendite', '%']]],
  ['Je Aktie', [['eps', 'Gewinn, ausgewiesen', 'eps'], ['epsAdj', 'Gewinn, bereinigt', 'eps'], ['fcfPerShare', 'Freier Cashflow', 'eps'], ['bookPerShare', 'Buchwert', 'eps'], ['shares', 'Aktien', 'n']]],
];
const F = { big: (v) => amount(v), '%': (v) => percent(v), '±': (v) => percent(v, 1, true), x: (v) => plain(v, 1), eps: (v) => cash(v, '', 2), n: (v) => amount(v) };

export function numbersPart(v) {
  const d = v.data;
  if (v.period !== 'years' && !(d[v.period] || []).length) v.period = 'years';
  v.needExtras();
  const rows = [...(d[v.period] || [])].slice(0, SPAN[v.period]).reverse();
  const ctl = h('div', { class: 'co-bar' }, seg(PERIODS.filter(([k]) => (d[k] || []).length > 1), v.period, (p) => { v.period = p; v.paint(); }, 'Zeitraum'), h('div', { class: 'grow' }),
    seg([['charts', 'Diagramme'], ['table', 'Tabelle']], v.table ? 'table' : 'charts', (x) => { v.table = x === 'table'; v.paint(); }, 'Darstellung'));
  return [ctl, v.table ? tableCard(d, rows) : charts(v, rows), segmentsCard(v), estimatesCard(d)];
}

function charts(v, rows) {
  const d = v.data, cur = d.currency, big = (x) => amount(x, cur), P = (x, whole) => percent(x, whole || Math.abs(x) >= 100 ? 0 : 1);
  const est = (key) => (v.period !== 'years' ? [] : (d.estimates || []).filter((e) => e.kind === 'y' && isNum(e[key]) && e.end > (rows[rows.length - 1]?.end || '')).map((e) => ({ label: e.end.slice(0, 4), v: e[key], est: true, tip: [{ label: 'Erwartet', value: key === 'eps' ? cash(e.eps, cur) : big(e[key]) }, isNum(e[key + 'Low']) ? { label: 'Spanne', value: `${key === 'eps' ? cash(e.epsLow, cur) : big(e[key + 'Low'])} bis ${key === 'eps' ? cash(e.epsHigh, cur) : big(e[key + 'High'])}` } : null] })));
  const labels = rows.map((r) => r.label);
  const sharesHint = d.sources?.statements === 'SEC' ? 'verwässert, im Durchschnitt' : 'am Ende des Zeitraums'; // the SEC reports averages, the others the count on the day
  const last = (k) => { const r = [...rows].reverse().find((x) => isNum(x[k])); return r?.[k]; };
  const one = (title, sub, chart) => (chart.className === 'fv-empty' ? null : h('section', { class: 'card mini' }, h('header', null, h('h3', null, title), h('span', { class: 'mute small' }, sub || '')), chart));
  const tipOf = (r, k, extra = []) => [{ value: big(r[k]) }, ...extra];
  const bar = (k, extra) => bars({ items: [...rows.map((r) => ({ label: r.label, v: r[k], keep: true, tip: tipOf(r, k, extra ? extra(r) : []) })), ...est(k)], fmt: big, axis: axisAmount, label: k });
  const line = (sets, fmt = P, o = {}) => lines({ labels, series: sets.map(([k, name, color]) => ({ values: rows.map((r) => r[k]), name, color })), fmt, ...o });
  const yoy = (k) => { const x = last(k); return isNum(x) ? `${percent(x, 1, true)} zum Vorjahr` : ''; };
  const epsKey = rows.filter((r) => isNum(r.epsAdj)).length >= rows.filter((r) => isNum(r.eps)).length - 1 ? 'epsAdj' : 'eps';
  const epsItems = [...rows.map((r) => ({ label: r.label, v: r[epsKey], keep: true, tip: [{ label: 'bereinigt', value: cash(r.epsAdj, cur) }, { label: 'ausgewiesen', value: cash(r.eps, cur) }] })), ...est('eps')];
  const out = d.financial ? [
    one('Umsatz', yoy('revenueYoY'), bar('revenue')), one('Nettogewinn', yoy('netIncomeYoY'), bar('netIncome')),
    one('Gewinn je Aktie', epsKey === 'epsAdj' ? 'bereinigt' : 'ausgewiesen', bars({ items: epsItems, fmt: (x) => cash(x, cur), axis: (x) => plain(x, 1) })),
    one('Eigenkapitalrendite', '', line([['roe', '', 'var(--s1)']])), one('Eigenkapital', '', bar('equity')), one('Dividenden', '', bar('dividends')), one('Zahl der Aktien', sharesHint, line([['shares', '', 'var(--s1)']], (x) => amount(x))),
  ] : [
    one('Umsatz', yoy('revenueYoY'), bar('revenue', (r) => [isNum(r.revenueYoY) ? { label: 'zum Vorjahr', value: percent(r.revenueYoY, 1, true) } : null])),
    one('Margen', 'Anteil am Umsatz', line([['grossMargin', 'Brutto', 'var(--s1)'], ['operatingMargin', 'Operativ', 'var(--s2)'], ['netMargin', 'Netto', 'var(--s3)']])),
    one('Gewinn je Aktie', epsKey === 'epsAdj' ? 'bereinigt' : 'ausgewiesen', bars({ items: epsItems, fmt: (x) => cash(x, cur), axis: (x) => plain(x, 1) })),
    one('Freier Cashflow', 'nach Investitionen', bar('fcf', (r) => [{ label: 'operativ', value: big(r.ocf) }, { label: 'Investitionen', value: big(r.capex) }])),
    one('Rendite auf das Kapital', '', line([['roic', 'ROIC', 'var(--s1)'], ['roe', 'EK-Rendite', 'var(--s2)']])),
    one('Nettoschulden', 'unter null: Nettokasse', bar('netDebt', (r) => [{ label: 'Schulden', value: big(r.debt) }, { label: 'Kasse', value: big(r.cash) }])),
    one('Zahl der Aktien', sharesHint, line([['shares', '', 'var(--s1)']], (x) => amount(x))),
    !rows.some((r) => r.dividends > 0 || r.buyback > 0) ? null : one('An Aktionäre', 'Dividenden und Rückkäufe', bars({ items: rows.map((r) => ({ label: r.label, v: isNum(r.dividends) || isNum(r.buyback) ? (r.dividends || 0) + (r.buyback || 0) : undefined, keep: true, tip: [{ label: 'Dividenden', value: big(r.dividends) }, { label: 'Rückkäufe', value: big(r.buyback) }] })), fmt: big, axis: axisAmount })),
    one('Vorräte und Forderungen', 'Vergleich mit dem Umsatz', line([['invShare', 'Vorräte', 'var(--s1)'], ['recShare', 'Forderungen', 'var(--s2)']])),
  ];
  if (!d.financial) {
    // stock and unpaid bills as a share of revenue: a rising line is an early warning
    const k = v.period === 'quarters' ? 4 : 1;
    const withShare = rows.map((r) => ({ ...r, invShare: r.revenue > 0 && r.inventory > 0 ? (r.inventory / (r.revenue * k)) * 100 : undefined, recShare: r.revenue > 0 && r.receivables > 0 ? (r.receivables / (r.revenue * k)) * 100 : undefined }));
    out[8] = one('Vorräte und Forderungen', 'Anteil am Umsatz', lines({ labels, series: [{ values: withShare.map((r) => r.invShare), name: 'Vorräte', color: 'var(--s1)' }, { values: withShare.map((r) => r.recShare), name: 'Forderungen', color: 'var(--s2)' }], fmt: P }));
  }
  const hasEst = v.period === 'years' && est('revenue').length > 0;
  return [h('div', { class: 'minis' }, out), h('p', { class: 'mute small' }, `Beträge in ${sym(cur)}.${hasEst ? ' Blasse, gestrichelte Balken sind Schätzungen von Analysten.' : ''} Mit der Maus oder den Pfeiltasten siehst du jeden Wert.`)];
}

function tableCard(d, rows) {
  const list = [...rows].reverse();
  return h('section', { class: 'card flush' }, h('div', { class: 'tablewrap' }, h('table', { class: 'fin' },
    h('thead', null, h('tr', null, h('th', null, `in ${sym(d.currency)}`), list.map((r) => h('th', { class: 'r', title: `bis ${date(r.end)}` }, r.label)))),
    TABLE.map(([group, items]) => { const have = items.filter(([k]) => list.some((r) => isNum(r[k]))); return have.length ? h('tbody', null, h('tr', { class: 'grp' }, h('th', { colspan: list.length + 1 }, group)), have.map(([k, label, f]) => h('tr', { class: f === 'big' || f === 'eps' || f === 'n' ? '' : 'sub' }, h('td', null, label), list.map((r) => h('td', { class: 'r' }, isNum(r[k]) ? F[f](r[k]) : '–'))))) : null; }))));
}

function segmentsCard(v) {
  const x = v.extras?.segments;
  if (!v.data.us) return null;
  if (!v.extras) return v.extrasBusy ? h('p', { class: 'mute small' }, spinner(), ' Umsatz nach Sparten wird geladen …') : null;
  const D = x?.data;
  if (!D || !(D.product?.length || D.region?.length)) return null;
  const side = (list, title) => {
    const a = list?.[0], b = list?.[1];
    if (!a) return null;
    const total = a.parts.reduce((s, p) => s + Math.max(0, p.v), 0);
    return h('div', null, h('h3', null, title), h('p', { class: 'mute small' }, `Geschäftsjahr ${a.year}`), parts({ rows: a.parts.filter((p) => p.v > 0).slice(0, 8).map((p) => { const o = b?.parts.find((q) => q.name === p.name); return { name: p.name, pct: (p.v / total) * 100, delta: o?.v > 0 ? (p.v / o.v - 1) * 100 : undefined, title: amount(p.v, v.data.currency) }; }) }));
  };
  return card('Woher der Umsatz kommt', h('span', { class: 'mute small' }, 'Anteil und Veränderung zum Vorjahr, aus den Pflichtberichten in den USA'), h('div', { class: 'grid2' }, side(D.product, 'Nach Sparte'), side(D.region, 'Nach Region')));
}

function estimatesCard(d) {
  const E = (d.estimates || []).filter((e) => isNum(e.revenue) || isNum(e.eps));
  const hist = [...(d.epsHistory || [])].slice(0, 12).reverse();
  const okHist = hist.filter((x) => isNum(x.eps) && isNum(x.est)).length >= 3;
  if (!E.length && !okHist) return null;
  const cur = d.currency, name = (e) => (e.kind === 'q' ? `Quartal bis ${date(e.end, { month: 'short', year: 'numeric' })}` : `Geschäftsjahr ${e.end.slice(0, 4)}`);
  const rev = (e) => (isNum(e.eps90) && e.eps90 !== 0 ? (e.eps / e.eps90 - 1) * 100 * Math.sign(e.eps90) : undefined);
  return card('Was Analysten erwarten', d.ratings ? h('span', { class: 'mute small' }, `${d.ratings.buy} kaufen · ${d.ratings.hold} halten · ${d.ratings.sell} verkaufen`) : null,
    h('div', { class: 'co-two even' },
      E.length ? h('div', { class: 'tablewrap' }, h('table', { class: 'est' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', { class: 'r' }, 'Umsatz'), h('th', { class: 'r' }, 'Gewinn je Aktie'), h('th', { class: 'r', title: 'Änderung der Gewinnschätzung in den letzten 90 Tagen' }, '90 Tage'))),
        h('tbody', null, E.map((e) => h('tr', null, h('td', null, name(e), e.epsN ? h('span', { class: 'sub' }, `${e.epsN} Analysten`) : null),
          h('td', { class: 'r' }, amount(e.revenue, cur), isNum(e.revenueGrowth) ? h('span', { class: 'sub' }, percent(e.revenueGrowth, 1, true)) : null),
          h('td', { class: 'r' }, cash(e.eps, cur), isNum(e.epsLow) ? h('span', { class: 'sub' }, `${cash(e.epsLow)} bis ${cash(e.epsHigh)}`) : null),
          h('td', { class: 'r ' + (rev(e) > 0.5 ? 'up' : rev(e) < -0.5 ? 'down' : '') }, isNum(rev(e)) ? percent(rev(e), 1, true) : '–', isNum(e.up30) ? h('span', { class: 'sub' }, `${e.up30} rauf, ${e.down30 || 0} runter`) : null)))))) : null,
      okHist ? h('div', null, h('h3', null, 'Ergebnis gegen Erwartung'), beats({ rows: hist.map((x) => ({ label: date(x.end, { month: 'short', year: '2-digit' }).replace('.', ''), eps: x.eps, est: x.est })), fmt: (x) => cash(x, cur), height: 170 }),
        h('p', { class: 'mute small legend-inline' }, h('i', { class: 'k hollow' }), 'erwartet', h('i', { class: 'k up' }), 'übertroffen', h('i', { class: 'k down' }), 'verfehlt')) : null));
}
