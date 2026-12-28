'use strict';
/**
 * Engine methods for the optional data providers with the user's own API key: limits per day
 * and minute, the count of calls, the order of the providers and the switch to the free
 * sources (TradingView, Yahoo) when a provider is out of calls or does not cover a value.
 * Mixed into Engine.prototype.
 */
const { PROVIDERS, ORDER, ProviderError, classify } = require('../../services/providers');
const { request } = require('../../services/http');
const F = require('../../core/fundamentals');
const E = require('../../services/eodhd');

const utcDay = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
const nextUtcMidnight = (ms = Date.now()) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); };
const MISS_DAYS = 7;
const OLD_ORDER = 'finnhub,fmp,eodhd,alphavantage'; // the default before version 1.8

module.exports = {
  dsUsage() {
    if (!this._dsUsage) this._dsUsage = this.store.get('datasource-usage', {});
    return this._dsUsage;
  },

  dsSave() {
    clearTimeout(this._dsSaveTimer);
    this._dsSaveTimer = setTimeout(() => this.store.set('datasource-usage', this._dsUsage || {}), 1200);
    this._dsSaveTimer.unref?.();
  },

  dsConfig(id) {
    const P = PROVIDERS[id];
    const c = this.settings.dataSources?.[id] || {};
    const plan = this.dsUsage()[id]?.server?.limit; // what the provider itself says about the plan
    return {
      enabled: c.enabled !== false,
      perDay: Number.isFinite(c.perDay) ? c.perDay : plan > 0 ? plan : P.defaults.perDay,
      perMinute: Number.isFinite(c.perMinute) ? c.perMinute : P.defaults.perMinute,
      usOnly: c.usOnly ?? P.defaults.usOnly,
    };
  },

  dsOrder() {
    const o = this.settings.dataSources?.order;
    const list = Array.isArray(o) ? o.filter((id, i) => PROVIDERS[id] && o.indexOf(id) === i) : [];
    return [...list, ...ORDER.filter((id) => !list.includes(id))];
  },

  /** Today's counters of one provider (UTC day, as the providers count). */
  dsState(id) {
    const u = this.dsUsage();
    const s = (u[id] ||= {});
    const today = utcDay();
    if (s.day !== today) {
      s.day = today;
      s.used = 0;
      if (s.until && s.until < Date.now()) s.until = 0;
    }
    const cut = Date.now() - MISS_DAYS * 864e5;
    s.miss = Object.fromEntries(Object.entries(s.miss || {}).filter(([, t]) => t > cut));
    s.minute = (s.minute || []).filter((t) => t > Date.now() - 60e3);
    return s;
  },

  /** Calls used today: the own count or the provider's, whichever is higher (other programs can use the key too). */
  dsUsed(id) {
    const s = this.dsState(id);
    return Math.max(s.used || 0, s.server && utcDay(s.server.at) === s.day ? s.server.used || 0 : 0);
  },

  dsCanSpend(id, cost) {
    const cfg = this.dsConfig(id);
    const s = this.dsState(id);
    if (s.until && s.until > Date.now()) return false;
    if (cfg.perDay > 0 && this.dsUsed(id) + cost > cfg.perDay) return false;
    if (cfg.perMinute > 0 && s.minute.length + Math.min(cost, cfg.perMinute) > cfg.perMinute) return false;
    return true;
  },

  dsSpend(id, cost) {
    const s = this.dsState(id);
    s.used += cost;
    if (s.server && Number.isFinite(s.server.used)) s.server.used += cost;
    for (let i = 0; i < Math.min(cost, 120); i++) s.minute.push(Date.now());
    this.dsSave();
  },

  dsNote(id, err) {
    const s = this.dsState(id);
    s.lastError = err.message;
    s.lastErrorAt = Date.now();
    if (err.kind === 'limit') s.until = err.until === 'minute' ? Date.now() + 65e3 : nextUtcMidnight();
    if (err.kind === 'auth') s.until = Date.now() + 3600e3; // a refused key: try again in an hour
    this.dsSave();
  },

  /** One request to a provider: adds the key, counts it, reads limit headers, turns errors into ProviderError. */
  async providerCall(id, url, { cost = 1, keyParam, keyHeader, timeout = 20000 } = {}) {
    const key = this.secrets.getKey?.(id);
    if (!key) throw new ProviderError('Kein API-Key hinterlegt', 'auth');
    if (cost > 0 && !this.dsCanSpend(id, cost)) throw new ProviderError('Limit erreicht', 'limit');
    if (cost > 0) this.dsSpend(id, cost);
    const u = new URL(url);
    if (keyParam) u.searchParams.set(keyParam, key);
    const headers = { Accept: 'application/json' };
    if (keyHeader) headers[keyHeader] = key;
    const http = this.svc.providerHttp || request;
    let r;
    try {
      r = await http(u.toString(), { headers, timeout, retries: 0 });
    } catch (e) {
      // never put the address in a message: it can hold the key
      const err = e.status === 429 ? classify(id, 429, '') : new ProviderError(e.status ? `HTTP ${e.status}` : 'nicht erreichbar', 'other');
      this.dsNote(id, err);
      throw err;
    }
    const hget = (n) => (typeof r.headers?.get === 'function' ? r.headers.get(n) : r.headers?.[n]);
    const rem = Number(hget('x-ratelimit-remaining'));
    if (hget('x-ratelimit-remaining') !== null && hget('x-ratelimit-remaining') !== undefined && Number.isFinite(rem)) {
      const s = this.dsState(id);
      s.hdr = { remaining: rem, limit: Number(hget('x-ratelimit-limit')) || undefined, at: Date.now() };
    }
    let body = r.data;
    try { body = JSON.parse(r.data); } catch { /* plain text */ }
    const err = classify(id, r.status, body);
    if (err) {
      this.dsNote(id, err);
      throw err;
    }
    return body;
  },

  /** Providers to ask for a symbol, in the user's order. */
  dsActive(symbol) {
    const out = [];
    for (const id of this.dsOrder()) {
      const P = PROVIDERS[id];
      const cfg = this.dsConfig(id);
      if (!cfg.enabled || !this.secrets.getKey?.(id)) continue;
      const sym = P.symbol(symbol, cfg);
      if (!sym) continue;
      const s = this.dsState(id);
      if (s.miss[symbol]) continue;
      if (!this.dsCanSpend(id, P.perStock)) continue;
      out.push({ id, P, sym });
    }
    return out;
  },

  /** Ask the providers one after another until the figures are complete. */
  async fromProviders(symbol) {
    if (this.hasEodhd()) await this.eodPlan(); // the limits of the plan, not those of the free one
    const parts = [];
    const notes = [];
    const skipped = [];
    const active = new Set(this.dsActive(symbol).map((x) => x.id));
    for (const id of this.dsOrder()) {
      const P = PROVIDERS[id];
      const cfg = this.dsConfig(id);
      if (active.has(id) || !this.secrets.getKey?.(id) || !cfg.enabled || !P.symbol(symbol, cfg) || this.dsState(id).miss[symbol]) continue;
      // has a key and covers the value, but no calls are left right now
      const s = this.dsState(id);
      const day = s.until > Date.now() ? s.until - Date.now() > 120e3 : cfg.perDay > 0 && this.dsUsed(id) + P.perStock > cfg.perDay;
      skipped.push(`${P.name}: ${day ? 'Tageslimit erreicht' : 'Limit pro Minute erreicht'}`);
    }
    for (const { id, P, sym } of this.dsActive(symbol)) {
      try {
        const r = await P.fundamentals(sym, (url, o) => this.providerCall(id, url, o));
        const s = this.dsState(id);
        if (F.hasFigures(r)) {
          parts.push(r);
          s.lastOkAt = Date.now();
          s.lastError = '';
        } else {
          s.miss[symbol] = Date.now();
        }
        this.dsSave();
      } catch (e) {
        if (e.kind === 'unsupported') this.dsState(id).miss[symbol] = Date.now();
        notes.push(`${P.name}: ${e.message}`);
      }
      if (F.isComplete(F.mergeSources(parts))) break;
    }
    if (parts.length || notes.length) this.changed(); // counters on the settings page
    return { parts, notes: [...skipped, ...notes] };
  },

  /** For the settings page. */
  dataSourcesInfo() {
    const now = Date.now();
    return {
      keychain: this.secrets.available?.() ?? null,
      resetAt: nextUtcMidnight(),
      providers: this.dsOrder().map((id) => {
        const P = PROVIDERS[id];
        const cfg = this.dsConfig(id);
        const s = this.dsState(id);
        return {
          id, name: P.name, info: P.info, signup: P.signup, pricing: P.pricing, perStock: P.perStock,
          hasKey: Boolean(this.secrets.getKey?.(id)), ...cfg, usOnlyOption: P.defaults.usOnly !== undefined,
          used: this.dsUsed(id), areas: s.areas || null, plan: s.server?.type || '', minuteUsed: s.minute.length, until: s.until > now ? s.until : 0,
          lastError: s.lastError || '', lastErrorAt: s.lastErrorAt || 0, lastOkAt: s.lastOkAt || 0,
          server: s.server || null, hdr: s.hdr && now - s.hdr.at < 120e3 ? s.hdr : null,
        };
      }),
    };
  },

  async setProviderKey(id, key) {
    if (!PROVIDERS[id]) throw new Error('Unbekannter Anbieter');
    const r = await this.secrets.setKey(id, key);
    const s = this.dsState(id);
    Object.assign(s, { until: 0, lastError: '', miss: {}, server: null, areas: null });
    if (id === 'eodhd') {
      this._planAsked = 0;
      // the widest source comes first, unless the user has sorted the list
      const order = this.settings.dataSources?.order || [];
      if (!order.length || order.join() === OLD_ORDER) this.setSettings({ dataSources: { order: ['eodhd', ...ORDER.filter((x) => x !== 'eodhd')] } });
      if (this.live) { this.live.stop(); this.live = null; } // it starts again below, once the plan is known
      E.forget();
      this.eodAgain();
      this.providerUsage().catch(() => {}).then(() => this.liveSync());
    }
    this.dsSave();
    // figures loaded without the provider are fetched again on the next look
    this.fundCache().bySymbol = {};
    this.saveFund();
    this.changed();
    return r;
  },

  clearProviderKey(id) {
    if (!PROVIDERS[id]) throw new Error('Unbekannter Anbieter');
    this.secrets.clearKey?.(id);
    if (id === 'eodhd') { Object.assign(this.dsState(id), { server: null, areas: null }); this.dsSave(); this.liveSync(); }
    this.changed();
    return true;
  },

  setProviderConfig(id, patch = {}) {
    if (!PROVIDERS[id]) throw new Error('Unbekannter Anbieter');
    const clean = {};
    if (typeof patch.enabled === 'boolean') clean.enabled = patch.enabled;
    if (typeof patch.usOnly === 'boolean') clean.usOnly = patch.usOnly;
    for (const k of ['perDay', 'perMinute']) if (patch[k] !== undefined) clean[k] = Math.max(0, Math.min(1e7, Math.round(Number(patch[k]) || 0)));
    if (clean.perDay !== undefined || clean.perMinute !== undefined) this.dsState(id).until = 0;
    return this.setSettings({ dataSources: { [id]: clean } });
  },

  moveProvider(id, dir) {
    const order = this.dsOrder();
    const i = order.indexOf(id);
    const j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= order.length) return order;
    [order[i], order[j]] = [order[j], order[i]];
    this.setSettings({ dataSources: { order } });
    return order;
  },

  /** The provider's own count where it has one (EODHD); costs no call. */
  async providerUsage() {
    for (const id of this.dsOrder()) {
      const P = PROVIDERS[id];
      if (!P.usage || !this.secrets.getKey?.(id)) continue;
      const s = this.dsState(id);
      if (s.server && Date.now() - s.server.at < 5 * 60e3) continue;
      try { const u = await P.usage((x, o) => this.providerCall(id, x, o)); if (id === 'eodhd') this.eodServer(u); else s.server = { ...u, at: Date.now() }; } catch { /* shown as last error */ }
    }
    this.dsSave();
    this.changed();
    return true;
  },

  /**
   * Asks every area of the EODHD plan once (about 60 of 100,000 calls) and remembers what is included.
   * @returns {{ok:boolean, text:string, areas:{id,label,ok,msg}[]}}
   */
  async checkEodhd() {
    const s = this.dsState('eodhd');
    s.until = 0;
    const call = this.eod();
    let u;
    try { u = await E.user(call); this.eodServer(u); } catch (e) { if (e.kind === 'auth') throw new Error('EODHD hat den Key abgelehnt. Prüf ihn auf eodhd.com unter Settings.'); }
    const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    const n = (x, what) => { const k = Array.isArray(x) ? x.length : Object.keys(x || {}).length; if (!k) throw new Error('keine Daten'); return `${k} ${what}`; };
    const tests = [
      ['fundamentals', 'Geschäftszahlen', async () => { const r = await E.company('AAPL.US', call); if (!r?.part?.annual?.length) throw new Error('keine Daten'); return `Apple: ${r.part.annual.length} Jahre, ${r.part.quarterly.length} Quartale`; }],
      ['prices', 'Tageskurse', async () => n(await E.daily('AAPL.US', day(30), call), 'Tage')],
      ['intraday', 'Kurse im Minutentakt', async () => n(await E.intraday('AAPL.US', '5m', Date.now() - 6 * 864e5, Date.now(), call), 'Kerzen')],
      ['news', 'Nachrichten mit Text', async () => n(await E.news('AAPL.US', { limit: 5 }, call), 'Artikel')],
      ['sentiment', 'Nachrichtenstimmung', async () => n(await E.sentiment('AAPL.US', day(30), day(0), call), 'Tage')],
      ['calendar', 'Termine und Dividenden', async () => n(await E.earnings(['AAPL.US'], call), 'Wert')],
      ['filings', 'Pflichtmeldungen und Insider (USA)', async () => n(await E.insiders('AAPL.US', call), 'Insider-Geschäfte')],
      ['congress', 'Geschäfte im US-Kongress', async () => n(await E.congress('AAPL', call), 'Geschäfte')],
      ['screener', 'Aktiensuche', async () => n(await E.screener({ filters: [['exchange', '=', 'us'], ['market_capitalization', '>', 1e11]], limit: 5 }, call), 'Treffer')],
      ['macro', 'Zinsen und Konjunktur', async () => n(await E.yields(new Date().getUTCFullYear(), false, call), 'Tage')],
    ];
    const areas = [];
    for (const [id, label, fn] of tests) {
      try { areas.push({ id, label, ok: true, msg: await fn() }); } catch (e) { areas.push({ id, label, ok: false, msg: String(e.message || e) }); if (e.kind === 'auth' || e.kind === 'limit') break; }
    }
    s.areas = areas;
    if (areas.some((a) => a.ok)) { this.eodAgain(); s.lastOkAt = Date.now(); }
    this.dsSave();
    this.liveSync();
    this.changed();
    const good = areas.filter((a) => a.ok).length;
    return { ok: good > 0, areas, text: good === tests.length ? `Alles freigeschaltet: ${good} von ${tests.length} Bereichen antworten.` : `${good} von ${tests.length} Bereichen antworten.` };
  },

  /** Checks the key with one real request for Apple and says what came back. */
  async testProvider(id) {
    const P = PROVIDERS[id];
    if (!P) throw new Error('Unbekannter Anbieter');
    if (!this.secrets.getKey?.(id)) throw new Error('Trag zuerst einen API-Key ein.');
    if (id === 'eodhd') {
      const u = await E.user(this.eod()).catch((e) => { if (e.kind === 'auth') throw new Error(`EODHD: ${e.message}.`); return null; });
      if (!u || u.limit > 100) return this.checkEodhd();
    }
    const s = this.dsState(id);
    if (s.until && s.lastError !== 'Tageslimit erreicht') s.until = 0;
    const call = (u, o) => this.providerCall(id, u, o);
    let server = null;
    if (P.usage) {
      try {
        server = await P.usage(call);
        s.server = { ...server, at: Date.now() };
      } catch (e) {
        if (e.kind === 'auth') throw new Error(`${P.name}: ${e.message}.`);
      }
      if (server?.limit && server.limit <= 100) {
        s.lastOkAt = Date.now();
        s.lastError = '';
        this.dsSave();
        this.changed();
        return { ok: true, text: `Key gültig. ${P.name} meldet heute ${server.used ?? 0} von ${server.limit} Abrufen. Den Abruf der Kennzahlen teste ich nicht, weil er 10 Abrufe kostet. Fundamentaldaten gibt es bei EODHD erst im bezahlten Tarif.` };
      }
    }
    let r;
    try {
      r = await P.fundamentals(P.symbol('AAPL', { ...this.dsConfig(id), usOnly: true }) || 'AAPL', call);
    } catch (e) {
      this.changed();
      throw new Error(`${P.name}: ${e.message}.`);
    }
    const n = Object.values(r.m || {}).filter(Number.isFinite).length;
    s.lastOkAt = Date.now();
    s.lastError = '';
    this.dsSave();
    this.changed();
    return { ok: true, text: `Verbunden. Für Apple kamen ${n} Kennzahlen, ${r.quarters.length} Quartale und ${r.epsHistory.length} Quartale Gewinn je Aktie gegen die Erwartung.` };
  },
};
