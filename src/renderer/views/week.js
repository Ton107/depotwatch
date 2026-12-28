import { h, clear } from '../lib/dom.js';
import { money, pct, cls, date, dayName, relDay } from '../lib/format.js';
import { card, kpi, logo, riskBadge, spinner, attempt } from '../lib/ui.js';
import { tradeNote, openTrade, rText, rCls } from '../lib/trade.js';

let cache = null; // { at, data }

export function render(root, s, ctx) {
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Wochenrückblick'), h('div', { class: 'grow' }),
    h('span', { class: 'mute small' }, 'Einmal pro Woche hinschauen reicht für langfristige Anleger.'),
    h('button', { class: 'btn', type: 'button', onclick: () => { cache = null; ctx.rerender(); } }, 'Neu laden')));
  if (s.empty) { root.append(h('p', { class: 'mute' }, 'Noch kein Depot importiert.')); return; }
  const box = h('div', { style: { display: 'grid', gap: '18px' } });
  root.append(box);
  if (cache && Date.now() - cache.at < 5 * 60e3) draw(box, cache.data, s, ctx);
  else {
    box.append(h('p', { class: 'mute' }, spinner(), ' Rückblick wird zusammengestellt …'));
    attempt(() => ctx.api.weeklyReview()).then((d) => { if (!d) return; cache = { at: Date.now(), data: d }; clear(box); draw(box, d, s, ctx); });
  }
}

function draw(box, d, s, ctx) {
  const B = s.base;
  const w = d.week;
  const diff = w && Number.isFinite(d.bench) ? w.pct - d.bench : undefined;
  box.append(h('p', { class: 'mute small' }, `${date(d.from)} bis ${date(d.to)}`),
    h('div', { class: 'kpis' },
      kpi('Depot in 7 Tagen', w ? pct(w.pct) : '–', w ? money(w.abs, B, { sign: true }) : 'Historie lädt noch', cls(w?.abs)),
      kpi(d.benchName || 'Vergleichsindex', Number.isFinite(d.bench) ? pct(d.bench) : '–', Number.isFinite(diff) ? `${diff >= 0 ? 'besser' : 'schlechter'} um ${Math.abs(diff).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Pkt.` : '', cls(d.bench)),
      kpi('Käufe / Verkäufe', `${money(d.tx.buys, B, { decimals: 0 })} / ${money(d.tx.sells, B, { decimals: 0 })}`, `${d.tx.count} Buchungen`),
      kpi('Dividenden & Zinsen', money(d.tx.dividends + d.tx.interest, B), ''),
      kpi('Journal', String(d.journal), d.journal === 1 ? 'Eintrag diese Woche' : 'Einträge diese Woche')));

  const moveList = (list) => h('div', { class: 'list' }, list.map((m) => h('div', { class: 'item click', onclick: () => ctx.go('position', m.key) },
    logo(m), h('span', { class: 'title' }, m.name), h('span', { class: cls(m.pct) + ' num' }, pct(m.pct)))));
  box.append(h('div', { class: 'grid2' },
    h('section', { class: 'card flush' }, h('header', null, h('h2', null, 'Gewinner der Woche')), d.top.length ? moveList(d.top) : h('p', { class: 'mute', style: { padding: '0 18px 18px' } }, 'Noch keine Kursdaten.')),
    h('section', { class: 'card flush' }, h('header', null, h('h2', null, 'Verlierer der Woche')), d.flop.length ? moveList(d.flop) : h('p', { class: 'mute', style: { padding: '0 18px 18px' } }, '–'))));

  const todo = [];
  for (const t of s.trades.list) { const n = tradeNote(t); if (n) todo.push(h('div', { class: 'todo' }, h('span', { class: 'tag ' + ({ down: 'bad', up: 'good' }[n[0]] || 'warn') }, n[1]), h('button', { class: 'link', type: 'button', onclick: () => openTrade(ctx, t) }, `Swing-Trade ${t.name}`))); }
  const ended = s.trades.list.filter((t) => t.status === 'closed' && t.out.end > d.from);
  for (const r of d.reviews) todo.push(h('div', { class: 'todo' }, h('span', { class: 'tag warn' }, r.kind === 'earnings' ? 'Review nach Zahlen' : 'These prüfen'), h('button', { class: 'link', type: 'button', onclick: () => ctx.go('position', r.key) }, r.name)));
  for (const x of d.radar) todo.push(h('div', { class: 'todo' }, h('i', { class: 'dot ' + x.status }), h('button', { class: 'link', type: 'button', onclick: () => ctx.go('position', x.key) }, x.name), h('span', { class: 'small mute' }, x.title || '')));
  for (const p of d.plans) todo.push(h('div', { class: 'todo' }, h('span', { class: 'tag good' }, p.status.reached ? 'Tranche erreicht' : 'Tranche nah'), h('span', null, `${p.name}: Tranche ${p.next?.n}${Number.isFinite(p.status.distancePct) && !p.status.reached ? `, noch ${pct(-p.status.distancePct, { decimals: 1 })}` : ''}`)));
  for (const c of d.alloc) todo.push(h('div', { class: 'todo' }, riskBadge(c.cls), h('span', null, `${pct(c.pct, { sign: false, decimals: 1 })} statt Ziel ${pct(c.target, { sign: false, decimals: 0 })}`), h('button', { class: 'link small', type: 'button', onclick: () => ctx.go('allocation') }, 'Sparrate verteilen')));
  if (ended.length) box.append(card('Beendete Swing-Trades', null, h('div', { class: 'todos' }, ended.map((t) => h('div', { class: 'todo' }, h('b', { class: 'num ' + rCls(t.out.r) }, rText(t.out.r)), h('button', { class: 'link', type: 'button', onclick: () => ctx.go('journal') }, t.name), h('span', { class: 'small mute' }, t.out.text))))));
  box.append(h('div', { class: 'grid2' },
    card('Was ansteht', null, todo.length ? h('div', { class: 'todos' }, todo) : h('p', { class: 'mute' }, 'Nichts zu tun. Genau so soll eine gute Woche aussehen.')),
    card('Nächste 7 Tage', h('button', { class: 'link', type: 'button', onclick: () => ctx.go('calendar') }, 'Kalender'),
      d.events.length ? h('div', { class: 'todos' }, d.events.slice(0, 12).map((e) => h('div', { class: 'todo' },
        h('span', { class: 'small mute', style: { minWidth: '92px' } }, `${dayName(e.day).split(',')[0]} ${e.time || ''}`),
        h('span', { class: e.kind === 'earnings' ? '' : 'small' }, e.title),
        h('span', { class: 'tag' + (e.kind === 'earnings' ? ' good' : e.importance >= 3 ? ' bad' : '') }, e.kind === 'earnings' ? (e.watch ? 'Watchlist' : 'Zahlen') : relDay(e.day))))) : h('p', { class: 'mute' }, 'Keine wichtigen Termine.'))));
}
