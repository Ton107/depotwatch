'use strict';
/**
 * Engine methods for risk: risk classes per position (automatic, overridable), the target
 * allocation by class, the savings distributor and the portfolio risk report.
 * Mixed into Engine.prototype.
 */
const R = require('../../core/risk');
const T = require('../../core/targets');
const cal = require('../../core/calendar');

const yearAgo = (days = 372) => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);

module.exports = {
  scheduleRisk(delay = 5000) {
    clearTimeout(this._riskTimer);
    this._riskTimer = setTimeout(() => this.computeRisk().catch(() => {}), delay);
    this._riskTimer.unref?.();
  },

  async computeRisk({ force = false } = {}) {
    if (this._riskRunning) return this._riskRunning;
    const missing = this.ledger.open.some((p) => !this.risk.byKey?.[p.key]);
    if (!force && this.risk.day === cal.localDay() && !missing) return undefined;
    this._riskRunning = this._computeRisk().finally(() => { this._riskRunning = null; });
    return this._riskRunning;
  },

  async _computeRisk() {
    const from = yearAgo();
    const bSym = this.settings.benchmark?.symbol;
    let bench = null;
    if (bSym) { try { bench = await this.dailyInBase(bSym, from); } catch { bench = null; } }
    const byKey = { ...(this.risk.byKey || {}) };
    await this.svc.pool(this.ledger.open.map((p) => async () => {
      const ins = this.instruments[p.key] || {};
      const name = ins.displayName || p.name;
      let vol, mdd, beta, corr, fromHigh, n = 0;
      if (ins.symbol) {
        try {
          const s = (await this.dailyInBase(ins.symbol, from)).filter(([d]) => d >= from);
          const crypto = p.assetClass === 'CRYPTO';
          vol = R.volatility(R.returns(s, { skipWeekends: !crypto }), crypto ? 365 : 252);
          const dd = R.drawdown(s);
          mdd = dd.max;
          fromHigh = dd.current;
          n = s.length;
          if (bench) ({ beta, corr } = R.betaCorr(s, bench));
        } catch { /* falls back to the type of security */ }
      }
      const enough = n >= 60;
      byKey[p.key] = { vol: enough ? vol : undefined, mdd: enough ? mdd : undefined, fromHigh, beta, corr, n, auto: R.classify({ assetClass: p.assetClass, name, vol: enough ? vol : undefined, mdd: enough ? mdd : undefined }) };
    }), 4);
    for (const k of Object.keys(byKey)) if (!this.ledger.positions.some((p) => p.key === k)) delete byKey[k];
    this.risk = { day: cal.localDay(), at: Date.now(), byKey };
    this.save('cache-risk');
    this.changed();
  },

  /** Effective risk class: manual choice, else the computed one, else by type of security. */
  classOf(key) {
    const ins = this.instruments[key];
    if (ins?.riskClass >= 1 && ins.riskClass <= 5) return ins.riskClass;
    const a = this.risk.byKey?.[key]?.auto;
    if (a) return a.cls;
    const p = this.ledger.positions.find((x) => x.key === key);
    return R.classify({ assetClass: p?.assetClass || ins?.assetClass, name: ins?.displayName || p?.name || ins?.name }).cls;
  },

  riskInfo(key) {
    const ins = this.instruments[key] || {};
    const r = this.risk.byKey?.[key];
    const p = this.ledger.positions.find((x) => x.key === key);
    const auto = r?.auto || R.classify({ assetClass: p?.assetClass || ins.assetClass, name: ins.displayName || p?.name || ins.name });
    const manual = ins.riskClass >= 1 && ins.riskClass <= 5 ? ins.riskClass : null;
    const cls = manual || auto.cls;
    return { cls, name: R.CLASSES[cls].name, auto: auto.cls, autoName: R.CLASSES[auto.cls].name, reason: auto.reason, basis: auto.basis, manual: Boolean(manual), vol: r?.vol, mdd: r?.mdd, beta: r?.beta, fromHigh: r?.fromHigh };
  },

  setRiskClass(key, cls) {
    const ins = this.instruments[key];
    if (!ins) throw new Error('Unbekanntes Wertpapier');
    const c = Number(cls);
    if (c >= 1 && c <= 5) ins.riskClass = c; else delete ins.riskClass;
    this.save('instruments');
    this.changed();
    return true;
  },

  allocationView(rows) {
    const t = this.settings.targets || {};
    const tol = Number(t.tolerance) || 5;
    const targets = T.normalizeTargets(t.byClass);
    return {
      byRisk: T.classAllocation(rows, (k) => this.classOf(k), targets, tol),
      targets, tolerance: tol,
      positionTargets: t.byPosition || {},
      outside: T.classAllocation(rows, (k) => this.classOf(k), targets, tol).filter((c) => c.status !== 'ok').length,
    };
  },

  distributeSavings(amount) {
    const rows = this.positionRows();
    const t = this.settings.targets || {};
    return T.distribute(amount, rows, (k) => this.classOf(k), t.byClass, { positionTargets: t.byPosition || {}, minOrder: Number(this.settings.rules?.minOrder) || 0 });
  },

  rebalancePlan() {
    return T.rebalanceTrades(this.positionRows(), (k) => this.classOf(k), this.settings.targets?.byClass);
  },

  profileFor(answers) { return T.profileFor(answers); },

  async riskReport() {
    const h = await this.portfolioHistory();
    await this.computeRisk().catch(() => {});
    const rows = this.positionRows().map((r) => ({ ...r, beta: this.risk.byKey?.[r.key]?.beta, cls: this.classOf(r.key) }));
    return {
      year: R.portfolioRisk(h.points, { days: 366 }),
      all: R.portfolioRisk(h.points),
      stress: R.stressTest(rows),
      positions: rows.map((r) => ({ key: r.key, name: r.name, logo: r.logo, weight: r.weight, cls: r.cls, vol: this.risk.byKey?.[r.key]?.vol, mdd: this.risk.byKey?.[r.key]?.mdd, beta: r.beta })),
      unpriced: h.unpriced.map((k) => this.instruments[k]?.name || k),
      benchName: this.settings.benchmark?.name || this.settings.benchmark?.symbol,
    };
  },
};
