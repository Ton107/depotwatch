import { h } from '../lib/dom.js';
import { money, cls, pct } from '../lib/format.js';
import { card, kpi } from '../lib/ui.js';

let year = null;

export function render(root, s, ctx) {
  const years = Object.keys(s.tax).sort().reverse();
  const B = s.base;
  if (!years.length) { root.append(h('div', { class: 'page-head' }, h('h1', null, 'Steuern & Erträge')), h('p', { class: 'mute' }, 'Noch keine Buchungen.')); return; }
  if (!year || !years.includes(year)) year = years[0];
  const y = s.tax[year];
  const e = y.estimate;
  const f = y.realizedFifo || {};
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Steuern & Erträge'), h('div', { class: 'grow' }),
    h('select', { 'aria-label': 'Jahr', onchange: (ev) => { year = ev.target.value; ctx.rerender(); }, style: { width: 'auto' } }, years.map((x) => h('option', { value: x, selected: x === year }, x)))));

  root.append(h('div', { class: 'notice info' }, h('div', null,
    h('b', null, 'Schätzung, keine Steuerberatung. '),
    'Gewinne nach FIFO wie im deutschen Steuerrecht, Aktienverluste nur gegen Aktiengewinne, Teilfreistellung für Aktienfonds, ohne Vorabpauschale. Maßgeblich sind die Steuerbescheinigungen deines Brokers.')));

  const used = Math.min(100, (e.usedAllowance / (e.allowance || 1)) * 100);
  root.append(h('div', { class: 'kpis' },
    kpi('Steuerpflichtige Erträge', money(e.taxable, B), `nach Verlustverrechnung`),
    kpi('Sparerpauschbetrag', money(e.remainingAllowance, B), `von ${money(e.allowance, B, { decimals: 0 })} noch frei`, e.remainingAllowance > 0 ? 'up' : ''),
    kpi('Geschätzte Steuer', money(e.estimate, B), 'Abgeltungsteuer + Soli' + (s.settings.tax.churchRate ? ' + Kirchensteuer' : '')),
    kpi('Laut Broker einbehalten', money(e.withheld, B), 'abzüglich Erstattungen'),
    kpi('Differenz', money(e.difference, B, { sign: true }), e.difference > 0 ? 'Broker hat mehr einbehalten' : e.difference < 0 ? 'Broker hat weniger einbehalten' : '', cls(-e.difference))));

  root.append(card('Sparerpauschbetrag', h('span', { class: 'mute small' }, `${pct(used, { sign: false, decimals: 0 })} genutzt`),
    h('div', { class: 'bar', style: { height: '12px' } }, h('i', { style: { width: used.toFixed(1) + '%', background: used >= 100 ? 'var(--warn)' : 'var(--accent)' } })),
    h('p', { class: 'mute small', style: { marginTop: '8px' } }, 'Prüfe, ob dein Freistellungsauftrag beim Broker zur Schätzung passt. Den Betrag kannst du in den Einstellungen ändern, zum Beispiel 2.000 € bei Zusammenveranlagung.')));

  root.append(h('div', { class: 'grid2' },
    card('Realisierte Gewinne (FIFO)', null, h('dl', { class: 'stat-list' },
      h('dt', null, 'Aktien'), h('dd', { class: cls(f.STOCK) }, money(f.STOCK || 0, B, { sign: true })),
      h('dt', null, 'ETFs & Fonds (vor Teilfreistellung)'), h('dd', { class: cls(f.FUND) }, money(f.FUND || 0, B, { sign: true })),
      h('dt', null, 'davon steuerpflichtig'), h('dd', null, money(e.funds, B, { sign: true })),
      h('dt', null, 'Derivate'), h('dd', { class: cls(f.DERIVATIVE) }, money(f.DERIVATIVE || 0, B, { sign: true })),
      h('dt', null, 'Sonstige'), h('dd', null, money((f.BOND || 0) + (f.OTHER || 0), B, { sign: true })),
      e.stockLossCarry ? [h('dt', null, 'Aktienverlust-Vortrag'), h('dd', { class: 'down' }, money(-e.stockLossCarry, B))] : null,
      e.generalLossCarry ? [h('dt', null, 'Allgemeiner Verlust-Vortrag'), h('dd', { class: 'down' }, money(-e.generalLossCarry, B))] : null)),
    card('Laufende Erträge & Kosten', null, h('dl', { class: 'stat-list' },
      h('dt', null, 'Dividenden (brutto)'), h('dd', null, money(y.dividends, B)),
      h('dt', null, 'Zinsen'), h('dd', null, money(y.interest, B)),
      h('dt', null, 'Gebühren'), h('dd', null, money(y.fees, B)),
      h('dt', null, 'Steuer einbehalten'), h('dd', null, money(y.taxPaid, B)),
      h('dt', null, 'Steuer erstattet'), h('dd', null, money(y.taxRefund, B)),
      h('dt', null, 'Einzahlungen / Auszahlungen'), h('dd', null, `${money(y.deposits, B, { decimals: 0 })} / ${money(y.withdrawals, B, { decimals: 0 })}`)))));

  if (e.crypto.shortTerm || e.crypto.longTerm) {
    root.append(card('Krypto (privates Veräußerungsgeschäft)', null,
      h('dl', { class: 'stat-list' },
        h('dt', null, 'Gewinn, Haltedauer bis 1 Jahr'), h('dd', { class: cls(e.crypto.shortTerm) }, money(e.crypto.shortTerm, B, { sign: true })),
        h('dt', null, 'Gewinn, Haltedauer über 1 Jahr (steuerfrei)'), h('dd', { class: cls(e.crypto.longTerm) }, money(e.crypto.longTerm, B, { sign: true }))),
      h('p', { class: 'mute small', style: { marginTop: '8px' } }, e.crypto.freigrenzeExceeded ? 'Die Freigrenze von 1.000 € ist überschritten: Gewinne unter einem Jahr sind mit dem persönlichen Steuersatz zu versteuern.' : 'Gewinne unter einem Jahr bleiben bis zur Freigrenze von 1.000 € im Jahr steuerfrei. Sie gehören nicht zur Abgeltungsteuer.')));
  }
}
