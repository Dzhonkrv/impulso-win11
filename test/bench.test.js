'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { median, frameStats, compare, runComparison, toCsv } = require('../src/core/bench');

test('mediana y FPS', () => {
  assert.strictEqual(median([3, 1, 2]), 2);
  assert.strictEqual(median([4, 1, 2, 3]), 2.5);
  const s = frameStats([...Array(99).fill(10), 40]);
  assert.strictEqual(Math.round(s.fps), 97);
  assert.strictEqual(s.low, 25);
});

test('una diferencia dentro del margen se marca como sin diferencia', () => {
  assert.strictEqual(compare([100, 101, 99], [101, 102, 100]).verdict, 'sin diferencia');
  assert.strictEqual(compare([100, 101, 99], [110, 111, 109]).verdict, 'mejor');
  assert.strictEqual(compare([100, 101, 99], [90, 89, 91]).verdict, 'peor');
  // Mucha dispersión entre repeticiones amplía el margen.
  assert.strictEqual(compare([80, 100, 120], [95, 108, 130]).verdict, 'sin diferencia');
});

function harness({ temps = [], failAt, cancelAt } = {}) {
  const log = [];
  let runs = 0;
  let cancelled = false;
  return {
    log,
    plans: [{ id: 'base', name: 'Actual' }, { id: 'gaming', name: 'Gaming' }],
    hooks: {
      snapshot: async () => 'antes',
      apply: async (plan) => log.push(`apply:${plan.id}`),
      restore: async (s) => log.push(`restore:${s}`),
      settle: async () => {},
      measure: async (plan) => {
        runs += 1;
        if (runs === failAt) throw new Error('fallo de carga');
        if (runs === cancelAt) cancelled = true;
        return { metrics: { fps: plan.id === 'gaming' ? 120 : 100 }, maxTemp: temps[runs - 1] ?? 60 };
      },
      progress: () => {},
      cancelled: () => cancelled,
    },
  };
}

test('alterna los planes por rondas, compara y restaura', async () => {
  const h = harness();
  const report = await runComparison({ plans: h.plans, rounds: 2, hooks: h.hooks });
  assert.deepStrictEqual(h.log, ['restore:antes', 'apply:gaming', 'restore:antes', 'apply:gaming', 'restore:antes']);
  assert.strictEqual(report.plans[1].metrics.fps.value, 120);
  assert.strictEqual(report.plans[1].metrics.fps.change, 20);
  assert.strictEqual(report.stopped, null);
});

test('si la carga falla se restauran los ajustes', async () => {
  const h = harness({ failAt: 2 });
  await assert.rejects(runComparison({ plans: h.plans, rounds: 2, hooks: h.hooks }), /fallo de carga/);
  assert.strictEqual(h.log.at(-1), 'restore:antes');
});

test('cancelar o sobrecalentarse detiene y restaura', async () => {
  for (const [options, reason] of [[{ cancelAt: 1 }, /Cancelada/], [{ temps: [85] }, /83/]]) {
    const h = harness(options);
    const report = await runComparison({ plans: h.plans, rounds: 3, hooks: h.hooks });
    assert.match(report.stopped, reason);
    assert.strictEqual(h.log.at(-1), 'restore:antes');
    assert.ok(!h.log.includes('apply:gaming'));
  }
});

test('CSV con una fila por plan y medida', async () => {
  const h = harness();
  const report = await runComparison({ plans: h.plans, rounds: 1, hooks: h.hooks });
  const lines = toCsv(report).trim().split('\n');
  assert.strictEqual(lines[0], 'plan;medida;mediana;cambio_%;veredicto');
  assert.strictEqual(lines.length, 3);
});

const { createTweakEngine } = require('../src/core/tweaks');
const { createGpu } = require('../src/core/gpu');

test('tras medir, ajustes de Windows y copia para deshacer quedan igual', async () => {
  const values = new Map();
  let scheme = 'mi-plan';
  let saved = {};
  const engine = createTweakEngine({
    system: {
      get: async (p, n) => values.get(n) ?? null,
      set: async (p, n, type, value) => values.set(n, { type, value }),
      remove: async (p, n) => values.delete(n),
      getPower: async () => null,
      getScheme: async () => scheme,
      setScheme: async (g) => { scheme = g; },
    },
    store: { load: () => structuredClone(saved), save: (d) => { saved = structuredClone(d); } },
  });
  const ids = ['ads-id', 'power-high', 'power-balanced'];
  const snapshot = await engine.snapshot(ids);
  for (const id of ids) await engine.apply(id);
  await engine.restoreSnapshot(snapshot);
  assert.strictEqual(values.size, 0);
  assert.strictEqual(scheme, 'mi-plan');
  assert.deepStrictEqual(saved, {});
});

test('tras medir, la gráfica vuelve a sus valores exactos', () => {
  const calls = [];
  const gpu = createGpu({
    read: () => ({ fans: 1, fan: 31, power: { value: 104 }, core: { value: 250, min: -1000, max: 1000 }, mem: { value: 0, min: 0, max: 0 } }),
    setPower: (v) => calls.push(v), setCoreOffset: (v) => calls.push(v), setMemOffset: (v) => calls.push(v),
    setFan: () => calls.push('fan'), autoFan: () => calls.push('auto'),
  });
  gpu.restore(gpu.snapshot());
  assert.deepStrictEqual(calls, [104, 250, 0, 'auto']);
});
