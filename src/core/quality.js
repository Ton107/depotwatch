'use strict';
/**
 * The figures of a company as one flat list (for tables, journal, criteria and Claude) and the
 * fundamental check: fixed rules with fixed thresholds, no judgement by an AI. All thresholds are
 * documented in docs/fundamental-regeln.md.
 */
const { cagr, median, change, fmtNum, fmtBig } = require('./company');

const ok = Number.isFinite;
const n1 = (v, d = 1) => fmtNum(v, d);
const pct = (v, d = 1) => `${n1(v, d)} %`;
const sgn = (v, d = 1) => `${v > 0 ? '+' : ''}${n1(v, d)} %`;

/** Row a number of years before the newest one. */
const ago = (a, n) => (a.years || [])[n];

/**
 * unit: % percent, x multiple, big amount in the reporting currency, cur price in the currency of
 * the listing, eps per share in the reporting currency, n plain number.
 * dir: 1 = higher is better, -1 = lower is better, 0 = neutral.
 */
const FIGURES = {
  price: { label: 'Kurs', unit: 'cur', dir: 0, get: (c) => c.v?.price },
  marketCap: { label: 'Börsenwert', unit: 'big', dir: 0, get: (c) => c.v?.now?.cap },
  fromHigh: { label: 'Abstand zum 52-Wochen-Hoch', short: 'vom Hoch', unit: '%', dir: 0, sign: true, get: (c) => c.v?.fromHigh },
  revenue: { label: 'Umsatz (12 Monate)', short: 'Umsatz', unit: 'big', dir: 1, get: (c) => c.a.now?.revenue },
  revenueGrowth: { label: 'Umsatzwachstum (12 Monate)', short: 'Wachstum', unit: '%', dir: 1, sign: true, get: (c) => c.a.now?.revenueYoY },
  revenueGrowthQ: { label: 'Umsatzwachstum im letzten Bericht', short: 'zuletzt', unit: '%', dir: 1, sign: true, get: (c) => c.a.quarters?.[0]?.revenueYoY },
  revenueGrowth5: { label: 'Umsatzwachstum je Jahr (bis 5 Jahre)', short: '5 Jahre', unit: '%', dir: 1, sign: true, get: (c) => cagr(c.a.years || [], 'revenue', 5)?.value },
  epsGrowth5: { label: 'Gewinn je Aktie, Wachstum je Jahr (bis 5 Jahre)', unit: '%', dir: 1, sign: true, get: (c) => (cagr(c.a.years || [], 'epsAdj', 5) || cagr(c.a.years || [], 'eps', 5))?.value },
  estGrowth: { label: 'Erwartetes Umsatzwachstum (nächste 2 Jahre)', short: 'erwartet', unit: '%', dir: 1, sign: true, get: (c) => c.v?.expected?.next2 },
  revision: { label: 'Gewinnschätzung, Änderung in 90 Tagen', short: 'Revision', unit: '%', dir: 1, sign: true, get: (c) => c.v?.expected?.revision1 ?? c.v?.expected?.revision0 },
  grossMargin: { label: 'Bruttomarge', unit: '%', dir: 1, get: (c) => c.a.now?.grossMargin },
  operatingMargin: { label: 'Operative Marge', short: 'op. Marge', unit: '%', dir: 1, get: (c) => c.a.now?.operatingMargin },
  netMargin: { label: 'Nettomarge', unit: '%', dir: 1, get: (c) => c.a.now?.netMargin },
  fcf: { label: 'Freier Cashflow (12 Monate)', unit: 'big', dir: 1, get: (c) => c.a.now?.fcf },
  fcfMargin: { label: 'Cashflow-Marge', short: 'FCF-Marge', unit: '%', dir: 1, get: (c) => c.a.now?.fcfMargin },
  roic: { label: 'Rendite auf das eingesetzte Kapital (ROIC)', short: 'ROIC', unit: '%', dir: 1, get: (c) => (c.d.financial ? undefined : c.a.now?.roic) },
  roe: { label: 'Eigenkapitalrendite', short: 'EK-Rendite', unit: '%', dir: 1, get: (c) => c.a.now?.roe },
  leverage: { label: 'Nettoverschuldung zu EBITDA', short: 'Schulden', unit: 'x', dir: -1, get: (c) => (c.d.financial ? undefined : c.a.now?.netDebtEbitda) },
  interestCover: { label: 'Zinsdeckung', unit: 'x', dir: 1, get: (c) => (c.d.financial ? undefined : c.a.now?.interestCover) },
  dilution: { label: 'Aktienzahl, Änderung je Jahr (3 Jahre)', short: 'Aktienzahl', unit: '%', dir: -1, sign: true, get: (c) => { const y = c.a.years || []; const k = Math.min(3, y.length - 1); return k >= 1 && y[0].shares > 0 && y[k].shares > 0 ? ((y[0].shares / y[k].shares) ** (1 / k) - 1) * 100 : undefined; } },
  acquired: { label: 'Zugekauft: Firmenwert-Zuwachs in 3 Jahren zum Umsatz', short: 'zugekauft', unit: '%', dir: -1, get: (c) => { const y = c.a.years || [], o = ago(c.a, 3); return !c.d.financial && y[0]?.revenue > 0 && o && ok(y[0].goodwill) ? (Math.max(0, y[0].goodwill - (o.goodwill || 0)) / y[0].revenue) * 100 : !c.d.financial && y[0]?.revenue > 0 && o && y[0].assets > 0 ? 0 : undefined; } },
  eps: { label: 'Gewinn je Aktie (12 Monate)', unit: 'eps', dir: 1, get: (c) => (c.v?.basis === 'bereinigt' ? c.a.now?.epsAdj : c.a.now?.eps) },
  pe: { label: 'KGV', unit: 'x', dir: -1, get: (c) => c.v?.now?.pe },
  peForward: { label: 'KGV auf erwartete Gewinne', short: 'KGV erw.', unit: 'x', dir: -1, get: (c) => c.v?.forward?.pe },
  evs: { label: 'EV/Umsatz', unit: 'x', dir: -1, get: (c) => (c.d.financial ? undefined : c.v?.now?.evs) },
  evebitda: { label: 'EV/EBITDA', unit: 'x', dir: -1, get: (c) => (c.d.financial ? undefined : c.v?.now?.evebitda) },
  pb: { label: 'Kurs-Buchwert-Verhältnis', short: 'KBV', unit: 'x', dir: -1, get: (c) => c.v?.now?.pb },
  fcfYield: { label: 'Cashflow-Rendite', short: 'FCF-Rendite', unit: '%', dir: 1, get: (c) => (c.d.financial ? undefined : c.v?.now?.fcfy) },
  dividendYield: { label: 'Dividendenrendite', short: 'Dividende', unit: '%', dir: 1, get: (c) => c.d.stats?.dividendYield ?? c.v?.now?.dividend },
  rank: { label: 'Bewertung gegen die eigene Geschichte (0 = günstig, 100 = teuer)', short: 'Bewertung', unit: 'rank', dir: -1, get: (c) => (c.v?.lead ? c.v.hist[c.v.lead]?.rank : undefined) },
  implied: { label: 'Eingepreistes Wachstum (10 Jahre)', short: 'eingepreist', unit: '%', dir: -1, get: (c) => c.dcf?.growth },
  target: { label: 'Mittleres Kursziel, Abstand zum Kurs', short: 'Kursziel', unit: '%', dir: 1, sign: true, get: (c) => (c.v?.price > 0 && c.d.stats?.target > 0 ? (c.d.stats.target / c.v.price - 1) * 100 : undefined) },
  scenario: { label: 'Rendite je Jahr im Basis-Szenario', short: 'Szenario', unit: '%', dir: 1, sign: true, get: (c) => c.scen?.list?.[1]?.perYear },
};

