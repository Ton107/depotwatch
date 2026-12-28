'use strict';
/**
 * Checks the numbers in a text written by Claude against the numbers it was given. A number that
 * is not in the data (within rounding) gets marked, so the reader knows what to check. This finds
 * invented and self-calculated numbers; it cannot judge whether a sentence is right.
 */
const ok = Number.isFinite;

const SCALE = { 'bio': 1e12, 'billion': 1e12, 'billionen': 1e12, 'mrd': 1e9, 'milliarde': 1e9, 'milliarden': 1e9, 'mio': 1e6, 'million': 1e6, 'millionen': 1e6, 'tsd': 1e3, 'tausend': 1e3 };
const NUMBER = /(?<![\wÄÖÜäöüß.,/])([+\-−–±]?\s?)(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?)(\s?(?:Billionen|Bio\.?|Milliarden|Milliarde|Mrd\.?|Millionen|Million|Mio\.?|Tausend|Tsd\.?))?(\s?(?:%|Prozentpunkte?n?|Prozent|Punkte?n?|€|\$|£|Euro|Dollar|USD|EUR|CNY|HKD|GBP|JPY|Yuan))?(?![\wÄÖÜäöüß]|[.,]\d)/g;

/** All numbers of a German text: { start, end, raw, value, digits, unit: '%'|'money'|'' } */
function numbers(text) {
  const out = [];
  const s = String(text || '');
  for (const m of s.matchAll(NUMBER)) {
    const plain = m[2].replace(/\./g, '').replace(',', '.');
    let value = Number(plain);
    if (!ok(value)) continue;
    const decimals = (m[2].split(',')[1] || '').length;
    const word = (m[3] || '').trim().toLowerCase().replace('.', '');
    const scale = SCALE[word] || 1;
    value *= scale;
    const u = (m[4] || '').trim();
    out.push({
      start: m.index + (m[1].length && !/[+\-−–±]/.test(m[1]) ? m[1].length : 0), end: m.index + m[0].length, raw: m[0].trim(),
      value, step: scale * 10 ** -decimals, unit: /^(%|Prozent|Punkt)/.test(u) ? '%' : u ? 'money' : '', scaled: scale > 1, grouped: m[2].includes('.'),
    });
  }
  return out;
}

/** Numbers that are part of normal language: years, dates, quarters, short counts. */
function harmless(n, text) {
  const before = text.slice(Math.max(0, n.start - 14), n.start), after = text.slice(n.end, n.end + 26);
  const whole = Number.isInteger(n.value) && !n.scaled;
  if (whole && !n.unit && n.value >= 1980 && n.value <= 2060 && !n.grouped) return true;                       // years
  if (whole && !n.unit && (/^\.\s?(\d|Jan|Feb|Mär|Apr|Mai|Jun|Jul|Aug|Sep|Okt|Nov|Dez)/.test(after) || /\d\.\s?$/.test(before))) return true;  // dates
  if (/\b(Q|H|S&P|DAX|Phase|Punkt|Nr\.?|Stufe|Klasse|Regel|Form|Item)\s?$/i.test(before)) return true;
  if (whole && !n.unit && n.value <= 12) return true;                                                          // "drei Gründe", "in 2 Jahren"
  if (whole && !n.unit && /^[\s-]*(Monat|Jahr|Quartal|Woche|Tag|Analyst|Bericht|Punkt|von\b)/i.test(after) && n.value <= 400) return true;
  if (/^-?(Tage|Wochen|Monats|Jahres|jährig|fach|nm|GB|Bit)/i.test(after)) return true;
  return false;
}

/** Is `n` one of the known numbers, allowing for the rounding visible in both texts? */
function known(n, facts) {
  const a = Math.abs(n.value);
  for (const f of facts) {
    if ((n.unit === '%') !== (f.unit === '%') && n.unit && f.unit) continue;
    const b = Math.abs(f.value);
    const tol = Math.max(n.step * 0.51, f.step * 0.51, 1e-9);
    if (Math.abs(a - b) <= tol) return true;
    // "rund 12 Mrd." for 12,24 Mrd.: a rounder number is fine as long as it is within 2 %
    if (n.scaled && b > 0 && Math.abs(a / b - 1) <= 0.02) return true;
    if (n.unit !== '%' && !n.scaled && a >= 50 && b > 0 && Math.abs(a / b - 1) <= 0.01) return true;
  }
  return false;
}

/**
 * @param {string} text   written by Claude
 * @param {Array}  facts  numbers(prompt)
 * @returns {{start, end, raw}[]} numbers without a match
 */
function unsupported(text, facts) {
  const s = String(text || '');
  return numbers(s).filter((n) => !harmless(n, s) && !known(n, facts)).map(({ start, end, raw }) => ({ start, end, raw }));
}

/** Walks through an answer and collects the marks per string: path -> [[start, end], …] */
function audit(answer, source, { skip = [] } = {}) {
  const facts = numbers(source);
  const marks = {};
  let total = 0, open = 0;
  const walk = (x, path) => {
    if (typeof x === 'string') {
      const all = numbers(x).filter((n) => !harmless(n, x));
      total += all.length;
      const bad = all.filter((n) => !known(n, facts));
      open += bad.length;
      if (bad.length) marks[path] = bad.map((n) => [n.start, n.end]);
    } else if (Array.isArray(x)) x.forEach((v, i) => walk(v, `${path}.${i}`));
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (!skip.includes(k)) walk(v, path ? `${path}.${k}` : k);
  };
  walk(answer, '');
  return { total, open, marks };
}

module.exports = { numbers, unsupported, audit, harmless };
