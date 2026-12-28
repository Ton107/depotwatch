'use strict';
/**
 * Swing trades: chance against risk, the number of shares that fits the risk per trade, a proposal for
 * stop and target from the chart, and what became of it.
 * Long trades only: stop < entry < target. Prices are in the currency the trade is planned in, `fx` is
 * what one unit of it is worth in the base currency. R = result in multiples of the risk at the start.
 */
const { roundPrice } = require('./tranches');

const n = (v, d = 1) => Number(v).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const SIGN = { EUR: '€', USD: '$', GBP: '£', CHF: 'CHF', JPY: '¥', HKD: 'HK$' };
const sign = (cur) => SIGN[cur] || cur || '';
/** 1.234,50 € — prices always with cents, small ones with more digits */
const px = (v, cur) => `${Number(v).toLocaleString('de-DE', v >= 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumSignificantDigits: 4 })} ${sign(cur)}`.trim();
const cash = (v, cur) => `${Math.round(v).toLocaleString('de-DE')} ${sign(cur)}`.trim();
/** 1,8 : 1. What just misses the rule is not rounded up to it: 1,98 : 1 instead of 2 : 1. */
const ratioText = (v, min) => (min && v < min && Math.round(v * 10) / 10 >= min ? `${n(Math.floor(v * 100) / 100, 2)} : 1` : `${n(v, v < 10 ? 1 : 0)} : 1`);
const rText = (r) => `${r > 0.0499 ? '+' : r < -0.0499 ? '−' : '±'}${n(Math.abs(r), 1)} R`;
const times = (k) => (k === 1 ? 'einmal' : `${k}-mal`);
const pos = (v) => (Number(v) > 0 && Number.isFinite(Number(v)) ? Number(v) : NaN);

/** Chance : risk */
const crv = (entry, stop, target) => (entry > stop && target > entry ? (target - entry) / (entry - stop) : NaN);

function problems({ entry, stop, target }) {
  const E = pos(entry), S = pos(stop), T = pos(target), out = [];
  if (!(E > 0)) out.push('Es fehlt der Einstieg.');
  if (!(S > 0)) out.push('Es fehlt der Stop.');
  else if (S >= E) out.push('Der Stop muss unter dem Einstieg liegen.');
  if (!(T > 0)) out.push('Es fehlt das Ziel.');
  else if (T <= E) out.push('Das Ziel muss über dem Einstieg liegen.');
  return out;
}

/**
 * Everything the form shows for a set of numbers.
 * @param {object} p
 * @param {number} p.entry @param {number} p.stop @param {number} p.target
 * @param {number} [p.shares]      chosen number of shares, otherwise the proposed one counts
 * @param {number} [p.fx]          value of one unit of the trade's currency in the base currency
 * @param {number} [p.fee]         per order, base currency
 * @param {number} [p.depot]       value of the depot, base currency
 * @param {number} [p.riskPct]     rule: at most this share of the depot is lost at the stop
 * @param {number} [p.minCrv]      rule
 * @param {number} [p.maxAmount]   what still fits under the limit per security, base currency
 * @param {boolean} [p.fractional] parts of a share are possible (crypto)
 */
