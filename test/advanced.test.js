'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { CURVES, curveSpeed, cleanPoints } = require('../src/core/fan-curve');
const { createTweakEngine, TWEAKS } = require('../src/core/tweaks');
const { EXPLAIN } = require('../src/core/explain');
const { WINDOWS_PROFILES, GPU_PROFILES } = require('../src/core/profiles');
const { applyVerified } = require('../src/core/safe-apply');

test('todas las curvas son seguras: no bajan, mínimo 30 % y 100 % a 80 °C', () => {
  assert.ok(Object.keys(CURVES).length >= 6);
  for (const [id, curve] of Object.entries(CURVES)) {
    let previous = 0;
    for (let t = 20; t <= 95; t++) {
      const speed = curveSpeed(id, t);
      assert.ok(speed >= 30 && speed <= 100 && speed >= previous, `${id} a ${t}`);
      previous = speed;
    }
    assert.strictEqual(curveSpeed(id, 80), 100, id);
    for (const key of ['name', 'color', 'pro', 'con', 'use']) assert.ok(curve[key], `${id}.${key}`);
    assert.ok(curve.noise >= 1 && curve.noise <= 5 && curve.cooling >= 1 && curve.cooling <= 5, id);
  }
});

test('una curva personalizada se corrige para que sea segura', () => {
  assert.deepStrictEqual(cleanPoints([10, 90, 20]), [[40, 30], [55, 90], [70, 90], [80, 100]]);
  assert.strictEqual(curveSpeed(cleanPoints([30, 50, 70]), 70), 70);
  assert.throws(() => cleanPoints([30, 'x', 70]), /válida/);
  assert.throws(() => cleanPoints([30]), /válida/);
});

test('cada ajuste explica qué hace, qué ganas, qué pierdes y su impacto', () => {
  for (const t of TWEAKS) {
    const e = EXPLAIN[t.id];
    assert.ok(e?.what && e.gain && e.cost && ['bajo', 'medio', 'alto'].includes(e.impact), t.id);
  }
});

test('hay perfiles Full y Ultra, y ninguno toca la seguridad de Windows', () => {
  for (const id of ['full', 'ultra']) assert.ok(WINDOWS_PROFILES.some((p) => p.id === id), id);
  assert.ok(GPU_PROFILES.find((p) => p.id === 'ultra').verify);
  const paths = TWEAKS.flatMap((t) => t.ops || []).map((o) => o.path || '').join(' ');
  assert.doesNotMatch(paths, /DeviceGuard|HypervisorEnforced|Defender|Firewall|SmartScreen|EnableLUA/i);
});

function harness() {
  const power = { 'mi-plan|sub|set': 1 };
  let scheme = 'mi-plan';
  const values = new Map();
  let saved = {};
  const system = {
    get: async (p, n) => values.get(n) ?? null,
    set: async (p, n, type, value) => values.set(n, { type, value }),
    remove: async (p, n) => values.delete(n),
    getScheme: async () => scheme,
    setScheme: async (g) => { scheme = g; },
    getPower: async (s) => (s in { [scheme]: 1 } ? power[`${s}|sub|set`] ?? 1 : power[`${s}|sub|set`] ?? 1),
    setPower: async (s, sub, set, v) => { power[`${s}|sub|set`] = v; },
  };
  const store = { load: () => structuredClone(saved), save: (d) => { saved = structuredClone(d); } };
  return { engine: createTweakEngine({ system, store }), power, values, saved: () => saved, setScheme: (s) => { scheme = s; } };
}

test('un ajuste de energía se deshace en el mismo plan donde se aplicó', async () => {
  const h = harness();
  await h.engine.apply('pcie-power');
  assert.strictEqual(h.power['mi-plan|sub|set'], 0);
  h.setScheme('otro-plan');
  await h.engine.revert('pcie-power');
  assert.strictEqual(h.power['mi-plan|sub|set'], 1);
  assert.deepStrictEqual(h.saved(), {});
});

test('deshacer un perfil solo toca lo que aplicó la app', async () => {
  const h = harness();
  h.values.set('MenuShowDelay', { type: 'REG_SZ', value: '0' });
  await h.engine.apply('ads-id');
  const undone = await h.engine.revertApplied(['ads-id', 'menu-delay']);
  assert.deepStrictEqual(undone.done, ['ads-id']);
  assert.strictEqual(h.values.get('MenuShowDelay').value, '0');
});

test('el overclock extremo vuelve atrás si la prueba falla', async () => {
  for (const [test_, expected] of [
    [async () => ({ stable: true }), ['apply']],
    [async () => ({ stable: false }), ['apply', 'restore']],
    [async () => { throw new Error('driver'); }, ['apply', 'restore']],
  ]) {
    const log = [];
    const run = applyVerified({ snapshot: () => 's', apply: () => log.push('apply'), test: test_, restore: () => log.push('restore') });
    await run.catch(() => {});
    assert.deepStrictEqual(log, expected);
  }
});
