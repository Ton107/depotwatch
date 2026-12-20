'use strict';
/**
 * "Behaviour mirror": what the transaction history says about the investor's habits.
 *  - How did sold shares move after the sale?
 *  - Are losers held longer than winners (disposition effect)?
 *  - What do fees cost, how many very small orders are there?
 *  - How did ideas that were deliberately not bought develop?
 */
const DAY = 864e5;

/**
 * @param {object} p
 * @param {object[]} p.txs          normalized transactions
 * @param {object}   p.names        key -> display name
 * @param {object}   p.priceNow     key -> current price in the base currency (may be missing)
 * @param {string}   p.base         base currency
 * @param {object[]} [p.watchlist]  rows with decision and sinceAddPct
 */
function analyzeBehavior({ txs, names = {}, priceNow = {}, base = 'EUR', watchlist = [] }) {
  const sorted = txs.slice().sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
  const lots = {};
  const closed = [];
  const sales = [];
  const feesByYear = {};
  let fees = 0, buyVolume = 0, buys = 0, smallBuys = 0, sells = 0;

  for (const t of sorted) {
    const y = t.date.slice(0, 4);
    const f = (t.fee || 0) + (t.type === 'FEE' ? t.amount : 0);
    if (f) { fees += f; feesByYear[y] = (feesByYear[y] || 0) + f; }
    if (t.type === 'BUY' || t.type === 'TRANSFER_IN') {
      const cost = (t.amount + (t.fee || 0)) || t.shares * t.price;
      (lots[t.key] ||= []).push({ date: t.date, shares: t.shares, cps: t.shares ? cost / t.shares : 0 });
      if (t.type === 'BUY') { buys++; buyVolume += t.amount; if (t.amount > 0 && t.amount < 200) smallBuys++; }
    } else if (t.type === 'SELL') {
      sells++;
      const net = t.shares ? (t.amount - (t.fee || 0)) / t.shares : 0;
      let left = t.shares;
      const q = lots[t.key] || [];
      while (left > 1e-9 && q.length) {
        const lot = q[0];
        const take = Math.min(left, lot.shares);
        if (lot.cps > 0) closed.push({ key: t.key, days: (Date.parse(t.date) - Date.parse(lot.date)) / DAY, gain: take * (net - lot.cps), invested: take * lot.cps });
        lot.shares -= take; left -= take;
        if (lot.shares <= 1e-9) q.shift();
      }
      const px = t.price || (t.shares ? t.amount / t.shares : 0);
      const now = priceNow[t.key];
      const comparable = (t.currency || base) === base && px > 0 && Number.isFinite(now);
      sales.push({
        key: t.key, name: names[t.key] || t.name || t.key, date: t.date, shares: t.shares, price: px,
        now: comparable ? now : undefined,
        afterPct: comparable ? (now / px - 1) * 100 : undefined,
        missed: comparable ? t.shares * (now - px) : undefined,
      });
    }
  }

  const avgDays = (list) => {
    const w = list.reduce((a, x) => a + x.invested, 0);
    return w ? list.reduce((a, x) => a + x.days * x.invested, 0) / w : NaN;
  };
  const winners = closed.filter((x) => x.gain > 0);
  const losers = closed.filter((x) => x.gain < 0);
  const holding = { winnersDays: avgDays(winners), losersDays: avgDays(losers), winners: winners.length, losers: losers.length };

  const cmp = sales.filter((s) => s.afterPct !== undefined);
  const salesSummary = {
    count: sales.length, compared: cmp.length,
    rose: cmp.filter((s) => s.afterPct > 0).length,
    avgAfterPct: cmp.length ? cmp.reduce((a, s) => a + s.afterPct, 0) / cmp.length : NaN,
    missed: cmp.reduce((a, s) => a + s.missed, 0),
  };
  const dropped = watchlist.filter((w) => w.decision === 'verworfen' && Number.isFinite(w.sinceAddPct));
  const discarded = { count: dropped.length, avgPct: dropped.length ? dropped.reduce((a, w) => a + w.sinceAddPct, 0) / dropped.length : NaN };
  const feeInfo = { total: fees, buyVolume, pct: buyVolume ? (fees / buyVolume) * 100 : 0, buys, sells, smallBuys, byYear: feesByYear };

  return {
    sales: sales.slice().reverse().slice(0, 30),
    salesSummary, holding, fees: feeInfo, discarded,
    insights: insights({ holding, salesSummary, fees: feeInfo, discarded, base }),
  };
}

