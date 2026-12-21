'use strict';
/**
 * Chart extras: key events with their causes, buy and sell markers, headlines of an event day
 * and comparison lines of single positions.
 */
const K = require('../../core/keyevents');
const cal = require('../../core/calendar');
const { downsample } = require('../../core/history');

const DAY = 864e5;
const pctTxt = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v * 100).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
const isWeekend = (k) => [0, 6].includes(new Date(k + 'T00:00:00Z').getUTCDay());
const nextWeekday = (k) => { let d = K.addDays(k, 1); while (isWeekend(d)) d = K.addDays(d, 1); return d; };

module.exports = {
  nameOf(key) {
    return this.instruments[key]?.displayName || this.ledger.positions.find((p) => p.key === key)?.name || this.txs.find((t) => t.key === key)?.name || key;
  },

  /** Positions that can be laid over the depot chart: open ones by value, then sold ones. */
  compareList() {
    const firstBuy = {};
    for (const t of this.txs) if ((t.type === 'BUY' || t.type === 'TRANSFER_IN') && (!firstBuy[t.key] || t.date < firstBuy[t.key])) firstBuy[t.key] = t.date.slice(0, 10);
    const open = this.ledger.open.filter((p) => this.instruments[p.key]?.symbol)
      .map((p) => ({ key: p.key, name: this.nameOf(p.key), open: true, first: firstBuy[p.key], value: p.shares * (this.quotes[this.instruments[p.key].symbol]?.price || 0) }))
      .sort((a, b) => b.value - a.value);
    const closed = this.ledger.closed.filter((p) => this.instruments[p.key]?.symbol)
      .map((p) => ({ key: p.key, name: this.nameOf(p.key), open: false, first: firstBuy[p.key], last: p.lastActivity?.slice(0, 10) }))
      .sort((a, b) => (b.last || '').localeCompare(a.last || ''));
    // a stable colour slot per position: by first purchase, so it does not change when others are picked
    const order = Object.entries(firstBuy).sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])).map(([k]) => k);
    return [...open, ...closed].slice(0, 24).map((x) => ({ ...x, slot: order.indexOf(x.key) }));
  },

  /** Buy and sell markers for the depot chart. */
  chartTrades(range) {
    const names = {};
    for (const t of this.txs) names[t.key] = names[t.key] || this.nameOf(t.key);
    return K.tradeMarkers(this.txs, names, this.rangeStart(range));
  },

  /** Price line of one position since its first purchase (or the start of the range), in percent. */
  async chartOverlay({ key, range = '1Y' }) {
    const sym = this.instruments[key]?.symbol;
    if (!sym) throw new Error('Für diesen Wert gibt es keine Kurse.');
    const trades = this.txs.filter((t) => t.key === key && ['BUY', 'SELL', 'TRANSFER_IN', 'TRANSFER_OUT'].includes(t.type)).sort((a, b) => a.date.localeCompare(b.date));
    const first = trades.find((t) => t.type === 'BUY' || t.type === 'TRANSFER_IN')?.date.slice(0, 10);
    const from = this.rangeStart(range);
    const start = first && first > from ? first : from;
    const open = this.ledger.open.some((p) => p.key === key);
    const end = open ? '9999-12-31' : trades[trades.length - 1]?.date.slice(0, 10);
    const series = (await this.dailyInBase(sym, start)).filter(([d]) => d >= start && d <= end);
    if (series.length < 2) return { key, name: this.nameOf(key), points: [], start, open };
    const p0 = series[0][1];
    return {
      key, name: this.nameOf(key), start: series[0][0], end: series[series.length - 1][0], open, sinceBuy: start === first,
      points: downsample(series, 500).map(([d, v]) => ({ t: Date.parse(d + 'T12:00:00Z'), v: (v / p0 - 1) * 100 })),
    };
  },

  /** High-importance macro releases of some days, cached for good (the past does not change). */
  async macroFor(days) {
    this.macroHist = this.macroHist || this.store.get('cache-macro-history', {});
    const today = cal.localDay();
    const missing = [...new Set(days)].filter((d) => d < today && !this.macroHist[d]);
    if (missing.length) {
      const countries = this.settings.calendar?.countries || ['US', 'EU', 'DE'];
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
    return Object.fromEntries(days.map((d) => [d, K.rankMacro(this.macroHist[d] || [])]));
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

  /**
   * The few days that mattered most in a chart range, with the most likely cause and the impact.
   * @param {{key?:string, range?:string}} p  "portfolio" or an instrument key
   */
  async chartEvents({ key = 'portfolio', range = '1Y' } = {}) {
    if (range === '1D' || range === '1W') return { events: [] };
    const from = this.rangeStart(range);
    const max = K.MAX_EVENTS[range] || 6;
    const benchName = this.settings.benchmark?.name || this.settings.benchmark?.symbol || 'Index';
    let events;
    if (key === 'portfolio') {
      const h = await this.portfolioHistory();
      if (!h.prices) return { events: [] };
      const names = Object.fromEntries(Object.keys(h.prices).map((k) => [k, this.nameOf(k)]));
      events = K.depotKeyEvents({ points: h.points, transactions: h.txs, prices: h.prices, benchmark: h.bench, names, from, max }).events;
    } else {
      const ins = this.instruments[key];
      if (!ins?.symbol) return { events: [] };
      const crypto = this.ledger.positions.find((p) => p.key === key)?.assetClass === 'CRYPTO' || /-EUR$|-USD$/.test(ins.symbol);
      // a year more than shown, so "normal" swings are known also for short ranges
      const longFrom = K.addDays(from < '1990-01-01' ? K.addDays(cal.localDay(), -1825) : from, -365);
      const d = await this.ensureDaily(ins.symbol, longFrom);
      let bench;
      try { bench = this.settings.benchmark?.symbol ? (await this.ensureDaily(this.settings.benchmark.symbol, longFrom)).series : undefined; } catch { bench = undefined; }
      events = K.securityKeyEvents(d.series, { benchmark: bench, from, max: Math.min(5, max), crypto }).events;
      events.forEach((e) => { e.currency = d.currency; });
    }
    if (!events.length) return { events: [], benchName };

    const macro = await Promise.race([this.macroFor(events.map((e) => e.day)), new Promise((r) => setTimeout(() => r({}), 8000))]);
    const out = events.map((e) => {
      const causes = [];
      const movers = key === 'portfolio' ? e.contrib.filter((c, i) => i < 3 && (Math.abs(c.share) >= 0.25 || Math.abs(c.ret) >= 0.05)) : [{ key, name: this.nameOf(key), ret: e.ret }];
      for (const c of movers) {
        const er = this.earningsNear(c.key, e.day);
        if (!er) continue;
        const when = er.day === e.day ? '' : ' (Zahlen am Vorabend)';
        const surprise = Number.isFinite(er.surprise) ? `, Gewinn je Aktie ${pctTxt(er.surprise / 100)} gegenüber der Erwartung` : '';
        causes.push({ kind: 'earnings', key: c.key, title: `Quartalszahlen ${c.name}`, detail: `${c.name} ${pctTxt(c.ret)}${when}${surprise}` });
      }
      const marketMove = Number.isFinite(e.bench) && Math.abs(e.bench) >= 0.012;
      const m = (macro[e.day] || []).filter((x) => K.macroPriority(x) <= 2 || marketMove);
      if (m.length) {
        const x = m[0];
        const vs = x.actual && x.forecast ? `: ${x.actual} statt erwartet ${x.forecast}` : x.actual ? `: ${x.actual}` : '';
        const when = x.day && x.day < e.day ? 'Am Vorabend' : 'Am selben Tag';
        causes.push({ kind: 'macro', strong: K.macroPriority(x) <= 2, title: `${x.title}${x.region ? ` (${cal.REGION_NAME[x.region] || x.region})` : ''}`, detail: `${when} veröffentlicht${vs}` });
      }
      if (marketMove) causes.push({ kind: 'market', title: e.bench < 0 ? 'Breiter Marktrückgang' : 'Breite Marktrally', detail: `${benchName} ${pctTxt(e.bench)} am selben Tag` });

      let title;
      const top = key === 'portfolio' ? e.contrib[0] : null;
      const earn = causes.find((c) => c.kind === 'earnings');
      if (earn) title = earn.title;
      else if (marketMove && causes.some((c) => c.kind === 'macro' && c.strong)) title = causes.find((c) => c.kind === 'macro').title;
      else if (marketMove) title = causes.find((c) => c.kind === 'market').title;
      else if (top && Math.abs(top.share) >= 0.5) title = `${top.name} ${pctTxt(top.ret)}`;
      else if (key !== 'portfolio') title = `${e.ret > 0 ? 'Kurssprung' : 'Kurssturz'} ${pctTxt(e.ret)}`;
      else title = e.ret > 0 ? 'Starker Tag' : 'Schwacher Tag';
      return { ...e, title, causes };
    });
    return { events: out, benchName, base: this.base };
  },

  /** Headlines of an event day for the positions that moved most, and a short reason from Claude if a key is set. */
  async eventHeadlines({ day, keys = [], move }) {
    this._evNews = this._evNews || new Map();
    const ck = day + '|' + keys.join(',');
    if (this._evNews.has(ck)) return this._evNews.get(ck);
    const lang = this.settings.radar?.newsLang || 'de';
    const pick = keys.slice(0, 2);
    const lists = await this.svc.pool(pick.map((k) => async () => {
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
        const prompt = `Am ${day} haben sich ${names} deutlich bewegt${move ? ` (${move})` : ''}. Hier sind Schlagzeilen aus diesen Tagen:\n${headlines.map((x) => '- ' + x.title).join('\n')}\n\nNenne in höchstens zwei kurzen deutschen Sätzen den wahrscheinlichsten Grund für die Bewegung. Stütze dich nur auf die Schlagzeilen. Wenn sie den Grund nicht erklären, schreibe genau: Die Schlagzeilen erklären die Bewegung nicht eindeutig.`;
        summary = String(await this.svc.claude.complete({ apiKey, model: this.settings.claude?.model, prompt, maxTokens: 2000 }) || '').trim().slice(0, 400);
        this.health.claude = { ok: true, at: Date.now(), msg: 'Ereignis eingeordnet' };
      } catch (e) { summary = ''; }
    }
    const res = { day, headlines, summary };
    this._evNews.set(ck, res);
    return res;
  },
};
