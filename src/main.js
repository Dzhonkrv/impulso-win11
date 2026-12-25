'use strict';
const { app, BrowserWindow, dialog, ipcMain, Menu, Notification, shell, Tray } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const { system } = require('./core/system');
const { createTweakEngine } = require('./core/tweaks');
const { createGpu } = require('./core/gpu');
const { createNvmlDriver } = require('./core/nvml');
const { SOURCES, WINDOWS_PROFILES, GPU_PROFILES, gpuSettings } = require('./core/profiles');
const { createMeasure } = require('./measure');
const { createCapture } = require('./capture');
const { createLab } = require('./lab');
const { createTools } = require('./tools');
const { createGames } = require('./core/games');
const { createStartup } = require('./core/startup');
const { createCleanup } = require('./core/cleanup');
const { createMyProfiles } = require('./core/my-profiles');
const { curveSpeed, cleanPoints, CURVES } = require('./core/fan-curve');
const { EXPLAIN } = require('./core/explain');
const { applyVerified } = require('./core/safe-apply');
const { readHealth } = require('./core/health');
const { createFeatures } = require('./features');

// En PCs con dos gráficas, usar la dedicada para las pruebas.
app.commandLine.appendSwitch('force_high_performance_gpu');

let win;
let games;
let startup;
let cleanup;
let mine;
let curve = null; // { id, points }
let measure;
let capture;
let lab;
let tools;
let gpu;
let engine;
let isAdmin = false;
let restorePointNote = null;
let restorePointTried = false;
let features;
let tray;
let quitting = false;

function makeStore(name = 'copia-ajustes.json', empty = {}) {
  const file = path.join(app.getPath('userData'), name);
  return {
    load() {
      try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
        if (e.code === 'ENOENT') return structuredClone(empty);
        throw new Error(`La copia de seguridad está dañada: ${file}`);
      }
    },
    save(data) { fs.writeFileSync(file, JSON.stringify(data, null, 2)); },
  };
}

// Antes del primer cambio de cada sesión.
async function ensureRestorePoint() {
  if (restorePointTried) return;
  restorePointTried = true;
  if (!isAdmin) {
    restorePointNote = 'Sin permisos de administrador no se creó punto de restauración; puedes deshacer desde Impulso.';
    return;
  }
  try {
    await system.restorePoint();
    restorePointNote = 'Punto de restauración creado.';
  } catch {
    restorePointNote = 'Windows no creó el punto de restauración (puede estar desactivado o haber uno reciente).';
  }
}

async function setTweak(id, on) {
  await ensureRestorePoint();
  if (on) await engine.apply(id);
  else await engine.revert(id);
}

const takeNote = () => {
  const note = restorePointNote;
  restorePointNote = null;
  return note;
};

const CHANGES = ['setTweak', 'applyProfile', 'gpuApply', 'gpuProfile', 'gpuReset', 'elevate',
  'myApply', 'curveSet', 'undoProfile', 'profileGpu', 'rebootBios', 'startupSet', 'gamesAdd', 'gamesRemove', 'cleanRun',
  'focusStart', 'thermoSet', 'sweetSpot', 'ecoEnter', 'ecoExit', 'furmarkRun',
  'historyUndo', 'historyUndoAll', 'duelStart', 'diaryRun'];

const setGpu = (settings) => {
  lab.thermoStop(); // un cambio manual manda sobre el termostato
  if (settings.fanPct !== undefined && settings.fanPct !== null) curve = null;
  gpu.apply(settings);
};

// Ventilador según temperatura mientras la app está abierta.
function followCurve() {
  if (!curve || measure.comparing() || features?.dueling()) return;
  try {
    const { temp } = gpu.info();
    gpu.followCurve(curveSpeed(curve.points, temp));
  } catch {
    curve = null;
    try { gpu.releaseFan(); } catch { /* sin permisos */ }
  }
}

// Overclock fuerte: solo se queda si supera 5 minutos de prueba.
async function ultraGpu() {
  if (!isAdmin) throw new Error('Abre Impulso como administrador');
  if (capture.status().phase) throw new Error('Hay una captura de juego en curso');
  return applyVerified({
    snapshot: () => gpu.snapshot(),
    apply: () => setGpu(gpuSettings('ultra', gpu.info())),
    test: () => measure.stability(5),
    restore: (before) => gpu.restore(before),
  });
}

function setCurve(id, speeds) {
  if (id === 'off') { curve = null; gpu.apply({ fanPct: 'auto' }); return; }
  if (!isAdmin) throw new Error('Abre Impulso como administrador para controlar el ventilador');
  const points = id === 'custom' ? cleanPoints(speeds) : CURVES[id]?.points;
  if (!points) throw new Error('Curva desconocida');
  curve = { id, points };
  followCurve();
}

