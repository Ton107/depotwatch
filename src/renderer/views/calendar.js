import { h } from '../lib/dom.js';
import { dayName, relDay, daysUntil, date, money, big } from '../lib/format.js';
import { attempt, spinner, card, seg } from '../lib/ui.js';

const open = new Set();
let filter = 'all';      // all | important | top | earn | r:<region>
let view = 'list';       // list | month
let month = '';          // YYYY-MM shown in the month view
let picked = '';         // day picked in the month view
const REGION = { US: 'USA', EU: 'Eurozone', DE: 'Deutschland', JP: 'Japan', UK: 'Großbritannien', CN: 'China', CH: 'Schweiz', CA: 'Kanada', Unternehmen: 'Quartalszahlen' };
const TOP_NAMES = { fed: 'Fed', ezb: 'EZB', boj: 'BoJ', boe: 'BoE', snb: 'SNB', cpi: 'US-Inflation', nfp: 'US-Arbeitsmarkt' };
const WEEK = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const pad = (n) => String(n).padStart(2, '0');
const level = () => (filter === 'top' || filter === 'important' ? filter : 'all');

function matches(e) {
  if (filter === 'all') return true;
  if (filter === 'important') return e.importance >= 3;
  if (filter === 'top') return e.top;
  if (filter === 'earn') return e.kind === 'earnings';
  return e.region === filter.slice(2);
}

