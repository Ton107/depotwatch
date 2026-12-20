import { h, clear } from '../lib/dom.js';
import { pct, price, date, cls } from '../lib/format.js';
import { attempt, logo, card, confirmBox } from '../lib/ui.js';

const form = { query: '', symbol: '', name: '', reason: '', decision: 'beobachten' };
const DECISION = { beobachten: 'Beobachten', verworfen: 'Bewusst nicht gekauft', gekauft: 'Gekauft' };

export function render(root, s, ctx) {
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Watchlist'), h('div', { class: 'grow' }),
    h('span', { class: 'mute small' }, 'Ideen und bewusst ausgelassene Käufe. Später siehst du, ob Draußenbleiben richtig war.')));

  const res = h('div', { class: 'searchres', hidden: true });
  const q = h('input', { type: 'search', value: form.query, placeholder: 'Name, ISIN oder Ticker', 'aria-label': 'Suche', oninput: (e) => { form.query = e.target.value; } });
  const chosen = h('div', { class: 'small' }, form.symbol ? `Ausgewählt: ${form.name} (${form.symbol})` : '');
  const search = async () => {
    if (form.query.length < 2) return;
    res.hidden = false;
    clear(res).append(h('div', { class: 'mute small', style: { padding: '8px' } }, 'Suche …'));
    const list = (await attempt(() => ctx.api.searchSymbols(form.query))) || [];
    clear(res).append(...(list.length ? list.map((r) => h('button', { type: 'button', onclick: () => { form.symbol = r.symbol; form.name = r.name; res.hidden = true; chosen.textContent = `Ausgewählt: ${r.name} (${r.symbol})`; } },
      h('span', null, h('b', null, r.symbol), ' ', r.name), h('span', { class: 'mute small' }, r.exchangeName || r.exchange))) : [h('div', { class: 'mute small', style: { padding: '8px' } }, 'Nichts gefunden.')]));
  };
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });

  root.append(card('Idee hinzufügen', null, h('div', { class: 'form' },
    h('div', { class: 'actions' }, q, h('button', { class: 'btn', type: 'button', onclick: search }, 'Suchen')), res, chosen,
    h('label', { class: 'field' }, 'Warum interessant, warum (noch) nicht gekauft?', h('textarea', { value: form.reason, oninput: (e) => { form.reason = e.target.value; } })),
    h('div', { class: 'actions' },
      h('select', { 'aria-label': 'Entscheidung', onchange: (e) => { form.decision = e.target.value; } }, Object.entries(DECISION).map(([v, l]) => h('option', { value: v, selected: form.decision === v }, l))),
      h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        const sym = form.symbol || form.query.trim().toUpperCase();
        if (!sym) return;
        const ok = await attempt(() => ctx.api.watchAdd({ symbol: sym, name: form.name, reason: form.reason, decision: form.decision }), 'Zur Watchlist hinzugefügt');
        if (ok) Object.assign(form, { query: '', symbol: '', name: '', reason: '', decision: 'beobachten' });
      } }, 'Hinzufügen')))));

  if (!s.watchlist.length) { root.append(h('p', { class: 'mute' }, 'Noch keine Einträge.')); return; }
  root.append(h('section', { class: 'card flush' }, h('div', { class: 'tablewrap' }, h('table', null,
    h('thead', null, h('tr', null, h('th', null, 'Wert'), h('th', null, 'Entscheidung'), h('th', { class: 'r' }, 'Kurs'), h('th', { class: 'r' }, 'Heute'), h('th', { class: 'r' }, 'Seit Aufnahme'), h('th', null, 'Begründung'), h('th', null, ''))),
    h('tbody', null, s.watchlist.map((w) => h('tr', null,
      h('td', null, h('div', { class: 'namecell' }, logo(w), h('div', null, h('b', null, w.name), h('span', { class: 'sub' }, `${w.symbol} · seit ${date(w.addedAt)}`)))),
      h('td', null, h('select', { 'aria-label': 'Entscheidung', style: { minWidth: '190px' }, onchange: (e) => attempt(() => ctx.api.watchUpdate(w.id, { decision: e.target.value })) }, Object.entries(DECISION).map(([v, l]) => h('option', { value: v, selected: w.decision === v }, l)))),
      h('td', { class: 'r' }, price(w.price, w.currency), h('span', { class: 'sub' }, w.priceAtAdd ? `bei Aufnahme ${price(w.priceAtAdd, w.currency)}` : '')),
      h('td', { class: 'r ' + cls(w.dayPct) }, pct(w.dayPct)),
      h('td', { class: 'r ' + cls(w.sinceAddPct) }, pct(w.sinceAddPct),
        w.decision === 'verworfen' && Number.isFinite(w.sinceAddPct) ? h('span', { class: 'sub' }, w.sinceAddPct < 0 ? 'Draußenbleiben war richtig' : 'Wäre gestiegen') : null),
      h('td', { style: { maxWidth: '320px' } }, h('span', { class: 'small' }, w.reason || '–')),
      h('td', { class: 'r' }, h('button', { class: 'link small', type: 'button', onclick: async () => { if (await confirmBox('Entfernen?', `${w.name} aus der Watchlist entfernen?`, 'Entfernen', true)) attempt(() => ctx.api.watchRemove(w.id)); } }, 'Entfernen')))))))));
}
