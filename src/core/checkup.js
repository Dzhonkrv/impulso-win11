'use strict';
// Revisión del PC: solo interpreta datos; cada arreglo lo pulsa el usuario.

// La referencia del módulo suele incluir su velocidad: ...3200C16 o ...-3600C18.
function ratedFromPart(part) {
  const speed = Number(/([2-8]\d{3})C\d{2}/i.exec(String(part || ''))?.[1]);
  return speed >= 2133 ? speed : null;
}

function checkup({ ram = [], displays = [], gpu, card, disk }) {
  const items = [];
  const add = (id, ok, title, detail, action = null, level = ok ? 'bien' : 'aviso') =>
    items.push({ id, ok, level, title, detail, action: ok ? null : action });

  const rated = Math.max(0, ...ram.map((m) => ratedFromPart(m.part) || 0));
  const running = Math.max(0, ...ram.map((m) => m.running || 0));
  if (rated && running) {
    add('ram', rated - running <= 50, `Memoria a ${running} MT/s`,
      rated - running > 50 ? `Según su referencia, el módulo es de ${rated}. Activa XMP/DOCP en la BIOS.` : 'Funciona a la velocidad de su referencia.',
      'bios');
  }
  for (const d of displays) {
    const low = d.max - d.current > 2;
    add('display', !low, `${d.name} a ${d.current} Hz`,
      low ? `Admite ${d.max} Hz con esta resolución.` : 'Está al máximo.', 'display', low ? 'mal' : 'bien');
  }
  if (gpu?.power) {
    const { value, def } = gpu.power;
    add('power', value >= def - 1, value >= def - 1 ? `Gráfica con ${value} W de límite` : `Gráfica limitada a ${value} W`,
      value >= def - 1 ? 'No está recortada.' : `De fábrica son ${def} W. Si no lo pusiste tú, restáuralo.`, 'gpu');
  }
  if (card && card.bar1Mb !== null && card.vramMb) {
    const on = card.bar1Mb >= card.vramMb;
    add('rebar', on, `Resizable BAR ${on ? 'activo' : 'desactivado'}`,
      on ? 'Nada que hacer.' : 'Se activa en la BIOS; la ganancia depende del juego.', 'bios');
  }
  if (disk) {
    const low = disk.free < disk.total * 0.1;
    add('disk', !low, `${Math.round(disk.free / 1e9)} GB libres en el disco del sistema`,
      low ? 'Queda menos del 10 %. Libera espacio.' : 'Hay espacio suficiente.', 'clean');
  }
  return items;
}

module.exports = { checkup, ratedFromPart };