const actions = {
  ecoStatus: () => lab.eco.active(),
  async ecoEnter() {
    if (capture.status().phase) throw new Error('Hay una captura de juego en curso');
    curve = null;
    return lab.ecoEnter();
  },
  ecoExit: () => lab.eco.exit(),
  toolsStatus: () => tools.status(),
  gpuCard: () => tools.card(),
  furmarkRun(seconds) {
    if (lab.eco.active()) throw new Error('Sal primero del modo mínimo consumo');
    if (capture.status().phase) throw new Error('Hay una captura de juego en curso');
    lab.thermoStop();
    return tools.furmark(seconds);
  },
  furmarkStop: () => tools.furmarkStop(),
  gpuzOpen: () => tools.openGpuz(),
  async sensorImport() {
    const { filePaths } = await dialog.showOpenDialog(win, { title: 'Elige el registro de GPU-Z o FurMark',
      properties: ['openFile'], filters: [{ name: 'Registros', extensions: ['txt', 'csv', 'log'] }] });
    return filePaths[0] ? tools.importLog(filePaths[0]) : null;
  },
  focusStatus: () => lab.focusStatus(),
  focusGames: () => lab.focusGames(),
  focusStart: (pid, mode) => lab.focusStart(pid, mode),
  focusStop: () => lab.focusStop(),
  leakScan: () => lab.leakScan(),
  thermoSet: (target) => lab.thermoSet(target),
  thermoStatus: () => lab.thermoStatus(),
  sweetSpot() {
    if (!isAdmin) throw new Error('Abre Impulso como administrador');
    if (capture.status().phase) throw new Error('Hay una captura de juego en curso');
    lab.thermoStop();
    return measure.sweet();
  },
  explain: () => EXPLAIN,
  curves: () => CURVES,
  async undoProfile(id) {
    const profile = WINDOWS_PROFILES.find((p) => p.id === id);
    if (!profile) throw new Error('Perfil desconocido');
    const result = await engine.revertApplied(profile.tweaks);
    if (isAdmin && profile.total && gpu.info().available) { curve = null; gpu.reset(); }
    return result;
  },
  // Gráfica y ventilador de los perfiles Full y Ultra.
  async profileGpu(id) {
    const profile = WINDOWS_PROFILES.find((p) => p.id === id);
    if (!profile?.total) throw new Error('Perfil desconocido');
    const stability = await features.gpuChange(`Gráfica y ventilador: ${profile.name}`, async () => {
      let result = null;
      if (profile.gpu === 'ultra') result = await ultraGpu();
      else setGpu(gpuSettings(profile.gpu, gpu.info()));
      setCurve(profile.curve);
      return result;
    });
    return { stability };
  },
  async rebootBios() {
    if (!isAdmin) throw new Error('Abre Impulso como administrador para reiniciar a la BIOS');
    await system.rebootToBios();
  },
  captureProcesses: () => capture.processes(),
  captureStart(pid, label) {
    if (measure.status().running) throw new Error('Hay una medición en curso');
    return capture.start(Number(pid), label);
  },
  captureCancel: () => capture.cancel(),
  captureStatus: () => capture.status(),
  captureRemove: (id) => capture.remove(Number(id)),
  health: () => readHealth(),
  gamesList: () => games.list(),
  async gamesAdd() {
    const { filePaths } = await dialog.showOpenDialog(win, { title: 'Elige el .exe del juego',
      properties: ['openFile'], filters: [{ name: 'Programas', extensions: ['exe'] }] });
    if (filePaths[0]) await games.add(filePaths[0]);
    return !!filePaths[0];
  },
  gamesRemove: (exe) => games.remove(String(exe)),
  startupList: () => startup.list(),
  startupSet: (id, on) => startup.set(String(id), on === true),
  cleanList: () => cleanup.list(),
  async cleanRun(ids) {
    const done = await cleanup.run([].concat(ids).map(String));
    features.history.add(`Limpieza: ${done.files} elementos borrados`, null);
    return done;
  },
  myList: () => mine.list(),
  mySave: (name, settings) => mine.save(name, settings),
  myRemove: (name) => mine.remove(String(name)),
  myApply: (name) => features.gpuChange(`Gráfica: mi perfil ${name}`, () => setGpu(mine.get(String(name)))),
  curveSet: (id, speeds) => setCurve(String(id), speeds),
  curveGet: () => curve?.id || null,
  stability(minutes) {
    if (capture.status().phase) throw new Error('Hay una captura de juego en curso');
    return measure.stability(minutes);
  },
  benchStart(kind, mode) {
    if (capture.status().phase) throw new Error('Hay una captura de juego en curso');
    return measure.start(kind, mode);
  },
  benchCancel: () => measure.cancel(),
  benchStatus: () => measure.status(),
  async benchExport() {
    const csv = measure.csv();
    const { filePath } = await dialog.showSaveDialog(win, { defaultPath: 'impulso-medidas.csv',
      filters: [{ name: 'CSV', extensions: ['csv'] }] });
    if (filePath) fs.writeFileSync(filePath, `\ufeff${csv}`);
    return !!filePath;
  },
  async state() {
    return {
      user: os.userInfo().username,
      isAdmin,
      cpu: os.cpus()[0].model.trim(),
      ramTotal: os.totalmem(),
      ramFree: os.freemem(),
      gpu: gpu.info(),
    };
  },
  gpuInfo: () => gpu.info(),
  tweaks: () => engine.list(),
  async setTweak(id, on) {
    const title = (await engine.list()).find((t) => t.id === id)?.title || String(id);
    await features.tweakChange(`${on === true ? 'Activado' : 'Desactivado'}: ${title}`, [String(id)], on === true,
      () => setTweak(String(id), on === true));
    return { note: takeNote() };
  },
  profiles: () => ({ windows: WINDOWS_PROFILES, gpu: GPU_PROFILES, sources: SOURCES }),
  async applyProfile(id) {
    const profile = WINDOWS_PROFILES.find((p) => p.id === id);
    if (!profile) throw new Error('Perfil desconocido');
    const failed = [];
    await features.tweakChange(`Perfil ${profile.name}`, profile.tweaks, true, async () => {
      for (const tweak of profile.tweaks) {
        try { await setTweak(tweak, true); } catch (e) { failed.push({ id: tweak, message: e.message }); }
      }
    });
    return { total: profile.tweaks.length, failed, note: takeNote() };
  },
  async gpuApply(settings) {
    const s = settings || {};
    await features.gpuChange('Cambios manuales en la gráfica', () => setGpu(
      { powerW: s.powerW, coreOffset: s.coreOffset, memOffset: s.memOffset, clockCap: s.clockCap, fanPct: s.fanPct }));
  },
  async gpuProfile(id) {
    const name = GPU_PROFILES.find((p) => p.id === id)?.name || id;
    const stability = await features.gpuChange(`Gráfica: perfil ${name}`, async () => {
      if (id === 'ultra') return ultraGpu();
      setGpu(gpuSettings(id, gpu.info()));
      return null;
    });
    return { stability };
  },
  async gpuReset() {
    await features.gpuChange('Gráfica: volver a fábrica', () => { lab.thermoStop(); curve = null; gpu.reset(); });
  },
  async open(target) {
    const pages = { startup: 'ms-settings:startupapps', display: 'ms-settings:display-advanced', graphics: 'ms-settings:display-advancedgraphics',
      storage: 'ms-settings:storagesense' };
    const url = pages[target] || SOURCES[target]?.url;
    if (url) await shell.openExternal(url);
  },
  elevate() {
    // El .exe portable se ejecuta desde una copia temporal: hay que reabrir el original.
    const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    // Vuelve a abrir esta misma app pidiendo permiso de administrador (UAC).
    const quote = (v) => `'${v.replace(/'/g, "''")}'`;
    const args = app.isPackaged ? '' : ` -ArgumentList ${quote(`"${app.getAppPath()}"`)}`;
    const ps = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    // Solo se cierra esta ventana si el usuario acepta el aviso de Windows.
    app.releaseSingleInstanceLock(); // si no, la copia nueva se cerraría sola
    return new Promise((resolve, reject) => {
      execFile(ps, ['-NoProfile', '-Command',
        `Start-Process -FilePath ${quote(exe)}${args} -Verb RunAs -ErrorAction Stop`],
      { windowsHide: true }, (error) => {
        if (error) {
          app.requestSingleInstanceLock();
          return reject(new Error('No se concedió el permiso de administrador.'));
        }
        setTimeout(() => app.quit(), 200);
        resolve();
      });
    });
  },
};

