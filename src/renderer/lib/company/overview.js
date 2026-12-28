import { h } from '../dom.js';
import { card, STATUS_ICON } from '../ui.js';
import { isNum, date } from '../format.js';
import { show, amount, percent, plain, limit } from '../figures.js';
import { spark } from '../finviz.js';
import { marked } from '../jobs.js';

const ICON = { good: STATUS_ICON.ok, neutral: '–', warn: STATUS_ICON.warn, bad: STATUS_ICON.stop };
const WORD = { good: 'gut', neutral: 'mittel', warn: 'Achtung', bad: 'schwach' };
export const mark = (status, title) => h('span', { class: 'mk ' + status, title: title || WORD[status] }, h('span', { 'aria-hidden': 'true' }, ICON[status]), h('span', { class: 'sr' }, WORD[status]));

function tiles(d) {
  const f = d.figures, H = d.v?.hist || {}, y = [...(d.years || [])].reverse(), last = (k) => y.slice(-9).map((r) => r[k]);
  const t = (id, label, value, sub, series) => (value === '–' ? null : h('div', { class: 'tile' }, h('span', { class: 'tl' }, label), h('b', { class: 'num' }, value), h('span', { class: 'ts' }, sub || ''), series?.filter(isNum).length > 2 ? spark(series, { width: 160, height: 26, wide: true }) : null));
  const pe = (d.v?.points || []).filter((_, i) => i % 3 === 0).map((p) => p.pe);
  const S = (id) => show(id, f[id], { currency: d.currency, quote: d.quote.currency });
  const now = d.ttm?.[0] || d.years?.[0] || {};
  if (d.financial) return [
    t('pe', 'KGV', S('pe'), H.pe ? `üblich ${plain(H.pe.median)}` : '', pe), t('pb', 'Kurs-Buchwert', S('pb'), H.pb ? `üblich ${plain(H.pb.median)}` : '', (d.v?.points || []).filter((_, i) => i % 3 === 0).map((p) => p.pb)),
    t('roe', 'Eigenkapitalrendite', S('roe'), 'auf das Eigenkapital', last('roe')), t('eps', 'Gewinn je Aktie', S('eps'), isNum(f.epsGrowth5) ? `${S('epsGrowth5')} im Jahr` : '', last('eps')),
    t('rev', 'Umsatzwachstum', S('revenueGrowth'), isNum(f.revenueGrowth5) ? `${d.growthYears || 5} Jahre ${S('revenueGrowth5')} im Jahr` : '', last('revenueYoY')), t('div', 'Dividendenrendite', S('dividendYield'), '', last('dividends')),
  ];
  const cashNet = isNum(now.netDebt) && now.netDebt <= 0;
  return [
    t('pe', 'KGV', S('pe'), H.pe ? `üblich ${plain(H.pe.median)}${isNum(f.peForward) ? `, erwartet ${S('peForward')}` : ''}` : isNum(f.peForward) ? `erwartet ${S('peForward')}` : '', pe),
    t('growth', 'Umsatzwachstum', S('revenueGrowth'), isNum(f.revenueGrowth5) ? `${d.growthYears || 5} Jahre ${S('revenueGrowth5')} im Jahr` : '', last('revenueYoY')),
    t('margin', 'Operative Marge', S('operatingMargin'), isNum(f.grossMargin) ? `brutto ${S('grossMargin')}` : '', last('operatingMargin')),
    t('roic', 'Kapitalrendite (ROIC)', S('roic'), 'Kapital kostet grob 8 bis 9 %', last('roic')),
    t('fcf', 'Freier Cashflow', amount(f.fcf, d.currency), isNum(f.fcfYield) ? `${S('fcfYield')} vom Börsenwert` : '', last('fcf')),
    t('debt', cashNet ? 'Nettokasse' : 'Nettoschulden', isNum(now.netDebt) ? amount(Math.abs(now.netDebt), d.currency) : '–', cashNet ? 'mehr Kasse als Schulden' : isNum(f.leverage) ? `${S('leverage')}-mal EBITDA` : '', last('netDebt')),
  ];
}

