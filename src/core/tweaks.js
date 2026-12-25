'use strict';

const { getFlag, setFlag } = require('./flags');
const { GAMES_KEY } = require('./games');

const HIGH = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const BALANCED = '381b4222-f694-41f0-9685-ff5bb260df2e';

const CDM = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager';
const dword = (path, name, on, off) => ({ path, name, type: 'REG_DWORD', on, off });
const text = (path, name, on, off) => ({ path, name, type: 'REG_SZ', on, off });

const EXPLORER = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer';
const EDGE = 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge';
// Ajustes del plan de energía activo (GUID de subgrupo y de opción).
const power = (sub, setting, on) => ({ power: true, sub, setting, on });
const CPU = '54533251-82be-4824-96c1-47b60b740d00';

const ADVANCED = [
  { id: 'startup-delay', category: 'Avanzado · Arranque', title: 'Sin retraso en las apps de inicio',
    desc: 'Se nota en el próximo arranque.',
    ops: [dword(`${EXPLORER}\\Serialize`, 'StartupDelayInMSec', 0, null)] },
  { id: 'menu-delay', category: 'Avanzado · Interfaz', title: 'Menús sin espera',
    desc: 'Se nota al volver a iniciar sesión.',
    ops: [text('HKCU\\Control Panel\\Desktop', 'MenuShowDelay', '0', '400')] },
  { id: 'sticky-keys', category: 'Avanzado · Interfaz', title: 'Desactivar el atajo de teclas especiales',
    desc: 'Mayús 5 veces.',
    ops: [text('HKCU\\Control Panel\\Accessibility\\StickyKeys', 'Flags', '506', '510')] },
  { id: 'edge-background', category: 'Avanzado · Memoria', title: 'Edge sin segundo plano', desc: 'Política oficial de Edge.', admin: true,
    ops: [dword(EDGE, 'StartupBoostEnabled', 0, null), dword(EDGE, 'BackgroundModeEnabled', 0, null)] },
  { id: 'widgets', category: 'Avanzado · Memoria', title: 'Quitar widgets y noticias', desc: 'Requiere reiniciar.', admin: true,
    ops: [dword('HKLM\\SOFTWARE\\Policies\\Microsoft\\Dsh', 'AllowNewsAndInterests', 0, null)] },
  { id: 'telemetry', category: 'Avanzado · Privacidad', title: 'Solo datos de diagnóstico obligatorios', desc: 'Nivel mínimo en ediciones Pro.', admin: true,
    ops: [dword('HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection', 'AllowTelemetry', 1, null)] },
  { id: 'power-throttling', category: 'Avanzado · Energía', title: 'Sin limitación de energía en segundo plano', desc: 'Requiere reiniciar.', admin: true,
    ops: [dword('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling', 'PowerThrottlingOff', 1, null)] },
  { id: 'usb-power', category: 'Avanzado · Energía', title: 'USB siempre activo', desc: 'Afecta al plan de energía actual.',
    ops: [power('2a737441-1930-4402-8d77-b2bebba308a3', '48e6b7a6-50f5-4782-a5d4-53bb8f07e226', 0)] },
  { id: 'pcie-power', category: 'Avanzado · Energía', title: 'PCI Express sin reposo', desc: 'Afecta al plan de energía actual.',
    ops: [power('501a4d13-42af-4429-9fd1-a8218c268e20', 'ee12f906-d277-404b-b6da-e5fa1a576df5', 0)] },
  { id: 'core-parking', category: 'Avanzado · Procesador', title: 'Todos los núcleos despiertos', desc: 'Afecta al plan de energía actual.',
    ops: [power(CPU, '0cc5b647-c1df-4637-891a-dec35c318583', 100)] },
  { id: 'cpu-min', category: 'Avanzado · Procesador', title: 'Procesador siempre al 100 %', desc: 'Solo para sesiones exigentes.',
    ops: [power(CPU, '893dee8e-2bef-41e0-89c6-b55d0929964c', 100)] },
];

