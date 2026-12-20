'use strict';
/**
 * Finding the website of a security, from which the logo is taken (favicon of the domain).
 * Order: known ISINs, known names, the fund issuer for ETFs, crypto names. If nothing matches,
 * the engine asks Yahoo for the company website (see features/logos.js).
 */

/** ISIN → domain for widely held securities. */
const BY_ISIN = {
  // USA
  US0378331005: 'apple.com', US5949181045: 'microsoft.com', US67066G1040: 'nvidia.com', US0231351067: 'amazon.com',
  US02079K3059: 'google.com', US02079K1079: 'google.com', US30303M1027: 'meta.com', US88160R1014: 'tesla.com',
  US11135F1012: 'broadcom.com', US92826C8394: 'visa.com', US57636Q1040: 'mastercard.com', US22160K1051: 'costco.com',
  US64110L1061: 'netflix.com', US69608A1088: 'palantir.com', US0079031078: 'amd.com', US4581401001: 'intel.com',
  US17275R1023: 'cisco.com', US00724F1012: 'adobe.com', US79466L3024: 'salesforce.com', US68389X1054: 'oracle.com',
  US46625H1005: 'jpmorganchase.com', US0605051046: 'bankofamerica.com', US38141G1040: 'goldmansachs.com',
  US0846707026: 'berkshirehathaway.com', US0846701086: 'berkshirehathaway.com', US4781601046: 'jnj.com',
  US7170811035: 'pfizer.com', US58933Y1055: 'merck.com', US5324571083: 'lilly.com', US0028241000: 'abbott.com',
  US91324P1021: 'unitedhealthgroup.com', US1912161007: 'coca-colacompany.com', US7134481081: 'pepsico.com',
  US7427181091: 'pg.com', US9311421039: 'walmart.com', US4370761029: 'homedepot.com', US5801351017: 'mcdonalds.com',
  US8552441094: 'starbucks.com', US6541061031: 'nike.com', US2546871060: 'disney.com', US0970231058: 'boeing.com',
  US1491231015: 'caterpillar.com', US30231G1022: 'exxonmobil.com', US1667641005: 'chevron.com', US70450Y1038: 'paypal.com',
  US90353T1007: 'uber.com', US0090661010: 'airbnb.com', US8740391003: 'tsmc.com', US8740541094: 'take2games.com',
  US98980L1017: 'zoom.us', US0326541051: 'analog.com', US8825081040: 'ti.com', US5951121038: 'micron.com',
  US7475251036: 'qualcomm.com', US4612021034: 'intuit.com', US8336351056: 'snowflake.com', US22788C1053: 'crowdstrike.com',
  US6974351057: 'paloaltonetworks.com',
  US09075V1026: 'biontech.com', US60770K1079: 'modernatx.com', US0311621009: 'amgen.com', US92532F1003: 'vrtx.com',
  US8835561023: 'thermofisher.com', US1011371077: 'bostonscientific.com', US46120E6023: 'intuitive.com',
  US9884981013: 'yum.com', US0258161092: 'americanexpress.com', US7611521078: 'resmed.com', US6516391066: 'newmont.com',
  US0533321024: 'autozone.com', US29355A1079: 'enphase.com', US83406F1021: 'sofi.com',
  US6311011026: 'nasdaq.com', US7672921050: 'riotplatforms.com', US5949724083: 'strategy.com', US19260Q1076: 'coinbase.com',
  US88339J1051: 'tradedesk.com', CA82509L1076: 'shopify.com', US9858171054: 'yelp.com',
  // Deutschland
  DE0007164600: 'sap.com', DE0007236101: 'siemens.com', DE000ENER6Y0: 'siemens-energy.com', DE000SHL1006: 'siemens-healthineers.com',
  DE0008404005: 'allianz.com', DE0008430026: 'munichre.com', DE0005140008: 'db.com', DE000CBK1001: 'commerzbank.com',
  DE0005557508: 'telekom.com', DE0007030009: 'rheinmetall.com', DE000HAG0005: 'hensoldt.net', DE000RENK730: 'renk.com',
  DE0007100000: 'mercedes-benz.com', DE0005190003: 'bmwgroup.com', DE0007664039: 'volkswagen.de', DE000PAG9113: 'porsche.com',
  DE000PAH0038: 'porsche-se.com', DE000BASF111: 'basf.com', DE000BAY0017: 'bayer.com', DE0006231004: 'infineon.com',
  DE000A1EWWW0: 'adidas.com', DE0006969603: 'puma.com', DE000ZAL1111: 'zalando.com', DE0005785604: 'fresenius.com',
  DE0005810055: 'deutsche-boerse.com', DE0008402215: 'hannover-re.com', DE000A1ML7J1: 'vonovia.com', DE0006599905: 'merckgroup.com',
  DE0005552004: 'dhl.com', DE0008232125: 'lufthansa.com', DE0006047004: 'heidelbergmaterials.com', DE0005313704: 'zeiss.com',
  DE0007500001: 'thyssenkrupp.com', DE000A0D9PT0: 'mtu.de', DE0007037129: 'rwe.com', DE000ENAG999: 'eon.com',
  DE0005200000: 'beiersdorf.com', DE0006048432: 'henkel.com', DE000SYM9999: 'symrise.com', DE0006062144: 'covestro.com',
  DE000A0WMPJ6: 'aixtron.com', DE0007231326: 'sixt.com', DE000A2E4K43: 'deliveryhero.com', DE000A161408: 'hellofresh.com',
  DE000A1DAHH0: 'brenntag.com', DE000KGX8881: 'kion.com', DE000A0Z2ZZ5: 'freenet.de',
  // Europa
  NL0010273215: 'asml.com', NL0000235190: 'airbus.com', FR0000121014: 'lvmh.com', FR0000120271: 'totalenergies.com',
  FR0000120578: 'sanofi.com', FR0000121972: 'se.com', FR0000120321: 'loreal.com', FR0000052292: 'hermes.com',
  FR0000131104: 'bnpparibas.com', FR0000125338: 'capgemini.com', FR0000073272: 'safran-group.com', FR0014003TT8: 'dassault-systemes.com',
  CH0038863350: 'nestle.com', CH0012005267: 'novartis.com', CH0012032048: 'roche.com', CH0244767585: 'ubs.com',
  CH0012221716: 'abb.com', CH0013841017: 'lonza.com', CH0418792922: 'sika.com', DK0062498333: 'novonordisk.com',
  DK0010274414: 'danskebank.com', DK0061539921: 'vestas.com', NL0015000IY2: 'universalmusic.com',
  NL0011794037: 'aholddelhaize.com', NL0000009165: 'heineken.com', NL0012969182: 'adyen.com', NL0000226223: 'stmicroelectronics.com',
  NL0011585146: 'ferrari.com', IT0003128367: 'enel.com', IT0000072618: 'intesasanpaolo.com', ES0144580Y14: 'iberdrola.com',
  ES0148396007: 'inditex.com', ES0113900J37: 'santander.com', GB0009895292: 'astrazeneca.com', GB00BP6MXD84: 'shell.com',
  GB0007980591: 'bp.com', GB00B10RZP78: 'unilever.com', GB0005405286: 'hsbc.com', GB0002374006: 'diageo.com',
  GB0007188757: 'riotinto.com', GB0002875804: 'bat.com', IE00BYTBXV33: 'ryanair.com', IE00B4BNMY34: 'accenture.com',
  SE0000108656: 'ericsson.com', SE0017486889: 'atlascopcogroup.com', FI0009000681: 'nokia.com', NO0010096985: 'equinor.com',
  // Asien & Rest
  KYG9830T1067: 'mi.com', KYG875721634: 'tencent.com', KYG017191142: 'alibaba.com', US01609W1027: 'alibaba.com',
  CNE100000296: 'byd.com', JP3633400001: 'toyota-global.com', JP3435000009: 'sony.com', KR7005930003: 'samsung.com',
  US7960508882: 'samsung.com', CA13321L1085: 'cameco.com', CA0679011084: 'barrick.com', AU000000BHP4: 'bhp.com',
  US4592001014: 'ibm.com', US34959E1091: 'fortinet.com', US2441991054: 'deere.com',
  IE00BLS09M33: 'pentair.com', JE00BJ1F3079: 'aptiv.com', US5398301094: 'lockheedmartin.com', US7739031091: 'rockwellautomation.com',
};