function checkCard(v) {
  const d = v.data, c = d.check;
  if (!c?.total) return null;
  const seg = (k, l) => (c.counts[k] ? h('span', { class: 'cs ' + k, style: { flex: c.counts[k] }, title: `${c.counts[k]} ${l}` }, h('i', null), h('small', null, `${c.counts[k]} ${l}`)) : null);
  return card('Fundamental-Check', h('span', { class: 'score' }, h('b', null, String(c.good)), ` von ${c.total} gut`),
    h('div', { class: 'checkbar' }, seg('good', 'gut'), seg('neutral', 'mittel'), seg('warn', 'Achtung'), seg('bad', 'schwach')),
    h('div', { class: 'secs' }, c.sections.map((s) => {
      const open = v.open.has(s.id);
      return h('div', { class: 'sec' + (open ? ' on' : '') },
        h('button', { type: 'button', class: 'sec-head', 'aria-expanded': String(open), onclick: () => { if (open) v.open.delete(s.id); else v.open.add(s.id); v.paint(); } },
          mark(s.status), h('b', null, s.label), h('span', { class: 'sec-line' }, s.line), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
        open ? h('ul', { class: 'rules' }, s.items.map((x) => h('li', null, mark(x.status), h('div', null, h('div', { class: 'split' }, h('b', null, x.label), h('span', { class: 'num' }, x.value)), h('div', { class: 'small' }, x.text), h('div', { class: 'small mute' }, x.why, ' ', x.limits))))) : null);
    })),
    h('p', { class: 'mute small co-foot' }, 'Feste Regeln mit festen Schwellen, kein Urteil einer KI. Ein Klick zeigt jede Regel und warum sie zählt.'));
}

function criteriaCard(v) {
  const d = v.data, c = d.criteria, f = d.fscore;
  return card('Deine Kriterien', h('span', { class: 'score' }, h('b', null, String(c.pass)), ` von ${c.known} erfüllt`),
    h('ul', { class: 'crit two' }, c.items.map((x) => h('li', null, x.ok === null || x.ok === undefined ? h('span', { class: 'mk none', title: 'keine Angabe' }, '?') : mark(x.ok ? 'good' : 'warn', x.ok ? 'erfüllt' : 'nicht erfüllt'),
      h('span', null, x.label), h('span', { class: 'num' }, show(x.figure, x.actual, { currency: d.currency })), h('small', { class: 'mute' }, limit(x))))),
    h('p', { class: 'co-foot' }, h('button', { class: 'link small', type: 'button', onclick: () => v.ctx.go('companies') }, 'Kriterien ändern')),
    f ? h('details', { class: 'more' }, h('summary', null, `F-Score: ${f.score} von ${f.max}`), h('p', { class: 'mute small' }, `Neun Ja-Nein-Fragen von Joseph Piotroski zum Geschäftsjahr ${f.year}. Ab 7 gilt ein Unternehmen als finanziell stabil und im Aufwind.`),
      h('ul', { class: 'crit' }, f.items.map((x) => h('li', null, x.ok === null ? h('span', { class: 'mk none' }, '?') : mark(x.ok ? 'good' : 'neutral', x.ok ? 'ja' : 'nein'), h('span', null, x.label))))) : null);
}

function claudeCard(v) {
  const d = v.data, a = d.analyses?.[0];
  if (!a) return card('Einschätzung von Claude', null,
    h('p', { class: 'small' }, d.hasClaude ? 'Claude liest alle Zahlen dieser Seite, dazu Nachrichten und Pflichtmeldungen, und schreibt dir auf, wovon die Aktie wirklich abhängt.' : 'Mit deinem Claude-API-Key bekommst du hier eine ausführliche Analyse auf Basis aller Zahlen dieser Seite.'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => (d.hasClaude ? v.go('claude') : v.ctx.go('settings')) }, d.hasClaude ? 'Zur Analyse' : 'Key eintragen'));
  return card('Einschätzung von Claude', h('span', { class: 'mute small' }, date(new Date(a.at).toISOString())),
    h('p', null, marked(a.answer.kurzfazit, a.audit?.marks?.kurzfazit)),
    h('div', { class: 'chips' }, [['Geschäft', a.answer.geschaeft?.urteil], ['Bewertung', a.answer.bewertung?.urteil], ['Sicherheit', a.answer.sicherheit?.stufe]].filter((x) => x[1]).map(([l, t]) => h('span', { class: 'tag' }, `${l}: ${t}`))),
    h('p', { class: 'co-foot' }, h('button', { class: 'link', type: 'button', onclick: () => v.go('claude') }, 'Ganze Analyse lesen')));
}

function profileCard(d) {
  const p = d.profile || {}, s = d.stats || {}, dl = (l, t) => (t ? [h('dt', null, l), h('dd', null, t)] : null);
  if (!p.about && !p.sector) return null;
  return card('Das Unternehmen', null,
    p.about ? h('p', { class: 'about' }, p.about) : null,
    h('dl', { class: 'stat-list' }, dl('Branche', [p.sectorDe || p.sector, p.industry].filter(Boolean).join(', ')), dl('Land', p.country), dl('Mitarbeiter', p.employees ? p.employees.toLocaleString('de-DE') : ''), dl('Börsenwert', amount(d.v?.now?.cap ? d.v.now.cap : s.marketCap, d.v?.now?.cap ? d.currency : d.quote.currency)),
      dl('An der Börse seit', p.ipo ? p.ipo.slice(0, 4) : ''), dl(p.officers?.[0]?.title ? 'Führung' : '', p.officers?.[0] ? `${p.officers[0].name}` : ''), dl('Schwankung zum Markt (Beta)', isNum(s.beta) ? plain(s.beta, 2) : ''), dl('Leerverkauft', isNum(s.shortPct) ? percent(s.shortPct) : '')));
}

export function overviewPart(v) {
  const d = v.data;
  return [
    d.sentences?.length ? h('div', { class: 'card co-lead' }, d.sentences.map((s) => h('p', null, s))) : null,
    h('div', { class: 'tiles' }, tiles(d)),
    h('div', { class: 'co-two' }, h('div', { class: 'stack' }, checkCard(v), criteriaCard(v)), h('div', { class: 'stack' }, claudeCard(v), notesCard(d), profileCard(d))),
  ];
}

export function notesCard(d) {
  if (!d.notes?.length) return null;
  return card('Hinweise zu den Daten', null, h('ul', { class: 'crit' }, d.notes.map((n) => h('li', { class: 'wide' }, mark(n.level === 'warn' ? 'warn' : 'neutral', n.level === 'warn' ? 'Achtung' : 'Hinweis'), h('span', null, n.text)))));
}
