import { h, icon } from '../lib/dom.js';
import { keysOf } from '../lib/api.js';
import { isNum, date } from '../lib/format.js';
import { card, spinner } from '../lib/ui.js';
import { plain } from '../lib/figures.js';
import { curve, band, spark } from '../lib/finviz.js';
import { mark } from '../lib/company/overview.js';
import { depthPicker, currentDepth, depthHint } from '../lib/company/claude.js';
import { start, running, jobLine, marked, costText, auditLine } from '../lib/jobs.js';

const st = { data: null, at: 0, busy: false, error: '', open: '' };
const clean = (e) => String(e?.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, '');
const load = (ctx, force) => { st.busy = true; ctx.api.macro({ force }).then((d) => { st.data = d; st.error = ''; }).catch((e) => { st.error = clean(e); }).finally(() => { st.busy = false; st.at = Date.now(); ctx.rerender(); }); if (force) ctx.rerender(); };
const val = (t) => `${plain(t.now, t.dec)}${t.unit === '%' ? ' %' : t.unit === 'pp' ? ' Pkt.' : t.unit ? ' ' + t.unit : ''}`;
const chg = (t, v) => (isNum(v) ? `${v > 0 ? '+' : ''}${plain(v, t.kind === '%' ? 1 : t.dec)}${t.kind === '%' ? ' %' : t.kind === 'pp' ? ' Pkt.' : ''}` : '–');

export function render(root, s, ctx) {
  if (st.keys !== keysOf(s)) { st.keys = keysOf(s); st.at = 0; }
  if (!st.busy && (!st.data || Date.now() - st.at > 10 * 60e3)) load(ctx, false);
  const d = st.data;
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Makro'), h('div', { class: 'grow' }), h('button', { class: 'btn small', type: 'button', disabled: st.busy, onclick: () => load(ctx, true) }, st.busy ? spinner() : icon('refresh'), 'Aktualisieren')));
  if (!d) { root.append(st.error ? h('div', { class: 'notice bad' }, st.error) : h('div', { class: 'card co-wait' }, spinner(), h('span', null, 'Zinsen und Märkte werden geladen …'))); return; }
  if (!d.hasEodhd) root.append(h('div', { class: 'notice info' }, h('div', null, 'Mit deinem EODHD-Key kommen die ganze Zinskurve, Realzinsen, Leitzinsen und der Stress am Geld- und Kreditmarkt dazu. ', h('button', { class: 'link', type: 'button', onclick: () => ctx.go('settings') }, 'Key eintragen'))));
  if (d.regime?.length) root.append(card('Lage in Kürze', null, h('ul', { class: 'crit' }, d.regime.map((r) => h('li', { class: 'wide' }, mark(r.tone === 'warn' ? 'warn' : r.tone === 'good' ? 'good' : 'neutral', r.tone === 'warn' ? 'Gegenwind' : r.tone === 'good' ? 'Rückenwind' : 'neutral'), h('span', null, r.text))))));
  root.append(h('div', { class: 'tiles macro' }, d.tiles.map((t) => h('button', { type: 'button', class: 'tile' + (st.open === t.id ? ' on' : ''), 'aria-pressed': String(st.open === t.id), title: t.hint, onclick: () => { st.open = st.open === t.id ? '' : t.id; ctx.rerender(); } },
    h('span', { class: 'tl' }, t.label), h('b', { class: 'num' }, val(t)), h('span', { class: 'ts num' }, `3 Monate ${chg(t, t.quarter)}`), spark(t.points.slice(-60).map((p) => p[1]), { width: 160, height: 26, wide: true })))));
  const T = d.tiles.find((t) => t.id === st.open);
  if (T) root.append(card(T.label, h('span', { class: 'mute small' }, `Stand ${date(T.day)}`), h('p', { class: 'small' }, T.hint, isNum(T.place) ? ` Der heutige Wert liegt höher als an ${T.place} % der Tage der letzten drei Jahre.` : ''),
    band({ points: T.points, fmt: (v, whole) => `${plain(v, whole && T.dec < 3 ? 0 : T.dec)}${T.unit === '%' ? ' %' : T.unit === '$' ? ' $' : ''}`, name: T.label, full: true, height: 230, label: T.label }),
    h('p', { class: 'mute small' }, `Veränderung: ein Monat ${chg(T, T.month)}, drei Monate ${chg(T, T.quarter)}, ein Jahr ${chg(T, T.year)}`)));
  if (d.curve?.length) root.append(card('US-Zinskurve', null, curve({ rows: d.curve, height: 260, label: 'US-Zinskurve' }), h('p', { class: 'mute small' }, 'Rendite von US-Staatsanleihen nach Laufzeit. Steigt die Linie nach rechts, verlangen Anleger für lange Laufzeiten mehr: der Normalfall. Fällt sie, rechnet der Markt mit sinkenden Zinsen.')));
  if (d.bonds?.length) root.append(bondCard(d.bonds));
  if (d.problems?.length) root.append(h('p', { class: 'mute small' }, `Gerade nicht verfügbar: ${d.problems.map((p) => p.label).join(', ')}.`));
  briefing(root, ctx, d);
}

