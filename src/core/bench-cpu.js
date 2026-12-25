'use strict';
// Cargas de procesador y memoria en hilos aparte.
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const os = require('node:os');

function cpuWork(ms) {
  const end = Date.now() + ms;
  let x = 2166136261;
  let blocks = 0;
  while (Date.now() < end) {
    for (let i = 0; i < 1e6; i++) x = Math.imul(x ^ i, 16777619) >>> 0;
    blocks += 1;
  }
  return { blocks, x };
}

function ramWork(ms) {
  const a = Buffer.alloc(128 * 1024 * 1024, 1);
  const b = Buffer.alloc(a.length);
  const start = Date.now();
  let copies = 0;
  while (Date.now() - start < ms) { a.copy(b); copies += 1; }
  return { gbps: (copies * a.length) / 1e9 / ((Date.now() - start) / 1000) };
}

const spawn = (data) => new Promise((resolve, reject) => {
  const worker = new Worker(__filename, { workerData: data });
  worker.once('message', resolve);
  worker.once('error', reject);
});

async function measureCpu(seconds) {
  const ms = seconds * 1000;
  const results = await Promise.all(os.cpus().map(() => spawn({ kind: 'cpu', ms })));
  const cpu = results.reduce((sum, r) => sum + r.blocks, 0) / seconds;
  const { gbps } = await spawn({ kind: 'ram', ms: Math.min(ms, 4000) });
  return { cpu, ram: gbps };
}

if (!isMainThread && workerData?.kind) {
  parentPort.postMessage(workerData.kind === 'cpu' ? cpuWork(workerData.ms) : ramWork(workerData.ms));
}

module.exports = { measureCpu };
