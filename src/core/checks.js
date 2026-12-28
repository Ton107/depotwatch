'use strict';
/**
 * Decision check before a purchase or a sale: the investor's own rules, checked against
 * the data the app has. Each check returns ok, info, warn or stop.
 */
const fmt = (v, d = 1) => Number(v).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const eur = (v, base = 'EUR') => `${fmt(Math.round(v * 100) / 100, 2)} ${base === 'EUR' ? '€' : base}`;
const pctS = (v) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v))} %`;

const SELL_REASONS = {
  kill: 'Ein Kill-Kriterium ist eingetreten',
  done: 'Die These ist aufgegangen, das Kursziel ist erreicht',
  stop: 'Mein Stop ist erreicht (Swing-Trade)',
  better: 'Ich habe eine bessere Anlage gefunden',
  rebalance: 'Rebalancing: Die Position ist zu groß geworden',
  cash: 'Ich brauche das Geld',
  tax: 'Freibetrag nutzen oder Verluste verrechnen',
  emotion: 'Bauchgefühl, Angst oder Ärger über den Kurs',
};

function check(id, status, title, detail = '') { return { id, status, title, detail }; }

/**
 * @param {object} c  context, see engine.decisionCheck
 */
function buyChecks(c) {
  const r = c.rules || {};
  const out = [];
  const base = c.base || 'EUR';
  // a swing trade is measured by stop, target and risk, a long-term purchase by its thesis
  if (c.trade) out.push(...c.trade);
  else if (c.thesis?.has && c.thesis.killCount) out.push(check('thesis', 'ok', 'These mit Kill-Kriterien vorhanden', `${c.thesis.killCount} Kill-Kriterien, Überzeugung ${c.thesis.conviction || '–'}/5.`));
  else if (c.thesis?.has) out.push(check('thesis', 'warn', 'These ohne Kill-Kriterien', 'Lege fest, woran du merkst, dass du falsch liegst, bevor du kaufst.'));
  else out.push(check('thesis', c.isNew ? 'stop' : 'warn', 'Keine schriftliche These', c.isNew ? 'Schreib vor dem ersten Kauf auf, warum du kaufst und wann du wieder aussteigst. Eine Vorlage hilft dabei.' : 'Für diese Position fehlt eine These.'));

  // what the accounts say
  if (c.fund) {
    const F = c.fund, weak = F.weaknesses?.length || 0;
    out.push(check('fundamental', c.trade ? (F.bad >= 3 ? 'warn' : 'info') : F.bad >= 3 ? 'stop' : F.bad >= 1 || F.warn >= 5 ? 'warn' : 'ok', `Fundamental-Check: ${F.good} von ${F.total} gut`, weak ? F.weaknesses.slice(0, 2).join(' ') : 'Keine Regel schlägt an.'));
    if (Number.isFinite(F.rank) && !c.trade) out.push(check('value', F.rank >= 85 ? 'warn' : 'info', F.rank >= 85 ? 'Teuer gegenüber der eigenen Geschichte' : F.rank <= 35 ? 'Günstiger bewertet als üblich' : 'Bewertung im üblichen Bereich', F.valueText || ''));
    if (F.killed) out.push(check('kill', 'stop', 'Ein Kill-Kriterium ist eingetreten', F.killed));
  } else if (c.assetClass === 'STOCK' && !c.trade) out.push(check('fundamental', 'info', 'Keine Geschäftszahlen geladen', 'Öffne einmal den Reiter Fundamental, dann prüft Depotwatch auch die Zahlen.'));

  // concentration
  if (r.maxPositionPct > 0 && Number.isFinite(c.weightAfter)) {
    const s = c.weightAfter > r.maxPositionPct ? 'stop' : c.weightAfter > r.maxPositionPct * 0.85 ? 'warn' : 'ok';
    out.push(check('weight', s, `Gewicht danach ${fmt(c.weightAfter)} %`, s === 'ok' ? `Deine Grenze pro Einzelwert: ${r.maxPositionPct} %.` : `Deine Grenze pro Einzelwert liegt bei ${r.maxPositionPct} %.${s === 'stop' ? ` Höchstens etwa ${eur(c.maxAmount, base)} passen noch hinein.` : ''}`));
  }
  // risk class target
  if (c.cls && Number.isFinite(c.classPctAfter) && Number.isFinite(c.classTarget)) {
    const over = c.classPctAfter - c.classTarget;
    const tol = r.tolerance ?? 5;
    out.push(check('class', over > tol ? (c.trade ? 'info' : 'warn') : 'ok', `Risikoklasse ${c.cls} ${c.className}: danach ${fmt(c.classPctAfter)} %`, over > tol ? `Dein Ziel sind ${fmt(c.classTarget)} %. Der Kauf schiebt die Klasse ${fmt(over)} Prozentpunkte darüber.` : `Ziel ${fmt(c.classTarget)} % (Toleranz ±${tol}).`));
  }
  // radar
  if (c.radar === 'betroffen') out.push(check('radar', 'stop', 'Radar: Neu bewerten', `Es gibt eine gravierende Meldung: ${c.radarTitle || ''}. Erst einordnen, dann kaufen.`));
  else if (c.radar === 'beobachten') out.push(check('radar', 'warn', 'Radar: Beobachten', c.radarTitle || 'Eine mögliche gravierende Entwicklung ist noch offen.'));
  else if (c.radar) out.push(check('radar', 'ok', 'Radar ruhig', 'Keine gravierenden Meldungen.'));
  // earnings
  if (Number.isFinite(c.earningsDays) && c.earningsDays >= 0) {
    const lim = r.earningsBlackoutDays ?? 5;
    out.push(check('earnings', c.earningsDays <= lim ? 'warn' : 'ok', c.earningsDays <= lim ? `Quartalszahlen in ${c.earningsDays} Tagen` : `Nächste Zahlen in ${c.earningsDays} Tagen`, c.earningsDays <= lim ? `${c.trade ? 'Nach den Zahlen kann der Kurs über Nacht unter deinen Stop springen, dann ist der Verlust größer als geplant.' : 'Nach den Zahlen schwankt der Kurs oft stark.'} Deine Regel: ${lim} Tage Abstand, sonst bewusst entscheiden.` : c.trade ? 'Bis dahin sollte der Trade beendet oder der Stop nachgezogen sein.' : ''));
  }
  // falling knife and momentum chasing
  const days = r.knifeDays || 5;
  if (Number.isFinite(c.changeN)) {
    const ch = c.changeN * 100;
    if (r.knifeDropPct > 0 && ch <= -r.knifeDropPct) out.push(check('knife', 'warn', `Fallendes Messer: ${pctS(ch)} in ${days} Handelstagen`, `Deine Regel: ab −${r.knifeDropPct} % erst eine Stabilisierung abwarten oder nur eine kleine erste Tranche kaufen.`));
    else if (r.momentumPct > 0 && ch >= r.momentumPct) out.push(check('fomo', 'warn', `Starker Anstieg: ${pctS(ch)} in ${days} Handelstagen`, `Kaufst du der Rally hinterher? Deine Regel: ab +${r.momentumPct} % kurz durchatmen.`));
    else out.push(check('trend', 'ok', `Kursverlauf ${days} Tage: ${pctS(ch)}`, ''));
  }
  if (Number.isFinite(c.fromHigh)) out.push(check('high', 'info', `Abstand zum 52-Wochen-Hoch: ${pctS(c.fromHigh * 100)}`, ''));
  // tranche plan
  if (c.plan && !c.trade) {
    const st = c.plan.status || {};
    if (c.plan.complete) out.push(check('plan', 'info', 'Tranchenplan abgeschlossen', 'Alle Tranchen sind gekauft. Ein weiterer Kauf geht über den Plan hinaus.'));
    else if (st.reached) out.push(check('plan', 'ok', `Tranche ${st.tranche} ist erreicht`, `Geplant: ${eur(c.plan.next.amount, base)}.`));
    else out.push(check('plan', 'warn', `Tranche ${st.tranche} noch nicht erreicht`, st.distancePct !== undefined ? `Der Kurs liegt ${fmt(st.distancePct)} % über deiner Marke ${fmt(st.level, 2)}.` : st.day ? `Geplant ab ${st.day}.` : ''));
  }
  // order size and fees
  if (c.amount > 0) {
    const feePct = ((c.fee ?? 1) / c.amount) * 100;
    if (r.minOrder > 0 && c.amount < r.minOrder) out.push(check('order', 'warn', `Kleine Order: Gebühr ${fmt(feePct, 2)} %`, `Deine Mindestorder liegt bei ${eur(r.minOrder, base)}.`));
    else out.push(check('order', 'ok', `Gebühr etwa ${fmt(feePct, 2)} % der Order`, ''));
  }
  if (Number.isFinite(c.cash) && c.amount > c.cash + 0.5) out.push(check('cash', 'info', 'Mehr als das Verrechnungskonto laut Import', `Laut deinen Buchungen liegen dort etwa ${eur(c.cash, base)}.`));
  if (c.macroSoon?.length) out.push(check('macro', 'info', 'Wichtige Termine in den nächsten 2 Tagen', c.macroSoon.slice(0, 3).join(' · ')));
  return out;
}

function sellChecks(c) {
  const out = [];
  const base = c.base || 'EUR';
  const reason = c.reason;
  if (!reason) out.push(check('reason', 'stop', 'Kein Verkaufsgrund gewählt', 'Halte fest, warum du verkaufst. Das ist später die wichtigste Zeile im Journal.'));
  else if (reason === 'emotion') out.push(check('reason', 'warn', 'Verkauf aus dem Bauch', c.thesis?.killCount ? 'Keines deiner Kill-Kriterien ist als verletzt markiert. Lies deine These noch einmal, bevor du verkaufst.' : 'Ohne These fehlt der Maßstab. Schreib kurz auf, was sich geändert hat.'));
  else out.push(check('reason', 'ok', SELL_REASONS[reason] || reason, reason === 'kill' && c.thesis?.killCount ? 'Genau dafür sind Kill-Kriterien da.' : ''));

  // a running swing trade has its own plan for the sale
  const t = c.trade;
  if (t?.state === 'stop') out.push(check('trade', 'ok', `Swing-Trade: Dein Stop bei ${t.stop} ist erreicht`, `Kurs ${t.price}, das sind ${t.r}. Verkaufen entspricht deinem Plan.`));
  else if (t?.state === 'target') out.push(check('trade', 'ok', `Swing-Trade: Dein Ziel bei ${t.target} ist erreicht`, `Kurs ${t.price}, das sind ${t.r}.`));
  else if (t?.state === 'missed') out.push(check('trade', 'warn', `Swing-Trade: Dein Stop bei ${t.stop} war schon erreicht`, `Der Kurs hat sich erholt und steht bei ${t.price} (${t.r}). Nach deinem Plan wärst du schon draußen.`));
  else if (t) out.push(check('trade', 'warn', `Swing-Trade: Weder Stop noch Ziel ist erreicht (${t.r})`, `Stop ${t.stop}, Ziel ${t.target}, Kurs ${t.price}. Was hat sich seit dem Kauf geändert?`));

  if (Number.isFinite(c.gain)) {
    if (c.gain > 0) {
      const covered = Math.min(c.taxableGain, Math.max(0, c.remainingAllowance || 0));
      out.push(check('tax', c.taxEstimate > 0 ? 'info' : 'ok', `Gewinn nach FIFO etwa ${eur(c.gain, base)}`, c.taxEstimate > 0 ? `Davon deckt der Freibetrag ${eur(covered, base)}. Geschätzte Steuer: ${eur(c.taxEstimate, base)}.` : 'Der Gewinn bleibt im Rahmen deines Sparerpauschbetrags steuerfrei.'));
    } else if (c.gain < 0) {
      out.push(check('tax', 'info', `Verlust nach FIFO etwa ${eur(-c.gain, base)}`, c.assetClass === 'STOCK' ? 'Aktienverluste lassen sich nur mit Aktiengewinnen verrechnen.' : 'Der Verlust mindert andere Kapitalerträge.'));
    }
  }
  if (c.assetClass === 'CRYPTO' && c.cryptoShortShares > 0) {
    out.push(check('crypto', 'warn', 'Teile davon sind kürzer als ein Jahr gehalten', `Gewinne daraus sind steuerpflichtig (Freigrenze 1.000 € im Jahr).${c.cryptoFreeDay ? ` Ab ${c.cryptoFreeDay} wären die nächsten Stücke steuerfrei.` : ''}`));
  }
  if (Number.isFinite(c.earningsDays) && c.earningsDays >= 0 && c.earningsDays <= (c.rules?.earningsBlackoutDays ?? 5)) out.push(check('earnings', 'info', `Quartalszahlen in ${c.earningsDays} Tagen`, 'Bewusst vor den Zahlen verkaufen oder sie abwarten?'));
  if (c.rules?.maxPositionPct > 0 && c.weightNow > c.rules.maxPositionPct) out.push(check('weight', 'ok', `Senkt das Klumpenrisiko (${fmt(c.weightNow)} % → ${fmt(c.weightAfter)} %)`, ''));
  if (c.radar === 'betroffen' && reason !== 'emotion') out.push(check('radar', 'info', 'Radar: Neu bewerten', c.radarTitle || ''));
  if (c.cls && Number.isFinite(c.classPctAfter) && Number.isFinite(c.classTarget) && c.classPctAfter < c.classTarget - (c.rules?.tolerance ?? 5)) {
    out.push(check('class', 'info', `Risikoklasse ${c.cls} fällt unter dein Ziel`, `Danach ${fmt(c.classPctAfter)} % statt ${fmt(c.classTarget)} %. Wohin geht das Geld?`));
  }
  return out;
}

function overall(list) {
  if (list.some((x) => x.status === 'stop')) return 'stop';
  if (list.some((x) => x.status === 'warn')) return 'warn';
  return 'ok';
}

const ICON = { ok: '✓', info: 'i', warn: '!', stop: '✕' };
function summaryText(side, name, list, extra = '') {
  const head = `${side === 'sell' ? 'Verkauf' : 'Kauf'} ${name} – Check: ${{ ok: 'alles grün', warn: 'mit Warnungen', stop: 'mit Stopp-Signal' }[overall(list)]}`;
  return [head, ...list.map((x) => `[${ICON[x.status]}] ${x.title}${x.detail ? ': ' + x.detail : ''}`), extra].filter(Boolean).join('\n');
}

module.exports = { buyChecks, sellChecks, overall, summaryText, SELL_REASONS };
