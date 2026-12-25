'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const names = ['state', 'gpuInfo', 'tweaks', 'setTweak', 'profiles', 'applyProfile', 'gpuApply',
  'gpuProfile', 'gpuReset', 'tempScan', 'tempClean', 'open', 'elevate',
  'benchStart', 'benchCancel', 'benchStatus', 'benchExport'];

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