function plan({ entry, stop, target, shares, fx = 1, fee = 1, depot = 0, riskPct = 1, minCrv = 2, maxAmount = Infinity, fractional = false }) {
  const E = pos(entry), S = pos(stop), T = pos(target);
  const out = { errors: problems({ entry: E, stop: S, target: T }), entry: E, stop: S, target: T };
  const risk = E > S ? E - S : NaN, gain = T > E ? T - E : NaN;
  out.stopPct = -(risk / E) * 100;
  out.targetPct = (gain / E) * 100;
  out.crv = gain / risk;
  if (!(risk > 0)) return out;
  out.targetMin = E + minCrv * risk;                             // from here on the rule is met
  if (T > S) out.entryMax = (T + minCrv * S) / (1 + minCrv);     // up to here, with the same stop and target
  const cut = (v) => (fractional ? Math.floor(v * 1e4) / 1e4 : Math.floor(v + 1e-9));
  const budget = depot > 0 && riskPct > 0 ? (depot * riskPct) / 100 : NaN;
  if (budget > 0) {
    const byRisk = Math.max(0, budget - 2 * fee) / (risk * fx), byWeight = Number.isFinite(maxAmount) ? Math.max(0, maxAmount) / (E * fx) : Infinity;
    out.budget = budget;
    out.proposed = cut(Math.min(byRisk, byWeight));
    out.limitedBy = byWeight < byRisk ? 'weight' : 'risk';
  }
  const k = pos(shares) || out.proposed;
  if (!(k > 0)) return out;
  Object.assign(out, { shares: k, amount: k * E * fx, loss: k * risk * fx + 2 * fee, win: gain > 0 ? k * gain * fx - 2 * fee : NaN });
  out.crvNet = out.win / out.loss;
  out.lossPct = depot > 0 ? (out.loss / depot) * 100 : NaN;
  out.needRate = out.crvNet > 0 ? 100 / (1 + out.crvNet) : NaN; // share of winners at which it breaks even
  return out;
}

/**
 * Stop and target from the chart. The target is the next resistance that lies further away than the stop,
 * also when the ratio is then too low: a target that is only written higher does not change the chart.
 * @param {object} p {price, entry?, atr, zones: [{price, touches}], minCrv, cur}
 */
function suggest({ price, entry, stop, atr, zones = [], minCrv = 2, cur = 'EUR' }) {
  const E = pos(entry) || pos(price);
  if (!(E > 0)) return null;
  const a = atr > 0 ? atr : E * 0.02;
  const below = zones.filter((z) => z.price < E - a * 0.1).sort((x, y) => y.price - x.price);
  const above = zones.filter((z) => z.price > E + a * 0.1).sort((x, y) => x.price - y.price);
  const stops = below.map((z) => ({ price: roundPrice(z.price - a * 0.25), kind: 'zone', level: z.price, touches: z.touches, atr: (E - z.price) / a + 0.25 })).filter((s) => s.price > 0 && s.atr >= 0.8 && s.atr <= 6).slice(0, 2);
  const plain = { price: roundPrice(Math.max(E * 0.05, E - 2 * a)), kind: 'atr', atr: 2 };
  const st = stops.find((s) => s.atr >= 1 && s.atr <= 3.5) || plain;
  const S = pos(stop) || st.price, risk = E - S;
  const targets = above.filter((z) => z.price - E >= a).map((z) => ({ price: roundPrice(z.price - a * 0.1), kind: 'zone', level: z.price, touches: z.touches }));
  if (risk > 0) targets.push({ price: roundPrice(E + (minCrv || 2) * risk), kind: 'rule' });
  for (const t of targets) t.crv = crv(E, S, t.price);
  const tg = targets.find((t) => t.crv >= 1);
  return {
    atr: a, stops: [...stops, plain], targets,
    stop: st.price, target: tg?.price,
    why: {
      stop: st.kind === 'zone' ? `Stop unter der Unterstützung bei ${px(st.level, cur)}. Dort hat der Kurs ${times(st.touches)} gedreht.` : `Stop zwei übliche Tagesschwankungen (je ${px(a, cur)}) unter dem Einstieg, weil in der Nähe keine passende Unterstützung liegt.`,
      target: tg?.kind === 'zone' ? `Ziel knapp unter dem Widerstand bei ${px(tg.level, cur)}. Dort hat der Kurs ${times(tg.touches)} gedreht.` : `${above.length ? 'Weiter oben kennt der Chart keinen Widerstand' : 'Über dem Einstieg kennt der Chart keinen Widerstand'}. Als Ziel steht deshalb der Kurs, ab dem deine Regel ${ratioText(minCrv || 2)} erfüllt ist. Ob er realistisch ist, musst du selbst einschätzen.`,
    },
  };
}

