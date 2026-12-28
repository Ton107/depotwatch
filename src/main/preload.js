'use strict';
/**
 * The only bridge between the window and the main process. The page gets a small,
 * explicit API; it has no access to Node, the file system or the network.
 */
const { contextBridge, ipcRenderer } = require('electron');

const METHODS = [
  'getState', 'refresh', 'importFile', 'importText', 'listTransactions', 'addTransaction', 'deleteTransaction',
  'searchSymbols', 'suggestSecurities', 'quickQuote', 'setSymbol', 'setInstrument', 'resolveSymbols',
  'chart', 'runRadar', 'runCalendar', 'exportIcs', 'addToCalendar',
  'saveThesis', 'addJournal', 'deleteJournal', 'saveAlert', 'deleteAlert',
  'watchAdd', 'watchUpdate', 'watchRemove',
  'setSettings', 'setApiKey', 'clearApiKey', 'testApiKey',
  'setProviderKey', 'clearProviderKey', 'setProviderConfig', 'moveProvider', 'testProvider', 'providerUsage', 'checkUpdate', 'skipUpdate',
  'exportPositions', 'exportTransactions', 'backup', 'restore', 'resetAll', 'backupInfo', 'enableBackup', 'backupNow', 'chooseBackupFolder', 'showBackupFolder',
  'openExternal', 'showDataFolder', 'appInfo', 'meta',
  'refreshEarnings', 'setEarningsDate', 'earningsReaction', 'fundamentals', 'earningsDigest', 'earningsSummary', 'setRiskClass', 'computeRisk', 'profileFor',
  'distributeSavings', 'rebalancePlan', 'riskReport', 'behaviorReport', 'monthlyReturns', 'contributions', 'chartEvents', 'chartOverlay', 'eventHeadlines', 'decisionCheck', 'saveDecision',
  'previewTranches', 'savePlan', 'deletePlan', 'tradeDraft', 'saveTrade', 'fillTrade', 'moveTrade', 'closeTrade', 'reopenTrade', 'deleteTrade', 'tradeBooking', 'weeklyReview', 'reportData', 'exportReport', 'reportReady',
  'devilsAdvocate', 'testConnections',
  'company', 'companyLook', 'companyTable', 'companyLoadAll', 'companyExtras', 'companyAssume', 'companyAnalyse', 'companyAsk', 'companyCompare', 'analysisById',
  'deleteAnalysis', 'deleteQuestion', 'setCriteria', 'lookThrough', 'journalFacts', 'journalWrite', 'journalCompare', 'updateJournal', 'depotCheck', 'claudeJobs',
  'claudeCancel', 'claudeOptions', 'candles', 'ideasInfo', 'ideasSearch', 'macro', 'macroBrief', 'checkEodhd', 'liveInfo',
];

const api = {};
for (const m of METHODS) api[m] = (...args) => ipcRenderer.invoke('api', m, ...args);
api.onState = (cb) => {
  const fn = (_e, s) => cb(s);
  ipcRenderer.on('state', fn);
  return () => ipcRenderer.removeListener('state', fn);
};
/** Prices of the live stream between two states: only the numbers that moved. */
api.onLive = (cb) => {
  const fn = (_e, p) => cb(p);
  ipcRenderer.on('live', fn);
  return () => ipcRenderer.removeListener('live', fn);
};
api.onNavigate = (cb) => {
  const fn = (_e, route) => cb(route);
  ipcRenderer.on('navigate', fn);
  return () => ipcRenderer.removeListener('navigate', fn);
};
api.platform = process.platform;

contextBridge.exposeInMainWorld('api', api);
