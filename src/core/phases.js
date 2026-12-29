'use strict';
/**
 * Market phases for the charts: the few big sell-offs and rebounds, each with the reason
 * behind it. The list below holds the known ones; whether one is drawn is decided by the
 * prices of the depot and the index, so a phase that hardly touched them stays out.
 * Later sell-offs are found in the index itself, their reason comes from the headlines.
 *
 * from = last close before the move, to = its low (or high). Dates are US closing days,
 * sources in docs/marktphasen.md. shock = a move of one or two days, short = name in the chart.
 */
const DAY = 864e5;
const addDays = (k, n) => new Date(Date.parse(k + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / DAY;

const PHASES = [
  { from: '2007-10-09', to: '2009-03-09', dir: -1, title: 'Finanzkrise', short: 'Finanzkrise', reason: 'Der US-Immobilienmarkt brach ein, Banken gerieten ins Wanken. Der Zusammenbruch von Lehman Brothers im September 2008 löste eine weltweite Krise aus.' },
  { from: '2015-08-17', to: '2015-08-25', dir: -1, title: 'China-Sorgen', short: 'China', reason: 'China wertete den Yuan ab, die Börse in Shanghai brach ein. Anleger fürchteten einen Abschwung der Weltwirtschaft.' },
  { from: '2018-09-20', to: '2018-12-24', dir: -1, title: 'Zinsen und Handelsstreit', short: 'Handelsstreit', reason: 'Die US-Notenbank hob die Zinsen weiter an, dazu kam der Handelsstreit zwischen den USA und China.' },
  { from: '2020-02-19', to: '2020-03-23', dir: -1, title: 'Corona-Crash', short: 'Corona', reason: 'Die Pandemie breitete sich weltweit aus, ganze Volkswirtschaften gingen in den Lockdown.' },
  { from: '2020-03-23', to: '2020-06-08', dir: 1, title: 'Erholung nach Corona', short: 'Erholung', reason: 'Notenbanken und Regierungen stützten die Wirtschaft mit Billionen, die ersten Länder öffneten wieder.' },
  { from: '2022-01-03', to: '2022-10-12', dir: -1, title: 'Ukraine-Krieg und Zinswende', short: 'Ukraine, Zinsen', reason: 'Die Inflation stieg auf den höchsten Stand seit Jahrzehnten, die Notenbanken hoben die Zinsen im Rekordtempo an. Der Überfall Russlands auf die Ukraine im Februar trieb die Energiepreise zusätzlich.' },
  { from: '2023-03-08', to: '2023-03-15', dir: -1, title: 'Bankenbeben', short: 'Banken', reason: 'Die Silicon Valley Bank brach zusammen, kurz darauf geriet die Credit Suisse in Not.' },
  { from: '2023-07-31', to: '2023-10-27', dir: -1, title: 'Hohe Zinsen', short: 'Hohe Zinsen', reason: 'Die Rendite zehnjähriger US-Anleihen stieg bis auf 5 %. Anleger stellten sich auf länger hohe Zinsen ein.' },
  { from: '2024-07-16', to: '2024-08-05', dir: -1, title: 'Yen-Schock', short: 'Yen-Schock', reason: 'Japan erhöhte die Zinsen, billig in Yen finanzierte Wetten wurden hektisch aufgelöst. Dazu kam ein schwacher US-Arbeitsmarktbericht.' },
  { from: '2024-12-17', to: '2024-12-18', dir: -1, shock: true, title: 'Fed bremst Zinshoffnung', short: 'Fed', reason: 'Die US-Notenbank senkte zwar den Leitzins, stellte für 2025 aber deutlich weniger Senkungen in Aussicht.' },
  { from: '2025-01-24', to: '2025-01-27', dir: -1, shock: true, title: 'DeepSeek-Schock', short: 'DeepSeek', reason: 'Das chinesische KI-Modell DeepSeek kam mit viel weniger Rechenleistung aus. Nvidia verlor an einem Tag 17 %, weil Anleger um die Nachfrage nach KI-Chips fürchteten.' },
  { from: '2025-02-19', to: '2025-04-08', dir: -1, title: 'Zoll-Schock', short: 'Zölle', reason: 'US-Präsident Trump kündigte weltweit hohe Zölle an, am 2. April folgte das große Zollpaket. Anleger fürchteten Handelskrieg und Rezession.' },
  { from: '2025-04-08', to: '2025-05-12', dir: 1, title: 'Zollpause', short: 'Zollpause', reason: 'Am 9. April setzte Trump die meisten Zölle für 90 Tage aus, im Mai einigten sich die USA und China auf eine Pause im Zollstreit.' },
  { from: '2025-10-09', to: '2025-10-10', dir: -1, shock: true, title: 'Neue China-Zölle', short: 'China-Zölle', reason: 'Trump drohte China im Streit um seltene Erden mit deutlich höheren Zöllen.' },
  { from: '2025-10-29', to: '2025-11-20', dir: -1, title: 'Zweifel an KI-Bewertungen', short: 'KI-Zweifel', reason: 'Anleger zweifelten, ob die hohen Kurse der KI-Werte gerechtfertigt sind, zugleich schwand die Hoffnung auf eine US-Zinssenkung.' },
  { from: '2026-01-16', to: '2026-01-20', dir: -1, shock: true, title: 'Grönland-Zölle', short: 'Grönland', reason: 'Trump drohte acht europäischen Ländern im Streit um Grönland mit neuen Zöllen.' },
  { from: '2026-01-28', to: '2026-02-05', dir: -1, title: 'KI-Schock für Software', short: 'KI-Schock', only: /\bsap\b|salesforce|servicenow|adobe|intuit|workday|oracle|microsoft|atlassian|datadog|thomson reuters|relx|wolters|snowflake|palantir|shopify|software/i, reason: 'Neue KI-Werkzeuge weckten die Sorge, dass sie klassische Software ersetzen. Software-Aktien fielen weltweit.' },
  { from: '2026-02-27', to: '2026-03-30', dir: -1, title: 'Iran-Krieg', short: 'Iran-Krieg', reason: 'Am 28. Februar griffen die USA und Israel den Iran an. Die Straße von Hormus war praktisch dicht, Rohöl der Sorte Brent kostete zeitweise fast 120 Dollar.' },
  { from: '2026-03-30', to: '2026-04-16', dir: 1, title: 'Waffenruhe im Iran-Krieg', short: 'Waffenruhe', reason: 'Am 8. April wurde eine Waffenruhe vereinbart, der Ölpreis gab nach. Mitte April erreichten die US-Börsen neue Rekorde.' },
  { from: '2026-06-22', to: '2026-07-29', dir: -1, title: 'KI-Abverkauf im Sommer', short: 'KI-Abverkauf', reason: 'Zweifel, ob sich die hohen Ausgaben für KI-Rechenzentren rechnen, trafen vor allem Chipwerte. Der KI-Fonds Situational Awareness musste sein Aktienportfolio nach hohen Verlusten verkaufen.' },
  { from: '2026-07-29', to: '2026-08-07', dir: 1, title: 'Erholung der KI-Werte', short: 'KI-Erholung', reason: 'Nach dem Notverkauf eines großen KI-Fonds ließ der Verkaufsdruck nach, die US-Börsen stiegen Anfang August auf Rekorde.' },
  { from: '2026-10-06', to: '2026-11-20', dir: -1, title: 'KI-Abverkauf und Nvidia-Krise', short: 'Nvidia-Krise', reason: 'Zweifel an den KI-Ausgaben, US-Renditen über 5 % und die US-Kongresswahl drückten die Kurse. Am 12. November trat Nvidia-Chef Jensen Huang zurück.' },
  { from: '2026-11-20', to: '2026-12-01', dir: 1, title: 'Huang zurück bei Nvidia', short: 'Huang zurück', reason: 'Nvidia holte Jensen Huang am 23. November als Chef zurück, die Aktie sprang um 31 % und zog die KI-Werte mit.' },
  { from: '2026-12-01', to: '2026-12-15', dir: -1, title: 'Zinssorgen in den USA', short: 'Zinssorgen', reason: 'Die US-Notenbank hob den Leitzins am 9. Dezember auf 4,00 bis 4,25 % an, dazu kamen hohe Inflationszahlen und neue Zweifel an der KI-Finanzierung.' },
  { from: '2026-12-15', to: '2026-12-18', dir: 1, title: 'KI-Rally vor Weihnachten', short: 'KI-Rally', reason: 'Gute Nachrichten zu KI-Projekten lösten an der Wall Street den stärksten Dreitagesanstieg seit April 2025 aus.' },
];

/** Position of the last entry on or before a day in a [[day, value]] series, -1 before its start. */
function indexAt(series, day) {
  if (!series?.length || series[0][0] > day) return -1;
  let a = 0, b = series.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (series[m][0] <= day) a = m; else b = m - 1; }
  return a;
}

/** Moves the ends of a phase to the actual high and low of a series, a few days either way. */
function snap(series, p) {
  const r = p.shock ? [1, 0, 0, 2] : [5, 5, 5, 5];
  const pick = (day, before, after, want) => {
    let best = null;
    for (let i = Math.max(0, indexAt(series, addDays(day, -before))); i < series.length && series[i][0] <= addDays(day, after); i++) {
      const v = series[i][1];
      if (!best || (want > 0 ? v > best[1] : v < best[1])) best = series[i];
    }
    return best;
  };
  const a = pick(p.from, r[0], r[1], -p.dir), b = pick(p.to, r[2], r[3], p.dir);
  return a && b && a[0] < b[0] ? { from: a[0], to: b[0], ret: b[1] / a[1] - 1 } : null;
}

/**
 * Sell-offs of a series: falls of at least `min` from a high within `maxDays`, back to back
 * ones separated by a rebound of half that size.
 */
function sellOffs(series, { min = 0.07, maxDays = 120 } = {}) {
  const out = [];
  let hi = 0, lo = 0;
  const flush = () => {
    const ret = series[lo][1] / series[hi][1] - 1;
    if (lo > hi && ret <= -min && daysBetween(series[hi][0], series[lo][0]) <= maxDays) out.push({ from: series[hi][0], to: series[lo][0], dir: -1, ret });
  };
  for (let i = 1; i < series.length; i++) {
    const v = series[i][1];
    if (v > series[hi][1]) { flush(); hi = lo = i; }
    else if (v < series[lo][1]) lo = i;
    else if (lo > hi && v >= series[lo][1] * (1 + min / 2)) { flush(); hi = lo = i; }
  }
  if (series.length) flush();
  return out;
}

/**
 * Whether a phase really hit what the chart shows. Depot: the index or the depot moved a lot and both
 * went the same way, otherwise the market's reason explains nothing here. One security: its price moved
 * a lot and the market went along (not needed for a phase of one industry).
 * @param {{dir:number, shock?:boolean, only?:RegExp}} p
 * @param {{depot:boolean, own:number, bench?:number}} m   moves over the phase, 0.05 = 5 %
 */
function hits(p, { depot, own, bench }) {
  const o = own * p.dir, b = bench === undefined ? undefined : bench * p.dir;
  if (!depot) return o >= (p.shock ? 0.05 : 0.12) && (Boolean(p.only) || (b ?? 0) >= 0.015);
  const [index, big, along, least] = p.shock ? [0.018, 0.03, 0.005, 0.01] : [0.045, 0.07, 0.015, 0.02];
  return ((b ?? 0) >= index || o >= big) && (b === undefined || b >= along) && o >= least;
}

const overlap = (a, b) => Math.max(0, daysBetween(a.from > b.from ? a.from : b.from, a.to < b.to ? a.to : b.to));

/** How many phases fit a chart range without crowding it. */
const MAX_PHASES = { '1M': 2, '3M': 3, YTD: 4, '1Y': 4, '3Y': 5, MAX: 6 };

/**
 * The strongest phases, without overlaps, in order of time.
 * score: size of the move; a rebound counts less than a sell-off of the same size.
 */
function pickPhases(list, max) {
  const out = [];
  for (const p of list.slice().sort((a, b) => b.score - a.score)) {
    if (out.length >= max) break;
    if (out.some((q) => overlap(p, q) > 0)) continue;
    out.push(p);
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

/** Topics that move whole markets, recognised in German and English headlines. */
const TOPICS = [
  { id: 'nahost', title: 'Konflikt in Nahost', re: /\biran|israel|nahost|middle east|hormus|hormuz|teheran|tehran|gaza/i },
  { id: 'ukraine', title: 'Krieg in der Ukraine', re: /ukrain|russland|russia|putin|kreml/i },
  { id: 'taiwan', title: 'Konflikt um Taiwan', re: /taiwan/i },
  { id: 'zoll', title: 'Zölle und Handelsstreit', re: /\bz[oö]ll|zollstreit|strafz[oö]ll|tariff|handelskrieg|handelsstreit|trade war/i },
  { id: 'ki', title: 'KI- und Chipwerte', re: /\bki\b|\bki-|\bai\b|künstliche intelligenz|nvidia|chipwert|chipaktie|chip stocks|semiconductor|halbleiter|openai|anthropic|rechenzentr|data ?cent/i },
  { id: 'zins', title: 'Inflation und Zinsen', re: /\bzins|inflation|\bfed\b|notenbank|\bezb\b|\becb\b|rate hike|interest rate|renditen|bond yields|treasur/i },
  { id: 'bank', title: 'Sorgen um Banken', re: /bankenkrise|bankenbeben|bank ?run|bank failure|banking crisis|bankpleite|kreditausf[aä]ll/i },
  { id: 'rezession', title: 'Rezessionsangst', re: /rezession|recession|konjunktursorgen|konjunkturangst|abschwung/i },
  { id: 'pandemie', title: 'Pandemie', re: /corona|covid|pandemi|virus|lockdown/i },
  { id: 'yen', title: 'Yen und Bank of Japan', re: /carry ?trade|bank of japan|\bboj\b|nikkei-crash/i },
  { id: 'shutdown', title: 'US-Haushaltsstreit', re: /shutdown|schuldenobergrenze|debt ceiling|haushaltsstreit/i },
  { id: 'china', title: 'Sorgen um China', re: /evergrande|china-krise|chinas wirtschaft|yuan/i },
];

/**
 * The topic most headlines of a period are about.
 * @returns {{title:string, hits:number, total:number}|null}  null when no topic stands out
 */
function topicOf(titles) {
  const list = [...new Set(titles.filter(Boolean))];
  if (list.length < 6) return null;
  const hits = TOPICS.map((t) => ({ title: t.title, hits: list.filter((x) => t.re.test(x)).length })).sort((a, b) => b.hits - a.hits);
  const [first, second] = hits;
  if (first.hits < 4 || first.hits / list.length < 0.25 || first.hits < second.hits * 1.3) return null;
  return { ...first, total: list.length };
}

module.exports = { PHASES, TOPICS, MAX_PHASES, snap, hits, sellOffs, pickPhases, topicOf, overlap, indexAt, addDays, daysBetween };
