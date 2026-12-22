import { h, clear, fill, link, icon } from '../lib/dom.js';
import { money, pct, price, cls, num, date, holding, CLASS_NAMES, STATUS_NAMES, TYP_NAMES, TYPE_NAMES, RULE_TEXT, relDay, headline, big, todayKey, addMonths } from '../lib/format.js';
import { kpi, logo, card, modal, attempt, confirmBox, toast, spinner, riskBadge, RISK_NAMES, STATUS_ICON, progress, seg } from '../lib/ui.js';
import { chartCard } from '../lib/chartcard.js';
import { fundCard, digestCard, primeDigest } from '../lib/fundcard.js';
import { THESIS_TEMPLATES, thesisTemplate, suggestTemplate, JOURNAL_TEMPLATES, journalTemplate, REVIEW_OUTCOMES, KILL_STATES } from '../lib/templates.js';

// unsaved form input survives background re-renders
const drafts = new Map();
const draft = (k, init) => { if (!drafts.has(k)) drafts.set(k, typeof init === 'function' ? init() : init); return drafts.get(k); };

const tabs = new Map();   // key -> 'overview' | 'thesis' | 'tx'

/** Opens a position on a given tab (used by the journal and the reviews). */
export function openPositionTab(ctx, key, tab) { tabs.set(key, tab); ctx.go('position', key); }

export function render(root, s, ctx) {
  const key = ctx.route.key;
  const p = s.positions.find((x) => x.key === key);
  const closed = s.closed.find((x) => x.key === key);
  const ins = s.instruments.find((x) => x.key === key);
  const B = s.base;
  if (!p && !closed && !ins) {
    root.append(h('div', { class: 'notice' }, 'Diese Position gibt es nicht mehr.'), h('button', { class: 'btn', onclick: () => ctx.go('overview') }, 'Zur Übersicht'));
    return;
  }
  const item = p || { ...ins, ...closed, key, logo: ins?.logo };
  const plan = (s.plans || []).find((x) => x.active !== false && (x.key ? x.key === key : ins?.symbol && x.symbol === ins.symbol));
  root.append(h('div', { class: 'page-head' },
    h('button', { class: 'btn small', type: 'button', onclick: () => history.length > 1 ? history.back() : ctx.go('overview'), 'aria-label': 'Zurück' }, icon('back')),
    logo(item, 'lg'),
    h('div', null, h('h1', null, item.name),
      h('div', { class: 'actions small mute', style: { marginTop: '4px' } },
        p?.risk ? riskBadge(p.risk, { onclick: () => riskDialog(ctx, p) }) : null,
        ins?.isin ? h('span', { class: 'tag' }, ins.isin) : null,
        h('span', { class: 'tag' }, CLASS_NAMES[item.assetClass] || 'Sonstiges'),
        ins?.symbol ? h('span', { class: 'tag' }, 'Kurs: ' + ins.symbol) : h('span', { class: 'tag warn' }, 'kein Kurssymbol'),
        h('button', { class: 'link small', type: 'button', onclick: () => symbolDialog(ctx, ins) }, 'Kurssymbol ändern'),
        h('button', { class: 'link small', type: 'button', onclick: () => domainDialog(ctx, ins) }, 'Logo'))),
    h('div', { class: 'grow' }),
    p ? h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => decisionModal(ctx, { key, name: item.name, side: 'buy' }) }, icon('check'), 'Kauf prüfen'),
      h('button', { class: 'btn', type: 'button', onclick: () => decisionModal(ctx, { key, name: item.name, side: 'sell' }) }, 'Verkauf prüfen')) : null));

  // tabs keep the page short: the chart and figures first, thesis and journal, then the bookings
  const killHit = Object.values(s.theses[key]?.autoKill?.results || {}).some((r) => r.status === 'verletzt');
  const due = Boolean(p?.reviewDue || p?.earnings?.reviewDue || killHit);
  const tab = tabs.get(key) || 'overview';
  const setTab = (t) => { tabs.set(key, t); ctx.rerender(); };
  const tabBar = h('div', { class: 'tabs', role: 'tablist' },
    [['overview', 'Überblick'], ['thesis', 'These & Journal'], ['tx', 'Buchungen']].map(([id, label]) =>
      h('button', { type: 'button', role: 'tab', class: 'tab' + (tab === id ? ' on' : ''), 'aria-selected': String(tab === id), onclick: () => setTab(id) },
        label, id === 'thesis' && due ? h('span', { class: 'tab-dot', title: 'Überprüfung fällig' }) : null)));

  if (p) {
    root.append(h('div', { class: 'kpis' },
      kpi('Wert', money(p.value, B), `${num(p.shares, 6)} Stück · ${pct(p.weight, { sign: false, decimals: 1 })} des Depots`),
      kpi('Heute', p.priced ? pct(p.dayPct) : '–', !p.priced ? 'kein Kurs' : p.quoteTime && p.quoteTime < new Date().setHours(0, 0, 0, 0) ? 'heute noch kein Handel' : money(p.dayAbs, B, { sign: true }), cls(p.dayAbs)),
      kpi('Seit Kauf', pct(p.unrealPct), money(p.unreal, B, { sign: true }), cls(p.unreal)),
      kpi('Ø Einstand', price(p.avgCost, B), `gesamt ${money(p.cost, B)}${s.settings.includeFees ? ' inkl. Gebühren' : ''}`),
      p.bench
        ? kpi(`vs. ${s.settings.benchmark.name}`, money(p.bench.diff, B, { sign: true }), `gleiches Geld im Index: ${money(p.bench.benchValue, B)} (${pct(p.bench.benchPct * 100)})`, cls(p.bench.diff))
        : kpi('Haltedauer', holding(p.holdingDays), p.isBenchmark ? 'das ist dein Vergleichsindex' : p.firstBuy ? `seit ${date(p.firstBuy)}` : '')));
  } else if (closed) {
    root.append(h('div', { class: 'kpis' },
      kpi('Status', 'Verkauft', closed.lastActivity ? `zuletzt ${date(closed.lastActivity)}` : ''),
      kpi('Realisiert', money(closed.realized, B, { sign: true }), `aus ${money(closed.invested, B)} Einsatz`, cls(closed.realized)),
      kpi('Dividenden', money(closed.dividends, B))));
  }
  root.append(tabBar);

  if (tab === 'thesis') {
    const thesis = thesisCard(s, ctx, key, item);
    const journal = journalCard(s, ctx, key, item, plan);
    if (item.assetClass !== 'STOCK' || !ins?.symbol) {
      root.append(h('div', { class: 'grid2' }, thesis, journal));
      return;
    }
    // figures and the last results next to thesis and journal
    const td = () => drafts.get('thesis:' + key);
    const fund = fundCard(s, ctx, key, {
      baseline: s.theses[key]?.baseline || td()?.baseline,
      kpisTaken: td()?.kpis || [],
      onAddText: (block) => { const d = td(); if (!d) return; d.thesis = d.thesis.trim() ? d.thesis.trimEnd() + '\n\n' + block : block; toast('In die These eingefügt. Speichern nicht vergessen.'); ctx.rerender(); },
      onAddKpi: (k) => { const d = td(); if (!d) return; d.kpis.push(k); ctx.rerender(); },
      onBaseline: async (b) => {
        const d = td();
        if (d) d.baseline = b;
        const saved = s.theses[key];
        if (saved?.thesis) await attempt(() => ctx.api.saveThesis(key, { ...saved, baseline: b }), 'Ausgangswerte gespeichert');
        else { toast('Wird mit der These gespeichert.'); ctx.rerender(); }
      },
    });
    const showDigest = Boolean(p?.earnings?.last);
    const digest = showDigest ? digestCard(s, ctx, key, { hasKey: s.hasApiKey || ctx.api.demo, onReview: (dg) => writeReview(ctx, key, dg.text) }) : null;
    const due = Boolean(p?.earnings?.reviewDue);
    root.append(h('div', { class: 'thesis-layout' },
      h('div', { class: 'stack' }, thesis, journal),
      h('div', { class: 'stack' }, due ? [digest, fund] : [fund, digest])));
    return;
  }
  if (tab === 'tx') {
    const tx = h('div', null, h('p', { class: 'mute' }, 'Buchungen werden geladen …'));
    root.append(card('Buchungen', null, tx));
    ctx.api.listTransactions({ key }).then((list) => clear(tx).append(txTable(list, B))).catch(() => clear(tx).append(h('p', { class: 'mute' }, 'Konnten nicht geladen werden.')));
    return;
  }

  if (ins?.symbol) root.append(chartCard({ key, title: 'Kurs', base: B }));
  if (p) {
    root.append(h('div', { class: 'grid3' },
      card(null, null, h('dl', { class: 'stat-list' },
        h('dt', null, 'Realisiert'), h('dd', { class: cls(p.realized) }, money(p.realized, B, { sign: true })),
        h('dt', null, 'Dividenden erhalten'), h('dd', null, money(p.dividends, B)),
        h('dt', null, 'Haltedauer'), h('dd', null, holding(p.holdingDays)),
        h('dt', null, 'Region'), h('dd', null, p.region),
        h('dt', null, 'Risikoklasse'), h('dd', null, riskBadge(p.risk, { onclick: () => riskDialog(ctx, p) })),
        Number.isFinite(p.risk?.vol) ? [h('dt', null, 'Schwankung 1 Jahr'), h('dd', null, pct(p.risk.vol * 100, { sign: false, decimals: 0 }))] : null,
        Number.isFinite(p.risk?.mdd) ? [h('dt', null, 'Größter Rückgang 1 Jahr'), h('dd', { class: 'down' }, pct(p.risk.mdd * 100, { decimals: 0 }))] : null,
        Number.isFinite(p.risk?.fromHigh) ? [h('dt', null, 'Abstand zum Hoch'), h('dd', null, pct(p.risk.fromHigh * 100, { decimals: 1 }))] : null)),
      radarCard(s, key),
      alertsCard(s, ctx, item)));
    root.append(h('div', { class: 'grid2' },
      p.assetClass === 'STOCK' || p.earnings ? earningsCard(s, ctx, p, ins) : costCard(s, p),
      plan ? planCard(s, ctx, plan) : planEmptyCard(ctx, p)));
  }
}

