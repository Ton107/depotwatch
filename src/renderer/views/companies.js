import { h, fill, icon } from '../lib/dom.js';
import { keysOf } from '../lib/api.js';
import { pct, cls, isNum, date } from '../lib/format.js';
import { card, logo, attempt, spinner, seg, modal, progress, toast } from '../lib/ui.js';
import { show, figure, plain, percent, limit } from '../lib/figures.js';
import { scatter, parts } from '../lib/finviz.js';
import { start, running, jobLine, marked, costText, auditLine } from '../lib/jobs.js';
import { securityPicker } from '../lib/picker.js';
import { depthPicker, currentDepth, depthHint } from '../lib/company/claude.js';
import { openCompany } from './company.js';

/** Columns: figure id, or a function of the row. Two sets, so the table stays readable. */
const SETS = {
  short: ['price', 'peForward', 'revenueGrowth', 'operatingMargin', 'roic', 'fcfYield', 'leverage', 'rank'],
  growth: ['revenueGrowth', 'revenueGrowthQ', 'revenueGrowth5', 'epsGrowth5', 'estGrowth', 'revision', 'grossMargin', 'operatingMargin', 'fcfMargin'],
  value: ['pe', 'peForward', 'evs', 'evebitda', 'pb', 'fcfYield', 'dividendYield', 'implied', 'fromHigh', 'target'],
  safety: ['leverage', 'interestCover', 'roic', 'roe', 'dilution', 'acquired', 'marketCap'],
};
const SET_NAMES = [['short', 'Überblick'], ['growth', 'Wachstum'], ['value', 'Bewertung'], ['safety', 'Sicherheit']];
const st = { data: null, at: 0, busy: false, error: '', sort: 'criteria', dir: -1, set: 'short', who: 'all', pick: new Set(), look: null, lookAt: 0, lookBusy: false, compare: null, tab: 'table' };
const clean = (e) => String(e?.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, '');

function load(ctx, s, force = false) {
  if (st.keys !== keysOf(s)) { st.keys = keysOf(s); st.at = 0; st.lookAt = 0; }
  if (st.busy || (!force && st.data && Date.now() - st.at < 60e3)) return;
  st.busy = true;
  ctx.api.companyTable().then((d) => { st.data = d; st.error = ''; }).catch((e) => { st.error = clean(e); }).finally(() => { st.busy = false; st.at = Date.now(); ctx.rerender(); });
}

export function resetTable() { st.at = 0; st.lookAt = 0; }

