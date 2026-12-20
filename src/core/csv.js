'use strict';
/**
 * Small, dependency-free CSV reader.
 * Handles quoted fields, escaped quotes (""), CR/LF line endings, a UTF-8 BOM
 * and the three delimiters brokers commonly use (comma, semicolon, tab).
 */

function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch in counts) counts[ch]++;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0
    ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]
    : ',';
}

function parseRows(text, delimiter) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const delim = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === delim) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); if (row.length > 1 || row[0] !== '') rows.push(row); }
  return { rows, delimiter: delim };
}

/** Parses CSV text into objects keyed by the (trimmed) header names. */
function parseCsv(text, delimiter) {
  const { rows, delimiter: delim } = parseRows(String(text || ''), delimiter);
  if (!rows.length) return { headers: [], records: [], delimiter: delim };
  const headers = rows[0].map((h) => h.trim());
  const records = rows.slice(1).map((r) => {
    const o = {};
    headers.forEach((h, i) => { o[h] = (r[i] ?? '').trim(); });
    return o;
  });
  return { headers, records, delimiter: delim };
}

/**
 * Parses numbers written in English (1,234.56) or German (1.234,56) style.
 * Returns NaN for empty or unreadable input.
 */
function parseNumber(value) {
  if (typeof value === 'number') return value;
  let s = String(value ?? '').trim().replace(/[\s€$£%]|EUR|USD|CHF|GBP/gi, '');
  if (!s) return NaN;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    const decimals = s.length - lastComma - 1;
    // "1,234" with exactly three digits after a single comma is ambiguous; treat as thousands only
    // when there is more than one comma, otherwise as a German decimal comma.
    s = (s.match(/,/g).length > 1 || (decimals === 3 && /^\d{1,3}(,\d{3})+$/.test(s) && s.length > 5))
      ? s.replace(/,/g, '')
      : s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function toCsv(headers, rows, delimiter = ';') {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /["\n\r;,\t]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [headers.map(esc).join(delimiter), ...rows.map((r) => r.map(esc).join(delimiter))].join('\r\n') + '\r\n';
}

module.exports = { parseCsv, parseRows, parseNumber, detectDelimiter, toCsv };
