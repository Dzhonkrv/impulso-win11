'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const names = ['state', 'gpuInfo', 'tweaks', 'setTweak', 'profiles', 'applyProfile', 'gpuApply',
  'gpuProfile', 'gpuReset', 'open', 'elevate', 'health', 'gamesList', 'gamesAdd', 'gamesRemove',
  'startupList', 'startupSet', 'cleanList', 'cleanRun', 'myList', 'mySave', 'myRemove', 'myApply',
  'curveSet', 'curveGet', 'stability',
  'captureProcesses', 'captureStart', 'captureCancel', 'captureStatus', 'captureRemove',
  'explain', 'curves', 'undoProfile', 'profileGpu', 'rebootBios',
  'focusStatus', 'focusGames', 'focusStart', 'focusStop', 'leakScan', 'thermoSet', 'thermoStatus', 'sweetSpot',
  'ecoStatus', 'ecoEnter', 'ecoExit', 'toolsStatus', 'gpuCard', 'furmarkRun', 'furmarkStop', 'gpuzOpen', 'sensorImport',
  'benchStart', 'benchCancel', 'benchStatus', 'benchExport',
  'checkup', 'historyList', 'historyUndo', 'historyUndoAll', 'autoList', 'autoAdd', 'autoSave', 'autoToggle',
  'autoRemove', 'duelStart', 'duelStatus', 'duelCancel', 'diaryRun', 'diaryList', 'bootGet', 'bootSet'];

const api = Object.fromEntries(names.map((name) => [
  name,
  async (...args) => {
    const result = await ipcRenderer.invoke(name, ...args);
    if (!result.ok) throw new Error(result.error);
    return result.data;
  },
]));
api.onProgress = (callback) => ipcRenderer.on('bench-progress', (_event, data) => callback(data));

contextBridge.exposeInMainWorld('impulso', api);
