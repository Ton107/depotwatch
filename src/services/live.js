'use strict';
/**
 * Live prices over EODHD's WebSocket streams: one connection per market (US shares, European
 * shares, currencies, crypto), at most 50 subscriptions per key, no calls from the daily quota.
 * The connection comes back by itself with growing pauses; a refused key stops it.
 *
 * US prices are trades on Cboe EDGX, European prices trades on Cboe Europe. They can differ by a
 * few cents from the home exchange.
 */
const HOST = 'wss://ws.eodhistoricaldata.com/ws/';
const MAX = 50;
const SILENT = 4 * 60e3;       // no message at all for this long while the market is open: connect again
const NIGHT = 30 * 60e3;       // the same while it is closed
const PAUSES = [2e3, 5e3, 10e3, 20e3, 40e3, 60e3];

const num = (v) => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN; return Number.isFinite(n) ? n : undefined; };

/** Roughly the hours in which a market sends trades (UTC, with trading before and after hours in the US). */
function trading(feed, now) {
  const d = new Date(now), day = d.getUTCDay(), h = d.getUTCHours() + d.getUTCMinutes() / 60;
  if (feed === 'crypto') return true;
  if (feed === 'forex') return day !== 6 && !(day === 0 && h < 21) && !(day === 5 && h > 22);
  if (feed === 'eu') return day >= 1 && day <= 5 && h >= 6.5 && h < 17;
  return (day >= 1 && day <= 5 && h >= 8) || (day >= 2 && day <= 6 && h < 1);
}

/** One message of a stream -> { symbol, price, t, session } or null. */
function parseTick(feed, m) {
  if (!m || typeof m !== 'object' || !m.s) return null;
  const raw = num(m.t), t = !raw ? Date.now() : raw < 1e12 ? raw * 1000 : raw; // some streams send seconds
  if (feed === 'forex') { const a = num(m.a), b = num(m.b); return a > 0 && b > 0 ? { symbol: m.s, price: (a + b) / 2, t, session: 'open' } : null; }
  const price = num(m.p);
  if (!(price > 0)) return null;
  return { symbol: m.s, price, t, size: num(m.v), session: feed === 'crypto' ? 'open' : m.ms || 'open' };
}

class Live {
  /**
   * @param {{key: () => string|null, onTick: (feed, tick) => void, onStatus?: () => void, WebSocketImpl?: any, now?: () => number}} o
   */
  constructor({ key, onTick, onStatus, WebSocketImpl, now }) {
    this.key = key;
    this.onTick = onTick;
    this.onStatus = onStatus || (() => {});
    this.WS = WebSocketImpl || globalThis.WebSocket;
    this.now = now || Date.now;
    this.feeds = {};      // feed -> { want:Set, ws, state, tries, last, error, timer }
    this.on = false;
  }

  get supported() { return typeof this.WS === 'function'; }

  /** What to follow: { us: ['NVDA'], eu: ['SAP.XETRA'], forex: [], crypto: [] }; the caller sorts by importance. */
  set(want) {
    let left = MAX;
    for (const feed of ['us', 'eu', 'forex', 'crypto']) {
      const list = [...new Set(want[feed] || [])].slice(0, Math.max(0, left));
      left -= list.length;
      const f = (this.feeds[feed] ||= { want: new Set(), ws: null, state: 'off', tries: 0, last: 0, error: '' });
      const next = new Set(list);
      const add = list.filter((s) => !f.want.has(s)), drop = [...f.want].filter((s) => !next.has(s));
      f.want = next;
      if (!this.on) continue;
      if (!next.size) this.close(feed);
      else if (f.state === 'open') { if (drop.length) this.send(f, 'unsubscribe', drop); if (add.length) this.send(f, 'subscribe', add); } else if (f.state === 'off') this.open(feed);
    }
  }

  start() {
    if (this.on || !this.supported) return;
    this.on = true;
    for (const [feed, f] of Object.entries(this.feeds)) if (f.want.size) this.open(feed);
    this.watch = setInterval(() => this.check(), 30e3);
    this.watch.unref?.();
  }

  stop() {
    this.on = false;
    clearInterval(this.watch);
    for (const feed of Object.keys(this.feeds)) this.close(feed);
    this.onStatus();
  }

  /** After the computer wakes up: do not wait for the next pause. */
  kick() { if (!this.on) return; for (const [feed, f] of Object.entries(this.feeds)) { if (f.want.size) { this.close(feed); f.tries = 0; this.open(feed); } } }

