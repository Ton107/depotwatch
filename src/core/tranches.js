'use strict';
/**
 * Tranche plans: build a position step by step instead of all at once.
 * A plan has a budget (base currency) split into tranches that trigger either at price levels
 * (each a fixed percentage lower, in the instrument's quote currency) or at dates.
 * Imported purchases fill the tranches in order.
 */
const DAY = 864e5;
const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Price marks people can type into an order: two decimals, more only for prices below 1. */
const roundPrice = (v) => {
  if (!(v > 0)) return 0;
  const d = v >= 1 ? 2 : Math.min(8, 3 - Math.floor(Math.log10(v)));
  return Math.round(v * 10 ** d) / 10 ** d;
};

/**
 * @param {object} p
 * @param {number} p.budget       total amount in the base currency
 * @param {number} p.count        number of tranches (1–10)
 * @param {'price'|'time'} p.mode
 * @param {number} [p.stepPct]    price mode: each tranche this many percent lower
 * @param {number} [p.startPrice] price mode: level of the first tranche (quote currency)
 * @param {number} [p.intervalDays] time mode: days between tranches
 * @param {string} [p.startDay]   time mode: date of the first tranche
 */
function makeTranches({ budget, count, mode = 'price', stepPct = 8, startPrice, intervalDays = 30, startDay }) {
  const n = Math.max(1, Math.min(10, Math.round(Number(count) || 1)));
  const B = Math.max(0, Number(budget) || 0);
  const each = Math.floor((B / n) * 100) / 100;
  const out = [];
  for (let i = 0; i < n; i++) {
    const amount = i === n - 1 ? Math.round((B - each * (n - 1)) * 100) / 100 : each;
    const t = { n: i + 1, amount };
    if (mode === 'time') t.day = dayKey(Date.parse((startDay || dayKey(Date.now())) + 'T12:00:00Z') + i * (Number(intervalDays) || 30) * DAY);
    else t.level = roundPrice((Number(startPrice) || 0) * Math.pow(1 - (Number(stepPct) || 0) / 100, i));
    out.push(t);
  }
  return out;
}

/**
 * Matches purchases made since the plan was created to its tranches, in order.
 * @param {object} plan     {createdAt, tranches}
 * @param {object[]} buys   [{id, date, amount, price, shares}] of the plan's instrument
 */
function planProgress(plan, buys) {
  const since = (plan.createdAt || '').slice(0, 10);
  const list = buys.filter((b) => b.date.slice(0, 10) >= since).sort((a, b) => a.date.localeCompare(b.date));
  const tranches = plan.tranches.map((t) => ({ ...t, done: Boolean(t.manualDone) }));
  let i = 0;
  for (const b of list) {
    while (i < tranches.length && tranches[i].done && !tranches[i].tx) i++;
    if (i >= tranches.length) break;
    tranches[i] = { ...tranches[i], done: true, tx: { id: b.id, date: b.date, amount: b.amount, price: b.price, shares: b.shares } };
    i++;
  }
  const done = tranches.filter((t) => t.done);
  const invested = done.reduce((a, t) => a + (t.tx?.amount ?? t.amount), 0);
  const shares = done.reduce((a, t) => a + (t.tx?.shares || 0), 0);
  return {
    tranches, doneCount: done.length, total: tranches.length, invested,
    budget: tranches.reduce((a, t) => a + t.amount, 0),
    avgPrice: shares ? done.reduce((a, t) => a + (t.tx?.amount || 0), 0) / shares : undefined,
    next: tranches.find((t) => !t.done) || null,
    complete: done.length === tranches.length,
  };
}

/** Is the next tranche reached? distancePct > 0 means the price is still above the level. */
function nextStatus(plan, progress, priceLocal, today = dayKey(Date.now())) {
  const t = progress.next;
  if (!t) return { reached: false, done: true };
  if (plan.mode === 'time') return { reached: t.day <= today, day: t.day, tranche: t.n };
  if (!(priceLocal > 0) || !(t.level > 0)) return { reached: false, tranche: t.n };
  const distancePct = (priceLocal / t.level - 1) * 100;
  return { reached: distancePct <= 0, distancePct, level: t.level, tranche: t.n };
}

module.exports = { makeTranches, planProgress, nextStatus, roundPrice };