/** Google Calendar "new event" link with the event prefilled. */
function googleUrl(e) {
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const dates = e.time
    ? `${stamp(e.ts)}/${stamp(e.ts + 30 * 60e3)}`
    : `${e.day.replace(/-/g, '')}/${new Date(Date.parse(e.day + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10).replace(/-/g, '')}`;
  const details = [e.forecast && `Prognose: ${e.forecast}`, e.previous && `Zuvor: ${e.previous}`, e.note, 'Aus Depotwatch'].filter(Boolean).join('\n');
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${dates}&details=${encodeURIComponent(details.slice(0, 1200))}`;
}

function addButtons(e, ctx) {
  const stop = (fn) => (ev) => { ev.stopPropagation(); fn(); };
  return h('div', { class: 'actions cal-add' },
    h('button', { class: 'btn small', type: 'button', onclick: stop(() => attempt(() => ctx.api.addToCalendar(e.id), 'An deinen Kalender übergeben')) }, 'Zum eigenen Kalender hinzufügen'),
    h('button', { class: 'link small', type: 'button', onclick: stop(() => ctx.api.openExternal(googleUrl(e))) }, 'In Google Kalender'));
}

function eventItem(e, s, ctx) {
  const isOpen = open.has(e.id);
  const toggle = () => { isOpen ? open.delete(e.id) : open.add(e.id); ctx.rerender(); };
  return h('div', { class: 'item click', tabindex: 0, onclick: toggle, onkeydown: (ev) => { if (ev.key === 'Enter') toggle(); } },
    h('span', { class: 'mute small', style: { width: '44px', fontVariantNumeric: 'tabular-nums' } }, e.time || '–'),
    h('div', { class: 'namecell' },
      h('span', { class: 'imp' + (e.importance >= 3 ? ' hi' : ''), 'aria-label': `Wichtigkeit ${e.importance} von 3` }, [1, 2, 3].map((k) => h('i', { class: k <= e.importance ? 'on' : '' }))),
      h('span', { class: 'title' }, e.title),
      e.top ? h('span', { class: 'top-tag', title: e.topWhy || '' }, 'Top') : null),
    h('span', { class: 'tag' + (e.kind === 'earnings' ? (e.watch ? '' : ' good') : '') }, e.kind === 'earnings' ? (e.watch ? 'Watchlist' : 'Depot') + (e.manual ? ' ✎' : '') : REGION[e.region] || e.region),
    e.kind === 'earnings'
      ? h('div', { class: 'meta' }, [
        e.top && e.topWhy,
        (Number.isFinite(e.epsEst) || Number.isFinite(e.revEst)) && ['Erwartung:', Number.isFinite(e.epsEst) && `Gewinn je Aktie ${money(e.epsEst, e.currency)}`, Number.isFinite(e.revEst) && `Umsatz ${big(e.revEst, e.currency)}`].filter(Boolean).join(' '),
      ].filter(Boolean).join(' · ') || null)
      : isOpen || e.note ? h('div', { class: 'meta' }, [e.forecast && `Prognose ${e.forecast}`, e.previous && `zuvor ${e.previous}`].filter(Boolean).join(' · ')) : null,
    isOpen ? h('div', { class: 'body' },
      e.kind === 'earnings'
        ? h('div', { class: 'actions' }, e.key ? h('button', { class: 'btn small', type: 'button', onclick: (ev) => { ev.stopPropagation(); ctx.go('position', e.key); } }, 'Zur Position') : h('button', { class: 'btn small', type: 'button', onclick: (ev) => { ev.stopPropagation(); ctx.go('watchlist'); } }, 'Zur Watchlist'),
          h('span', { class: 'mute small' }, e.manual ? 'Von dir eingetragener Termin.' : 'Nach den Zahlen erinnert dich Depotwatch an ein kurzes Review deiner These.'))
        : e.note ? h('p', null, e.note) : h('p', { class: 'mute small' }, s.hasApiKey ? 'Keine Notiz.' : 'Mit einem Claude-API-Key schreibt Depotwatch zu jedem Termin, wie er auf Märkte und deine Positionen wirken kann.'),
      addButtons(e, ctx)) : null);
}

function listView(shown, s, ctx, c) {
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
    list.append(eventItem(e, s, ctx));
  }
  return h('section', { class: 'card flush', style: { maxHeight: 'none' } }, body);
}

function monthView(shown, s, ctx) {
  if (!month) month = s.today.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const offset = (first.getDay() + 6) % 7; // Monday first
  const daysIn = new Date(y, m, 0).getDate();
  const byDay = {};
  for (const e of shown) (byDay[e.day] ||= []).push(e);
  const shift = (d) => { const t = new Date(y, m - 1 + d, 1); month = `${t.getFullYear()}-${pad(t.getMonth() + 1)}`; picked = ''; ctx.rerender(); };
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push(h('div', { class: 'mcell empty' }));
  for (let d = 1; d <= daysIn; d++) {
    const day = `${month}-${pad(d)}`;
    const evs = byDay[day] || [];
    const past = day < s.today;
    cells.push(h('button', {
      type: 'button',
      class: 'mcell' + (day === s.today ? ' today' : '') + (day === picked ? ' on' : '') + (past ? ' past' : ''),
      'aria-label': `${dayName(day)}: ${evs.length} Termine`,
      onclick: () => { picked = picked === day ? '' : day; ctx.rerender(); },
    },
    h('span', { class: 'mnum' }, String(d)),
    evs.slice(0, 3).map((e) => h('span', { class: 'mev' + (e.top ? ' top' : e.importance >= 3 ? ' hi' : '') + (e.kind === 'earnings' ? ' earn' : ''), title: e.title }, e.time ? h('b', null, e.time + ' ') : null, e.title)),
    evs.length > 3 ? h('span', { class: 'mmore' }, `+${evs.length - 3} weitere`) : null));
  }
  const grid = h('div', { class: 'mgrid' }, WEEK.map((w) => h('div', { class: 'mhead' }, w)), cells);
  const detail = picked
    ? h('section', { class: 'card flush', style: { maxHeight: 'none', marginTop: '12px' } },
      h('div', { class: 'day-head' + (picked === s.today ? ' today' : '') }, h('span', null, dayName(picked)), h('span', { class: 'mute small' }, relDay(picked))),
      (byDay[picked] || []).length ? h('div', { class: 'list' }, byDay[picked].map((e) => eventItem(e, s, ctx))) : h('p', { class: 'mute', style: { padding: '14px 18px' } }, 'Keine Termine an diesem Tag.'))
    : h('p', { class: 'mute small', style: { marginTop: '10px' } }, 'Tippe auf einen Tag, um seine Termine zu sehen.');
  return h('div', null,
    h('section', { class: 'card' },
      h('header', null,
        h('button', { class: 'btn small', type: 'button', 'aria-label': 'Voriger Monat', onclick: () => shift(-1) }, '‹'),
        h('h2', { style: { flex: '1', textAlign: 'center' } }, `${MONTHS[m - 1]} ${y}`),
        h('button', { class: 'btn small', type: 'button', 'aria-label': 'Nächster Monat', onclick: () => shift(1) }, '›')),
      grid,
      h('div', { class: 'mlegend small mute' }, h('span', { class: 'mev top' }, 'Top'), h('span', { class: 'mev hi' }, 'wichtig'), h('span', { class: 'mev earn' }, 'Quartalszahlen'), h('span', { class: 'mev' }, 'sonstige'))),
    detail);
}

export function render(root, s, ctx) {
  const c = s.calendar;
  const top = (s.settings.calendar.top || ['fed', 'ezb', 'boj']).map((k) => TOP_NAMES[k] || k);
  const shown = c.events.filter(matches);
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Kalender'), h('div', { class: 'grow' }),
    h('span', { class: 'mute small' }, c.fetched ? `Stand ${date(c.fetched)}` : 'noch nicht geladen'),
    seg([['list', 'Liste'], ['month', 'Monat']], view, (v) => { view = v; ctx.rerender(); }, 'Ansicht'),
    h('button', { class: 'btn', type: 'button', disabled: !shown.length, title: 'Exportiert die Termine des gewählten Filters', onclick: () => attempt(() => ctx.api.exportIcs({ level: level() }), 'Kalenderdatei gespeichert') }, 'Als .ics exportieren'),
    h('button', { class: 'btn primary', type: 'button', disabled: c.running, onclick: () => attempt(() => ctx.api.runCalendar()) }, c.running ? [spinner(), ' lädt'] : 'Aktualisieren')));
  if (c.msg) root.append(h('div', { class: 'notice ' + (/fehlgeschlagen|Keine Termine/.test(c.msg) ? 'bad' : 'info') }, c.msg));

  const n = c.next;
  if (n && view === 'list') {
    const d = daysUntil(n.day);
    root.append(h('section', { class: 'card', style: { display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: '8px 22px', alignItems: 'center' } },
      h('div', null, h('div', { class: 'countdown' }, d <= 0 ? 'Heute' : d === 1 ? '1 Tag' : `${d} Tage`), h('div', { class: 'mute small' }, d <= 0 && n.time ? `um ${n.time} Uhr` : 'bis zum nächsten wichtigen Termin')),
      h('div', null, h('h2', null, n.title), h('div', { class: 'mute small' }, `${dayName(n.day)}${n.time ? ', ' + n.time + ' Uhr' : ''} · ${REGION[n.region] || n.region}`),
        n.note ? h('p', { style: { marginTop: '6px' } }, n.note) : null)));
  }

  const regions = [...new Set(c.events.map((e) => e.region))];
  const chip = (v, l, title) => h('button', { class: 'chip', type: 'button', title: title || '', 'aria-pressed': String(filter === v), onclick: () => { filter = v; ctx.rerender(); } }, l);
  root.append(h('div', { class: 'chips' },
    chip('all', 'Alle'), chip('important', 'Wichtig', 'Alle Termine mit drei Punkten'), chip('top', 'Nur Top', 'Nur die Termine, die du in den Einstellungen als Top festgelegt hast'),
    chip('earn', 'Quartalszahlen'), regions.filter((r) => r !== 'Unternehmen').map((r) => chip('r:' + r, REGION[r] || r))));
  if (filter === 'top') {
    root.append(h('p', { class: 'small mute' },
      `Top: Zinsentscheide bzw. Daten von ${top.join(', ')} und Quartalszahlen deiner Positionen ab ${s.settings.calendar.topEarningsWeight ?? 5} % Depotanteil. `,
      h('button', { class: 'link small', type: 'button', onclick: () => ctx.go('settings') }, 'Ändern')));
  }

  root.append(view === 'month' ? monthView(shown, s, ctx) : listView(shown, s, ctx, c));
  root.append(h('p', { class: 'mute small' }, [c.diag && !/Quartalszahlen/.test(c.diag) ? c.diag : c.diag?.split(' · ').filter((x) => !/Quartalszahlen|TradingView \d|Yahoo \d/.test(x)).join(' · '), s.earnings?.diag].filter(Boolean).join(' · ') || 'Makro-Termine: TradingView (30 Tage), Ersatz Forex Factory. Quartalszahlen: TradingView, Ersatz Yahoo Finance.'));
  if (s.settings.calendar.focus) root.append(card(null, null, h('p', { class: 'small mute' }, 'Dein Fokus für die Einordnung: ', s.settings.calendar.focus, ' ', h('button', { class: 'link small', type: 'button', onclick: () => ctx.go('settings') }, 'ändern'))));
}
