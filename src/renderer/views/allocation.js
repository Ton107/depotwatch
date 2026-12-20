import { h, clear } from '../lib/dom.js';
import { money, pct, cls } from '../lib/format.js';
import { card, attempt, logo, riskBadge, RISK_NAMES, toast } from '../lib/ui.js';
import { donut } from '../lib/viz.js';
import { riskDialog } from './position.js';

let draft = null;          // target percentages being edited
let draftSrc = '';
let posDraft = null;       // per-position targets being edited
let posSrc = '';
let saving = { amount: null, result: null, busy: false };
let rebal = null;

export function render(root, s, ctx) {
  const B = s.base;
  const a = s.allocation || {};
  const t = s.settings.targets || {};
  const classes = ctx.meta?.classes || {};
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Zielaufteilung'), h('div', { class: 'grow' }),
    s.settings.profile?.name ? h('span', { class: 'tag' }, 'Profil: ' + s.settings.profile.name) : null,
    h('button', { class: 'btn', type: 'button', onclick: () => ctx.go('setup') }, s.settings.profile?.name ? 'Fragebogen wiederholen' : 'Profil bestimmen')));
  if (!s.positions.length) { root.append(h('p', { class: 'mute' }, 'Noch keine Positionen. Importiere zuerst dein Depot.')); return; }

  // targets saved elsewhere (e.g. in the setup assistant) replace the draft
  if (!draft || draftSrc !== JSON.stringify(a.targets)) { draft = Object.fromEntries([1, 2, 3, 4, 5].map((c) => [c, a.targets?.[c] ?? 0])); draftSrc = JSON.stringify(a.targets); }
  const sum = Object.values(draft).reduce((x, v) => x + (Number(v) || 0), 0);
  const changed = [1, 2, 3, 4, 5].some((c) => Number(draft[c]) !== Number(a.targets?.[c] ?? 0));
  const rows = (a.byRisk || []).map((r) => {
    const target = Number(draft[r.cls]) || 0;
    const diff = r.pct - target;
    return h('div', { class: 'tgt-row' },
      h('div', { class: 'tgt-name' }, riskBadge(r.cls), h('span', { class: 'small mute' }, classes[r.cls]?.text || '')),
      h('div', { class: 'tgt-bar', title: `Ist ${pct(r.pct, { sign: false, decimals: 1 })}, Ziel ${pct(target, { sign: false, decimals: 0 })}` },
        h('i', { class: `fill c${r.cls}`, style: { width: Math.min(100, r.pct).toFixed(1) + '%' } }),
        h('b', { class: 'marker', style: { left: Math.min(100, target).toFixed(1) + '%' } })),
      h('span', { class: 'num r' }, pct(r.pct, { sign: false, decimals: 1 })),
      h('label', { class: 'tgt-input' }, h('input', { type: 'number', min: 0, max: 100, step: 1, value: draft[r.cls], 'aria-label': `Ziel Klasse ${r.cls}`, oninput: (e) => { draft[r.cls] = e.target.value; } }), '%'),
      h('span', { class: 'num r small ' + (Math.abs(diff) <= (a.tolerance || 5) ? 'mute' : diff > 0 ? 'down' : 'warn-t') }, `${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${Math.abs(diff).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Pkt.`),
      h('span', { class: 'num r small mute' }, money(r.value, B, { decimals: 0 })));
  });
  root.append(card('Risikoklassen: Ist und Ziel', h('span', { class: 'mute small' }, `Toleranz ±${a.tolerance || 5} Prozentpunkte`),
    h('div', { class: 'tgt-wrap' },
      h('div', { class: 'tgt-donut' },
        donut((a.byRisk || []).map((r) => ({ label: `${r.cls} ${RISK_NAMES[r.cls] || ''}`, value: r.value, color: `var(--c${r.cls})` })), {
          size: 180, legend: false, label: 'Ist und Ziel nach Risikoklasse',
          center: { value: 'Ist', label: 'innen: Ziel' },
          format: (v, share) => pct(share * 100, { sign: false, decimals: 1 }),
          ring: [1, 2, 3, 4, 5].map((c) => ({ value: Number(draft[c]) || 0, color: `var(--c${c})` })),
        })),
    h('div', { class: 'tgt' }, h('div', { class: 'tgt-row head small mute' }, h('span', null, 'Klasse'), h('span', null, 'Ist (Balken) und Ziel (Strich)'), h('span', { class: 'r' }, 'Ist'), h('span', null, 'Ziel'), h('span', { class: 'r' }, 'Abweichung'), h('span', { class: 'r' }, 'Wert')), rows)),
    h('div', { class: 'actions', style: { marginTop: '14px' } },
      h('span', { class: 'small ' + (Math.round(sum) === 100 ? 'mute' : 'down') }, `Summe der Ziele: ${Math.round(sum)} %${Math.round(sum) === 100 ? '' : ' (wird beim Speichern auf 100 % umgerechnet)'}`),
      h('div', { style: { flex: 1 } }),
      h('label', { class: 'small mute' }, 'Toleranz ', h('select', { style: { width: 'auto' }, onchange: (e) => attempt(() => ctx.api.setSettings({ targets: { tolerance: Number(e.target.value) } }), 'Gespeichert') }, [3, 5, 10].map((v) => h('option', { value: v, selected: (a.tolerance || 5) === v }, `±${v}`)))),
      h('button', { class: 'btn primary', type: 'button', disabled: !changed, onclick: async () => {
        const total = Object.values(draft).reduce((x, v) => x + (Number(v) || 0), 0) || 1;
        const byClass = Object.fromEntries(Object.entries(draft).map(([c, v]) => [c, Math.round(((Number(v) || 0) / total) * 1000) / 10]));
        if (await attempt(() => ctx.api.setSettings({ targets: { byClass } }), 'Zielaufteilung gespeichert')) { draft = null; saving.result = null; }
      } }, 'Ziele speichern')),
    h('p', { class: 'mute small', style: { marginTop: '10px' } }, 'Die Klassen schätzt Depotwatch aus der Schwankung und dem größten Rückgang des letzten Jahres sowie der Art des Wertpapiers. Unten kannst du jede Position selbst einstufen.')));

  // saving distributor
  if (saving.amount === null) saving.amount = t.savingsRate || 500;
  const runDistribute = async () => {
    saving.busy = true; ctx.rerender();
    saving.result = await attempt(() => ctx.api.distributeSavings(Number(saving.amount) || 0));
    saving.busy = false; ctx.rerender();
  };
  const res = saving.result;
  root.append(card('Sparrate verteilen', null,
    h('p', { class: 'small' }, 'Wohin mit dem nächsten Geld, damit die Aufteilung wieder zum Ziel passt? Depotwatch füllt zuerst die Klassen auf, die unter Ziel liegen, und verkauft nichts. So entstehen keine Steuern.'),
    h('div', { class: 'actions' },
      h('label', { class: 'field', style: { width: '180px' } }, `Betrag (${B})`, h('input', { type: 'number', min: 0, step: 50, value: saving.amount, oninput: (e) => { saving.amount = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') runDistribute(); } })),
      h('button', { class: 'btn primary', type: 'button', style: { alignSelf: 'end' }, disabled: saving.busy, onclick: runDistribute }, 'Verteilen'),
      h('button', { class: 'link small', type: 'button', style: { alignSelf: 'end', marginBottom: '8px' }, onclick: () => attempt(() => ctx.api.setSettings({ targets: { savingsRate: Number(saving.amount) || 0 } }), 'Als monatliche Sparrate gemerkt') }, 'als monatliche Sparrate merken')),
    res ? h('div', { class: 'grid2', style: { marginTop: '12px' } },
      h('div', null, h('div', { class: 'tablewrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Klasse'), h('th', null, 'Kaufen'), h('th', { class: 'r' }, 'Betrag'))),
        h('tbody', null, res.lines.map((l) => h('tr', { class: l.key ? 'click' : '', onclick: l.key ? () => ctx.go('position', l.key) : null },
          h('td', null, riskBadge(l.cls, { short: true })), h('td', null, l.key ? l.name : h('span', { class: 'mute' }, l.name)), h('td', { class: 'r' }, h('b', null, money(l.amount, B, { decimals: 0 }))))))))),
      h('div', null, h('p', { class: 'small mute' }, 'Aufteilung danach'), h('div', { class: 'alloc' }, res.after.map((x) => h('div', { class: 'row' },
        h('span', null, `${x.cls} ${RISK_NAMES[x.cls]}`),
        h('div', { class: 'tgt-bar small' }, h('i', { class: `fill c${x.cls}`, style: { width: Math.min(100, x.pct).toFixed(1) + '%' } }), h('b', { class: 'marker', style: { left: Math.min(100, x.target).toFixed(1) + '%' } })),
        h('span', { class: 'num', style: { textAlign: 'right' } }, pct(x.pct, { sign: false, decimals: 1 }))))),
        h('p', { class: 'mute small', style: { marginTop: '8px' } }, `Kleinstorder ${money(s.settings.rules?.minOrder || 0, B, { decimals: 0 })}: kleinere Beträge werden zusammengelegt. Änderbar in den Einstellungen.`))) : null));

  // positions with class and optional target weight
  if (!posDraft || posSrc !== JSON.stringify(a.positionTargets || {})) { posDraft = { ...(a.positionTargets || {}) }; posSrc = JSON.stringify(a.positionTargets || {}); }
  const posChanged = JSON.stringify(Object.fromEntries(Object.entries(posDraft).filter(([, v]) => Number(v) > 0))) !== JSON.stringify(Object.fromEntries(Object.entries(a.positionTargets || {}).filter(([, v]) => Number(v) > 0)));
  root.append(h('section', { class: 'card flush' },
    h('header', null, h('h2', null, 'Positionen und Einstufung'), h('div', { class: 'grow' }),
      h('button', { class: 'btn small', type: 'button', onclick: () => attempt(() => ctx.api.computeRisk(), 'Risikoklassen neu berechnet') }, 'Neu berechnen'),
      h('button', { class: 'btn small primary', type: 'button', disabled: !posChanged, onclick: async () => {
        const byPosition = Object.fromEntries(s.positions.map((p) => [p.key, Math.max(0, Number(posDraft[p.key]) || 0)]));
        if (await attempt(() => ctx.api.setSettings({ targets: { byPosition } }), 'Zielgewichte gespeichert')) posDraft = null;
      } }, 'Zielgewichte speichern')),
    h('p', { class: 'mute small', style: { padding: '0 18px' } }, 'Ein Zielgewicht pro Position ist optional. Ist es gesetzt, verteilt der Sparraten-Rechner innerhalb einer Klasse danach, sonst nach dem bisherigen Mix.'),
    h('div', { class: 'tablewrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Position'), h('th', null, 'Risikoklasse'), h('th', null, 'Begründung'), h('th', { class: 'r' }, 'Gewicht'), h('th', { class: 'r' }, 'Ziel %'), h('th', { class: 'r' }, 'Abweichung'))),
      h('tbody', null, s.positions.map((p) => {
        const tg = Number(posDraft[p.key]) || 0;
        const diff = tg ? p.weight - tg : null;
        return h('tr', null,
          h('td', null, h('button', { class: 'link', type: 'button', onclick: () => ctx.go('position', p.key), style: { color: 'var(--ink)' } }, h('span', { class: 'namecell' }, logo(p), h('b', null, p.name)))),
          h('td', null, riskBadge(p.risk, { onclick: () => riskDialog(ctx, p) })),
          h('td', { style: { maxWidth: '380px' } }, h('span', { class: 'small mute' }, p.risk?.manual ? `Von dir festgelegt (automatisch wäre ${p.risk.auto} ${RISK_NAMES[p.risk.auto]})` : p.risk?.reason || '')),
          h('td', { class: 'r' }, pct(p.weight, { sign: false, decimals: 1 })),
          h('td', { class: 'r' }, h('input', { type: 'number', min: 0, max: 100, step: 0.5, value: tg || '', placeholder: '–', style: { width: '74px', textAlign: 'right' }, 'aria-label': `Zielgewicht ${p.name}`, oninput: (e) => { posDraft[p.key] = e.target.value; } })),
          h('td', { class: 'r small ' + (diff === null ? 'mute' : Math.abs(diff) <= (a.tolerance || 5) ? '' : diff > 0 ? 'down' : 'warn-t') }, diff === null ? '–' : `${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${Math.abs(diff).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Pkt.`));
      }))))));

  // full rebalancing (information)
  const rb = h('div', null);
  root.append(card('Vollständiges Rebalancing', h('span', { class: 'mute small' }, 'nur zur Information'),
    h('p', { class: 'small' }, 'So viel müsstest du in jeder Klasse kaufen oder verkaufen, um die Ziele sofort genau zu treffen. Verkäufe mit Gewinn kosten Steuern, Umschichten über die Sparrate ist meist günstiger.'), rb));
  const drawRb = (list) => clear(rb).append(h('div', { class: 'tablewrap' }, h('table', null,
    h('thead', null, h('tr', null, h('th', null, 'Klasse'), h('th', { class: 'r' }, 'Ist'), h('th', { class: 'r' }, 'Ziel'), h('th', { class: 'r' }, 'Kaufen / Verkaufen'))),
    h('tbody', null, list.map((x) => h('tr', null, h('td', null, riskBadge(x.cls)), h('td', { class: 'r' }, money(x.current, B, { decimals: 0 })), h('td', { class: 'r' }, money(x.target, B, { decimals: 0 })),
      h('td', { class: 'r ' + cls(x.trade) }, Math.abs(x.trade) < 1 ? '–' : `${x.trade > 0 ? 'kaufen' : 'verkaufen'} ${money(Math.abs(x.trade), B, { decimals: 0 })}`)))))));
  if (rebal && rebal.v === s.totals.value) drawRb(rebal.list);
  else ctx.api.rebalancePlan().then((list) => { rebal = { v: s.totals.value, list }; drawRb(list); }).catch(() => toast('Rebalancing konnte nicht berechnet werden.', 'bad'));
}
