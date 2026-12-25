'use strict';
// Punto dulce y termostato en la gráfica real. Requiere administrador. Solo toca el tope de frecuencia
// y al terminar restaura lo que había.  electron lab/gpu-lab.js
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const { createGpu } = require('../src/core/gpu');
const { createNvmlDriver } = require('../src/core/nvml');
const { createMeasure } = require('../src/measure');
const { createLab } = require('../src/lab');
const { MAX_TEMP, median } = require('../src/core/bench');

const OUT = path.join(__dirname, 'gpu-resultado.json');
const result = { started: new Date().toISOString(), sweeps: [], thermo: null, errors: [] };
const save = () => fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const empty = { load: () => ({}), save: () => {} };

app.whenReady().then(async () => {
  let gpu;
  let before;
  const window = new BrowserWindow({ width: 640, height: 300, webPreferences: { backgroundThrottling: false } });
  const say = (text) => window.webContents.executeJavaScript(`document.getElementById('estado').textContent = ${JSON.stringify(text)}; 1`);
  try {
    await window.loadFile(path.join(__dirname, 'gpu-lab.html'));
    gpu = createGpu(createNvmlDriver());
    before = gpu.snapshot();
    result.before = before;
    result.info = gpu.info();
    save();
    const measure = createMeasure({ gpu, engine: null, isAdmin: () => true, file: path.join(__dirname, 'gpu-medidas.json'), window: () => window });

    for (let i = 1; i <= 3; i++) {
      await say(`Punto dulce, pasada ${i} de 3`);
      result.sweeps.push(await measure.sweet());
      save();
      await sleep(20000);
    }

    const lab = createLab({ win32: {}, store: empty, ecoStore: empty, ecoFocusStore: empty, gpu, isAdmin: () => true, busy: () => false, system: {} });
    const { steps } = await window.webContents.executeJavaScript('window.gpuTest.calibrate()');
    const load = async (label, seconds) => {
      const samples = [];
      const timer = setInterval(() => {
        const i = gpu.info();
        samples.push({ temp: i.temp, clock: i.coreClock, cap: i.clockCap });
        if (i.temp >= MAX_TEMP) lab.thermoSet('off');
      }, 1000);
      try {
        for (let done = 0; done < seconds; done += 10) {
          await say(`${label}: ${done} de ${seconds} s · ${gpu.info().temp} °C`);
          await window.webContents.executeJavaScript(`window.gpuTest.stability(${JSON.stringify({ steps, seconds: 10, restart: !done })})`);
          if (gpu.info().temp >= MAX_TEMP) throw new Error('Demasiado caliente');
        }
      } finally { clearInterval(timer); }
      const tail = samples.slice(-30);
      return { maxTemp: Math.max(...samples.map((s) => s.temp)), endTemp: median(tail.map((s) => s.temp)), endClock: median(tail.map((s) => s.clock)), samples };
    };

    const free = await load('Sin termostato', 150);
    const target = Math.max(55, Math.min(80, free.endTemp - 4));
    await say('Enfriando');
    await sleep(60000);
    lab.thermoSet(target);
    const held = await load(`Termostato a ${target} °C`, 180);
    lab.thermoStop();
    result.thermo = { target, free, held };
  } catch (e) {
    result.errors.push(e.stack || e.message);
  } finally {
    try { if (gpu && before) gpu.restore(before); result.after = gpu?.snapshot(); } catch (e) { result.errors.push(`Restaurar: ${e.message}`); }
    result.finished = new Date().toISOString();
    save();
    app.quit();
  }
});