function radarCard(s, key) {
  const r = (s.radar.items || []).find((i) => i.key === key);
  if (!r || !s.radar.date) return card('Radar', null, h('p', { class: 'mute' }, 'Noch nicht geprüft.'));
  return card('Radar', h('span', { class: 'nowrap' }, h('i', { class: 'dot ' + r.status }), ' ', STATUS_NAMES[r.status]),
    h('p', { class: 'small' }, (RULE_TEXT[r.rule] || (() => ''))(r.keyType)),
    r.heads?.length ? h('ul', { class: 'heads' }, r.heads.slice(0, 5).map((x) => h('li', { class: x.key ? 'key' : '' }, link(x.url, headline(x.title, x.source)), x.source ? h('span', { class: 'src' }, x.source) : null,
      h('div', { class: 'tags' }, h('span', { class: 'tag' }, TYP_NAMES[x.typ] || x.typ), x.gewicht === 'hoch' ? h('span', { class: 'tag bad' }, 'gravierend') : null, !x.faktisch ? h('span', { class: 'tag' }, 'offen') : null)))) : null);
}

function alertsCard(s, ctx, item) {
  const list = s.alerts.filter((a) => a.key === item.key);
  const KIND = { above: 'Kurs über', below: 'Kurs unter', move: 'Tagesbewegung ≥', gainLoss: 'Seit Kauf erreicht' };
  const unit = (a) => (a.kind === 'move' || a.kind === 'gainLoss' ? '%' : item.quoteCurrency || '');
  const d = draft('alert:' + item.key, () => ({ kind: 'below', value: '', note: '' }));
  return card('Kursalarme', null,
    list.length ? h('div', { style: { display: 'grid', gap: '6px', marginBottom: '10px' } }, list.map((a) => h('div', { class: 'split small' },
      h('span', { class: a.active ? '' : 'mute' }, `${KIND[a.kind]} ${num(a.value, 4)} ${unit(a)}${a.note ? ' · ' + a.note : ''}${a.active ? '' : ' (ausgelöst)'}`),
      h('span', { class: 'actions' },
        !a.active ? h('button', { class: 'link small', type: 'button', onclick: () => attempt(() => ctx.api.saveAlert({ ...a, active: true }), 'Alarm wieder aktiv') }, 'Aktivieren') : null,
        h('button', { class: 'link small', type: 'button', onclick: () => attempt(() => ctx.api.deleteAlert(a.id)) }, 'Löschen'))))) : h('p', { class: 'mute small' }, 'Ausgelöste Alarme melden sich per Mitteilung. Für Nachkauf-Marken gibt es den Tranchenplan.'),
    h('div', { class: 'form' },
      h('div', { class: 'form-row' },
        h('select', { 'aria-label': 'Art', onchange: (e) => { d.kind = e.target.value; ctx.rerender(); } },
          Object.entries(KIND).map(([k, l]) => h('option', { value: k, selected: d.kind === k }, l))),
        h('input', { type: 'number', step: 'any', placeholder: d.kind === 'move' || d.kind === 'gainLoss' ? 'Prozent' : `Kurs in ${item.quoteCurrency || 'Währung'}`, value: d.value, oninput: (e) => { d.value = e.target.value; }, 'aria-label': 'Wert' })),
      h('input', { type: 'text', placeholder: 'Notiz (optional)', value: d.note, oninput: (e) => { d.note = e.target.value; }, 'aria-label': 'Notiz' }),
      h('div', null, h('button', { class: 'btn', type: 'button', onclick: async () => {
        if (!d.value) return;
        const ok = await attempt(() => ctx.api.saveAlert({ key: item.key, kind: d.kind, value: Number(d.value), note: d.note }), 'Alarm gespeichert');
        if (ok) drafts.delete('alert:' + item.key);
      } }, 'Alarm anlegen'))));
}

