'use strict';
// "Memoria en fila": con poca RAM libre, ¿se libra el juego si el fondo tiene prioridad de memoria baja?
// Llena la RAM, pero siempre deja márgenes para no afectar a tus programas.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { fork } = require('node:child_process');

const MB = 1048576;
const [role, arg] = process.argv.slice(2);

// Datos que Windows no puede comprimir apenas.
function block(mb) {
  const data = Buffer.allocUnsafe(mb * MB);
  crypto.randomFillSync(data, 0, MB);
  for (let at = MB; at < data.length; at += MB) data.copy(data, at, 0, MB);
  return data;
}

if (role === 'holder') {
  const data = block(Number(arg));
  process.on('message', () => {
    const start = process.hrtime.bigint();
    let sum = 0;
    for (let i = 0; i < data.length; i += 4096) sum += data[i];
    process.send({ ms: Number(process.hrtime.bigint() - start) / 1e6, sum });
  });
  process.send('listo');
  process.on('disconnect', () => process.exit(0));
} else {
  const koffi = require('koffi');
  const win32 = require('../src/core/win32');
  const Status = koffi.struct('MEMSTATUS', { length: 'uint32', load: 'uint32', total: 'uint64', free: 'uint64',
    pageTotal: 'uint64', pageFree: 'uint64', virtualTotal: 'uint64', virtualFree: 'uint64', extended: 'uint64' });
  const GlobalStatus = koffi.load('kernel32.dll').func('bool __stdcall GlobalMemoryStatusEx(_Inout_ MEMSTATUS* s)');
  const memory = () => {
    const s = { length: koffi.sizeof(Status) };
    if (!GlobalStatus(s)) throw new Error('No se pudo leer la memoria');
    return { free: Number(s.free) / MB, commit: Number(s.pageFree) / MB };
  };
  const MIN_FREE = 700;     // MB de RAM libre que nunca se cruzan
  const MIN_COMMIT = 3500;  // MB de memoria reservable que se dejan a tus programas
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const holder = (mb) => new Promise((resolve) => {
    const child = fork(__filename, ['holder', String(mb)]);
    child.once('message', () => resolve(child));
  });
  const touch = (child) => new Promise((resolve) => { child.once('message', resolve); child.send('toca'); });

  (async () => {
    const game = await holder(1536);
    const background = await Promise.all([1, 2, 3, 4].map(() => holder(1024)));
    const rows = [];
    try {
      for (let round = 0; round < 10; round++) {
        for (const condition of round % 2 ? ['fondo en fila', 'sin técnica'] : ['sin técnica', 'fondo en fila']) {
          for (const h of background) {
            if (!win32.setMemoryPriority(h.pid, condition === 'sin técnica' ? 5 : 1)) throw new Error('No se pudo cambiar la prioridad');
          }
          // El fondo se acaba de usar y el juego es el que lleva más rato quieto: el peor caso.
          const base = (await touch(game)).ms;
          for (const h of background) await touch(h);
          const pressure = [];
          let lowest = memory().free;
          while (true) {
            const now = memory();
            if (now.free - 512 < MIN_FREE || now.commit - 512 < MIN_COMMIT) break;
            pressure.push(block(512));
            lowest = Math.min(lowest, memory().free);
            await sleep(100);
          }
          await sleep(2000);
          const ms = (await touch(game)).ms;
          let back = 0;
          for (const h of background) back += (await touch(h)).ms;
          rows.push({ condition, round, base, ms, back, lowest, gb: pressure.length / 2 });
          pressure.length = 0;
          global.gc();
          await sleep(3000);
        }
        process.stdout.write(`${round + 1}/10 `);
      }
    } finally {
      game.kill();
      background.forEach((h) => h.kill());
    }
    fs.appendFileSync(path.join(__dirname, '..', 'docs', 'investigacion', 'mediciones.csv'),
      rows.map((r) => `memoria en fila (juego),${r.condition},${r.round},${r.ms.toFixed(3)}`).join('\n') + '\n');
    console.log();
    const med = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
    for (const [name, list] of Map.groupBy(rows, (r) => r.condition)) {
      console.log(`${name}: juego ${med(list.map((r) => r.ms)).toFixed(0)} ms (sin presión ${med(list.map((r) => r.base)).toFixed(0)}), fondo ${med(list.map((r) => r.back)).toFixed(0)} ms, RAM libre mínima ${Math.min(...list.map((r) => r.lowest)).toFixed(0)} MB, presión ${med(list.map((r) => r.gb))} GB`);
    }
  })();
}
