'use strict';
// Pantalla "Laboratorio": técnicas propias con lo que se ha medido de cada una.
const EVIDENCE = { medido: ['bajo', 'Medido en un PC'], simulado: ['medio', 'Solo simulado'], sinmedir: ['alto', 'Sin medir'] };

function technique(title, part, evidence, text, ...controls) {
  const [level, label] = EVIDENCE[evidence];
  return h('div', { className: 'card' },
    h('p', { className: 'muted', textContent: part }), h('h3', { textContent: title }), badge(level, label),
    text.map((t) => h('p', { className: 'muted', textContent: t })), controls);
}

const MYTHS = [
  ['Limpiadores de RAM', 'Empeora', 'Medido: volver a usar 512 MB tardó 106 ms tras vaciar, frente a 1 ms sin vaciar.'],
  ['Reservar núcleos para el juego', 'Depende', 'Medido: casi elimina la pérdida si el juego usa un hilo; con muchos hilos apenas ayuda.'],
  ['Bajar la prioridad del fondo', 'Sirve', 'Medido: de 164 a 102 ms en la prueba de muchos hilos. Solo importa si el fondo está ocupando el procesador.'],
  ['Limpiar el registro', 'No', 'No encontramos mediciones que muestren mejora, y puede romper programas.'],
  ['Quitar el archivo de paginación', 'No', 'Sin él los programas pueden cerrarse al quedarse sin memoria.'],
  ['Desactivar actualizaciones o el antivirus', 'Peligroso', 'Deja el equipo expuesto. Impulso no lo hace.'],
  ['Cambiar muchas cosas a la vez', 'Error', 'No sabrás cuál ayudó ni cuál rompió. Cambia una, mide y sigue.'],
  ['Probar el overclock 5 minutos y darlo por bueno', 'Error', 'Puede fallar horas después, sobre todo la memoria.'],
];

let focusChoice = 'priority';

