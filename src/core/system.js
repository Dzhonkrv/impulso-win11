'use strict';
// Llamadas reales a Windows. Siempre con lista de argumentos, sin interprete de comandos.
const { execFile } = require('node:child_process');
const path = require('node:path');

const SYSTEM32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');

const run = (exe, args) => new Promise((resolve, reject) => {
  execFile(path.join(SYSTEM32, exe), args, { windowsHide: true, timeout: 120000 }, (error, stdout, stderr) => {
    if (error) reject(new Error((stderr || stdout || error.message).trim()));
    else resolve(stdout);
  });
});

const system = {
  async get(key, name) {
    let out;
    try { out = await run('reg.exe', ['query', key, '/v', name]); } catch { return null; }
    const match = out.match(/^\s+.+?\s+(REG_[A-Z_]+)\s*(.*?)\r?$/m);
    if (!match) return null;
    const [, type, raw] = match;
    return { type, value: type === 'REG_DWORD' ? Number(raw) : raw };
  },
  async list(key) {
    let out;
    try { out = await run('reg.exe', ['query', key]); } catch { return []; }
    return [...out.matchAll(/^ {4}(.+?) {4}(REG_[A-Z_]+) {4}(.*?)\r?$/gm)]
      .map(([, name, type, value]) => ({ name, type, value }));
  },
  async set(key, name, type, value) {
    await run('reg.exe', ['add', key, '/v', name, '/t', type, '/d', String(value), '/f']);
  },
  async remove(key, name) {
    if (await system.get(key, name)) await run('reg.exe', ['delete', key, '/v', name, '/f']);
  },
  async getScheme() {
    const out = await run('powercfg.exe', ['/getactivescheme']);
    return (out.match(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i) || [''])[0].toLowerCase();
  },
  async setScheme(guid) {
    await run('powercfg.exe', ['/setactive', guid]);
  },
  async getPower(scheme, sub, setting) {
    try {
      // Los dos últimos valores hexadecimales son: con corriente y con batería.
      const out = await run('powercfg.exe', ['/qh', scheme, sub, setting]);
      const hex = out.match(/0x[0-9a-f]{8}/gi) || [];
      return hex.length >= 2 ? Number(hex.at(-2)) : null;
    } catch { return null; }
  },
  async setPower(scheme, sub, setting, value) {
    await run('powercfg.exe', ['/setacvalueindex', scheme, sub, setting, String(value)]);
    if ((await system.getScheme()) === scheme) await run('powercfg.exe', ['/setactive', scheme]);
  },
  async serviceRunning(name) {
    try { return /:\s*4\s+RUNNING/.test(await run('sc.exe', ['query', name])); } catch { return false; }
  },
  async stopService(name) { await run('sc.exe', ['stop', name]); },
  async startService(name) {
    if (!(await system.serviceRunning(name))) await run('sc.exe', ['start', name]);
  },
  async rebootToBios() {
    await run('shutdown.exe', ['/r', '/fw', '/t', '10']);
  },
  async isAdmin() {
    try { await run('fltmc.exe', []); return true; } catch { return false; }
  },
  async restorePoint() {
    await run('WindowsPowerShell\\v1.0\\powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "Checkpoint-Computer -Description 'Impulso' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop -WarningAction Stop"]);
  },
};

module.exports = { system };
