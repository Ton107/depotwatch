import { h } from '../dom.js';
import { card, seg, attempt, toast, confirmBox } from '../ui.js';
import { api } from '../api.js';
import { percent, plain } from '../figures.js';
import { start, running, jobLine, marked, costText, auditLine } from '../jobs.js';

const at = (ms) => new Date(ms).toLocaleString('de-DE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const DEPTH = { schnell: 'Schnell', gruendlich: 'Gründlich', maximal: 'Maximal' };
const TONE = { stark: 'good', solide: 'good', mittel: '', gemischt: '', schwach: 'bad', 'günstig': 'good', fair: '', teuer: 'warn', 'sehr teuer': 'bad', bestätigt: 'good', gestützt: 'good', offen: '', geschwächt: 'warn', widerlegt: 'bad', gebrochen: 'bad', hoch: 'good', niedrig: 'warn' };
let options = null;
let depth = null;

/** Choice of the thinking depth, shared by all pages. */
export function depthPicker(redraw) {
  if (!options) { api.claudeOptions().then((o) => { options = o; depth ||= o.depth; redraw(); }).catch(() => {}); return null; }
  return seg(options.depths.map((d) => [d.id, d.label]), depth, (d) => { depth = d; redraw(); }, 'Denktiefe');
}
export const currentDepth = () => depth || undefined;
export const depthHint = () => { const d = options?.depths.find((x) => x.id === depth); return d ? `${options.models.find((m) => m.id === options.model)?.label.replace(/ \(.*/, '') || options.model}${d.max ? `, kostet höchstens etwa ${d.max < 1 ? `${Math.round(d.max * 100)} US-Cent` : `${plain(d.max, 2)} $`}` : ''}.` : ''; };
export const resetDepth = () => { options = null; };

export function claudePart(v) {
  const d = v.data;
  if (!d.hasClaude) return card('Analyse mit Claude', null, h('p', null, 'Trag in den Einstellungen deinen Claude-API-Key ein. Danach liest Claude hier alle Zahlen dieser Aktie, die Nachrichten und die Pflichtmeldungen und schreibt dir eine ausführliche Analyse mit Szenarien und Kill-Kriterien.'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => v.ctx.go('settings') }, 'Key eintragen'));
  const jid = `analyse|${d.id}`, busy = running(jid), list = d.analyses || [], shown = v.analysis || list[0];
  const run = () => { v.analysis = null; start(jid, () => api.companyAnalyse(v.id, { depth: currentDepth() }), async (r) => { if (r) { await v.load(true); toast('Analyse fertig'); } else v.paint(); }); v.paint(); };
  return [
    card(list.length ? 'Neue Analyse' : 'Analyse mit Claude', depthPicker(() => v.paint()),
      h('p', { class: 'small' }, list.length ? 'Claude kennt die letzte Analyse und schreibt dazu, was sich seitdem verändert hat.' : 'Claude bekommt alle Zahlen dieser Seite, die Nachrichten der letzten Wochen, Pflichtmeldungen, Insider-Geschäfte und deine These. Stückzahlen und Beträge bleiben auf deinem Mac.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', disabled: busy, onclick: run }, list.length ? 'Neu analysieren' : 'Analyse starten'), h('span', { class: 'mute small' }, depthHint(), ' Du kannst währenddessen weiterarbeiten.')),
      jobLine(jid)),
    shown?.answer ? report(v, shown) : null,
    questions(v),
    list.length > 1 ? card('Frühere Analysen', null, h('div', { class: 'rows' }, list.map((a) => h('div', { class: 'row3' }, h('button', { class: 'link', type: 'button', onclick: async () => { v.analysis = a.answer ? a : await attempt(() => api.analysisById(v.id, a.id)); v.paint(); v.el.scrollIntoView({ block: 'start' }); } }, at(a.at)), h('span', { class: 'mute small' }, [DEPTH[a.depth], costText(a.cost)].filter(Boolean).join(' · ')),
      h('button', { class: 'link small', type: 'button', onclick: async () => { if (await confirmBox('Analyse löschen?', `Die Analyse vom ${at(a.at)} wird gelöscht.`, 'Löschen', true)) { await attempt(() => api.deleteAnalysis(v.id, a.id)); v.analysis = null; v.load(true); } } }, 'Löschen'))))) : null,
  ];
}

const tag = (t) => (t ? h('span', { class: 'tag ' + (TONE[t] || '') }, t) : null);

