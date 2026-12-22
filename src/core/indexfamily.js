'use strict';
/**
 * Which index a fund follows, from its name. Used to notice that a position IS the comparison
 * index: comparing it with itself would only show the time of day of the purchase and fees.
 */
const catalog = require('./catalog');

const INDEXES = [
  ['MSCI World', /\bmsci world\b/],
  ['FTSE All-World', /\bftse all[- ]?world\b/],
  ['FTSE Developed World', /\bftse developed( world)?\b/],
  ['MSCI ACWI IMI', /\b(msci )?acwi imi\b|\bmsci all country world imi\b/],
  ['MSCI ACWI', /\bacwi\b|\bmsci all country world\b/],
  ['S&P 500', /\bs ?& ?p ?500\b|\bsp ?500\b/],
  ['Nasdaq-100', /\bnasdaq[- ]?100\b/],
  ['DAX', /\bdax\b/],
  ['EURO STOXX 50', /\beuro ?stoxx 50\b/],
  ['STOXX Europe 600', /\bstoxx (europe )?600\b/],
  ['MSCI Emerging Markets IMI', /\bmsci (em|emerging markets) imi\b/],
  ['MSCI Emerging Markets', /\bmsci (em|emerging markets)\b/],
  ['MSCI Europe', /\bmsci europe\b/],
];
// a slice or a variation of an index is a different index
const VARIANT = /small ?cap|mid ?cap|esg|sri\b|screened|climate|paris|value|momentum|quality|min(imum)? vol|low vol|equal|hedged|dividend|high div|\bex\b|islamic|leverag|short|daily|information tech|technology|health|financ|energy|consumer|industrial|utilit|material|communication|mdax|sdax|tecdax|divdax/;

function indexOf(name) {
  const n = String(name || '').toLowerCase().replace(/[®™]/g, '');
  if (VARIANT.test(n)) return null;
  return INDEXES.find(([, re]) => re.test(n))?.[0] || null;
}

/** Does the position track the comparison index? `position` = { key, name, symbol, assetClass }. */
function isBenchmark(position, benchmark) {
  if (!benchmark?.symbol) return false;
  if (position.symbol && position.symbol === benchmark.symbol) return true;
  if (position.assetClass && position.assetClass !== 'FUND') return false;
  const listed = catalog.bySymbol(benchmark.symbol);
  if (listed?.isin && listed.isin === position.key) return true;
  const idx = indexOf(listed?.name) || indexOf(benchmark.name);
  return Boolean(idx) && idx === (indexOf(catalog.byIsin(position.key)?.name) || indexOf(position.name));
}

module.exports = { indexOf, isBenchmark };