/** Names, units and directions for the window. */
const figureMeta = () => Object.fromEntries(Object.entries(FIGURES).map(([id, f]) => [id, { label: f.label, short: f.short || f.label, unit: f.unit, dir: f.dir, sign: Boolean(f.sign) }]));

/** All figures of a company as { id: number }. */
function flat(c) {
  const out = {};
  for (const [id, f] of Object.entries(FIGURES)) { let v; try { v = f.get(c); } catch { v = undefined; } if (ok(v)) out[id] = Math.round(v * 1e4) / 1e4; }
  return out;
}

/** One figure as text, e.g. "14,3 %", "12,24 Mrd. €", "24,6". */
function show(id, v, { currency = '', quote = '' } = {}) {
  const f = FIGURES[id];
  if (!f || !ok(v)) return '–';
  if (f.unit === '%') return f.sign ? sgn(v) : pct(v);
  if (f.unit === 'big') return fmtBig(v, currency);
  if (f.unit === 'cur') return `${n1(v, 2)}${quote ? ' ' + sign(quote) : ''}`;
  if (f.unit === 'eps') return `${n1(v, 2)}${currency ? ' ' + sign(currency) : ''}`;
  if (f.unit === 'rank') return `${Math.round(v)} von 100`;
  return n1(v, Math.abs(v) >= 100 ? 0 : 1);
}
const SIGN = { EUR: '€', USD: '$', GBP: '£', JPY: '¥' };
const sign = (c) => SIGN[c] || c;

// ------------------------------------------------------------------ rules

/** limits = [direction, good, medium, attention, unit, own wording]; whatever is beyond the last one is weak. */
const grade = ([dir, good, mid, edge], v) => { const k = dir === '>=' ? 1 : -1; return v * k >= good * k ? 'good' : v * k >= mid * k ? 'neutral' : v * k >= edge * k ? 'warn' : 'bad'; };
/** The thresholds of a rule in words, e.g. "Gut ab 10 %, mittel ab 4 %, Achtung ab 0 %, darunter schwach". */
function limitText([dir, good, mid, edge, unit, own]) {
  if (own) return own;
  const w = dir === '>=' ? 'ab' : 'bis', p = /^ %/.test(unit) ? ' %' : '', n = (v) => v.toLocaleString('de-DE', { maximumFractionDigits: 1 }).replace('-', '−');
  return `Gut ${w} ${n(good)}${unit}, mittel ${w} ${n(mid)}${p}, Achtung ${w} ${n(edge)}${p}, ${dir === '>=' ? 'darunter' : 'darüber'} schwach.`;
}

