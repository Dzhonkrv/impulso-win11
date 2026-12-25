'use strict';
// Modo Concentración: frena los programas de fondo y guarda cómo estaban para deshacerlo.
const { pickBackground, laneMask } = require('./focus-policy');

const LOW_MEMORY = 2;

function createFocus({ win32, store, cpus }) {
  const active = () => store.load().items || [];

  async function stop(processes) {
    const names = new Map(processes.map((p) => [p.pid, p.name]));
    let restored = 0;
    for (const item of active()) {
      // Si el número de proceso ahora es de otro programa, no se toca.
      if (names.get(item.pid) !== item.name) continue;
      win32.setPriority(item.pid, item.priority);
      win32.setAffinity(item.pid, item.affinity);
      win32.setMemoryPriority(item.pid, item.memory);
      win32.setEco(item.pid, false);
      restored++;
    }
    store.save({});
    return { restored };
  }

  return {
    async start(processes, context, mode) {
      if (!['priority', 'lane', 'eco'].includes(mode)) throw new Error('Modo desconocido');
      const mask = mode === 'lane' ? laneMask(cpus) : null;
      if (mode === 'lane' && mask === null) throw new Error('Tu procesador tiene muy pocos núcleos para reservar un carril');
      await stop(processes);
      const items = [];
      for (const p of pickBackground(processes, context)) {
        const before = win32.read(p.pid);
        if (!before) continue;
        items.push({ pid: p.pid, name: p.name, ...before });
        store.save({ items, mode }); // se guarda antes de cambiar nada
        if (mode === 'lane') win32.setAffinity(p.pid, mask);
        else if (before.priority === 0x20) win32.lowerPriority(p.pid);
        if (mode === 'eco') win32.setEco(p.pid, true);
        win32.setMemoryPriority(p.pid, Math.min(before.memory, LOW_MEMORY));
      }
      return { changed: items.length, names: [...new Set(items.map((i) => i.name))] };
    },
    stop,
    status: () => ({ count: active().length, mode: store.load().mode || null }),
  };
}

module.exports = { createFocus };
