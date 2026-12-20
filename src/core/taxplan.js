'use strict';
/**
 * Year-end tax planning for German investors (estimate, not tax advice):
 *  - "Freibetrag nutzen": realize gains up to the unused saver's allowance and buy back,
 *    which raises the cost basis without paying tax. FIFO decides which lots are sold.
 *  - Crypto: which units are tax-free because they were held for more than a year.
 *  - Losses that could offset taxable gains (stock losses only against stock gains).
 */
const DAY = 864e5;
const TAXABLE = new Set(['STOCK', 'FUND', 'BOND', 'OTHER']);

/**
 * Shares to sell (oldest lots first) until the taxable gain reaches `target`.
 * Returns the best achievable result if the target cannot be reached.
 */
function sharesForGain(lots, price, factor, target) {
  let shares = 0, gain = 0, taxable = 0, best = { shares: 0, gain: 0, taxable: 0, lots: 0 };
  let used = 0;
  for (const lot of lots) {
    const g = price - lot.costPerShare;
    const tps = g * factor;
    used++;
    if (tps > 0 && taxable + lot.shares * tps >= target) {
      const need = (target - taxable) / tps;
      return { shares: shares + need, gain: gain + need * g, taxable: target, lots: used, reached: true };
    }
    shares += lot.shares; gain += lot.shares * g; taxable += lot.shares * tps;
    if (taxable > best.taxable) best = { shares, gain, taxable, lots: used };
  }
  return { ...best, reached: false };
}

/**
 * @param {object} p
 * @param {object[]} p.positions  open positions {key, name, assetClass, lots:[{date, shares, costPerShare}]}
 * @param {object}   p.priceNow   key -> price in base currency
 * @param {number}   p.remaining  unused allowance this year (taxable amount)
 * @param {number}   [p.exemption] partial exemption for equity funds (0.3)
 * @param {number}   [p.feePerTrade]
 * @param {number}   [p.now]
 */
function harvestPlan({ positions, priceNow, remaining, exemption = 0.3, feePerTrade = 1, now = Date.now() }) {
  let left = Math.max(0, remaining || 0);
  const candidates = [];
  for (const p of positions) {
    if (!TAXABLE.has(p.assetClass)) continue;
    const price = priceNow[p.key];
    if (!(price > 0) || !p.lots?.length) continue;
    const factor = p.assetClass === 'FUND' ? 1 - exemption : 1;
    const all = sharesForGain(p.lots, price, factor, Infinity);
    if (all.taxable > 1) candidates.push({ p, price, factor, max: all.taxable });
  }
  candidates.sort((a, b) => b.max - a.max);
  const suggestions = [];
  for (const c of candidates) {
    if (left < 5) break;
    const r = sharesForGain(c.p.lots, c.price, c.factor, Math.min(left, c.max));
    if (r.taxable < 5) continue;
    left -= r.taxable;
    suggestions.push({
      key: c.p.key, name: c.p.name, assetClass: c.p.assetClass,
      shares: r.shares, wholeShares: Math.floor(r.shares + 1e-9), value: r.shares * c.price,
      gain: r.gain, taxable: r.taxable, fundExemption: c.p.assetClass === 'FUND',
      oldestLot: c.p.lots[0]?.date?.slice(0, 10),
    });
  }

  const crypto = [];
  for (const p of positions.filter((x) => x.assetClass === 'CRYPTO' && x.lots?.length)) {
    const price = priceNow[p.key];
    let free = 0;
    let next = null;
    for (const lot of p.lots) {
      const freeAt = Date.parse(lot.date) + 365 * DAY + DAY;
      if (freeAt <= now) free += lot.shares;
      else if (!next || freeAt < next.at) next = { at: freeAt, day: new Date(freeAt).toISOString().slice(0, 10), shares: lot.shares, gain: price > 0 ? lot.shares * (price - lot.costPerShare) : undefined };
    }
    const shortGain = price > 0 ? p.lots.filter((l) => Date.parse(l.date) + 366 * DAY > now).reduce((a, l) => a + l.shares * (price - l.costPerShare), 0) : undefined;
    crypto.push({ key: p.key, name: p.name, freeShares: free, freeValue: price > 0 ? free * price : undefined, next, shortGain });
  }

  const losses = [];
  for (const p of positions) {
    if (!TAXABLE.has(p.assetClass)) continue;
    const price = priceNow[p.key];
    if (!(price > 0)) continue;
    const factor = p.assetClass === 'FUND' ? 1 - exemption : 1;
    const loss = p.lots.reduce((a, l) => a + l.shares * (price - l.costPerShare), 0) * factor;
    if (loss < -5) losses.push({ key: p.key, name: p.name, loss, stockPot: p.assetClass === 'STOCK' });
  }
  losses.sort((a, b) => a.loss - b.loss);

  const totalTaxable = suggestions.reduce((a, s) => a + s.taxable, 0);
  return {
    remaining: Math.max(0, remaining || 0), totalTaxable, leftAfter: Math.max(0, left),
    fees: suggestions.length * 2 * feePerTrade, suggestions, crypto, losses,
  };
}

module.exports = { harvestPlan, sharesForGain };