const SECTIONS = [
  ['growth', 'Wachstum'], ['profit', 'Profitabilität'], ['cash', 'Cashflow'], ['balance', 'Bilanz'],
  ['early', 'Frühwarnung'], ['expect', 'Erwartungen'], ['value', 'Bewertung'], ['dividend', 'Dividende'],
];

/** Each rule returns { status, value, text } or null when the data for it is missing; `rate` grades a figure by the rule's limits. */
const RULES = [
  { id: 'rev5', section: 'growth', label: 'Umsatz über mehrere Jahre', why: 'Zeigt, ob das Geschäft über einen ganzen Zyklus wächst und nicht nur in einem guten Jahr.', limits: ['>=', 10, 4, 0, ' % im Jahr'], run: ({ a }, rate) => {
    const g = cagr(a.years, 'revenue', 5); if (!g) return null;
    return { status: rate(g.value), value: `${sgn(g.value)} im Jahr`, text: `Der Umsatz ${g.value >= 0 ? 'wuchs' : 'schrumpfte'} in ${g.years} Jahren um ${pct(Math.abs(g.value))} im Jahr.` };
  } },
  { id: 'revNow', section: 'growth', label: 'Umsatz zuletzt', why: 'Beschleunigt oder bremst das Wachstum gerade?', limits: ['>=', 8, 2, -3, ' %'], run: ({ a }, rate) => {
    const g = a.now?.revenueYoY; if (!ok(g)) return null;
    const q = a.quarters?.[0]?.revenueYoY;
    return { status: rate(g), value: sgn(g), text: `In zwölf Monaten ${g >= 0 ? 'plus' : 'minus'} ${pct(Math.abs(g))}${ok(q) ? `, im letzten Bericht ${sgn(q)}${q > g + 3 ? ' (beschleunigt)' : q < g - 3 ? ' (gebremst)' : ''}` : ''}.` };
  } },
  { id: 'organic', section: 'growth', skip: 'financial', label: 'Aus eigener Kraft', why: 'Zukäufe erhöhen den Umsatz ohne echtes Wachstum. Der Firmenwert in der Bilanz verrät sie.', limits: ['<=', 5, 20, 45, ' % des Umsatzes'], run: (c, rate) => {
    const s = FIGURES.acquired.get(c); if (!ok(s)) return null;
    return { status: rate(s), value: s < 0.05 ? 'keine großen Zukäufe' : `${pct(s)} des Umsatzes`, text: s <= 5 ? 'Der Firmenwert ist in drei Jahren kaum gestiegen: Das Wachstum kommt aus dem eigenen Geschäft.' : `Der Firmenwert stieg in drei Jahren um ${fmtBig((s / 100) * c.a.years[0].revenue, c.d.currency)}. Ein Teil des Wachstums ist zugekauft.` };
  } },
  { id: 'eps5', section: 'growth', label: 'Gewinn je Aktie', why: 'Am Ende zählt, was je Aktie ankommt, nach neuen Aktien und Zinsen.', limits: ['>=', 10, 3, 0, ' % im Jahr'], run: ({ a }, rate) => {
    const adj = cagr(a.years, 'epsAdj', 5), g = adj || cagr(a.years, 'eps', 5);
    if (!g) { const y = a.years || []; return y.length > 2 && ok(y[0].eps) && y[0].eps < 0 ? { status: 'bad', value: 'Verlust', text: 'Das Unternehmen schreibt unter dem Strich Verlust.' } : null; }
    return { status: rate(g.value), value: `${sgn(g.value)} im Jahr`, text: `Der Gewinn je Aktie (${adj ? 'bereinigt' : 'ausgewiesen'}) ${g.value >= 0 ? 'stieg' : 'fiel'} in ${g.years} Jahren um ${pct(Math.abs(g.value))} im Jahr.` };
  } },

  { id: 'gross', section: 'profit', skip: 'financial', label: 'Bruttomarge gegen früher', why: 'Preismacht zeigt sich zuerst in der Bruttomarge.', limits: ['>=', 1, -2, -5, ' Punkte zum Mittel', 'Gut ab 1 Punkt über dem Mittel, mittel bis 2 Punkte darunter, Achtung bis 5 Punkte darunter, sonst schwach.'], run: ({ a }, rate) => {
    const past = (a.years || []).slice(1, 6).map((y) => y.grossMargin).filter(ok), v = a.now?.grossMargin, m = median(past, 3); if (!ok(v) || !ok(m)) return null;
    const x = v - m;
    return { status: rate(x), value: pct(v), text: `Bruttomarge ${pct(v)}, ${Math.abs(x) < 0.5 ? 'wie im Mittel' : `${n1(Math.abs(x))} Punkte ${x > 0 ? 'über' : 'unter'} dem Mittel`} der ${['drei', 'vier', 'fünf'][past.length - 3]} Jahre davor.` };
  } },
  { id: 'op', section: 'profit', skip: 'financial', label: 'Operative Marge', why: 'Was vom Umsatz nach allen laufenden Kosten bleibt.', limits: ['>=', 20, 10, 3, ' %'], run: ({ a }, rate) => {
    const v = a.now?.operatingMargin; if (!ok(v)) return null;
    const best = Math.max(...(a.years || []).slice(0, 8).map((y) => y.operatingMargin).filter(ok));
    return { status: rate(v), value: pct(v), text: `${pct(v)} vom Umsatz bleiben operativ hängen${ok(best) && best > v + 3 ? `, im besten Jahr waren es ${pct(best)}` : ''}.` };
  } },
  { id: 'roic', section: 'profit', skip: 'financial', label: 'Kapitalrendite (ROIC)', why: 'Wachstum schafft nur Wert, wenn das eingesetzte Kapital mehr verdient, als es kostet, grob 8 bis 9 %.', limits: ['>=', 15, 8, 4, ' %'], run: ({ a }, rate) => {
    const v = a.now?.roic; if (!ok(v)) return null;
    return { status: rate(v), value: pct(v), text: v >= 15 ? `Jeder eingesetzte Euro verdient ${pct(v)} im Jahr, deutlich mehr als Kapital kostet.` : v >= 8 ? `${pct(v)} auf das eingesetzte Kapital, ungefähr so viel, wie Kapital kostet.` : `Nur ${pct(v)} auf das eingesetzte Kapital, weniger, als Kapital kostet.` };
  } },
  { id: 'roe', section: 'profit', only: 'financial', label: 'Eigenkapitalrendite', why: 'Die wichtigste Zahl für Banken und Versicherer.', limits: ['>=', 12, 8, 4, ' %'], run: ({ a }, rate) => {
    const v = a.now?.roe; if (!ok(v)) return null;
    return { status: rate(v), value: pct(v), text: `Auf das Eigenkapital verdient das Unternehmen ${pct(v)} im Jahr.` };
  } },

  { id: 'conv', section: 'cash', skip: 'financial', label: 'Gewinn wird zu Geld', why: 'Gewinne, die nicht als Geld ankommen, sind ein Warnzeichen.', limits: ['>=', 80, 50, 20, ' % des Gewinns'], run: ({ a }, rate) => {
    const y = (a.years || []).slice(0, 3).filter((r) => ok(r.fcf) && ok(r.netIncome)); const ni = y.reduce((s, r) => s + r.netIncome, 0), f = y.reduce((s, r) => s + r.fcf, 0);
    if (y.length < 2 || ni <= 0) return null;
    const v = (f / ni) * 100;
    return { status: rate(v), value: pct(v, 0), text: `Aus 1 € Gewinn wurden im Mittel der letzten ${y.length} Jahre ${n1(v / 100, 2)} € freier Cashflow.` };
  } },
  { id: 'fcfm', section: 'cash', skip: 'financial', label: 'Cashflow-Marge', why: 'So viel vom Umsatz bleibt nach allen Investitionen frei.', limits: ['>=', 15, 5, 0, ' %'], run: ({ a, d }, rate) => {
    const v = a.now?.fcfMargin; if (!ok(v)) return null;
    return { status: rate(v), value: pct(v), text: v < 0 ? `Nach Investitionen fehlen ${fmtBig(Math.abs(a.now.fcf), d.currency)} im Jahr.` : `${fmtBig(a.now.fcf, d.currency)} freier Cashflow in zwölf Monaten, ${pct(v)} vom Umsatz.` };
  } },
  { id: 'capex', section: 'cash', skip: 'financial', label: 'Investitionslast', why: 'Wie viel des operativen Geldes fließt sofort wieder in Fabriken und Rechenzentren?', limits: ['<=', 50, 80, 110, ' % des operativen Cashflows'], run: ({ a }, rate) => {
    const r = a.now; if (!(r?.ocf > 0) || !ok(r.capex)) return null;
    const v = (r.capex / r.ocf) * 100, o = ago(a, 1), p = o?.ocf > 0 && ok(o.capex) ? (o.capex / o.ocf) * 100 : undefined;
    return { status: rate(v), value: pct(v, 0), text: `${pct(v, 0)} des operativen Cashflows gehen in Investitionen${ok(p) ? `, im Jahr davor ${pct(p, 0)}` : ''}.` };
  } },
  { id: 'sbc', section: 'cash', skip: 'financial', label: 'Aktien als Lohn', why: 'Vergütung in Aktien kostet Aktionäre Geld, steht aber nicht im Cashflow.', limits: ['<=', 3, 8, 15, ' % vom Umsatz'], run: ({ a }, rate) => {
    const r = ok(a.now?.sbc) ? a.now : (a.years || []).slice(0, 2).find((y) => ok(y.sbc)); if (!r || !(r.revenue > 0)) return null;
    const v = (r.sbc / r.revenue) * 100;
    return { status: rate(v), value: `${pct(v)} vom Umsatz`, text: `Die Aktienvergütung entspricht ${pct(v)} vom Umsatz${r.fcf > 0 ? ` und ${pct((r.sbc / r.fcf) * 100, 0)} des freien Cashflows` : ''}.` };
  } },

  { id: 'lev', section: 'balance', skip: 'financial', label: 'Verschuldung', why: 'Wie viele Jahre Betriebsergebnis kosten die Schulden nach Abzug der Kasse?', limits: ['<=', 1, 2.5, 4, '-mal EBITDA'], run: ({ a, d }, rate) => {
    const r = a.now; if (!ok(r?.netDebt)) return null;
    if (r.netDebt <= 0) return { status: 'good', value: 'Nettokasse', text: `Mehr Kasse als Schulden: ${fmtBig(-r.netDebt, d.currency)} Nettokasse.` };
    if (!(r.ebitda > 0)) return ok(r.ebitda) ? { status: 'bad', value: fmtBig(r.netDebt, d.currency), text: `${fmtBig(r.netDebt, d.currency)} Nettoschulden bei negativem Betriebsergebnis.` } : null;
    const v = r.netDebt / r.ebitda;
    return { status: rate(v), value: `${n1(v)}-mal EBITDA`, text: `${fmtBig(r.netDebt, d.currency)} Nettoschulden, das ${n1(v)}-Fache des EBITDA.` };
  } },
  { id: 'cover', section: 'balance', skip: 'financial', label: 'Zinsdeckung', why: 'Wie oft verdient das operative Ergebnis die Zinsen?', limits: ['>=', 8, 4, 2, '-fach'], run: ({ a }, rate) => {
    const v = a.now?.interestCover; if (!ok(v)) return null;
    return { status: rate(v), value: `${n1(v)}-fach`, text: v < 0 ? 'Das operative Ergebnis ist negativ und deckt die Zinsen nicht.' : `Das operative Ergebnis deckt die Zinsen ${n1(v)}-mal.` };
  } },
  { id: 'liq', section: 'balance', skip: 'financial', label: 'Kurzfristige Zahlungsfähigkeit', why: 'Reicht das kurzfristige Vermögen für die Rechnungen der nächsten zwölf Monate?', limits: ['>=', 1.5, 1, 0.8, ''], run: ({ a }, rate) => {
    const v = a.now?.currentRatio; if (!ok(v)) return null;
    return { status: rate(v), value: n1(v, 2), text: `Auf 1 € kurzfristige Schulden kommen ${n1(v, 2)} € kurzfristiges Vermögen.` };
  } },
  { id: 'eq', section: 'balance', only: 'financial', label: 'Eigenkapitalquote gegen früher', why: 'Bei Banken und Versicherern zählt, ob der Puffer schrumpft.', limits: ['>=', 0, -10, -25, ' % zum Mittel', 'Gut ab dem Mittel der Vorjahre, mittel bis 10 % darunter, Achtung bis 25 % darunter, sonst schwach.'], run: ({ a }, rate) => {
    const v = a.now?.equityRatio, m = median((a.years || []).slice(1, 6).map((y) => y.equityRatio), 3); if (!ok(v) || !ok(m) || m <= 0) return null;
    const x = (v / m - 1) * 100;
    return { status: rate(x), value: pct(v), text: `${pct(v)} der Bilanzsumme sind Eigenkapital, im Mittel der Vorjahre ${pct(m)}.` };
  } },
  { id: 'dil', section: 'balance', label: 'Aktienzahl', why: 'Neue Aktien verwässern deinen Anteil, Rückkäufe erhöhen ihn.', limits: ['<=', -0.5, 1, 4, ' % im Jahr', 'Gut, wenn die Zahl um mindestens 0,5 % im Jahr sinkt, mittel bis +1 %, Achtung bis +4 %, darüber schwach.'], run: (c, rate) => {
    const v = FIGURES.dilution.get(c); if (!ok(v)) return null;
    return { status: rate(v), value: `${sgn(v)} im Jahr`, text: v <= -0.5 ? `Die Zahl der Aktien sinkt um ${pct(Math.abs(v))} im Jahr, dein Anteil wächst.` : v <= 1 ? 'Die Zahl der Aktien ist fast stabil.' : `Die Zahl der Aktien steigt um ${pct(v)} im Jahr und verwässert dich.` };
  } },

  ...[['inv', 'inventory', 'Vorräte', 'Vorräte, die schneller wachsen als der Umsatz, sind oft unverkaufte Ware.'], ['rec', 'receivables', 'Forderungen', 'Forderungen, die schneller wachsen als der Umsatz, sind Rechnungen, die Kunden noch nicht bezahlt haben.']].map(([id, key, name, why]) => ({
    id, section: 'early', skip: 'financial', label: `${name} gegen Umsatz`, why, limits: ['<=', 5, 15, 30, ' Punkte schneller', 'Gut bis 5 Punkte schneller als der Umsatz, mittel bis 15, Achtung bis 30, darüber schwach.'], run: ({ a }, rate) => {
      const y = a.years || [], r = a.now, p = (a.ttm || []).find((x) => x !== r && Math.abs((Date.parse(r?.end) - Date.parse(x.end)) / 864e5 - 365) < 45) || y[1];
      if (!r || !p || !(r[key] > 0) || !(p[key] > 0) || !(r.revenue > 0) || r[key] / r.revenue < 0.03) return null;
      const g = change(r[key], p[key]), u = change(r.revenue, p.revenue); if (!ok(g) || !ok(u)) return null;
      const x = g - u;
      return { status: rate(x), value: `${sgn(g, 0)} gegen ${sgn(u, 0)}`, text: x > 5 ? `${name} ${sgn(g, 0)}, Umsatz ${sgn(u, 0)}: Die ${name} wachsen schneller als das Geschäft.` : `${name} ${sgn(g, 0)}, Umsatz ${sgn(u, 0)}: unauffällig.` };
    },
  })),
  { id: 'accr', section: 'early', skip: 'financial', label: 'Gewinn ohne Geldzufluss', why: 'Liegt der Gewinn weit über dem operativen Cashflow, lohnt ein genauer Blick in die Bilanz.', limits: ['<=', 0, 5, 10, ' % der Bilanzsumme', 'Gut, wenn der operative Cashflow den Gewinn deckt, mittel bis 5 % der Bilanzsumme darunter, Achtung bis 10 %, sonst schwach.'], run: ({ a }, rate) => {
    const r = a.now; if (!ok(r?.netIncome) || !ok(r.ocf) || !(r.assets > 0)) return null;
    const v = ((r.netIncome - r.ocf) / r.assets) * 100;
    return { status: rate(v), value: v <= 0 ? 'gedeckt' : `${pct(v)} der Bilanz`, text: v <= 0 ? 'Der operative Cashflow liegt über dem Gewinn, die Gewinne sind durch Geld gedeckt.' : `Der Gewinn liegt um ${pct(v)} der Bilanzsumme über dem operativen Cashflow.` };
  } },

  { id: 'est', section: 'expect', label: 'Erwartetes Wachstum', why: 'Was Analysten für das laufende Geschäftsjahr erwarten.', limits: ['>=', 10, 4, 0, ' %'], run: ({ v }, rate) => {
    const g = v?.expected?.g0; if (!ok(g)) return null; const h = v.expected.g1;
    return { status: rate(g), value: sgn(g), text: `Analysten erwarten im laufenden Geschäftsjahr ${sgn(g)} Umsatz${ok(h) ? `, im Jahr darauf ${sgn(h)}` : ''}.` };
  } },
  { id: 'rev90', section: 'expect', label: 'Schätzungen im Trend', why: 'Steigende Gewinnschätzungen gehen steigenden Kursen oft voraus, fallende auch.', limits: ['>=', 2, -2, -8, ' %', 'Gut ab +2 %, mittel bis −2 %, Achtung bis −8 %, darunter schwach.'], run: (c, rate) => {
    const x = FIGURES.revision.get(c); if (!ok(x)) return null;
    return { status: rate(x), value: sgn(x), text: `Die Gewinnschätzung ${Math.abs(x) < 0.5 ? 'blieb in 90 Tagen fast gleich' : `${x > 0 ? 'stieg' : 'fiel'} in 90 Tagen um ${pct(Math.abs(x))}`}.` };
  } },
  { id: 'beat', section: 'expect', label: 'Trefferquote', why: 'Wie oft lag der Gewinn über der Erwartung?', limits: ['>=', 75, 50, 0, ' % der Berichte', 'Gut ab 75 % der Berichte, mittel ab 50 %, darunter Achtung.'], run: ({ a }, rate) => {
    const h = (a.epsHistory || []).filter((x) => ok(x.eps) && ok(x.est)).slice(0, 8); if (h.length < 4) return null;
    const k = h.filter((x) => x.eps >= x.est).length;
    return { status: rate((k / h.length) * 100), value: `${k} von ${h.length}`, text: `In ${k} der letzten ${h.length} Berichte lag der Gewinn auf oder über der Erwartung.` };
  } },

  { id: 'own', section: 'value', label: 'Gegen die eigene Geschichte', why: 'Vergleicht die Bewertung mit den letzten Jahren derselben Firma.', limits: ['<=', 35, 65, 85, ' % der Monate günstiger', 'Gut, wenn die Aktie in höchstens 35 % der Monate günstiger war, mittel bis 65 %, Achtung bis 85 %, darüber schwach.'], run: ({ v }, rate) => {
    const h = v?.lead && v.hist[v.lead]; if (!h || !ok(h.rank)) return null;
    const name = { pe: 'KGV', evs: 'EV/Umsatz', evebitda: 'EV/EBITDA', pb: 'KBV', fcfy: 'FCF-Rendite' }[v.lead];
    return { status: rate(h.rank), value: `${name} ${n1(h.now)}`, text: `${name} ${n1(h.now)} gegen ${n1(h.median)} im Mittel. In ${h.rank} % der Monate war die Aktie günstiger bewertet.` };
  } },
  { id: 'fcfy', section: 'value', skip: 'financial', label: 'Cashflow-Rendite', why: 'Der freie Cashflow im Verhältnis zum Börsenwert, vergleichbar mit einem Zins.', limits: ['>=', 5, 2.5, 1, ' %'], run: ({ v }, rate) => {
    const x = v?.now?.fcfy; if (!ok(x)) return null;
    return { status: rate(x), value: pct(x), text: `Der freie Cashflow entspricht ${pct(x)} des Börsenwerts.` };
  } },
  { id: 'implied', section: 'value', skip: 'financial', label: 'Eingepreistes Wachstum', why: 'Rechnet zurück, wie schnell der Cashflow wachsen muss, damit der Kurs gerechtfertigt ist.', limits: ['<=', 0, 5, 12, ' Punkte über dem Vergleich', 'Gut, wenn der Kurs nicht mehr verlangt, als Vergangenheit und Schätzungen ergeben, mittel bis 5 Punkte mehr, Achtung bis 12, darüber schwach.'], run: ({ v, dcf }, rate) => {
    if (!dcf || (!ok(dcf.growth) && !dcf.above && !dcf.below)) return null;
    if (dcf.above) return { status: 'bad', value: `über ${dcf.above} %`, text: 'Mit der bisherigen Cashflow-Marge lässt sich der Kurs rechnerisch nicht begründen.' };
    if (dcf.below) return { status: 'good', value: 'unter 0 %', text: 'Der Kurs rechnet mit einem schrumpfenden Geschäft.' };
    const e = v.expected || {}, refs = [e.past?.value, ok(e.next2) ? Math.min(e.next2, 25) : undefined].filter(ok); if (!refs.length) return null;
    const ref = refs.reduce((s, x) => s + x, 0) / refs.length;
    return { status: rate(dcf.growth - ref), value: `${pct(dcf.growth)} im Jahr`, text: `Der Kurs verlangt zehn Jahre lang ${pct(dcf.growth)} Cashflow-Wachstum. Vergangenheit und Schätzungen ergeben zusammen etwa ${pct(ref)}.` };
  } },

  { id: 'pay', section: 'dividend', label: 'Dividende gedeckt', why: 'Eine Dividende ist nur sicher, wenn sie aus dem laufenden Geld kommt.', limits: ['<=', 60, 90, 110, ' %'], run: ({ a, d }, rate) => {
    const r = ok(a.now?.dividends) ? a.now : a.years?.[0]; const base = d.financial ? r?.netIncome : r?.fcf;
    if (!r || !(r.dividends > 0) || !ok(base)) return null;
    if (base <= 0) return { status: 'bad', value: 'nicht gedeckt', text: `Die Dividende von ${fmtBig(r.dividends, d.currency)} ist nicht durch ${d.financial ? 'Gewinn' : 'freien Cashflow'} gedeckt.` };
    const v = (r.dividends / base) * 100;
    return { status: rate(v), value: pct(v, 0), text: `${pct(v, 0)} ${d.financial ? 'des Gewinns' : 'des freien Cashflows'} gehen als Dividende raus.` };
  } },
  { id: 'divg', section: 'dividend', label: 'Dividendenwachstum', why: 'Steigende Ausschüttungen zeigen Vertrauen in die eigenen Gewinne.', limits: ['>=', 5, 0, -10, ' % im Jahr'], run: ({ a }, rate) => {
    const y = (a.years || []).filter((r) => r.dividends > 0); if (y.length < 4 || !(a.years[0]?.dividends > 0)) return null;
    const g = cagr(a.years, 'dividends', 5); if (!g) return null;
    return { status: rate(g.value), value: `${sgn(g.value)} im Jahr`, text: `Die Ausschüttung ${g.value >= 0 ? 'stieg' : 'fiel'} in ${g.years} Jahren um ${pct(Math.abs(g.value))} im Jahr.` };
  } },
];

