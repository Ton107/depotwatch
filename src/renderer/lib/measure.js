/** Pure helpers for measuring between two points of a chart. No DOM, so they can be tested. */

/**
 * Gain and percent between two points of the depot history, without money that was paid in
 * between (Modified Dietz: the start value plus each deposit, weighted by how long it worked).
 * @param {{t:number, v:number, n?:number}[]} pts   n = cumulative net deposits
 */
export function dietz(pts, i, j) {
  const T = pts[j].t - pts[i].t;
  let capital = pts[i].v;
  for (let k = i + 1; k <= j; k++) {
    const f = (pts[k].n || 0) - (pts[k - 1].n || 0);
    if (f) capital += f * (T > 0 ? (pts[j].t - pts[k].t) / T : 0);
  }
  const flow = (pts[j].n || 0) - (pts[i].n || 0);
  const gain = pts[j].v - pts[i].v - flow;
  return { gain, flow, pct: capital > 0 ? (gain / capital) * 100 : 0 };
}

/**
 * Whether new money turned the value line against the result between two days: it rises although
 * the depot lost, or falls although it gained.
 * @returns {{flow:number, up:boolean}|null}   flow = money paid in (or taken out, negative)
 */
export function turned(pts, from, to) {
  const at = (t) => { let i = 0; while (i < pts.length - 1 && pts[i + 1].t <= t + 432e5) i++; return i; }; // last point of that day or before
  const i = at(from), j = at(to);
  if (i >= j) return null;
  const { gain, flow } = dietz(pts, i, j), move = pts[j].v - pts[i].v;
  return Math.abs(flow) >= 1 && move * gain < 0 ? { flow, up: move > 0 } : null;
}

/** Return between two points of a line that shows percent since its start. */
export function chain(a, b) { return ((1 + b / 100) / (1 + a / 100) - 1) * 100; }

/** "3 Std. 20 Min.", "12 Tage", "5 Monate", "2,3 Jahre" */
export function span(ms, intraday = false) {
  const min = Math.round(ms / 60e3);
  if (intraday && min < 24 * 60) {
    const std = Math.floor(min / 60), m = min % 60;
    return [std ? `${std} Std.` : '', m || !std ? `${m} Min.` : ''].filter(Boolean).join(' ');
  }
  const days = Math.round(ms / 864e5);
  if (days < 1) return 'unter 1 Tag';
  if (days < 61) return days === 1 ? '1 Tag' : `${days} Tage`;
  if (days < 700) return `${Math.round(days / 30.44)} Monate`;
  return `${(days / 365.25).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Jahre`;
}

/** Percent per year for spans of at least a year, else undefined. */
export function perYear(pct, ms) {
  const years = ms / (365.25 * 864e5);
  return years >= 0.99 && pct > -100 ? (Math.pow(1 + pct / 100, 1 / years) - 1) * 100 : undefined;
}
