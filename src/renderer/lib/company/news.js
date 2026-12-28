import { h, link } from '../dom.js';
import { card, spinner } from '../ui.js';
import { isNum, date } from '../format.js';
import { amount, percent, plain, cash } from '../figures.js';
import { tone } from '../finviz.js';

const when = (iso) => date(iso, { day: 'numeric', month: 'short' });
const why = (x) => (x?.error ? h('p', { class: 'mute small' }, /Tarif/.test(x.error) ? 'In deinem Tarif nicht enthalten.' : `Gerade nicht verfügbar: ${x.error}`) : null);

export function newsPart(v) {
  v.needExtras();
  const x = v.extras, d = v.data;
  if (!x) return h('div', { class: 'card co-wait' }, spinner(), h('span', null, 'Nachrichten, Insider und Pflichtmeldungen werden geladen …'));
  if (x.error) return card('Nachrichten', null, h('p', { class: 'mute' }, x.error));
  return h('div', { class: 'co-two' },
    h('div', { class: 'stack' }, newsCard(x), filingsCard(x)),
    h('div', { class: 'stack' }, x.sentiment ? card('Ton der Nachrichten', null, x.sentiment.data?.length ? [tone({ days: x.sentiment.data, label: 'Ton der Nachrichten' }), h('p', { class: 'mute small' }, 'Je Woche der mittlere Ton aller Artikel, von EODHD automatisch bewertet. Er folgt oft dem Kurs und sagt ihn nicht voraus.')] : why(x.sentiment) || h('p', { class: 'mute small' }, 'Keine Angaben.')) : null,
      insidersCard(v, x), congressCard(x), dividendsCard(d, x), holdersCard(d)));
}

function newsCard(x) {
  const list = x.news?.data || [];
  return card('Nachrichten', null, why(x.news), list.length ? h('ul', { class: 'heads' }, list.slice(0, 18).map((n) => h('li', null, link(n.url, n.title),
    h('div', { class: 'tags' }, h('span', { class: 'src' }, [when(n.date), n.source].filter(Boolean).join(' · ')), isNum(n.polarity) && Math.abs(n.polarity) >= 0.35 ? h('span', { class: 'tag ' + (n.polarity > 0 ? 'good' : 'bad') }, n.polarity > 0 ? 'freundlich' : 'kritisch') : null)))) : x.news?.error ? null : h('p', { class: 'mute small' }, 'In den letzten 60 Tagen gab es keine Artikel zu diesem Unternehmen.'));
}

const ITEMS = { '1.01': 'Wichtiger Vertrag', '1.02': 'Vertrag beendet', '1.03': 'Insolvenz', '2.01': 'Kauf oder Verkauf von Unternehmensteilen', '2.02': 'Geschäftszahlen', '2.03': 'Neue Schulden', '2.05': 'Umbau oder Stellenabbau', '2.06': 'Abschreibung', '3.01': 'Verstoß gegen Börsenregeln', '3.02': 'Neue Aktien ausgegeben', '4.01': 'Wechsel des Prüfers', '4.02': 'Alte Zahlen nicht mehr verlässlich', '5.02': 'Wechsel in der Führung', '5.03': 'Neue Satzung', '5.07': 'Abstimmung der Aktionäre', '7.01': 'Information für Anleger', '8.01': 'Sonstiges Ereignis' };
const BAD = ['1.03', '2.06', '3.01', '4.01', '4.02'];
function filingsCard(x) {
  if (!x.filings) return null;
  const list = x.filings.data || [];
  return card('Pflichtmeldungen an die US-Börsenaufsicht', null, why(x.filings), list.length ? h('ul', { class: 'heads' }, list.slice(0, 8).map((f) => h('li', null,
    h('div', { class: 'tags' }, h('b', { class: 'src' }, date(f.day)), f.items.filter((i) => i !== '9.01').map((i) => h('span', { class: 'tag ' + (BAD.includes(i) ? 'bad' : '') }, ITEMS[i] || `Punkt ${i}`))),
    f.sections[0]?.text ? h('details', { class: 'more small' }, h('summary', null, 'Auszug lesen (englisch)'), f.sections.map((s) => h('p', { class: 'small' }, s.text))) : null))) : x.filings.error ? null : h('p', { class: 'mute small' }, 'Keine Meldungen in letzter Zeit.'));
}

