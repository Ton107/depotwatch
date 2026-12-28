import { h } from '../lib/dom.js';
import { money, pct, price, cls, num, CLASS_NAMES, STATUS_NAMES, relDay, dayName } from '../lib/format.js';
import { kpi, logo, card, emptyState, riskBadge, seg } from '../lib/ui.js';
import { treemap } from '../lib/viz.js';
import { chartCard } from '../lib/chartcard.js';
import { importBox, restoreLink } from './data.js';
import { tradeLines } from '../lib/trade.js';

export function render(root, s, ctx) {
  if (s.empty) {
    root.append(
      h('div', { class: 'page-head' }, h('h1', null, 'Willkommen bei Depotwatch')),
      emptyState('Importiere dein Depot',
        'Depotwatch liest deine Buchungen ein, rechnet Einstand, Tagesperformance, Gewinne seit Kauf, Dividenden und Steuern aus und zeigt alles in der Menüleiste. Deine Daten bleiben auf diesem Computer.'),
      importBox(ctx),
      h('p', { class: 'small mute' }, 'Neuer Computer? ', restoreLink(ctx, { label: 'Sicherung laden …' })),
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
      kpi('Depotwert', h('span', { 'data-live': 't:value' }, money(t.value, B)), `Einstand ${money(t.cost, B)}${t.unpriced ? ` · ${t.unpriced} ohne Kurs` : ''}`, '', 'hero'),
      kpi('Heute', h('span', { class: cls(t.dayAbs), 'data-live': 't:dayPct' }, pct(t.dayPct)), t.session
        ? `Börsen noch zu · ${new Date(t.session.day + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')} ${pct(t.session.pct)}`
        : h('span', { 'data-live': 't:dayAbs' }, money(t.dayAbs, B, { sign: true }))),
      kpi('Seit Kauf', h('span', { class: cls(t.unreal), 'data-live': 't:unrealPct' }, pct(t.unrealPct)), h('span', { 'data-live': 't:unreal' }, money(t.unreal, B, { sign: true }))),
      kpi(`Realisiert ${year}`, money(t.realizedYear, B, { sign: true }), `gesamt ${money(t.realizedAll, B, { sign: true })}`, cls(t.realizedYear)),
      kpi(`Dividenden & Zinsen ${year}`, money(t.dividendsYear + t.interestYear, B), `Dividenden gesamt ${money(t.dividendsAll, B)}`)),
  );

  if (s.warnings.length) {
    root.append(h('details', { class: 'notice' },
      h('summary', null, `${s.warnings.length} Hinweis${s.warnings.length > 1 ? 'e' : ''} zu deinem Depot`),
      h('ul', null, s.warnings.map((w) => h('li', null, w)))));
  }

  root.append(h('div', { class: 'grid2', style: { gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr)' } },
    h('div', { style: { display: 'grid', gap: '18px', alignContent: 'start' } }, chartCard({ key: 'portfolio', title: 'Depot', base: B }), mapCard(s, ctx)),
    h('div', { style: { display: 'grid', gap: '18px', alignContent: 'start' } }, glanceCard(s, ctx), tradesCard(s, ctx), radarCard(s, ctx), nextCard(s, ctx))));

  root.append(positionsTable(s, ctx));
}

let mapMode = '';   // '' = not chosen yet: today, or the week while no exchange has opened
const MAP_MODES = [['day', 'Heute'], ['week', '7 Tage'], ['month', '30 Tage'], ['since', 'Seit Kauf']];

/** Depot map: each tile is a position, its area the weight, its colour the change. */
function mapCard(s, ctx) {
  const B = s.base;
  const mode = mapMode || (s.totals.session ? 'week' : 'day');
  const changeOf = (p) => (mode === 'day' ? (p.priced ? p.dayPct : NaN) : mode === 'since' ? p.unrealPct : p.change?.[mode]);
  const scale = { day: 3, week: 6, month: 10, since: 40 }[mode];
  const label = MAP_MODES.find((m) => m[0] === mode)[1];
  const items = s.positions.filter((p) => p.value > 0).map((p) => {
    const c = changeOf(p);
    return {
      label: p.name, value: p.value, change: c,
      detail: Number.isFinite(c) ? pct(c) : 'ohne Kurs',
      tip: [`${label}: ${Number.isFinite(c) ? pct(c) : '–'}`, `Wert ${money(p.value, B)} · ${pct(p.weight, { sign: false, decimals: 1 })} des Depots`],
      onclick: () => ctx.go('position', p.key),
    };
  });
  return h('section', { class: 'card' },
    h('header', null, h('h2', null, 'Depot-Karte'), h('span', { class: 'mute small' }, 'Fläche = Gewicht, Farbe = Entwicklung'), h('div', { class: 'grow' }),
      seg(MAP_MODES, mode, (m) => { mapMode = m; ctx.rerender(); }, 'Zeitraum der Depot-Karte')),
    treemap(items, { height: 240, scale }));
}

/** Longer periods, open tasks and the target allocation at a glance. */
function glanceCard(s, ctx) {
  const B = s.base;
  const pr = s.totals.periods || {};
  const fig = (label, v) => h('div', { class: 'glance-fig' }, h('span', { class: 'mute small' }, label), v ? h('b', { class: cls(v.abs) }, pct(v.pct)) : h('b', { class: 'mute' }, '–'), v ? h('span', { class: 'small ' + cls(v.abs) }, money(v.abs, B, { sign: true, decimals: 0 })) : null);
  const tasks = [];
  const reviews = (s.reviews?.thesis || 0) + (s.reviews?.earnings || 0);
  if (reviews) tasks.push(h('button', { class: 'task', type: 'button', onclick: () => ctx.go('journal') }, h('span', { class: 'tag warn' }, String(reviews)), `Überprüfung${reviews > 1 ? 'en' : ''} fällig`));
  const reached = (s.plans || []).filter((p) => !p.complete && p.status?.reached).length;
  if (reached) tasks.push(h('button', { class: 'task', type: 'button', onclick: () => ctx.go('watchlist') }, h('span', { class: 'tag good' }, String(reached)), `Tranche${reached > 1 ? 'n' : ''} erreicht`));
  const out = (s.allocation?.byRisk || []).filter((c) => c.status !== 'ok');
  for (const c of out.slice(0, 2)) tasks.push(h('button', { class: 'task', type: 'button', onclick: () => ctx.go('allocation') }, riskBadge(c.cls, { short: true }), `${c.name}: ${pct(c.pct, { sign: false, decimals: 0 })} statt ${pct(c.target, { sign: false, decimals: 0 })}`));
  const missing = s.positions.filter((p) => !p.thesis).length;
  if (missing) tasks.push(h('button', { class: 'task', type: 'button', onclick: () => ctx.go('journal') }, h('span', { class: 'tag' }, String(missing)), `Position${missing > 1 ? 'en' : ''} ohne These`));
  if (s.backup?.error) tasks.unshift(h('button', { class: 'task', type: 'button', onclick: () => ctx.go('data') }, h('span', { class: 'tag bad' }, '!'), 'Sicherung hat nicht geklappt'));
  else if (!s.backup?.auto && s.settings.backup?.hint !== false) tasks.push(h('button', { class: 'task', type: 'button', title: 'Thesen und Journal liegen bisher nur auf diesem Computer', onclick: () => ctx.go('data') }, h('span', { class: 'tag' }, 'neu'), 'Automatische Sicherung einschalten'));
  return card('Auf einen Blick', h('button', { class: 'link', type: 'button', onclick: () => ctx.go('week') }, 'Wochenrückblick'),
    h('div', { class: 'glance' }, fig('7 Tage', pr.week), fig('30 Tage', pr.month), fig('Seit Jahresbeginn', pr.ytd)),
    tasks.length ? h('div', { class: 'tasks' }, tasks) : h('p', { class: 'mute small', style: { marginTop: '10px' } }, 'Keine offenen Aufgaben. Zielaufteilung im grünen Bereich.'));
}

function tradesCard(s, ctx) {
  const list = s.trades.list.filter((t) => t.status !== 'closed');
  return list.length ? card('Swing-Trades', s.trades.stats ? h('button', { class: 'link', type: 'button', onclick: () => ctx.go('journal') }, 'Auswertung') : null, tradeLines(s, ctx, list)) : '';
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
  const mine = (s.calendar.events || []).filter((e) => e.kind === 'earnings' && !e.watch).slice(0, 3);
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
        h('th', { class: 'r' }, 'Heute'), h('th', { class: 'r' }, 'Seit Kauf'), h('th', { class: 'r' }, 'Wert'), h('th', null, 'Klasse'), h('th', null, 'Radar'))),
      h('tbody', null, rows.map((p) => h('tr', { class: 'click', tabindex: 0, onclick: () => ctx.go('position', p.key), onkeydown: (e) => { if (e.key === 'Enter') ctx.go('position', p.key); } },
        h('td', null, h('div', { class: 'namecell' }, logo(p), h('div', null, h('b', null, p.name), h('span', { class: 'sub' }, `${CLASS_NAMES[p.assetClass] || ''} · ${num(p.shares, 6)} Stück${p.thesis ? ' · These' : ''}`)))),
        h('td', { style: { minWidth: '120px' } }, h('div', { class: 'split small' }, h('span', { class: p.overLimit ? 'down' : '' }, pct(p.weight, { sign: false, decimals: 1 }))),
          h('div', { class: 'bar' + (p.overLimit ? ' warn' : '') }, h('i', { style: { width: Math.min(100, p.weight).toFixed(1) + '%' } }))),
        h('td', { class: 'r' }, p.priced ? h('span', { 'data-live': `p:${p.key}:priceLocal`, 'data-cur': p.quoteCurrency }, price(p.priceLocal, p.quoteCurrency)) : h('span', { class: 'mute' }, 'kein Kurs'), h('span', { class: 'sub' }, `Ø ${price(p.avgCost, B)}`)),
        h('td', { class: 'r' }, p.priced ? h('span', { class: cls(p.dayAbs), 'data-live': `p:${p.key}:dayPct` }, pct(p.dayPct)) : '–', h('span', { class: 'sub' }, p.priced ? h('span', { 'data-live': `p:${p.key}:dayAbs` }, money(p.dayAbs, B, { sign: true })) : '')),
        h('td', { class: 'r' }, h('span', { class: cls(p.unreal), 'data-live': `p:${p.key}:unrealPct` }, pct(p.unrealPct)), h('span', { class: 'sub' }, h('span', { 'data-live': `p:${p.key}:unreal` }, money(p.unreal, B, { sign: true })))),
        h('td', { class: 'r' }, h('span', { 'data-live': `p:${p.key}:value` }, money(p.value, B)), h('span', { class: 'sub' }, `Einstand ${money(p.cost, B, { decimals: 0 })}`)),
        h('td', null, riskBadge(p.risk, { short: true })),
        h('td', null, p.radar ? h('span', { class: 'nowrap', title: p.radar.title || '' }, h('i', { class: 'dot ' + p.radar.status }), ' ', h('span', { class: 'small' }, STATUS_NAMES[p.radar.status])) : h('span', { class: 'mute small' }, '–'))))))));
}