const line = (id, status, title, detail = '') => ({ id, status, title, detail });

/**
 * The trade rules as lines of the decision check.
 * @param {object} c {plan, rules: {minCrv, tradeRiskPct}, atr, zones, high: 52-week high, trigger, cur, base}
 */
function checks({ plan: p, rules = {}, atr, zones = [], high, trigger = '', cur = 'EUR', base = 'EUR' }) {
  const out = [], min = Number(rules.minCrv) || 0, max = Number(rules.tradeRiskPct) || 0;
  if (p.errors.length) return [line('crv', 'stop', p.errors[0], 'Ohne Stop und Ziel vor dem Kauf ist es kein Swing-Trade nach deinen Regeln.')];
  const net = p.crvNet, small = Number.isFinite(net) && p.crv - net >= 0.15 ? ` Nach Gebühren bleiben ${ratioText(net)}.` : '';
  if (min > 0 && p.crv < min - 0.005) out.push(line('crv', 'stop', `Chance-Risiko ${ratioText(p.crv, min)}, deine Regel verlangt ${ratioText(min)}`, `Mit diesem Stop und diesem Ziel passt es erst bei einem Einstieg bis ${px(p.entryMax, cur)}.${small}`));
  else if (min > 0 && net < min * 0.9) out.push(line('crv', 'warn', `Chance-Risiko ${ratioText(p.crv)}, nach Gebühren nur ${ratioText(net, min)}`, 'Bei so kleinen Beträgen fallen die Gebühren ins Gewicht.'));
  else out.push(line('crv', min > 0 ? 'ok' : 'info', `Chance-Risiko ${ratioText(p.crv)}`, `${Number.isFinite(p.needRate) ? `Damit es sich rechnet, muss etwa ${n(p.needRate, 0)} % solcher Trades aufgehen.` : ''}${small}`));
  if (atr > 0) {
    const d = (p.entry - p.stop) / atr, title = `Stop ${n(-p.stopPct)} % unter dem Einstieg, ${n(d, d < 1 ? 2 : 1)} übliche Tagesschwankungen`;
    if (d < 1) out.push(line('stop', 'warn', title, `An einem normalen Tag bewegt sich der Kurs um ${px(atr, cur)}. Ein so enger Stop wird leicht zufällig ausgelöst.`));
    else out.push(line('stop', d > 4 ? 'info' : 'ok', title, d > 4 ? 'Das ist weit. Es passt, wenn die Stückzahl entsprechend klein ist.' : ''));
  }
  if (Number.isFinite(p.lossPct)) {
    const title = `Risiko ${cash(p.loss, base)}, das sind ${n(p.lossPct)} % deines Depots`;
    if (max > 0 && p.lossPct > max * 1.05) out.push(line('risk', p.lossPct > max * 2 ? 'stop' : 'warn', title, `Deine Regel: höchstens ${n(max)} % pro Trade, also ${cash(p.budget, base)}. ${p.proposed > 0 ? `Dafür passen ${n(p.proposed, 4)} Stück.` : 'Dafür ist schon ein Stück zu viel. Ein engerer Stop oder ein anderer Wert passt besser.'}`));
    else out.push(line('risk', max > 0 ? 'ok' : 'info', title, max > 0 ? `Deine Regel: höchstens ${n(max)} % pro Trade.` : ''));
  }
  const wall = zones.filter((z) => z.price > p.entry + (atr || 0) * 0.5 && z.price < p.target - (atr || 0) * 0.3).sort((a, b) => a.price - b.price)[0];
  if (wall) out.push(line('path', 'info', `Auf dem Weg zum Ziel liegt ein Widerstand bei ${px(wall.price, cur)}`, `Dort hat der Kurs ${times(wall.touches)} gedreht. Bis dahin wären es ${ratioText(crv(p.entry, p.stop, wall.price))}.`));
  if (high > 0 && p.target > high * 1.005) out.push(line('newhigh', 'info', `Für das Ziel braucht es ein neues 52-Wochen-Hoch (bisher ${px(high, cur)})`));
  out.push(String(trigger).trim() ? line('setup', 'ok', 'Auslöser notiert', String(trigger).trim().slice(0, 300)) : line('setup', 'warn', 'Kein Auslöser notiert', 'Schreib in einem Satz auf, warum gerade jetzt. Daran erkennst du später, ob die Idee gut war oder nur Glück.'));
  return out;
}

