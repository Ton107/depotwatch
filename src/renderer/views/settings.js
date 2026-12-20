import { h } from '../lib/dom.js';
import { card, attempt, toast, seg } from '../lib/ui.js';

let keyInput = '';
let info = null;

export function render(root, s, ctx) {
  const st = s.settings;
  const save = (patch, msg = 'Gespeichert') => attempt(() => ctx.api.setSettings(patch), msg);
  const check = (label, value, patch, hint) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: value, onchange: (e) => save(patch(e.target.checked)) }), h('span', null, label, hint ? h('span', { class: 'mute small', style: { display: 'block' } }, hint) : null));
  const numberField = (label, value, onSave, attrs = {}) => h('label', { class: 'field' }, label,
    h('input', { type: 'number', value: String(value ?? ''), ...attrs, onchange: (e) => onSave(Number(e.target.value)) }));
  if (!info) ctx.api.appInfo().then((i) => { info = i; ctx.rerender(); }).catch(() => {});

  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Einstellungen')));

  root.append(h('div', { class: 'grid2' },
    card('Menüleiste & Start', null, h('div', { class: 'form' },
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Anzeige oben in der Menüleiste'),
        seg([['both', '% und €'], ['pct', 'Nur %'], ['abs', 'Nur €'], ['icon', 'Nur Symbol'], ['off', 'Aus']], st.tray.mode, (m) => save({ tray: { mode: m } }), 'Anzeige')),
      ctx.api.platform === 'darwin' ? check('Kein Symbol im Dock (nur Menüleiste)', st.tray.hideDock, (v) => ({ tray: { hideDock: v } })) : null,
      check('Beim Anmelden starten', st.openAtLogin, (v) => ({ openAtLogin: v })),
      check('Beim Anmelden im Hintergrund starten', st.startHidden, (v) => ({ startHidden: v }), 'Nur die Menüleiste, ohne Fenster'),
      h('div', { class: 'form-row' }, numberField('Kurse aktualisieren alle … Minuten', st.refreshMinutes, (v) => save({ refreshMinutes: Math.max(1, Math.min(60, v || 2)) }), { min: 1, max: 60 })))),

    card('Depot', null, h('div', { class: 'form' },
      h('div', { class: 'form-row' },
        h('label', { class: 'field' }, 'Basiswährung', h('select', { onchange: (e) => save({ baseCurrency: e.target.value }) }, ['EUR', 'USD', 'CHF', 'GBP'].map((c) => h('option', { selected: st.baseCurrency === c }, c)))),
        s.accounts.length > 1 ? h('label', { class: 'field' }, 'Konto', h('select', { onchange: (e) => save({ account: e.target.value }) }, h('option', { value: '' }, 'Alle Konten'), s.accounts.map((a) => h('option', { selected: st.account === a }, a)))) : null),
      check('Kaufgebühren in den Einstand einrechnen', st.includeFees, (v) => ({ includeFees: v }), 'Wie bei den meisten Brokern. Aus = reiner Kaufkurs.'),
      h('div', { class: 'form-row' },
        h('label', { class: 'field' }, 'Vergleichsindex (Yahoo-Symbol)', h('input', { type: 'text', value: st.benchmark.symbol, onchange: (e) => save({ benchmark: { symbol: e.target.value.trim().toUpperCase() } }) })),
        h('label', { class: 'field' }, 'Name des Index', h('input', { type: 'text', value: st.benchmark.name, onchange: (e) => save({ benchmark: { name: e.target.value.trim() } }) }))),
      h('div', { class: 'form-row' }, numberField('Warnung ab Positionsgewicht (%)', st.concentrationLimit, (v) => save({ concentrationLimit: Math.max(0, Math.min(100, v || 0)) }), { min: 0, max: 100 }))))));

  root.append(h('div', { class: 'grid2' },
    card('Mitteilungen', null, h('div', { class: 'form' },
      check('Kursalarme', st.notifications.alerts, (v) => ({ notifications: { alerts: v } })),
      check('Radar meldet „Neu bewerten“', st.notifications.radar, (v) => ({ notifications: { radar: v } })),
      check('Morgens wichtige Termine des Tages', st.notifications.calendarDay, (v) => ({ notifications: { calendarDay: v } })),
      h('div', { class: 'form-row' }, numberField('Melden, wenn sich eine Position an einem Tag um mindestens … % bewegt (0 = aus)', st.notifications.dayMovePct, (v) => save({ notifications: { dayMovePct: Math.max(0, v || 0) } }), { min: 0, step: 0.5 })))),
    card('Radar & Kalender', null, h('div', { class: 'form' },
      check('Radar einmal täglich automatisch', st.radar.auto, (v) => ({ radar: { auto: v } })),
      h('div', { class: 'form-row' }, h('label', { class: 'field' }, 'Sprache der Nachrichten', h('select', { onchange: (e) => save({ radar: { newsLang: e.target.value } }) }, [['de', 'Deutsch'], ['en', 'Englisch']].map(([v, l]) => h('option', { value: v, selected: st.radar.newsLang === v }, l))))),
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Länder im Makro-Kalender'), h('div', { class: 'chips' },
        [['US', 'USA'], ['EU', 'Eurozone'], ['DE', 'Deutschland'], ['JP', 'Japan'], ['GB', 'Großbritannien'], ['CN', 'China'], ['CH', 'Schweiz'], ['CA', 'Kanada']].map(([c, l]) => {
          const on = st.calendar.countries.includes(c);
          return h('button', { class: 'chip', type: 'button', 'aria-pressed': String(on), onclick: () => save({ calendar: { countries: on ? st.calendar.countries.filter((x) => x !== c) : [...st.calendar.countries, c] } }) }, l);
        }))),
      h('label', { class: 'field' }, 'Dein Fokus für die Einordnung der Termine (nur mit Claude)',
        h('textarea', { value: st.calendar.focus, onchange: (e) => save({ calendar: { focus: e.target.value.slice(0, 600) } }) }))))));

  // Claude
  root.append(card('Claude (optional)', s.hasApiKey ? h('span', { class: 'tag good' }, 'API-Key hinterlegt') : h('span', { class: 'tag' }, 'nicht eingerichtet'),
    h('div', { class: 'form' },
      h('p', { class: 'small' }, 'Mit deinem eigenen Anthropic-API-Key ordnet Claude die Schlagzeilen im Radar genauer ein und schreibt Notizen zu Kalenderterminen. Gesendet werden nur Schlagzeilen, Namen der Wertpapiere und Termine, keine Stückzahlen oder Beträge. Der Key wird verschlüsselt im Schlüsselbund deines Systems gespeichert. Die Nutzung kostet je nach Modell ein paar Cent pro Tag.'),
      s.hasApiKey
        ? h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', onclick: async () => { const ok = await attempt(() => ctx.api.testApiKey()); if (ok) toast('Der Key funktioniert.'); } }, 'Verbindung testen'),
          h('button', { class: 'btn danger', type: 'button', onclick: () => attempt(() => ctx.api.clearApiKey(), 'API-Key entfernt') }, 'Key entfernen'))
        : h('div', { class: 'actions' },
          h('input', { type: 'password', placeholder: 'sk-ant-…', value: keyInput, autocomplete: 'off', 'aria-label': 'API-Key', oninput: (e) => { keyInput = e.target.value; }, style: { maxWidth: '380px' } }),
          h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            const r = await attempt(() => ctx.api.setApiKey(keyInput));
            if (r) { keyInput = ''; toast(r.persisted ? 'API-Key sicher gespeichert' : 'Kein Schlüsselbund verfügbar: Der Key gilt nur bis zum Beenden.'); }
          } }, 'Speichern')),
      h('div', { class: 'form-row' },
        h('label', { class: 'field' }, 'Modell', h('select', { onchange: (e) => save({ claude: { model: e.target.value } }) },
          [['claude-haiku-5-5', 'Claude Haiku 5.5 (schnell, günstig)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (genauer)']].map(([v, l]) => h('option', { value: v, selected: st.claude.model === v }, l)))),
        h('div', { style: { display: 'grid', gap: '6px' } },
          check('Für das Radar nutzen', st.radar.useClaude !== false, (v) => ({ radar: { useClaude: v } })),
          check('Für Kalender-Notizen nutzen', st.calendar.useClaude !== false, (v) => ({ calendar: { useClaude: v } })))),
      h('p', { class: 'mute small' }, 'Einen Key bekommst du in der Anthropic Console unter console.anthropic.com.'))));

  root.append(h('div', { class: 'grid2' },
    card('Steuern (Schätzung)', null, h('div', { class: 'form' },
      h('div', { class: 'form-row' },
        numberField('Sparerpauschbetrag (€)', st.tax.allowance, (v) => save({ tax: { allowance: Math.max(0, v || 0) } }), { min: 0, step: 1 }),
        h('label', { class: 'field' }, 'Kirchensteuer', h('select', { onchange: (e) => save({ tax: { churchRate: Number(e.target.value) } }) },
          [[0, 'keine'], [0.08, '8 % (Bayern, Baden-Württemberg)'], [0.09, '9 %']].map(([v, l]) => h('option', { value: v, selected: st.tax.churchRate === v }, l))))),
      check('ETFs als Aktienfonds behandeln (30 % Teilfreistellung)', st.tax.equityFundExemption > 0, (v) => ({ tax: { equityFundExemption: v ? 0.3 : 0 } })))),
    card('Über Depotwatch', null,
      h('p', { class: 'small' }, `Version ${info?.version || s.version}${info ? ` · Electron ${info.electron}` : ''}`),
      h('p', { class: 'small' }, 'Open Source unter der MIT-Lizenz. Kurse, Nachrichten und Termine stammen aus öffentlich zugänglichen Quellen (Yahoo Finance, Google News, TradingView) ohne Gewähr. Depotwatch ist keine Anlage- oder Steuerberatung.'),
      info ? h('p', { class: 'small mute' }, `Daten: ${info.dataDir}${info.keychain === false ? ' · Kein Schlüsselbund verfügbar' : ''}`) : null)));
}
