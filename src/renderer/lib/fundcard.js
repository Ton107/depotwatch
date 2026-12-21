import { h } from './dom.js';
import { pct, num, big, date, money } from './format.js';
import { card, attempt, spinner } from './ui.js';

// loaded once per position and kept while the app runs; "Aktualisieren" fetches again
const fundData = new Map();
const digestData = new Map();
const loading = new Set();

function load(store, id, fetch, ctx) {
  if (store.has(id)) return store.get(id);
  const tag = (store === fundData ? 'f:' : 'd:') + id;
  if (loading.has(tag)) return undefined;
  loading.add(tag);
  fetch().then((r) => store.set(id, r)).catch((e) => store.set(id, { error: String(e.message || e) }))
    .finally(() => { loading.delete(tag); ctx.rerender(); });
  return undefined;
}

const fmt = (r, v) => (!Number.isFinite(v) ? '–' : r.unit === '%' ? pct(v, { sign: r.group === 'Wachstum', decimals: 1 }) : num(v, 1));

/** Figures with the industry median next to them; actions feed the thesis. */
export function fundCard(s, ctx, key, { onAddText, onAddKpi, kpisTaken = [], onBaseline, baseline } = {}) {
  const f = load(fundData, key, () => ctx.api.fundamentals(key), ctx);
  const refresh = () => { fundData.delete(key); load(fundData, key, () => ctx.api.fundamentals(key, { force: true }), ctx); ctx.rerender(); };
  const head = h('span', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', title: 'Neu laden', onclick: refresh, disabled: !f }, f ? 'Aktualisieren' : [spinner(), ' lädt']));
  if (!f) return card('Kennzahlen', head, h('p', { class: 'mute' }, 'Kennzahlen und Branchenvergleich werden geladen …'));
  if (f.unsupported) return null;
  if (f.error && !f.data) return card('Kennzahlen', head, h('p', { class: 'mute' }, f.error), h('p', { class: 'mute small' }, 'Quellen: TradingView, ersatzweise Yahoo Finance. Beides sind inoffizielle, kostenlose Schnittstellen.'));

  const d = f.data;
  const peers = f.peers;
  const base = baseline || f.baseline;
  const groups = [...new Set(f.rows.map((r) => r.group))];
  const table = h('table', { class: 'fund-table' },
    h('thead', null, h('tr', null, h('th', null, ''), h('th', { class: 'r' }, 'Wert'), h('th', { class: 'r' }, peers ? 'Branche' : ''), base ? h('th', { class: 'r', title: `Stand ${date(base.day)}` }, 'bei These') : null, h('th', null, ''))),
    groups.map((g) => h('tbody', null,
      h('tr', { class: 'fund-group' }, h('th', { colspan: base ? 5 : 4 }, g)),
      f.rows.filter((r) => r.group === g).map((r) => h('tr', null,
        h('td', { title: d.from?.[r.id] ? 'Quelle: ' + d.from[r.id] : '' }, r.label),
        h('td', { class: 'r strong' }, fmt(r, r.value)),
        h('td', { class: 'r mute' }, Number.isFinite(r.peer) ? fmt(r, r.peer) : ''),
        base ? h('td', { class: 'r mute' }, Number.isFinite(base.m?.[r.id]) ? fmt(r, base.m[r.id]) : '') : null,
        h('td', { class: 'fund-rel ' + (r.group === 'Bewertung' ? '' : r.stronger > 0 ? 'up' : r.stronger < 0 ? 'down' : '') }, r.relText ? h('span', { class: 'fund-pip' + (Math.abs(r.rel) === 2 ? ' strong' : '') }) : null, r.relText))))));

  const q = (d.quarters || []).slice(0, 5);
  const quarters = q.length ? h('div', { class: 'tablewrap' }, h('table', { class: 'fund-q' },
    h('thead', null, h('tr', null, h('th', null, 'Quartal bis'), h('th', { class: 'r' }, 'Umsatz'), h('th', { class: 'r' }, 'ggü. Vorjahr'), h('th', { class: 'r' }, 'Bruttomarge'), h('th', { class: 'r' }, 'Nettomarge'), h('th', { class: 'r' }, 'Gewinn/Aktie'))),
    h('tbody', null, q.map((x) => h('tr', null,
      h('td', null, x.label),
      h('td', { class: 'r' }, big(x.revenue, d.currency)),
      h('td', { class: 'r ' + (x.revenueYoY > 0 ? 'up' : x.revenueYoY < 0 ? 'down' : '') }, pct(x.revenueYoY, { decimals: 1 })),
      h('td', { class: 'r' }, pct(x.grossMargin, { sign: false, decimals: 1 })),
      h('td', { class: 'r' }, pct(x.netMargin, { sign: false, decimals: 1 })),
      h('td', { class: 'r' }, Number.isFinite(x.eps) ? num(x.eps, 2) : '–')))))) : null;

  const an = d.analysts;
  const kpis = (f.kpis || []).filter((k) => !kpisTaken.some((t) => t.split(' (')[0] === k.split(' (')[0]));
  return card('Kennzahlen', head,
    h('p', { class: 'small mute', style: { marginTop: '-6px' } },
      [d.industry && `Branche: ${d.industry}`, d.sectorDe && `Sektor: ${d.sectorDe}`].filter(Boolean).join(' · '),
      peers ? ` · Vergleich: Median der ${peers.n} größten US-gelisteten Werte ${peers.scope === 'sector' ? 'des Sektors' : 'der Branche'}` : ''),
    f.error ? h('div', { class: 'notice info small', style: { marginBottom: '8px' } }, f.error) : null,
    f.notes?.length ? h('p', { class: 'small mute', style: { margin: '-2px 0 8px' } }, f.notes.join(' · '), ', deshalb kommen diese Werte von der nächsten Quelle.') : null,
    h('div', { class: 'tablewrap' }, table),
    an ? h('p', { class: 'small', style: { marginTop: '8px' } }, h('span', { class: 'mute' }, 'Analysten: '), `${an.buy} kaufen · ${an.hold} halten · ${an.sell} verkaufen`) : null,
    quarters ? h('h3', { class: 'fund-sub' }, 'Die letzten Quartale') : null,
    quarters,
    h('div', { class: 'actions', style: { marginTop: '12px' } },
      onAddText && f.block ? h('button', { class: 'btn small', type: 'button', title: 'Fügt die heutigen Kennzahlen mit dem Branchenvergleich als Ausgangslage in deine These ein', onclick: () => onAddText(f.block) }, 'Als Ausgangslage in die These') : null,
      onBaseline ? h('button', { class: 'btn small', type: 'button', title: 'Speichert die heutigen Werte. Später siehst du daneben, was sich seit der These verändert hat.', onclick: () => onBaseline({ day: s.today, m: d.m }) }, base ? 'Ausgangswerte erneuern' : 'Ausgangswerte festhalten') : null),
    kpis.length && onAddKpi ? h('div', { class: 'chips suggest', style: { marginTop: '8px' } }, h('span', { class: 'small mute' }, 'Als Kennzahl der These:'), kpis.map((k) => h('button', { class: 'chip', type: 'button', onclick: () => onAddKpi(k) }, '+ ' + k))) : null,
    h('p', { class: 'mute small', style: { marginTop: '10px' } }, `Quelle: ${d.sources.join(' und ')}, Stand ${date(new Date(f.at).toISOString())}. Kennzahlen über 12 Monate, Margen in % vom Umsatz. Der Branchenvergleich ordnet ein, er bewertet nicht.`));
}

/** The last results, prepared: actual vs. estimate, growth, margins, expectations, reaction, headlines. */
export function digestCard(s, ctx, key, { onReview, hasKey } = {}) {
  const d = load(digestData, key, () => ctx.api.earningsDigest(key), ctx);
  if (d === undefined) return card('Letzte Quartalszahlen', null, h('p', { class: 'mute' }, 'Die Zahlen werden aufbereitet …'));
  if (d.error) return card('Letzte Quartalszahlen', null, h('p', { class: 'mute' }, d.error));
  if (!d.points?.length && !d.headlines?.length) return null;
  const sum = d.summary;
  const summarize = async (btn) => {
    btn.disabled = true;
    btn.replaceChildren(spinner(), ' Claude fasst zusammen …');
    const r = await attempt(() => ctx.api.earningsSummary(key));
    if (r) digestData.set(key, { ...d, summary: r });
    ctx.rerender();
  };
  return card(`Quartalszahlen${d.day ? ' vom ' + date(new Date(d.day).toISOString()) : ''}`, h('span', { class: 'actions' },
    onReview ? h('button', { class: 'btn small primary', type: 'button', onclick: () => onReview(d) }, 'Review mit diesen Zahlen') : null),
    d.facts?.length ? h('div', { class: 'digest-facts' }, d.facts.map((x) => h('div', { class: 'digest-fact' },
      h('span', { class: 'mute small' }, x.label),
      h('b', null, x.big ? big(x.actual, d.currency) : money(x.actual, d.currency || 'USD')),
      Number.isFinite(x.surprisePct) ? h('span', { class: 'small ' + (x.surprisePct >= 0 ? 'up' : 'down') }, `${pct(x.surprisePct, { decimals: 1 })} zur Erwartung`) : h('span', { class: 'small mute' }, 'keine Erwartung bekannt'),
      Number.isFinite(x.yoy) ? h('span', { class: 'small mute' }, `${pct(x.yoy, { decimals: 1 })} ggü. Vorjahr`) : null))) : null,
    h('ul', { class: 'digest-points' }, d.points.filter((p) => !/^Umsatz |^Gewinn je Aktie /.test(p) || !d.facts?.length).map((p) => h('li', null, p))),
    sum ? h('div', { class: 'digest-claude' },
      h('div', { class: 'small mute' }, 'Zusammenfassung von Claude, nur aus den Zahlen und Schlagzeilen hier'),
      h('p', null, h('b', null, sum.kurzfazit)),
      sum.punkte?.length ? h('ul', null, sum.punkte.map((p) => h('li', null, p))) : null,
      sum.ausblick ? h('p', null, h('span', { class: 'mute' }, 'Ausblick: '), sum.ausblick) : null,
      sum.these?.length ? [h('div', { class: 'small mute', style: { marginTop: '6px' } }, 'Bezug zu deiner These'), h('ul', null, sum.these.map((p) => h('li', null, p)))] : null,
      sum.fragen?.length ? [h('div', { class: 'small mute', style: { marginTop: '6px' } }, 'Fragen an dich'), h('ul', null, sum.fragen.map((p) => h('li', null, p)))] : null)
      : (hasKey ? h('button', { class: 'btn small', type: 'button', style: { marginTop: '6px' }, onclick: (e) => summarize(e.currentTarget) }, 'Mit Claude zusammenfassen') : h('p', { class: 'small mute' }, 'Mit einem Claude-API-Key fasst Depotwatch die Zahlen und Schlagzeilen zusätzlich in wenigen Sätzen zusammen und prüft sie gegen deine These.')),
    d.headlines?.length ? h('details', { class: 'more', style: { marginTop: '10px' } }, h('summary', null, `Schlagzeilen rund um die Zahlen (${d.headlines.length})`),
      h('ul', { class: 'digest-news' }, d.headlines.map((x) => h('li', null, h('a', { href: x.url, onclick: (e) => { e.preventDefault(); ctx.api.openExternal(x.url); } }, x.title), x.date ? h('span', { class: 'mute small' }, ' · ' + date(x.date)) : null)))) : null,
    h('p', { class: 'mute small', style: { marginTop: '8px' } }, '„Erwartung“ meint die Schätzung der Analysten vor den Zahlen, nicht die Prognose des Unternehmens.'));
}

/** Seed the digest (e.g. when "Review schreiben" already loaded it). */
export function primeDigest(key, d) { if (d) digestData.set(key, d); }

/** Drop cached figures (e.g. after a new import). */
export function forgetFund(key) { fundData.delete(key); digestData.delete(key); }
