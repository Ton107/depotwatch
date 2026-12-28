import { h } from '../lib/dom.js';
import { card, attempt, toast, seg, copyText, spinner, progress } from '../lib/ui.js';
import { ago } from '../lib/format.js';
import { updateDialog } from '../lib/update.js';
import { resetDepth } from '../lib/company/claude.js';
import { resetCompanies } from '../lib/company/view.js';
import { resetTable } from './companies.js';

let keyInput = '';
const claudeTest = { busy: false, result: null }; // last test of the Claude key
const provKeys = {};      // typed provider keys, survive re-renders
const provTest = {};      // last test result per provider
let usageAsked = false;
let info = null;
const diag = { busy: false, results: null };
const eod = { busy: false, result: null, error: '' };
const HEALTH = { quotes: 'Kurse', live: 'Livekurse', company: 'Geschäftszahlen', search: 'Symbolsuche', macro: 'Makro-Kalender', earningsTv: 'Quartalszahlen (TradingView)', earningsYahoo: 'Quartalszahlen (Yahoo)', news: 'Schlagzeilen', claude: 'Claude', autoImport: 'Auto-Import', backup: 'Sicherung' };

export function render(root, s, ctx) {
  const st = s.settings;
  const save = (patch, msg = 'Gespeichert') => attempt(() => ctx.api.setSettings(patch), msg);
  const check = (label, value, patch, hint) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: value, onchange: (e) => save(patch(e.target.checked)) }), h('span', null, label, hint ? h('span', { class: 'mute small', style: { display: 'block' } }, hint) : null));
  const numberField = (label, value, onSave, attrs = {}) => h('label', { class: 'field' }, label,
    h('input', { type: 'number', value: String(value ?? ''), ...attrs, onchange: (e) => onSave(Number(e.target.value)) }));
  if (!info) ctx.api.appInfo().then((i) => { info = i; ctx.rerender(); }).catch(() => {});

  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Einstellungen')));

  root.append(h('div', { class: 'grid2' }, eodhdCard(s, ctx, check), claudeCard(s, ctx, save, check)));

  root.append(h('div', { class: 'grid2' },
    card('Menüleiste & Start', null, h('div', { class: 'form' },
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Anzeige oben in der Menüleiste'),
        seg([['both', '% und €'], ['pct', 'Nur %'], ['abs', 'Nur €'], ['icon', 'Nur Symbol'], ['off', 'Aus']], st.tray.mode, (m) => save({ tray: { mode: m } }), 'Anzeige')),
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Zeitraum in der Leiste (Ruhemodus)'),
        seg([['day', 'Heute'], ['week', '7 Tage'], ['month', '30 Tage'], ['ytd', 'Seit 1.1.'], ['since', 'Seit Kauf']], st.tray.period || 'day', (m) => save({ tray: { period: m } }), 'Zeitraum'),
        h('span', { class: 'small mute' }, 'Längere Zeiträume schwanken weniger und lenken weniger ab.')),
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
      h('div', { class: 'form-row' }, numberField('Grenze pro Einzelwert (%, nicht für ETFs)', st.concentrationLimit, (v) => save({ concentrationLimit: Math.max(0, Math.min(100, v || 0)) }), { min: 0, max: 100 }))))));

  root.append(h('div', { class: 'grid2' },
    card('Mitteilungen', null, h('div', { class: 'form' },
      check('Kursalarme', st.notifications.alerts, (v) => ({ notifications: { alerts: v } })),
      check('Radar meldet „Neu bewerten“', st.notifications.radar, (v) => ({ notifications: { radar: v } })),
      check('Morgens wichtige Termine des Tages', st.notifications.calendarDay, (v) => ({ notifications: { calendarDay: v } })),
      check('Tranche eines Tranchenplans erreicht', st.notifications.plans !== false, (v) => ({ notifications: { plans: v } })),
      check('Swing-Trade: Einstieg, Stop oder Ziel erreicht', st.notifications.trades !== false, (v) => ({ notifications: { trades: v } })),
      check('Review nach Quartalszahlen', st.notifications.earningsReview !== false, (v) => ({ notifications: { earningsReview: v } })),
      check('Kill-Kriterium wackelt oder ist eingetreten', st.notifications.killCheck !== false, (v) => ({ notifications: { killCheck: v } }), 'Messbare Kriterien wie „Bruttomarge fällt unter 60 %“ prüft Depotwatch nach jeden Quartalszahlen selbst.'),
      check('Wochenrückblick am Sonntagabend', st.notifications.weekly !== false, (v) => ({ notifications: { weekly: v } })),
      h('div', { class: 'form-row' }, numberField('Melden, wenn sich eine Position an einem Tag um mindestens … % bewegt (0 = aus)', st.notifications.dayMovePct, (v) => save({ notifications: { dayMovePct: Math.max(0, v || 0) } }), { min: 0, step: 0.5 })))),
    card('Radar & Kalender', null, h('div', { class: 'form' },
      check('Radar einmal täglich automatisch', st.radar.auto, (v) => ({ radar: { auto: v } })),
      h('div', { class: 'form-row' }, h('label', { class: 'field' }, 'Sprache der Nachrichten', h('select', { onchange: (e) => save({ radar: { newsLang: e.target.value } }) }, [['de', 'Deutsch'], ['en', 'Englisch']].map(([v, l]) => h('option', { value: v, selected: st.radar.newsLang === v }, l))))),
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Länder im Makro-Kalender'), h('div', { class: 'chips' },
        [['US', 'USA'], ['EU', 'Eurozone'], ['DE', 'Deutschland'], ['JP', 'Japan'], ['GB', 'Großbritannien'], ['CN', 'China'], ['CH', 'Schweiz'], ['CA', 'Kanada']].map(([c, l]) => {
          const on = st.calendar.countries.includes(c);
          return h('button', { class: 'chip', type: 'button', 'aria-pressed': String(on), onclick: () => save({ calendar: { countries: on ? st.calendar.countries.filter((x) => x !== c) : [...st.calendar.countries, c] } }) }, l);
        }))),
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Top-Termine im Kalender (Filter „Nur Top“, drei Punkte)'), h('div', { class: 'chips' },
        [['fed', 'Fed-Zinsentscheid'], ['ezb', 'EZB-Zinsentscheid'], ['boj', 'BoJ-Zinsentscheid'], ['boe', 'BoE-Zinsentscheid'], ['snb', 'SNB-Zinsentscheid'], ['cpi', 'US-Inflation'], ['nfp', 'US-Arbeitsmarktbericht']].map(([c, l]) => {
          const cur = st.calendar.top || ['fed', 'ezb', 'boj'];
          const on = cur.includes(c);
          return h('button', { class: 'chip', type: 'button', 'aria-pressed': String(on), onclick: () => save({ calendar: { top: on ? cur.filter((x) => x !== c) : [...cur, c] } }) }, l);
        }))),
      h('div', { class: 'form-row' }, numberField('Quartalszahlen sind Top ab … % Depotanteil', st.calendar.topEarningsWeight ?? 5, (v) => save({ calendar: { topEarningsWeight: Math.max(0, Math.min(100, v || 0)) } }), { min: 0, max: 100, step: 0.5 })),
      h('label', { class: 'field' }, 'Dein Fokus für die Einordnung der Termine (nur mit Claude)',
        h('textarea', { value: st.calendar.focus, onchange: (e) => save({ calendar: { focus: e.target.value.slice(0, 600) } }) }))))));

  // profile, rules, import
  const r = st.rules || {};
  const ruleField = (label, k, attrs = {}) => numberField(label, r[k], (v) => save({ rules: { [k]: Math.max(0, v || 0) } }), { min: 0, step: 'any', ...attrs });
  const ai = s.health?.autoImport;
  root.append(h('div', { class: 'grid2' },
    card('Profil & Regeln', h('button', { class: 'btn small', type: 'button', onclick: () => ctx.go('setup') }, 'Einrichtung erneut starten'), h('div', { class: 'form' },
      h('p', { class: 'small' }, st.profile?.name ? `Anlageprofil: ${st.profile.name}. ` : 'Noch kein Anlageprofil. ', h('button', { class: 'link small', type: 'button', onclick: () => ctx.go('allocation') }, 'Zielaufteilung bearbeiten')),
      h('div', { class: 'form-row' }, ruleField('Fallendes Messer ab (%)', 'knifeDropPct'), ruleField('in Handelstagen', 'knifeDays', { min: 1 })),
      h('div', { class: 'form-row' }, ruleField('Rally-Bremse ab (%)', 'momentumPct'), ruleField('Abstand zu Quartalszahlen (Tage)', 'earningsBlackoutDays')),
      h('div', { class: 'form-row' }, ruleField(`Kleinste Order (${s.base})`, 'minOrder'), ruleField(`Gebühr pro Order (${s.base})`, 'fee')),
      h('div', { class: 'form-row' }, ruleField('Swing: Chance-Risiko ab (x : 1)', 'minCrv'), ruleField('Swing: Risiko pro Trade (%)', 'tradeRiskPct', { max: 100 })),
      h('p', { class: 'mute small' }, 'Der Entscheidungs-Check prüft Käufe und Verkäufe gegen diese Regeln. 0 schaltet eine Regel ab. Das Risiko pro Trade ist der Anteil deines Depots, den du am Stop höchstens verlierst. Die Grenze pro Einzelwert steht unter „Depot“.'))),
    card('Import', null, h('div', { class: 'form' },
      check('Neue Trade-Republic-Exporte aus dem Downloads-Ordner automatisch importieren', st.autoImport?.downloads, (v) => ({ autoImport: { downloads: v } }), 'Depotwatch liest dort nur CSV-Dateien im Format des Trade-Republic-Exports. Doppelte Buchungen werden übersprungen.'),
      st.autoImport?.downloads && ai ? h('div', { class: 'notice ' + (ai.ok ? 'info' : 'bad') }, ai.msg) : null))));

  // diagnostics
  const health = Object.entries(s.health || {}).filter(([k]) => HEALTH[k]);
  root.append(card('Diagnose', h('span', { class: 'actions' },
    h('button', { class: 'btn small', type: 'button', disabled: diag.busy, onclick: async () => { diag.busy = true; ctx.rerender(); diag.results = await attempt(() => ctx.api.testConnections()); diag.busy = false; ctx.rerender(); } }, diag.busy ? [spinner(), ' teste …'] : 'Verbindungen testen'),
    h('button', { class: 'btn small', type: 'button', onclick: async () => {
      const lines = [`Depotwatch ${info?.version || s.version} · ${info?.platform || ''} · Electron ${info?.electron || ''}`,
        ...(diag.results || []).map((x) => `${x.ok ? 'OK ' : x.skipped ? '–  ' : 'FEHLER'} ${x.label}: ${x.msg} (${x.ms} ms)`),
        ...health.map(([k, v]) => `${v.ok ? 'ok' : 'fehler'} ${HEALTH[k]}: ${v.msg}`),
        `Kalender: ${s.calendar.diag || '–'}`, `Quartalszahlen: ${s.earnings?.diag || '–'}`];
      toast(await copyText(lines.join('\n')) ? 'Diagnose kopiert. Sie enthält keine Depotdaten.' : 'Kopieren nicht möglich', 'info');
    } }, 'Diagnose kopieren')),
    h('p', { class: 'small mute' }, 'Zeigt, welche Datenquelle zuletzt funktioniert hat. Hilfreich, wenn Kurse, Termine oder Quartalszahlen fehlen.'),
    diag.results ? h('div', { class: 'tablewrap' }, h('table', null, h('tbody', null, diag.results.map((x) => h('tr', null,
      h('td', null, h('span', { class: 'tag ' + (x.ok ? 'good' : x.skipped ? '' : 'bad') }, x.ok ? 'OK' : x.skipped ? '–' : 'Fehler')),
      h('td', null, h('b', null, x.label)), h('td', { class: 'small' }, x.msg), h('td', { class: 'r small mute' }, `${x.ms} ms`)))))) : null,
    health.length ? h('div', { class: 'tablewrap' }, h('table', null, h('tbody', null, health.map(([k, v]) => h('tr', null,
      h('td', null, h('i', { class: 'dot ' + (v.ok ? 'ok' : 'betroffen'), title: v.ok ? 'funktioniert' : 'Fehler' })), h('td', null, HEALTH[k]), h('td', { class: 'small' }, v.msg), h('td', { class: 'r small mute' }, v.at ? ago(v.at) : '')))))) : h('p', { class: 'mute small' }, 'Noch keine Abfragen seit dem Start.')));

  root.append(dataSourcesCard(s, ctx) || '');

  root.append(h('div', { class: 'grid2' },
    card('Steuern (Schätzung)', null, h('div', { class: 'form' },
      h('div', { class: 'form-row' },
        numberField('Sparerpauschbetrag (€)', st.tax.allowance, (v) => save({ tax: { allowance: Math.max(0, v || 0) } }), { min: 0, step: 1 }),
        h('label', { class: 'field' }, 'Kirchensteuer', h('select', { onchange: (e) => save({ tax: { churchRate: Number(e.target.value) } }) },
          [[0, 'keine'], [0.08, '8 % (Bayern, Baden-Württemberg)'], [0.09, '9 %']].map(([v, l]) => h('option', { value: v, selected: st.tax.churchRate === v }, l))))),
      check('ETFs als Aktienfonds behandeln (30 % Teilfreistellung)', st.tax.equityFundExemption > 0, (v) => ({ tax: { equityFundExemption: v ? 0.3 : 0 } })))),
    card('Über Depotwatch', null,
      h('p', { class: 'small' }, `Version ${info?.version || s.version}${info ? ` · Electron ${info.electron}` : ''}`),
      h('div', { class: 'form', style: { margin: '6px 0 10px' } },
        check('Automatisch nach neuen Versionen suchen', s.update?.check !== false, (v) => ({ updates: { check: v } }), 'Fragt höchstens alle sechs Stunden bei GitHub nach. Installiert wird nichts von selbst.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn small', type: 'button', onclick: async () => {
            const u = await attempt(() => ctx.api.checkUpdate());
            if (u) toast(u.error ? `Keine Verbindung zu GitHub: ${u.error}` : u.available ? `Version ${u.latest} ist da.` : 'Du hast die neueste Version.', u.error ? 'bad' : 'info');
          } }, 'Jetzt nach Updates suchen'),
          s.update?.available ? h('button', { class: 'btn small primary', type: 'button', onclick: () => updateDialog(s, ctx) }, `Version ${s.update.latest} ansehen`) : null,
          s.update?.checkedAt ? h('span', { class: 'small mute' }, `zuletzt geprüft ${ago(s.update.checkedAt)}`) : null)),
      h('p', { class: 'small' }, 'Open Source unter der MIT-Lizenz. Kurse, Zahlen, Nachrichten und Termine stammen von EODHD (mit deinem Key), Yahoo Finance, TradingView, Google News und der US-Börsenaufsicht SEC, ohne Gewähr. Depotwatch ist keine Anlage- oder Steuerberatung.'),
      info ? h('p', { class: 'small mute' }, `Daten: ${info.dataDir}${info.keychain === false ? ' · Kein Schlüsselbund verfügbar' : ''}`) : null)));
}

