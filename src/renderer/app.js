import { h, clear, icon } from './lib/dom.js';
import { api } from './lib/api.js';
import { money, pct, cls, ago } from './lib/format.js';
import { toast, attempt } from './lib/ui.js';
import { invalidateCharts } from './lib/chartcard.js';
import * as overview from './views/overview.js';
import * as position from './views/position.js';
import * as radar from './views/radar.js';
import * as calendar from './views/calendar.js';
import * as watchlist from './views/watchlist.js';
import * as analysis from './views/analysis.js';
import * as taxes from './views/taxes.js';
import * as journal from './views/journal.js';
import * as data from './views/data.js';
import * as settings from './views/settings.js';

const VIEWS = { overview, position, radar, calendar, watchlist, analysis, taxes, journal, data, settings };
const NAV = [
  ['overview', 'Übersicht'],
  ['radar', 'Radar'],
  ['calendar', 'Kalender'],
  ['watchlist', 'Watchlist'],
  ['analysis', 'Analyse'],
  ['taxes', 'Steuern & Erträge'],
  ['journal', 'Thesen & Journal'],
  ['data', 'Daten & Import'],
  ['settings', 'Einstellungen'],
];

const side = document.getElementById('side');
const main = document.getElementById('main');
let state = null;
let route = parseHash();
let pending = false;
let lastRender = 0;
let renderTimer = null;
let lastTxCount = -1;

function parseHash() {
  const [view, key] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
  return { view: VIEWS[view] ? view : 'overview', key: key || null };
}

export function go(view, key) {
  const hash = '#/' + view + (key ? '/' + encodeURIComponent(key) : '');
  if (location.hash === hash) { route = parseHash(); render(true); } else location.hash = hash;
}

window.addEventListener('hashchange', () => {
  route = parseHash();
  main.scrollTop = 0;
  render(true);
});

/** Don't rebuild the page while the user is typing in it. */
function editing() {
  const a = document.activeElement;
  return a && main.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'radio';
}
main.addEventListener('focusout', () => setTimeout(() => { if (pending && !editing()) render(); }, 50));

const ctx = {
  api,
  go,
  toast,
  attempt,
  get state() { return state; },
  rerender: () => render(true),
};

function render(force = false) {
  if (!state) return;
  if (!force && editing()) { pending = true; return; }
  if (!force && Date.now() - lastRender < 800) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => render(), 800);
    return;
  }
  pending = false;
  lastRender = Date.now();
  renderSide();
  const scroll = main.scrollTop;
  const view = VIEWS[route.view];
  const root = h('div', { class: 'page' });
  try {
    view.render(root, state, { ...ctx, route });
  } catch (e) {
    console.error(e);
    root.append(h('div', { class: 'notice bad' }, 'Diese Ansicht konnte nicht angezeigt werden: ' + (e.message || e)));
  }
  clear(main).append(root);
  main.scrollTop = scroll;
  document.title = `Depotwatch · ${NAV.find((n) => n[0] === route.view)?.[1] || ''}`;
}

function renderSide() {
  const s = state;
  const t = s.totals;
  const radarHits = (s.radar.items || []).filter((i) => i.status === 'betroffen').length;
  const todayEvents = (s.calendar.events || []).filter((e) => e.day === s.today && (e.importance >= 3 || e.kind === 'earnings')).length;
  const reviews = s.positions.filter((p) => p.reviewDue).length;
  const badges = { radar: radarHits ? [radarHits, ''] : null, calendar: todayEvents ? [todayEvents, 'soft'] : null, journal: reviews ? [reviews, ''] : null };
  const active = route.view === 'position' ? 'overview' : route.view;
  clear(side).append(
    h('div', { class: 'brand' }, h('img', { src: 'icon.png', alt: '' }), h('b', null, 'Depotwatch')),
    !s.empty ? h('div', { class: 'side-kpi' },
      h('div', { class: 'v' }, money(t.value, s.base, { decimals: 0 })),
      h('div', { class: 'd ' + cls(t.dayAbs) }, `${pct(t.dayPct)} · ${money(t.dayAbs, s.base, { sign: true, decimals: 0 })} heute`)) : null,
    h('nav', { class: 'menu' }, NAV.map(([v, label]) => h('button', { type: 'button', 'aria-current': v === active ? 'page' : null, onclick: () => go(v) },
      icon(v), label, badges[v] ? h('span', { class: 'badge ' + badges[v][1] }, String(badges[v][0])) : null))),
    h('div', { class: 'side-foot' },
      h('div', null, s.status.quotes.at ? `Kurse ${ago(s.status.quotes.at)}` : 'Noch keine Kurse', s.status.quotes.msg ? h('div', { class: 'down' }, s.status.quotes.msg) : null),
      h('div', null, h('button', { class: 'btn small', type: 'button', onclick: async () => { await attempt(() => api.refresh(), 'Aktualisiert'); invalidateCharts(); } }, icon('refresh'), 'Aktualisieren')),
      api.demo ? h('div', { class: 'tag warn' }, 'Demo mit erfundenen Daten') : null),
  );
}

// state from the main process
api.onState((s) => {
  if (s.transactionsCount !== lastTxCount) { invalidateCharts(); lastTxCount = s.transactionsCount; }
  state = s;
  render();
});
api.onNavigate((r) => { if (r?.view) go(r.view, r.key); });

(async () => {
  try {
    state = await api.getState();
    lastTxCount = state.transactionsCount;
    render(true);
  } catch (e) {
    clear(main).append(h('div', { class: 'notice bad' }, 'Depotwatch konnte nicht starten: ' + (e.message || e)));
  }
})();
