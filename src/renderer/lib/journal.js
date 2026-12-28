import { h, fill } from './dom.js';
import { date, isNum } from './format.js';
import { api } from './api.js';
import { seg, attempt, confirmBox, spinner, toast } from './ui.js';
import { show, figure } from './figures.js';
import { start, running, jobLine } from './jobs.js';
import { draft, drafts } from './drafts.js';
import { journalTemplate, REVIEW_OUTCOMES } from './templates.js';

/**
 * The journal: pick a stock and an occasion, write a sentence. The app adds the figures of the day,
 * what changed since the last entry and, if wanted, a wording by Claude.
 */
export const OCCASIONS = [
  { id: 'idee', name: 'Idee', kind: 'note', ask: 'Was reizt dich daran, und was fehlt noch zum Kauf?' },
  { id: 'kauf', name: 'Kauf', kind: 'decision', ask: 'Warum jetzt, und woran merkst du, dass du falsch liegst?' },
  { id: 'nachkauf', name: 'Nachkauf', kind: 'decision', ask: 'Hat sich die These verändert, und warum zu diesem Kurs?' },
  { id: 'verkauf', name: 'Verkauf', kind: 'decision', ask: 'Was hat sich geändert?' },
  { id: 'earnings', name: 'Quartalszahlen', kind: 'review', ask: 'Was war besser, was schlechter, als du gedacht hast?' },
  { id: 'halten', name: 'Rücksetzer', kind: 'review', ask: 'Liegt es am Markt, an der Branche oder am Unternehmen?' },
  { id: 'notiz', name: 'Notiz', kind: 'note', ask: 'Was denkst du gerade?' },
];
const occasion = (id) => OCCASIONS.find((o) => o.id === id) || OCCASIONS[OCCASIONS.length - 1];
const NAMES = { ...Object.fromEntries(OCCASIONS.map((o) => [o.id, o.name])), review: 'These geprüft', devil: 'Advocatus Diaboli', 'check-buy': 'Kauf-Check', 'check-sell': 'Verkaufs-Check', 'trade-start': 'Swing-Trade', 'trade-end': 'Trade beendet', claude: 'Claude-Analyse' };
const KIND = { note: 'Notiz', review: 'Überprüfung', decision: 'Entscheidung' };

const facts = new Map();   // id -> { at, data }
const blank = (key) => ({ key: key || '', occ: 'notiz', title: '', text: '', outcome: '', ask: '', unsure: [], notes: '' });
const slot = (fixed) => `journal:${fixed || 'page'}`;

/** Puts text into the form of a stock (used by the review after quarterly results and by Claude's analysis). */
export function prefillJournal(fixed, patch) {
  const d = draft(slot(fixed), () => blank(fixed));
  const text = d.text.trim() && patch.text ? `${d.text.trimEnd()}\n\n${patch.text}` : patch.text ?? d.text;
  Object.assign(d, patch, { text });
}

function loadFacts(key, redraw) {
  const hit = facts.get(key);
  if (hit && (hit.busy || Date.now() - hit.at < 5 * 60e3)) return hit;
  const f = { at: Date.now(), busy: true, data: hit?.data || null };
  facts.set(key, f);
  api.journalFacts(key).then((data) => { f.data = data; }).catch((e) => { f.data = { error: String(e.message || e) }; }).finally(() => { f.busy = false; f.at = Date.now(); redraw(); });
  return f;
}
export const forgetFacts = (key) => facts.delete(key);

const forms = new Map();
/** The form as an element that stays the same while the page around it is redrawn. */
export function journalForm(s, ctx, { fixed = '', options = [] } = {}) {
  let f = forms.get(slot(fixed));
  if (!f) { f = { el: h('div', { class: 'form jf' }) }; forms.set(slot(fixed), f); }
  Object.assign(f, { s, ctx, options });
  if (!f.el.contains(document.activeElement)) paint(f, fixed);
  return f.el;
}

