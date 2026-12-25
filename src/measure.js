'use strict';
// Ejecuta las comparaciones desde el proceso principal, para restaurar siempre los ajustes.
const fs = require('node:fs');
const { runComparison, frameStats, median, toCsv, MAX_TEMP } = require('./core/bench');
const { measureCpu } = require('./core/bench-cpu');
const { WINDOWS_PROFILES, GPU_PROFILES, gpuSettings } = require('./core/profiles');
const { driverResetsSince } = require('./core/health');
const { TWEAKS } = require('./core/tweaks');
const { sweetSpot, mergePasses } = require('./core/gpu-brain');

const MODES = {
  quick: { rounds: 3, gpuSeconds: 10, warmup: 3, cpuSeconds: 6, cooldown: 45 },
  full: { rounds: 5, gpuSeconds: 40, warmup: 10, cpuSeconds: 30, cooldown: 90 },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function createMeasure({ gpu, engine, isAdmin, file, window }) {
  let running = null;
  let cancelled = false;
  let progress = null;

  const history = () => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; }
  };
  let activeKind = null;
  const send = (data) => {
    progress = data;
    if (!window().isDestroyed()) window().webContents.send('bench-progress', data);
  };
  const page = (code) => window().webContents.executeJavaScript(code);

  async function wait(seconds, ready = () => false) {
    for (let i = 0; i < seconds * 2 && !cancelled && !ready(); i++) await sleep(500);
  }

  // Comparación de la gráfica, o una sola medida de los ajustes actuales (kind 'now').
  async function gpuHooks(kind, mode) {
    const info = gpu.info();
    if (!info.available) throw new Error(info.reason);
    if (kind === 'gpu' && !isAdmin()) throw new Error('Para comparar perfiles de gráfica abre Impulso como administrador');
    const { steps, renderer } = await page('window.gpuTest.calibrate()');
    if (!/nvidia/i.test(renderer)) {
      throw new Error(`La prueba no se está ejecutando en la NVIDIA sino en: ${renderer || 'desconocida'}. Asigna Impulso a "Alto rendimiento" en Configuración > Gráficos.`);
    }
    const startTemp = info.temp;
    const plans = [{ id: 'base', name: 'Tus ajustes actuales' },
      ...(kind === 'gpu' ? GPU_PROFILES.filter((p) => !p.verify).map((p) => ({ id: p.id, name: p.name })) : [])];
    return {
      plans,
      hooks: {
        snapshot: async () => (kind === 'gpu' ? gpu.snapshot() : null),
        restore: async (s) => { if (s) gpu.restore(s); },
        apply: async (plan) => gpu.apply(gpuSettings(plan.id, gpu.info())),
        // Enfriar hasta cerca de la temperatura inicial para que todos partan igual.
        settle: () => wait(mode.cooldown, () => gpu.info().temp <= startTemp + 4),
        async measure() {
          const temps = [];
          const clocks = [];
          const timer = setInterval(() => {
            const now = gpu.info();
            temps.push(now.temp);
            clocks.push(now.coreClock);
          }, 500);
          try {
            const run = await page(`window.gpuTest.run(${JSON.stringify({ steps, seconds: mode.gpuSeconds, warmup: mode.warmup })})`);
            const { fps, low } = frameStats(run.times);
            return { metrics: { fps, low, vram: run.vram, clock: median(clocks) }, maxTemp: Math.max(...temps) };
          } finally {
            clearInterval(timer);
          }
        },
      },
    };
  }

  function windowsHooks(mode) {
    // HAGS necesita reiniciar, así que no se puede medir.
    const skip = new Set(TWEAKS.filter((t) => t.id === 'hags' || (t.admin && !isAdmin())).map((t) => t.id));
    const profiles = WINDOWS_PROFILES.map((p) => ({ id: p.id, name: p.name, tweaks: p.tweaks.filter((t) => !skip.has(t)) }));
    const ids = [...new Set(profiles.flatMap((p) => p.tweaks))];
    let before;
    return {
      plans: [{ id: 'base', name: 'Tus ajustes actuales' }, ...profiles],
      hooks: {
        snapshot: async () => { before = await engine.snapshot(ids); return before; },
        restore: (s) => engine.restoreSnapshot(s),
        async apply(plan) {
          await engine.restoreSnapshot(before);
          for (const id of plan.tweaks) await engine.apply(id);
        },
        settle: () => wait(5),
        measure: async () => ({ metrics: await measureCpu(mode.cpuSeconds), maxTemp: null }),
      },
    };
  }

  async function execute(kind, modeName) {
    const mode = MODES[modeName] || MODES.quick;
    const { plans, hooks } = kind === 'windows' ? windowsHooks(mode) : await gpuHooks(kind, mode);
    const report = await runComparison({
      plans,
      rounds: mode.rounds,
      hooks: { ...hooks, progress: send, cancelled: () => cancelled },
    });
    report.kind = kind;
    report.mode = modeName;
    if (report.plans[0].metrics.fps || report.plans[0].metrics.cpu) {
      fs.writeFileSync(file, JSON.stringify([report, ...history()].slice(0, 20), null, 2));
    }
    return report;
  }

  // Estabilidad de los ajustes actuales: carga continua buscando fallos. No cambia nada.
  async function stabilityTest(minutes) {
    const info = gpu.info();
    if (!info.available) throw new Error(info.reason);
    const { steps, renderer } = await page('window.gpuTest.calibrate()');
    if (!/nvidia/i.test(renderer)) throw new Error('La prueba no se está ejecutando en la NVIDIA');
    const started = new Date();
    const total = (minutes * 60) / 10;
    let errors = 0;
    let maxTemp = 0;
    let done = 0;
    let stopped = null;
    for (; done < total && !stopped; done++) {
      send({ kind: 'stability', plan: `Estabilidad · ${errors} fallos`, round: 1, rounds: 1, step: done + 1, total });
      try {
        const chunk = await page(`window.gpuTest.stability(${JSON.stringify({ steps, seconds: 10, restart: done === 0 })})`);
        errors += chunk.errors;
      } catch (e) {
        stopped = `La gráfica falló: ${e.message}`;
      }
      const temp = gpu.info().temp;
      maxTemp = Math.max(maxTemp, temp);
      if (temp >= MAX_TEMP) stopped = `Detenida: la gráfica llegó a ${MAX_TEMP} °C.`;
      else if (cancelled) stopped = 'Cancelada por ti.';
    }
    const resets = await driverResetsSince(started).catch(() => 0);
    return { date: started.toISOString(), seconds: done * 10, errors, resets, maxTemp, stopped,
      stable: !errors && !resets && !stopped };
  }

  // Punto dulce: mide varios topes de frecuencia y deja la gráfica como estaba.
  async function sweep() {
    const info = gpu.info();
    if (!info.available || !info.maxCoreClock) throw new Error('Tu gráfica no permite limitar la frecuencia');
    const { steps, renderer } = await page('window.gpuTest.calibrate()');
    if (!/nvidia/i.test(renderer)) throw new Error('La prueba no se está ejecutando en la NVIDIA');
    const before = gpu.snapshot();
    const caps = [0, 150, 300, 450, 600].map((d) => info.maxCoreClock - d).filter((c) => c >= 1200);
    const samples = [];
    // Ida y vuelta: así el calentamiento no favorece a ningún tope.
    const order = [...caps, ...[...caps].reverse()];
    try {
      for (const [i, cap] of order.entries()) {
        if (cancelled) throw new Error('Cancelada por ti.');
        send({ kind: 'stability', plan: `Punto dulce · ${cap} MHz`, round: 1, rounds: 1, step: i + 1, total: order.length });
        gpu.apply({ clockCap: cap === caps[0] ? 'none' : cap });
        const run = await page(`window.gpuTest.run(${JSON.stringify({ steps, seconds: 20, warmup: 8 })})`);
        const temp = gpu.info().temp;
        if (temp >= MAX_TEMP) throw new Error(`Detenida: la gráfica llegó a ${MAX_TEMP} °C.`);
        samples.push({ cap, fps: frameStats(run.times).fps, temp });
      }
    } finally {
      gpu.restore(before);
    }
    const { points, noisy } = mergePasses(samples);
    return { ...sweetSpot(points), points, noisy };
  }

  let lastStability = null;

  return {
    async sweet() {
      if (running) throw new Error('Ya hay una medición en curso');
      cancelled = false;
      running = sweep();
      try { return await running; } finally { running = null; progress = null; }
    },
    async stability(minutes) {
      if (running) throw new Error('Ya hay una medición en curso');
      cancelled = false;
      running = stabilityTest(minutes === 20 ? 20 : 5);
      try {
        lastStability = await running;
        return lastStability;
      } finally { running = null; progress = null; }
    },
    async start(kind, modeName) {
      if (running) throw new Error('Ya hay una medición en curso');
      if (!['now', 'gpu', 'windows'].includes(kind)) throw new Error('Prueba desconocida');
      cancelled = false;
      activeKind = kind;
      running = execute(kind, modeName);
      try { return await running; } finally { running = null; progress = null; activeKind = null; }
    },
    cancel() { cancelled = true; },
    comparing: () => activeKind === 'gpu',
    done: () => running || Promise.resolve(),
    status: () => ({ running: !!running, progress, last: history()[0] || null, stability: lastStability, maxTemp: MAX_TEMP }),
    csv() {
      const [last] = history();
      if (!last) throw new Error('Todavía no hay medidas');
      return toCsv(last);
    },
  };
}

module.exports = { createMeasure };
