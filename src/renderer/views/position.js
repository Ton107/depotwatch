import { h, clear, link, icon } from '../lib/dom.js';
import { money, pct, price, cls, num, date, holding, CLASS_NAMES, STATUS_NAMES, TYP_NAMES, TYPE_NAMES, RULE_TEXT, relDay, headline } from '../lib/format.js';
import { kpi, logo, card, modal, attempt, confirmBox } from '../lib/ui.js';
import { chartCard } from '../lib/chartcard.js';

// unsaved form input survives background re-renders
const drafts = new Map();
const draft = (k, init) => { if (!drafts.has(k)) drafts.set(k, typeof init === 'function' ? init() : init); return drafts.get(k); };

export function render(root, s, ctx) {
  const key = ctx.route.key;
  const p = s.positions.find((x) => x.key === key);
  const closed = s.closed.find((x) => x.key === key);
  const ins = s.instruments.find((x) => x.key === key);
  const B = s.base;
  if (!p && !closed && !ins) {
    root.append(h('div', { class: 'notice' }, 'Diese Position gibt es nicht mehr.'), h('button', { class: 'btn', onclick: () => ctx.go('overview') }, 'Zur Übersicht'));
    return;
  }
  const item = p || { ...ins, ...closed, key, logo: ins?.logo };
  root.append(h('div', { class: 'page-head' },
    h('button', { class: 'btn small', type: 'button', onclick: () => history.length > 1 ? history.back() : ctx.go('overview'), 'aria-label': 'Zurück' }, icon('back')),
    logo(item, 'lg'),
    h('div', null, h('h1', null, item.name),
      h('div', { class: 'actions small mute', style: { marginTop: '4px' } },
        ins?.isin ? h('span', { class: 'tag' }, ins.isin) : null,
        h('span', { class: 'tag' }, CLASS_NAMES[item.assetClass] || 'Sonstiges'),
        ins?.symbol ? h('span', { class: 'tag' }, 'Kurs: ' + ins.symbol) : h('span', { class: 'tag warn' }, 'kein Kurssymbol'),
        h('button', { class: 'link small', type: 'button', onclick: () => symbolDialog(ctx, ins) }, 'Kurssymbol ändern'),
        h('button', { class: 'link small', type: 'button', onclick: () => domainDialog(ctx, ins) }, 'Logo'))),
    h('div', { class: 'grow' })));

  if (p) {
    root.append(h('div', { class: 'kpis' },
      kpi('Wert', money(p.value, B), `${num(p.shares, 6)} Stück · ${pct(p.weight, { sign: false, decimals: 1 })} des Depots`),
      kpi('Heute', p.priced ? pct(p.dayPct) : '–', p.priced ? money(p.dayAbs, B, { sign: true }) : 'kein Kurs', cls(p.dayAbs)),
      kpi('Seit Kauf', pct(p.unrealPct), money(p.unreal, B, { sign: true }), cls(p.unreal)),
      kpi('Ø Einstand', price(p.avgCost, B), `gesamt ${money(p.cost, B)}${s.settings.includeFees ? ' inkl. Gebühren' : ''}`),
      p.bench
        ? kpi(`vs. ${s.settings.benchmark.name}`, money(p.bench.diff, B, { sign: true }), `gleiches Geld im Index: ${money(p.bench.benchValue, B)} (${pct(p.bench.benchPct * 100)})`, cls(p.bench.diff))
        : kpi('Haltedauer', holding(p.holdingDays), p.firstBuy ? `seit ${date(p.firstBuy)}` : '')));
    root.append(h('div', { class: 'grid3' },
      card(null, null, h('dl', { class: 'stat-list' },
        h('dt', null, 'Realisiert'), h('dd', { class: cls(p.realized) }, money(p.realized, B, { sign: true })),
        h('dt', null, 'Dividenden erhalten'), h('dd', null, money(p.dividends, B)),
        h('dt', null, 'Haltedauer'), h('dd', null, holding(p.holdingDays)),
        h('dt', null, 'Region'), h('dd', null, p.region),
        h('dt', null, 'Nächste Zahlen'), h('dd', null, p.nextEarnings ? `${date(p.nextEarnings)} (${relDay(p.nextEarnings)})` : '–'))),
      radarCard(s, key),
      alertsCard(s, ctx, item)));
  } else if (closed) {
    root.append(h('div', { class: 'kpis' },
      kpi('Status', 'Verkauft', closed.lastActivity ? `zuletzt ${date(closed.lastActivity)}` : ''),
      kpi('Realisiert', money(closed.realized, B, { sign: true }), `aus ${money(closed.invested, B)} Einsatz`, cls(closed.realized)),
      kpi('Dividenden', money(closed.dividends, B))));
  }

  if (ins?.symbol) root.append(chartCard({ key, title: 'Kurs', base: B }));
  root.append(h('div', { class: 'grid2' }, thesisCard(s, ctx, key), journalCard(s, ctx, key)));
  const tx = h('div', null, h('p', { class: 'mute' }, 'Buchungen werden geladen …'));
  root.append(card('Buchungen', null, tx));
  ctx.api.listTransactions({ key }).then((list) => clear(tx).append(txTable(list, B))).catch(() => clear(tx).append(h('p', { class: 'mute' }, 'Konnten nicht geladen werden.')));
}