function insidersCard(v, x) {
  if (!x.insiders) return null;
  const list = x.insiders.data || [], buys = list.filter((i) => i.buy), sells = list.filter((i) => !i.buy), sum = (l) => l.reduce((a, i) => a + (i.value || 0), 0);
  return card('Käufe und Verkäufe der Führung', null, why(x.insiders), list.length ? [
    h('p', { class: 'small' }, `${buys.length} ${buys.length === 1 ? 'Kauf' : 'Käufe'} (${amount(sum(buys), 'USD')}), ${sells.length} ${sells.length === 1 ? 'Verkauf' : 'Verkäufe'} (${amount(sum(sells), 'USD')}). Käufe mit eigenem Geld sagen mehr als Verkäufe, die oft für Steuern oder nach festem Plan laufen.`),
    h('div', { class: 'rows' }, list.slice(0, 8).map((i) => h('div', { class: 'row3' }, h('span', { class: 'tag ' + (i.buy ? 'good' : '') }, i.buy ? 'Kauf' : 'Verkauf'), h('span', null, h('b', null, i.name), h('span', { class: 'sub mute small' }, [i.role, when(i.day), i.plan ? 'nach festem Plan' : ''].filter(Boolean).join(' · '))), h('span', { class: 'num r' }, amount(i.value, 'USD')))))] : x.insiders.error ? null : h('p', { class: 'mute small' }, 'Keine Geschäfte am freien Markt gemeldet.'));
}

function congressCard(x) {
  if (!x.congress?.data?.length) return null;
  return card('US-Kongress', null, h('div', { class: 'rows' }, x.congress.data.slice(0, 6).map((c) => h('div', { class: 'row3' }, h('span', { class: 'tag ' + (/kauf$/i.test(c.type) && !/ver/i.test(c.type) ? 'good' : '') }, c.type), h('span', null, h('b', null, c.name), h('span', { class: 'sub mute small' }, [c.party, c.chamber, when(c.day)].filter(Boolean).join(' · '))), h('span', { class: 'num r small' }, c.low > 0 ? `${amount(c.low)} bis ${amount(c.high, 'USD')}` : '')))),
    h('p', { class: 'mute small' }, 'Abgeordnete melden solche Geschäfte bis zu 45 Tage später.'));
}

function dividendsCard(d, x) {
  const p = x.dividends?.data?.past || [], n = x.dividends?.data?.next?.[0], s = d.stats || {};
  if (!p.length && !n && !(s.dividendYield > 0)) return null;
  const by = {}; for (const e of p) by[e.day.slice(0, 4)] = (by[e.day.slice(0, 4)] || 0) + e.value;
  const years = Object.entries(by).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 6), cur = p[0]?.currency || d.quote.currency;
  return card('Dividende', isNum(s.dividendYield) && s.dividendYield > 0 ? h('b', { class: 'num' }, percent(s.dividendYield)) : null,
    n ? h('p', { class: 'small' }, `Nächster Tag ohne Dividendenanspruch: ${date(n.day)}${n.value ? ` (${cash(n.value, n.currency || cur)})` : ''}.`) : null,
    years.length ? h('dl', { class: 'stat-list' }, years.map(([y, sum], i) => [h('dt', null, y + (i === 0 && y === String(new Date().getFullYear()) ? ' bisher' : '')), h('dd', null, cash(sum, cur, sum < 1 ? 3 : 2))])) : null);
}

function holdersCard(d) {
  if (!d.holders?.length) return null;
  const s = d.stats || {};
  return card('Größte Eigentümer', null, h('dl', { class: 'stat-list' }, d.holders.slice(0, 6).map((o) => [h('dt', null, o.name), h('dd', null, percent(o.pct), isNum(o.change) && Math.abs(o.change) >= 0.1 ? h('span', { class: 'small ' + (o.change > 0 ? 'up' : 'down') }, ` (${percent(o.change, 1, true)})`) : null)])),
    isNum(s.institutionsPct) || isNum(s.insidersPct) ? h('p', { class: 'mute small' }, [isNum(s.institutionsPct) ? `Fonds und Institutionen halten ${plain(s.institutionsPct, 0)} %` : '', isNum(s.insidersPct) ? `Führung und Gründer ${plain(s.insidersPct, 1)} %` : ''].filter(Boolean).join(', ') + '.') : null);
}
