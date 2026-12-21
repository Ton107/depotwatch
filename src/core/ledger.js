'use strict';
/**
 * Turns the transaction list into positions, cost basis and income figures.
 *
 * Two cost methods are tracked side by side:
 *  - average cost ("Ø Einstand"), what brokers show in the app and what the UI uses for P/L
 *  - FIFO lots, which German tax law uses for realized gains (§ 20 Abs. 4 EStG) and which
 *    the benchmark comparison needs (each lot has its own purchase date)
 */
const { cashEffect } = require('./model');

const EPS = 1e-7;
const year = (iso) => iso.slice(0, 4);
const day = (iso) => iso.slice(0, 10);

function emptyYear() {
  return {
    realized: 0,                       // average-cost method, all asset classes
    realizedFifo: { STOCK: 0, FUND: 0, CRYPTO: 0, DERIVATIVE: 0, BOND: 0, OTHER: 0 },
    cryptoShortTerm: 0,                // FIFO crypto gains held <= 1 year (private sale, § 23 EStG)
    cryptoLongTerm: 0,
    dividends: 0, interest: 0, taxPaid: 0, taxRefund: 0, fees: 0,
    deposits: 0, withdrawals: 0, buys: 0, sells: 0,
  };
}

function newPosition(tx) {
  return {
    key: tx.key, isin: tx.isin, name: tx.name, assetClass: tx.assetClass,
    shares: 0, cost: 0, realized: 0, realizedFifo: 0, dividends: 0, fees: 0,
    invested: 0, proceeds: 0,
    firstBuy: null, lastActivity: null, lots: [], trades: [],
  };
}

/**
 * @param {object[]} transactions normalized, any order
 * @param {{includeFees?: boolean, account?: string}} opts
 */
