'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const {
  app, BrowserWindow, ipcMain, dialog, shell, Notification, safeStorage, protocol, net, powerMonitor, Menu, nativeTheme,
} = require('electron');

const { Store } = require('./store');
const { Secrets } = require('./secrets');
const { Engine } = require('./engine');
const { TrayController } = require('./tray');
const services = require('../services');
const claude = require('../services/claude');

const RENDERER = path.join(__dirname, '..', 'renderer');
const ASSETS = path.join(__dirname, '..', '..', 'assets');
const DEV = process.argv.includes('--dev');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let engine = null;
let tray = null;
let secrets = null;
let quitting = false;
let pendingRoute = null;
const timers = [];

// ------------------------------------------------------------------ window
function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 840,
    minWidth: 920,
    minHeight: 620,
    show: false,
    title: 'Depotwatch',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#111315' : '#f6f7f9',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 18 },
    icon: path.join(ASSETS, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: DEV,
    },
  });
  win.removeMenu?.();
  win.loadURL('app://depotwatch/index.html');
  win.once('ready-to-show', () => {
    if (!(engine.settings.startHidden && app.getLoginItemSettings().wasOpenedAtLogin)) win.show();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://depotwatch/')) {
      e.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  win.webContents.on('did-finish-load', () => {
    if (pendingRoute) { win.webContents.send('navigate', pendingRoute); pendingRoute = null; }
  });
  win.on('close', (e) => {
    // keep running in the menu bar; quit from the tray or with Cmd+Q
    if (!quitting && (tray?.tray || process.platform === 'darwin')) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => { win = null; });
}

function openWindow(view, key) {
  const route = view ? { view, key } : null;
  if (!win) { pendingRoute = route; createWindow(); return; }
  if (route) win.webContents.send('navigate', route);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// ------------------------------------------------------------------ state push
let pushTimer = null;
// Throttle, not debounce: a steady stream of changes (e.g. while symbols are looked up)
// must not hold back the update; the snapshot is taken when the timer fires.
function pushState() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    const s = engine.snapshot();
    if (win && !win.isDestroyed()) win.webContents.send('state', s);
    tray.update(s);
    if (process.platform === 'darwin' && app.dock) {
      const n = (s.radar.items || []).filter((i) => i.status === 'betroffen').length;
      app.dock.setBadge(n ? String(n) : '');
    }
  }, 150);
}

function notify(title, body, opts = {}) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, silent: false });
  n.on('click', () => openWindow(opts.view || 'overview', opts.key));
  n.show();
}

// ------------------------------------------------------------------ settings side effects
function applySettings(s, before = {}) {
  if (process.platform === 'darwin' && app.dock) {
    if (s.tray?.hideDock && s.tray?.mode !== 'off') app.dock.hide(); else app.dock.show();
  }
  if (before.openAtLogin !== s.openAtLogin) {
    try { app.setLoginItemSettings({ openAtLogin: Boolean(s.openAtLogin), openAsHidden: Boolean(s.startHidden) }); } catch { /* not supported on this platform */ }
  }
  if (before.refreshMinutes !== s.refreshMinutes) schedule();
}

// ------------------------------------------------------------------ background work
function schedule() {
  while (timers.length) clearInterval(timers.pop());
  const minutes = Math.max(1, Number(engine.settings.refreshMinutes) || 2);
  timers.push(setInterval(() => engine.refreshQuotes().catch(() => {}), minutes * 60e3));
  timers.push(setInterval(dailyJobs, 15 * 60e3));
}

async function dailyJobs() {
  const today = new Date();
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  try {
    if (!engine.ledger.open.length) return;
    if (engine.calendar.fetched !== day) await engine.runCalendar();
    engine.morningBriefing();
    if (engine.settings.radar.auto && engine.radar.date !== day) await engine.runRadar();
  } catch { /* status is shown in the UI */ }
}

async function startup() {
  await engine.resolveSymbols().catch(() => {});
  await engine.refreshQuotes().catch(() => {});
  engine.ensureLogos().catch(() => {});
  setTimeout(dailyJobs, 4000);
}

// ------------------------------------------------------------------ API
async function readFileDialog(filters) {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
  if (r.canceled || !r.filePaths[0]) return null;
  const file = r.filePaths[0];
  const stat = fs.statSync(file);
  if (stat.size > 25 * 1024 * 1024) throw new Error('Die Datei ist größer als 25 MB.');
  return { file, text: fs.readFileSync(file, 'utf8') };
}

async function saveDialog(defaultPath, filters, content) {
  const r = await dialog.showSaveDialog(win, { defaultPath, filters });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, content, 'utf8');
  return r.filePath;
}

const stamp = () => new Date().toISOString().slice(0, 10);