function costCard(s, p) {
  return card('Position', null, h('dl', { class: 'stat-list' },
    h('dt', null, 'Einstand'), h('dd', null, money(p.cost, s.base)),
    h('dt', null, 'Erster Kauf'), h('dd', null, date(p.firstBuy)),
    h('dt', null, 'Kurs'), h('dd', null, p.priced ? price(p.priceLocal, p.quoteCurrency) : '–')),
  h('p', { class: 'mute small', style: { marginTop: '10px' } }, p.assetClass === 'FUND' ? 'ETFs und Fonds haben keine Quartalszahlen.' : ''));
}

// ------------------------------------------------------------------ earnings
function earningsCard(s, ctx, p, ins) {
  const e = p.earnings || {};
  const cur = e.currency || p.quoteCurrency;
  const d = draft('earn:' + p.key, () => ({ day: e.manual ? e.next : '' }));
  return card('Quartalszahlen', e.source ? h('span', { class: 'mute small' }, 'Quelle: ' + e.source) : null,
    e.reviewDue ? h('div', { class: 'notice', style: { marginBottom: '12px' } }, h('div', null,
      h('b', null, 'Review fällig. '), `Die Zahlen vom ${date(e.last)} sind da. Passen sie zu deiner These?`, ' ',
      h('button', { class: 'btn small primary', type: 'button', onclick: () => startEarningsReview(ctx, s, p) }, 'Review schreiben'))) : null,
    h('dl', { class: 'stat-list' },
      h('dt', null, 'Nächster Termin'), h('dd', null, e.next ? `${date(e.next)} (${relDay(e.next)})${e.manual ? ' ✎' : ''}` : '–'),
      h('dt', null, 'Erwartung Gewinn je Aktie'), h('dd', null, Number.isFinite(e.epsEst) ? money(e.epsEst, cur) : '–'),
      h('dt', null, 'Erwartung Umsatz'), h('dd', null, big(e.revEst, cur)),
      e.last ? [h('dt', null, 'Letzte Zahlen'), h('dd', null, date(e.last))] : null,
      Number.isFinite(e.epsActual) ? [h('dt', null, 'Gewinn je Aktie'), h('dd', { class: cls(e.epsSurprisePct) }, `${money(e.epsActual, cur)}${Number.isFinite(e.epsSurprisePct) ? ` (${pct(e.epsSurprisePct, { decimals: 1 })})` : ''}`)] : null,
      Number.isFinite(e.revActual) ? [h('dt', null, 'Umsatz'), h('dd', { class: cls(e.revSurprisePct) }, `${big(e.revActual, cur)}${Number.isFinite(e.revSurprisePct) ? ` (${pct(e.revSurprisePct, { decimals: 1 })})` : ''}`)] : null),
    h('details', { class: 'more', style: { marginTop: '12px' } }, h('summary', null, 'Termin selbst eintragen'),
      h('div', { class: 'actions', style: { marginTop: '8px' } },
        h('input', { type: 'date', value: d.day, 'aria-label': 'Termin', oninput: (ev) => { d.day = ev.target.value; }, style: { width: 'auto' } }),
        h('button', { class: 'btn small', type: 'button', onclick: async () => { if (await attempt(() => ctx.api.setEarningsDate(ins?.symbol, d.day || null), d.day ? 'Termin gespeichert' : 'Eigener Termin entfernt')) drafts.delete('earn:' + p.key); } }, d.day ? 'Speichern' : 'Eigenen Termin entfernen')),
      h('p', { class: 'mute small', style: { marginTop: '6px' } }, 'Falls keine Quelle einen Termin kennt oder er falsch ist. Ein eigener Termin hat Vorrang.')));
}

async function startEarningsReview(ctx, s, p) {
  // the prepared figures when available, the plain template otherwise
  const dg = await ctx.api.earningsDigest(p.key).catch(() => null);
  let text = dg?.points?.length ? dg.text : '';
  if (dg) primeDigest(p.key, dg);
  if (!text) {
    const reaction = await ctx.api.earningsReaction(p.key).catch(() => null);
    text = journalTemplate('earnings').text({ name: p.name, position: p, earnings: p.earnings, thesis: s.theses[p.key], reaction });
  }
  tabs.set(p.key, 'thesis');
  writeReview(ctx, p.key, text);
}

/** Puts an earnings review into the journal draft and moves there. */
function writeReview(ctx, key, text) {
  const d = drafts.get('journal:' + key);
  drafts.set('journal:' + key, { text: d?.text?.trim() && d.template !== 'earnings' ? d.text + '\n\n' + text : text, kind: 'review', template: 'earnings', outcome: '' });
  ctx.rerender();
  setTimeout(() => { const el = document.getElementById('journal-card'); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); el?.querySelector('textarea')?.focus(); }, 60);
}

// ------------------------------------------------------------------ tranche plan
function planEmptyCard(ctx, p) {
  return card('Tranchenplan', null,
    h('p', { class: 'small' }, 'Baue die Position in Schritten auf statt auf einmal, zum Beispiel drei Tranchen, jeweils 8 % tiefer. Depotwatch meldet sich, wenn eine Marke erreicht ist, und ordnet deine Käufe automatisch den Tranchen zu.'),
    p.symbol ? h('button', { class: 'btn', type: 'button', onclick: () => planModal(ctx, { key: p.key, symbol: p.symbol, name: p.name, currency: p.quoteCurrency, price: p.priceLocal }) }, icon('plan'), 'Tranchenplan anlegen') : h('p', { class: 'mute small' }, 'Dafür braucht die Position ein Kurssymbol.'));
}

export function planCard(s, ctx, pl) {
  const B = s.base;
  const st = pl.status || {};
  const done = pl.tranches.filter((t) => t.done).length;
  return card(`Tranchenplan · ${done} von ${pl.total}`, h('span', { class: 'actions' },
    h('button', { class: 'link small', type: 'button', onclick: () => planModal(ctx, { plan: pl, key: pl.key, symbol: pl.symbol, name: pl.name, currency: pl.currency, price: pl.price }) }, 'Bearbeiten'),
    h('button', { class: 'link small', type: 'button', onclick: async () => { if (await confirmBox('Plan löschen?', `Der Tranchenplan für ${pl.name} wird gelöscht. Deine Käufe bleiben.`, 'Löschen', true)) attempt(() => ctx.api.deletePlan(pl.id), 'Plan gelöscht'); } }, 'Löschen')),
    h('div', { class: 'split small', style: { marginBottom: '6px' } }, h('span', null, `${money(pl.invested, B, { decimals: 0 })} von ${money(pl.budget, B, { decimals: 0 })} investiert`), pl.avgPrice ? h('span', { class: 'mute' }, `Ø ${price(pl.avgPrice, B)}`) : null),
    progress(pl.budget ? (pl.invested / pl.budget) * 100 : 0),
    h('div', { class: 'tranches' }, pl.tranches.map((t) => {
      const isNext = pl.next && t.n === pl.next.n;
      const statusTxt = t.done ? `gekauft ${t.tx ? date(t.tx.date) : ''}` : isNext ? (st.reached ? 'erreicht' : Number.isFinite(st.distancePct) ? `noch ${pct(-st.distancePct, { decimals: 1 })}` : st.day ? relDay(st.day) : 'als Nächstes') : 'offen';
      return h('div', { class: 'tranche' + (t.done ? ' done' : isNext ? ' next' : '') },
        h('span', { class: 'n' }, t.done ? '✓' : String(t.n)),
        h('span', null, pl.mode === 'time' ? date(t.day) : `Marke ${price(t.level, pl.currency)}`),
        h('span', { class: 'r' }, money(t.amount, B, { decimals: 0 })),
        h('span', { class: 'r small ' + (isNext && st.reached ? 'up' : 'mute') }, statusTxt));
    })),
    pl.price ? h('p', { class: 'mute small', style: { marginTop: '8px' } }, `Aktueller Kurs: ${price(pl.price, pl.currency)}`) : null,
    pl.note ? h('p', { class: 'small' }, pl.note) : null);
}

