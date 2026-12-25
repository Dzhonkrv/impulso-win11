'use strict';
// Segundo experimento: el "juego" usa muchos hilos. ¿Sigue ayudando reservar núcleos?
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fork } = require('node:child_process');
const { Worker, isMainThread, parentPort } = require('node:worker_threads');

if (!isMainThread) {
  parentPort.on('message', () => {
    let x = 1.0001;
    for (let i = 0; i < 1.5e7; i++) x = Math.sqrt(x * 1.0000003 + 1);
    parentPort.postMessage(x);
  });
} else {
  const win32 = require('../src/core/win32');
  const { laneMask } = require('../src/core/focus-policy');
  const cpus = os.cpus().length;
  const ROUNDS = 10;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  (async () => {
    const workers = Array.from({ length: cpus }, () => new Worker(__filename));
    const work = async () => {
      const start = process.hrtime.bigint();
      await Promise.all(workers.map((w) => new Promise((r) => { w.once('message', r); w.postMessage(1); })));
      return Number(process.hrtime.bigint() - start) / 1e6;
    };
    const hogs = await Promise.all(Array.from({ length: cpus / 2 }, () => new Promise((resolve) => {
      const child = fork(path.join(__dirname, 'hog.js'), ['cpu']);
      child.once('message', () => resolve(child));
    })));
    const original = hogs.map((h) => win32.read(h.pid));
    const conditions = {
      'fondo sin técnica': () => {},
      'prioridad baja': (p) => win32.lowerPriority(p),
      'carril reservado': (p) => win32.setAffinity(p, laneMask(cpus)),
    };
    const names = Object.keys(conditions);
    const rows = [];
    try {
      await work();
      for (let round = 0; round < ROUNDS; round++) {
        for (const name of [...names.slice(round % 3), ...names.slice(0, round % 3)]) {
          hogs.forEach((h, i) => { win32.setPriority(h.pid, original[i].priority); win32.setAffinity(h.pid, original[i].affinity); });
          hogs.forEach((h) => conditions[name](h.pid));
          await sleep(300);
          rows.push({ name, round, ms: await work() });
        }
      }
    } finally {
      hogs.forEach((h) => h.kill());
      workers.forEach((w) => w.terminate());
    }
    fs.appendFileSync(path.join(__dirname, '..', 'docs', 'investigacion', 'mediciones.csv'),
      rows.map((r) => `cpu multihilo,${r.name},${r.round},${r.ms.toFixed(3)}`).join('\n') + '\n');
    for (const name of names) {
      const s = rows.filter((r) => r.name === name).map((r) => r.ms).sort((a, b) => a - b);
      console.log(`${name}: mediana ${s[Math.floor(s.length / 2)].toFixed(1)} ms (min ${s[0].toFixed(1)}, max ${s.at(-1).toFixed(1)})`);
    }
  })();
}