function buildLedger(transactions, opts = {}) {
  const includeFees = opts.includeFees !== false;
  const txs = transactions
    .filter((t) => !opts.account || t.account === opts.account)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const positions = new Map();
  const years = {};
  const flows = new Map(); // day -> net money moved into securities
  const warnings = [];
  let cash = 0;
  const Y = (iso) => (years[year(iso)] ||= emptyYear());
  const addFlow = (iso, v) => flows.set(day(iso), (flows.get(day(iso)) || 0) + v);

  for (const tx of txs) {
    cash += cashEffect(tx);
    const y = Y(tx.date);
    if (tx.tax > 0) y.taxPaid += tx.tax; else if (tx.tax < 0) y.taxRefund += -tx.tax;
    y.fees += tx.fee;

    if (['BUY', 'SELL', 'TRANSFER_IN', 'TRANSFER_OUT', 'DIVIDEND'].includes(tx.type) && tx.key) {
      if (!positions.has(tx.key)) positions.set(tx.key, newPosition(tx));
    }
    const p = tx.key ? positions.get(tx.key) : null;
    if (p) {
      if (tx.name && (!p.name || tx.type === 'BUY')) p.name = tx.name;
      if (tx.isin && !p.isin) p.isin = tx.isin;
      if (tx.assetClass && tx.assetClass !== 'OTHER') p.assetClass = tx.assetClass;
      p.lastActivity = tx.date;
      p.fees += tx.fee;
    }

    switch (tx.type) {
      case 'BUY':
      case 'TRANSFER_IN': {
        const cost = tx.amount + (includeFees ? tx.fee : 0) || tx.shares * tx.price;
        if (tx.type === 'TRANSFER_IN' && !cost) warnings.push(`${p.name || p.key}: Einlieferung ohne Einstandskurs, Gewinn seit Kauf ist für diese Stücke unbekannt.`);
        p.shares += tx.shares;
        p.cost += cost;
        p.invested += cost;
        p.lots.push({ date: tx.date, shares: tx.shares, costPerShare: tx.shares ? cost / tx.shares : 0, ...(tx.type === 'TRANSFER_IN' ? { moved: true } : {}) });
        p.firstBuy ||= tx.date;
        p.trades.push({ id: tx.id, date: tx.date, type: tx.type, shares: tx.shares, price: tx.price, amount: tx.amount, fee: tx.fee });
        if (tx.type === 'BUY') { y.buys += tx.amount + tx.fee; addFlow(tx.date, tx.amount + tx.fee); }
        break;
      }
      case 'SELL':
      case 'TRANSFER_OUT': {
        let shares = tx.shares;
        if (shares > p.shares + EPS) {
          warnings.push(`${p.name || p.key}: am ${day(tx.date)} ${round(shares)} Stück verkauft, aber nur ${round(p.shares)} im Bestand. Fehlen frühere Buchungen?`);
          shares = p.shares;
        }
        const avg = p.shares > EPS ? p.cost / p.shares : 0;
        const proceeds = tx.type === 'SELL' ? tx.amount - (includeFees ? tx.fee : 0) : 0;
        // FIFO
        let left = shares, fifoCost = 0, shortCost = 0, shortShares = 0;
        while (left > EPS && p.lots.length) {
          const lot = p.lots[0];
          const take = Math.min(left, lot.shares);
          fifoCost += take * lot.costPerShare;
          const held = (new Date(tx.date) - new Date(lot.date)) / 864e5;
          if (held <= 365) { shortCost += take * lot.costPerShare; shortShares += take; }
          lot.shares -= take; left -= take;
          if (lot.shares <= EPS) p.lots.shift();
        }
        const avgCostOut = avg * shares;
        p.shares -= shares; p.cost -= avgCostOut;
        if (p.shares <= EPS) { p.shares = 0; p.cost = 0; p.lots = []; }
        p.trades.push({ id: tx.id, date: tx.date, type: tx.type, shares: tx.shares, price: tx.price, amount: tx.amount, fee: tx.fee });
        if (tx.type === 'SELL') {
          const gain = proceeds - avgCostOut;
          const gainFifo = proceeds - fifoCost;
          p.realized += gain; p.realizedFifo += gainFifo; p.proceeds += proceeds;
          y.realized += gain;
          y.realizedFifo[p.assetClass || 'OTHER'] = (y.realizedFifo[p.assetClass || 'OTHER'] || 0) + gainFifo;
          if (p.assetClass === 'CRYPTO' && shares > 0) {
            const shortProceeds = proceeds * (shortShares / shares);
            y.cryptoShortTerm += shortProceeds - shortCost;
            y.cryptoLongTerm += (proceeds - shortProceeds) - (fifoCost - shortCost);
          }
          y.sells += tx.amount - tx.fee;
          addFlow(tx.date, -(tx.amount - tx.fee));
        }
        break;
      }
      case 'DIVIDEND':
        if (p) p.dividends += tx.amount;
        y.dividends += tx.amount;
        break;
      case 'INTEREST': y.interest += tx.amount; break;
      case 'DEPOSIT': y.deposits += tx.amount; break;
      case 'WITHDRAWAL': y.withdrawals += tx.amount; break;
      case 'FEE': y.fees += tx.amount; break;
      case 'TAX': y.taxPaid += tx.amount; break;
      case 'TAX_REFUND': y.taxRefund += tx.amount; break;
      default: break;
    }
  }

  const all = [...positions.values()].map((p) => ({
    ...p,
    avgCost: p.shares > EPS ? p.cost / p.shares : 0,
    lots: p.lots.map((l) => ({ ...l })),
  }));
  const open = all.filter((p) => p.shares > EPS);
  const closed = all.filter((p) => p.shares <= EPS && p.trades.some((t) => t.type === 'SELL' || t.type === 'TRANSFER_OUT'));
  const totals = Object.values(years).reduce((a, y) => {
    for (const k of ['realized', 'dividends', 'interest', 'taxPaid', 'taxRefund', 'fees', 'deposits', 'withdrawals']) a[k] += y[k];
    return a;
  }, { realized: 0, dividends: 0, interest: 0, taxPaid: 0, taxRefund: 0, fees: 0, deposits: 0, withdrawals: 0 });

  return {
    positions: all, open, closed, years, totals,
    cash: Math.round(cash * 100) / 100,
    flows: [...flows.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, v]) => ({ day: d, amount: v })),
    firstDate: txs[0]?.date || null,
    warnings: [...new Set(warnings)],
  };
}

function round(v) { return Math.round(v * 1e6) / 1e6; }

/** Shares held of each instrument at the end of each day that has a trade. */
function holdingsTimeline(transactions) {
  const txs = transactions.filter((t) => ['BUY', 'SELL', 'TRANSFER_IN', 'TRANSFER_OUT'].includes(t.type))
    .slice().sort((a, b) => a.date.localeCompare(b.date));
  const shares = {};
  const steps = [];
  for (const t of txs) {
    const sign = t.type === 'BUY' || t.type === 'TRANSFER_IN' ? 1 : -1;
    shares[t.key] = Math.max(0, (shares[t.key] || 0) + sign * t.shares);
    if (shares[t.key] < EPS) shares[t.key] = 0;
    const d = day(t.date);
    if (steps.length && steps[steps.length - 1].day === d) steps[steps.length - 1].shares = { ...shares };
    else steps.push({ day: d, shares: { ...shares } });
  }
  return steps;
}

module.exports = { buildLedger, holdingsTimeline, EPS };
