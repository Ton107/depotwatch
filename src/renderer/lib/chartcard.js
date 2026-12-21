import { h, link, fill } from './dom.js';
import { lineChart } from './chart.js';
import { money, pct, price, cls } from './format.js';
import { api } from './api.js';
import { seg, toast } from './ui.js';
import { dietz, chain, span, perYear } from './measure.js';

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
  let openEvent = -1;
  let showAllEvents = false;
  let showNote = false;
  let shown = '';           // period on screen: refreshing it does not blank the chart

  const isHistory = () => !['1D', '1W'].includes(p.range);

  function controls() {
    segWrap.replaceChildren(seg(RANGES, p.range, (r) => { p.range = r; openEvent = -1; controls(); refresh(); }, 'Zeitraum'));
    modeWrap.replaceChildren(isDepot && isHistory()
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
    if (!isDepot || !isHistory() || !d) { compareRow.replaceChildren(); return; }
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
    const sold = list.filter((x) => !x.open && match(x));
    const short = (day) => (day ? dayLabel(day, { month: 'short', year: '2-digit' }) : '');
    const search = h('input', { type: 'search', placeholder: 'Wert suchen …', value: menuFilter, 'aria-label': 'Wert suchen',
      oninput: (e) => { menuFilter = e.target.value; const pos = e.target.selectionStart; compareChips(d); const n = compareRow.querySelector('.cmp-menu input'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } });
    const menu = menuOpen ? h('div', { class: 'cmp-menu', role: 'menu', onkeydown: (e) => { if (e.key === 'Escape') close(); } },
      list.length > 8 ? search : null,
      d.benchName && (!q || d.benchName.toLowerCase().includes(q)) ? [h('div', { class: 'cmp-group' }, 'Index'), item(d.benchName, 'Vergleichsindex', benchOn, 'var(--accent)', () => { p.bench = !benchOn; if (p.bench) p.mode = 'return'; controls(); draw(); }, true)] : null,
      open.length ? [h('div', { class: 'cmp-group' }, 'Im Depot'), ...open.map((x) => item(x.name, x.first ? `seit ${short(x.first)}` : '', p.compare.includes(x.key), colors[x.key] || 'var(--mute)', () => togglePos(x.key)))] : null,
      sold.length ? [h('div', { class: 'cmp-group' }, 'Verkauft'), ...sold.map((x) => item(x.name, x.last ? `bis ${short(x.last)}` : '', p.compare.includes(x.key), colors[x.key] || 'var(--mute)', () => togglePos(x.key)))] : null,
      !open.length && !sold.length && q ? h('p', { class: 'mute small', style: { padding: '6px 10px' } }, 'Kein Treffer.') : null,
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
    await Promise.all(p.compare.map(async (key) => {
      try { out[key] = await cached(`ov|${key}|${p.range}`, () => api.chartOverlay({ key, range: p.range })); } catch (e) { out[key] = { key, points: [], error: e.message }; }
    }));
    if (my === seq && current) current.overlays = out;
  }

  function eventTip(ev, base, n) {
    const lines = [`${n}  ${dayLabel(ev.day)} · ${ev.title}`];
    if (isDepot) lines.push({ text: `Depot ${pct(ev.ret * 100)} (${money(ev.gain, base, { sign: true, decimals: 0 })})`, color: ev.ret >= 0 ? 'var(--up)' : 'var(--down)' });
    else lines.push({ text: `Kurs ${pct(ev.ret * 100)} an einem Tag`, color: ev.ret >= 0 ? 'var(--up)' : 'var(--down)' });
    for (const c of (ev.causes || []).slice(0, 3)) if (c.title !== ev.title || c.detail) lines.push(c.title === ev.title ? c.detail : `${c.title}: ${c.detail}`);
    if (isDepot) for (const c of (ev.contrib || []).slice(0, 3)) lines.push(`${c.name} ${pct(c.ret * 100)} (${money(c.gain, base, { sign: true, decimals: 0 })})`);
    if (ev.run && ev.run.days > 1) lines.push(`über ${ev.run.days} Tage zusammen ${pct(ev.run.ret * 100)}`);
    lines.push('Klick für Details und Schlagzeilen');
    return lines;
  }

  function tradeTip(m) {
    const KIND = { new: 'Neu gekauft', buy: 'Nachkauf', sell: 'Teilverkauf', exit: 'Komplett verkauft', mixed: 'Kauf und Verkauf' };
    const lines = [`${dayLabel(m.day)} · ${KIND[m.kind]}`];
    for (const x of m.items.slice(0, 6)) {
      const what = x.type === 'BUY' ? (x.first ? 'Neu' : 'Kauf') : x.last ? 'Verkauf (alles)' : 'Verkauf';
      lines.push({ text: `${what}: ${x.name} · ${money(Math.abs(x.amount), o.base, { decimals: 0 })}`, color: x.type === 'BUY' ? 'var(--up)' : 'var(--down)' });
    }
    if (m.items.length > 6) lines.push(`und ${m.items.length - 6} weitere`);
    return lines;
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

    // key events and own trades (history ranges)
    const evs = p.events && isHistory() ? (current.events?.events || []) : [];
    const events = evs.map((ev, k) => ({ t: Date.parse(ev.day + 'T12:00:00Z'), label: String(k + 1), tone: ev.ret >= 0 ? 'up' : 'down', active: k === openEvent, tip: eventTip(ev, current.events?.base || o.base, k + 1) }));
    const trades = isDepot && p.trades && isHistory() ? (d.trades || []).map((m) => ({ t: Date.parse(m.day + 'T12:00:00Z'), kind: m.kind, tip: tradeTip(m) })) : [];
    const onEvent = (k) => { openEvent = openEvent === k ? -1 : k; if (k >= 3) showAllEvents = true; draw(); };

    fill(toggles, ...(isHistory() ? [
      h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: p.events, onchange: (e) => { p.events = e.target.checked; openEvent = -1; draw(); if (p.events) loadEvents(); } }), 'Wichtige Ereignisse'),
      isDepot ? h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: p.trades, onchange: (e) => { p.trades = e.target.checked; draw(); } }), 'Käufe und Verkäufe') : null,
    ] : []));

    if (d.kind === 'history' && p.mode === 'return') {
      const last = pts[pts.length - 1];
      const comparing = p.compare.length > 0;
      change.textContent = pct(last.r);
      change.className = 'chg ' + cls(last.r);
      const hasB = p.bench && pts.some((x) => Number.isFinite(x.b));
      sub.textContent = hasB ? `${d.benchName}: ${pct([...pts].reverse().find((x) => Number.isFinite(x.b)).b)}` : '';
      const depotColor = comparing ? 'var(--ink)' : last.r >= 0 ? 'var(--up)' : 'var(--down)';
      const colors = colorsFor(d.compare || []);
      const ovs = p.compare.map((k) => current.overlays?.[k]).filter((x) => x && x.points?.length > 1);
      const series = [
        { points: pts.map((x) => ({ t: x.t, v: x.r })), color: depotColor, area: !comparing, width: comparing ? 2.4 : 2, label: comparing ? 'Depot' : '' },
        ...(hasB ? [{ points: pts.map((x) => ({ t: x.t, v: x.b })), color: 'var(--accent)', width: 1.6, dash: '5 4' }] : []),
        ...ovs.map((ov) => ({ points: ov.points, color: colors[ov.key], width: 1.8, label: ov.name })),
      ];
      // value of a compared line at a time (only inside its own period)
      const at = (ov, t) => {
        const q = ov.points;
        if (t < q[0].t - 864e5 || t > q[q.length - 1].t + 864e5) return undefined;
        let a = 0, b = q.length - 1;
        while (b - a > 1) { const m = (a + b) >> 1; if (q[m].t <= t) a = m; else b = m; }
        return Math.abs(q[a].t - t) <= Math.abs(q[b].t - t) ? q[a].v : q[b].v;
      };
      fill(legend,
        h('span', null, h('i', { style: { background: depotColor } }), 'Dein Depot (zeitgewichtet)'),
        hasB ? h('span', null, h('i', { class: 'dash', style: { background: 'var(--accent)' } }), d.benchName) : null,
        ...ovs.map((ov) => h('span', null, h('i', { style: { background: colors[ov.key] } }), `${ov.name} ${ov.sinceBuy ? `seit Kauf ${dayLabel(ov.start, { day: 'numeric', month: 'short', year: '2-digit' })}` : `seit ${dayLabel(ov.start, { day: 'numeric', month: 'short', year: '2-digit' })}`}`)));
      chart.set({
        series, events, trades, onEvent, measureKey,
        measure: (i, j) => {
          const r = chain(pts[i].r, pts[j].r);
          const y = perYear(r, pts[j].t - pts[i].t);
          const b = hasB && Number.isFinite(pts[i].b) && Number.isFinite(pts[j].b) ? chain(pts[i].b, pts[j].b) : undefined;
          return { tone: r >= 0 ? 'up' : 'down', lines: [pct(r),
            { text: `Depot${y === undefined ? '' : `, ${pct(y, { decimals: 1 })} pro Jahr`}`, color: depotColor },
            ...(b === undefined ? [] : [{ text: `${d.benchName} ${pct(b)}`, color: 'var(--accent)' }]),
            ...ovs.map((ov) => { const a = at(ov, pts[i].t), z = at(ov, pts[j].t); return a === undefined || z === undefined ? null : { text: `${ov.name} ${pct(chain(a, z))}`, color: colors[ov.key] }; }).filter(Boolean),
            between(i, j)] };
        },
        baseline: 0,
        yFmt: (v) => pct(v, { decimals: v && Math.abs(v) < 10 ? 1 : 0 }),
        xFmt,
        tip: (i, x) => [when(x.t),
          { text: `Depot ${pct(pts[i].r)}`, color: depotColor },
          ...(hasB && Number.isFinite(pts[i].b) ? [{ text: `${d.benchName} ${pct(pts[i].b)}`, color: 'var(--accent)' }] : []),
          ...ovs.map((ov) => { const v = at(ov, x.t); return v === undefined ? null : { text: `${ov.name} ${pct(v)}`, color: colors[ov.key] }; }).filter(Boolean)],
      });
      note.textContent = comparing
        ? 'Depot zeitgewichtet. Einzelwerte als Kursentwicklung in Euro ab dem ersten Kauf (oder ab Beginn des Zeitraums), ohne Dividenden.'
        : (d.note || '');
    } else {
      const first = d.baseline ?? pts[0].v;
      const last = pts[pts.length - 1].v;
      const isHist = d.kind === 'history';
      // in the history, new money is not a gain: subtract what was paid in
      const gainAt = (i) => (isHist ? pts[i].v - first - (pts[i].n || 0) : pts[i].v - first);
      // percent on the money actually at work (Modified Dietz): start value plus each deposit,
      // weighted by how long it was invested. Same sign as the gain in euro.
      const relAt = (i) => (isHist ? dietz(pts, 0, i).pct : first ? (pts[i].v / first - 1) * 100 : 0);
      const diff = gainAt(pts.length - 1);
      const rel = relAt(pts.length - 1);
      const isPrice = d.kind === 'price';
      change.textContent = isPrice ? `${pct(rel)}` : `${money(diff, cur, { sign: true })} · ${pct(rel)}`;
      change.className = 'chg ' + cls(diff);
      sub.textContent = isPrice ? `Kurs ${price(last, cur)}` : `Wert ${money(last, cur)}`;
      if (d.session) {
        const s = d.session;
        sub.textContent += ` · heute noch kein Handel, zuletzt ${dayLabel(s.day, { weekday: 'short', day: 'numeric', month: 'short' })}: ${isPrice ? '' : money(s.abs, cur, { sign: true }) + ' · '}${pct(s.pct)}`;
      }
      const color = diff >= 0 ? 'var(--up)' : 'var(--down)';
      const series = [{ points: pts.map((x) => ({ t: x.t, v: x.v })), color, area: true }];
      if (isHist) {
        series.push({ points: pts.map((x) => ({ t: x.t, v: x.inv })), color: 'var(--mute)', width: 1.4, dash: '3 4' });
        legend.replaceChildren(h('span', null, h('i', { style: { background: color } }), 'Depotwert'), h('span', null, h('i', { class: 'dash', style: { background: 'var(--mute)' } }), 'Einstand'));
      }
      chart.set({
        series, events, trades, onEvent, measureKey, domain,
        measure: (i, j) => {
          const m = isHist ? dietz(pts, i, j) : { gain: pts[j].v - pts[i].v, flow: 0, pct: pts[i].v ? (pts[j].v / pts[i].v - 1) * 100 : 0 };
          const y = isPrice ? perYear(m.pct, pts[j].t - pts[i].t) : undefined;
          return { tone: m.gain >= 0 ? 'up' : 'down', lines: [
            `${pct(m.pct)} · ${isPrice ? (m.gain >= 0 ? '+' : '−') + price(Math.abs(m.gain), cur) : money(m.gain, cur, { sign: true })}`,
            isPrice ? `Kurs ${price(pts[i].v, cur)} → ${price(pts[j].v, cur)}` : `Wert ${money(pts[i].v, cur, { decimals: 0 })} → ${money(pts[j].v, cur, { decimals: 0 })}`,
            ...(Math.abs(m.flow) >= 1 ? [m.flow > 0 ? `dazwischen neu investiert ${money(m.flow, cur, { decimals: 0 })}` : `dazwischen verkauft ${money(-m.flow, cur, { decimals: 0 })}`] : []),
            ...(y === undefined ? [] : [`${pct(y, { decimals: 1 })} pro Jahr`]),
            between(i, j)] };
        },
        baseline: isHist ? undefined : first,
        markers: d.markers || [],
        yFmt: (v) => isPrice ? price(v, cur) : money(v, cur, { decimals: 0 }),
        xFmt,
        tip: (i, x) => [when(x.t), isPrice ? price(x.v, cur) : money(x.v, cur),
          isHist ? `Gewinn ${money(gainAt(i), cur, { sign: true })} · ${pct(relAt(i))} aufs eingesetzte Geld` : `${pct(relAt(i))} ${today ? 'seit 0 Uhr' : 'im Zeitraum'}`,
          ...(isHist && pts[i].n >= 1 ? [`neu investiert ${money(pts[i].n, cur)}`] : isHist && pts[i].n <= -1 ? [`mehr verkauft als gekauft ${money(-pts[i].n, cur)}`] : []),
          ...(isHist && Number.isFinite(pts[i].inv) ? [`Einstand ${money(pts[i].inv, cur)}`] : [])],
      });
      note.textContent = [isHist ? 'Gewinn ohne neu investiertes Geld, Prozent bezogen auf das eingesetzte Geld. Die zeitgewichtete Rendite und den Vergleich mit Einzelwerten gibt es unter „Rendite“.' : d.note, d.unpriced?.length ? `Ohne Kursdaten, zum Einstand bewertet: ${d.unpriced.join(', ')}.` : ''].filter(Boolean).join(' ');
    }
    note.textContent = [note.textContent, 'Im Chart mit gedrückter Maustaste von einem Punkt zum anderen ziehen zeigt die Entwicklung dazwischen. Ein Klick entfernt die Messung.'].filter(Boolean).join(' ');
    renderEventList(evs);
  }

  function renderEventList(evs) {
    if (!evs.length) { eventList.replaceChildren(); return; }
    const base = current.events?.base || o.base;
    const LIMIT = 3;
    const visible = showAllEvents || evs.length <= LIMIT + 1 ? evs : evs.slice(0, LIMIT);
    eventList.replaceChildren(
      h('h3', null, `Wichtige Ereignisse im Zeitraum (${evs.length})`),
      ...visible.map((ev) => { const k = evs.indexOf(ev);
        const open = k === openEvent;
        const row = h('div', { class: 'ev-row' + (open ? ' open' : '') },
          h('button', { type: 'button', class: 'ev-head', 'aria-expanded': String(open), onclick: () => { openEvent = open ? -1 : k; draw(); } },
            h('span', { class: 'ev-num ' + (ev.ret >= 0 ? 'up' : 'down') }, String(k + 1)),
            h('span', { class: 'ev-date mute small' }, dayLabel(ev.day)),
            h('span', { class: 'ev-title' }, h('b', null, ev.title),
              isDepot && ev.contrib?.length ? h('span', { class: 'mute small' }, ev.contrib.slice(0, 2).map((c) => `${c.name} ${pct(c.ret * 100)}`).join(' · ')) : null),
            h('span', { class: 'ev-impact ' + cls(ev.ret) }, isDepot ? `${pct(ev.ret * 100)} · ${money(ev.gain, base, { sign: true, decimals: 0 })}` : pct(ev.ret * 100))),
          open ? eventDetail(ev, base) : null);
        return row;
      }),
      evs.length > visible.length || showAllEvents && evs.length > LIMIT + 1
        ? h('button', { type: 'button', class: 'link small ev-more', onclick: () => { showAllEvents = !showAllEvents; draw(); } }, showAllEvents ? 'Weniger anzeigen' : `Alle ${evs.length} Ereignisse anzeigen`)
        : null);
  }

  function eventDetail(ev, base) {
    const news = h('div', { class: 'ev-news' });
    const keys = isDepot ? (ev.contrib || []).slice(0, 2).map((c) => c.key) : [o.key];
    const move = isDepot ? (ev.contrib || []).slice(0, 2).map((c) => `${c.name} ${pct(c.ret * 100)}`).join(', ') : pct(ev.ret * 100);
    const loadNews = async (btn) => {
      btn.disabled = true; btn.textContent = 'Lädt …';
      try {
        const r = await cached(`news|${ev.day}|${keys.join(',')}`, () => api.eventHeadlines({ day: ev.day, keys, move }), 6 * 3600e3);
        btn.parentElement?.remove();
        fill(news,
          r.summary ? h('p', { class: 'ev-summary' }, h('b', null, 'Einordnung von Claude: '), r.summary) : null,
          r.headlines?.length
            ? h('ul', null, r.headlines.map((x) => h('li', null, link(x.url, x.title), x.source ? h('span', { class: 'mute small' }, ` · ${x.source}`) : null)))
            : h('p', { class: 'mute small' }, 'Keine Schlagzeilen zu diesem Tag gefunden.'));
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Erneut versuchen';
        news.replaceChildren(h('p', { class: 'mute small' }, 'Schlagzeilen konnten nicht geladen werden: ' + (e.message || e)));
      }
    };
    return h('div', { class: 'ev-detail' },
      h('ul', { class: 'ev-causes' },
        (ev.causes || []).map((c) => h('li', null, h('span', { class: 'tag' }, { earnings: 'Quartalszahlen', macro: 'Makro', market: 'Gesamtmarkt' }[c.kind] || ''), ' ', c.kind === 'earnings' ? c.detail : `${c.title}: ${c.detail}`)),
        ev.run && ev.run.days > 1 ? h('li', null, h('span', { class: 'tag' }, 'Mehrere Tage'), ` ${dayLabel(ev.run.from)} bis ${dayLabel(ev.run.to)}: ${pct(ev.run.ret * 100)}${isDepot ? ` (${money(ev.run.gain, base, { sign: true, decimals: 0 })})` : ''}`) : null),
      isDepot && ev.contrib?.length ? h('table', { class: 'ev-contrib small' },
        h('thead', null, h('tr', null, h('th', null, 'Was bewegt hat'), h('th', { class: 'r' }, 'Kurs am Tag'), h('th', { class: 'r' }, 'Wirkung aufs Depot'), h('th', { class: 'r' }, 'Anteil'))),
        h('tbody', null, ev.contrib.map((c) => h('tr', null, h('td', null, c.name), h('td', { class: 'r ' + cls(c.ret) }, pct(c.ret * 100)), h('td', { class: 'r ' + cls(c.gain) }, money(c.gain, base, { sign: true, decimals: 0 })), h('td', { class: 'r mute' }, pct(c.share * 100, { sign: false, decimals: 0 })))))) : null,
      h('div', { class: 'ev-load' }, h('button', { type: 'button', class: 'btn small', onclick: (e) => loadNews(e.currentTarget) }, 'Schlagzeilen vom Tag laden'), h('span', { class: 'mute small' }, ' Sucht bei Google News nach den Werten, die am meisten bewegt haben.')),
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
  cards.set(o.key, { el, refresh, at: Date.now() });
  if (cards.size > 12) cards.delete(cards.keys().next().value);
  return el;
}
