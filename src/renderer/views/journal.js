import { h } from '../lib/dom.js';
import { date, pct } from '../lib/format.js';
import { card, logo, attempt, confirmBox } from '../lib/ui.js';
import { journalList, openPositionTab } from './position.js';
import { JOURNAL_TEMPLATES, REVIEW_OUTCOMES, thesisTemplate } from '../lib/templates.js';

const form = { key: '', text: '', kind: 'note', template: '', outcome: '' };
let filter = 'all';

export function render(root, s, ctx) {
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Thesen & Journal'), h('div', { class: 'grow' }),
    h('span', { class: 'mute small' }, 'Warum du etwas hältst, woran du merkst, dass du falsch liegst, und was du unterwegs gedacht hast.')));

  const due = s.positions.filter((p) => p.reviewDue);
  const earn = s.positions.filter((p) => p.earnings?.reviewDue);
  const missing = s.positions.filter((p) => !p.thesis);
  const withThesis = s.positions.filter((p) => p.thesis);
  root.append(h('div', { class: 'grid3' },
    card(`Fällig (${due.length + earn.length})`, null, due.length || earn.length ? h('div', { style: { display: 'grid', gap: '8px' } },
      listOf(earn, s, ctx, (p) => `Quartalszahlen vom ${date(p.earnings.last)}: Review schreiben`),
      listOf(due, s, ctx, (p) => `These prüfen, fällig seit ${date(s.theses[p.key].reviewDate)}`)) : h('p', { class: 'mute small' }, 'Nichts fällig.')),
    card(`Ohne These (${missing.length})`, null, missing.length ? listOf(missing, s, ctx, (p) => `${pct(p.weight, { sign: false, decimals: 1 })} des Depots · Vorlage nutzen`) : h('p', { class: 'mute small' }, 'Alle Positionen haben eine These.')),
    card(`Mit These (${withThesis.length})`, null, withThesis.length ? listOf(withThesis, s, ctx, (p) => {
      const t = s.theses[p.key];
      return [thesisTemplate(t.type)?.name, `${'★'.repeat(t.conviction || 0)}`, t.lastOutcome ? `zuletzt ${t.lastOutcome}` : null, t.reviewDate ? `prüfen ${date(t.reviewDate)}` : null].filter(Boolean).join(' · ');
    }) : h('p', { class: 'mute small' }, 'Lege in einer Position deine These an.'))));

  const names = Object.fromEntries(s.instruments.map((i) => [i.key, i.name]));
  const pos = s.positions.find((p) => p.key === form.key);
  const useTemplate = async (t) => {
    if (form.text.trim() && !(await confirmBox('Text ersetzen?', 'Der Entwurf wird durch die Vorlage ersetzt.', 'Ersetzen'))) return;
    const reaction = t.id === 'earnings' && form.key ? await ctx.api.earningsReaction(form.key).catch(() => null) : null;
    Object.assign(form, { text: t.text({ name: pos?.name || 'Allgemein', position: pos, earnings: pos?.earnings, thesis: s.theses[form.key], plan: pos?.plan, reaction, drawdown: pos?.risk?.fromHigh }), kind: t.kind, template: t.id, outcome: '' });
    ctx.rerender();
  };
  root.append(card('Neuer Eintrag', null, h('div', { class: 'form' },
    h('div', { class: 'form-row' },
      h('select', { 'aria-label': 'Position', onchange: (e) => { form.key = e.target.value; ctx.rerender(); } },
        h('option', { value: '' }, 'Allgemein (keine Position)'),
        s.instruments.filter((i) => i.open).map((i) => h('option', { value: i.key, selected: form.key === i.key }, i.name))),
      h('select', { 'aria-label': 'Art', onchange: (e) => { form.kind = e.target.value; ctx.rerender(); } }, [['note', 'Notiz'], ['review', 'Überprüfung'], ['decision', 'Entscheidung']].map(([v, l]) => h('option', { value: v, selected: form.kind === v }, l))),
      form.kind === 'review' ? h('select', { 'aria-label': 'Fazit', onchange: (e) => { form.outcome = e.target.value; } }, h('option', { value: '' }, 'Fazit …'), REVIEW_OUTCOMES.map(([v, l]) => h('option', { value: v, selected: form.outcome === v }, l))) : null),
    h('div', { class: 'chips' }, h('span', { class: 'small mute' }, 'Vorlage:'), JOURNAL_TEMPLATES.filter((t) => t.id !== 'notiz' && (t.id !== 'earnings' || pos?.earnings)).map((t) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(form.template === t.id), onclick: () => useTemplate(t) }, t.name))),
    h('textarea', { value: form.text, rows: form.text.split('\n').length > 6 ? 12 : 4, placeholder: 'Was denkst du gerade über den Markt oder eine Position?', 'aria-label': 'Text', oninput: (e) => { form.text = e.target.value; } }),
    h('div', null, h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      if (!form.text.trim()) return;
      const ok = await attempt(() => ctx.api.addJournal({ key: form.key, text: form.text, kind: form.kind, template: form.template, outcome: form.outcome }), 'Gespeichert');
      if (ok) Object.assign(form, { text: '', template: '', outcome: '' });
    } }, 'Eintragen')))));

  const counts = { all: s.journal.length, decision: 0, review: 0, note: 0 };
  for (const j of s.journal) counts[j.kind] = (counts[j.kind] || 0) + 1;
  const chip = (v, l) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(filter === v), onclick: () => { filter = v; ctx.rerender(); } }, `${l} (${counts[v] || 0})`);
  const shown = s.journal.filter((j) => filter === 'all' || j.kind === filter);
  root.append(card('Alle Einträge', h('div', { class: 'chips' }, chip('all', 'Alle'), chip('decision', 'Entscheidungen'), chip('review', 'Überprüfungen'), chip('note', 'Notizen')),
    shown.length ? journalList(shown, ctx, names) : h('p', { class: 'mute small' }, 'Noch keine Einträge.')));
}

function listOf(list, s, ctx, sub) {
  return h('div', { style: { display: 'grid', gap: '8px' } }, list.map((p) => h('button', { class: 'link', type: 'button', onclick: () => openPositionTab(ctx, p.key, 'thesis'), style: { display: 'flex', gap: '10px', alignItems: 'center', color: 'var(--ink)' } },
    logo(p), h('span', null, h('b', null, p.name), h('span', { class: 'sub mute small', style: { display: 'block' } }, sub(p))))));
}
