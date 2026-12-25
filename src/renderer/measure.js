'use strict';
// Pestaña "Medir". Usa h, button, toast y show de app.js.
const METRICS = {
  fps: ['FPS medio', 1], low: ['1 % bajo (FPS)', 1], vram: ['Copia de memoria GPU (GB/s)', 1],
  clock: ['Frecuencia de núcleo (MHz)', 0], cpu: ['Procesador (puntos)', 0], ram: ['Copia de RAM (GB/s)', 1],
};

function reportTable(report) {
  const keys = Object.keys(report.plans[0].metrics);
  return keys.map((key) => {
    const rows = report.plans.filter((p) => p.metrics[key]);
    const max = Math.max(...rows.map((p) => p.metrics[key].value));
    const [label, decimals] = METRICS[key];
    return h('div', { className: 'card' }, h('h3', { textContent: label }),
      h('table', {}, h('tbody', {}, rows.map((p, i) => {
        const m = p.metrics[key];
        const bar = h('div', { className: 'bar' });
        bar.style.width = `${(m.value / max) * 100}%`;
        const diff = i === 0 ? 'punto de partida'
          : `${m.change > 0 ? '+' : ''}${m.change} % · ${m.verdict}`;
        return h('tr', {},
          h('td', {}, p.name, bar),
          h('td', { textContent: m.value.toFixed(decimals) }),
          h('td', { textContent: diff, className: i && key !== 'clock' ? m.verdict : '' }));
      }))));
  });
}

async function measureView() {
  const status = await api.benchStatus();
  if (status.running) {
    const p = status.progress;
    return [h('div', { className: 'card' },
      h('h3', { textContent: p ? `Midiendo: ${p.plan}` : 'Preparando…' }),
      h('p', { className: 'muted', textContent: p ? `Ronda ${p.round} de ${p.rounds} · paso ${p.step} de ${p.total}. No uses el PC mientras tanto.` : '' }),
      h('progress', { max: p?.total || 1, value: p ? p.step - 1 : 0 }),
      button('Cancelar', async () => {
        await api.benchCancel();
        toast('Cancelando: se restaurarán tus ajustes al terminar el paso actual.');
      }, 'ghost'))];
  }

  const start = (kind, mode, question) => async () => {
    if (question && !confirm(question)) return;
    const run = api.benchStart(kind, mode);
    await show('measure');
    try {
      const report = await run;
      toast(report.stopped ? `${report.stopped} Tus ajustes se han restaurado.` : 'Medición terminada. Tus ajustes siguen como estaban.');
    } finally {
      await show('measure');
    }
  };
  const card = (title, text, ...buttons) => h('div', { className: 'card' },
    h('h3', { textContent: title }), h('p', { className: 'muted', textContent: text }), buttons.flat());
  const warn = 'Cierra juegos y programas pesados. Impulso cambiará ajustes mientras mide y los restaurará al terminar. ¿Empezar?';
  const gpuButtons = [
    button('Rápida (≈ 6 min)', start('gpu', 'quick', warn)),
    button('Exhaustiva (≈ 30 min)', start('gpu', 'full', warn), 'ghost'),
  ];
  gpuButtons.forEach((b) => { b.disabled = !state.isAdmin; });

  const last = status.last;
  const st = status.stability;
  const stable = (minutes) => async () => {
    const run = api.stability(minutes);
    await show('measure');
    try { await run; } finally { await show('measure'); }
  };
  return [
    await captureSection(),
    h('h2', { textContent: 'Pruebas de rendimiento' }),
    h('div', { className: 'grid' },
      card('Medir ahora', 'Mide la gráfica tal como está, sin cambiar nada.',
        button('Medir (≈ 1 min)', start('now', 'quick'))),
      card('Prueba de estabilidad', 'Carga continua con tus ajustes actuales; busca píxeles erróneos y reinicios del driver. Hazla tras cada cambio de overclock.',
        button('5 minutos', stable(5)), button('20 minutos', stable(20), 'ghost')),
      card('Comparar perfiles de gráfica', state.isAdmin ? 'Fábrica, Silencio, Eficiencia y Gaming.' : 'Requiere abrir Impulso como administrador.',
        gpuButtons),
      card('Comparar perfiles de Windows', 'Procesador y RAM. HAGS no se incluye porque requiere reiniciar.',
        button('Rápida (≈ 3 min)', start('windows', 'quick', warn)),
        button('Exhaustiva (≈ 15 min)', start('windows', 'full', warn), 'ghost'))),
    h('p', { className: 'muted', textContent: 'Carga sintética: sirve para comparar planes, no predice los FPS de un juego. Tu tarjeta puede no informar del consumo, así que no se miden vatios.' }),
    st && h('h2', { textContent: 'Estabilidad' }),
    st && h('div', { className: 'card' },
      h('div', { className: `big ${st.stable ? 'mejor' : 'peor'}`, textContent: st.stable ? 'Sin fallos' : (st.stopped || 'Inestable') }),
      h('p', { className: 'muted', textContent: `${Math.round(st.seconds / 60)} min · ${st.errors} fotogramas erróneos · ${st.resets} reinicios del driver · máximo ${st.maxTemp} °C` }),
      h('p', { className: 'muted', textContent: st.stable
        ? 'Superarla no lo garantiza todo: prueba también tus juegos.'
        : 'Baja el núcleo 15–25 MHz y la memoria 100–200 MHz, y repite.' })),
    last && h('h2', { textContent: `Último resultado · ${new Date(last.date).toLocaleString('es')}` }),
    last?.stopped && h('div', { className: 'warn', textContent: `${last.stopped} Resultado incompleto.` }),
    last && h('p', { className: 'muted', textContent: `Temperatura máxima: ${last.plans.map((p) => `${p.name} ${p.maxTemp ?? '–'} °C`).join(' · ')}` }),
    last && h('div', { className: 'grid' }, reportTable(last)),
    last && button('Exportar a CSV', async () => { if (await api.benchExport()) toast('Guardado.'); }, 'ghost'),
  ];
}

