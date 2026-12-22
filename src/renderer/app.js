import { h, clear, icon } from './lib/dom.js';
import { api } from './lib/api.js';
import { money, pct, cls, ago } from './lib/format.js';
import { toast, attempt } from './lib/ui.js';
import { updateButton } from './lib/update.js';
import { invalidateCharts } from './lib/chartcard.js';
import { openPalette } from './lib/palette.js';
import * as overview from './views/overview.js';
import * as position from './views/position.js';
import * as radar from './views/radar.js';
import * as calendar from './views/calendar.js';
import * as watchlist from './views/watchlist.js';
import * as analysis from './views/analysis.js';
import * as allocation from './views/allocation.js';
import * as taxes from './views/taxes.js';
import * as journal from './views/journal.js';
import * as data from './views/data.js';
import * as settings from './views/settings.js';
import * as week from './views/week.js';
import * as setup from './views/setup.js';
import * as report from './views/report.js';

const VIEWS = { overview, position, radar, calendar, watchlist, analysis, allocation, taxes, journal, data, settings, week, setup, report };
const NAV = [
  ['overview', 'Übersicht'],
  ['week', 'Wochenrückblick'],
  ['analysis', 'Analyse'],
  ['allocation', 'Zielaufteilung'],
  ['taxes', 'Steuern & Erträge'],
  ['radar', 'Radar'],
  ['calendar', 'Kalender'],
  ['watchlist', 'Watchlist'],
  ['journal', 'Thesen & Journal'],
  ['data', 'Daten & Import'],
  ['settings', 'Einstellungen'],
];
/** Section headings in the sidebar, before the page they start with. */
const NAV_GROUPS = { analysis: 'Depot', radar: 'Beobachten', journal: 'Entscheiden', data: 'Verwaltung' };
const TITLES = { ...Object.fromEntries(NAV), position: 'Position', setup: 'Einrichtung', report: 'Jahresbericht' };

const side = document.getElementById('side');
const main = document.getElementById('main');
let state = null;
let meta = null;
let route = parseHash();
let pending = false;
let lastRender = 0;
let renderTimer = null;
let lastCharts = '';
let setupShown = false;
const PRINT = /[?&]print=1/.test(location.hash);
if (PRINT) document.body.classList.add('print');

function parseHash() {
  const raw = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('?')[0];
  const [view, key] = raw.split('/');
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
  print: PRINT,
  get state() { return state; },
  get meta() { return meta; },
  rerender: () => render(true),
};

function render(force = false) {
  if (!state) return;
  if (!force && editing()) { pending = true; return; }
  if (!force && document.getElementById('dialog')?.open) { pending = true; return; }
  if (!force && Date.now() - lastRender < 800) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => render(), 800);
    return;
  }
  // first start: the setup assistant, once per session (it can be skipped)
  if (!PRINT && !state.settings.setupDone && !setupShown && route.view !== 'setup') {
    setupShown = true;
    go('setup');
    return;
  }
  if (route.view === 'setup') setupShown = true;
  pending = false;
  lastRender = Date.now();
  if (!PRINT) renderSide();
  const scroll = main.scrollTop;
  const view = VIEWS[route.view];
  const root = h('div', { class: 'page' + (route.view === 'setup' ? ' narrow' : '') });
  try {
    view.render(root, state, { ...ctx, route });
  } catch (e) {
    console.error(e);
    root.append(h('div', { class: 'notice bad' }, 'Diese Ansicht konnte nicht angezeigt werden: ' + (e.message || e)));
  }
  clear(main).append(root);
  main.scrollTop = scroll;
  document.title = `Depotwatch · ${TITLES[route.view] || ''}`;
}

function renderSide() {
  const s = state;
  const t = s.totals;
  const radarHits = (s.radar.items || []).filter((i) => i.status === 'betroffen').length;
  const todayEvents = (s.calendar.events || []).filter((e) => e.day === s.today && (e.importance >= 3 || (e.kind === 'earnings' && !e.watch))).length;
  const reviews = (s.reviews?.thesis || 0) + (s.reviews?.earnings || 0);
  const outside = s.allocation?.outside || 0;
  const badges = {
    radar: radarHits ? [radarHits, ''] : null,
    calendar: todayEvents ? [todayEvents, 'soft'] : null,
    journal: reviews ? [reviews, ''] : null,
    allocation: outside ? [outside, 'soft'] : null,
  };
  const active = route.view === 'position' ? 'overview' : route.view;
  clear(side).append(
    h('div', { class: 'brand' }, h('img', { src: 'icon.png', alt: '' }), h('b', null, 'Depotwatch')),
    !s.empty ? h('div', { class: 'side-kpi' },
      h('div', { class: 'v' }, money(t.value, s.base, { decimals: 0 })),
      h('div', { class: 'd ' + cls(t.dayAbs) }, `${pct(t.dayPct)} · ${money(t.dayAbs, s.base, { sign: true, decimals: 0 })} heute`)) : null,
    h('button', { class: 'search-btn', type: 'button', onclick: () => openPalette(ctx, NAV) }, icon('search'), h('span', null, 'Suchen'), h('span', { class: 'kbd' }, api.platform === 'darwin' ? '⌘K' : 'Strg K')),
    h('nav', { class: 'menu' }, NAV.map(([v, label]) => [
      NAV_GROUPS[v] ? h('div', { class: 'menu-group' }, NAV_GROUPS[v]) : null,
      h('button', { type: 'button', 'aria-current': v === active ? 'page' : null, onclick: () => go(v) },
        icon(v), label, badges[v] ? h('span', { class: 'badge ' + badges[v][1] }, String(badges[v][0])) : null)])),
    h('div', { class: 'side-foot' },
      h('div', null, s.status.quotes.at ? `Kurse ${ago(s.status.quotes.at)}` : 'Noch keine Kurse', s.status.quotes.msg ? h('div', { class: 'down' }, s.status.quotes.msg) : null),
      h('div', null, h('button', { class: 'btn small', type: 'button', onclick: async () => { await attempt(() => api.refresh(), 'Aktualisiert'); invalidateCharts(); } }, icon('refresh'), 'Aktualisieren')),
      updateButton(s, ctx),
      api.demo ? h('div', { class: 'tag warn' }, 'Demo mit erfundenen Daten') : null),
  );
}

// keyboard: ⌘K / Ctrl+K quick search, ⌘1–⌘9 pages
window.addEventListener('keydown', (e) => {
  if (PRINT || !state) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(ctx, NAV); return; }
  if (mod && /^[1-9]$/.test(e.key) && !e.altKey && !e.shiftKey) {
    const n = NAV[Number(e.key) - 1];
    if (n) { e.preventDefault(); go(n[0]); }
  }
});

// state from the main process
api.onState((s) => {
  // charts of another account, currency or index are never shown
  const chartsFor = [s.transactionsCount, s.settings.account, s.base, s.settings.benchmark?.symbol].join('|');
  if (chartsFor !== lastCharts) { invalidateCharts(); lastCharts = chartsFor; }
  state = s;
  render();
});
api.onNavigate((r) => { if (r?.view) go(r.view, r.key); });
document.getElementById('dialog')?.addEventListener('close', () => { if (pending) setTimeout(() => render(true), 30); });

(async () => {
  try {
    [state, meta] = await Promise.all([api.getState(), api.meta().catch(() => null)]);
    lastCharts = '';
    render(true);
  } catch (e) {
    clear(main).append(h('div', { class: 'notice bad' }, 'Depotwatch konnte nicht starten: ' + (e.message || e)));
  }
})();
