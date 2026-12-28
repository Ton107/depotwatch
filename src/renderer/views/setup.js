import { h, fill, add } from '../lib/dom.js';
import { pct } from '../lib/format.js';
import { attempt, seg, riskBadge, RISK_NAMES, toast, logo, spinner } from '../lib/ui.js';
import { importBox, restoreLink } from './data.js';
import { CLAUDE_KEY_HINT } from './settings.js';
import { resetCompanies } from '../lib/company/view.js';
import { resetDepth } from '../lib/company/claude.js';
import { resetTable } from './companies.js';

const STEPS = ['Willkommen', 'Anlageprofil', 'Zielaufteilung', 'Regeln', 'Depot', 'Risikoklassen', 'Menüleiste', 'Deine Keys', 'Fertig'];
const BENCHMARKS = [
  ['EUNL.DE', 'iShares Core MSCI World'],
  ['VWCE.DE', 'Vanguard FTSE All-World'],
  ['SXR8.DE', 'iShares Core S&P 500'],
  ['EXS1.DE', 'iShares Core DAX'],
];

let W = null; // wizard state, kept while the assistant is open

function init(s, ctx) {
  const st = s.settings;
  const known = (ctx.meta?.profiles || []).find((p) => p.id === st.profile?.id);
  return {
    step: 0,
    answers: { ...(st.profile?.answers || {}) },
    profile: st.profile?.id ? { profile: { ...(known || {}), id: st.profile.id, name: st.profile.name }, score: st.profile.score, notes: [] } : null,
    targets: { ...(st.targets?.byClass || {}) },
    targetsTouched: Boolean(st.setupDone),
    tolerance: st.targets?.tolerance || 5,
    savingsRate: st.targets?.savingsRate || 0,
    rules: { maxPositionPct: st.concentrationLimit ?? 20, ...st.rules },
    key: '',
  };
}

export function render(root, s, ctx) {
  if (!W) W = init(s, ctx);
  const go = (n) => { W.step = Math.max(0, Math.min(STEPS.length - 1, n)); ctx.rerender(); document.getElementById('main').scrollTop = 0; };
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Einrichtung'), h('div', { class: 'grow' }),
    W.step < STEPS.length - 1 ? h('button', { class: 'link small', type: 'button', onclick: async () => { await attempt(() => ctx.api.setSettings({ setupDone: true })); W = null; ctx.go('overview'); } }, 'Überspringen') : null));
  root.append(h('ol', { class: 'steps' }, STEPS.map((name, i) => h('li', { class: i === W.step ? 'on' : i < W.step ? 'done' : '' },
    h('button', { type: 'button', onclick: () => go(i), disabled: i > W.step + 1 }, h('span', { class: 'n' }, i < W.step ? '✓' : String(i + 1)), h('span', null, name))))));
  const body = h('section', { class: 'card wizard' });
  root.append(body);
  const nav = (next, { label = 'Weiter', before } = {}) => h('div', { class: 'actions wizard-nav' },
    W.step > 0 ? h('button', { class: 'btn', type: 'button', onclick: () => go(W.step - 1) }, 'Zurück') : null,
    h('div', { style: { flex: 1 } }),
    h('button', { class: 'btn primary', type: 'button', onclick: async () => { if (before && (await before()) === false) return; go(next); } }, label));
  const STEP = [welcome, profile, targets, rules, depot, classes, menubar, keys, done][W.step];
  STEP(body, s, ctx, nav);
}

function welcome(el, s, ctx, nav) {
  add(el, 
    h('h2', null, 'Willkommen bei Depotwatch'),
    h('p', null, 'In wenigen Schritten richtest du Depotwatch so ein, dass es zu dir passt: Anlageprofil, Zielaufteilung nach Risikoklassen, deine Regeln für Käufe und Verkäufe, Import und Menüleiste. Alles lässt sich später in den Einstellungen ändern.'),
    h('ul', { class: 'bullets' },
      h('li', null, h('b', null, 'Deine Daten bleiben auf diesem Computer. '), 'Es gibt kein Konto und keinen Server. Abgefragt werden nur Kurse, Termine und Schlagzeilen, ohne Stückzahlen oder Beträge.'),
      h('li', null, h('b', null, 'Keine Anlageberatung. '), 'Depotwatch rechnet nach und erinnert dich an deine eigenen Regeln. Die Entscheidungen triffst du.'),
      h('li', null, h('b', null, 'Etwa 3 Minuten. '), 'Du kannst jeden Schritt überspringen.')),
    s.empty ? h('p', { class: 'small mute' }, 'Neuer Computer? ', restoreLink(ctx, { label: 'Sicherung laden …', after: () => { W = null; ctx.go('overview'); } })) : null,
    nav(1, { label: 'Los geht’s' }));
}

