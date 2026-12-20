/**
 * Templates for investment theses, journal entries and watchlist ideas.
 * A template fills empty fields with guiding questions and offers matching kill criteria
 * and key figures to pick from. Placeholders like „X %“ are meant to be adjusted.
 */
import { pct, price, money, date, big } from './format.js';

export const THESIS_TEMPLATES = [
  {
    id: 'compounder', name: 'Qualitäts-Compounder', hint: 'Außergewöhnliches Geschäft, das über Jahre zu hohen Renditen wächst, z. B. Alphabet oder Microsoft.',
    horizon: '5+ Jahre', reviewMonths: 6, conviction: 4,
    scaffold: 'Warum ist das Geschäft außergewöhnlich?\n– \n\nWorin besteht der Burggraben (Netzwerkeffekt, Marke, Wechselkosten, Kostenvorteil)?\n– \n\nWie viel Kapital kann das Unternehmen zu hohen Renditen reinvestieren?\n– \n\nWas preist der Markt ein, und was sehe ich anders?\n– ',
    kill: ['Kapitalrendite (ROIC) fällt zwei Jahre in Folge unter 15 %', 'Umsatz wächst zwei Jahre langsamer als der Gesamtmarkt', 'Marktanteil im Kerngeschäft sinkt um mehr als 5 Prozentpunkte', 'Teure Übernahme außerhalb des Kerngeschäfts (über 10 % des Börsenwerts)', 'Neues Management bricht mit der bisherigen Kapitalverwendung'],
    kpis: ['Kapitalrendite (ROIC)', 'Umsatzwachstum', 'Freier Cashflow je Aktie', 'Operative Marge', 'Marktanteil'],
  },
  {
    id: 'wachstum', name: 'Wachstum / Disruptor', hint: 'Verändert einen großen Markt, die Gewinne liegen zum Teil noch in der Zukunft, z. B. Nvidia.',
    horizon: '2–5 Jahre', reviewMonths: 3, conviction: 3,
    scaffold: 'Welchen Markt verändert das Unternehmen, und wie groß kann er werden?\n– \n\nWarum gewinnt gerade dieses Unternehmen (Technik, Kosten, Ökosystem)?\n– \n\nWann und wie wird aus Wachstum freier Cashflow?\n– \n\nWelches Wachstum steckt schon im Kurs?\n– ',
    kill: ['Umsatzwachstum fällt zwei Quartale in Folge unter 20 %', 'Bruttomarge fällt zwei Quartale in Folge unter 60 %', 'Der wichtigste Kunde entwickelt eine eigene Lösung', 'Verwässerung durch neue Aktien über 3 % pro Jahr', 'Ein Wettbewerber bietet gleichwertige Produkte deutlich günstiger an'],
    kpis: ['Umsatzwachstum', 'Bruttomarge', 'Auftragsbestand', 'Kundenzahl', 'Freier Cashflow'],
  },
  {
    id: 'zykliker', name: 'Zykliker', hint: 'Gewinne schwanken mit der Konjunktur, z. B. Chemie, Autos, Rohstoffe, Chip-Ausrüster.',
    horizon: '1–2 Jahre', reviewMonths: 3, conviction: 3,
    scaffold: 'In welcher Phase des Zyklus steht die Branche gerade?\n– \n\nWas spricht für die Erholung (Lagerabbau, Kapazitäten, Preise)?\n– \n\nWie robust ist die Bilanz, falls der Abschwung länger dauert?\n– \n\nWann steige ich wieder aus (Zyklus-Hoch)?\n– ',
    kill: ['Auftragseingang fällt drei Quartale in Folge', 'Lagerbestände wachsen schneller als der Umsatz', 'Nettoverschuldung steigt über das 2,5-Fache des EBITDA', 'Die Branche baut trotz schwacher Nachfrage Kapazitäten aus'],
    kpis: ['Auftragseingang', 'Lagerbestände', 'Auslastung', 'Nettoverschuldung', 'Preise der Hauptprodukte'],
  },
  {
    id: 'turnaround', name: 'Turnaround', hint: 'Unternehmen in der Krise mit einem glaubwürdigen Sanierungsplan.',
    horizon: '1–2 Jahre', reviewMonths: 3, conviction: 2,
    scaffold: 'Was ist schiefgelaufen, und ist die Ursache behebbar?\n– \n\nWelche konkreten Maßnahmen und Meilensteine gibt es?\n– \n\nReichen Liquidität und Bilanz bis zum Erfolg?\n– \n\nWie viel setze ich höchstens ein, falls es scheitert?\n– ',
    kill: ['Ein Meilenstein des Sanierungsplans wird um mehr als ein Quartal verfehlt', 'Weitere Kapitalerhöhung oder Gewinnwarnung', 'Die Liquidität reicht weniger als 12 Monate', 'Wer den Plan verantwortet, verlässt das Unternehmen'],
    kpis: ['Liquidität', 'Freier Cashflow', 'Kostensenkung gegenüber Plan', 'Nettoverschuldung'],
  },
  {
    id: 'dividende', name: 'Dividende / Einkommen', hint: 'Verlässliche, wachsende Ausschüttungen, z. B. Allianz, Munich Re oder Versorger.',
    horizon: '5+ Jahre', reviewMonths: 6, conviction: 4,
    scaffold: 'Wie sicher ist die Dividende (Ausschüttungsquote, freier Cashflow)?\n– \n\nWie wächst die Dividende langfristig?\n– \n\nWas bedroht die Ausschüttung (Großschäden, Regulierung, Zinsen)?\n– \n\nWelche Rendite erwarte ich insgesamt (Dividende plus Wachstum)?\n– ',
    kill: ['Die Dividende wird gekürzt oder ausgesetzt', 'Ausschüttungsquote über 90 % des freien Cashflows', 'Solvenzquote fällt unter 180 % (Versicherer)', 'Schulden wachsen schneller als der operative Gewinn'],
    kpis: ['Dividende je Aktie', 'Ausschüttungsquote', 'Freier Cashflow', 'Solvenzquote', 'Schaden-Kosten-Quote'],
  },
  {
    id: 'etf', name: 'ETF / Basisinvestment', hint: 'Das breite Fundament des Depots, z. B. MSCI World oder FTSE All-World.',
    horizon: '5+ Jahre', reviewMonths: 12, conviction: 5,
    scaffold: 'Welche Rolle hat der ETF im Depot (Fundament, Beimischung)?\n– \n\nWelchen Anteil soll er dauerhaft haben, und wie spare ich hinein?\n– \n\nWann und wie rebalanciere ich?\n– ',
    kill: ['Die laufenden Kosten steigen über 0,3 % im Jahr', 'Die zehn größten Werte machen mehr als 30 % des Index aus', 'Ich brauche das Geld in weniger als 5 Jahren', 'Der Anbieter ändert Index oder Nachbildung'],
    kpis: ['Laufende Kosten (TER)', 'Tracking-Differenz', 'Anteil im Depot', 'Größte Länder und Branchen'],
  },
  {
    id: 'spekulation', name: 'Spekulation', hint: 'Bewusste Wette mit begrenztem Einsatz, z. B. kleine Werte oder Hebelprodukte.',
    horizon: '< 1 Jahr', reviewMonths: 1, conviction: 2,
    scaffold: 'Worauf wette ich genau, und bis wann muss es eintreten?\n– \n\nWie viel setze ich höchstens ein (ein Totalverlust muss verkraftbar sein)?\n– \n\nWann nehme ich Gewinne mit, wann ziehe ich die Reißleine?\n– ',
    kill: ['Verlust von 50 % des Einsatzes', 'Das erwartete Ereignis tritt bis zum Stichtag nicht ein', 'Die Position wächst über 5 % des Depots', 'Ich kaufe nach, nur um einen Verlust auszugleichen'],
    kpis: ['Einsatz', 'Stichtag', 'Kursziel', 'Stopp-Marke'],
  },
  {
    id: 'krypto', name: 'Krypto', hint: 'Beimischung mit sehr hoher Schwankung, z. B. Bitcoin.',
    horizon: '5+ Jahre', reviewMonths: 6, conviction: 3,
    scaffold: 'Welche Rolle spielt Krypto im Depot (Beimischung, Wette auf Verbreitung)?\n– \n\nWelchen Anteil höchstens, und was tue ich bei −70 %?\n– \n\nWie wird verwahrt, und welche Risiken hat die Verwahrung?\n– ',
    kill: ['Der Anteil steigt über 10 % des Depots', 'Verbot oder harte Regulierung in den USA oder der EU', 'Sicherheitsvorfall beim Verwahrer', 'Ich habe keine Antwort mehr darauf, warum ich es halte'],
    kpis: ['Anteil im Depot', 'Haltedauer (steuerfrei nach 1 Jahr)', 'Regulierung'],
  },
];