function createWindow() {
  win = new BrowserWindow({
    width: 1100, height: 780, minWidth: 820, minHeight: 600,
    icon: path.join(__dirname, 'renderer', 'logo.png'),
    backgroundColor: '#f4f2f8', autoHideMenuBar: true, title: 'Impulso', show: !process.argv.includes('--tray'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true,
      backgroundThrottling: false },
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // No cerrar con los ajustes a medias: cancelar, restaurar y cerrar después.
  win.on('close', (event) => {
    if (!quitting && features.keepInTray()) {
      event.preventDefault();
      win.hide();
      return;
    }
    const running = measure.status().running;
    tools.furmarkStop();
    if (!running && !features.dueling() && !lab.focusStatus().count && !lab.eco.active()) return;
    event.preventDefault();
    if (running) measure.cancel();
    Promise.resolve(measure.done()).catch(() => {})
      .then(() => features.actions.duelCancel()).catch(() => {})
      .then(() => features.stop()).catch(() => {})
      .then(() => lab.focusStop()).catch(() => {})
      .then(() => lab.eco.exit()).catch(() => {})
      .finally(() => win.destroy());
  });
}

function showWindow() {
  win.show();
  win.focus();
}

// Menú rápido junto al reloj.
function createTray() {
  tray = new Tray(path.join(__dirname, 'renderer', 'logo.png'));
  tray.setToolTip('Impulso');
  const quick = (label, run) => ({ label, click: () => Promise.resolve().then(async () => {
    if (measure.status().running || features.dueling()) throw new Error('Hay una medición en curso');
    await run();
    tray.displayBalloon({ title: 'Impulso', content: `${label}: hecho.` });
  }).catch((e) => tray.displayBalloon({ title: 'Impulso', content: e.message })) });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir Impulso', click: showWindow },
    { type: 'separator' },
    quick('Gráfica: Gaming', () => actions.gpuProfile('gaming')),
    quick('Gráfica: Silencio', () => actions.gpuProfile('quiet')),
    quick('Modo ahorro', () => actions.ecoEnter()),
    quick('Salir del ahorro', () => actions.ecoExit()),
    quick('Gráfica: de fábrica', () => actions.gpuReset()),
    { type: 'separator' },
    { label: 'Salir', click: () => { quitting = true; showWindow(); win.close(); } },
  ]));
  tray.on('double-click', showWindow);
}