function profile(el, s, ctx, nav) {
  const qs = ctx.meta?.questions || [];
  const box = h('div', { class: 'profile-result' });
  const update = async () => {
    W.profile = await ctx.api.profileFor(W.answers).catch(() => null);
    if (W.profile && !W.targetsTouched) W.targets = { ...W.profile.profile.targets };
    drawResult();
  };
  const drawResult = () => {
    const r = W.profile;
    const answered = qs.filter((q) => W.answers[q.id] !== undefined).length;
    fill(box, r && answered ? [
      h('div', { class: 'split' }, h('h3', null, r.profile.name), h('span', { class: 'mute small' }, `${r.score} von ${r.max} Punkten${answered < qs.length ? ` · ${qs.length - answered} Fragen offen` : ''}`)),
      h('p', { class: 'small' }, r.profile.text),
      r.profile.targets ? h('div', { class: 'mini-alloc' }, [1, 2, 3, 4, 5].map((c) => h('div', { class: `seg-c c${c}`, style: { flex: String(r.profile.targets[c] || 0.0001) }, title: `${c} ${RISK_NAMES[c]}: ${r.profile.targets[c]} %` }, r.profile.targets[c] >= 8 ? `${r.profile.targets[c]} %` : ''))) : null,
      r.notes?.length ? h('ul', { class: 'small', style: { margin: '8px 0 0', paddingLeft: '18px' } }, r.notes.map((n) => h('li', null, n))) : null,
    ] : h('p', { class: 'mute small' }, 'Beantworte die Fragen, dann schlägt Depotwatch eine passende Aufteilung vor.'));
  };
  add(el, h('h2', null, 'Dein Anlageprofil'), h('p', { class: 'mute small' }, 'Sechs kurze Fragen. Daraus ergibt sich ein Vorschlag, wie viel in welche Risikoklasse gehen soll.'),
    h('div', { class: 'questions' }, qs.map((q) => h('fieldset', { class: 'q' }, h('legend', null, q.text),
      q.options.map(([label], i) => h('label', { class: 'opt' + (Number(W.answers[q.id]) === i ? ' on' : '') },
        h('input', { type: 'radio', name: 'q-' + q.id, checked: Number(W.answers[q.id]) === i, onchange: () => { W.answers[q.id] = i; for (const o of el.querySelectorAll(`input[name="q-${q.id}"]`)) o.closest('label').classList.toggle('on', o.checked); update(); } }), label))))),
    box,
    nav(2, { before: async () => {
      if (W.profile) await attempt(() => ctx.api.setSettings({ profile: { answers: W.answers, id: W.profile.profile.id, name: W.profile.profile.name, score: W.profile.score } }));
    } }));
  if (Object.keys(W.answers).length && !W.profile?.max) update(); else drawResult();
}

