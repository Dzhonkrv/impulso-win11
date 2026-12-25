'use strict';
// Curvas de ventilador: puntos [°C, %]. Todas llegan al 100 % a 80 °C.
// noise y cooling van de 1 (poco) a 5 (mucho).
const CURVES = {
  silent: { name: 'Silencio total', color: '#2563eb', noise: 1, cooling: 1,
    points: [[45, 30], [65, 36], [75, 55], [80, 100]],
    pro: 'Casi no se oye en escritorio, vídeos y juegos ligeros.',
    con: 'La gráfica trabaja más caliente y con juegos exigentes puede bajar frecuencias.',
    use: 'Ver películas, estudiar o trabajar.' },
  quiet: { name: 'Silenciosa', color: '#0891b2', noise: 2, cooling: 2,
    points: [[40, 30], [60, 40], [70, 60], [80, 100]],
    pro: 'Poco ruido sin calentarse demasiado.',
    con: 'En verano o con cajas poco ventiladas sube la temperatura.',
    use: 'Juegos ligeros y de noche.' },
  normal: { name: 'Equilibrada', color: '#16a34a', noise: 3, cooling: 3,
    points: [[40, 30], [60, 55], [70, 75], [80, 100]],
    pro: 'Buen reparto entre ruido y temperatura.',
    con: 'Ni la más silenciosa ni la más fría.',
    use: 'Uso diario. Si dudas, elige esta.' },
  gaming: { name: 'Juegos', color: '#f59e0b', noise: 4, cooling: 4,
    points: [[40, 35], [55, 55], [65, 75], [75, 92], [80, 100]],
    pro: 'Se anticipa al calor y sostiene mejor las frecuencias.',
    con: 'Se oye claramente al jugar.',
    use: 'Sesiones largas y con overclock.' },
  cool: { name: 'Fría', color: '#ea580c', noise: 4, cooling: 5,
    points: [[35, 40], [55, 65], [70, 90], [80, 100]],
    pro: 'Temperaturas bajas y más margen para overclock.',
    con: 'Ruido alto y más desgaste del ventilador.',
    use: 'Verano, cajas cerradas u overclock fuerte.' },
  max: { name: 'Máxima', color: '#dc2626', noise: 5, cooling: 5,
    points: [[30, 100], [80, 100]],
    pro: 'La refrigeración más alta posible.',
    con: 'Muy ruidosa todo el tiempo; desgasta el ventilador.',
    use: 'Solo pruebas y diagnósticos.' },
};

const CUSTOM_TEMPS = [40, 55, 70];

// Curva del usuario a partir de tres velocidades (a 40, 55 y 70 °C), siempre segura.
function cleanPoints(speeds) {
  if (!Array.isArray(speeds) || speeds.length !== 3 || !speeds.every(Number.isFinite)) throw new Error('Curva no válida');
  let floor = 30;
  const points = speeds.map((s, i) => {
    floor = Math.min(100, Math.max(floor, Math.round(s)));
    return [CUSTOM_TEMPS[i], floor];
  });
  return [...points, [80, 100]];
}

function curveSpeed(curve, temp) {
  const points = Array.isArray(curve) ? curve : CURVES[curve]?.points;
  if (!points) throw new Error('Curva desconocida');
  if (temp <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [t1, p1] = points[i];
    const [t0, p0] = points[i - 1];
    if (temp <= t1) return Math.round(p0 + ((temp - t0) / (t1 - t0)) * (p1 - p0));
  }
  return 100;
}

module.exports = { CURVES, curveSpeed, cleanPoints };
