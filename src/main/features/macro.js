'use strict';
/**
 * Engine methods for the macro page: yield curve, real yields, policy rates, stress in the money
 * and bond markets, volatility, currency, gold and oil, and a briefing by Claude.
 * Mixed into Engine.prototype.
 */
const E = require('../../services/eodhd');
const A = require('../../core/analyst');
const V = require('../../core/verify');
const M = require('../../core/macro');

const HOUR = 3600e3, DAY = 864e5;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

module.exports = {
  macroCache() { if (!this._macro) this._macro = this.store.get('cache-macro', { series: {} }); this._macro.series ||= {}; return this._macro; },

  /** One series of the macro page with its own freshness; old values stay when a source fails. */
  async _macroPart(name, ttl, fn) {
    const c = this.macroCache().series;
    const hit = c[name];
    if (hit && Date.now() - hit.at < (hit.error && !hit.data ? HOUR : ttl)) return hit;
    try { c[name] = { at: Date.now(), data: await fn() }; } catch (e) { c[name] = { at: Date.now(), data: hit?.data || null, error: String(e.message || e) }; }
    return c[name];
  },

  /** Prices of markets: Yahoo's daily closes, which the app uses everywhere. */
  async _marketSeries(symbol) {
    const d = await this.ensureDaily(symbol, iso(Date.now() - 3 * 366 * DAY));
    return this.withLive(symbol, d).filter(([, v]) => v > 0);
  },

  /** Yields of government bonds in six countries; asks first which of them the source has. */
  async _worldBonds(since, call) {
    const have = new Set(await E.bondCodes(call).catch((e) => { if (e.kind === 'limit' || e.kind === 'auth') throw e; return E.BONDS_KNOWN; }));
    const want = E.BOND_COUNTRIES.flatMap(([c, names]) => E.BOND_TENORS.map((t) => ({ c, t, codes: names.map((n) => n + t).filter((x) => have.has(x)) }))).filter((w) => w.codes.length);
    const rows = await this.svc.pool(want.map((w) => async () => {
      for (const code of w.codes) {
        try { const s = M.thinSeries(await E.bondYield(code, since, call)); if (s.length > 1) return { c: w.c, t: w.t, s }; } catch (e) { if (e.kind === 'limit' || e.kind === 'auth') throw e; }
      }
      return null;
    }), 4);
    const list = rows.filter((r) => r?.s?.length > 1);
    if (!list.length) throw new Error('keine Daten');
    return list;
  },

  async macro({ force = false } = {}) {
    if (force) { for (const x of Object.values(this.macroCache().series)) x.at = 0; }
    const year = new Date().getUTCFullYear(), since = iso(Date.now() - 3 * 366 * DAY);
    const eod = this.hasEodhd(), call = this.eod();
    const curve = (real) => async () => {
      const out = {};
      for (const y of [year - 2, year - 1, year]) { try { Object.assign(out, await E.yields(y, real, call)); } catch (e) { if (e.kind === 'limit' || e.kind === 'auth' || y === year - 1) throw e; } }
      if (!Object.keys(out).length) throw new Error('keine Daten');
      return M.thin(out);
    };
    const jobs = {
      vix: ['^VIX', () => this._marketSeries('^VIX')], eurusd: ['EURUSD=X', () => this._marketSeries('EURUSD=X')], gold: ['GC=F', () => this._marketSeries('GC=F')], oil: ['BZ=F', () => this._marketSeries('BZ=F')],
      ...(eod ? {
        curve: ['', curve(false), 6 * HOUR], real: ['', curve(true), 6 * HOUR], fed: ['', () => E.policyRates('FED', since, call), 12 * HOUR], ecb: ['', () => E.policyRates('ECB', since, call), 12 * HOUR],
        bonds: ['', () => this._worldBonds(since, call), 12 * HOUR], funding: ['', () => E.fundingStress(iso(Date.now() - 366 * DAY), call), 12 * HOUR], credit: ['', () => E.creditStress(call), DAY],
      } : { tnx: ['^TNX', () => this._marketSeries('^TNX')], tyx: ['^TYX', () => this._marketSeries('^TYX')] }),
    };
    const parts = {};
    await Promise.all(Object.entries(jobs).map(async ([k, [, fn, ttl]]) => { parts[k] = await this._macroPart(k, ttl || 30 * 60e3, fn); }));
    this.store.set('cache-macro', this.macroCache());
    const view = M.build(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v.data])));
    return { at: Math.min(...Object.values(parts).map((p) => p.at)), hasEodhd: eod, hasClaude: Boolean(this.secrets.getApiKey()), ...view, problems: Object.entries(parts).filter(([, p]) => p.error).map(([k, p]) => ({ id: k, label: M.NAMES[k] || k, error: p.error })), briefing: this.companyNotes().macro[0] || null };
  },

  /** The figures of the macro page as text, for Claude. */
  async macroSheet() { return M.sheet(await this.macro()); },

  macroBrief({ depth } = {}) {
    return this.runJob('makro', { title: 'Macro Briefing', view: 'macro' }, async (tell, signal) => {
      tell({ phase: 'sammelt Zinsen und Märkte' });
      const sheet = await this.macroSheet();
      const now = Date.now();
      const list = (this.calendar.events || []).filter((e) => e.kind !== 'earnings' && e.day >= iso(now) && e.day <= iso(now + 30 * DAY) && e.importance >= 3).slice(0, 24).map((e) => `- ${e.day.split('-').reverse().join('.')}: ${e.title}${e.region ? ` (${e.region})` : ''}`);
      let past = [];
      if (this.hasEodhd()) {
        tell({ phase: 'liest Konjunkturdaten' });
        const rows = (await Promise.all(['US', 'EU', 'DE'].map((c) => E.economicEvents(c, iso(now - 35 * DAY), iso(now), this.eod()).catch(() => [])))).flat();
        past = M.surprises(rows).slice(0, 26);
      }
      const events = [list.length ? `Kommende Termine:\n${list.join('\n')}` : '', past.length ? `Letzte Veröffentlichungen gegen die Erwartung:\n${past.join('\n')}` : ''].filter(Boolean).join('\n\n');
      const rows = this.positionRows().filter((r) => r.weight > 1);
      const depot = rows.length ? rows.map((r) => `${r.name} ${r.weight.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`).join(', ') : '';
      const prompt = A.macroPrompt({ sheet, events, focus: this.settings.calendar?.focus, depot });
      const r = await this.askClaude({ prompt, schema: A.MACRO_SCHEMA, depth, tell, signal });
      const answer = A.cleanBy(A.MACRO_SCHEMA, r.json);
      const n = this.companyNotes();
      const item = { id: now.toString(36), at: now, answer, audit: V.audit(answer, A.evidence(prompt)), cost: r.cost, model: r.model };
      n.macro = [item, ...n.macro].slice(0, 10);
      this.saveNotes();
      return item;
    });
  },
};
