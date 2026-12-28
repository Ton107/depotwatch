'use strict';
/**
 * Engine methods for companies: accounts over many years, valuation, rules, the user's own
 * assumptions and the extras of the EODHD plan (news with texts, sentiment, insiders, US Congress,
 * filings, revenue by segment). Works for positions, the watchlist and any stock that was looked up.
 * Mixed into Engine.prototype.
 */
const E = require('../../services/eodhd');
const C = require('../../core/company');
const I = require('../../core/insight');
const Q = require('../../core/quality');
const V = require('../../core/valuation');
const S = require('../../core/sec');
const D = require('../../core/day');
const catalog = require('../../core/catalog');
const { major } = require('../../core/fx');
const { fold, relevant, sectorDe, regionDe, regionOf, countryDe } = require('../../core/names');

const DAY = 864e5, HOUR = 3600e3;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const YEARS = 11;
/** How long the extras stay fresh; what the plan does not include is asked again after six hours. */
const TTL = { news: HOUR, sentiment: 12 * HOUR, insiders: DAY, congress: DAY, filings: 12 * HOUR, segments: 7 * DAY, dividends: DAY };
const MAX_CACHED = 120;
/** An answer like "not in your plan" holds for hours, a full minute limit or a dropped line does not. */
const errorTtl = (hit) => (hit.passing ? 10 * 60e3 : 6 * HOUR);
const passing = (e) => e?.kind !== 'unsupported' && e?.kind !== 'plan';