function targets(el, s, ctx, nav) {
  const classes = ctx.meta?.classes || {};
  const sumEl = h('span', { class: 'small' });
  const drawSum = () => {
    const sum = Object.values(W.targets).reduce((a, v) => a + (Number(v) || 0), 0);
    sumEl.textContent = `Summe: ${Math.round(sum)} %${Math.round(sum) === 100 ? '' : ' (wird auf 100 % umgerechnet)'}`;
    sumEl.className = 'small ' + (Math.round(sum) === 100 ? 'mute' : 'down');
  };
  const cur = Object.fromEntries((s.allocation?.byRisk || []).map((r) => [r.cls, r.pct]));
  const name = W.profile?.profile?.name;
  const sug = W.profile?.profile?.targets;
  const same = sug && [1, 2, 3, 4, 5].every((c) => Math.round(Number(W.targets[c]) || 0) === Math.round(Number(sug[c]) || 0));
  add(el, h('h2', null, 'Zielaufteilung nach Risikoklassen'),
    sug && !same
      ? h('div', { class: 'notice info split' },
        h('span', { class: 'small' }, `Das ist deine bisherige Aufteilung. Für das Profil „${name}“ schlägt Depotwatch ${[1, 2, 3, 4, 5].map((c) => sug[c]).join(' / ')} % vor.`),
        h('button', { class: 'btn small', type: 'button', onclick: () => { W.targets = { ...sug }; W.targetsTouched = true; ctx.rerender(); } }, 'Vorschlag übernehmen'))
      : h('p', { class: 'mute small' }, name ? `Vorschlag für dein Profil „${name}“. Passe die Werte an, wie du möchtest.` : 'Lege fest, welcher Anteil deines Depots in welcher Risikoklasse liegen soll.'),
    h('div', { class: 'sliders' }, [1, 2, 3, 4, 5].map((c) => {
      const val = h('span', { class: 'num' }, `${Math.round(Number(W.targets[c]) || 0)} %`);
      return h('div', { class: 'slider-row' },
        h('div', null, riskBadge(c), h('div', { class: 'small mute' }, classes[c]?.text || '')),
        h('input', { type: 'range', min: 0, max: 100, step: 5, value: Number(W.targets[c]) || 0, 'aria-label': `Klasse ${c}`, oninput: (e) => { W.targets[c] = Number(e.target.value); W.targetsTouched = true; val.textContent = `${W.targets[c]} %`; drawSum(); } }),
        val,
        s.positions.length ? h('span', { class: 'small mute' }, `jetzt ${pct(cur[c] || 0, { sign: false, decimals: 0 })}`) : h('span'));
    })),
    h('div', { class: 'actions' }, sumEl),
    h('div', { class: 'form-row', style: { marginTop: '12px' } },
      h('label', { class: 'field' }, 'Toleranz, ab der Depotwatch hinweist', h('select', { onchange: (e) => { W.tolerance = Number(e.target.value); } }, [3, 5, 10].map((v) => h('option', { value: v, selected: W.tolerance === v }, `±${v} Prozentpunkte`)))),
      h('label', { class: 'field' }, `Monatliche Sparrate (${s.base}, optional)`, h('input', { type: 'number', min: 0, step: 25, value: W.savingsRate || '', placeholder: 'z. B. 300', oninput: (e) => { W.savingsRate = Number(e.target.value) || 0; } }))),
    nav(3, { before: async () => {
      const total = Object.values(W.targets).reduce((a, v) => a + (Number(v) || 0), 0) || 1;
      const byClass = Object.fromEntries([1, 2, 3, 4, 5].map((c) => [c, Math.round(((Number(W.targets[c]) || 0) / total) * 1000) / 10]));
      await attempt(() => ctx.api.setSettings({ targets: { byClass, tolerance: W.tolerance, savingsRate: W.savingsRate } }));
    } }));
  drawSum();
}

function rules(el, s, ctx, nav) {
  const r = W.rules;
  const field = (label, k, hint, attrs = {}) => h('label', { class: 'field' }, label,
    h('input', { type: 'number', step: 'any', value: r[k] ?? '', ...attrs, oninput: (e) => { r[k] = e.target.value === '' ? '' : Number(e.target.value); } }),
    hint ? h('span', { class: 'small mute' }, hint) : null);
  add(el, h('h2', null, 'Deine Regeln'),
    h('p', { class: 'mute small' }, 'Der Entscheidungs-Check prüft jeden geplanten Kauf und Verkauf gegen diese Regeln. 0 schaltet eine Regel ab.'),
    h('div', { class: 'rules' },
      field('Höchstes Gewicht eines Einzelwerts (%)', 'maxPositionPct', 'Schützt vor Klumpenrisiko. Gilt für Aktien und Krypto, nicht für breite ETFs.', { min: 0, max: 100 }),
      h('div', { class: 'form-row' },
        field('Fallendes Messer: Rückgang ab (%)', 'knifeDropPct', 'Fällt ein Kurs so stark, erst Stabilisierung abwarten.', { min: 0, max: 80 }),
        field('… innerhalb von (Handelstagen)', 'knifeDays', '', { min: 1, max: 60 })),
      field('Rally-Bremse: Anstieg ab (%)', 'momentumPct', 'Warnt, wenn du einem starken Anstieg hinterherkaufst.', { min: 0, max: 200 }),
      field('Abstand zu Quartalszahlen (Tage)', 'earningsBlackoutDays', 'Warnt vor Käufen kurz vor den Zahlen.', { min: 0, max: 30 }),
      h('div', { class: 'form-row' },
        field('Swing-Trades: Chance zu Risiko mindestens', 'minCrv', '2 heißt: Das Ziel ist doppelt so weit weg wie der Stop.', { min: 0, max: 20 }),
        field('Swing-Trades: Risiko pro Trade (% des Depots)', 'tradeRiskPct', 'So viel verlierst du höchstens, wenn der Stop greift.', { min: 0, max: 100 })),
      h('div', { class: 'form-row' },
        field(`Kleinste sinnvolle Order (${s.base})`, 'minOrder', 'Darunter frisst die Gebühr zu viel.', { min: 0 }),
        field(`Gebühr pro Order (${s.base})`, 'fee', 'Bei Trade Republic 1 €.', { min: 0 }))),
    nav(4, { before: async () => {
      const { maxPositionPct, ...rest } = r;
      const clean = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, Number(v) || 0]));
      await attempt(() => ctx.api.setSettings({ concentrationLimit: Number(maxPositionPct) || 0, rules: clean }));
    } }));
}

