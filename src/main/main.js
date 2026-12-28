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
const { makeTranches } = require('../core/tranches');
const { QUESTIONS, PROFILES } = require('../core/targets');
const { CLASSES } = require('../core/risk');
const { figureMeta } = require('../core/quality');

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
    width: 1360,
    height: 900,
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

// Prices of the live stream: the window gets the few numbers that moved, the menu bar its title.
let trayAt = 0;
function pushLive(patch) {
  if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) win.webContents.send('live', patch);
  if (Date.now() - trayAt > 5000) { trayAt = Date.now(); tray.live(patch.totals); }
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
  if (before.autoImport?.downloads !== s.autoImport?.downloads) setupDownloadsWatcher();
  if (before.tray?.period !== s.tray?.period && s.tray?.period !== 'day') engine.portfolioHistory().catch(() => {});
}

// ------------------------------------------------------------------ automatic import from Downloads
let dlWatcher = null;
function setupDownloadsWatcher() {
  try { dlWatcher?.close(); } catch { /* ignore */ }
  dlWatcher = null;
  if (!engine.settings.autoImport?.downloads) { delete engine.health.autoImport; engine.changed(); return; }
  const dir = app.getPath('downloads');
  const seen = engine.memo.autoImport || {};
  const tryFile = (name) => {
    if (!/\.csv$/i.test(name)) return;
    const file = path.join(dir, name);
    let st;
    try { st = fs.statSync(file); } catch { return; }
    if (!st.isFile() || st.size < 50 || st.size > 25 * 1024 * 1024) return;
    const sig = `${st.size}:${Math.round(st.mtimeMs)}`;
    if (seen[name] === sig) return;
    seen[name] = sig;
    engine.memo.autoImport = seen;
    engine.save('memo');
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
    const head = text.slice(0, 3000).toLowerCase();
    if (!(head.includes('transaction_id') && head.includes('category'))) return; // only Trade Republic exports
    try {
      const r = engine.importText(name, text);
      if (r.added) notify('Trade-Republic-Export importiert', `${r.added} neue Buchungen aus „${name}“${r.skipped ? `, ${r.skipped} waren schon da` : ''}.`, { view: 'overview' });
    } catch (e) {
      notify('Import fehlgeschlagen', `${name}: ${e.message || e}`, { view: 'data' });
    }
  };
  const pending = new Map();
  try {
    dlWatcher = fs.watch(dir, { persistent: false }, (_ev, name) => {
      if (!name) return;
      const n = String(name);
      clearTimeout(pending.get(n));
      pending.set(n, setTimeout(() => { pending.delete(n); tryFile(n); }, 2500));
    });
    for (const name of fs.readdirSync(dir)) {
      if (!/\.csv$/i.test(name)) continue;
      try { if (Date.now() - fs.statSync(path.join(dir, name)).mtimeMs < 3 * 864e5) tryFile(name); } catch { /* ignore */ }
    }
    engine.health.autoImport = { ok: true, at: Date.now(), msg: `Beobachte ${dir}` };
  } catch (e) {
    engine.health.autoImport = { ok: false, at: Date.now(), msg: `Kein Zugriff auf den Downloads-Ordner (${e.code || e.message}). Unter macOS: Systemeinstellungen → Datenschutz & Sicherheit → Dateien und Ordner.` };
  }
  engine.changed();
}

