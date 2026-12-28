'use strict';
/**
 * Measurable kill criteria, checked against the figures after each quarter.
 * A criterion is measurable when it names a figure, a direction and a threshold, e.g.
 *   "Bruttomarge fällt unter 60 %", "Umsatzwachstum zwei Quartale in Folge unter 20 %",
 *   "KGV über 50", "Verschuldung steigt über 2", "Umsatz schrumpft", "Kurs unter 120 €",
 *   "ROIC zwei Jahre in Folge unter 15 %", "Nettoverschuldung über das 2,5-Fache des EBITDA".
 * Everything else stays a matter for the review.
 */

const FIGURES = [
  { id: 'roic', label: 'Kapitalrendite (ROIC)', re: /\broic\b|(?<![a-zäöü])kapitalrendite/i, unit: '%' },
  { id: 'leverage', label: 'Nettoschulden zu EBITDA', re: /netto-?(verschuldung|schulden)|schulden.{0,12}ebitda/i, unit: 'x' },
  { id: 'interestCover', label: 'Zinsdeckung', re: /zinsdeckung|interest cover/i, unit: 'x' },
  { id: 'dilution', label: 'Zahl der Aktien, Änderung im Jahr', re: /verwässerung|aktien(an)?zahl/i, unit: '%', when: 'im Schnitt der letzten drei Jahre' },
  { id: 'fcfYield', label: 'Cashflow-Rendite', re: /cash[- ]?flow[- ]?rendite|fcf[- ]?rendite/i, unit: '%' },
  { id: 'grossMargin', label: 'Bruttomarge', re: /brutto-?\s?marge|rohertragsmarge|gross margin/i, unit: '%', quarterly: 'grossMargin' },
  { id: 'operatingMargin', label: 'Operative Marge', re: /operative[n]? marge|ebit-?marge|operating margin/i, unit: '%', quarterly: 'operatingMargin' },
  { id: 'fcfMargin', label: 'Cashflow-Marge', re: /cash[- ]?flow[- ]?marge|fcf[- ]?marge/i, unit: '%' },
  { id: 'netMargin', label: 'Nettomarge', re: /netto-?\s?marge|nettogewinnmarge|net margin|gewinnmarge/i, unit: '%', quarterly: 'netMargin' },
  { id: 'epsGrowth', label: 'Gewinnwachstum', re: /gewinnwachstum|eps-?\s?wachstum|wachstum (des |vom )?gewinn/i, unit: '%', quarterly: 'epsYoY' },
  { id: 'revenueGrowth', label: 'Umsatzwachstum', re: /umsatzwachstum|umsatzplus|wachstum (des |vom )?umsatz|revenue growth/i, unit: '%', quarterly: 'revenueYoY' },
  { id: 'roe', label: 'Eigenkapitalrendite', re: /eigenkapitalrendite|\broe\b/i, unit: '%' },
  { id: 'forwardPe', label: 'KGV (erwartet)', re: /(erwartete[ns]?|forward)[ -]?kgv|kgv \(erwartet\)|forward p\/?e/i, unit: 'x' },
  { id: 'pe', label: 'KGV', re: /\bkgv\b|kurs-gewinn-verh|\bp\/e\b/i, unit: 'x' },
  { id: 'ps', label: 'Kurs-Umsatz-Verhältnis', re: /\bkuv\b|kurs-umsatz/i, unit: 'x' },
  { id: 'debtToEquity', label: 'Verschuldung', re: /verschuldung|debt[- ]to[- ]equity|fremdkapitalquote/i, unit: 'x' },
  { id: 'dividendYield', label: 'Dividendenrendite', re: /dividendenrendite/i, unit: '%' },
  { id: 'price', label: 'Kurs', re: /\b(aktien)?kurs\b|\bpreis\b/i, unit: 'price' },
];

const BELOW = /unter(?:schreitet)?\b|fällt unter|sinkt unter|weniger als|kleiner als|niedriger als|<|≤/i;
const ABOVE = /über(?:steigt|schreitet)?\b|steigt über|mehr als|größer als|höher als|>|≥/i;
const WORDS = { zwei: 2, drei: 3, vier: 4, fünf: 5, '2': 2, '3': 3, '4': 4, '5': 5 };

/** Text -> rule or null. */
function parse(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  // "Umsatz schrumpft / sinkt / ist rückläufig" -> growth below 0
  const shrink = /\bumsatz\w*\b.*\b(schrumpft|sinkt|fällt|rückläufig|geht zurück)\b/i.test(t) && !/\d/.test(t.replace(/\d+\s+quartale?/i, ''));
  const fig = FIGURES.find((f) => f.re.test(t)) || (shrink ? FIGURES.find((f) => f.id === 'revenueGrowth') : null);
  if (!fig) return null;
  let op = null;
  let threshold;
  if (shrink && fig.id === 'revenueGrowth') { op = 'below'; threshold = 0; }
  else {
    const below = t.search(BELOW), above = t.search(ABOVE);
    if (below < 0 && above < 0) return null;
    op = below >= 0 && (above < 0 || below <= above) ? 'below' : 'above';
    // the number after the comparison word, ignoring "2 Quartale"
    const after = t.slice(op === 'below' ? below : above).replace(/\b\d+\s+(aufeinanderfolgende\s+)?(quartale?|(geschäfts)?jahre?)\b/gi, '');
    const m = after.match(/(-?\d+(?:[.,]\d+)?)\s*(%|prozent|x|€|eur|\$|usd)?/i);
    if (!m) return null;
    threshold = Number(m[1].replace(',', '.'));
    if (!Number.isFinite(threshold)) return null;
  }
  const nq = t.match(/\b(zwei|drei|vier|fünf|[2-5])\s+(aufeinanderfolgende\s+)?quartale?\b(\s+in\s+folge)?/i);
  const ny = t.match(/\b(zwei|drei|vier|fünf|[2-5])\s+(aufeinanderfolgende\s+)?(geschäfts)?jahre?\b(\s+in\s+folge)?/i);
  const years = ny && fig.id !== 'price' ? WORDS[ny[1].toLowerCase()] : 1;
  const quarters = nq ? WORDS[nq[1].toLowerCase()] : /dauerhaft|nachhaltig/i.test(t) && fig.quarterly ? 2 : 1;
  const currency = /€|\beur\b/i.test(t) ? 'base' : /\$|\busd\b/i.test(t) ? 'USD' : '';
  return { figure: fig.id, label: fig.label, unit: fig.unit, op, threshold, quarters, quarterly: fig.quarterly || '', currency, ...(years > 1 ? { years } : {}), ...(fig.when ? { when: fig.when } : {}) };
}

