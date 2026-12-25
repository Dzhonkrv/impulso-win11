'use strict';
// Proceso principal de la 1.4: revisión, historial, perfil por juego, bandeja, duelo y diario.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { checkup } = require('./core/checkup');
const { createHistory } = require('./core/history');
const { createAutoProfile } = require('./core/autoprofile');
const { duelOrder, duelVerdict } = require('./core/duel');
const { analyze } = require('./core/diary');
const { TASK, taskArgs, shouldReapply } = require('./core/boot');
const { readDisplays } = require('./core/display');
const { powershell } = require('./core/health');
const { gpuSettings, GPU_PROFILES } = require('./core/profiles');

const system32 = (exe, args) => new Promise((resolve, reject) => {
  execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', exe), args, { windowsHide: true, timeout: 60000 },
    (error, stdout, stderr) => (error ? reject(new Error((stderr || stdout || error.message).trim())) : resolve(stdout)));
});

const processNames = async () => [...(await system32('tasklist.exe', ['/fo', 'csv', '/nh'])).matchAll(/^"([^"]+)"/gm)].map((m) => m[1]);

const PROFILE_NAMES = Object.fromEntries(GPU_PROFILES.map((p) => [p.id, p.name]));

function createFeatures({ app, dialog, window, makeStore, gpu, engine, tools, capture, measure, isAdmin, setGpu, setCurve, stopCurve, curveId, busy, notify }) {
  const gpuState = () => ({ ...gpu.snapshot(), curve: curveId() });
  const restoreGpu = ({ curve, ...snapshot }) => {
    stopCurve();
    gpu.restore(snapshot);
    if (curve) setCurve(curve);
  };

  const history = createHistory({
    store: makeStore('historial.json', []),
    bootTime: () => Date.now() - os.uptime() * 1000,
    undoers: {
      gpu: async (data) => { auto.forget(); restoreGpu(data.before); },
      tweak: async (data) => { for (const id of [...data.ids].reverse()) await (data.on ? engine.revert(id) : engine.apply(id)); },
    },
  });

  // Ejecuta un cambio de gráfica y lo anota solo si llegó a aplicarse.
  async function gpuChange(title, fn) {
    const before = gpu.info().available ? gpuState() : null;
    const result = await fn();
    auto.forget();
    if (before) history.add(title, { type: 'gpu', before });
    return result;
  }

  async function tweakChange(title, ids, on, fn) {
    const were = new Map((await engine.list()).map((t) => [t.id, t.active]));
    try { return await fn(); } finally {
      const now = new Map((await engine.list()).map((t) => [t.id, t.active]));
      const changed = ids.filter((id) => were.get(id) !== on && now.get(id) === on);
      if (changed.length) history.add(title, { type: 'tweak', ids: changed, on });
    }
  }

  const applyGpuProfile = (id, curve) => {
    setGpu(gpuSettings(id, gpu.info()));
    if (curve && curve !== 'off') setCurve(curve);
    else stopCurve();
  };

  // --- Perfil automático por juego ---
  const auto = createAutoProfile({
    store: makeStore('perfil-por-juego.json', []),
    apply: async (rule) => {
      const before = gpuState();
      applyGpuProfile(rule.gpu, rule.curve);
      notify(`${rule.exe}: perfil ${PROFILE_NAMES[rule.gpu]} aplicado.`);
      return before;
    },
    restore: async (before) => { restoreGpu(before); notify('Juego cerrado: gráfica como estaba.'); },
  });
  let autoError = null;
  async function autoTick() {
    if (!isAdmin() || busy() || duel.running) return;
    if (!auto.active() && !auto.list().some((r) => r.enabled)) return;
    try { await auto.tick(await processNames()); autoError = null; } catch (e) { autoError = e.message; }
  }

  // --- Revisión del PC ---
  async function review() {
    const ramJson = await powershell('ConvertTo-Json -Compress @(Get-CimInstance Win32_PhysicalMemory | Select-Object PartNumber, ConfiguredClockSpeed)');
    const ram = [].concat(JSON.parse(ramJson || '[]')).map((m) => ({ part: m.PartNumber, running: m.ConfiguredClockSpeed }));
    let disk = null;
    try {
      const s = fs.statfsSync(`${process.env.SystemDrive || 'C:'}\\`);
      disk = { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
    } catch { /* sin dato */ }
    const info = gpu.info();
    return checkup({
      ram, disk, displays: readDisplays(),
      gpu: info.available ? info : null,
      card: await tools.card().catch(() => null),
    });
  }

  // --- Duelo de perfiles ---
  const duel = { running: false, step: 0, cancelled: false, last: null, error: null };
  async function runDuel(pid, a, b) {
    if (duel.running || busy()) throw new Error('Hay otra medición en curso');
    if (!isAdmin()) throw new Error('Para el duelo abre Impulso como administrador');
    if (a === b) throw new Error('Elige dos perfiles distintos');
    for (const id of [a, b]) if (!['stock', 'quiet', 'efficient', 'gaming'].includes(id)) throw new Error('Perfil no válido');
    await auto.stop();
    const before = gpuState();
    const shots = { A: [], B: [] };
    Object.assign(duel, { running: true, step: 0, cancelled: false, error: null, last: null });
    try {
      for (const side of duelOrder()) {
        if (duel.cancelled) break;
        duel.step += 1;
        applyGpuProfile(side === 'A' ? a : b, 'off');
        const shot = await capture.start(pid, `Duelo ${side}`, { seconds: 30, keep: false });
        if (!shot) { duel.cancelled = true; break; }
        if (!shot.frames) throw new Error('No se capturaron fotogramas. Deja el juego visible durante la grabación.');
        shots[side].push(shot);
      }
      if (!duel.cancelled) {
        const mid = (list, k) => [...list.map((s) => s[k])].sort((x, y) => x - y)[1];
        duel.last = {
          ...duelVerdict(shots.A, shots.B),
          a: { name: PROFILE_NAMES[a], fps: mid(shots.A, 'fps'), low1: mid(shots.A, 'low1') },
          b: { name: PROFILE_NAMES[b], fps: mid(shots.B, 'fps'), low1: mid(shots.B, 'low1') },
        };
      }
    } catch (e) {
      duel.error = e.message;
      throw e;
    } finally {
      duel.running = false;
      restoreGpu(before);
    }
    return duel.last;
  }

  // --- Diario ---
  const diaryStore = makeStore('diario.json', []);
  async function diaryRun() {
    if (duel.running) throw new Error('Hay un duelo en curso');
    const report = await measure.start('now', 'quick');
    const metrics = report.plans[0].metrics;
    if (!metrics.fps || report.stopped) throw new Error(report.stopped || 'No se obtuvo ninguna medida');
    const info = gpu.info();
    const card = await tools.card().catch(() => null);
    const entry = {
      date: new Date().toISOString(), fps: metrics.fps.value, vram: metrics.vram?.value ?? null,
      driver: card?.driver ?? null,
      key: [info.power?.value, info.core?.value, info.mem?.value, info.clockCap].join('/'),
    };
    diaryStore.save([...diaryStore.load(), entry].slice(-60));
  }
  function diaryList() {
    const entries = diaryStore.load();
    const lastDate = entries.at(-1)?.date;
    return {
      entries,
      result: entries.length ? analyze(entries) : null,
      due: !lastDate || Date.now() - Date.parse(lastDate) > 7 * 86400000,
    };
  }

  // --- Bandeja y arranque ---
  const bootStore = makeStore('arranque.json', { tray: false, autostart: false, reapply: false, gpu: 'gaming', since: null });
  const installDir = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Impulso');

  // La tarea se ejecuta como administrador: la copia va a una carpeta que solo un administrador puede modificar.
  async function setAutostart(on) {
    if (!isAdmin()) throw new Error('Abre Impulso como administrador para cambiar el arranque');
    // No se borra una carpeta con ese nombre que no sea de Impulso.
    if (fs.existsSync(installDir) && !fs.existsSync(path.join(installDir, 'Impulso.exe'))) {
      throw new Error(`Ya existe ${installDir} y no parece de Impulso`);
    }
    if (on) {
      if (!app.isPackaged) throw new Error('Disponible solo desde el .exe de Impulso');
      const source = path.dirname(process.execPath);
      if (source.toLowerCase() !== installDir.toLowerCase()) {
        process.noAsar = true;
        try {
          fs.rmSync(installDir, { recursive: true, force: true });
          await fs.promises.cp(source, installDir, { recursive: true });
        } finally { process.noAsar = false; }
      }
      await system32('schtasks.exe', taskArgs(path.join(installDir, path.basename(process.execPath))));
    } else {
      await system32('schtasks.exe', ['/delete', '/tn', TASK, '/f']).catch(() => {});
      if (path.dirname(process.execPath).toLowerCase() !== installDir.toLowerCase()) {
        process.noAsar = true;
        try { fs.rmSync(installDir, { recursive: true, force: true }); } finally { process.noAsar = false; }
      }
    }
  }

  async function bootSet(changes) {
    const next = { ...bootStore.load() };
    if (typeof changes.tray === 'boolean') next.tray = changes.tray;
    if (typeof changes.reapply === 'boolean') { next.reapply = changes.reapply; next.since = new Date().toISOString(); }
    if (changes.gpu) {
      if (!['quiet', 'efficient', 'gaming'].includes(changes.gpu)) throw new Error('Perfil no válido');
      next.gpu = changes.gpu;
    }
    if (typeof changes.autostart === 'boolean') { await setAutostart(changes.autostart); next.autostart = changes.autostart; }
    bootStore.save(next);
  }

  // Cuelgues (Kernel-Power 41) y reinicios del driver (4101) desde que se activó.
  const failuresSince = async (iso) => Number(await powershell(
    `$s=[datetime]'${new Date(iso).toISOString()}'; @(Get-WinEvent -ErrorAction SilentlyContinue -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Power'; Id=41; StartTime=$s}).Count + @(Get-WinEvent -ErrorAction SilentlyContinue -FilterHashtable @{LogName='System'; ProviderName='Display'; Id=4101; StartTime=$s}).Count`)) || 0;

  async function reapplyOnBoot() {
    const settings = bootStore.load();
    if (!settings.reapply || !settings.since || !isAdmin() || !gpu.info().available) return;
    // Si no se puede comprobar, no se aplica.
    const failures = await failuresSince(settings.since).catch(() => 1);
    const { apply, reason } = shouldReapply(settings, failures);
    if (apply) await gpuChange(`Al arrancar: perfil ${PROFILE_NAMES[settings.gpu]}`, () => applyGpuProfile(settings.gpu));
    else if (reason) { bootStore.save({ ...settings, reapply: false }); notify(reason); }
  }

  const actions = {
    checkup: () => review(),
    historyList: () => history.list(),
    historyUndo: (id) => history.undo(Number(id)),
    historyUndoAll: () => history.undoAll(),
    autoList: () => ({ rules: auto.list(), active: auto.active(), error: autoError }),
    async autoAdd() {
      const { filePaths } = await dialog.showOpenDialog(window(), { title: 'Elige el .exe del juego',
        properties: ['openFile'], filters: [{ name: 'Programas', extensions: ['exe'] }] });
      if (filePaths[0]) auto.save({ exe: path.basename(filePaths[0]), gpu: 'gaming', curve: 'off' });
    },
    autoSave: (rule) => auto.save(rule || {}),
    autoToggle: (exe, on) => auto.toggle(String(exe), on === true),
    autoRemove: (exe) => auto.remove(String(exe)),
    duelStart: (pid, a, b) => runDuel(Number(pid), String(a), String(b)),
    duelStatus: () => ({ running: duel.running, step: duel.step, last: duel.last, error: duel.error }),
    async duelCancel() { duel.cancelled = true; await capture.cancel(); },
    diaryRun: () => diaryRun(),
    diaryList: () => diaryList(),
    bootGet: () => ({ ...bootStore.load(), packaged: app.isPackaged }),
    bootSet: (changes) => bootSet(changes || {}),
  };

  return {
    actions,
    gpuChange,
    tweakChange,
    history,
    autoTick,
    reapplyOnBoot,
    dueling: () => duel.running,
    keepInTray: () => bootStore.load().tray,
    stop: () => auto.stop(),
  };
}

module.exports = { createFeatures };
