'use strict';
// Las técnicas propias de Impulso: Concentración, detector de fugas y termostato de gráfica.
const os = require('node:os');
const { powershell } = require('./core/health');
const { createFocus } = require('./core/focus');
const { findGrowers } = require('./core/leaks');
const { thermostat } = require('./core/gpu-brain');
const { createEco } = require('./core/eco');

const LIST = "[Console]::OutputEncoding = [Text.Encoding]::UTF8; ConvertTo-Json -Compress @(Get-Process | Select-Object Id, ProcessName, SessionId, PrivateMemorySize64, MainWindowTitle)";

async function listProcesses() {
  return [].concat(JSON.parse(await powershell(LIST) || '[]')).map((p) => ({
    pid: p.Id, name: p.ProcessName, session: p.SessionId,
    memoryMb: (p.PrivateMemorySize64 || 0) / 1048576, title: p.MainWindowTitle || '',
  }));
}

function createLab({ win32, store, gpu, isAdmin, busy, system, ecoStore, ecoFocusStore }) {
  const focus = createFocus({ win32, store, cpus: os.cpus().length });
  const ecoFocus = createFocus({ win32, store: ecoFocusStore, cpus: os.cpus().length });

  async function context(processes) {
    const own = processes.find((p) => p.pid === process.pid);
    if (!own) throw new Error('No se pudo identificar tu sesión de Windows');
    return { ownPid: process.pid, session: own.session, gamePid: null, foregroundPid: win32.foregroundPid() };
  }
  const eco = createEco({ system, gpu, isAdmin, store: ecoStore, focus: {
    async start() { const processes = await listProcesses(); return ecoFocus.start(processes, await context(processes), 'eco'); },
    async stop() { return ecoFocus.stop(await listProcesses()); },
  } });
  let thermo = null;
  let scanning = false;

  function thermoStep() {
    if (!thermo || busy()) return;
    try {
      const info = gpu.info();
      const next = thermostat({ cap: thermo.cap, temp: info.temp, target: thermo.target, min: thermo.min, max: thermo.max });
      if (next !== thermo.cap) gpu.apply({ clockCap: next >= thermo.max ? 'none' : next });
      thermo.cap = next;
    } catch { thermo = null; }
  }

  function thermoStop() {
    if (!thermo) return;
    const { before } = thermo;
    thermo = null;
    gpu.apply({ clockCap: before ?? 'none' });
  }

  setInterval(thermoStep, 3000);

  return {
    focusStatus: () => focus.status(),
    async focusGames() {
      return (await listProcesses()).filter((p) => p.title && !/^(impulso|electron|explorer|textinputhost)$/i.test(p.name))
        .map((p) => ({ pid: p.pid, name: p.name, title: p.title }));
    },
    async focusStart(gamePid, mode) {
      if (eco.active()) throw new Error('Sal primero del modo mínimo consumo');
      if (!['priority', 'lane'].includes(mode)) throw new Error('Modo desconocido');
      const processes = await listProcesses();
      return focus.start(processes, { ...(await context(processes)), gamePid: Number(gamePid) || null }, mode);
    },
    async focusStop() { return focus.stop(await listProcesses()); },

    async leakScan(seconds = 60) {
      if (scanning) throw new Error('Ya hay un análisis en curso');
      scanning = true;
      try {
        const samples = [];
        const start = Date.now();
        do {
          samples.push({ t: (Date.now() - start) / 1000, processes: await listProcesses() });
          await new Promise((r) => setTimeout(r, 5000));
        } while (Date.now() - start < seconds * 1000);
        return { samples: samples.length, growers: findGrowers(samples) };
      } finally { scanning = false; }
    },

    thermoSet(target) {
      if (eco.active()) throw new Error('Sal primero del modo mínimo consumo');
      thermoStop();
      if (target === 'off') return;
      if (!isAdmin()) throw new Error('Abre Impulso como administrador para usar el termostato');
      const info = gpu.info();
      if (!info.available || !info.maxCoreClock) throw new Error('Tu gráfica no permite limitar la frecuencia');
      const goal = Number(target);
      if (!(goal >= 55 && goal <= 80)) throw new Error('El objetivo debe estar entre 55 y 80 °C');
      const before = gpu.snapshot().clockCap;
      thermo = { target: goal, min: 1200, max: info.maxCoreClock, cap: before ?? info.maxCoreClock, before };
    },
    thermoStop,
    eco,
    async ecoEnter() {
      thermoStop();
      await this.focusStop();
      return eco.enter();
    },
    thermoStatus: () => (thermo ? { target: thermo.target, cap: thermo.cap } : null),
  };
}

module.exports = { createLab, listProcesses };
