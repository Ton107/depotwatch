'use strict';
/**
 * Engine methods for finding stocks: EODHD's screener narrows thousands of stocks down, then
 * Depotwatch loads the accounts of the best hits and checks them against the user's criteria.
 * Mixed into Engine.prototype.
 */
const E = require('../../services/eodhd');
const I = require('../../core/insight');
const catalog = require('../../core/catalog');

const MARKETS = {
  us: { label: 'USA', ex: ['us'], cap: 10e9 },
  de: { label: 'Deutschland', ex: ['xetra'], cap: 2e9 },
  eu: { label: 'Europa', ex: ['xetra', 'pa', 'as', 'sw', 'mi', 'mc', 'lse'], cap: 5e9 },
};
/**
 * Ready-made searches. The screener only knows a handful of figures, so it does the rough
 * selection (size, profit, fall in price); margins, debt and valuation follow from the accounts.
 */
const PRESETS = [
  { id: 'abverkauft', label: 'Stark und abverkauft', text: 'Große, profitable Unternehmen, die nahe ihrem Tief der letzten 200 Tage stehen.', signals: ['200d_new_lo'], filters: [['earnings_share', '>', 0]], sort: 'market_capitalization.desc' },
  { id: 'rutsch', label: 'Diese Woche gefallen', text: 'Profitable Unternehmen, die in fünf Tagen mindestens 7 % verloren haben.', filters: [['earnings_share', '>', 0], ['refund_5d_p', '<', -7]], sort: 'market_capitalization.desc' },
  { id: 'heute', label: 'Heute abverkauft', text: 'Profitable Unternehmen, die am letzten Handelstag mindestens 4 % verloren haben.', filters: [['earnings_share', '>', 0], ['refund_1d_p', '<', -4]], sort: 'market_capitalization.desc' },
  { id: 'staerke', label: 'Auf dem Weg nach oben', text: 'Profitable Unternehmen auf einem 200-Tage-Hoch.', signals: ['200d_new_hi'], filters: [['earnings_share', '>', 0]], sort: 'market_capitalization.desc' },
  { id: 'dividende', label: 'Dividende', text: 'Große Unternehmen mit mindestens 3 % Dividendenrendite.', filters: [['earnings_share', '>', 0], ['dividend_yield', '>', 0.03]], sort: 'market_capitalization.desc' },
];
const SECTORS = [['Technology', 'Technologie'], ['Healthcare', 'Gesundheit'], ['Financial Services', 'Finanzen'], ['Industrials', 'Industrie'], ['Consumer Cyclical', 'Zyklischer Konsum'], ['Consumer Defensive', 'Basiskonsum'], ['Communication Services', 'Kommunikation'], ['Energy', 'Energie'], ['Basic Materials', 'Grundstoffe'], ['Utilities', 'Versorger'], ['Real Estate', 'Immobilien']];

module.exports = {
  ideasInfo() {
    return {
      presets: PRESETS.map(({ id, label, text }) => ({ id, label, text })), markets: Object.entries(MARKETS).map(([id, m]) => ({ id, label: m.label })), sectors: SECTORS.map(([id, label]) => ({ id, label })),
      hasEodhd: this.hasEodhd(), criteria: this.criteriaInfo(), last: this._ideas || null, status: this.status.ideas || null,
    };
  },

  /**
   * @param {{preset?:string, market?:string, sector?:string, minCap?:number, count?:number}} q
   *   minCap in billions of the exchange's currency; count = how many hits get the full check
   */
  async ideasSearch({ preset = 'abverkauft', market = 'us', sector = '', minCap, count = 12 } = {}) {
    if (!this.hasEodhd()) throw new Error('Die Aktiensuche braucht deinen EODHD-Key (Einstellungen → Datenquellen).');
    if (this.status.ideas?.running) throw new Error('Es läuft schon eine Suche.');
    const P = PRESETS.find((p) => p.id === preset) || PRESETS[0], M = MARKETS[market] || MARKETS.us;
    const call = this.eod();
    const cap = Number(minCap) > 0 ? Number(minCap) * 1e9 : M.cap;
    const n = Math.max(3, Math.min(30, Number(count) || 12));
    this.status.ideas = { running: true, done: 0, total: 0, msg: 'sucht …' };
    this.changed();
    try {
      const hits = [];
      let problem = null;
      for (const ex of M.ex) {
        try {
          const list = await E.screener({ filters: [['exchange', '=', ex], ['market_capitalization', '>', cap], ...P.filters, ...(sector ? [['sector', '=', sector]] : [])], signals: P.signals, sort: P.sort, limit: 60 }, call);
          for (const h of list) hits.push({ ...h, ex });
        } catch (e) { problem = e; if (e.kind === 'limit' || e.kind === 'auth') break; }
      }
      if (!hits.length && problem) throw problem;
      // one line per company: share classes and second listings drop out
      const seen = new Set(), list = [];
      const { fold } = require('../../core/names');
      for (const h of hits.sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0))) {
        const symbol = h.ex === 'us' ? h.code : E.toYahoo(h.code, h.ex);
        const k = fold(h.name);
        if (!symbol || !k || seen.has(k)) continue;
        seen.add(k);
        list.push({ ...h, symbol });
      }
      const best = list.slice(0, n);
      this.status.ideas = { running: true, done: 0, total: best.length, msg: '' };
      this.changed();
      const rows = await this.svc.pool(best.map((h) => async () => {
        const known = catalog.bySymbol(h.symbol);
        const id = this.companyLook({ symbol: h.symbol, name: h.name, isin: known?.isin, domain: known?.domain });
        const sub = this.subject(id);
        let row;
        try { const c = await this.insight(sub); row = { ...I.tableRow(c), quote: c.meta.quote }; } catch (e) { row = { missing: true, error: String(e.message || e) }; }
        this.status.ideas.done++;
        this.changed();
        return { id: sub.id, name: known?.name || h.name, symbol: h.symbol, held: sub.held, watched: this.watchlist.some((w) => w.symbol === h.symbol), week: h.week, day: h.day, ytd: h.ytd, sector: h.sector, ...row };
      }), 3);
      const score = (r) => (r.missing ? -1 : (r.criteria?.known ? r.criteria.pass / r.criteria.known : 0) + (r.check?.total ? r.check.good / r.check.total : 0) * 0.5);
      this._ideas = { at: Date.now(), query: { preset: P.id, market, sector, minCap: cap / 1e9, count: n }, found: list.length, rows: rows.filter(Boolean).sort((a, b) => score(b) - score(a)) };
      return this._ideas;
    } finally { this.status.ideas = { running: false }; this.changed(); }
  },
};
