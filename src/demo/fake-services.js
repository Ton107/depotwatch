'use strict';
/**
 * Offline stand-ins for the market-data services. Prices are made up (seeded random walks),
 * so tests and the browser demo run without network access. Never used in the real app.
 */
const { pool } = require('../services/http');

function seeded(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return ((h >>> 0) % 1e6) / 1e6;
  };
}

const UNIVERSE = {
  IE00B4L5Y983: { symbol: 'EUNL.DE', name: 'iShares Core MSCI World UCITS ETF', price: 118.6, cur: 'EUR', ex: 'GER', type: 'ETF', vol: 0.008 },
  US67066G1040: { symbol: 'NVDA', name: 'NVIDIA Corporation', price: 172.4, cur: 'USD', ex: 'NMS', type: 'EQUITY', vol: 0.026 },
  DE0007164600: { symbol: 'SAP.DE', name: 'SAP SE', price: 241.3, cur: 'EUR', ex: 'GER', type: 'EQUITY', vol: 0.015 },
  DE0008404005: { symbol: 'ALV.DE', name: 'Allianz SE', price: 368.9, cur: 'EUR', ex: 'GER', type: 'EQUITY', vol: 0.011 },
  US02079K3059: { symbol: 'GOOGL', name: 'Alphabet Inc.', price: 291.2, cur: 'USD', ex: 'NMS', type: 'EQUITY', vol: 0.018 },
  DE000SHL1006: { symbol: 'SHL.DE', name: 'Siemens Healthineers AG', price: 44.1, cur: 'EUR', ex: 'GER', type: 'EQUITY', vol: 0.014 },
  US0378331005: { symbol: 'AAPL', name: 'Apple Inc.', price: 228.5, cur: 'USD', ex: 'NMS', type: 'EQUITY', vol: 0.016 },
};
const EXTRA = {
  'BTC-EUR': { name: 'Bitcoin EUR', price: 81500, cur: 'EUR', vol: 0.03 },
  'EURUSD=X': { name: 'EUR/USD', price: 1.165, cur: 'USD', vol: 0.003 },
  'EURHKD=X': { name: 'EUR/HKD', price: 9.07, cur: 'HKD', vol: 0.003 },
  'ASML.AS': { name: 'ASML Holding N.V.', price: 842.0, cur: 'EUR', vol: 0.02 },
  'MSFT': { name: 'Microsoft Corporation', price: 498.0, cur: 'USD', vol: 0.014 },
};
const BY_SYMBOL = Object.fromEntries([
  ...Object.values(UNIVERSE).map((u) => [u.symbol, u]),
  ...Object.entries(EXTRA).map(([s, u]) => [s, { symbol: s, ...u }]),
]);
const info = (s) => BY_SYMBOL[s] || { symbol: s, name: s, price: 50, cur: 'EUR', vol: 0.015 };