  send(f, action, symbols) { try { f.ws?.send(JSON.stringify({ action, symbols: symbols.join(',') })); } catch { /* the close event follows */ } }

  open(feed) {
    const f = this.feeds[feed];
    const key = this.key();
    if (!this.on || !key || !f.want.size || f.ws) return;
    clearTimeout(f.timer);
    f.state = 'connecting';
    let ws;
    try { ws = new this.WS(`${HOST}${feed}?api_token=${encodeURIComponent(key)}`); } catch { this.retry(feed, 'nicht erreichbar'); return; }
    f.ws = ws;
    let opened = false;
    ws.onopen = () => {
      if (f.ws !== ws) return;
      opened = true;
      f.state = 'open'; f.last = this.now(); f.since = this.now(); f.error = '';
      this.send(f, 'subscribe', [...f.want]);
      this.onStatus();
    };
    ws.onmessage = (e) => {
      if (f.ws !== ws) return;
      f.last = this.now();
      let m; try { m = JSON.parse(typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString('utf8')); } catch { return; }
      const code = Number(m.status_code || m.status);
      if (code) {
        if (code === 200) { f.tries = 0; return; }
        f.error = code === 422 && /limit/i.test(m.message || '') ? 'Höchstzahl von 50 Live-Werten erreicht' : code === 403 || code === 401 ? 'Key abgelehnt oder Tarif ohne Livekurse' : String(m.message || `Fehler ${code}`).slice(0, 120);
        // a refused key is told only after the connection is open: hang up and wait
        if (code === 403 || code === 401) { f.refused = true; const why = f.error; ws.onclose = null; f.ws = null; try { ws.close(); } catch { /* already closed */ } this.retry(feed, why); return; }
        this.onStatus();
        return;
      }
      const tick = parseTick(feed, m);
      if (tick) { f.tries = 0; f.ticks = (f.ticks || 0) + 1; this.onTick(feed, tick); }
    };
    ws.onerror = () => { /* the close event has the details */ };
    ws.onclose = () => {
      if (f.ws !== ws) return;
      f.ws = null;
      if (!opened) f.failed = (f.failed || 0) + 1; else f.failed = 0;
      this.retry(feed, f.error || (opened ? 'Verbindung unterbrochen' : 'Verbindung abgelehnt'));
    };
  }

  retry(feed, why) {
    const f = this.feeds[feed];
    f.ws = null;
    if (!this.on || !f.want.size) { f.state = 'off'; return; }
    f.state = 'waiting';
    f.error = why;
    // a refused key does not get better by asking again right away
    const pause = f.refused || f.failed >= 6 ? 15 * 60e3 : PAUSES[Math.min(f.tries, PAUSES.length - 1)];
    f.tries++;
    clearTimeout(f.timer);
    f.timer = setTimeout(() => { f.refused = false; this.open(feed); }, pause);
    f.timer.unref?.();
    this.onStatus();
  }

  close(feed) {
    const f = this.feeds[feed];
    if (!f) return;
    clearTimeout(f.timer);
    const ws = f.ws;
    f.ws = null;
    f.state = 'off';
    if (ws) { ws.onclose = null; ws.onmessage = null; try { ws.close(); } catch { /* already closed */ } }
  }

  /** Streams of closed markets are silent; a fresh connection now and then rules out a dead line. */
  check() { const now = this.now(); for (const [feed, f] of Object.entries(this.feeds)) if (f.state === 'open' && now - f.last > (trading(feed, now) ? SILENT : NIGHT)) { this.close(feed); f.last = this.now(); this.open(feed); } }

  /** @returns {{on, connected, symbols, error, feeds}} */
  status() {
    const list = Object.entries(this.feeds).filter(([, f]) => f.want.size);
    return {
      on: this.on, supported: this.supported, connected: list.length > 0 && list.every(([, f]) => f.state === 'open' || f.state === 'connecting'), some: list.some(([, f]) => f.state === 'open'),
      symbols: list.reduce((a, [, f]) => a + f.want.size, 0), error: list.map(([, f]) => (f.state === 'waiting' ? f.error : '')).find(Boolean) || '',
      feeds: Object.fromEntries(list.map(([k, f]) => [k, { state: f.state, n: f.want.size, ticks: f.ticks || 0, error: f.error }])),
    };
  }
}

module.exports = { Live, parseTick, trading, MAX };