export async function planModal(ctx, init) {
  const old = init.plan;
  const st = {
    budget: old?.budget || 1500, count: old?.count || 3, mode: old?.mode || 'price', stepPct: old?.stepPct || 8,
    startPrice: old?.mode === 'price' ? old.tranches?.[0]?.level : (init.price ? Math.round(init.price * 100) / 100 : ''),
    intervalDays: old?.intervalDays || 30, startDay: old?.mode === 'time' ? old.tranches?.[0]?.day : todayKey(),
    tranches: old ? old.tranches.map((t) => ({ ...t, manualDone: t.manualDone })) : [], edited: Boolean(old), note: old?.note || '',
  };
  const saved = await modal((close) => {
    const form = h('div', { class: 'form' });
    const table = h('div');
    let timer = null;
    const preview = async () => {
      if (!st.edited) st.tranches = (await ctx.api.previewTranches({ budget: st.budget, count: st.count, mode: st.mode, stepPct: st.stepPct, startPrice: st.startPrice, intervalDays: st.intervalDays, startDay: st.startDay }).catch(() => [])) || [];
      drawTable();
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(preview, 200); };
    const num$ = (label, k, attrs = {}) => h('label', { class: 'field' }, label, h('input', { type: 'number', step: 'any', value: st[k] ?? '', ...attrs, oninput: (e) => { st[k] = e.target.value; st.edited = false; later(); } }));
    const drawForm = () => clear(form).append(
      h('div', { class: 'form-row' },
        num$(`Budget (${ctx.state.base})`, 'budget', { min: 0 }),
        h('label', { class: 'field' }, 'Tranchen', h('select', { onchange: (e) => { st.count = Number(e.target.value); st.edited = false; later(); } }, [2, 3, 4, 5, 6].map((n) => h('option', { value: n, selected: Number(st.count) === n }, n)))),
        h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Auslöser'), seg([['price', 'Kursmarken'], ['time', 'Termine']], st.mode, (v) => { st.mode = v; st.edited = false; drawForm(); later(); }, 'Auslöser'))),
      st.mode === 'price'
        ? h('div', { class: 'form-row' }, num$(`Erste Tranche bei (${init.currency || 'Kurs'})`, 'startPrice'), num$('Jede weitere tiefer um (%)', 'stepPct', { min: 0, max: 50 }))
        : h('div', { class: 'form-row' }, h('label', { class: 'field' }, 'Erste Tranche am', h('input', { type: 'date', value: st.startDay, oninput: (e) => { st.startDay = e.target.value; st.edited = false; later(); } })), num$('Abstand (Tage)', 'intervalDays', { min: 1 })),
      h('label', { class: 'field' }, 'Notiz (optional)', h('input', { type: 'text', value: st.note, oninput: (e) => { st.note = e.target.value; } })));
    const drawTable = () => clear(table).append(st.tranches.length ? h('div', { class: 'tablewrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, st.mode === 'time' ? 'Datum' : `Marke (${init.currency || ''})`), h('th', { class: 'r' }, `Betrag (${ctx.state.base})`), h('th', null, 'Status'))),
      h('tbody', null, st.tranches.map((t, i) => h('tr', null,
        h('td', null, String(i + 1)),
        h('td', null, st.mode === 'time'
          ? h('input', { type: 'date', value: t.day || '', oninput: (e) => { t.day = e.target.value; st.edited = true; } })
          : h('input', { type: 'number', step: 'any', value: t.level ?? '', oninput: (e) => { t.level = Number(e.target.value); st.edited = true; } })),
        h('td', { class: 'r' }, h('input', { type: 'number', step: 'any', value: t.amount ?? '', style: { maxWidth: '120px' }, oninput: (e) => { t.amount = Number(e.target.value); st.edited = true; } })),
        h('td', null, h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: Boolean(t.manualDone), onchange: (e) => { t.manualDone = e.target.checked; st.edited = true; } }), 'schon gekauft')))))))
      : h('p', { class: 'mute small' }, 'Vorschau erscheint gleich …'));
    drawForm();
    if (old) drawTable(); else preview();
    return [
      h('h2', null, `Tranchenplan: ${init.name}`),
      h('p', { class: 'mute small' }, 'Die Tranchen kannst du in der Tabelle anpassen. Käufe nach dem Anlegen werden der Reihe nach zugeordnet (über das Kurssymbol).'),
      form, table,
      h('footer', null,
        h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Abbrechen'),
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          const r = await attempt(() => ctx.api.savePlan({ id: old?.id, key: init.key, symbol: init.symbol, name: init.name, budget: Number(st.budget), count: Number(st.count), mode: st.mode, stepPct: Number(st.stepPct), startPrice: Number(st.startPrice), intervalDays: Number(st.intervalDays), startDay: st.startDay, tranches: st.tranches, note: st.note }), 'Tranchenplan gespeichert');
          if (r) close(true);
        } }, 'Plan speichern')),
    ];
  }, { wide: true });
  return saved;
}

// ------------------------------------------------------------------ decision check
const OVERALL = {
  ok: ['good', 'Alles im grünen Bereich', 'Keine deiner Regeln spricht dagegen.'],
  warn: ['warn', 'Mit Warnungen', 'Mindestens eine Regel mahnt zur Vorsicht. Entscheide bewusst.'],
  stop: ['bad', 'Stopp-Signal', 'Mindestens eine deiner Regeln spricht klar dagegen.'],
};

