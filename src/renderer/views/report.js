import { h, clear, add } from '../lib/dom.js';
import { money, pct, cls, date } from '../lib/format.js';
import { attempt, spinner, riskBadge, RISK_NAMES } from '../lib/ui.js';
import { lineChart } from '../lib/chart.js';

const cache = new Map();

export function render(root, s, ctx) {
  const years = Object.keys(s.tax || {}).sort().reverse();
  const year = ctx.route.key || years[0] || String(new Date().getFullYear());
  root.classList.add('report');
  if (!ctx.print) {
    root.append(h('div', { class: 'page-head no-print' }, h('h1', null, 'Jahresbericht'), h('div', { class: 'grow' }),
      h('select', { style: { width: 'auto' }, 'aria-label': 'Jahr', onchange: (e) => ctx.go('report', e.target.value) }, (years.length ? years : [year]).map((y) => h('option', { value: y, selected: y === year }, y))),
      h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        if (ctx.api.demo) { window.print(); return; }
        const f = await attempt(() => ctx.api.exportReport(year));
        if (f) ctx.toast('PDF gespeichert: ' + f);
      } }, ctx.api.demo ? 'Drucken' : 'Als PDF speichern')));
  }
  const box = h('div', { class: 'report-body' });
  root.append(box);
  const hit = cache.get(year);
  if (hit && Date.now() - hit.at < 5 * 60e3) draw(box, hit.data, s, ctx);
  else {
    box.append(h('p', { class: 'mute' }, spinner(), ' Bericht wird erstellt …'));
    ctx.api.reportData(year).then((d) => { cache.set(year, { at: Date.now(), data: d }); clear(box); draw(box, d, s, ctx); })
      .catch((e) => { clear(box).append(h('div', { class: 'notice bad' }, String(e?.message || e))); if (ctx.print) ctx.api.reportReady(); });
  }
}