const WEIGHT = { bad: 0, warn: 1, neutral: 2, good: 3 };

/** @returns {{sections, counts, good, total, strengths, weaknesses}} */
function check(c) {
  const list = [];
  for (const r of RULES) {
    if ((r.skip === 'financial' && c.d.financial) || (r.only === 'financial' && !c.d.financial)) continue;
    let x = null;
    try { x = r.run(c, (v) => grade(r.limits, v)); } catch { x = null; }
    if (x) list.push({ id: r.id, section: r.section, label: r.label, why: r.why, limits: limitText(r.limits), ...x });
  }
  const counts = { good: 0, neutral: 0, warn: 0, bad: 0 };
  for (const x of list) counts[x.status]++;
  const sections = SECTIONS.map(([id, label]) => {
    const items = list.filter((x) => x.section === id);
    if (!items.length) return null;
    const bad = items.filter((x) => x.status === 'bad').length, warn = items.filter((x) => x.status === 'warn').length, good = items.filter((x) => x.status === 'good').length;
    const status = bad * 2 >= items.length ? 'bad' : bad || warn * 2 >= items.length ? 'warn' : good * 2 >= items.length ? 'good' : 'neutral';
    const lead = [...items].sort((x, y) => (status === 'good' || status === 'neutral' ? WEIGHT[y.status] - WEIGHT[x.status] : WEIGHT[x.status] - WEIGHT[y.status]))[0];
    return { id, label, status, items, line: lead.text };
  }).filter(Boolean);
  return {
    sections, counts, good: counts.good, total: list.length,
    strengths: list.filter((x) => x.status === 'good').map((x) => ({ id: x.id, label: x.label, text: x.text })),
    weaknesses: [...list.filter((x) => x.status === 'bad'), ...list.filter((x) => x.status === 'warn')].map((x) => ({ id: x.id, label: x.label, status: x.status, text: x.text })),
  };
}