/** Name fragments (lower case) → domain, for securities without a known ISIN. Longer fragments first. */
const BY_NAME = [
  ['siemens healthineers', 'siemens-healthineers.com'], ['siemens energy', 'siemens-energy.com'], ['siemens', 'siemens.com'],
  ['münchener rück', 'munichre.com'], ['munich re', 'munichre.com'], ['muench', 'munichre.com'], ['deutsche bank', 'db.com'],
  ['deutsche telekom', 'telekom.com'], ['deutsche börse', 'deutsche-boerse.com'], ['deutsche post', 'dhl.com'], ['dhl', 'dhl.com'],
  ['alphabet', 'google.com'], ['google', 'google.com'], ['nvidia', 'nvidia.com'], ['apple', 'apple.com'], ['microsoft', 'microsoft.com'],
  ['amazon', 'amazon.com'], ['meta platforms', 'meta.com'], ['tesla', 'tesla.com'], ['broadcom', 'broadcom.com'], ['netflix', 'netflix.com'],
  ['palantir', 'palantir.com'], ['advanced micro', 'amd.com'], ['amd', 'amd.com'], ['intel', 'intel.com'], ['cisco', 'cisco.com'],
  ['adobe', 'adobe.com'], ['salesforce', 'salesforce.com'], ['oracle', 'oracle.com'], ['visa', 'visa.com'], ['mastercard', 'mastercard.com'],
  ['costco', 'costco.com'], ['coca-cola', 'coca-colacompany.com'], ['pepsico', 'pepsico.com'], ['mcdonald', 'mcdonalds.com'],
  ['starbucks', 'starbucks.com'], ['nike', 'nike.com'], ['walt disney', 'disney.com'], ['boeing', 'boeing.com'], ['paypal', 'paypal.com'],
  ['uber', 'uber.com'], ['airbnb', 'airbnb.com'], ['taiwan semi', 'tsmc.com'], ['shopify', 'shopify.com'], ['coinbase', 'coinbase.com'],
  ['berkshire', 'berkshirehathaway.com'], ['johnson & johnson', 'jnj.com'], ['eli lilly', 'lilly.com'], ['pfizer', 'pfizer.com'],
  ['biontech', 'biontech.com'], ['moderna', 'modernatx.com'], ['take-two', 'take2games.com'], ['boston scien', 'bostonscientific.com'],
  ['yum', 'yum.com'], ['allianz', 'allianz.com'], ['sap', 'sap.com'], ['rheinmetall', 'rheinmetall.com'], ['hensoldt', 'hensoldt.net'],
  ['renk', 'renk.com'], ['mercedes', 'mercedes-benz.com'], ['bmw', 'bmwgroup.com'], ['volkswagen', 'volkswagen.de'], ['porsche', 'porsche.com'],
  ['basf', 'basf.com'], ['bayer', 'bayer.com'], ['infineon', 'infineon.com'], ['adidas', 'adidas.com'], ['puma', 'puma.com'],
  ['zalando', 'zalando.com'], ['commerzbank', 'commerzbank.com'], ['vonovia', 'vonovia.com'], ['hannover r', 'hannover-re.com'],
  ['lufthansa', 'lufthansa.com'], ['thyssenkrupp', 'thyssenkrupp.com'], ['mtu aero', 'mtu.de'], ['rwe', 'rwe.com'], ['e.on', 'eon.com'],
  ['beiersdorf', 'beiersdorf.com'], ['henkel', 'henkel.com'], ['fresenius', 'fresenius.com'], ['carl zeiss', 'zeiss.com'],
  ['asml', 'asml.com'], ['airbus', 'airbus.com'], ['lvmh', 'lvmh.com'], ['totalenergies', 'totalenergies.com'], ['sanofi', 'sanofi.com'],
  ["l'oréal", 'loreal.com'], ['loreal', 'loreal.com'], ['hermès', 'hermes.com'], ['hermes', 'hermes.com'], ['nestl', 'nestle.com'],
  ['novartis', 'novartis.com'], ['roche', 'roche.com'], ['novo nordisk', 'novonordisk.com'], ['novo', 'novonordisk.com'], ['ferrari', 'ferrari.com'],
  ['shell', 'shell.com'], ['unilever', 'unilever.com'], ['astrazeneca', 'astrazeneca.com'], ['ryanair', 'ryanair.com'],
  ['universal music', 'universalmusic.com'], ['xiaomi', 'mi.com'], ['tencent', 'tencent.com'], ['alibaba', 'alibaba.com'], ['byd', 'byd.com'],
  ['contemporary amperex', 'catl.com'], ['catl', 'catl.com'], ['toyota', 'toyota-global.com'], ['sony', 'sony.com'], ['samsung', 'samsung.com'],
  ['cameco', 'cameco.com'], ['nokia', 'nokia.com'], ['ericsson', 'ericsson.com'], ['vestas', 'vestas.com'], ['inditex', 'inditex.com'],
];

