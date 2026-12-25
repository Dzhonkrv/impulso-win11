'use strict';
// Lee los registros CSV de FurMark y GPU-Z y saca consejos a partir de ellos.
const COLUMNS = {
  temp: [/^gpu_temp$/i, /^gpu temperature/i],
  hotspot: [/^gpu_hotspot$/i, /hot ?spot/i],
  load: [/^gpu_usage$/i, /^gpu load/i],
  clock: [/^gpu_core_clock$/i, /^gpu clock/i],
  memClock: [/^vram_clock$/i, /^memory clock/i],
  fan: [/^fan speed \(%\)/i, /^fan speed.*\[%\]/i],
  power: [/^gpu_power$/i, /^board power draw/i],
  fps: [/^fps$/i],
};

function parseSensorCsv(text) {
  const lines = String(text).split(/\r?\n/).filter((l) => l.trim());
  const header = (lines.shift() || '').split(',').map((c) => c.trim());
  const index = {};
  for (const [key, patterns] of Object.entries(COLUMNS)) {
    const i = header.findIndex((h) => patterns.some((p) => p.test(h)));
    if (i >= 0) index[key] = i;
  }
  if (index.temp === undefined) throw new Error('El archivo no parece un registro de sensores de FurMark o GPU-Z');
  const nameColumn = header.findIndex((h) => /^gpu_name$/i.test(h));
  let rows = lines.map((l) => l.split(',').map((c) => c.trim()));
  // FurMark registra todas las gráficas: se usa la NVIDIA si está.
  if (nameColumn >= 0 && rows.some((r) => /nvidia/i.test(r[nameColumn]))) rows = rows.filter((r) => /nvidia/i.test(r[nameColumn]));
  return rows.map((r) => Object.fromEntries(Object.entries(index).map(([key, i]) => {
    const value = r[i] === undefined || r[i] === '' ? NaN : Number(r[i]);
    return [key, Number.isFinite(value) && value >= 0 ? value : null];
  })));
}

function summarize(samples) {
  const out = { samples: samples.length };
  for (const key of Object.keys(COLUMNS)) {
    let values = samples.map((s) => s[key]).filter((v) => v !== null && v !== undefined);
    if (key === 'fps') values = values.filter((v) => v > 0);
    if (values.length) out[key] = { min: Math.min(...values), avg: values.reduce((a, b) => a + b, 0) / values.length, max: Math.max(...values) };
  }
  // Relojes solo con la gráfica trabajando: en reposo bajan y confunden.
  const busy = samples.filter((s) => s.load >= 90 && s.clock).map((s) => s.clock);
  if (busy.length > 4) out.sustain = Math.min(...busy.slice(Math.floor(busy.length / 4))) / Math.max(...busy);
  return out;
}

function adviseLog(s) {
  const tips = [];
  const t = s.temp?.max;
  const busy = (s.load?.max ?? 100) >= 90;
  if (!busy) tips.push('La gráfica casi no trabajó durante el registro: repítelo jugando o con FurMark.');
  if (t >= 83) tips.push(`Llegó a ${t} °C: usa la curva "Fría", baja el límite de potencia y revisa el polvo y el flujo de aire.`);
  else if (t >= 75) tips.push(`Máxima de ${t} °C: está alta. Prueba la curva "Juegos" o el termostato a 70 °C.`);
  else if (busy && t <= 65) tips.push(`Máxima de ${t} °C: hay margen. Puedes usar una curva más silenciosa o el perfil de gráfica Gaming.`);
  if (s.hotspot && t && s.hotspot.max - t >= 25) tips.push('El punto más caliente supera mucho a la temperatura media: puede convenir revisar la pasta térmica.');
  if (s.sustain !== undefined && s.sustain < 0.93) tips.push('Las frecuencias caen al calentarse o al llegar al límite de potencia: más ventilador o el punto dulce ayudarían.');
  return tips.length ? tips : ['No se ve ningún problema en este registro.'];
}

function parseScore(output) {
  const score = /SCORE\s*:\s*(\d+)/i.exec(output);
  const fps = /FPS \(min\/avg\/max\)\s*:\s*([\d.]+)\s*\/\s*([\d.]+)\s*\/\s*([\d.]+)/i.exec(output);
  if (!score || !fps) return null;
  return { score: Number(score[1]), fpsMin: Number(fps[1]), fps: Number(fps[2]), fpsMax: Number(fps[3]) };
}

// Consejos a partir de la ficha de la tarjeta.
function adviseCard(card) {
  const tips = [];
  if (card.bar1Mb !== null && card.vramMb && card.bar1Mb < card.vramMb) {
    tips.push(`Resizable BAR desactivado (ventana de ${card.bar1Mb} MB). Si tu placa lo admite, actívalo en la BIOS.`);
  }
  if (card.pcieGenMax && card.pcieGen < card.pcieGenMax) tips.push('El enlace PCIe está en una generación baja; es normal en reposo. Compruébalo con un juego abierto.');
  if (card.powerLimit && card.powerMax && card.powerLimit < card.powerMax - 1) tips.push(`El límite de potencia está en ${card.powerLimit} W de ${card.powerMax} W.`);
  return tips;
}

module.exports = { parseSensorCsv, summarize, adviseLog, parseScore, adviseCard };