/** Where the key comes from, also for the setup. */
export const CLAUDE_KEY_HINT = 'Den Key legst du in der Claude Console unter „API keys“ an. Wähl dort bei „Scope“ einen Workspace und bei „Expires“ die Option „Never“, sonst läuft der Key ab.';

const fmtN = (n) => Number(n || 0).toLocaleString('de-DE');
const clean = (e) => String(e?.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, '');

/** The main source: accounts, prices, news, macro. Key, what the plan includes, calls today, live prices. */
function eodhdCard(s, ctx, check) {
  const p = s.dataSources?.providers.find((x) => x.id === 'eodhd');
  if (!p) return null;
  const areas = eod.result?.areas || p.areas;
  const test = async () => {
    eod.busy = true; eod.error = ''; ctx.rerender();
    try { eod.result = await ctx.api.checkEodhd(); } catch (e) { eod.error = clean(e); }
    eod.busy = false;
    resetCompanies(); resetTable();
    ctx.rerender();
  };
  const live = s.live || {};
  return card('EODHD: Zahlen, Kurse, Nachrichten', p.hasKey ? h('span', { class: 'tag ' + (eod.error || (p.lastError && p.lastErrorAt > p.lastOkAt) ? 'bad' : 'good') }, eod.error || (p.lastError && p.lastErrorAt > p.lastOkAt) ? p.lastError || 'Problem' : 'verbunden') : h('span', { class: 'tag' }, 'kein Key'),
    h('p', { class: 'small' }, 'Von hier kommen Geschäftszahlen über viele Jahre, Livekurse, Kerzen im Minutentakt, Nachrichten, Insider-Geschäfte, die Aktiensuche und die Zinsdaten. Dein Key liegt verschlüsselt im Schlüsselbund und geht nur an EODHD.'),
    p.hasKey ? h('div', { class: 'form' },
      h('div', { class: 'ds-usage' }, h('div', { class: 'ds-usage-line' }, h('span', null, `Heute ${fmtN(p.used)} von ${fmtN(p.perDay)} Abrufen`), h('span', { class: 'mute' }, p.perDay > 0 ? `noch ${fmtN(Math.max(0, p.perDay - p.used))}` : '')), progress(p.perDay > 0 ? Math.min(100, (p.used / p.perDay) * 100) : 0, p.used > p.perDay * 0.9 ? 'warn' : '')),
      check('Livekurse', s.settings.live?.enabled !== false, (v) => ({ live: { enabled: v } }), live.active ? (live.some ? `${live.symbols} Werte live. US-Kurse sind Handel an der Cboe, europäische an Cboe Europe, sie können um Cents von deiner Börse abweichen.` : live.error || 'verbindet …') : 'Kurse in Echtzeit, ohne Abrufe zu verbrauchen'),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', disabled: eod.busy, onclick: test }, eod.busy ? [spinner(), ' prüft jeden Bereich …'] : 'Tarif prüfen'), h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (await attempt(() => ctx.api.clearProviderKey('eodhd'), 'Key entfernt')) { eod.result = null; resetCompanies(); resetTable(); } } }, 'Key entfernen')),
      eod.error ? h('div', { class: 'notice bad small' }, eod.error) : null,
      areas ? h('ul', { class: 'areas' }, areas.map((a) => h('li', { class: a.ok ? 'ok' : 'no', title: a.msg }, h('span', { class: 'mk ' + (a.ok ? 'good' : 'warn') }, a.ok ? '✓' : '!'), h('span', null, a.label), a.ok ? null : h('small', { class: 'mute' }, a.msg)))) : null)
      : h('div', { class: 'form' },
        h('div', { class: 'actions' },
          h('input', { type: 'password', placeholder: 'Dein API-Key von EODHD', value: provKeys.eodhd || '', autocomplete: 'off', 'aria-label': 'API-Key EODHD', oninput: (e) => { provKeys.eodhd = e.target.value; }, style: { maxWidth: '340px' } }),
          h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            const r = await attempt(() => ctx.api.setProviderKey('eodhd', provKeys.eodhd));
            if (!r) return;
            provKeys.eodhd = '';
            toast(r.persisted ? 'Key sicher gespeichert' : 'Kein Schlüsselbund verfügbar: Der Key gilt nur bis zum Beenden.');
            test();
          } }, 'Speichern und prüfen')),
        h('p', { class: 'mute small' }, 'Den Key findest du auf eodhd.com nach dem Anmelden unter „Settings“. Ohne Key nutzt Depotwatch Yahoo, TradingView und die US-Börsenaufsicht. ', h('button', { class: 'link small', type: 'button', onclick: () => ctx.api.openExternal('https://eodhd.com/') }, 'eodhd.com öffnen'))));
}

