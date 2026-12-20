'use strict';
/**
 * Currency helpers. FX rates are Yahoo pairs "<BASE><CUR>=X" = units of CUR per one unit of BASE.
 * Minor-unit quotes (GBp, ZAc, ILA) are converted to their major currency first.
 */

const MINOR = { GBp: ['GBP', 100], GBX: ['GBP', 100], ZAc: ['ZAR', 100], ZAC: ['ZAR', 100], ILA: ['ILS', 100] };

function major(currency) {
  const m = MINOR[currency];
  return m ? { cur: m[0], div: m[1] } : { cur: String(currency || '').toUpperCase(), div: 1 };
}

function fxPair(base, currency) {
  const { cur } = major(currency);
  return cur && cur !== base ? `${base}${cur}=X` : null;
}

/**
 * @param {number} value  amount in `currency`
 * @param {string} currency
 * @param {string} base
 * @param {(pair:string)=>number|undefined} rateOf  units of foreign currency per base unit
 */
function toBase(value, currency, base, rateOf) {
  if (!Number.isFinite(value)) return undefined;
  const { cur, div } = major(currency);
  const v = value / div;
  if (!cur || cur === base) return v;
  const r = rateOf(`${base}${cur}=X`);
  return Number.isFinite(r) && r > 0 ? v / r : undefined;
}

module.exports = { major, fxPair, toBase };
