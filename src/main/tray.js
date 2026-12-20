'use strict';
/**
 * Menu bar (macOS) / system tray (Windows, Linux) item.
 * The title shows today's performance; the native menu lists every position.
 * Menu items get a click action so macOS shows them in normal (not greyed-out) text.
 */
const path = require('node:path');
const { Tray, Menu, nativeImage } = require('electron');

const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±');
const pct = (v) => `${sign(v)}${Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const money = (v, cur) => `${sign(v)}${Math.abs(v).toLocaleString('de-DE', { maximumFractionDigits: 0 })} ${cur === 'EUR' ? '€' : cur}`;

const MODES = [
  ['both', 'Prozent und Betrag'],
  ['pct', 'Nur Prozent'],
  ['abs', 'Nur Betrag'],
  ['icon', 'Nur Symbol'],
];

class TrayController {
  constructor({ assetsDir, open, refresh, setMode, quit }) {
    this.assetsDir = assetsDir;
    this.open = open;
    this.refresh = refresh;
    this.setMode = setMode;
    this.quit = quit;
    this.tray = null;
    this.icon = nativeImage.createFromPath(path.join(assetsDir, 'trayTemplate.png'));
    this.icon.setTemplateImage(true);
  }

  fmt(mode, p, a, cur) {
    if (mode === 'pct') return pct(p);
    if (mode === 'abs') return money(a, cur);
    return `${pct(p)}   ${money(a, cur)}`;
  }

  update(s) {
    const mode = s.settings.tray?.mode || 'both';
    if (mode === 'off') { this.destroy(); return; }
    if (!this.tray) {
      this.tray = new Tray(this.icon);
      this.tray.setIgnoreDoubleClickEvents?.(true);
    }
    const has = s.totals.positions > 0 && s.positions.some((p) => p.priced);
    const t = s.totals;
    const shown = mode === 'icon' ? 'both' : mode;
    if (process.platform === 'darwin') {
      const title = !has || mode === 'icon' ? '' : `${t.dayAbs >= 0 ? '▲' : '▼'} ${mode === 'abs' ? money(t.dayAbs, s.base) : pct(t.dayPct) + (mode === 'both' ? ' · ' + money(t.dayAbs, s.base) : '')}`;
      this.tray.setTitle(title, { fontType: 'monospacedDigit' });
      this.tray.setImage(mode === 'icon' || !has ? this.icon : nativeImage.createEmpty());
    }
    this.tray.setToolTip(has ? `Depotwatch · heute ${this.fmt(shown, t.dayPct, t.dayAbs, s.base)}` : 'Depotwatch');

    const items = [];
    items.push({ label: has ? `Heute   ${this.fmt(shown, t.dayPct, t.dayAbs, s.base)}` : (s.empty ? 'Noch kein Depot importiert' : 'Kurse werden geladen …'), click: () => this.open('overview') });
    if (has && t.cost) items.push({ label: `Seit Kauf   ${this.fmt(shown, t.unrealPct, t.unreal, s.base)}`, click: () => this.open('overview') });
    items.push({ type: 'separator' });
    for (const p of s.positions.slice(0, 18)) {
      items.push({
        label: p.priced ? `${p.name}   ${this.fmt(shown, p.dayPct, p.dayAbs, s.base)}` : `${p.name}   –`,
        click: () => this.open('position', p.key),
      });
    }
    if (s.positions.length) items.push({ type: 'separator' });
    const attention = (s.radar.items || []).filter((i) => i.status === 'betroffen' || i.status === 'beobachten');
    if (s.radar.date) items.push({ label: attention.length ? `Radar: ${attention.length} × beachten` : 'Radar: alles ruhig', click: () => this.open('radar') });
    const n = s.calendar.next;
    if (n) items.push({ label: `Nächster Termin: ${n.title} · ${n.day.slice(8, 10)}.${n.day.slice(5, 7)}.${n.time ? ' ' + n.time : ''}`.slice(0, 80), click: () => this.open('calendar') });
    if (s.radar.date || n) items.push({ type: 'separator' });
    items.push({
      label: 'Anzeige in der Menüleiste',
      submenu: [
        ...MODES.map(([k, l]) => ({ label: l, type: 'radio', checked: mode === k, click: () => this.setMode(k) })),
        { type: 'separator' },
        { label: 'Ausblenden (über das Dock wieder einschalten)', click: () => this.setMode('off') },
      ],
    });
    items.push({ label: 'Jetzt aktualisieren', click: () => this.refresh() });
    items.push({ label: 'Depotwatch öffnen …', click: () => this.open('overview') });
    items.push({ type: 'separator' });
    items.push({ label: 'Beenden', click: () => this.quit() });
    this.tray.setContextMenu(Menu.buildFromTemplate(items));
  }

  destroy() {
    if (this.tray) { this.tray.destroy(); this.tray = null; }
  }
}

module.exports = { TrayController };