const n0 = (v) => Math.round(v).toLocaleString('de-DE');
const eur = (v, base) => `${n0(Math.abs(v))} ${base === 'EUR' ? '€' : base}`;
const p1 = (v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;

function insights({ holding, salesSummary: s, fees, discarded, base }) {
  const out = [];
  const { winnersDays: wd, losersDays: ld } = holding;
  if (holding.winners >= 2 && holding.losers >= 2 && Number.isFinite(wd) && Number.isFinite(ld)) {
    if (ld > wd * 1.5) out.push({ tone: 'warn', text: `Verlierer hältst du im Schnitt ${n0(ld)} Tage, Gewinner nur ${n0(wd)} Tage. Das ist der Dispositionseffekt: Gewinne werden früh mitgenommen, Verluste ausgesessen. Deine Kill-Kriterien helfen, Verlierer nach Regeln statt nach Hoffnung zu behandeln.` });
    else if (wd > ld * 1.5) out.push({ tone: 'good', text: `Du lässt Gewinner länger laufen (${n0(wd)} Tage) als Verlierer (${n0(ld)} Tage). Genau so herum ist es meistens richtig.` });
    else out.push({ tone: '', text: `Gewinner und Verlierer hältst du ähnlich lange (${n0(wd)} gegenüber ${n0(ld)} Tagen).` });
  }
  if (s.compared >= 2) {
    if (s.missed > 0 && s.rose / s.compared >= 0.6) out.push({ tone: 'warn', text: `Nach ${s.rose} von ${s.compared} Verkäufen ist der Kurs weiter gestiegen, im Schnitt ${p1(s.avgAfterPct)}. Mit den verkauften Stücken hättest du heute rechnerisch ${eur(s.missed, base)} mehr. Prüfe im Journal, ob die Gründe damals These-Gründe oder Bauchgefühl waren.` });
    else if (s.missed < 0) out.push({ tone: 'good', text: `Deine Verkäufe waren überwiegend gut: Die Kurse liegen heute im Schnitt ${p1(s.avgAfterPct)} gegenüber deinem Verkaufskurs. Rechnerisch hast du ${eur(-s.missed, base)} Verlust vermieden.` });
    else out.push({ tone: '', text: `Seit deinen Verkäufen haben sich die Kurse im Schnitt um ${p1(s.avgAfterPct)} bewegt.` });
  }
  if (fees.total > 0) {
    out.push({ tone: fees.pct > 1 ? 'warn' : '', text: `Gebühren bisher: ${eur(fees.total, base)}, das sind ${fees.pct.toLocaleString('de-DE', { maximumFractionDigits: 2 })} % deines Kaufvolumens.` });
    if (fees.smallBuys >= 3) out.push({ tone: 'warn', text: `${fees.smallBuys} Käufe lagen unter 200 €. Bei 1 € Gebühr kostet so ein Kauf mindestens 0,5 %. Sparpläne sind dafür meist günstiger.` });
  }
  if (discarded.count >= 1) out.push({ tone: discarded.avgPct < 0 ? 'good' : '', text: `Deine bewusst nicht gekauften Ideen stehen seit der Aufnahme im Schnitt bei ${p1(discarded.avgPct)}. ${discarded.avgPct < 0 ? 'Draußenbleiben war bisher richtig.' : 'Ein Teil davon wäre gut gelaufen. Lohnt sich ein zweiter Blick auf deine Ausschlussgründe?'}` });
  return out;
}

module.exports = { analyzeBehavior };
