'use strict';
/**
 * The engine owns all data and background work. It does not depend on Electron:
 * main.js wires it to windows, the tray and notifications; tests and the demo can
 * drive it with fake services.
 */
const { EventEmitter } = require('node:events');
const { importCsv } = require('../core/importers');
const { normalizeTx, mergeTransactions, isIsin } = require('../core/model');
const { buildLedger } = require('../core/ledger');
const { buildHistory, sliceReturns, benchmarkByPosition, downsample, dayKey } = require('../core/history');
const { estimateYear } = require('../core/tax');
const { chooseYahooSymbol, cryptoSymbol, tradingViewCandidates, isinRegion } = require('../core/symbols');
const { guessDomain } = require('../core/domains');
const catalog = require('../core/catalog');
const D = require('../core/day');
const C = require('../core/compare');
const { isBenchmark } = require('../core/indexfamily');
const { modelId } = require('../services/claude');
const radarCore = require('../core/radar');
const cal = require('../core/calendar');
const { evaluateAlerts } = require('../core/alerts');
const { toBase, fxPair, major } = require('../core/fx');
const { toCsv } = require('../core/csv');
const { DEFAULT_SETTINGS, mergeDeep } = require('./store');

const VERSION = require('../../package.json').version;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const localDay = (ms = Date.now()) => cal.localDay(ms);

const NOTES_SCHEMA = {
  type: 'object',
  properties: { notes: { type: 'array', items: { type: 'object', properties: { i: { type: 'integer' }, text: { type: 'string' } }, required: ['i', 'text'] } } },
  required: ['notes'],
};

class Engine extends EventEmitter {
  /**
   * @param {object} deps
   * @param {import('./store').Store} deps.store
   * @param {object} deps.services   { yahoo, tradingview, news, claude, logos, pool }
   * @param {object} deps.secrets    { getApiKey(): string|null }
   * @param {(title:string, body:string, opts?:object)=>void} [deps.notify]
   */
  constructor({ store, services, secrets, notify }) {
    super();
    this.store = store;
    this.svc = services;
    this.secrets = secrets || { getApiKey: () => null };
    this.notify = notify || (() => {});
    this.status = {
      quotes: { at: 0, ok: true, msg: '' },
      radar: { running: false, msg: '' },
      calendar: { running: false, msg: '' },
      symbols: { running: false, msg: '' },
      earnings: { running: false, msg: '' },
    };
    this.health = {};
    this.chartCache = new Map();
    this.load();
  }

  // ------------------------------------------------------------------ data
  load() {
    const s = this.store;
    this.settings = mergeDeep(DEFAULT_SETTINGS, s.get('settings', {}));
    if (this.settings.claude) this.settings.claude.model = modelId(this.settings.claude.model);
    this.txs = s.get('transactions', []);
    this.instruments = s.get('instruments', {});
    this.theses = s.get('theses', {});
    this.journal = s.get('journal', []);
    this.alerts = s.get('alerts', []);
    this.watchlist = s.get('watchlist', []);
    this.quotes = s.get('cache-quotes', {});
    this.daily = s.get('cache-daily', {});
    this.radar = s.get('cache-radar', { date: null, tags: {}, list: {}, at: 0 });
    this.calendar = s.get('cache-calendar', { fetched: null, events: [], diag: '', notes: {} });
    this.logos = s.get('cache-logos', {});
    this.memo = s.get('memo', { notified: {} });
    this.importLog = s.get('import-log', null);
    this.plans = s.get('plans', []);
    this.trades = this.loadTrades(s.get('trades', []));
    this.earnings = s.get('cache-earnings', { at: 0, bySymbol: {}, diag: '' });
    this.earningsManual = s.get('earnings-manual', {});
    this.risk = s.get('cache-risk', { day: null, byKey: {} });
    this.fund = null; // company figures, loaded on first use (features/fundamentals)
    this._company = null; this._cnotes = null; this._insights = null; // features/company
    // earnings used to live in the calendar cache; they are built from the earnings cache now
    if (Array.isArray(this.calendar.events)) this.calendar.events = this.calendar.events.filter((e) => e.kind !== 'earnings');
    this.recompute();
  }

  save(name) {
    const map = {
      settings: this.settings, transactions: this.txs, instruments: this.instruments, theses: this.theses,
      journal: this.journal, alerts: this.alerts, watchlist: this.watchlist, 'cache-quotes': this.quotes,
      'cache-daily': this.daily, 'cache-radar': this.radar, 'cache-calendar': this.calendar,
      'cache-logos': this.logos, memo: this.memo, 'import-log': this.importLog,
      plans: this.plans, trades: this.trades, 'cache-earnings': this.earnings, 'earnings-manual': this.earningsManual, 'cache-risk': this.risk,
    };
    this.store.set(name, map[name]);
  }

  get base() { return this.settings.baseCurrency || 'EUR'; }

  recompute() {
    this.ledger = buildLedger(this.txs, { includeFees: this.settings.includeFees, account: this.settings.account || undefined });
    let changed = false;
    for (const p of this.ledger.positions) {
      if (!this.instruments[p.key]) {
        this.instruments[p.key] = {
          key: p.key, isin: p.isin, name: p.name, assetClass: p.assetClass,
          symbol: p.assetClass === 'DERIVATIVE' ? null : undefined, symbolSource: 'auto',
          domain: guessDomain(p.name, p.isin, p.assetClass), domainSource: 'auto',
        };
        changed = true;
      } else if (!this.instruments[p.key].name && p.name) {
        this.instruments[p.key].name = p.name; changed = true;
      }
    }
    if (changed) this.save('instruments');
    this.chartCache.clear();
    if (this._hist && this._hist.account !== (this.settings.account || '')) this._hist = null;
    this.changed();
  }

  /** Transactions of the selected account (all of them when none is selected). */
  accountTxs() { return this.settings.account ? this.txs.filter((t) => t.account === this.settings.account) : this.txs; }

  changed() {
    if (this._emitTimer) return;
    this._emitTimer = setTimeout(() => { this._emitTimer = null; this.emit('change'); }, 30);
  }

  // ------------------------------------------------------------------ helpers
  rateOf(pair, prev = false) {
    const q = this.quotes[pair];
    if (!q) return undefined;
    return prev ? (q.prevClose || q.price) : q.price;
  }

  quoteOfKey(key) {
    const ins = this.instruments[key];
    return ins?.symbol ? this.quotes[ins.symbol] : undefined;
  }

  neededSymbols() {
    const syms = new Set();
    for (const p of this.ledger.open) {
      const s = this.instruments[p.key]?.symbol;
      if (s) syms.add(s);
    }
    for (const w of this.watchlist) if (w.symbol) syms.add(w.symbol);
    for (const p of this.plans || []) if (p.active !== false && p.symbol) syms.add(p.symbol);
    for (const t of this.trades || []) if (t.status !== 'closed') syms.add(t.symbol);
    if (this.settings.benchmark?.symbol) syms.add(this.settings.benchmark.symbol);
    return [...syms];
  }

  // ------------------------------------------------------------------ symbols
  resolveSymbols(opts = {}) {
    if (this._resolving) return this._resolving;
    this._resolving = this._resolveSymbols(opts).finally(() => { this._resolving = null; });
    return this._resolving;
  }

  async _resolveSymbols({ force = false } = {}) {
    const todo = Object.values(this.instruments).filter((i) => i.symbol === undefined || (force && i.symbolSource !== 'manual' && i.assetClass !== 'DERIVATIVE'));
    if (!todo.length) return;
    this.status.symbols = { running: true, msg: '' };
    this.changed();
    let failed = 0;
    let offline = 0;
    for (const ins of todo) {
      try {
        if (ins.assetClass === 'CRYPTO') {
          ins.symbol = cryptoSymbol(ins.key, this.base);
        } else {
          let results = ins.isin ? await this.svc.yahoo.search(ins.isin) : [];
          if (!results.length && ins.name) results = await this.svc.yahoo.search(ins.name.replace(/\(.*?\)/g, ''));
          ins.symbol = chooseYahooSymbol(results, { isin: ins.isin, assetClass: ins.assetClass }) || null;
          if (!ins.symbol) failed++;
        }
        ins.symbolSource = 'auto';
        ins.resolvedAt = Date.now();
      } catch (e) {
        offline++;
        ins.symbol = undefined; // try again on the next refresh
        ins.resolveError = String(e.message || e);
      }
    }
    this.save('instruments');
    const msgs = [];
    if (failed) msgs.push(`${failed} Wertpapier${failed > 1 ? 'e' : ''} ohne passendes Kurssymbol gefunden. Du kannst ${failed > 1 ? 'sie' : 'es'} unter „Daten & Import“ zuordnen.`);
    if (offline) msgs.push(`Für ${offline} Wertpapier${offline > 1 ? 'e' : ''} konnte das Kurssymbol nicht gesucht werden (keine Verbindung?). Neuer Versuch beim nächsten Aktualisieren.`);
    this.status.symbols = { running: false, msg: msgs.join(' ') };
    this.changed();
  }

  async setSymbol(key, symbol) {
    const ins = this.instruments[key];
    if (!ins) throw new Error('Unbekanntes Wertpapier');
    ins.symbol = symbol ? String(symbol).trim().toUpperCase() : null;
    ins.symbolSource = 'manual';
    this.save('instruments');
    this.chartCache.clear();
    if (this.risk.byKey) delete this.risk.byKey[key];
    await this.refreshQuotes();
    this.scheduleEarnings(500);
    this.scheduleRisk(1000);
  }

