'use strict';
/**
 * Engine methods for swing trades: the numbers behind the form, saving and following a trade, messages at
 * entry, stop and target, and the bookings that belong to it. Mixed into Engine.prototype.
 * Depotwatch never sells anything: a stop only protects if it is also set at the broker.
 */
const T = require('../../core/trade');
const { major, fxPair, toBase } = require('../../core/fx');
const { localDay } = require('../../core/calendar');
const { roundPrice } = require('../../core/tranches');
const { extended } = require('../../core/day');

const DAY = 864e5;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pos = (v) => (Number(v) > 0 && Number.isFinite(Number(v)) ? Number(v) : undefined);
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const text = (v, max) => String(v || '').trim().slice(0, max);
const pctText = (v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
const dayText = (d) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`;

/** Only complete trades get in, for example from a loaded copy. */
function clean(t) {
  if (!t || typeof t !== 'object' || !t.id || !t.symbol || !['planned', 'open', 'closed'].includes(t.status)) return null;
  const v = { entry: pos(t.entry), stop: pos(t.stop), target: pos(t.target), shares: pos(t.shares) };
  if (Object.values(v).includes(undefined)) return null;
  const exits = Array.isArray(t.exits) ? t.exits.filter((x) => pos(x?.price) && pos(x?.shares) && isDay(x.day)) : [];
  return {
    ...t, ...v, status: t.status === 'closed' && !exits.length ? 'open' : t.status, stop0: pos(t.stop0) || v.stop, day: isDay(t.day) ? t.day : localDay(), createdAt: String(t.createdAt || new Date().toISOString()),
    name: String(t.name || t.symbol), log: Array.isArray(t.log) ? t.log : [], exits, told: t.told && typeof t.told === 'object' ? t.told : {},
  };
}

module.exports = {
  // ------------------------------------------------------------------ prices
  /**
   * Price of a value in the currency of a trade.
   * @returns {{price?:number, fx?:number, k?:number}} fx: one unit of `cur` in the base currency, k: units of `cur` per quoted unit
   */
  priceFor(symbol, cur) {
    const q = this.quotes[symbol];
    if (!q || !(q.price > 0)) return {};
    const rate = (pair) => this.rateOf(pair), m = major(q.currency), inBase = toBase(q.price, q.currency, this.base, rate);
    if (cur === m.cur && cur !== this.base) return { price: q.price / m.div, fx: inBase / (q.price / m.div), k: 1 / m.div };
    const fx = !cur || cur === this.base ? 1 : toBase(1, cur, this.base, rate);
    return inBase > 0 && fx > 0 ? { price: inBase / fx, fx, k: inBase / fx / q.price } : {};
  },

  /**
   * The newest price for a running or waiting trade, also from before the opening or after the close:
   * a stop at the broker does not wait for the home exchange either.
   */
  tradePrice(t) {
    const now = this.priceFor(t.symbol, t.currency), q = this.quotes[t.symbol], x = extended(q);
    return x && now.k ? { ...now, price: x.price * now.k, early: x.label } : now;
  },

  /** An amount in one currency as an amount in another, at today's rates. */
  convert(value, from, to) {
    if ((from || this.base) === (to || this.base)) return value;
    const rate = (pair) => this.rateOf(pair), a = toBase(value, from || this.base, this.base, rate), fx = toBase(1, to || this.base, this.base, rate);
    return a > 0 && fx > 0 ? a / fx : undefined;
  },

  async _priceReady(symbol) {
    const load = async (s) => { if (this.quotes[s]?.price > 0) return; try { const q = await this.svc.yahoo.chart(s, '1d', '5m'); this.quotes[s] = { ...q, points: [], fetched: Date.now() }; } catch { /* no price */ } };
    await load(symbol);
    const pair = fxPair(this.base, this.quotes[symbol]?.currency);
    if (pair) await load(pair);
  },

  _tradeSubject({ key, symbol, watchId } = {}) {
    const w = watchId ? this.watchlist.find((x) => x.id === watchId) : null;
    let sym = String(this.instruments[key]?.symbol || symbol || w?.symbol || '').trim().toUpperCase();
    if (!key && sym) key = Object.values(this.instruments).find((i) => i.symbol === sym && this.ledger.open.some((p) => p.key === i.key))?.key;
    const ins = key ? this.instruments[key] : null;
    sym ||= ins?.symbol || '';
    if (!sym) throw new Error('Für einen Trade braucht der Wert ein Kurssymbol.');
    const other = w || this.watchlist.find((x) => x.symbol === sym);
    const kind = { ETF: 'FUND', MUTUALFUND: 'FUND', CRYPTOCURRENCY: 'CRYPTO' }[String(other?.quoteType || this.quotes[sym]?.type || '').toUpperCase()];
    return { key: key || null, symbol: sym, name: ins?.displayName || ins?.name || other?.name || this.quotes[sym]?.name || sym, assetClass: ins?.assetClass || kind || 'STOCK' };
  },

  // ------------------------------------------------------------------ the form
  /**
   * Current price, proposal from the chart, ratio, number of shares.
   * @param {object} p {key?|symbol?|watchId?, currency?, entry?, stop?, target?, shares?, fresh?}  fresh: fill empty levels with the proposal
   */
  async tradeDraft({ key, symbol, watchId, currency, entry, stop, target, shares, fresh = false } = {}) {
    const sub = this._tradeSubject({ key, symbol, watchId });
    await this._priceReady(sub.symbol);
    const quoteCur = major(this.quotes[sub.symbol]?.currency || this.base).cur || this.base;
    const cur = currency === quoteCur ? quoteCur : this.base, now = this.priceFor(sub.symbol, cur);
    const r = { fee: 1, minCrv: 2, tradeRiskPct: 1, ...this.settings.rules };
    const daily = await this.candles({ symbol: sub.symbol, interval: '1d' }).catch(() => null), pic = daily?.picture;
    const zones = pic && now.k ? [...pic.levels.support, ...pic.levels.resistance].map((z) => ({ price: z.price * now.k, touches: z.touches })) : [];
    const atr = pic?.atr > 0 && now.k ? pic.atr * now.k : undefined;
    const E = pos(entry) || (fresh && now.price ? roundPrice(now.price) : undefined);
    const idea = E && atr ? T.suggest({ price: now.price, entry: E, stop: fresh ? undefined : stop, atr, zones, minCrv: r.minCrv, cur }) : null;
    // what still fits under the limit for a single security
    const rows = this.positionRows(), depot = rows.reduce((a, x) => a + x.value, 0), held = rows.find((x) => x.key === sub.key)?.value || 0;
    const lim = sub.assetClass === 'FUND' ? 0 : Number(this.settings.concentrationLimit) || 0;
    const maxAmount = lim > 0 && lim < 100 ? Math.max(0, ((lim / 100) * depot - held) / (1 - lim / 100)) : Infinity;
    const plan = T.plan({
      entry: E, stop: pos(stop) || (fresh ? idea?.stop : undefined), target: pos(target) || (fresh ? idea?.target : undefined), shares,
      fx: now.fx || 1, fee: r.fee ?? 1, depot, riskPct: r.tradeRiskPct, minCrv: r.minCrv || 0, maxAmount, fractional: sub.assetClass === 'CRYPTO',
    });
    return {
      ...sub, base: this.base, currency: cur, quoteCurrency: quoteCur, price: now.price, fx: now.fx || 1, atr, zones, high: pic?.high52 > 0 && now.k ? pic.high52 * now.k : undefined, idea, plan, depot,
      rules: { minCrv: r.minCrv || 0, tradeRiskPct: r.tradeRiskPct || 0, maxPositionPct: lim }, chart: pic ? { asOf: pic.asOf, source: daily.source } : null,
    };
  },

  // ------------------------------------------------------------------ keeping trades
  _trade(id) { const t = this.trades.find((x) => x.id === id); if (!t) throw new Error('Diesen Trade gibt es nicht mehr.'); return t; },
  _tradesChanged() { this.save('trades'); this.changed(); },
  _journalKey(t) { return this.tradeKey(t) || `W:${t.symbol}`; },
  tradeKey(t) { return t.key || Object.values(this.instruments).find((i) => i.symbol === t.symbol && this.ledger.open.some((p) => p.key === i.key))?.key || null; },

  /**
   * Saves a new trade and writes the decision with its checks into the journal, or changes a waiting one.
   * @param {object} p {id?, key?|symbol?|watchId?, currency, entry, stop, target, shares, trigger, waiting, note?}
   */
  async saveTrade(p = {}) {
    const old = p.id ? this._trade(p.id) : null;
    if (old && old.status !== 'planned') throw new Error('Dieser Trade läuft schon. Stop und Ziel änderst du auf der Karte.');
    const sub = old ? { key: old.key, symbol: old.symbol, name: old.name, assetClass: old.assetClass } : this._tradeSubject(p);
    await this._priceReady(sub.symbol);
    const v = { entry: pos(p.entry), stop: pos(p.stop), target: pos(p.target), shares: pos(p.shares) };
    const wrong = T.problems(v)[0] || (v.shares ? '' : 'Es fehlt die Stückzahl.');
    if (wrong) throw new Error(wrong);
    const quoteCur = major(this.quotes[sub.symbol]?.currency || this.base).cur, cur = old?.currency || (p.currency === quoteCur ? quoteCur : this.base);
    const now = this.tradePrice({ symbol: sub.symbol, currency: cur }), waiting = Boolean(p.waiting);
    if (now.price > 0 && now.price <= v.stop) throw new Error(`Der Kurs steht bei ${T.px(now.price, cur)} und damit schon unter deinem Stop.`);
    if (now.price > 0 && now.price >= v.target) throw new Error(`Der Kurs steht bei ${T.px(now.price, cur)} und damit schon über deinem Ziel.`);
    const t = {
      id: old?.id || uid(), ...sub, currency: cur, status: waiting ? 'planned' : 'open', createdAt: old?.createdAt || new Date().toISOString(), day: localDay(),
      ...v, stop0: v.stop, fxIn: now.fx || 1, trigger: text(p.trigger ?? old?.trigger, 500), log: old?.log || [], exits: [], told: {},
      ...(waiting ? { dir: now.price > 0 && v.entry > now.price ? 'up' : 'down' } : {}),
    };
    // the checks are made for exactly these numbers, whatever was on screen before
    const check = old ? null : await this.decisionCheck({ key: sub.key, symbol: sub.symbol, watchId: p.watchId, side: 'buy', trade: { ...v, currency: cur, trigger: t.trigger } }).catch(() => null);
    if (old) Object.assign(old, t); else this.trades.push(t);
    if (!old) {
      const against = (check?.checks || []).filter((c) => c.status === 'stop' || c.status === 'warn').map((c) => `– ${c.title}`);
      this.addJournal({
        key: this._journalKey(t), kind: 'decision', template: 'trade-start', title: `Swing-Trade${waiting ? ' geplant' : ''}: ${t.shares.toLocaleString('de-DE')} Stück ab ${T.px(t.entry, cur)}`,
        text: [`${T.describe(t)}.`, t.trigger ? `Auslöser: ${t.trigger}` : '', !check ? '' : against.length ? `Dagegen sprach beim Check:\n${against.join('\n')}` : 'Beim Check sprach keine Regel dagegen.', text(p.note, 1500)].filter(Boolean).join('\n'),
      });
    }
    this._tradesChanged();
    this._needsQuote(t.symbol);
    return t;
  },

  /** A value that was not followed until now gets its price with the next round. */
  _needsQuote(symbol) { if (!(this.quotes[symbol]?.price > 0)) this.refreshQuotes().catch(() => {}); this.liveSync(); },

  /** The purchase went through: a waiting trade starts, or price and number of a running one are put right. */
  fillTrade(id, { price, shares, day, tx } = {}) {
    const t = this._trade(id), p = pos(price), k = pos(shares) || t.shares;
    if (!p) throw new Error('Es fehlt der Kaufkurs.');
    if (t.status === 'closed') throw new Error('Dieser Trade ist beendet.');
    if (p <= t.stop) throw new Error(`Der Kaufkurs liegt schon am Stop (${T.px(t.stop, t.currency)}).`);
    const waited = t.status === 'planned';
    Object.assign(t, { status: 'open', fill: p, shares: k, day: isDay(day) ? day : waited ? localDay() : t.day, ...(tx ? { tx } : {}) });
    if (waited) { t.fxIn = this.priceFor(t.symbol, t.currency).fx || t.fxIn; t.told = {}; }
    this._tradesChanged();
    return t;
  },

  /** New stop or target. A lower stop needs a reason and stays visible in the evaluation. */
  moveTrade(id, { stop, target, reason } = {}) {
    const t = this._trade(id), S = pos(stop) || t.stop, G = pos(target) || t.target, { price } = this.tradePrice(t), at = new Date().toISOString();
    if (t.status !== 'open') throw new Error('Nur ein laufender Trade hat einen Stop, der sich verschieben lässt.');
    if (S >= G) throw new Error('Das Ziel muss über dem Stop liegen.');
    if (S !== t.stop) {
      if (price > 0 && S >= price) throw new Error(`Der Kurs steht bei ${T.px(price, t.currency)} und damit schon unter diesem Stop.`);
      if (S < t.stop && text(reason, 500).length < 5) throw new Error('Einen Stop tiefer zu setzen, vergrößert das Risiko nach dem Kauf. Schreib auf, warum.');
      t.log.push({ at, kind: S < t.stop ? 'lowered' : 'raised', from: t.stop, to: S, ...(text(reason, 500) ? { reason: text(reason, 500) } : {}) });
      Object.assign(t, { stop: S, stopDay: localDay() });
      delete t.told.stop; delete t.told.missed; delete t.hitDay;
    }
    if (G !== t.target) { t.log.push({ at, kind: 'target', from: t.target, to: G }); t.target = G; delete t.told.target; }
    this._tradesChanged();
    return t;
  },

  /** Sold, completely or in part. The end of a trade goes into the journal. */
  closeTrade(id, { price, shares, day, note, tx } = {}) {
    const t = this._trade(id), p = pos(price), rest = T.left(t), k = Math.min(rest, pos(shares) || rest);
    if (t.status !== 'open') throw new Error('Dieser Trade läuft nicht.');
    if (!p) throw new Error('Es fehlt der Verkaufskurs.');
    t.exits.push({ day: isDay(day) ? day : localDay(), price: p, shares: k, fx: this.priceFor(t.symbol, t.currency).fx || t.fxIn || 1, ...(tx ? { tx } : {}) });
    const done = T.left(t) <= t.shares * 1e-3;
    if (done) {
      t.status = 'closed';
      const o = T.outcome(t, { fee: this.settings.rules?.fee ?? 1 });
      // a decision, not a review: that would answer the reminder after quarterly results
      this.addJournal({
        key: this._journalKey(t), kind: 'decision', template: 'trade-end', title: `Trade beendet: ${T.rText(o.r)}`,
        text: [`${o.text}. ${pctText(o.pct)}, ${o.money < 0 ? '−' : '+'}${T.cash(Math.abs(o.money), this.base)} ${o.days ? `nach ${o.days} ${o.days === 1 ? 'Tag' : 'Tagen'}` : 'am selben Tag'}.`, `${T.describe(t)}. Verkauft zu ${T.px(o.price, t.currency)}.`, t.trigger ? `Auslöser war: ${t.trigger}` : '', text(note, 2000) ? `Gelernt: ${text(note, 2000)}` : ''].filter(Boolean).join('\n'),
      });
    }
    this._tradesChanged();
    return t;
  },

  /** Takes back the last sale. */
  reopenTrade(id) {
    const t = this._trade(id);
    if (!t.exits.length) throw new Error('Dieser Trade hat noch keinen Verkauf.');
    t.exits.pop();
    t.status = 'open';
    this._tradesChanged();
    return t;
  },

  deleteTrade(id) { this.trades = this.trades.filter((t) => t.id !== id); this._tradesChanged(); return true; },

  /** Answer to "does this booking belong to the trade?" */
  tradeBooking(id, txId, yes) {
    const t = this._trade(id), o = T.offer(t, this._tradeTxs(t));
    if (!o || o.id !== txId) throw new Error('Diese Buchung passt nicht mehr zu dem Trade.');
    if (!yes) { (t.ignored ||= []).push(txId); this._tradesChanged(); return t; }
    const price = this.convert(o.price, o.currency, t.currency) || o.price;
    return o.kind === 'buy' ? this.fillTrade(id, { price, shares: o.shares, day: o.day, tx: o.id }) : this.closeTrade(id, { price, shares: o.shares, day: o.day, tx: o.id });
  },

  _tradeTxs(t) {
    const keys = new Set([t.key, ...Object.values(this.instruments).filter((i) => i.symbol === t.symbol).map((i) => i.key)].filter(Boolean));
    return this.txs.filter((x) => (x.type === 'BUY' || x.type === 'SELL') && keys.has(x.key)).sort((a, b) => a.date.localeCompare(b.date));
  },

  // ------------------------------------------------------------------ for the window
  tradesView() {
    const fee = this.settings.rules?.fee ?? 1, order = { open: 0, planned: 1, closed: 2 };
    const list = this.trades.map((t) => {
      const base = { ...t, key: this.tradeKey(t), left: T.left(t), crv: T.crv(T.atEntry(t), t.stop0, t.target) };
      if (t.status === 'closed') return { ...base, out: T.outcome(t, { fee }) };
      const now = this.tradePrice(t), o = T.offer(t, this._tradeTxs(t));
      return { ...base, now: { ...T.progress(t, now.price), ...(now.early ? { early: now.early } : {}) }, k: now.k, atRisk: base.left * T.risk0(t) * (now.fx || t.fxIn || 1), gain: now.price > 0 ? base.left * (now.price * now.fx - T.atEntry(t) * (t.fxIn || 1)) : undefined, offer: o ? { ...o, price: this.convert(o.price, o.currency, t.currency) || o.price } : null };
    });
    const urgent = (t) => (t.status === 'open' && (t.told.stop || t.told.missed || (t.now.state && t.now.state !== 'run')) ? 0 : 1);
    list.sort((a, b) => order[a.status] - order[b.status] || (a.status === 'closed' ? b.out.end.localeCompare(a.out.end) : urgent(a) - urgent(b) || b.createdAt.localeCompare(a.createdAt)));
    return { list, stats: T.stats(this.trades, { fee }) };
  },

  /** The numbers that move with the price. */
  tradesLive() {
    return Object.fromEntries(this.trades.filter((t) => t.status !== 'closed').map((t) => { const p = T.progress(t, this.tradePrice(t).price); return [t.id, { price: p.price, r: p.r, pct: p.pct, toEntry: p.toEntry, place: p.place.price }]; }).filter(([, x]) => x.price > 0));
  },

  // ------------------------------------------------------------------ messages
  _tradeSay(t, title, body) {
    if (this.settings.notifications.trades === false) return;
    const key = this.tradeKey(t);
    this.notify(`${title}: ${t.name}`, body, key ? { view: 'position', key } : { view: 'company', key: `W:${t.symbol}/chart` });
  },

  /**
   * After every round of prices: entry, stop and target. A live price has to hold until the next check,
   * so that one odd trade on the exchange does not set off an alarm.
   */
  checkTrades({ live = false, now = Date.now() } = {}) {
    let dirty = false;
    const seen = (this._tradeSeen ||= new Map());
    for (const t of this.trades) {
      if (t.status === 'closed') continue;
      const { price, early } = this.tradePrice(t), P = (v) => T.px(v, t.currency), K = early ? `Kurs ${early}` : 'Kurs';
      if (!(price > 0)) continue;
      const hit = t.status === 'open' ? (price <= t.stop ? 'stop' : price >= t.target ? 'target' : '')
        : price <= t.stop || price >= t.target ? 'void' : (t.dir === 'up' ? price >= t.entry : price <= t.entry) ? 'entry' : '';
      const was = seen.get(t.id);
      if (!hit) {
        seen.delete(t.id);
        // an entry that was missed counts again once the price has clearly left it
        if (t.status === 'planned' && t.told.entry && Math.abs(price / t.entry - 1) > 0.03) { delete t.told.entry; dirty = true; }
        continue;
      }
      if (was?.hit !== hit) seen.set(t.id, { hit, at: now });
      if (t.told[hit] || t.told.void || (live && !(was?.hit === hit && now - was.at >= 10e3))) continue;
      t.told[hit] = new Date(now).toISOString();
      dirty = true;
      if (hit === 'stop') { t.hitDay = localDay(now); this._tradeSay(t, 'Stop erreicht', `${K} ${P(price)}, dein Stop ${P(t.stop)}. Dein Plan sagt: verkaufen. Depotwatch verkauft nichts selbst.`); }
      else if (hit === 'target') this._tradeSay(t, 'Ziel erreicht', `${K} ${P(price)}, dein Ziel ${P(t.target)}, das sind ${T.rText(T.progress(t, price).r)}. Verkaufen oder den Stop nachziehen?`);
      else if (hit === 'entry') this._tradeSay(t, 'Einstieg erreicht', `${K} ${P(price)}, geplant ${P(t.entry)}. ${t.shares.toLocaleString('de-DE')} Stück, Stop ${P(t.stop)}, Ziel ${P(t.target)}.`);
      else this._tradeSay(t, 'Trade-Plan passt nicht mehr', price <= t.stop ? `Der Kurs (${P(price)}) ist vor deinem Einstieg unter den Stop gefallen.` : `Der Kurs (${P(price)}) hat dein Ziel ohne dich erreicht.`);
    }
    if (dirty) { this.save('trades'); this.changed(); }
    return dirty;
  },

  /** Once a day: did the price touch a level while the app was not running? */
  async reviewTrades() {
    const today = localDay();
    let dirty = false;
    for (const t of this.trades) {
      if (t.status === 'closed' || t.askedOn === today) continue;
      const { k } = this.priceFor(t.symbol, t.currency), r = await this.candles({ symbol: t.symbol, interval: '1d' }).catch(() => null);
      if (!k || !r) continue;
      const day = (b) => new Date(b[0]).toISOString().slice(0, 10), from = [t.day, t.stopDay, t.checked].filter(Boolean).sort().at(-1), P = (v) => T.px(v, t.currency);
      const bars = r.bars.filter((x) => day(x) > from && day(x) < today); // today's prices are watched as they come
      for (const b of bars) {
        const high = b[2] * k, low = b[3] * k, d = day(b);
        if (t.status === 'open' && !t.told.stop && !t.told.missed && low <= t.stop) { t.told.missed = new Date().toISOString(); t.hitDay ||= d; this._tradeSay(t, 'Stop war erreicht', `Am ${dayText(d)} lag das Tagestief bei etwa ${P(low)}, dein Stop bei ${P(t.stop)}. Lag er beim Broker, trag den Verkauf ein.`); break; }
        if (t.status === 'open' && !t.told.target && high >= t.target) { t.told.target = new Date().toISOString(); this._tradeSay(t, 'Ziel war erreicht', `Am ${dayText(d)} lag das Tageshoch bei etwa ${P(high)}, dein Ziel bei ${P(t.target)}.`); break; }
        if (t.status === 'planned' && !t.told.entry && !t.told.void && (t.dir === 'up' ? high >= t.entry : low <= t.entry)) { t.told.entry = new Date().toISOString(); this._tradeSay(t, 'Einstieg war erreicht', `Am ${dayText(d)}, geplant waren ${P(t.entry)}. Schau, ob der Plan noch passt.`); break; }
      }
      if (bars.length) t.checked = day(bars.at(-1));
      t.askedOn = today;
      dirty = true;
    }
    if (dirty) this._tradesChanged();
  },

  /** For the check before a sale: does it follow the plan of a running trade? */
  _tradeForSale(key) {
    const t = this.trades.find((x) => x.status === 'open' && this.tradeKey(x) === key);
    if (!t) return null;
    const p = T.progress(t, this.tradePrice(t).price);
    if (!(p.price > 0)) return null;
    const P = (v) => T.px(v, t.currency);
    return { state: (t.told.stop || t.told.missed) && p.state === 'run' ? 'missed' : p.state, r: T.rText(p.r), stop: P(t.stop), target: P(t.target), price: P(p.price) };
  },

  loadTrades(list) { return (Array.isArray(list) ? list : []).map(clean).filter(Boolean); },
};
