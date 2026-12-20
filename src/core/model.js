'use strict';
/**
 * The normalized transaction model every importer produces.
 *
 *  id          stable id (broker id or a hash of the row), used to skip duplicates on re-import
 *  date        ISO timestamp (UTC)
 *  type        BUY | SELL | DIVIDEND | INTEREST | DEPOSIT | WITHDRAWAL | FEE | TAX | TAX_REFUND
 *              | TRANSFER_IN | TRANSFER_OUT (securities moved in/out without cash)
 *  key         instrument key: ISIN when known, otherwise the symbol (e.g. "BTC")
 *  isin, name, assetClass (STOCK | FUND | CRYPTO | DERIVATIVE | BOND | OTHER)
 *  shares      always positive
 *  price       price per share in the transaction currency
 *  amount      gross value in the account currency, always positive
 *              (trade value for BUY/SELL, gross payment for DIVIDEND/INTEREST, cash for DEPOSIT/WITHDRAWAL)
 *  fee         positive cost
 *  tax         positive = tax paid, negative = tax refunded
 *  currency    account currency of amount/fee/tax
 *  account     sub-account name, e.g. "DEFAULT"
 *  source      importer name
 */

const TYPES = ['BUY', 'SELL', 'DIVIDEND', 'INTEREST', 'DEPOSIT', 'WITHDRAWAL', 'FEE', 'TAX', 'TAX_REFUND', 'TRANSFER_IN', 'TRANSFER_OUT'];
const ASSET_CLASSES = ['STOCK', 'FUND', 'CRYPTO', 'DERIVATIVE', 'BOND', 'OTHER'];
const SECURITY_TYPES = new Set(['BUY', 'SELL', 'TRANSFER_IN', 'TRANSFER_OUT']);

function hashString(s) {
  // FNV-1a, 52-bit safe, enough to tell rows apart
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const round = (v, p = 8) => Math.round(v * 10 ** p) / 10 ** p;

function isIsin(s) {
  return /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(String(s || ''));
}

function normalizeTx(t) {
  const type = String(t.type || '').toUpperCase();
  if (!TYPES.includes(type)) throw new Error(`Unbekannter Buchungstyp: ${t.type}`);
  const date = new Date(t.date);
  if (Number.isNaN(date.getTime())) throw new Error(`Ungültiges Datum: ${t.date}`);
  const isin = isIsin(t.isin) ? t.isin : (isIsin(t.key) ? t.key : '');
  const key = String(t.key || isin || t.symbol || '').trim();
  if (SECURITY_TYPES.has(type) && !key) throw new Error('Wertpapier ohne ISIN oder Symbol');
  const tx = {
    id: String(t.id || ''),
    date: date.toISOString(),
    type,
    key,
    isin,
    name: String(t.name || '').trim(),
    assetClass: ASSET_CLASSES.includes(t.assetClass) ? t.assetClass : (key ? 'OTHER' : ''),
    shares: round(Math.abs(num(t.shares))),
    price: Math.abs(num(t.price)),
    amount: round(Math.abs(num(t.amount)), 4),
    fee: round(Math.abs(num(t.fee)), 4),
    tax: round(num(t.tax), 4),
    currency: String(t.currency || 'EUR').toUpperCase(),
    account: String(t.account || 'DEFAULT'),
    source: String(t.source || 'manual'),
    note: t.note ? String(t.note).slice(0, 500) : undefined,
  };
  if (SECURITY_TYPES.has(type) && tx.shares <= 0) throw new Error('Kauf oder Verkauf ohne Stückzahl');
  if (!tx.price && tx.shares && tx.amount) tx.price = tx.amount / tx.shares;
  if (!tx.amount && tx.shares && tx.price && (type === 'BUY' || type === 'SELL')) tx.amount = round(tx.shares * tx.price, 4);
  if (!tx.id) tx.id = 'h' + hashString([tx.date, tx.type, tx.key, tx.shares, tx.amount, tx.fee, tx.tax].join('|'));
  if (tx.note === undefined) delete tx.note;
  return tx;
}

/** Cash effect of a transaction on the account (positive = money in). */
function cashEffect(tx) {
  switch (tx.type) {
    case 'BUY': return -(tx.amount + tx.fee) - Math.max(0, tx.tax);
    case 'SELL': return tx.amount - tx.fee - tx.tax;
    case 'DIVIDEND':
    case 'INTEREST': return tx.amount - tx.fee - tx.tax;
    case 'DEPOSIT': return tx.amount - tx.fee;
    case 'WITHDRAWAL': return -tx.amount - tx.fee;
    case 'FEE': return -tx.amount - tx.fee;
    case 'TAX': return -Math.abs(tx.amount || tx.tax);
    case 'TAX_REFUND': return Math.abs(tx.amount || tx.tax);
    default: return 0;
  }
}

/** Merges new transactions into existing ones, skipping ids that already exist. */
function mergeTransactions(existing, incoming) {
  const ids = new Set(existing.map((t) => t.id));
  const added = [];
  for (const t of incoming) {
    if (ids.has(t.id)) continue;
    ids.add(t.id);
    added.push(t);
  }
  const all = existing.concat(added).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return { all, added: added.length, skipped: incoming.length - added.length };
}

module.exports = { TYPES, ASSET_CLASSES, SECURITY_TYPES, normalizeTx, cashEffect, mergeTransactions, hashString, isIsin, round };
