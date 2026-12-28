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

const PERIODS = [
  ['day', 'Heute'],
  ['week', '7 Tage'],
  ['month', '30 Tage'],
  ['ytd', 'Seit Jahresbeginn'],
  ['since', 'Seit Kauf'],
];

class TrayController {
  constructor({ assetsDir, open, refresh, setMode, setPeriod, quit }) {
    this.assetsDir = assetsDir;
    this.open = open;
    this.refresh = refresh;
    this.setMode = setMode;
    this.setPeriod = setPeriod || (() => {});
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

  /** Values of the whole depot for a period, or null if the history is not loaded yet. */
  static periodTotals(s, period) {
    const t = s.totals;
    if (period === 'since') return { pct: t.unrealPct, abs: t.unreal };
    if (period === 'day') return { pct: t.dayPct, abs: t.dayAbs };
    const v = t.periods?.[period];
    return v ? { pct: v.pct, abs: v.abs } : null;
  }

  static periodOfPosition(p, period) {
    if (period === 'since') return { pct: p.unrealPct, abs: p.unreal };
    if ((period === 'week' || period === 'month') && Number.isFinite(p.change?.[period])) {
      const c = p.change[period];
      return { pct: c, abs: p.value - p.value / (1 + c / 100) };
    }
    return { pct: p.dayPct, abs: p.dayAbs };
  }

  /** Between two states: only the title moves with the live prices (the menu stays as it is). */
  live(totals) {
    const s = this.last;
    if (!s || !this.tray || process.platform !== 'darwin' || (s.settings.tray?.period || 'day') !== 'day') return;
    const mode = s.settings.tray?.mode || 'both';
    if (mode === 'off' || mode === 'icon' || !(s.totals.positions > 0)) return;
    this.tray.setTitle(`${totals.dayAbs >= 0 ? '▲' : '▼'} ${mode === 'abs' ? money(totals.dayAbs, s.base) : pct(totals.dayPct) + (mode === 'both' ? ' · ' + money(totals.dayAbs, s.base) : '')}`, { fontType: 'monospacedDigit' });
  }

  update(s) {
    this.last = s;
    const mode = s.settings.tray?.mode || 'both';
    if (mode === 'off') { this.destroy(); return; }
    if (!this.tray) {
      this.tray = new Tray(this.icon);
      this.tray.setIgnoreDoubleClickEvents?.(true);
    }
    const has = s.totals.positions > 0 && s.positions.some((p) => p.priced);
    const t = s.totals;
    const shown = mode === 'icon' ? 'both' : mode;
    let period = s.settings.tray?.period || 'day';
    let main = TrayController.periodTotals(s, period);
    if (!main) { period = 'day'; main = TrayController.periodTotals(s, 'day'); }
    const label = PERIODS.find((x) => x[0] === period)?.[1] || 'Heute';
    if (process.platform === 'darwin') {
      const prefix = period === 'day' ? '' : `${{ week: '7T', month: '30T', ytd: 'YTD', since: 'Σ' }[period]} `;
      const title = !has || mode === 'icon' ? '' : `${main.abs >= 0 ? '▲' : '▼'} ${prefix}${mode === 'abs' ? money(main.abs, s.base) : pct(main.pct) + (mode === 'both' ? ' · ' + money(main.abs, s.base) : '')}`;
      this.tray.setTitle(title, { fontType: 'monospacedDigit' });
      this.tray.setImage(mode === 'icon' || !has ? this.icon : nativeImage.createEmpty());
    }
    this.tray.setToolTip(has ? `Depotwatch · ${label} ${this.fmt(shown, main.pct, main.abs, s.base)}` : 'Depotwatch');

    const items = [];
    if (!has) items.push({ label: s.empty ? 'Noch kein Depot importiert' : 'Kurse werden geladen …', click: () => this.open('overview') });
    else {
      for (const [k, l] of PERIODS) {
        const v = TrayController.periodTotals(s, k);
        if (!v || (k === 'since' && !t.cost)) continue;
        items.push({ label: `${k === period ? '● ' : ''}${l}   ${this.fmt(shown, v.pct, v.abs, s.base)}`, click: () => this.open('overview') });
        // before the opening and on weekends: today is 0, so name the last trading day as well
        if (k === 'day' && t.session) {
          const day = new Date(t.session.day + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long' });
          items.push({ label: `Letzter Handelstag (${day})   ${this.fmt(shown, t.session.pct, t.session.abs, s.base)}`, click: () => this.open('overview') });
        }
      }
    }
    items.push({ type: 'separator' });
    if (period !== 'day' && has) items.push({ label: `Positionen: ${label}`, enabled: false });
    for (const p of s.positions.slice(0, 18)) {
      const v = TrayController.periodOfPosition(p, period);
      items.push({
        label: p.priced ? `${p.name}   ${this.fmt(shown, v.pct, v.abs, s.base)}` : `${p.name}   –`,
        click: () => this.open('position', p.key),
      });
    }
    if (s.positions.length) items.push({ type: 'separator' });
    const attention = (s.radar.items || []).filter((i) => i.status === 'betroffen' || i.status === 'beobachten');
    if (s.radar.date) items.push({ label: attention.length ? `Radar: ${attention.length} × beachten` : 'Radar: alles ruhig', click: () => this.open('radar') });
    const n = s.calendar.next;
    if (n) items.push({ label: `Nächster Termin: ${n.title} · ${n.day.slice(8, 10)}.${n.day.slice(5, 7)}.${n.time ? ' ' + n.time : ''}`.slice(0, 80), click: () => this.open('calendar') });
    const reviews = (s.reviews?.thesis || 0) + (s.reviews?.earnings || 0);
    if (reviews) items.push({ label: `${reviews} Überprüfung${reviews > 1 ? 'en' : ''} fällig`, click: () => this.open('journal') });
    if (s.radar.date || n || reviews) items.push({ type: 'separator' });
    items.push({
      label: 'Anzeige in der Menüleiste',
      submenu: [
        ...MODES.map(([k, l]) => ({ label: l, type: 'radio', checked: mode === k, click: () => this.setMode(k) })),
        { type: 'separator' },
        { label: 'Ausblenden (über das Dock wieder einschalten)', click: () => this.setMode('off') },
      ],
    });
    items.push({
      label: 'Zeitraum (Ruhemodus)',
      submenu: [
        ...PERIODS.map(([k, l]) => ({ label: l, type: 'radio', checked: (s.settings.tray?.period || 'day') === k, click: () => this.setPeriod(k) })),
        { type: 'separator' },
        { label: 'Längere Zeiträume schwanken weniger und lenken weniger ab.', enabled: false },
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
