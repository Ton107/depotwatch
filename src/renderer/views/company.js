import { h, icon } from '../lib/dom.js';
import { price, pct, cls, date } from '../lib/format.js';
import { card, logo, attempt } from '../lib/ui.js';
import { companyView, dataOf, openPart, isPart } from '../lib/company/view.js';
import { priceChart } from '../lib/pricechart.js';
import { thesisCard, journalCard, companyOpts, decisionModal, planModal, planCard, openPositionTab, tradeMarks } from './position.js';
import { tradeCard } from '../lib/trade.js';

const tabs = new Map();
let seen = ''; // tab in the address that has been applied; clicks count from then on

/** Opens the page of any stock: a position in the depot, a watched or a looked-up one. */
export function openCompany(ctx, { id, key }, tab = 'fundamental') {
  if (key) openPositionTab(ctx, key, tab);
  else { tabs.set(id, tab); ctx.go('company', id); }
}

/** A stock that is not in the depot. */
export function render(root, s, ctx) {
  const id = ctx.route.key || '', sym = id.replace(/^W:/, '');
  const own = s.instruments.find((i) => i.symbol === sym && i.open);
  // the address can name a tab or a part of the figures
  const sub = ctx.route.sub, part = isPart(sub), fresh = sub && seen !== `${id}/${sub}`;
  seen = sub ? `${id}/${sub}` : '';
  if (own) { if (part) openPart(own.key, sub); openPositionTab(ctx, own.key, 'fundamental'); return; }
  if (fresh && part) openPart(id, sub);
  if (fresh) tabs.set(id, part ? 'fundamental' : sub);
  const w = s.watchlist.find((x) => x.symbol === sym), d = dataOf(id);
  const item = { key: id, name: w?.name || d?.name || sym, logo: w?.logo || d?.logo, symbol: sym, isin: w?.isin || d?.isin, assetClass: d?.assetClass || 'STOCK' };
  const p = w?.price ?? d?.quote?.price, cur = w?.currency || d?.quote?.currency, day = w?.dayPct ?? d?.quote?.dayPct;
  const plan = (s.plans || []).find((x) => !x.key && x.symbol === sym && x.active !== false);
  const tab = tabs.get(id) || 'fundamental';
  root.append(h('div', { class: 'page-head' },
    h('button', { class: 'btn small', type: 'button', onclick: () => (history.length > 1 ? history.back() : ctx.go('watchlist')), 'aria-label': 'Zurück' }, icon('back')),
    logo(item, 'lg'),
    h('div', null, h('h1', null, item.name), h('div', { class: 'actions small mute', style: { marginTop: '4px' } }, h('span', { class: 'tag' }, w ? 'Watchlist' : 'nachgeschlagen'), item.isin ? h('span', { class: 'tag' }, item.isin) : null, h('span', { class: 'tag' }, sym))),
    h('div', { class: 'co-price' }, h('b', { class: 'num', 'data-live': w ? `w:${w.id}:price` : null, 'data-cur': cur }, price(p, cur)), h('span', { class: 'num ' + cls(day), 'data-live': w ? `w:${w.id}:dayPct` : null }, pct(day))),
    h('div', { class: 'grow' }),
    h('div', { class: 'actions' },
      w ? null : h('button', { class: 'btn', type: 'button', onclick: () => attempt(() => ctx.api.watchAdd({ symbol: sym, name: item.name, isin: item.isin, decision: 'beobachten' }), 'Auf der Watchlist') }, icon('watchlist'), 'Beobachten'),
      h('button', { class: 'btn', type: 'button', onclick: () => decisionModal(ctx, { symbol: sym, watchId: w?.id, name: item.name, side: 'buy' }) }, icon('check'), 'Kauf prüfen'),
      h('button', { class: 'btn', type: 'button', onclick: () => planModal(ctx, { plan, symbol: sym, name: item.name, currency: cur, price: p }) }, plan ? 'Plan ändern' : 'Tranchenplan'))));
  const killHit = Object.values(s.theses[id]?.autoKill?.results || {}).some((r) => r.status === 'verletzt');
  root.append(h('div', { class: 'tabs', role: 'tablist' }, [['fundamental', 'Fundamental'], ['chart', 'Kurs'], ['thesis', 'These & Journal']].map(([t, l]) => h('button', { type: 'button', role: 'tab', class: 'tab' + (tab === t ? ' on' : ''), 'aria-selected': String(tab === t), onclick: () => { tabs.set(id, t); ctx.rerender(); } }, l, t === 'thesis' && killHit ? h('span', { class: 'tab-dot', title: 'Ein Kill-Kriterium ist eingetreten' }) : null))));
  if (tab === 'chart') {
    const trades = s.trades.list.filter((t) => t.status !== 'closed' && t.symbol === sym);
    root.append(...trades.map((t) => tradeCard(s, t)), card('Kurs', null, priceChart({ symbol: sym, name: item.name, lines: tradeMarks(trades) })), plan ? planCard(s, ctx, plan) : '');
    return;
  }
  if (tab === 'thesis') {
    root.append(h('div', { class: 'grid2' }, thesisCard(s, ctx, id, item), h('div', { class: 'stack' }, w?.reason ? card('Deine Begründung auf der Watchlist', h('span', { class: 'mute small' }, `seit ${date(w.addedAt)}`), h('p', { style: { whiteSpace: 'pre-wrap' } }, w.reason)) : null, journalCard(s, ctx, id))));
    return;
  }
  const view = companyView(id, ctx, { ...companyOpts(s, ctx, id), onLoad: () => ctx.rerender() });
  root.append(view);
}
