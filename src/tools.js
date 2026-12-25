'use strict';
// FurMark y GPU-Z: usa los que ya tengas instalados (no se incluyen con Impulso).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { parseSensorCsv, summarize, adviseLog, parseScore, adviseCard } = require('./core/tools');
const { MAX_TEMP } = require('./core/bench');

const run = (file, args) => new Promise((resolve) => {
  execFile(file, args, { windowsHide: true, timeout: 20000 }, (error, stdout) => resolve(error ? '' : stdout));
});

function createTools({ gpu, file }) {
  const programs = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
  const find = (...parts) => programs.map((p) => path.join(p, ...parts)).find((f) => fs.existsSync(f)) || null;
  const furmarkExe = () => find('Geeks3D', 'FurMark2_x64', 'furmark.exe');
  const gpuzExe = () => find('GPU-Z', 'GPU-Z.exe');
  let child = null;

  const history = () => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; }
  };

  async function card() {
    const smi = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvidia-smi.exe');
    const fields = 'name,driver_version,vbios_version,memory.total,pcie.link.gen.current,pcie.link.gen.max,pcie.link.width.current,power.limit,power.max_limit';
    const [line, memory] = await Promise.all([
      run(smi, [`--query-gpu=${fields}`, '--format=csv,noheader,nounits']), run(smi, ['-q', '-d', 'MEMORY'])]);
    if (!line.trim()) return null;
    const [name, driver, vbios, vram, gen, genMax, width, limit, max] = line.trim().split('\n')[0].split(',').map((v) => v.trim());
    const bar1 = /BAR1 Memory Usage\s+Total\s*:\s*(\d+)/.exec(memory);
    const info = { name, driver, vbios, vramMb: Number(vram), pcieGen: Number(gen), pcieGenMax: Number(genMax),
      pcieWidth: Number(width), powerLimit: Number(limit) || null, powerMax: Number(max) || null,
      bar1Mb: bar1 ? Number(bar1[1]) : null };
    return { ...info, tips: adviseCard(info) };
  }

  async function furmark(seconds) {
    const exe = furmarkExe();
    if (!exe) throw new Error('No se encontró FurMark 2 instalado');
    if (child) throw new Error('FurMark ya se está ejecutando');
    const duration = [30, 120, 600].includes(Number(seconds)) ? Number(seconds) : 30;
    const log = path.join(os.tmpdir(), `impulso-furmark-${process.pid}.csv`);
    fs.rmSync(log, { force: true });
    let output = '';
    let stopped = null;
    // Vigilante: corta la prueba si la gráfica se calienta demasiado.
    const watchdog = setInterval(() => {
      try {
        if (gpu.info().temp >= MAX_TEMP) { stopped = `Detenida: la gráfica llegó a ${MAX_TEMP} °C.`; child?.kill(); }
      } catch { /* sin lectura */ }
    }, 1000);
    try {
      await new Promise((resolve, reject) => {
        child = spawn(exe, ['--demo', 'furmark-gl', '--width', '1280', '--height', '720', '--benchmark',
          '--duration-ms', String(duration * 1000), '--no-score-box', '--log-gpu-data', '--log-gpu-data-filename', log,
          '--print-render-speed'], { cwd: os.tmpdir() });
        child.stdout.on('data', (d) => { output = (output + d).slice(-20000); });
        child.on('error', reject);
        child.on('close', resolve);
      });
    } finally {
      clearInterval(watchdog);
      child = null;
    }
    if (stopped) throw new Error(stopped);
    const score = parseScore(output);
    if (!score) throw new Error('FurMark se cerró antes de terminar');
    const stats = summarize(parseSensorCsv(fs.readFileSync(log, 'utf8')));
    fs.rmSync(log, { force: true });
    const result = { date: new Date().toISOString(), seconds: duration, ...score, maxTemp: stats.temp?.max ?? null,
      clock: Math.round(stats.clock?.avg || 0), tips: adviseLog(stats) };
    fs.writeFileSync(file, JSON.stringify([result, ...history()].slice(0, 10), null, 2));
    return result;
  }

  return {
    status: () => ({ furmark: !!furmarkExe(), gpuz: !!gpuzExe(), running: !!child, history: history() }),
    card,
    furmark,
    furmarkStop() { child?.kill(); },
    openGpuz() {
      const exe = gpuzExe();
      if (!exe) throw new Error('No se encontró GPU-Z instalado');
      // GPU-Z pide administrador: se abre como lo haría un doble clic.
      spawn('cmd.exe', ['/c', 'start', '', exe], { detached: true, windowsHide: true }).unref();
    },
    importLog(logFile) {
      if (fs.statSync(logFile).size > 30 * 1024 * 1024) throw new Error('El registro es demasiado grande');
      const stats = summarize(parseSensorCsv(fs.readFileSync(logFile, 'latin1')));
      return { name: path.basename(logFile), ...stats, tips: adviseLog(stats) };
    },
  };
}

module.exports = { createTools };