/** Piotroski's nine yes/no questions about the last business year; null for banks and insurers. */
function fscore(d, a) {
  const [y, p, q] = a.years || [];
  if (d.financial || !y || !p || !(y.assets > 0) || !(p.assets > 0)) return null;
  const base = (r, b) => (b?.assets > 0 ? b.assets : r.assets);
  const roa = (r, b) => (ok(r.netIncome) ? r.netIncome / base(r, b) : undefined);
  const turn = (r, b) => (ok(r.revenue) ? r.revenue / base(r, b) : undefined);
  const cmp = (x, z, better) => (ok(x) && ok(z) ? better(x, z) : null);
  const more = (x, z) => x > z, less = (x, z) => x <= z;
  const items = [
    ['Gewinn im letzten Geschäftsjahr', ok(y.netIncome) ? y.netIncome > 0 : null],
    ['Operativer Cashflow positiv', ok(y.ocf) ? y.ocf > 0 : null],
    ['Gesamtkapitalrendite gestiegen', cmp(roa(y, p), roa(p, q), more)],
    ['Cashflow höher als der Gewinn', cmp(y.ocf, y.netIncome, more)],
    ['Verschuldungsgrad nicht gestiegen', cmp(ok(y.debt) ? y.debt / y.assets : undefined, ok(p.debt) ? p.debt / p.assets : undefined, less)],
    ['Zahlungsfähigkeit gestiegen', cmp(y.currentRatio, p.currentRatio, more)],
    ['Keine neuen Aktien', cmp(y.shares, p.shares, (x, z) => x <= z * 1.002)],
    ['Bruttomarge gestiegen', cmp(y.grossMargin, p.grossMargin, more)],
    ['Kapitalumschlag gestiegen', cmp(turn(y, p), turn(p, q), more)],
  ].map(([label, v]) => ({ label, ok: v }));
  const known = items.filter((x) => x.ok !== null);
  if (known.length < 7) return null;
  return { score: known.filter((x) => x.ok).length, max: known.length, year: y.label, items };
}

