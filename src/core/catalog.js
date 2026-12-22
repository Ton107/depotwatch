'use strict';
/**
 * A built-in list of widely held securities for instant suggestions while typing
 * (watchlist, manual bookings). Offline, no account needed. The online search adds
 * everything else. WKN only where certain; for German ISINs it follows from the ISIN.
 *
 * entry: [name, isin, wkn, yahoo symbol, asset class, aliases]
 */

const S = 'STOCK', F = 'FUND', C = 'CRYPTO';

const LIST = [
  // USA
  ['Apple', 'US0378331005', '865985', 'AAPL', S, 'iphone'],
  ['Microsoft', 'US5949181045', '870747', 'MSFT', S],
  ['NVIDIA', 'US67066G1040', '918422', 'NVDA', S],
  ['Amazon', 'US0231351067', '906866', 'AMZN', S],
  ['Alphabet (A)', 'US02079K3059', 'A14Y6F', 'GOOGL', S, 'google'],
  ['Alphabet (C)', 'US02079K1079', 'A14Y6H', 'GOOG', S, 'google'],
  ['Meta Platforms', 'US30303M1027', 'A1JWVX', 'META', S, 'facebook instagram whatsapp'],
  ['Tesla', 'US88160R1014', 'A1CX3T', 'TSLA', S],
  ['Broadcom', 'US11135F1012', 'A2JG9Z', 'AVGO', S],
  ['Berkshire Hathaway (B)', 'US0846707026', 'A0YJQ2', 'BRK-B', S, 'buffett'],
  ['Netflix', 'US64110L1061', '552484', 'NFLX', S],
  ['Advanced Micro Devices', 'US0079031078', '863186', 'AMD', S, 'amd'],
  ['Visa', 'US92826C8394', 'A0NC7B', 'V', S],
  ['Mastercard', 'US57636Q1040', 'A0F602', 'MA', S],
  ['Eli Lilly', 'US5324571083', '858560', 'LLY', S, 'lilly'],
  ['Palantir Technologies', 'US69608A1088', 'A2QA4J', 'PLTR', S],
  ['Costco', 'US22160K1051', '888351', 'COST', S],
  ['Walmart', 'US9311421039', '860853', 'WMT', S],
  ['Coca-Cola', 'US1912161007', '850663', 'KO', S, 'coke'],
  ['PepsiCo', 'US7134481081', '851995', 'PEP', S],
  ["McDonald's", 'US5801351017', '856958', 'MCD', S, 'mcdonalds'],
  ['Johnson & Johnson', 'US4781601046', '853260', 'JNJ', S],
  ['Procter & Gamble', 'US7427181091', '852062', 'PG', S],
  ['Walt Disney', 'US2546871060', '855686', 'DIS', S, 'disney'],
  ['Intel', 'US4581401001', '855681', 'INTC', S],
  ['PayPal', 'US70450Y1038', 'A14R7U', 'PYPL', S],
  ['Oracle', 'US68389X1054', '871460', 'ORCL', S],
  ['Salesforce', 'US79466L3024', 'A0B87V', 'CRM', S],
  ['Adobe', 'US00724F1012', '871981', 'ADBE', S],
  ['Cisco Systems', 'US17275R1023', '878841', 'CSCO', S],
  ['IBM', 'US4592001014', '851399', 'IBM', S],
  ['Qualcomm', 'US7475251036', '883121', 'QCOM', S],
  ['Texas Instruments', 'US8825081040', '852654', 'TXN', S],
  ['Micron Technology', 'US5951121038', '869020', 'MU', S],
  ['Arm Holdings', 'US0420682058', 'A3EUCD', 'ARM', S],
  ['CrowdStrike', 'US22788C1053', 'A2PK2R', 'CRWD', S],
  ['Uber Technologies', 'US90353T1007', 'A2PHHG', 'UBER', S],
  ['Airbnb', 'US0090661010', 'A2QG35', 'ABNB', S],
  ['Coinbase', 'US19260Q1076', 'A2QP7J', 'COIN', S],
  ['Strategy (MicroStrategy)', 'US5949724083', '722713', 'MSTR', S, 'microstrategy'],
  ['Exxon Mobil', 'US30231G1022', '852549', 'XOM', S, 'exxonmobil'],
  ['Chevron', 'US1667641005', '852552', 'CVX', S],
  ['Pfizer', 'US7170811035', '852009', 'PFE', S],
  ['AbbVie', 'US00287Y1091', 'A1J84E', 'ABBV', S],
  ['Merck & Co.', 'US58933Y1055', 'A0YD8Q', 'MRK', S, 'msd'],
  ['UnitedHealth', 'US91324P1021', '869561', 'UNH', S],
  ['JPMorgan Chase', 'US46625H1005', '850628', 'JPM', S, 'jp morgan'],
  ['Bank of America', 'US0605051046', '858388', 'BAC', S],
  ['Goldman Sachs', 'US38141G1040', '920332', 'GS', S],
  ['Nike', 'US6541061031', '866993', 'NKE', S],
  ['Starbucks', 'US8552441094', '884437', 'SBUX', S],
  ['Boeing', 'US0970231058', '850471', 'BA', S],
  ['Caterpillar', 'US1491231015', '850598', 'CAT', S],
  ['3M', 'US88579Y1010', '851745', 'MMM', S],
  ['Home Depot', 'US4370761029', '866953', 'HD', S],
  ['Verizon', 'US92343V1044', '868402', 'VZ', S],
  ['Realty Income', 'US7561091049', '899744', 'O', S],
  ['Taiwan Semiconductor (ADR)', 'US8740391003', '909800', 'TSM', S, 'tsmc'],
  ['Alibaba (ADR)', 'US01609W1027', 'A117ME', 'BABA', S],
  ['Shopify', 'CA82509L1076', 'A14TJP', 'SHOP', S],
  ['Spotify', 'LU1778762911', 'A2JEGN', 'SPOT', S],
  // Europa und Asien
  ['ASML', 'NL0010273215', 'A1J4U4', 'ASML.AS', S],
  ['Novo Nordisk (B)', 'DK0062498333', 'A3EU6F', 'NOVO-B.CO', S, 'wegovy ozempic'],
  ['LVMH', 'FR0000121014', '853292', 'MC.PA', S, 'louis vuitton moet hennessy'],
  ['TotalEnergies', 'FR0000120271', '850727', 'TTE.PA', S, 'total'],
  ['Schneider Electric', 'FR0000121972', '860180', 'SU.PA', S],
  ["L'Oréal", 'FR0000120321', '853888', 'OR.PA', S, 'loreal'],
  ['Hermès', 'FR0000052292', '886670', 'RMS.PA', S, 'hermes'],
  ['Airbus', 'NL0000235190', '938914', 'AIR.DE', S],
  ['Ferrari', 'NL0011585146', 'A2ACKK', 'RACE.MI', S],
  ['Stellantis', 'NL00150001Q9', 'A2QL01', 'STLAM.MI', S],
  ['Iberdrola', 'ES0144580Y14', 'A0M46B', 'IBE.MC', S],
  ['Unilever', 'GB00B10RZP78', 'A0JNE2', 'ULVR.L', S],
  ['AstraZeneca', 'GB0009895292', '886455', 'AZN.L', S],
  ['Shell', 'GB00BP6MXD84', 'A3C99G', 'SHEL.L', S],
  ['Nestlé', 'CH0038863350', 'A0Q4DC', 'NESN.SW', S, 'nestle'],
  ['Novartis', 'CH0012005267', '904278', 'NOVN.SW', S],
  ['Roche (Genussschein)', 'CH0012032048', '855167', 'ROG.SW', S],
  ['Equinor', 'NO0010096985', '675213', 'EQNR.OL', S],
  ['Nokia', 'FI0009000681', '870737', 'NOKIA.HE', S],
  ['Toyota Motor', 'JP3633400001', '853510', '7203.T', S],
  ['Tencent', 'KYG875721634', 'A1138D', '0700.HK', S],
  ['BYD (H)', 'CNE100000296', 'A0M4W9', '1211.HK', S],
  // Deutschland (WKN folgt aus der ISIN)
  ['SAP', 'DE0007164600', '', 'SAP.DE', S],
  ['Siemens', 'DE0007236101', '', 'SIE.DE', S],
  ['Allianz', 'DE0008404005', '', 'ALV.DE', S],
  ['Deutsche Telekom', 'DE0005557508', '', 'DTE.DE', S, 'telekom'],
  ['Mercedes-Benz Group', 'DE0007100000', '', 'MBG.DE', S, 'daimler mercedes'],
  ['BMW', 'DE0005190003', '', 'BMW.DE', S],
  ['Volkswagen (Vz.)', 'DE0007664039', '', 'VOW3.DE', S, 'vw'],
  ['BASF', 'DE000BASF111', '', 'BAS.DE', S],
  ['Bayer', 'DE000BAY0017', '', 'BAYN.DE', S],
  ['Münchener Rück', 'DE0008430026', '', 'MUV2.DE', S, 'munich re muenchener rueck'],
  ['Deutsche Bank', 'DE0005140008', '', 'DBK.DE', S],
  ['Commerzbank', 'DE000CBK1001', '', 'CBK.DE', S],
  ['Infineon', 'DE0006231004', '', 'IFX.DE', S],
  ['Deutsche Börse', 'DE0005810055', '', 'DB1.DE', S, 'deutsche boerse'],
  ['DHL Group', 'DE0005552004', '', 'DHL.DE', S, 'deutsche post'],
  ['RWE', 'DE0007037129', '', 'RWE.DE', S],
  ['E.ON', 'DE000ENAG999', '', 'EOAN.DE', S, 'eon'],
  ['adidas', 'DE000A1EWWW0', '', 'ADS.DE', S],
  ['Henkel (Vz.)', 'DE0006048432', '', 'HEN3.DE', S],
  ['Merck KGaA', 'DE0006599905', '', 'MRK.DE', S],
  ['Siemens Energy', 'DE000ENER6Y0', '', 'ENR.DE', S],
  ['Siemens Healthineers', 'DE000SHL1006', '', 'SHL.DE', S],
  ['Vonovia', 'DE000A1ML7J1', '', 'VNA.DE', S],
  ['Porsche (Vz.)', 'DE000PAG9113', '', 'P911.DE', S, 'porsche ag'],
  ['Porsche Automobil Holding', 'DE000PAH0038', '', 'PAH3.DE', S, 'porsche se'],
  ['Continental', 'DE0005439004', '', 'CON.DE', S],
  ['Heidelberg Materials', 'DE0006047004', '', 'HEI.DE', S],
  ['Beiersdorf', 'DE0005200000', '', 'BEI.DE', S, 'nivea'],
  ['Symrise', 'DE000SYM9999', '', 'SY1.DE', S],
  ['Zalando', 'DE000ZAL1111', '', 'ZAL.DE', S],
  ['Brenntag', 'DE000A1DAHH0', '', 'BNR.DE', S],
  ['Hannover Rück', 'DE0008402215', '', 'HNR1.DE', S, 'hannover re'],
  ['MTU Aero Engines', 'DE000A0D9PT0', '', 'MTX.DE', S],
  ['Sartorius (Vz.)', 'DE0007165631', '', 'SRT3.DE', S],
  ['Daimler Truck', 'DE000DTR0CK8', '', 'DTG.DE', S],
  ['Fresenius', 'DE0005785604', '', 'FRE.DE', S],
  ['Rheinmetall', 'DE0007030009', '', 'RHM.DE', S],
  ['Hensoldt', 'DE000HAG0005', '', 'HAG.DE', S],
  ['Renk Group', 'DE000RENK730', '', 'R3NK.DE', S, 'renk'],
  ['Deutsche Lufthansa', 'DE0008232125', '', 'LHA.DE', S, 'lufthansa'],
  ['GEA Group', 'DE0006602006', '', 'G1A.DE', S],
  ['Scout24', 'DE000A12DM80', '', 'G24.DE', S],
  // ETFs und ETCs
  ['iShares Core MSCI World UCITS ETF', 'IE00B4L5Y983', 'A0RPWH', 'EUNL.DE', F, 'msci world'],
  ['Vanguard FTSE All-World UCITS ETF (Dist)', 'IE00B3RBWM25', 'A1JX52', 'VGWL.DE', F, 'all world vwrl'],
  ['Vanguard FTSE All-World UCITS ETF (Acc)', 'IE00BK5BQT80', 'A2PKXG', 'VWCE.DE', F, 'all world vwce'],
  ['Xtrackers MSCI World UCITS ETF 1C', 'IE00BJ0KDQ92', 'A1XB5U', 'XDWD.DE', F, 'msci world'],
  ['iShares MSCI ACWI UCITS ETF', 'IE00B6R52259', 'A1JMDF', 'IUSQ.DE', F, 'acwi all country'],
  ['iShares Core S&P 500 UCITS ETF', 'IE00B5BMR087', 'A0YEDG', 'SXR8.DE', F, 'sp500 sp 500 s&p 500'],
  ['Vanguard S&P 500 UCITS ETF (Dist)', 'IE00B3XXRP09', 'A1JX53', 'VUSA.DE', F, 'sp500 sp 500 s&p 500'],
  ['iShares Nasdaq 100 UCITS ETF', 'IE00B53SZB19', 'A0YEDL', 'SXRV.DE', F, 'nasdaq'],
  ['iShares Core MSCI EM IMI UCITS ETF', 'IE00BKM4GZ66', 'A111X9', 'IS3N.DE', F, 'emerging markets schwellenlaender'],
  ['iShares MSCI World Small Cap UCITS ETF', 'IE00BF4RFH31', 'A2DWBY', 'IUSN.DE', F, 'small cap'],
  ['Vanguard FTSE Developed World UCITS ETF', 'IE00BKX55T58', 'A12CX1', 'VGVE.DE', F, 'developed world'],
  ['iShares Core MSCI Europe UCITS ETF', 'IE00B4K48X80', 'A0RPWG', 'EUNK.DE', F, 'europa europe'],
  ['iShares Core EURO STOXX 50 UCITS ETF', 'IE00B53L3W79', 'A0YEDJ', 'SXRT.DE', F, 'euro stoxx 50'],
  ['iShares Core DAX UCITS ETF', 'DE0005933931', '', 'EXS1.DE', F, 'dax'],
  ['iShares Automation & Robotics UCITS ETF', 'IE00BYZK4552', 'A2ANH0', '2B76.DE', F, 'robotik robotics automation'],
  ['Xtrackers Artificial Intelligence & Big Data UCITS ETF', 'IE00BGV5VN51', 'A2N6LC', 'XAIX.DE', F, 'ki ai kuenstliche intelligenz'],
  ['iShares Global Clean Energy UCITS ETF', 'IE00B1XNHC34', 'A0MW0M', 'IQQH.DE', F, 'clean energy'],
  ['Xetra-Gold', 'DE000A0S9GB0', '', '4GLD.DE', F, 'gold etc'],
  ['iShares Physical Gold ETC', 'IE00B4ND3602', 'A1KWPQ', '', F, 'gold etc'],
  // Kryptowährungen
  ['Bitcoin', '', '', 'BTC-EUR', C, 'btc'],
  ['Ethereum', '', '', 'ETH-EUR', C, 'eth ether'],
  ['Solana', '', '', 'SOL-EUR', C, 'sol'],
  ['XRP', '', '', 'XRP-EUR', C, 'ripple'],
];

