'use strict';
// Pantallas "Ahorro" (mínimo consumo) y "Herramientas" (FurMark, GPU-Z y ficha de la tarjeta).
async function ecoView() {
  const active = await api.ecoStatus();
  const toggle = button(active ? 'Volver a rendimiento normal' : 'Activar mínimo consumo', async () => {
    toggle.disabled = true;
    try {
      if (active) {
        const { failed } = await api.ecoExit();
        await show('eco');
        toast(failed.length ? `No se pudo restaurar: ${failed.join('. ')}` : 'Todo como estaba.');
      } else {
        const { done, skipped } = await api.ecoEnter();
        await show('eco');
        toast(`${done.length} cambios aplicados.${skipped.length ? ` Sin aplicar: ${skipped.join('. ')}` : ''}`);
      }
    } finally { toggle.disabled = false; }
  });
  return [
    h('h2', { textContent: 'Mínimo consumo' }),
    h('p', { className: 'muted', textContent: 'Para dejar el PC encendido (descargas, servidor, música) gastando menos. No se cierra ningún programa.' }),
    h('div', { className: 'card' },
      h('h3', { textContent: active ? '🌱 Activo' : 'Apagado' }),
      h('ul', { className: 'muted' }, [
        'Procesador limitado al 50 % y sin turbo', 'Pantalla apagada a los 2 minutos, sin suspender el PC',
        'Programas de fondo en modo de eficiencia de Windows', 'Gráfica al mínimo de potencia (administrador)',
        'Pausa de indexado, precarga y telemetría (administrador)'].map((t) => h('li', { textContent: t }))),
      h('p', { className: 'muted pro', textContent: '✔ Menos calor, ruido y consumo.' }),
      h('p', { className: 'muted con', textContent: '✖ Todo irá claramente más lento. Se deshace al pulsar el botón o al cerrar Impulso (puedes minimizarlo).' }),
      !state.isAdmin && h('p', { className: 'muted', textContent: 'Sin administrador se aplica solo la parte del procesador, pantalla y programas.' }),
      toggle),
    h('p', { className: 'muted', textContent: 'Impulso no puede medir vatios en este equipo: para saber cuánto ahorras usa un medidor de enchufe. En un Ryzen 5 5600GT, el recorte del procesador hizo las tareas entre un 29 % y un 40 % más lentas.' }),
  ];
}

async function toolsView() {
  const [status, card] = await Promise.all([api.toolsStatus(), api.gpuCard().catch(() => null)]);
  const row = (label, value) => h('tr', {}, h('td', { textContent: label }), h('td', { textContent: value }));
  const tips = (list) => list.map((t) => h('p', { className: 'muted', textContent: `💡 ${t}` }));

  const resultBox = (r) => h('div', {},
    h('p', { textContent: `Puntuación ${r.score} · ${r.fps.toFixed(0)} FPS de media (${r.fpsMin.toFixed(0)}–${r.fpsMax.toFixed(0)}) · máx. ${r.maxTemp} °C` }),
    tips(r.tips));
  const seconds = h('select', { ariaLabel: 'Duración' },
    [[30, '30 segundos'], [120, '2 minutos'], [600, '10 minutos (estabilidad)']].map(([v, t]) => h('option', { value: String(v), textContent: t })));
  const bench = button('Ejecutar FurMark', async () => {
    bench.disabled = true;
    toast('FurMark en marcha. No uses el PC.');
    try {
      await api.furmarkRun(Number(seconds.value));
      await show('tools');
    } finally { bench.disabled = false; }
  });
  bench.disabled = !status.furmark;

  const logOut = h('div', {});
  const importButton = button('Analizar un registro', async () => {
    const r = await api.sensorImport();
    if (!r) return;
    const line = (label, v, unit) => v && h('p', { className: 'muted', textContent: `${label}: ${v.min.toFixed(0)} – ${v.max.toFixed(0)} ${unit} (media ${v.avg.toFixed(0)})` });
    logOut.replaceChildren(...[h('h3', { textContent: r.name }), line('Temperatura', r.temp, '°C'), line('Núcleo', r.clock, 'MHz'),
      line('Uso', r.load, '%'), line('Ventilador', r.fan, '%'), tips(r.tips)].flat().filter(Boolean));
  }, 'ghost');
  const gpuz = button('Abrir GPU-Z', () => api.gpuzOpen(), 'ghost');
  gpuz.disabled = !status.gpuz;

  return [
    h('h2', { textContent: 'Herramientas' }),
    card && h('div', { className: 'card' }, h('h3', { textContent: 'Ficha de tu tarjeta' }),
      h('table', {}, h('tbody', {},
        row('Modelo', card.name), row('Controlador', card.driver), row('VBIOS', card.vbios),
        row('Memoria de vídeo', `${card.vramMb} MB`), row('Enlace PCIe', `Gen ${card.pcieGen} x${card.pcieWidth}`),
        row('Límite de potencia', card.powerLimit ? `${card.powerLimit} W de ${card.powerMax} W` : 'No disponible'),
        row('Resizable BAR', card.bar1Mb === null ? 'No disponible' : card.bar1Mb >= card.vramMb ? 'Activado' : 'Desactivado'))),
      tips(card.tips)),
    h('div', { className: 'card' }, h('h3', { textContent: 'FurMark' }),
      h('p', { className: 'muted', textContent: status.furmark
        ? 'Prueba de carga muy exigente de Geeks3D. Impulso la detiene si la gráfica llega a 83 °C.'
        : 'No está instalado. Descárgalo de geeks3d.com/furmark.' }),
      seconds, bench, button('Detener', () => api.furmarkStop(), 'ghost'),
      status.history.length > 0 && resultBox(status.history[0]),
      status.history.length > 1 && h('p', { className: 'muted', textContent: `Anteriores: ${status.history.slice(1, 6).map((r) => r.score).join(' · ')}` })),
    h('div', { className: 'card' }, h('h3', { textContent: 'GPU-Z y registros' }),
      h('p', { className: 'muted', textContent: 'En GPU-Z, pestaña Sensors, marca "Log to file" mientras juegas. Luego analiza aquí ese archivo.' }),
      gpuz, importButton, logOut),
  ];
}
