'use strict';
// Perfiles de gráfica guardados por el usuario.
const KEYS = ['powerW', 'coreOffset', 'memOffset', 'clockCap', 'fanPct'];

function createMyProfiles(store) {
  const clean = (settings) => {
    const out = {};
    for (const key of KEYS) {
      const v = settings?.[key];
      if (v === undefined || v === null) continue;
      const word = (key === 'clockCap' && v === 'none') || (key === 'fanPct' && v === 'auto');
      if (!word && !Number.isFinite(v)) throw new Error('Valor no válido');
      out[key] = v;
    }
    return out;
  };
  return {
    list: () => store.load(),
    save(name, settings) {
      const label = String(name || '').trim().slice(0, 30);
      if (!label) throw new Error('Escribe un nombre para el perfil');
      const rest = store.load().filter((p) => p.name !== label);
      store.save([...rest, { name: label, settings: clean(settings) }].slice(-12));
    },
    get(name) {
      const found = store.load().find((p) => p.name === name);
      if (!found) throw new Error('Perfil desconocido');
      return clean(found.settings);
    },
    remove(name) { store.save(store.load().filter((p) => p.name !== name)); },
  };
}

module.exports = { createMyProfiles };