function depot(el, s, ctx, nav) {
  const bm = s.settings.benchmark || {};
  add(el, h('h2', null, 'Depot importieren'),
    s.empty ? h('div', null, h('p', { class: 'small' }, 'Trade Republic: In der App oder im Web-Banking den Transaktionsexport als CSV herunterladen und hier hineinziehen. Andere Broker: eine CSV-Datei mit Buchungen oder eine Bestandsliste.'), importBox(ctx))
      : h('div', { class: 'notice info' }, h('div', null, h('b', null, `✓ ${s.positions.length} Positionen aus ${s.transactionsCount} Buchungen. `), 'Weitere Exporte kannst du jederzeit unter „Daten & Import“ hinzufügen; doppelte Buchungen werden übersprungen.')),
    h('div', { class: 'form-row', style: { marginTop: '16px' } },
      h('label', { class: 'field' }, 'Vergleichsindex',
        h('select', { onchange: (e) => { const b = BENCHMARKS.find((x) => x[0] === e.target.value); if (b) attempt(() => ctx.api.setSettings({ benchmark: { symbol: b[0], name: b[1] } }), 'Vergleichsindex gespeichert'); } },
          BENCHMARKS.map(([sym, name]) => h('option', { value: sym, selected: bm.symbol === sym }, name)),
          BENCHMARKS.some((b) => b[0] === bm.symbol) ? null : h('option', { value: bm.symbol, selected: true }, bm.name || bm.symbol)),
        h('span', { class: 'small mute' }, 'Jede Position wird mit „dasselbe Geld im Index“ verglichen.')),
      h('label', { class: 'field' }, 'Basiswährung', h('select', { onchange: (e) => attempt(() => ctx.api.setSettings({ baseCurrency: e.target.value })) }, ['EUR', 'USD', 'CHF', 'GBP'].map((c) => h('option', { selected: s.base === c }, c))))),
    nav(5, { label: s.empty ? 'Später importieren' : 'Weiter' }));
}

function classes(el, s, ctx, nav) {
  const list = s.positions;
  add(el, h('h2', null, 'Risikoklassen prüfen'),
    h('p', { class: 'mute small' }, 'Depotwatch hat jede Position eingestuft: nach der Schwankung und dem größten Rückgang im letzten Jahr und nach der Art des Wertpapiers. Passt eine Einstufung nicht, ändere sie hier.'),
    list.length ? h('div', { class: 'tablewrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Position'), h('th', null, 'Klasse'), h('th', null, 'Begründung'))),
      h('tbody', null, list.map((p) => h('tr', null,
        h('td', null, h('div', { class: 'namecell' }, logo(p), h('b', null, p.name))),
        h('td', null, h('select', { 'aria-label': `Risikoklasse ${p.name}`, style: { width: 'auto' }, onchange: (e) => attempt(() => ctx.api.setRiskClass(p.key, e.target.value === 'auto' ? null : Number(e.target.value))) },
          h('option', { value: 'auto', selected: !p.risk?.manual }, `Automatisch (${p.risk?.auto} ${RISK_NAMES[p.risk?.auto] || ''})`),
          [1, 2, 3, 4, 5].map((c) => h('option', { value: c, selected: p.risk?.manual && p.risk.cls === c }, `${c} ${RISK_NAMES[c]}`)))),
        h('td', null, h('span', { class: 'small mute' }, p.risk?.reason || ''))))))) : h('p', { class: 'mute' }, 'Noch keine Positionen. Nach dem Import findest du die Einstufung unter „Zielaufteilung“.'),
    list.length && list.some((p) => p.risk?.basis === 'type') ? h('div', { class: 'actions', style: { marginTop: '10px' } }, h('span', { class: 'small mute' }, 'Einige Werte sind nur vorläufig eingestuft, weil die Kursdaten noch laden.'), h('button', { class: 'btn small', type: 'button', onclick: () => attempt(() => ctx.api.computeRisk(), 'Neu berechnet') }, 'Neu berechnen')) : null,
    nav(6));
}

