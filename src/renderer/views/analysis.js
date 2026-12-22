import { h, clear } from '../lib/dom.js';
import { money, pct, cls, date, price, CLASS_NAMES } from '../lib/format.js';
import { card, logo, kpi, riskBadge, spinner, toast, seg } from '../lib/ui.js';
import { donut, foldItems, columns } from '../lib/viz.js';

// slow reports (they need price histories) are cached for a few minutes
const cache = new Map();
function lazy(box, key, loader, draw, ttl = 10 * 60e3) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) { draw(hit.data); return; }
  box.append(h('p', { class: 'mute' }, spinner(), ' wird berechnet …'));
  loader().then((d) => { cache.set(key, { at: Date.now(), data: d }); clear(box); draw(d); })
    .catch((e) => { clear(box).append(h('p', { class: 'mute' }, 'Konnte nicht berechnet werden: ' + String(e?.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, ''))); });
}

function allocCard(title, rows, limit, actions = null) {
  return card(title, actions, h('div', { class: 'alloc' }, rows.map((r) => h('div', { class: 'row' },
    h('span', { title: r.label }, r.label),
    h('div', { class: 'bar' + ((r.warn ?? (limit && r.pct > limit)) ? ' warn' : '') }, h('i', { style: { width: Math.min(100, r.pct).toFixed(1) + '%' } })),
    h('span', { class: 'num', style: { textAlign: 'right' } }, pct(r.pct, { sign: false, decimals: 1 }))))));
}

/** Share of a whole as a donut with legend; values in the base currency. */
function donutCard(title, rows, B) {
  const items = foldItems(rows.map((r) => ({ label: r.label, value: r.value })));
  const total = items.reduce((a, x) => a + x.value, 0);
  return card(title, null, donut(items, {
    size: 150, compact: true, label: title,
    center: { value: String(items.length), label: items.length === 1 ? 'Gruppe' : 'Gruppen' },
    format: (v, share) => `${pct(share * 100, { sign: false, decimals: 1 })} · ${money(v, B, { decimals: 0 })}`,
  }), total ? null : h('p', { class: 'mute small' }, 'Noch keine Werte.'));
}

let weightView = 'bars';

/** Time-weighted return per month as columns, gains without new money in the tooltip. */
function monthlyCard(box, d) {
  const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const ms = d.months || [];
  if (ms.length < 2) { box.append(h('p', { class: 'mute' }, 'Die Monatswerte erscheinen, sobald die Kurshistorie geladen ist.')); return; }
  const items = ms.map((m) => {
    const [y, mo] = m.month.split('-').map(Number);
    return {
      value: m.pct, short: MON[mo - 1] + (mo === 1 ? ' ' + String(y).slice(2) : ''),
      label: `${MON[mo - 1]} ${y}${m.partial ? ' (bis heute)' : ''}`,
      tip: [`Rendite ${pct(m.pct)}`, `Gewinn ${money(m.gain, d.base, { sign: true, decimals: 0 })}`, ...(m.netIn >= 1 ? [`neu investiert ${money(m.netIn, d.base, { decimals: 0 })}`] : m.netIn <= -1 ? [`verkauft ${money(-m.netIn, d.base, { decimals: 0 })}`] : [])],
    };
  });
  const pos = ms.filter((m) => m.pct > 0).length;
  const best = ms.reduce((a, m) => (m.pct > a.pct ? m : a));
  const worst = ms.reduce((a, m) => (m.pct < a.pct ? m : a));
  const name = (m) => { const [y, mo] = m.month.split('-').map(Number); return `${MON[mo - 1]} ${y}`; };
  box.append(columns(items, { height: 220, label: 'Rendite pro Monat', format: (v) => pct(v, { decimals: Math.abs(v) < 10 ? 1 : 0 }) }),
    h('p', { class: 'mute small', style: { margin: '8px 0 0' } },
      `${pos} von ${ms.length} Monaten im Plus. Bester Monat ${name(best)} (${pct(best.pct)}), schwächster ${name(worst)} (${pct(worst.pct)}). Zeitgewichtet, neu investiertes Geld zählt nicht als Gewinn.`));
}