function report(v, a) {
  const x = a.answer, M = a.audit?.marks || {}, t = (path, text) => marked(text, M[path]), d = v.data;
  const block = (title, right, ...body) => (body.flat().some(Boolean) ? h('section', { class: 'an' }, h('header', null, h('h3', null, title), right || null), ...body) : null);
  const pairs = (key, list, a1, b1) => (list?.length ? h('ul', { class: 'an-list' }, list.map((p, i) => h('li', null, h('b', null, t(`${key}.${i}.${a1}`, p[a1]), /[.:!?]$/.test(p[a1]) ? '' : ':'), ' ', t(`${key}.${i}.${b1}`, p[b1])))) : null);
  const S = x.szenarien, names = { bear: 'Bär', base: 'Basis', bull: 'Bulle' };
  const kills = x.kill || [], saved = v.opts.kills || [];
  return h('article', { class: 'card report' },
    h('header', { class: 'report-h' }, h('div', null, h('h2', null, `Analyse vom ${at(a.at)}`), h('p', { class: 'mute small' }, [DEPTH[a.depth], a.sources?.statements && `Zahlen: ${a.sources.statements}${a.sources.end ? ` bis ${a.sources.end.split('-').reverse().join('.')}` : ''}`, a.sources?.news ? `${a.sources.news} Artikel` : '', costText(a.cost)].filter(Boolean).join(' · '))),
      h('div', { class: 'actions' }, v.opts.onThesis ? h('button', { class: 'btn small', type: 'button', title: 'Füllt den Entwurf deiner These mit Gründen, Gegenargument und Kill-Kriterien', onclick: () => v.opts.onThesis(thesisText(x), kills) }, 'These vorbereiten') : null, v.opts.onJournal ? h('button', { class: 'btn small', type: 'button', onclick: () => v.opts.onJournal(journalText(d, x), 'Analyse von Claude') }, 'Ins Journal') : null)),
    h('p', { class: 'an-lead' }, t('kurzfazit', x.kurzfazit)),
    auditLine(a.audit),
    x.veraenderung ? block('Was sich verändert hat', null, h('p', null, t('veraenderung', x.veraenderung))) : null,
    h('div', { class: 'an-two' },
      block('Geschäft', tag(x.geschaeft?.urteil), x.geschaeft?.text ? h('p', null, t('geschaeft.text', x.geschaeft.text)) : null),
      block('Bewertung', tag(x.bewertung?.urteil), x.bewertung?.text ? h('p', null, t('bewertung.text', x.bewertung.text)) : null),
      block('Stärken', null, pairs('staerken', x.staerken, 'punkt', 'beleg')), block('Schwächen', null, pairs('schwaechen', x.schwaechen, 'punkt', 'beleg'))),
    block('Was das Geschäft treibt', null, pairs('treiber', x.treiber, 'titel', 'text')),
    h('div', { class: 'an-two' }, block('Qualität der Gewinne', null, x.gewinnqualitaet ? h('p', null, t('gewinnqualitaet', x.gewinnqualitaet)) : null), block('Bilanz', null, x.bilanz ? h('p', null, t('bilanz', x.bilanz)) : null)),
    block('Was im Kurs steckt', null, x.eingepreist ? h('p', null, t('eingepreist', x.eingepreist)) : null),
    x.nachrichten?.length ? block('Was die Nachrichten bedeuten', null, h('ul', { class: 'an-list' }, x.nachrichten.map((n, i) => h('li', null, t(`nachrichten.${i}.text`, n.text), n.datum ? h('span', { class: 'mute small' }, ` (${n.datum})`) : null)))) : null,
    S ? block('Szenarien', h('button', { class: 'btn small', type: 'button', onclick: async () => { const n = await attempt(() => api.companyAssume(v.id, { scenarios: S }), 'Szenarien übernommen'); if (n) { v.set(n); v.go('value'); } } }, 'In den Rechner übernehmen'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'an-sc' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', { class: 'r' }, 'Wachstum'), h('th', { class: 'r' }, 'Marge'), h('th', { class: 'r' }, 'KGV'), h('th', null, 'Was dafür passieren muss'))),
        h('tbody', null, ['bear', 'base', 'bull'].filter((k) => S[k]).map((k) => h('tr', null, h('td', null, h('b', null, names[k])), h('td', { class: 'r' }, percent(S[k].growth)), h('td', { class: 'r' }, percent(S[k].margin)), h('td', { class: 'r' }, plain(S[k].pe)), h('td', { class: 'small' }, S[k].text))))))) : null,
    x.these?.length ? block('Deine These im Test', null, h('ul', { class: 'an-list' }, x.these.map((p, i) => h('li', null, tag(p.status), ' ', h('b', null, t(`these.${i}.punkt`, p.punkt), /[.:!?]$/.test(p.punkt) ? '' : ':'), ' ', t(`these.${i}.text`, p.text))))) : null,
    x.gegenthese ? block('Das stärkste Gegenargument', null, h('p', null, t('gegenthese', x.gegenthese))) : null,
    kills.length ? block('Vorschläge für Kill-Kriterien', null, h('div', { class: 'chips' }, kills.map((k) => (v.opts.onKill ? h('button', { class: 'chip', type: 'button', disabled: saved.includes(k), title: 'In deine These übernehmen', onclick: (e) => { v.opts.onKill(k); e.target.textContent = '✓ ' + k; e.target.disabled = true; } }, (saved.includes(k) ? '✓ ' : '+ ') + k) : h('span', { class: 'chip' }, k))))) : null,
    h('div', { class: 'an-two' },
      x.beobachten?.length ? block('Worauf du achten solltest', null, h('ul', { class: 'an-list' }, x.beobachten.map((b, i) => h('li', null, t(`beobachten.${i}.was`, b.was), b.wann ? h('span', { class: 'mute small' }, ` (${b.wann})`) : null)))) : null,
      x.fragen?.length ? block('Fragen an dich', null, h('ul', { class: 'an-list' }, x.fragen.map((q, i) => h('li', null, t(`fragen.${i}`, q))))) : null),
    x.luecken?.length || x.sicherheit?.grund ? block('Was offen bleibt', tag(x.sicherheit?.stufe ? `Sicherheit ${x.sicherheit.stufe}` : ''), x.sicherheit?.grund ? h('p', { class: 'small' }, t('sicherheit.grund', x.sicherheit.grund)) : null, x.luecken?.length ? h('ul', { class: 'an-list small' }, x.luecken.map((q, i) => h('li', null, t(`luecken.${i}`, q)))) : null) : null,
    h('p', { class: 'mute small' }, 'Claude kann sich irren und kennt deine Lebenslage nicht. Das ist keine Anlageberatung.'));
}