/** ETF and ETC issuers: by name or by Yahoo's fund family. */
const ISSUERS = [
  ['ishares', 'ishares.com'], ['blackrock', 'ishares.com'], ['core msci', 'ishares.com'], ['core s&p', 'ishares.com'], ['core dax', 'ishares.com'],
  ['vanguard', 'vanguard.com'], ['xtrackers', 'dws.com'], ['dws', 'dws.com'], ['amundi', 'amundi.com'], ['lyxor', 'amundi.com'],
  ['spdr', 'ssga.com'], ['state street', 'ssga.com'], ['invesco', 'invesco.com'], ['wisdomtree', 'wisdomtree.com'], ['vaneck', 'vaneck.com'],
  ['hsbc', 'hsbc.com'], ['ubs', 'ubs.com'], ['franklin', 'franklintempleton.com'], ['global x', 'globalxetfs.com'], ['l&g', 'lgim.com'],
  ['legal & general', 'lgim.com'], ['fidelity', 'fidelity.com'], ['jpmorgan', 'jpmorgan.com'], ['jp morgan', 'jpmorgan.com'],
  ['xetra-gold', 'xetra-gold.com'], ['euwax gold', 'boerse-stuttgart.de'], ['21shares', '21shares.com'], ['coinshares', 'coinshares.com'],
  ['scalable', 'scalable.capital'], ['arero', 'arero.de'], ['comstage', 'amundi.com'], ['deka', 'deka.de'], ['bnp paribas', 'bnpparibas.com'],
];

