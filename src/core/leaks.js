'use strict';
// Detector de fugas: programas cuya memoria no deja de crecer.
const MIN_GROWTH_MB = 50;
const MIN_FIT = 0.8;

// Recta de mínimos cuadrados: pendiente y cuánto se ajusta (R²).
function fit(points) {
  const n = points.length;
  const mx = points.reduce((s, [x]) => s + x, 0) / n;
  const my = points.reduce((s, [, y]) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of points) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  return { slope: sxx ? sxy / sxx : 0, r2: sxx && syy ? (sxy * sxy) / (sxx * syy) : 0 };
}

// samples: [{t: segundos, processes: [{pid, name, memoryMb}]}]
function findGrowers(samples) {
  const series = new Map();
  for (const sample of samples) {
    for (const p of sample.processes) {
      if (!series.has(p.pid)) series.set(p.pid, { name: p.name, points: [] });
      series.get(p.pid).points.push([sample.t, p.memoryMb]);
    }
  }
  const found = [];
  for (const [pid, { name, points }] of series) {
    if (points.length < 5 || points.length < samples.length) continue;
    const growth = points.at(-1)[1] - points[0][1];
    const { slope, r2 } = fit(points);
    if (growth >= MIN_GROWTH_MB && slope > 0 && r2 >= MIN_FIT) found.push({ pid, name, growth: Math.round(growth), perMinute: Math.round(slope * 60) });
  }
  return found.sort((a, b) => b.growth - a.growth);
}

module.exports = { findGrowers, fit };