let contribRange = 'YTD';

/** Diverging bars: each position's gain in the period, biggest contributors first. */
function contribCard(box, d, B, ctx) {
  if (!d.rows.length) { box.append(h('p', { class: 'mute' }, 'Für diesen Zeitraum gibt es noch keine Kurse.')); return; }
  const pos = d.rows.filter((r) => r.gain > 0).slice(0, 5);
  const neg = d.rows.filter((r) => r.gain < 0).slice(-5);
  const shown = new Set([...pos, ...neg].map((r) => r.key));
  const rest = d.rows.filter((r) => !shown.has(r.key));
  const list = [...pos];
  if (rest.length) list.push({ key: '', name: `Übrige (${rest.length})`, gain: rest.reduce((a, r) => a + r.gain, 0), pp: rest.reduce((a, r) => a + r.pp, 0), rest: true });
  list.push(...neg);
  const max = Math.max(...list.map((r) => Math.abs(r.gain)), 1);
  box.append(
    h('p', { class: 'contrib-total' }, h('span', { class: 'mute small' }, 'Depot im Zeitraum '), h('b', { class: cls(d.total) }, `${pct(d.totalPct, { decimals: 1 })} · ${money(d.total, B, { sign: true })}`), h('span', { class: 'mute small' }, ' · Kursgewinne, ohne Dividenden')),
    h('div', { class: 'contrib' }, list.map((r) => {
      const w = (Math.abs(r.gain) / max) * 50;
      return h('div', { class: 'contrib-row' + (r.key ? ' click' : ''), title: `${r.name}: ${money(r.gain, B, { sign: true })}, ${pct(r.pp, { decimals: 2 })}-Punkte der Depotrendite`, onclick: r.key ? () => ctx.go('position', r.key) : null },
        h('div', { class: 'namecell' }, r.rest ? h('span', { class: 'logo', 'aria-hidden': 'true' }, '…') : logo(r), h('span', { class: 'contrib-name' }, r.name, r.open === false ? h('span', { class: 'mute small' }, ' · verkauft') : null)),
        h('div', { class: 'contrib-track' }, h('i', { class: 'contrib-bar ' + (r.gain >= 0 ? 'up' : 'down') + (r.rest ? ' rest' : ''), style: r.gain >= 0 ? { left: '50%', width: w + '%' } : { right: '50%', width: w + '%' } })),
        h('div', { class: 'contrib-val' }, h('b', null, `${r.pp >= 0 ? '+' : '−'}${Math.abs(r.pp).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Pp`), h('span', { class: 'mute' }, money(r.gain, B, { sign: true }))));
    })),
    h('p', { class: 'mute small', style: { marginTop: '8px' } }, 'Pp = Prozentpunkte: So viel hat die Position zur Rendite des ganzen Depots beigetragen. Zusammen ergeben sie die Depotrendite. Neu investiertes Geld zählt nicht als Gewinn.',
      d.unpriced?.length ? ` Ohne Kurse und deshalb nicht enthalten: ${d.unpriced.join(', ')}.` : ''));
}