function paint(f, fixed) {
  const { s, options } = f;
  const d = draft(slot(fixed), () => blank(fixed)), occ = occasion(d.occ), redraw = () => paint(f, fixed);
  const key = fixed || d.key, p = s.positions.find((x) => x.key === key), stock = key && (options.find((o) => o.id === key)?.stock ?? (p ? p.assetClass === 'STOCK' : /^W:/.test(key)));
  if (key) loadFacts(key, () => { if (!f.el.contains(document.activeElement) || document.activeElement.tagName === 'BUTTON') redraw(); else fillFacts(); });
  const jid = `journal|${key}`, busy = running(jid), hasKey = s.hasApiKey;

  const factsBox = h('div', { class: 'jf-facts' });
  const fillFacts = () => {
    const x = facts.get(key);
    if (!key) { fill(factsBox); factsBox.hidden = true; return; }
    if (!x?.data) { fill(factsBox, h('p', { class: 'mute small' }, spinner(), ' Zahlen werden zusammengestellt …')); return; }
    const D = x.data;
    if (D.error && !D.lines?.length) { fill(factsBox, h('p', { class: 'mute small' }, stock ? `Zu dieser Aktie gibt es gerade keine Zahlen: ${D.error}` : 'Zu diesem Wert gibt es keine Geschäftszahlen.')); return; }
    if (!D.lines?.length && !D.kills?.length) { fill(factsBox); factsBox.hidden = true; return; }
    fill(factsBox, h('h3', null, 'Das hält Depotwatch für dich fest'),
      h('ul', null, D.lines.map((l) => h('li', null, l)), d.occ === 'earnings' && D.results ? h('li', null, D.results.text) : null, D.kills?.filter((k) => k.status !== 'unbekannt').map((k) => h('li', { class: k.status === 'verletzt' ? 'down' : '' }, `Kill-Kriterium: ${k.text}`))),
      D.changes?.length ? [h('p', { class: 'small' }, h('b', null, `Seit deinem Eintrag vom ${date(D.since)}`)), h('div', { class: 'chg' }, D.changes.map((c) => h('span', { class: c.better === true ? 'good' : c.better === false ? 'bad' : '' }, h('small', null, c.label), h('b', { class: 'num' }, `${c.then} → ${c.now}`))))] : null);
  };
  fillFacts();

  const text = h('textarea', { rows: Math.max(3, Math.min(14, d.text.split('\n').length + 1)), value: d.text, placeholder: key && stock && hasKey ? 'Ein Satz oder ein paar Stichworte reichen.' : 'Ein Satz reicht.', 'aria-label': occ.ask, oninput: (e) => { d.text = e.target.value; d.unsure = []; } });
  const title = h('input', { type: 'text', value: d.title, placeholder: 'Überschrift (freiwillig)', 'aria-label': 'Überschrift', maxlength: 120, oninput: (e) => { d.title = e.target.value; } });

  const write = () => {
    start(jid, () => api.journalWrite(key, { occasion: occ.name, note: d.text }), (r) => {
      if (!r) { redraw(); return; }
      Object.assign(d, { notes: d.notes || d.text, title: r.titel || d.title, text: r.text || d.text, ask: r.frage || '', unsure: (r.marks || []).map(([a, b]) => r.text.slice(a, b)) });
      redraw();
      toast('Entwurf ist da. Lies ihn durch, bevor du ihn einträgst.');
    });
    redraw();
  };
  const guide = async () => {
    if (d.text.trim() && !(await confirmBox('Text ersetzen?', 'Der Entwurf wird durch die Leitfragen ersetzt.', 'Ersetzen'))) return;
    const t = journalTemplate(d.occ);
    if (!t) { d.text = `${occ.ask}\n– `; redraw(); return; }
    const reaction = d.occ === 'earnings' && key ? await api.earningsReaction(key).catch(() => null) : null;
    d.text = t.text({ name: p?.name || options.find((o) => o.id === key)?.name || 'Allgemein', position: p, plan: p?.plan, earnings: p?.earnings, thesis: s.theses[key], reaction, drawdown: p?.risk?.fromHigh });
    redraw();
  };
  const save = async () => {
    if (!d.text.trim()) { toast('Schreib einen Satz dazu.', 'bad'); text.focus(); return; }
    const t = journalTemplate(d.occ);
    const ok = await attempt(() => api.addJournal({ key, text: d.text, title: d.title, kind: t?.kind || occ.kind, template: d.occ === 'notiz' ? '' : d.occ, occasion: occ.name, outcome: occ.kind === 'review' ? d.outcome : '' }), 'Eingetragen');
    if (ok) { drafts.set(slot(fixed), { ...blank(fixed), key: d.key }); facts.delete(key); text.blur(); redraw(); }
  };

  fill(f.el,
    fixed ? null : h('label', { class: 'field' }, 'Aktie', h('select', { onchange: (e) => { d.key = e.target.value; d.unsure = []; e.target.blur(); redraw(); } }, h('option', { value: '' }, 'Allgemein, keine Aktie'),
      ['Im Depot', 'Watchlist'].map((g) => { const l = options.filter((o) => o.group === g); return l.length ? h('optgroup', { label: g }, l.map((o) => h('option', { value: o.id, selected: d.key === o.id }, o.name))) : null; }))),
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Anlass' }, OCCASIONS.map((o) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(d.occ === o.id), onclick: () => { d.occ = o.id; redraw(); } }, o.name))),
    factsBox,
    h('label', { class: 'field' }, h('span', { class: 'split' }, h('b', { class: 'jf-ask' }, occ.ask), h('button', { class: 'link small', type: 'button', onclick: guide }, 'Leitfragen')), title, text),
    d.unsure.length ? h('p', { class: 'small warn-t' }, `Diese Zahlen von Claude stehen so nicht in den Daten: ${d.unsure.join(', ')}. Prüf sie.`) : null,
    d.ask ? h('p', { class: 'jf-q small' }, h('b', null, 'Claude fragt: '), d.ask) : null,
    d.notes.trim() ? h('button', { class: 'link small', type: 'button', onclick: () => { Object.assign(d, { text: d.notes, notes: '', ask: '', unsure: [] }); redraw(); } }, 'Meine Stichworte zurückholen') : null,
    occ.kind === 'review' ? h('div', { class: 'field' }, h('span', { class: 'small' }, 'Deine These'), seg([['', 'offen'], ...REVIEW_OUTCOMES.map(([v, l]) => [v, l.replace('These ', '')])], d.outcome, (v) => { d.outcome = v; redraw(); }, 'Fazit')) : null,
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Eintragen'),
      hasKey && key && stock ? h('button', { class: 'btn', type: 'button', disabled: busy, title: 'Claude schreibt aus den Zahlen und deinen Stichworten einen Entwurf', onclick: write }, 'Mit Claude formulieren') : null,
      !hasKey && key && stock ? h('span', { class: 'mute small' }, 'Mit einem Claude-Key schreibt Claude dir aus Stichworten einen Entwurf.') : null),
    key ? jobLine(jid) : null);
}