window.impulso.onProgress(() => {
  if (document.querySelector('nav [data-view=measure]').hasAttribute('aria-current')) show('measure');
});

const CAPTURE_METRICS = [['fps', 'FPS medio'], ['low1', '1 % bajo'], ['low01', '0,1 % bajo'], ['stutters', 'Tirones']];
let captureChoice = { pid: null, label: '' };

async function captureSection() {
  const { phase, history } = await api.captureStatus();
  const title = h('h2', { textContent: 'Medir en tu juego' });
  if (phase) {
    return [title, h('div', { className: 'card' },
      h('h3', { textContent: phase.waiting ? `Vuelve a tu juego: empieza en ${phase.waiting} s` : `Grabando ${phase.recording} segundos…` }),
      h('p', { className: 'muted', textContent: 'Juega la misma escena en cada captura para poder comparar.' }),
      button('Cancelar', () => api.captureCancel(), 'ghost'))];
  }

  const games = await api.captureProcesses();
  const select = h('select', { ariaLabel: 'Juego abierto' },
    games.map((g) => h('option', { value: String(g.pid), textContent: `${g.title.slice(0, 50)} (${g.name})` })));
  if (games.some((g) => g.pid === captureChoice.pid)) select.value = String(captureChoice.pid);
  const name = h('input', { type: 'text', placeholder: 'Nombre: antes, Gaming…', maxLength: 30,
    value: captureChoice.label, ariaLabel: 'Nombre de la captura' });
  const go = button('Capturar 60 s', async () => {
    captureChoice = { pid: Number(select.value), label: name.value };
    const result = await api.captureStart(captureChoice.pid, captureChoice.label);
    if (result) toast(`Captura lista: ${result.fps.toFixed(0)} FPS de media.`);
    await show('measure');
  });
  go.disabled = !state.isAdmin || !games.length;

  // La captura más antigua es la referencia.
  const base = history.at(-1);
  const change = (c, key) => {
    if (c === base || !base[key] || key === 'stutters') return '';
    const diff = ((c[key] - base[key]) / base[key]) * 100;
    return ` (${diff > 0 ? '+' : ''}${diff.toFixed(1)} %)`;
  };
  return [title,
    h('div', { className: 'card' },
      h('p', { className: 'muted', textContent: state.isAdmin
        ? 'Abre el juego, elígelo aquí y pulsa Capturar. Tendrás 15 segundos para volver a él.'
        : 'Requiere abrir Impulso como administrador.' }),
      select, name, go,
      button('Actualizar lista', () => show('measure'), 'ghost')),
    history.length > 0 && h('div', { className: 'card' },
      h('table', {},
        h('thead', {}, h('tr', {}, h('th', { textContent: 'Captura' }),
          CAPTURE_METRICS.map(([, label]) => h('th', { textContent: label })), h('th'))),
        h('tbody', {}, history.map((c) => h('tr', {},
          h('td', { textContent: `${c.label} · ${new Date(c.date).toLocaleTimeString('es')}${c === base ? ' (referencia)' : ''}` }),
          CAPTURE_METRICS.map(([key]) => h('td', { textContent: `${c[key].toFixed(0)}${change(c, key)}` })),
          h('td', {}, button('Borrar', async () => { await api.captureRemove(c.id); await show('measure'); }, 'link')))))),
      h('p', { className: 'muted', textContent: 'Diferencias menores del 3 % suelen ser variación normal entre partidas.' }))];
}