export function render(root, s, ctx) {
  const job = s.status.company;
  if (job && !job.running && job.at > st.at) st.at = 0;
  load(ctx, s);
  const d = st.data;
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Fundamental'), h('div', { class: 'grow' }),
    h('div', { class: 'co-find' }, securityPicker({ ctx, placeholder: 'Beliebige Aktie nachschlagen', onPick: async (it) => { const id = await attempt(() => ctx.api.companyLook({ symbol: it.symbol, name: it.name, isin: it.isin, assetClass: it.assetClass, domain: it.domain })); if (id) openCompany(ctx, { id, key: /^W:/.test(id) ? '' : id }); } }))));
  if (!d) { root.append(st.error ? h('div', { class: 'notice bad' }, st.error) : h('div', { class: 'card co-wait' }, spinner(), h('span', null, 'Zahlen werden zusammengestellt …'))); return; }
  if (!d.hasEodhd) root.append(h('div', { class: 'notice info' }, h('div', null, h('b', null, 'Ohne EODHD-Key kommen die Zahlen von der US-Börsenaufsicht und von Yahoo. '), 'Für deutsche und europäische Werte reichen sie nur wenige Jahre zurück. ', h('button', { class: 'link', type: 'button', onclick: () => ctx.go('settings') }, 'Key eintragen'))));
  if (!d.rows.length) { root.append(card(null, null, h('p', { class: 'mute' }, 'Sobald Aktien in deinem Depot oder auf der Watchlist sind, erscheinen sie hier mit allen Kennzahlen.'))); return; }

  root.append(h('div', { class: 'tabs', role: 'tablist' }, [['table', 'Aufstellung'], ['look', 'Durchblick'], ['depot', 'Depot-Prüfung']].map(([t, l]) => h('button', { type: 'button', role: 'tab', class: 'tab' + (st.tab === t ? ' on' : ''), 'aria-selected': String(st.tab === t), onclick: () => { st.tab = t; ctx.rerender(); } }, l))));
  if (st.tab === 'look') { lookPart(root, ctx); return; }
  if (st.tab === 'depot') { depotPart(root, ctx, d); return; }

  loading(root, ctx, d, job, d.rows);
  const rows = d.rows.filter((r) => st.who === 'all' || (st.who === 'depot' ? r.held : !r.held));
  table(root, ctx, d, rows);
  comparePart(root, s, ctx, d);
  const pts = rows.filter((r) => !r.missing).map((r) => ({ id: r.id, key: r.key, name: r.name, x: r.figures.peForward ?? r.figures.pe, y: r.figures.revenueGrowth, held: r.held })).filter((p) => p.x > 0 && p.x < 150);
  root.append(h('div', { class: 'co-two even' },
    card('Preis und Wachstum', null, scatter({ points: pts, xLabel: 'KGV auf erwartete Gewinne', yLabel: 'Umsatzwachstum', xf: (v) => plain(v, 0), yf: (v) => percent(v, 0), onPick: (p) => openCompany(ctx, p), height: 320, label: 'Aktien nach Bewertung und Wachstum' }),
      h('p', { class: 'mute small legend-inline' }, h('i', { class: 'k fill' }), 'im Depot', h('i', { class: 'k hollow' }), 'Watchlist', h('span', null, 'Links oben: viel Wachstum für wenig Geld.'))),
    criteriaCard(ctx, d)));
}

/** The table for the watchlist page: the same columns and sorting, only watched stocks. */
export function watchFigures(root, s, ctx) {
  const job = s.status.company;
  if (job && !job.running && job.at > st.at) st.at = 0;
  load(ctx, s);
  const d = st.data;
  if (!d) { root.append(st.error ? h('div', { class: 'notice bad' }, st.error) : h('div', { class: 'card co-wait' }, spinner(), h('span', null, 'Zahlen werden zusammengestellt …'))); return; }
  loading(root, ctx, d, job, d.rows.filter((r) => !r.held));
  table(root, ctx, d, d.rows.filter((r) => !r.held), true);
}

function loading(root, ctx, d, job, rows) {
  const missing = rows.filter((r) => r.missing).length;
  if (job?.running) root.append(h('div', { class: 'card co-load' }, h('div', { class: 'split' }, h('b', null, 'Geschäftszahlen werden geladen'), h('span', { class: 'num mute' }, `${job.done} von ${job.total}`)), progress(job.total ? (job.done / job.total) * 100 : 0)));
  else if (missing) root.append(h('div', { class: 'notice info' }, h('div', { class: 'grow' }, `Für ${missing} ${missing === 1 ? 'Aktie' : 'Aktien'} sind noch keine Zahlen geladen.`, job?.failed?.length ? h('div', { class: 'small mute' }, job.failed.slice(0, 4).map((f) => `${f.name}: ${f.msg}`).join(' · ')) : null), h('button', { class: 'btn small primary', type: 'button', onclick: () => attempt(() => ctx.api.companyLoadAll({})) }, 'Alle laden')));
}

const val = (r, k) => (k === 'name' ? r.name.toLowerCase() : k === 'weight' ? r.weight ?? -1 : k === 'check' ? (r.check?.total ? r.check.good / r.check.total : undefined) : k === 'criteria' ? (r.criteria?.known ? r.criteria.pass / r.criteria.known : undefined) : k === 'dayPct' ? r.dayPct : r.figures?.[k]);

