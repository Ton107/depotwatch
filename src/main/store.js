'use strict';
/**
 * Local JSON storage in the app's user-data folder. Writes are atomic (temp file + rename)
 * and debounced. Nothing leaves the computer except the market-data requests.
 */
const fs = require('node:fs');
const path = require('node:path');

class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.cache = new Map();
    this.timers = new Map();
  }

  file(name) { return path.join(this.dir, name + '.json'); }

  get(name, fallback) {
    if (this.cache.has(name)) return this.cache.get(name);
    let v = fallback;
    try {
      const raw = fs.readFileSync(this.file(name), 'utf8');
      v = JSON.parse(raw);
    } catch (e) {
      if (e.code !== 'ENOENT') {
        // keep a copy of an unreadable file instead of overwriting it
        try { fs.copyFileSync(this.file(name), this.file(name) + '.broken-' + Date.now()); } catch { /* ignore */ }
      }
    }
    this.cache.set(name, v);
    return v;
  }

  set(name, value, { immediate = false } = {}) {
    this.cache.set(name, value);
    clearTimeout(this.timers.get(name));
    if (immediate) return this.flush(name);
    this.timers.set(name, setTimeout(() => this.flush(name), 400));
    return undefined;
  }

  flush(name) {
    clearTimeout(this.timers.get(name));
    this.timers.delete(name);
    const tmp = this.file(name) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.cache.get(name), null, name.startsWith('cache-') ? 0 : 1));
    fs.renameSync(tmp, this.file(name));
  }

  flushAll() { for (const name of [...this.timers.keys()]) this.flush(name); }

  remove(name) {
    this.cache.delete(name);
    clearTimeout(this.timers.get(name));
    this.timers.delete(name);
    try { fs.unlinkSync(this.file(name)); } catch { /* ignore */ }
  }
}

const DEFAULT_SETTINGS = {
  lang: 'de',
  baseCurrency: 'EUR',
  account: '',
  includeFees: true,
  refreshMinutes: 2,
  setupDone: false,
  profile: { answers: {}, id: '', name: '', score: null },
  targets: { byClass: { 1: 40, 2: 25, 3: 20, 4: 10, 5: 5 }, byPosition: {}, tolerance: 5, savingsRate: 0 },
  rules: { knifeDays: 5, knifeDropPct: 10, momentumPct: 15, earningsBlackoutDays: 5, minOrder: 100, fee: 1, minCrv: 2, tradeRiskPct: 1 },
  autoImport: { downloads: false },
  tray: { mode: 'both', hideDock: false, period: 'day' },
  openAtLogin: false,
  startHidden: false,
  benchmark: { symbol: 'EUNL.DE', name: 'iShares Core MSCI World' },
  concentrationLimit: 20,
  radar: { auto: true, newsLang: 'de', useClaude: true },
  calendar: {
    countries: ['US', 'EU', 'DE', 'JP', 'GB', 'CN'],
    earningsDays: 100,
    top: ['fed', 'ezb', 'boj'],
    topEarningsWeight: 5,
    useClaude: true,
    focus: 'Zinsen und Renditen langer Staatsanleihen, Inflation, Dollar und Yen, Ölpreis, Bewertung von Wachstumswerten',
  },
  notifications: { alerts: true, radar: true, calendarDay: true, dayMovePct: 0, weekly: true, earningsReview: true, plans: true, trades: true, killCheck: true },
  tax: { allowance: 1000, churchRate: 0, equityFundExemption: 0.3 },
  claude: { model: 'claude-haiku-5-5', deepModel: 'claude-opus-5-6', depth: 'gruendlich', workspace: '' },
  dataSources: { order: [] },
  live: { enabled: true },
  updates: { check: true, skipped: '' },
  backup: { auto: false, folder: '', keep: 12 },
};

function mergeDeep(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch === undefined ? base : patch;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])
      ? mergeDeep(base[k], v) : v;
  }
  return out;
}

module.exports = { Store, DEFAULT_SETTINGS, mergeDeep };