// off = valor por defecto de Windows (null = el valor no existe), usado si el ajuste
// ya estaba activo antes de abrir Impulso.
const TWEAKS = [
  { id: 'game-mode', category: 'Juegos', title: 'Modo de juego',
    desc: 'Windows prioriza el juego frente a tareas en segundo plano.',
    // Windows lo trae activado aunque el valor no exista.
    ops: [{ ...dword('HKCU\\Software\\Microsoft\\GameBar', 'AutoGameModeEnabled', 1, 0), def: 1 }] },
  { id: 'game-dvr', category: 'Juegos', title: 'Desactivar grabación en segundo plano',
    desc: 'Evita que la Barra de juegos grabe mientras juegas.',
    ops: [
      dword('HKCU\\System\\GameConfigStore', 'GameDVR_Enabled', 0, 1),
      dword('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR', 'AppCaptureEnabled', 0, 1),
    ] },
  { id: 'hags', category: 'Juegos', title: 'Programación de GPU por hardware',
    desc: 'Puede reducir latencia y es necesaria para Frame Generation. Requiere reiniciar.',
    admin: true,
    ops: [dword('HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers', 'HwSchMode', 2, 1)] },
  { id: 'power-high', category: 'Energía', title: 'Plan de alto rendimiento',
    desc: 'El procesador baja menos de frecuencia. Consume y calienta más.',
    scheme: HIGH },
  { id: 'power-balanced', category: 'Energía', title: 'Plan equilibrado',
    desc: 'El plan recomendado por Windows para el uso diario.',
    scheme: BALANCED },
  { id: 'windowed-games', category: 'Juegos', title: 'Optimizaciones para juegos en ventana',
    desc: 'Menos latencia en juegos DirectX 10 y 11 en ventana o sin bordes. Reinicia el juego.',
    ops: [{ path: GAMES_KEY, name: 'DirectXUserGlobalSettings', type: 'REG_SZ', flag: 'SwapEffectUpgradeEnable', on: '1', off: null }] },
  { id: 'web-search', category: 'Segundo plano', title: 'Quitar resultados web del menú Inicio',
    desc: 'La búsqueda muestra solo lo que hay en tu PC. Se nota al volver a iniciar sesión.', admin: true,
    ops: [dword('HKCU\\Software\\Policies\\Microsoft\\Windows\\Explorer', 'DisableSearchBoxSuggestions', 1, null)] },
  { id: 'background-apps', category: 'Segundo plano', title: 'Bloquear apps de la Store en segundo plano',
    desc: 'Ahorra memoria. Las apps cerradas dejan de mandar notificaciones.', admin: true,
    ops: [dword('HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy', 'LetAppsRunInBackground', 2, null)] },
  { id: 'p2p-updates', category: 'Segundo plano', title: 'No compartir actualizaciones',
    desc: 'Windows deja de enviar actualizaciones a otros PCs por tu conexión.', admin: true,
    ops: [dword('HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization', 'DODownloadMode', 0, null)] },
  { id: 'mouse-accel', category: 'Juegos', title: 'Quitar aceleración del ratón',
    desc: 'El cursor se mueve igual sin importar la velocidad. Se nota al volver a iniciar sesión.',
    ops: [
      text('HKCU\\Control Panel\\Mouse', 'MouseSpeed', '0', '1'),
      text('HKCU\\Control Panel\\Mouse', 'MouseThreshold1', '0', '6'),
      text('HKCU\\Control Panel\\Mouse', 'MouseThreshold2', '0', '10'),
    ] },
  { id: 'transparency', category: 'Visual', title: 'Quitar transparencias',
    desc: 'Menos trabajo gráfico en menús y barra de tareas.',
    ops: [dword('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'EnableTransparency', 0, 1)] },
  { id: 'animations', category: 'Visual', title: 'Quitar animación al minimizar',
    desc: 'Las ventanas responden al instante. Se nota al volver a iniciar sesión.',
    ops: [text('HKCU\\Control Panel\\Desktop\\WindowMetrics', 'MinAnimate', '0', '1')] },
  { id: 'ads-id', category: 'Privacidad', title: 'Desactivar ID de publicidad',
    desc: 'Las apps dejan de usar un identificador para anuncios personalizados.',
    ops: [dword('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo', 'Enabled', 0, 1)] },
  { id: 'suggestions', category: 'Privacidad', title: 'Quitar sugerencias y anuncios',
    desc: 'Oculta recomendaciones en Inicio y Configuración.',
    ops: [
      dword(CDM, 'SystemPaneSuggestionsEnabled', 0, 1),
      dword(CDM, 'SubscribedContent-338389Enabled', 0, 1),
    ] },
  { id: 'tailored', category: 'Privacidad', title: 'Desactivar experiencias personalizadas',
    desc: 'Microsoft no usa tus datos de diagnóstico para sugerencias.',
    ops: [dword('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy', 'TailoredExperiencesWithDiagnosticDataEnabled', 0, 1)] },
];

TWEAKS.push(...ADVANCED);

function createTweakEngine({ system, store, isAdmin = true }) {
  const find = (id) => {
    const tweak = TWEAKS.find((t) => t.id === id);
    if (!tweak) throw new Error('Ajuste desconocido');
    return tweak;
  };
  const assertAllowed = (tweak) => {
    if (tweak.admin && !isAdmin) throw new Error('Abre Impulso como administrador para cambiar este ajuste');
  };

  const read = (current, op) => (op.flag ? getFlag(current?.value, op.flag) : current?.value);

  // Escribe un valor (null = quitarlo) sin tocar otras opciones de la misma cadena.
  async function write(op, value) {
    let next = value;
    if (op.flag) {
      const current = await system.get(op.path, op.name);
      next = setFlag(current?.value, op.flag, value) || null;
    }
    if (next === null) await system.remove(op.path, op.name);
    else await system.set(op.path, op.name, op.type, next);
  }

  const readOp = async (op, scheme) => (op.power
    ? { scheme, value: await system.getPower(scheme, op.sub, op.setting) }
    : system.get(op.path, op.name));
  const readAll = async (t) => {
    const scheme = t.ops.some((op) => op.power) ? await system.getScheme() : null;
    return Promise.all(t.ops.map((op) => readOp(op, scheme)));
  };

  async function isActive(t) {
    if (t.scheme) return (await system.getScheme()) === t.scheme;
    const values = await readAll(t);
    for (const [i, op] of t.ops.entries()) {
      const value = (op.power ? values[i].value : read(values[i], op)) ?? op.def;
      if (String(value) !== String(op.on)) return false;
    }
    return true;
  }

  async function restore(t, previous) {
    if (t.scheme) return system.setScheme(previous);
    for (let i = 0; i < previous.length; i++) {
      const op = t.ops[i];
      const value = previous[i];
      if (op.power) {
        if (value.value !== null) await system.setPower(value.scheme, op.sub, op.setting, value.value);
      } else if (op.flag) await write(op, read(value, op));
      else if (value) await system.set(op.path, op.name, value.type, value.value);
      else await system.remove(op.path, op.name);
    }
  }

  return {
    async list() {
      return Promise.all(TWEAKS.map(async (t) => ({
        id: t.id, category: t.category, title: t.title, desc: t.desc,
        admin: !!t.admin, active: await isActive(t),
      })));
    },

    // Estado exacto de unos ajustes (y de la copia para deshacer) para dejarlo todo igual tras medir.
    async snapshot(ids) {
      const items = [];
      for (const id of ids) {
        const t = find(id);
        items.push({ id, previous: t.scheme ? await system.getScheme() : await readAll(t) });
      }
      return { items, saved: store.load() };
    },

    async restoreSnapshot({ items, saved }) {
      // El plan de energía se lee una vez: todas las entradas guardan el mismo.
      for (const { id, previous } of items) {
        const t = find(id);
        if (t.admin && !isAdmin) continue;
        await restore(t, previous);
      }
      store.save(saved);
    },

    async apply(id) {
      const t = find(id);
      assertAllowed(t);
      if (await isActive(t)) return;
      // La copia se guarda antes de tocar nada; si ya había una, es la original.
      const saved = store.load();
      const previous = t.scheme ? await system.getScheme() : await readAll(t);
      if (t.ops?.some((op, i) => op.power && previous[i].value === null)) throw new Error('No disponible en este PC');
      const isNew = !(id in saved);
      if (isNew) store.save({ ...saved, [id]: previous });

      let done = 0;
      try {
        if (t.scheme) await system.setScheme(t.scheme);
        else {
          for (const [i, op] of t.ops.entries()) {
            if (op.power) await system.setPower(previous[i].scheme, op.sub, op.setting, op.on);
            else await write(op, op.on);
            done += 1;
          }
        }
      } catch (error) {
        if (!t.scheme) await restore(t, previous.slice(0, done));
        if (isNew) store.save(saved);
        throw error;
      }
    },

    // Deshace solo lo que aplicó la app.
    async revertApplied(ids) {
      const done = [];
      const failed = [];
      for (const id of [...ids].reverse()) {
        if (!(id in store.load())) continue;
        try { await this.revert(id); done.push(id); } catch (e) { failed.push({ id, message: e.message }); }
      }
      return { done, failed };
    },

    async revert(id) {
      const t = find(id);
      assertAllowed(t);
      const saved = store.load();
      if (id in saved) {
        await restore(t, saved[id]);
        delete saved[id];
        store.save(saved);
      } else if (t.scheme) {
        if (t.scheme !== BALANCED) await system.setScheme(BALANCED);
      } else {
        const scheme = t.ops.some((op) => op.power) ? await system.getScheme() : null;
        for (const op of t.ops) {
          // Sin copia, en energía se vuelve a un valor habitual de Windows.
          if (op.power) await system.setPower(scheme, op.sub, op.setting, op.on === 0 ? 1 : 5);
          else await write(op, op.off);
        }
      }
    },
  };
}

module.exports = { createTweakEngine, TWEAKS };
