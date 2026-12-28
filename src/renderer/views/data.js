import { h, clear } from '../lib/dom.js';
import { date, TYPE_NAMES, CLASS_NAMES, num, price, money } from '../lib/format.js';
import { card, attempt, readFile, logo, confirmBox, toast, spinner } from '../lib/ui.js';
import { symbolDialog, domainDialog } from './position.js';
import { securityPicker } from '../lib/picker.js';

const txForm = { date: '', type: 'BUY', isin: '', name: '', query: '', pick: null, quote: null, shares: '', price: '', amount: '', fee: '', tax: '', assetClass: 'STOCK' };
let txFilter = '';

/** Drop zone + file picker. Used on the welcome screen too. */
export function importBox(ctx) {
  const input = h('input', { type: 'file', accept: '.csv,.txt,text/csv', hidden: true });
  const drop = h('div', { class: 'drop card' },
    h('h2', null, 'CSV-Export hierher ziehen'),
    h('p', { class: 'mute' }, 'Trade Republic (Transaktionsexport), allgemeine Buchungslisten oder eine einfache Bestandsliste. Doppelte Buchungen werden übersprungen.'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        if (ctx.api.demo) { input.click(); return; }
        const r = await attempt(() => ctx.api.importFile());
        if (r) report(r);
      } }, 'Datei auswählen …')),
    input);
  const handle = async (file) => {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { toast('Die Datei ist größer als 25 MB.', 'bad'); return; }
    const text = await readFile(file);
    const r = await attempt(() => ctx.api.importText(file.name, text));
    if (r) report(r);
  };
  input.addEventListener('change', () => handle(input.files[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files[0]); });
  return drop;
}

function report(r) {
  toast(`${r.format}: ${r.added} neue Buchungen${r.skipped ? `, ${r.skipped} schon vorhanden` : ''}`);
}

