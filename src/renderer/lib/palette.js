/**
 * Quick search (⌘K / Ctrl+K): jump to pages and positions, run actions.
 */
import { h, clear, icon } from './dom.js';
import { attempt } from './ui.js';
import { decisionModal, planModal } from '../views/position.js';
import { openCompany } from '../views/company.js';
import { openPart } from './company/view.js';

let dlg = null;

function itemsFor(ctx, nav) {
  const s = ctx.state;
  const items = [];
  for (const [view, label] of nav) items.push({ kind: 'Seite', label, icon: view, run: () => ctx.go(view) });
  items.push(
    { kind: 'Seite', label: 'Jahresbericht', icon: 'report', run: () => ctx.go('report', String(new Date().getFullYear())) },
    { kind: 'Seite', label: 'Einrichtung erneut starten', icon: 'setup', run: () => ctx.go('setup') },
    { kind: 'Aktion', label: 'Kurse aktualisieren', icon: 'refresh', run: () => attempt(() => ctx.api.refresh(), 'Aktualisiert') },
    { kind: 'Aktion', label: 'Depot importieren', icon: 'data', run: () => ctx.go('data') },
    { kind: 'Aktion', label: 'Radar jetzt prüfen', icon: 'radar', run: () => { ctx.go('radar'); attempt(() => ctx.api.runRadar({})); } },
    { kind: 'Aktion', label: 'Kalender und Quartalszahlen aktualisieren', icon: 'calendar', run: () => { ctx.go('calendar'); attempt(() => ctx.api.runCalendar()); } },
    { kind: 'Aktion', label: 'Alle Geschäftszahlen laden', icon: 'companies', run: () => { ctx.go('companies'); attempt(() => ctx.api.companyLoadAll({})); } },
    { kind: 'Aktion', label: 'Aktien suchen nach Kriterien', icon: 'ideas', run: () => ctx.go('ideas') },
    { kind: 'Aktion', label: 'Sparrate verteilen', icon: 'allocation', run: () => ctx.go('allocation') },
    { kind: 'Aktion', label: 'Verbindungen testen (Diagnose)', icon: 'settings', run: () => ctx.go('settings') },
  );
  const more = (x, id, key) => {
    items.push({ kind: 'Zahlen', label: `Fundamental: ${x.name}`, icon: 'companies', hidden: true, run: () => { openPart(id, 'overview'); openCompany(ctx, { id, key }); } });
    if (s.hasApiKey) items.push({ kind: 'Claude', label: `Analyse: ${x.name}`, icon: 'claude', hidden: true, run: () => { openPart(id, 'claude'); openCompany(ctx, { id, key }); } });
    items.push({ kind: 'Journal', label: `Journal: ${x.name}`, icon: 'journal', hidden: true, run: () => openCompany(ctx, { id, key }, 'thesis') });
  };
  for (const p of s.positions || []) {
    items.push({ kind: 'Position', label: p.name, sub: p.isin || p.symbol || '', logo: p, run: () => ctx.go('position', p.key) });
    if (p.assetClass === 'STOCK' && p.symbol) more(p, p.key, p.key);
    items.push({ kind: 'Check', label: `Kauf prüfen: ${p.name}`, icon: 'check', hidden: true, run: () => decisionModal(ctx, { key: p.key, name: p.name, side: 'buy' }) });
    items.push({ kind: 'Check', label: `Verkauf prüfen: ${p.name}`, icon: 'check', hidden: true, run: () => decisionModal(ctx, { key: p.key, name: p.name, side: 'sell' }) });
    if (p.symbol) items.push({ kind: 'Plan', label: `Tranchenplan: ${p.name}`, icon: 'plan', hidden: true, run: () => { const pl = (s.plans || []).find((x) => x.key === p.key); planModal(ctx, { plan: pl, key: p.key, symbol: p.symbol, name: p.name, currency: p.quoteCurrency, price: p.priceLocal }); } });
  }
  for (const w of s.watchlist || []) {
    items.push({ kind: 'Watchlist', label: w.name, sub: w.symbol, logo: w, run: () => openCompany(ctx, { id: `W:${w.symbol}` }) });
    if (!(s.positions || []).some((p) => p.symbol === w.symbol)) more(w, `W:${w.symbol}`, '');
    items.push({ kind: 'Check', label: `Kauf prüfen: ${w.name}`, icon: 'check', hidden: true, run: () => decisionModal(ctx, { symbol: w.symbol, watchId: w.id, name: w.name, side: 'buy' }) });
  }
  return items;
}

const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function openPalette(ctx, nav) {
  if (!dlg) {
    dlg = h('dialog', { id: 'palette', 'aria-label': 'Schnellsuche' });
    document.body.append(dlg);
  }
  const all = itemsFor(ctx, nav);
  let sel = 0;
  let shown = [];
  const input = h('input', { type: 'search', placeholder: 'Seite, Position oder Aktion suchen …', 'aria-label': 'Suche', autocomplete: 'off' });
  const list = h('div', { class: 'pal-list', role: 'listbox' });
  const draw = () => {
    const q = norm(input.value).split(/\s+/).filter(Boolean);
    shown = all.filter((it) => (q.length ? q.every((w) => norm(`${it.label} ${it.sub || ''} ${it.kind}`).includes(w)) : !it.hidden)).slice(0, 40);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    clear(list).append(...(shown.length ? shown.map((it, i) => h('button', { type: 'button', role: 'option', class: i === sel ? 'on' : '', 'aria-selected': String(i === sel), onclick: () => run(it), onmousemove: () => { if (sel !== i) { sel = i; draw(); } } },
      it.icon ? icon(it.icon) : h('span', { class: 'pal-ico' }),
      h('span', { class: 'pal-label' }, it.label, it.sub ? h('span', { class: 'mute small' }, '  ' + it.sub) : null),
      h('span', { class: 'tag' }, it.kind))) : [h('div', { class: 'mute small', style: { padding: '12px' } }, 'Nichts gefunden.')]));
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  const run = (it) => { dlg.close(); setTimeout(() => it.run(), 0); };
  input.addEventListener('input', () => { sel = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(shown.length - 1, sel + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && shown[sel]) { run(shown[sel]); e.preventDefault(); }
  });
  clear(dlg).append(h('div', { class: 'pal' }, input, list, h('div', { class: 'pal-foot small mute' }, '↑↓ auswählen · ↵ öffnen · esc schließen · Tipp: „fundamental“, „analyse“, „journal“ oder „prüfen“ dazuschreiben')));
  draw();
  dlg.showModal();
  input.focus();
}