function table(root, ctx, d, rows, plainHead = false) {
  const cols = SETS[st.set];
  const sorted = [...rows].sort((a, b) => { const x = val(a, st.sort), y = val(b, st.sort); if (x === undefined || y === undefined) return x === undefined ? (y === undefined ? 0 : 1) : -1; return (x > y ? 1 : x < y ? -1 : 0) * st.dir; });
  // best and worst of every column, if there are enough companies to compare
  const place = {};
  for (const k of cols) { const f = figure(k); if (!f.dir) continue; const v = rows.map((r) => (k === 'leverage' && r.figures?.[k] < 0 ? 0 : r.figures?.[k])).filter(isNum).sort((a, b) => (a - b) * f.dir); if (v.length >= 5) place[k] = [v[Math.floor(v.length * 0.2)], v[Math.ceil(v.length * 0.8) - 1], f.dir]; }
  const tone = (k, v) => { const p = place[k]; if (!p || !isNum(v)) return ''; if (k === 'leverage' && v < 0) return ' hi'; return (v - p[1]) * p[2] >= 0 ? ' hi' : (v - p[0]) * p[2] <= 0 ? ' lo' : ''; };
  const head = (k, label, title, right = true) => h('th', { class: right ? 'r' : '', 'aria-sort': st.sort === k ? (st.dir > 0 ? 'ascending' : 'descending') : null }, h('button', { type: 'button', class: 'th', title: title || label, onclick: () => { if (st.sort === k) st.dir *= -1; else { st.sort = k; st.dir = k === 'name' ? 1 : figure(k).dir === -1 ? 1 : -1; } ctx.rerender(); } }, label, st.sort === k ? (st.dir > 0 ? ' ↑' : ' ↓') : ''));
  root.append(h('section', { class: 'card flush' }, h('header', null,
    plainHead ? null : seg([['all', 'Alle'], ['depot', 'Depot'], ['watch', 'Watchlist']], st.who, (v) => { st.who = v; ctx.rerender(); }, 'Auswahl'), seg(SET_NAMES, st.set, (v) => { st.set = v; ctx.rerender(); }, 'Spalten'), h('div', { class: 'grow' }),
    h('button', { class: 'btn small', type: 'button', title: 'Alle Zahlen neu laden', onclick: () => attempt(() => ctx.api.companyLoadAll({ force: true })) }, icon('refresh'), 'Alle neu laden')),
  h('div', { class: 'tablewrap' }, h('table', { class: 'cmp' },
    h('thead', null, h('tr', null, h('th', { class: 'ck' }, ''), head('name', 'Aktie', 'Name', false), head('criteria', 'Kriterien', 'Wie viele deiner Kriterien erfüllt sind'), head('check', 'Check', 'Fundamental-Check: Regeln mit „gut“'), cols.map((k) => head(k, figure(k).short, figure(k).label)))),
    h('tbody', null, sorted.map((r) => h('tr', { class: 'click', onclick: (e) => { if (!e.target.closest('input,button,label')) openCompany(ctx, r); } },
      h('td', { class: 'ck' }, r.missing || plainHead ? null : h('input', { type: 'checkbox', checked: st.pick.has(r.id), 'aria-label': `${r.name} vergleichen`, onchange: (e) => { if (e.target.checked && st.pick.size >= 4) { e.target.checked = false; toast('Höchstens vier Aktien auf einmal.'); return; } if (e.target.checked) st.pick.add(r.id); else st.pick.delete(r.id); ctx.rerender(); } })),
      h('td', null, h('div', { class: 'namecell' }, logo(r), h('div', null, h('button', { class: 'link name', type: 'button', onclick: () => openCompany(ctx, r) }, h('b', null, r.name)), h('span', { class: 'sub' }, r.held ? (isNum(r.weight) ? pct(r.weight, { sign: false, decimals: 1 }) : 'Depot') : 'Watchlist', r.analysed ? h('span', { class: 'ai', title: `Analyse von Claude vom ${date(new Date(r.analysed).toISOString())}` }, 'Claude') : '')))),
      r.missing ? h('td', { colspan: cols.length + 2, class: 'mute small' }, r.error || 'noch nicht geladen') : [
        h('td', { class: 'r', title: r.criteria.failed.length ? 'Nicht erfüllt: ' + r.criteria.failed.join(', ') : 'Alle erfüllt' }, h('span', { class: 'dots' }, Array.from({ length: r.criteria.known }, (_, i) => h('i', { class: i < r.criteria.pass ? 'on' : '' }))), h('span', { class: 'sub num' }, `${r.criteria.pass} von ${r.criteria.known}`)),
        h('td', { class: 'r' }, h('span', { class: 'mini-check', title: r.check.sections.map((x) => `${x.label}: ${{ good: 'gut', neutral: 'mittel', warn: 'Achtung', bad: 'schwach' }[x.status]}`).join('\n') }, r.check.sections.map((x) => h('i', { class: x.status }))), h('span', { class: 'sub num' }, `${r.check.good} von ${r.check.total}`)),
        cols.map((k) => h('td', { class: 'r num' + tone(k, r.figures[k]) }, k === 'price' ? [show(k, r.figures[k], { quote: r.quote }), h('span', { class: 'sub ' + cls(r.dayPct) }, pct(r.dayPct))] : k === 'leverage' && r.figures.leverage < 0 ? 'Nettokasse' : show(k, r.figures[k], { currency: r.currency, quote: r.quote })))]))))),
  h('p', { class: 'mute small co-tfoot' }, `Ein Klick auf eine Aktie öffnet alle Zahlen. Grün und rot sind die besten und schwächsten Werte jeder Spalte.${plainHead ? ' Zum Vergleichen geh auf die Seite Fundamental.' : ' Hake zwei bis vier Aktien an, um sie zu vergleichen.'}`)));
}

