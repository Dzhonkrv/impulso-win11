'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { pickBackground, laneMask, PROTECTED } = require('../src/core/focus-policy');
const { createFocus } = require('../src/core/focus');
const { findGrowers, fit } = require('../src/core/leaks');
const { sweetSpot, mergePasses, thermostat } = require('../src/core/gpu-brain');

const proc = (pid, name, extra) => ({ pid, name, session: 1, memoryMb: 200, ...extra });
const context = { ownPid: 10, session: 1, gamePid: 20, foregroundPid: 30 };

// Una prueba por cada programa que jamás se debe frenar.
for (const name of PROTECTED) {
  test(`nunca se frena: ${name}`, () => {
    assert.deepStrictEqual(pickBackground([proc(99, name), proc(98, name.toUpperCase())], context), []);
  });
}

test('sí se frena un programa corriente', () => {
  assert.strictEqual(pickBackground([proc(99, 'spotify')], context).length, 1);
});

for (const [what, p] of [
  ['el juego', proc(20, 'juego')], ['otro proceso del juego', proc(21, 'juego')], ['la ventana activa', proc(30, 'editor')],
  ['otro proceso de la ventana activa', proc(31, 'editor')], ['Impulso', proc(10, 'app')], ['otra sesión', proc(50, 'x', { session: 0 })],
  ['un programa diminuto', proc(51, 'x', { memoryMb: 5 })], ['el núcleo', proc(4, 'x')],
]) {
  test(`no se toca ${what}`, () => {
    const list = [proc(20, 'juego'), proc(30, 'editor'), proc(10, 'app'), p];
    assert.ok(!pickBackground(list, context).some((x) => x.pid === p.pid));
  });
}

for (const [cpus, expected] of [[1, null], [2, null], [4, 0b1100n], [6, 0b110000n], [8, 0b11000000n], [12, 0xF00n], [16, 0xF800n], [32, 0xFFC00000n], [64, ((1n << 21n) - 1n) << 43n]]) {
  test(`carril con ${cpus} núcleos lógicos`, () => assert.strictEqual(laneMask(cpus), expected));
}

function fakePc() {
  const state = new Map([[99, { priority: 0x20, affinity: '4095', memory: 5 }], [98, { priority: 0x40, affinity: '4095', memory: 1 }]]);
  let saved = {};
  const win32 = {
    read: (pid) => (state.has(pid) ? { ...state.get(pid) } : null),
    lowerPriority: (pid) => { state.get(pid).priority = 0x4000; },
    setPriority: (pid, v) => { state.get(pid).priority = v; },
    setAffinity: (pid, v) => { state.get(pid).affinity = String(v); },
    setMemoryPriority: (pid, v) => { state.get(pid).memory = v; },
    setEco: () => true,
  };
  const store = { load: () => structuredClone(saved), save: (d) => { saved = structuredClone(d); } };
  return { state, focus: createFocus({ win32, store, cpus: 12 }) };
}
const list = [proc(99, 'spotify'), proc(98, 'indexador'), proc(97, 'protegido-por-windows')];

for (const mode of ['priority', 'lane']) {
  test(`concentración ${mode}: aplica y deshace dejando todo igual`, async () => {
    const pc = fakePc();
    const before = structuredClone([...pc.state]);
    const started = await pc.focus.start(list, context, mode);
    assert.strictEqual(started.changed, 2);
    assert.strictEqual(pc.state.get(99).memory, 2);
    assert.strictEqual(pc.state.get(98).memory, 1, 'no sube una prioridad que ya era menor');
    assert.strictEqual(pc.state.get(98).priority, 0x40, 'no sube una prioridad que ya era menor');
    assert.deepStrictEqual(await pc.focus.stop(list), { restored: 2 });
    assert.deepStrictEqual([...pc.state], before);
    assert.strictEqual(pc.focus.status().count, 0);
  });
}

test('activar dos veces no pierde el estado original', async () => {
  const pc = fakePc();
  await pc.focus.start(list, context, 'priority');
  await pc.focus.start(list, context, 'lane');
  await pc.focus.stop(list);
  assert.strictEqual(pc.state.get(99).priority, 0x20);
  assert.strictEqual(pc.state.get(99).affinity, '4095');
});

test('si el número de proceso pasa a otro programa, no se toca', async () => {
  const pc = fakePc();
  await pc.focus.start(list, context, 'priority');
  const result = await pc.focus.stop([proc(99, 'otro'), proc(98, 'indexador')]);
  assert.strictEqual(result.restored, 1);
  assert.strictEqual(pc.state.get(99).priority, 0x4000);
});

test('modo desconocido', async () => {
  await assert.rejects(fakePc().focus.start(list, context, 'magia'), /desconocido/);
});

