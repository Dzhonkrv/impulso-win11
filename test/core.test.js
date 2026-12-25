'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createTweakEngine, TWEAKS } = require('../src/core/tweaks');
const { createGpu } = require('../src/core/gpu');
const { WINDOWS_PROFILES, GPU_PROFILES } = require('../src/core/profiles');
const { scanTemp, cleanTemp } = require('../src/core/temp');

function fakes(initial = {}, failOn) {
  const values = new Map(Object.entries(initial));
  let scheme = 'original-scheme';
  const system = {
    async get(p, n) { return values.get(`${p}|${n}`) ?? null; },
    async set(p, n, type, value) {
      if (n === failOn) throw new Error('acceso denegado');
      values.set(`${p}|${n}`, { type, value });
    },
    async remove(p, n) { values.delete(`${p}|${n}`); },
    async getPower() { return null; },
    async getScheme() { return scheme; },
    async setScheme(g) { scheme = g; },
  };
  let saved = {};
  const store = { load: () => structuredClone(saved), save: (d) => { saved = structuredClone(d); } };
  return { system, store, values, saved: () => saved, scheme: () => scheme };
}

const KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo|Enabled';

test('el modo de juego cuenta como activo si Windows no guarda el valor', async () => {
  const list = await createTweakEngine(fakes()).list();
  assert.strictEqual(list.find((t) => t.id === 'game-mode').active, true);
});

test('deshacer borra un valor que antes no existía', async () => {
  const f = fakes();
  const engine = createTweakEngine(f);
  await engine.apply('ads-id');
  assert.deepStrictEqual(f.values.get(KEY), { type: 'REG_DWORD', value: 0 });
  await engine.revert('ads-id');
  assert.strictEqual(f.values.has(KEY), false);
});

test('aplicar dos veces conserva el valor original', async () => {
  const f = fakes({ [KEY]: { type: 'REG_DWORD', value: 1 } });
  const engine = createTweakEngine(f);
  await engine.apply('ads-id');
  await engine.apply('ads-id');
  await engine.revert('ads-id');
  assert.deepStrictEqual(f.values.get(KEY), { type: 'REG_DWORD', value: 1 });
});

test('un fallo a medias no deja cambios', async () => {
  const f = fakes({}, 'MouseThreshold2');
  const engine = createTweakEngine(f);
  await assert.rejects(engine.apply('mouse-accel'), /acceso denegado/);
  assert.strictEqual(f.values.size, 0);
  assert.deepStrictEqual(f.saved(), {});
});

test('el plan de energía vuelve al anterior', async () => {
  const f = fakes();
  const engine = createTweakEngine(f);
  await engine.apply('power-high');
  assert.strictEqual(f.scheme(), '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c');
  await engine.revert('power-high');
  assert.strictEqual(f.scheme(), 'original-scheme');
});

test('un ajuste de administrador se rechaza sin permisos', async () => {
  const f = fakes();
  const engine = createTweakEngine({ ...f, isAdmin: false });
  await assert.rejects(engine.apply('hags'), /administrador/);
  assert.strictEqual(f.values.size, 0);
});

test('un identificador desconocido se rechaza', async () => {
  await assert.rejects(createTweakEngine(fakes()).apply('x; calc'), /desconocido/);
});

function fakeDriver(extra = {}) {
  const calls = [];
  const state = {
    name: 'GPU', fans: 1, temp: 40,
    power: { value: 104, def: 115, min: 50, max: 115 },
    core: { value: 0, min: -1000, max: 1000 },
    mem: { value: 0, min: -2000, max: 6000 },
    ...extra,
  };
  const rec = (n) => (v) => calls.push(v === undefined ? [n] : [n, v]);
  return {
    calls,
    read: () => state,
    setPower: rec('power'), setCoreOffset: rec('core'), setMemOffset: rec('mem'),
    setFan: rec('fan'), autoFan: rec('autoFan'),
  };
}

test('los valores fuera de rango se recortan', () => {
  const d = fakeDriver();
  createGpu(d).apply({ powerW: 999, coreOffset: 5000, memOffset: -9999, fanPct: 5 });
  assert.deepStrictEqual(d.calls, [['power', 115], ['core', 200], ['mem', -500], ['fan', 30]]);
});

test('los valores no numéricos se rechazan sin tocar la GPU', () => {
  const d = fakeDriver();
  assert.throws(() => createGpu(d).apply({ powerW: 100, coreOffset: 'abc' }), /no válido/);
  assert.deepStrictEqual(d.calls, []);
});

test('reset vuelve a fábrica', () => {
  const d = fakeDriver();
  createGpu(d).reset();
  assert.deepStrictEqual(d.calls, [['power', 115], ['core', 0], ['mem', 0], ['autoFan']]);
});

test('lo que la tarjeta no admite se omite', () => {
  const d = fakeDriver({ power: null, mem: null, fans: 0 });
  createGpu(d).apply({ powerW: 90, coreOffset: 50, memOffset: 100, fanPct: 60 });
  assert.deepStrictEqual(d.calls, [['core', 50]]);
});

test('sin driver NVIDIA se explica el motivo', () => {
  const info = createGpu(null, 'No hay nvml.dll').info();
  assert.deepStrictEqual(info, { available: false, reason: 'No hay nvml.dll' });
});

test('el ventilador manual vuelve a automático si la GPU se calienta', () => {
  const d = fakeDriver({ temp: 85 });
  const gpu = createGpu(d);
  gpu.apply({ fanPct: 40 });
  gpu.info();
  assert.deepStrictEqual(d.calls.at(-1), ['autoFan']);
});

test('los perfiles solo usan ajustes existentes y perfiles de GPU existentes', () => {
  const ids = new Set(TWEAKS.map((t) => t.id));
  for (const p of WINDOWS_PROFILES) {
    for (const id of p.tweaks) assert.ok(ids.has(id), `${p.id}: ${id}`);
    assert.ok(GPU_PROFILES.some((g) => g.id === p.gpu), p.id);
  }
});

test('la limpieza solo borra temporales antiguos y no sigue enlaces', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'impulso-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'impulso-out-'));
  const old = new Date(Date.now() - 3 * 86400000);
  const file = (p) => { fs.writeFileSync(p, 'abc'); fs.utimesSync(p, old, old); };
  file(path.join(root, 'viejo.tmp'));
  fs.writeFileSync(path.join(root, 'nuevo.tmp'), 'abc');
  file(path.join(outside, 'importante.txt'));
  fs.symlinkSync(outside, path.join(root, 'enlace'), 'junction');

  assert.deepStrictEqual(scanTemp(root), { files: 1, bytes: 3 });
  assert.deepStrictEqual(cleanTemp(root), { files: 1, bytes: 3 });
  assert.ok(fs.existsSync(path.join(root, 'nuevo.tmp')));
  assert.ok(fs.existsSync(path.join(outside, 'importante.txt')));

  fs.rmSync(path.join(root, 'enlace'), { recursive: false, force: true });
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});
