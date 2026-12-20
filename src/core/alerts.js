'use strict';
/**
 * Price alerts.
 *  kind "above" / "below": fires once when the price crosses the level, then disarms until
 *                          the user re-arms it (typical for buy zones of a tranche plan)
 *  kind "move":            fires at most once per day when |day change| >= value percent
 *  kind "gainLoss":        fires once when the position's return since purchase crosses value percent
 */

function evaluateAlerts(alerts, quotes, positionsByKey, today) {
  const fired = [];
  const updated = alerts.map((a) => ({ ...a }));
  for (const a of updated) {
    if (!a.active) continue;
    const q = quotes[a.key];
    if (!q || !Number.isFinite(q.price)) continue;
    let hit = false;
    let text = '';
    const name = a.name || a.key;
    if (a.kind === 'above' && q.price >= a.value) { hit = true; text = `${name} ist über ${fmt(a.value)} ${q.currency || ''} gestiegen (${fmt(q.price)}).`; }
    if (a.kind === 'below' && q.price <= a.value) { hit = true; text = `${name} ist unter ${fmt(a.value)} ${q.currency || ''} gefallen (${fmt(q.price)}).`; }
    if (a.kind === 'move' && Number.isFinite(q.dayPct) && Math.abs(q.dayPct) >= a.value && a.lastDay !== today) {
      hit = true; text = `${name} bewegt sich heute um ${q.dayPct > 0 ? '+' : ''}${fmt(q.dayPct)} %.`;
      a.lastDay = today;
    }
    if (a.kind === 'gainLoss') {
      const p = positionsByKey[a.key];
      if (p && Number.isFinite(p.unrealPct) && (a.value >= 0 ? p.unrealPct >= a.value : p.unrealPct <= a.value)) {
        hit = true; text = `${name} liegt ${p.unrealPct > 0 ? '+' : ''}${fmt(p.unrealPct)} % seit Kauf.`;
      }
    }
    if (!hit) continue;
    a.lastFired = new Date().toISOString();
    if (a.kind !== 'move') a.active = false;
    fired.push({ id: a.id, key: a.key, text, note: a.note || '' });
  }
  return { alerts: updated, fired };
}

function fmt(v) {
  return Number(v).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(v) < 10 ? 2 : Math.abs(v) < 1000 ? 2 : 0 });
}

module.exports = { evaluateAlerts };
