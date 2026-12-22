'use strict';
/**
 * Chart extras: market phases and key days with their causes, buy and sell markers, headlines
 * of a day or a phase, and comparison lines of single positions.
 */
const K = require('../../core/keyevents');
const cal = require('../../core/calendar');
const C = require('../../core/compare');
const P = require('../../core/phases');
const { dayKey } = require('../../core/history');

const DAY = 864e5;
const WATCH = 'watch:'; // key of a watchlist entry in the compare list
const pctTxt = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v * 100).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
const isWeekend = (k) => [0, 6].includes(new Date(k + 'T00:00:00Z').getUTCDay());
const nextWeekday = (k) => { let d = K.addDays(k, 1); while (isWeekend(d)) d = K.addDays(d, 1); return d; };

module.exports = {
  nameOf(key) {
    return this.instruments[key]?.displayName || this.ledger.positions.find((p) => p.key === key)?.name || this.txs.find((t) => t.key === key)?.name || key;
  },

  /** What can be laid over the depot chart: open positions by value, sold ones, the watchlist. */
  compareList() {
    const firstBuy = {};
    for (const t of this.accountTxs()) if ((t.type === 'BUY' || t.type === 'TRANSFER_IN') && (!firstBuy[t.key] || t.date < firstBuy[t.key])) firstBuy[t.key] = t.date.slice(0, 10);
    const open = this.ledger.open.filter((p) => this.instruments[p.key]?.symbol)
      .map((p) => ({ key: p.key, name: this.nameOf(p.key), open: true, first: firstBuy[p.key], value: p.shares * (this.quotes[this.instruments[p.key].symbol]?.price || 0) }))
      .sort((a, b) => b.value - a.value);
    const closed = this.ledger.closed.filter((p) => this.instruments[p.key]?.symbol)
      .map((p) => ({ key: p.key, name: this.nameOf(p.key), open: false, first: firstBuy[p.key], last: p.lastActivity?.slice(0, 10) }))
      .sort((a, b) => (b.last || '').localeCompare(a.last || ''));
    const own = [...open, ...closed];
    const symbols = new Set(own.map((x) => this.instruments[x.key].symbol));
    const watch = this.watchlist.filter((w) => w.symbol && !symbols.has(w.symbol)).map((w) => ({ key: WATCH + w.symbol, name: w.name || w.symbol, open: false, watch: true }));
    // a stable colour slot per security: by first purchase, so it does not change when others are picked
    const order = Object.entries(firstBuy).sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])).map(([k]) => k);
    return [...own, ...watch].map((x, i) => ({ ...x, slot: x.watch ? order.length + i : order.indexOf(x.key) }));
  },

  /** Buy and sell markers for the depot chart; short charts place them at the time of the trade. */
  chartTrades(range, fromMs) {
    const txs = this.accountTxs();
    const names = {};
    for (const t of txs) names[t.key] = names[t.key] || this.nameOf(t.key);
    if (fromMs === undefined) return K.tradeMarkers(txs, names, this.rangeStart(range));
    return K.tradeMarkers(txs, names, dayKey(fromMs - DAY)).map((m) => ({ ...m, t: Math.min(...txs.filter((t) => (t.type === 'BUY' || t.type === 'SELL') && t.date.slice(0, 10) === m.day).map((t) => Date.parse(t.date))) }))
      .filter((m) => m.t >= fromMs);
  },

  /**
   * One security over the whole period of the depot chart, in percent since its start and in the
   * base currency. h marks the points at which it was in the depot; `held` lists the periods.
   */
  async chartOverlay({ key, range = '1Y' }) {
    const watch = String(key).startsWith(WATCH);
    const sym = watch ? String(key).slice(WATCH.length) : this.instruments[key]?.symbol;
    if (!sym) throw new Error('Für diesen Wert gibt es keine Kurse.');
    const name = watch ? this.watchlist.find((w) => w.symbol === sym)?.name || sym : this.nameOf(key);
    const daily = !['1D', '1W'].includes(range);
    const grid = (await this.chart({ key: 'portfolio', range })).points.map((p) => p.t);
    const none = { key, name, watch, points: [], held: [] };
    if (grid.length < 2) return none;
    const from = grid[0], to = grid[grid.length - 1];
    const periods = watch ? [] : C.heldPeriods(this.accountTxs().filter((t) => t.key === key));
    // the times of the depot line, plus the days of purchase and sale so short holdings show
    const times = [...new Set([...grid, ...C.edges(periods, from, to, daily)])].sort((a, b) => a - b);
    let points;
    if (daily) {
      const day0 = dayKey(from);
      const series = await this.dailyInBase(sym, K.addDays(day0, -10));
      let k = 0, last;
      while (k < series.length && series[k][0] <= day0) last = series[k++][1];
      const base = last ?? series[0]?.[1];
      const end = series.length ? series[series.length - 1][0] : '';
      const over = K.addDays(end || day0, 10); // prices that stopped long ago (delisted) end the line
      points = [];
      for (const t of times) {
        const d = dayKey(t);
        while (k < series.length && series[k][0] <= d) last = series[k++][1];
        if (last === undefined || d > over) continue; // not listed yet, or no longer
        points.push({ t, v: (last / base - 1) * 100 });
      }
    } else points = await this.shortLine(sym, times, range);
    if (points.length < 2) return none;
    if (!watch) points = points.map((p) => ({ ...p, h: C.heldAt(periods, p.t, daily) ? 1 : 0 }));
    return { key, name, watch, points, from: points[0].t, late: points[0].t > from + 7 * DAY, held: periods.map((p) => ({ from: Date.parse(p.from), to: p.to ? Date.parse(p.to) : null })) };
  },

  /** High-importance macro releases of some days, cached for good (the past does not change). */
  async macroFor(days) {
    this.macroHist = this.macroHist || this.store.get('cache-macro-history', {});
    const today = cal.localDay();
    const missing = [...new Set(days)].filter((d) => d < today && !this.macroHist[d]);
    if (missing.length) {
      const countries = ['US', 'EU', 'JP']; // the ones that can explain a market day, whatever the calendar shows
      let changed = false;
      await this.svc.pool(missing.slice(0, 12).map((d) => async () => {
        try {
          // the evening before counts too: US data and Fed decisions come after the European close
          const fromMs = Date.parse(K.addDays(d, -1) + 'T12:00:00Z');
          const raw = await this.svc.tradingview.economicCalendar(fromMs, Date.parse(d + 'T21:00:00Z'), countries);
          this.macroHist[d] = cal.fromTradingView(raw, { countries, mediumFor: [] })
            .map((e) => ({ title: e.title, orig: e.orig, region: e.region, importance: e.importance, ts: e.ts, day: e.day, actual: e.actual, forecast: e.forecast, previous: e.previous }));
          changed = true;
        } catch { /* try again next time */ }
      }), 2);
      if (changed) {
        const keys = Object.keys(this.macroHist).sort();
        for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete this.macroHist[k];
        this.store.set('cache-macro-history', this.macroHist);
      }
    }
    return Object.fromEntries(days.map((d) => [d, this.macroHist[d] || []]));
  },

  /** Release day of quarterly results that explain a move on `day` (the release day or the next trading day). */
  earningsNear(key, day) {
    const sym = this.instruments[key]?.symbol;
    if (!sym) return null;
    const rec = this.earnings.bySymbol?.[sym] || {};
    const manual = this.earningsManual?.[sym];
    const dates = new Set([...(rec.past || []), rec.last, manual ? Date.parse(manual + 'T12:00:00Z') : undefined].filter(Number.isFinite));
    for (const ms of dates) {
      const rel = cal.localDay(ms);
      if (rel === day || nextWeekday(rel) === day) {
        const isLast = ms === rec.last;
        return { ms, day: rel, surprise: isLast && Number.isFinite(rec.epsSurprisePct) ? rec.epsSurprisePct : undefined };
      }
    }
    return null;
  },

  /** Why the market fell in a period that is not in the built-in list: the main topic of its headlines. */
  async phaseReason({ from, to }) {
    this._phaseWhy ||= this.store.get('cache-phase-reasons', {});
    const k = `${from}|${to}`;
    const hit = this._phaseWhy[k];
    if (hit && (hit.final || Date.now() - hit.at < 6 * 3600e3)) return hit.why;
    const de = (this.settings.radar?.newsLang || 'de') === 'de';
    const query = de ? 'Börse (Kursrutsch OR Abverkauf OR Ausverkauf OR Kurssturz)' : 'stocks (selloff OR slump OR plunge OR correction)';
    const list = await this.svc.news.headlines('Börse', { query, from, to, lang: de ? 'de' : 'en', max: 60 });
    const t = P.topicOf(list.map((x) => x.title));
    const why = t ? { title: t.title, reason: `Darum ging es in den meisten Schlagzeilen zum Kursrutsch dieser Zeit (${t.hits} von ${t.total}).`, fromNews: true } : null;
    this._phaseWhy[k] = { at: Date.now(), final: Boolean(t) && Date.parse(to) < Date.now() - 7 * DAY, why };
    const keys = Object.keys(this._phaseWhy);
    if (keys.length > 60) for (const x of keys.slice(0, keys.length - 60)) delete this._phaseWhy[x];
    this.store.set('cache-phase-reasons', this._phaseWhy);
    return why;
  },

  /**
   * Market phases of a chart range that really hit: known ones (core/phases.js) and new sell-offs
   * of the index whose reason shows in the headlines. Without a clear reason nothing is drawn.
   * @param {{own:Array, bench:Array, impact:Function, name:string, depot:boolean, from:string, range:string}} p
   *   own/bench: [[day, value]], impact(from, to) -> { ret, gain?, contrib? } | null
   */
  async marketPhases({ own, bench, impact, name, depot, from, range }) {
    const ref = depot ? bench || own : own;
    if (!ref || ref.length < 5) return [];
    const long = range === '3Y' || range === 'MAX';
    const move = (series, a, b) => { const x = K.priceAt(series, a), y = K.priceAt(series, b); return x > 0 && y > 0 ? y / x - 1 : undefined; };
    const visible = (p) => { const a = p.from > from ? p.from : from; return a < p.to && P.daysBetween(a, p.to) >= 0.4 * P.daysBetween(p.from, p.to); };
    const measure = (p, a, b) => {
      const hit = impact(a, b);
      if (!hit) return null;
      const m = move(bench, a, b);
      const least = depot ? (p.shock ? [0.018, 0.03] : [0.045, 0.07]) : [Infinity, p.shock ? 0.05 : 0.12];
      if (!((m ?? 0) * p.dir >= least[0] || hit.ret * p.dir >= least[1])) return null;
      if (!depot && !p.only && !((m ?? 0) * p.dir >= 0.015)) return null; // the market did not move along
      return { from: a, to: b, dir: p.dir, title: p.title, short: p.short, reason: p.reason, fromNews: p.fromNews, bench: m, ...hit, score: Math.max(Math.abs(depot ? m ?? 0 : 0), Math.abs(hit.ret) * 0.7) * (p.dir < 0 ? 1 : 0.55) };
    };
    const out = [];
    for (const p of P.PHASES) {
      if (p.to < from || (long && p.shock) || (p.only && (depot || !p.only.test(name || '')))) continue;
      const s = P.snap(ref, p);
      const x = s && visible(s) ? measure(p, s.from, s.to) : null;
      if (x) out.push(x);
    }
    if (depot && bench) {
      const start = K.addDays(from < bench[0][0] ? bench[0][0] : from, -40);
      const fresh = P.sellOffs(bench.filter(([d]) => d >= start), { min: 0.07 })
        .filter((p) => visible(p) && !P.PHASES.some((q) => P.overlap(p, q) >= 0.3 * P.daysBetween(p.from, p.to)))
        .sort((a, b) => a.ret - b.ret).slice(0, 3);
      for (const p of fresh) {
        const why = await this.phaseReason(p).catch(() => null);
        const x = why && measure({ ...p, ...why }, p.from, p.to);
        if (x) out.push(x);
      }
    }
    return P.pickPhases(out, P.MAX_PHASES[range] || 4);
  },

  /**
   * What moved a chart range: market phases as time spans, and the few single days with a clear
   * reason of their own (results, a rate change, one position). Days without one are left out.
   * @param {{key?:string, range?:string}} p  "portfolio" or an instrument key
   */
  async chartEvents({ key = 'portfolio', range = '1Y' } = {}) {
    const none = { phases: [], events: [] };
    if (range === '1D' || range === '1W') return none;
    const depot = key === 'portfolio';
    const from = this.rangeStart(range);
    const bSym = this.settings.benchmark?.symbol;
    const benchName = this.settings.benchmark?.name || bSym || 'Index';
    let days, own, bench, events, impact, currency;
    if (depot) {
      const h = await this.portfolioHistory();
      if (!h.prices || h.points.length < 2) return none;
      const names = Object.fromEntries(Object.keys(h.prices).map((k) => [k, this.nameOf(k)]));
      const input = { points: h.points, transactions: h.txs, prices: h.prices, names };
      days = K.dayMoves(input);
      own = h.points.map((p) => [p.day, 1 + p.twr]);
      // half a year more than shown, so a phase that began before the range has its real start
      const first = from > h.points[0].day ? from : h.points[0].day;
      try { bench = bSym ? await this.dailyInBase(bSym, K.addDays(first, -200)) : undefined; } catch { bench = h.bench || undefined; }
      events = K.depotKeyEvents({ ...input, days, benchmark: bench, from, max: 14 }).events;
      impact = (a, b) => K.spanImpact(days, a, b);
    } else {
      const ins = this.instruments[key];
      if (!ins?.symbol) return none;
      const crypto = this.ledger.positions.find((p) => p.key === key)?.assetClass === 'CRYPTO' || /-EUR$|-USD$/.test(ins.symbol);
      // a year more than shown, so "normal" swings are known also for short ranges
      const longFrom = K.addDays(from < '1990-01-01' ? K.addDays(cal.localDay(), -1825) : from, -365);
      const d = await this.ensureDaily(ins.symbol, longFrom);
      own = d.series; currency = d.currency;
      try { bench = bSym ? await this.dailyInBase(bSym, longFrom) : undefined; } catch { bench = undefined; }
      events = K.securityKeyEvents(own, { benchmark: bench, from, max: 10, crypto }).events;
      impact = (a, b) => { const x = K.priceAt(own, a), y = K.priceAt(own, b); return x > 0 && y > 0 ? { ret: y / x - 1 } : null; };
    }
    const limit = (p, ms, other) => Promise.race([p.catch(() => other), new Promise((r) => { setTimeout(() => r(other), ms).unref?.(); })]);
    const phases = await limit(this.marketPhases({ own, bench, impact, name: depot ? '' : this.nameOf(key), depot, from, range }), 12000, []);

    const marketMove = (e) => (Number.isFinite(e.bench) ? e.bench : depot ? e.ret : 0);
    const big = (e) => Math.abs(marketMove(e)) >= 0.012;
    const macro = await limit(this.macroFor(events.filter(big).map((e) => e.day)), 8000, {});
    const kept = [];
    for (const e of events) {
      const causes = [];
      const movers = depot ? e.contrib.filter((c, i) => i < 3 && (Math.abs(c.share) >= 0.25 || Math.abs(c.ret) >= 0.05)) : [{ key, name: this.nameOf(key), ret: e.ret, share: 1 }];
      for (const c of movers) {
        const er = this.earningsNear(c.key, e.day);
        if (!er) continue;
        const when = er.day === e.day ? '' : ' (Zahlen am Vorabend)';
        const surprise = Number.isFinite(er.surprise) ? `, Gewinn je Aktie ${pctTxt(er.surprise / 100)} gegenüber der Erwartung` : '';
        causes.push({ kind: 'earnings', key: c.key, share: c.share, title: `Quartalszahlen ${c.name}`, detail: `${c.name} ${pctTxt(c.ret)}${when}${surprise}` });
      }
      const m = big(e) ? K.bestMacroCause(macro[e.day], marketMove(e)) : null;
      if (m) causes.push({ kind: 'macro', title: m.title, detail: `${m.day && m.day < e.day ? 'am Vorabend' : 'am selben Tag'}: ${m.detail}` });
      const dir = Math.sign(e.ret);
      const within = (p) => e.day > p.from && e.day <= p.to && p.dir === dir;
      const top = depot ? e.contrib[0] : null;
      const alone = top && Math.abs(top.share) >= 0.6 && Math.abs(top.ret) >= 0.08; // one position did it
      const earn = causes.find((c) => c.kind === 'earnings' && Math.abs(c.share) >= 0.4);
      // part of a phase that is drawn anyway, unless a position made its own news
      const phase = phases.find(within);
      if (phase && !earn && !(alone && Math.abs(e.bench ?? 0) < 0.012)) { (phase.days ||= []).push({ day: e.day, ret: e.ret, macro: m ? m.title : undefined }); continue; }
      const known = big(e) && P.PHASES.find((p) => (!p.only || p.only.test(movers[0]?.name || '')) && e.day > p.from && e.day <= P.addDays(p.to, 1) && p.dir === dir);
      if (known) causes.push({ kind: 'phase', title: known.title, detail: known.reason });
      if (!earn && !m && !known && !alone && depot) continue; // no clear reason: not a key event
      if (big(e) && Number.isFinite(e.bench)) causes.push({ kind: 'market', title: e.bench < 0 ? 'Breiter Marktrückgang' : 'Breite Marktrally', detail: `${benchName} ${pctTxt(e.bench)} am selben Tag` });
      const title = earn ? earn.title : known?.shock ? known.title : m && !alone ? m.title : alone ? `${top.name} ${pctTxt(top.ret)}` : known ? known.title : `${e.ret > 0 ? 'Kurssprung' : 'Kurssturz'} ${pctTxt(e.ret)}`;
      kept.push({ ...e, currency, title, causes });
    }
    for (const p of phases) if (p.days) p.days = p.days.sort((a, b) => Math.abs(b.ret) - Math.abs(a.ret)).slice(0, 3);
    const size = (e) => Math.abs(e.gain && e.prevValue ? e.gain / e.prevValue : e.ret);
    const shown = kept.sort((a, b) => size(b) - size(a)).slice(0, K.MAX_EVENTS[range] || 4).sort((a, b) => a.day.localeCompare(b.day));
    return { phases, events: shown, benchName, base: this.base };
  },

  /**
   * Headlines of an event day for the positions that moved most, or of a phase (from, to) for the
   * whole market, and a short reason from Claude if a key is set.
   */
  async eventHeadlines({ day, from, to, keys = [], move }) {
    this._evNews = this._evNews || new Map();
    const ck = [day, from, to, keys.join(',')].join('|');
    if (this._evNews.has(ck)) return this._evNews.get(ck);
    const lang = this.settings.radar?.newsLang || 'de';
    const pick = keys.slice(0, 2);
    const market = lang === 'en' ? 'stock market' : 'Börse';
    const lists = await this.svc.pool(!day ? [async () => { try { return await this.svc.news.headlines(market, { query: lang === 'en' ? 'stock market (selloff OR rally OR plunge)' : 'Börse (Kursrutsch OR Abverkauf OR Rally OR Erholung)', lang, from, to, max: 8 }); } catch { return []; } }] : pick.map((k) => async () => {
      try {
        const asset = this.ledger.positions.find((p) => p.key === k)?.assetClass;
        return await this.svc.news.headlines(this.nameOf(k), { assetClass: asset, lang, day, max: 6 });
      } catch { return []; }
    }), 2);
    const seen = new Set();
    const headlines = lists.flat().filter((x) => x && !seen.has(x.title) && seen.add(x.title)).slice(0, 8);
    let summary = '';
    const apiKey = this.secrets.getApiKey();
    if (apiKey && headlines.length) {
      try {
        const names = pick.map((k) => this.nameOf(k)).join(' und ');
        const prompt = `${day ? `Am ${day} haben sich ${names}` : `Zwischen ${from} und ${to} haben sich die Aktienmärkte`} deutlich bewegt${move ? ` (${move})` : ''}. Hier sind Schlagzeilen aus diesen Tagen:\n${headlines.map((x) => '- ' + x.title).join('\n')}\n\nNenne in höchstens zwei kurzen deutschen Sätzen den wahrscheinlichsten Grund für die Bewegung. Stütze dich nur auf die Schlagzeilen. Wenn sie den Grund nicht erklären, schreibe genau: Die Schlagzeilen erklären die Bewegung nicht eindeutig.`;
        summary = String(await this.svc.claude.complete({ apiKey, model: this.settings.claude?.model, prompt, maxTokens: 2000 }) || '').trim().slice(0, 400);
        this.health.claude = { ok: true, at: Date.now(), msg: 'Ereignis eingeordnet' };
      } catch (e) { summary = ''; }
    }
    const res = { day, headlines, summary };
    this._evNews.set(ck, res);
    return res;
  },
};