module.exports = {
  // ------------------------------------------------------------------ storage
  companyCache() {
    if (!this._company) {
      const c = this.store.get('cache-company', {});
      this._company = { v: 1, bySymbol: c.bySymbol || {}, splits: c.splits || {}, extra: c.extra || {}, tickers: c.tickers || null };
    }
    return this._company;
  },
  saveCompany() {
    const c = this.companyCache();
    const list = Object.entries(c.bySymbol);
    if (list.length > MAX_CACHED) for (const [k] of list.sort((a, b) => a[1].at - b[1].at).slice(0, list.length - MAX_CACHED)) { delete c.bySymbol[k]; delete c.extra[k]; }
    this.store.set('cache-company', c);
  },
  /** The user's own work: scenarios, assumptions, analyses and questions. Part of the backup. */
  companyNotes() {
    if (!this._cnotes) { const n = this.store.get('company-notes', {}); this._cnotes = { criteria: n.criteria || null, byId: n.byId || {}, depot: n.depot || [], macro: n.macro || [], compare: n.compare || [] }; }
    return this._cnotes;
  },
  saveNotes() { this.store.set('company-notes', this.companyNotes()); },
  notesOf(id) { return (this.companyNotes().byId[id] ||= { analyses: [], questions: [] }); },

  // ------------------------------------------------------------------ which company?
  /** id = key of a position, or "W:<symbol>" for the watchlist and looked-up stocks. */
  subject(id) {
    const s = String(id || '').trim();
    const ins = this.instruments[s];
    if (ins) return { id: s, key: s, symbol: ins.symbol || '', name: ins.displayName || ins.name || s, isin: ins.isin || '', assetClass: ins.assetClass || 'STOCK', domain: ins.domain || '', held: this.ledger.open.some((p) => p.key === s) };
    const sym = s.replace(/^W:/, '');
    const same = Object.values(this.instruments).find((i) => i.symbol && i.symbol === sym);
    if (same) return this.subject(same.key);
    const w = this.watchlist.find((x) => x.symbol === sym || x.id === s);
    if (w) {
      if (w.isin && this.instruments[w.isin]) return this.subject(w.isin);
      return { id: `W:${w.symbol}`, symbol: w.symbol, name: w.name || w.symbol, isin: w.isin || '', assetClass: w.quoteType === 'ETF' ? 'FUND' : w.quoteType === 'CRYPTOCURRENCY' ? 'CRYPTO' : 'STOCK', domain: w.domain || '', held: false, watchId: w.id };
    }
    if (!/^[A-Za-z0-9.-]{1,20}$/.test(sym)) throw new Error('Unbekanntes Unternehmen');
    const known = this._looked?.get(sym) || catalog.bySymbol(sym);
    return { id: `W:${sym}`, symbol: sym, name: known?.name || sym, isin: known?.isin || '', assetClass: known?.assetClass || 'STOCK', domain: known?.domain || '', held: false, lookup: true };
  },

  /** Remembers the name of a stock the user picked in the search. */
  companyLook({ symbol, name, isin, assetClass, domain } = {}) {
    const sym = String(symbol || '').trim().toUpperCase();
    if (!sym) throw new Error('Ohne Kurssymbol geht es nicht.');
    (this._looked ||= new Map()).set(sym, { name: String(name || sym).slice(0, 100), isin: isin || '', assetClass: assetClass || 'STOCK', domain: domain || '' });
    return this.subject(`W:${sym}`).id;
  },

  /** Notes that were made while a stock was only watched follow it into the depot. */
  adoptWatched() {
    let moved = false;
    for (const ins of Object.values(this.instruments)) {
      const from = ins.symbol && `W:${ins.symbol}`;
      if (!from || from === ins.key) continue;
      if (this.theses[from]) {
        const old = this.theses[from], now = this.theses[ins.key];
        if (!now?.thesis) this.theses[ins.key] = { ...old, ...(now || {}), thesis: old.thesis, kill: now?.kill?.length ? now.kill : old.kill };
        else if (old.thesis && old.thesis !== now.thesis) this.addJournal({ key: ins.key, kind: 'note', text: `These aus der Watchlist: ${old.thesis}${old.kill?.length ? `\n\nKill-Kriterien: ${old.kill.join('; ')}` : ''}` });
        delete this.theses[from];
        moved = true;
      }
      for (const j of this.journal) if (j.key === from) { j.key = ins.key; moved = true; }
      const n = this.companyNotes().byId;
      if (n[from]) {
        const a = n[ins.key], b = n[from], both = (k) => [...(a?.[k] || []), ...(b[k] || [])].sort((x, y) => y.at - x.at);
        n[ins.key] = { ...b, ...(a || {}), analyses: both('analyses'), questions: both('questions') };
        delete n[from];
        this.saveNotes();
      }
    }
    if (moved) { this.save('theses'); this.save('journal'); }
    return moved;
  },

  usTicker(sub) {
    if (/^[A-Z]{1,5}(-[A-Z])?$/.test(sub.symbol)) return sub.symbol;
    if (/^US/.test(sub.isin || '')) { const e = catalog.byIsin(sub.isin); if (e?.symbol && !e.symbol.includes('.')) return e.symbol; }
    return null;
  },

  // ------------------------------------------------------------------ loading
  async _loadDossier(sub) {
    const parts = [], problems = [];
    let again = false; // EODHD could not be asked right now: try it again soon
    const code = this.hasEodhd() ? E.codeOf(sub.symbol) : null;
    if (code) {
      try { const r = await E.company(code, this.eod()); if (r?.part) parts.push(r.part); else problems.push('EODHD kennt den Wert nicht'); } catch (e) { problems.push(`EODHD: ${e.message}`); again = passing(e); }
    }
    const enough = () => parts.some((p) => (p.annual || []).length >= 5);
    const us = this.usTicker(sub);
    if (!enough() && us && this.svc.sec) {
      try { const p = S.fromCompanyFacts(await this.svc.sec.facts(us, this.companyCache(), () => this.saveCompany())); if (p) parts.push(p); } catch (e) { problems.push(`SEC: ${e.message}`); }
    }
    const missing = () => !parts.some((p) => (p.estimates || []).length) || !parts.some((p) => p.profile?.about) || !parts.some((p) => p.stats?.marketCap);
    if (missing() && this.svc.yahoo.fundamentals) {
      try { const p = C.fromYahooSummary(await this.svc.yahoo.fundamentals(sub.symbol)); if (p) parts.push(p); } catch (e) { problems.push(`Yahoo: ${e.message}`); }
    }
    if (!parts.some((p) => (p.annual || []).length >= 2) && this.svc.yahoo.accounts) {
      try { const p = C.fromYahooSeries(...(await this.svc.yahoo.accounts(sub.symbol))); if (p) parts.push(p); } catch (e) { problems.push(`Yahoo: ${e.message}`); }
    }
    // a stock that was only looked up by its ticker gets the name from its profile
    const d = C.assemble(parts, { symbol: sub.symbol, name: sub.name === sub.symbol ? '' : sub.name });
    if (!C.hasStatements(d)) throw new Error(problems.length ? [...new Set(problems)].join(' · ') : 'Zu diesem Wert gibt es keine Geschäftszahlen.');
    return { d, again };
  },

  /** The dossier of a company: from the cache while it is fresh and no newer results are out. */
  async dossier(sub, { force = false } = {}) {
    const c = this.companyCache();
    const rec = c.bySymbol[sub.symbol];
    const ttl = this.hasEodhd() ? DAY : 7 * DAY;
    const released = this.earningsOf(sub.symbol)?.last || 0;
    const source = this.hasEodhd() && rec && rec.d.sources?.statements !== 'EODHD' && !rec.tried && !(rec.retryAt > Date.now()) ? 'upgrade' : '';
    if (!force && rec && Date.now() - rec.at < ttl && !(released > rec.at) && !source) return rec;
    this._loading ||= new Map();
    if (this._loading.has(sub.symbol)) return this._loading.get(sub.symbol);
    const p = (async () => {
      try {
        const { d, again } = await this._loadDossier(sub);
        const next = { at: Date.now(), d, ...(this.hasEodhd() && d.sources?.statements !== 'EODHD' ? (again ? { retryAt: Date.now() + 15 * 60e3 } : { tried: true }) : {}) };
        c.bySymbol[sub.symbol] = next;
        this.saveCompany();
        this.health.company = { ok: true, at: Date.now(), msg: `${sub.name}: ${[...new Set(Object.values(d.sources))].join(' + ')}, ${d.annual.length} Jahre` };
        return next;
      } catch (e) {
        this.health.company = { ok: false, at: Date.now(), msg: `${sub.name}: ${e.message}` };
        if (rec) return { ...rec, error: e.message };
        throw e;
      } finally { this._loading.delete(sub.symbol); }
    })();
    this._loading.set(sub.symbol, p);
    return p;
  },

  /** Exchange rate by day: units of `to` per unit of `from`. */
  async fxByDay(from, to, since) {
    const a = major(from).cur, b = major(to).cur;
    if (!a || !b || a === b) return () => 1;
    const leg = async (cur) => {
      if (cur === 'EUR') return () => 1;
      const pair = `EUR${cur}=X`;
      const s = this.withLive(pair, await this.ensureDaily(pair, since));
      if (!s.length) throw new Error(`Kein Wechselkurs für ${cur}`);
      return (day) => { let lo = 0, hi = s.length - 1; if (day < s[0][0]) return s[0][1]; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m][0] <= day) lo = m; else hi = m - 1; } return s[lo][1]; };
    };
    const [ra, rb] = await Promise.all([leg(a), leg(b)]);
    return (day) => rb(day) / ra(day);
  },

  /** Everything calculated for one company; kept for a minute per price and set of assumptions. */
  async insight(sub, { force = false, picture = false } = {}) {
    const rec = await this.dossier(sub, { force });
    const notes = this.companyNotes().byId[sub.id] || {};
    const crit = this.companyNotes().criteria;
    const q = this.quotes[sub.symbol] || await this.looseQuote(sub.symbol).catch(() => null);
    const key = [rec.at, q?.price, JSON.stringify([notes.scenarios, notes.weights, notes.dcf, crit]), picture].join('|');
    this._insights ||= new Map();
    const hit = this._insights.get(sub.id);
    if (hit && hit.key === key && Date.now() - hit.at < 10 * 60e3) return hit.c;
    const since = `${new Date().getUTCFullYear() - YEARS}-01-01`;
    let prices = [], quote = q?.currency || rec.d.stats?.listing || rec.d.currency;
    const [daily, splits] = await Promise.all([this.ensureDaily(sub.symbol, since).catch(() => null), this.splitsOf(sub.symbol).catch(() => undefined)]);
    if (daily) { quote = daily.currency || quote; const { div } = major(quote); prices = this.withLive(sub.symbol, daily).map(([d, c]) => [d, c / div]); }
    const { cur, div } = major(quote);
    const price = q?.price > 0 ? q.price / div : undefined;
    let fx = () => 1, fxNote = '';
    if (rec.d.currency && cur !== rec.d.currency) { try { fx = await this.fxByDay(cur, rec.d.currency, since); } catch (e) { fxNote = e.message; } }
    // the market value of the source counts only if it is in the currency of this listing
    const cap = rec.d.stats?.marketCap && (!rec.d.stats.listing || major(rec.d.stats.listing).cur === cur) ? rec.d.stats.marketCap : undefined;
    let pic = null;
    if (picture) { const k = await this.candles({ symbol: sub.symbol, interval: '1d' }).catch(() => null); pic = k?.picture || null; }
    const c = I.build({ d: rec.d, splits, prices: fxNote ? [] : prices, fx, price: fxNote ? undefined : price, marketCap: cap, quote: cur, dcf: notes.dcf, scenarios: notes.scenarios, weights: notes.weights, criteria: crit, picture: pic });
    if (fxNote) c.notes.push({ level: 'warn', text: `${fxNote}: Bewertungen in ${cur} lassen sich gerade nicht berechnen.` });
    c.at = rec.at; c.error = rec.error || '';
    this._insights.set(sub.id, { key, at: Date.now(), c });
    if (this._insights.size > 80) this._insights.delete(this._insights.keys().next().value);
    return c;
  },

  /** The company page. */
  async company(id, { force = false } = {}) {
    const sub = this.subject(id);
    const n = this.companyNotes().byId[sub.id] || {};
    const q = this.quotes[sub.symbol];
    const head = {
      id: sub.id, key: sub.key || '', symbol: sub.symbol, name: sub.name, isin: sub.isin, held: sub.held, watchId: sub.watchId || this.watchlist.find((w) => w.symbol === sub.symbol)?.id || '', logo: sub.domain ? this.logos[sub.domain] || '' : '', assetClass: sub.assetClass,
      hasEodhd: this.hasEodhd(), hasClaude: Boolean(this.secrets.getApiKey()), us: Boolean(this.usTicker(sub)),
    };
    if (sub.assetClass === 'FUND') {
      const f = await this.fundData(sub, { force });
      const de = (list, name) => (list || []).map((x) => ({ ...x, name: name(x.name) }));
      return { ...head, fund: f.error ? f : { ...f, sectors: de(f.sectors, sectorDe), regions: de(f.regions, regionDe) } };
    }
    if (sub.assetClass !== 'STOCK') return { ...head, unsupported: 'Für Kryptowährungen und Derivate gibt es keine Geschäftszahlen.' };
    if (!sub.symbol) return { ...head, unsupported: 'Ohne Kurssymbol findet Depotwatch keine Geschäftszahlen. Ordne der Position ein Kurssymbol zu.' };
    let c;
    try { c = await this.insight(sub, { force }); } catch (e) { return { ...head, error: String(e.message || e) }; }
    const ui = I.forUi(c);
    if (ui.profile) ui.profile = { ...ui.profile, sectorDe: ui.profile.sector ? sectorDe(ui.profile.sector) : '', country: countryDe(ui.profile.country) };
    return {
      ...head, name: sub.lookup && sub.name === sub.symbol && c.d.profile?.name ? c.d.profile.name : head.name, at: c.at, stale: c.error || '', quote: { price: c.v?.price ?? q?.price, currency: c.meta.quote, dayPct: q ? D.dayPct(q) : undefined, time: q?.time },
      ...ui, own: { scenarios: Boolean(n.scenarios), dcf: n.dcf || null, weights: n.weights || null },
      analyses: (n.analyses || []).map((a, i) => (i ? { id: a.id, at: a.at, depth: a.depth, model: a.model, cost: a.cost } : a)), questions: (n.questions || []).slice(0, 12),
    };
  },

  analysisById(id, aid) { return (this.companyNotes().byId[this.subject(id).id]?.analyses || []).find((a) => a.id === aid) || null; },
  deleteAnalysis(id, aid) { const n = this.notesOf(this.subject(id).id); n.analyses = (n.analyses || []).filter((a) => a.id !== aid); this.saveNotes(); return true; },
  deleteQuestion(id, at) { const n = this.notesOf(this.subject(id).id); n.questions = (n.questions || []).filter((a) => a.at !== at); this.saveNotes(); return true; },

  /** Saves the user's assumptions (scenarios, weights, reverse DCF); null puts a part back to the defaults. */
  async companyAssume(id, patch = {}) {
    const sub = this.subject(id);
    const n = this.notesOf(sub.id);
    if ('scenarios' in patch) { const s = V.cleanScenarios(patch.scenarios); if (s) n.scenarios = s; else delete n.scenarios; }
    if ('weights' in patch) { const w = patch.weights; if (w && ['bear', 'base', 'bull'].every((k) => Number(w[k]) >= 0)) n.weights = Object.fromEntries(['bear', 'base', 'bull'].map((k) => [k, Math.min(100, Number(w[k]))])); else delete n.weights; }
    if ('dcf' in patch) { const o = {}; for (const k of ['margin', 'rate', 'terminal']) if (Number.isFinite(Number(patch.dcf?.[k])) && patch.dcf?.[k] !== null && patch.dcf?.[k] !== '') o[k] = Number(patch.dcf[k]); if (Object.keys(o).length) n.dcf = o; else delete n.dcf; }
    this.saveNotes();
    return this.company(sub.id);
  },

  setCriteria(list) { this.companyNotes().criteria = list === null ? null : Q.cleanCriteria(list); this.saveNotes(); this.changed(); return this.criteriaInfo(); },
  criteriaInfo() {
    const n = this.companyNotes().criteria;
    return { list: n?.length ? n : Q.DEFAULT_CRITERIA, own: Boolean(n?.length), figures: Object.entries(Q.FIGURES).filter(([, f]) => f.unit === '%' || f.unit === 'x' || f.unit === 'rank').map(([id, f]) => ({ id, label: f.label, unit: f.unit })) };
  },

  // ------------------------------------------------------------------ the table with all companies
  companySubjects() {
    const out = new Map();
    for (const p of this.ledger.open) { const s = this.subject(p.key); if (s.assetClass === 'STOCK' && s.symbol) out.set(s.id, s); }
    for (const w of this.watchlist) { if (!w.symbol) continue; const s = this.subject(`W:${w.symbol}`); if (s.assetClass === 'STOCK' && !out.has(s.id)) out.set(s.id, { ...s, watchId: w.id, decision: w.decision }); }
    return [...out.values()];
  },

  async companyTable() {
    const rows = Object.fromEntries(this.positionRows().map((r) => [r.key, r]));
    const cache = this.companyCache().bySymbol;
    const list = this.companySubjects();
    const out = await this.svc.pool(list.map((s) => async () => {
      const q = this.quotes[s.symbol];
      const base = { id: s.id, key: s.key || '', name: s.name, symbol: s.symbol, held: s.held, watchId: s.watchId || '', logo: s.domain ? this.logos[s.domain] || '' : '', weight: rows[s.key]?.weight, dayPct: q ? D.dayPct(q) : undefined, hasThesis: Boolean(this.theses[s.id]?.thesis), analysed: this.companyNotes().byId[s.id]?.analyses?.[0]?.at || 0 };
      const rec = cache[s.symbol];
      if (!rec) return { ...base, missing: true };
      try { const c = await this.insight(s); return { ...base, at: c.at, quote: c.meta.quote, ...I.tableRow(c) }; } catch (e) { return { ...base, missing: true, error: String(e.message || e) }; }
    }), 4);
    return { rows: out.filter(Boolean), criteria: this.criteriaInfo(), hasEodhd: this.hasEodhd(), hasClaude: Boolean(this.secrets.getApiKey()), status: this.status.company || null, depot: this.companyNotes().depot[0] || null, compares: this.companyNotes().compare };
  },

  /** Loads what is missing or old for the depot and the watchlist, one after another with progress. */
  async companyLoadAll({ force = false } = {}) {
    if (this.status.company?.running) return false;
    const list = this.companySubjects().filter((s) => { const r = this.companyCache().bySymbol[s.symbol]; return force || !r || Date.now() - r.at > (this.hasEodhd() ? DAY : 7 * DAY); });
    this.status.company = { running: true, done: 0, total: list.length, msg: '', failed: [] };
    this.changed();
    try {
      await this.svc.pool(list.map((s) => async () => {
        try { await this.insight(s, { force }); } catch (e) { this.status.company.failed.push({ name: s.name, msg: String(e.message || e) }); }
        this.status.company.done++;
        this.changed();
      }), 3);
    } finally { this.status.company.running = false; this.status.company.at = Date.now(); this.changed(); }
    return true;
  },

  // ------------------------------------------------------------------ extras
  /**
   * News, sentiment, insiders, Congress, filings, segments and dividends; each with its own
   * freshness. A part that fails says why and does not hold up the others.
   */
  async companyExtras(id, { force = false, texts = false } = {}) {
    const sub = this.subject(id);
    const code = this.hasEodhd() ? E.codeOf(sub.symbol) : null;
    const us = this.usTicker(sub), call = this.eod(), now = Date.now();
    const usCode = us ? `${us}.US` : null;
    const news = async () => {
      if (!code) return (await this.svc.news.headlines(sub.name, { lang: this.settings.radar?.newsLang || 'de', days: 30, max: 14 })).map((h) => ({ title: h.title, url: h.url, date: h.date, source: h.source }));
      let list = await E.news(code, { from: iso(now - 60 * DAY), limit: 60 }, call);
      if (list.length < 5 && usCode && usCode !== code) list = [...list, ...(await E.news(usCode, { from: iso(now - 60 * DAY), limit: 60 }, call))];
      return relevant(list, sub);
    };
    const jobs = {
      news,
      ...(code ? { sentiment: () => E.sentiment(usCode || code, iso(now - 200 * DAY), iso(now), call), dividends: async () => ({ past: await E.dividends(code, call, iso(now - 8 * 366 * DAY)), next: (await E.upcomingDividends(code, iso(now), call).catch(() => [])) }) } : {}),
      ...(code && usCode ? {
        insiders: () => E.insiders(usCode, call), congress: () => E.congress(us, call), filings: () => E.filings(usCode, call),
        segments: async () => { const rec = await this.dossier(sub); return E.segments(usCode, rec.d.annual, call); },
      } : {}),
    };
    const store = (this.companyCache().extra[sub.symbol] ||= {});
    this._texts ||= new Map(); // article and filing texts stay in memory only
    const out = {};
    await Promise.all(Object.entries(jobs).map(async ([k, fn]) => {
      const hit = store[k];
      const textKey = `${sub.symbol}|${k}`;
      const needText = texts && (k === 'news' || k === 'filings') && !this._texts.has(textKey);
      const age = hit ? now - hit.at : Infinity;
      if (!force && !needText && hit && age < (hit.error ? errorTtl(hit) : TTL[k])) { out[k] = hit; return; }
      try {
        const data = await fn();
        if (k === 'news' || k === 'filings') this._texts.set(textKey, data);
        const slim = k === 'news' ? data.slice(0, 40).map(({ content, symbols, tags, ...x }) => x) : k === 'filings' ? data.slice(0, 12).map((f) => ({ day: f.day, items: f.items, sections: f.sections.map((s) => ({ title: s.title, text: s.text.slice(0, 400) })) })) : k === 'insiders' ? data.slice(0, 40) : k === 'congress' ? data.slice(0, 30) : data;
        store[k] = { at: now, data: slim };
      } catch (e) {
        // keep older data on a passing problem
        store[k] = hit && !hit.error ? { ...hit, stale: String(e.message || e) } : { at: now, error: String(e.message || e), passing: passing(e) };
      }
      out[k] = store[k];
    }));
    this.saveCompany();
    return { id: sub.id, us: Boolean(us), hasEodhd: Boolean(code), ...out, ...(texts ? { texts: { news: this._texts.get(`${sub.symbol}|news`) || [], filings: this._texts.get(`${sub.symbol}|filings`) || [] } } : {}) };
  },

  // ------------------------------------------------------------------ funds
  /** What is inside a fund (EODHD): regions, sectors, largest holdings. */
  async fundData(sub, { force = false } = {}) {
    if (!this.hasEodhd()) return { error: 'Was in einem Fonds steckt, zeigt Depotwatch mit einem EODHD-Key.' };
    const c = this.companyCache().extra;
    const store = (c[sub.symbol] ||= {});
    const fresh = (x) => (x.next ? Date.now() < x.next : Date.now() - x.at < (x.data ? 7 * DAY : errorTtl(x)));
    if (!force && store.fund && fresh(store.fund)) return store.fund.data ? { ...store.fund.data, at: store.fund.at } : { error: store.fund.error };
    try {
      const call = this.eod();
      let data = await E.etf(E.codeOf(sub.symbol), call).catch((e) => { if (e.kind === 'limit' || e.kind === 'auth') throw e; return null; });
      // the same fund on another exchange often has the full list of holdings
      if ((!data || data.holdings.length < 10) && sub.isin) {
        for (const x of (await E.search(sub.isin, call).catch(() => [])).slice(0, 4)) {
          const other = await E.etf(`${x.code}.${x.exchange}`, call).catch(() => null);
          if (other && other.holdings.length > (data?.holdings.length || 0)) data = other;
          if (data?.holdings.length >= 10) break;
        }
      }
      if (!data) throw new Error('Zu diesem Fonds gibt es keine Angaben.');
      data = { ...data, holdings: data.holdings.slice(0, 400) };
      store.fund = { at: Date.now(), data };
      this.saveCompany();
      return { ...data, at: store.fund.at };
    } catch (e) {
      const error = String(e.message || e);
      // older data is better than none: keep it and ask again in ten minutes
      if (store.fund?.data) { store.fund.next = Date.now() + 10 * 60e3; this.saveCompany(); return { ...store.fund.data, at: store.fund.at, stale: error }; }
      store.fund = { at: Date.now(), error, passing: passing(e) };
      this.saveCompany();
      return { error };
    }
  },

  /** Single stocks held directly and through funds, sectors and regions of the whole depot. */
  async lookThrough() {
    const rows = this.positionRows().filter((r) => r.weight > 0);
    const direct = new Map(), via = new Map(), sectors = new Map(), regions = new Map();
    const add = (m, k, v) => { if (k && v > 0) m.set(k, (m.get(k) || 0) + v); };
    const funds = [], open = [];
    const cache = this.companyCache().bySymbol;
    for (const r of rows) {
      const sub = this.subject(r.key);
      if (sub.assetClass === 'FUND') {
        const f = await this.fundData(sub);
        if (f.error) { open.push({ name: r.name, weight: r.weight, error: f.error }); continue; }
        funds.push({ id: sub.id, name: r.name, weight: r.weight, holdings: f.holdings.length, top: f.holdings.slice(0, 5).map((h) => ({ name: h.name, pct: h.pct })), sectors: f.sectors.slice(0, 5), cost: f.cost });
        for (const h of f.holdings) { const k = fold(h.name); if (!via.has(k)) via.set(k, { name: h.name, pct: 0 }); via.get(k).pct += (r.weight * h.pct) / 100; }
        for (const s of f.sectors) add(sectors, sectorDe(s.name), (r.weight * s.pct) / 100);
        for (const g of f.regions) add(regions, regionDe(g.name), (r.weight * g.pct) / 100);
      } else if (sub.assetClass === 'STOCK') {
        const k = fold(cache[sub.symbol]?.d.profile?.name || r.name);
        direct.set(k, { name: r.name, id: sub.id, pct: (direct.get(k)?.pct || 0) + r.weight });
        add(sectors, sectorDe(cache[sub.symbol]?.d.profile?.sector), r.weight);
        add(regions, regionOf(cache[sub.symbol]?.d.profile?.country), r.weight);
      }
    }
    const names = new Set([...direct.keys(), ...via.keys()]);
    const stocks = [...names].map((k) => { const d = direct.get(k), x = via.get(k); return { name: d?.name || x.name, id: d?.id || '', direct: d?.pct || 0, via: x?.pct || 0, total: (d?.pct || 0) + (x?.pct || 0) }; }).sort((a, b) => b.total - a.total);
    const flat = (m) => [...m.entries()].map(([name, pct]) => ({ name, pct })).sort((a, b) => b.pct - a.pct);
    return { stocks: stocks.slice(0, 25), sectors: flat(sectors), regions: flat(regions), funds, open, hasEodhd: this.hasEodhd() };
  },

  // ------------------------------------------------------------------ figures for the journal
  /** Snapshot of the figures of a company, if they are loaded. */
  figuresNow(id) {
    let sub; try { sub = this.subject(id); } catch { return null; }
    const c = this._insights?.get(sub.id)?.c;
    return c ? Q.snapshot(c.figures, c.meta) : null;
  },

  /** Adds the figures to an entry that was saved before they were loaded. */
  async fillFigures(item) {
    try {
      const sub = this.subject(item.key);
      if (sub.assetClass !== 'STOCK' || !sub.symbol) return;
      const c = await this.insight(sub);
      item.figures = Q.snapshot(c.figures, c.meta);
      this.save('journal');
      this.changed();
    } catch { /* an entry without figures is fine */ }
  },

  /** For a journal entry: the figures then and now. */
  async journalCompare(entryId) {
    const e = this.journal.find((x) => x.id === entryId);
    if (!e?.figures) return null;
    const sub = this.subject(e.key);
    const c = await this.insight(sub);
    return { then: e.figures, now: Q.snapshot(c.figures, c.meta), rows: Q.compareSnapshots(e.figures, c.figures).map((r) => ({ ...r, thenText: Q.show(r.id, r.then, { currency: e.figures.currency, quote: e.figures.quote }), nowText: Q.show(r.id, r.now, c.meta) })) };
  },
};
