import { h } from '../lib/dom.js';
import { pct, price, date, cls } from '../lib/format.js';
import { attempt, logo, card, confirmBox, modal, seg } from '../lib/ui.js';
import { WATCH_TEMPLATE } from '../lib/templates.js';
import { securityPicker } from '../lib/picker.js';
import { decisionModal, planModal, planCard } from './position.js';
import { openCompany } from './company.js';
import { watchFigures } from './companies.js';
import { tradeLines } from '../lib/trade.js';

const form = { query: '', symbol: '', name: '', isin: '', pick: null, quote: null, reason: '', decision: 'beobachten', target: '' };
let mode = 'prices';
const DECISION = { beobachten: 'Beobachten', verworfen: 'Bewusst nicht gekauft', gekauft: 'Gekauft' };

export function render(root, s, ctx) {
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Watchlist'), h('div', { class: 'grow' }),
    h('span', { class: 'mute small' }, 'Ideen und bewusst ausgelassene Käufe. Später siehst du, ob Draußenbleiben richtig war.')));

  const chosen = form.pick
    ? h('div', { class: 'picked' }, logo(form.pick),
      h('div', null, h('b', null, form.pick.name), h('span', { class: 'sub' }, [form.pick.isin, form.pick.wkn && `WKN ${form.pick.wkn}`, form.pick.symbol].filter(Boolean).join(' · '))),
      h('div', { class: 'grow' }),
      form.quote ? h('span', { class: 'small' }, 'Kurs ', h('b', null, price(form.quote.price, form.quote.currency))) : null,
      h('button', { class: 'link small', type: 'button', onclick: () => { Object.assign(form, { pick: null, quote: null, symbol: '', name: '', isin: '', query: '' }); ctx.rerender(); } }, 'Ändern'))
    : null;
  const picker = securityPicker({
    ctx, value: form.query,
    onInput: (t) => { form.query = t; if (form.pick) Object.assign(form, { pick: null, quote: null, symbol: '', name: '', isin: '' }); },
    onPick: async (it) => {
      Object.assign(form, { pick: it, symbol: it.symbol || '', name: it.name, isin: it.isin || '', quote: null });
      ctx.rerender();
      form.quote = await ctx.api.quickQuote({ symbol: it.symbol, isin: it.isin }).catch(() => null);
      if (form.quote?.symbol && !form.symbol) form.symbol = form.quote.symbol;
      ctx.rerender();
    },
  });

  // the rest of the form appears with the first letter
  const started = Boolean(form.pick || form.query.trim() || form.reason.trim());
  root.append(card('Idee hinzufügen', null, h('div', { class: 'form' + (started ? '' : ' first') },
    chosen || picker,
    h('label', { class: 'field' }, h('span', { class: 'split' }, 'Warum interessant, warum (noch) nicht gekauft?', h('button', { class: 'link small', type: 'button', onclick: () => { if (!form.reason.trim()) { form.reason = WATCH_TEMPLATE; ctx.rerender(); } } }, 'Vorlage einfügen')),
      h('textarea', { value: form.reason, rows: form.reason.split('\n').length > 4 ? 8 : 3, oninput: (e) => { form.reason = e.target.value; } })),
    h('div', { class: 'actions' },
      h('select', { 'aria-label': 'Entscheidung', style: { width: 'auto' }, onchange: (e) => { form.decision = e.target.value; } }, Object.entries(DECISION).map(([v, l]) => h('option', { value: v, selected: form.decision === v }, l))),
      h('input', { type: 'number', step: 'any', min: 0, value: form.target, placeholder: 'Kaufmarke (optional)', 'aria-label': 'Kaufmarke', style: { width: '190px' }, oninput: (e) => { form.target = e.target.value; } }),
      h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        const typed = form.query.trim().toUpperCase();
        const sym = form.symbol || (/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(typed) ? '' : typed);
        const isin = form.isin || (/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(typed) ? typed : '');
        if (!sym && !isin) return;
        const ok = await attempt(() => ctx.api.watchAdd({ symbol: sym, isin, name: form.name, reason: form.reason, decision: form.decision, targetPrice: Number(form.target) || undefined }), 'Zur Watchlist hinzugefügt');
        if (ok) Object.assign(form, { query: '', symbol: '', name: '', isin: '', pick: null, quote: null, reason: '', decision: 'beobachten', target: '' });
      } }, 'Hinzufügen')),
    h('p', { class: 'mute small' }, 'Mit einer Kaufmarke meldet sich Depotwatch, sobald der Kurs darunter fällt. Für einen Einstieg in Schritten gibt es den Tranchenplan.'))));

  // trades in values that are not in the depot yet
  const trades = s.trades.list.filter((t) => t.status !== 'closed' && !t.key);
  if (trades.length) root.append(card('Swing-Trades', null, tradeLines(s, ctx, trades)));
  if (!s.watchlist.length) { root.append(h('p', { class: 'mute' }, 'Noch keine Einträge.')); return; }
  const open = (w) => { const own = s.positions.find((p) => p.symbol === w.symbol); openCompany(ctx, { id: `W:${w.symbol}`, key: own?.key || '' }); };
  if (s.watchlist.length > 0) root.append(h('div', { class: 'co-bar' }, seg([['prices', 'Kurse und Entscheidungen'], ['figures', 'Kennzahlen']], mode, (m) => { mode = m; ctx.rerender(); }, 'Ansicht')));
  if (mode === 'figures') { watchFigures(root, s, ctx); return; }
  root.append(h('section', { class: 'card flush' }, h('div', { class: 'tablewrap' }, h('table', null,
    h('thead', null, h('tr', null, h('th', null, 'Wert'), h('th', null, 'Entscheidung'), h('th', { class: 'r' }, 'Kurs'), h('th', { class: 'r' }, 'Heute'), h('th', { class: 'r' }, 'Seit Aufnahme'), h('th', { class: 'r' }, 'Kaufmarke'))),
    h('tbody', null, s.watchlist.map((w) => {
      const plan = (s.plans || []).find((p) => !p.key && p.symbol === w.symbol);
      return h('tr', null,
        h('td', { class: 'wl-name' }, h('div', { class: 'namecell' }, logo(w), h('div', null, h('button', { class: 'link name', type: 'button', title: 'Geschäftszahlen, Bewertung, Nachrichten', onclick: () => open(w) }, h('b', null, w.name)), h('span', { class: 'sub' }, `${w.symbol} · seit ${date(w.addedAt)}`),
          w.reason ? h('span', { class: 'wl-reason', title: w.reason }, w.reason.slice(0, 220)) : null,
          h('div', { class: 'wl-acts' },
          h('button', { class: 'link small', type: 'button', onclick: () => open(w) }, 'Fundamental'),
          h('button', { class: 'link small', type: 'button', onclick: () => decisionModal(ctx, { symbol: w.symbol, watchId: w.id, name: w.name, side: 'buy' }) }, 'Kauf prüfen'),
          h('button', { class: 'link small', type: 'button', onclick: () => planModal(ctx, { plan, symbol: w.symbol, name: w.name, currency: w.currency, price: w.price }) }, plan ? 'Plan' : 'Tranchenplan'),
          h('button', { class: 'link small', type: 'button', onclick: () => editDialog(ctx, w) }, 'Bearbeiten'),
          h('button', { class: 'link small', type: 'button', onclick: async () => { if (await confirmBox('Entfernen?', `${w.name} aus der Watchlist entfernen?`, 'Entfernen', true)) attempt(() => ctx.api.watchRemove(w.id)); } }, 'Entfernen'))))),
        h('td', null, h('select', { 'aria-label': 'Entscheidung', style: { minWidth: '200px' }, onchange: (e) => attempt(() => ctx.api.watchUpdate(w.id, { decision: e.target.value })) }, Object.entries(DECISION).map(([v, l]) => h('option', { value: v, selected: w.decision === v }, l)))),
        h('td', { class: 'r' }, h('span', { 'data-live': `w:${w.id}:price`, 'data-cur': w.currency }, price(w.price, w.currency)), h('span', { class: 'sub' }, w.priceAtAdd ? `bei Aufnahme ${price(w.priceAtAdd, w.currency)}` : '')),
        h('td', { class: 'r' }, h('span', { class: cls(w.dayPct), 'data-live': `w:${w.id}:dayPct` }, pct(w.dayPct))),
        h('td', { class: 'r ' + cls(w.sinceAddPct) }, pct(w.sinceAddPct),
          w.decision === 'verworfen' && Number.isFinite(w.sinceAddPct) && Math.abs(w.sinceAddPct) >= 0.05 ? h('span', { class: 'sub' }, w.sinceAddPct < 0 ? 'Draußenbleiben war richtig' : 'Wäre gestiegen') : null),
        h('td', { class: 'r' }, w.targetPrice ? h('span', { class: w.targetHit ? 'up' : '' }, price(w.targetPrice, w.currency), w.targetHit ? h('span', { class: 'sub' }, 'erreicht') : w.price ? h('span', { class: 'sub' }, `noch ${pct((w.targetPrice / w.price - 1) * 100, { decimals: 1 })}`) : null) : h('span', { class: 'mute' }, '–')));
    }))))));

  const plans = (s.plans || []).filter((p) => !p.key && s.watchlist.some((w) => w.symbol === p.symbol));
  if (plans.length) root.append(h('div', { class: 'grid2' }, plans.map((p) => planCard(s, ctx, p))));
}

async function editDialog(ctx, w) {
  const st = { reason: w.reason || '', target: w.targetPrice || '' };
  const ok = await modal((close) => [
    h('h2', null, w.name),
    h('label', { class: 'field' }, h('span', { class: 'split' }, 'Begründung', h('button', { class: 'link small', type: 'button', onclick: (e) => { if (!st.reason.trim()) { st.reason = WATCH_TEMPLATE; e.target.closest('.field').querySelector('textarea').value = st.reason; } } }, 'Vorlage einfügen')),
      h('textarea', { value: st.reason, rows: 8, oninput: (e) => { st.reason = e.target.value; } })),
    h('label', { class: 'field' }, `Kaufmarke (${w.currency || 'Kurs'})`, h('input', { type: 'number', step: 'any', min: 0, value: st.target, placeholder: 'leer = keine', oninput: (e) => { st.target = e.target.value; } })),
    h('footer', null, h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Abbrechen'), h('button', { class: 'btn primary', type: 'button', onclick: () => close(true) }, 'Speichern')),
  ]);
  if (ok) await attempt(() => ctx.api.watchUpdate(w.id, { reason: st.reason, targetPrice: Number(st.target) || 0 }), 'Gespeichert');
}

