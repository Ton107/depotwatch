'use strict';
/**
 * Investor profile from a short questionnaire, target allocation by risk class and
 * the "where does my next saving go" calculation (buy only, nothing is sold).
 */
const { CLASSES, CLASS_IDS } = require('./risk');

const QUESTIONS = [
  { id: 'goal', text: 'Was ist das Hauptziel deines Depots?', options: [
    ['Vermögen langfristig aufbauen, zum Beispiel für die Rente', 2],
    ['Regelmäßiges Einkommen aus Dividenden', 1],
    ['Geld erhalten und die Inflation ausgleichen', 0],
    ['Hohe Gewinne, auch mit großem Risiko', 3]] },
  { id: 'horizon', text: 'Wann brauchst du das Geld voraussichtlich?', options: [
    ['In weniger als 3 Jahren', 0], ['In 3 bis 7 Jahren', 1], ['In 7 bis 15 Jahren', 3], ['In mehr als 15 Jahren', 4]] },
  { id: 'drop', text: 'Dein Depot fällt innerhalb eines Jahres um 30 %. Was tust du?', options: [
    ['Alles verkaufen, bevor es schlimmer wird', 0], ['Einen Teil verkaufen', 1], ['Nichts, ich halte durch', 3], ['Nachkaufen, die Kurse sind günstig', 4]] },
  { id: 'loss', text: 'Welchen vorübergehenden Verlust hältst du aus, ohne schlecht zu schlafen?', options: [
    ['Bis 10 %', 0], ['Bis 20 %', 1], ['Bis 35 %', 3], ['Auch 50 % und mehr', 4]] },
  { id: 'experience', text: 'Wie viel Erfahrung hast du mit Aktien?', options: [
    ['Keine oder sehr wenig', 0], ['Ein bis zwei Jahre', 1], ['Mehrere Jahre', 2], ['Mehrere Jahre, auch mit Einbrüchen wie 2020 oder 2022', 3]] },
  { id: 'reserve', text: 'Hast du einen Notgroschen außerhalb des Depots (3 bis 6 Monatsausgaben)?', options: [
    ['Nein', 0], ['Teilweise', 1], ['Ja', 2]] },
];
const MAX_SCORE = QUESTIONS.reduce((a, q) => a + Math.max(...q.options.map((o) => o[1])), 0);

const PROFILES = [
  { id: 'sicher', name: 'Sicherheitsorientiert', min: 0, targets: { 1: 70, 2: 25, 3: 5, 4: 0, 5: 0 },
    text: 'Schwankungen sollen klein bleiben. Der Großteil liegt in breiten ETFs, Einzelwerte sind die Ausnahme.' },
  { id: 'ausgewogen', name: 'Ausgewogen', min: 6, targets: { 1: 55, 2: 25, 3: 15, 4: 5, 5: 0 },
    text: 'Ein breites Fundament mit einigen soliden Einzelwerten und wenig Spekulation.' },
  { id: 'wachstum', name: 'Wachstumsorientiert', min: 10, targets: { 1: 40, 2: 25, 3: 20, 4: 10, 5: 5 },
    text: 'Langfristig wachsen, zwischenzeitliche Verluste von 30 % und mehr werden ausgehalten.' },
  { id: 'offensiv', name: 'Offensiv', min: 14, targets: { 1: 25, 2: 25, 3: 25, 4: 15, 5: 10 },
    text: 'Viele Einzelwerte und Wachstumsaktien. Halbierungen einzelner Positionen gehören dazu.' },
  { id: 'spekulativ', name: 'Spekulativ', min: 17, targets: { 1: 10, 2: 20, 3: 30, 4: 25, 5: 15 },
    text: 'Hohe Chancen, hohes Risiko. Nur sinnvoll, wenn ein Totalverlust einzelner Teile verkraftbar ist.' },
];

/** Score the questionnaire. Missing answers count as the cautious choice. */
function profileFor(answers = {}) {
  let score = 0;
  for (const q of QUESTIONS) {
    const i = Number(answers[q.id]);
    score += Number.isInteger(i) && q.options[i] ? q.options[i][1] : 0;
  }
  let profile = PROFILES.filter((p) => score >= p.min).pop();
  const notes = [];
  const horizon = Number(answers.horizon);
  if (horizon === 0 && PROFILES.indexOf(profile) > 1) {
    profile = PROFILES[1];
    notes.push('Bei weniger als 3 Jahren Anlagehorizont ist höchstens ein ausgewogenes Profil sinnvoll: Für eine Erholung nach einem Einbruch bleibt zu wenig Zeit.');
  }
  if (Number(answers.reserve) === 0) notes.push('Ohne Notgroschen müsstest du im Notfall vielleicht im Minus verkaufen. Ein Polster auf dem Tagesgeldkonto schützt davor.');
  if (Number(answers.drop) === 0 && PROFILES.indexOf(profile) > 1) notes.push('Du würdest bei −30 % verkaufen. Prüfe, ob dein Profil dazu passt, sonst realisierst du Verluste genau im Tief.');
  return { score, max: MAX_SCORE, profile: { ...profile }, notes };
}

/** Targets that add up to exactly 100 (keeps the user's proportions). */
function normalizeTargets(t = {}) {
  const raw = CLASS_IDS.map((c) => Math.max(0, Number(t[c]) || 0));
  const sum = raw.reduce((a, b) => a + b, 0);
  if (!sum) return { 1: 100, 2: 0, 3: 0, 4: 0, 5: 0 };
  const scaled = raw.map((v) => Math.round((v / sum) * 1000) / 10);
  const diff = Math.round((100 - scaled.reduce((a, b) => a + b, 0)) * 10) / 10;
  scaled[scaled.indexOf(Math.max(...scaled))] = Math.round((scaled[scaled.indexOf(Math.max(...scaled))] + diff) * 10) / 10;
  return Object.fromEntries(CLASS_IDS.map((c, i) => [c, scaled[i]]));
}

