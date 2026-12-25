'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const names = ['state', 'gpuInfo', 'tweaks', 'setTweak', 'profiles', 'applyProfile', 'gpuApply',
  'gpuProfile', 'gpuReset', 'tempScan', 'tempClean', 'open', 'elevate'];

contextBridge.exposeInMainWorld('impulso', Object.fromEntries(names.map((name) => [
  name,
  async (...args) => {
    const result = await ipcRenderer.invoke(name, ...args);
    if (!result.ok) throw new Error(result.error);
    return result.data;
  },
])));
