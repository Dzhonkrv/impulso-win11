'use strict';
// ¿Acierta el detector de fugas? Programas reales con y sin fuga, leídos como lo hace la app.
const fs = require('node:fs');
const path = require('node:path');
const { fork } = require('node:child_process');
const { findGrowers } = require('../src/core/leaks');
const { listProcesses } = require('../src/lab');

const CASES = [
  { name: 'fuga 60 MB/min', args: ['fuga', '60'], leak: true },
  { name: 'fuga 120 MB/min', args: ['fuga', '120'], leak: true },
  { name: 'fuga 600 MB/min', args: ['fuga', '600'], leak: true },
  { name: 'memoria fija', args: ['fija'], leak: false },
  { name: 'un salto a los 20 s (carga de nivel)', args: ['escalon', '20'], leak: false },
  { name: 'un salto a los 35 s (carga de nivel)', args: ['escalon', '35'], leak: false },
  { name: 'sube y baja', args: ['sierra'], leak: false },
];
const COPIES = 3;
const SCANS = 2;

(async () => {
  const rows = [];
  for (let scan = 0; scan < SCANS; scan++) {
    const children = await Promise.all(CASES.flatMap((c) => Array.from({ length: COPIES }, () => new Promise((resolve) => {
      const child = fork(path.join(__dirname, 'leaker.js'), c.args, { execArgv: ['--expose-gc'] });
      child.once('message', () => resolve({ child, c }));
    }))));
    try {
      const samples = [];
      const start = Date.now();
      do {
        samples.push({ t: (Date.now() - start) / 1000, processes: await listProcesses() });
        await new Promise((r) => setTimeout(r, 5000));
      } while (Date.now() - start < 60000);
      const found = new Set(findGrowers(samples).map((g) => g.pid));
      for (const { child, c } of children) rows.push({ scan, name: c.name, leak: c.leak, flagged: found.has(child.pid) });
    } finally {
      children.forEach(({ child }) => child.kill());
    }
  }
  for (const c of CASES) {
    const list = rows.filter((r) => r.name === c.name);
    console.log(`${c.name}: marcado ${list.filter((r) => r.flagged).length}/${list.length} (debe marcar: ${c.leak ? 'sí' : 'no'})`);
  }
  fs.appendFileSync(path.join(__dirname, '..', 'docs', 'investigacion', 'mediciones.csv'),
    rows.map((r) => `detector de fugas (1 = marcado),${r.name},${r.scan},${r.flagged ? 1 : 0}`).join('\n') + '\n');
})();
