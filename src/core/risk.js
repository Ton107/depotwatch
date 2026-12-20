'use strict';
/**
 * Risk figures from daily closes, the risk class (1–5) of an instrument and simple stress tests.
 *
 * The risk class follows the idea of the European SRRI scale (classes by annualized
 * volatility), but with bands that tell typical equity investments apart: broad ETFs land in
 * class 1, solid single stocks in 2, growth stocks in 3, very volatile stocks in 4, crypto and
 * leveraged products in 5.
 */
const TRADING_DAYS = 252;

const CLASSES = {
  1: { name: 'Basis', short: 'Basis', text: 'Breit gestreut und vergleichsweise ruhig: Welt- und Index-ETFs, Anleihen, Geldmarkt.' },
  2: { name: 'Kern', short: 'Kern', text: 'Solide Einzelwerte und Branchen-ETFs mit mittlerer Schwankung.' },
  3: { name: 'Wachstum', short: 'Wachstum', text: 'Wachstums- und Zykluswerte, die deutlich schwanken.' },
  4: { name: 'Offensiv', short: 'Offensiv', text: 'Stark schwankende Werte, Rückgänge um die Hälfte sind möglich.' },
  5: { name: 'Spekulativ', short: 'Spekulativ', text: 'Krypto, Hebelprodukte und extrem schwankende Werte. Totalverlust möglich.' },
};
const CLASS_IDS = [1, 2, 3, 4, 5];

// upper limits of annualized volatility for classes 1–4; anything above is class 5
const VOL_BANDS = [0.17, 0.27, 0.40, 0.60];

const BROAD = /(world|all[- ]?world|acwi|global|s&p ?500|sp ?500|msci usa|stoxx ?(europe )?600|msci europe|euro ?stoxx ?50|ftse ?all|total (stock )?market|\bdax\b|nasdaq[- ]?100|emerging markets|em imi|core msci|developed)/i;
const BOND = /(bond|anleihe|treasury|govt|government|aggregate|geldmarkt|money market|overnight|€str|\bestr\b|ultrashort|short duration|pfandbrief|inflation linked)/i;
const LEVER = /(leverag|\b[23]x\b|daily \d+x|turbo|knock[- ]?out|hebel|\bshort\b|faktor|factor \d)/i;

/** Simple daily returns of a [[day, close], ...] series (weekend days are skipped for non-crypto). */
function returns(series, { skipWeekends = false } = {}) {
  const out = [];
  let prev;
  for (const [day, v] of series || []) {
    if (!(v > 0)) continue;
    if (skipWeekends) {
      const wd = new Date(day + 'T12:00:00Z').getUTCDay();
      if (wd === 0 || wd === 6) continue;
    }
    if (prev !== undefined) out.push({ day, r: v / prev - 1 });
    prev = v;
  }
  return out;
}