function menubar(el, s, ctx, nav) {
  const st = s.settings;
  const save = (patch) => attempt(() => ctx.api.setSettings(patch));
  const check = (label, value, patch, hint) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: value, onchange: (e) => save(patch(e.target.checked)) }), h('span', null, label, hint ? h('span', { class: 'mute small', style: { display: 'block' } }, hint) : null));
  add(el, h('h2', null, 'Menüleiste und Mitteilungen'),
    h('div', { class: 'form' },
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Anzeige oben in der Menüleiste'),
        seg([['both', '% und €'], ['pct', 'Nur %'], ['abs', 'Nur €'], ['icon', 'Nur Symbol'], ['off', 'Aus']], st.tray.mode, (m) => save({ tray: { mode: m } }), 'Anzeige')),
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Zeitraum in der Leiste (Ruhemodus)'),
        seg([['day', 'Heute'], ['week', '7 Tage'], ['month', '30 Tage'], ['since', 'Seit Kauf']], st.tray.period || 'day', (m) => save({ tray: { period: m } }), 'Zeitraum'),
        h('span', { class: 'small mute' }, 'Wer täglich auf Kurse schaut, empfindet Verluste stärker. Längere Zeiträume schwanken weniger.')),
      check('Beim Anmelden starten', st.openAtLogin, (v) => ({ openAtLogin: v })),
      h('h3', null, 'Mitteilungen'),
      check('Kursalarme und Kaufmarken', st.notifications.alerts, (v) => ({ notifications: { alerts: v } })),
      check('Tranchen erreicht', st.notifications.plans !== false, (v) => ({ notifications: { plans: v } })),
      check('Radar meldet „Neu bewerten“', st.notifications.radar, (v) => ({ notifications: { radar: v } })),
      check('Wichtige Termine am Morgen', st.notifications.calendarDay, (v) => ({ notifications: { calendarDay: v } })),
      check('Review nach Quartalszahlen', st.notifications.earningsReview !== false, (v) => ({ notifications: { earningsReview: v } })),
      check('Wochenrückblick am Sonntagabend', st.notifications.weekly !== false, (v) => ({ notifications: { weekly: v } })),
      h('h3', null, 'Import'),
      check('Neue Trade-Republic-Exporte aus dem Downloads-Ordner automatisch importieren', st.autoImport?.downloads, (v) => ({ autoImport: { downloads: v } }), 'Depotwatch liest dort nur CSV-Dateien im Format des Trade-Republic-Exports. Doppelte Buchungen werden übersprungen.')),
    nav(7));
}

