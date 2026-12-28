import { h } from '../lib/dom.js';
import { date, pct } from '../lib/format.js';
import { card, logo } from '../lib/ui.js';
import { journalForm, journalList } from '../lib/journal.js';
import { thesisTemplate } from '../lib/templates.js';
import { openCompany } from './company.js';
import { tradeStats, tradeLines } from '../lib/trade.js';

let filter = 'all';
let query = '';
let shownMax = 30;

export function render(root, s, ctx) {
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Thesen & Journal'), h('div', { class: 'grow' }),
    h('span', { class: 'mute small' }, 'Warum du etwas hältst, woran du merkst, dass du falsch liegst, und was du unterwegs gedacht hast.')));

  // everything that can carry a thesis or an entry: positions and watched stocks
  const held = new Set(s.positions.map((p) => p.symbol).filter(Boolean));
  const watch = s.watchlist.filter((w) => w.symbol && !held.has(w.symbol));
  const options = [...s.positions.map((p) => ({ id: p.key, name: p.name, group: 'Im Depot', stock: p.assetClass === 'STOCK' })), ...watch.map((w) => ({ id: `W:${w.symbol}`, name: w.name, group: 'Watchlist', stock: !/ETF|CRYPTO/.test(w.quoteType || '') }))];
  const names = { ...Object.fromEntries(s.instruments.map((i) => [i.key, i.name])), ...Object.fromEntries(options.map((o) => [o.id, o.name])) };
  const items = [...s.positions.map((p) => ({ id: p.key, key: p.key, name: p.name, logo: p.logo, weight: p.weight, earn: p.earnings?.reviewDue ? p.earnings.last : null, held: true })), ...watch.map((w) => ({ id: `W:${w.symbol}`, key: '', name: w.name, logo: w.logo, held: false }))]
    .map((x) => ({ ...x, t: s.theses[x.id] })).map((x) => ({ ...x, due: Boolean(x.t?.reviewDate && x.t.reviewDate <= s.today), broken: Object.values(x.t?.autoKill?.results || {}).some((r) => r.status === 'verletzt') }));
  const open = (x) => openCompany(ctx, x, 'thesis');
  const line = (x, sub, tone) => h('button', { class: 'todo-l', type: 'button', onclick: () => open(x) }, logo(x), h('span', null, h('b', null, x.name), h('span', { class: 'small ' + (tone || 'mute') }, sub)));

  const todo = [...items.filter((x) => x.broken).map((x) => line(x, 'Ein Kill-Kriterium ist eingetreten', 'down')), ...items.filter((x) => x.earn).map((x) => line(x, `Quartalszahlen vom ${date(x.earn)}: kurz einordnen`)), ...items.filter((x) => x.due).map((x) => line(x, `These prüfen, fällig seit ${date(x.t.reviewDate)}`))];
  const withT = items.filter((x) => x.t?.thesis), without = items.filter((x) => x.held && !x.t?.thesis);

  const counts = { all: s.journal.length, decision: 0, review: 0, note: 0 };
  for (const j of s.journal) counts[j.kind] = (counts[j.kind] || 0) + 1;
  const chip = (v, l) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(filter === v), onclick: () => { filter = v; ctx.rerender(); } }, `${l} (${counts[v] || 0})`);
  const q = query.trim().toLowerCase();
  const shown = s.journal.filter((j) => (filter === 'all' || j.kind === filter) && (!q || `${names[j.key] || j.key} ${j.title || ''} ${j.text}`.toLowerCase().includes(q)));

  root.append(h('div', { class: 'co-two' },
    h('div', { class: 'stack' },
      card('Neuer Eintrag', null, journalForm(s, ctx, { options })),
      card('Alle Einträge', h('div', { class: 'chips' }, chip('all', 'Alle'), chip('decision', 'Entscheidungen'), chip('review', 'Überprüfungen'), chip('note', 'Notizen')),
        s.journal.length > 5 ? h('input', { type: 'search', value: query, placeholder: 'Einträge durchsuchen', 'aria-label': 'Einträge durchsuchen', class: 'j-find', onchange: (e) => { query = e.target.value; ctx.rerender(); }, onkeydown: (e) => { if (e.key === 'Enter') { query = e.target.value; ctx.rerender(); } } }) : null,
        shown.length ? journalList(shown.slice(0, shownMax), ctx, names) : h('p', { class: 'mute small' }, s.journal.length ? 'Kein Eintrag passt dazu.' : 'Noch keine Einträge.'),
        shown.length > shownMax ? h('button', { class: 'btn small', type: 'button', onclick: () => { shownMax += 50; ctx.rerender(); } }, `Ältere anzeigen (${shown.length - shownMax})`) : null)),
    h('div', { class: 'stack' },
      s.trades.list.length ? card('Swing-Trades', null, h('div', { class: 'stack tight' }, tradeLines(s, ctx, s.trades.list.filter((t) => t.status !== 'closed')), tradeStats(s))) : null,
      card(`Zu tun (${todo.length})`, null, todo.length ? h('div', { class: 'todo-list' }, todo) : h('p', { class: 'mute small' }, 'Nichts fällig.')),
      card(`Deine Thesen (${withT.length})`, null, withT.length ? h('div', { class: 'todo-list' }, withT.map((x) => line(x, [thesisTemplate(x.t.type)?.name, '★'.repeat(x.t.conviction || 0), x.t.lastOutcome ? `zuletzt ${x.t.lastOutcome}` : null, x.t.reviewDate ? `prüfen am ${date(x.t.reviewDate)}` : null, x.held ? null : 'Watchlist'].filter(Boolean).join(' · ')))) : h('p', { class: 'mute small' }, 'Öffne eine Aktie und schreib unter „These & Journal“ auf, warum du sie hältst.')),
      without.length ? card(`Ohne These (${without.length})`, null, h('div', { class: 'todo-list' }, without.map((x) => line(x, `${pct(x.weight, { sign: false, decimals: 1 })} des Depots`)))) : null)));
}