function stdev(xs) {
  if (xs.length < 2) return NaN;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

/** Annualized volatility; NaN with fewer than 20 returns. */
function volatility(rets, perYear = TRADING_DAYS) {
  const xs = rets.map((x) => (typeof x === 'number' ? x : x.r));
  if (xs.length < 20) return NaN;
  return stdev(xs) * Math.sqrt(perYear);
}

/** Largest fall from a previous high, and where the series stands against its high now. */
function drawdown(series) {
  let peak = -Infinity, peakDay = null, max = 0, maxPeakDay = null, troughDay = null;
  for (const [day, v] of series || []) {
    if (!(v > 0)) continue;
    if (v > peak) { peak = v; peakDay = day; }
    const dd = v / peak - 1;
    if (dd < max) { max = dd; maxPeakDay = peakDay; troughDay = day; }
  }
  const last = (series || []).filter((x) => x[1] > 0).slice(-1)[0];
  return { max, peakDay: maxPeakDay, troughDay, current: last && peak > 0 ? last[1] / peak - 1 : 0, high: Number.isFinite(peak) ? peak : undefined };
}

/** Beta and correlation of A against B from daily returns on common days (needs 30 of them). */
function betaCorr(seriesA, seriesB) {
  const ra = new Map(returns(seriesA).map((x) => [x.day, x.r]));
  const pairs = [];
  for (const { day, r } of returns(seriesB)) if (ra.has(day)) pairs.push([ra.get(day), r]);
  if (pairs.length < 30) return { beta: NaN, corr: NaN, n: pairs.length };
  const ma = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
  const mb = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
  let cov = 0, va = 0, vb = 0;
  for (const [a, b] of pairs) { cov += (a - ma) * (b - mb); va += (a - ma) ** 2; vb += (b - mb) ** 2; }
  return { beta: vb ? cov / vb : NaN, corr: va && vb ? cov / Math.sqrt(va * vb) : NaN, n: pairs.length };
}

/** Change over the last n trading days of a series (e.g. "−12 % in 5 Tagen"). */
function changeOver(series, n) {
  const s = (series || []).filter((x) => x[1] > 0);
  if (s.length <= n) return NaN;
  return s[s.length - 1][1] / s[s.length - 1 - n][1] - 1;
}

const pctTxt = (v) => `${v < 0 ? '−' : ''}${Math.round(Math.abs(v) * 100)} %`;

/**
 * Risk class of one instrument.
 * @param {{assetClass?: string, name?: string, vol?: number, mdd?: number}} p
 * @returns {{cls: number, reason: string, basis: 'data'|'type'}}
 */
function classify({ assetClass = 'OTHER', name = '', vol, mdd } = {}) {
  const n = String(name || '');
  const parts = [];
  let cls;
  let basis = 'data';
  if (assetClass === 'DERIVATIVE') return { cls: 5, reason: 'Hebelprodukt: Totalverlust möglich → 5 Spekulativ', basis: 'type' };
  if (assetClass === 'FUND' && LEVER.test(n)) return { cls: 5, reason: 'Gehebelter oder Short-ETF → 5 Spekulativ', basis: 'type' };

  if (Number.isFinite(vol)) {
    cls = 1 + VOL_BANDS.filter((b) => vol >= b).length;
    parts.push(`Schwankung 1 Jahr ${pctTxt(vol)}`);
    if (Number.isFinite(mdd) && mdd < -0.005) parts.push(`größter Rückgang ${pctTxt(mdd)}`);
    if (Number.isFinite(mdd) && mdd <= -0.5 && cls < 5) { cls += 1; parts.push('Rückgang über 50 %: eine Klasse höher'); }
  } else {
    basis = 'type';
    if (assetClass === 'CRYPTO') cls = 5;
    else if (assetClass === 'BOND' || (assetClass === 'FUND' && BOND.test(n))) cls = 1;
    else if (assetClass === 'FUND') cls = BROAD.test(n) ? 1 : 2;
    else if (assetClass === 'STOCK') cls = 2;
    else cls = 3;
    parts.push('vorläufig nach Art des Wertpapiers, Kursdaten fehlen noch');
  }

  // floors and caps by type
  if (assetClass === 'CRYPTO' && cls < 5) { cls = 5; parts.push('Kryptowährung: kein Cashflow, extreme Schwankungen'); }
  if (assetClass === 'STOCK' && cls < 2) { cls = 2; parts.push('Einzelaktie: mindestens Klasse 2'); }
  if (assetClass === 'FUND' && BROAD.test(n) && basis === 'data' && cls === 2 && vol < 0.2) { cls = 1; parts.push('breit gestreuter Index-ETF'); }
  return { cls, reason: `${parts.join(' · ')} → ${cls} ${CLASSES[cls].name}`, basis };
}

/**
 * Risk figures of the portfolio from the history points (time-weighted index, benchmark index).
 * Weekend days are skipped so the annualization with 252 trading days fits.
 */
function portfolioRisk(points, { days } = {}) {
  let pts = (points || []).filter((p) => p.value > 0);
  if (days) {
    const from = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
    pts = pts.filter((p) => p.day >= from);
  }
  const idx = pts.map((p) => [p.day, 1 + p.twr]);
  const bIdx = pts.filter((p) => p.benchTwr !== undefined).map((p) => [p.day, 1 + p.benchTwr]);
  const r = returns(idx, { skipWeekends: true });
  const br = returns(bIdx, { skipWeekends: true });
  const dd = drawdown(idx);
  const bdd = drawdown(bIdx);
  const sorted = r.slice().sort((a, b) => a.r - b.r);
  const bc = betaCorr(idx.filter(([d]) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w !== 0 && w !== 6; }), bIdx.filter(([d]) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w !== 0 && w !== 6; }));
  return {
    from: pts[0]?.day, to: pts[pts.length - 1]?.day, days: r.length,
    vol: volatility(r), benchVol: volatility(br),
    maxDrawdown: dd.max, drawdownFrom: dd.peakDay, drawdownTo: dd.troughDay, currentDrawdown: dd.current,
    benchMaxDrawdown: bIdx.length ? bdd.max : undefined,
    worstDay: sorted[0] ? { day: sorted[0].day, r: sorted[0].r } : null,
    bestDay: sorted.length ? { day: sorted[sorted.length - 1].day, r: sorted[sorted.length - 1].r } : null,
    beta: bc.beta, corr: bc.corr,
  };
}

