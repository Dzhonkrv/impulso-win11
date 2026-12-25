'use strict';
// Captura los fotogramas de un juego con PresentMon (Intel, licencia MIT). No se inyecta en el juego.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { parseCsv, gameStats, captureArgs, safeLabel } = require('./core/frames');
const { powershell } = require('./core/health');

const EXE = 'PresentMon-2.6.1-x64.exe';
const COUNTDOWN = 15;
const SECONDS = 60;

function createCapture({ exeDir, isAdmin, file, notify }) {
  const exe = path.join(exeDir, EXE);
  let phase = null;
  let cancelled = false;

  const history = () => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; }
  };
  const save = (list) => fs.writeFileSync(file, JSON.stringify(list.slice(0, 12), null, 2));
  const update = (value) => { phase = value; notify(); };

  const presentmon = (args) => new Promise((resolve, reject) => {
    execFile(exe, args, { windowsHide: true, timeout: (SECONDS + 30) * 1000 }, (error, stdout, stderr) => {
      if (error && !cancelled) reject(new Error(`PresentMon falló: ${(stderr || error.message).trim().slice(0, 200)}`));
      else resolve();
    });
  });

  async function processes() {
    const json = await powershell("[Console]::OutputEncoding = [Text.Encoding]::UTF8; ConvertTo-Json -Compress @(Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object Id, ProcessName, MainWindowTitle)");
    return [].concat(JSON.parse(json || '[]'))
      .filter((p) => !/^(impulso|electron|explorer|textinputhost|applicationframehost)/i.test(p.ProcessName))
      .map((p) => ({ pid: p.Id, name: p.ProcessName, title: p.MainWindowTitle }));
  }

  async function run(pid, label, { seconds, keep }) {
    const output = path.join(os.tmpdir(), `impulso-captura-${process.pid}.csv`);
    const args = captureArgs({ pid, seconds, output });
    fs.rmSync(output, { force: true });
    for (let left = COUNTDOWN; left > 0 && !cancelled; left--) {
      update({ waiting: left });
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (cancelled) return null;
    update({ recording: seconds });
    await presentmon(args);
    if (cancelled) return null;
    let text = '';
    try { text = fs.readFileSync(output, 'utf8'); } catch { /* sin fotogramas no hay archivo */ }
    fs.rmSync(output, { force: true });
    const result = { id: Date.now(), label: safeLabel(label), date: new Date().toISOString(), ...gameStats(text ? parseCsv(text) : []) };
    if (keep) save([result, ...history()]);
    return result;
  }

  return {
    processes,
    async start(pid, label, { seconds = SECONDS, keep = true } = {}) {
      if (phase) throw new Error('Ya hay una captura en curso');
      if (!isAdmin()) throw new Error('Para capturar un juego abre Impulso como administrador');
      if (!fs.existsSync(exe)) throw new Error('Falta PresentMon. En la carpeta del proyecto ejecuta: npm run presentmon');
      cancelled = false;
      update({ waiting: COUNTDOWN });
      try { return await run(pid, label, { seconds, keep }); } finally { update(null); }
    },
    async cancel() {
      cancelled = true;
      if (phase?.recording) await presentmon(['--terminate_existing_session', '--session_name', 'Impulso']);
    },
    remove(id) { save(history().filter((c) => c.id !== id)); },
    status: () => ({ phase, history: history() }),
  };
}

module.exports = { createCapture };
