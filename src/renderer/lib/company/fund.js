import { h, icon } from '../dom.js';
import { card, spinner } from '../ui.js';
import { date } from '../format.js';
import { percent, amount } from '../figures.js';
import { parts } from '../finviz.js';

/** What is inside a fund. */
export function fundPart(v) {
  const f = v.data.fund;
  if (f.error) return card('Was in diesem Fonds steckt', h('button', { class: 'btn small', type: 'button', disabled: v.busy, onclick: () => v.load(true) }, v.busy ? spinner() : icon('refresh'), 'Neu laden'), h('p', { class: 'mute' }, f.error),
    v.data.hasEodhd ? null : h('button', { class: 'btn', type: 'button', onclick: () => v.ctx.go('settings') }, 'Key eintragen'));
  const top = f.holdings.slice(0, 15), sum = f.holdings.slice(0, 10).reduce((a, x) => a + x.pct, 0);
  const list = (l) => parts({ rows: l.filter((x) => x.pct >= 0.5).slice(0, 12).map((x) => ({ name: x.name, pct: x.pct })) });
  return [f.stale ? h('div', { class: 'notice small' }, `Der Inhalt des Fonds ließ sich gerade nicht auffrischen (${f.stale}). Du siehst den Stand vom ${date(new Date(f.at).toISOString())}.`) : null, h('div', { class: 'co-two' },
    card('Größte Werte im Fonds', h('span', { class: 'mute small' }, `die zehn größten: ${percent(sum)}`), top.length ? parts({ rows: top.map((x) => ({ name: x.name, pct: x.pct })) }) : h('p', { class: 'mute' }, 'EODHD hat zu diesem Fonds keine Einzelwerte.')),
    h('div', { class: 'stack' }, f.sectors?.length ? card('Branchen', null, list(f.sectors)) : null, f.regions?.length ? card('Regionen', null, list(f.regions)) : null,
      card('Eckdaten', null, h('dl', { class: 'stat-list' }, f.cost !== undefined ? [h('dt', null, 'Laufende Kosten'), h('dd', null, `${percent(f.cost, 2)} im Jahr`)] : null, f.assets ? [h('dt', null, 'Fondsvermögen'), h('dd', null, amount(f.assets, f.currency || ''))] : null, f.count ? [h('dt', null, 'Zahl der Werte'), h('dd', null, String(f.count))] : null, f.index ? [h('dt', null, 'Index'), h('dd', null, f.index)] : null), h('p', { class: 'mute small' }, 'Quelle: EODHD. Der Durchblick auf der Seite Fundamental zeigt, wie viel davon du über alle Fonds zusammen hältst.'))))];
}
