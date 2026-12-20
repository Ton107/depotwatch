'use strict';
/**
 * Importer for the Trade Republic transaction export (CSV, "Transaktionsexport").
 * Columns: datetime, date, account_type, category, type, asset_class, name, symbol, shares,
 * price, amount, fee, tax, currency, original_amount, original_currency, fx_rate, description,
 * transaction_id, counterparty_name, counterparty_iban, payment_reference, mcc_code
 *
 * Personal fields (counterparty name, IBAN, payment reference) are never copied.
 */
const { parseNumber } = require('../csv');
const { normalizeTx, isIsin } = require('../model');

const REQUIRED = ['datetime', 'category', 'type', 'symbol', 'shares', 'amount'];

function detect(headers) {
  const h = headers.map((x) => x.toLowerCase());
  return REQUIRED.every((r) => h.includes(r)) && h.includes('transaction_id');
}

const ASSET = { STOCK: 'STOCK', FUND: 'FUND', CRYPTO: 'CRYPTO', DERIVATIVE: 'DERIVATIVE', BOND: 'BOND' };

function n(v) {
  const x = parseNumber(v);
  return Number.isFinite(x) ? x : 0;
}

function convert(r) {
  const category = (r.category || '').toUpperCase();
  const type = (r.type || '').toUpperCase();
  const symbol = (r.symbol || '').trim();
  const shares = n(r.shares);
  const amount = n(r.amount);
  const fee = n(r.fee);
  const tax = n(r.tax);
  const base = {
    id: r.transaction_id ? 'tr-' + r.transaction_id : '',
    date: r.datetime || r.date,
    key: symbol,
    isin: isIsin(symbol) ? symbol : '',
    name: r.name || '',
    assetClass: ASSET[(r.asset_class || '').toUpperCase()] || (symbol ? 'OTHER' : ''),
    currency: r.currency || 'EUR',
    account: r.account_type || 'DEFAULT',
    source: 'traderepublic',
    fee: Math.abs(fee),
    // TR writes tax as a negative number when it is withheld and positive when refunded
    tax: -tax,
  };

  if (category === 'TRADING') {
    if (type === 'BUY' || (shares > 0 && amount < 0)) {
      return { ...base, type: 'BUY', shares: Math.abs(shares), price: n(r.price), amount: Math.abs(amount) };
    }
    if (type === 'SELL' || (shares < 0 && amount > 0)) {
      return { ...base, type: 'SELL', shares: Math.abs(shares), price: n(r.price), amount: Math.abs(amount) };
    }
    if (shares > 0 && !amount) return { ...base, type: 'TRANSFER_IN', shares, price: n(r.price), amount: 0 };
    if (shares < 0 && !amount) return { ...base, type: 'TRANSFER_OUT', shares: -shares, price: n(r.price), amount: 0 };
    return null;
  }

  if (category === 'CASH' || category === 'CARD' || category === '') {
    if (type === 'DIVIDEND' || type.includes('DIVIDEND')) {
      return { ...base, type: 'DIVIDEND', shares: 0, amount: Math.abs(amount) };
    }
    if (type.includes('INTEREST')) {
      return { ...base, type: 'INTEREST', key: '', isin: '', name: '', assetClass: '', amount: Math.abs(amount) };
    }
    if (type === 'TAX_OPTIMIZATION' || type.includes('TAX')) {
      if (!tax && !amount) return null;
      const value = tax || amount;
      return { ...base, type: value > 0 ? 'TAX_REFUND' : 'TAX', key: '', isin: '', name: '', assetClass: '', amount: Math.abs(value), tax: 0 };
    }
    if (type.includes('FEE')) {
      return { ...base, type: 'FEE', key: '', isin: '', name: '', assetClass: '', amount: Math.abs(amount), fee: 0 };
    }
    // Transfers, top-ups, card payments and anything else that only moves cash: follow the sign.
    if (amount) {
      return { ...base, type: amount > 0 ? 'DEPOSIT' : 'WITHDRAWAL', key: '', isin: '', name: '', assetClass: '', amount: Math.abs(amount) };
    }
    if (fee) return { ...base, type: 'FEE', key: '', isin: '', name: '', assetClass: '', amount: Math.abs(fee), fee: 0 };
    return null;
  }
  return undefined; // unknown category
}

function parse(records) {
  const transactions = [];
  const warnings = [];
  let ignored = 0;
  records.forEach((r, i) => {
    let raw;
    try { raw = convert(r); } catch (e) { warnings.push(`Zeile ${i + 2}: ${e.message}`); return; }
    if (raw === undefined) { warnings.push(`Zeile ${i + 2}: Kategorie „${r.category}“ / Typ „${r.type}“ nicht erkannt, übersprungen`); return; }
    if (raw === null) { ignored++; return; }
    try { transactions.push(normalizeTx(raw)); } catch (e) { warnings.push(`Zeile ${i + 2}: ${e.message}`); }
  });
  if (ignored) warnings.push(`${ignored} Buchungen ohne Betrag übersprungen`);
  const derivatives = new Set(transactions.filter((t) => t.assetClass === 'DERIVATIVE').map((t) => t.key));
  if (derivatives.size) warnings.push(`${derivatives.size} Derivate (z. B. Turbos) importiert. Für sie gibt es keine Kursdaten, offene Derivate werden zum Einstand bewertet.`);
  return { transactions, warnings, format: 'Trade Republic' };
}

module.exports = { id: 'traderepublic', label: 'Trade Republic (Transaktionsexport)', detect, parse };