  async setInstrument(key, patch) {
    const ins = this.instruments[key];
    if (!ins) throw new Error('Unbekanntes Wertpapier');
    if (typeof patch.domain === 'string') {
      ins.domain = patch.domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      // an empty field hands the logo back to the automatic search
      ins.domainSource = ins.domain ? 'manual' : 'auto';
      if (!ins.domain) { delete ins.domainTried; await this.autoDomains(); } else await this.ensureLogos();
    }
    if (typeof patch.displayName === 'string') ins.displayName = patch.displayName.trim().slice(0, 60);
    this.save('instruments');
    this.changed();
  }

  async searchSymbols(q) {
    if (!q || q.length < 2) return [];
    return this.svc.yahoo.search(q);
  }

  /**
   * Suggestions while typing a name, ISIN, WKN or ticker: own positions and watchlist first,
   * then the built-in list, then (online) Yahoo's search.
   */
  async suggestSecurities(q, { online = true } = {}) {
    const query = String(q || '').trim().slice(0, 60);
    if (query.length < 2) return [];
    const logoOf = (domain) => (domain ? this.logos[domain] || '' : '');
    const openKeys = new Set(this.ledger.open.map((p) => p.key));
    const own = [
      ...Object.values(this.instruments).map((i) => ({
        name: i.displayName || i.name || i.key, isin: i.isin || '', symbol: i.symbol || '', assetClass: i.assetClass || '', key: i.key,
        domain: i.domain || '', source: openKeys.has(i.key) ? 'Im Depot' : 'Früher im Depot',
      })),
      ...this.watchlist.map((w) => ({ name: w.name, isin: w.isin || '', symbol: w.symbol, assetClass: w.quoteType === 'ETF' ? 'FUND' : w.quoteType === 'CRYPTOCURRENCY' ? 'CRYPTO' : 'STOCK', key: w.isin || w.symbol, domain: w.domain || '', source: 'Watchlist' })),
    ];
    const local = catalog.search(query, own, 8).map((e) => {
      const domain = e.domain || guessDomain(e.name, e.isin, e.assetClass);
      return { ...e, domain, logo: logoOf(domain), source: e.source || 'Bekannt' };
    });
    if (!online) return local;
    let web = [];
    const wide = this.hasEodhd() ? this.searchEodhd(query, logoOf).catch(() => []) : Promise.resolve([]);
    try {
      const isin = catalog.isIsin(query.toUpperCase()) ? query.toUpperCase() : '';
      const cls = (t) => (t === 'ETF' || t === 'MUTUALFUND' ? 'FUND' : t === 'CRYPTOCURRENCY' ? 'CRYPTO' : 'STOCK');
      web = (await this.svc.yahoo.search(query)).filter((r) => ['EQUITY', 'ETF', 'MUTUALFUND', 'CRYPTOCURRENCY'].includes(r.quoteType))
        .map((r) => {
          const known = isin ? catalog.byIsin(isin) : null;
          const domain = guessDomain(r.name, isin, cls(r.quoteType));
          return { name: r.name, isin, wkn: catalog.wknOf(isin, known?.wkn), symbol: r.symbol, assetClass: cls(r.quoteType), key: isin || r.symbol, exchange: r.exchangeName || r.exchange, domain, logo: logoOf(domain), source: 'Online' };
        });
    } catch { /* offline: the local list is enough */ }
    const have = new Set(local.map((e) => e.symbol).filter(Boolean));
    const out = [...local];
    for (const w of [...web, ...(await wide)]) {
      const same = out.find((x) => x.symbol && x.symbol === w.symbol);
      if (same) { if (!same.isin && w.isin) same.isin = w.isin; continue; }
      if (!have.has(w.symbol)) { have.add(w.symbol); out.push(w); }
    }
    return out.slice(0, 16);
  }