/** Share of an instrument's value that moves with the US dollar (rough, for the stress test). */
function usdShare(row) {
  if (/^USD$/i.test(row.quoteCurrency || '')) return 1;
  if (row.assetClass === 'CRYPTO') return 0;
  const n = String(row.name || '');
  if (row.assetClass === 'FUND') {
    if (/s&p ?500|sp ?500|nasdaq|msci usa|\busa\b|u\.s\./i.test(n)) return 0.95;
    if (/world|acwi|all[- ]?world|global|developed/i.test(n)) return 0.7;
  }
  return 0;
}

const DEFAULT_BETA = { FUND: 1, STOCK: 1.1, CRYPTO: 1.6, DERIVATIVE: 3, BOND: 0.1, OTHER: 1 };

/**
 * Rough stress tests. Rows: {key, name, value, assetClass, quoteCurrency, beta, cls}.
 * Returns the estimated loss of each scenario in the base currency.
 */
function stressTest(rows, opts = {}) {
  const o = { market: -0.2, usd: -0.1, crypto: -0.5, top: -0.3, speculative: -0.4, ...opts };
  const total = rows.reduce((a, r) => a + (r.value || 0), 0);
  const beta = (r) => (Number.isFinite(r.beta) && r.beta > 0 && r.beta < 4 ? r.beta : DEFAULT_BETA[r.assetClass] ?? 1);
  const make = (id, title, text, parts) => {
    const loss = parts.reduce((a, p) => a + p.loss, 0);
    return { id, title, text, loss, pct: total ? (loss / total) * 100 : 0, after: total + loss, detail: parts.filter((p) => p.loss).sort((a, b) => a.loss - b.loss).slice(0, 4) };
  };
  const fx = 1 / (1 - o.usd) - 1; // euro +10 % against the dollar: dollar assets lose about 9 % in euro (negative)
  const top = rows.slice().sort((a, b) => b.value - a.value)[0];
  return [
    make('market', `Aktienmarkt ${Math.round(o.market * 100)} %`, 'Jede Position fällt mit ihrem Beta zum Vergleichsindex: Werte, die stärker schwanken als der Markt, fallen stärker.',
      rows.map((r) => ({ key: r.key, name: r.name, loss: r.value * Math.max(-1, beta(r) * o.market) }))),
    make('usd', `US-Dollar ${Math.round(o.usd * 100)} % zum Euro`, 'Trifft in Dollar notierte Werte voll und Welt-ETFs zu etwa 70 %, weil sie größtenteils US-Aktien halten.',
      rows.map((r) => ({ key: r.key, name: r.name, loss: r.value * usdShare(r) * fx }))),
    make('crypto', `Krypto ${Math.round(o.crypto * 100)} %`, 'Kryptowährungen sind schon mehrfach um mehr als die Hälfte gefallen.',
      rows.filter((r) => r.assetClass === 'CRYPTO').map((r) => ({ key: r.key, name: r.name, loss: r.value * o.crypto }))),
    make('top', `Größte Position ${Math.round(o.top * 100)} %`, top ? `Was passiert, wenn ${top.name} um ein Drittel einbricht, etwa nach einer Gewinnwarnung.` : '',
      top ? [{ key: top.key, name: top.name, loss: top.value * o.top }] : []),
    make('speculative', `Klassen 4 und 5 ${Math.round(o.speculative * 100)} %`, 'Offensive und spekulative Werte fallen gemeinsam, zum Beispiel wenn Anleger risikoscheu werden.',
      rows.filter((r) => r.cls >= 4).map((r) => ({ key: r.key, name: r.name, loss: r.value * o.speculative }))),
  ];
}

module.exports = { CLASSES, CLASS_IDS, VOL_BANDS, returns, volatility, drawdown, betaCorr, changeOver, classify, portfolioRisk, stressTest, usdShare };