// ------------------------------------------------------------------ entries
const open = new Map();    // entry id -> 'edit' | comparison data
const SHORT = ['price', 'pe', 'peForward', 'revenueGrowth', 'operatingMargin', 'roic', 'roe', 'fcfYield'];

export function journalList(entries, ctx, names) {
  return h('div', { class: 'journal' }, entries.map((j) => entry(j, ctx, names)));
}

function entry(j, ctx, names) {
  const st = open.get(j.id), m = j.figures?.m, meta = { currency: j.figures?.currency, quote: j.figures?.quote };
  const go = () => (/^W:/.test(j.key) ? ctx.go('company', j.key) : ctx.go('position', j.key));
  const head = h('div', { class: 'when' }, date(j.date), h('span', { class: 'tag' }, NAMES[j.template] || j.occasion || KIND[j.kind] || 'Notiz'),
    j.outcome ? h('span', { class: 'tag ' + (j.outcome === 'gebrochen' ? 'bad' : j.outcome === 'geschwächt' ? 'warn' : 'good') }, 'These ' + j.outcome) : null,
    names && j.key ? h('button', { class: 'link small', type: 'button', onclick: go }, names[j.key] || j.key.replace(/^W:/, '')) : null,
    h('span', { class: 'je-acts' },
      h('button', { class: 'link small', type: 'button', onclick: () => { if (st?.edit) open.delete(j.id); else open.set(j.id, { edit: true, title: j.title || '', text: j.text }); ctx.rerender(); } }, st?.edit ? 'Abbrechen' : 'Bearbeiten'),
      h('button', { class: 'link small', type: 'button', onclick: async () => { if (await confirmBox('Eintrag löschen?', 'Der Journaleintrag wird gelöscht.', 'Löschen', true)) attempt(() => api.deleteJournal(j.id)); } }, 'Löschen')));
  if (st?.edit) return h('div', { class: 'entry ' + j.kind }, head, h('div', { class: 'form' },
    h('input', { type: 'text', value: st.title, placeholder: 'Überschrift (freiwillig)', 'aria-label': 'Überschrift', oninput: (e) => { st.title = e.target.value; } }),
    h('textarea', { rows: Math.min(16, j.text.split('\n').length + 3), value: st.text, 'aria-label': 'Text', oninput: (e) => { st.text = e.target.value; } }),
    h('div', null, h('button', { class: 'btn small primary', type: 'button', onclick: async () => { if (await attempt(() => api.updateJournal(j.id, { text: st.text, title: st.title }), 'Gespeichert')) open.delete(j.id); ctx.rerender(); } }, 'Speichern'))));
  const compare = async () => {
    if (st?.rows) { open.delete(j.id); ctx.rerender(); return; }
    const r = await attempt(() => api.journalCompare(j.id));
    if (r) { open.set(j.id, { rows: r.rows }); ctx.rerender(); }
  };
  return h('div', { class: 'entry ' + j.kind }, head,
    j.title ? h('b', { class: 'je-t' }, j.title) : null, h('p', null, j.text),
    m ? h('div', { class: 'je-f small' }, h('span', { class: 'mute' }, 'An dem Tag: '), SHORT.filter((k) => isNum(m[k])).slice(0, 6).map((k) => h('span', { class: 'num' }, `${figure(k).short} ${show(k, m[k], meta)}`)), h('button', { class: 'link small', type: 'button', onclick: compare }, st?.rows ? 'Schließen' : 'Damals und heute')) : null,
    st?.rows ? h('div', { class: 'tablewrap' }, h('table', { class: 'je-c' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', { class: 'r' }, date(j.date)), h('th', { class: 'r' }, 'heute'), h('th', null, ''))),
      h('tbody', null, st.rows.map((r) => h('tr', null, h('td', null, r.label), h('td', { class: 'r' }, r.thenText), h('td', { class: 'r strong' }, r.nowText), h('td', { class: 'small ' + (r.better === true ? 'up' : r.better === false ? 'down' : 'mute') }, r.better === true ? '✓ besser' : r.better === false ? '✕ schlechter' : '–')))))) : null);
}