// ------------------------------------------------------------------ comparison
function comparePart(root, s, ctx, d) {
  const ids = [...st.pick].filter((i) => d.rows.some((r) => r.id === i && !r.missing));
  if (ids.length < 2) return;
  const rows = ids.map((i) => d.rows.find((r) => r.id === i)), keys = [...new Set([...SETS.short, ...SETS.growth, ...SETS.value, ...SETS.safety])].filter((k) => !['price', 'marketCap'].includes(k) && rows.some((r) => isNum(r.figures[k])));
  const jid = `vergleich|${[...ids].sort().join('+')}`, key = [...ids].sort().join('+'), res = [st.compare, ...(d.compares || [])].find((c) => c?.key === key) || null;
  const best = (k) => { const f = figure(k), v = rows.map((r) => r.figures[k]).filter(isNum); return f.dir && v.length > 1 ? (f.dir > 0 ? Math.max(...v) : Math.min(...v)) : undefined; };
  root.append(card(`Vergleich: ${rows.map((r) => r.name).join(', ')}`, h('span', { class: 'actions' }, d.hasClaude ? depthPicker(() => ctx.rerender()) : null,
    d.hasClaude ? h('button', { class: 'btn small primary', type: 'button', disabled: running(jid), title: depthHint(), onclick: () => { start(jid, () => ctx.api.companyCompare(ids, { depth: currentDepth() }), (r) => { if (r) st.compare = r; ctx.rerender(); }); ctx.rerender(); } }, 'Claude vergleichen lassen') : null,
    h('button', { class: 'btn small', type: 'button', onclick: () => { st.pick.clear(); ctx.rerender(); } }, 'Schließen')),
  jobLine(jid),
  res ? h('div', { class: 'an-box' }, h('p', { class: 'an-lead' }, marked(res.answer.kurzfazit, res.audit?.marks?.kurzfazit)),
    res.answer.zeilen?.length ? h('div', { class: 'rows' }, res.answer.zeilen.map((z, i) => h('div', { class: 'row3 wide' }, h('b', null, z.thema), h('span', null, marked(z.text, res.audit?.marks?.[`zeilen.${i}.text`])), h('span', { class: 'tag ' + (z.vorn && z.vorn !== 'gleichauf' ? 'good' : '') }, z.vorn && z.vorn !== 'gleichauf' ? `vorn: ${z.vorn}` : 'gleichauf')))) : null,
    res.answer.profile?.length ? h('div', { class: 'an-two' }, res.answer.profile.map((x, i) => h('section', { class: 'an' }, h('h3', null, x.name), h('p', null, h('b', null, 'Passt, wenn: '), marked(x.passt, res.audit?.marks?.[`profile.${i}.passt`])), h('p', null, h('b', null, 'Größtes Risiko: '), marked(x.risiko, res.audit?.marks?.[`profile.${i}.risiko`]))))) : null,
    res.answer.fragen?.length ? h('section', { class: 'an' }, h('h3', null, 'Fragen, die die Entscheidung klären'), h('ul', { class: 'an-list' }, res.answer.fragen.map((q) => h('li', null, q)))) : null,
    h('p', { class: 'mute small' }, [new Date(res.at).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), costText(res.cost)].filter(Boolean).join(' · '))) : null,
  h('div', { class: 'tablewrap' }, h('table', { class: 'cmp2' }, h('thead', null, h('tr', null, h('th', null, ''), rows.map((r) => h('th', { class: 'r' }, r.name)))),
    h('tbody', null, keys.map((k) => { const b = best(k); return h('tr', null, h('td', null, figure(k).label), rows.map((r) => h('td', { class: 'r num' + (b !== undefined && r.figures[k] === b ? ' strong' : '') }, b !== undefined && r.figures[k] === b ? h('span', { class: 'win', title: 'bester Wert' }, '● ') : null, k === 'leverage' && r.figures[k] < 0 ? 'Nettokasse' : show(k, r.figures[k], { currency: r.currency, quote: r.quote })))); }))))));
}

