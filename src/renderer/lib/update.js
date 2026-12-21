import { h } from './dom.js';
import { modal, attempt } from './ui.js';
import { date } from './format.js';

/** Small notice at the bottom of the sidebar when a newer version is out. */
export function updateButton(s, ctx) {
  const u = s.update;
  if (!u?.available || u.latest === u.skipped) return null;
  return h('button', { class: 'update-pill', type: 'button', onclick: () => updateDialog(s, ctx), title: 'Neue Version von Depotwatch' },
    h('span', { class: 'update-dot' }), `Version ${u.latest} ist da`);
}

/** Release notes as plain text with headings and bullets; no HTML from the web. */
function notesView(md) {
  const out = [];
  let list = null;
  for (const raw of String(md || '').split('\n').slice(0, 80)) {
    const line = raw.trim();
    const clean = (t) => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    if (/^#{1,4}\s/.test(line)) { list = null; out.push(h('h3', { class: 'update-h' }, clean(line.replace(/^#+\s*/, '')))); }
    else if (/^[-*]\s/.test(line)) { if (!list) { list = h('ul', null); out.push(list); } list.append(h('li', null, clean(line.slice(2)))); }
    else if (line) { list = null; out.push(h('p', null, clean(line))); }
  }
  return out;
}

export function updateDialog(s, ctx) {
  const u = s.update;
  return modal((close) => [
    h('h2', null, `Depotwatch ${u.latest}`),
    h('p', { class: 'mute small' }, `Du nutzt Version ${u.current}${u.publishedAt ? ` · veröffentlicht am ${date(u.publishedAt)}` : ''}`),
    u.notes ? h('div', { class: 'update-notes' }, notesView(u.notes)) : null,
    h('p', { class: 'small' }, u.asset
      ? `Lade ${u.asset.name} herunter und ersetze die App wie beim ersten Mal. Deine Daten bleiben erhalten.`
      : 'Auf der Release-Seite findest du die passende Datei für deinen Computer. Deine Daten bleiben erhalten.'),
    h('div', { class: 'actions' },
      u.asset ? h('button', { class: 'btn primary', type: 'button', onclick: () => { ctx.api.openExternal(u.asset.url); close(true); } }, 'Herunterladen') : null,
      h('button', { class: 'btn', type: 'button', onclick: () => ctx.api.openExternal(u.url) }, 'Release-Seite'),
      h('div', { class: 'grow' }),
      h('button', { class: 'link small', type: 'button', onclick: async () => { await attempt(() => ctx.api.skipUpdate(u.latest), 'Diese Version wird nicht mehr angezeigt'); close(false); } }, 'Diese Version überspringen')),
  ], { wide: true });
}
