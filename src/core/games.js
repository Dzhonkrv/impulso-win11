'use strict';
// GPU dedicada por juego (Configuración > Pantalla > Gráficos).
const path = require('node:path').win32;
const { getFlag, setFlag } = require('./flags');

const GAMES_KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';

function createGames(system) {
  const isExe = (name) => /^[a-z]:\\.+\.exe$/i.test(name);
  const current = async (exe) => (await system.get(GAMES_KEY, exe))?.value;
  return {
    async list() {
      const values = await system.list(GAMES_KEY);
      return values.filter((v) => isExe(v.name) && getFlag(v.value, 'GpuPreference') !== null)
        .map((v) => ({ path: v.name, name: path.basename(v.name), dedicated: getFlag(v.value, 'GpuPreference') === '2' }));
    },
    async add(exe) {
      if (!isExe(exe)) throw new Error('Elige un archivo .exe');
      await system.set(GAMES_KEY, exe, 'REG_SZ', setFlag(await current(exe), 'GpuPreference', '2'));
    },
    async remove(exe) {
      if (!isExe(exe) || !(await system.get(GAMES_KEY, exe))) throw new Error('Juego desconocido');
      const rest = setFlag(await current(exe), 'GpuPreference', null);
      if (rest) await system.set(GAMES_KEY, exe, 'REG_SZ', rest);
      else await system.remove(GAMES_KEY, exe);
    },
  };
}

module.exports = { createGames, GAMES_KEY };