const atEntry = (t) => pos(t.fill) || t.entry;
/** Risk per share at the start; the planned one if the purchase was at or under the stop. */
const risk0 = (t) => { const s = t.stop0 || t.stop, r = atEntry(t) - s; return r > 0 ? r : t.entry - s; };

/** Where an open or waiting trade stands. */
function progress(t, price) {
  const E = atEntry(t), R = risk0(t), P = pos(price);
  const out = { locked: (t.stop - E) / R, place: { entry: share(E, t), stop: share(t.stop, t) } };
  if (!(P > 0)) return out;
  return {
    ...out, price: P, r: (P - E) / R, pct: (P / E - 1) * 100, toStop: (t.stop / P - 1) * 100, toTarget: (t.target / P - 1) * 100, toEntry: (t.entry / P - 1) * 100,
    state: P <= t.stop ? 'stop' : P >= t.target ? 'target' : 'run', place: { ...out.place, price: share(P, t) },
  };
}
/** Place of a price on the bar from the stop (or the entry, once the stop is above it) to the target, 0–1. */
function share(v, t) { const lo = Math.min(atEntry(t), t.stop); return Math.max(0, Math.min(1, (v - lo) / (t.target - lo))); }

const KINDS = {
  target: ['good', 'Ziel erreicht'], stop: ['good', 'Am Stop verkauft, wie geplant'], trail: ['good', 'Am nachgezogenen Stop verkauft'],
  late: ['bad', 'Unter dem Stop weiter gehalten'], early: ['', 'Vor Stop und Ziel beendet'],
};

/** What became of a finished trade. */
function outcome(t, { fee = 1 } = {}) {
  const ex = t.exits || [], k = ex.reduce((a, x) => a + x.shares, 0);
  if (!(k > 0)) return null;
  const E = atEntry(t), R = risk0(t), avg = ex.reduce((a, x) => a + x.price * x.shares, 0) / k, r = (avg - E) / R;
  const money = ex.reduce((a, x) => a + x.price * x.shares * (x.fx || 1), 0) - E * k * (t.fxIn || 1) - fee * (1 + ex.length);
  const end = ex.map((x) => x.day).sort().at(-1), lowered = (t.log || []).some((l) => l.kind === 'lowered');
  let kind = 'early';
  if (avg >= t.target - (t.target - E) * 0.1) kind = 'target';
  else if (avg <= t.stop + R * 0.1) kind = t.hitDay && end > t.hitDay && avg < t.stop - R * 0.1 ? 'late' : t.stop > E ? 'trail' : 'stop';
  return { r, pct: (avg / E - 1) * 100, money, price: avg, shares: k, end, days: Math.max(0, Math.round((Date.parse(end) - Date.parse(t.day)) / 864e5)), kind, tone: lowered ? 'bad' : KINDS[kind][0], text: lowered ? `${KINDS[kind][1]}, aber der Stop wurde unterwegs tiefer gesetzt` : KINDS[kind][1], lowered, kept: !lowered && ['target', 'stop', 'trail'].includes(kind) };
}

