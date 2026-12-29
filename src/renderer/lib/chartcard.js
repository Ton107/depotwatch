import { h, link, fill } from './dom.js';
import { lineChart } from './chart.js';
import { money, pct, price, cls } from './format.js';
import { api } from './api.js';
import { seg, toast } from './ui.js';
import { dietz, chain, span, perYear, turned } from './measure.js';

const prefs = new Map();   // key -> { range, mode, compare: [keys], bench, events, trades }
const cache = new Map();   // key|range -> { at, data }
const extra = new Map();   // events / overlays per key|range -> { at, data }

const RANGES = [['1D', '1T'], ['1W', '1W'], ['1M', '1M'], ['3M', '3M'], ['YTD', 'YTD'], ['1Y', '1J'], ['3Y', '3J'], ['MAX', 'Max']];
/** Colours for compared positions; the depot line is ink, the benchmark the dashed accent. */
const SLOTS = ['var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)'];
const MAX_COMPARE = 6;

async function load(key, range) {
  const k = key + '|' + range;
  const c = cache.get(k);
  const ttl = range === '1D' ? 60e3 : 5 * 60e3;
  if (c && Date.now() - c.at < ttl) return c.data;
  const data = await api.chart({ key, range });
  cache.set(k, { at: Date.now(), data });
  return data;
}

async function cached(k, fn, ttl = 30 * 60e3) {
  const c = extra.get(k);
  if (c && Date.now() - c.at < ttl) return c.data;
  const data = await fn();
  extra.set(k, { at: Date.now(), data });
  return data;
}

const cards = new Map();   // key -> { el, refresh, at }

export function invalidateCharts() { cache.clear(); extra.clear(); for (const c of cards.values()) c.at = 0; }

/** Live prices for the day charts on screen. */
export function tickCharts(patch, s) {
  for (const [key, c] of cards) {
    if (!c.el.isConnected) continue;
    if (key === 'portfolio') c.tick?.(patch.totals.value, patch.at);
    else { const p = s.positions.find((x) => x.key === key); if (p && patch.rows[key]) c.tick?.(patch.rows[key].priceLocal, patch.at); }
  }
}