export async function decisionModal(ctx, { key, symbol, watchId, name, side = 'buy' }) {
  const st = { side, amount: '', shares: '', reason: '', note: '', result: null, busy: false };
  await modal((close) => {
    const form = h('div', { class: 'form' });
    const out = h('div', { class: 'check-out' });
    const run = async () => {
      st.busy = true; draw();
      st.result = await attempt(() => ctx.api.decisionCheck({ key, symbol, watchId, side: st.side, amount: Number(st.amount) || undefined, shares: Number(st.shares) || undefined, reason: st.reason || undefined }));
      st.busy = false; draw();
    };
    const draw = () => {
      fill(form,
        key ? seg([['buy', 'Kauf'], ['sell', 'Verkauf']], st.side, (v) => { st.side = v; st.result = null; draw(); }, 'Art') : null,
        st.side === 'buy'
          ? h('label', { class: 'field' }, `Betrag (${ctx.state.base})`, h('input', { type: 'number', step: 'any', min: 0, value: st.amount, placeholder: 'z. B. 500', oninput: (e) => { st.amount = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') run(); } }))
          : h('div', { class: 'form-row' },
            h('label', { class: 'field' }, 'Stück (leer = alles)', h('input', { type: 'number', step: 'any', min: 0, value: st.shares, oninput: (e) => { st.shares = e.target.value; } })),
            h('label', { class: 'field' }, 'Grund', h('select', { onchange: (e) => { st.reason = e.target.value; } },
              h('option', { value: '' }, 'Bitte wählen …'),
              Object.entries(st.result?.reasons || REASONS).map(([k, l]) => h('option', { value: k, selected: st.reason === k }, l))))),
        h('div', null, h('button', { class: 'btn primary', type: 'button', disabled: st.busy, onclick: run }, st.busy ? [spinner(), ' prüfe …'] : 'Prüfen')));
      const r = st.result;
      fill(out, r ? [
        h('div', { class: 'verdict ' + OVERALL[r.overall][0] }, h('b', null, OVERALL[r.overall][1]), h('span', null, OVERALL[r.overall][2])),
        h('ul', { class: 'checks' }, r.checks.map((c) => h('li', { class: c.status }, h('span', { class: 'ic', 'aria-hidden': 'true' }, STATUS_ICON[c.status]), h('div', null, h('b', null, c.title), c.detail ? h('div', { class: 'small mute' }, c.detail) : null)))),
        h('label', { class: 'field' }, 'Deine Begründung (kommt mit ins Journal)', h('textarea', { value: st.note, oninput: (e) => { st.note = e.target.value; }, placeholder: 'Warum entscheidest du so?' })),
        h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: async () => {
          const ok = await attempt(() => ctx.api.saveDecision({ side: r.side, key: r.key, name: r.name, checks: r.checks, note: st.note }), 'Entscheidung im Journal gespeichert');
          if (ok) close(true);
        } }, 'Entscheidung im Journal speichern'), h('span', { class: 'mute small' }, 'Später siehst du, ob die Regeln recht hatten.')),
      ] : null);
    };
    draw();
    return [
      h('h2', null, `Entscheidungs-Check: ${name}`),
      h('p', { class: 'mute small' }, 'Prüft deine eigenen Regeln mit den Daten, die Depotwatch hat: Gewicht, Risikoklasse, Radar, Quartalszahlen, Kursverlauf, Tranchenplan, Steuern. Die Entscheidung triffst du.'),
      form, out,
      h('footer', null, h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Schließen')),
    ];
  }, { wide: true });
}
const REASONS = { kill: 'Ein Kill-Kriterium ist eingetreten', done: 'Die These ist aufgegangen', better: 'Bessere Anlage gefunden', rebalance: 'Rebalancing', cash: 'Ich brauche das Geld', tax: 'Freibetrag oder Verluste nutzen', emotion: 'Bauchgefühl, Angst, Ärger' };

// ------------------------------------------------------------------ risk class
export async function riskDialog(ctx, p) {
  const r = p.risk || {};
  const meta = ctx.meta?.classes || {};
  await modal((close) => [
    h('h2', null, `Risikoklasse: ${p.name}`),
    h('p', { class: 'small' }, h('b', null, `Automatisch: ${r.auto} ${RISK_NAMES[r.auto] || ''}. `), r.reason || ''),
    h('div', { class: 'risk-pick' }, [1, 2, 3, 4, 5].map((c) => h('button', { type: 'button', class: 'pick' + (r.cls === c ? ' on' : ''), onclick: async () => { if (await attempt(() => ctx.api.setRiskClass(p.key, c === r.auto ? null : c), 'Risikoklasse gespeichert')) close(true); } },
      riskBadge(c), h('span', { class: 'small' }, meta[c]?.text || '')))),
    h('footer', null,
      r.manual ? h('button', { class: 'btn', type: 'button', onclick: async () => { if (await attempt(() => ctx.api.setRiskClass(p.key, null), 'Wieder automatisch')) close(true); } }, 'Automatisch verwenden') : null,
      h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Schließen')),
  ]);
}

// ------------------------------------------------------------------ thesis
function thesisCard(s, ctx, key, item) {
  const saved = s.theses[key] || {};
  const d = draft('thesis:' + key, () => ({ type: saved.type || '', thesis: saved.thesis || '', kill: [...(saved.kill || [])], kpis: [...(saved.kpis || [])], horizon: saved.horizon || '2–5 Jahre', reviewMonths: saved.reviewMonths || 0, reviewDate: saved.reviewDate || '', conviction: saved.conviction || 3, kpiInput: '' }));
  if (!d.kill.length || d.kill[d.kill.length - 1]) d.kill.push('');
  const tpl = thesisTemplate(d.type);
  const suggested = suggestTemplate(item);
  const status = saved.killStatus || {};
  const apply = (t) => {
    d.type = t.id;
    if (!d.thesis.trim()) d.thesis = t.scaffold;
    d.horizon = t.horizon;
    if (!d.reviewMonths) { d.reviewMonths = t.reviewMonths; if (!d.reviewDate) d.reviewDate = addMonths(todayKey(), t.reviewMonths); }
    if (!saved.conviction) d.conviction = t.conviction;
    ctx.rerender();
  };
  const auto = saved.autoKill?.results || {};
  const AUTO = { ok: ['unberührt', 'good'], wackelt: ['wackelt', 'warn'], verletzt: ['eingetreten', 'bad'], unbekannt: ['keine Zahl', ''] };
  const killList = h('ul', { class: 'kill' }, d.kill.map((k, i) => h('li', null,
    h('div', { class: 'kill-row' },
      status[k] && status[k] !== 'ok' ? h('span', { class: 'tag ' + (status[k] === 'verletzt' ? 'bad' : 'warn') }, status[k] === 'verletzt' ? 'eingetreten' : 'wackelt') : null,
      h('input', { type: 'text', value: k, placeholder: i === 0 ? 'z. B. Bruttomarge fällt unter 60 %' : 'Weiteres Kriterium', 'aria-label': `Kill-Kriterium ${i + 1}`, oninput: (e) => { d.kill[i] = e.target.value; } }),
      k ? h('button', { class: 'link small', type: 'button', onclick: () => { d.kill.splice(i, 1); ctx.rerender(); } }, 'Entfernen') : null),
    auto[k] ? h('div', { class: 'kill-auto small' },
      h('span', { class: 'tag ' + (AUTO[auto[k].status]?.[1] || ''), title: 'Automatisch gegen die Zahlen geprüft' }, '⚙ ' + (AUTO[auto[k].status]?.[0] || auto[k].status)),
      h('span', { class: 'mute' }, auto[k].text)) : null)));
  const killSuggestions = (tpl?.kill || []).filter((x) => !d.kill.includes(x));
  const kpiSuggestions = (tpl?.kpis || []).filter((x) => !d.kpis.includes(x));
  const due = saved.reviewDate && saved.reviewDate <= s.today;
  const devil = (s.hasApiKey || ctx.api.demo) && saved.thesis;
  return card('Investment-These', h('span', { class: 'actions' },
    saved.thesis ? h('button', { class: 'btn small' + (due ? ' primary' : ''), type: 'button', onclick: () => reviewModal(ctx, key, saved) }, 'Überprüfen') : null,
    devil ? h('button', { class: 'btn small', type: 'button', title: 'Claude sucht die stärksten Gegenargumente', onclick: () => devilModal(ctx, key, d) }, icon('devil'), 'Gegenargumente') : null),
    due ? h('div', { class: 'notice', style: { marginBottom: '10px' } }, 'Die Überprüfung dieser These ist fällig. Geh die Kill-Kriterien einmal durch.') : null,
    saved.lastReview ? h('p', { class: 'mute small' }, `Zuletzt geprüft am ${date(saved.lastReview)}${saved.lastOutcome ? ': These ' + saved.lastOutcome : ''}.`) : null,
    h('div', { class: 'form' },
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Vorlage'),
        h('div', { class: 'chips' }, THESIS_TEMPLATES.map((t) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(d.type === t.id), title: t.hint, onclick: () => apply(t) }, t.name, t.id === suggested && !d.type ? ' ★' : ''))),
        h('span', { class: 'small mute' }, tpl ? tpl.hint : 'Eine Vorlage füllt Leitfragen ein und schlägt passende Kill-Kriterien und Kennzahlen vor. ★ = Vorschlag für diese Position.')),
      h('label', { class: 'field' }, 'Warum halte ich die Position?',
        h('textarea', { value: d.thesis, rows: 8, placeholder: 'Geschäftsmodell, Burggraben, Wachstumstreiber, was der Markt unterschätzt …', oninput: (e) => { d.thesis = e.target.value; } })),
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Kill-Kriterien: Was müsste passieren, damit die These nicht mehr gilt?'), killList,
        h('span', { class: 'small mute' }, `Mit Kennzahl, Richtung und Schwelle formuliert (z. B. „Bruttomarge fällt unter 60 %“ oder „Umsatzwachstum zwei Quartale in Folge unter 20 %“) prüft Depotwatch ein Kriterium nach jeden Quartalszahlen selbst${saved.autoKill?.at ? `, zuletzt am ${date(new Date(saved.autoKill.at).toISOString())}` : ''}.`),
        killSuggestions.length ? h('div', { class: 'chips suggest' }, h('span', { class: 'small mute' }, 'Vorschläge:'), killSuggestions.map((x) => h('button', { class: 'chip', type: 'button', onclick: () => { d.kill.splice(Math.max(0, d.kill.length - 1), 0, x); ctx.rerender(); } }, '+ ' + x))) : null),
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Kennzahlen, auf die ich achte (für das Review nach Quartalszahlen)'),
        h('div', { class: 'chips' }, d.kpis.map((k, i) => h('span', { class: 'chip on' }, k, ' ', h('button', { class: 'link small', type: 'button', 'aria-label': `${k} entfernen`, onclick: () => { d.kpis.splice(i, 1); ctx.rerender(); } }, '×'))),
          h('input', { type: 'text', value: d.kpiInput, placeholder: 'Kennzahl hinzufügen', style: { width: '200px' }, oninput: (e) => { d.kpiInput = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && d.kpiInput.trim()) { d.kpis.push(d.kpiInput.trim()); d.kpiInput = ''; ctx.rerender(); } } })),
        kpiSuggestions.length ? h('div', { class: 'chips suggest' }, h('span', { class: 'small mute' }, 'Vorschläge:'), kpiSuggestions.map((x) => h('button', { class: 'chip', type: 'button', onclick: () => { d.kpis.push(x); ctx.rerender(); } }, '+ ' + x))) : null),
      h('div', { class: 'form-row' },
        h('label', { class: 'field' }, 'Geplante Haltedauer',
          h('select', { onchange: (e) => { d.horizon = e.target.value; } }, ['< 1 Jahr', '1–2 Jahre', '2–5 Jahre', '5+ Jahre'].map((x) => h('option', { selected: d.horizon === x }, x)))),
        h('label', { class: 'field' }, 'Überprüfen alle',
          h('select', { onchange: (e) => { d.reviewMonths = Number(e.target.value); d.reviewDate = d.reviewMonths ? addMonths(todayKey(), d.reviewMonths) : d.reviewDate; ctx.rerender(); } },
            [[0, 'nach Datum'], [1, '1 Monat'], [3, '3 Monate'], [6, '6 Monate'], [12, '12 Monate']].map(([v, l]) => h('option', { value: v, selected: Number(d.reviewMonths) === v }, l)))),
        h('label', { class: 'field' }, 'Nächste Überprüfung', h('input', { type: 'date', value: d.reviewDate, oninput: (e) => { d.reviewDate = e.target.value; } })),
        h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Überzeugung'),
          h('div', { class: 'stars', role: 'radiogroup', 'aria-label': 'Überzeugung' }, [1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', class: n <= d.conviction ? 'on' : '', 'aria-label': `${n} von 5`, 'aria-checked': String(n === d.conviction), role: 'radio', onclick: () => { d.conviction = n; ctx.rerender(); } }, '★'))))),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          const ok = await attempt(() => ctx.api.saveThesis(key, { ...d, kill: d.kill.filter(Boolean), killStatus: saved.killStatus }), 'These gespeichert');
          if (ok !== undefined) drafts.delete('thesis:' + key);
        } }, 'These speichern'),
        h('span', { class: 'mute small' }, 'Der Entscheidungs-Check prüft, ob These und Kill-Kriterien vorhanden sind.'))));
}