function radarCard(s, key) {
  const r = (s.radar.items || []).find((i) => i.key === key);
  if (!r || !s.radar.date) return card('Radar', null, h('p', { class: 'mute' }, 'Noch nicht geprüft.'));
  return card('Radar', h('span', { class: 'nowrap' }, h('i', { class: 'dot ' + r.status }), ' ', STATUS_NAMES[r.status]),
    h('p', { class: 'small' }, (RULE_TEXT[r.rule] || (() => ''))(r.keyType)),
    r.heads?.length ? h('ul', { class: 'heads' }, r.heads.slice(0, 5).map((x) => h('li', { class: x.key ? 'key' : '' }, link(x.url, headline(x.title, x.source)), x.source ? h('span', { class: 'src' }, x.source) : null,
      h('div', { class: 'tags' }, h('span', { class: 'tag' }, TYP_NAMES[x.typ] || x.typ), x.gewicht === 'hoch' ? h('span', { class: 'tag bad' }, 'gravierend') : null, !x.faktisch ? h('span', { class: 'tag' }, 'offen') : null)))) : null);
}

function alertsCard(s, ctx, item) {
  const list = s.alerts.filter((a) => a.key === item.key);
  const KIND = { above: 'Kurs über', below: 'Kurs unter', move: 'Tagesbewegung ≥', gainLoss: 'Seit Kauf erreicht' };
  const unit = (a) => (a.kind === 'move' || a.kind === 'gainLoss' ? '%' : item.quoteCurrency || '');
  const d = draft('alert:' + item.key, () => ({ kind: 'below', value: '', note: '' }));
  return card('Kursalarme', null,
    list.length ? h('div', { style: { display: 'grid', gap: '6px', marginBottom: '10px' } }, list.map((a) => h('div', { class: 'split small' },
      h('span', { class: a.active ? '' : 'mute' }, `${KIND[a.kind]} ${num(a.value, 4)} ${unit(a)}${a.note ? ' · ' + a.note : ''}${a.active ? '' : ' (ausgelöst)'}`),
      h('span', { class: 'actions' },
        !a.active ? h('button', { class: 'link small', type: 'button', onclick: () => attempt(() => ctx.api.saveAlert({ ...a, active: true }), 'Alarm wieder aktiv') }, 'Aktivieren') : null,
        h('button', { class: 'link small', type: 'button', onclick: () => attempt(() => ctx.api.deleteAlert(a.id)) }, 'Löschen'))))) : h('p', { class: 'mute small' }, 'Zum Beispiel eine Nachkauf-Zone deines Tranchen-Plans. Ausgelöste Alarme melden sich per Mitteilung.'),
    h('div', { class: 'form' },
      h('div', { class: 'form-row' },
        h('select', { 'aria-label': 'Art', onchange: (e) => { d.kind = e.target.value; ctx.rerender(); } },
          Object.entries(KIND).map(([k, l]) => h('option', { value: k, selected: d.kind === k }, l))),
        h('input', { type: 'number', step: 'any', placeholder: d.kind === 'move' || d.kind === 'gainLoss' ? 'Prozent' : `Kurs in ${item.quoteCurrency || 'Währung'}`, value: d.value, oninput: (e) => { d.value = e.target.value; }, 'aria-label': 'Wert' })),
      h('input', { type: 'text', placeholder: 'Notiz (optional), z. B. Tranche 2', value: d.note, oninput: (e) => { d.note = e.target.value; }, 'aria-label': 'Notiz' }),
      h('div', null, h('button', { class: 'btn', type: 'button', onclick: async () => {
        if (!d.value) return;
        const ok = await attempt(() => ctx.api.saveAlert({ key: item.key, kind: d.kind, value: Number(d.value), note: d.note }), 'Alarm gespeichert');
        if (ok) drafts.delete('alert:' + item.key);
      } }, 'Alarm anlegen'))));
}

