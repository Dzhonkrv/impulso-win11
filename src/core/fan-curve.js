'use strict';
// Puntos [°C, %]. Todas llegan al 100 % a 80 °C.
const CURVES = {
  quiet: [[40, 30], [60, 40], [70, 60], [80, 100]],
  normal: [[40, 30], [60, 55], [70, 75], [80, 100]],
  cool: [[35, 40], [55, 65], [70, 90], [80, 100]],
};

function curveSpeed(name, temp) {
  const points = CURVES[name];
  if (!points) throw new Error('Curva desconocida');
  if (temp <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [t1, p1] = points[i];
    const [t0, p0] = points[i - 1];
    if (temp <= t1) return Math.round(p0 + ((temp - t0) / (t1 - t0)) * (p1 - p0));
  }
  return 100;
}

module.exports = { CURVES, curveSpeed };
