'use strict';
// Aplica un perfil de gráfica al abrir un juego y restaura al cerrarlo.
const ALLOWED = ['stock', 'quiet', 'efficient', 'gaming'];

function createAutoProfile({ store, apply, restore }) {
  let session = null; // { exe, before }
  let busy = false;
  const key = (exe) => String(exe).toLowerCase();
  const change = (exe, fn) => store.save(store.load().flatMap((r) => (key(r.exe) === key(exe) ? fn(r) : [r])));

  return {
    list: () => store.load(),
    save({ exe, gpu, curve }) {
      if (!/^[^\\/:*?"<>|]+\.exe$/i.test(exe)) throw new Error('Elige un archivo .exe');
      if (!ALLOWED.includes(gpu)) throw new Error('Perfil no permitido para aplicar solo');
      const rest = store.load().filter((r) => key(r.exe) !== key(exe));
      store.save([...rest, { exe, gpu, curve: curve || 'off', enabled: true }]);
    },
    toggle: (exe, enabled) => change(exe, (r) => [{ ...r, enabled: !!enabled }]),
    remove: (exe) => change(exe, () => []),
    active: () => session?.exe || null,
    // Un cambio manual manda: al cerrar el juego ya no se restaura nada.
    forget() { session = null; },
    async tick(running) {
      if (busy) return;
      busy = true;
      try {
        const names = new Set(running.map(key));
        if (session) {
          if (names.has(key(session.exe))) return;
          const { before } = session;
          session = null;
          await restore(before);
          return;
        }
        const rule = store.load().find((r) => r.enabled && names.has(key(r.exe)));
        if (rule) session = { exe: rule.exe, before: await apply(rule) };
      } finally { busy = false; }
    },
    async stop() {
      if (!session) return;
      const { before } = session;
      session = null;
      await restore(before);
    },
  };
}

module.exports = { createAutoProfile };
