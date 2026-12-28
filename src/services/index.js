'use strict';
const yahoo = require('./yahoo');
const tradingview = require('./tradingview');
const news = require('./news');
const claude = require('./claude');
const logos = require('./logos');
const updates = require('./updates');
const sec = require('./sec');
const { request } = require('./http');
const { pool, getJson } = require('./http');

/** Forex Factory weekly calendar (fallback when TradingView is unreachable). */
async function forexfactory() {
  const weeks = await pool(['thisweek', 'nextweek'].map((w) => () => getJson(`https://nfs.faireconomy.media/ff_calendar_${w}.json`, { timeout: 15000 })), 2);
  const all = weeks.filter(Array.isArray).flat();
  if (!all.length) throw new Error('keine Daten');
  return all;
}

module.exports = { yahoo, tradingview, news, claude, logos, updates, sec, pool, forexfactory, providerHttp: request };