const DAY = 864e5;
const noon = (day) => Date.parse(day + 'T12:00:00Z');
const dayLabel = (day, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(day + 'T12:00:00Z').toLocaleDateString('de-DE', opts);

/**
 * @param {{key:string, title:string, base:string, benchName?:string, compact?:boolean}} o
 */
export function chartCard(o) {
  // keep the same element across re-renders so the chart does not flicker
  const existing = cards.get(o.key);
  if (existing) {
    if (Date.now() - existing.at > 60e3) { existing.at = Date.now(); existing.refresh(); }
    return existing.el;
  }
  const isDepot = o.key === 'portfolio';
  const p = prefs.get(o.key) || { range: '1D', mode: 'value', compare: [], bench: true, events: true, trades: true };
  prefs.set(o.key, p);
  const box = h('div', { class: o.compact ? 'sm' : '' });
  const chart = lineChart(box);
  const change = h('span', { class: 'chg' });
  const sub = h('span', { class: 'mute small' });
  const legend = h('div', { class: 'legend' });
  const toggles = h('div', { class: 'chart-toggles' });
  const compareRow = h('div', { class: 'compare-row' });
  const eventList = h('div', { class: 'ev-list' });
  const note = h('p', { class: 'mute small chart-note', hidden: true });
  const noteBtn = h('button', { type: 'button', class: 'info-btn', title: 'Wie wird gerechnet?', 'aria-label': 'Wie wird gerechnet?', 'aria-expanded': 'false',
    onclick: () => { showNote = !showNote; note.hidden = !showNote; noteBtn.setAttribute('aria-expanded', String(showNote)); noteBtn.classList.toggle('on', showNote); } }, 'i');
  const segWrap = h('div');
  const modeWrap = h('div');
  let seq = 0;              // ignores answers of an older refresh
  let current = null;       // { d, events, overlays }
  let openEvent = -1;       // index in the list of phases and key days
  let showAllEvents = false;
  let showNote = false;
  let shown = '';           // period on screen: refreshing it does not blank the chart

  const isHistory = () => !['1D', '1W'].includes(p.range);

  function controls() {
    segWrap.replaceChildren(seg(RANGES, p.range, (r) => { p.range = r; openEvent = -1; controls(); refresh(); }, 'Zeitraum'));
    modeWrap.replaceChildren(isDepot
      ? seg([['value', 'Wert'], ['return', 'Rendite']], p.mode, (m) => { p.mode = m; if (m === 'value') p.compare = []; controls(); refresh(); }, 'Darstellung')
      : '');
  }

  /** Colour per position: its fixed slot, the next free one if two picked positions share it. */
  function colorsFor(list) {
    const used = new Set();
    const out = {};
    for (const key of p.compare) {
      const slot = list.find((x) => x.key === key)?.slot ?? 0;
      let k = ((slot % SLOTS.length) + SLOTS.length) % SLOTS.length;
      for (let n = 0; n < SLOTS.length && used.has(k); n++) k = (k + 1) % SLOTS.length;
      used.add(k);
      out[key] = SLOTS[k];
    }
    return out;
  }

  let menuOpen = false;
  let menuFilter = '';

  /** "Vergleichen" button with a fold-out list; picked lines show as small removable chips. */
  function compareChips(d) {
    if (!isDepot || !d) { compareRow.replaceChildren(); return; }
    const list = d.compare || [];
    const colors = colorsFor(list);
    const benchOn = p.bench && p.mode === 'return';
    const count = p.compare.length + (benchOn && d.benchName ? 1 : 0);
    const dot = (color, on, dashed) => h('i', { class: 'cmp-dot' + (dashed ? ' dash' : ''), style: { background: on ? color : 'transparent', borderColor: color } });
    const close = () => { menuOpen = false; compareChips(d); };

    const item = (label, sub, on, color, onclick, dashed) => h('button', { type: 'button', class: 'cmp-item' + (on ? ' on' : ''), role: 'menuitemcheckbox', 'aria-checked': String(on), onclick },
      h('span', { class: 'cmp-check' }, on ? '✓' : ''), dot(color, on, dashed), h('span', { class: 'cmp-name' }, label), sub ? h('span', { class: 'mute small' }, sub) : null);
    const q = menuFilter.trim().toLowerCase();
    const match = (x) => !q || x.name.toLowerCase().includes(q);
    const open = list.filter((x) => x.open && match(x));
    const sold = list.filter((x) => !x.open && !x.watch && match(x));
    const watch = list.filter((x) => x.watch && match(x));
    const short = (day) => (day ? dayLabel(day, { month: 'short', year: '2-digit' }) : '');
    const search = h('input', { type: 'search', placeholder: 'Wert suchen …', value: menuFilter, 'aria-label': 'Wert suchen',
      oninput: (e) => { menuFilter = e.target.value; const pos = e.target.selectionStart; compareChips(d); const n = compareRow.querySelector('.cmp-menu input'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } });
    const menu = menuOpen ? h('div', { class: 'cmp-menu', role: 'menu', onkeydown: (e) => { if (e.key === 'Escape') close(); } },
      list.length > 8 ? search : null,
      d.benchName && (!q || d.benchName.toLowerCase().includes(q)) ? [h('div', { class: 'cmp-group' }, 'Index'), item(d.benchName, 'Vergleichsindex', benchOn, 'var(--accent)', () => { p.bench = !benchOn; if (p.bench) p.mode = 'return'; controls(); draw(); }, true)] : null,
      open.length ? [h('div', { class: 'cmp-group' }, 'Im Depot'), ...open.map((x) => item(x.name, x.first ? `seit ${short(x.first)}` : '', p.compare.includes(x.key), colors[x.key] || 'var(--mute)', () => togglePos(x.key)))] : null,
      sold.length ? [h('div', { class: 'cmp-group' }, 'Verkauft'), ...sold.map((x) => item(x.name, x.last ? `bis ${short(x.last)}` : '', p.compare.includes(x.key), colors[x.key] || 'var(--mute)', () => togglePos(x.key)))] : null,
      watch.length ? [h('div', { class: 'cmp-group' }, 'Watchlist'), ...watch.map((x) => item(x.name, '', p.compare.includes(x.key), colors[x.key] || 'var(--mute)', () => togglePos(x.key)))] : null,
      !open.length && !sold.length && !watch.length && q ? h('p', { class: 'mute small', style: { padding: '6px 10px' } }, 'Kein Treffer.') : null,
      h('div', { class: 'cmp-foot' },
        p.compare.length ? h('button', { type: 'button', class: 'link small', onclick: () => { p.compare = []; controls(); draw(); } }, 'Auswahl leeren') : h('span', { class: 'mute small' }, `bis zu ${MAX_COMPARE} Werte`),
        h('button', { type: 'button', class: 'btn small', onclick: close }, 'Fertig'))) : null;

    const chips = [
      ...(benchOn && d.benchName ? [h('span', { class: 'cmp-chip on' }, dot('var(--accent)', true, true), d.benchName, h('button', { type: 'button', class: 'cmp-x', 'aria-label': d.benchName + ' ausblenden', onclick: () => { p.bench = false; draw(); } }, '×'))] : []),
      ...p.compare.map((k) => { const x = list.find((y) => y.key === k); return x ? h('span', { class: 'cmp-chip on' }, dot(colors[k], true), x.name, h('button', { type: 'button', class: 'cmp-x', 'aria-label': x.name + ' entfernen', onclick: () => togglePos(k) }, '×')) : null; }),
    ];
    fill(compareRow,
      h('div', { class: 'cmp-wrap' },
        h('button', { type: 'button', class: 'btn small cmp-btn' + (menuOpen ? ' on' : ''), 'aria-haspopup': 'menu', 'aria-expanded': String(menuOpen), onclick: () => { menuOpen = !menuOpen; menuFilter = ''; compareChips(d); if (menuOpen) compareRow.querySelector('.cmp-menu input, .cmp-menu .cmp-item')?.focus(); } },
          'Vergleichen', count ? h('span', { class: 'cmp-count' }, String(count)) : null, h('span', { class: 'cmp-caret' }, '▾')),
        menu),
      ...chips);
    if (menuOpen && !compareRow._outside) {
      compareRow._outside = (e) => { if (menuOpen && !compareRow.querySelector('.cmp-wrap')?.contains(e.target)) { menuOpen = false; compareChips(current?.d); } };
      document.addEventListener('pointerdown', compareRow._outside);
    }
  }

  function togglePos(key) {
    if (p.compare.includes(key)) p.compare = p.compare.filter((k) => k !== key);
    else {
      if (p.compare.length >= MAX_COMPARE) { toast(`Höchstens ${MAX_COMPARE} Werte gleichzeitig.`); return; }
      p.compare = [...p.compare, key];
      p.mode = 'return';
    }
    controls();
    loadOverlays().then(draw);
  }

  async function loadOverlays() {
    if (!current) return;
    const my = seq;
    const out = {};
    const ttl = p.range === '1D' ? 60e3 : p.range === '1W' ? 5 * 60e3 : 30 * 60e3;
    await Promise.all(p.compare.map(async (key) => {
      try { out[key] = await cached(`ov|${key}|${p.range}`, () => api.chartOverlay({ key, range: p.range }), ttl); } catch (e) { out[key] = { key, points: [], error: e.message }; }
    }));
    if (my === seq && current) current.overlays = out;
  }

  const spanLabel = (a, b) => {
    const same = a.slice(0, 4) === b.slice(0, 4);
    return `${dayLabel(a, same ? { day: 'numeric', month: 'short' } : undefined)} bis ${dayLabel(b)}`;
  };
  const impactText = (e, base) => (isDepot ? `${pct(e.ret * 100)} · ${money(e.gain, base, { sign: true, decimals: 0 })}` : pct(e.ret * 100));

  /** The positions that moved the depot most in a phase, in the direction it went. */
  function moversText(x, base) {
    const own = isDepot ? (x.contrib || []).filter((c) => c.share >= 0.1).slice(0, 2) : [];
    return own.length ? `${x.gain < 0 ? 'Am meisten gekostet' : 'Am meisten gebracht'}: ${own.map((c) => `${c.name}\u00a0${money(c.gain, base, { sign: true, decimals: 0 }).replace(' ', '\u00a0')}`).join(', ')}.` : '';
  }

  /** The value line contains new money, so in a phase it can run against the result of the depot. */
  function newMoneyText(x, base) {
    const m = isDepot && p.mode !== 'return' && current.d.kind === 'history' ? turned(current.d.points, noon(x.from), noon(x.to)) : null;
    if (!m) return '';
    return m.up ? `Die Linie steigt hier trotzdem, weil du ${money(m.flow, base, { decimals: 0 })} neu investiert hast.`
      : `Die Linie fällt hier trotzdem, weil du ${money(-m.flow, base, { decimals: 0 })} mehr verkauft als gekauft hast.`;
  }

  function phaseTip(ph) {
    const base = current.events?.base || o.base;
    return [ph.title, spanLabel(ph.from, ph.to),
      { text: `${isDepot ? 'Depot' : 'Kurs'} ${impactText(ph, base)}`, color: ph.ret >= 0 ? 'var(--up)' : 'var(--down)' },
      Number.isFinite(ph.bench) ? { text: `${current.events.benchName} ${pct(ph.bench * 100)}`, color: 'var(--accent)' } : null,
      ...[ph.reason, moversText(ph, base), newMoneyText(ph, base)].filter(Boolean).map((text) => ({ text, wrap: true }))].filter(Boolean);
  }

  function eventTip(ev, base) {
    const lines = [ev.title, dayLabel(ev.day)];
    lines.push({ text: `${isDepot ? 'Depot' : 'Kurs'} ${impactText(ev, base)}`, color: ev.ret >= 0 ? 'var(--up)' : 'var(--down)' });
    for (const c of (ev.causes || []).slice(0, 2)) lines.push({ text: c.title === ev.title ? c.detail : `${c.title}: ${c.detail}`, wrap: true });
    return lines;
  }

  /** One bar of the trade strip: a single day or several close together. */
  function tradeTip(list) {
    const items = list.flatMap((m) => m.items.map((x) => ({ ...x, day: m.day })));
    const buys = items.filter((x) => x.type === 'BUY'), sells = items.filter((x) => x.type === 'SELL');
    const sum = (a) => a.reduce((n, x) => n + Math.abs(x.amount), 0);
    const first = list[0].day, last = list[list.length - 1].day;
    const lines = [first === last ? dayLabel(first) : spanLabel(first, last)];
    if (buys.length) lines.push({ text: `${buys.length === 1 ? '1 Kauf' : `${buys.length} Käufe`} · ${money(sum(buys), o.base, { decimals: 0 })}`, color: 'var(--up)' });
    if (sells.length) lines.push({ text: `${sells.length === 1 ? '1 Verkauf' : `${sells.length} Verkäufe`} · ${money(sum(sells), o.base, { decimals: 0 })}`, color: 'var(--down)' });
    const big = items.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    for (const x of big.slice(0, 5)) lines.push(`${x.type === 'BUY' ? (x.first ? 'neu: ' : '+ ') : x.last ? 'ganz verkauft: ' : '− '}${x.name} ${money(Math.abs(x.amount), o.base, { decimals: 0 })}`);
    if (big.length > 5) lines.push(`und ${big.length - 5} weitere`);
    return lines;
  }

  /** When a compared security was in the depot, and what its price did in that time. */
  function heldText(ov) {
    if (ov.watch) return 'Watchlist';
    const a = ov.points[0].t, z = ov.points[ov.points.length - 1].t, tol = isHistory() ? DAY : 0;
    const short = (t) => (p.range === '1D' ? new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
      : new Date(t).toLocaleDateString('de-DE', p.range === '1W' ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: '2-digit' }));
    const inside = ov.held.filter((x) => x.from <= z + tol && (!x.to || x.to >= a - tol));
    if (!inside.length) {
      const before = ov.held.filter((x) => x.to && x.to < a).pop();
      return before ? `nicht im Depot, verkauft ${new Date(before.to).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: '2-digit' })}` : 'nicht im Depot';
    }
    if (inside.length > 1) return `${inside.length}-mal gehalten`;
    const { from, to } = inside[0];
    const late = from > a + tol, gone = to && to < z - tol;
    if (!late && !gone) return 'durchgehend im Depot';
    const own = ov.points.filter((x) => x.h);
    const r = own.length > 1 ? ` (${pct(chain(own[0].v, own[own.length - 1].v))})` : '';
    return `${late && gone ? `im Depot ${short(from)} bis ${short(to)}` : late ? `im Depot seit ${short(from)}` : `im Depot bis ${short(to)}`}${r}`;
  }

  async function loadEvents() {
    if (!isHistory() || !p.events) return;
    const my = seq;
    try {
      const r = await cached(`ev|${o.key}|${p.range}`, () => api.chartEvents({ key: o.key, range: p.range }));
      if (my === seq && current) { current.events = r; draw(); }
    } catch { /* events are a bonus: the chart works without them */ }
  }

  async function refresh() {
    const my = ++seq;
    const same = shown === p.range && current;
    if (!same) {
      chart.loading();
      change.textContent = '';
      sub.textContent = '';
      legend.replaceChildren();
      toggles.replaceChildren();
      eventList.replaceChildren();
      note.textContent = '';
    }
    let d;
    try { d = await load(o.key, p.range); } catch (e) {
      if (my === seq && !same) chart.loading('Chart konnte nicht geladen werden: ' + (e.message || e));
      return; // a failed refresh keeps what is on screen
    }
    if (my !== seq) return;
    current = { d, events: same ? current.events : null, overlays: same ? current.overlays : {} };
    shown = p.range;
    if (isDepot && p.compare.length) await loadOverlays();
    if (my !== seq) return;
    draw();
    loadEvents();
  }

  function draw() {
    if (!current) return;
    const { d } = current;
    const pts = d.points || [];
    compareChips(d);
    if (pts.length < 2) { chart.set({ series: [], empty: isDepot ? 'Noch keine Kursdaten. Sie erscheinen nach dem ersten Abruf.' : 'Keine Kursdaten für diesen Zeitraum.' }); return; }
    const cur = d.currency || o.base;
    const xFmt = (t) => p.range === '1D' ? new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
      : new Date(t).toLocaleDateString('de-DE', ['3Y', 'MAX'].includes(p.range) ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
    const when = (t) => p.range === '1D' ? new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
      : p.range === '1W' ? new Date(t).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })
        : new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });

    const today = p.range === '1D';
    const measureKey = `${p.range}|${p.mode}`;
    const domain = today && d.from && d.to ? [d.from, d.to] : undefined;
    /** Heading of a measured range: "9:15 bis 13:40 · 4 Std. 25 Min." */
    const between = (i, j) => (today ? `${when(pts[i].t)} bis ${when(pts[j].t)} Uhr · ${span(pts[j].t - pts[i].t, true)}` : `${when(pts[i].t)} bis ${when(pts[j].t)} · ${span(pts[j].t - pts[i].t, p.range === '1W')}`);

    // market phases, key days and own trades
    const items = eventItems();
    const base = current.events?.base || o.base;
    box.classList.toggle('lanes', isHistory() && p.events);
    const phaseIdx = [], dayIdx = [];
    const phases = [], events = [];
    items.forEach((x, k) => {
      const label = String(k + 1), tone = x.ret >= 0 ? 'up' : 'down', active = k === openEvent;
      if (x.phase) {
        phaseIdx.push(k);
        const whole = noon(x.from) >= pts[0].t - DAY / 2; // a phase that began before the chart did more than the chart shows
        phases.push({ from: noon(x.from), to: noon(x.to), label, title: x.title, short: x.short, tone: x.dir > 0 ? 'up' : 'down', active, size: Math.abs(x.bench ?? x.ret), tip: phaseTip(x),
          value: whole ? { of: isDepot ? 'Depot' : 'Kurs', text: pct(x.ret * 100, { decimals: 1 }), tone: x.ret >= 0 ? 'up' : 'down' } : null,
          note: [`${x.title} (${spanLabel(x.from, x.to)})`, `${isDepot ? 'Depot' : 'Kurs'} in dieser Zeit ${impactText(x, base)}`] });
      }
      else { dayIdx.push(k); events.push({ t: noon(x.day), label, tone, active, tip: eventTip(x, base) }); }
    });
    const sumOf = (m, type) => m.items.filter((x) => x.type === type).reduce((n, x) => n + Math.abs(x.amount), 0);
    const trades = isDepot && p.trades ? (d.trades || []).map((m) => ({ ...m, t: m.t ?? noon(m.day), buy: sumOf(m, 'BUY'), sell: sumOf(m, 'SELL') })) : [];
    const toggle = (k) => { openEvent = openEvent === k ? -1 : k; draw(); };
    const lanes = { events, phases, trades, tradeTip, onEvent: (k) => toggle(dayIdx[k]), onPhase: (k) => toggle(phaseIdx[k]), onHover: (k) => { for (const el of eventList.querySelectorAll('.ev-row')) el.classList.toggle('hover', k >= 0 && Number(el.dataset.k) === phaseIdx[k]); } };

    fill(toggles,
      isHistory() ? h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: p.events, onchange: (e) => { p.events = e.target.checked; openEvent = -1; draw(); if (p.events) loadEvents(); } }), 'Wichtige Ereignisse') : null,
      isDepot && d.trades?.length ? h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: p.trades, onchange: (e) => { p.trades = e.target.checked; draw(); } }), 'Käufe und Verkäufe') : null);

    const sessionText = (s, isPrice) => ` · heute noch kein Handel, zuletzt ${dayLabel(s.day, { weekday: 'short', day: 'numeric', month: 'short' })}: ${isPrice ? '' : money(s.abs, cur, { sign: true }) + ' · '}${pct(s.pct)}`;
    if (isDepot && p.mode === 'return' && pts.some((x) => Number.isFinite(x.r))) {
      const last = pts[pts.length - 1];
      const comparing = p.compare.length > 0;
      change.textContent = pct(last.r);
      change.className = 'chg ' + cls(last.r);
      const hasB = p.bench && pts.some((x) => Number.isFinite(x.b));
      sub.textContent = hasB ? `${d.benchName}: ${pct([...pts].reverse().find((x) => Number.isFinite(x.b)).b)}` : '';
      if (d.session) sub.textContent = (sub.textContent + sessionText(d.session, true)).replace(/^ · /, '');
      const depotColor = comparing ? 'var(--ink)' : last.r >= 0 ? 'var(--up)' : 'var(--down)';
      const colors = colorsFor(d.compare || []);
      const ovs = p.compare.map((k) => current.overlays?.[k]).filter((x) => x && x.points?.length > 1);
      const failed = p.compare.filter((k) => current.overlays?.[k] && !(current.overlays[k].points?.length > 1)).map((k) => (d.compare || []).find((x) => x.key === k)?.name).filter(Boolean);
      const series = [
        { points: pts.map((x) => ({ t: x.t, v: x.r })), color: depotColor, area: !comparing, width: comparing ? 2.4 : 2, label: comparing ? 'Depot' : '' },
        ...(hasB ? [{ points: pts.map((x) => ({ t: x.t, v: x.b })), color: 'var(--accent)', width: 1.6, dash: '5 4' }] : []),
        ...ovs.map((ov) => ({ points: ov.points, color: colors[ov.key], width: 1.8, label: ov.name })),
      ];
      // point of a compared line at a time (only while it has prices)
      const tol = isHistory() ? DAY : 2 * 3600e3;
      const near = (ov, t) => {
        const q = ov.points;
        if (t < q[0].t - tol || t > q[q.length - 1].t + tol) return undefined;
        let a = 0, b = q.length - 1;
        while (b - a > 1) { const m = (a + b) >> 1; if (q[m].t <= t) a = m; else b = m; }
        return Math.abs(q[a].t - t) <= Math.abs(q[b].t - t) ? q[a] : q[b];
      };
      const held = ovs.some((ov) => !ov.watch && ov.points.some((x) => x.h) && ov.points.some((x) => !x.h));
      fill(legend,
        h('span', null, h('i', { style: { background: depotColor } }), 'Dein Depot', comparing ? ` ${pct(last.r)}` : ' (zeitgewichtet)'),
        hasB ? h('span', null, h('i', { class: 'dash', style: { background: 'var(--accent)' } }), d.benchName) : null,
        ...ovs.map((ov) => h('span', null, h('i', { style: { background: colors[ov.key] } }), `${ov.name} ${pct(ov.points[ov.points.length - 1].v)}`, h('span', { class: 'held' }, heldText(ov)))),
        held ? h('span', { class: 'held-key' }, h('i', { class: 'thick' }), 'im Depot', h('i', { class: 'thin' }), 'nicht im Depot') : null);
      chart.set({
        series, ...lanes, measureKey, domain,
        measure: (i, j) => {
          const r = chain(pts[i].r, pts[j].r);
          const y = perYear(r, pts[j].t - pts[i].t);
          const b = hasB && Number.isFinite(pts[i].b) && Number.isFinite(pts[j].b) ? chain(pts[i].b, pts[j].b) : undefined;
          return { tone: r >= 0 ? 'up' : 'down', lines: [pct(r),
            { text: `Depot${y === undefined ? '' : `, ${pct(y, { decimals: 1 })} pro Jahr`}`, color: depotColor },
            ...(b === undefined ? [] : [{ text: `${d.benchName} ${pct(b)}`, color: 'var(--accent)' }]),
            ...ovs.map((ov) => { const a = near(ov, pts[i].t), z = near(ov, pts[j].t); return !a || !z ? null : { text: `${ov.name} ${pct(chain(a.v, z.v))}`, color: colors[ov.key] }; }).filter(Boolean),
            between(i, j)] };
        },
        baseline: 0,
        yFmt: (v) => pct(v, { decimals: v && Math.abs(v) < 10 ? (isHistory() ? 1 : 2) : 0 }),
        xFmt,
        tip: (i, x) => [when(x.t),
          { text: `Depot ${pct(pts[i].r)}`, color: depotColor },
          ...(hasB && Number.isFinite(pts[i].b) ? [{ text: `${d.benchName} ${pct(pts[i].b)}`, color: 'var(--accent)' }] : []),
          ...ovs.map((ov) => { const q = near(ov, x.t); return !q ? null : { text: `${ov.name} ${pct(q.v)}${q.h === 0 ? ' · nicht im Depot' : ''}`, color: colors[ov.key] }; }).filter(Boolean)],
      });
      note.textContent = [comparing
        ? 'Depot zeitgewichtet, also ohne den Einfluss von Ein- und Auszahlungen. Einzelwerte als reine Kursentwicklung in Euro über den ganzen Zeitraum, ohne Dividenden. Kräftige Linie: der Wert lag in dieser Zeit in deinem Depot, dünne Linie: nicht.'
        : isHistory() ? d.note || '' : 'Zeitgewichtet: Käufe und Verkäufe im Zeitraum zählen nicht als Gewinn oder Verlust.',
      failed.length ? `Keine Kurse für diesen Zeitraum: ${failed.join(', ')}.` : ''].filter(Boolean).join(' ');
    } else {
      const last = pts[pts.length - 1].v;
      const isHist = d.kind === 'history';
      const flows = isHist || pts.some((x) => x.n); // money paid in or out during the period
      const first = d.baseline ?? pts[0].v;
      // new money is not a gain: subtract what was paid in
      const gainAt = (i) => pts[i].v - first - (flows ? pts[i].n || 0 : 0);
      // percent on the money actually at work (Modified Dietz): start value plus each deposit,
      // weighted by how long it was invested. Same sign as the gain in euro.
      const relAt = (i) => (flows ? dietz(pts, 0, i).pct : first ? (pts[i].v / first - 1) * 100 : 0);
      const diff = gainAt(pts.length - 1);
      const rel = relAt(pts.length - 1);
      const isPrice = d.kind === 'price';
      change.textContent = isPrice ? `${pct(rel)}` : `${money(diff, cur, { sign: true })} · ${pct(rel)}`;
      change.className = 'chg ' + cls(diff);
      sub.textContent = isPrice ? `Kurs ${price(last, cur)}` : `Wert ${money(last, cur)}`;
      if (d.session) sub.textContent += sessionText(d.session, isPrice);
      const color = diff >= 0 ? 'var(--up)' : 'var(--down)';
      const series = [{ points: pts.map((x) => ({ t: x.t, v: x.v })), color, area: true }];
      legend.replaceChildren();
      if (isHist) {
        series.push({ points: pts.map((x) => ({ t: x.t, v: x.inv })), color: 'var(--mute)', width: 1.4, dash: '3 4' });
        legend.replaceChildren(h('span', null, h('i', { style: { background: color } }), 'Depotwert'), h('span', null, h('i', { class: 'dash', style: { color: 'var(--mute)' } }), 'Einstand'));
      }
      chart.set({
        series, ...lanes, measureKey, domain,
        quietPhases: isHist, // the line contains new money: the colour of a phase would contradict it
        measure: (i, j) => {
          const m = flows ? dietz(pts, i, j) : { gain: pts[j].v - pts[i].v, flow: 0, pct: pts[i].v ? (pts[j].v / pts[i].v - 1) * 100 : 0 };
          const y = isPrice ? perYear(m.pct, pts[j].t - pts[i].t) : undefined;
          return { tone: m.gain >= 0 ? 'up' : 'down', lines: [
            `${pct(m.pct)} · ${isPrice ? (m.gain >= 0 ? '+' : '−') + price(Math.abs(m.gain), cur) : money(m.gain, cur, { sign: true })}`,
            isPrice ? `Kurs ${price(pts[i].v, cur)} → ${price(pts[j].v, cur)}` : `Wert ${money(pts[i].v, cur, { decimals: 0 })} → ${money(pts[j].v, cur, { decimals: 0 })}`,
            ...(Math.abs(m.flow) >= 1 ? [m.flow > 0 ? `dazwischen neu investiert ${money(m.flow, cur, { decimals: 0 })}` : `dazwischen verkauft ${money(-m.flow, cur, { decimals: 0 })}`] : []),
            ...(y === undefined ? [] : [`${pct(y, { decimals: 1 })} pro Jahr`]),
            between(i, j)] };
        },
        baseline: flows ? undefined : first,
        markers: d.markers || [],
        yFmt: (v) => isPrice ? price(v, cur) : money(v, cur, { decimals: 0 }),
        xFmt,
        tip: (i, x) => [when(x.t), isPrice ? price(x.v, cur) : money(x.v, cur),
          flows ? `Gewinn ${money(gainAt(i), cur, { sign: true })} · ${pct(relAt(i))} aufs eingesetzte Geld` : `${pct(relAt(i))} ${today ? 'seit 0 Uhr' : 'im Zeitraum'}`,
          ...(flows && pts[i].n >= 1 ? [`neu investiert ${money(pts[i].n, cur)}`] : flows && pts[i].n <= -1 ? [`mehr verkauft als gekauft ${money(-pts[i].n, cur)}`] : []),
          ...(isHist && Number.isFinite(pts[i].inv) ? [`Einstand ${money(pts[i].inv, cur)}`] : [])],
      });
      note.textContent = [isHist ? 'Gewinn ohne neu investiertes Geld, Prozent bezogen auf das eingesetzte Geld. Die zeitgewichtete Rendite und den Vergleich mit Einzelwerten gibt es unter „Rendite“.' : d.note, d.unpriced?.length ? `Ohne Kursdaten, zum Einstand bewertet: ${d.unpriced.join(', ')}.` : ''].filter(Boolean).join(' ');
    }
    note.textContent = [note.textContent,
      trades.length ? 'Die Striche über dem Chart sind deine Trades: Käufe nach oben, Verkäufe nach unten, je höher, desto größer. Liegen mehrere dicht beieinander, teilen sie sich einen Strich.' : '',
      isHistory() && p.events ? `Die Balken unter dem Chart sind große Marktbewegungen mit bekanntem Grund. ${isDepot ? 'Daneben steht, was dein Depot in dieser Zeit gemacht hat, ohne neu investiertes Geld.' : 'Daneben steht, was der Kurs in dieser Zeit gemacht hat.'} Zeigst du auf einen Namen, färbt sich der Abschnitt. Tage ohne klaren Grund werden nicht markiert.` : '',
      'Im Chart mit gedrückter Maustaste von einem Punkt zum anderen ziehen zeigt die Entwicklung dazwischen. Ein Klick entfernt die Messung.'].filter(Boolean).join(' ');
    renderEventList(items, phaseIdx);
  }

  /** Phases and key days in one list, in order of time. */
  function eventItems() {
    if (!p.events || !isHistory() || !current?.events) return [];
    const { phases = [], events = [] } = current.events;
    return [...phases.map((x) => ({ ...x, phase: true })), ...events].sort((a, b) => (a.from || a.day).localeCompare(b.from || b.day));
  }

  /** One line for a key day: the detail of the cause it is named after, else who moved the depot. */
  function dayReason(x) {
    const c = (x.causes || []).find((y) => y.title === x.title) || (x.causes || []).find((y) => y.kind !== 'market');
    if (c) return c.detail.charAt(0).toUpperCase() + c.detail.slice(1);
    const top = isDepot ? x.contrib?.[0] : null;
    if (top && top.share > 0.2) return `${top.name} machte ${pct(Math.min(top.share, 1) * 100, { sign: false, decimals: 0 })} der Bewegung aus. Den Grund zeigen am ehesten die Schlagzeilen.`;
    return x.contrib?.length > 1 && isDepot ? x.contrib.slice(0, 2).map((y) => `${y.name} ${pct(y.ret * 100)}`).join(' · ') : 'Den Grund zeigen am ehesten die Schlagzeilen vom Tag.';
  }

  function renderEventList(items, phaseIdx) {
    if (!isHistory() || !p.events || !current.events) { eventList.replaceChildren(); return; }
    if (!items.length) { fill(eventList, h('p', { class: 'mute small', style: { margin: '12px 0 0' } }, 'In diesem Zeitraum gab es keine außergewöhnliche Bewegung mit einem klaren Grund.')); return; }
    const base = current.events.base || o.base;
    const LIMIT = 5;
    const visible = showAllEvents || items.length <= LIMIT + 1 || openEvent >= LIMIT ? items : items.slice(0, LIMIT);
    fill(eventList,
      h('h3', null, 'Was den Chart bewegt hat'),
      ...visible.map((x) => {
        const k = items.indexOf(x);
        const open = k === openEvent;
        const mark = x.phase ? phaseIdx.indexOf(k) : -1;
        const why = x.phase ? x.reason : dayReason(x);
        const who = x.phase ? [moversText(x, base), newMoneyText(x, base)].filter(Boolean).join(' ') : '';
        return h('div', { class: 'ev-row' + (open ? ' open' : ''), 'data-k': k, onpointerenter: () => { if (mark >= 0) chart.mark(mark); }, onpointerleave: () => chart.mark(-1) },
          h('button', { type: 'button', class: 'ev-head', 'aria-expanded': String(open), onclick: () => { openEvent = open ? -1 : k; draw(); } },
            h('span', { class: `ev-num ${x.phase ? 'span ' : ''}${(x.phase ? x.dir : x.ret) >= 0 ? 'up' : 'down'}` }, String(k + 1)),
            h('span', { class: 'ev-title' }, h('b', null, x.title), h('span', { class: 'ev-date mute small' }, x.phase ? spanLabel(x.from, x.to) : dayLabel(x.day)), why ? h('span', { class: 'ev-why small' }, why) : null, who ? h('span', { class: 'ev-who small' }, who) : null),
            h('span', { class: 'ev-impact' }, h('b', { class: cls(x.ret) }, impactText(x, base)), Number.isFinite(x.bench) ? h('span', { class: 'mute small' }, `${current.events.benchName} ${pct(x.bench * 100)}`) : null)),
          open ? eventDetail(x, base) : null);
      }),
      items.length > visible.length || (showAllEvents && items.length > LIMIT + 1)
        ? h('button', { type: 'button', class: 'link small ev-more', onclick: () => { showAllEvents = !showAllEvents; draw(); } }, showAllEvents ? 'Weniger anzeigen' : `Alle ${items.length} anzeigen`)
        : null);
  }

  function eventDetail(ev, base) {
    const news = h('div', { class: 'ev-news' });
    const keys = ev.phase ? [] : isDepot ? (ev.contrib || []).slice(0, 2).map((c) => c.key) : [o.key];
    const move = ev.phase ? `${current.events.benchName} ${pct((ev.bench ?? ev.ret) * 100)}` : isDepot ? (ev.contrib || []).slice(0, 2).map((c) => `${c.name} ${pct(c.ret * 100)}`).join(', ') : pct(ev.ret * 100);
    const q = ev.phase ? { from: ev.from, to: ev.to, keys, move } : { day: ev.day, keys, move };
    const loadNews = async (btn) => {
      btn.disabled = true; btn.textContent = 'Lädt …';
      try {
        const r = await cached(`news|${ev.day || ev.from + ev.to}|${keys.join(',')}`, () => api.eventHeadlines(q), 6 * 3600e3);
        btn.parentElement?.remove();
        fill(news,
          r.summary ? h('p', { class: 'ev-summary' }, h('b', null, 'Einordnung von Claude: '), r.summary) : null,
          r.headlines?.length
            ? h('ul', null, r.headlines.map((x) => h('li', null, link(x.url, x.title), x.source ? h('span', { class: 'mute small' }, ` · ${x.source}`) : null)))
            : h('p', { class: 'mute small' }, 'Keine Schlagzeilen aus dieser Zeit gefunden.'));
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Erneut versuchen';
        news.replaceChildren(h('p', { class: 'mute small' }, 'Schlagzeilen konnten nicht geladen werden: ' + (e.message || e)));
      }
    };
    const TAG = { earnings: 'Quartalszahlen', macro: 'Makro', market: 'Gesamtmarkt', phase: 'Marktphase' };
    return h('div', { class: 'ev-detail' },
      ev.causes?.length || ev.days?.length || ev.run?.days > 1 ? h('ul', { class: 'ev-causes' },
        (ev.causes || []).map((c) => h('li', null, h('span', { class: 'tag' }, TAG[c.kind] || ''), ' ', c.kind === 'earnings' ? c.detail : `${c.title}: ${c.detail}`)),
        ev.days?.length ? h('li', null, h('span', { class: 'tag' }, 'Stärkste Tage'), ' ', ev.days.map((x) => `${dayLabel(x.day, { day: 'numeric', month: 'short' })} ${pct(x.ret * 100)}${x.macro ? ` (${x.macro})` : ''}`).join(' · ')) : null,
        ev.run && ev.run.days > 1 ? h('li', null, h('span', { class: 'tag' }, 'Mehrere Tage'), ` ${spanLabel(ev.run.from, ev.run.to)}: ${pct(ev.run.ret * 100)}${isDepot ? ` (${money(ev.run.gain, base, { sign: true, decimals: 0 })})` : ''}`) : null) : null,
      isDepot && ev.contrib?.length ? h('table', { class: 'ev-contrib small' },
        h('thead', null, h('tr', null, h('th', null, 'Was dein Depot bewegt hat'), h('th', { class: 'r' }, ev.phase ? 'Kurs in der Zeit' : 'Kurs am Tag'), h('th', { class: 'r' }, 'Wirkung aufs Depot'), h('th', { class: 'r' }, 'Anteil'))),
        h('tbody', null, ev.contrib.map((c) => h('tr', null, h('td', null, c.name), h('td', { class: 'r ' + cls(c.ret) }, pct(c.ret * 100)), h('td', { class: 'r ' + cls(c.gain) }, money(c.gain, base, { sign: true, decimals: 0 })), h('td', { class: 'r mute' }, pct(c.share * 100, { sign: false, decimals: 0 })))))) : null,
      h('div', { class: 'ev-load' }, h('button', { type: 'button', class: 'btn small', onclick: (e) => loadNews(e.currentTarget) }, ev.phase ? 'Schlagzeilen aus dieser Zeit laden' : 'Schlagzeilen vom Tag laden'), h('span', { class: 'mute small' }, ' Sucht bei Google News.')),
      news);
  }

  controls();
  refresh();
  const el = h('section', { class: 'card' },
    h('header', null,
      h('div', { class: 'chart-head' }, h('h2', null, o.title), change, sub),
      h('div', { class: 'grow' }), modeWrap, segWrap),
    compareRow,
    box, h('div', { class: 'chart-foot' }, legend, h('div', { class: 'chart-foot-right' }, toggles, noteBtn)), note, eventList);
  /** A live price moves the end of today's line; not while somebody reads or measures in the chart. */
  function tick(v, at) {
    const pts = current?.d?.points;
    if (p.range !== '1D' || !pts?.length || !(v > 0) || !el.isConnected) return;
    const last = pts[pts.length - 1];
    if (at < last.t || !(last.v > 0) || Math.abs(v / last.v - 1) > 0.2) return;
    const next = { ...last, t: at, v, ...(Number.isFinite(last.r) ? { r: ((1 + last.r / 100) * (v / last.v) - 1) * 100 } : {}) };
    if (Math.floor(at / 60e3) > Math.floor(last.t / 60e3)) pts.push(next); else pts[pts.length - 1] = next;
    if (current.d.session) delete current.d.session; // trading has begun
    if (Date.now() - drawn < 2500 || box.matches(':hover')) return;
    drawn = Date.now();
    draw();
  }
  let drawn = 0;
  cards.set(o.key, { el, refresh, tick, at: Date.now() });
  if (cards.size > 12) cards.delete(cards.keys().next().value);
  return el;
}
