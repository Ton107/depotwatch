import { h, link } from '../lib/dom.js';
import { pct, date, ago, STATUS_NAMES, TYP_NAMES, RULE_TEXT, headline } from '../lib/format.js';
import { logo, attempt, emptyState, spinner } from '../lib/ui.js';

const open = new Set();
const ORDER = ['betroffen', 'beobachten', 'rauschen', 'ruhig', 'offen'];
let filter = 'all';

export function render(root, s, ctx) {
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Radar'), h('div', { class: 'grow' }),
    h('span', { class: 'mute small' }, s.radar.date ? `zuletzt geprüft ${s.radar.date === s.today ? 'heute' : 'am ' + date(s.radar.date)}${s.radar.usedClaude ? ' · mit Claude' : ' · Schlüsselwort-Regeln'}` : 'noch nicht geprüft'),
    h('button', { class: 'btn primary', type: 'button', disabled: s.radar.running || !s.positions.length, onclick: () => attempt(() => ctx.api.runRadar({})) }, s.radar.running ? [spinner(), ' läuft'] : 'Jetzt prüfen')));

  if (!s.positions.length) { root.append(emptyState('Keine Positionen', 'Importiere zuerst dein Depot.', h('button', { class: 'btn primary', onclick: () => ctx.go('data') }, 'Zum Import'))); return; }
  if (s.radar.msg) root.append(h('div', { class: 'notice ' + (/fehlgeschlagen/.test(s.radar.msg) ? 'bad' : 'info') }, s.radar.msg));
  if (!s.hasApiKey) root.append(h('div', { class: 'notice info' }, h('div', null,
    h('b', null, 'Ohne Claude-API-Key '), 'ordnet das Radar Schlagzeilen mit festen Schlüsselwort-Regeln ein. Das ist bewusst vorsichtig. Mit einem Key in den ',
    h('button', { class: 'link', type: 'button', onclick: () => ctx.go('settings') }, 'Einstellungen'), ' erkennt Claude Zusammenhänge genauer. Die Regeln für die Ampel bleiben dieselben.')));

  const items = (s.radar.items || []).slice().sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.weight - a.weight);
  const counts = s.radar.counts || {};
  root.append(h('div', { class: 'chips' },
    h('button', { class: 'chip', type: 'button', 'aria-pressed': String(filter === 'all'), onclick: () => { filter = 'all'; ctx.rerender(); } }, `Alle (${items.length})`),
    ORDER.filter((st) => counts[st]).map((st) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(filter === st), onclick: () => { filter = st; ctx.rerender(); } }, h('i', { class: 'dot ' + st, style: { marginRight: '6px', verticalAlign: '-1px' } }), `${STATUS_NAMES[st]} (${counts[st]})`))));

  const shown = items.filter((i) => filter === 'all' || i.status === filter);
  root.append(h('section', { class: 'card flush' }, h('div', { class: 'list' }, shown.map((i) => {
    const isOpen = open.has(i.key);
    const thesis = s.theses[i.key];
    const severe = i.status === 'betroffen' || i.status === 'beobachten';
    return h('div', { class: 'item click', tabindex: 0, 'aria-expanded': String(isOpen),
      onclick: (e) => { if (e.target.closest('a,button.link')) return; isOpen ? open.delete(i.key) : open.add(i.key); ctx.rerender(); },
      onkeydown: (e) => { if (e.key === 'Enter') { isOpen ? open.delete(i.key) : open.add(i.key); ctx.rerender(); } } },
      h('div', { class: 'namecell' }, h('i', { class: 'dot ' + i.status }), logo(i)),
      h('div', null, h('span', { class: 'title' }, i.name), h('span', { class: 'mute small' }, '  ' + pct(i.weight, { sign: false, decimals: 1 }))),
      h('span', { class: 'small nowrap ' + (i.status === 'betroffen' ? 'down' : '') }, h('b', null, STATUS_NAMES[i.status])),
      h('div', { class: 'meta' }, i.title || (i.status === 'offen' ? 'Noch nicht geprüft' : (RULE_TEXT[i.rule] || (() => ''))(i.keyType))),
      isOpen ? h('div', { class: 'body' },
        h('p', null, (RULE_TEXT[i.rule] || (() => ''))(i.keyType)),
        severe && thesis?.kill?.length ? h('div', { class: 'notice' }, h('div', null, h('b', null, 'Deine Kill-Kriterien: '), h('ul', null, thesis.kill.map((k) => h('li', null, k))))) : null,
        severe && !thesis ? h('div', { class: 'notice info' }, h('div', null, 'Für diese Position ist noch keine These hinterlegt. ', h('button', { class: 'link', type: 'button', onclick: () => ctx.go('position', i.key) }, 'These anlegen'))) : null,
        (i.heads || []).length ? h('ul', { class: 'heads' }, i.heads.map((x) => h('li', { class: x.key ? 'key' : '' },
          link(x.url, headline(x.title, x.source)),
          x.source ? h('span', { class: 'src' }, x.source) : null,
          h('div', { class: 'tags' },
            h('span', { class: 'tag' }, TYP_NAMES[x.typ] || x.typ),
            h('span', { class: 'tag' }, x.bezug),
            h('span', { class: 'tag' }, x.faktisch ? 'bestätigt' : 'offen'),
            x.gewicht === 'hoch' ? h('span', { class: 'tag bad' }, 'gravierend') : h('span', { class: 'tag' }, 'Routine'),
            x.date ? h('span', { class: 'mute small' }, ago(Date.parse(x.date))) : null)))) : h('p', { class: 'mute' }, 'Keine Schlagzeilen in den letzten 7 Tagen.'),
        h('div', null, h('button', { class: 'link', type: 'button', onclick: () => ctx.go('position', i.key) }, 'Position öffnen'))) : null);
  }))));

  root.append(h('details', { class: 'card' },
    h('summary', null, h('b', null, 'Wie wird eingestuft?')),
    h('div', { style: { marginTop: '10px', display: 'grid', gap: '8px' } },
      h('p', null, 'Maßstab ist ein langfristiger Anleger mit 2+ Jahren Haltedauer. Jede Schlagzeile der letzten 7 Tage (Google News) bekommt vier feste Merkmale: Kategorie, direkt/indirekt, bestätigt/offen und gravierend/Routine. Die Ampel ergibt sich dann aus festen Regeln:'),
      h('ul', null,
        h('li', null, h('b', null, 'Neu bewerten: '), 'bestätigte, gravierende Meldung direkt zum Unternehmen, etwa gesenkte Prognose, Bilanzskandal, Verlust eines Großkunden, Exportverbot, unerwarteter CEO-Abgang, Übernahmeangebot, stark verwässernde Kapitalerhöhung oder gestrichene Dividende.'),
        h('li', null, h('b', null, 'Beobachten: '), 'so eine Entwicklung ist erst angekündigt oder ein Gerücht, oder sie ist bestätigt, betrifft aber Branche oder Wettbewerber.'),
        h('li', null, h('b', null, 'Nur Rauschen: '), 'Kursbewegungen, Marktlage, Analystenmeinungen.'),
        h('li', null, h('b', null, 'Ruhig: '), 'Routine wie Zahlen im Rahmen, kleinere Aufträge, Partnerschaften, oder keine Nachrichten.')),
      h('p', { class: 'mute small' }, 'Schon eingeordnete Schlagzeilen werden gespeichert und nicht erneut bewertet. Ohne neue Nachrichten bleibt das Ergebnis deshalb gleich. Keine Anlageberatung.'))));
}