/** Yields of six countries side by side; the small line is the ten-year yield of the last three years. */
function bondCard(rows) {
  const y = (x) => h('td', { class: 'num r' }, x ? `${plain(x.now, 2)} %` : '–'), c = (x) => h('td', { class: 'num r mute' }, x && isNum(x.quarter) ? `${x.quarter > 0 ? '+' : ''}${plain(x.quarter, 2)}` : '–');
  return card('Staatsanleihen weltweit', null, h('div', { class: 'tablewrap' }, h('table', { class: 'bonds' },
    h('thead', null, h('tr', null, h('th', null, 'Land'), h('th', { class: 'r' }, '2 Jahre'), h('th', { class: 'r' }, '10 Jahre'), h('th', { class: 'r' }, '3 Monate'), h('th', { class: 'r' }, '30 Jahre'), h('th', { class: 'r' }, '3 Monate'), h('th', { class: 'r' }, 'gegen Bund'), h('th', null, `10 Jahre seit ${new Date(rows[0].points[0]?.[0] || Date.now()).getFullYear()}`))),
    h('tbody', null, rows.map((r) => h('tr', null, h('th', { scope: 'row' }, r.name), y(r.y2), y(r.y10), c(r.y10), y(r.y30), c(r.y30), h('td', { class: 'num r' }, isNum(r.spread) ? `${r.spread > 0 ? '+' : ''}${plain(r.spread, 2)}` : '–'), h('td', null, spark(r.points.filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 70)) === 0 || i === a.length - 1).map((p) => p[1]), { width: 130, height: 28 }))))))),
    h('p', { class: 'mute small' }, 'Renditen im Jahr, Veränderungen und Abstände in Prozentpunkten. Steigen die Renditen in Japan oder Europa, kann Geld aus US-Anleihen abfließen. Ein wachsender Abstand Italiens zum Bund zeigt Stress im Euroraum.'));
}

function briefing(root, ctx, d) {
  const r = st.brief || d.briefing, jid = 'makro';
  root.append(card('Macro Briefing von Claude', d.hasClaude ? depthPicker(() => ctx.rerender()) : null,
    h('p', { class: 'small' }, 'Claude bekommt alle Werte dieser Seite, die letzten Konjunkturdaten mit ihrer Überraschung, die nächsten wichtigen Termine und dein Depot in Prozent.'),
    d.hasClaude ? h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', disabled: running(jid), onclick: () => { start(jid, () => ctx.api.macroBrief({ depth: currentDepth() }), (x) => { if (x) st.brief = x; ctx.rerender(); }); ctx.rerender(); } }, r ? 'Neues Briefing' : 'Briefing schreiben'), h('span', { class: 'mute small' }, depthHint())) : h('button', { class: 'btn', type: 'button', onclick: () => ctx.go('settings') }, 'Claude-Key eintragen'), jobLine(jid)));
  if (!r) return;
  const a = r.answer, M = r.audit?.marks || {}, t = (p, x) => marked(x, M[p]);
  const block = (title, ...body) => (body.flat().some(Boolean) ? h('section', { class: 'an' }, h('h3', null, title), ...body) : null);
  root.append(h('article', { class: 'card report' }, h('header', { class: 'report-h' }, h('div', null, h('h2', null, a.regime || 'Macro Briefing'), h('p', { class: 'mute small' }, [new Date(r.at).toLocaleString('de-DE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }), costText(r.cost)].filter(Boolean).join(' · ')))),
    h('p', { class: 'an-lead' }, t('kurzfazit', a.kurzfazit)),
    auditLine(r.audit),
    block('Was die Märkte treibt', a.treiber?.length ? h('ul', { class: 'an-list' }, a.treiber.map((x, i) => h('li', null, h('b', null, x.titel), ' ', t(`treiber.${i}.text`, x.text)))) : null),
    a.szenarien?.length ? block('Szenarien für die nächsten Monate', h('div', { class: 'an-three' }, a.szenarien.map((x, i) => h('div', { class: 'scn' }, h('div', { class: 'split' }, h('b', null, x.name), h('span', { class: 'tag' }, x.wahrscheinlich)), h('p', { class: 'small' }, h('b', null, 'Auslöser: '), t(`szenarien.${i}.ausloeser`, x.ausloeser)), h('p', { class: 'small' }, h('b', null, 'Folgen: '), t(`szenarien.${i}.folgen`, x.folgen)))))) : null,
    a.depot ? block('Was das für dein Depot heißt', h('p', null, t('depot', a.depot))) : null,
    h('div', { class: 'an-two' }, a.beobachten?.length ? block('Worauf du achten solltest', h('ul', { class: 'an-list' }, a.beobachten.map((x) => h('li', null, x.was, x.wann ? h('span', { class: 'mute small' }, ` (${x.wann})`) : null)))) : null, a.luecken?.length ? block('Was offen bleibt', h('ul', { class: 'an-list' }, a.luecken.map((x) => h('li', null, x)))) : null),
    h('p', { class: 'mute small' }, 'Claude kann sich irren. Das ist keine Anlageberatung.')));
}