/** Numbers over all finished trades, with the one sentence that matters most. */
function stats(list, opts) {
  const done = list.filter((t) => t.status === 'closed').map((t) => outcome(t, opts)).filter(Boolean);
  if (!done.length) return null;
  const avg = (a) => (a.length ? a.reduce((x, o) => x + o.r, 0) / a.length : NaN);
  const wins = done.filter((o) => o.r > 0), losses = done.filter((o) => o.r <= 0), early = done.filter((o) => o.kind === 'early' && o.r > 0 && o.r < 1);
  const s = { count: done.length, wins: wins.length, rate: (wins.length / done.length) * 100, avgR: avg(done), winR: avg(wins), lossR: avg(losses), sumR: done.reduce((a, o) => a + o.r, 0), money: done.reduce((a, o) => a + o.money, 0), kept: done.filter((o) => o.kept).length, broken: done.filter((o) => o.kind === 'late' || o.lowered).length };
  s.text = s.count < 5 ? 'Aussagekräftig wird das ab etwa zehn Trades.'
    : s.broken >= Math.max(2, s.count * 0.2) ? `Bei ${s.broken} von ${s.count} Trades hast du den Stop nicht eingehalten. Genau dort entstehen die großen Verluste.`
      : s.lossR < -1.2 ? `Deine Verluste sind mit ${rText(s.lossR)} im Schnitt größer als geplant. Prüf, ob der Stop auch beim Broker liegt.`
        : early.length >= s.count * 0.4 ? `${early.length} von ${s.count} Trades hast du vor dem ersten R mit kleinem Gewinn beendet. Mit ${n(s.rate, 0)} % Treffern brauchst du größere Gewinner.`
          : s.avgR > 0 ? `Im Schnitt bringt ein Trade ${rText(s.avgR)}. So weitermachen.` : `Im Schnitt kostet ein Trade ${rText(s.avgR)}. Nimm nur noch die besten Gelegenheiten mit, bis das dreht.`;
  return s;
}

/**
 * A booking that probably belongs to a trade: a purchase for a waiting one (or to correct price and number
 * of a running one), a sale for a running one. The user confirms it.
 * @param {object[]} txs  purchases and sales of this security, oldest first
 */
function offer(t, txs) {
  if (t.status === 'closed') return null;
  const used = new Set([t.tx, ...(t.exits || []).map((x) => x.tx), ...(t.ignored || [])].filter(Boolean));
  const free = txs.filter((x) => !used.has(x.id) && x.shares > 0 && x.price > 0);
  const day = (x) => x.date.slice(0, 10), from = String(t.day || t.createdAt || '').slice(0, 10);
  // often the trade is written down a few days after the purchase: then the number of shares has to fit
  const early = new Date(Date.parse(from) - 5 * 864e5).toISOString().slice(0, 10), fits = (x) => day(x) >= from || (t.status === 'open' && day(x) >= early && Math.abs(x.shares - t.shares) < 1e-3 * t.shares);
  if (!t.tx) { const b = free.find((x) => x.type === 'BUY' && fits(x)); if (b) return { kind: 'buy', id: b.id, day: day(b), price: b.price, shares: b.shares, currency: b.currency }; }
  if (t.status !== 'open') return null;
  const s = free.find((x) => x.type === 'SELL' && day(x) >= from);
  return s ? { kind: 'sell', id: s.id, day: day(s), price: s.price, shares: Math.min(s.shares, left(t)), currency: s.currency } : null;
}
/** Shares still held in a trade */
const left = (t) => Math.max(0, t.shares - (t.exits || []).reduce((a, x) => a + x.shares, 0));

/** One line for journal and messages. */
const describe = (t) => `Einstieg ${px(atEntry(t), t.currency)}, Stop ${px(t.stop, t.currency)}, Ziel ${px(t.target, t.currency)}, ${n(t.shares, 4)} Stück, Chance-Risiko ${ratioText(crv(atEntry(t), t.stop0 || t.stop, t.target))}`;

module.exports = { crv, problems, plan, suggest, checks, progress, outcome, stats, offer, left, risk0, atEntry, describe, px, cash, rText, ratioText, KINDS };
