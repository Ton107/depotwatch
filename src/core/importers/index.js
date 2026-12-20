'use strict';
const { parseCsv } = require('../csv');
const traderepublic = require('./traderepublic');
const generic = require('./generic');

// Order matters: specific broker formats first, the generic reader last.
const IMPORTERS = [traderepublic, generic];

/**
 * Reads a CSV export and returns normalized transactions.
 * @param {string} text file contents
 * @returns {{format:string, transactions:object[], warnings:string[]}}
 */
function importCsv(text) {
  const { headers, records } = parseCsv(text);
  if (!headers.length) throw new Error('Die Datei ist leer.');
  const imp = IMPORTERS.find((i) => i.detect(headers));
  if (!imp) {
    throw new Error('Format nicht erkannt. Unterstützt werden der Trade-Republic-Transaktionsexport und CSV-Dateien mit Spalten wie Datum, Typ, ISIN, Stück, Kurs (siehe docs/import-formate.md).');
  }
  const res = imp.parse(records, headers);
  if (!res.transactions.length) throw new Error('In der Datei wurden keine Buchungen gefunden. ' + (res.warnings[0] || ''));
  return res;
}

module.exports = { importCsv, IMPORTERS };