export function render(root, s, ctx) {
  const B = s.base;
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Analyse')));
  if (!s.positions.length) { root.append(h('p', { class: 'mute' }, 'Noch keine Positionen.')); return; }
  const lim = s.settings.concentrationLimit;
  const posRows = s.positions.map((p) => ({ label: p.name, pct: p.weight, warn: Boolean(p.overLimit) }));
  const weightTitle = `Gewichtung${lim ? ` (Grenze je Einzelwert ${lim} %)` : ''}`;
  const weightSwitch = seg([['bars', 'Balken'], ['donut', 'Kuchen']], weightView, (v) => { weightView = v; ctx.rerender(); }, 'Darstellung der Gewichtung');
  const weightCard = weightView === 'donut'
    ? card(weightTitle, weightSwitch, donut(foldItems(s.positions.map((p) => ({ label: p.name, value: p.value, onclick: () => ctx.go('position', p.key) }))), {
      size: 200, label: 'Gewichtung',
      center: { value: String(s.positions.length), label: 'Positionen' },
      format: (v, share) => `${pct(share * 100, { sign: false, decimals: 1 })} · ${money(v, B, { decimals: 0 })}`,
    }))
    : allocCard(weightTitle, posRows, lim, weightSwitch);
  root.append(h('div', { class: 'grid2' },
    weightCard,
    h('div', { style: { display: 'grid', gap: '18px', alignContent: 'start' } },
      donutCard('Anlageklassen', s.allocation.byClass, B),
      donutCard('Währungen (Kursnotiz)', s.allocation.byCurrency, B),
      donutCard('Länder (nach ISIN, ETFs gesammelt)', s.allocation.byRegion, B))));

  const monthBox = h('div');
  root.append(h('section', { class: 'card' }, h('header', null, h('h2', null, 'Rendite pro Monat'), h('div', { class: 'grow' }), h('span', { class: 'mute small' }, 'letzte 24 Monate')), monthBox));
  lazy(monthBox, 'months:' + s.transactionsCount, () => ctx.api.monthlyReturns(), (d) => monthlyCard(monthBox, d));

  // where the return came from
  const contribBox = h('div');
  root.append(h('section', { class: 'card' },
    h('header', null, h('h2', null, 'Woher die Rendite kommt'), h('div', { class: 'grow' }),
      seg([['1M', '1 Monat'], ['YTD', 'Seit 1.1.'], ['1Y', '1 Jahr'], ['MAX', 'Gesamt']], contribRange, (r) => { contribRange = r; ctx.rerender(); }, 'Zeitraum')),
    contribBox));
  lazy(contribBox, `contrib:${contribRange}:${s.transactionsCount}`, () => ctx.api.contributions(contribRange), (d) => contribCard(contribBox, d, s.base, ctx));

  // benchmark comparison per position
  const withBench = s.positions.filter((p) => p.bench);
  const itself = s.positions.filter((p) => p.isBenchmark);
  const bn = s.settings.benchmark?.name || 'Benchmark';
  const sumDiff = withBench.reduce((a, p) => a + p.bench.diff, 0);
  const benchRows = withBench.sort((a, b) => b.bench.diff - a.bench.diff).map((p) => h('tr', { class: 'click', onclick: () => ctx.go('position', p.key) },
    h('td', null, h('div', { class: 'namecell' }, logo(p), h('b', null, p.name))),
    h('td', { class: 'r' }, money(p.bench.cost, B)),
    h('td', { class: 'r ' + cls(p.bench.posPct) }, money(p.bench.value, B), h('span', { class: 'sub' }, pct(p.bench.posPct * 100))),
    h('td', { class: 'r ' + cls(p.bench.benchPct) }, money(p.bench.benchValue, B), h('span', { class: 'sub' }, pct(p.bench.benchPct * 100))),
    h('td', { class: 'r ' + cls(p.bench.diff) }, h('b', null, money(p.bench.diff, B, { sign: true })))));
  const benchTable = h('div', { class: 'tablewrap' }, h('table', null,
    h('thead', null, h('tr', null, h('th', null, 'Position'), h('th', { class: 'r' }, 'Einstand'), h('th', { class: 'r' }, 'Wert heute'), h('th', { class: 'r' }, `Gleiches Geld im ${bn}`), h('th', { class: 'r' }, 'Unterschied'))),
    h('tbody', null, benchRows)));
  root.append(h('section', { class: 'card flush' },
    h('header', null, h('h2', null, `Einzelwerte gegen ${bn}`), h('div', { class: 'grow' }),
      withBench.length ? h('span', { class: cls(sumDiff) + ' num' }, `Summe ${money(sumDiff, B, { sign: true })}`) : null),
    h('p', { class: 'mute small', style: { padding: '0 18px' } }, `Jeder noch offene Kauf wird so nachgerechnet, als hättest du dasselbe Geld am selben Tag zum Schlusskurs in den ${bn} gesteckt. Positiv heißt: Die Position war besser als der Index.`),
    itself.length ? h('p', { class: 'mute small', style: { padding: '0 18px' } }, h('b', null, itself.map((p) => p.name).join(', ')), itself.length === 1 ? ' bildet genau diesen Index ab und fehlt deshalb hier.' : ' bilden genau diesen Index ab und fehlen deshalb hier.', ' Ein Unterschied käme nur daher, dass du nicht zum Schlusskurs gekauft hast, sowie von Gebühren und dem Handelsplatz.') : null,
    withBench.length ? benchTable : itself.length === s.positions.length ? null : h('p', { class: 'mute', style: { padding: '0 18px 18px' } }, 'Der Vergleich erscheint, sobald die Kurshistorie geladen ist. Öffne dazu in der Übersicht einmal den Chart mit „1J“ oder „Max“.')));

  // closed positions
  if (s.closed.length) {
    const total = s.closed.reduce((a, c) => a + c.realized, 0);
    const rows = s.closed.map((c) => h('tr', { class: 'click', onclick: () => ctx.go('position', c.key) },
      h('td', null, h('b', null, c.name)), h('td', null, CLASS_NAMES[c.assetClass] || ''), h('td', null, date(c.lastActivity)),
      h('td', { class: 'r' }, money(c.invested, B)),
      h('td', { class: 'r ' + cls(c.realized) }, money(c.realized, B, { sign: true }), h('span', { class: 'sub' }, c.invested ? pct((c.realized / c.invested) * 100) : '')),
      h('td', { class: 'r' }, c.dividends ? money(c.dividends, B) : '')));
    const table = h('div', { class: 'tablewrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Position'), h('th', null, 'Art'), h('th', null, 'Zuletzt'), h('th', { class: 'r' }, 'Einsatz'), h('th', { class: 'r' }, 'Realisiert'), h('th', { class: 'r' }, 'Dividenden'))),
      h('tbody', null, rows)));
    root.append(h('section', { class: 'card flush' },
      h('header', null, h('h2', null, `Verkaufte Positionen (${s.closed.length})`), h('div', { class: 'grow' }), h('span', { class: cls(total) + ' num' }, `realisiert ${money(total, B, { sign: true })}`)),
      table));
  }
  // ---------------------------------------------------------------- risk and stress test
  const riskBox = h('div', { style: { display: 'grid', gap: '18px' } });
  root.append(h('div', { class: 'page-head' }, h('h2', null, 'Risiko und Stresstest'), h('div', { class: 'grow' }),
    h('button', { class: 'link small', type: 'button', onclick: () => ctx.go('allocation') }, 'Zielaufteilung nach Risikoklassen'),
    h('button', { class: 'link small', type: 'button', onclick: () => { cache.delete('risk'); ctx.rerender(); } }, 'Neu berechnen')), riskBox);
  lazy(riskBox, 'risk', () => ctx.api.riskReport(), (r) => drawRisk(riskBox, r, s, ctx));

  // ---------------------------------------------------------------- behaviour mirror
  const behBox = h('div', { style: { display: 'grid', gap: '18px' } });
  root.append(h('div', { class: 'page-head' }, h('h2', null, 'Verhaltens-Spiegel'), h('div', { class: 'grow' }), h('span', { class: 'mute small' }, 'Was deine Buchungen über deine Gewohnheiten verraten.')), behBox);
  lazy(behBox, 'behavior:' + s.transactionsCount, () => ctx.api.behaviorReport(), (b) => drawBehavior(behBox, b, s, ctx));

  root.append(h('div', { class: 'kpis', style: { gridTemplateColumns: 'repeat(3,minmax(0,1fr))' } },
    kpi('Cash (aus Buchungen berechnet)', money(s.totals.cash, B), 'Kontostand laut Import'),
    kpi('Positionen', String(s.positions.length), `${s.closed.length} verkauft`),
    kpi('Größte Position', s.positions[0] ? pct(s.positions[0].weight, { sign: false, decimals: 1 }) : '–', s.positions[0]?.name || '')));
}

