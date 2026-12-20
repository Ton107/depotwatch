import { h } from '../lib/dom.js';
import { money, pct, cls, date, CLASS_NAMES } from '../lib/format.js';
import { card, logo, kpi } from '../lib/ui.js';

function allocCard(title, rows, limit) {
  return card(title, null, h('div', { class: 'alloc' }, rows.map((r) => h('div', { class: 'row' },
    h('span', { title: r.label }, r.label),
    h('div', { class: 'bar' + (limit && r.pct > limit ? ' warn' : '') }, h('i', { style: { width: Math.min(100, r.pct).toFixed(1) + '%' } })),
    h('span', { class: 'num', style: { textAlign: 'right' } }, pct(r.pct, { sign: false, decimals: 1 }))))));
}

export function render(root, s, ctx) {
  const B = s.base;
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Analyse')));
  if (!s.positions.length) { root.append(h('p', { class: 'mute' }, 'Noch keine Positionen.')); return; }
  const lim = s.settings.concentrationLimit;
  const posRows = s.positions.map((p) => ({ label: p.name, pct: p.weight }));
  root.append(h('div', { class: 'grid2' },
    allocCard(`Gewichtung${lim ? ` (Grenze ${lim} %)` : ''}`, posRows, lim),
    h('div', { style: { display: 'grid', gap: '18px', alignContent: 'start' } },
      allocCard('Anlageklassen', s.allocation.byClass),
      allocCard('Währungen (Kursnotiz)', s.allocation.byCurrency),
      allocCard('Länder (nach ISIN, ETFs gesammelt)', s.allocation.byRegion))));

  // benchmark comparison per position
  const withBench = s.positions.filter((p) => p.bench);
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
    h('p', { class: 'mute small', style: { padding: '0 18px' } }, `Jeder noch offene Kauf wird so nachgerechnet, als hättest du dasselbe Geld am selben Tag in den ${bn} gesteckt. Positiv heißt: Die Einzelaktie war besser als der Index.`),
    withBench.length ? benchTable : h('p', { class: 'mute', style: { padding: '0 18px 18px' } }, 'Der Vergleich erscheint, sobald die Kurshistorie geladen ist. Öffne dazu in der Übersicht einmal den Chart mit „1J“ oder „Max“.')));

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
  root.append(h('div', { class: 'kpis', style: { gridTemplateColumns: 'repeat(3,minmax(0,1fr))' } },
    kpi('Cash (aus Buchungen berechnet)', money(s.totals.cash, B), 'Kontostand laut Import'),
    kpi('Positionen', String(s.positions.length), `${s.closed.length} verkauft`),
    kpi('Größte Position', s.positions[0] ? pct(s.positions[0].weight, { sign: false, decimals: 1 }) : '–', s.positions[0]?.name || '')));
}
