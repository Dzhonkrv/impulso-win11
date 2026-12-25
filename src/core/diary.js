'use strict';
// Diario de rendimiento. Señala coincidencias, no asegura la causa.
const { median } = require('./bench');

const DROP = -5; // %

function analyze(entries) {
  const last = entries.at(-1);
  // Solo se compara con pruebas hechas con los mismos ajustes de gráfica.
  const before = entries.slice(0, -1).filter((e) => e.key === last?.key).slice(-5);
  if (before.length < 3) return { status: 'poco', missing: 3 - before.length };
  const change = Math.round(((last.fps - median(before.map((e) => e.fps))) / median(before.map((e) => e.fps))) * 100);
  return {
    status: change <= DROP ? 'peor' : 'bien',
    change,
    driverChanged: before.at(-1).driver !== last.driver,
  };
}

module.exports = { analyze };