export const thesisTemplate = (id) => THESIS_TEMPLATES.find((t) => t.id === id) || null;

/** Suggested template for a position. */
export function suggestTemplate(item) {
  if (item?.assetClass === 'FUND') return 'etf';
  if (item?.assetClass === 'CRYPTO') return 'krypto';
  if (item?.assetClass === 'DERIVATIVE') return 'spekulation';
  const cls = item?.risk?.cls;
  if (cls >= 4) return 'wachstum';
  return 'compounder';
}

const money0 = (v, cur) => (Number.isFinite(v) ? money(v, cur) : '–');

/**
 * Journal templates. `text(ctx)` gets {name, position, thesis, plan, earnings, reaction}.
 */
export const JOURNAL_TEMPLATES = [
  { id: 'kauf', name: 'Kauf', kind: 'decision', text: (c) => `Kauf: ${c.name}\nWarum jetzt, zu diesem Kurs${c.position?.priced ? ` (${price(c.position.priceLocal, c.position.quoteCurrency)})` : ''}?\n– \n\nWas erwarte ich in 12 bis 24 Monaten?\n– \n\nWoran merke ich, dass ich falsch liege?\n– \n\nWas tue ich bei −20 %?\n– ` },
  { id: 'nachkauf', name: 'Nachkauf / Tranche', kind: 'decision', text: (c) => `Nachkauf ${c.name}${c.plan?.next ? ` (Tranche ${c.plan.next.n} von ${c.plan.total})` : ''}\nHat sich die These seit dem letzten Kauf verändert?\n– \n\nWarum zu diesem Kurs?\n– \n\nGewicht vorher: ${c.position ? pct(c.position.weight, { sign: false, decimals: 1 }) : '–'} · danach: … %` },
  { id: 'verkauf', name: 'Verkauf', kind: 'decision', text: (c) => `Verkauf ${c.name}\nGrund (passendes stehen lassen): These aufgegangen · Kill-Kriterium eingetreten · bessere Anlage · Rebalancing · Geldbedarf · Bauchgefühl\n– \n\nWas würde mich zum Rückkauf bewegen?\n– \n\nWas lerne ich aus dieser Position?\n– ` },
  {
    id: 'earnings', name: 'Quartalszahlen-Review', kind: 'review', text: (c) => {
      const e = c.earnings || {};
      const cur = e.currency || c.position?.quoteCurrency;
      const eps = Number.isFinite(e.epsActual) ? `Gewinn je Aktie ${money0(e.epsActual, cur)}${Number.isFinite(e.epsEstLast) ? ` (Erwartung ${money0(e.epsEstLast, cur)}${Number.isFinite(e.epsSurprisePct) ? `, ${pct(e.epsSurprisePct, { decimals: 1 })}` : ''})` : ''}` : 'Gewinn je Aktie: …';
      const rev = Number.isFinite(e.revActual) ? `Umsatz ${big(e.revActual, cur)}${Number.isFinite(e.revSurprisePct) ? ` (${pct(e.revSurprisePct, { decimals: 1 })} zur Erwartung)` : ''}` : 'Umsatz: …';
      const kpis = c.thesis?.kpis?.length ? c.thesis.kpis.map((k) => `${k}: …`).join('\n') : '…';
      return `Quartalszahlen ${c.name}${e.last ? ` vom ${date(e.last)}` : ''}\n${eps} · ${rev}\nKursreaktion: ${c.reaction ? pct(c.reaction.pct, { decimals: 1 }) : '…'}\n\nWas war wirklich wichtig?\n– \n\nKennzahlen meiner These:\n${kpis}\n\nIst ein Kill-Kriterium berührt?\n– \n\nFazit: These bestätigt / geschwächt / gebrochen`;
    },
  },
  { id: 'halten', name: 'Halten trotz Rücksetzer', kind: 'review', text: (c) => `${c.name}: ${c.drawdown !== undefined ? pct(c.drawdown * 100, { decimals: 1 }) + ' seit dem 52-Wochen-Hoch' : 'deutlicher Rücksetzer'}\nUrsache: Gesamtmarkt, Branche oder das Unternehmen selbst?\n– \n\nIst ein Kill-Kriterium berührt?\n– \n\nWürde ich heute zu diesem Kurs neu kaufen?\n– \n\nEntscheidung: halten / nachkaufen / reduzieren` },
  { id: 'notiz', name: 'Freie Notiz', kind: 'note', text: () => '' },
];

export const journalTemplate = (id) => JOURNAL_TEMPLATES.find((t) => t.id === id) || null;

export const WATCH_TEMPLATE = 'Warum interessant?\n– \n\nWas fehlt noch (Preis, Beweis, Zeitpunkt)?\n– \n\nBei welchem Kurs oder Ereignis kaufe ich?\n– ';

export const REVIEW_OUTCOMES = [['bestätigt', 'These bestätigt'], ['geschwächt', 'These geschwächt'], ['gebrochen', 'These gebrochen']];
export const KILL_STATES = [['ok', 'unberührt'], ['wackelt', 'wackelt'], ['verletzt', 'eingetreten']];