// ------------------------------------------------------------------ own criteria

/** Starting set: strong, growing on its own, sold off, not expensive. */
const DEFAULT_CRITERIA = [
  { figure: 'revenueGrowth5', op: '>=', value: 8 },
  { figure: 'revenueGrowth', op: '>=', value: 5 },
  { figure: 'acquired', op: '<=', value: 15 },
  { figure: 'roic', op: '>=', value: 12 },
  { figure: 'fcfMargin', op: '>=', value: 10 },
  { figure: 'leverage', op: '<=', value: 2 },
  { figure: 'fromHigh', op: '<=', value: -15 },
  { figure: 'rank', op: '<=', value: 50 },
];

function cleanCriteria(list) {
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    const value = Number(c?.value);
    if (!FIGURES[c?.figure] || !ok(value)) continue;
    out.push({ figure: c.figure, op: c.op === '<=' ? '<=' : '>=', value });
  }
  return out.slice(0, 20);
}

/** @returns {{pass:number, known:number, total:number, items}} `ok` null = no figure */
function criteria(figures, list) {
  const items = cleanCriteria(list).map((c) => {
    const v = figures?.[c.figure];
    return { ...c, label: FIGURES[c.figure].label, actual: v, ok: ok(v) ? (c.op === '>=' ? v >= c.value : v <= c.value) : null };
  });
  return { pass: items.filter((x) => x.ok).length, known: items.filter((x) => x.ok !== null).length, total: items.length, items };
}

