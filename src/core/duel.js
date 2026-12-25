'use strict';
// Duelo de dos perfiles en el juego del usuario.
const { compare } = require('./bench');

// Orden ABBAAB: si el juego va a más o a menos con el tiempo, no favorece a ninguno.
const duelOrder = () => ['A', 'B', 'B', 'A', 'A', 'B'];

function duelVerdict(a, b) {
  const fps = compare(a.map((s) => s.fps), b.map((s) => s.fps));
  const low1 = compare(a.map((s) => s.low1), b.map((s) => s.low1));
  const main = fps.verdict !== 'sin diferencia' ? fps.verdict : low1.verdict;
  const winner = { mejor: 'B', peor: 'A' }[main] || null;
  return { winner, fps, low1 };
}

module.exports = { duelOrder, duelVerdict };
