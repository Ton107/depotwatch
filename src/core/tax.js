'use strict';
/**
 * Rough German capital-gains overview for one calendar year (Abgeltungsteuer).
 * This is an estimate to help with planning, not tax advice:
 *  - realized gains use FIFO, as German law requires
 *  - stock losses only offset stock gains (Aktienverlusttopf)
 *  - equity funds get 30 % partial exemption (Teilfreistellung) if enabled
 *  - the Vorabpauschale for accumulating funds is not included
 *  - crypto is a private sale (§ 23 EStG): tax-free after one year, otherwise income-tax
 *    relevant with a 1,000 € exemption limit (Freigrenze); shown separately
 */

const RATE = 0.25;
const SOLI = 0.055;

function estimateYear(y, opts = {}) {
  const allowance = opts.allowance ?? 1000;            // Sparerpauschbetrag (2,000 € for couples)
  const equityFundExemption = opts.equityFundExemption ?? 0.3;
  const churchRate = opts.churchRate ?? 0;              // 0.08 or 0.09 if church tax applies
  const f = y.realizedFifo || {};
  const stocks = f.STOCK || 0;
  const funds = (f.FUND || 0) * (1 - equityFundExemption);
  const derivatives = f.DERIVATIVE || 0;
  const other = (f.BOND || 0) + (f.OTHER || 0);
  const income = (y.dividends || 0) + (y.interest || 0);
  const general = funds + derivatives + other + income;   // "allgemeiner Verlustverrechnungstopf"

  let taxable;
  let stockLossCarry = 0;
  if (stocks < 0) { stockLossCarry = -stocks; taxable = Math.max(0, general); }
  else taxable = Math.max(0, stocks + general);
  const generalLossCarry = general >= 0 ? 0 : (stocks > 0 ? Math.max(0, -(stocks + general)) : -general);

  const usedAllowance = Math.min(allowance, taxable);
  const base = Math.max(0, taxable - allowance);
  // with church tax the flat rate is reduced: 25 / (1 + 0.25 * church)
  const flat = churchRate ? RATE / (1 + RATE * churchRate) : RATE;
  const kapest = base * flat;
  const estimate = kapest * (1 + SOLI + churchRate);
  const withheld = (y.taxPaid || 0) - (y.taxRefund || 0);

  return {
    stocks, funds, fundsGross: f.FUND || 0, derivatives, other, income,
    dividends: y.dividends || 0, interest: y.interest || 0,
    taxable, allowance, usedAllowance, remainingAllowance: Math.max(0, allowance - taxable),
    estimate, withheld, difference: withheld - estimate,
    stockLossCarry, generalLossCarry,
    crypto: {
      shortTerm: y.cryptoShortTerm || 0,
      longTerm: y.cryptoLongTerm || 0,
      freigrenzeExceeded: (y.cryptoShortTerm || 0) >= 1000,
    },
  };
}

module.exports = { estimateYear };
