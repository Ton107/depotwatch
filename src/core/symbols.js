'use strict';
/**
 * Helpers to map instruments (ISIN, broker symbol) to market-data symbols.
 */

const ISIN_COUNTRY = {
  US: 'USA', CA: 'Kanada', DE: 'Deutschland', FR: 'Frankreich', NL: 'Niederlande', GB: 'Großbritannien',
  IE: 'Irland', LU: 'Luxemburg', CH: 'Schweiz', AT: 'Österreich', IT: 'Italien', ES: 'Spanien',
  DK: 'Dänemark', SE: 'Schweden', NO: 'Norwegen', FI: 'Finnland', BE: 'Belgien', PT: 'Portugal',
  JP: 'Japan', CN: 'China', HK: 'Hongkong', KY: 'Kaimaninseln', TW: 'Taiwan', KR: 'Südkorea',
  IN: 'Indien', AU: 'Australien', BR: 'Brasilien', IL: 'Israel', SG: 'Singapur', BM: 'Bermuda',
  JE: 'Jersey', XF: 'Krypto',
};

// Yahoo exchange codes that are the "home" venue for an ISIN country
const HOME_EXCHANGES = {
  US: ['NMS', 'NYQ', 'NGM', 'NCM', 'ASE', 'PCX', 'BTS'],
  CA: ['TOR', 'VAN'],
  DE: ['GER', 'FRA'],
  FR: ['PAR'], NL: ['AMS'], BE: ['BRU'], PT: ['LIS'], IE: ['ISE', 'LSE'],
  GB: ['LSE'], CH: ['EBS', 'VTX'], AT: ['VIE'], IT: ['MIL'], ES: ['MCE'],
  DK: ['CPH'], SE: ['STO'], NO: ['OSL'], FI: ['HEL'],
  JP: ['JPX'], HK: ['HKG'], CN: ['HKG', 'SHH', 'SHZ'], KY: ['HKG', 'NMS', 'NYQ'],
  TW: ['TAI'], KR: ['KSC'], AU: ['ASX'], IN: ['NSI', 'BSE'],
};

/**
 * Picks the best Yahoo symbol from search results for an instrument.
 * Funds (IE/LU ETFs) prefer Xetra in EUR; stocks prefer their home exchange;
 * everything falls back to a German listing, then the first result.
 */
function chooseYahooSymbol(results, { isin = '', assetClass = '' } = {}) {
  const list = (results || []).filter((r) => r && r.symbol);
  if (!list.length) return null;
  const country = isin.slice(0, 2);
  const isFund = assetClass === 'FUND' || ['IE', 'LU'].includes(country) || list.some((r) => r.quoteType === 'ETF');
  const pick = (pred) => list.find(pred);
  if (isFund) {
    return (pick((r) => r.exchange === 'GER') || pick((r) => /\.DE$/.test(r.symbol)) || pick((r) => /\.(AS|PA|MI|SW|L)$/.test(r.symbol)) || list[0]).symbol;
  }
  const home = HOME_EXCHANGES[country] || [];
  return (pick((r) => home.includes(r.exchange)) || pick((r) => r.exchange === 'GER') || pick((r) => /\.DE$/.test(r.symbol)) || list[0]).symbol;
}

/** Yahoo symbol for crypto held at a broker under a short name like "BTC". */
function cryptoSymbol(sym, base = 'EUR') {
  const s = String(sym || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s ? `${s}-${base}` : null;
}

/** TradingView symbols to try for a Yahoo symbol (exchange prefix + code). */
const TV_EX = {
  DE: ['XETR'], F: ['FWB'], HK: ['HKEX'], L: ['LSE'], PA: ['EURONEXT'], AS: ['EURONEXT'], BR: ['EURONEXT'],
  MI: ['MIL'], SW: ['SIX'], T: ['TSE'], TO: ['TSX'], MC: ['BME'], CO: ['OMXCOP'], ST: ['OMXSTO'], VI: ['VIE'],
  HE: ['OMXHEX'], OL: ['OSL'], AX: ['ASX'], KS: ['KRX'], TW: ['TWSE'], SS: ['SSE'], SZ: ['SZSE'],
};
function tradingViewCandidates(yahooSymbol) {
  const m = String(yahooSymbol || '').toUpperCase().match(/^([A-Z0-9-]+)(?:\.([A-Z]{1,2}))?$/);
  if (!m || /-(EUR|USD)$/.test(m[1])) return [];
  const code = m[2] === 'HK' ? String(parseInt(m[1], 10)) : m[1];
  const exs = m[2] ? (TV_EX[m[2]] || []) : ['NASDAQ', 'NYSE', 'AMEX'];
  return exs.map((ex) => `${ex}:${code}`);
}

function isinRegion(isin, assetClass) {
  if (assetClass === 'CRYPTO') return 'Krypto';
  if (assetClass === 'FUND') return 'Fonds/ETF';
  return ISIN_COUNTRY[String(isin || '').slice(0, 2)] || 'Sonstige';
}

/** Website guesses for logos (kept for compatibility; see core/domains.js). */
function guessDomainOld(name) {
  const n = String(name || '').toLowerCase();
  const known = {
    'nvidia': 'nvidia.com', 'alphabet': 'google.com', 'google': 'google.com', 'apple': 'apple.com',
    'microsoft': 'microsoft.com', 'amazon': 'amazon.com', 'meta': 'meta.com', 'tesla': 'tesla.com',
    'allianz': 'allianz.com', 'münchener rück': 'munichre.com', 'muench': 'munichre.com', 'deutsche bank': 'db.com',
    'siemens healthineers': 'siemens-healthineers.com', 'siemens energy': 'siemens-energy.com', 'siemens': 'siemens.com',
    'sap': 'sap.com', 'biontech': 'biontech.com', 'bitcoin': 'bitcoin.org', 'ethereum': 'ethereum.org',
    'ishares': 'ishares.com', 'core msci world': 'ishares.com', 'vanguard': 'vanguard.com', 'xtrackers': 'xtrackers.com',
    'amundi': 'amundi.com', 'vaneck': 'vaneck.com', 'wisdomtree': 'wisdomtree.com', 'invesco': 'invesco.com',
    'contemporary amperex': 'catl.com', 'catl': 'catl.com', 'xiaomi': 'mi.com', 'novo': 'novonordisk.com',
    'adidas': 'adidas.com', 'infineon': 'infineon.com', 'zalando': 'zalando.com', 'uber': 'uber.com',
    'amd': 'amd.com', 'advanced mic': 'amd.com', 'cisco': 'cisco.com', 'adobe': 'adobe.com', 'mcdonald': 'mcdonalds.com',
    'astrazeneca': 'astrazeneca.com', 'volkswagen': 'volkswagen.de', 'thyssenkrupp': 'thyssenkrupp.com',
    'cameco': 'cameco.com', 'ryanair': 'ryanair.com', 'take-two': 'take2games.com', 'boston scien': 'bostonscientific.com',
    'yum': 'yum.com', 'universal music': 'universalmusic.com', 'carl zeiss': 'zeiss.com', 'l&g': 'lgim.com',
  };
  for (const [k, v] of Object.entries(known)) if (n.includes(k)) return v;
  return '';
}

const guessDomain = (name, isin, assetClass) => require('./domains').guessDomain(name, isin, assetClass) || guessDomainOld(name);

module.exports = { chooseYahooSymbol, cryptoSymbol, tradingViewCandidates, isinRegion, guessDomain, ISIN_COUNTRY };
