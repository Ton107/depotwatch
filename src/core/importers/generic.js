'use strict';
/**
 * Generic CSV importer. Two shapes are understood:
 *
 * 1) Transactions — one row per booking:
 *    date, type, isin|symbol, name, shares, price, amount, fee, tax, currency
 *    type: buy/kauf, sell/verkauf, dividend/dividende, interest/zinsen, deposit/einzahlung,
 *          withdrawal/auszahlung, fee/gebühr, tax/steuer, taxrefund/steuererstattung
 *
 * 2) Holdings snapshot — one row per position (no "type" column):
 *    isin|symbol, name, shares, avg price (Ø Kaufkurs), [date]
 *    Each row becomes one BUY at the given price (date defaults to today).
 *
 * Header names are matched case-insensitively in German and English.
 */
const { parseNumber } = require('../csv');
const { normalizeTx, isIsin } = require('../model');

const ALIASES = {
  date: ['date', 'datum', 'datetime', 'zeit', 'buchungstag', 'valuta', 'trade date'],
  type: ['type', 'typ', 'art', 'transaktion', 'transaction', 'buchungsart', 'action'],
  isin: ['isin'],
  symbol: ['symbol', 'ticker', 'wkn', 'kürzel', 'kuerzel'],
  name: ['name', 'bezeichnung', 'wertpapier', 'titel', 'security', 'instrument'],
  shares: ['shares', 'stück', 'stueck', 'anzahl', 'menge', 'quantity', 'qty', 'units', 'nominale'],
  price: ['price', 'kurs', 'preis', 'ø kaufkurs', 'kaufkurs', 'avg price', 'average price', 'einstandskurs', 'durchschnittskurs'],
  amount: ['amount', 'betrag', 'wert', 'value', 'total', 'gesamt', 'kurswert'],
  fee: ['fee', 'fees', 'gebühr', 'gebühren', 'gebuehr', 'gebuehren', 'kosten', 'commission'],
  tax: ['tax', 'taxes', 'steuer', 'steuern'],
  currency: ['currency', 'währung', 'waehrung', 'ccy'],
  assetClass: ['asset class', 'asset_class', 'assetclass', 'gattung', 'anlageklasse', 'kategorie'],
};

const TYPE_MAP = [
  [/^(buy|kauf|purchase|savings ?plan|sparplan|einbuchung)/i, 'BUY'],
  [/^(sell|verkauf|sale)/i, 'SELL'],
  [/^(div|ausschüttung|ausschuettung|distribution)/i, 'DIVIDEND'],
  [/^(interest|zins)/i, 'INTEREST'],
  [/^(deposit|einzahlung|einlage)/i, 'DEPOSIT'],
  [/^(withdraw|auszahlung|entnahme)/i, 'WITHDRAWAL'],
  [/^(tax ?refund|steuererstattung|erstattung)/i, 'TAX_REFUND'],
  [/^(tax|steuer)/i, 'TAX'],
  [/^(fee|gebühr|gebuehr|kosten)/i, 'FEE'],
  [/^(transfer ?in|depotübertrag ein|einlieferung)/i, 'TRANSFER_IN'],
  [/^(transfer ?out|depotübertrag aus|auslieferung)/i, 'TRANSFER_OUT'],
];

const CLASS_MAP = [
  [/(aktie|stock|share|equity)/i, 'STOCK'],
  [/(etf|fonds|fund|etc|etp)/i, 'FUND'],
  [/(krypto|crypto|coin)/i, 'CRYPTO'],
  [/(anleihe|bond|rente)/i, 'BOND'],
  [/(derivat|turbo|optionsschein|zertifikat|warrant|knock)/i, 'DERIVATIVE'],
];

function mapHeaders(headers) {
  const lower = headers.map((h) => h.toLowerCase().trim());
  const map = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    const i = lower.findIndex((h) => names.includes(h));
    if (i > -1) map[field] = headers[i];
  }
  return map;
}

function detect(headers) {
  const m = mapHeaders(headers);
  return Boolean((m.isin || m.symbol || m.name) && m.shares);
}

function parseDate(s) {
  const v = String(s || '').trim();
  if (!v) return null;
  let m = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1]), Number(m[4] || 12), Number(m[5] || 0))).toISOString();
  }
  m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)).toISOString();
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function classOf(v, isin) {
  for (const [re, c] of CLASS_MAP) if (re.test(String(v || ''))) return c;
  if (/^(IE|LU)/.test(isin || '')) return 'FUND';
  return isin ? 'STOCK' : 'OTHER';
}

function parse(records, headers) {
  const m = mapHeaders(headers);
  const transactions = [];
  const warnings = [];
  const snapshot = !m.type;
  const today = new Date().toISOString();
  records.forEach((r, i) => {
    const get = (f) => (m[f] ? r[m[f]] : '');
    const line = i + 2;
    const isinRaw = String(get('isin') || '').trim().toUpperCase();
    const symbol = String(get('symbol') || '').trim().toUpperCase();
    const isin = isIsin(isinRaw) ? isinRaw : (isIsin(symbol) ? symbol : '');
    const key = isin || symbol || '';
    let type;
    if (snapshot) type = 'BUY';
    else {
      const t = String(get('type') || '').trim();
      type = (TYPE_MAP.find(([re]) => re.test(t)) || [])[1];
      if (!type) { warnings.push(`Zeile ${line}: Typ „${t}“ nicht erkannt, übersprungen`); return; }
    }
    const shares = Math.abs(parseNumber(get('shares')) || 0);
    const price = Math.abs(parseNumber(get('price')) || 0);
    let amount = Math.abs(parseNumber(get('amount')) || 0);
    if (!amount && shares && price) amount = shares * price;
    const date = parseDate(get('date')) || (snapshot ? today : null);
    if (!date) { warnings.push(`Zeile ${line}: Datum fehlt oder ist unlesbar`); return; }
    const taxRaw = parseNumber(get('tax'));
    const raw = {
      date, type, key, isin, name: get('name') || symbol || isin,
      assetClass: ['BUY', 'SELL', 'DIVIDEND', 'TRANSFER_IN', 'TRANSFER_OUT'].includes(type) ? classOf(get('assetClass'), isin) : '',
      shares: ['BUY', 'SELL', 'TRANSFER_IN', 'TRANSFER_OUT'].includes(type) ? shares : 0,
      price, amount,
      fee: Math.abs(parseNumber(get('fee')) || 0),
      tax: Number.isFinite(taxRaw) ? Math.abs(taxRaw) : 0,
      currency: get('currency') || 'EUR',
      source: snapshot ? 'snapshot' : 'generic',
    };
    if (type === 'TAX_REFUND') raw.tax = 0;
    if (!['BUY', 'SELL', 'DIVIDEND', 'TRANSFER_IN', 'TRANSFER_OUT'].includes(type)) { raw.key = ''; raw.isin = ''; raw.name = ''; }
    try { transactions.push(normalizeTx(raw)); } catch (e) { warnings.push(`Zeile ${line}: ${e.message}`); }
  });
  if (snapshot) warnings.push('Bestandsliste erkannt: jede Zeile wurde als Kauf zum angegebenen Ø-Kurs angelegt. Für echte Historie und realisierte Gewinne importiere besser einen Transaktionsexport.');
  return { transactions, warnings, format: snapshot ? 'Bestandsliste' : 'Allgemeines CSV' };
}

module.exports = { id: 'generic', label: 'Allgemeines CSV', detect, parse, mapHeaders, parseDate };
