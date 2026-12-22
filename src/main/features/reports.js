'use strict';
/**
 * Engine methods for reports: behaviour mirror, period changes (quiet mode in the menu bar),
 * the weekly review, the annual report, the devil's advocate (Claude) and the connection test.
 * Mixed into Engine.prototype.
 */
const { analyzeBehavior } = require('../../core/behavior');
const { harvestPlan } = require('../../core/taxplan');
const { estimateYear } = require('../../core/tax');
const { downsample } = require('../../core/history');
const radarCore = require('../../core/radar');
const cal = require('../../core/calendar');
const E = require('../../core/earnings');

const DAY = 864e5;
const dayAgo = (n) => cal.localDay(Date.now() - n * DAY);
const str = (v, n = 600) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

const DEVIL_SCHEMA = {
  type: 'object',
  properties: {
    gegenargumente: { type: 'array', items: { type: 'object', properties: { titel: { type: 'string' }, begruendung: { type: 'string' }, fruehwarnzeichen: { type: 'string' } }, required: ['titel', 'begruendung', 'fruehwarnzeichen'] } },
    killkriterien: { type: 'array', items: { type: 'object', properties: { kriterium: { type: 'string' }, messbar: { type: 'boolean' }, vorschlag: { type: 'string' } }, required: ['kriterium', 'messbar', 'vorschlag'] } },
    fehlende_risiken: { type: 'array', items: { type: 'string' } },
    fragen: { type: 'array', items: { type: 'string' } },
  },
  required: ['gegenargumente', 'killkriterien', 'fehlende_risiken', 'fragen'],
};