async function reviewModal(ctx, key, saved) {
  const st = { status: { ...(saved.killStatus || {}) }, outcome: '', conviction: saved.conviction || 3, note: '' };
  // automatic results are the starting point; you decide in the review
  const auto = saved.autoKill?.results || {};
  for (const k of saved.kill || []) st.status[k] ||= ['ok', 'wackelt', 'verletzt'].includes(auto[k]?.status) ? auto[k].status : 'ok';
  await modal((close) => {
    const box = h('div', { class: 'form' });
    const draw = () => fill(box,
      saved.kill?.length ? h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Kill-Kriterien'),
        h('div', { class: 'review-list' }, saved.kill.map((k) => h('div', { class: 'review-row' }, h('span', null, k, auto[k] && auto[k].status !== 'unbekannt' ? h('span', { class: 'small mute', style: { display: 'block' } }, '⚙ ' + auto[k].text) : null),
          seg(KILL_STATES, st.status[k], (v) => { st.status[k] = v; if (v === 'verletzt' && !st.outcome) st.outcome = 'gebrochen'; draw(); }, k))))) : h('p', { class: 'mute small' }, 'Diese These hat noch keine Kill-Kriterien.'),
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Fazit'), seg(REVIEW_OUTCOMES, st.outcome, (v) => { st.outcome = v; draw(); }, 'Fazit')),
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Überzeugung jetzt'),
        h('div', { class: 'stars' }, [1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', class: n <= st.conviction ? 'on' : '', 'aria-label': `${n} von 5`, onclick: () => { st.conviction = n; draw(); } }, '★')))),
      h('label', { class: 'field' }, 'Notiz', h('textarea', { value: st.note, placeholder: 'Was hat sich verändert, was nicht?', oninput: (e) => { st.note = e.target.value; } })));
    draw();
    return [
      h('h2', null, 'These überprüfen'),
      h('p', { class: 'small mute', style: { whiteSpace: 'pre-wrap', maxHeight: '120px', overflow: 'auto' } }, (saved.thesis || '').slice(0, 900)),
      box,
      h('footer', null,
        h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Abbrechen'),
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          if (!st.outcome) { toast('Bitte ein Fazit wählen.', 'bad'); return; }
          const label = Object.fromEntries(KILL_STATES);
          const text = `Überprüfung der These: ${REVIEW_OUTCOMES.find((x) => x[0] === st.outcome)[1]}\nÜberzeugung: ${st.conviction}/5${saved.kill?.length ? '\nKill-Kriterien:\n' + saved.kill.map((k) => `– ${k}: ${label[st.status[k]]}`).join('\n') : ''}${st.note.trim() ? '\n\n' + st.note.trim() : ''}`;
          const ok = await attempt(() => ctx.api.addJournal({ key, kind: 'review', template: 'review', outcome: st.outcome, text }));
          if (!ok) return;
          const months = saved.reviewMonths || 6;
          await attempt(() => ctx.api.saveThesis(key, { ...saved, killStatus: st.status, conviction: st.conviction, lastReview: new Date().toISOString(), lastOutcome: st.outcome, reviewDate: addMonths(todayKey(), months) }), 'Überprüfung gespeichert');
          drafts.delete('thesis:' + key);
          close(true);
        } }, 'Überprüfung speichern')),
    ];
  }, { wide: true });
}

