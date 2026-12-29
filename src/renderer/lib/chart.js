import { h, clear } from './dom.js';

/**
 * Small SVG line chart with hover, several series, a dashed baseline and trade markers.
 *
 * chart.set({
 *   series: [{ points: [{t, v}], color: 'var(--up)', width: 2, dash: '', area: true }],
 *   baseline: number | undefined,
 *   yFmt: v => string, tip: (i, pt) => [title, ...lines],
 *   markers: [{ t, type: 'BUY'|'SELL', label }],
 *   events: [{ t, label, tone: 'up'|'down', tip: [lines] }]   numbered badges under the plot
 *   phases: [{ from, to, label, title, short, value, tone, active, size, tip: [lines], note }]   shaded
 *     time spans with a (short) name under the plot; value = { of, text } what the span did ("Depot",
 *     "−8,2 %"), shown under the name if there is room; note = lines for the tooltip inside the span
 *   quietPhases: no shading until a phase is picked by its name, for lines that do not show its move
 *   trades: [{ t, buy, sell, ... }]   own trades: small bars above the plot, buys up, sells down;
 *     trades closer than a few pixels share one bar
 *   tradeTip: trades => [lines],   tooltip of one bar
 *   onEvent: i => void, onPhase: i => void   click on a badge or a phase name
 *   onHover: phase index | -1 => void
 *   series[].label: direct label at the end of a line
 *   series[].points[].h: 1 = held, 0 = not; held stretches are drawn strong, the rest faint
 *   tip lines may be strings or { text, color }
 *   xFmt: t => string,
 *   domain: [from, to]   time axis with fixed ends (the day chart); the line may end earlier
 *   measure: (i, j) => ({ tone: 'up'|'down', lines: [...] })   text for the range between two
 *     points, picked by dragging across the chart; a click or Escape removes it
 *   measureKey: string   the picked range survives redraws as long as this stays the same
 *   empty: 'text when there are no points'
 * })
 */
