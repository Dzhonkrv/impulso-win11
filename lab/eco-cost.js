'use strict';
// ¿Cuánto frena (y por tanto reduce consumo) la parte de energía del modo mínimo consumo?
// Aplica y deshace los cambios con el mismo código que la app. No toca programas ni servicios.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Worker, isMainThread, parentPort } = require('node:worker_threads');

const work = (n) => { let x = 1.0001; for (let i = 0; i < n; i++) x = Math.sqrt(x * 1.0000003 + 1); return x; };

if (!isMainThread) {
  parentPort.on('message', (n) => parentPort.postMessage(work(n)));
} else {
  const { system } = require('../src/core/system');
  const { createEco } = require('../src/core/eco');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ms = async (fn) => { const t = process.hrtime.bigint(); await fn(); return Number(process.hrtime.bigint() - t) / 1e6; };

  (async () => {
    let state = {};
    const eco = createEco({
      system, isAdmin: () => false, gpu: { info: () => ({ available: false }) },
      focus: { start: async () => ({ changed: 0 }), stop: async () => ({}) },
      store: { load: () => state, save: (s) => { state = s; fs.writeFileSync(path.join(os.tmpdir(), 'impulso-eco-lab.json'), JSON.stringify(s)); } },
    });
    const workers = Array.from({ length: os.cpus().length }, () => new Worker(__filename));
    const all = () => Promise.all(workers.map((w) => new Promise((r) => { w.once('message', r); w.postMessage(3e7); })));
    const rows = [];
    try {
      for (let round = 0; round < 10; round++) {
        for (const condition of round % 2 ? ['ahorro', 'normal'] : ['normal', 'ahorro']) {
          if (condition === 'ahorro') await eco.enter();
          await sleep(1500);
          rows.push({ test: 'ahorro 1 hilo', condition, round, ms: await ms(() => work(1e8)) });
          rows.push({ test: 'ahorro todos los hilos', condition, round, ms: await ms(all) });
          if (condition === 'ahorro') {
            const out = await eco.exit();
            if (!out.restored) throw new Error('No se restauró: ' + out.failed.join('; '));
          }
        }
        process.stdout.write(`${round + 1}/10 `);
      }
    } finally {
      if (eco.active()) console.log('\nrestaurando', await eco.exit());
      workers.forEach((w) => w.terminate());
    }
    fs.appendFileSync(path.join(__dirname, '..', 'docs', 'investigacion', 'mediciones.csv'),
      rows.map((r) => `${r.test},${r.condition},${r.round},${r.ms.toFixed(3)}`).join('\n') + '\n');
    console.log();
    for (const [name, list] of Map.groupBy(rows, (r) => `${r.test} | ${r.condition}`)) {
      const s = list.map((r) => r.ms).sort((a, b) => a - b);
      console.log(`${name}: mediana ${s[5].toFixed(0)} ms (min ${s[0].toFixed(0)}, max ${s.at(-1).toFixed(0)})`);
    }
  })();
}