async function devilModal(ctx, key, d) {
  let result = null;
  await modal((close) => {
    const box = h('div', null, h('p', { class: 'mute' }, spinner(), ' Claude sucht die Schwachstellen deiner These …'));
    const draw = (r) => fill(box,
      r.counter.length ? h('div', { class: 'devil' }, h('h3', null, 'Die stärksten Gegenargumente'), r.counter.map((c) => h('div', { class: 'devil-item' }, h('b', null, c.title), h('p', null, c.text), c.warning ? h('p', { class: 'small mute' }, 'Frühwarnzeichen: ' + c.warning) : null))) : null,
      r.kill.length ? h('div', { class: 'devil' }, h('h3', null, 'Deine Kill-Kriterien'), r.kill.map((k) => h('div', { class: 'devil-item' },
        h('div', { class: 'split' }, h('b', null, k.criterion), h('span', { class: 'tag ' + (k.measurable ? 'good' : 'warn') }, k.measurable ? 'messbar' : 'unscharf')),
        k.suggestion && k.suggestion !== k.criterion ? h('div', { class: 'actions small' }, h('span', null, 'Vorschlag: ' + k.suggestion), h('button', { class: 'link small', type: 'button', onclick: (e) => {
          const i = d.kill.indexOf(k.criterion);
          if (i > -1) d.kill[i] = k.suggestion; else d.kill.splice(Math.max(0, d.kill.length - 1), 0, k.suggestion);
          e.target.textContent = 'übernommen ✓';
          e.target.disabled = true;
        } }, 'Übernehmen')) : null))) : null,
      r.missing.length ? h('div', { class: 'devil' }, h('h3', null, 'Risiken, die in der These fehlen'), h('ul', null, r.missing.map((x) => h('li', null, x)))) : null,
      r.questions.length ? h('div', { class: 'devil' }, h('h3', null, 'Fragen an dich'), h('ul', null, r.questions.map((x) => h('li', null, x)))) : null);
    ctx.api.devilsAdvocate(key).then((r) => { result = r; draw(r); }).catch((e) => clear(box).append(h('div', { class: 'notice bad' }, String(e?.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, ''))));
    return [
      h('h2', null, 'Advocatus Diaboli'),
      h('p', { class: 'mute small' }, 'Claude bekommt deine These, die Kill-Kriterien, den Namen des Wertpapiers und die aktuellen Schlagzeilen, aber keine Stückzahlen oder Beträge. Übernommene Vorschläge landen im Entwurf und werden mit „These speichern“ gesichert.'),
      box,
      h('footer', null,
        h('button', { class: 'btn', type: 'button', onclick: async () => {
          if (!result) return;
          const text = `Advocatus Diaboli zu ${result.name}\n\nGegenargumente:\n${result.counter.map((c) => `– ${c.title}: ${c.text}${c.warning ? ` (Frühwarnzeichen: ${c.warning})` : ''}`).join('\n')}${result.missing.length ? `\n\nFehlende Risiken:\n${result.missing.map((x) => '– ' + x).join('\n')}` : ''}${result.questions.length ? `\n\nFragen:\n${result.questions.map((x) => '– ' + x).join('\n')}` : ''}`;
          if (await attempt(() => ctx.api.addJournal({ key, kind: 'note', template: 'devil', text }), 'Im Journal gespeichert')) close(true);
        } }, 'Ins Journal übernehmen'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => close(false) }, 'Schließen')),
    ];
  }, { wide: true });
  ctx.rerender();
}

// ------------------------------------------------------------------ journal
function journalCard(s, ctx, key, item, plan) {
  const entries = s.journal.filter((j) => j.key === key);
  const d = draft('journal:' + key, () => ({ text: '', kind: 'note', template: '', outcome: '' }));
  const p = s.positions.find((x) => x.key === key);
  const useTemplate = async (t) => {
    if (d.text.trim() && !(await confirmBox('Text ersetzen?', 'Der Entwurf wird durch die Vorlage ersetzt.', 'Ersetzen'))) return;
    const dg = t.id === 'earnings' && item.assetClass === 'STOCK' ? await ctx.api.earningsDigest(key).catch(() => null) : null;
    const reaction = t.id === 'earnings' && !dg?.points?.length ? await ctx.api.earningsReaction(key).catch(() => null) : null;
    const text = dg?.points?.length ? dg.text : t.text({ name: item.name, position: p, plan, earnings: p?.earnings, thesis: s.theses[key], reaction, drawdown: p?.risk?.fromHigh });
    Object.assign(d, { text, kind: t.kind, template: t.id, outcome: '' });
    ctx.rerender();
  };
  const c = card('Journal', null,
    h('div', { class: 'form', style: { marginBottom: '14px' } },
      h('div', { class: 'chips' }, h('span', { class: 'small mute' }, 'Vorlage:'), JOURNAL_TEMPLATES.filter((t) => t.id !== 'notiz').map((t) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(d.template === t.id), onclick: () => useTemplate(t) }, t.name))),
      h('textarea', { value: d.text, rows: d.text.split('\n').length > 6 ? 12 : 4, placeholder: 'Gedanken, Erwartungen, Gründe für Kauf oder Verkauf … Später siehst du, ob du richtig lagst.', 'aria-label': 'Journaleintrag', oninput: (e) => { d.text = e.target.value; } }),
      h('div', { class: 'actions' },
        h('select', { 'aria-label': 'Art', onchange: (e) => { d.kind = e.target.value; ctx.rerender(); } }, [['note', 'Notiz'], ['review', 'Überprüfung'], ['decision', 'Entscheidung']].map(([v, l]) => h('option', { value: v, selected: d.kind === v }, l))),
        d.kind === 'review' ? h('select', { 'aria-label': 'Fazit', onchange: (e) => { d.outcome = e.target.value; } }, h('option', { value: '' }, 'Fazit …'), REVIEW_OUTCOMES.map(([v, l]) => h('option', { value: v, selected: d.outcome === v }, l))) : null,
        h('button', { class: 'btn', type: 'button', onclick: async () => {
          if (!d.text.trim()) return;
          const ok = await attempt(() => ctx.api.addJournal({ key, text: d.text, kind: d.kind, template: d.template, outcome: d.outcome }), 'Eintrag gespeichert');
          if (ok) drafts.delete('journal:' + key);
        } }, 'Eintragen'))),
    entries.length ? journalList(entries, ctx) : h('p', { class: 'mute small' }, 'Noch keine Einträge.'));
  c.id = 'journal-card';
  return c;
}

