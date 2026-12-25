'use strict';
// Experimentos reales sobre programas creados por el propio laboratorio. No toca nada más.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fork } = require('node:child_process');
const win32 = require('../src/core/win32');
const { laneMask } = require('../src/core/focus-policy');

const cpus = os.cpus().length;
const ROUNDS = 20;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hog = (...args) => new Promise((resolve) => {
  const child = fork(path.join(__dirname, 'hog.js'), args);
  child.once('message', () => resolve(child));
});

// Trabajo fijo que hace de "juego": se mide cuánto tarda.
function work() {
  const start = process.hrtime.bigint();
  let x = 1.0001;
  for (let i = 0; i < 6e7; i++) x = Math.sqrt(x * 1.0000003 + 1);
  if (!(x > 0)) throw new Error('cálculo imposible');
  return Number(process.hrtime.bigint() - start) / 1e6;
}

async function cpuExperiment(rows) {
  const conditions = {
    'sin fondo': null,
    'fondo sin técnica': () => {},
    'EcoQoS': (p) => win32.setEco(p, true),
    'prioridad baja': (p) => win32.lowerPriority(p),
    'carril reservado': (p) => win32.setAffinity(p, laneMask(cpus)),
    'concentración (EcoQoS + prioridad)': (p) => win32.setEco(p, true) && win32.lowerPriority(p),
  };
  const hogs = await Promise.all(Array.from({ length: cpus }, () => hog('cpu')));
  const original = hogs.map((h) => win32.read(h.pid));
  const suspendHogs = (on) => hogs.forEach((h) => win32.setAffinity(h.pid, on ? 1n << BigInt(cpus - 1) : BigInt(original[0].affinity)));
  try {
    for (let round = 0; round < ROUNDS; round++) {
      // Orden rotado en cada ronda para repartir el calor y el ruido del sistema.
      const names = Object.keys(conditions);
      for (const name of [...names.slice(round % names.length), ...names.slice(0, round % names.length)]) {
        hogs.forEach((h, i) => {
          win32.setPriority(h.pid, original[i].priority);
          win32.setAffinity(h.pid, original[i].affinity);
          win32.setEco(h.pid, false);
        });
        if (conditions[name]) {
          for (const h of hogs) conditions[name](h.pid);
        } else {
          // Referencia: el fondo arrinconado en un solo núcleo lógico y en EcoQoS.
          suspendHogs(true);
          hogs.forEach((h) => { win32.setEco(h.pid, true); win32.setPriority(h.pid, 0x40); });
        }
        await sleep(300);
        rows.push({ experiment: 'cpu', condition: name, round, ms: work() });
      }
      process.stdout.write(`cpu ${round + 1}/${ROUNDS}\r`);
    }
  } finally {
    hogs.forEach((h) => h.kill());
  }
}

async function ramExperiment(rows) {
  const child = await hog('ram', '512');
  const touch = () => new Promise((resolve) => { child.once('message', resolve); child.send('toca'); });
  try {
    await touch();
    for (let round = 0; round < ROUNDS; round++) {
      const order = round % 2 ? ['limpiador de RAM', 'sin limpiar'] : ['sin limpiar', 'limpiador de RAM'];
      for (const condition of order) {
        if (condition === 'limpiador de RAM' && !win32.emptyWorkingSet(child.pid)) throw new Error('No se pudo vaciar');
        await sleep(200);
        rows.push({ experiment: 'ram', condition, round, ms: (await touch()).ms });
      }
    }
  } finally {
    child.kill();
  }
}

(async () => {
  const rows = [];
  await ramExperiment(rows);
  await cpuExperiment(rows);
  const csv = ['experimento,condicion,ronda,ms', ...rows.map((r) => `${r.experiment},${r.condition},${r.round},${r.ms.toFixed(3)}`)];
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'investigacion', 'mediciones.csv'), csv.join('\n') + '\n');
  const groups = Map.groupBy(rows, (r) => `${r.experiment} | ${r.condition}`);
  console.log(`\n${rows.length} mediciones`);
  for (const [name, list] of groups) {
    const s = list.map((r) => r.ms).sort((a, b) => a - b);
    const q = (p) => s[Math.floor(p * (s.length - 1))].toFixed(1);
    console.log(`${name}: mediana ${q(0.5)} ms (p10 ${q(0.1)}, p90 ${q(0.9)}, n=${s.length})`);
  }
})();