function draw(box, d, s, ctx) {
  const B = d.base;
  const inc = d.income || {};
  const realized = inc.realized ? Object.values(inc.realized).reduce((a, v) => a + v, 0) : 0;
  const chartBox = h('div', { class: 'chartbox', style: { height: '220px' } });
  add(box,
    h('header', { class: 'report-head' }, h('div', null, h('div', { class: 'mute small' }, 'Depotwatch'), h('h1', null, `Jahresbericht ${d.year}`)), h('div', { class: 'mute small' }, `erstellt am ${date(d.generated)}`)),
    d.hasData ? h('div', { class: 'report-kpis' },
      fig('Depotwert Jahresende', money(d.endValue, B)),
      fig('Depotwert Jahresbeginn', d.startValue ? money(d.startValue, B) : '–'),
      fig('Rendite (zeitgewichtet)', pct(d.twr), cls(d.twr)),
      fig(d.benchName ? `${d.benchName}` : 'Vergleichsindex', Number.isFinite(d.benchTwr) ? pct(d.benchTwr) : '–', cls(d.benchTwr)),
      fig('Wertzuwachs', money(d.gain, B, { sign: true }), cls(d.gain)),
      fig('Netto eingezahlt', money(d.flows, B, { sign: true }))) : h('p', { class: 'mute' }, 'Für dieses Jahr gibt es noch keine Kurshistorie.'),
    d.points?.length ? h('section', null, h('h2', null, 'Depotwert im Jahresverlauf'), chartBox) : null,
    inc ? h('section', { class: 'report-grid' },
      h('div', null, h('h2', null, 'Erträge und Kosten'), h('dl', { class: 'stat-list' },
        h('dt', null, 'Realisierte Gewinne (FIFO)'), h('dd', { class: cls(realized) }, money(realized, B, { sign: true })),
        h('dt', null, 'Dividenden'), h('dd', null, money(inc.dividends || 0, B)),
        h('dt', null, 'Zinsen'), h('dd', null, money(inc.interest || 0, B)),
        h('dt', null, 'Gebühren'), h('dd', null, money(inc.fees || 0, B)),
        h('dt', null, 'Käufe / Verkäufe'), h('dd', null, `${money(inc.buys || 0, B, { decimals: 0 })} / ${money(inc.sells || 0, B, { decimals: 0 })}`),
        h('dt', null, 'Trades'), h('dd', null, String(d.trades)))),
      d.tax ? h('div', null, h('h2', null, 'Steuern (Schätzung)'), h('dl', { class: 'stat-list' },
        h('dt', null, 'Steuerpflichtige Erträge'), h('dd', null, money(d.tax.taxable, B)),
        h('dt', null, 'Sparerpauschbetrag genutzt'), h('dd', null, `${money(d.tax.usedAllowance, B, { decimals: 0 })} von ${money(d.tax.allowance, B, { decimals: 0 })}`),
        h('dt', null, 'Geschätzte Steuer'), h('dd', null, money(d.tax.estimate, B)),
        h('dt', null, 'Laut Broker einbehalten'), h('dd', null, money(d.tax.withheld, B))),
        h('p', { class: 'mute small' }, 'Schätzung, keine Steuerberatung. Maßgeblich ist die Steuerbescheinigung des Brokers.')) : null) : null,
    h('section', { class: 'report-grid' },
      h('div', null, h('h2', null, 'Aufteilung nach Risikoklassen'), h('table', null, h('tbody', null, (d.allocation || []).map((c) => h('tr', null, h('td', null, riskBadge(c.cls)), h('td', { class: 'r' }, pct(c.pct, { sign: false, decimals: 1 })), h('td', { class: 'r mute' }, `Ziel ${pct(c.target, { sign: false, decimals: 0 })}`)))))),
      h('div', null, h('h2', null, 'Disziplin'), h('dl', { class: 'stat-list' },
        h('dt', null, 'Positionen mit These'), h('dd', null, `${d.positions.filter((p) => p.thesis).length} von ${d.positions.length}`),
        h('dt', null, 'Journaleinträge'), h('dd', null, String(d.journal.total)),
        h('dt', null, 'davon Entscheidungen'), h('dd', null, String(d.journal.decisions)),
        h('dt', null, 'davon Überprüfungen'), h('dd', null, String(d.journal.reviews))))),
    d.positions.length ? h('section', null, h('h2', null, 'Positionen heute'), h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Position'), h('th', null, 'Klasse'), h('th', { class: 'r' }, 'Gewicht'), h('th', { class: 'r' }, 'Seit Kauf'), h('th', { class: 'r' }, 'Wert'))),
      h('tbody', null, d.positions.map((p) => h('tr', null, h('td', null, p.name), h('td', null, `${p.cls} ${RISK_NAMES[p.cls]}`), h('td', { class: 'r' }, pct(p.weight, { sign: false, decimals: 1 })), h('td', { class: 'r ' + cls(p.unrealPct) }, pct(p.unrealPct)), h('td', { class: 'r' }, money(p.value, B))))))) : null,
    d.closed.length ? h('section', null, h('h2', null, `Verkauft in ${d.year}`), h('table', null, h('tbody', null, d.closed.map((c) => h('tr', null, h('td', null, c.name), h('td', { class: 'r ' + cls(c.realized) }, money(c.realized, B, { sign: true }))))))) : null,
    d.decisions.length ? h('section', null, h('h2', null, 'Entscheidungen aus dem Journal'), h('ul', { class: 'report-list' }, d.decisions.map((x) => h('li', null, h('span', { class: 'mute' }, date(x.date) + ' '), x.name ? h('b', null, x.name + ': ') : null, x.text)))) : null,
    h('footer', { class: 'mute small' }, 'Erstellt mit Depotwatch. Kurse aus öffentlichen Quellen ohne Gewähr. Keine Anlage- oder Steuerberatung.'));
  if (d.points?.length) {
    requestAnimationFrame(() => {
      const ch = lineChart(chartBox);
      ch.set({ series: [{ points: d.points.map((p) => ({ t: p.t, v: p.v })), color: 'var(--accent)', area: true }], yFmt: (v) => money(v, B, { decimals: 0 }), xFmt: (t) => new Date(t).toLocaleDateString('de-DE', { month: 'short' }) });
      if (ctx.print) setTimeout(() => ctx.api.reportReady(), 400);
    });
  } else if (ctx.print) setTimeout(() => ctx.api.reportReady(), 200);
}

function fig(label, value, c = '') {
  return h('div', { class: 'fig' }, h('span', null, label), h('b', { class: c }, value));
}