function journalText(d, x) {
  const l = (title, list, f) => (list?.length ? `\n\n${title}:\n${list.slice(0, 4).map((p) => '– ' + f(p)).join('\n')}` : '');
  return `${x.kurzfazit}${l('Dafür', x.staerken, (p) => `${p.punkt} ${p.beleg}`)}${l('Dagegen', x.schwaechen, (p) => `${p.punkt} ${p.beleg}`)}${l('Beobachten', x.beobachten, (p) => `${p.was}${p.wann ? ` (${p.wann})` : ''}`)}`;
}

function thesisText(x) {
  const l = (title, items) => (items?.length ? `${title}\n${items.map((t) => '– ' + t).join('\n')}\n\n` : '');
  return (l('Warum das Geschäft gut ist', x.staerken?.slice(0, 4).map((p) => `${p.punkt}: ${p.beleg}`)) + l('Wovon es abhängt', x.treiber?.slice(0, 4).map((p) => `${p.titel}: ${p.text}`)) + l('Was im Kurs steckt', x.eingepreist ? [x.eingepreist] : []) + l('Das stärkste Gegenargument', x.gegenthese ? [x.gegenthese] : [])).trim();
}

function questions(v) {
  const d = v.data, jid = `frage|${d.id}`, busy = running(jid);
  const box = h('textarea', { rows: 2, placeholder: 'z. B. Wie stark hängt der Gewinn an der Bruttomarge?', value: v.ask || '', oninput: (e) => { v.ask = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); } });
  const send = () => {
    const q = (v.ask || '').trim();
    if (q.length < 3 || running(jid)) return;
    start(jid, () => api.companyAsk(v.id, q), async (r) => { if (r) { v.ask = ''; await v.load(true); } else v.paint(); });
    v.paint();
  };
  return card('Frag Claude zu diesen Zahlen', null,
    h('div', { class: 'form' }, box, h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', disabled: busy, onclick: send }, 'Fragen'), h('span', { class: 'mute small' }, 'Claude antwortet nur aus den Daten dieser Seite.')), jobLine(jid)),
    busy && v.ask ? h('p', { class: 'mute small' }, v.ask) : null,
    d.questions?.length ? h('div', { class: 'qa' }, d.questions.map((q) => h('div', null, h('div', { class: 'split' }, h('b', null, q.q), h('button', { class: 'link small', type: 'button', onclick: async () => { await attempt(() => api.deleteQuestion(v.id, q.at)); v.load(true); } }, 'Löschen')), h('p', null, marked(q.a, q.marks)), h('p', { class: 'mute small' }, [at(q.at), costText(q.cost)].filter(Boolean).join(' · '))))) : null);
}