// Una sola copia: dos a la vez se pisarían al cambiar la gráfica.
const first = app.requestSingleInstanceLock();
if (!first) app.quit();
app.on('second-instance', () => { if (win) showWindow(); });

app.whenReady().then(async () => {
  if (!first) return;
  isAdmin = await system.isAdmin();
  engine = createTweakEngine({ system, store: makeStore(), isAdmin });
  try { gpu = createGpu(createNvmlDriver()); } catch (e) {
    gpu = createGpu(null, `No se puede controlar la gráfica: ${e.message}. Solo se admite NVIDIA.`);
  }
  games = createGames(system);
  startup = createStartup({ system, isAdmin, folders: [
    { hive: 'HKCU', dir: path.join(app.getPath('appData'), 'Microsoft\\Windows\\Start Menu\\Programs\\Startup') },
    { hive: 'HKLM', dir: path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs\\StartUp') },
  ] });
  cleanup = createCleanup();
  mine = createMyProfiles(makeStore('mis-perfiles.json', []));
  setInterval(followCurve, 2000);
  capture = createCapture({
    exeDir: app.isPackaged ? path.join(process.resourcesPath, 'presentmon') : path.join(app.getAppPath(), 'vendor', 'presentmon'),
    isAdmin: () => isAdmin,
    file: path.join(app.getPath('userData'), 'capturas.json'),
    notify: () => { if (win && !win.isDestroyed()) win.webContents.send('bench-progress', null); },
  });
  tools = createTools({ gpu, file: path.join(app.getPath('userData'), 'furmark.json') });
  lab = createLab({ win32: require('./core/win32'), store: makeStore('concentracion.json'), gpu, system,
    ecoStore: makeStore('minimo-consumo.json'), ecoFocusStore: makeStore('minimo-procesos.json'),
    isAdmin: () => isAdmin, busy: () => !!measure?.status().running });
  // Si la app se cerró de golpe con Concentración activa, se deshace ahora.
  if (lab.focusStatus().count) lab.focusStop().catch(() => {});
  if (lab.eco.active()) lab.eco.exit().catch(() => {});
  measure = createMeasure({ gpu, engine, isAdmin: () => isAdmin,
    file: path.join(app.getPath('userData'), 'medidas.json'), window: () => win });
  features = createFeatures({
    app, dialog, window: () => win, makeStore, gpu, engine, tools, capture, measure,
    isAdmin: () => isAdmin, setGpu, setCurve,
    stopCurve: () => { lab.thermoStop(); if (curve) { curve = null; gpu.releaseFan(); } },
    curveId: () => curve?.id || null,
    busy: () => !!measure.status().running || !!capture.status().phase || lab.eco.active(),
    notify: (text) => { if (Notification.isSupported()) new Notification({ title: 'Impulso', body: text }).show(); },
  });
  Object.assign(actions, features.actions);
  for (const [name, action] of Object.entries(actions)) {
    ipcMain.handle(name, async (_event, ...args) => {
      try {
        if (CHANGES.includes(name) && (measure.status().running || features.dueling())) throw new Error('Hay una medición en curso');
        return { ok: true, data: await action(...args) };
      }
      catch (e) { return { ok: false, error: e.message }; }
    });
  }
  createWindow();
  createTray();
  setInterval(() => features.autoTick(), 5000);
  features.reapplyOnBoot().catch(() => {});
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  quitting = true;
  try { lab?.thermoStop(); } catch { /* sin permisos */ }
  try { gpu?.releaseFan(); } catch { /* sin permisos */ }
});
