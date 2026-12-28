import { h, fill } from './dom.js';
import { money, pct, price, num, date, isNum, cls, todayKey } from './format.js';
import { api } from './api.js';
import { attempt, card, confirmBox, modal, seg, spinner, logo } from './ui.js';

/**
 * Swing trades on screen: the form with proposals from the chart, the bar from stop to target, the card of
 * a running trade and the dialogs. All numbers come from the engine (core/trade.js).
 */
export const rText = (v) => (isNum(v) ? `${v > 0.0499 ? '+' : v < -0.0499 ? '−' : '±'}${Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} R` : '–');
/** 1,8 : 1; what just misses the rule keeps two digits instead of being rounded up to it */
export const ratio = (v, min) => { if (!isNum(v)) return '–'; const near = min && v < min - 0.005 && Math.round(v * 10) / 10 >= min, d = near ? 2 : 1; return `${(near ? Math.floor(v * 100) / 100 : v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })} : 1`; };
const R_HINT = 'R = Ergebnis in Vielfachen deines Risikos am Anfang. +2 R heißt: doppelt so viel gewonnen, wie du am Stop verloren hättest.';
const val = (v) => (Number(v) > 0 ? Number(v) : undefined);
/** Green or red, but not for what is shown as zero. */
export const rCls = (v) => (isNum(v) && Math.abs(v) >= 0.05 ? cls(v) : '');
const cents = (v) => (v >= 1 ? Math.round(v * 100) / 100 : Number(v.toPrecision(4)));
const errText = (e) => String(e?.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, '');

/** Bar from the stop to the target with the entry and the current price. A stop above the entry shows what is secured. */
export function riskBar({ entry, stop, target, price: now, currency }, liveId = '') {
  const lo = Math.min(entry, stop), mid = Math.max(entry, stop), x = (v) => Math.max(0, Math.min(100, ((v - lo) / (target - lo)) * 100));
  const part = (cls, a, b) => (b > a ? h('i', { class: cls, style: { left: `${x(a)}%`, width: `${x(b) - x(a)}%` } }) : null);
  const label = (name, v, style) => h('span', { style }, h('small', null, name), price(v, currency));
  return h('div', { class: 'rb', role: 'img', 'aria-label': `Stop ${price(stop, currency)}, Einstieg ${price(entry, currency)}, Ziel ${price(target, currency)}${isNum(now) ? `, Kurs ${price(now, currency)}` : ''}` },
    h('div', { class: 'rb-t' }, part('rb-risk', stop, entry), part('rb-safe', entry, stop), part('rb-gain', mid, target),
      h('i', { class: 'rb-in', style: { left: `${x(mid)}%` } }),
      isNum(now) ? h('i', { class: 'rb-now', style: { left: `${x(now)}%` }, ...(liveId ? { 'data-live': `r:${liveId}:place` } : {}) }) : null),
    h('div', { class: 'rb-l' }, stop > entry ? label('Einstieg', entry) : label('Stop', stop), label(stop > entry ? 'Stop' : 'Einstieg', mid, { left: `${Math.max(24, Math.min(76, x(mid)))}%` }), label('Ziel', target)));
}

const fig = (name, value, sub, tone = '', title) => h('div', { class: 'glance-fig', title }, h('span', { class: 'mute small' }, name), h('b', { class: tone }, value), h('span', { class: 'mute small' }, sub));

/**
 * Entry, stop, target and number of shares, with proposals from the chart and the result right below.
 * @param {object} id        {key?, symbol?, watchId?}
 * @param {object} init      values of a waiting trade
 * @param {(typed:boolean) => void} onChange  true: the user changed something, false: the result is there
 * @returns {{el: Element, values: () => object, ready: () => boolean}}
 */