const TEMPLATE_NAMES = { kauf: 'Kauf', nachkauf: 'Nachkauf', verkauf: 'Verkauf', earnings: 'Quartalszahlen', halten: 'Rücksetzer', review: 'These geprüft', devil: 'Advocatus Diaboli', 'check-buy': 'Kauf-Check', 'check-sell': 'Verkaufs-Check' };

export function journalList(entries, ctx, names) {
  const KIND = { note: 'Notiz', review: 'Überprüfung', decision: 'Entscheidung' };
  return h('div', { class: 'journal' }, entries.map((j) => h('div', { class: 'entry ' + j.kind },
    h('div', { class: 'when' }, date(j.date), h('span', { class: 'tag' }, TEMPLATE_NAMES[j.template] || KIND[j.kind] || 'Notiz'),
      j.outcome ? h('span', { class: 'tag ' + (j.outcome === 'gebrochen' ? 'bad' : j.outcome === 'geschwächt' ? 'warn' : 'good') }, 'These ' + j.outcome) : null,
      names && j.key ? h('button', { class: 'link small', type: 'button', onclick: () => ctx.go('position', j.key) }, names[j.key] || j.key) : null,
      h('button', { class: 'link small', type: 'button', style: { marginLeft: 'auto' }, onclick: async () => { if (await confirmBox('Eintrag löschen?', 'Der Journaleintrag wird gelöscht.', 'Löschen', true)) attempt(() => ctx.api.deleteJournal(j.id)); } }, 'Löschen')),
    h('p', null, j.text))));
}

export function txTable(list, B) {
  if (!list.length) return h('p', { class: 'mute' }, 'Keine Buchungen.');
  return h('div', { class: 'tablewrap' }, h('table', null,
    h('thead', null, h('tr', null, h('th', null, 'Datum'), h('th', null, 'Art'), h('th', { class: 'r' }, 'Stück'), h('th', { class: 'r' }, 'Kurs'), h('th', { class: 'r' }, 'Betrag'), h('th', { class: 'r' }, 'Gebühr'), h('th', { class: 'r' }, 'Steuer'))),
    h('tbody', null, list.map((t) => h('tr', null,
      h('td', null, date(t.date)), h('td', null, TYPE_NAMES[t.type] || t.type),
      h('td', { class: 'r' }, t.shares ? num(t.shares, 6) : ''), h('td', { class: 'r' }, t.price ? price(t.price, t.currency) : ''),
      h('td', { class: 'r' }, money(t.amount, t.currency)), h('td', { class: 'r' }, t.fee ? money(t.fee, t.currency) : ''),
      h('td', { class: 'r' }, t.tax ? money(t.tax, t.currency, { sign: t.tax < 0 }) : ''))))));
}

export async function symbolDialog(ctx, ins) {
  if (!ins) return;
  let results = [];
  const resBox = h('div', { class: 'searchres', hidden: true });
  const input = h('input', { type: 'search', value: ins.isin || ins.name, placeholder: 'ISIN, Name oder Ticker', 'aria-label': 'Suche' });
  const pick = await modal((close) => {
    const search = async () => {
      resBox.hidden = false;
      clear(resBox).append(h('div', { class: 'mute small', style: { padding: '8px' } }, 'Suche …'));
      results = (await attempt(() => ctx.api.searchSymbols(input.value))) || [];
      clear(resBox).append(...(results.length ? results.map((r) => h('button', { type: 'button', onclick: () => close(r.symbol) },
        h('span', null, h('b', null, r.symbol), ' ', r.name), h('span', { class: 'mute small' }, `${r.exchangeName || r.exchange} · ${r.quoteType}`)))
        : [h('div', { class: 'mute small', style: { padding: '8px' } }, 'Nichts gefunden.')]));
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
    setTimeout(search, 10);
    return [
      h('h2', null, 'Kurssymbol für ' + ins.name),
      h('p', { class: 'mute small' }, 'Kurse kommen von Yahoo Finance. Wähle die Börse, deren Kurs du sehen willst, zum Beispiel „.DE“ für Xetra in Euro.'),
      h('div', { class: 'actions' }, input, h('button', { class: 'btn', type: 'button', onclick: search }, 'Suchen')),
      resBox,
      h('footer', null,
        h('button', { class: 'btn', type: 'button', onclick: () => close(null) }, 'Ohne Kurs (zum Einstand bewerten)'),
        h('button', { class: 'btn', type: 'button', onclick: () => close(undefined) }, 'Abbrechen')),
    ];
  });
  if (pick === undefined) return;
  await attempt(() => ctx.api.setSymbol(ins.key, pick), pick ? `Kurssymbol ${pick} gesetzt` : 'Wird zum Einstand bewertet');
}

export async function domainDialog(ctx, ins) {
  if (!ins) return;
  const input = h('input', { type: 'text', value: ins.domain || '', placeholder: 'z. B. nvidia.com', 'aria-label': 'Website' });
  const v = await modal((close) => [
    h('h2', null, 'Logo für ' + ins.name),
    h('p', { class: 'mute small' }, 'Depotwatch sucht die Website und damit das Logo automatisch. Hier kannst du eine andere Website eintragen; leer lassen gibt die Suche wieder an Depotwatch zurück.'),
    input,
    h('footer', null, h('button', { class: 'btn', type: 'button', onclick: () => close(undefined) }, 'Abbrechen'), h('button', { class: 'btn primary', type: 'button', onclick: () => close(input.value) }, 'Speichern')),
  ]);
  if (v !== undefined) await attempt(() => ctx.api.setInstrument(ins.key, { domain: v }), 'Gespeichert');
}