module.exports = {
  /** The same kind of request the radar sends, so the test covers the key and the chosen model. */
  async testClaude() {
    const r = await this.svc.claude.completeJson({
      apiKey: this.secrets.getApiKey(), model: this.settings.claude.model, prompt: 'Setze ok auf true.',
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
    });
    return Boolean(r);
  },

  // ------------------------------------------------------------------ behaviour
  async behaviorReport() {
    const txs = this.txs.filter((t) => !this.settings.account || t.account === this.settings.account);
    const priceNow = {};
    for (const r of this.positionRows()) if (r.priced) priceNow[r.key] = r.price;
    const sold = [...new Set(txs.filter((t) => t.type === 'SELL').map((t) => t.key))].filter((k) => !(k in priceNow));
    await this.svc.pool(sold.map((k) => async () => {
      const sym = this.instruments[k]?.symbol;
      if (!sym) return;
      try { const s = await this.dailyInBase(sym, dayAgo(20)); if (s.length) priceNow[k] = s[s.length - 1][1]; } catch { /* no price */ }
    }), 4);
    const names = Object.fromEntries(Object.values(this.instruments).map((i) => [i.key, i.displayName || i.name || i.key]));
    return analyzeBehavior({ txs, names, priceNow, base: this.base, watchlist: this.watchlistRows() });
  },

  // ------------------------------------------------------------------ tax planning
  taxPlan(rows) {
    const year = String(new Date().getFullYear());
    const y = this.ledger.years[year];
    const est = y ? estimateYear(y, this.settings.tax) : null;
    const remaining = est ? est.remainingAllowance : Number(this.settings.tax.allowance) || 0;
    const priceNow = Object.fromEntries(rows.filter((r) => r.priced).map((r) => [r.key, r.price]));
    const positions = this.ledger.open.map((p) => ({ key: p.key, name: this.instruments[p.key]?.displayName || p.name, assetClass: p.assetClass, lots: p.lots }));
    return { year, ...harvestPlan({ positions, priceNow, remaining, exemption: this.settings.tax.equityFundExemption ?? 0.3, feePerTrade: Number(this.settings.rules?.fee) || 1 }) };
  },

  // ------------------------------------------------------------------ period changes
  /** Change over 7 days, 30 days and the year to date, from the history plus today's live move. */
  periodChanges(totals) {
    const h = this._hist;
    if (!h?.points?.length) return null;
    const today = cal.localDay();
    const pts = h.points;
    const lastPrev = pts.filter((p) => p.day < today).slice(-1)[0];
    if (!lastPrev) return null;
    const liveAbs = totals?.dayAbs || 0;
    const livePct = (totals?.dayPct || 0) / 100;
    const fn = (startDay) => {
      const p0 = pts.filter((p) => p.day <= startDay).slice(-1)[0] || pts[0];
      if (!p0 || p0.day > lastPrev.day) return null;
      const twr = (1 + lastPrev.twr) / (1 + p0.twr) - 1;
      const flows = pts.filter((p) => p.day > p0.day && p.day <= lastPrev.day).reduce((a, p) => a + p.flow, 0);
      return { pct: ((1 + twr) * (1 + livePct) - 1) * 100, abs: lastPrev.value - p0.value - flows + liveAbs, from: p0.day };
    };
    const y = new Date().getFullYear();
    return { week: fn(dayAgo(7)), month: fn(dayAgo(30)), ytd: fn(`${y - 1}-12-31`) };
  },

  /**
   * Return per calendar month from the portfolio history: time-weighted percent and the gain in
   * money without new deposits. The last month runs until today.
   */
  /** Each position's share of the period's gain (see core/contrib.js). */
  async contributions(range = 'YTD') {
    const h = await this.portfolioHistory();
    const first = (this.ledger.firstDate || '').slice(0, 10);
    let from = this.rangeStart(['1M', 'YTD', '1Y', 'MAX'].includes(range) ? range : 'YTD');
    if (!first) return { range, rows: [], total: 0, totalPct: 0, unpriced: [] };
    if (from < first) from = first;
    const to = cal.localDay();
    const c = require('../../core/contrib').contributions({ transactions: h.txs, prices: h.prices, from, to });
    const openKeys = new Set(this.ledger.open.map((p) => p.key));
    return {
      range, from, to, total: c.total, totalPct: c.totalPct,
      rows: c.rows.map((r) => {
        const ins = this.instruments[r.key] || {};
        return { key: r.key, name: this.nameOf(r.key), logo: ins.domain ? this.logos[ins.domain] || '' : '', gain: r.gain, pp: r.pp, open: openKeys.has(r.key) };
      }),
      unpriced: c.unpriced.map((k) => this.nameOf(k)),
    };
  },

  async monthlyReturns(months = 24) {
    const h = await this.portfolioHistory();
    const pts = (h?.points || []).filter((p) => p.value > 0 || p.flow);
    if (pts.length < 2) return { months: [], base: this.base };
    const out = [];
    let start = pts[0];
    let flows = 0;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i];
      flows += p.flow || 0;
      const lastOfMonth = i === pts.length - 1 || pts[i + 1].day.slice(0, 7) !== p.day.slice(0, 7);
      if (!lastOfMonth) continue;
      const pctM = ((1 + p.twr) / (1 + start.twr) - 1) * 100;
      out.push({ month: p.day.slice(0, 7), pct: pctM, gain: p.value - start.value - flows, netIn: flows, value: p.value, partial: i === pts.length - 1 });
      start = p;
      flows = 0;
    }
    return { months: out.slice(-months), base: this.base };
  },

  /** Price change of each position since a day (quote currency), from the daily cache. */
  positionChangeSince(row, startDay) {
    const c = row.symbol && this.daily[row.symbol];
    if (!c?.series?.length || !(row.priceLocal > 0)) return undefined;
    const p0 = c.series.filter(([k]) => k <= startDay).slice(-1)[0];
    return p0 ? (row.priceLocal / p0[1] - 1) * 100 : undefined;
  },

  // ------------------------------------------------------------------ weekly review
  async weeklyReview() {
    await this.portfolioHistory().catch(() => null);
    const rows = this.positionRows();
    const totals = { dayAbs: rows.reduce((a, r) => a + r.dayAbs, 0) };
    const prevValue = rows.reduce((a, r) => a + r.value, 0) - totals.dayAbs;
    totals.dayPct = prevValue ? (totals.dayAbs / prevValue) * 100 : 0;
    const periods = this.periodChanges(totals);
    const weekStart = dayAgo(7);
    await this.svc.pool(rows.filter((r) => r.symbol).map((r) => () => this.ensureDaily(r.symbol, dayAgo(40)).catch(() => null)), 4);
    const moves = rows.map((r) => ({ key: r.key, name: r.name, logo: r.logo, weight: r.weight, pct: this.positionChangeSince(r, weekStart) })).filter((m) => Number.isFinite(m.pct)).sort((a, b) => b.pct - a.pct);
    let bench;
    const bs = this.settings.benchmark?.symbol;
    if (bs) {
      try {
        const s = await this.dailyInBase(bs, dayAgo(40));
        const p0 = s.filter(([k]) => k <= weekStart).slice(-1)[0];
        const p1 = s[s.length - 1];
        if (p0 && p1) bench = (p1[1] / p0[1] - 1) * 100;
      } catch { bench = undefined; }
    }
    const txs = this.txs.filter((t) => t.date.slice(0, 10) > weekStart && (!this.settings.account || t.account === this.settings.account));
    const sum = (type) => txs.filter((t) => t.type === type).reduce((a, t) => a + t.amount, 0);
    const nextWeek = dayAgo(-7);
    const events = cal.upcoming([...this.calendar.events.filter((e) => e.kind !== 'earnings'), ...this.earningsEvents()])
      .filter((e) => e.day <= nextWeek && (e.kind === 'earnings' || e.importance >= 3));
    const reviews = [
      ...rows.filter((r) => r.reviewDue).map((r) => ({ key: r.key, name: r.name, kind: 'thesis' })),
      ...rows.filter((r) => this.earningsInfo(r.key, r.symbol)?.reviewDue).map((r) => ({ key: r.key, name: r.name, kind: 'earnings' })),
    ];
    const plans = this.plansView().filter((p) => !p.complete && p.active !== false && (p.status.reached || (p.status.distancePct !== undefined && p.status.distancePct < 5)));
    const alloc = this.allocationView(rows).byRisk.filter((c) => c.status !== 'ok');
    const radar = (rows.map((r) => ({ key: r.key, name: r.name, ...(this.radar.list?.[r.key] || {}) })).filter((x) => x.status === 'betroffen' || x.status === 'beobachten'));
    return {
      from: weekStart, to: cal.localDay(), base: this.base,
      week: periods?.week || null, bench, benchName: this.settings.benchmark?.name || bs,
      top: moves.slice(0, 3), flop: moves.slice(-3).reverse().filter((m) => !moves.slice(0, 3).includes(m)),
      tx: { count: txs.length, buys: sum('BUY'), sells: sum('SELL'), dividends: sum('DIVIDEND'), interest: sum('INTEREST') },
      events, reviews, plans, alloc, radar,
      journal: this.journal.filter((j) => j.date.slice(0, 10) > weekStart).length,
    };
  },

  maybeWeeklyNotify() {
    if (!this.settings.notifications.weekly) return;
    const now = new Date();
    if (now.getDay() !== 0 || now.getHours() < 17) return;
    const key = cal.localDay();
    if (this.memo.notified.weekly === key) return;
    this.memo.notified.weekly = key;
    this.save('memo');
    const rows = this.positionRows();
    const t = { dayAbs: rows.reduce((a, r) => a + r.dayAbs, 0), dayPct: 0 };
    const w = this.periodChanges(t)?.week;
    const n = cal.upcoming([...this.calendar.events.filter((e) => e.kind !== 'earnings'), ...this.earningsEvents()]).filter((e) => e.day <= dayAgo(-7) && (e.kind === 'earnings' || e.importance >= 3)).length;
    const pct = w ? `${w.pct >= 0 ? '+' : '−'}${Math.abs(w.pct).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %` : 'Woche';
    this.notify('Dein Wochenrückblick', `Depot ${pct} in 7 Tagen · ${n} wichtige Termine in der nächsten Woche.`, { view: 'week' });
  },

  // ------------------------------------------------------------------ annual report
  async reportData(year) {
    const y = String(year || new Date().getFullYear());
    const h = await this.portfolioHistory();
    const pts = h.points.filter((p) => p.day.slice(0, 4) === y);
    const before = h.points.filter((p) => p.day < `${y}-01-01`).slice(-1)[0];
    const start = before || pts[0];
    const end = pts[pts.length - 1];
    const Y = this.ledger.years[y] || null;
    const out = { year: y, base: this.base, generated: new Date().toISOString(), benchName: this.settings.benchmark?.name || this.settings.benchmark?.symbol, hasData: Boolean(end) };
    if (end && start) {
      const flows = pts.filter((p) => !before ? true : p.day > start.day).reduce((a, p) => a + p.flow, 0);
      const startValue = before ? start.value : 0;
      out.startValue = startValue;
      out.endValue = end.value;
      out.flows = flows;
      out.gain = end.value - startValue - flows;
      out.twr = ((1 + end.twr) / (1 + start.twr) - 1) * 100;
      if (end.benchTwr !== undefined && start.benchTwr !== undefined) out.benchTwr = ((1 + end.benchTwr) / (1 + start.benchTwr) - 1) * 100;
      out.points = downsample(pts, 160).map((p) => ({ t: Date.parse(p.day + 'T12:00:00Z'), v: p.value }));
    }
    if (Y) {
      const est = estimateYear(Y, this.settings.tax);
      out.income = { realized: Y.realizedFifo, dividends: Y.dividends, interest: Y.interest, fees: Y.fees, taxPaid: Y.taxPaid, taxRefund: Y.taxRefund, buys: Y.buys, sells: Y.sells, deposits: Y.deposits, withdrawals: Y.withdrawals };
      out.tax = { taxable: est.taxable, estimate: est.estimate, withheld: est.withheld, allowance: est.allowance, usedAllowance: est.usedAllowance };
    }
    const rows = this.positionRows();
    out.positions = rows.map((r) => ({ name: r.name, weight: r.weight, value: r.value, unrealPct: r.unrealPct, cls: this.classOf(r.key), thesis: r.thesis }));
    out.closed = this.ledger.closed.filter((p) => (p.lastActivity || '').slice(0, 4) === y).map((p) => ({ name: this.instruments[p.key]?.displayName || p.name, realized: p.realized }));
    const entries = this.journal.filter((j) => j.date.slice(0, 4) === y);
    out.journal = { total: entries.length, decisions: entries.filter((j) => j.kind === 'decision').length, reviews: entries.filter((j) => j.kind === 'review').length };
    out.decisions = entries.filter((j) => j.kind === 'decision').sort((a, b) => a.date.localeCompare(b.date)).slice(-12).map((j) => ({ date: j.date, name: this.instruments[j.key]?.displayName || this.instruments[j.key]?.name || '', text: j.text.split('\n')[0].slice(0, 160) }));
    out.trades = this.accountTxs().filter((t) => t.date.slice(0, 4) === y && (t.type === 'BUY' || t.type === 'SELL')).length;
    out.allocation = this.allocationView(rows).byRisk.map((c) => ({ cls: c.cls, name: c.name, pct: c.pct, target: c.target }));
    return out;
  },

  // ------------------------------------------------------------------ devil's advocate
  async devilsAdvocate(key) {
    const apiKey = this.secrets.getApiKey();
    if (!apiKey) throw new Error('Dafür brauchst du einen Claude-API-Key (Einstellungen).');
    const th = this.theses[key] || {};
    const ins = this.instruments[key] || {};
    const name = ins.displayName || ins.name || key;
    if (!th.thesis?.trim()) throw new Error('Schreib zuerst deine These auf und speichere sie.');
    const heads = (this.radar.list?.[key]?.heads || []).slice(0, 8).map((x) => `- ${x.title}`).join('\n');
    const er = this.earningsInfo(key, ins.symbol);
    const prompt = `Du bist ein erfahrener, skeptischer Aktienanalyst und spielst den Advocatus Diaboli für einen Privatanleger mit langem Anlagehorizont. Deine Aufgabe ist nicht, die These zu bestätigen, sondern ihre Schwachstellen zu finden.

Wertpapier: ${name}
Art: ${ins.assetClass || 'unbekannt'}
Geplante Haltedauer: ${th.horizon || 'unbekannt'}
Überzeugung des Anlegers: ${th.conviction || '?'} von 5
${er?.epsSurprisePct !== undefined ? `Letzte Quartalszahlen: Gewinn je Aktie ${er.epsSurprisePct >= 0 ? 'über' : 'unter'} der Erwartung (${er.epsSurprisePct.toFixed(1)} %)\n` : ''}
These des Anlegers:
"""
${th.thesis.slice(0, 3000)}
"""

Kill-Kriterien des Anlegers:
${(th.kill || []).map((k, i) => `${i + 1}. ${k}`).join('\n') || '(keine)'}

Schlagzeilen der letzten Tage:
${heads || '(keine)'}

Aufgaben:
1. Nenne die drei bis fünf stärksten Gegenargumente gegen diese These, jeweils mit kurzer Begründung und einem beobachtbaren Frühwarnzeichen.
2. Prüfe jedes Kill-Kriterium: Ist es objektiv messbar und überprüfbar? Wenn nicht, schlage eine messbare Formulierung vor.
3. Nenne bis zu drei wichtige Risiken, die in der These fehlen.
4. Stelle drei unbequeme Fragen, die sich der Anleger beantworten sollte.

Regeln: sachlich, auf Deutsch, keine Kauf- oder Verkaufsempfehlung, keine erfundenen Zahlen oder Fakten. Was du nicht sicher weißt, formulierst du als Frage.
Gib das Ergebnis in dieser Form zurück:
{"gegenargumente":[{"titel":"…","begruendung":"…","fruehwarnzeichen":"…"}],"killkriterien":[{"kriterium":"…","messbar":true,"vorschlag":"…"}],"fehlende_risiken":["…"],"fragen":["…"]}`;
    let text;
    try {
      text = await this.svc.claude.completeJson({ apiKey, model: this.settings.claude.model, prompt, schema: DEVIL_SCHEMA });
      this.health.claude = { ok: true, at: Date.now(), msg: 'Advocatus Diaboli' };
    } catch (e) {
      this.health.claude = { ok: false, at: Date.now(), msg: String(e.message || e) };
      throw e;
    }
    const j = radarCore.extractJson(text) || {};
    return {
      key, name, at: Date.now(),
      counter: (Array.isArray(j.gegenargumente) ? j.gegenargumente : []).slice(0, 6).map((x) => ({ title: str(x?.titel, 160), text: str(x?.begruendung, 700), warning: str(x?.fruehwarnzeichen, 300) })).filter((x) => x.title || x.text),
      kill: (Array.isArray(j.killkriterien) ? j.killkriterien : []).slice(0, 12).map((x) => ({ criterion: str(x?.kriterium, 300), measurable: x?.messbar === true, suggestion: str(x?.vorschlag, 300) })).filter((x) => x.criterion),
      missing: (Array.isArray(j.fehlende_risiken) ? j.fehlende_risiken : []).slice(0, 5).map((x) => str(x, 300)).filter(Boolean),
      questions: (Array.isArray(j.fragen) ? j.fragen : []).slice(0, 5).map((x) => str(x, 300)).filter(Boolean),
    };
  },

  // ------------------------------------------------------------------ diagnostics
  async testConnections() {
    const apiKey = this.secrets.getApiKey();
    const tests = [
      ['quotes', 'Kurse (Yahoo Finance)', async () => { const q = await this.svc.yahoo.chart('EURUSD=X', '1d', '5m'); return `EUR/USD ${q.price}`; }],
      ['search', 'Symbolsuche (Yahoo Finance)', async () => `${(await this.svc.yahoo.search('SAP')).length} Treffer für „SAP“`],
      ['macro', 'Makro-Kalender (TradingView)', async () => `${(await this.svc.tradingview.economicCalendar(Date.now(), Date.now() + 3 * DAY, ['US', 'EU'])).length} Termine in den nächsten 3 Tagen`],
      ['earningsTv', 'Quartalszahlen (TradingView)', async () => {
        const r = await this.svc.tradingview.earnings(['NASDAQ:AAPL']);
        const v = E.fromTradingView(r.data['NASDAQ:AAPL']);
        if (!v) throw new Error('keine Daten zu Apple');
        return `Apple: nächster Termin ${v.next ? new Date(v.next).toLocaleDateString('de-DE') : 'unbekannt'}, ${r.columns.length} Spalten verfügbar`;
      }],
      ['earningsYahoo', 'Quartalszahlen (Yahoo, Ersatz)', async () => { const r = E.fromYahoo(await this.svc.yahoo.earningsInfo('AAPL')); return r?.next ? `Apple: ${new Date(r.next).toLocaleDateString('de-DE')}` : 'erreichbar, aber ohne Termin'; }],
      ['news', 'Schlagzeilen (Google News)', async () => `${(await this.svc.news.headlines('DAX', { lang: 'de' })).length} Schlagzeilen zu „DAX“`],
      ['claude', 'Claude (optional)', async () => {
        if (!apiKey) return null;
        await this.testClaude();
        return 'API-Key und gewähltes Modell funktionieren';
      }],
    ];
    const results = await Promise.all(tests.map(async ([id, label, fn]) => {
      const t0 = Date.now();
      try {
        const msg = await fn();
        return { id, label, ok: msg !== null, skipped: msg === null, msg: msg ?? 'kein API-Key hinterlegt', ms: Date.now() - t0 };
      } catch (e) {
        return { id, label, ok: false, msg: String(e.message || e).slice(0, 200), ms: Date.now() - t0 };
      }
    }));
    for (const r of results) if (!r.skipped) this.health[r.id] = { ok: r.ok, at: Date.now(), msg: r.msg };
    this.changed();
    return results;
  },
};
