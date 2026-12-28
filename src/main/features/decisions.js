'use strict';
/**
 * Engine methods for decisions: the rule check before a purchase or sale, tranche plans
 * with their notifications, and buy marks on watchlist entries.
 * Mixed into Engine.prototype.
 */
const C = require('../../core/checks');
const TR = require('../../core/tranches');
const TD = require('../../core/trade');
const R = require('../../core/risk');
const T = require('../../core/targets');
const cal = require('../../core/calendar');
const { estimateYear } = require('../../core/tax');
const { toBase } = require('../../core/fx');

const DAY = 864e5;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const daysUntil = (ms) => {
  const a = new Date(ms); const b = new Date();
  return Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(b.getFullYear(), b.getMonth(), b.getDate())) / DAY);
};
const QUOTE_CLASS = { EQUITY: 'STOCK', ETF: 'FUND', MUTUALFUND: 'FUND', CRYPTOCURRENCY: 'CRYPTO' };

function taxRate(churchRate = 0) {
  const k = Number(churchRate) || 0;
  return (0.25 / (1 + 0.25 * k)) * (1 + 0.055 + k);
}

module.exports = {
  /**
   * @param {object} p {key?, symbol?, watchId?, side: 'buy'|'sell', amount?, shares?, reason?, trade?}
   *   trade: a swing trade {currency, entry, stop, target, shares, trigger}, checked by the trade rules
   */
  async decisionCheck({ key, symbol, watchId, side = 'buy', amount, shares, reason, trade } = {}) {
    const rows = this.positionRows();
    const total = rows.reduce((a, r) => a + r.value, 0);
    const w = watchId ? this.watchlist.find((x) => x.id === watchId) : null;
    if (!key && (symbol || w?.symbol)) key = Object.values(this.instruments).find((i) => i.symbol === (symbol || w.symbol) && this.ledger.open.some((p) => p.key === i.key))?.key;
    const row = key ? rows.find((r) => r.key === key) : null;
    const ins = key ? this.instruments[key] : null;
    const sym = ins?.symbol || symbol || w?.symbol;
    const name = row?.name || ins?.displayName || ins?.name || w?.name || sym || key;
    const base = this.base;
    const rules = { knifeDays: 5, knifeDropPct: 10, momentumPct: 15, earningsBlackoutDays: 5, minOrder: 100, fee: 1, ...this.settings.rules, maxPositionPct: this.settings.concentrationLimit, tolerance: Number(this.settings.targets?.tolerance) || 5 };

    let quote = sym ? this.quotes[sym] : undefined;
    if (!quote && sym) {
      try { quote = await this.svc.yahoo.chart(sym, '1d', '5m'); this.quotes[sym] = { ...quote, points: [], fetched: Date.now() }; } catch { quote = undefined; }
    }
    let price = row?.priced ? row.price : undefined;
    if (!Number.isFinite(price) && quote) price = toBase(quote.price, quote.currency, base, (pair) => this.rateOf(pair));
    let series = null;
    if (sym) { try { series = (await this.ensureDaily(sym, new Date(Date.now() - 380 * DAY).toISOString().slice(0, 10))).series; } catch { series = null; } }
    const yearSeries = series ? series.filter(([d]) => d >= new Date(Date.now() - 365 * DAY).toISOString().slice(0, 10)) : null;
    const changeN = series ? R.changeOver(series, rules.knifeDays || 5) : NaN;
    const fromHigh = yearSeries?.length ? R.drawdown(yearSeries).current : NaN;
    const er = sym ? this.earningsOf(sym) : null;
    const earningsDays = er?.next ? daysUntil(er.next) : NaN;
    const rad = key ? this.radar.list?.[key] : null;
    const subId = key || (sym ? `W:${sym}` : '');
    const th = subId ? this.theses[subId] : null;
    const thesis = { has: Boolean(th?.thesis?.trim() || w?.reason?.trim()), killCount: (th?.kill || []).length, conviction: th?.conviction };
    let cls;
    const assetClass = row?.assetClass || (key ? this.ledger.open.find((p) => p.key === key)?.assetClass : undefined)
      || QUOTE_CLASS[String(w?.quoteType || quote?.type || 'EQUITY').toUpperCase()] || 'STOCK';
    // the limit per single security does not apply to funds: a broad ETF is already spread out
    if (assetClass === 'FUND') rules.maxPositionPct = 0;
    if (key) cls = this.classOf(key);
    else {
      const vol = yearSeries && yearSeries.length > 60 ? R.volatility(R.returns(yearSeries, { skipWeekends: assetClass !== 'CRYPTO' }), assetClass === 'CRYPTO' ? 365 : 252) : undefined;
      cls = (w?.riskClass >= 1 && w.riskClass <= 5) ? w.riskClass : R.classify({ assetClass, name, vol, mdd: yearSeries ? R.drawdown(yearSeries).max : undefined }).cls;
    }
    const targets = T.normalizeTargets(this.settings.targets?.byClass);
    const classValue = rows.filter((r) => this.classOf(r.key) === cls).reduce((a, r) => a + r.value, 0);
    const plan = this.plans.find((p) => p.active !== false && (key && p.key ? p.key === key : p.symbol === sym));
    const pv = plan ? this.planView(plan) : null;

    // the accounts, if this is a stock and they are there within a few seconds
    let fund = null;
    if (side !== 'sell' && assetClass === 'STOCK' && subId) {
      const c = await Promise.race([this.insight(this.subject(subId)).catch(() => null), new Promise((ok) => { setTimeout(() => ok(null), 12e3).unref?.(); })]);
      if (c) fund = { good: c.check.good, total: c.check.total, warn: c.check.counts.warn, bad: c.check.counts.bad, weaknesses: c.check.weaknesses.map((w) => w.text), rank: c.figures.rank, valueText: c.sentences[0] || '', killed: Object.values(th?.autoKill?.results || {}).filter((x) => x.status === 'verletzt').map((x) => x.text).join(' ') };
    }

    let checks, facts, draft = null;
    if (side === 'sell') {
      const pos = this.ledger.open.find((p) => p.key === key);
      if (!pos) throw new Error('Diese Position ist nicht im Depot.');
      if (!Number.isFinite(price)) price = pos.avgCost;
      const sh = Math.min(pos.shares, Number(shares) > 0 ? Number(shares) : Number(amount) > 0 && price ? Number(amount) / price : pos.shares);
      let left = sh, fifoCost = 0, shortShares = 0;
      for (const lot of pos.lots) {
        if (left <= 1e-9) break;
        const take = Math.min(left, lot.shares);
        fifoCost += take * lot.costPerShare;
        if (Date.parse(lot.date) + 365 * DAY > Date.now()) shortShares += take;
        left -= take;
      }
      const proceeds = sh * price - (rules.fee ?? 1);
      const gain = proceeds - fifoCost;
      const factor = pos.assetClass === 'FUND' ? 1 - (this.settings.tax.equityFundExemption ?? 0.3) : 1;
      const taxableGain = Math.max(0, gain * factor);
      const year = String(new Date().getFullYear());
      const est = this.ledger.years[year] ? estimateYear(this.ledger.years[year], this.settings.tax) : null;
      const remaining = est ? est.remainingAllowance : Number(this.settings.tax.allowance) || 0;
      const taxable = pos.assetClass === 'CRYPTO' ? 0 : Math.max(0, taxableGain - remaining);
      const value = sh * price;
      const nextFree = pos.assetClass === 'CRYPTO' ? pos.lots.map((l) => Date.parse(l.date) + 366 * DAY).filter((t) => t > Date.now()).sort((a, b) => a - b)[0] : undefined;
      const ctx = {
        side, base, rules, reason, assetClass: pos.assetClass, thesis, radar: rad?.status, radarTitle: rad?.title,
        gain, taxableGain, remainingAllowance: remaining, taxEstimate: taxable * taxRate(this.settings.tax.churchRate),
        cryptoShortShares: pos.assetClass === 'CRYPTO' ? shortShares : 0, cryptoFreeDay: nextFree ? cal.localDay(nextFree) : undefined,
        earningsDays, weightNow: row?.weight || 0, weightAfter: total - value > 0 ? (((row?.value || 0) - value) / (total - value)) * 100 : 0,
        cls, classTarget: targets[cls], classPctAfter: total - value > 0 ? ((classValue - value) / (total - value)) * 100 : 0,
        trade: this._tradeForSale(key),
      };
      checks = C.sellChecks(ctx);
      facts = { shares: sh, value, gain, taxEstimate: ctx.taxEstimate, remainingAllowance: remaining };
    } else {
      if (trade) draft = await this.tradeDraft({ ...trade, key, symbol: sym, watchId });
      const amt = draft ? draft.plan.amount || 0 : Number(amount) > 0 ? Number(amount) : Number(shares) > 0 && price ? Number(shares) * price : 0;
      const valueNow = row?.value || 0;
      const lim = rules.maxPositionPct;
      const soon = cal.upcoming(this.calendar.events).filter((e) => e.kind !== 'earnings' && e.importance >= 3 && daysUntil(e.ts) <= 2)
        .map((e) => `${e.day.slice(8, 10)}.${e.day.slice(5, 7)}. ${e.title}`);
      const ctx = {
        side, base, rules, amount: amt, isNew: !row,
        weightNow: row?.weight || 0, weightAfter: total + amt ? ((valueNow + amt) / (total + amt)) * 100 : 100,
        maxAmount: lim > 0 && lim < 100 ? Math.max(0, ((lim / 100) * total - valueNow) / (1 - lim / 100)) : Infinity,
        cls, className: R.CLASSES[cls].name, classTarget: targets[cls], classPctAfter: total + amt ? ((classValue + amt) / (total + amt)) * 100 : 100,
        thesis, radar: rad?.status, radarTitle: rad?.title, earningsDays, changeN, fromHigh, assetClass, fund,
        fee: rules.fee ?? 1, cash: this.ledger.cash,
        plan: pv ? { complete: pv.complete, next: pv.next, status: pv.status } : null,
        macroSoon: soon,
        trade: draft ? TD.checks({ plan: draft.plan, rules: draft.rules, atr: draft.atr, zones: draft.zones, high: draft.high, trigger: trade.trigger, cur: draft.currency, base }) : null,
      };
      checks = C.buyChecks(ctx);
      facts = { amount: amt, shares: price ? amt / price : undefined, weightAfter: ctx.weightAfter, classPctAfter: ctx.classPctAfter, maxAmount: Number.isFinite(ctx.maxAmount) ? ctx.maxAmount : null };
    }
    return {
      side, key: key || null, symbol: sym || null, watchId: w?.id || null, name, base,
      price, priceLocal: quote?.price, currency: quote?.currency || base,
      cls, className: R.CLASSES[cls].name, checks, overall: C.overall(checks), facts, trade: draft,
      reasons: C.SELL_REASONS,
    };
  },

  /** Stores a checked decision as a journal entry. */
  saveDecision({ side, key, symbol, name, checks, note } = {}) {
    const list = (Array.isArray(checks) ? checks : []).slice(0, 20).map((c) => ({
      status: ['ok', 'info', 'warn', 'stop'].includes(c?.status) ? c.status : 'info',
      title: String(c?.title || '').slice(0, 200), detail: String(c?.detail || '').slice(0, 400),
    }));
    const text = C.summaryText(side === 'sell' ? 'sell' : 'buy', String(name || key || ''), list, note ? `Notiz: ${String(note).slice(0, 1500)}` : '');
    return this.addJournal({ key: key || (symbol ? `W:${symbol}` : ''), kind: 'decision', template: side === 'sell' ? 'check-sell' : 'check-buy', text });
  },

  // ------------------------------------------------------------------ tranche plans
  planBuys(plan) {
    const keys = plan.key ? [plan.key] : Object.values(this.instruments).filter((i) => i.symbol && i.symbol === plan.symbol).map((i) => i.key);
    return this.txs.filter((t) => t.type === 'BUY' && keys.includes(t.key) && (!this.settings.account || t.account === this.settings.account))
      .map((t) => ({ id: t.id, date: t.date, amount: t.amount + (t.fee || 0), price: t.price, shares: t.shares }));
  },

  planView(plan) {
    const prog = TR.planProgress(plan, this.planBuys(plan));
    const q = this.quotes[plan.symbol];
    return { ...plan, ...prog, status: TR.nextStatus(plan, prog, q?.price, cal.localDay()), price: q?.price, currency: q?.currency || plan.currency || '' };
  },

  plansView() {
    return this.plans.map((p) => this.planView(p));
  },

  async savePlan(p = {}) {
    const symbol = String(p.symbol || this.instruments[p.key]?.symbol || '').trim().toUpperCase();
    if (!symbol) throw new Error('Für einen Tranchenplan braucht die Position ein Kurssymbol.');
    const budget = Number(p.budget);
    if (!(budget > 0)) throw new Error('Bitte ein Budget angeben.');
    const mode = p.mode === 'time' ? 'time' : 'price';
    let q = this.quotes[symbol];
    if (!q) { try { q = await this.svc.yahoo.chart(symbol, '1d', '5m'); this.quotes[symbol] = { ...q, points: [], fetched: Date.now() }; } catch { q = null; } }
    const startPrice = Number(p.startPrice) > 0 ? Number(p.startPrice) : q?.price;
    if (mode === 'price' && !(startPrice > 0)) throw new Error('Kein Kurs bekannt: Bitte einen Startkurs angeben.');
    const tranches = Array.isArray(p.tranches) && p.tranches.length
      ? p.tranches.slice(0, 10).map((t, i) => ({ n: i + 1, amount: Math.max(0, Number(t.amount) || 0), ...(mode === 'time' ? { day: /^\d{4}-\d{2}-\d{2}$/.test(t.day) ? t.day : cal.localDay() } : { level: Math.max(0, Number(t.level) || 0) }), ...(t.manualDone ? { manualDone: true } : {}) }))
      : TR.makeTranches({ budget, count: p.count, mode, stepPct: p.stepPct, startPrice, intervalDays: p.intervalDays, startDay: p.startDay });
    const key = p.key || Object.values(this.instruments).find((i) => i.symbol === symbol)?.key || null;
    const old = p.id ? this.plans.find((x) => x.id === p.id) : null;
    const item = {
      id: old?.id || uid(), key, symbol, name: String(p.name || this.instruments[key]?.displayName || this.instruments[key]?.name || q?.name || symbol).slice(0, 80),
      currency: q?.currency || old?.currency || '', mode, budget, count: tranches.length,
      stepPct: Number(p.stepPct) || null, intervalDays: Number(p.intervalDays) || null,
      createdAt: old?.createdAt || (p.createdAt && /^\d{4}-\d{2}-\d{2}/.test(p.createdAt) ? p.createdAt : new Date().toISOString()),
      tranches, note: String(p.note || '').slice(0, 500), active: p.active !== false, notified: old?.notified || {},
    };
    if (old) Object.assign(old, item); else this.plans.push(item);
    this.save('plans');
    this.changed();
    return item;
  },

  deletePlan(id) {
    this.plans = this.plans.filter((p) => p.id !== id);
    this.save('plans');
    this.changed();
    return true;
  },

  /** After each quote refresh: report tranches whose price level or date is reached. */
  checkPlans() {
    if (!this.plans.length) return;
    let dirty = false;
    const hits = [];
    for (const plan of this.plans) {
      if (plan.active === false) continue;
      const v = this.planView(plan);
      if (!v.status?.reached || v.complete) continue;
      const k = String(v.status.tranche);
      if (plan.notified?.[k]) continue;
      plan.notified = { ...(plan.notified || {}), [k]: new Date().toISOString() };
      dirty = true;
      hits.push({ plan: v });
    }
    if (dirty) this.save('plans');
    if (hits.length && this.settings.notifications.plans !== false) {
      for (const { plan } of hits) {
        const t = plan.next;
        this.notify(`Tranche ${t.n} von ${plan.total}: ${plan.name}`, plan.mode === 'time'
          ? `Geplanter Kauf über ${Math.round(t.amount)} ${this.base === 'EUR' ? '€' : this.base} ist fällig. Vorher den Entscheidungs-Check machen?`
          : `Der Kurs (${plan.price?.toLocaleString('de-DE')} ${plan.currency}) hat deine Marke ${t.level?.toLocaleString('de-DE')} erreicht. Geplant: ${Math.round(t.amount)} ${this.base === 'EUR' ? '€' : this.base}.`,
        { view: plan.key ? 'position' : 'watchlist', key: plan.key || undefined });
      }
    }
  },

  /** Watchlist buy marks: notify once when the price falls to the mark. */
  checkWatchTargets() {
    let dirty = false;
    for (const w of this.watchlist) {
      const q = this.quotes[w.symbol];
      if (!(w.targetPrice > 0) || !q?.price || w.targetHit) continue;
      if (q.price <= w.targetPrice) {
        w.targetHit = new Date().toISOString();
        dirty = true;
        if (this.settings.notifications.alerts) this.notify(`Kaufmarke erreicht: ${w.name}`, `${q.price.toLocaleString('de-DE')} ${q.currency || ''} ≤ deine Marke ${w.targetPrice.toLocaleString('de-DE')}.`, { view: 'watchlist' });
      }
    }
    if (dirty) this.save('watchlist');
  },
};