export function render(root, s, ctx) {
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Daten & Import')));
  root.append(importBox(ctx));

  if (s.importLog) {
    const l = s.importLog;
    root.append(card('Letzter Import', h('span', { class: 'mute small' }, date(l.at, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })),
      h('p', null, `${l.file || 'Datei'} · ${l.format} · ${l.added} neu, ${l.skipped} schon vorhanden`),
      l.warnings?.length ? h('ul', { class: 'small mute' }, l.warnings.map((w) => h('li', null, w))) : null));
  }

  // the copies come before the long tables: they are what people look for here
  root.append(h('div', { class: 'grid2' },
    backupCard(s, ctx),
    card('Export und Speicherort', null,
      h('p', { class: 'small' }, 'Depotwatch speichert alles auf diesem Computer in seinem Benutzerordner.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => attempt(() => ctx.api.exportPositions(), 'Gespeichert') }, 'Positionen als CSV'),
        h('button', { class: 'btn', type: 'button', onclick: () => ctx.api.showDataFolder() }, 'Ordner öffnen'),
        h('button', { class: 'btn danger', type: 'button', onclick: () => attempt(() => ctx.api.resetAll()) }, 'Alle Daten löschen …')))));

  // instruments
  if (s.instruments.length) {
    root.append(h('section', { class: 'card flush' },
      h('header', null, h('h2', null, 'Wertpapiere und Kurssymbole'), h('div', { class: 'grow' }),
        h('button', { class: 'btn small', type: 'button', onclick: () => attempt(() => ctx.api.resolveSymbols(), 'Symbole werden neu gesucht') }, 'Automatisch neu zuordnen')),
      h('p', { class: 'mute small', style: { padding: '0 18px' } }, 'Kurse kommen von Yahoo Finance, mit eigenem Key auch von EODHD. Stimmt ein Kurs nicht, wähle hier die passende Börse. Manuelle Zuordnungen bleiben erhalten.'),
      h('div', { class: 'tablewrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Wertpapier'), h('th', null, 'ISIN'), h('th', null, 'Art'), h('th', null, 'Kurssymbol'), h('th', null, 'Logo'), h('th', null, ''))),
        h('tbody', null, s.instruments.slice().sort((a, b) => Number(b.open) - Number(a.open) || a.name.localeCompare(b.name)).map((i) => h('tr', null,
          h('td', null, h('div', { class: 'namecell' }, logo(i), h('div', null, h('b', null, i.name), h('span', { class: 'sub' }, i.open ? 'im Depot' : 'verkauft')))),
          h('td', null, h('span', { class: 'small' }, i.isin || i.key)),
          h('td', null, CLASS_NAMES[i.assetClass] || ''),
          h('td', null, i.symbol ? h('span', null, i.symbol, i.symbolSource === 'manual' ? h('span', { class: 'tag', style: { marginLeft: '6px' } }, 'manuell') : null) : h('span', { class: i.assetClass === 'DERIVATIVE' ? 'mute' : 'tag warn' }, i.assetClass === 'DERIVATIVE' ? 'kein Kurs' : 'fehlt')),
          h('td', null, h('span', { class: 'small mute' }, i.domain || '–')),
          h('td', { class: 'r' },
            h('button', { class: 'link small', type: 'button', onclick: () => symbolDialog(ctx, i) }, 'Symbol'), ' · ',
            h('button', { class: 'link small', type: 'button', onclick: () => domainDialog(ctx, i) }, 'Logo')))))))));
  }

  // manual transaction
  const f = txForm;
  if (!f.date) f.date = s.today; // today by default, can be changed
  const isTrade = ['BUY', 'SELL'].includes(f.type);
  const withSecurity = ['BUY', 'SELL', 'DIVIDEND', 'TRANSFER_IN', 'TRANSFER_OUT'].includes(f.type);
  const picker = securityPicker({
    ctx, value: f.query || f.name,
    onInput: (t) => { f.query = t; },
    onPick: async (it) => {
      Object.assign(f, { pick: it, isin: it.isin || it.key || it.symbol || '', name: it.name, assetClass: it.assetClass || f.assetClass, quote: null });
      ctx.rerender();
      const q = await ctx.api.quickQuote({ symbol: it.symbol, isin: it.isin }).catch(() => null);
      f.quote = q;
      if (q && Number.isFinite(q.priceBase) && ['BUY', 'SELL', 'TRANSFER_IN', 'TRANSFER_OUT'].includes(f.type)) f.price = String(Math.round(q.priceBase * (q.priceBase < 10 ? 10000 : 100)) / (q.priceBase < 10 ? 10000 : 100));
      ctx.rerender();
    },
  });
  const pickedInfo = f.pick ? h('div', { class: 'picked small' }, logo(f.pick),
    h('div', null, h('b', null, f.pick.name), h('span', { class: 'sub' }, [f.pick.isin, f.pick.wkn && `WKN ${f.pick.wkn}`, f.pick.symbol].filter(Boolean).join(' · '))),
    h('div', { class: 'grow' }),
    f.quote ? h('span', { class: 'mute' }, `Letzter Kurs ${price(f.quote.price, f.quote.currency)}${f.quote.currency !== s.base && Number.isFinite(f.quote.priceBase) ? ` = ${price(f.quote.priceBase, s.base)}` : ''}, als Kurs vorausgefüllt`) : h('span', { class: 'mute' }, 'Kurs wird geladen …')) : null;
  root.append(card('Buchung von Hand erfassen', null, h('div', { class: 'form' },
    h('div', { class: 'form-row' },
      h('label', { class: 'field' }, 'Datum', h('input', { type: 'date', value: f.date, oninput: (e) => { f.date = e.target.value; } })),
      h('label', { class: 'field' }, 'Art', h('select', { onchange: (e) => { f.type = e.target.value; ctx.rerender(); } }, Object.entries(TYPE_NAMES).map(([v, l]) => h('option', { value: v, selected: f.type === v }, l)))),
    ),
    withSecurity ? h('div', { class: 'field' }, h('span', null, 'Wertpapier'), picker) : null,
    withSecurity ? pickedInfo : null,
    withSecurity ? h('div', { class: 'form-row' },
      h('label', { class: 'field' }, 'ISIN oder Symbol', h('input', { type: 'text', value: f.isin, placeholder: 'z. B. US0378331005 oder BTC', oninput: (e) => { f.isin = e.target.value.trim().toUpperCase(); } })),
      h('label', { class: 'field' }, 'Name', h('input', { type: 'text', value: f.name, oninput: (e) => { f.name = e.target.value; } }))) : null,
    h('div', { class: 'form-row' },
      isTrade || f.type.startsWith('TRANSFER') ? h('label', { class: 'field' }, 'Stück', h('input', { type: 'number', step: 'any', min: '0', value: f.shares, oninput: (e) => { f.shares = e.target.value; } })) : null,
      isTrade || f.type.startsWith('TRANSFER') ? h('label', { class: 'field' }, 'Kurs (€)', h('input', { type: 'number', step: 'any', min: '0', value: f.price, oninput: (e) => { f.price = e.target.value; } })) : null,
      !isTrade ? h('label', { class: 'field' }, 'Betrag (€)', h('input', { type: 'number', step: 'any', min: '0', value: f.amount, oninput: (e) => { f.amount = e.target.value; } })) : null,
      h('label', { class: 'field' }, 'Gebühr (€)', h('input', { type: 'number', step: 'any', min: '0', value: f.fee, oninput: (e) => { f.fee = e.target.value; } })),
      h('label', { class: 'field' }, 'Steuer (€)', h('input', { type: 'number', step: 'any', value: f.tax, oninput: (e) => { f.tax = e.target.value; } })),
      isTrade ? h('label', { class: 'field' }, 'Anlageklasse', h('select', { onchange: (e) => { f.assetClass = e.target.value; } }, Object.entries(CLASS_NAMES).map(([v, l]) => h('option', { value: v, selected: f.assetClass === v }, l)))) : null),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        if (!f.date) { toast('Bitte ein Datum angeben.', 'bad'); return; }
        const isin = /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(f.isin) ? f.isin : '';
        const ok = await attempt(() => ctx.api.addTransaction({
          date: f.date + 'T12:00:00Z', type: f.type, key: f.isin, isin, name: f.name, assetClass: isTrade ? f.assetClass : '',
          shares: Number(f.shares) || 0, price: Number(f.price) || 0, amount: Number(f.amount) || 0, fee: Number(f.fee) || 0, tax: Number(f.tax) || 0, currency: s.base,
        }), 'Buchung gespeichert');
        if (ok) Object.assign(f, { shares: '', price: '', amount: '', fee: '', tax: '', pick: null, quote: null, query: '', isin: '', name: '' });
      } }, 'Speichern'),
      h('span', { class: 'mute small' }, 'Tipp: Aktiensplit als „Einlieferung“ der zusätzlichen Stücke zum Kurs 0 erfassen.')))));

  // transactions
  const box = h('div', null, h('p', { class: 'mute', style: { padding: '0 18px 18px' } }, 'Lädt …'));
  root.append(h('section', { class: 'card flush' },
    h('header', null, h('h2', null, `Alle Buchungen (${s.transactionsCount})`), h('div', { class: 'grow' }),
      h('select', { 'aria-label': 'Filter', style: { width: 'auto' }, onchange: (e) => { txFilter = e.target.value; ctx.rerender(); } },
        h('option', { value: '' }, 'Alle Arten'), Object.entries(TYPE_NAMES).map(([v, l]) => h('option', { value: v, selected: txFilter === v }, l))),
      h('button', { class: 'btn small', type: 'button', onclick: () => attempt(() => ctx.api.exportTransactions(), 'Gespeichert') }, 'Als CSV')),
    box));
  ctx.api.listTransactions({ type: txFilter || undefined, limit: 500 }).then((list) => {
    clear(box).append(list.length ? h('div', { class: 'tablewrap', style: { maxHeight: '520px', overflowY: 'auto' } }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Datum'), h('th', null, 'Art'), h('th', null, 'Wertpapier'), h('th', { class: 'r' }, 'Stück'), h('th', { class: 'r' }, 'Kurs'), h('th', { class: 'r' }, 'Betrag'), h('th', { class: 'r' }, 'Gebühr'), h('th', { class: 'r' }, 'Steuer'), h('th', null, 'Quelle'), h('th', null, ''))),
      h('tbody', null, list.map((t) => h('tr', null,
        h('td', null, date(t.date)), h('td', null, TYPE_NAMES[t.type] || t.type), h('td', null, t.instrument || ''),
        h('td', { class: 'r' }, t.shares ? num(t.shares, 6) : ''), h('td', { class: 'r' }, t.price ? price(t.price, t.currency) : ''),
        h('td', { class: 'r' }, money(t.amount, t.currency)), h('td', { class: 'r' }, t.fee ? money(t.fee, t.currency) : ''), h('td', { class: 'r' }, t.tax ? money(t.tax, t.currency) : ''),
        h('td', null, h('span', { class: 'small mute' }, t.source)),
        h('td', { class: 'r' }, h('button', { class: 'link small', type: 'button', onclick: async () => {
          if (await confirmBox('Buchung löschen?', `${TYPE_NAMES[t.type]} vom ${date(t.date)} wird gelöscht. Bei einem erneuten Import der Datei käme sie wieder.`, 'Löschen', true)) attempt(() => ctx.api.deleteTransaction(t.id), 'Gelöscht');
        } }, 'Löschen'))))))) : h('p', { class: 'mute', style: { padding: '0 18px 18px' } }, 'Keine Buchungen.'));
  }).catch(() => clear(box).append(h('p', { class: 'mute' }, 'Konnten nicht geladen werden.')));
}