export function lineChart(box) {
  box.classList.add('chartbox');
  const svg = h('svg:svg', { role: 'img', 'aria-label': 'Chart' });
  const tip = h('div', { class: 'tip', hidden: true });
  const empty = h('div', { class: 'empty', hidden: true });
  const readout = h('div', { class: 'measure', hidden: true });
  let measureKey;
  box.append(svg, readout, tip, empty);
  let cfg = null;
  let geo = null;
  let sel = null;    // picked range { a, b } as times
  let readoutBelow = false;
  let drag = null;   // while the button is down { i, x, moved }

  const S = (tag, attrs, style) => {
    const el = h('svg:' + tag, attrs);
    if (style) Object.assign(el.style, style);
    return el;
  };

  function draw() {
    clear(svg);
    tip.hidden = true;
    readout.hidden = true;
    const series = (cfg?.series || []).filter((s) => s.points && s.points.length > 1);
    if (!series.length) { empty.hidden = false; empty.textContent = cfg?.empty || 'Keine Daten'; geo = null; return; }
    empty.hidden = true;
    const W = box.clientWidth || 600;
    const H = box.clientHeight || 300;
    const hasTrades = (cfg.trades || []).length > 0;
    const main = series[0].points;
    const t0 = main[0].t, t1 = main[main.length - 1].t;
    const events = (cfg.events || []).map((ev, k) => ({ ev, k })).filter(({ ev }) => ev.t >= t0 - 864e5 && ev.t <= t1 + 864e5);
    const phases = (cfg.phases || []).map((ph, k) => ({ ph, k })).filter(({ ph }) => ph.to > t0 && ph.from < t1);
    const phaseLane = phases.length ? (phases.some(({ ph }) => ph.value) ? 38 : 24) : 0, eventLane = events.length ? 24 : 0;
    const padL = 8, padR = 64, padT = hasTrades ? 30 : 10, padB = 22 + phaseLane + eventLane;
    let lo = Infinity, hi = -Infinity;
    for (const s of series) for (const p of s.points) if (Number.isFinite(p.v)) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }
    if (Number.isFinite(cfg.baseline)) { lo = Math.min(lo, cfg.baseline); hi = Math.max(hi, cfg.baseline); }
    if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
    const padV = (hi - lo) * 0.08;
    lo -= padV; hi += padV;
    // index-based x for the main series keeps gaps (nights, weekends) out of the picture
    const n = main.length;
    const dom = cfg.domain && cfg.domain[1] > cfg.domain[0] ? cfg.domain : null;
    const XT = dom ? (t) => padL + Math.max(0, Math.min(1, (t - dom[0]) / (dom[1] - dom[0]))) * (W - padL - padR) : null;
    const X = dom ? (i) => XT(main[i].t) : (i) => padL + (i / (n - 1)) * (W - padL - padR);
    const Y = (v) => padT + ((hi - v) / (hi - lo)) * (H - padT - padB);
    const idxOf = (t) => {
      let a = 0, b = n - 1;
      while (b - a > 1) { const m = (a + b) >> 1; if (main[m].t <= t) a = m; else b = m; }
      return Math.abs(main[a].t - t) <= Math.abs(main[b].t - t) ? a : b;
    };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    // market phases: shaded spans behind everything else
    const phaseGeo = phases.map(({ ph, k }) => {
      const a = X(idxOf(Math.max(ph.from, t0))), b = X(idxOf(Math.min(ph.to, t1)));
      const w = Math.max(5, b - a), x1 = Math.min(a, W - padR - w), color = ph.tone === 'up' ? 'var(--up)' : 'var(--down)';
      const el = S('rect', { x: x1, y: padT, width: w, height: H - padT - padB, class: 'phase' + (cfg.quietPhases ? ' quiet' : '') + (ph.active ? ' on' : '') }, { fill: color });
      const bar = S('rect', { x: x1, y: H - padB, width: w, height: 3, rx: 1.5 }, { fill: color });
      svg.append(el, bar);
      return { ph, k, x1, x2: x1 + w, el, color };
    });

    // horizontal grid and y labels
    const ticks = 4;
    for (let k = 0; k <= ticks; k++) {
      const v = lo + ((hi - lo) * k) / ticks;
      const y = Y(v);
      svg.append(S('line', { x1: padL, x2: W - padR, y1: y, y2: y }, { stroke: 'var(--line)', strokeWidth: 1 }));
      const tx = S('text', { x: W - padR + 8, y: y + 4, 'font-size': 11 }, { fill: 'var(--mute)' });
      tx.textContent = (cfg.yFmt || String)(v);
      svg.append(tx);
    }
    if (Number.isFinite(cfg.baseline)) {
      svg.append(S('line', { x1: padL, x2: W - padR, y1: Y(cfg.baseline), y2: Y(cfg.baseline), 'stroke-dasharray': '4 4' }, { stroke: 'var(--mute)', strokeWidth: 1, opacity: 0.7 }));
    }

    // series (other series are mapped onto the main series' x by time)
    series.forEach((s, si) => {
      const src = si === 0 ? s.points : s.points.filter((p) => Number.isFinite(p.v));
      const pts = src.map((p, i) => [si === 0 ? X(i) : X(idxOf(p.t)), Y(p.v)]);
      if (pts.length < 2) return;
      const line = (list) => list.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
      const d = line(pts);
      if (src.some((p) => p.h !== undefined)) { drawHeld(s, src, pts, line); return; }
      if (s.area && (!phaseGeo.length || cfg.quietPhases)) { // next to shaded phases a second colour would only mix
        svg.append(S('path', { d: `${d}L${pts[pts.length - 1][0].toFixed(1)},${H - padB}L${pts[0][0].toFixed(1)},${H - padB}Z` }, { fill: s.color, opacity: 0.08 }));
      }
      svg.append(S('path', { d, 'stroke-dasharray': s.dash || '' }, { fill: 'none', stroke: s.color, strokeWidth: s.width || 2, strokeLinejoin: 'round', strokeLinecap: 'round' }));
    });

    /** A compared security: faint over the whole time, strong while it was in the depot. */
    function drawHeld(s, src, pts, line) {
      const stroke = { fill: 'none', stroke: s.color, strokeLinejoin: 'round', strokeLinecap: 'round' };
      svg.append(S('path', { d: line(pts) }, { ...stroke, strokeWidth: 1.3, opacity: 0.5 }));
      const last = src.length - 1;
      for (let i = 0; i <= last; i++) {
        if (!src[i].h) continue;
        let j = i;
        while (j < last && src[j + 1].h) j++;
        if (j > i) svg.append(S('path', { d: line(pts.slice(i, j + 1)) }, { ...stroke, strokeWidth: 2.8 }));
        // where the holding begins and ends, unless that is outside the chart
        for (const k of new Set([i, j])) if ((k === i && i > 0) || (k === j && j < last)) svg.append(S('circle', { cx: pts[k][0], cy: pts[k][1], r: 3.6 }, { fill: 'var(--panel)', stroke: s.color, strokeWidth: 2 }));
        i = j;
      }
    }

    // direct labels at the line ends, pushed apart so they do not overlap
    const ends = series.filter((s) => s.label).map((s) => {
      const last = [...s.points].reverse().find((p) => Number.isFinite(p.v));
      return last ? { s, x: X(s === series[0] ? n - 1 : idxOf(last.t)), y: Y(last.v) } : null;
    }).filter(Boolean).sort((a, b) => a.y - b.y);
    for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 14) ends[k].y = ends[k - 1].y + 14;
    for (const e of ends) {
      const tx = S('text', { x: Math.max(padL + 40, e.x - 6), y: Math.min(H - padB - 4, Math.max(padT + 10, e.y - 7)), 'font-size': 11, 'text-anchor': 'end', 'paint-order': 'stroke', 'font-weight': 600 },
        { fill: 'var(--ink)', stroke: 'var(--panel)', strokeWidth: 3, strokeLinejoin: 'round' });
      tx.textContent = e.s.label;
      svg.append(tx);
    }

    // own trades above the plot: one thin bar per few pixels, buys up and sells down by amount
    const tradeGeo = [];
    if (hasTrades) {
      const BIN = 7, MID = 14, MAX = 11;
      const bins = new Map();
      for (const m of cfg.trades) {
        if (m.t < t0 - 864e5 || m.t > t1 + 864e5) continue;
        const k = Math.floor((X(idxOf(m.t)) - padL) / BIN);
        const bin = bins.get(k) || { x: padL + k * BIN + BIN / 2, buy: 0, sell: 0, list: [] };
        bin.buy += m.buy || 0; bin.sell += m.sell || 0; bin.list.push(m);
        bins.set(k, bin);
      }
      const top = Math.max(...[...bins.values()].map((b) => Math.max(b.buy, b.sell)), 1);
      const tall = (v) => (v > 0 ? Math.max(3, Math.sqrt(v / top) * MAX) : 0); // root scale: small trades stay visible
      svg.append(S('line', { x1: padL, x2: W - padR, y1: MID, y2: MID }, { stroke: 'var(--line)', strokeWidth: 1 }));
      for (const b of bins.values()) {
        const up = tall(b.buy), down = tall(b.sell);
        if (up) svg.append(S('rect', { x: b.x - 2, y: MID - 0.5 - up, width: 4, height: up, rx: 1.5, class: 'trade-mk' }, { fill: 'var(--up)' }));
        if (down) svg.append(S('rect', { x: b.x - 2, y: MID + 0.5, width: 4, height: down, rx: 1.5, class: 'trade-mk' }, { fill: 'var(--down)' }));
        tradeGeo.push({ x: b.x, list: b.list });
      }
    }

    // names of the phases: the number always, the title as long as it does not touch a neighbour
    const laneY = H - padB + 14;
    if (phaseGeo.length) {
      const lo = padL, hi = W - padR + 40;
      const place = (g, w) => { const c = (g.x1 + g.x2) / 2; g.w = w; g.l = Math.max(lo, Math.min(hi - w, c - w / 2)); };
      phaseGeo.forEach((g) => place(g, 18));
      phaseGeo.forEach((g, i) => { const p = phaseGeo[i - 1]; if (p && g.l < p.l + p.w + 4) g.l = p.l + p.w + 4; });
      for (const g of phaseGeo.slice().sort((a, b) => (b.ph.size || 0) - (a.ph.size || 0))) {
        const w = 24 + (g.ph.short || g.ph.title).length * 6.9, i = phaseGeo.indexOf(g);
        const from = i ? phaseGeo[i - 1].l + phaseGeo[i - 1].w + 6 : lo, to = (phaseGeo[i + 1] ? phaseGeo[i + 1].l - 6 : hi) - w;
        const l = Math.max(from, Math.min(to, (g.x1 + g.x2 - w) / 2)); // centred, moved aside for a neighbour
        if (l > to || l > g.x2 || l + w < g.x1) continue; // no room next to its span: the number is enough
        Object.assign(g, { w, l, full: true });
      }
      // what the phase did, in a second line once every name has its place; without a name only the figure
      for (const g of phaseGeo) {
        const v = g.ph.value;
        if (!v) continue;
        const w = g.full ? Math.max(g.w, 25 + (v.of.length + 1 + v.text.length) * 6.2) : 4 + v.text.length * 6.2, i = phaseGeo.indexOf(g);
        const from = i ? phaseGeo[i - 1].l + phaseGeo[i - 1].w + 6 : lo - (g.full ? 0 : 6), to = (phaseGeo[i + 1] ? phaseGeo[i + 1].l - 6 : hi) - w;
        if (from <= to) Object.assign(g, { l: Math.max(from, Math.min(to, w === g.w ? g.l : (g.x1 + g.x2 - w) / 2)), w, valued: true });
      }
      for (const g of phaseGeo) {
        const el = S('g', { class: 'phase-tag' + (g.ph.active ? ' on' : ''), tabindex: 0, role: 'button', 'aria-label': [[].concat(g.ph.note || g.ph.title)[0], g.ph.value ? `${g.ph.value.of} ${g.ph.value.text}` : ''].filter(Boolean).join(', ') });
        const x = g.full ? g.l : g.l + (g.w - 18) / 2;
        el.append(S('rect', { x: g.l - 2, y: laneY - 11, width: g.w + 4, height: phaseLane - 3, 'pointer-events': 'all' }, { fill: 'none' })); // the whole name can be clicked
        el.append(S('rect', { x, y: laneY - 8, width: 18, height: 16, rx: 5 }, { fill: g.ph.active ? g.color : 'var(--panel)', stroke: g.color, strokeWidth: 1.6 }));
        const num = S('text', { x: x + 9, y: laneY + 4, 'font-size': 11, 'text-anchor': 'middle', 'font-weight': 700 }, { fill: g.ph.active ? 'var(--panel)' : 'var(--ink)' });
        num.textContent = g.ph.label;
        el.append(num);
        if (g.full) { const tx = S('text', { x: g.l + 23, y: laneY + 4, 'font-size': 11.5, 'font-weight': 600 }, { fill: 'var(--ink)' }); tx.textContent = g.ph.short || g.ph.title; el.append(tx); }
        if (g.valued) {
          const { of, text, tone } = g.ph.value;
          const tx = S('text', { x: g.full ? g.l + 23 : x + 9, y: laneY + 19, 'font-size': 11, 'text-anchor': g.full ? 'start' : 'middle' }, { fill: 'var(--mute)' });
          const v = S('tspan', { 'font-weight': 600 }, { fill: tone === 'up' ? 'var(--up)' : 'var(--down)' });
          v.textContent = text;
          tx.append(g.full ? `${of} ` : '', v);
          el.append(tx);
        }
        el.addEventListener('click', () => cfg.onPhase && cfg.onPhase(g.k));
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cfg.onPhase && cfg.onPhase(g.k); } });
        el.addEventListener('focus', () => markPhase(g.k));
        el.addEventListener('blur', () => markPhase(-1));
        svg.append(el);
      }
    }

    // single key days: a faint line through the plot and a numbered badge under it
    const eventGeo = [];
    let lastX = -Infinity;
    for (const { ev, k } of events) {
      const xl = X(idxOf(ev.t));
      const x = Math.max(xl, lastX + 20);
      lastX = x;
      const y = H - padB + phaseLane + 13;
      svg.append(S('line', { x1: xl, x2: xl, y1: padT, y2: H - padB, 'stroke-dasharray': '2 3' }, { stroke: 'var(--mute)', strokeWidth: 1, opacity: 0.35 }));
      const g = S('g', { class: 'ev-badge' + (ev.active ? ' on' : ''), tabindex: 0, role: 'button', 'aria-label': (ev.tip || [])[0] || ev.label });
      g.append(S('circle', { cx: x, cy: y, r: 9 }, { fill: ev.active ? (ev.tone === 'up' ? 'var(--up)' : 'var(--down)') : 'var(--panel)', stroke: ev.tone === 'up' ? 'var(--up)' : 'var(--down)', strokeWidth: 1.6 }));
      const tx = S('text', { x, y: y + 4, 'font-size': 11, 'text-anchor': 'middle', 'font-weight': 700 }, { fill: ev.active ? 'var(--panel)' : 'var(--ink)', pointerEvents: 'none' });
      tx.textContent = ev.label;
      g.append(tx);
      g.addEventListener('click', () => cfg.onEvent && cfg.onEvent(k));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cfg.onEvent && cfg.onEvent(k); } });
      svg.append(g);
      eventGeo.push({ x, ev });
    }

    // trade markers
    for (const m of cfg.markers || []) {
      if (m.t < t0 || m.t > t1 + 864e5) continue;
      const i = idxOf(m.t);
      const x = X(i), y = Y(main[i].v);
      const up = m.type === 'BUY';
      const tri = up ? `M${x},${y + 7} l-5,9 h10 z` : `M${x},${y - 7} l-5,-9 h10 z`;
      const mk = S('path', { d: tri }, { fill: up ? 'var(--up)' : 'var(--down)' });
      const title = h('svg:title');
      title.textContent = m.label;
      mk.append(title);
      svg.append(mk);
    }

    // x labels
    const xf = cfg.xFmt || ((t) => new Date(t).toLocaleDateString('de-DE'));
    const lab = (x, t, anchor) => { const e = S('text', { x, y: H - 4, 'font-size': 11, 'text-anchor': anchor }, { fill: 'var(--mute)' }); e.textContent = xf(t); svg.append(e); };
    if (dom) {
      for (const hour of [0, 6, 12, 18, 24]) {
        const t = new Date(dom[0]).setHours(hour, 0, 0, 0);
        const e = S('text', { x: XT(t), y: H - 4, 'font-size': 11, 'text-anchor': hour === 0 ? 'start' : hour === 24 ? 'end' : 'middle' }, { fill: 'var(--mute)' });
        e.textContent = `${String(hour).padStart(2, '0')}:00`;
        svg.append(e);
      }
      // where the day stands right now
      const ex = X(n - 1), ey = Y(main[n - 1].v);
      svg.append(S('circle', { cx: ex, cy: ey, r: 8 }, { fill: series[0].color, opacity: 0.18 }), S('circle', { cx: ex, cy: ey, r: 3.5 }, { fill: series[0].color }));
    } else {
      lab(padL, t0, 'start');
      lab((W - padR + padL) / 2, main[Math.floor(n / 2)].t, 'middle');
      lab(W - padR, t1, 'end');
    }

    const vline = S('line', { y1: padT, y2: H - padB }, { stroke: 'var(--mute)', strokeWidth: 1, opacity: 0 });
    const dot = S('circle', { r: 4 }, { fill: series[0].color, opacity: 0 });
    const band = S('g', { 'pointer-events': 'none' });
    svg.append(band, vline, dot);
    // which point of the main line belongs to a position on the axis
    const indexAt = (x) => (dom ? idxOf(dom[0] + ((x - padL) / (W - padL - padR)) * (dom[1] - dom[0]))
      : Math.max(0, Math.min(n - 1, Math.round(((x - padL) / (W - padL - padR)) * (n - 1)))));
    geo = { band, indexAt, X, Y, n, main, W, H, padT, padB, padL, padR, phaseLane, vline, dot, series, idxOf, tradeGeo, eventGeo, phaseGeo };
    drawRange();
  }

  /** The picked range: tinted band, both end points and the difference above them. */
  function drawRange() {
    if (!geo) return;
    clear(geo.band);
    readout.hidden = true;
    if (!sel || !cfg.measure) return;
    let i = geo.idxOf(sel.a), j = geo.idxOf(sel.b);
    if (i > j) [i, j] = [j, i];
    if (i === j) return;
    const m = cfg.measure(i, j);
    const color = m.tone === 'down' ? 'var(--down)' : 'var(--up)';
    const x1 = geo.X(i), x2 = geo.X(j), bottom = geo.H - geo.padB;
    geo.band.append(S('rect', { x: x1, y: geo.padT, width: Math.max(1, x2 - x1), height: bottom - geo.padT }, { fill: color, opacity: 0.1 }));
    for (const k of [i, j]) {
      const x = geo.X(k), y = geo.Y(geo.main[k].v);
      geo.band.append(S('line', { x1: x, x2: x, y1: geo.padT, y2: bottom }, { stroke: color, strokeWidth: 1.2 }));
      geo.band.append(S('circle', { cx: x, cy: y, r: 4.5 }, { fill: color, stroke: 'var(--panel)', strokeWidth: 2 }));
    }
    fillLines(readout, m.lines);
    readout.hidden = false;
    readout.style.setProperty('--tone', color);
    const w = readout.offsetWidth, full = box.clientWidth || geo.W;
    const left = Math.max(0, Math.min(full - w, ((x1 + x2) / 2 / geo.W) * full - w / 2));
    readout.style.left = left + 'px';
    // above or below the lines, wherever there is more room under the readout
    const k = geo.W / full;
    let high = Infinity, low = -Infinity;
    geo.series.forEach((ser, si) => ser.points.forEach((p, q) => {
      if (!Number.isFinite(p.v)) return;
      const x = si === 0 ? geo.X(q) : geo.X(geo.idxOf(p.t));
      if (x >= left * k - 4 && x <= (left + w) * k + 4) { const y = geo.Y(p.v); high = Math.min(high, y); low = Math.max(low, y); }
    }));
    const below = high - geo.padT < readout.offsetHeight + 6 && bottom - low > high - geo.padT;
    readout.style.top = below ? 'auto' : '4px';
    readout.style.bottom = below ? geo.H - bottom + 6 + 'px' : 'auto';
    readoutBelow = below;
  }

  /** Highlights one phase (or none with -1), from the chart itself or from the list below it. */
  let marked = -1, along = false;
  function markPhase(k, byLine = false) { // byLine: the pointer follows the line, nobody asked for the phase itself
    if (!geo || (k === marked && byLine === along)) return;
    marked = k; along = byLine;
    for (const g of geo.phaseGeo) g.el.classList.toggle('hover', g.k === k && !(byLine && cfg.quietPhases));
    cfg.onHover && cfg.onHover(k);
  }

  function clearRange() { if (sel) { sel = null; drawRange(); } }

  function fillLines(el, lines) {
    clear(el);
    const line = (l) => (l && typeof l === 'object' ? h('div', { class: [l.strong ? 'tip-strong' : '', l.wrap ? 'tip-wrap' : ''].join(' ').trim() }, l.color ? h('i', { class: 'tip-dot', style: { background: l.color } }) : null, l.text) : h('div', null, l));
    el.append(h('b', null, typeof lines[0] === 'object' ? lines[0].text : lines[0]), ...lines.slice(1).map(line));
  }

  const showTip = (lines, px, r, below, top) => {
    fillLines(tip, lines);
    tip.hidden = false;
    tip.classList.toggle('low', Boolean(below));
    tip.style.top = top === undefined ? '' : `${(top / geo.H) * r.height}px`; // under the names of the phases, so the span stays visible
    const tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(r.width - tw, (px / geo.W) * r.width - tw / 2)) + 'px';
  };
  svg.addEventListener('pointermove', (e) => {
    if (!geo) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * geo.W;
    const y = ((e.clientY - r.top) / r.height) * geo.H;
    if (drag) {
      if (Math.abs(x - drag.x) > 4) drag.moved = true;
      if (drag.moved) {
        sel = { a: geo.main[drag.i].t, b: geo.main[geo.indexAt(x)].t };
        tip.hidden = true;
        geo.vline.style.opacity = 0;
        geo.dot.style.opacity = 0;
        drawRange();
      }
      return;
    }
    svg.style.cursor = cfg.measure && inPlot(y) ? 'crosshair' : '';
    const bottom = geo.H - geo.padB;
    // the lanes: own trades above the plot; phases and single days below it
    if (y > bottom + 2 && y <= bottom + geo.phaseLane) {
      const g = geo.phaseGeo.find((q) => x >= q.l - 2 && x <= q.l + q.w + 2) || geo.phaseGeo.find((q) => x >= q.x1 - 2 && x <= q.x2 + 2);
      markPhase(g ? g.k : -1);
      geo.vline.style.opacity = 0;
      geo.dot.style.opacity = 0;
      if (!g) { tip.hidden = true; return; }
      svg.style.cursor = 'pointer';
      showTip(g.ph.tip || [g.ph.title], (g.x1 + g.x2) / 2, r, false, bottom + geo.phaseLane + 2);
      return;
    }
    const lane = y < geo.padT ? geo.tradeGeo : y > bottom + 2 ? geo.eventGeo : null;
    if (lane && lane.length) {
      let best = null;
      for (const g of lane) if (!best || Math.abs(g.x - x) < Math.abs(best.x - x)) best = g;
      if (best && Math.abs(best.x - x) <= 12) {
        geo.vline.setAttribute('x1', best.x); geo.vline.setAttribute('x2', best.x); geo.vline.style.opacity = 0.35;
        geo.dot.style.opacity = 0;
        markPhase(-1);
        if (best.ev) svg.style.cursor = 'pointer';
        showTip(best.ev ? best.ev.tip || [best.ev.label] : cfg.tradeTip ? cfg.tradeTip(best.list) : [String(best.list.length)], best.x, r, lane === geo.eventGeo);
        return;
      }
    }
    const inside = geo.phaseGeo.find((q) => x >= q.x1 - 1 && x <= q.x2 + 1);
    markPhase(inside ? inside.k : -1, true);
    const i = geo.indexAt(x);
    const p = geo.main[i];
    const px = geo.X(i), py = geo.Y(p.v);
    geo.vline.setAttribute('x1', px); geo.vline.setAttribute('x2', px); geo.vline.style.opacity = 0.35;
    geo.dot.setAttribute('cx', px); geo.dot.setAttribute('cy', py); geo.dot.style.opacity = 1;
    // next to a measured range the readout sits on top, so the tooltip moves down
    const lines = cfg.tip ? cfg.tip(i, p) : [String(p.v)];
    if (inside?.ph.note) [].concat(inside.ph.note).forEach((text, q) => lines.push(q ? { text, wrap: true } : { text, strong: true, color: inside.color }));
    showTip(lines, px, r, !readout.hidden && !readoutBelow);
  });
  const inPlot = (y) => y >= geo.padT - 4 && y <= geo.H - geo.padB + 2;
  svg.addEventListener('pointerdown', (e) => {
    if (!geo || !cfg.measure || e.button !== 0) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * geo.W;
    const y = ((e.clientY - r.top) / r.height) * geo.H;
    if (!inPlot(y)) return;
    e.preventDefault(); // no text selection while dragging
    drag = { i: geo.indexAt(x), x, moved: false };
    svg.setPointerCapture(e.pointerId);
  });
  const endDrag = (e) => {
    if (!drag) return;
    if (!drag.moved) clearRange(); // a plain click removes the range
    drag = null;
    if (svg.hasPointerCapture?.(e.pointerId)) svg.releasePointerCapture(e.pointerId);
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', () => { drag = null; });
  const onKey = (e) => { if (e.key === 'Escape') clearRange(); };
  document.addEventListener('keydown', onKey);
  svg.addEventListener('pointerleave', () => {
    if (!geo) return;
    tip.hidden = true;
    markPhase(-1);
    geo.vline.style.opacity = 0;
    geo.dot.style.opacity = 0;
  });

  const ro = new ResizeObserver(() => { if (cfg) draw(); });
  ro.observe(box);

  return {
    set(c) { if (!cfg || c.measureKey !== measureKey) sel = null; measureKey = c.measureKey; cfg = c; marked = -1; draw(); },
    /** Highlights a phase from outside (the list under the chart). */
    mark(k) { markPhase(k); },
    loading(text = 'Lädt …') { cfg = null; sel = null; clear(svg); geo = null; readout.hidden = true; tip.hidden = true; empty.hidden = false; empty.textContent = text; },
    destroy() { ro.disconnect(); document.removeEventListener('keydown', onKey); },
  };
}