export function tradeForm(id, init = {}, onChange = () => {}) {
  const st = { currency: init.currency || '', entry: init.entry ?? '', stop: init.stop ?? '', target: init.target ?? '', shares: init.shares ?? '', own: Boolean(init.shares), waiting: init.id ? true : null, trigger: init.trigger || '', d: null, seq: 0, error: '' };
  const cur = () => st.d?.currency || st.currency || 'EUR';
  const inputs = {}, subs = {};
  const field = (k, label) => {
    inputs[k] = h('input', { type: 'number', step: 'any', min: 0, value: st[k], oninput: (e) => { st[k] = e.target.value; if (k === 'shares') st.own = e.target.value !== ''; changed(); }, onblur: (e) => { if (!e.target.value && st[k]) e.target.value = st[k]; } });
    subs[k] = h('span', { class: 'hint' });
    return h('label', { class: 'field' }, label, inputs[k], subs[k]);
  };
  const top = h('div', { class: 'tr-top' }), chips = h('div', { class: 'tr-chips' }), out = h('div', { class: 'tr-out' }), when = h('div', { class: 'tr-when' });
  const fields = h('div', { class: 'form-row tr-f' }, field('entry', 'Einstieg'), field('stop', 'Stop'), field('target', 'Ziel'), field('shares', 'Stück'));
  const why = h('label', { class: 'field' }, 'Auslöser: Warum gerade jetzt?', h('input', { type: 'text', value: st.trigger, maxlength: 300, placeholder: 'z. B. Ausbruch über 140 mit hohem Volumen', oninput: (e) => { st.trigger = e.target.value; onChange(true); } }));
  const el = h('div', { class: 'form tr' }, top, fields, chips, out, when, why);

  // what the user is typing is left alone, unless a click asked for another value
  const set = (k, v, force = false) => { st[k] = v; if (force || document.activeElement !== inputs[k]) inputs[k].value = v ?? ''; };
  let timer = null;
  const changed = () => { onChange(true); clearTimeout(timer); timer = setTimeout(() => load(false), 150); };
  const waiting = () => st.waiting ?? Boolean(st.d?.price && val(st.entry) && Math.abs(val(st.entry) / st.d.price - 1) > 0.005);

  async function load(fresh, extra = {}) {
    const seq = ++st.seq;
    if (fresh) { fill(out, h('p', { class: 'mute small' }, spinner(), ' Stop und Ziel werden aus dem Chart gelesen …')); }
    let d;
    try { d = await api.tradeDraft({ ...id, currency: st.currency || undefined, entry: val(st.entry), stop: val(st.stop), target: val(st.target), shares: st.own ? val(st.shares) : undefined, fresh, ...extra }); st.error = ''; } catch (e) { if (seq === st.seq) { st.error = errText(e); draw(); onChange(false); } return; }
    if (seq !== st.seq) return; // a newer answer is on its way
    st.d = d; st.currency = d.currency;
    if (fresh) for (const k of ['entry', 'stop', 'target']) if (val(d.plan[k])) set(k, cents(d.plan[k]));
    if (!st.own) set('shares', d.plan.proposed > 0 ? d.plan.proposed : '');
    draw();
    onChange(false);
  }

  /** The other currency: the same levels, converted at today's rate. */
  async function switchTo(c) {
    const was = st.d;
    if (!was || c === was.currency) return;
    const next = await attempt(() => api.tradeDraft({ ...id, currency: c }));
    if (!next) return;
    st.currency = c;
    for (const k of ['entry', 'stop', 'target']) if (val(st[k])) set(k, cents((val(st[k]) * was.fx) / next.fx), true);
    onChange(true);
    load(false);
  }

  function draw() {
    const d = st.d;
    if (st.error) { fill(out, h('div', { class: 'notice bad small' }, st.error)); return; }
    if (!d) return;
    const p = d.plan, c = d.currency, B = d.base;
    fill(top, d.quoteCurrency !== d.base ? [seg([[d.base, `Kurse in ${d.base === 'EUR' ? 'Euro' : d.base}`], [d.quoteCurrency, `in ${{ USD: 'Dollar', GBP: 'Pfund', CHF: 'Franken' }[d.quoteCurrency] || d.quoteCurrency}`]], c, switchTo, 'Währung der Kurse'),
      h('span', { class: 'mute small' }, c === d.base ? `Umgerechnet aus dem Kurs der Heimatbörse. Bei deinem Broker kann er leicht abweichen.` : `1 ${c} = ${num(d.fx, 4)} ${B}`)] : null);
    fill(subs.entry, d.price ? `Kurs jetzt ${price(d.price, c)}` : 'kein Kurs');
    fill(subs.stop, isNum(p.stopPct) ? pct(p.stopPct, { decimals: 1 }) : ' ');
    subs.stop.title = isNum(p.stopPct) && d.atr ? `${num((p.entry - p.stop) / d.atr, 1)} übliche Tagesschwankungen` : '';
    fill(subs.target, isNum(p.targetPct) ? pct(p.targetPct, { decimals: 1 }) : ' ');
    fill(subs.shares, !(d.depot > 0) || !d.rules.tradeRiskPct ? ' ' : p.proposed > 0 ? (st.own && p.shares !== p.proposed ? h('button', { class: 'link small', type: 'button', onclick: () => { st.own = false; set('shares', p.proposed, true); onChange(true); load(false); } }, `Vorschlag: ${num(p.proposed, 4)}`) : p.limitedBy === 'weight' ? `Grenze ${num(d.rules.maxPositionPct, 1)} % pro Einzelwert` : `passt zu ${num(d.rules.tradeRiskPct, 2)} % Risiko`)
      : p.limitedBy === 'weight' ? h('span', { class: 'down' }, `Deine Grenze von ${num(d.rules.maxPositionPct, 1)} % ist erreicht`) : p.budget ? h('span', { class: 'down' }, 'Schon ein Stück ist zu viel Risiko') : ' ');
    const chip = (k, x, text, title) => h('button', { type: 'button', class: 'chip' + (Math.abs((val(st[k]) || 0) / x.price - 1) < 5e-4 ? ' on' : ''), title, onclick: () => { set(k, x.price, true); onChange(true); load(false); } }, text);
    const I = d.idea;
    fill(chips, I ? [
      h('div', { class: 'chips suggest' }, h('span', { class: 'mute small' }, 'Stop'), I.stops.map((x) => chip('stop', x, x.kind === 'zone' ? `${price(x.price, c)} unter Unterstützung` : `${price(x.price, c)} zwei Tagesschwankungen`, x.kind === 'zone' ? `Unterstützung bei ${price(x.level, c)}, ${x.touches}-mal gedreht` : `Eine übliche Tagesschwankung sind ${price(d.atr, c)}`))),
      h('div', { class: 'chips suggest' }, h('span', { class: 'mute small' }, 'Ziel'), I.targets.map((x) => chip('target', x, x.kind === 'zone' ? `${price(x.price, c)} am Widerstand (${ratio(x.crv, d.rules.minCrv)})` : `${price(x.price, c)} für ${ratio(x.crv)}`, x.kind === 'zone' ? `Widerstand bei ${price(x.level, c)}, ${x.touches}-mal gedreht` : 'Ab hier ist deine Regel erfüllt. Prüf, ob der Kurs so weit kommen kann.')))]
      : h('p', { class: 'mute small' }, 'Für einen Vorschlag aus dem Chart fehlen Tageskurse. Trag Stop und Ziel selbst ein.'));
    const ok = !p.errors.length, min = d.rules.minCrv, tone = !min ? '' : p.crv >= min - 0.005 ? 'up' : 'down';
    fill(out, !ok ? h('p', { class: 'mute small' }, p.errors[0]) : [
      riskBar({ entry: p.entry, stop: p.stop, target: p.target, price: d.price, currency: c }),
      h('div', { class: 'glance tr-g' },
        fig('Chance : Risiko', ratio(p.crv, min), min ? `Regel: ab ${ratio(min)}` : 'ohne Regel', tone),
        fig('Verlust am Stop', p.loss ? money(-p.loss, B, { decimals: 0 }) : '–', isNum(p.lossPct) ? `${pct(p.lossPct, { sign: false, decimals: 1 })} des Depots` : '', p.lossPct > d.rules.tradeRiskPct * 1.05 && d.rules.tradeRiskPct ? 'down' : ''),
        fig('Gewinn am Ziel', isNum(p.win) ? money(p.win, B, { sign: true, decimals: 0 }) : '–', isNum(p.crvNet) ? 'nach Gebühren' : ''),
        fig('Einsatz', p.amount ? money(p.amount, B, { decimals: 0 }) : '–', p.shares ? `${num(p.shares, 4)} Stück` : 'Stückzahl fehlt')),
      min && p.crv < min - 0.005 ? h('p', { class: 'small' }, `Nach deiner Regel passt dieser Trade bei einem Einstieg bis `, h('button', { class: 'link', type: 'button', onclick: () => { st.waiting = true; set('entry', cents(p.entryMax), true); onChange(true); load(false); } }, price(p.entryMax, c)), '. Dort könntest du auf den Kurs warten.') : null,
      I && Math.abs(p.stop - I.stop) < 0.011 && Math.abs(p.target - I.target) < 0.011 ? h('p', { class: 'mute small' }, `${I.why.stop} ${I.why.target}`) : null]);
    drawWhen();
  }
  function drawWhen() {
    fill(when, seg([[false, init.id ? 'Schon gekauft' : 'Ich kaufe jetzt'], [true, 'Ich warte auf den Einstieg']], waiting(), (v) => { st.waiting = v; drawWhen(); }, 'Einstieg'),
      h('span', { class: 'mute small' }, waiting() ? 'Depotwatch meldet sich, wenn der Kurs deinen Einstieg erreicht.' : 'Depotwatch meldet sich am Stop und am Ziel.'));
  }
  load(!init.id);
  return { el, values: () => ({ ...id, currency: cur(), entry: val(st.entry), stop: val(st.stop), target: val(st.target), shares: val(st.shares), trigger: st.trigger, waiting: waiting() }), ready: () => Boolean(st.d && !st.error && !st.d.plan.errors.length && val(st.shares)) };
}

