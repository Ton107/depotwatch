import { h } from '../lib/dom.js';
import { money, pct, price, cls, num, CLASS_NAMES, STATUS_NAMES, relDay, dayName } from '../lib/format.js';
import { kpi, logo, card, emptyState } from '../lib/ui.js';
import { chartCard } from '../lib/chartcard.js';
import { importBox } from './data.js';

export function render(root, s, ctx) {
  if (s.empty) {
    root.append(
      h('div', { class: 'page-head' }, h('h1', null, 'Willkommen bei Depotwatch')),
      emptyState('Importiere dein Depot',
        'Depotwatch liest deine Buchungen ein, rechnet Einstand, Tagesperformance, Gewinne seit Kauf, Dividenden und Steuern aus und zeigt alles in der Menüleiste. Deine Daten bleiben auf diesem Computer.'),
      importBox(ctx),
      h('div', { class: 'grid3' },
        card('1. Export holen', null, h('p', null, 'Trade Republic: In der App oder unter app.traderepublic.com den Transaktionsexport als CSV herunterladen. Andere Broker: eine CSV mit Datum, Typ, ISIN, Stück und Kurs, oder eine einfache Bestandsliste.')),
        card('2. Datei hierher ziehen', null, h('p', null, 'Depotwatch erkennt das Format, legt alle Positionen an und sucht die passenden Kurssymbole. Doppelte Buchungen werden beim erneuten Import übersprungen.')),
        card('3. Fertig', null, h('p', null, 'Die Menüleiste zeigt sofort die Tagesperformance. Radar, Kalender und Thesen findest du links. Optional kannst du in den Einstellungen einen Claude-API-Key für genauere News-Einordnung hinterlegen.'))),
    );
    return;
  }

  const t = s.totals;
  const B = s.base;
  const year = new Date().getFullYear();
  root.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Übersicht'), h('div', { class: 'grow' }),
      s.settings.account ? h('span', { class: 'tag' }, 'Konto: ' + s.settings.account) : null),
    h('div', { class: 'kpis' },
      kpi('Depotwert', money(t.value, B), `Einstand ${money(t.cost, B)}${t.unpriced ? ` · ${t.unpriced} ohne Kurs` : ''}`, '', 'hero'),
      kpi('Heute', pct(t.dayPct), money(t.dayAbs, B, { sign: true }), cls(t.dayAbs)),
      kpi('Seit Kauf', pct(t.unrealPct), money(t.unreal, B, { sign: true }), cls(t.unreal)),
      kpi(`Realisiert ${year}`, money(t.realizedYear, B, { sign: true }), `gesamt ${money(t.realizedAll, B, { sign: true })}`, cls(t.realizedYear)),
      kpi(`Dividenden & Zinsen ${year}`, money(t.dividendsYear + t.interestYear, B), `Dividenden gesamt ${money(t.dividendsAll, B)}`)),
  );

  if (s.warnings.length) {
    root.append(h('details', { class: 'notice' },
      h('summary', null, `${s.warnings.length} Hinweis${s.warnings.length > 1 ? 'e' : ''} zu deinem Depot`),
      h('ul', null, s.warnings.map((w) => h('li', null, w)))));
  }

  root.append(h('div', { class: 'grid2', style: { gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr)' } },
    chartCard({ key: 'portfolio', title: 'Depot', base: B }),
    h('div', { style: { display: 'grid', gap: '18px', alignContent: 'start' } }, radarCard(s, ctx), nextCard(s, ctx))));

  root.append(positionsTable(s, ctx));
}

function radarCard(s, ctx) {
  const items = (s.radar.items || []).filter((i) => i.status === 'betroffen' || i.status === 'beobachten');
  return card('Radar', h('button', { class: 'link', type: 'button', onclick: () => ctx.go('radar') }, 'Öffnen'),
    s.radar.date
      ? (items.length
        ? h('div', { class: 'list' }, items.slice(0, 4).map((i) => h('div', { class: 'item click', style: { padding: '8px 0' }, onclick: () => ctx.go('radar') },
          h('i', { class: 'dot ' + i.status }), h('span', { class: 'title' }, i.name), h('span', { class: 'small ' + (i.status === 'betroffen' ? 'down' : '') }, STATUS_NAMES[i.status]),
          h('span', { class: 'meta' }, i.title || ''))))
        : h('p', { class: 'mute' }, 'Keine gravierenden Meldungen zu deinen Positionen.'))
      : h('p', { class: 'mute' }, 'Noch nicht geprüft. Das Radar läuft einmal am Tag automatisch.'));
}

