'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parseSensorCsv, summarize, adviseLog, parseScore, adviseCard } = require('../src/core/tools');
const { createEco, POWER } = require('../src/core/eco');

// Registro real de FurMark 2.12 en una RTX 3050 (20 s).
const real = fs.readFileSync(path.join(__dirname, 'furmark-muestra.csv'), 'utf8');

test('lee el registro real de FurMark y se queda con la NVIDIA', () => {
  const s = summarize(parseSensorCsv(real));
  assert.ok(s.temp.max >= 55 && s.temp.max <= 70, `máx ${s.temp.max}`);
  assert.strictEqual(s.load.max, 100);
  assert.ok(s.clock.avg > 1700 && s.fps.avg > 90);
  assert.strictEqual(s.power, undefined, 'esta tarjeta no informa del consumo (-1)');
});

test('lee un registro con la forma de GPU-Z', () => {
  const csv = 'Date , GPU Clock [MHz] , GPU Temperature [°C] , GPU Load [%] , Fan Speed (%) [%] ,\n'
    + '2026-12-24 10:00:00 , 1800.0 , 61.0 , 99 , 45 ,\n2026-12-24 10:00:01 , 1815.0 , 78.0 , 98 , 70 ,\n';
  const s = summarize(parseSensorCsv(csv));
  assert.deepStrictEqual([s.temp.min, s.temp.max, s.fan.max, s.clock.max], [61, 78, 70, 1815]);
});

test('un archivo cualquiera se rechaza', () => {
  for (const bad of ['', 'a,b,c\n1,2,3', 'hola']) assert.throws(() => parseSensorCsv(bad), /registro de sensores/);
});

for (const [temp, load, expected] of [
  [86, 100, /Fría/], [83, 100, /Fría/], [82, 100, /termostato/], [75, 100, /termostato/], [70, 100, /ningún problema/],
  [65, 100, /margen/], [50, 100, /margen/], [45, 20, /casi no trabajó/],
]) {
  test(`consejo con ${temp} °C y ${load} % de uso`, () => {
    assert.match(adviseLog({ temp: { max: temp }, load: { max: load } }).join(' '), expected);
  });
}
test('consejo por caída de frecuencias y punto caliente', () => {
  const tips = adviseLog({ temp: { max: 70 }, hotspot: { max: 99 }, load: { max: 100 }, sustain: 0.85 }).join(' ');
  assert.match(tips, /pasta térmica/);
  assert.match(tips, /frecuencias caen/);
});

test('lee la puntuación que imprime FurMark', () => {
  const out = '- SCORE                : 2320\n- FPS (min/avg/max)    : 114.000000 / 115.667970 / 118.000000\n';
  assert.deepStrictEqual(parseScore(out), { score: 2320, fpsMin: 114, fps: 115.66797, fpsMax: 118 });
  assert.strictEqual(parseScore('se cerró'), null);
});

const card = { bar1Mb: 8192, vramMb: 8192, pcieGen: 3, pcieGenMax: 3, powerLimit: 115, powerMax: 115 };
for (const [name, change, expected] of [
  ['todo bien', {}, 0], ['sin Resizable BAR', { bar1Mb: 256 }, 1], ['PCIe en reposo', { pcieGen: 1 }, 1],
  ['potencia limitada', { powerLimit: 90 }, 1], ['dato no disponible', { bar1Mb: null, powerLimit: null }, 0],
]) {
  test(`ficha: ${name}`, () => assert.strictEqual(adviseCard({ ...card, ...change }).length, expected));
}

function fakeEco({ admin = true, fail = null } = {}) {
  const power = Object.fromEntries(POWER.map((p, i) => [p.setting, 100 + i]));
  const services = { WSearch: true, SysMain: true, DiagTrack: false };
  let gpuState = 'original';
  let processes = 'normales';
  let saved = {};
  const system = {
    getScheme: async () => 'plan',
    getPower: async (s, sub, setting) => power[setting],
    setPower: async (s, sub, setting, v) => { if (fail === setting) throw new Error('no'); power[setting] = v; },
    serviceRunning: async (n) => services[n],
    stopService: async (n) => { services[n] = false; },
    startService: async (n) => { services[n] = true; },
  };
  const gpu = {
    info: () => ({ available: true, power: { min: 50 }, maxCoreClock: 2130 }),
    snapshot: () => gpuState,
    apply: (s) => { gpuState = s; },
    restore: (s) => { gpuState = s; },
  };
  const focus = { start: async () => { processes = 'eco'; return { changed: 3 }; }, stop: async () => { processes = 'normales'; } };
  const store = { load: () => structuredClone(saved), save: (d) => { saved = structuredClone(d); } };
  const snapshot = () => structuredClone({ power, services, gpuState, processes });
  return { eco: createEco({ system, gpu, focus, store, isAdmin: () => admin }), snapshot, saved: () => saved };
}

for (const admin of [true, false]) {
  test(`mínimo consumo ${admin ? 'con' : 'sin'} administrador: entra y sale dejando todo igual`, async () => {
    const pc = fakeEco({ admin });
    const before = pc.snapshot();
    await pc.eco.enter();
    const during = pc.snapshot();
    assert.notDeepStrictEqual(during.power, before.power);
    assert.strictEqual(during.services.WSearch, !admin);
    assert.strictEqual(during.gpuState === 'original', !admin);
    assert.strictEqual(during.processes, 'eco');
    assert.strictEqual(during.gpuState?.powerW, admin ? 50 : undefined);
    assert.deepStrictEqual(await pc.eco.exit(), { restored: true, failed: [] });
    assert.deepStrictEqual(pc.snapshot(), before);
    assert.strictEqual(pc.eco.active(), false);
  });
}
test('mínimo consumo: no se activa dos veces', async () => {
  const pc = fakeEco();
  await pc.eco.enter();
  await assert.rejects(pc.eco.enter(), /ya está activo/);
});
test('mínimo consumo: un servicio que ya estaba parado no se arranca al salir', async () => {
  const pc = fakeEco();
  await pc.eco.enter();
  await pc.eco.exit();
  assert.strictEqual(pc.snapshot().services.DiagTrack, false);
});
test('mínimo consumo: si algo no vuelve, se guarda para reintentar', async () => {
  const pc = fakeEco({ fail: POWER[0].setting });
  const { skipped } = await pc.eco.enter();
  assert.match(skipped.join(' '), /al 50 %/);
  const result = await pc.eco.exit();
  assert.strictEqual(result.restored, false);
  assert.strictEqual(pc.eco.active(), true);
});
