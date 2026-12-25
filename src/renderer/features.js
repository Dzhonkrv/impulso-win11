'use strict';
// Pantallas de la 1.4. Usa h, button, toast, show y line.
const dot = (level) => h('span', { className: `dot ${level}` });
const day = (date) => new Date(date).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
const GPU_CHOICES = [['gaming', 'Gaming'], ['efficient', 'Eficiencia'], ['quiet', 'Silencio'], ['stock', 'Fábrica']];
const choose = (label, options, value) => {
  const el = h('select', { ariaLabel: label }, options.map(([v, t]) => h('option', { value: v, textContent: t })));
  if (value) el.value = value;
  return el;
};

function checkupSection() {
  const box = h('div', { className: 'card' }, h('p', { className: 'muted', textContent: 'Revisando tu PC…' }));
  const go = {
    bios: ['Ver cómo', () => show('bios')], display: ['Abrir ajuste', () => api.open('display')],
    gpu: ['Ir a Gráfica', () => show('gpu')], clean: ['Liberar', () => show('clean')],
  };
  api.checkup().then((items) => box.replaceChildren(...items.map((i) => h('div', { className: 'row' },
    h('div', {}, h('h3', {}, dot(i.level), i.title), h('p', { className: 'muted', textContent: i.detail })),
    i.action ? button(go[i.action][0], go[i.action][1], 'ghost') : h('span')))))
    .catch((e) => box.replaceChildren(h('p', { className: 'muted', textContent: `No se pudo revisar: ${e.message}` })));
  return [h('h2', { textContent: 'Revisión del PC' }), box];
}

async function historyView() {
  const entries = await api.historyList();
  const NOTES = { undone: 'Deshecho', final: 'No se puede deshacer', expired: 'El reinicio ya lo deshizo' };
  const all = button('Deshacer todo', async () => {
    if (!confirm('Se desharán todos los cambios que aún se pueden deshacer, del más nuevo al más antiguo. ¿Continuar?')) return;
    const { done, failed } = await api.historyUndoAll();
    toast([`${done} cambio(s) deshecho(s).`, ...failed.map((f) => `${f.title}: ${f.message}`)].join(' '));
    await show('history');
  });
  all.disabled = !entries.some((e) => e.state === 'ready');
  return [
    h('h2', { textContent: 'Historial de cambios' }),
    h('div', { className: 'card' },
      entries.length ? entries.map((e) => line(e.title, [day(e.date), NOTES[e.state]].filter(Boolean).join(' · '),
        e.state === 'ready' ? button('Deshacer', async () => { await api.historyUndo(e.id); toast('Deshecho.'); await show('history'); }, 'ghost') : h('span')))
        : h('p', { className: 'muted', textContent: 'Aquí aparecerá cada cambio que hagas con Impulso.' }),
      all),
  ];
}