/** Claude: key, which model for what, how long it thinks, what is sent. */
function claudeCard(s, ctx, save, check) {
  const st = s.settings;
  const set = (patch) => save({ claude: patch }).then(() => resetDepth());
  const test = async () => {
    claudeTest.busy = true; claudeTest.result = null; ctx.rerender();
    try { await ctx.api.testApiKey(); claudeTest.result = { ok: true, text: 'Verbindung steht: Claude hat geantwortet.' }; } catch (e) { claudeTest.result = { ok: false, text: clean(e) }; }
    claudeTest.busy = false; ctx.rerender();
  };
  const workspace = st.claude.workspace || '', last = claudeTest.result, bad = last && !last.ok;
  return card('Claude: Analysen und Einordnung', !s.hasApiKey ? h('span', { class: 'tag' }, 'kein Key') : bad ? h('span', { class: 'tag bad' }, 'Problem') : h('span', { class: 'tag good' }, last ? 'verbunden' : 'API-Key hinterlegt'),
    h('p', { class: 'small' }, 'Claude analysiert Aktien und dein Depot, schreibt Macro Briefings und Journal-Entwürfe, beantwortet Fragen zu den Zahlen, ordnet Schlagzeilen ein und sucht Gegenargumente zu deinen Thesen.'),
    h('div', { class: 'form' },
      s.hasApiKey
        ? [h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', disabled: claudeTest.busy, onclick: test }, claudeTest.busy ? [spinner(), ' fragt Claude …'] : 'Verbindung testen'),
          h('button', { class: 'btn danger', type: 'button', onclick: () => { claudeTest.result = null; attempt(() => ctx.api.clearApiKey(), 'API-Key entfernt'); } }, 'Key entfernen')),
        last ? h('div', { class: 'notice small ' + (bad ? 'bad' : 'info') }, last.text) : null,
        h('details', { class: 'more', open: Boolean(workspace) || (bad && /Workspace/.test(last.text)) }, h('summary', null, 'Key für die ganze Organisation'),
          h('label', { class: 'field', style: { marginTop: '8px' } }, 'Workspace-ID', h('input', {
            type: 'text', value: workspace, placeholder: 'wrkspc_…', spellcheck: 'false', style: { maxWidth: '340px' },
            onchange: (e) => { const v = e.target.value.trim(); if (v && !/^wrkspc_[A-Za-z0-9]{8,60}$/.test(v)) { toast('Eine Workspace-ID beginnt mit „wrkspc_“.', 'bad'); return; } set({ workspace: v }).then(test); },
          })),
          h('p', { class: 'mute small' }, 'Nur nötig, wenn dein Key den Scope „Organization“ hat. Die ID steht in der Claude Console unter „Workspaces“.'))]
        : [h('div', { class: 'actions' },
          h('input', { type: 'password', placeholder: 'sk-ant-…', value: keyInput, autocomplete: 'off', 'aria-label': 'API-Key', oninput: (e) => { keyInput = e.target.value; }, style: { maxWidth: '340px' } }),
          h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            const r = await attempt(() => ctx.api.setApiKey(keyInput));
            if (!r) return;
            keyInput = ''; resetDepth(); resetCompanies();
            toast(r.persisted ? 'API-Key sicher gespeichert' : 'Kein Schlüsselbund verfügbar: Der Key gilt nur bis zum Beenden.');
            test();
          } }, 'Speichern und testen')),
        h('p', { class: 'mute small' }, `${CLAUDE_KEY_HINT} `, h('button', { class: 'link small', type: 'button', onclick: () => ctx.api.openExternal('https://platform.claude.com/settings/keys') }, 'Claude Console öffnen'))],
      h('div', { class: 'form-row' },
        h('label', { class: 'field' }, 'Modell für Analysen', h('select', { onchange: (e) => set({ deepModel: e.target.value }) }, s.claudeModels.map((m) => h('option', { value: m.id, selected: s.deep?.model === m.id }, m.label)))),
        h('label', { class: 'field' }, 'Denktiefe', h('select', { onchange: (e) => set({ depth: e.target.value }) }, [['schnell', 'Schnell'], ['gruendlich', 'Gründlich'], ['maximal', 'Maximal']].map(([v, l]) => h('option', { value: v, selected: s.deep?.depth === v }, l))))),
      h('div', { class: 'form-row' },
        h('label', { class: 'field' }, 'Modell für Radar und Kalender', h('select', { onchange: (e) => set({ model: e.target.value }) }, s.claudeModels.map((m) => h('option', { value: m.id, selected: st.claude.model === m.id }, m.label)))),
        h('div', { style: { display: 'grid', gap: '6px' } }, check('Radar', st.radar.useClaude !== false, (v) => ({ radar: { useClaude: v } })), check('Kalender-Notizen', st.calendar.useClaude !== false, (v) => ({ calendar: { useClaude: v } })))),
      h('details', { class: 'more' }, h('summary', null, 'Was an Claude geht'), h('p', { class: 'small mute' }, 'Bei einer Analyse: Kennzahlen und Geschäftszahlen der Aktie, Nachrichten und Pflichtmeldungen mit Text, deine These und deine Kill-Kriterien. Bei der Depot-Prüfung und im Macro Briefing: die Namen deiner Positionen mit ihrem Gewicht in Prozent. Im Journal: deine Stichworte. Nie: Stückzahlen, Beträge, Kontodaten. Nach Angaben von Anthropic werden Anfragen über die API nach 30 Tagen gelöscht.'))));
}

