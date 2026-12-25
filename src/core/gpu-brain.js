'use strict';
// Dos técnicas propias para la gráfica, sin tocar voltajes: solo el tope de frecuencia.

// Punto dulce: el tope más bajo que conserva casi todos los FPS.
function sweetSpot(points, maxLoss = 0.04) {
  const valid = points.filter((p) => p.fps > 0 && p.cap > 0);
  if (valid.length < 2) throw new Error('Faltan medidas para elegir');
  const best = Math.max(...valid.map((p) => p.fps));
  const top = valid.reduce((a, b) => (b.cap > a.cap ? b : a));
  const chosen = valid.filter((p) => p.fps >= best * (1 - maxLoss)).reduce((a, b) => (b.cap < a.cap ? b : a));
  return { cap: chosen.cap, fps: chosen.fps, lost: (best - chosen.fps) / best, cooler: top.temp - chosen.temp };
}

// Termostato: baja el tope si pasa del objetivo y lo devuelve cuando sobra margen.
const STEP_UP = 15;
function thermostat({ cap, temp, target, min, max }) {
  const over = temp - target;
  let next = cap;
  if (over > 0) next = cap - Math.min(90, Math.ceil(over) * 15);
  else if (over < -3) next = cap + STEP_UP;
  return Math.min(max, Math.max(min, next));
}

module.exports = { sweetSpot, thermostat };
