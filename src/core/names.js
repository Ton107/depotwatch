'use strict';
/** Names of companies, sectors and regions: matching different spellings and German wording. */

/** Company names without legal forms, for matching holdings of funds with positions. */
function fold(name) {
  return String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
    .replace(/\b(class|cl|series|ser)\.? [a-c]\b/g, '').replace(/\b(inc|incorporated|corp|corporation|co|company|ltd|limited|plc|ag|se|sa|nv|n\.v|spa|kgaa|holding|holdings|group|the|adr|registered|shares?|ordinary|common|stock|ns|reg)\b/g, '').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
/** Articles that are really about the company come first; pure lists of tickers go to the end. */
function relevant(list, sub) {
  const seen = new Set();
  const word = fold(sub.name).split(' ')[0] || '';
  const score = (x) => (word && fold(x.title).includes(word) ? 2 : 0) + (x.symbols.length <= 4 ? 1 : 0) + (x.content.length > 600 ? 1 : 0);
  const uniq = list.filter((x) => { const k = fold(x.title).slice(0, 70); if (seen.has(k)) return false; seen.add(k); return true; });
  const good = uniq.filter((x) => score(x) >= 2);
  return (good.length >= 6 ? good : uniq).sort((a, b) => b.date.localeCompare(a.date));
}
const SECTOR = { Technology: 'Technologie', 'Information Technology': 'Technologie', 'Financial Services': 'Finanzen', Financials: 'Finanzen', Financial: 'Finanzen', Healthcare: 'Gesundheit', 'Health Care': 'Gesundheit', 'Consumer Cyclical': 'Zyklischer Konsum', 'Consumer Cyclicals': 'Zyklischer Konsum', 'Consumer Discretionary': 'Zyklischer Konsum', 'Consumer Defensive': 'Basiskonsum', 'Consumer Staples': 'Basiskonsum', 'Consumer Non-Cyclicals': 'Basiskonsum', Industrials: 'Industrie', 'Communication Services': 'Kommunikation', Energy: 'Energie', 'Basic Materials': 'Grundstoffe', Materials: 'Grundstoffe', Utilities: 'Versorger', 'Real Estate': 'Immobilien' };
const sectorDe = (s) => SECTOR[s] || s || 'Unbekannt';
const REGION = { 'North America': 'Nordamerika', 'United Kingdom': 'Großbritannien', 'Europe Developed': 'Europa', 'Europe Emerging': 'Osteuropa', 'Africa/Middle East': 'Afrika und Nahost', Japan: 'Japan', Australasia: 'Australien', 'Asia Developed': 'Asien (entwickelt)', 'Asia Emerging': 'Asien (Schwellenländer)', 'Latin America': 'Lateinamerika' };
const regionDe = (s) => REGION[s] || s;
function regionOf(country) {
  const c = String(country || '');
  if (/^(USA|United States|Canada)$/.test(c)) return 'Nordamerika';
  if (/^(UK|United Kingdom)$/.test(c)) return 'Großbritannien';
  if (/^(Germany|France|Netherlands|Switzerland|Italy|Spain|Sweden|Denmark|Norway|Finland|Belgium|Austria|Ireland|Portugal|Luxembourg)$/.test(c)) return 'Europa';
  if (/^(China|India|Taiwan|Indonesia|Thailand|Malaysia|Philippines)$/.test(c)) return 'Asien (Schwellenländer)';
  if (/^(Hong Kong|Singapore|South Korea|Korea)$/.test(c)) return 'Asien (entwickelt)';
  if (c === 'Japan') return 'Japan';
  return c ? 'Übrige' : 'Unbekannt';
}
const COUNTRY = { USA: 'USA', 'United States': 'USA', Germany: 'Deutschland', France: 'Frankreich', Netherlands: 'Niederlande', Switzerland: 'Schweiz', Italy: 'Italien', Spain: 'Spanien', Sweden: 'Schweden', Denmark: 'Dänemark', Norway: 'Norwegen', Finland: 'Finnland', Belgium: 'Belgien', Austria: 'Österreich', Ireland: 'Irland', Portugal: 'Portugal', Luxembourg: 'Luxemburg', UK: 'Großbritannien', 'United Kingdom': 'Großbritannien', China: 'China', 'Hong Kong': 'Hongkong', Taiwan: 'Taiwan', Japan: 'Japan', 'South Korea': 'Südkorea', Korea: 'Südkorea', India: 'Indien', Canada: 'Kanada', Australia: 'Australien', Brazil: 'Brasilien', Mexico: 'Mexiko', Israel: 'Israel', Singapore: 'Singapur', 'South Africa': 'Südafrika', Poland: 'Polen', Greece: 'Griechenland', Turkey: 'Türkei' };
const countryDe = (s) => COUNTRY[s] || s || '';

module.exports = { fold, relevant, sectorDe, regionDe, regionOf, countryDe };
