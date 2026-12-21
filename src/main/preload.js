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
  'exportPositions', 'exportTransactions', 'backup', 'restore', 'resetAll',
  'openExternal', 'showDataFolder', 'appInfo', 'meta',
  'refreshEarnings', 'setEarningsDate', 'earningsReaction', 'fundamentals', 'earningsDigest', 'earningsSummary', 'setRiskClass', 'computeRisk', 'profileFor',
  'distributeSavings', 'rebalancePlan', 'riskReport', 'behaviorReport', 'monthlyReturns', 'contributions', 'chartEvents', 'chartOverlay', 'eventHeadlines', 'decisionCheck', 'saveDecision',
  'previewTranches', 'savePlan', 'deletePlan', 'weeklyReview', 'reportData', 'exportReport', 'reportReady',
  'devilsAdvocate', 'testConnections',
];

const api = {};
for (const m of METHODS) api[m] = (...args) => ipcRenderer.invoke('api', m, ...args);
api.onState = (cb) => {
  const fn = (_e, s) => cb(s);
  ipcRenderer.on('state', fn);
  return () => ipcRenderer.removeListener('state', fn);
};
api.onNavigate = (cb) => {
  const fn = (_e, route) => cb(route);
  ipcRenderer.on('navigate', fn);
  return () => ipcRenderer.removeListener('navigate', fn);
};
api.platform = process.platform;

contextBridge.exposeInMainWorld('api', api);
