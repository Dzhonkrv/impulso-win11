'use strict';
// Datos de RAM y errores recientes. Solo lectura.
const { execFile } = require('node:child_process');
const path = require('node:path');

const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$since = (Get-Date).AddDays(-7)
[pscustomobject]@{
  ram = @(Get-CimInstance Win32_PhysicalMemory | Select-Object Speed, ConfiguredClockSpeed, Capacity)
  whea = @(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-WHEA-Logger'; StartTime=$since}).Count
  resets = @(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Display'; Id=4101; StartTime=$since}).Count
} | ConvertTo-Json -Depth 3 -Compress`;

// Errores de pantalla (driver reiniciado) desde una fecha, para la prueba de estabilidad.
const resetsScript = (iso) => `@(Get-WinEvent -ErrorAction SilentlyContinue -FilterHashtable @{LogName='System'; ProviderName='Display'; Id=4101; StartTime=[datetime]'${iso}'}).Count`;

const powershell = (script) => new Promise((resolve, reject) => {
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 60000 },
    (error, stdout) => (error ? reject(error) : resolve(stdout.trim())));
});

function summarizeRam(modules) {
  const rated = Math.max(0, ...modules.map((m) => m.Speed || 0));
  const running = Math.max(0, ...modules.map((m) => m.ConfiguredClockSpeed || 0));
  return {
    modules: modules.length,
    gb: Math.round(modules.reduce((s, m) => s + Number(m.Capacity || 0), 0) / 1024 ** 3),
    rated,
    running,
    belowRated: running > 0 && rated - running > 50,
    singleChannel: modules.length === 1,
  };
}

async function readHealth() {
  const data = JSON.parse(await powershell(SCRIPT));
  return { ram: summarizeRam([].concat(data.ram || [])), whea: data.whea, resets: data.resets };
}

const driverResetsSince = async (date) => Number(await powershell(resetsScript(date.toISOString()))) || 0;

module.exports = { readHealth, summarizeRam, driverResetsSince, powershell };