// ------------------------------------------------------------------ copies of the user's data
const bk = { info: null, seen: '', busy: false, error: '' };
const when = (ms) => new Date(ms).toLocaleString('de-DE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Weekly copy into iCloud Drive or another folder, and the copy by hand. */
function backupCard(s, ctx) {
  const mark = JSON.stringify(s.backup);
  if (bk.seen !== mark && !bk.busy) { bk.seen = mark; ctx.api.backupInfo().then((i) => { bk.info = i; ctx.rerender(); }).catch(() => {}); }
  const i = bk.info, run = async (fn, done) => {
    bk.busy = true; bk.error = ''; ctx.rerender();
    try { const r = await fn(); if (r) { bk.info = r; toast(done); } } catch (e) { bk.error = String(e.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, ''); }
    bk.busy = false; ctx.rerender();
  };
  const other = (label) => h('button', { class: 'link small', type: 'button', disabled: bk.busy, onclick: () => run(() => ctx.api.chooseBackupFolder(), 'Sicherung gespeichert und geprüft') }, label);
  const problem = bk.error || i?.error;
  return card('Sicherung', i ? h('span', { class: 'tag ' + (problem ? 'bad' : i.auto ? 'good' : 'warn') }, problem ? 'Problem' : i.auto ? 'jede Woche' : 'aus') : null,
    problem ? h('div', { class: 'notice bad small' }, problem) : null,
    !i ? null : i.auto
      ? [h('p', { class: 'small' }, 'Jede Woche eine Kopie nach ', h('b', null, i.shown), i.at ? `, zuletzt am ${when(i.at)} Uhr, gelesen und geprüft.` : '.', i.count > 1 ? ` Dort liegen ${i.count} Kopien, die älteste vom ${date(i.oldest)}.` : '', ` Die letzten ${i.keep} bleiben liegen.${/^iCloud/.test(i.shown) ? ' Ob sie in der Cloud ankommen, siehst du in der Dateien-App auf dem iPhone.' : ''}`),
        h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', disabled: bk.busy, onclick: () => run(() => ctx.api.backupNow(), 'Sicherung gespeichert und geprüft') }, bk.busy ? spinner() : 'Jetzt sichern'),
          h('button', { class: 'btn', type: 'button', onclick: () => ctx.api.showBackupFolder() }, 'Ordner öffnen'), other('Ordner ändern …'),
          h('button', { class: 'link small', type: 'button', onclick: async () => { if (await confirmBox('Sicherung ausschalten?', 'Depotwatch legt dann keine neuen Kopien mehr an. Die vorhandenen bleiben liegen.', 'Ausschalten')) attempt(() => ctx.api.setSettings({ backup: { auto: false } })); } }, 'Ausschalten'))]
      : [h('p', { class: 'small' }, 'Buchungen, Thesen und Journal liegen nur auf diesem Computer. Geht er kaputt, sind sie weg. Depotwatch kann jede Woche von selbst eine Kopie ablegen.'),
        h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', disabled: bk.busy, onclick: () => run(() => ctx.api.enableBackup(), 'Eingeschaltet, die erste Kopie liegt schon da') }, bk.busy ? spinner() : `Jede Woche nach ${i.suggestion.cloud || 'Dokumente'} sichern`), other('Anderer Ordner …'),
          s.settings.backup?.hint !== false ? h('button', { class: 'link small', type: 'button', onclick: () => attempt(() => ctx.api.setSettings({ backup: { hint: false } }), 'Der Hinweis auf der Übersicht ist weg') }, 'Nicht mehr erinnern') : null)],
    h('p', { class: 'mute small', style: { marginTop: '10px' } }, 'Eine Kopie enthält Buchungen, Thesen, Journal, Trades, Alarme, Watchlist und Einstellungen, aber keinen API-Key. Sie ist nicht verschlüsselt.'),
    h('div', { class: 'actions' },
      h('button', { class: 'link small', type: 'button', onclick: () => attempt(() => ctx.api.backup(), 'Sicherung gespeichert') }, 'Kopie an einem anderen Ort speichern …'),
      restoreLink(ctx, { label: 'Sicherung laden …', ask: !s.empty })));
}

/** Loads a copy. On a new computer this is the first thing to do, so the welcome pages offer it too. */
export function restoreLink(ctx, { label, ask = false, after } = {}) {
  return h('button', { class: 'link small', type: 'button', onclick: async () => {
    if (ask && !await confirmBox('Sicherung laden?', 'Die Kopie ersetzt alles, was jetzt in Depotwatch steht: Buchungen, Thesen, Journal, Watchlist und Einstellungen. Deine API-Keys bleiben.', 'Datei auswählen …')) return;
    const r = await attempt(() => ctx.api.restore());
    if (r) { toast(`Wiederhergestellt: ${r.transactions} Buchungen`); after?.(); }
  } }, label);
}