// ------------------------------------------------------------------ dialogs
const inputField = (label, st, k, attrs = {}, hint) => h('label', { class: 'field' }, label, h('input', { type: 'number', step: 'any', min: 0, value: st[k] ?? '', ...attrs, oninput: (e) => { st[k] = e.target.value; attrs.after?.(); } }), hint ? h('span', { class: 'hint' }, hint) : null);
const dayField = (label, st) => h('label', { class: 'field' }, label, h('input', { type: 'date', value: st.day, max: todayKey(), oninput: (e) => { st.day = e.target.value; } }));
const buttons = (close, label, go) => h('footer', null, h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Abbrechen'), h('button', { class: 'btn primary', type: 'button', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; await go(); b.disabled = false; } }, label));

/** Raise the stop or change the target of a running trade. */
export function moveDialog(s, t) {
  const c = t.currency, st = { stop: cents(t.stop), target: cents(t.target), reason: '' }, now = t.now?.price, E = t.fill || t.entry, risk = E - t.stop0 > 0 ? E - t.stop0 : t.entry - t.stop0;
  return modal((close) => {
    const effect = h('div', { class: 'small' }), quick = h('div', { class: 'chips suggest' }), stop = h('input', { type: 'number', step: 'any', min: 0, value: st.stop, oninput: (e) => { st.stop = e.target.value; draw(); } });
    const reason = h('label', { class: 'field', hidden: true }, 'Warum tiefer?', h('input', { type: 'text', placeholder: 'Was weißt du jetzt, was du beim Kauf nicht wusstest?', oninput: (e) => { st.reason = e.target.value; } }));
    const pick = (v, text, title) => h('button', { class: 'chip', type: 'button', title, onclick: () => { st.stop = cents(v); stop.value = st.stop; draw(); } }, text);
    const draw = () => {
      const S = val(st.stop), lower = S && S < t.stop - 1e-9, r = S ? (S - E) / risk : NaN;
      reason.hidden = !lower;
      fill(effect, !S ? '' : now && S >= now ? h('span', { class: 'down' }, `Der Kurs steht bei ${price(now, c)} und damit schon unter diesem Stop.`)
        : lower ? h('span', { class: 'down' }, `Damit riskierst du mehr als beim Kauf geplant. Depotwatch hält das in der Auswertung fest.`)
          : r >= -0.02 ? h('span', { class: 'up' }, Math.abs(r) < 0.05 ? 'Ab hier endet der Trade schlimmstenfalls ohne Verlust, Gebühren ausgenommen.' : `Damit sind ${rText(r)} gesichert, Kurssprünge ausgenommen.`)
            : `Am Stop verlierst du noch ${rText(r).replace('−', '')}${t.atRisk ? `, etwa ${money(-t.atRisk * r, s.base, { decimals: 0 })}` : ''}.`);
    };
    fill(quick, now > E ? pick(E, `Einstand ${price(E, c)}`) : null);
    api.tradeDraft({ key: t.key || undefined, symbol: t.symbol, currency: c, entry: now }).then((d) => {
      const list = (d.idea?.stops || []).filter((x) => x.price > t.stop + risk * 0.1 && (!now || x.price < now));
      fill(quick, now > E * 1.002 ? pick(E, `Einstand ${price(E, c)}`) : null, list.map((x) => pick(x.price, x.kind === 'zone' ? `${price(x.price, c)} unter Unterstützung` : `${price(x.price, c)} zwei Tagesschwankungen`)));
    }).catch(() => {});
    draw();
    return [h('h2', null, `Stop und Ziel: ${t.name}`),
      h('p', { class: 'mute small' }, `Kurs ${price(now, c)}, Einstieg ${price(E, c)}. Einen Stop ziehst du nach oben nach, nie nach unten. Ändere ihn auch bei deinem Broker.`),
      h('div', { class: 'form' }, h('div', { class: 'form-row tr-f' }, h('label', { class: 'field' }, `Stop (bisher ${price(t.stop, c)})`, stop), inputField(`Ziel (bisher ${price(t.target, c)})`, st, 'target')), quick, effect, reason),
      buttons(close, 'Übernehmen', async () => { if (await attempt(() => api.moveTrade(t.id, { stop: val(st.stop), target: val(st.target), reason: st.reason }), 'Übernommen. Denk an den Stop beim Broker.')) close(true); })];
  });
}

/** Sold: price, number, day and what there is to learn. */
export function closeDialog(t) {
  const c = t.currency, hit = t.told?.stop || t.told?.missed, st = { price: cents(hit ? t.stop : t.now?.price || t.stop), shares: t.left, day: t.hitDay || todayKey(), note: '' };
  return modal((close) => [h('h2', null, `Verkauf eintragen: ${t.name}`),
    h('p', { class: 'mute small' }, 'Trag ein, zu welchem Kurs du verkauft hast. Wenn du erst importierst, schlägt Depotwatch den Verkauf von selbst vor.'),
    h('div', { class: 'form' }, h('div', { class: 'form-row' }, inputField(`Verkaufskurs (${c})`, st, 'price'), inputField('Stück', st, 'shares', { max: t.left }), dayField('Tag', st)),
      h('label', { class: 'field' }, 'Was nimmst du daraus mit? (freiwillig)', h('textarea', { rows: 3, oninput: (e) => { st.note = e.target.value; }, placeholder: 'Ein Satz reicht. Er steht dann im Journal.' }))),
    buttons(close, 'Eintragen', async () => { if (await attempt(() => api.closeTrade(t.id, { price: val(st.price), shares: val(st.shares), day: st.day, note: st.note }), 'Eingetragen')) close(true); })]);
}

/** The purchase of a waiting trade went through. */
export function fillDialog(t) {
  const c = t.currency, st = { price: cents(t.entry), shares: t.shares, day: todayKey() };
  return modal((close) => [h('h2', null, `Gekauft: ${t.name}`),
    h('div', { class: 'form' }, h('div', { class: 'form-row' }, inputField(`Kaufkurs (${c})`, st, 'price'), inputField('Stück', st, 'shares'), dayField('Tag', st)),
      h('p', { class: 'notice small' }, `Leg den Stop bei ${price(t.stop, c)} gleich auch bei deinem Broker an. Depotwatch meldet sich nur, verkaufen kann es nicht.`)),
    buttons(close, 'Trade starten', async () => { if (await attempt(() => api.fillTrade(t.id, { price: val(st.price), shares: val(st.shares), day: st.day }), 'Trade läuft')) close(true); })]);
}

/** Changes a plan that still waits for its entry. */
export function changeDialog(t) {
  return modal((close) => {
    const f = tradeForm({ key: t.key || undefined, symbol: t.symbol }, t);
    return [h('h2', null, `Trade ändern: ${t.name}`), f.el,
      buttons(close, 'Speichern', async () => { const { key, symbol, ...v } = f.values(); if (await attempt(() => api.saveTrade({ ...v, id: t.id }), 'Gespeichert')) close(true); })];
  }, { wide: true });
}

// ------------------------------------------------------------------ cards
const act = (label, onclick, primary = false) => h('button', { class: 'btn small' + (primary ? ' primary' : ''), type: 'button', onclick }, label);
const remove = async (t, waiting) => { if (await confirmBox(waiting ? 'Plan verwerfen?' : 'Trade löschen?', waiting ? `Der geplante Trade in ${t.name} wird gelöscht. Der Eintrag im Journal bleibt.` : `Der Trade in ${t.name} verschwindet aus der Auswertung. Buchungen und Journal bleiben.`, waiting ? 'Verwerfen' : 'Löschen', true)) attempt(() => api.deleteTrade(t.id)); };

/** What needs an answer now: a level that was reached, or a booking that seems to belong to the trade. */
function news(s, t) {
  const c = t.currency, out = [], say = (kind, text, ...acts) => out.push(h('div', { class: 'notice small ' + kind }, h('div', null, text, h('div', { class: 'actions', style: { marginTop: '8px' } }, acts))));
  const o = t.offer;
  if (o) say('info', `${o.kind === 'buy' ? 'Kauf' : 'Verkauf'} vom ${date(o.day)}: ${num(o.shares, 4)} Stück zu ${price(o.price, c)}. Gehört er zu diesem Trade?`, act('Ja, übernehmen', () => attempt(() => api.tradeBooking(t.id, o.id, true), 'Übernommen'), true), act('Nein', () => attempt(() => api.tradeBooking(t.id, o.id, false))));
  const state = t.now?.state, sold = act('Verkauf eintragen', () => closeDialog(t), true);
  if (t.status === 'open') {
    if (state === 'stop' || t.told?.stop) say('bad', state === 'stop' ? `Dein Stop bei ${price(t.stop, c)} ist erreicht. Dein Plan sagt: verkaufen.` : `Dein Stop bei ${price(t.stop, c)} war erreicht, der Kurs hat sich seitdem erholt. Nach deinem Plan wärst du draußen.`, sold);
    else if (t.told?.missed) say('', `Am ${date(t.hitDay)} lag das Tagestief unter deinem Stop bei ${price(t.stop, c)}. Lag der Stop beim Broker, dann trag den Verkauf ein.`, sold);
    else if (state === 'target' || t.told?.target) say('good', state === 'target' ? `Dein Ziel bei ${price(t.target, c)} ist erreicht.` : `Dein Ziel bei ${price(t.target, c)} war schon erreicht.`, sold, act('Stop nachziehen', () => moveDialog(s, t)));
  } else if (t.told?.void) say('', 'Der Kurs hat Stop oder Ziel erreicht, bevor du gekauft hast. Der Plan passt nicht mehr.', act('Neu planen', () => changeDialog(t), true), act('Verwerfen', () => remove(t, true)));
  else if (t.told?.entry) say('good', `Dein Einstieg bei ${price(t.entry, c)} ${isNum(t.now?.price) && (t.dir === 'up' ? t.now.price < t.entry : t.now.price > t.entry) ? 'war schon' : 'ist'} erreicht.`, act('Gekauft', () => fillDialog(t), true));
  return out;
}

const LOG = { raised: 'Stop nachgezogen', lowered: 'Stop tiefer gesetzt', target: 'Ziel geändert' };
/** A running or waiting trade. */
export function tradeCard(s, t, { name = false } = {}) {
  const c = t.currency, B = s.base, E = t.fill || t.entry, n = t.now || {}, open = t.status === 'open';
  return card(name ? t.name : 'Swing-Trade', h('span', { class: 'actions' }, h('span', { class: 'tag ' + (open ? 'good' : '') }, open ? `läuft seit ${date(t.day)}` : 'wartet auf den Einstieg'),
    open ? [act('Stop nachziehen', () => moveDialog(s, t)), act('Verkauf eintragen', () => closeDialog(t))] : [act('Gekauft', () => fillDialog(t)), act('Ändern', () => changeDialog(t))]),
  h('div', { class: 'stack tight' }, news(s, t),
    open ? h('div', { class: 'glance' },
      fig('Stand', h('span', { 'data-live': `r:${t.id}:r`, class: rCls(n.r) }, rText(n.r)), h('span', { 'data-live': `r:${t.id}:pct` }, pct(n.pct)), '', R_HINT),
      fig(n.early ? `Kurs ${n.early}` : 'Kurs', h('span', { 'data-live': `r:${t.id}:price`, 'data-cur': c }, price(n.price, c)), !isNum(n.toStop) ? '' : n.toStop < 0 ? `${pct(n.toStop, { decimals: 1 })} bis zum Stop` : `${pct(n.toStop, { sign: false, decimals: 1 })} unter dem Stop`),
      n.locked >= -0.02 ? fig('Gesichert', rText(Math.max(0, n.locked)), 'durch den Stop', 'up') : fig('Risiko', money(t.atRisk * n.locked, B, { decimals: 0 }), `${num(t.left, 4)} Stück bis zum Stop`))
      : h('p', null, 'Einstieg bei ', h('b', null, price(t.entry, c)), isNum(n.price) ? [`, Kurs `, h('span', { 'data-live': `r:${t.id}:price`, 'data-cur': c }, price(n.price, c)), ` (noch `, h('span', { 'data-live': `r:${t.id}:toEntry` }, pct(n.toEntry, { decimals: 1 })), ')'] : '', `. Geplant: ${num(t.shares, 4)} Stück.`),
    riskBar({ entry: E, stop: t.stop, target: t.target, price: n.price, currency: c }, t.id),
    h('details', { class: 'more' }, h('summary', null, `Chance-Risiko ${ratio(t.crv)} · Einzelheiten`), h('dl', { class: 'stat-list', style: { marginTop: '8px' } },
      h('dt', null, 'Stück'), h('dd', null, `${num(t.left, 4)}${t.left < t.shares ? ` von ${num(t.shares, 4)}` : ''}`),
      h('dt', null, 'Einsatz'), h('dd', null, money(t.left * E * (t.fxIn || 1), B, { decimals: 0 })),
      open && isNum(t.gain) ? [h('dt', null, 'Gewinn oder Verlust'), h('dd', { class: cls(t.gain) }, money(t.gain, B, { sign: true, decimals: 0 }))] : null,
      t.trigger ? [h('dt', null, 'Auslöser'), h('dd', { class: 'tx' }, t.trigger)] : null,
      (t.log || []).map((l) => [h('dt', null, `${LOG[l.kind] || l.kind}, ${date(l.at)}`), h('dd', { class: l.kind === 'lowered' ? 'down' : '' }, `${price(l.from, c)} → ${price(l.to, c)}`, l.reason ? h('div', { class: 'small mute' }, l.reason) : null)])),
      h('div', { class: 'actions', style: { marginTop: '8px' } }, h('button', { class: 'link small', type: 'button', onclick: () => remove(t, !open) }, open ? 'Trade löschen' : 'Plan verwerfen'))),
    open ? h('p', { class: 'mute small' }, 'Depotwatch meldet sich, verkaufen musst du selbst. Der Stop gehört auch zu deinem Broker.') : null));
}

/** The one thing about a trade that needs an answer: [tone, text], or null. */
export function tradeNote(t) {
  const open = t.status === 'open', state = t.now?.state;
  if (t.status === 'closed') return null;
  if (open && (state === 'stop' || t.told?.stop || t.told?.missed)) return ['down', 'Stop erreicht'];
  if (open && (state === 'target' || t.told?.target)) return ['up', 'Ziel erreicht'];
  if (t.told?.void) return ['down', 'Plan passt nicht mehr'];
  if (!open && t.told?.entry) return ['up', 'Einstieg erreicht'];
  return t.offer ? ['mute', 'Buchung zuordnen'] : null;
}
export const openTrade = (ctx, t) => (t.key ? ctx.go('position', t.key) : ctx.go('company', `W:${t.symbol}/chart`));

/** Short list for the overview: one line per trade. */
export function tradeLines(s, ctx, list) {
  const item = (t) => s.positions.find((p) => p.key === t.key) || s.watchlist.find((w) => w.symbol === t.symbol) || t;
  return h('div', { class: 'tr-list' }, list.map((t) => {
    const n = t.now || {}, open = t.status === 'open', note = tradeNote(t);
    return h('button', { class: 'tr-line', type: 'button', onclick: () => openTrade(ctx, t) }, logo(item(t)), h('span', { class: 'n' }, h('b', null, t.name),
      h('small', { class: note?.[0] || 'mute' }, note ? note[1] : open ? `Stop ${price(t.stop, t.currency)} · Ziel ${price(t.target, t.currency)}` : `Einstieg ${price(t.entry, t.currency)}`)),
    open ? h('b', { class: rCls(n.r), title: R_HINT, 'data-live': `r:${t.id}:r` }, rText(n.r)) : h('span', { class: 'tag' }, 'wartet'));
  }));
}

/** Finished trades with their evaluation. */
export function tradeStats(s, { max = 6 } = {}) {
  const list = s.trades.list.filter((t) => t.status === 'closed'), st = s.trades.stats;
  if (!st) return null;
  const row = (t) => h('details', { class: 'tr-done' }, h('summary', null, h('span', { class: 'n' }, t.name, h('small', { class: 'mute' }, `${date(t.out.end)} · ${t.out.text}`)), h('b', { class: rCls(t.out.r) }, rText(t.out.r))),
    h('p', { class: 'small' }, `Einstieg ${price(t.fill || t.entry, t.currency)}, Stop ${price(t.stop, t.currency)}, Ziel ${price(t.target, t.currency)}, verkauft zu ${price(t.out.price, t.currency)}. ${pct(t.out.pct, { decimals: 1 })}, ${money(t.out.money, s.base, { sign: true, decimals: 0 })} ${t.out.days ? `nach ${t.out.days} ${t.out.days === 1 ? 'Tag' : 'Tagen'}` : 'am selben Tag'}.`, t.trigger ? ` Auslöser: ${t.trigger}` : ''),
    h('div', { class: 'actions' }, h('button', { class: 'link small', type: 'button', onclick: () => attempt(() => api.reopenTrade(t.id), 'Trade läuft wieder') }, 'Verkauf zurücknehmen'), h('button', { class: 'link small', type: 'button', onclick: () => remove(t, false) }, 'Löschen')));
  return h('div', { class: 'stack tight' },
    h('div', { class: 'glance' }, fig('Im Schnitt', rText(st.avgR), `${st.count} ${st.count === 1 ? 'Trade' : 'Trades'}`, rCls(st.avgR), R_HINT), fig('Treffer', pct(st.rate, { sign: false, decimals: 0 }), `${st.wins} von ${st.count} im Plus`), fig('Plan eingehalten', `${st.kept} von ${st.count}`, 'Stop oder Ziel')),
    st.count >= 5 && isNum(st.winR) && isNum(st.lossR) ? h('p', { class: 'small' }, `Gewinner bringen im Schnitt ${rText(st.winR)}, Verlierer ${rText(st.lossR)}.`) : null,
    h('p', { class: 'small' }, st.text),
    h('div', null, list.slice(0, max).map(row)), list.length > max ? h('details', { class: 'more' }, h('summary', null, `Ältere anzeigen (${list.length - max})`), list.slice(max).map(row)) : null);
}