async function labView() {
  const [status, games, thermo] = await Promise.all([api.focusStatus(), api.focusGames(), api.thermoStatus()]);
  const locked = !state.isAdmin;
  const select = h('select', { ariaLabel: 'Juego' }, h('option', { value: '', textContent: 'Sin juego concreto' }),
    games.map((g) => h('option', { value: String(g.pid), textContent: `${g.title.slice(0, 40)} (${g.name})` })));
  const mode = h('select', { ariaLabel: 'Técnica' },
    h('option', { value: 'priority', textContent: 'Prioridad baja (recomendada)' }),
    h('option', { value: 'lane', textContent: 'Carril reservado (juegos de pocos hilos)' }));
  mode.value = focusChoice;
  const focusOn = button(status.count ? 'Volver a aplicar' : 'Activar Concentración', async () => {
    focusChoice = mode.value;
    const result = await api.focusStart(select.value, mode.value);
    toast(`${result.changed} procesos apartados: ${result.names.slice(0, 6).join(', ')}${result.names.length > 6 ? '…' : ''}`);
    await show('lab');
  });
  const focusOff = button('Deshacer', async () => {
    const { restored } = await api.focusStop();
    toast(`${restored} procesos como estaban.`);
    await show('lab');
  }, 'ghost');
  focusOff.disabled = !status.count;

  const leakOut = h('div', {});
  const scan = button('Analizar 60 segundos', async () => {
    scan.disabled = true;
    scan.textContent = 'Analizando…';
    try {
      const { growers } = await api.leakScan();
      leakOut.replaceChildren(...(growers.length
        ? growers.slice(0, 8).map((g) => h('p', { className: 'muted con', textContent: `${g.name}: +${g.growth} MB (${g.perMinute} MB por minuto)` }))
        : [h('p', { className: 'muted pro', textContent: 'Ningún programa creció de forma sostenida.' })]));
    } finally {
      scan.disabled = false;
      scan.textContent = 'Analizar 60 segundos';
    }
  });

  const sweetOut = h('div', {});
  const sweet = button('Buscar mi punto dulce (5 min)', async () => {
    toast('Probando la gráfica. No uses el PC.');
    const r = await api.sweetSpot();
    const note = r.noisy ? ' Las medidas variaron mucho: repítelo con el PC en reposo antes de fiarte.' : '';
    if (r.none) {
      sweetOut.replaceChildren(h('p', { className: 'muted',
        textContent: `No hay punto dulce en la prueba: cualquier tope quita FPS. Mejor no pongas ninguno.${note}` }));
      return;
    }
    sweetOut.replaceChildren(
      h('p', { className: 'muted', textContent: `Recomendado: tope de ${r.cap} MHz. Pierde ${(r.lost * 100).toFixed(1)} % de FPS y queda ${Math.max(0, Math.round(r.cooler))} °C más fría.${note}` }),
      button('Aplicar este tope', async () => { await api.gpuApply({ clockCap: r.cap }); toast('Tope aplicado.'); }));
  });
  sweet.disabled = locked;

  const target = h('select', { ariaLabel: 'Temperatura objetivo' },
    [60, 65, 70, 75].map((t) => h('option', { value: String(t), textContent: `${t} °C` })));
  target.value = String(thermo?.target || 70);
  const thermoOn = button('Activar termostato', async () => {
    await api.thermoSet(target.value);
    toast('Termostato activo mientras Impulso esté abierto.');
    await show('lab');
  });
  thermoOn.disabled = locked;
  const thermoOff = button('Apagar', async () => { await api.thermoSet('off'); await show('lab'); }, 'ghost');
  thermoOff.disabled = !thermo;

  return [
    h('h2', { textContent: 'Laboratorio' }),
    h('p', { className: 'muted', textContent: 'Técnicas propias de Impulso. La etiqueta de cada una dice cuánto se ha comprobado.' }),
    h('div', { className: 'grid' },
      technique('Concentración', 'Procesador · 1', 'medido', [
        'Mientras juegas, aparta los programas de fondo sin cerrarlos. Nunca toca Windows, antivirus, anti-trampas, audio ni Discord.',
        status.count ? `Activa sobre ${status.count} procesos.` : 'Se deshace con un botón o al cerrar Impulso.'],
      select, mode, focusOn, focusOff),
      technique('Carril reservado', 'Procesador · 2', 'medido', [
        'Encierra el fondo en los últimos núcleos. En la prueba de un hilo: 366 ms frente a 416 sin técnica (ideal: 359).',
        'Elígelo en la lista de Concentración.']),
      technique('Memoria en fila', 'RAM · 1', 'sinmedir', [
        'Concentración marca la memoria del fondo como la primera en salir si falta RAM. Es una función documentada de Windows.',
        'Con RAM de sobra no se nota (probado con 5 GB libres); con poca RAM sigue sin medir.']),
      technique('Detector de fugas', 'RAM · 2', 'medido', [
        'Mira durante un minuto qué programas no paran de ocupar más memoria. Solo avisa; tú decides si cerrarlos.', 'En la prueba acertó 42 de 42, con fugas desde 60 MB por minuto.'], scan, leakOut),
      technique('Punto dulce', 'Gráfica · 1', 'medido', [
        'Prueba varios topes de frecuencia y busca el más bajo que casi no pierde FPS. Menos calor y ruido.',
        'En una RTX 3050, con la carga de esta app, no lo hubo: cada recorte quitó FPS. En un juego puede salir distinto.',
        locked ? 'Requiere administrador.' : 'Al terminar, deja la gráfica como estaba.'], sweet, sweetOut),
      technique('Termostato', 'Gráfica · 2', 'medido', [
        'Eliges una temperatura y la app ajusta el tope de frecuencia para mantenerla, sin tocar voltajes.',
        'En una RTX 3050 mantuvo 58 °C (sin él llegaba a 62) bajando la frecuencia un 4 %.',
        locked ? 'Requiere administrador.' : thermo ? `Objetivo ${thermo.target} °C, tope actual ${thermo.cap} MHz.` : 'Apagado.'],
      target, thermoOn, thermoOff)),
    h('h2', { textContent: 'Qué sirve y qué no' }),
    h('div', { className: 'card' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Idea', 'Veredicto', 'Por qué'].map((t) => h('th', { textContent: t })))),
      h('tbody', {}, MYTHS.map((row) => h('tr', {}, row.map((t) => h('td', { textContent: t }))))))),
  ];
}