/**
 * Current allocation by risk class against the targets.
 * rows: [{key, name, value}], classOf: key -> 1..5
 */
function classAllocation(rows, classOf, targets, tolerance = 5) {
  const total = rows.reduce((a, r) => a + (r.value || 0), 0);
  return CLASS_IDS.map((c) => {
    const positions = rows.filter((r) => classOf(r.key) === c).map((r) => ({ key: r.key, name: r.name, value: r.value, pct: total ? (r.value / total) * 100 : 0 }));
    const value = positions.reduce((a, p) => a + p.value, 0);
    const pct = total ? (value / total) * 100 : 0;
    const target = Number(targets?.[c]) || 0;
    const diff = pct - target;
    return {
      cls: c, name: CLASSES[c].name, value, pct, target, diff,
      status: Math.abs(diff) <= tolerance ? 'ok' : diff > 0 ? 'over' : 'under',
      positions: positions.sort((a, b) => b.value - a.value),
    };
  });
}

/**
 * Distributes a new saving so the allocation moves towards the targets, without selling.
 * Underweight classes are filled first; what is left follows the targets.
 * Within a class the money follows per-position targets if set, otherwise the current mix.
 */
function distribute(amount, rows, classOf, targets, { positionTargets = {}, minOrder = 0 } = {}) {
  const A = Math.max(0, Number(amount) || 0);
  if (!A) return { lines: [], byClass: {}, after: [] };
  const total = rows.reduce((a, r) => a + (r.value || 0), 0);
  const after = total + A;
  const t = normalizeTargets(targets);
  const current = Object.fromEntries(CLASS_IDS.map((c) => [c, rows.filter((r) => classOf(r.key) === c).reduce((a, r) => a + r.value, 0)]));
  const gap = Object.fromEntries(CLASS_IDS.map((c) => [c, Math.max(0, (t[c] / 100) * after - current[c])]));
  const G = CLASS_IDS.reduce((a, c) => a + gap[c], 0);
  const byClass = {};
  for (const c of CLASS_IDS) byClass[c] = G >= A ? (G ? (A * gap[c]) / G : 0) : gap[c] + (A - G) * (t[c] / 100);

  let lines = [];
  for (const c of CLASS_IDS) {
    const amt = byClass[c];
    if (amt < 0.005) continue;
    const members = rows.filter((r) => classOf(r.key) === c);
    if (!members.length) { lines.push({ cls: c, key: null, name: `Neue Position in Klasse ${c} ${CLASSES[c].name}`, amount: amt }); continue; }
    const pt = members.filter((m) => Number(positionTargets[m.key]) > 0);
    let weights;
    if (pt.length) {
      weights = members.map((m) => Math.max(0, ((Number(positionTargets[m.key]) || 0) / 100) * after - m.value));
      if (!weights.some((w) => w > 0)) weights = members.map((m) => Number(positionTargets[m.key]) || 0);
    } else {
      weights = members.map((m) => m.value || 1);
    }
    const W = weights.reduce((a, b) => a + b, 0) || 1;
    members.forEach((m, i) => { if (weights[i] > 0) lines.push({ cls: c, key: m.key, name: m.name, amount: (amt * weights[i]) / W }); });
  }

  // orders below the minimum go to the largest order of the same class (or the largest overall)
  if (minOrder > 0 && lines.length > 1) {
    for (;;) {
      const small = lines.filter((l) => l.amount < minOrder).sort((a, b) => a.amount - b.amount)[0];
      if (!small || lines.length === 1) break;
      const rest = lines.filter((l) => l !== small);
      const target = rest.filter((l) => l.cls === small.cls).sort((a, b) => b.amount - a.amount)[0] || rest.sort((a, b) => b.amount - a.amount)[0];
      target.amount += small.amount;
      lines = rest;
    }
  }

  // whole euros; the rounding remainder goes to the largest line
  lines.forEach((l) => { l.amount = Math.floor(l.amount); });
  const rem = Math.round(A - lines.reduce((a, l) => a + l.amount, 0));
  if (lines.length && rem) lines.sort((a, b) => b.amount - a.amount)[0].amount += rem;
  lines.sort((a, b) => a.cls - b.cls || b.amount - a.amount);

  const byClassOut = Object.fromEntries(CLASS_IDS.map((c) => [c, lines.filter((l) => l.cls === c).reduce((a, l) => a + l.amount, 0)]));
  const afterAlloc = CLASS_IDS.map((c) => ({ cls: c, pct: after ? ((current[c] + byClassOut[c]) / after) * 100 : 0, target: t[c] }));
  return { lines, byClass: byClassOut, after: afterAlloc };
}

/** Buy and sell amounts that would reach the targets exactly (for information; selling costs tax). */
function rebalanceTrades(rows, classOf, targets) {
  const total = rows.reduce((a, r) => a + (r.value || 0), 0);
  const t = normalizeTargets(targets);
  return CLASS_IDS.map((c) => {
    const cur = rows.filter((r) => classOf(r.key) === c).reduce((a, r) => a + r.value, 0);
    return { cls: c, name: CLASSES[c].name, current: cur, target: (t[c] / 100) * total, trade: (t[c] / 100) * total - cur };
  });
}

module.exports = { QUESTIONS, PROFILES, MAX_SCORE, profileFor, normalizeTargets, classAllocation, distribute, rebalanceTrades };