function nextCard(s, ctx) {
  const n = s.calendar.next;
  const mine = (s.calendar.events || []).filter((e) => e.kind === 'earnings').slice(0, 3);
  return card('Nächste Termine', h('button', { class: 'link', type: 'button', onclick: () => ctx.go('calendar') }, 'Kalender'),
    n ? h('div', null,
      h('div', { class: 'split' }, h('b', null, n.title), h('span', { class: 'tag ' + (n.importance >= 3 ? 'bad' : '') }, relDay(n.day))),
      h('div', { class: 'mute small' }, `${dayName(n.day)}${n.time ? ', ' + n.time + ' Uhr' : ''} · ${n.region}`),
      n.note ? h('p', { class: 'small', style: { marginTop: '6px' } }, n.note) : null)
      : h('p', { class: 'mute' }, s.calendar.fetched ? 'Keine wichtigen Termine in den nächsten Wochen.' : 'Der Kalender wird einmal am Tag geladen.'),
    mine.length ? h('div', { style: { marginTop: '10px', display: 'grid', gap: '4px' } }, mine.map((e) => h('div', { class: 'split small' }, h('span', null, e.title), h('span', { class: 'mute' }, relDay(e.day))))) : null);
}

export function positionsTable(s, ctx) {
  const B = s.base;
  const rows = s.positions;
  return h('section', { class: 'card flush' },
    h('header', null, h('h2', null, `Positionen (${rows.length})`), h('div', { class: 'grow' }),
      h('span', { class: 'mute small' }, 'Klick öffnet Details, These und Chart')),
    h('div', { class: 'tablewrap' }, h('table', null,
      h('thead', null, h('tr', null,
        h('th', null, 'Position'), h('th', null, 'Gewicht'), h('th', { class: 'r' }, 'Kurs'),
        h('th', { class: 'r' }, 'Heute'), h('th', { class: 'r' }, 'Seit Kauf'), h('th', { class: 'r' }, 'Wert'), h('th', null, 'Radar'))),
      h('tbody', null, rows.map((p) => h('tr', { class: 'click', tabindex: 0, onclick: () => ctx.go('position', p.key), onkeydown: (e) => { if (e.key === 'Enter') ctx.go('position', p.key); } },
        h('td', null, h('div', { class: 'namecell' }, logo(p), h('div', null, h('b', null, p.name), h('span', { class: 'sub' }, `${CLASS_NAMES[p.assetClass] || ''} · ${num(p.shares, 6)} Stück${p.thesis ? ' · These' : ''}`)))),
        h('td', { style: { minWidth: '120px' } }, h('div', { class: 'split small' }, h('span', { class: p.overLimit ? 'down' : '' }, pct(p.weight, { sign: false, decimals: 1 }))),
          h('div', { class: 'bar' + (p.overLimit ? ' warn' : '') }, h('i', { style: { width: Math.min(100, p.weight).toFixed(1) + '%' } }))),
        h('td', { class: 'r' }, p.priced ? price(p.priceLocal, p.quoteCurrency) : h('span', { class: 'mute' }, 'kein Kurs'), h('span', { class: 'sub' }, `Ø ${price(p.avgCost, B)}`)),
        h('td', { class: 'r ' + cls(p.dayAbs) }, p.priced ? pct(p.dayPct) : '–', h('span', { class: 'sub' }, p.priced ? money(p.dayAbs, B, { sign: true }) : '')),
        h('td', { class: 'r ' + cls(p.unreal) }, pct(p.unrealPct), h('span', { class: 'sub' }, money(p.unreal, B, { sign: true }))),
        h('td', { class: 'r' }, money(p.value, B), h('span', { class: 'sub' }, `Einstand ${money(p.cost, B, { decimals: 0 })}`)),
        h('td', null, p.radar ? h('span', { class: 'nowrap', title: p.radar.title || '' }, h('i', { class: 'dot ' + p.radar.status }), ' ', h('span', { class: 'small' }, STATUS_NAMES[p.radar.status])) : h('span', { class: 'mute small' }, '–'))))))));
}