/** The two services with an own key; both can wait. */
function keys(el, s, ctx, nav) {
  const hasEod = s.dataSources?.providers.some((p) => p.id === 'eodhd' && p.hasKey);
  /** One key: stored, then tried out right away, so a typing mistake does not show up days later. */
  const field = (has, id, placeholder, label, { store, test, clear }) => {
    const t = (W.tests ||= {})[id];
    if (has) {
      return h('div', { class: 'notice ' + (t && !t.ok && !t.busy ? 'bad' : 'info') }, !t ? '✓ Ein Key ist hinterlegt.' : t.busy ? [spinner(), ' prüft den Key …'] : t.ok ? '✓ Der Key funktioniert.' : [t.text, ' ',
        h('button', { class: 'link', type: 'button', onclick: async () => { delete W.tests[id]; await attempt(clear); ctx.rerender(); } }, 'Anderen Key eintragen')]);
    }
    const save = async () => {
      const r = await attempt(() => store(W[id]));
      if (!r) return;
      const mine = W;
      mine[id] = ''; mine.tests[id] = { busy: true };
      resetCompanies(); resetTable(); resetDepth();
      toast(r.persisted ? 'Key sicher gespeichert' : 'Kein Schlüsselbund: Der Key gilt bis zum Beenden.');
      ctx.rerender();
      try { await test(); mine.tests[id] = { ok: true }; } catch (e) { mine.tests[id] = { ok: false, text: String(e.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, '') }; }
      ctx.rerender();
    };
    return h('div', { class: 'actions' },
      h('input', { type: 'password', placeholder, value: W[id] || '', autocomplete: 'off', 'aria-label': label, style: { maxWidth: '360px' }, oninput: (e) => { W[id] = e.target.value; } }),
      h('button', { class: 'btn', type: 'button', onclick: save }, 'Speichern'));
  };
  add(el, h('h2', null, 'Zahlen und Analysen'),
    h('p', { class: 'small' }, 'Zwei Dienste machen Depotwatch gründlich. Du brauchst dafür je einen eigenen Key, den du auch später in den Einstellungen eintragen kannst.'),
    h('h3', null, 'EODHD'),
    h('p', { class: 'small' }, 'Geschäftszahlen über viele Jahre, Livekurse, Kerzen im Minutentakt, Nachrichten, Insider-Geschäfte, Aktiensuche und Zinsdaten. Ohne Key nimmt Depotwatch Yahoo, TradingView und die US-Börsenaufsicht.'),
    field(hasEod, 'eod', 'Dein API-Key von EODHD', 'API-Key EODHD', { store: (k) => ctx.api.setProviderKey('eodhd', k), test: async () => { const r = await ctx.api.testProvider('eodhd'); if (r && !r.ok) throw new Error(r.text); }, clear: () => ctx.api.clearProviderKey('eodhd') }),
    h('h3', null, 'Claude'),
    h('p', { class: 'small' }, 'Claude analysiert Aktien und dein Depot, hilft beim Journal, schreibt Macro Briefings und ordnet Schlagzeilen ein. An Claude gehen Kennzahlen, Schlagzeilen, deine Thesen und Gewichte in Prozent, nie Stückzahlen oder Beträge.'),
    field(s.hasApiKey, 'key', 'sk-ant-…', 'API-Key Claude', { store: (k) => ctx.api.setApiKey(k), test: () => ctx.api.testApiKey(), clear: () => ctx.api.clearApiKey() }),
    s.hasApiKey ? null : h('p', { class: 'mute small' }, CLAUDE_KEY_HINT),
    nav(8, { label: hasEod || s.hasApiKey ? 'Weiter' : 'Ohne Keys weiter' }));
}

function done(el, s, ctx) {
  const st = s.settings;
  add(el, h('h2', null, 'Fertig'),
    h('ul', { class: 'bullets' },
      h('li', null, h('b', null, 'Profil: '), st.profile?.name || 'nicht festgelegt'),
      h('li', null, h('b', null, 'Zielaufteilung: '), [1, 2, 3, 4, 5].map((c) => `${c} ${RISK_NAMES[c]} ${st.targets?.byClass?.[c] ?? 0} %`).join(' · ')),
      h('li', null, h('b', null, 'Regeln: '), `max. ${st.concentrationLimit} % pro Einzelwert, fallendes Messer ab −${st.rules?.knifeDropPct} % in ${st.rules?.knifeDays} Tagen, ${st.rules?.earningsBlackoutDays} Tage Abstand zu Zahlen`),
      h('li', null, h('b', null, 'Depot: '), s.empty ? 'noch nicht importiert' : `${s.positions.length} Positionen`)),
    h('p', { class: 'small mute' }, 'Tipp: Mit ⌘K (Windows: Strg K) findest du jede Seite, Position und Aktion. Die Einrichtung kannst du in den Einstellungen erneut starten.'),
    h('div', { class: 'actions wizard-nav' },
      h('button', { class: 'btn', type: 'button', onclick: async () => { await attempt(() => ctx.api.setSettings({ setupDone: true })); W = null; ctx.go('allocation'); } }, 'Zielaufteilung ansehen'),
      h('div', { style: { flex: 1 } }),
      h('button', { class: 'btn primary', type: 'button', onclick: async () => { await attempt(() => ctx.api.setSettings({ setupDone: true }), 'Einrichtung abgeschlossen'); W = null; ctx.go('overview'); } }, 'Zur Übersicht')));
}

