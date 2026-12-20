import { h } from '../lib/dom.js';
import { dayName, relDay, daysUntil, date, money, big } from '../lib/format.js';
import { attempt, spinner, card } from '../lib/ui.js';

const open = new Set();
let filter = 'all';
const REGION = { US: 'USA', EU: 'Eurozone', DE: 'Deutschland', JP: 'Japan', UK: 'Großbritannien', CN: 'China', CH: 'Schweiz', CA: 'Kanada', Unternehmen: 'Quartalszahlen' };

export function render(root, s, ctx) {
  const c = s.calendar;
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Kalender'), h('div', { class: 'grow' }),
    h('span', { class: 'mute small' }, c.fetched ? `Stand ${date(c.fetched)}` : 'noch nicht geladen'),
    h('button', { class: 'btn', type: 'button', disabled: !c.events.length, onclick: () => attempt(() => ctx.api.exportIcs({ onlyImportant: false }), 'Kalenderdatei gespeichert') }, 'Als .ics exportieren'),
    h('button', { class: 'btn primary', type: 'button', disabled: c.running, onclick: () => attempt(() => ctx.api.runCalendar()) }, c.running ? [spinner(), ' lädt'] : 'Aktualisieren')));
  if (c.msg) root.append(h('div', { class: 'notice ' + (/fehlgeschlagen|Keine Termine/.test(c.msg) ? 'bad' : 'info') }, c.msg));

  const n = c.next;
  if (n) {
    const d = daysUntil(n.day);
    root.append(h('section', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: '8px 22px', alignItems: 'center' } },
      h('div', null, h('div', { class: 'countdown' }, d <= 0 ? 'Heute' : d === 1 ? '1 Tag' : `${d} Tage`), h('div', { class: 'mute small' }, d <= 0 && n.time ? `um ${n.time} Uhr` : 'bis zum nächsten wichtigen Termin')),
      h('div', null, h('h2', null, n.title), h('div', { class: 'mute small' }, `${dayName(n.day)}${n.time ? ', ' + n.time + ' Uhr' : ''} · ${REGION[n.region] || n.region}`),
        n.note ? h('p', { style: { marginTop: '6px' } }, n.note) : null)));
  }

  const regions = [...new Set(c.events.map((e) => e.region))];
  const chip = (v, l) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(filter === v), onclick: () => { filter = v; ctx.rerender(); } }, l);
  root.append(h('div', { class: 'chips' }, chip('all', 'Alle'), chip('hot', 'Nur wichtige'), chip('earn', 'Quartalszahlen'), regions.filter((r) => r !== 'Unternehmen').map((r) => chip('r:' + r, REGION[r] || r))));

  const shown = c.events.filter((e) => filter === 'all' || (filter === 'hot' ? e.importance >= 3 : filter === 'earn' ? e.kind === 'earnings' : e.region === filter.slice(2)));
  const body = h('div', null);
  if (!shown.length) body.append(h('p', { class: 'mute', style: { padding: '18px' } }, c.fetched ? 'Keine Termine in diesem Filter.' : 'Tippe auf „Aktualisieren“.'));
  let cur = null;
  let list = null;
  for (const e of shown) {
    if (e.day !== cur) {
      cur = e.day;
      body.append(h('div', { class: 'day-head' + (e.day === s.today ? ' today' : '') }, h('span', null, dayName(e.day)), h('span', { class: 'mute small' }, relDay(e.day))));
      list = h('div', { class: 'list' });
      body.append(list);
    }
    const isOpen = open.has(e.id);
    list.append(h('div', { class: 'item click', tabindex: 0, onclick: () => { isOpen ? open.delete(e.id) : open.add(e.id); ctx.rerender(); }, onkeydown: (ev) => { if (ev.key === 'Enter') { isOpen ? open.delete(e.id) : open.add(e.id); ctx.rerender(); } } },
      h('span', { class: 'mute small', style: { width: '44px', fontVariantNumeric: 'tabular-nums' } }, e.time || '–'),
      h('div', { class: 'namecell' }, h('span', { class: 'imp' + (e.importance >= 3 ? ' hi' : ''), 'aria-label': `Wichtigkeit ${e.importance} von 3` }, [1, 2, 3].map((k) => h('i', { class: k <= e.importance ? 'on' : '' }))), h('span', { class: 'title' }, e.title)),
      h('span', { class: 'tag' + (e.kind === 'earnings' ? (e.watch ? '' : ' good') : '') }, e.kind === 'earnings' ? (e.watch ? 'Watchlist' : 'Depot') + (e.manual ? ' ✎' : '') : REGION[e.region] || e.region),
      e.kind === 'earnings'
        ? (Number.isFinite(e.epsEst) || Number.isFinite(e.revEst) ? h('div', { class: 'meta' }, ['Erwartung:', Number.isFinite(e.epsEst) && `Gewinn je Aktie ${money(e.epsEst, e.currency)}`, Number.isFinite(e.revEst) && `Umsatz ${big(e.revEst, e.currency)}`].filter(Boolean).join(' ')) : null)
        : isOpen || e.note ? h('div', { class: 'meta' }, [e.forecast && `Prognose ${e.forecast}`, e.previous && `zuvor ${e.previous}`].filter(Boolean).join(' · ')) : null,
      isOpen ? h('div', { class: 'body' },
        e.kind === 'earnings'
          ? h('div', { class: 'actions' }, e.key ? h('button', { class: 'btn small', type: 'button', onclick: (ev) => { ev.stopPropagation(); ctx.go('position', e.key); } }, 'Zur Position') : h('button', { class: 'btn small', type: 'button', onclick: (ev) => { ev.stopPropagation(); ctx.go('watchlist'); } }, 'Zur Watchlist'),
            h('span', { class: 'mute small' }, e.manual ? 'Von dir eingetragener Termin.' : 'Nach den Zahlen erinnert dich Depotwatch an ein kurzes Review deiner These.'))
          : e.note ? h('p', null, e.note) : h('p', { class: 'mute small' }, s.hasApiKey ? 'Keine Notiz.' : 'Mit einem Claude-API-Key schreibt Depotwatch zu jedem Termin, wie er auf Märkte und deine Positionen wirken kann.')) : null));
  }
  root.append(h('section', { class: 'card flush', style: { maxHeight: 'none' } }, body));
  root.append(h('p', { class: 'mute small' }, [c.diag && !/Quartalszahlen/.test(c.diag) ? c.diag : c.diag?.split(' · ').filter((x) => !/Quartalszahlen|TradingView \d|Yahoo \d/.test(x)).join(' · '), s.earnings?.diag].filter(Boolean).join(' · ') || 'Makro-Termine: TradingView (30 Tage), Ersatz Forex Factory. Quartalszahlen: TradingView, Ersatz Yahoo Finance.'));
  if (s.settings.calendar.focus) root.append(card(null, null, h('p', { class: 'small mute' }, 'Dein Fokus für die Einordnung: ', s.settings.calendar.focus, ' ', h('button', { class: 'link small', type: 'button', onclick: () => ctx.go('settings') }, 'ändern'))));
}