/** Daily closes ending at the instrument's reference price today. */
function dailySeries(symbol, fromDay) {
  const u = info(symbol);
  const rnd = seeded(symbol + ':daily');
  const days = [];
  const start = Date.parse(fromDay + 'T00:00:00Z');
  const crypto = /-EUR$|-USD$/.test(symbol);
  for (let t = start; t <= Date.now(); t += 864e5) {
    const wd = new Date(t).getUTCDay();
    if (!crypto && (wd === 0 || wd === 6)) continue;
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  // walk backwards from today's price so the series ends where quotes are
  const out = new Array(days.length);
  let p = u.price;
  const drift = 0.0004;
  for (let i = days.length - 1; i >= 0; i--) {
    out[i] = [days[i], Math.round(p * 1000) / 1000];
    const shock = (rnd() - 0.5) * 2 * u.vol;
    p = p / (1 + drift + shock);
  }
  return out;
}

function intraday(symbol, range) {
  const u = info(symbol);
  const rnd = seeded(symbol + ':' + range + ':' + new Date().toISOString().slice(0, 10));
  const daily = dailySeries(symbol, new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10));
  const prevClose = daily.length > 1 ? daily[daily.length - 2][1] : u.price;
  const n = range === '1d' ? 96 : 5 * 17;
  const step = range === '1d' ? 5 * 60e3 : 30 * 60e3;
  const end = Date.now();
  const pts = [];
  let p = range === '1d' ? prevClose : (daily[Math.max(0, daily.length - 6)]?.[1] || prevClose);
  for (let i = n; i >= 0; i--) {
    pts.push([end - i * step, Math.round(p * 1000) / 1000]);
    p = p * (1 + (rnd() - 0.5) * u.vol / 5);
  }
  pts[pts.length - 1][1] = u.price;
  return { symbol, currency: u.cur, exchange: u.ex || '', name: u.name, type: u.type || '', price: u.price, prevClose, time: end, gmtoffset: 0, points: pts };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const yahoo = {
  async search(q) {
    await sleep(2);
    const hit = UNIVERSE[q] || Object.values(UNIVERSE).find((u) => u.name.toLowerCase().includes(String(q).toLowerCase())) || (BY_SYMBOL[String(q).toUpperCase()] ? { symbol: String(q).toUpperCase(), ...info(String(q).toUpperCase()) } : null);
    return hit ? [{ symbol: hit.symbol, name: hit.name, exchange: hit.ex || 'GER', exchangeName: hit.ex || '', quoteType: hit.type || 'EQUITY' }] : [];
  },
  async chart(symbol, range = '1d') { await sleep(2); return intraday(symbol, range); },
  async daily(symbol, fromDay) { await sleep(2); return { currency: info(symbol).cur, series: dailySeries(symbol, fromDay) }; },
  async nextEarnings(symbol) { const r = seeded(symbol + 'e')(); return Date.now() + Math.floor(10 + r * 70) * 864e5; },
};

function macroEvents(fromMs, toMs) {
  const list = [
    ['US', 'Core PCE Price Index MoM', 1, 3, '0.2', '0.3', '%'],
    ['US', 'Non Farm Payrolls', 1, 10, '85', '64', 'K'],
    ['US', 'Unemployment Rate', 1, 10, '4.1', '4.1', '%'],
    ['US', 'Core Inflation Rate YoY', 1, 15, '2.9', '3.0', '%'],
    ['US', 'Fed Interest Rate Decision', 1, 30, '3.75', '3.75', '%'],
    ['US', 'ISM Manufacturing PMI', 0, 6, '49.2', '48.7', ''],
    ['US', 'Retail Sales MoM', 0, 17, '0.3', '0.1', '%'],
    ['EU', 'ECB Interest Rate Decision', 1, 24, '2.0', '2.0', '%'],
    ['EU', 'Inflation Rate YoY Flash', 0, 9, '2.1', '2.2', '%'],
    ['DE', 'Ifo Business Climate', 1, 22, '88.1', '87.6', ''],
    ['JP', 'BoJ Interest Rate Decision', 1, 27, '0.75', '0.5', '%'],
    ['CN', 'GDP Growth Rate YoY', 1, 26, '4.6', '4.8', '%'],
  ];
  const day0 = new Date(fromMs); day0.setUTCHours(13, 30, 0, 0);
  return list.map(([country, title, importance, d, forecast, previous, unit], i) => ({
    id: 'demo' + i, country, title, importance, forecast, previous, unit,
    date: new Date(day0.getTime() + d * 864e5 + (country === 'EU' ? -45 * 60e3 : country === 'JP' ? -10 * 3600e3 : 0)).toISOString(),
  })).filter((e) => Date.parse(e.date) <= toMs);
}

const tradingview = {
  async economicCalendar(fromMs, toMs) { await sleep(2); return macroEvents(fromMs, toMs); },
  async nextEarnings(symbols) {
    const out = {};
    for (const s of symbols) if (!/^(NYSE|AMEX):/.test(s)) out[s] = Date.now() + Math.floor(8 + seeded(s)() * 80) * 864e5;
    return out;
  },
};

const HEADLINES = {
  NVIDIA: ['Nvidia: Analyst hebt Kursziel auf 220 Dollar - Finanzen.net', 'Nvidia-Aktie legt nach Rally im Chipsektor zu - Handelsblatt', 'Nvidia stellt neue Rechenzentrums-Chips vor - Heise'],
  Allianz: ['Allianz hebt Dividende an und kündigt Aktienrückkauf an - Reuters', 'Versicherer im DAX gefragt - Börse Online'],
  SAP: ['SAP: Neue Cloud-Partnerschaft mit Großkunden - Handelsblatt'],
  'Alphabet (A)': ['Alphabet: US-Gericht ordnet Zerschlagung des Werbegeschäfts an - Reuters', 'Google-Aktie fällt nach Urteil - Finanzen.net'],
  'Siemens Healthineers': ['Siemens Healthineers bestätigt Jahresausblick - Handelsblatt', 'Berichte: Siemens Healthineers prüft Kapitalerhöhung - Bloomberg'],
  Bitcoin: ['Bitcoin schwankt nach Fed-Sitzung - Cointelegraph'],
  'Core MSCI World USD (Acc)': ['Weltaktien: MSCI World erreicht Rekordhoch - ETF-Magazin'],
};

const news = {
  async headlines(name) {
    await sleep(2);
    const key = Object.keys(HEADLINES).find((k) => String(name).toLowerCase().includes(k.toLowerCase().split(' (')[0]));
    const list = HEADLINES[key] || [];
    return list.map((title, i) => ({ title, url: 'https://example.com/news/' + encodeURIComponent(title.slice(0, 40)), date: new Date(Date.now() - (i + 1) * 9 * 3600e3).toISOString(), source: title.split(' - ').pop() }));
  },
};

const COLORS = ['#0b6e4f', '#1d4ed8', '#b45309', '#7c3aed', '#be123c', '#0f766e', '#374151'];
const logos = {
  async logo(domain) {
    const c = COLORS[Math.floor(seeded(domain)() * COLORS.length)];
    const letter = String(domain)[0].toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${c}"/><text x="32" y="43" font-family="Helvetica,Arial" font-size="32" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
    return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  },
};

const claude = { async complete() { throw new Error('Demo: kein API-Key'); } };

module.exports = { yahoo, tradingview, news, logos, claude, pool, forexfactory: async () => [] };