const p0 = (v) => (Number.isFinite(v) ? pct(v * 100, { sign: false, decimals: 0 }) : '–');
const p1 = (v) => (Number.isFinite(v) ? pct(v * 100, { decimals: 1 }) : '–');

function drawRisk(box, r, s, ctx) {
  const B = s.base;
  const y = r.year || {};
  box.append(h('div', { class: 'kpis' },
    kpi('Schwankung 1 Jahr', p0(y.vol), Number.isFinite(y.benchVol) ? `${r.benchName}: ${p0(y.benchVol)}` : 'jährlich, aus Tagesrenditen'),
    kpi('Größter Rückgang', p1(y.maxDrawdown), y.drawdownFrom ? `${date(y.drawdownFrom)} bis ${date(y.drawdownTo)}` : '', cls(y.maxDrawdown)),
    kpi('Abstand zum Hoch', p1(y.currentDrawdown), Number.isFinite(y.benchMaxDrawdown) ? `Index größter Rückgang ${p1(y.benchMaxDrawdown)}` : '', cls(y.currentDrawdown)),
    kpi('Beta zum Index', Number.isFinite(y.beta) ? y.beta.toLocaleString('de-DE', { maximumFractionDigits: 2 }) : '–', Number.isFinite(y.corr) ? `Korrelation ${y.corr.toLocaleString('de-DE', { maximumFractionDigits: 2 })}` : '1 = schwankt wie der Index'),
    kpi('Schlechtester Tag', y.worstDay ? p1(y.worstDay.r) : '–', y.worstDay ? date(y.worstDay.day) + (y.bestDay ? ` · bester ${p1(y.bestDay.r)}` : '') : '', 'down')));
  const total = s.totals.value;
  box.append(h('section', { class: 'card flush' },
    h('header', null, h('h2', null, 'Stresstest'), h('div', { class: 'grow' }), h('span', { class: 'mute small' }, 'grobe Schätzung, keine Prognose')),
    h('div', { class: 'list' }, r.stress.map((x) => h('div', { class: 'item' },
      h('span', { class: 'stress-pct ' + (x.loss < 0 ? 'down' : 'mute') }, x.loss ? pct(x.pct, { decimals: 1 }) : '–'),
      h('div', null, h('div', { class: 'title' }, x.title), h('div', { class: 'small mute' }, x.text)),
      h('div', { class: 'r' }, h('b', { class: x.loss < 0 ? 'down' : '' }, money(x.loss, B, { sign: true, decimals: 0 })), h('div', { class: 'small mute' }, `danach ${money(x.after, B, { decimals: 0 })}`)),
      x.detail.length ? h('div', { class: 'meta' }, 'Am stärksten betroffen: ' + x.detail.slice(0, 3).map((d) => `${d.name} ${money(d.loss, B, { sign: true, decimals: 0 })}`).join(' · ')) : null))),
    h('p', { class: 'mute small', style: { padding: '0 18px 16px' } }, `Bei einem Depotwert von ${money(total, B, { decimals: 0 })}. Die Werte zeigen, wie verwundbar das Depot gegenüber einzelnen Risiken ist, nicht was passieren wird.`)));
  box.append(h('section', { class: 'card flush' },
    h('header', null, h('h2', null, 'Risiko je Position')),
    h('div', { class: 'tablewrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Position'), h('th', null, 'Klasse'), h('th', { class: 'r' }, 'Gewicht'), h('th', { class: 'r' }, 'Schwankung'), h('th', { class: 'r' }, 'Größter Rückgang'), h('th', { class: 'r' }, 'Beta'))),
      h('tbody', null, r.positions.sort((a, b) => (b.vol || 0) - (a.vol || 0)).map((p) => h('tr', { class: 'click', onclick: () => ctx.go('position', p.key) },
        h('td', null, h('div', { class: 'namecell' }, logo(p), h('b', null, p.name))),
        h('td', null, riskBadge(p.cls)),
        h('td', { class: 'r' }, pct(p.weight, { sign: false, decimals: 1 })),
        h('td', { class: 'r' }, p0(p.vol)),
        h('td', { class: 'r down' }, Number.isFinite(p.mdd) ? p1(p.mdd) : '–'),
        h('td', { class: 'r' }, Number.isFinite(p.beta) ? p.beta.toLocaleString('de-DE', { maximumFractionDigits: 2 }) : '–'))))))));
  if (r.unpriced?.length) box.append(h('p', { class: 'mute small' }, `Ohne Kurshistorie (zum Einstand gerechnet): ${r.unpriced.join(', ')}`));
}

