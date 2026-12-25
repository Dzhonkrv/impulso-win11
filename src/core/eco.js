'use strict';
// Modo mínimo consumo: el PC sigue encendido gastando menos. Guarda cómo estaba todo.
const CPU = '54533251-82be-4824-96c1-47b60b740d00';
const VIDEO = '7516b95f-f776-4464-8c53-06167f40cc99';
const SLEEP = '238c9fa8-0aad-41ed-83f4-97be242c8f20';

const POWER = [
  { name: 'Procesador como máximo al 50 %', sub: CPU, setting: 'bc5038f7-23e0-4960-96da-33abaf5935ec', value: 50 },
  { name: 'Turbo del procesador apagado', sub: CPU, setting: 'be337238-0d82-4146-a960-4f3749d470c7', value: 0 },
  { name: 'Pantalla se apaga a los 2 minutos', sub: VIDEO, setting: '3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e', value: 120 },
  { name: 'El PC no se suspende', sub: SLEEP, setting: '29f6c1db-86da-48c5-9fdb-f2b67b1f44da', value: 0 },
];
// Solo servicios que se pueden parar un rato sin riesgo; vuelven al salir.
const SERVICES = [['WSearch', 'Búsqueda e indexado'], ['SysMain', 'Precarga de programas'], ['DiagTrack', 'Telemetría']];

function createEco({ system, gpu, focus, store, isAdmin }) {
  const saved = () => store.load();

  async function exit() {
    const state = saved();
    if (!state.active) return { restored: false, failed: [] };
    const failed = [];
    const attempt = async (label, action) => {
      try { await action(); } catch (e) { failed.push(`${label}: ${e.message}`); }
    };
    for (const p of state.power || []) {
      await attempt(p.name, () => system.setPower(state.scheme, p.sub, p.setting, p.previous));
    }
    if (state.gpu) await attempt('Gráfica', () => gpu.restore(state.gpu));
    for (const name of state.services || []) await attempt(name, () => system.startService(name));
    await attempt('Programas', () => focus.stop());
    // Si algo no volvió, se conserva la copia para reintentar.
    store.save(failed.length ? state : {});
    return { restored: !failed.length, failed };
  }

  return {
    async enter() {
      if (saved().active) throw new Error('El modo mínimo consumo ya está activo');
      const done = [];
      const skipped = [];
      const state = { active: true, scheme: await system.getScheme(), power: [], services: [], gpu: null };
      store.save(state);
      for (const p of POWER) {
        try {
          const previous = await system.getPower(state.scheme, p.sub, p.setting);
          if (previous === null) throw new Error('no disponible en este PC');
          state.power.push({ ...p, previous });
          store.save(state);
          await system.setPower(state.scheme, p.sub, p.setting, p.value);
          done.push(p.name);
        } catch (e) { skipped.push(`${p.name}: ${e.message}`); }
      }
      const info = gpu.info();
      if (isAdmin() && info.available) {
        try {
          state.gpu = gpu.snapshot();
          store.save(state);
          gpu.apply({ powerW: info.power?.min, coreOffset: 0, memOffset: 0,
            clockCap: info.maxCoreClock ? 1200 : undefined, fanPct: 'auto' });
          done.push('Gráfica al mínimo de potencia y frecuencia');
        } catch (e) { skipped.push(`Gráfica: ${e.message}`); }
      } else skipped.push('Gráfica: requiere administrador y una NVIDIA');
      if (isAdmin()) {
        for (const [name, label] of SERVICES) {
          try {
            if (!(await system.serviceRunning(name))) continue;
            state.services.push(name);
            store.save(state);
            await system.stopService(name);
            done.push(`Servicio en pausa: ${label}`);
          } catch (e) { skipped.push(`${label}: ${e.message}`); }
        }
      } else skipped.push('Servicios: requieren administrador');
      try {
        const { changed } = await focus.start();
        done.push(`${changed} procesos en modo de eficiencia`);
      } catch (e) { skipped.push(`Programas: ${e.message}`); }
      return { done, skipped };
    },
    exit,
    active: () => !!saved().active,
  };
}

module.exports = { createEco, POWER, SERVICES };
