import { h, fill, icon } from '../dom.js';
import { api } from '../api.js';
import { seg, spinner, card } from '../ui.js';
import { ago } from '../format.js';
import { overviewPart } from './overview.js';
import { numbersPart } from './numbers.js';
import { valuePart } from './value.js';
import { newsPart } from './news.js';
import { claudePart } from './claude.js';
import { fundPart } from './fund.js';

/**
 * Everything about one company, the same for a position, a watchlist value and any looked-up stock.
 * The element of a company is kept while the app runs, so redrawing the page around it neither
 * reloads nor flickers.
 */
const PARTS = [['overview', 'Überblick', overviewPart], ['numbers', 'Zahlen', numbersPart], ['value', 'Bewertung', valuePart], ['news', 'Nachrichten & Insider', newsPart], ['claude', 'Claude', claudePart]];
const views = new Map();
const FRESH = 5 * 60e3;
const clean = (e) => String(e?.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, '');

/** Forgets loaded companies, e.g. after a new key was entered. */
export function resetCompanies() { for (const v of views.values()) { v.at = 0; v.extrasAt = 0; } }

export const isPart = (x) => PARTS.some(([p]) => p === x);
/** Opens a part of the company page the next time it is shown. */
export function openPart(id, part) { const v = views.get(id); if (v) { v.part = part; if (v.data) v.paint(); } else wanted.set(id, part); }
const wanted = new Map();
/** What is loaded about a company, for the head of its page. */
export const dataOf = (id) => views.get(id)?.data || null;

export function companyView(id, ctx, opts = {}) {
  let v = views.get(id);
  if (!v) { v = create(id); views.set(id, v); if (views.size > 14) views.delete(views.keys().next().value); }
  v.ctx = ctx;
  v.opts = opts;
  if (wanted.has(id)) { v.part = wanted.get(id); wanted.delete(id); }
  if (!v.busy && Date.now() - v.at > FRESH) v.load();
  return v.el;
}

function create(id) {
  const v = { id, el: h('div', { class: 'co' }), part: 'overview', data: null, error: '', busy: false, at: 0, open: new Set(), period: 'years', extras: null, extrasAt: 0, extrasBusy: false };

  v.load = async (force = false) => {
    if (v.busy) return;
    v.busy = true;
    v.error = '';
    if (!v.data || force) v.paint();
    try {
      const d = await api.company(id, { force });
      const before = v.data;
      v.data = d;
      v.at = Date.now();
      v.busy = false;
      // a quiet refresh leaves the page alone while somebody is typing in it
      if (!force && before && v.el.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
      v.paint();
      if (!before) v.opts.onLoad?.();
    } catch (e) { v.busy = false; v.at = Date.now(); v.error = clean(e); v.paint(); }
  };

  /** News, insiders, filings, segments: loaded when a part needs them. */
  v.needExtras = (force = false) => {
    if (v.extrasBusy || (!force && v.extras && Date.now() - v.extrasAt < 10 * 60e3)) return;
    v.extrasBusy = true;
    api.companyExtras(id, { force }).then((x) => { v.extras = x; v.extrasAt = Date.now(); }).catch((e) => { v.extras = { error: clean(e) }; v.extrasAt = Date.now(); })
      .finally(() => { v.extrasBusy = false; if (['news', 'numbers'].includes(v.part)) v.paint(); });
  };

  /** New data from a saved assumption or an analysis, without another request. */
  v.set = (d) => { if (d) { v.data = d; v.at = Date.now(); } };
  v.go = (part) => { v.part = part; v.paint(); v.el.closest('#main')?.scrollTo({ top: Math.max(0, v.el.offsetTop - 80) }); };

  v.paint = () => {
    const d = v.data;
    if (!d) {
      fill(v.el, v.error ? card('Fundamentaldaten', null, h('p', null, v.error), h('button', { class: 'btn', type: 'button', onclick: () => v.load(true) }, 'Noch einmal versuchen'))
        : h('div', { class: 'card co-wait' }, spinner(), h('span', null, 'Geschäftszahlen der letzten Jahre werden geladen …')));
      return;
    }
    if (d.fund) { fill(v.el, fundPart(v)); return; }
    if (d.unsupported) { fill(v.el, card('Fundamentaldaten', null, h('p', { class: 'mute' }, d.unsupported))); return; }
    if (d.error) {
      fill(v.el, card('Fundamentaldaten', h('button', { class: 'btn small', type: 'button', disabled: v.busy, onclick: () => v.load(true) }, v.busy ? spinner() : icon('refresh'), 'Noch einmal versuchen'),
        h('p', null, 'Zu dieser Aktie ließen sich keine Geschäftszahlen laden.'), h('p', { class: 'mute small' }, d.error),
        d.hasEodhd ? null : h('p', { class: 'small' }, 'Mit einem EODHD-Key bekommst du für fast jede Aktie weltweit bis zu 30 Jahre Zahlen. ', h('button', { class: 'link', type: 'button', onclick: () => v.ctx.go('settings') }, 'Key eintragen'))));
      return;
    }
    const src = [...new Set(Object.values(d.sources || {}))].join(', ');
    fill(v.el,
      h('div', { class: 'co-bar' },
        seg(PARTS.map(([p, l]) => [p, l]), v.part, (p) => { v.part = p; v.paint(); }, 'Bereich'),
        h('div', { class: 'grow' }),
        h('span', { class: 'mute small' }, `${d.ttm?.[0] || d.years?.[0] ? `Zahlen bis ${(d.quarters?.[0] || d.years?.[0]).label} · ` : ''}${src} · geladen ${ago(d.at)}`),
        h('button', { class: 'btn small', type: 'button', disabled: v.busy, title: 'Zahlen neu laden', onclick: () => { v.extrasAt = 0; v.load(true); if (['news', 'numbers'].includes(v.part)) v.needExtras(true); } }, v.busy ? spinner() : icon('refresh'), 'Aktualisieren')),
      d.stale ? h('div', { class: 'notice small' }, `Die Zahlen ließen sich gerade nicht auffrischen (${d.stale}). Du siehst den letzten Stand.`) : null,
      h('div', { class: 'co-part' }, (PARTS.find((p) => p[0] === v.part) || PARTS[0])[2](v)));
  };
  return v;
}
