import { h } from '../lib/dom.js';
import { date } from '../lib/format.js';
import { card, logo, attempt } from '../lib/ui.js';
import { journalList } from './position.js';

const form = { key: '', text: '', kind: 'note' };

export function render(root, s, ctx) {
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Thesen & Journal'), h('div', { class: 'grow' }),
    h('span', { class: 'mute small' }, 'Warum du etwas hältst, woran du merkst, dass du falsch liegst, und was du unterwegs gedacht hast.')));

  const due = s.positions.filter((p) => p.reviewDue);
  const missing = s.positions.filter((p) => !p.thesis);
  const withThesis = s.positions.filter((p) => p.thesis);
  root.append(h('div', { class: 'grid3' },
    card(`Überprüfung fällig (${due.length})`, null, due.length ? listOf(due, s, ctx, (p) => `fällig seit ${date(s.theses[p.key].reviewDate)}`) : h('p', { class: 'mute small' }, 'Nichts fällig.')),
    card(`Ohne These (${missing.length})`, null, missing.length ? listOf(missing, s, ctx, (p) => `${p.weight.toFixed(1)} % des Depots`) : h('p', { class: 'mute small' }, 'Alle Positionen haben eine These.')),
    card(`Mit These (${withThesis.length})`, null, withThesis.length ? listOf(withThesis, s, ctx, (p) => {
      const t = s.theses[p.key];
      return `${'★'.repeat(t.conviction || 0)} · ${t.horizon || ''}${t.reviewDate ? ' · prüfen ' + date(t.reviewDate) : ''}`;
    }) : h('p', { class: 'mute small' }, 'Lege in einer Position deine These an.'))));

  const names = Object.fromEntries(s.instruments.map((i) => [i.key, i.name]));
  root.append(card('Neuer Eintrag', null, h('div', { class: 'form' },
    h('div', { class: 'form-row' },
      h('select', { 'aria-label': 'Position', onchange: (e) => { form.key = e.target.value; } },
        h('option', { value: '' }, 'Allgemein (keine Position)'),
        s.instruments.filter((i) => i.open).map((i) => h('option', { value: i.key, selected: form.key === i.key }, i.name))),
      h('select', { 'aria-label': 'Art', onchange: (e) => { form.kind = e.target.value; } }, [['note', 'Notiz'], ['review', 'Überprüfung'], ['decision', 'Entscheidung']].map(([v, l]) => h('option', { value: v, selected: form.kind === v }, l)))),
    h('textarea', { value: form.text, placeholder: 'Was denkst du gerade über den Markt oder eine Position?', 'aria-label': 'Text', oninput: (e) => { form.text = e.target.value; } }),
    h('div', null, h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      if (!form.text.trim()) return;
      const ok = await attempt(() => ctx.api.addJournal({ key: form.key, text: form.text, kind: form.kind }), 'Gespeichert');
      if (ok) form.text = '';
    } }, 'Eintragen')))));

  root.append(card(`Alle Einträge (${s.journal.length})`, null, s.journal.length ? journalList(s.journal, ctx, names) : h('p', { class: 'mute small' }, 'Noch keine Einträge.')));
}

function listOf(list, s, ctx, sub) {
  return h('div', { style: { display: 'grid', gap: '8px' } }, list.map((p) => h('button', { class: 'link', type: 'button', onclick: () => ctx.go('position', p.key), style: { display: 'flex', gap: '10px', alignItems: 'center', color: 'var(--ink)' } },
    logo(p), h('span', null, h('b', null, p.name), h('span', { class: 'sub mute small', style: { display: 'block' } }, sub(p))))));
}