// ------------------------------------------------------------------ own criteria
function criteriaCard(ctx, d) {
  const c = d.criteria;
  return card('Deine Kriterien', h('button', { class: 'btn small', type: 'button', onclick: () => criteriaModal(ctx, c) }, 'Bearbeiten'),
    h('ul', { class: 'crit' }, c.list.map((x) => { const known = d.rows.filter((r) => isNum(r.figures?.[x.figure])), okN = known.filter((r) => (x.op === '>=' ? r.figures[x.figure] >= x.value : r.figures[x.figure] <= x.value)).length; return h('li', { class: 'nomark' }, h('span', null, figure(x.figure).label), h('span', { class: 'num' }, `${okN} von ${known.length}`), h('small', { class: 'mute' }, limit(x))); })),
    h('p', { class: 'mute small co-foot' }, c.own ? 'Deine eigenen Schwellen. Sie gelten für die Aufstellung, jede Unternehmensseite und die Ideensuche.' : 'Vorschlag für: fundamental stark, wächst aus eigener Kraft, abverkauft. Passe ihn an deinen Stil an.'));
}

async function criteriaModal(ctx, c) {
  let list = c.list.map((x) => ({ ...x }));
  await modal((close) => {
    const box = h('div', { class: 'crit-edit' });
    const draw = () => fill(box, list.map((x, i) => h('div', { class: 'crit-row' },
      h('select', { 'aria-label': 'Kennzahl', onchange: (e) => { x.figure = e.target.value; draw(); } }, c.figures.map((f) => h('option', { value: f.id, selected: f.id === x.figure }, f.label))),
      h('select', { 'aria-label': 'Richtung', onchange: (e) => { x.op = e.target.value; } }, h('option', { value: '>=', selected: x.op === '>=' }, 'mindestens'), h('option', { value: '<=', selected: x.op === '<=' }, 'höchstens')),
      h('input', { type: 'number', step: 'any', value: x.value, 'aria-label': 'Wert', oninput: (e) => { x.value = Number(e.target.value); } }), h('span', { class: 'mute small' }, { '%': '%', x: '', rank: 'von 100' }[figure(x.figure).unit] || ''),
      h('button', { class: 'link small', type: 'button', onclick: () => { list.splice(i, 1); draw(); } }, 'Entfernen'))),
    list.length < 14 ? h('div', null, h('button', { class: 'btn small', type: 'button', onclick: () => { list.push({ figure: 'pe', op: '<=', value: 25 }); draw(); } }, '+ Kriterium')) : null);
    draw();
    return [h('h2', null, 'Was eine Aktie für dich mitbringen muss'), h('p', { class: 'mute small' }, 'Jede Aktie wird gegen diese Liste geprüft. „Bewertung gegen die eigene Geschichte“ sagt, in wie vielen Prozent der Monate die Aktie günstiger war: unter 50 heißt günstiger als meistens.'), box,
      h('footer', null, c.own ? h('button', { class: 'btn', type: 'button', onclick: async () => { if (await attempt(() => ctx.api.setCriteria(null), 'Vorschlag wieder aktiv')) { st.at = 0; close(true); ctx.rerender(); } } }, 'Vorschlag nutzen') : null,
        h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Abbrechen'), h('button', { class: 'btn primary', type: 'button', onclick: async () => { if (await attempt(() => ctx.api.setCriteria(list.filter((x) => isNum(x.value))), 'Kriterien gespeichert')) { st.at = 0; close(true); ctx.rerender(); } } }, 'Speichern'))];
  }, { wide: true });
}

// ------------------------------------------------------------------ what is really in the depot
function lookPart(root, ctx) {
  if (!st.lookBusy && (!st.look || Date.now() - st.lookAt > 10 * 60e3)) { st.lookBusy = true; ctx.api.lookThrough().then((x) => { st.look = x; }).catch((e) => { st.look = { error: clean(e) }; }).finally(() => { st.lookBusy = false; st.lookAt = Date.now(); ctx.rerender(); }); }
  const x = st.look;
  if (!x) { root.append(h('div', { class: 'card co-wait' }, spinner(), h('span', null, 'Fonds werden aufgeschlüsselt …'))); return; }
  if (x.error) { root.append(h('div', { class: 'notice bad' }, x.error)); return; }
  const max = Math.max(...x.stocks.map((r) => r.total), 1);
  root.append(card('Was du wirklich hältst', h('span', { class: 'mute small' }, 'direkt und über deine Fonds, in Prozent des Depots'),
    x.open.length ? h('p', { class: 'small warn-t' }, `Nicht aufgeschlüsselt: ${x.open.map((o) => `${o.name} (${percent(o.weight)})`).join(', ')}. ${x.open[0].error}`) : null,
    h('div', { class: 'look' }, x.stocks.slice(0, 20).map((r) => h('div', { class: 'look-r' }, r.id ? h('button', { class: 'link name', type: 'button', onclick: () => openCompany(ctx, { id: r.id, key: /^W:/.test(r.id) ? '' : r.id }) }, r.name) : h('span', null, r.name),
      h('span', { class: 'lb', title: `direkt ${percent(r.direct, 2)}, über Fonds ${percent(r.via, 2)}` }, h('i', { class: 'd', style: { width: `${(r.direct / max) * 100}%` } }), h('i', { class: 'v', style: { width: `${(r.via / max) * 100}%` } })), h('b', { class: 'num' }, percent(r.total, r.total < 1 ? 2 : 1))))),
    h('p', { class: 'mute small legend-inline' }, h('i', { class: 'k box d' }), 'direkt', h('i', { class: 'k box v' }), 'über Fonds')),
  h('div', { class: 'co-two even' }, x.sectors.length ? card('Branchen', null, parts({ rows: x.sectors.slice(0, 11).map((r) => ({ name: r.name, pct: r.pct, muted: r.name === 'Unbekannt' })) })) : null, x.regions.length ? card('Regionen', null, parts({ rows: x.regions.slice(0, 11).map((r) => ({ name: r.name, pct: r.pct, muted: r.name === 'Unbekannt' })) })) : null));
}

// ------------------------------------------------------------------ Claude checks the whole depot
function depotPart(root, ctx, d) {
  const r = st.depot || d.depot, jid = 'depot';
  root.append(card('Depot-Prüfung mit Claude', d.hasClaude ? depthPicker(() => ctx.rerender()) : null,
    h('p', { class: 'small' }, 'Claude bekommt alle Positionen mit Gewicht, Geschäftszahlen, deinen Thesen und Kill-Kriterien, den Inhalt deiner Fonds und die Lage bei Zinsen und Märkten. Es sucht Klumpen, Widersprüche und Lücken. Beträge und Stückzahlen bleiben auf deinem Mac.'),
    d.hasClaude ? h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', disabled: running(jid), onclick: () => { start(jid, () => ctx.api.depotCheck({ depth: currentDepth() }), (x) => { if (x) st.depot = x; ctx.rerender(); }); ctx.rerender(); } }, r ? 'Neu prüfen' : 'Depot prüfen'), h('span', { class: 'mute small' }, depthHint())) : h('button', { class: 'btn', type: 'button', onclick: () => ctx.go('settings') }, 'Claude-Key eintragen'),
    jobLine(jid)));
  if (!r) return;
  const a = r.answer, M = r.audit?.marks || {}, t = (p, x) => marked(x, M[p]);
  const list = (k, items) => (items?.length ? h('ul', { class: 'an-list' }, items.map((x, i) => (typeof x === 'string' ? h('li', null, t(`${k}.${i}`, x)) : h('li', null, h('b', null, x.titel || x.punkt || x.name), ' ', t(`${k}.${i}.text`, x.text || x.grund || ''))))) : null);
  const block = (title, body) => (body ? h('section', { class: 'an' }, h('h3', null, title), body) : null);
  root.append(h('article', { class: 'card report' }, h('header', { class: 'report-h' }, h('div', null, h('h2', null, `Prüfung vom ${new Date(r.at).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`), h('p', { class: 'mute small' }, costText(r.cost)))),
    h('p', { class: 'an-lead' }, t('kurzfazit', a.kurzfazit)),
    auditLine(r.audit),
    a.positionen?.length ? block('Position für Position', h('div', { class: 'rows' }, a.positionen.map((p, i) => h('div', { class: 'row3' }, h('span', { class: 'tag ' + ({ ruhig: 'good', prüfen: 'warn', handeln: 'bad' }[p.ampel] || '') }, p.ampel), h('span', null, h('b', null, p.name), h('span', { class: 'sub small' }, t(`positionen.${i}.grund`, p.grund))), h('span'))))) : null,
    block('Klumpen, die man einzeln nicht sieht', list('klumpen', a.klumpen)),
    a.umfeld ? block('Was Zinsen und Konjunktur bedeuten', h('p', null, t('umfeld', a.umfeld))) : null,
    h('div', { class: 'an-two' }, block('Widersprüche', list('widersprueche', a.widersprueche)), block('Nächste Prüfschritte', a.naechste?.length ? h('ol', { class: 'an-list' }, a.naechste.map((x, i) => h('li', null, t(`naechste.${i}`, x)))) : null)),
    block('Was offen bleibt', list('luecken', a.luecken)),
    h('p', { class: 'mute small' }, 'Claude kann sich irren. Das ist keine Anlageberatung.')));
}
