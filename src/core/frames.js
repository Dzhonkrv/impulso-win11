'use strict';
// Lectura de las capturas de PresentMon.
const { frameStats, median } = require('./bench');

const MIN_FRAMES = 100;

function parseCsv(text) {
  const [header = '', ...lines] = String(text).split(/\r?\n/).filter(Boolean);
  const columns = header.split(',').map((c) => c.trim().toLowerCase());
  const time = columns.indexOf('msbetweenpresents');
  const chain = columns.indexOf('swapchainaddress');
  if (time < 0) throw new Error('La captura no contiene datos de fotogramas');
  const chains = new Map();
  for (const line of lines) {
    const cells = line.split(',');
    const ms = Number(cells[time]);
    if (!(ms > 0)) continue;
    const key = cells[chain] ?? '';
    if (!chains.has(key)) chains.set(key, []);
    chains.get(key).push(ms);
  }
  // Un juego puede dibujar en varias superficies: la principal es la que más fotogramas tiene.
  return [...chains.values()].sort((a, b) => b.length - a.length)[0] || [];
}

function gameStats(times) {
  if (times.length < MIN_FRAMES) throw new Error('Se capturaron muy pocos fotogramas. ¿Estaba el juego en primer plano?');
  const { fps, low } = frameStats(times);
  const worst = [...times].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(times.length / 1000)));
  const typical = median(times);
  return {
    fps,
    low1: low,
    low01: (worst.length * 1000) / worst.reduce((a, b) => a + b, 0),
    stutters: times.filter((t) => t > typical * 2.5).length,
    frames: times.length,
  };
}

function captureArgs({ pid, seconds, output }) {
  if (!Number.isInteger(pid) || pid <= 0) throw new Error('Proceso no válido');
  return ['--process_id', String(pid), '--timed', String(seconds), '--output_file', output, '--v1_metrics',
    '--terminate_after_timed', '--no_console_stats', '--stop_existing_session', '--session_name', 'Impulso'];
}

const safeLabel = (label) => String(label || '').trim().slice(0, 30) || 'Sin nombre';

module.exports = { parseCsv, gameStats, captureArgs, safeLabel };