// Detector de fugas con distintas formas de consumo.
const series = (shape, n = 12) => Array.from({ length: n }, (_, i) => ({ t: i * 5, processes: [proc(1, 'app', { memoryMb: shape(i) })] }));
for (const [name, shape, leaks] of [
  ['crecimiento constante', (i) => 200 + i * 10, true],
  ['crecimiento lento pero claro', (i) => 500 + i * 6, true],
  ['crecimiento con ruido', (i) => 300 + i * 12 + (i % 2 ? 4 : -4), true],
  ['crecimiento acelerado', (i) => 200 + i * i, true],
  ['memoria estable', () => 400, false],
  ['ruido sin tendencia', (i) => 400 + (i % 2 ? 60 : -60), false],
  ['libera memoria', (i) => 900 - i * 30, false],
  ['un solo salto', (i) => (i < 11 ? 200 : 500), false],
  ['crece muy poco', (i) => 200 + i * 2, false],
  ['sube y baja', (i) => 200 + (i < 6 ? i : 11 - i) * 40, false],
]) {
  test(`fugas: ${name}`, () => assert.strictEqual(findGrowers(series(shape)).length, leaks ? 1 : 0));
}
test('fugas: pocas muestras no bastan', () => assert.deepStrictEqual(findGrowers(series((i) => i * 100, 3)), []));
test('fugas: megas por minuto', () => assert.strictEqual(findGrowers(series((i) => 100 + i * 10))[0].perMinute, 120));
test('ajuste de una recta perfecta', () => assert.deepStrictEqual(fit([[0, 0], [1, 2], [2, 4]]), { slope: 2, r2: 1 }));

const sweep = [{ cap: 2100, fps: 60, temp: 70 }, { cap: 1950, fps: 59, temp: 66 }, { cap: 1800, fps: 58, temp: 62 }, { cap: 1650, fps: 52, temp: 58 }];
test('punto dulce: el tope más bajo que casi no pierde', () => {
  const s = sweetSpot(sweep);
  assert.strictEqual(s.cap, 1800);
  assert.strictEqual(s.cooler, 8);
});
for (const [loss, cap] of [[0, 2100], [0.02, 1950], [0.05, 1800], [0.2, 1650]]) {
  test(`punto dulce aceptando perder ${loss * 100} %`, () => assert.strictEqual(sweetSpot(sweep, loss).cap, cap));
}
test('punto dulce sin datos suficientes', () => assert.throws(() => sweetSpot([{ cap: 2000, fps: 50, temp: 60 }]), /medidas/));

test('termostato: baja al pasarse, espera cerca y sube si sobra', () => {
  const base = { cap: 1800, target: 70, min: 1200, max: 2100 };
  assert.ok(thermostat({ ...base, temp: 75 }) < 1800);
  assert.strictEqual(thermostat({ ...base, temp: 68 }), 1800);
  assert.strictEqual(thermostat({ ...base, temp: 60 }), 1815);
});

// Simulación térmica: distintas habitaciones y objetivos.
for (const ambient of [18, 24, 30, 36]) {
  for (const target of [60, 65, 70, 75]) {
    test(`termostato simulado: ambiente ${ambient} °C, objetivo ${target} °C`, () => {
      let cap = 2100;
      let temp = ambient + 10;
      const tail = [];
      for (let i = 0; i < 600; i++) {
        temp += (ambient + cap * 0.022 - temp) * 0.08; // calor proporcional a la frecuencia, con inercia
        cap = thermostat({ cap, temp, target, min: 1200, max: 2100 });
        assert.ok(cap >= 1200 && cap <= 2100);
        if (i >= 500) tail.push(temp);
      }
      const reachable = Math.max(target, ambient + 1200 * 0.022);
      assert.ok(Math.max(...tail) <= reachable + 2.5, `se quedó en ${Math.max(...tail).toFixed(1)}`);
      // Si sobra margen, no debe dejar rendimiento sin usar.
      if (ambient + 2100 * 0.022 < target - 3) assert.strictEqual(cap, 2100);
    });
  }
}

// Casos descubiertos al medir en la gráfica real (RTX 3050).
const real = [[2130, 56.9], [1980, 52.7], [1830, 48.5], [1680, 44.8], [1530, 41.8]].map(([cap, fps]) => ({ cap, fps, temp: 55 }));
test('punto dulce: si todo tope cuesta FPS, avisa de que no lo hay', () => assert.strictEqual(sweetSpot(real).none, true));
test('punto dulce: cuando existe, no dice que no lo hay', () => assert.strictEqual(sweetSpot(sweep).none, false));
test('punto dulce: junta las dos pasadas de cada tope', () => {
  const merged = mergePasses([{ cap: 2000, fps: 60, temp: 60 }, { cap: 1800, fps: 59, temp: 55 },
    { cap: 1800, fps: 59.4, temp: 57 }, { cap: 2000, fps: 61, temp: 62 }]);
  assert.deepStrictEqual(merged.points, [{ cap: 2000, fps: 60.5, temp: 61 }, { cap: 1800, fps: 59.2, temp: 56 }]);
  assert.strictEqual(merged.noisy, false);
});
test('punto dulce: marca las medidas que bailan demasiado', () => {
  assert.strictEqual(mergePasses([{ cap: 2000, fps: 68, temp: 58 }, { cap: 2000, fps: 57, temp: 58 }]).noisy, true);
});