function thesisCard(s, ctx, key) {
  const saved = s.theses[key] || {};
  const d = draft('thesis:' + key, () => ({ thesis: saved.thesis || '', kill: [...(saved.kill || [])], horizon: saved.horizon || '2–5 Jahre', reviewDate: saved.reviewDate || '', conviction: saved.conviction || 3 }));
  if (!d.kill.length || d.kill[d.kill.length - 1]) d.kill.push('');
  const killList = h('ul', { class: 'kill' }, d.kill.map((k, i) => h('li', null,
    h('input', { type: 'text', value: k, placeholder: i === 0 ? 'z. B. Bruttomarge fällt unter 60 %' : 'Weiteres Kriterium', 'aria-label': `Kill-Kriterium ${i + 1}`, oninput: (e) => { d.kill[i] = e.target.value; } }),
    k ? h('button', { class: 'link small', type: 'button', onclick: () => { d.kill.splice(i, 1); ctx.rerender(); } }, 'Entfernen') : null)));
  const due = saved.reviewDate && saved.reviewDate <= s.today;
  return card('Investment-These', saved.updatedAt ? h('span', { class: 'mute small' }, 'gespeichert ' + date(saved.updatedAt)) : null,
    due ? h('div', { class: 'notice', style: { marginBottom: '10px' } }, 'Die Überprüfung dieser These ist fällig.') : null,
    h('div', { class: 'form' },
      h('label', { class: 'field' }, 'Warum halte ich die Position?',
        h('textarea', { value: d.thesis, placeholder: 'Geschäftsmodell, Burggraben, Wachstumstreiber, was der Markt unterschätzt …', oninput: (e) => { d.thesis = e.target.value; } })),
      h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Kill-Kriterien: Was müsste passieren, damit die These nicht mehr gilt?'), killList),
      h('div', { class: 'form-row' },
        h('label', { class: 'field' }, 'Geplante Haltedauer',
          h('select', { onchange: (e) => { d.horizon = e.target.value; } }, ['< 1 Jahr', '1–2 Jahre', '2–5 Jahre', '5+ Jahre'].map((x) => h('option', { selected: d.horizon === x }, x)))),
        h('label', { class: 'field' }, 'Nächste Überprüfung', h('input', { type: 'date', value: d.reviewDate, oninput: (e) => { d.reviewDate = e.target.value; } })),
        h('div', { class: 'field' }, h('span', { class: 'small mute' }, 'Überzeugung'),
          h('div', { class: 'stars', role: 'radiogroup', 'aria-label': 'Überzeugung' }, [1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', class: n <= d.conviction ? 'on' : '', 'aria-label': `${n} von 5`, 'aria-checked': String(n === d.conviction), role: 'radio', onclick: () => { d.conviction = n; ctx.rerender(); } }, '★'))))),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          const ok = await attempt(() => ctx.api.saveThesis(key, { ...d, kill: d.kill.filter(Boolean) }), 'These gespeichert');
          if (ok !== undefined) drafts.delete('thesis:' + key);
        } }, 'These speichern'),
        h('span', { class: 'mute small' }, 'Das Radar zeigt deine Kill-Kriterien neben gravierenden Meldungen an.'))));
}

function journalCard(s, ctx, key) {
  const entries = s.journal.filter((j) => j.key === key);
  const d = draft('journal:' + key, () => ({ text: '', kind: 'note' }));
  return card('Journal', null,
    h('div', { class: 'form', style: { marginBottom: '14px' } },
      h('textarea', { value: d.text, placeholder: 'Gedanken, Erwartungen, Gründe für Kauf oder Verkauf … Später siehst du, ob du richtig lagst.', 'aria-label': 'Journaleintrag', oninput: (e) => { d.text = e.target.value; } }),
      h('div', { class: 'actions' },
        h('select', { 'aria-label': 'Art', onchange: (e) => { d.kind = e.target.value; } }, [['note', 'Notiz'], ['review', 'Überprüfung'], ['decision', 'Entscheidung']].map(([v, l]) => h('option', { value: v, selected: d.kind === v }, l))),
        h('button', { class: 'btn', type: 'button', onclick: async () => {
          if (!d.text.trim()) return;
          const ok = await attempt(() => ctx.api.addJournal({ key, text: d.text, kind: d.kind }), 'Eintrag gespeichert');
          if (ok) drafts.delete('journal:' + key);
        } }, 'Eintragen'))),
    entries.length ? journalList(entries, ctx) : h('p', { class: 'mute small' }, 'Noch keine Einträge.'));
}

