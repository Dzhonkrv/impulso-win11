'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { checkup, ratedFromPart } = require('../src/core/checkup');
const { createHistory } = require('../src/core/history');
const { createAutoProfile } = require('../src/core/autoprofile');
const { duelOrder, duelVerdict } = require('../src/core/duel');
const { analyze } = require('../src/core/diary');
const { taskArgs, shouldReapply } = require('../src/core/boot');

const memory = (initial) => { let data = initial; return { load: () => structuredClone(data), save: (d) => { data = structuredClone(d); } }; };

test('velocidad del módulo según su referencia', () => {
  assert.equal(ratedFromPart('CMK32GX4M2E3200C16'), 3200);
  assert.equal(ratedFromPart('F4-3600C18-8GVK'), 3600);
  assert.equal(ratedFromPart('M378A1K43CB2-CRC'), null);
  assert.equal(ratedFromPart(undefined), null);
});

test('revisión: detecta memoria lenta, pantalla, potencia, BAR y disco', () => {
  const items = checkup({
    ram: [{ part: 'CMK32GX4M2E3200C16', running: 2133 }],
    displays: [{ name: 'Monitor', current: 60, max: 144 }],
    gpu: { power: { value: 103, def: 115 } },
    card: { bar1Mb: 256, vramMb: 8192 },
    disk: { free: 5e9, total: 500e9 },
  });
  assert.deepEqual(items.map((i) => [i.id, i.ok]), [['ram', false], ['display', false], ['power', false], ['rebar', false], ['disk', false]]);
  assert.equal(items[1].level, 'mal');
});

test('revisión: todo bien, y no avisa de lo que no puede saber', () => {
  const items = checkup({ ram: [{ part: 'desconocido', running: 3200 }], displays: [{ name: 'M', current: 143, max: 144 }],
    gpu: { power: null }, card: null, disk: null });
  assert.deepEqual(items.map((i) => [i.id, i.ok]), [['display', true]]);
});

test('historial: deshace del más nuevo al más antiguo y conserva lo que falla', async () => {
  const done = [];
  const history = createHistory({ store: memory([]), now: () => 1000, bootTime: () => 0,
    undoers: { tweak: async (d) => { if (d.id === 'b') throw new Error('sin permiso'); done.push(d.id); } } });
  history.add('A', { type: 'tweak', id: 'a' });
  history.add('B', { type: 'tweak', id: 'b' });
  history.add('Limpieza', null);
  history.add('C', { type: 'tweak', id: 'c' });
  const result = await history.undoAll();
  assert.deepEqual(done, ['c', 'a']);
  assert.equal(result.failed.length, 1);
  assert.deepEqual(history.list().map((e) => e.state), ['undone', 'final', 'ready', 'undone']);
});

test('historial: un reinicio ya deshizo la gráfica', async () => {
  let restored = 0;
  const history = createHistory({ store: memory([]), now: () => 1000, bootTime: () => 2000,
    undoers: { gpu: async () => { restored += 1; } } });
  history.add('Núcleo +100', { type: 'gpu', before: {} });
  assert.equal(history.list()[0].state, 'expired');
  await history.undoAll();
  assert.equal(restored, 0);
});

test('perfil automático: aplica al abrir y restaura al cerrar', async () => {
  const log = [];
  const auto = createAutoProfile({ store: memory([]), apply: async (r) => { log.push(`on ${r.gpu}`); return 'antes'; },
    restore: async (b) => log.push(`off ${b}`) });
  auto.save({ exe: 'Juego.exe', gpu: 'gaming', curve: 'off' });
  await auto.tick(['explorer.exe']);
  await auto.tick(['juego.exe']);
  await auto.tick(['juego.exe']);
  await auto.tick([]);
  assert.deepEqual(log, ['on gaming', 'off antes']);
});

test('perfil automático: apagado, olvidado o con Ultra', async () => {
  let applied = 0;
  let restored = 0;
  const auto = createAutoProfile({ store: memory([]), apply: async () => { applied += 1; }, restore: async () => { restored += 1; } });
  assert.throws(() => auto.save({ exe: 'a.exe', gpu: 'ultra', curve: 'off' }), /Perfil/);
  auto.save({ exe: 'a.exe', gpu: 'quiet', curve: 'off' });
  auto.toggle('a.exe', false);
  await auto.tick(['a.exe']);
  auto.toggle('a.exe', true);
  await auto.tick(['a.exe']);
  auto.forget();
  await auto.tick([]);
  assert.equal(applied, 1);
  assert.equal(restored, 0);
});

test('duelo: orden alterno y ganador solo con diferencia real', () => {
  assert.equal(duelOrder().join(''), 'ABBAAB');
  const shot = (fps, low1) => ({ fps, low1 });
  const clear = duelVerdict([shot(90, 60), shot(91, 61), shot(92, 62)], [shot(100, 70), shot(101, 71), shot(99, 69)]);
  assert.equal(clear.winner, 'B');
  const noisy = duelVerdict([shot(80, 50), shot(100, 70), shot(90, 60)], [shot(92, 61), shot(85, 55), shot(99, 68)]);
  assert.equal(noisy.winner, null);
});

test('diario: avisa de una caída y la relaciona con el driver', () => {
  const entry = (fps, driver, key = 'x') => ({ date: '2026-12-01', fps, driver, key });
  assert.equal(analyze([entry(100, '1'), entry(90, '2')]).status, 'poco');
  const worse = analyze([entry(100, '1'), entry(101, '1'), entry(99, '1'), entry(90, '2')]);
  assert.equal(worse.status, 'peor');
  assert.equal(worse.driverChanged, true);
  assert.equal(worse.change, -10);
  assert.equal(analyze([entry(100, '1'), entry(101, '1'), entry(99, '1'), entry(99, '1')]).status, 'bien');
  // Con otros ajustes de gráfica no se compara.
  assert.equal(analyze([entry(100, '1'), entry(101, '1'), entry(99, '1'), entry(80, '1', 'otro')]).status, 'poco');
});

test('arranque: tarea elevada y freno tras un cuelgue', () => {
  const args = taskArgs('C:\\Program Files\\Impulso\\Impulso.exe');
  assert.ok(args.includes('highest'));
  assert.ok(args.includes('"C:\\Program Files\\Impulso\\Impulso.exe" --tray'));
  assert.equal(shouldReapply({ reapply: true, gpu: 'gaming' }, 0).apply, true);
  assert.equal(shouldReapply({ reapply: true, gpu: 'gaming' }, 2).apply, false);
  assert.equal(shouldReapply({ reapply: false, gpu: 'gaming' }, 0).apply, false);
  assert.equal(shouldReapply({ reapply: true, gpu: 'ultra' }, 0).apply, false);
});