const API = {
  getState: () => engine.snapshot(),
  refresh: async () => { await engine.resolveSymbols(); await engine.refreshQuotes(); return true; },
  importFile: async () => {
    const f = await readFileDialog([{ name: 'CSV', extensions: ['csv', 'txt'] }]);
    return f ? engine.importText(f.file, f.text) : null;
  },
  importText: (name, text) => {
    if (typeof text !== 'string' || text.length > 25 * 1024 * 1024) throw new Error('Ungültige Datei');
    return engine.importText(name, text);
  },
  listTransactions: (q) => engine.listTransactions(q || {}),
  addTransaction: (t) => engine.addTransaction(t),
  deleteTransaction: (id) => engine.deleteTransaction(id),
  searchSymbols: (q) => engine.searchSymbols(String(q || '')),
  setSymbol: (key, sym) => engine.setSymbol(key, sym),
  setInstrument: (key, patch) => engine.setInstrument(key, patch || {}),
  resolveSymbols: () => engine.resolveSymbols({ force: true }),
  chart: (q) => engine.chart(q || {}),
  runRadar: (o) => engine.runRadar(o || {}),
  runCalendar: () => engine.runCalendar(),
  exportIcs: async (o) => saveDialog(`depotwatch-termine-${stamp()}.ics`, [{ name: 'Kalender', extensions: ['ics'] }], engine.calendarIcs(o || {})),
  saveThesis: (key, t) => engine.saveThesis(key, t || {}),
  addJournal: (e) => engine.addJournal(e || {}),
  deleteJournal: (id) => engine.deleteJournal(id),
  saveAlert: (a) => engine.saveAlert(a || {}),
  deleteAlert: (id) => engine.deleteAlert(id),
  watchAdd: (w) => engine.watchAdd(w || {}),
  watchUpdate: (id, p) => engine.watchUpdate(id, p || {}),
  watchRemove: (id) => engine.watchRemove(id),
  setSettings: (p) => engine.setSettings(p || {}),
  setApiKey: async (k) => { const r = await secrets.setApiKey(k); engine.changed(); return r; },
  clearApiKey: () => { secrets.clear(); engine.changed(); return true; },
  testApiKey: async () => {
    const text = await claude.complete({ apiKey: secrets.getApiKey(), model: engine.settings.claude.model, prompt: 'Antworte nur mit dem Wort: ok', maxTokens: 10 });
    return /ok/i.test(text);
  },
  exportPositions: () => saveDialog(`depotwatch-positionen-${stamp()}.csv`, [{ name: 'CSV', extensions: ['csv'] }], '\ufeff' + engine.positionsCsv()),
  exportTransactions: () => saveDialog(`depotwatch-buchungen-${stamp()}.csv`, [{ name: 'CSV', extensions: ['csv'] }], '\ufeff' + engine.transactionsCsv()),
  backup: () => saveDialog(`depotwatch-sicherung-${stamp()}.json`, [{ name: 'Depotwatch-Sicherung', extensions: ['json'] }], engine.backup()),
  restore: async () => {
    const f = await readFileDialog([{ name: 'Depotwatch-Sicherung', extensions: ['json'] }]);
    return f ? engine.restore(f.text) : null;
  },
  resetAll: async () => {
    const r = await dialog.showMessageBox(win, {
      type: 'warning', buttons: ['Abbrechen', 'Alles löschen'], defaultId: 0, cancelId: 0,
      message: 'Alle Daten löschen?', detail: 'Buchungen, Thesen, Journal, Alarme und Watchlist werden von diesem Computer gelöscht. Das lässt sich nicht rückgängig machen. Lege vorher eine Sicherung an, wenn du sie behalten willst.',
    });
    if (r.response !== 1) return false;
    engine.resetAll();
    return true;
  },
  openExternal: (url) => { if (/^https?:\/\//i.test(String(url))) shell.openExternal(String(url)); return true; },
  showDataFolder: () => { shell.openPath(path.join(app.getPath('userData'), 'data')); return true; },
  appInfo: () => ({ version: app.getVersion(), electron: process.versions.electron, platform: process.platform, dataDir: path.join(app.getPath('userData'), 'data'), keychain: secrets.available() }),
};

ipcMain.handle('api', async (event, method, ...args) => {
  if (!event.senderFrame || !event.senderFrame.url.startsWith('app://depotwatch/')) throw new Error('Nicht erlaubt');
  const fn = API[method];
  if (!fn) throw new Error('Unbekannte Funktion: ' + method);
  return fn(...args);
});

// ------------------------------------------------------------------ app lifecycle
app.on('second-instance', () => openWindow());

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const url = new URL(req.url);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.normalize(path.join(RENDERER, rel));
    if (!file.startsWith(RENDERER + path.sep)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });

  const dataDir = path.join(app.getPath('userData'), 'data');
  const store = new Store(dataDir);
  secrets = new Secrets(app.getPath('userData'), safeStorage);
  engine = new Engine({ store, services, secrets, notify });
  engine.on('change', pushState);
  engine.on('settings', (s, before) => { applySettings(s, before); pushState(); });

  tray = new TrayController({
    assetsDir: ASSETS,
    open: (view, key) => openWindow(view, key),
    refresh: () => engine.refreshQuotes().catch(() => {}),
    setMode: (mode) => engine.setSettings({ tray: { mode } }),
    quit: () => { quitting = true; app.quit(); },
  });

  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { label: 'Ansicht', submenu: [{ role: 'reload' }, ...(DEV ? [{ role: 'toggleDevTools' }] : []), { type: 'separator' }, { role: 'togglefullscreen' }] },
      { role: 'windowMenu' },
    ]));
  }

  applySettings(engine.settings, { openAtLogin: undefined, refreshMinutes: undefined });
  createWindow();
  pushState();
  // load a saved API key before the first radar run, then start
  secrets.init().catch(() => {}).finally(() => { engine.changed(); startup(); });
  powerMonitor.on('resume', () => { engine.refreshQuotes().catch(() => {}); setTimeout(dailyJobs, 5000); });
});

app.on('activate', () => openWindow());
app.on('before-quit', () => { quitting = true; engine?.store.flushAll(); });
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !tray?.tray) app.quit();
});
