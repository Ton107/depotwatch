'use strict';
/**
 * Logos without manual work: a website for every security from the built-in lists, else from
 * Yahoo's company profile (website) or fund family; the favicon of that website is the logo.
 * A domain the user typed in is never replaced.
 */
const { guessDomain, fromWebsite, issuerDomain } = require('../../core/domains');

const RETRY_AFTER = 14 * 864e5;

module.exports = {
  async autoDomains() {
    if (this._domainsRunning) return;
    this._domainsRunning = true;
    let changed = false;
    try {
      const todo = [];
      for (const ins of Object.values(this.instruments)) {
        if (ins.domain || ins.domainSource === 'manual') continue;
        const g = guessDomain(ins.displayName || ins.name, ins.isin || ins.key, ins.assetClass);
        if (g) { ins.domain = g; ins.domainSource = 'auto'; changed = true; continue; }
        if (ins.symbol && this.svc.yahoo.profile && !(ins.domainTried > Date.now() - RETRY_AFTER)) todo.push({ kind: 'ins', item: ins, symbol: ins.symbol });
      }
      for (const w of this.watchlist) {
        if (w.domain) continue;
        const g = guessDomain(w.name, w.symbol, w.quoteType === 'ETF' ? 'FUND' : w.quoteType === 'CRYPTOCURRENCY' ? 'CRYPTO' : '');
        if (g) { w.domain = g; changed = true; continue; }
        if (this.svc.yahoo.profile && !(w.domainTried > Date.now() - RETRY_AFTER)) todo.push({ kind: 'watch', item: w, symbol: w.symbol });
      }
      if (todo.length) {
        const res = await this.svc.pool(todo.slice(0, 40).map((t) => async () => {
          try { return await this.svc.yahoo.profile(t.symbol); } catch { return null; }
        }), 3);
        todo.slice(0, 40).forEach((t, i) => {
          const r = res[i];
          t.item.domainTried = Date.now();
          const d = r ? fromWebsite(r.website) || issuerDomain(r.family) || guessDomain(r.longName) : '';
          if (d) { t.item.domain = d; if (t.kind === 'ins') t.item.domainSource = 'auto'; }
          changed = true;
        });
      }
    } finally {
      this._domainsRunning = false;
    }
    if (changed) {
      this.save('instruments');
      this.save('watchlist');
      this.changed();
    }
    await this.ensureLogos();
  },
};