// ------------------------------------------------------------------ annual report as PDF
let reportReady = null;
async function printReport(year) {
  const y = String(year || new Date().getFullYear()).replace(/\D/g, '').slice(0, 4);
  const pdfWin = new BrowserWindow({
    show: false, width: 1000, height: 1400,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false },
  });
  try {
    const ready = new Promise((resolve) => { reportReady = resolve; setTimeout(resolve, 8000); });
    await pdfWin.loadURL(`app://depotwatch/index.html#/report/${y}?print=1`);
    await ready;
    await new Promise((r) => setTimeout(r, 300));
    const pdf = await pdfWin.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.45, bottom: 0.45, left: 0.45, right: 0.45 } });
    const r = await dialog.showSaveDialog(win, { defaultPath: `Depotwatch-Jahresbericht-${y}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, pdf);
    return r.filePath;
  } finally {
    reportReady = null;
    pdfWin.destroy();
  }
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
  engine.checkUpdate().catch(() => {}); // at most every six hours
  engine.autoBackup(); // once a week, if it is switched on
  engine.reviewTrades().catch(() => {}); // levels that were touched while the app was not running
  try {
    if (!engine.ledger.open.length) return;
    if (engine.calendar.fetched !== day) await engine.runCalendar();
    else await engine.refreshEarnings().catch(() => {});
    engine.morningBriefing();
    if (engine.settings.radar.auto && engine.radar.date !== day) await engine.runRadar();
    await engine.portfolioHistory().catch(() => {});
    await engine.computeRisk().catch(() => {});
    await engine.autoCheckKills().catch(() => {});
    engine.maybeWeeklyNotify();
  } catch { /* status is shown in the UI */ }
}

async function startup() {
  if (engine.hasEodhd()) engine.eodPlan(); // in the background: prices do not wait for it, counted calls do
  await engine.resolveSymbols().catch(() => {});
  engine.adoptWatched();
  await engine.refreshQuotes().catch(() => {});
  engine.providerUsage().catch(() => {}); // the provider's own count and limit
  engine.liveSync();
  engine.autoDomains().catch(() => {});
  setTimeout(dailyJobs, 4000);
}

// ------------------------------------------------------------------ API
async function readFileDialog(filters, folder) {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters, ...(folder ? { defaultPath: folder } : {}) });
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
  suggestSecurities: (q, o) => engine.suggestSecurities(String(q || ''), o || {}),
  quickQuote: (o) => engine.quickQuote(o || {}),
  setSymbol: (key, sym) => engine.setSymbol(key, sym),
  setInstrument: (key, patch) => engine.setInstrument(key, patch || {}),
  resolveSymbols: () => engine.resolveSymbols({ force: true }),
  chart: (q) => engine.chart(q || {}),
  runRadar: (o) => engine.runRadar(o || {}),
  runCalendar: () => engine.runCalendar(),
  addToCalendar: async (id) => {
    // a single-event .ics opened with the system calendar app, which asks where to put it
    const { event, ics } = engine.eventIcs(String(id || ''));
    const safe = event.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'Termin';
    const file = path.join(app.getPath('temp'), `Depotwatch ${safe} ${event.day}.ics`);
    fs.writeFileSync(file, ics, 'utf8');
    const err = await shell.openPath(file);
    if (err) throw new Error('Der Kalender ließ sich nicht öffnen: ' + err);
    return true;
  },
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
  setProviderKey: (id, k) => engine.setProviderKey(String(id || ''), k),
  clearProviderKey: (id) => engine.clearProviderKey(String(id || '')),
  setProviderConfig: (id, p) => engine.setProviderConfig(String(id || ''), p || {}),
  moveProvider: (id, d) => engine.moveProvider(String(id || ''), Number(d) || 0),
  testProvider: (id) => engine.testProvider(String(id || '')),
  providerUsage: () => engine.providerUsage(),
  checkUpdate: () => engine.checkUpdate({ force: true }),
  skipUpdate: (v) => engine.skipUpdate(v),
  testApiKey: () => engine.testClaude(),
  exportPositions: () => saveDialog(`depotwatch-positionen-${stamp()}.csv`, [{ name: 'CSV', extensions: ['csv'] }], '\ufeff' + engine.positionsCsv()),
  exportTransactions: () => saveDialog(`depotwatch-buchungen-${stamp()}.csv`, [{ name: 'CSV', extensions: ['csv'] }], '\ufeff' + engine.transactionsCsv()),
  backup: () => saveDialog(`depotwatch-sicherung-${stamp()}.json`, [{ name: 'Depotwatch-Sicherung', extensions: ['json'] }], engine.backup()),
  restore: async () => {
    const f = await readFileDialog([{ name: 'Depotwatch-Sicherung', extensions: ['json'] }], engine.settings.backup?.folder);
    return f ? engine.restore(f.text) : null;
  },
  backupInfo: () => engine.backupInfo(),
  enableBackup: () => engine.enableBackup(),
  backupNow: () => engine.backupNow(),
  chooseBackupFolder: async () => {
    const now = await engine.backupInfo(), at = now.folder || path.dirname(now.suggestion.folder);
    const r = await dialog.showOpenDialog(win, { title: 'Ordner für die Sicherungen', buttonLabel: 'Hier sichern', defaultPath: at, properties: ['openDirectory', 'createDirectory'] });
    return r.canceled || !r.filePaths[0] ? null : engine.enableBackup({ folder: r.filePaths[0] });
  },
  showBackupFolder: () => { const { folder } = engine.settings.backup || {}; if (folder) shell.openPath(folder); return true; },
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
  appInfo: () => ({ version: app.getVersion(), electron: process.versions.electron, platform: process.platform, dataDir: path.join(app.getPath('userData'), 'data'), keychain: secrets.available(), downloads: app.getPath('downloads') }),
  meta: () => ({ questions: QUESTIONS, profiles: PROFILES, classes: CLASSES, figures: figureMeta() }),
  refreshEarnings: () => engine.refreshEarnings({ force: true }),
  setEarningsDate: (symbol, day) => engine.setEarningsDate(String(symbol || ''), day || null),
  earningsReaction: (key) => engine.earningsReaction(key),
  fundamentals: (k, o) => engine.fundamentals(String(k || ''), o || {}),
  earningsDigest: (k) => engine.earningsDigest(String(k || '')),
  earningsSummary: (k) => engine.earningsSummary(String(k || '')),
  setRiskClass: (key, cls) => engine.setRiskClass(key, cls),
  computeRisk: () => engine.computeRisk({ force: true }),
  profileFor: (answers) => engine.profileFor(answers || {}),
  distributeSavings: (amount) => engine.distributeSavings(Number(amount) || 0),
  rebalancePlan: () => engine.rebalancePlan(),
  riskReport: () => engine.riskReport(),
  behaviorReport: () => engine.behaviorReport(),
  monthlyReturns: () => engine.monthlyReturns(),
  contributions: (r) => engine.contributions(String(r || 'YTD')),
  chartEvents: (o) => engine.chartEvents(o || {}),
  chartOverlay: (o) => engine.chartOverlay(o || {}),
  eventHeadlines: (o) => engine.eventHeadlines(o || {}),
  decisionCheck: (p) => engine.decisionCheck(p || {}),
  saveDecision: (p) => engine.saveDecision(p || {}),
  previewTranches: (p) => makeTranches(p || {}),
  savePlan: (p) => engine.savePlan(p || {}),
  deletePlan: (id) => engine.deletePlan(id),
  tradeDraft: (p) => engine.tradeDraft(p || {}),
  saveTrade: (p) => engine.saveTrade(p || {}),
  fillTrade: (id, p) => engine.fillTrade(String(id || ''), p || {}),
  moveTrade: (id, p) => engine.moveTrade(String(id || ''), p || {}),
  closeTrade: (id, p) => engine.closeTrade(String(id || ''), p || {}),
  reopenTrade: (id) => engine.reopenTrade(String(id || '')),
  deleteTrade: (id) => engine.deleteTrade(String(id || '')),
  tradeBooking: (id, tx, yes) => engine.tradeBooking(String(id || ''), String(tx || ''), Boolean(yes)),
  weeklyReview: () => engine.weeklyReview(),
  reportData: (year) => engine.reportData(year),
  exportReport: (year) => printReport(year),
  reportReady: () => { reportReady?.(); return true; },
  devilsAdvocate: (key) => engine.devilsAdvocate(key),
  testConnections: () => engine.testConnections(),
  // companies, Claude, ideas, macro
  company: (id, o) => engine.company(String(id || ''), o || {}),
  companyLook: (o) => engine.companyLook(o || {}),
  companyTable: () => engine.companyTable(),
  companyLoadAll: (o) => engine.companyLoadAll(o || {}),
  companyExtras: (id, o) => engine.companyExtras(String(id || ''), { force: Boolean(o?.force) }),
  companyAssume: (id, p) => engine.companyAssume(String(id || ''), p || {}),
  companyAnalyse: (id, o) => engine.companyAnalyse(String(id || ''), o || {}),
  companyAsk: (id, q, o) => engine.companyAsk(String(id || ''), q, o || {}),
  companyCompare: (ids, o) => engine.companyCompare(ids, o || {}),
  analysisById: (id, a) => engine.analysisById(String(id || ''), a),
  deleteAnalysis: (id, a) => engine.deleteAnalysis(String(id || ''), a),
  deleteQuestion: (id, at) => engine.deleteQuestion(String(id || ''), at),
  setCriteria: (l) => engine.setCriteria(l),
  lookThrough: () => engine.lookThrough(),
  journalFacts: (id) => engine.journalFacts(String(id || '')),
  journalWrite: (id, o) => engine.journalWrite(String(id || ''), o || {}),
  journalCompare: (id) => engine.journalCompare(String(id || '')),
  updateJournal: (id, p) => engine.updateJournal(String(id || ''), p || {}),
  depotCheck: (o) => engine.depotCheck(o || {}),
  claudeJobs: () => engine.claudeJobs(),
  claudeCancel: (id) => engine.claudeCancel(id),
  claudeOptions: () => engine.claudeOptions(),
  candles: (o) => engine.candles({ symbol: String(o?.symbol || ''), interval: o?.interval }),
  ideasInfo: () => engine.ideasInfo(),
  ideasSearch: (q) => engine.ideasSearch(q || {}),
  macro: (o) => engine.macro(o || {}),
  macroBrief: (o) => engine.macroBrief(o || {}),
  checkEodhd: () => engine.checkEodhd(),
  liveInfo: () => engine.liveInfo(),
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
  engine.backupEnv = { documents: app.getPath('documents') };
  engine.on('change', pushState);
  engine.on('live', pushLive);
  engine.on('settings', (s, before) => { applySettings(s, before); pushState(); });

  tray = new TrayController({
    assetsDir: ASSETS,
    open: (view, key) => openWindow(view, key),
    refresh: () => engine.refreshQuotes().catch(() => {}),
    setMode: (mode) => engine.setSettings({ tray: { mode } }),
    setPeriod: (period) => engine.setSettings({ tray: { period } }),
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
  secrets.init().catch(() => {}).finally(() => { engine.changed(); startup(); setupDownloadsWatcher(); });
  powerMonitor.on('resume', () => { engine.live?.kick(); engine.refreshQuotes().catch(() => {}); setTimeout(dailyJobs, 5000); });
});

app.on('activate', () => openWindow());
app.on('before-quit', () => { quitting = true; engine?.live?.stop(); engine?.store.flushAll(); });
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !tray?.tray) app.quit();
});