export function journalList(entries, ctx, names) {
  const KIND = { note: 'Notiz', review: 'Überprüfung', decision: 'Entscheidung' };
  return h('div', { class: 'journal' }, entries.map((j) => h('div', { class: 'entry ' + j.kind },
    h('div', { class: 'when' }, date(j.date), h('span', { class: 'tag' }, KIND[j.kind] || 'Notiz'), names && j.key ? h('button', { class: 'link small', type: 'button', onclick: () => ctx.go('position', j.key) }, names[j.key] || j.key) : null,
      h('button', { class: 'link small', type: 'button', style: { marginLeft: 'auto' }, onclick: async () => { if (await confirmBox('Eintrag löschen?', 'Der Journaleintrag wird gelöscht.', 'Löschen', true)) attempt(() => ctx.api.deleteJournal(j.id)); } }, 'Löschen')),
    h('p', null, j.text))));
}

export function txTable(list, B) {
  if (!list.length) return h('p', { class: 'mute' }, 'Keine Buchungen.');
  return h('div', { class: 'tablewrap' }, h('table', null,
    h('thead', null, h('tr', null, h('th', null, 'Datum'), h('th', null, 'Art'), h('th', { class: 'r' }, 'Stück'), h('th', { class: 'r' }, 'Kurs'), h('th', { class: 'r' }, 'Betrag'), h('th', { class: 'r' }, 'Gebühr'), h('th', { class: 'r' }, 'Steuer'))),
    h('tbody', null, list.map((t) => h('tr', null,
      h('td', null, date(t.date)), h('td', null, TYPE_NAMES[t.type] || t.type),
      h('td', { class: 'r' }, t.shares ? num(t.shares, 6) : ''), h('td', { class: 'r' }, t.price ? price(t.price, t.currency) : ''),
      h('td', { class: 'r' }, money(t.amount, t.currency)), h('td', { class: 'r' }, t.fee ? money(t.fee, t.currency) : ''),
      h('td', { class: 'r' }, t.tax ? money(t.tax, t.currency, { sign: t.tax < 0 }) : ''))))));
}

export async function symbolDialog(ctx, ins) {
  if (!ins) return;
  let results = [];
  const resBox = h('div', { class: 'searchres', hidden: true });
  const input = h('input', { type: 'search', value: ins.isin || ins.name, placeholder: 'ISIN, Name oder Ticker', 'aria-label': 'Suche' });
  const pick = await modal((close) => {
    const search = async () => {
      resBox.hidden = false;
      clear(resBox).append(h('div', { class: 'mute small', style: { padding: '8px' } }, 'Suche …'));
      results = (await attempt(() => ctx.api.searchSymbols(input.value))) || [];
      clear(resBox).append(...(results.length ? results.map((r) => h('button', { type: 'button', onclick: () => close(r.symbol) },
        h('span', null, h('b', null, r.symbol), ' ', r.name), h('span', { class: 'mute small' }, `${r.exchangeName || r.exchange} · ${r.quoteType}`)))
        : [h('div', { class: 'mute small', style: { padding: '8px' } }, 'Nichts gefunden.')]));
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
    setTimeout(search, 10);
    return [
      h('h2', null, 'Kurssymbol für ' + ins.name),
      h('p', { class: 'mute small' }, 'Kurse kommen von Yahoo Finance. Wähle die Börse, deren Kurs du sehen willst, zum Beispiel „.DE“ für Xetra in Euro.'),
      h('div', { class: 'actions' }, input, h('button', { class: 'btn', type: 'button', onclick: search }, 'Suchen')),
      resBox,
      h('footer', null,
        h('button', { class: 'btn', type: 'button', onclick: () => close(null) }, 'Ohne Kurs (zum Einstand bewerten)'),
        h('button', { class: 'btn', type: 'button', onclick: () => close(undefined) }, 'Abbrechen')),
    ];
  });
  if (pick === undefined) return;
  await attempt(() => ctx.api.setSymbol(ins.key, pick), pick ? `Kurssymbol ${pick} gesetzt` : 'Wird zum Einstand bewertet');
}

export async function domainDialog(ctx, ins) {
  if (!ins) return;
  const input = h('input', { type: 'text', value: ins.domain || '', placeholder: 'z. B. nvidia.com', 'aria-label': 'Website' });
  const v = await modal((close) => [
    h('h2', null, 'Logo für ' + ins.name),
    h('p', { class: 'mute small' }, 'Das Logo wird über die Website des Unternehmens geladen (Favicon). Leer lassen für Initialen.'),
    input,
    h('footer', null, h('button', { class: 'btn', type: 'button', onclick: () => close(undefined) }, 'Abbrechen'), h('button', { class: 'btn primary', type: 'button', onclick: () => close(input.value) }, 'Speichern')),
  ]);
  if (v !== undefined) await attempt(() => ctx.api.setInstrument(ins.key, { domain: v }), 'Gespeichert');
}