/** Optional providers with the user's own key: status, calls today, order and limits. */
function dataSourcesCard(s, ctx) {
  const ds = s.dataSources;
  if (!ds) return null;
  if (!usageAsked && ds.providers.some((p) => p.hasKey)) { usageAsked = true; ctx.api.providerUsage().catch(() => {}); }
  const reset = new Date(ds.resetAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const others = ds.providers.filter((p) => p.id !== 'eodhd');
  const row = (p) => {
    const i = ds.providers.indexOf(p);
    const day = p.perDay > 0 ? Math.min(100, (p.used / p.perDay) * 100) : 0;
    const status = !p.hasKey ? h('span', { class: 'tag' }, 'kein Key')
      : !p.enabled ? h('span', { class: 'tag' }, 'pausiert')
        : p.until ? h('span', { class: 'tag warn', title: p.lastError }, `Limit erreicht, ersetzt bis ${new Date(p.until).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`)
          : p.lastError && p.lastErrorAt > p.lastOkAt ? h('span', { class: 'tag bad', title: p.lastError }, p.lastError)
            : h('span', { class: 'tag good' }, p.lastOkAt ? 'verbunden' : 'Key hinterlegt');
    const usage = p.hasKey ? h('div', { class: 'ds-usage' },
      p.perDay > 0 ? [h('div', { class: 'ds-usage-line' }, h('span', null, `Heute ${fmtN(p.used)} von ${fmtN(p.perDay)} Abrufen`), h('span', { class: 'mute' }, `noch ${fmtN(Math.max(0, p.perDay - p.used))} · neu um ${reset} Uhr`)),
        progress(day, day >= 90 ? 'warn' : '')] : h('div', { class: 'ds-usage-line' }, h('span', null, `Heute ${fmtN(p.used)} Abrufe`), h('span', { class: 'mute' }, 'ohne Tageslimit')),
      p.perMinute > 0 ? h('div', { class: 'ds-usage-line small mute' }, h('span', null, `Diese Minute ${p.minuteUsed} von ${p.perMinute}`), p.hdr ? h('span', null, `laut ${p.name}: noch ${fmtN(p.hdr.remaining)}`) : null) : null,
      p.server && Number.isFinite(p.server.limit) ? h('div', { class: 'ds-usage-line small mute' }, h('span', null, `Laut ${p.name}: ${fmtN(p.server.used)} von ${fmtN(p.server.limit)} Abrufen heute`)) : null) : null;
    const test = provTest[p.id];
    return h('div', { class: 'ds-row' + (p.hasKey && p.enabled ? '' : ' off') },
      h('div', { class: 'ds-head' },
        h('span', { class: 'ds-rank' }, String(i + 1)),
        h('b', null, p.name), status,
        h('div', { class: 'grow' }),
        h('button', { class: 'btn small', type: 'button', title: 'Früher fragen', 'aria-label': `${p.name} nach oben`, disabled: i === 0, onclick: () => attempt(() => ctx.api.moveProvider(p.id, -1)) }, '↑'),
        h('button', { class: 'btn small', type: 'button', title: 'Später fragen', 'aria-label': `${p.name} nach unten`, disabled: i === ds.providers.length - 1, onclick: () => attempt(() => ctx.api.moveProvider(p.id, 1)) }, '↓')),
      h('p', { class: 'small mute ds-info' }, p.info, ' ', h('button', { class: 'link small', type: 'button', onclick: () => ctx.api.openExternal(p.signup) }, 'Kostenlosen Key holen'), ' · ', h('button', { class: 'link small', type: 'button', onclick: () => ctx.api.openExternal(p.pricing) }, 'Tarife')),
      p.hasKey
        ? h('div', { class: 'ds-body' }, usage,
          h('div', { class: 'actions' },
            h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.enabled, onchange: (e) => attempt(() => ctx.api.setProviderConfig(p.id, { enabled: e.target.checked })) }), h('span', null, 'nutzen')),
            p.usOnlyOption ? h('label', { class: 'check', title: 'Im Gratistarif liefert Finnhub vor allem US-Werte. Mit bezahltem Tarif auch andere Börsen abfragen.' }, h('input', { type: 'checkbox', checked: p.usOnly === false, onchange: (e) => attempt(() => ctx.api.setProviderConfig(p.id, { usOnly: !e.target.checked })) }), h('span', null, 'auch Werte außerhalb der USA')) : null,
            h('div', { class: 'grow' }),
            h('button', { class: 'btn small', type: 'button', onclick: async (e) => {
              const b = e.currentTarget; b.disabled = true; b.replaceChildren(spinner(), ' teste …');
              try { provTest[p.id] = { ok: true, text: (await ctx.api.testProvider(p.id)).text }; } catch (err) { provTest[p.id] = { ok: false, text: String(err.message || err).replace(/^Error: /, '') }; }
              ctx.rerender();
            } }, 'Testen'),
            h('button', { class: 'btn small danger', type: 'button', onclick: () => attempt(() => ctx.api.clearProviderKey(p.id), 'Key entfernt') }, 'Key entfernen')),
          test ? h('div', { class: 'notice small ' + (test.ok ? 'info' : 'bad') }, test.text) : null,
          h('details', { class: 'more' }, h('summary', null, 'Limits anpassen (bei bezahltem Tarif)'),
            h('div', { class: 'form-row', style: { marginTop: '8px' } },
              h('label', { class: 'field' }, 'Abrufe pro Tag (0 = ohne)', h('input', { type: 'number', min: 0, value: String(p.perDay), onchange: (e) => attempt(() => ctx.api.setProviderConfig(p.id, { perDay: Number(e.target.value) }), 'Gespeichert') })),
              h('label', { class: 'field' }, 'Abrufe pro Minute (0 = ohne)', h('input', { type: 'number', min: 0, value: String(p.perMinute), onchange: (e) => attempt(() => ctx.api.setProviderConfig(p.id, { perMinute: Number(e.target.value) }), 'Gespeichert') }))),
            h('p', { class: 'small mute' }, `Pro Aktie braucht Depotwatch etwa ${p.perStock} Abrufe. Kennzahlen werden höchstens alle 12 Stunden neu geholt, und nur, wenn du sie ansiehst.`)))
        : h('div', { class: 'actions' },
          h('input', { type: 'password', placeholder: `API-Key von ${p.name}`, value: provKeys[p.id] || '', autocomplete: 'off', 'aria-label': `API-Key ${p.name}`, oninput: (e) => { provKeys[p.id] = e.target.value; }, style: { maxWidth: '340px' } }),
          h('button', { class: 'btn primary small', type: 'button', onclick: async () => {
            const r = await attempt(() => ctx.api.setProviderKey(p.id, provKeys[p.id]));
            if (r) { provKeys[p.id] = ''; toast(r.persisted ? 'Key sicher gespeichert' : 'Kein Schlüsselbund verfügbar: Der Key gilt nur bis zum Beenden.'); }
          } }, 'Speichern')));
  };
  const used = others.filter((p) => p.hasKey).length;
  return h('details', { class: 'card ds-more', open: used > 0 }, h('summary', null, h('h2', null, 'Weitere Datenquellen'), h('span', { class: 'mute small' }, used ? `${used} eingerichtet` : 'nicht nötig, wenn du EODHD nutzt')),
    h('p', { class: 'small' }, 'Diese Anbieter springen für die Kennzahlen mit Branchenvergleich ein, wenn EODHD nichts liefert. Der Rest kommt kostenlos von TradingView und Yahoo. Keys liegen verschlüsselt im Schlüsselbund und gehen nur an den jeweiligen Anbieter.'),
    h('div', { class: 'ds-list' }, others.map(row)),
    h('p', { class: 'small mute', style: { marginTop: '10px' } }, `Danach: TradingView, Yahoo Finance (kostenlos, inoffiziell). Die Tageslimits der Anbieter beginnen um ${reset} Uhr deiner Zeit neu.`));
}