const isIsin = (s) => /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(String(s || ''));
/** WKN of a German ISIN (DE000 + WKN + check digit). */
const wknOf = (isin, wkn = '') => wkn || (/^DE000[A-Z0-9]{6}\d$/.test(String(isin || '')) ? isin.slice(5, 11) : '');
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim();

const ENTRIES = LIST.map(([name, isin, wkn, symbol, assetClass, aliases = '']) => ({
  name, isin, wkn: wknOf(isin, wkn), symbol, assetClass, key: isin || (assetClass === C ? symbol.split('-')[0] : symbol),
  _hay: fold(`${name} ${aliases}`),
}));

/** Score of one entry for a query; 0 = no match. */
function score(e, q) {
  const up = q.toUpperCase().replace(/\s+/g, '');
  if (e.isin && e.isin === up) return 100;
  if (e.wkn && e.wkn === up) return 100;
  if (e.symbol && (e.symbol.toUpperCase() === up || e.symbol.toUpperCase().split(/[.-]/)[0] === up)) return 95;
  const f = fold(q);
  if (!f) return 0;
  const hay = e._hay || fold(e.name);
  if (hay.startsWith(f)) return 80;
  if (hay.split(' ').some((w) => w.startsWith(f))) return 65;
  if (f.length >= 3 && hay.includes(f)) return 45;
  if (up.length >= 4 && e.isin && e.isin.startsWith(up)) return 40;
  return 0;
}