function trend(values) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'chart');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  const poly = document.createElementNS(NS, 'polyline');
  poly.setAttribute('vector-effect', 'non-scaling-stroke');
  const max = Math.max(...values) * 1.05;
  const min = Math.min(...values) * 0.9;
  poly.setAttribute('points', values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${100 - ((v - min) / (max - min)) * 100}`).join(' '));
  svg.append(poly);
  return svg;
}

async function diaryView() {
  const { entries, result, due } = await api.diaryList();
  const run = button('Hacer la prueba (≈ 1 min)', async () => {
    run.disabled = true;
    toast('Midiendo. No uses el PC durante un minuto.');
    try { await api.diaryRun(); } finally { await show('diary'); }
  });
  let verdict = null;
  if (result?.status === 'poco') verdict = ['aviso', `Faltan ${result.missing} prueba(s) con los mismos ajustes para comparar.`];
  else if (result?.status === 'peor') verdict = ['mal', `Rindes un ${-result.change} % menos que antes.${result.driverChanged ? ' Coincide con un cambio de driver (no prueba que sea la causa).' : ''}`];
  else if (result) verdict = ['bien', 'Rindes como siempre.'];
  return [
    h('h2', { textContent: 'Diario del PC' }),
    due && h('div', { className: 'warn', textContent: 'Toca la prueba de esta semana.' }),
    h('div', { className: 'card' },
      h('p', { className: 'muted', textContent: 'Una prueba corta de la gráfica, siempre igual. Hazla con el PC sin otros programas pesados.' }),
      entries.length > 1 && trend(entries.map((e) => e.fps)),
      verdict && h('p', {}, dot(verdict[0]), verdict[1]),
      run),
    entries.length > 0 && h('div', { className: 'card' }, [...entries].reverse().slice(0, 10).map((e) =>
      line(`${e.fps.toFixed(0)} FPS`, `${day(e.date)} · driver ${e.driver || 'desconocido'}`, h('span')))),
  ];
}

async function startupView() {
  const boot = await api.bootGet();
  const locked = !state.isAdmin || !boot.packaged;
  const save = async (changes) => { await guard(() => api.bootSet(changes)); await show('startup'); };
  const profile = choose('Perfil al arrancar', GPU_CHOICES.slice(0, 3), boot.gpu);
  profile.onchange = () => save({ gpu: profile.value });
  return [
    h('h2', { textContent: 'Bandeja y arranque' }),
    h('div', { className: 'card' },
      line('Seguir junto al reloj al cerrar', 'La ventana se oculta y Impulso sigue activo. Se sale desde el icono.',
        toggle('Seguir en la bandeja', boot.tray, false, (on) => save({ tray: on }))),
      line('Abrir Impulso con Windows', locked
        ? 'Requiere el .exe abierto como administrador.'
        : 'Copia Impulso en Archivos de programa y crea una tarea con permisos de administrador. Al apagarlo se quita la tarea; la copia se borra si no la estás usando.',
        toggle('Abrir con Windows', boot.autostart, locked, (on) => save({ autostart: on }))),
      line('Volver a aplicar mi perfil de gráfica', 'Si hubo un cuelgue o un reinicio del driver, no lo aplica y se apaga.',
        toggle('Reaplicar perfil', boot.reapply, !boot.autostart, (on) => save({ reapply: on }))),
      profile),
    h('p', { className: 'muted', textContent: 'El icono junto al reloj tiene un menú rápido: Gaming, Silencio, ahorro y fábrica.' }),
  ];
}

async function autoSection() {
  const [{ rules, active, error }, curves] = await Promise.all([api.autoList(), api.curves()]);
  const curveChoices = [['off', 'Ventilador automático'], ...Object.entries(curves).map(([id, c]) => [id, `Curva ${c.name}`])];
  return [
    h('h2', { textContent: 'Perfil automático por juego' }),
    !state.isAdmin && h('div', { className: 'warn', textContent: 'Para que se aplique solo, abre Impulso como administrador y déjalo abierto.' }),
    error && h('div', { className: 'warn', textContent: `No se pudo aplicar: ${error}` }),
    h('div', { className: 'card' },
      h('p', { className: 'muted', textContent: 'Aplica el perfil al abrir el juego y deja la gráfica como estaba al cerrarlo.' }),
      rules.map((r) => {
        const gpuPick = choose('Perfil', GPU_CHOICES, r.gpu);
        const curvePick = choose('Curva', curveChoices, r.curve);
        const save = async () => { await api.autoSave({ exe: r.exe, gpu: gpuPick.value, curve: curvePick.value }); toast('Guardado.'); };
        gpuPick.onchange = () => guard(save);
        curvePick.onchange = () => guard(save);
        return line(r.exe, active === r.exe ? 'Aplicado ahora' : (r.enabled ? 'Esperando a que se abra' : 'Apagado'),
          h('div', {}, gpuPick, curvePick,
            toggle(`Activar ${r.exe}`, r.enabled, false, async (on) => { await guard(() => api.autoToggle(r.exe, on)); await show('games'); }),
            button('Quitar', async () => { await api.autoRemove(r.exe); await show('games'); }, 'link')));
      }),
      button('Añadir juego', async () => { await api.autoAdd(); await show('games'); })),
  ];
}

const gamesView = async () => [await autoSection(), await gamesSection()];

let duelChoice = { pid: null, a: 'gaming', b: 'stock' };

async function duelView() {
  const status = await api.duelStatus();
  const title = h('h2', { textContent: 'Duelo de perfiles' });
  if (status.running) {
    const { phase } = await api.captureStatus();
    return [title, h('div', { className: 'card' },
      h('h3', { textContent: `Captura ${status.step} de 6` }),
      h('p', { className: 'muted', textContent: phase?.waiting ? `Vuelve a tu juego: empieza en ${phase.waiting} s` : 'Grabando 30 segundos. Repite la misma escena.' }),
      h('progress', { max: 6, value: status.step - 1 }),
      button('Cancelar', () => api.duelCancel(), 'ghost'))];
  }
  const games = await api.captureProcesses();
  const game = choose('Juego abierto', games.map((g) => [String(g.pid), `${g.title.slice(0, 50)} (${g.name})`]),
    games.some((g) => g.pid === duelChoice.pid) ? String(duelChoice.pid) : null);
  const a = choose('Primer perfil', GPU_CHOICES, duelChoice.a);
  const b = choose('Segundo perfil', GPU_CHOICES, duelChoice.b);
  const go = button('Empezar duelo (≈ 5 min)', async () => {
    duelChoice = { pid: Number(game.value), a: a.value, b: b.value };
    const run = api.duelStart(duelChoice.pid, a.value, b.value);
    await show('duel');
    try { await run; } finally { await show('duel'); }
  });
  go.disabled = !state.isAdmin || !games.length;
  const r = status.last;
  const side = (key, data) => line(data.name, `${data.fps.toFixed(0)} FPS · 1 % bajo: ${data.low1.toFixed(0)}`,
    h('span', { className: r.winner === key ? 'mejor' : 'muted', textContent: r.winner === key ? 'Gana' : '' }));
  return [title,
    h('div', { className: 'card' },
      h('p', { className: 'muted', textContent: state.isAdmin
        ? 'Alterna dos perfiles en seis capturas de 30 s (tres por perfil). Tienes 15 s para volver al juego antes de cada una.'
        : 'Requiere abrir Impulso como administrador.' }),
      game, a, b, go, button('Actualizar lista', () => show('duel'), 'ghost')),
    status.error && h('div', { className: 'warn', textContent: status.error }),
    r && h('div', { className: 'card' }, side('A', r.a), side('B', r.b),
      h('p', { textContent: r.winner ? `Diferencia: ${r.fps.change > 0 ? '+' : ''}${r.fps.change} % de FPS del segundo frente al primero.` : 'Empate: la diferencia cabe en el margen de error.' }))];
}
