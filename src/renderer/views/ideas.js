import { h } from '../lib/dom.js';
import { keysOf } from '../lib/api.js';
import { pct, cls, isNum, ago } from '../lib/format.js';
import { card, attempt, spinner, progress } from '../lib/ui.js';
import { show, figure } from '../lib/figures.js';
import { openCompany } from './company.js';

/** Finding stocks: a rough search over whole markets, then the accounts of the best hits against the own criteria. */
const st = { info: null, busy: false, q: { preset: 'abverkauft', market: 'us', sector: '', minCap: '', count: 12 }, at: 0 };
const COLS = ['fromHigh', 'peForward', 'revenueGrowth', 'operatingMargin', 'roic', 'fcfYield', 'leverage'];

export function render(root, s, ctx) {
  const job = s.status.ideas;
  if (st.keys !== keysOf(s)) { st.keys = keysOf(s); st.at = 0; }
  if (!st.busy && (!st.info || (st.info.status?.running && !job?.running) || Date.now() - st.at > 10 * 60e3)) {
    st.busy = true;
    ctx.api.ideasInfo().then((i) => { const first = !st.info; st.info = i; if (first && i.last) Object.assign(st.q, { ...i.last.query, minCap: '' }); }).catch(() => {}).finally(() => { st.busy = false; st.at = Date.now(); ctx.rerender(); });
  }
  const i = st.info;
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Ideen'), h('div', { class: 'grow' }), h('span', { class: 'mute small' }, 'Tausende Aktien grob gefiltert, die besten Treffer mit allen Zahlen gegen deine Kriterien geprüft.')));
  if (!i) { root.append(h('div', { class: 'card co-wait' }, spinner())); return; }
  if (!i.hasEodhd) { root.append(card('Aktien suchen', null, h('p', null, 'Die Suche läuft über EODHD. Trag dort deinen Key ein, dann durchsucht Depotwatch den US-Markt, Deutschland oder ganz Europa.'), h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.go('settings') }, 'Key eintragen'))); return; }
  const q = st.q, run = async () => { const r = await attempt(() => ctx.api.ideasSearch({ ...q, minCap: Number(q.minCap) || undefined })); if (r) st.info = { ...st.info, last: r }; ctx.rerender(); };
  const pick = (label, key, list) => h('label', { class: 'field' }, label, h('select', { onchange: (e) => { q[key] = key === 'count' ? Number(e.target.value) : e.target.value; } }, list.map(([v, l]) => h('option', { value: v, selected: String(q[key]) === String(v) }, l))));
  root.append(card('Wonach suchst du?', null,
    h('div', { class: 'presets' }, i.presets.map((p) => h('button', { type: 'button', class: 'preset' + (q.preset === p.id ? ' on' : ''), 'aria-pressed': String(q.preset === p.id), onclick: () => { q.preset = p.id; ctx.rerender(); } }, h('b', null, p.label), h('span', null, p.text)))),
    h('div', { class: 'form-row' }, pick('Markt', 'market', i.markets.map((m) => [m.id, m.label])), pick('Branche', 'sector', [['', 'Alle Branchen'], ...i.sectors.map((x) => [x.id, x.label])]), pick('Mindestgröße', 'minCap', [['', 'große Unternehmen'], ['1', 'ab 1 Mrd.'], ['5', 'ab 5 Mrd.'], ['20', 'ab 20 Mrd.'], ['100', 'ab 100 Mrd.']]), pick('Genau prüfen', 'count', [[6, '6 Treffer'], [12, '12 Treffer'], [20, '20 Treffer'], [30, '30 Treffer']])),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', disabled: job?.running, onclick: run }, job?.running ? [spinner(), ' sucht …'] : 'Suchen'), h('span', { class: 'mute small' }, 'Die Treffer werden gegen deine Kriterien geprüft. ', h('button', { class: 'link small', type: 'button', onclick: () => ctx.go('companies') }, 'Kriterien ändern'))),
    job?.running && job.total ? h('div', { class: 'co-load' }, h('div', { class: 'split small' }, h('span', null, 'Geschäftszahlen werden geprüft'), h('span', { class: 'num mute' }, `${job.done} von ${job.total}`)), progress((job.done / job.total) * 100)) : null));

  const r = i.last;
  if (!r) return;
  const P = i.presets.find((p) => p.id === r.query.preset);
  const move = { rutsch: ['week', '5 Tage'], heute: ['day', 'Heute'] }[r.query.preset];
  if (!r.rows.length) { root.append(card(P?.label || 'Treffer', null, h('p', { class: 'mute' }, 'Mit diesen Einstellungen gibt es gerade keinen Treffer. Versuch eine kleinere Mindestgröße oder einen anderen Markt.'))); return; }
  root.append(h('section', { class: 'card flush' }, h('header', null, h('h2', null, P?.label || 'Treffer'), h('div', { class: 'grow' }), h('span', { class: 'mute small' }, `${r.rows.length} von ${r.found} Treffern geprüft, ${ago(r.at)}`)),
    h('div', { class: 'tablewrap' }, h('table', { class: 'cmp' }, h('thead', null, h('tr', null, h('th', null, 'Aktie'), h('th', { class: 'r' }, 'Kriterien'), h('th', { class: 'r' }, 'Check'), move ? h('th', { class: 'r' }, move[1]) : null, COLS.map((k) => h('th', { class: 'r', title: figure(k).label }, figure(k).short)), h('th', null, ''))),
      h('tbody', null, r.rows.map((x) => { const watched = x.watched || s.watchlist.some((w) => w.symbol === x.symbol); return h('tr', { class: 'click', onclick: (e) => { if (!e.target.closest('button')) openCompany(ctx, { id: x.id, key: x.held ? x.id : '' }); } },
        h('td', null, h('button', { class: 'link name', type: 'button', onclick: () => openCompany(ctx, { id: x.id, key: x.held ? x.id : '' }) }, h('b', null, x.name)), h('span', { class: 'sub' }, [x.symbol, x.held ? 'im Depot' : ''].filter(Boolean).join(' · '))),
        x.missing ? h('td', { colspan: COLS.length + (move ? 3 : 2), class: 'mute small' }, x.error || 'keine Zahlen') : [
          h('td', { class: 'r', title: x.criteria.failed.length ? 'Nicht erfüllt: ' + x.criteria.failed.join(', ') : 'Alle erfüllt' }, h('span', { class: 'dots' }, Array.from({ length: x.criteria.known }, (_, k) => h('i', { class: k < x.criteria.pass ? 'on' : '' }))), h('span', { class: 'sub num' }, `${x.criteria.pass} von ${x.criteria.known}`)),
          h('td', { class: 'r num' }, `${x.check.good} von ${x.check.total}`), move ? h('td', { class: 'r num ' + cls(x[move[0]]) }, isNum(x[move[0]]) ? pct(x[move[0]], { decimals: 1 }) : '–') : null,
          COLS.map((k) => h('td', { class: 'r num' }, k === 'leverage' && x.figures.leverage < 0 ? 'Nettokasse' : show(k, x.figures[k], { currency: x.currency, quote: x.quote })))],
        h('td', { class: 'r' }, x.held || watched ? h('span', { class: 'mute small' }, watched ? 'beobachtet' : '') : h('button', { class: 'btn small', type: 'button', onclick: () => attempt(() => ctx.api.watchAdd({ symbol: x.symbol, name: x.name, decision: 'beobachten', reason: `Aus der Suche „${P?.label || ''}“` }), 'Auf der Watchlist') }, 'Beobachten'))); })))),
    h('p', { class: 'mute small co-tfoot' }, 'Ein Treffer ist keine Empfehlung. Sieh dir an, warum die Aktie gefallen ist, bevor du über einen Kauf nachdenkst.')));
}