// ------------------------------------------------------------------ then and now

const SNAPSHOT = ['price', 'revenue', 'revenueGrowth', 'grossMargin', 'operatingMargin', 'fcfMargin', 'roic', 'roe', 'leverage', 'eps', 'pe', 'peForward', 'evs', 'pb', 'fcfYield', 'rank', 'implied', 'estGrowth', 'revision', 'fromHigh'];

/** The figures a journal entry keeps. */
function snapshot(figures, meta = {}) {
  const m = {};
  for (const k of SNAPSHOT) if (ok(figures?.[k])) m[k] = figures[k];
  return Object.keys(m).length ? { day: meta.day || new Date().toISOString().slice(0, 10), currency: meta.currency || '', quote: meta.quote || '', end: meta.end || '', m } : null;
}

/** Then against now; `better` follows the direction of the figure, null = neutral or unchanged. */
function compareSnapshots(old, figures) {
  if (!old?.m || !figures) return [];
  return SNAPSHOT.filter((k) => ok(old.m[k]) && ok(figures[k])).map((k) => {
    const f = FIGURES[k], a = old.m[k], b = figures[k];
    const rel = f.unit === '%' || f.unit === 'rank' ? b - a : a !== 0 ? (b / a - 1) * 100 : 0;
    const small = f.unit === '%' ? 0.5 : f.unit === 'rank' ? 5 : 2;
    return { id: k, label: f.short || f.label, then: a, now: b, delta: rel, unit: f.unit === '%' ? 'pp' : f.unit === 'rank' ? 'rank' : '%', better: Math.abs(rel) < small || !f.dir ? null : rel > 0 === f.dir > 0 };
  });
}

module.exports = { figureMeta, FIGURES, SECTIONS, RULES, limitText, DEFAULT_CRITERIA, SNAPSHOT, flat, show, check, fscore, criteria, cleanCriteria, snapshot, compareSnapshots };