function drawBehavior(box, b, s, ctx) {
  const B = s.base;
  if (b.insights.length) box.append(h('div', { style: { display: 'grid', gap: '8px' } }, b.insights.map((i) => h('div', { class: 'notice ' + (i.tone === 'good' ? 'good' : i.tone === 'warn' ? '' : 'info') }, i.text))));
  else box.append(h('p', { class: 'mute' }, 'Für Aussagen über dein Verhalten braucht es noch ein paar Verkäufe.'));
  const hd = b.holding;
  box.append(h('div', { class: 'grid2' },
    card('Haltedauer verkaufter Stücke', null, h('dl', { class: 'stat-list' },
      h('dt', null, 'Gewinner'), h('dd', { class: 'up' }, Number.isFinite(hd.winnersDays) ? `${Math.round(hd.winnersDays)} Tage (${hd.winners})` : '–'),
      h('dt', null, 'Verlierer'), h('dd', { class: 'down' }, Number.isFinite(hd.losersDays) ? `${Math.round(hd.losersDays)} Tage (${hd.losers})` : '–')),
      h('p', { class: 'mute small', style: { marginTop: '8px' } }, 'Durchschnitt nach eingesetztem Geld, je verkauftem Teilstück (FIFO).')),
    card('Kosten und Aktivität', null, h('dl', { class: 'stat-list' },
      h('dt', null, 'Gebühren gesamt'), h('dd', null, money(b.fees.total, B)),
      h('dt', null, 'in % des Kaufvolumens'), h('dd', null, pct(b.fees.pct, { sign: false, decimals: 2 })),
      h('dt', null, 'Käufe / Verkäufe'), h('dd', null, `${b.fees.buys} / ${b.fees.sells}`),
      h('dt', null, 'Käufe unter 200 €'), h('dd', null, String(b.fees.smallBuys)),
      ...Object.entries(b.fees.byYear).sort().reverse().slice(0, 3).flatMap(([y, v]) => [h('dt', null, `Gebühren ${y}`), h('dd', null, money(v, B))])))));
  const sales = b.sales.filter((x) => Number.isFinite(x.afterPct));
  if (sales.length) box.append(h('section', { class: 'card flush' },
    h('header', null, h('h2', null, 'Was haben verkaufte Aktien seitdem gemacht?'), h('div', { class: 'grow' }),
      Number.isFinite(b.salesSummary.missed) ? h('span', { class: 'num ' + cls(-b.salesSummary.missed) }, b.salesSummary.missed > 0 ? `${money(b.salesSummary.missed, B, { decimals: 0 })} liegen gelassen` : `${money(-b.salesSummary.missed, B, { decimals: 0 })} Verlust vermieden`) : null),
    h('div', { class: 'tablewrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Verkauf'), h('th', null, 'Position'), h('th', { class: 'r' }, 'Verkauft zu'), h('th', { class: 'r' }, 'Heute'), h('th', { class: 'r' }, 'Seitdem'), h('th', { class: 'r' }, 'Unterschied'))),
      h('tbody', null, sales.map((x) => h('tr', { class: 'click', onclick: () => ctx.go('position', x.key) },
        h('td', null, date(x.date)), h('td', null, x.name), h('td', { class: 'r' }, price(x.price, B)), h('td', { class: 'r' }, price(x.now, B)),
        h('td', { class: 'r ' + cls(x.afterPct) }, pct(x.afterPct)),
        h('td', { class: 'r ' + cls(-x.missed) }, money(x.missed, B, { sign: true, decimals: 0 })))))))));
}