const fmt = (v, unit) => {
  if (!Number.isFinite(v)) return '–';
  const s = v.toLocaleString('de-DE', { maximumFractionDigits: unit === 'x' ? 1 : unit === 'price' ? 2 : 1, minimumFractionDigits: unit === 'x' ? 1 : 0 });
  return unit === '%' ? `${s} %` : s;
};

/**
 * Checks a rule against company figures (core/fundamentals record) and the current price.
 * @returns {{status: 'ok'|'wackelt'|'verletzt'|'unbekannt', value?: number, values?: number[], text: string}}
 */
function evaluate(rule, { data, price } = {}) {
  if (!rule) return { status: 'unbekannt', text: 'nicht messbar' };
  const breach = (v) => (rule.op === 'below' ? v < rule.threshold : v > rule.threshold);
  // close to the threshold: 2 points for percentages, 10 % of the threshold otherwise
  const near = (v) => {
    const room = rule.unit === '%' ? 2 : Math.max(Math.abs(rule.threshold) * 0.1, 0.01);
    return rule.op === 'below' ? v < rule.threshold + room : v > rule.threshold - room;
  };
  const cur = rule.unit === 'price' ? (rule.currency === 'USD' ? ' $' : rule.currency === 'base' ? ' €' : '') : '';
  const thrNum = rule.threshold.toLocaleString('de-DE', { maximumFractionDigits: 2 });
  const thr = `${rule.op === 'below' ? 'unter' : 'über'} ${thrNum}${rule.unit === '%' ? ' %' : ''}${cur}`;

  if (rule.figure === 'price') {
    const v = rule.currency === 'base' ? price?.base : price?.local;
    if (!Number.isFinite(v)) return { status: 'unbekannt', text: 'kein aktueller Kurs' };
    const st = breach(v) ? 'verletzt' : near(v) ? 'wackelt' : 'ok';
    return { status: st, value: v, text: `Kurs ${fmt(v, 'price')}${cur} (Schwelle ${thr})` };
  }

  if (rule.years > 1) {
    const last = (data?.years || []).slice(0, rule.years).map((y) => y[rule.figure === 'revenueGrowth' ? 'revenueYoY' : rule.figure]);
    if (last.length < rule.years || !last.every(Number.isFinite)) return { status: 'unbekannt', text: `${rule.label}: zu wenige Geschäftsjahre für ${rule.years} in Folge` };
    const st = last.every(breach) ? 'verletzt' : breach(last[0]) || near(last[0]) ? 'wackelt' : 'ok';
    return { status: st, values: last, value: last[0], text: `${rule.label} in den letzten Geschäftsjahren ${last.map((v) => fmt(v, rule.unit)).join(', ')} (Schwelle ${thr}, ${rule.years} Jahre in Folge)` };
  }

  const half = data?.perYear === 2; // companies that report twice a year
  const qs = (data?.quarters || []).map((q) => q[rule.quarterly]).filter((v) => Number.isFinite(v));
  if (rule.quarters > 1 && rule.quarterly) {
    if (qs.length < rule.quarters) return { status: 'unbekannt', text: `zu wenige ${half ? 'Halbjahre' : 'Quartale'} für ${rule.quarters} in Folge` };
    const last = qs.slice(0, rule.quarters);
    const all = last.every(breach);
    const st = all ? 'verletzt' : breach(last[0]) || near(last[0]) ? 'wackelt' : 'ok';
    return { status: st, values: last, value: last[0], text: `${rule.label} zuletzt ${last.map((v) => fmt(v, rule.unit)).join(', ')} (Schwelle ${thr}, ${rule.quarters} ${half ? 'Halbjahre' : 'Quartale'} in Folge)` };
  }
  // one value: the latest quarter where there are quarters (growth against the year before), else the 12-month figure
  let v = qs[0];
  let when = half ? 'im letzten Halbjahr' : 'im letzten Quartal';
  if (!Number.isFinite(v) && rule.figure === 'revenueGrowth') v = data?.m?.revenueGrowthQ;
  if (!Number.isFinite(v) && rule.figure === 'epsGrowth') v = data?.m?.epsGrowthQ;
  if (!Number.isFinite(v)) { v = data?.m?.[rule.figure]; when = rule.when || (rule.unit === '%' ? 'über 12 Monate' : 'aktuell'); }
  if (!Number.isFinite(v)) return { status: 'unbekannt', text: `${rule.label}: keine aktuelle Zahl` };
  const st = breach(v) ? 'verletzt' : near(v) ? 'wackelt' : 'ok';
  return { status: st, value: v, text: `${rule.label} ${when} ${fmt(v, rule.unit)} (Schwelle ${thr})` };
}

module.exports = { parse, evaluate, FIGURES };
