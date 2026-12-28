'use strict';
/**
 * Engine methods for precise prices: the live stream (EODHD, own key), which updates quotes
 * between two refreshes, and candles with indicators for every value and time frame.
 * Mixed into Engine.prototype.
 */
const E = require('../../services/eodhd');
const { Live, MAX } = require('../../services/live');
const T = require('../../core/technicals');
const D = require('../../core/day');
const { fxPair } = require('../../core/fx');

const MINUTE = 60e3, DAY = 864e5;
const INTERVALS = {
  '5m': { label: '5 Min.', back: 8 * DAY, yahoo: ['5d', '5m'], ttl: 60e3 },
  '1h': { label: '1 Std.', back: 180 * DAY, yahoo: ['6mo', '1h'], ttl: 5 * MINUTE },
  '1d': { label: '1 Tag', back: 6 * 366 * DAY, ttl: 15 * MINUTE },
  '1w': { label: '1 Woche', back: 21 * 366 * DAY, ttl: 60 * MINUTE },
};

module.exports = {
  // ------------------------------------------------------------------ EODHD access
  hasEodhd() { return Boolean(this.secrets.getKey?.('eodhd')) && this.dsConfig('eodhd').enabled; },

  /** `call` for services/eodhd.js: adds the key and counts against the plan. */
  eod() {
    return async (url, o) => {
      if (o?.cost !== 0) await this.eodPlan();
      return this.providerCall('eodhd', url, o);
    };
  },

  /**
   * Asks EODHD once what the plan allows before the first counted call, so a new key is never
   * measured against the limits of the free plan.
   */
  eodPlan() {
    const s = this.dsState('eodhd'), now = Date.now(), known = s.server?.limit;
    // the small limit of the free plan is asked again now and then: the plan may have been upgraded since
    const fresh = known > 100 ? 12 * 3600e3 : 10 * MINUTE;
    if ((known > 0 && now - (s.server.at || 0) < fresh) || (this._planAsked && now - this._planAsked < 60e3)) return this._plan || Promise.resolve();
    this._planAsked = now;
    this._plan = E.user((url, o) => this.providerCall('eodhd', url, o)).then((u) => this.eodServer(u)).catch(() => {});
    return this._plan;
  },

  /** Remembers what EODHD says about the plan; after an upgrade everything that was missing is asked again. */
  eodServer(u) {
    if (!(u?.limit > 0)) return;
    const s = this.dsState('eodhd'), before = s.server?.limit || 0;
    s.server = { ...u, at: Date.now() };
    if (before > 0 && u.limit > before) this.eodAgain();
    this.dsSave();
  },

  /** Forgets every "not in your plan": used after a new key, an upgrade and the check of the plan. */
  eodAgain() {
    Object.assign(this.dsState('eodhd'), { until: 0, lastError: '', miss: {} });
    const c = this.companyCache();
    for (const x of Object.values(c.extra)) for (const k of Object.keys(x)) if (x[k]?.error) delete x[k];
    for (const r of Object.values(c.bySymbol)) { delete r.tried; delete r.retryAt; }
    for (const x of Object.values(this.macroCache().series)) if (x.error) x.at = 0;
    this._bars?.clear();
    this.saveCompany();
    // a stream that waits after a refused key starts again right away
    if (this.live && !this.live.status().some) { this.live.stop(); this.live = null; this.liveSync(); }
  },

  // ------------------------------------------------------------------ live stream
  liveWanted() {
    const feeds = { us: [], eu: [], forex: [], crypto: [] };
    const map = new Map(); // feed|symbol -> yahoo symbols
    const add = (y) => {
      const l = E.liveOf(y);
      if (!l) return;
      const k = `${l.feed}|${l.symbol}`;
      // the places go to the depot first, whatever the market
      if (!map.has(k) && map.size >= MAX) return;
      if (!map.has(k)) { map.set(k, new Set()); feeds[l.feed].push(l.symbol); }
      map.get(k).add(y);
    };
    const open = this.positionRows ? this.ledger.open.map((p) => this.instruments[p.key]?.symbol).filter(Boolean) : [];
    for (const s of open) add(s);
    for (const s of [...open, ...this.trades.filter((t) => t.status !== 'closed').map((t) => t.symbol), ...this.watchlist.map((w) => w.symbol)]) { const p = s && fxPair(this.base, this.quotes[s]?.currency); if (p) add(p); }
    if (open.some((s) => /-(EUR)$/.test(s))) add('EURUSD=X');
    for (const t of this.trades) if (t.status !== 'closed') add(t.symbol); // a stop needs the current price more than an idea
    for (const w of this.watchlist) if (w.symbol && w.decision !== 'verworfen') add(w.symbol);
    if (this.settings.benchmark?.symbol) add(this.settings.benchmark.symbol);
    for (const s of this._liveExtra || []) add(s);
    return { feeds, map };
  },

  /** Starts, updates or stops the stream; safe to call at any time. */
  liveSync() {
    const want = this.settings.live?.enabled !== false && this.hasEodhd();
    if (!want) { if (this.live) { this.live.stop(); this.live = null; this.changed(); } return; }
    const { feeds, map } = this.liveWanted();
    this._liveMap = map;
    if (!this.live) {
      this.live = new Live({
        key: () => this.secrets.getKey?.('eodhd'), WebSocketImpl: this.svc.WebSocket,
        onTick: (feed, tick) => this.onTick(feed, tick), onStatus: () => { this.health.live = this.liveHealth(); this.changed(); },
      });
    }
    this.live.set(feeds);
    this.live.start();
  },

  liveHealth() {
    const s = this.live?.status();
    if (!s) return undefined;
    if (!s.supported) return { ok: false, at: Date.now(), msg: 'Diese Version unterstützt keine Livekurse.' };
    return { ok: s.some, at: Date.now(), msg: s.some ? `${s.symbols} Werte live${s.error ? ` (${s.error})` : ''}` : s.error || 'verbindet …' };
  },

  /** One trade: updates the quote, today's minute line and tells the window at most once a second. */
  onTick(feed, tick) {
    const targets = this._liveMap?.get(`${feed}|${tick.symbol}`);
    if (!targets) return;
    for (const y of targets) {
      const q = this.quotes[y];
      if (!q || !(q.price > 0)) continue;
      let price = tick.price;
      if (feed === 'crypto' && /-EUR$/.test(y)) { const r = this.quotes['EURUSD=X']?.price; if (!(r > 0)) continue; price /= r; }
      // pence and pounds, or a wrongly matched symbol: never overwrite a price with something else
      const ref = q.live?.price || q.price;
      if (price / ref > 1.6 || price / ref < 0.6) { if (price / ref > 60 && price / ref < 160) price /= 100; else if (ref / price > 60 && ref / price < 160) price *= 100; else continue; }
      if (tick.session === 'extended-hours') { q.ext = { price, time: tick.t }; this._liveDirty = true; continue; }
      if (tick.t < (q.time || 0)) continue;
      q.price = price;
      q.time = tick.t;
      q.live = { price, time: tick.t };
      delete q.ext;
      const pts = (q.points ||= []);
      const m = Math.floor(tick.t / MINUTE) * MINUTE, last = pts[pts.length - 1];
      if (last && last[0] >= m) last[1] = price; else pts.push([m, price]);
      if (pts.length > 1600) pts.splice(0, pts.length - 1600);
      this._liveDirty = true;
    }
    if (this._liveDirty && !this._liveTimer) {
      this._liveTimer = setTimeout(() => {
        this._liveTimer = null;
        if (!this._liveDirty) return;
        this._liveDirty = false;
        for (const k of this.chartCache.keys()) if (k.includes('|1D|')) this.chartCache.delete(k);
        this.emit('live', this.livePatch());
        if (Date.now() - (this._liveAlerts || 0) > 15e3) { this._liveAlerts = Date.now(); this.checkAlerts(); this.checkPlans(); this.checkTrades({ live: true }); this.checkWatchTargets(); }
      }, this.settings.live?.everyMs || 1000);
      this._liveTimer.unref?.();
    }
  },

  totalsOf(rows) {
    const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
    const value = sum('value'), cost = sum('cost'), dayAbs = sum('dayAbs'), before = value - dayAbs;
    return { value, dayAbs, dayPct: before ? (dayAbs / before) * 100 : 0, unreal: value - cost, unrealPct: cost ? (value / cost - 1) * 100 : 0 };
  },

  /** The few numbers that move: per position, per watchlist value and in total. */
  livePatch() {
    const rows = this.positionRows();
    const t = this.totalsOf(rows);
    return {
      at: Date.now(),
      rows: Object.fromEntries(rows.filter((r) => r.priced).map((r) => [r.key, { price: r.price, priceLocal: r.priceLocal, value: r.value, dayPct: r.dayPct, dayAbs: r.dayAbs, unreal: r.unreal, unrealPct: r.unrealPct, weight: r.weight }])),
      watch: Object.fromEntries(this.watchlistRows().filter((w) => w.price).map((w) => [w.id, { price: w.price, dayPct: w.dayPct }])),
      trades: this.tradesLive(),
      totals: t,
    };
  },

  /** For the settings page and the badge next to a price. */
  liveInfo() {
    const s = this.live?.status();
    return { active: Boolean(this.live), ...(s || {}), enabled: this.settings.live?.enabled !== false, hasKey: Boolean(this.secrets.getKey?.('eodhd')) };
  },

  // ------------------------------------------------------------------ candles
  /**
   * Bars and indicators of a value. Source: EODHD with the user's key, otherwise Yahoo.
   * @param {{symbol:string, interval:'5m'|'1h'|'1d'|'1w'}} p
   */
  async candles({ symbol, interval = '1d' }) {
    const I = INTERVALS[interval];
    if (!symbol || !I) throw new Error('Unbekannter Zeitraum');
    this._bars ||= new Map();
    const ck = `${symbol}|${interval}`;
    let hit = this._bars.get(ck);
    if (!hit || Date.now() - hit.at > I.ttl) {
      hit = { at: Date.now(), ...(await this._loadBars(symbol, interval)) };
      this._bars.set(ck, hit);
      if (this._bars.size > 60) this._bars.delete(this._bars.keys().next().value);
    }
    const bars = this._withLastPrice(symbol, hit.bars, interval, hit.currency);
    const c = bars.map((b) => b.c);
    const r = (a) => a.map((x) => (Number.isFinite(x) ? Math.round(x * 1e4) / 1e4 : null));
    const bb = T.bollinger(c), m = T.macd(c);
    const n = { '5m': 700, '1h': 900, '1d': 800, '1w': 620 }[interval];
    const cut = (a) => a.slice(-n);
    const lines = interval === '1w' ? { ema10: r(T.ema(c, 10)), sma40: r(T.sma(c, 40)) } : { ema20: r(T.ema(c, 20)), sma50: r(T.sma(c, 50)), sma200: r(T.sma(c, 200)) };
    return {
      symbol, interval, currency: hit.currency, source: hit.source, at: hit.at,
      bars: cut(bars).map((b) => [b.t, b.o, b.h, b.l, b.c, b.v ?? null]),
      ind: { ...Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, cut(v)])), bbUp: cut(r(bb.up)), bbLow: cut(r(bb.low)), rsi: cut(r(T.rsi(c))), macd: cut(r(m.line)), macdSignal: cut(r(m.signal)), macdHist: cut(r(m.hist)) },
      picture: interval === '1d' ? T.picture(bars) : null,
    };
  },

  async _loadBars(symbol, interval) {
    const from = Date.now() - INTERVALS[interval].back;
    const code = this.hasEodhd() ? E.codeOf(symbol) : null;
    const long = interval === '1d' || interval === '1w';
    if (code && !/\.CC$/.test(code)) {
      try {
        const call = this.eod();
        let bars;
        if (long) {
          const [raw, sp] = await Promise.all([E.daily(code, new Date(from).toISOString().slice(0, 10), call), this.splitsOf(symbol)]);
          bars = T.adjustBars(raw, sp, { volume: false });
          if (interval === '1w') bars = T.group(bars, 'week');
        } else {
          bars = await E.intraday(code, interval, from, Date.now(), call);
          bars = T.adjustBars(bars, await this.splitsOf(symbol));
          // the running session is not in the history yet: the live service has its minutes
          const l = E.liveOf(symbol);
          if (l && (l.feed === 'us' || l.feed === 'eu')) {
            const mins = await E.minuteBars(l.feed, l.symbol, call).catch(() => []);
            const last = bars.at(-1)?.t || 0;
            bars = [...bars, ...bucket(mins, interval === '5m' ? 5 * MINUTE : 60 * MINUTE).filter((b) => b.t > last)];
          }
        }
        if (bars.length > 20) return { bars, currency: this.quotes[symbol]?.currency || '', source: 'EODHD' };
      } catch { /* Yahoo below */ }
    }
    const y = this.svc.yahoo;
    if (long) {
      const r = await y.bars(symbol, { from: new Date(from).toISOString().slice(0, 10) });
      return { bars: interval === '1w' ? T.group(r.bars, 'week') : r.bars, currency: r.currency, source: 'Yahoo' };
    }
    const [range, step] = INTERVALS[interval].yahoo;
    const r = await y.bars(symbol, { range, interval: step });
    return { bars: r.bars, currency: r.currency, source: 'Yahoo' };
  },

  /** The current price closes the last bar (or opens a new one). */
  _withLastPrice(symbol, bars, interval, currency) {
    const q = this.quotes[symbol];
    if (!q || !(q.price > 0) || !bars.length || (currency && q.currency && q.currency !== currency)) return bars;
    const t = q.time || Date.now(), last = bars[bars.length - 1];
    if (t <= last.t && interval !== '1d' && interval !== '1w') return bars;
    if (q.price / last.c > 1.8 || q.price / last.c < 0.55) return bars;
    const day = (x) => new Date(x).toISOString().slice(0, 10);
    const same = interval === '1d' ? day(t) === day(last.t) : interval === '1w' ? t - last.t < 5 * DAY && new Date(t).getUTCDay() >= new Date(last.t).getUTCDay() : t - last.t < (interval === '5m' ? 5 : 60) * MINUTE;
    if (day(t) < day(last.t)) return bars;
    if (same) return [...bars.slice(0, -1), { ...last, c: q.price, h: Math.max(last.h, q.price), l: Math.min(last.l, q.price) }];
    const step = interval === '5m' ? 5 * MINUTE : interval === '1h' ? 60 * MINUTE : DAY;
    const pts = (q.points || []).filter(([x]) => x >= D.startOfDay(t)).map((p) => p[1]);
    const open = interval === '1d' && pts.length ? pts[0] : last.c;
    const hi = interval === '1d' && pts.length ? Math.max(...pts, q.price) : Math.max(open, q.price), lo = interval === '1d' && pts.length ? Math.min(...pts, q.price) : Math.min(open, q.price);
    return [...bars, { t: interval === '1d' || interval === '1w' ? Date.parse(day(t) + 'T00:00:00Z') : Math.floor(t / step) * step, o: open, h: hi, l: lo, c: q.price, v: undefined }];
  },

  /** Share splits of a value: [[day, factor]], kept for a week; undefined if nobody knows. */
  async splitsOf(symbol) {
    const c = this.companyCache();
    const hit = c.splits[symbol];
    if (hit && Date.now() - hit.at < 7 * DAY) return hit.list;
    let list;
    const code = this.hasEodhd() ? E.codeOf(symbol) : null;
    if (code && !/\.(CC|FOREX|INDX)$/.test(code)) { try { list = await E.splits(code, this.eod()); } catch { /* Yahoo below */ } }
    if (!list) { try { list = (await this.svc.yahoo.daily(symbol, '2005-01-01')).splits; } catch { /* unknown */ } }
    if (!Array.isArray(list)) return hit?.list;
    c.splits[symbol] = { at: Date.now(), list };
    this.saveCompany();
    return list;
  },
};

/** One-minute bars -> bars of a longer step. */
function bucket(mins, step) {
  const out = [];
  for (const b of mins) {
    const t = Math.floor(b.t / step) * step, l = out[out.length - 1];
    if (l && l.t === t) { l.h = Math.max(l.h, b.h); l.l = Math.min(l.l, b.l); l.c = b.c; l.v = (l.v || 0) + (b.v || 0); } else out.push({ ...b, t });
  }
  return out;
}
