'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { getFlag, setFlag } = require('../src/core/flags');
const { createTweakEngine } = require('../src/core/tweaks');
const { createGames, GAMES_KEY } = require('../src/core/games');
const { createStartup } = require('../src/core/startup');
const { curveSpeed } = require('../src/core/fan-curve');
const { createMyProfiles } = require('../src/core/my-profiles');
const { createGpu } = require('../src/core/gpu');
const { cleanTemp } = require('../src/core/temp');

function fakeSystem(initial = {}) {
  const keys = new Map(Object.entries(initial).map(([k, v]) => [k, new Map(Object.entries(v))]));
  const of = (k) => keys.get(k) || keys.set(k, new Map()).get(k);
  return {
    keys,
    get: async (k, n) => of(k).get(n) ?? null,
    set: async (k, n, type, value) => { of(k).set(n, { type, value }); },
    remove: async (k, n) => { of(k).delete(n); },
    list: async (k) => [...of(k)].map(([name, v]) => ({ name, ...v })),
    getPower: async () => null,
    getScheme: async () => 'x',
    setScheme: async () => {},
  };
}
const memory = (start) => { let d = start; return { load: () => structuredClone(d), save: (v) => { d = structuredClone(v); } }; };
const sz = (value) => ({ type: 'REG_SZ', value });

test('los indicadores de gráficos se leen y cambian sin perder los demás', () => {
  assert.strictEqual(getFlag('A=1;B=0;', 'B'), '0');
  assert.strictEqual(getFlag(undefined, 'B'), null);
  assert.strictEqual(setFlag('A=1;B=0;', 'B', '1'), 'A=1;B=1;');
  assert.strictEqual(setFlag('A=1;B=1;', 'B', null), 'A=1;');
  assert.strictEqual(setFlag('', 'B', '1'), 'B=1;');
});

test('juegos en ventana: activar y deshacer conserva otras opciones', async () => {
  const system = fakeSystem({ [GAMES_KEY]: { DirectXUserGlobalSettings: sz('VRROptimizeEnable=0;') } });
  const engine = createTweakEngine({ system, store: memory({}) });
  await engine.apply('windowed-games');
  assert.strictEqual((await system.get(GAMES_KEY, 'DirectXUserGlobalSettings')).value, 'VRROptimizeEnable=0;SwapEffectUpgradeEnable=1;');
  // El usuario cambia otra opción en Windows antes de deshacer.
  await system.set(GAMES_KEY, 'DirectXUserGlobalSettings', 'REG_SZ', 'VRROptimizeEnable=1;SwapEffectUpgradeEnable=1;');
  await engine.revert('windowed-games');
  assert.strictEqual((await system.get(GAMES_KEY, 'DirectXUserGlobalSettings')).value, 'VRROptimizeEnable=1;');
});

test('GPU por juego: añadir, listar y quitar', async () => {
  const system = fakeSystem({ [GAMES_KEY]: { DirectXUserGlobalSettings: sz('A=1;'), 'C:\\j\\a.exe': sz('AutoHDREnable=1;GpuPreference=1;') } });
  const games = createGames(system);
  await games.add('C:\\j\\a.exe');
  assert.deepStrictEqual(await games.list(), [{ path: 'C:\\j\\a.exe', name: 'a.exe', dedicated: true }]);
  assert.strictEqual((await system.get(GAMES_KEY, 'C:\\j\\a.exe')).value, 'AutoHDREnable=1;GpuPreference=2;');
  await games.remove('C:\\j\\a.exe');
  assert.strictEqual((await system.get(GAMES_KEY, 'C:\\j\\a.exe')).value, 'AutoHDREnable=1;');
  await assert.rejects(games.remove('DirectXUserGlobalSettings'), /desconocido/);
  await assert.rejects(games.add('C:\\j\\a.txt'), /\.exe/);
});

test('apps de inicio: se desactivan como en el Administrador de tareas', async () => {
  const run = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  const approved = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';
  const system = fakeSystem({ [run]: { Chat: sz('chat.exe') } });
  const startup = createStartup({ system, isAdmin: false, folders: [] });
  let [item] = await startup.list();
  assert.deepStrictEqual([item.name, item.enabled, item.admin], ['Chat', true, false]);
  await startup.set(item.id, false);
  assert.match((await system.get(approved, 'Chat')).value, /^03/);
  [item] = await startup.list();
  assert.strictEqual(item.enabled, false);
  await startup.set(item.id, true);
  assert.match((await system.get(approved, 'Chat')).value, /^02/);
  await assert.rejects(startup.set('nada', false), /desconocida/);
});

test('la curva del ventilador interpola y llega al 100 % a 80 °C', () => {
  assert.strictEqual(curveSpeed('normal', 20), 30);
  assert.strictEqual(curveSpeed('normal', 80), 100);
  assert.strictEqual(curveSpeed('normal', 95), 100);
  const mid = curveSpeed('normal', 65);
  assert.ok(mid > curveSpeed('normal', 60) && mid < curveSpeed('normal', 70));
  assert.throws(() => curveSpeed('otra', 50), /Curva/);
});

test('el tope de frecuencia se recorta, se quita y se restaura', () => {
  const calls = [];
  const gpu = createGpu({
    read: () => ({ fans: 0, maxCoreClock: 2130 }),
    setClockCap: (v) => calls.push(v), resetClockCap: () => calls.push('libre'),
  });
  gpu.apply({ clockCap: 9999 });
  const snapshot = gpu.snapshot();
  gpu.apply({ clockCap: 'none' });
  gpu.restore(snapshot);
  assert.deepStrictEqual(calls, [2130, 'libre', 2130]);
});

test('perfiles propios: guardar, sustituir, borrar y validar', () => {
  const mine = createMyProfiles(memory([]));
  mine.save('  Noche ', { powerW: 90, coreOffset: 0, memOffset: 0, clockCap: 'none', fanPct: 'auto', extra: 'x' });
  mine.save('Noche', { powerW: 80 });
  assert.deepStrictEqual(mine.list(), [{ name: 'Noche', settings: { powerW: 80 } }]);
  assert.throws(() => mine.save('   ', {}), /nombre/);
  assert.throws(() => mine.save('a', { powerW: 'mucho' }), /no válido/);
  mine.remove('Noche');
  assert.deepStrictEqual(mine.list(), []);
});

test('la limpieza puede filtrar por nombre e incluir archivos recientes', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'impulso-c-'));
  fs.writeFileSync(path.join(root, 'thumbcache_32.db'), 'abc');
  fs.writeFileSync(path.join(root, 'otra.db'), 'abc');
  assert.deepStrictEqual(cleanTemp(root, { minAge: 0, match: /^thumbcache_.*\.db$/ }), { files: 1, bytes: 3 });
  assert.ok(fs.existsSync(path.join(root, 'otra.db')));
  fs.rmSync(root, { recursive: true, force: true });
});
