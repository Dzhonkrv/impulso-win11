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
