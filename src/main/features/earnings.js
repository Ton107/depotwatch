'use strict';
/**
 * Engine methods for earnings: dates, estimates and surprises for open stock positions and
 * watchlist entries; manual dates; the "review due" reminder after results.
 * Mixed into Engine.prototype.
 */
const E = require('../../core/earnings');
const cal = require('../../core/calendar');
const { tradingViewCandidates } = require('../../core/symbols');

const isStockSymbol = (s) => Boolean(s) && !/=X$|-(EUR|USD|USDT|BTC|GBP|CHF)$/.test(s) && !/^\^/.test(s);

module.exports = {
  /** symbol -> {key, name, watch} for everything whose earnings matter */
  earningsTargets() {
    const out = new Map();
    for (const p of this.ledger.open) {
      const ins = this.instruments[p.key];
      if (p.assetClass !== 'STOCK' || !ins?.symbol) continue;
      out.set(ins.symbol, { key: p.key, name: ins.displayName || p.name, watch: false });
    }
    for (const w of this.watchlist) {
      if (!isStockSymbol(w.symbol) || out.has(w.symbol) || w.decision === 'gekauft') continue;
      if (w.quoteType && !/EQUITY/i.test(w.quoteType)) continue;
      out.set(w.symbol, { key: null, watchId: w.id, name: w.name, watch: true });
    }
    return out;
  },

  /** Debounced refresh, e.g. after an import or a symbol change. */
  scheduleEarnings(delay = 2500) {
    clearTimeout(this._earnTimer);
    this._earnTimer = setTimeout(() => this.refreshEarnings().catch(() => {}), delay);
    this._earnTimer.unref?.();
  },

  async refreshEarnings({ force = false } = {}) {
    if (this._earningsRunning) return this._earningsRunning;
    const targets = this.earningsTargets();
    const recs = this.earnings.bySymbol || {};
    const missing = [...targets.keys()].filter((s) => !(s in recs) || !recs[s]?.at);
    const stale = Date.now() - (this.earnings.at || 0) > 12 * 3600e3;
    if (!force && !stale && !missing.length) return undefined;
    this._earningsRunning = this._refreshEarnings(targets).finally(() => { this._earningsRunning = null; });
    return this._earningsRunning;
  },

  async _refreshEarnings(targets) {
    const symbols = [...targets.keys()];
    this.status.earnings = { running: true, msg: '' };
    this.changed();
    const now = Date.now();
    const diag = [];
    const recs = { ...(this.earnings.bySymbol || {}) };
    const found = new Set();
    if (symbols.length) {
      const tvMap = {};
      for (const s of symbols) for (const c of tradingViewCandidates(s)) if (!tvMap[c]) tvMap[c] = s;
      try {
        const { data, columns } = await this.svc.tradingview.earnings(Object.keys(tvMap));
        for (const [t, v] of Object.entries(data)) {
          const s = tvMap[t];
          if (!s || found.has(s)) continue;
          const r = E.fromTradingView(v);
          if (!r || (!r.next && !r.last)) continue;
          recs[s] = E.merge(recs[s], r, now);
          found.add(s);
        }
        const figures = (columns || []).filter((c) => !E.TV_DATES.includes(c)).length;
        this.health.earningsTv = { ok: true, at: now, msg: `${found.size} von ${symbols.length} Terminen${figures ? `, ${figures} Kennzahl-Spalten` : ', ohne Erwartungen'}` };
        diag.push(`TradingView ${found.size} von ${symbols.length}`);
      } catch (e) {
        this.health.earningsTv = { ok: false, at: now, msg: String(e.message || e) };
        diag.push(`TradingView nicht erreichbar (${e.message || e})`);
      }
      const open = symbols.filter((s) => !found.has(s));
      if (open.length && this.hasEodhd()) {
        const S = require('../../services/eodhd'), codes = new Map(open.map((s) => [S.codeOf(s), s]).filter(([c]) => c));
        try {
          let n = 0;
          for (const [code, list] of Object.entries(codes.size ? await S.earnings([...codes.keys()], this.eod()) : {})) {
            const s = codes.get(code), r = s && E.fromEodhd(list, now);
            if (r) { recs[s] = E.merge(recs[s], r, now); found.add(s); n++; }
          }
          diag.push(`EODHD ${n} von ${open.length}`);
        } catch (e) { diag.push(`EODHD: ${e.message}`); }
      }
      const rest = symbols.filter((s) => !found.has(s));
      if (rest.length && this.svc.yahoo.earningsInfo) {
        let ok = 0, err = '';
        const res = await this.svc.pool(rest.map((s) => async () => {
          try { return await this.svc.yahoo.earningsInfo(s); } catch (e) { err = String(e.message || e); return null; }
        }), 3);
        rest.forEach((s, i) => {
          const r = E.fromYahoo(res[i], now);
          if (r && (r.next || r.last)) { recs[s] = E.merge(recs[s], r, now); found.add(s); ok++; }
        });
        this.health.earningsYahoo = { ok: ok > 0 || !err, at: now, msg: err && !ok ? err : `${ok} von ${rest.length} Terminen` };
        diag.push(`Yahoo ${ok} von ${rest.length}`);
      }
    }
    const keep = new Set(symbols);
    for (const s of Object.keys(recs)) {
      if (!keep.has(s)) delete recs[s];
      else recs[s] = E.merge(recs[s], {}, now);
    }
    for (const s of symbols) if (!recs[s]) recs[s] = { at: now };
    const withDate = symbols.filter((s) => recs[s]?.next || this.earningsManual[s]).length;
    this.earnings = { at: now, bySymbol: recs, diag: `Quartalszahlen: ${withDate} von ${symbols.length} Terminen bekannt${diag.length ? ` (${diag.join(' · ')})` : ''}` };
    this.save('cache-earnings');
    this.status.earnings = { running: false, msg: '' };
    this.notifyEarningsReviews(targets);
    this.changed();
    this.autoCheckKills?.().catch(() => {}); // new results: check measurable kill criteria
  },

  setEarningsDate(symbol, day) {
    if (!symbol) throw new Error('Diese Position hat kein Kurssymbol.');
    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Ungültiges Datum');
    if (day) this.earningsManual[symbol] = day; else delete this.earningsManual[symbol];
    this.save('earnings-manual');
    this.changed();
    return true;
  },

  /** Record of a symbol, with a manual date taking precedence for the next date. */
  earningsOf(symbol) {
    if (!symbol) return null;
    const r = this.earnings.bySymbol?.[symbol] || null;
    const manual = this.earningsManual[symbol];
    if (manual) {
      const ms = Date.parse(manual + 'T12:00:00');
      if (ms >= Date.now() - 864e5) return { ...(r || {}), next: ms, manualDay: manual };
    }
    return r;
  },

  /** Upcoming earnings as calendar entries (positions and watchlist). */
  earningsEvents() {
    const out = [];
    const today = cal.localDay();
    const max = cal.localDay(Date.now() + (this.settings.calendar.earningsDays || 100) * 864e5);
    for (const [symbol, t] of this.earningsTargets()) {
      const r = this.earningsOf(symbol);
      if (!r?.next) continue;
      const ev = E.earningsEvent({ key: t.key, symbol, name: t.name, ms: r.next, record: r, watch: t.watch, manual: Boolean(r.manualDay) });
      if (ev.day >= today && ev.day <= max) out.push(ev);
    }
    return out;
  },

  /** Compact earnings info for a position row. */
  earningsInfo(key, symbol) {
    const r = this.earningsOf(symbol);
    if (!r) return null;
    return {
      next: r.next ? cal.localDay(r.next) : null,
      last: r.last ? cal.localDay(r.last) : null,
      epsEst: r.epsEst, revEst: r.revEst, epsActual: r.epsActual, epsEstLast: r.epsEstLast,
      epsSurprisePct: r.epsSurprisePct, revSurprisePct: r.revSurprisePct, revActual: r.revActual,
      currency: r.currency, source: r.manualDay ? 'manuell' : r.source, manual: Boolean(r.manualDay),
      reviewDue: key ? E.reviewDue(r, this.journal.filter((j) => j.key === key)) : false,
    };
  },

  notifyEarningsReviews(targets) {
    if (!this.settings.notifications.earningsReview) return;
    const memo = this.memo.notified.earnings || {};
    const due = [];
    for (const [symbol, t] of targets) {
      if (!t.key) continue;
      const r = this.earnings.bySymbol[symbol];
      if (!r?.last) continue;
      const day = cal.localDay(r.last);
      if (memo[symbol] === day) continue;
      if (!E.reviewDue(r, this.journal.filter((j) => j.key === t.key), { days: 7 })) continue;
      memo[symbol] = day;
      due.push(t.name);
    }
    this.memo.notified.earnings = memo;
    this.save('memo');
    if (due.length) this.notify('Quartalszahlen sind da', `${due.join(', ')}: Zeit für ein kurzes Review deiner These.`, { view: 'journal' });
  },

  /** Price reaction around the last results: close before vs. first close after the date. */
  async earningsReaction(key) {
    const sym = this.instruments[key]?.symbol;
    const r = sym && this.earningsOf(sym);
    if (!r?.last) return null;
    const day = cal.localDay(r.last);
    const d = await this.ensureDaily(sym, new Date(r.last - 14 * 864e5).toISOString().slice(0, 10));
    const before = d.series.filter(([k]) => k < day).slice(-1)[0];
    const after = d.series.filter(([k]) => k > day)[0];
    if (!before || !after) return null;
    return { day, before: before[1], after: after[1], pct: (after[1] / before[1] - 1) * 100, currency: d.currency };
  },
};