  /** Every stock and fund EODHD knows, with ISIN; the main listing of a company comes first. */
  async searchEodhd(query, logoOf) {
    const E = require('../services/eodhd');
    const cls = (t) => (/etf|fund/i.test(t) ? 'FUND' : /stock|share|adr|gdr/i.test(t) ? 'STOCK' : '');
    return (await E.search(query, this.eod())).filter((r) => cls(r.type)).map((r) => ({ ...r, symbol: E.toYahoo(r.code, r.exchange) })).filter((r) => r.symbol)
      .sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)))
      .map((r) => { const domain = guessDomain(r.name, r.isin, cls(r.type)); return { name: r.name, isin: r.isin || '', wkn: catalog.wknOf(r.isin), symbol: r.symbol, assetClass: cls(r.type), key: r.isin || r.symbol, exchange: r.exchange, domain, logo: logoOf(domain), source: 'EODHD' }; });
  }

  /** Latest price for a picked security, in its currency and in the base currency. */
  async quickQuote({ symbol, isin } = {}) {
    let sym = String(symbol || '').trim();
    if (!sym && isin) { try { sym = (await this.svc.yahoo.search(isin))[0]?.symbol || ''; } catch { /* no symbol */ } }
    if (!sym) return null;
    const q = await this.svc.yahoo.chart(sym, '1d', '5m');
    if (!q?.price) return null;
    const pair = fxPair(this.base, q.currency);
    if (pair && !this.quotes[pair]) {
      try { const fx = await this.svc.yahoo.chart(pair, '1d', '5m'); if (fx) this.quotes[pair] = { ...fx, points: [], fetched: Date.now() }; } catch { /* no rate */ }
    }
    const priceBase = toBase(q.price, q.currency, this.base, (p) => this.rateOf(p));
    return { symbol: sym, name: q.name || '', price: q.price, currency: q.currency, priceBase: Number.isFinite(priceBase) ? priceBase : undefined, base: this.base, time: q.time || Date.now() };
  }

  // ------------------------------------------------------------------ quotes
  /** Quote with today's prices minute by minute; what trades around the clock needs yesterday too (five-minute steps). */
  async fetchDay(symbol) {
    const round = D.is24h(symbol, this.quotes[symbol]?.type);
    const q = await this.svc.yahoo.chart(symbol, round ? '5d' : '1d', round ? '5m' : '1m');
    if (!q) return q;
    let points = q.points.map((p) => [p[0], p[1]]);
    let { prevClose } = q;
    if (round) {
      // keep the last price before midnight as the reference and drop the rest of yesterday
      const mid = D.startOfDay();
      const first = points.findIndex((p) => p[0] >= mid);
      points = first < 0 ? points.slice(-1) : points.slice(Math.max(0, first - 1));
      if (points.length) prevClose = points[0][1];
    }
    return this.keepLive(symbol, { ...q, prevClose, points: downsample(points, 1000), fetched: Date.now() });
  }

  /** Trades from the live stream that are newer than the refreshed quote stay, with the minutes since then. */
  keepLive(symbol, q) {
    const old = this.quotes[symbol];
    if (!old || old.currency !== q.currency) return q;
    const ext = old.ext?.time > (q.time || 0) ? { ext: old.ext } : {}; // before the opening there is no regular trade yet
    if (!(old.live?.time > (q.time || 0))) return { ...q, ...ext };
    const last = q.points[q.points.length - 1]?.[0] || 0;
    return { ...q, price: old.live.price, time: old.live.time, live: old.live, ...ext, points: [...q.points, ...(old.points || []).filter((p) => p[0] > last)] };
  }

  async refreshQuotes() {
    // retry symbol lookups that failed for lack of a connection, at most every 10 minutes
    if (Object.values(this.instruments).some((i) => i.symbol === undefined) && Date.now() - (this._lastResolve || 0) > 10 * 60e3) {
      this._lastResolve = Date.now();
      await this.resolveSymbols().catch(() => {});
    }
    const syms = this.neededSymbols();
    // FX pairs for every quote currency we know of
    const pairs = new Set();
    for (const s of syms) { const p = fxPair(this.base, this.quotes[s]?.currency || 'EUR'); if (p) pairs.add(p); }
    const all = [...syms, ...pairs];
    if (!all.length) { this.status.quotes = { at: Date.now(), ok: true, msg: '' }; this.changed(); return; }
    const res = await this.svc.pool(all.map((s) => () => this.fetchDay(s)), 5);
    let ok = 0;
    const newPairs = new Set();
    res.forEach((q, i) => {
      if (!q) return;
      ok++;
      this.quotes[all[i]] = q;
      const p = fxPair(this.base, q.currency);
      if (p && !this.quotes[p]) newPairs.add(p);
    });
    const gaps = all.filter((_, i) => !res[i]);
    if (gaps.length) ok += await this.quoteFallback(gaps).catch(() => 0);
    if (newPairs.size) {
      const fx = await this.svc.pool([...newPairs].map((s) => () => this.fetchDay(s)), 4);
      [...newPairs].forEach((s, i) => { if (fx[i]) this.quotes[s] = fx[i]; });
    }
    this.status.quotes = {
      at: Date.now(),
      ok: ok > 0,
      msg: ok === 0 ? 'Keine Kurse geladen. Prüfe die Internetverbindung.' : (ok < all.length ? `${all.length - ok} Kurse fehlen.` : ''),
    };
    for (const k of this.chartCache.keys()) if (!k.includes('|1W|')) this.chartCache.delete(k); // they end with the current price
    this.save('cache-quotes');
    this.health.quotes = { ok: ok > 0, at: Date.now(), msg: ok ? `${ok} von ${all.length} Kursen` : 'Keine Kurse geladen' };
    this.checkAlerts();
    this.checkDayMoves();
    this.checkPlans();
    this.checkTrades();
    this.checkWatchTargets();
    this.changed();
  }

  /** Quotes with a short delay from EODHD for symbols the main source did not deliver; returns how many. */
  async quoteFallback(symbols) {
    if (!this.hasEodhd()) return 0;
    const { resolve, quotes } = require('../services/eodhd');
    const map = new Map(symbols.filter((s) => this.quotes[s]?.currency).map((s) => [resolve(s)?.code, s]).filter(([c]) => c && !c.endsWith('.CC')));
    if (!map.size) return 0;
    const got = await quotes([...map.keys()], this.eod());
    let n = 0;
    for (const [code, q] of Object.entries(got)) {
      const s = map.get(code), old = s && this.quotes[s];
      if (!old || !(q.price > 0) || (q.time || 0) <= (old.time || 0) || q.price / old.price > 1.7 || q.price / old.price < 0.6) continue;
      this.quotes[s] = { ...old, price: q.price, prevClose: q.prevClose || old.prevClose, time: q.time, points: [...(old.points || []), [q.time, q.price]], fetched: Date.now() };
      n++;
    }
    return n;
  }

  async dailyFallback(symbol, from, currency) {
    if (!this.hasEodhd() || !(currency || this.quotes[symbol]?.currency)) return null;
    const E = require('../services/eodhd'), T = require('../core/technicals');
    const r = E.resolve(symbol);
    if (!r || r.kind === 'crypto') return null;
    try {
      const bars = T.adjustBars(await E.daily(r.code, from, this.eod()), r.kind === 'stock' ? await E.splits(r.code, this.eod()) : [], { volume: false });
      return bars.length ? { currency: currency || this.quotes[symbol].currency, series: bars.map((b) => [new Date(b.t).toISOString().slice(0, 10), b.c]) } : null;
    } catch { return null; }
  }

  // ------------------------------------------------------------------ snapshot for the UI
  positionRows() {
    const base = this.base;
    const mid = D.startOfDay();
    const rows = this.ledger.open.map((p) => {
      const ins = this.instruments[p.key] || {};
      const q = ins.symbol ? this.quotes[ins.symbol] : undefined;
      const d = D.dayPosition(p, q, base, (pair) => this.quotes[pair], mid);
      const { priced, price, prev } = d;
      const value = d.end;
      const dayAbs = d.end - d.start;
      const theses = this.theses[p.key];
      return {
        key: p.key, isin: p.isin, name: ins.displayName || p.name, assetClass: p.assetClass,
        symbol: ins.symbol || null, symbolSource: ins.symbolSource, domain: ins.domain || '',
        logo: ins.domain ? this.logos[ins.domain] || '' : '',
        quoteCurrency: q?.currency || '', priceLocal: q?.price, prevLocal: q?.prevClose,
        shares: p.shares, avgCost: p.avgCost, cost: p.cost, price, prev, value, priced,
        dayAbs, dayPct: d.start > 0 ? (dayAbs / d.start) * 100 : 0,
        unreal: value - p.cost, unrealPct: p.cost ? (value / p.cost - 1) * 100 : 0,
        realized: p.realized, dividends: p.dividends, firstBuy: p.firstBuy,
        holdingDays: p.firstBuy ? Math.floor((Date.now() - Date.parse(p.firstBuy)) / 864e5) : 0,
        region: isinRegion(p.isin, p.assetClass),
        lots: p.lots,
        thesis: Boolean(theses && (theses.thesis || (theses.kill || []).length)),
        reviewDue: Boolean(theses?.reviewDate && theses.reviewDate <= localDay()),
        quoteTime: q?.time || 0,
        ext: D.extended(q),
      };
    });
    const total = rows.reduce((a, r) => a + r.value, 0);
    for (const r of rows) r.weight = total ? (r.value / total) * 100 : 0;
    return rows.sort((a, b) => b.value - a.value);
  }

  snapshot() {
    const base = this.base;
    const positions = this.positionRows();
    const yearNow = String(new Date().getFullYear());
    const Y = this.ledger.years[yearNow] || {};
    const value = positions.reduce((a, r) => a + r.value, 0);
    const cost = positions.reduce((a, r) => a + r.cost, 0);
    const dayAbs = positions.reduce((a, r) => a + r.dayAbs, 0);
    const prevValue = value - dayAbs;
    const unpriced = positions.filter((r) => !r.priced);

    // benchmark comparison per position (needs daily history of the benchmark)
    const bSeries = this.benchmarkSeries();
    // the index fund itself is not compared with the index: only the time of day of the purchase,
    // fees and the exchange would differ, which says nothing about the choice
    for (const r of positions) r.isBenchmark = isBenchmark(r, this.settings.benchmark);
    const self = new Set(positions.filter((r) => r.isBenchmark).map((r) => r.key));
    const bench = bSeries ? benchmarkByPosition(this.ledger.open.filter((p) => !self.has(p.key)), bSeries, Object.fromEntries(positions.filter((r) => r.priced).map((r) => [r.key, r.value]))) : {};

    // radar / calendar decorations
    const radarList = this.radar.list || {};
    const plans = this.plansView();
    for (const r of positions) {
      r.radar = radarList[r.key] ? { status: radarList[r.key].status, title: radarList[r.key].title } : null;
      r.earnings = this.earningsInfo(r.key, r.symbol);
      r.nextEarnings = r.earnings?.next || null;
      r.risk = this.riskInfo(r.key);
      r.change = { week: this.positionChangeSince(r, localDay(Date.now() - 7 * 864e5)), month: this.positionChangeSince(r, localDay(Date.now() - 30 * 864e5)) };
      const plan = plans.find((pl) => pl.active !== false && !pl.complete && (pl.key ? pl.key === r.key : pl.symbol === r.symbol));
      r.plan = plan ? { id: plan.id, done: plan.doneCount, total: plan.total, next: plan.next, status: plan.status } : null;
      r.bench = bench[r.key] || null;
      r.overLimit = this.settings.concentrationLimit > 0 && r.assetClass !== 'FUND' && r.weight > this.settings.concentrationLimit;
      r.alerts = this.alerts.filter((a) => a.key === r.key && a.active).length;
      delete r.lots;
    }

    const group = (fn) => {
      const m = new Map();
      for (const r of positions) m.set(fn(r), (m.get(fn(r)) || 0) + r.value);
      return [...m.entries()].map(([label, v]) => ({ label, value: v, pct: value ? (v / value) * 100 : 0 })).sort((a, b) => b.value - a.value);
    };
    const CLASS = { STOCK: 'Aktien', FUND: 'ETFs & Fonds', CRYPTO: 'Krypto', DERIVATIVE: 'Derivate', BOND: 'Anleihen', OTHER: 'Sonstige' };

    const warnings = [...this.ledger.warnings];
    for (const r of positions) if (r.overLimit) warnings.push(`${r.name} macht ${r.weight.toLocaleString('de-DE', { maximumFractionDigits: 1 })} % des Depots aus (deine Grenze pro Einzelwert: ${this.settings.concentrationLimit} %).`);
    if (unpriced.length) warnings.push(`Ohne aktuellen Kurs (zum Einstand bewertet): ${unpriced.map((r) => r.name).join(', ')}.`);
    if (this.status.symbols.msg) warnings.push(this.status.symbols.msg);

    const taxYears = {};
    for (const [y, v] of Object.entries(this.ledger.years)) taxYears[y] = { ...v, estimate: estimateYear(v, this.settings.tax) };

    // earnings are always kept: they lie further out than the 30 days of macro events
    const upcomingAll = this.rankedEvents(positions);
    const keepIds = new Set([...upcomingAll.filter((e) => e.kind !== 'earnings').slice(0, 600), ...upcomingAll.filter((e) => e.kind === 'earnings')].map((e) => e.id));
    const upcomingEvents = upcomingAll.filter((e) => keepIds.has(e.id)).map((e) => ({ ...e, note: this.calendar.notes?.[e.id] || '' }));
    const radarItems = positions.map((r) => ({ key: r.key, name: r.name, logo: r.logo, weight: r.weight, ...(radarList[r.key] || { status: 'offen', heads: [], title: '' }) }));
    const counts = radarItems.reduce((m, x) => ((m[x.status] = (m[x.status] || 0) + 1), m), {});

    return {
      version: VERSION,
      now: Date.now(),
      today: localDay(),
      base,
      settings: this.settings,
      hasApiKey: Boolean(this.secrets.getApiKey()),
      claudeModels: this.svc.claude?.MODELS || [],
      dataSources: this.dataSourcesInfo(),
      update: this.updateInfo(),
      live: this.liveInfo(),
      backup: this.backupState(),
      jobs: this.claudeJobs().filter((j) => j.state === 'running').map((j) => ({ id: j.id, title: j.title, startedAt: j.startedAt })),
      deep: { model: this.deepModel(), depth: this.depthOf() },
      status: this.status,
      empty: this.txs.length === 0,
      accounts: [...new Set(this.txs.map((t) => t.account))],
      transactionsCount: this.txs.length,
      importLog: this.importLog,
      totals: {
        value, cost, dayAbs, dayPct: prevValue ? (dayAbs / prevValue) * 100 : 0,
        unreal: value - cost, unrealPct: cost ? (value / cost - 1) * 100 : 0,
        cash: this.ledger.cash,
        realizedYear: Y.realized || 0, dividendsYear: Y.dividends || 0, interestYear: Y.interest || 0,
        realizedAll: this.ledger.totals.realized, dividendsAll: this.ledger.totals.dividends,
        positions: positions.length, unpriced: unpriced.length,
        benchDiff: Object.values(bench).reduce((a, b) => a + b.diff, 0),
        benchCovered: Object.keys(bench).length,
        session: this.lastSession(positions),
        periods: this.periodChanges({ dayAbs, dayPct: prevValue ? (dayAbs / prevValue) * 100 : 0 }),
      },
      positions,
      closed: this.ledger.closed.map((p) => ({ key: p.key, name: this.instruments[p.key]?.displayName || p.name, assetClass: p.assetClass, realized: p.realized, dividends: p.dividends, lastActivity: p.lastActivity, invested: p.invested })).sort((a, b) => (b.lastActivity || '').localeCompare(a.lastActivity || '')),
      allocation: {
        ...this.allocationView(positions),
        byClass: group((r) => CLASS[r.assetClass] || 'Sonstige'),
        byCurrency: group((r) => major(r.quoteCurrency || base).cur || base),
        byRegion: group((r) => r.region),
      },
      warnings,
      radar: { date: this.radar.date, at: this.radar.at, usedClaude: this.radar.usedClaude, items: radarItems, counts, running: this.status.radar.running, msg: this.status.radar.msg },
      calendar: { fetched: this.calendar.fetched, diag: this.calendar.diag, events: upcomingEvents, next: cal.nextImportant(upcomingEvents), running: this.status.calendar.running || this.status.earnings.running, msg: this.status.calendar.msg },
      earnings: { at: this.earnings.at, diag: this.earnings.diag, running: this.status.earnings.running },
      plans,
      trades: this.tradesView(),
      taxPlan: this.taxPlan(positions),
      health: this.health,
      reviews: { thesis: positions.filter((r) => r.reviewDue).length, earnings: positions.filter((r) => r.earnings?.reviewDue).length },
      theses: this.theses,
      journal: this.journal.slice().sort((a, b) => b.date.localeCompare(a.date)),
      alerts: this.alerts,
      watchlist: this.watchlistRows(),
      tax: taxYears,
      instruments: Object.values(this.instruments).map((i) => ({ key: i.key, isin: i.isin, name: i.displayName || i.name, assetClass: i.assetClass, symbol: i.symbol ?? null, symbolSource: i.symbolSource, domain: i.domain || '', logo: i.domain ? this.logos[i.domain] || '' : '', open: this.ledger.open.some((p) => p.key === i.key) })),
    };
  }

  // ------------------------------------------------------------------ import & transactions
  importText(fileName, text) {
    const res = importCsv(text);
    const merged = mergeTransactions(this.txs, res.transactions);
    this.txs = merged.all;
    this.save('transactions');
    this.importLog = { at: new Date().toISOString(), file: String(fileName || '').split(/[\\/]/).pop(), format: res.format, added: merged.added, skipped: merged.skipped, warnings: res.warnings.slice(0, 30) };
    this.save('import-log');
    this.recompute();
    this.afterDataChange();
    return this.importLog;
  }

  addTransaction(raw) {
    const tx = normalizeTx({ ...raw, source: 'manual', id: '' });
    tx.id = 'm-' + uid();
    this.txs = mergeTransactions(this.txs, [tx]).all;
    this.save('transactions');
    this.recompute();
    this.afterDataChange();
    return tx;
  }

  deleteTransaction(id) {
    this.txs = this.txs.filter((t) => t.id !== id);
    this.save('transactions');
    this.recompute();
  }

  listTransactions({ key, type, limit = 2000 } = {}) {
    return this.txs.filter((t) => (!key || t.key === key) && (!type || t.type === type))
      .slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit)
      .map((t) => ({ ...t, instrument: t.key ? (this.instruments[t.key]?.displayName || t.name || t.key) : '' }));
  }

  afterDataChange() {
    // fire and forget: resolve new symbols, load quotes and logos
    (async () => {
      await this.resolveSymbols();
      this.adoptWatched();
      await this.refreshQuotes();
      this.liveSync();
      this.scheduleEarnings(500);
      this.scheduleRisk(1500);
      await this.autoDomains();
    })().catch(() => {});
  }

  // ------------------------------------------------------------------ logos
  async ensureLogos() {
    const domains = [...new Set(Object.values(this.instruments).map((i) => i.domain).filter(Boolean))].filter((d) => this.logos[d] === undefined);
    if (!domains.length) return;
    const res = await this.svc.pool(domains.map((d) => () => this.svc.logos.logo(d)), 4);
    domains.forEach((d, i) => { this.logos[d] = res[i] || ''; });
    this.save('cache-logos');
    this.changed();
  }

  // ------------------------------------------------------------------ history & charts
  async ensureDaily(symbol, fromDay) {
    const c = this.daily[symbol];
    const today = localDay();
    if (c && c.from <= fromDay && c.fetched === today) return c;
    // never shorten a cached series: fetch from the earlier of both starts
    const from = c && c.from < fromDay ? c.from : fromDay;
    let res;
    try { res = await this.svc.yahoo.daily(symbol, from); } catch (e) { res = await this.dailyFallback(symbol, from, c?.currency); if (!res) throw e; }
    this.daily[symbol] = { from, fetched: today, currency: res.currency, series: res.series };
    this.save('cache-daily');
    return this.daily[symbol];
  }

  /**
   * Daily closes ending with the current price. The closes are fetched once a day, so without
   * this the long charts and the index comparison would keep the price of that moment.
   * @param {boolean} [force]  also when only the exchange rate has moved today
   */
  withLive(symbol, d, force = false) {
    const q = this.quotes[symbol];
    if (!q || !(q.price > 0) || (q.currency && d.currency && q.currency !== d.currency)) return d.series;
    if (!force && !D.dayQuote(q, D.startOfDay()).traded) return d.series;
    const today = localDay();
    const past = d.series.filter(([k]) => k < today);
    return past.length ? [...past, [today, q.price]] : d.series;
  }

  /** Daily closes and rates of a symbol, both ending with today's values. */
  liveSeries(symbol, d, pair, fx) {
    const moved = pair && fx && this.quotes[pair] && D.dayQuote(this.quotes[pair], D.startOfDay())?.traded;
    return { series: this.withLive(symbol, d, moved), rates: fx ? this.withLive(pair, fx) : null };
  }

  /** daily series converted to the base currency */
  async dailyInBase(symbol, fromDay) {
    const d = await this.ensureDaily(symbol, fromDay);
    const pair = fxPair(this.base, d.currency);
    const { div } = major(d.currency);
    if (!pair) return this.withLive(symbol, d).map(([k, v]) => [k, v / div]);
    const fx = await this.ensureDaily(pair, fromDay);
    const { series, rates } = this.liveSeries(symbol, d, pair, fx);
    const m = new Map(rates);
    let last = rates[0]?.[1];
    return series.map(([k, v]) => { if (m.has(k)) last = m.get(k); return [k, last ? v / div / last : undefined]; }).filter((x) => Number.isFinite(x[1]));
  }

  benchmarkSeries() {
    const s = this.settings.benchmark?.symbol;
    const c = s && this.daily[s];
    if (!c) return null;
    const pair = fxPair(this.base, c.currency);
    if (!pair) return this.withLive(s, c);
    const fx = this.daily[pair];
    if (!fx) return null;
    const { series, rates } = this.liveSeries(s, c, pair, fx);
    const m = new Map(rates);
    let last = rates[0]?.[1];
    return series.map(([k, v]) => { if (m.has(k)) last = m.get(k); return [k, last ? v / last : undefined]; }).filter((x) => Number.isFinite(x[1]));
  }

  async portfolioHistory() {
    const today = localDay();
    if (this._hist && this._hist.day === today && this._hist.txCount === this.txs.length && this._hist.base === this.base && this._hist.quotesAt === this.status.quotes.at && this._hist.account === (this.settings.account || '')) return this._hist;
    const quotesAt = this.status.quotes.at;
    const txs = this.accountTxs();
    const account = this.settings.account || '';
    const from = (this.ledger.firstDate || new Date().toISOString()).slice(0, 10);
    const keys = [...new Set(txs.filter((t) => ['BUY', 'SELL', 'TRANSFER_IN', 'TRANSFER_OUT'].includes(t.type)).map((t) => t.key))];
    const prices = {};
    const missing = [];
    await this.svc.pool(keys.map((k) => async () => {
      const sym = this.instruments[k]?.symbol;
      if (!sym) { missing.push(k); return; }
      const first = txs.find((t) => t.key === k)?.date.slice(0, 10) || from;
      try { prices[k] = await this.dailyInBase(sym, first); } catch { missing.push(k); }
    }), 4);
    let bench = null;
    const bSym = this.settings.benchmark?.symbol;
    if (bSym) { try { bench = await this.dailyInBase(bSym, from); } catch { bench = null; } }
    const h = buildHistory({ transactions: txs, prices, benchmark: bench, to: today });
    this._hist = { day: today, account, quotesAt, txCount: this.txs.length, base: this.base, points: h.points, unpriced: [...new Set([...h.unpriced, ...missing])], prices, bench, txs };
    this.changed(); // benchmark comparison may now be available
    return this._hist;
  }

  rangeStart(range) {
    const d = new Date();
    const map = { '1M': 30, '3M': 91, '6M': 182, '1Y': 365, '3Y': 1095, '5Y': 1826 };
    if (range === 'YTD') return `${d.getFullYear()}-01-01`;
    if (range === 'MAX') return '0000-01-01';
    return dayKey(Date.now() - (map[range] || 30) * 864e5);
  }

  /**
   * @param {{key:string, range:string}} p  key "portfolio" or an instrument key
   */
  async chart({ key = 'portfolio', range = '1D' }) {
    const ck = `${key}|${range}|${this.base}`;
    const hit = this.chartCache.get(ck);
    if (hit && Date.now() - hit.at < (range === '1D' ? 60e3 : range === '1W' ? 10 * 60e3 : 30 * 60e3)) return hit.data;
    let data;
    if (range === '1D') data = await this.todayChart(key);
    else if (range === '1W') data = await this.weekChart(key);
    else data = key === 'portfolio' ? await this.portfolioChart(range) : await this.instrumentChart(key, range);
    this.chartCache.set(ck, { at: Date.now(), data });
    return data;
  }

  /** Quote for a symbol that is not refreshed all the time (sold positions, the rate for them). */
  async looseQuote(symbol) {
    if (this.quotes[symbol]) return this.quotes[symbol];
    this._loose ||= new Map();
    const hit = this._loose.get(symbol);
    if (hit && Date.now() - hit.fetched < 5 * 60e3) return hit;
    const q = await this.fetchDay(symbol);
    if (q) this._loose.set(symbol, q);
    return q;
  }

  /** Price of one share in the base currency since midnight: { start, end, at }. */
  async dayAsset(symbol, mid) {
    const q = await this.looseQuote(symbol);
    const pair = fxPair(this.base, q?.currency);
    const fx = pair ? await this.looseQuote(pair) : null;
    const d = D.dayPosition({ shares: 1, cost: 0, lots: [] }, q, this.base, () => fx, mid);
    return d.priced ? d : null;
  }

  /** Today from midnight: the axis covers the whole day, the line ends now. */
  async todayChart(key) {
    const now = Date.now();
    const mid = D.startOfDay(now);
    if (key === 'portfolio') {
      const open = this.ledger.open;
      if (!open.some((p) => this.quoteOfKey(p.key))) return { kind: 'value', points: [], baseline: 0 };
      const parts = open.map((p) => D.dayPosition(p, this.quoteOfKey(p.key), this.base, (pair) => this.quotes[pair], mid));
      const c = D.dayChart(parts, now);
      const bench = await this.benchLine(c.points.map((p) => p.t), '1D');
      return {
        kind: 'value', currency: this.base, ...c,
        points: c.points.map((p, i) => ({ ...p, r: c.baseline > 0 ? (p.v / c.baseline - 1) * 100 : 0, b: bench?.[i] })),
        ...this.compareInfo('1D', mid), session: this.lastSession(),
        note: 'Von 0 bis 24 Uhr. Vor Börsenöffnung zählt der letzte Kurs von gestern; heute gekaufte Stücke zählen ab ihrem Kaufpreis.',
      };
    }
    const sym = this.instruments[key]?.symbol;
    if (!sym) return { kind: 'price', points: [] };
    const q = await this.looseQuote(sym);
    const d = D.dayQuote(q, mid);
    if (!d) return { kind: 'price', points: [] };
    const part = { start: d.base, end: d.price, at: d.at };
    const row = { value: d.price, quote: q, price: d.price, shares: 1, symbol: sym };
    return { kind: 'price', currency: q.currency, ...D.dayChart([part], now), session: D.lastSession([row], mid), markers: this.markers(key, mid), note: 'Von 0 bis 24 Uhr. Vor Börsenöffnung steht hier der letzte Kurs von gestern.' };
  }

  /** What the depot chart needs for comparing: index name, securities to pick, own trades. */
  compareInfo(range, from) {
    return { benchName: this.settings.benchmark?.name || this.settings.benchmark?.symbol, compare: this.compareList(), trades: this.chartTrades(range, from) };
  }

  /** The index in percent at the given times of a short chart; null when it has no prices. */
  async benchLine(times, range) {
    const sym = this.settings.benchmark?.symbol;
    if (!sym) return null;
    try { return (await this.shortLine(sym, times, range)).map((p) => p.v); } catch { return null; }
  }

  /** One security in percent since midnight ('1D') or since the start of the week window ('1W'). */
  async shortLine(symbol, times, range) {
    if (range === '1D') {
      const a = await this.dayAsset(symbol, D.startOfDay());
      if (!a) throw new Error('keine Kurse');
      return times.map((t, i) => ({ t, v: ((i === times.length - 1 ? a.price : a.at(t)) / a.prev - 1) * 100 }));
    }
    const a = await this.weekAsset(symbol, this.weekStart(), Date.now());
    if (!a) throw new Error('keine Kurse');
    const at = a.reader();
    return times.map((t) => ({ t, v: (at(t) / a.base - 1) * 100 }));
  }

  /** Last trading day of the depot while no exchange has opened today, else null. */
  lastSession(rows = this.positionRows()) {
    return D.lastSession(rows.filter((r) => r.priced).map((r) => ({ value: r.value, quote: this.quotes[r.symbol], price: r.price, shares: r.shares, symbol: r.symbol })), D.startOfDay());
  }

  /** One week back: midnight after the close seven days ago, the same start as the "7 Tage" figure. */
  weekStart() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6); return d.getTime(); }

  /** Five-minute prices of a symbol, kept for ten minutes. */
  async weekRaw(symbol) {
    this._week ||= new Map();
    const hit = this._week.get(symbol);
    if (hit && Date.now() - hit.at < 10 * 60e3) return hit.raw;
    // five trading days cover the week; what trades every day needs seven
    const round = D.is24h(symbol, this.quotes[symbol]?.type);
    const raw = await this.svc.yahoo.chart(symbol, round ? '1mo' : '5d', round ? '15m' : '5m');
    this._week.set(symbol, { at: Date.now(), raw });
    return raw;
  }

  /** Price of one share in the base currency over the week window, ending with the current quote. */
  async weekAsset(symbol, start, now) {
    const raw = await this.weekRaw(symbol);
    if (!raw) return null;
    const live = (s, r) => this.quotes[s] || { price: r.price, time: r.time };
    const price = C.windowPrices(raw, live(symbol, raw), start, now);
    if (!price) return null;
    const pair = fxPair(this.base, raw.currency);
    let rate = null;
    if (pair) {
      const fx = await this.weekRaw(pair);
      rate = fx && C.windowPrices(fx, live(pair, fx), start, now);
      if (!rate) return null;
    }
    return C.inBase(price, major(raw.currency).div, rate);
  }

  /** The last seven days in five-minute steps, with the shares held at each moment. */
  async weekChart(key) {
    const now = Date.now();
    const start = this.weekStart();
    if (key !== 'portfolio') {
      const sym = this.instruments[key]?.symbol;
      if (!sym) return { kind: 'price', points: [] };
      const raw = await this.weekRaw(sym);
      const w = raw && C.windowPrices(raw, this.quotes[sym] || { price: raw.price, time: raw.time }, start, now);
      if (!w) return { kind: 'price', points: [] };
      const at = w.reader();
      return { kind: 'price', currency: raw.currency, points: [{ t: start, v: w.base }, ...w.times.map((t) => ({ t, v: at(t) }))], baseline: w.base, markers: this.markers(key, start) };
    }
    const txs = this.accountTxs();
    const recent = new Set(txs.filter((t) => C.TRADES.includes(t.type) && Date.parse(t.date) > start).map((t) => t.key));
    const keys = [...new Set([...this.ledger.open.map((p) => p.key), ...recent])];
    const assets = {};
    const unpriced = [];
    await this.svc.pool(keys.map((k) => async () => {
      const sym = this.instruments[k]?.symbol;
      const a = sym ? await this.weekAsset(sym, start, now).catch(() => null) : null;
      if (a) assets[k] = a; else unpriced.push(this.nameOf(k));
    }), 4);
    if (!Object.keys(assets).length) return { kind: 'value', points: [], baseline: 0 };
    // every five minutes in which something traded, plus this moment
    const times = [...new Set([...Object.values(assets).flatMap((a) => a.times), now])].filter((t) => t % 300e3 === 0 || t === now).sort((a, b) => a - b);
    let points = C.depotWindow({ txs, assets, times, start });
    const first = points.findIndex((p) => p.v > 0);
    points = first < 0 ? [] : points.slice(first);
    const bench = await this.benchLine(points.map((p) => p.t), '1W');
    points = points.map((p, i) => ({ ...p, b: bench?.[i] }));
    return {
      kind: 'value', currency: this.base, points, baseline: points[0]?.v, unpriced, ...this.compareInfo('1W', start),
      note: 'Die letzten sieben Tage mit den Stücken, die du jeweils hattest. Gewinn und Rendite ohne neu investiertes Geld.',
    };
  }

  async portfolioChart(range) {
    const h = await this.portfolioHistory();
    const from = this.rangeStart(range);
    const slice = h.points.filter((p) => p.day >= from && p.value > 0);
    const rets = sliceReturns(slice);
    const pts = downsample(rets, 500);
    return {
      kind: 'history',
      currency: this.base,
      points: pts.map((p) => ({ t: Date.parse(p.day + 'T12:00:00Z'), v: p.value, inv: p.invested, n: p.netIn, r: p.ret * 100, b: p.benchRet !== undefined ? p.benchRet * 100 : undefined })),
      baseline: pts[0]?.value,
      ...this.compareInfo(range),
      unpriced: h.unpriced.map((k) => this.instruments[k]?.name || k),
      note: 'Echte Historie aus deinen Buchungen. Gewinn und Rendite ohne dein neu investiertes Geld; die Rendite ist zeitgewichtet.',
    };
  }

  async instrumentChart(key, range) {
    const sym = this.instruments[key]?.symbol;
    if (!sym) return { kind: 'price', points: [] };
    let from = this.rangeStart(range);
    if (range === 'MAX') {
      const first = this.accountTxs().find((t) => t.key === key)?.date.slice(0, 10);
      const five = this.rangeStart('5Y');
      from = first && first < five ? first : five;
    }
    const d = await this.ensureDaily(sym, from);
    const pts = this.withLive(sym, d).filter(([k]) => k >= from);
    const out = downsample(pts, 500).map(([k, v]) => ({ t: Date.parse(k + 'T12:00:00Z'), v }));
    return { kind: 'price', currency: d.currency, points: out, baseline: out[0]?.v, markers: this.markers(key, out[0]?.t) };
  }

  markers(key, fromMs = 0) {
    return this.accountTxs().filter((t) => t.key === key && (t.type === 'BUY' || t.type === 'SELL') && Date.parse(t.date) >= fromMs)
      .map((t) => ({ t: Date.parse(t.date), type: t.type, label: `${t.type === 'BUY' ? 'Kauf' : 'Verkauf'} ${fmtNum(t.shares)} × ${fmtNum(t.price)}` }));
  }

  // ------------------------------------------------------------------ radar
  async runRadar({ force = false } = {}) {
    if (this.status.radar.running) return;
    const open = this.ledger.open;
    if (!open.length) return;
    this.status.radar = { running: true, msg: 'Lade Schlagzeilen …' };
    this.changed();
    try {
      const lang = this.settings.radar.newsLang || 'de';
      const heads = await this.svc.pool(open.map((p) => () => this.svc.news.headlines(this.instruments[p.key]?.displayName || p.name, { assetClass: p.assetClass, lang })), 4);
      if (heads.every((h) => !h || !h.length)) throw new Error('Keine Schlagzeilen geladen. Prüfe die Internetverbindung.');
      const tags = { ...(this.radar.tags || {}) };
      const wantClaude = Boolean(this.secrets.getApiKey()) && this.settings.radar.useClaude !== false;
      const todo = [];
      const seen = new Set();
      open.forEach((p, i) => (heads[i] || []).forEach((h) => {
        const k = radarCore.headlineKey(h.title);
        if (seen.has(k)) return;
        seen.add(k);
        // a headline Claude could not place last time is tried again
        if (!tags[k] || force || (wantClaude && tags[k].by === 'keywords')) todo.push({ k, title: h.title, instrument: this.instruments[p.key]?.displayName || p.name });
      }));
      let usedClaude = false;
      let note = '';
      const fresh = new Set();
      if (todo.length && wantClaude) {
        this.status.radar.msg = `Claude ordnet ${todo.length} Schlagzeilen ein …`;
        this.changed();
        const SIZE = 25;
        const batches = [];
        for (let i = 0; i < todo.length; i += SIZE) batches.push(todo.slice(i, i + SIZE).map((t, j) => ({ ...t, id: 'A' + (j + 1) })));
        const errors = [];
        let placed = 0;
        let done = 0;
        await this.svc.pool(batches.map((batch) => async () => {
          try {
            const answer = await this.svc.claude.completeJson({ ...this.claudeAuth(), model: this.settings.claude.model, prompt: radarCore.buildTagPrompt(batch, lang), schema: radarCore.TAG_SCHEMA });
            const parsed = radarCore.parseTagAnswer(answer, batch.map((b) => b.id));
            for (const b of batch) if (parsed[b.id]) { tags[b.k] = parsed[b.id]; fresh.add(b.k); placed++; }
          } catch (e) {
            errors.push(String(e.message || e));
          }
          done++;
          this.status.radar.msg = `Claude ordnet Schlagzeilen ein … ${Math.min(done * SIZE, todo.length)} von ${todo.length}`;
          this.changed();
        }), 3);
        usedClaude = placed > 0;
        this.health.claude = { ok: !errors.length, at: Date.now(), msg: errors.length ? errors[0] : `Radar: ${placed} Schlagzeilen` };
        if (errors.length) {
          note = placed
            ? `Claude hat ${placed} von ${todo.length} Schlagzeilen eingeordnet, den Rest die Schlüsselwort-Regeln. Beim nächsten Lauf versucht Depotwatch es erneut. Grund: ${errors[0]}`
            : `Claude war nicht erreichbar, deshalb gelten diesmal die Schlüsselwort-Regeln. Grund: ${errors[0]}`;
        }
      }
      // whatever Claude did not place in this run: keep an earlier Claude tag, otherwise the keyword rules
      for (const t of todo) if (!fresh.has(t.k) && tags[t.k]?.by !== 'claude') tags[t.k] = radarCore.keywordTag(t.title, t.instrument);
      const before = this.radar.list || {};
      const list = {};
      open.forEach((p, i) => { list[p.key] = radarCore.classify(heads[i] || [], tags); });
      const keep = new Set(heads.flat().filter(Boolean).map((h) => radarCore.headlineKey(h.title)));
      this.radar = { date: localDay(), at: Date.now(), usedClaude: usedClaude || this.radar.usedClaude, tags: Object.fromEntries(Object.entries(tags).filter(([k]) => keep.has(k))), list };
      this.save('cache-radar');
      const newly = open.filter((p) => list[p.key].status === 'betroffen' && before[p.key]?.status !== 'betroffen');
      if (newly.length && this.settings.notifications.radar) {
        this.notify('Radar: neu bewerten', newly.map((p) => `${this.instruments[p.key]?.displayName || p.name}: ${list[p.key].title}`).join('\n').slice(0, 300), { view: 'radar' });
      }
      this.status.radar = { running: false, msg: note || (todo.length ? '' : 'Keine neuen Schlagzeilen, Einstufung unverändert.') };
    } catch (e) {
      this.status.radar = { running: false, msg: 'Radar fehlgeschlagen: ' + (e.message || e) };
    }
    this.changed();
  }

  // ------------------------------------------------------------------ calendar
  async runCalendar() {
    if (this.status.calendar.running) return;
    this.status.calendar = { running: true, msg: 'Lade Termine …' };
    this.changed();
    const diag = [];
    try {
      const now = Date.now();
      const from = new Date(); from.setHours(0, 0, 0, 0);
      let macro = [];
      try {
        const raw = await this.svc.tradingview.economicCalendar(from.getTime(), from.getTime() + 31 * 864e5, this.settings.calendar.countries);
        macro = cal.fromTradingView(raw, { countries: this.settings.calendar.countries });
        diag.push(`TradingView: ${macro.length} Makro-Termine`);
        this.health.macro = { ok: true, at: Date.now(), msg: `${macro.length} Termine (TradingView)` };
      } catch (e) { diag.push(`TradingView nicht erreichbar (${e.message})`); this.health.macro = { ok: false, at: Date.now(), msg: String(e.message || e) }; }
      if (!macro.length && this.hasEodhd()) {
        const { economicEvents } = require('../services/eodhd');
        const countries = this.settings.calendar.countries || ['US', 'EU', 'DE', 'JP', 'GB', 'CN'], day = (ms) => new Date(ms).toISOString().slice(0, 10);
        const rows = (await Promise.all(countries.map((c) => economicEvents(c, day(from.getTime()), day(from.getTime() + 31 * 864e5), this.eod()).catch(() => [])))).flat();
        macro = cal.fromEodhd(rows, { countries });
        diag.push(`EODHD: ${macro.length} Makro-Termine`);
        if (macro.length) this.health.macro = { ok: true, at: Date.now(), msg: `${macro.length} Termine (EODHD)` };
      }
      if (!macro.length && this.svc.forexfactory) {
        try { macro = cal.fromForexFactory(await this.svc.forexfactory()); diag.push(`Forex Factory: ${macro.length}`); } catch (e) { diag.push(`Forex Factory nicht erreichbar (${e.message})`); }
      }
      macro = macro.filter((e) => e.ts >= now - 3600e3);

      // earnings come from their own cache (see features/earnings.js)
      await this.refreshEarnings({ force: true }).catch(() => {});
      const earnings = this.earningsEvents();
      diag.push(this.earnings.diag || '');

      const events = [...macro, ...earnings].sort((a, b) => a.ts - b.ts);
      const notes = { ...(this.calendar.notes || {}) };
      if (this.secrets.getApiKey() && this.settings.calendar.useClaude !== false) {
        const todo = events.filter((e) => !notes[e.id]).slice(0, 45);
        if (todo.length) {
          this.status.calendar.msg = 'Claude schreibt Notizen zu den Terminen …';
          this.changed();
          try {
            const holdings = this.ledger.open.map((p) => this.instruments[p.key]?.displayName || p.name).join(', ');
            const prompt = `Du bist Makro-Stratege. Schreibe zu jedem Termin 1 bis 2 nüchterne Sätze auf Deutsch: über welchen Kanal er auf Märkte wirkt (Zinsen, Dollar, Yen, Öl, Risikoappetit) und welche dieser Depotwerte am stärksten betroffen wären: ${holdings}.
Fokus des Anlegers: ${this.settings.calendar.focus || 'keiner'}. Keine Empfehlungen, keine erfundenen Zahlen.
${todo.map((e, i) => `[${i}] ${e.day} ${e.time || ''} ${e.region} · ${e.title}${e.forecast ? ' · Prognose ' + e.forecast : ''}${e.previous ? ' · zuvor ' + e.previous : ''}`).join('\n')}

Gib für jeden Termin einen Eintrag zurück: {"notes":[{"i":0,"text":"..."}]}`;
            const answer = await this.svc.claude.completeJson({ ...this.claudeAuth(), model: this.settings.claude.model, prompt, schema: NOTES_SCHEMA });
            const j = radarCore.extractJson(answer);
            for (const n of Array.isArray(j.notes) ? j.notes : []) { const e = todo[Number(n?.i)]; if (e && typeof n.text === 'string') notes[e.id] = n.text.slice(0, 500); }
          } catch (e) { diag.push(`Notizen von Claude fehlgeschlagen (${e.message})`); }
        }
      }
      const keepIds = new Set(events.map((e) => e.id));
      this.calendar = { fetched: localDay(), at: Date.now(), events: macro, diag: diag.filter(Boolean).join(' · '), notes: Object.fromEntries(Object.entries(notes).filter(([k]) => keepIds.has(k))) };
      this.save('cache-calendar');
      this.status.calendar = { running: false, msg: events.length ? '' : 'Keine Termine gefunden. ' + diag.join(' · ') };
    } catch (e) {
      this.status.calendar = { running: false, msg: 'Kalender fehlgeschlagen: ' + (e.message || e) };
      this.calendar.diag = diag.join(' · ');
    }
    this.changed();
  }

  /** Macro events and earnings, with top events and the importance of earnings by position size. */
  rankedEvents(rows = this.positionRows()) {
    const weights = Object.fromEntries(rows.map((r) => [r.key, r.weight]));
    const c = this.settings.calendar || {};
    return cal.rankEvents(cal.upcoming([...(this.calendar.events || []).filter((e) => e.kind !== 'earnings'), ...this.earningsEvents()]),
      { top: Array.isArray(c.top) ? c.top : cal.TOP_DEFAULT, earningsWeight: Number.isFinite(c.topEarningsWeight) ? c.topEarningsWeight : 5, weights });
  }

  /** One event as a calendar file, for "add to my calendar". */
  eventIcs(id) {
    const e = this.rankedEvents().find((x) => x.id === id);
    if (!e) throw new Error('Diesen Termin gibt es nicht mehr. Lade den Kalender neu.');
    return { event: e, ics: cal.toIcs([{ ...e, note: this.calendar.notes?.[e.id] || '' }]) };
  }

  calendarIcs({ onlyImportant = false, level } = {}) {
    const lvl = level || (onlyImportant ? 'important' : 'all');
    const events = cal.byLevel(this.rankedEvents(), lvl).map((e) => ({ ...e, note: this.calendar.notes?.[e.id] || '' }));
    return cal.toIcs(events);
  }

  // ------------------------------------------------------------------ alerts & notifications
  checkAlerts() {
    const quotesByKey = {};
    for (const a of this.alerts) {
      const q = this.quoteOfKey(a.key) || this.quotes[a.symbol];
      if (q) quotesByKey[a.key] = { price: q.price, currency: q.currency, dayPct: D.dayPct(q) ?? NaN };
    }
    const rows = Object.fromEntries(this.positionRows().map((r) => [r.key, r]));
    const { alerts, fired } = evaluateAlerts(this.alerts, quotesByKey, rows, localDay());
    if (fired.length) {
      this.alerts = alerts;
      this.save('alerts');
      if (this.settings.notifications.alerts) for (const f of fired) this.notify('Kursalarm', (f.text + (f.note ? `\n${f.note}` : '')).slice(0, 300), { view: 'position', key: f.key });
    }
  }

  checkDayMoves() {
    const lim = Number(this.settings.notifications.dayMovePct) || 0;
    if (!lim) return;
    const today = localDay();
    const memo = this.memo.notified.move?.day === today ? this.memo.notified.move : { day: today, keys: [] };
    const hits = this.positionRows().filter((r) => r.priced && Math.abs(r.dayPct) >= lim && !memo.keys.includes(r.key));
    if (!hits.length) return;
    memo.keys.push(...hits.map((r) => r.key));
    this.memo.notified.move = memo;
    this.save('memo');
    this.notify('Starke Tagesbewegung', hits.map((r) => `${r.name} ${r.dayPct > 0 ? '+' : ''}${r.dayPct.toFixed(1)} %`).join(' · ').slice(0, 300), { view: 'overview' });
  }

  morningBriefing() {
    if (!this.settings.notifications.calendarDay) return;
    const today = localDay();
    if (this.memo.notified.calendarDay === today) return;
    const events = this.rankedEvents().filter((e) => e.day === today && (e.importance >= 3 || (e.kind === 'earnings' && !e.watch)));
    this.memo.notified.calendarDay = today;
    this.save('memo');
    if (events.length) this.notify('Heute wichtig', events.map((e) => `${e.time ? e.time + ' ' : ''}${e.title}`).join(' · ').slice(0, 300), { view: 'calendar' });
  }

  saveAlert(a) {
    const value = Number(a.value);
    if (!['above', 'below', 'move', 'gainLoss'].includes(a.kind) || !Number.isFinite(value)) throw new Error('Ungültiger Alarm');
    const ins = this.instruments[a.key] || {};
    const item = { id: a.id || uid(), key: a.key, name: ins.displayName || ins.name || a.key, kind: a.kind, value, note: String(a.note || '').slice(0, 200), active: a.active !== false, createdAt: a.createdAt || new Date().toISOString() };
    const i = this.alerts.findIndex((x) => x.id === item.id);
    if (i > -1) this.alerts[i] = { ...this.alerts[i], ...item }; else this.alerts.push(item);
    this.save('alerts');
    this.changed();
    return item;
  }

  deleteAlert(id) { this.alerts = this.alerts.filter((a) => a.id !== id); this.save('alerts'); this.changed(); }

  // ------------------------------------------------------------------ thesis & journal
  saveThesis(key, t) {
    const old = this.theses[key] || {};
    const kill = (Array.isArray(t.kill) ? t.kill : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 12);
    const months = Math.max(0, Math.min(36, Number(t.reviewMonths ?? old.reviewMonths) || 0));
    let reviewDate = /^\d{4}-\d{2}-\d{2}$/.test(t.reviewDate || '') ? t.reviewDate : '';
    if (!reviewDate && months) { const d = new Date(); d.setMonth(d.getMonth() + months); reviewDate = localDay(d.getTime()); }
    const status = t.killStatus && typeof t.killStatus === 'object' ? t.killStatus : old.killStatus || {};
    this.theses[key] = {
      thesis: String(t.thesis || '').slice(0, 6000),
      kill,
      killStatus: Object.fromEntries(Object.entries(status).filter(([k, v]) => kill.includes(k) && ['ok', 'wackelt', 'verletzt'].includes(v))),
      kpis: (Array.isArray(t.kpis) ? t.kpis : old.kpis || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 10),
      type: String(t.type ?? old.type ?? '').slice(0, 30),
      horizon: String(t.horizon || '').slice(0, 40),
      reviewMonths: months,
      reviewDate,
      lastReview: t.lastReview || old.lastReview || null,
      lastOutcome: t.lastOutcome || old.lastOutcome || null,
      conviction: Math.max(1, Math.min(5, Number(t.conviction) || 3)),
      baseline: cleanBaseline(t.baseline === undefined ? old.baseline : t.baseline),
      ...(old.autoKill ? { autoKill: old.autoKill } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.save('theses');
    this.changed();
    // measurable criteria are checked right away (figures come from the cache when they are fresh)
    if (this.autoCheckKills) setTimeout(() => this.autoCheckKills({ keys: [key], force: true }).catch(() => {}), 50);
  }

  addJournal(e) {
    const item = {
      id: uid(), key: e.key || '', date: e.date && /^\d{4}-\d{2}-\d{2}/.test(e.date) ? e.date : new Date().toISOString(),
      kind: ['note', 'review', 'decision'].includes(e.kind) ? e.kind : 'note', text: String(e.text || '').trim().slice(0, 6000),
      ...(e.template ? { template: String(e.template).slice(0, 30) } : {}),
      ...(['bestätigt', 'geschwächt', 'gebrochen'].includes(e.outcome) ? { outcome: e.outcome } : {}),
      ...(e.occasion ? { occasion: String(e.occasion).slice(0, 30) } : {}),
      ...(e.title ? { title: String(e.title).trim().slice(0, 120) } : {}),
    };
    if (!item.text) throw new Error('Leerer Eintrag');
    // an entry of today keeps the figures of today, so later you see what you knew
    if (item.key && localDay(Date.parse(item.date)) === localDay()) {
      const f = this.figuresNow(item.key);
      if (f) item.figures = f; else this.fillFigures(item);
    }
    this.journal.push(item);
    this.save('journal');
    this.changed();
    return item;
  }

  updateJournal(id, patch = {}) {
    const j = this.journal.find((x) => x.id === id);
    if (!j) throw new Error('Eintrag nicht gefunden');
    if (typeof patch.text === 'string') { const t = patch.text.trim().slice(0, 6000); if (!t) throw new Error('Leerer Eintrag'); j.text = t; }
    if (typeof patch.title === 'string') { if (patch.title.trim()) j.title = patch.title.trim().slice(0, 120); else delete j.title; }
    j.editedAt = new Date().toISOString();
    this.save('journal');
    this.changed();
    return j;
  }

  deleteJournal(id) { this.journal = this.journal.filter((j) => j.id !== id); this.save('journal'); this.changed(); }

  // ------------------------------------------------------------------ watchlist
  watchlistRows() {
    return this.watchlist.map((w) => {
      const q = w.symbol ? this.quotes[w.symbol] : undefined;
      const price = q?.price;
      return { ...w, price, currency: q?.currency || w.currency, dayPct: D.dayPct(q), sinceAddPct: price && w.priceAtAdd ? (price / w.priceAtAdd - 1) * 100 : undefined, logo: w.domain ? this.logos[w.domain] || '' : '' };
    });
  }

  async watchAdd({ symbol, name, reason, decision = 'beobachten', targetPrice, isin }) {
    let sym = String(symbol || '').trim().toUpperCase();
    if (!sym && isin) { try { sym = String((await this.svc.yahoo.search(isin))[0]?.symbol || '').toUpperCase(); } catch { /* below */ } }
    if (!sym) throw new Error('Symbol fehlt');
    let q = null;
    try { q = await this.svc.yahoo.chart(sym, '1d', '5m'); } catch { /* added without price */ }
    const item = { id: uid(), symbol: sym, ...(catalog.isIsin(isin) ? { isin } : {}), name: name || q?.name || sym, addedAt: new Date().toISOString(), priceAtAdd: q?.price || null, currency: q?.currency || '', quoteType: q?.type || '', reason: String(reason || '').slice(0, 4000), decision, domain: guessDomain(name || q?.name || '', sym, q?.type === 'ETF' ? 'FUND' : q?.type === 'CRYPTOCURRENCY' ? 'CRYPTO' : ''), ...(Number(targetPrice) > 0 ? { targetPrice: Number(targetPrice) } : {}) };
    if (q) this.quotes[sym] = { ...q, points: downsample(q.points, 120).map((p) => [p[0], p[1]]), fetched: Date.now() };
    this.watchlist.push(item);
    this.save('watchlist');
    this.liveSync();
    this.ensureLogos().catch(() => {});
    this.scheduleEarnings(1000);
    this.changed();
    return item;
  }

  watchUpdate(id, patch) {
    const w = this.watchlist.find((x) => x.id === id);
    if (!w) return;
    if (typeof patch.reason === 'string') w.reason = patch.reason.slice(0, 4000);
    if ('targetPrice' in patch) { const v = Number(patch.targetPrice); if (v > 0) w.targetPrice = v; else delete w.targetPrice; delete w.targetHit; }
    if ('riskClass' in patch) { const c = Number(patch.riskClass); if (c >= 1 && c <= 5) w.riskClass = c; else delete w.riskClass; }
    if (['beobachten', 'verworfen', 'gekauft'].includes(patch.decision)) w.decision = patch.decision;
    if (typeof patch.domain === 'string') { w.domain = patch.domain.trim().toLowerCase(); this.ensureLogos().catch(() => {}); }
    this.save('watchlist');
    this.changed();
  }

  watchRemove(id) { this.watchlist = this.watchlist.filter((w) => w.id !== id); this.save('watchlist'); this.liveSync(); this.changed(); }

  // ------------------------------------------------------------------ settings
  setSettings(patch) {
    const before = this.settings;
    this.settings = mergeDeep(this.settings, patch);
    this.save('settings');
    if (before.includeFees !== this.settings.includeFees || before.account !== this.settings.account) this.recompute();
    if (before.account !== this.settings.account) this.portfolioHistory().catch(() => {}); // week, month and year figures of the other account
    if (before.baseCurrency !== this.settings.baseCurrency) {
      for (const ins of Object.values(this.instruments)) if (ins.assetClass === 'CRYPTO' && ins.symbolSource !== 'manual') ins.symbol = cryptoSymbol(ins.key, this.base);
      this.save('instruments');
      this._hist = null;
      this.chartCache.clear();
      this.refreshQuotes().catch(() => {});
    }
    if (before.benchmark?.symbol !== this.settings.benchmark?.symbol) { this._hist = null; this.chartCache.clear(); this.refreshQuotes().catch(() => {}); this.computeRisk({ force: true }).catch(() => {}); }
    if (before.live?.enabled !== this.settings.live?.enabled || before.benchmark?.symbol !== this.settings.benchmark?.symbol || before.dataSources?.eodhd?.enabled !== this.settings.dataSources?.eodhd?.enabled) this.liveSync();
    this.emit('settings', this.settings, before);
    this.changed();
    return this.settings;
  }

  // ------------------------------------------------------------------ export / backup
  positionsCsv() {
    const rows = this.positionRows();
    return toCsv(
      ['Name', 'ISIN', 'Symbol', 'Stück', 'Ø Einstand', 'Einstand gesamt', `Kurs (${this.base})`, `Wert (${this.base})`, 'Gewicht %', 'Heute %', 'Seit Kauf %', `Seit Kauf (${this.base})`],
      rows.map((r) => [r.name, r.isin, r.symbol || '', fmtNum(r.shares), fmtNum(r.avgCost), fmtNum(r.cost), r.priced ? fmtNum(r.price) : '', fmtNum(r.value), fmtNum(r.weight), fmtNum(r.dayPct), fmtNum(r.unrealPct), fmtNum(r.unreal)]),
    );
  }

  transactionsCsv() {
    return toCsv(['Datum', 'Typ', 'ISIN', 'Symbol', 'Name', 'Stück', 'Kurs', 'Betrag', 'Gebühr', 'Steuer', 'Währung', 'Konto'],
      this.txs.map((t) => [t.date.slice(0, 10), t.type, t.isin, t.isin ? '' : t.key, t.name, fmtNum(t.shares), fmtNum(t.price), fmtNum(t.amount), fmtNum(t.fee), fmtNum(t.tax), t.currency, t.account]));
  }

  backup() {
    const instruments = {};
    for (const [k, v] of Object.entries(this.instruments)) instruments[k] = { ...v };
    return JSON.stringify({
      app: 'depotwatch', version: VERSION, exportedAt: new Date().toISOString(),
      transactions: this.txs, instruments, theses: this.theses, journal: this.journal,
      alerts: this.alerts, watchlist: this.watchlist, settings: this.settings,
      plans: this.plans, trades: this.trades, earningsManual: this.earningsManual, companyNotes: this.companyNotes(),
    }, null, 1);
  }

  restore(text) {
    let j;
    try { j = JSON.parse(text); } catch { throw new Error('Die Datei ist keine gültige Sicherung.'); }
    if (j?.app !== 'depotwatch' || !Array.isArray(j.transactions)) throw new Error('Die Datei ist keine Depotwatch-Sicherung.');
    const txs = [];
    for (const t of j.transactions) { try { txs.push(normalizeTx(t)); } catch { /* skip broken rows */ } }
    this.txs = mergeTransactions([], txs).all;
    this.instruments = j.instruments && typeof j.instruments === 'object' ? j.instruments : {};
    this.theses = j.theses && typeof j.theses === 'object' ? j.theses : {};
    this.journal = Array.isArray(j.journal) ? j.journal : [];
    this.alerts = Array.isArray(j.alerts) ? j.alerts : [];
    this.watchlist = Array.isArray(j.watchlist) ? j.watchlist : [];
    this.plans = Array.isArray(j.plans) ? j.plans : [];
    this.trades = this.loadTrades(j.trades);
    this.earningsManual = j.earningsManual && typeof j.earningsManual === 'object' ? j.earningsManual : {};
    if (j.settings) {
      const place = this.settings.backup;
      this.settings = mergeDeep(DEFAULT_SETTINGS, j.settings);
      if (this.settings.claude) this.settings.claude.model = modelId(this.settings.claude.model);
      this._backupPlaceAfterRestore(place);
    }
    if (j.companyNotes && typeof j.companyNotes === 'object') { this.store.set('company-notes', j.companyNotes); this._cnotes = null; }
    for (const n of ['transactions', 'instruments', 'theses', 'journal', 'alerts', 'watchlist', 'settings', 'plans', 'trades', 'earnings-manual']) this.save(n);
    this._hist = null;
    this.recompute();
    this.afterDataChange();
    return { transactions: this.txs.length };
  }

  resetAll() {
    for (const n of ['transactions', 'instruments', 'theses', 'journal', 'alerts', 'watchlist', 'cache-quotes', 'cache-daily', 'cache-radar', 'cache-calendar', 'memo', 'import-log', 'plans', 'trades', 'cache-earnings', 'earnings-manual', 'cache-risk', 'cache-macro-history', 'cache-fundamentals', 'cache-company', 'company-notes', 'cache-macro']) this.store.remove(n);
    this.macroHist = {};
    this._hist = null;
    this.load();
  }
}

/** Company figures saved with the thesis as its starting point. */
function cleanBaseline(b) {
  if (!b || typeof b !== 'object' || !b.m || typeof b.m !== 'object') return null;
  const m = {};
  for (const [k, v] of Object.entries(b.m)) if (/^[a-zA-Z]{1,20}$/.test(k) && Number.isFinite(v)) m[k] = v;
  return { day: /^\d{4}-\d{2}-\d{2}$/.test(b.day || '') ? b.day : localDay(), m };
}

function fmtNum(v) {
  if (!Number.isFinite(v)) return '';
  return Number(v).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(v) < 1 ? 6 : 4 });
}

Object.assign(Engine.prototype,
  require('./features/earnings'),
  require('./features/risk'),
  require('./features/decisions'),
  require('./features/trades'),
  require('./features/reports'),
  require('./features/events'),
  require('./features/logos'),
  require('./features/fundamentals'),
  require('./features/datasources'),
  require('./features/backup'),
  require('./features/live'),
  require('./features/company'),
  require('./features/analyst'),
  require('./features/ideas'),
  require('./features/macro'),
  require('./features/updates'));

module.exports = { Engine, isIsin };