const CRYPTO = [
  ['bitcoin', 'bitcoin.org'], ['btc', 'bitcoin.org'], ['ethereum', 'ethereum.org'], ['eth', 'ethereum.org'], ['solana', 'solana.com'],
  ['sol', 'solana.com'], ['cardano', 'cardano.org'], ['ada', 'cardano.org'], ['ripple', 'ripple.com'], ['xrp', 'ripple.com'],
  ['polkadot', 'polkadot.com'], ['dogecoin', 'dogecoin.com'], ['doge', 'dogecoin.com'], ['litecoin', 'litecoin.org'], ['ltc', 'litecoin.org'],
  ['chainlink', 'chain.link'], ['avalanche', 'avax.network'], ['polygon', 'polygon.technology'], ['tron', 'tron.network'],
];

const SECOND_LEVEL = new Set(['co.uk', 'com.au', 'co.jp', 'com.cn', 'com.hk', 'co.kr', 'com.br', 'co.in', 'com.sg', 'com.tw', 'co.za', 'com.mx']);

/** "https://investor.apple.com/x" → "apple.com" */
function fromWebsite(url) {
  let host = String(url || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/?#:].*$/, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return '';
  const parts = host.split('.');
  const last2 = parts.slice(-2).join('.');
  host = SECOND_LEVEL.has(last2) && parts.length >= 3 ? parts.slice(-3).join('.') : last2;
  return host;
}

/** Short names must stand alone ("intel" is not "intelligence"), long ones only start a word. */
const word = (n, k) => {
  const e = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(k.length <= 6 ? `(^|[^a-z])${e}([^a-z]|$)` : `(^|[^a-z])${e}`).test(n);
};

/**
 * @param {string} name
 * @param {string} [isin]
 * @param {string} [assetClass]
 * @returns {string} domain or ''
 */
function guessDomain(name, isin = '', assetClass = '') {
  const n = String(name || '').toLowerCase();
  const code = String(isin || '').toUpperCase();
  if (BY_ISIN[code]) return BY_ISIN[code];
  if (assetClass === 'CRYPTO' || /^(BTC|ETH|SOL|ADA|XRP|DOT|DOGE|LTC|LINK|AVAX)$/.test(code)) {
    for (const [k, v] of CRYPTO) if (word(n, k) || code.toLowerCase() === k) return v;
  }
  if (assetClass === 'FUND' || /etf|etc|ucits|index|msci|s&p|ftse|stoxx/.test(n)) {
    for (const [k, v] of ISSUERS) if (n.includes(k)) return v;
  }
  for (const [k, v] of BY_NAME) if (word(n, k)) return v;
  for (const [k, v] of ISSUERS) if (n.includes(k)) return v;
  return '';
}

/** Domain of a fund family name from Yahoo ("iShares", "Vanguard", …). */
function issuerDomain(family) {
  const f = String(family || '').toLowerCase();
  for (const [k, v] of ISSUERS) if (f.includes(k)) return v;
  return '';
}

module.exports = { guessDomain, fromWebsite, issuerDomain, BY_ISIN };
