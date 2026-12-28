'use strict';
/**
 * Engine methods for company figures next to the thesis and the journal: figures with the
 * industry median, the digest of the last results and, with an API key, a short summary by
 * Claude. Mixed into Engine.prototype.
 */
const F = require('../../core/fundamentals');
const { tradingViewCandidates } = require('../../core/symbols');
const cal = require('../../core/calendar');
const K = require('../../core/killcheck');
const { toBase } = require('../../core/fx');
const { extractJson } = require('../../core/radar');

const FRESH = 12 * 3600e3;          // company figures
const PEERS_FRESH = 7 * 864e5;      // industry medians
const SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    kurzfazit: { type: 'string' },
    punkte: { type: 'array', items: { type: 'string' } },
    ausblick: { type: 'string' },
    these: { type: 'array', items: { type: 'string' } },
    fragen: { type: 'array', items: { type: 'string' } },
  },
  required: ['kurzfazit', 'punkte', 'ausblick', 'these', 'fragen'],
};

module.exports = {
  fundCache() {
    if (!this.fund) this.fund = this.store.get('cache-fundamentals', { bySymbol: {}, industries: {}, columns: null, summaries: {} });
    this.fund.summaries ||= {};
    return this.fund;
  },

  saveFund() { this.store.set('cache-fundamentals', this.fund); },

  /** Figures, industry comparison and suggestions for one position (or a closed one). */
  async fundamentals(key, { force = false } = {}) {
    const ins = this.instruments[key];
    if (!ins) throw new Error('Unbekannte Position');
    if (ins.assetClass && ins.assetClass !== 'STOCK') return { key, unsupported: 'Für ETFs, Fonds und Kryptowährungen gibt es keine Unternehmenskennzahlen.' };
    const symbol = ins.symbol;
    if (!symbol) return { key, unsupported: 'Ohne Kurssymbol findet Depotwatch keine Kennzahlen. Ordne der Position ein Kurssymbol zu.' };
    const c = this.fundCache();
    let rec = c.bySymbol[symbol];
    let error = '';
    if (force || !rec || Date.now() - rec.at > FRESH) {
      try {
        rec = await this._loadFundamentals(symbol);
        c.bySymbol[symbol] = rec;
        this.saveFund();
        this.health.fundamentals = { ok: true, at: Date.now(), msg: `${ins.displayName || ins.name}: ${rec.data.sources.join(' + ')}` };
      } catch (e) {
        error = String(e.message || e);
        this.health.fundamentals = { ok: false, at: Date.now(), msg: error };
        if (!rec) return { key, symbol, error: `Kennzahlen nicht erreichbar (${error}).` };
      }
    }
    const tvIndustry = rec.data.tvIndustry ?? (rec.data.sources?.includes('TradingView') ? rec.data.industry : '');
    const peers = tvIndustry ? await this._peers(tvIndustry, rec.data.tvSector ?? rec.data.sector).catch(() => null) : null;
    const name = ins.displayName || ins.name;
    return {
      key, symbol, name, at: rec.at, stale: Boolean(error), error: error ? `Neue Kennzahlen gerade nicht erreichbar, gezeigt wird der Stand vom ${new Date(rec.at).toLocaleDateString('de-DE')}.` : '',
      data: rec.data, peers, notes: rec.notes || [],
      rows: F.compare(rec.data, peers).map((r) => ({ ...r, relText: F.relText(r) })),
      kpis: F.kpiSuggestions(rec.data),
      block: F.thesisBlock(rec.data, peers, { day: new Date().toLocaleDateString('de-DE'), name }),
      baseline: this.theses[key]?.baseline || null,
    };
  },

  async _loadFundamentals(symbol) {
    const c = this.fundCache();
    // the user's own providers first (they win field by field), then the free sources
    const prov = this.fromProviders ? await this.fromProviders(symbol) : { parts: [], notes: [] };
    const tickers = tradingViewCandidates(symbol);
    const cols = Array.isArray(c.columns) && c.columns.length >= 8 ? c.columns : F.TV_FUND;
    const [tv, yh] = await Promise.all([
      tickers.length ? this.svc.tradingview.scan(tickers, cols).catch((e) => ({ error: e })) : null,
      this.svc.yahoo.fundamentals ? this.svc.yahoo.fundamentals(symbol).catch((e) => ({ error: e })) : null,
    ]);
    let row = null;
    if (tv && !tv.error) {
      row = tickers.map((t) => tv.data?.[t]).find((v) => v && (v.industry || v.market_cap_basic)) || null;
      if (Array.isArray(tv.valid) && tv.valid.length >= 8 && tv.valid.length < cols.length) c.columns = tv.valid;
    }
    const data = F.mergeSources([...prov.parts, F.fromTradingView(row), yh && !yh.error ? F.fromYahoo(yh) : null]);
    if (!data || (!Object.values(data.m).some(Number.isFinite) && !data.quarters.length)) {
      const why = [...prov.notes, tv?.error && `TradingView: ${tv.error.message}`, yh?.error && `Yahoo: ${yh.error.message}`].filter(Boolean).join(' · ');
      throw new Error(why || 'keine Daten zu diesem Wert');
    }
    return { at: Date.now(), data, notes: prov.notes };
  },

  /** Median of the 40 largest US-listed companies of the industry (the sector if the industry is small). */
  async _peers(industry, sector) {
    const c = this.fundCache();
    const hit = c.industries[industry];
    if (hit && Date.now() - hit.at < PEERS_FRESH) return hit;
    const valid = new Set(Array.isArray(c.columns) ? c.columns : F.TV_FUND);
    const columns = F.TV_PEER.filter((x) => x === 'name' || valid.has(x));
    let rows = await this.svc.tradingview.screen({ market: 'america', filter: [{ left: 'industry', operation: 'equal', right: industry }], columns, range: [0, 40] });
    let scope = 'industry';
    if (rows.length < 6 && sector) {
      rows = await this.svc.tradingview.screen({ market: 'america', filter: [{ left: 'sector', operation: 'equal', right: sector }], columns, range: [0, 60] });
      scope = 'sector';
    }
    const pm = F.peerMedian(rows);
    const out = { at: Date.now(), name: scope === 'industry' ? industry : F.sectorName(sector), scope, n: pm.n, median: pm.median, names: rows.slice(0, 8).map((r) => r.name || r.ticker).filter(Boolean) };
    c.industries[industry] = out;
    this.saveFund();
    return out;
  },

  /** Digest of the last results with the headlines around the release day. */
  async earningsDigest(key) {
    const ins = this.instruments[key];
    if (!ins) throw new Error('Unbekannte Position');
    const name = ins.displayName || ins.name;
    const rec = this.earningsOf(ins.symbol) || {};
    const [fund, reaction] = await Promise.all([
      this.fundamentals(key).catch(() => null),
      this.earningsReaction(key).catch(() => null),
    ]);
    const digest = F.earningsDigest({ fund: fund?.data, earnings: rec, reaction, name });
    let headlines = [];
    if (rec.last) {
      this._earnNews ||= new Map();
      const ck = `${ins.symbol}|${cal.localDay(rec.last)}`;
      if (this._earnNews.has(ck)) headlines = this._earnNews.get(ck);
      else {
        try {
          headlines = await this.svc.news.headlines(name, { topic: 'earnings', day: cal.localDay(rec.last), span: [-1, 4], lang: this.settings.radar?.newsLang || 'de', max: 8 });
          this._earnNews.set(ck, headlines);
        } catch { headlines = []; }
      }
    }
    const day = rec.last ? cal.localDay(rec.last) : '';
    return {
      ...digest, key, symbol: ins.symbol, headlines, releaseDay: day,
      summary: this.fundCache().summaries[`${ins.symbol}|${day}`] || null,
      text: F.digestText(digest, { thesis: this.theses[key] }),
      fundError: fund?.error || '',
    };
  },

  /**
   * Checks the measurable kill criteria of open positions against the latest figures:
   * after new results, when a thesis changes, otherwise at most weekly (daily for price criteria).
   * A criterion that newly wobbles or is breached comes as a notification.
   */
  async autoCheckKills({ keys, force = false } = {}) {
    if (this._killRun) return this._killRun;
    this._killRun = (async () => {
      const rows = Object.fromEntries(this.positionRows().map((r) => [r.key, r]));
      const news = [];
      let touched = false;
      for (const [key, t] of Object.entries(this.theses)) {
        if (keys && !keys.includes(key)) continue;
        const row = rows[key] || this.watchedRow(key);
        const rules = (t.kill || []).map((c) => [c, K.parse(c)]).filter(([, r]) => r);
        if (!row || !rules.length) {
          if (t.autoKill && !rules.length) { delete t.autoKill; touched = true; }
          continue;
        }
        const ins = this.instruments[key] || { symbol: row.symbol, assetClass: row.assetClass };
        const release = (ins.symbol && this.earningsOf(ins.symbol)?.last) || 0;
        const prev = t.autoKill || {};
        const sameRules = rules.every(([c]) => prev.results?.[c]) && Object.keys(prev.results || {}).length === rules.length;
        const maxAge = rules.some(([, r]) => r.figure === 'price') ? 20 * 3600e3 : 7 * 864e5;
        if (!force && sameRules && prev.at && Date.now() - prev.at < maxAge && (prev.release || 0) >= release) continue;
        const needFigures = rules.some(([, r]) => r.figure !== 'price') && (ins.assetClass || row.assetClass) === 'STOCK';
        const data = needFigures ? await this.killFigures(key) : null;
        const results = {};
        for (const [c, rule] of rules) {
          const r = K.evaluate(rule, { data, price: { base: row.price, local: row.priceLocal } });
          results[c] = { status: r.status, text: r.text };
          const before = prev.results?.[c]?.status;
          if ((r.status === 'verletzt' || r.status === 'wackelt') && before !== r.status && before !== 'verletzt') news.push({ key, name: row.name, c, r });
        }
        t.autoKill = { at: Date.now(), release, results };
        touched = true;
      }
      if (touched) { this.save('theses'); this.changed(); }
      if (news.length && this.settings.notifications.killCheck !== false) {
        const hit = news.find((x) => x.r.status === 'verletzt') || news[0];
        const title = news.some((x) => x.r.status === 'verletzt') ? 'Kill-Kriterium eingetreten' : 'Kill-Kriterium wackelt';
        this.notify(title, news.map((x) => `${x.name}: ${x.r.text}`).join('\n').slice(0, 300), { view: /^W:/.test(hit.key) ? 'company' : 'position', key: hit.key });
      }
      return news;
    })().finally(() => { this._killRun = null; });
    return this._killRun;
  },

  /** A watched stock with a thesis, in the shape of a position row. */
  watchedRow(key) {
    if (!/^W:/.test(key)) return null;
    const w = this.watchlistRows().find((x) => `W:${x.symbol}` === key);
    if (!w) return null;
    const price = Number.isFinite(w.price) ? toBase(w.price, w.currency, this.base, (pair) => this.rateOf(pair)) : undefined;
    return { key, name: w.name, symbol: w.symbol, assetClass: this.subject(key).assetClass, price, priceLocal: w.price };
  },

  /**
   * Figures for the kill criteria: the accounts of the company page, and what only the quick
   * sources know (KUV, debt to equity) from there.
   */
  async killFigures(key) {
    const quick = this.instruments[key] ? (await this.fundamentals(key).catch(() => null))?.data : null;
    const c = await this.insight(this.subject(key)).catch(() => null);
    if (!c) return quick;
    const f = c.figures, q = c.a.quarters || [];
    const m = { ...(quick?.m || {}) };
    for (const k of ['roic', 'leverage', 'interestCover', 'dilution', 'fcfYield', 'grossMargin', 'operatingMargin', 'fcfMargin', 'netMargin', 'roe', 'revenueGrowth', 'pe', 'dividendYield']) if (Number.isFinite(f[k])) m[k] = f[k];
    if (Number.isFinite(f.peForward)) m.forwardPe = f.peForward;
    const own = q.filter((r) => Number.isFinite(r.revenue)).slice(0, 8).map((r, i) => ({ label: r.label, grossMargin: r.grossMargin, operatingMargin: r.operatingMargin, netMargin: r.netMargin, revenueYoY: r.revenueYoY, epsYoY: Number.isFinite(q[i + c.d.perYear]?.eps) && q[i + c.d.perYear].eps > 0 && Number.isFinite(r.eps) ? (r.eps / q[i + c.d.perYear].eps - 1) * 100 : undefined }));
    return { ...(quick || {}), m, perYear: c.d.perYear, years: (c.a.years || []).slice(0, 6), quarters: own.length >= 2 && own.some((r) => Number.isFinite(r.revenueYoY)) ? own : quick?.quarters || own };
  },

  /** Claude writes a short, sourced summary of the results; cached per release. */
  async earningsSummary(key) {
    if (!this.secrets.getApiKey()) throw new Error('Für die Zusammenfassung braucht Depotwatch deinen Claude-API-Key (Einstellungen).');
    const d = await this.earningsDigest(key);
    if (!d.points.length && !d.headlines.length) throw new Error('Zu diesen Quartalszahlen liegen noch keine Daten vor.');
    const t = this.theses[key] || {};
    const prompt = `Fasse die letzten Quartalszahlen von ${d.name}${d.day ? ` vom ${new Date(d.day).toLocaleDateString('de-DE')}` : ''} für einen langfristigen Anleger zusammen.

Zahlen (aus Datenquellen, verlässlich):
${d.points.map((p) => '- ' + p).join('\n') || '- keine'}

Schlagzeilen rund um die Veröffentlichung (können Meinungen enthalten):
${d.headlines.map((h) => '- ' + h.title).join('\n') || '- keine'}

Investment-These des Anlegers:
${(t.thesis || 'keine').slice(0, 1200)}
Kennzahlen der These: ${(t.kpis || []).join('; ') || 'keine'}
Kill-Kriterien: ${(t.kill || []).join('; ') || 'keine'}

Regeln: Deutsch, sachlich, kurz. Nutze nur die Zahlen und Schlagzeilen oben, erfinde keine Zahlen. Eine Prognose des Unternehmens selbst nennst du nur, wenn eine Schlagzeile sie erwähnt, und sagst dann, dass sie aus einer Schlagzeile stammt. Keine Kauf- oder Verkaufsempfehlung.
- kurzfazit: ein bis zwei Sätze, was diese Zahlen insgesamt zeigen.
- punkte: drei bis fünf wichtigste Punkte.
- ausblick: was über die nächsten Quartale bekannt ist (Erwartungen der Analysten, ggf. Prognose aus den Schlagzeilen), oder "Dazu liegen keine Angaben vor."
- these: zu jeder Kennzahl und jedem Kill-Kriterium der These ein kurzer Satz, ob die Zahlen sie berühren; leer, wenn es keine These gibt.
- fragen: zwei bis drei Fragen, die sich der Anleger jetzt stellen sollte.`;
    const answer = await this.svc.claude.completeJson({ ...this.claudeAuth(), model: this.settings.claude?.model, prompt, schema: SUMMARY_SCHEMA });
    const j = extractJson(answer);
    const str = (x, n) => String(x || '').trim().slice(0, n);
    const arr = (x, k, n) => (Array.isArray(x) ? x : []).map((v) => str(v, n)).filter(Boolean).slice(0, k);
    const summary = { at: Date.now(), kurzfazit: str(j.kurzfazit, 500), punkte: arr(j.punkte, 6, 300), ausblick: str(j.ausblick, 500), these: arr(j.these, 10, 300), fragen: arr(j.fragen, 4, 250) };
    if (!summary.kurzfazit && !summary.punkte.length) throw new Error('Claude hat keine verwertbare Zusammenfassung geliefert.');
    this.health.claude = { ok: true, at: Date.now(), msg: 'Quartalszahlen zusammengefasst' };
    const c = this.fundCache();
    c.summaries[`${d.symbol}|${d.releaseDay}`] = summary;
    const keys = Object.keys(c.summaries);
    if (keys.length > 80) for (const k of keys.slice(0, keys.length - 80)) delete c.summaries[k];
    this.saveFund();
    return summary;
  },
};