/**
 * Search the built-in list plus `extra` entries (own instruments, watchlist); own entries win
 * when both describe the same security.
 */
function search(q, extra = [], limit = 8) {
  const query = String(q || '').trim();
  if (query.length < 2) return [];
  const seen = new Map();
  const add = (e, s) => {
    const id = e.isin || e.symbol || e.key;
    const sc = s + (e.source ? 5 : 0);
    const cur = seen.get(id);
    if (!cur) { seen.set(id, { e, s: sc }); return; }
    // own entries (depot, watchlist) win; the built-in list only fills gaps such as the WKN
    const own = cur.e.source ? cur.e : e;
    const other = own === cur.e ? e : cur.e;
    const merged = { ...other, ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== '' && v !== undefined && v !== null)) };
    seen.set(id, { e: merged, s: Math.max(cur.s, sc) });
  };
  for (const e of extra) { const s = score({ ...e, _hay: fold(`${e.name} ${e.aliases || ''}`) }, query); if (s) add(e, s); }
  for (const e of ENTRIES) { const s = score(e, query); if (s) add(e, s); }
  return [...seen.values()].sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name)).slice(0, limit)
    .map(({ e }) => { const { _hay, ...rest } = e; return { ...rest, wkn: wknOf(rest.isin, rest.wkn) }; });
}

function byIsin(isin) { return ENTRIES.find((e) => e.isin && e.isin === isin) || null; }
function bySymbol(symbol) { return ENTRIES.find((e) => e.symbol && e.symbol === symbol) || null; }

module.exports = { search, byIsin, bySymbol, wknOf, isIsin, fold, size: ENTRIES.length };
