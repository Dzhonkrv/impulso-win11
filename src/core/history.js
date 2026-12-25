'use strict';
// Registro de cambios hechos con Impulso y cómo deshacer cada uno.
const MAX = 100;

function createHistory({ store, undoers, now = Date.now, bootTime }) {
  // Los ajustes de gráfica se pierden al reiniciar: deshacerlos después reaplicaría valores viejos.
  const stateOf = (e) => {
    if (e.undone) return 'undone';
    if (!e.undo) return 'final';
    if (e.undo.type === 'gpu' && e.date < bootTime()) return 'expired';
    return 'ready';
  };
  const markDone = (id) => store.save(store.load().map((e) => (e.id === id ? { ...e, undone: true } : e)));

  async function undo(id) {
    const entry = store.load().find((e) => e.id === id);
    if (!entry || stateOf(entry) !== 'ready') throw new Error('Ese cambio ya no se puede deshacer');
    await undoers[entry.undo.type](entry.undo);
    markDone(id);
  }

  return {
    add(title, undoData) {
      const all = store.load();
      const id = (all[0]?.id || 0) + 1;
      store.save([{ id, date: now(), title, undo: undoData, undone: false }, ...all].slice(0, MAX));
    },
    list: () => store.load().map((e) => ({ id: e.id, date: e.date, title: e.title, state: stateOf(e) })),
    undo,
    async undoAll() {
      let done = 0;
      const failed = [];
      for (const entry of store.load()) {
        if (stateOf(entry) !== 'ready') continue;
        try { await undo(entry.id); done += 1; } catch (e) { failed.push({ title: entry.title, message: e.message }); }
      }
      return { done, failed };
    },
  };
}

module.exports = { createHistory };
