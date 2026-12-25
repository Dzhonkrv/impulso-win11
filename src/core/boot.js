'use strict';
// Arranque con Windows: tarea programada y freno si el equipo se colgó.
const TASK = 'Impulso';
const SAFE = ['quiet', 'efficient', 'gaming'];

const taskArgs = (exe) => ['/create', '/tn', TASK, '/tr', `"${exe}" --tray`, '/sc', 'onlogon', '/rl', 'highest', '/f'];

function shouldReapply(settings, failures) {
  if (!settings.reapply || !SAFE.includes(settings.gpu)) return { apply: false, reason: null };
  if (failures > 0) return { apply: false, reason: 'Hubo un cuelgue o reinicio del driver: la gráfica queda de fábrica.' };
  return { apply: true, reason: null };
}

module.exports = { TASK, taskArgs, shouldReapply };
