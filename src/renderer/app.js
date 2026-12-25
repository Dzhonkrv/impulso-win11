'use strict';
const api = window.impulso;
const view = document.getElementById('view');
let state;
let current = 'home';
let timer;
let toastTimer;

// Crea elementos sin usar innerHTML.
function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
}

async function guard(fn) {
  try { return await fn(); } catch (e) { toast(e.message); }
}

const button = (text, onclick, className = 'primary') =>
  h('button', { className, textContent: text, onclick: () => guard(onclick) });

const stat = (title, value, detail) =>
  h('div', { className: 'card' }, h('h3', { textContent: title }),
    h('div', { className: 'big', textContent: value }), h('p', { className: 'muted', textContent: detail }));

const gb = (bytes) => (bytes / 1024 ** 3).toFixed(1);

// Cada pestaña agrupa varias pantallas.
const GROUPS = {
  home: [['home', 'Resumen'], ['history', 'Historial'], ['diary', 'Diario'], ['startup', 'Arranque']],
  optimize: [['optimize', 'Ajustes'], ['profiles', 'Perfiles'], ['clean', 'Limpiar'], ['eco', 'Ahorro'], ['bios', 'BIOS']],
  games: [['games', 'Juegos']],
  gpu: [['gpu', 'Ajustar'], ['lab', 'Laboratorio'], ['tools', 'Herramientas']],
  measure: [['measure', 'Pruebas'], ['duel', 'Duelo']],
};

const views = {
  history: () => historyView(),
  diary: () => diaryView(),
  startup: () => startupView(),
  games: () => gamesView(),
  duel: () => duelView(),
  eco: () => ecoView(),
  tools: () => toolsView(),
  lab: () => labView(),
  bios: () => biosView(),
  clean: () => cleanView(),
  measure: () => measureView(),
  async home() {
    state = await api.state();
    const g = state.gpu;
    const temp = h('div');
    const fill = (info) => temp.replaceChildren(stat('Gráfica',
      info.available ? `${info.temp ?? '–'} °C` : 'No disponible',
      info.available ? `${info.name} · ventilador ${info.fan ?? '–'}\u00a0%` : info.reason));
    fill(g);
    timer = setInterval(() => guard(async () => fill(await api.gpuInfo())), 3000);

    const health = h('div', { className: 'grid' }, h('p', { className: 'muted', textContent: 'Revisando memoria y errores…' }));
    api.health().then((data) => health.replaceChildren(...healthCards(data)))
      .catch(() => health.replaceChildren(h('p', { className: 'muted', textContent: 'No se pudo revisar el equipo.' })));

    return [
      h('div', { className: 'grid' },
        temp,
        stat('Memoria', `${gb(state.ramTotal - state.ramFree)} GB`, `en uso de ${gb(state.ramTotal)} GB`),
        stat('Procesador', state.cpu.split(' with ')[0], 'Tu CPU')),
      ...checkupSection(),
      h('h2', { textContent: 'Salud del equipo' }),
      health,
      h('h2', { textContent: 'Accesos rápidos' }),
      h('div', { className: 'grid' },
        h('div', { className: 'card' }, h('h3', { textContent: 'Liberar espacio y arranque' }),
          h('p', { className: 'muted', textContent: 'Limpia cachés y decide qué se abre con Windows.' }),
          button('Ir a Limpiar', () => show('clean'))),
        h('div', { className: 'card' }, h('h3', { textContent: '¿Es estable tu gráfica?' }),
          h('p', { className: 'muted', textContent: 'Prueba de carga que busca fallos.' }),
          button('Ir a Medir', () => show('measure'), 'ghost'))),
    ];
  },

  async optimize() {
    const [list, explain] = await Promise.all([api.tweaks(), api.explain()]);
    const categories = [...new Set(list.map((t) => t.category))];
    return [impactLegend(), categories.flatMap((category) => [
      h('h2', { textContent: category }),
      h('div', { className: 'card' }, list.filter((t) => t.category === category).map((t) => {
        const locked = t.admin && !state.isAdmin;
        const box = h('input', { type: 'checkbox', checked: t.active, disabled: locked,
          ariaLabel: t.title });
        // El plan equilibrado solo se activa: para salir de él se elige otro plan.
        if (t.id === 'power-balanced' && t.active) box.disabled = true;
        box.onchange = async () => {
          box.disabled = true;
          await guard(async () => {
            const { note } = await api.setTweak(t.id, box.checked);
            toast([`${t.title}: ${box.checked ? 'activado' : 'deshecho'}.`, note].filter(Boolean).join(' '));
          });
          await show('optimize');
        };
        return h('div', { className: 'row' },
          h('div', {}, h('h3', { textContent: t.title }),
            h('p', { className: 'muted', textContent: t.desc + (locked ? ' Requiere administrador.' : '') }),
            explainBox(explain[t.id])),
          box);
      })),
    ])];
  },

  async profiles() {
    const [{ windows, sources, gpu: cards }, tweaks] = await Promise.all([api.profiles(), api.tweaks()]);
    const titles = Object.fromEntries(tweaks.map((t) => [t.id, t.title]));
    return [
      h('h2', { textContent: 'Elige tu perfil' }),
      h('p', { className: 'muted', textContent: 'Selección de Impulso basada en las fuentes enlazadas. Cada ajuste se puede deshacer en Optimizar.' }),
      totalProfiles(windows.filter((p) => p.total), titles),
      h('h2', { textContent: 'Perfiles por uso' }),
      h('div', { className: 'grid' }, windows.filter((p) => !p.total).map((p) => h('div', { className: 'card' },
        h('h3', { textContent: `${p.icon} ${p.name}` }),
        h('p', { className: 'muted', textContent: p.desc }),
        h('ul', { className: 'muted' }, p.tweaks.map((id) => h('li', { textContent: titles[id] }))),
        h('p', { className: 'muted', textContent: `Gráfica sugerida: ${cards.find((g) => g.id === p.gpu).name} (se aplica en Gráfica).` }),
        p.sources.map((s) => button(sources[s].title, () => api.open(s), 'link')),
        button('Aplicar', async () => {
          const names = p.tweaks.map((id) => `• ${titles[id]}`).join('\n');
          if (!confirm(`Se aplicará:\n${names}`)) return;
          const result = await api.applyProfile(p.id);
          const done = result.total - result.failed.length;
          const errors = result.failed.map((f) => `${titles[f.id]}: ${f.message}`).join('. ');
          toast([`${done} de ${result.total} aplicados.`, errors, result.note].filter(Boolean).join(' '));
        })))),
    ];
  },

  async gpu() {
    const [info, { gpu: presets, sources }] = await Promise.all([api.gpuInfo(), api.profiles()]);
    if (!info.available) return [h('div', { className: 'warn', textContent: info.reason })];
    const locked = !state.isAdmin;
    const inputs = {};

    const slider = (key, label, value, min, max, unit) => {
      const out = h('span', { textContent: `${value} ${unit}` });
      const input = h('input', { type: 'range', min, max, value, step: 1, disabled: locked, ariaLabel: label });
      input.oninput = () => { out.textContent = `${input.value} ${unit}`; input.dataset.touched = '1'; };
      inputs[key] = input;
      return h('div', { className: 'slider' }, h('label', {}, h('span', { textContent: label }), out), input);
    };

    const manual = h('input', { type: 'checkbox', checked: info.manualFan, disabled: locked,
      ariaLabel: 'Ventilador manual' });
    const [fanMin, fanMax] = info.fanRange;
    const fan = info.fans > 0 && [
      h('div', { className: 'row' }, h('div', {}, h('h3', { textContent: 'Ventilador manual' }),
        h('p', { className: 'muted', textContent: 'Vuelve a automático a los 80 °C o al cerrar Impulso.' })), manual),
      slider('fanPct', 'Velocidad del ventilador', Math.max(fanMin, info.fan ?? fanMin), fanMin, fanMax, '%'),
    ];

    const apply = button('Aplicar cambios', async () => {
      // Solo se envía lo que el usuario movió.
      const value = (key) => (inputs[key]?.dataset.touched ? Number(inputs[key].value) : null);
      let fanPct = null;
      if (manual.checked) fanPct = Number(inputs.fanPct.value);
      else if (info.manualFan) fanPct = 'auto';
      let clockCap = value('clockCap');
      if (clockCap !== null && clockCap >= info.maxCoreClock) clockCap = 'none';
      await api.gpuApply({ powerW: value('powerW'), coreOffset: value('coreOffset'),
        memOffset: value('memOffset'), clockCap, fanPct });
      toast('Cambios aplicados. Si ves fallos gráficos o cuelgues, pulsa "Volver a fábrica".');
      await show('gpu');
    });
    apply.disabled = locked;
    const reset = button('Volver a fábrica', async () => {
      await api.gpuReset();
      toast('Gráfica en valores de fábrica.');
      await show('gpu');
    }, 'ghost');
    reset.disabled = locked;

    return [
      locked && h('div', { className: 'warn', textContent: 'Para cambiar la gráfica, pulsa "Abrir como administrador" arriba.' }),
      h('div', { className: 'warn', textContent: 'El overclock puede causar cuelgues o fallos gráficos. Sube poco a poco y prueba con un juego o benchmark. Los offsets se pierden al reiniciar el PC.' }),
      h('h2', { textContent: info.name }),
      h('div', { className: 'card' },
        h('p', { className: 'muted', textContent: `${info.temp ?? '–'} °C · núcleo ${info.coreClock ?? '–'} MHz · memoria ${info.memClock ?? '–'} MHz` }),
        sliderHelp(),
        info.power && slider('powerW', 'Límite de potencia', info.power.value, info.power.min, info.power.max, 'W'),
        info.core && slider('coreOffset', 'Offset de núcleo', info.core.value, info.core.min, info.core.max, 'MHz'),
        info.mem && slider('memOffset', 'Offset de memoria', info.mem.value, info.mem.min, info.mem.max, 'MHz'),
        info.maxCoreClock && slider('clockCap', 'Tope de frecuencia del núcleo', info.clockCap ?? info.maxCoreClock, info.capMin, info.maxCoreClock, 'MHz'),
        info.maxCoreClock && h('p', { className: 'muted', textContent: 'En el máximo no hay tope. Bajarlo reduce temperatura y ruido, con algo menos de FPS.' }),
        fan, apply, reset),
      await gpuExtras(info, inputs, manual, locked),
      h('h2', { textContent: 'Configuraciones recomendadas' }),
      h('div', { className: 'grid' }, presets.map((p) => {
        const use = button('Usar', async () => {
          if (p.verify && !confirm('Overclock fuerte: se probará 5 minutos sin que uses el PC. Si falla, se deshace. Puede haber un cuelgue; en ese caso reinicia y todo vuelve a la normalidad. ¿Continuar?')) return;
          if (p.verify) toast('Probando 5 minutos. No uses el PC.');
          const { stability } = await api.gpuProfile(p.id);
          toast(stability ? ultraMessage(stability) : `Perfil "${p.name}" aplicado.`);
          await show('gpu');
        });
        use.disabled = locked;
        return h('div', { className: 'card' },
          h('h3', { textContent: `${p.icon} ${p.name}` }),
          h('p', { className: 'muted', textContent: p.desc }),
          h('p', { className: 'muted', textContent: `Potencia ${p.powerPct === 'max' ? 'máxima' : `${p.powerPct * 100} %`} · núcleo +${p.coreOffset} · memoria +${p.memOffset}` }),
          use);
      })),
      h('p', { className: 'muted', textContent: 'Puntos de partida conservadores, no probados en tu tarjeta concreta. Método y referencias:' }),
      ['ocGuide', 'ocGuide2', 'ocStability', 'ocNet', 'hwbot', 'ocinside', 'nvml'].map((s) => button(sources[s].title, () => api.open(s), 'link')),
    ];
  },
};

async function show(name) {
  current = name;
  clearInterval(timer);
  const [group, screens] = Object.entries(GROUPS).find(([, list]) => list.some(([id]) => id === name));
  for (const b of document.querySelectorAll('nav button')) {
    b.toggleAttribute('aria-current', b.dataset.group === group);
  }
  document.getElementById('sub').replaceChildren(...(screens.length > 1 ? screens.map(([id, label]) =>
    h('button', { className: id === name ? 'primary' : 'ghost', textContent: label, onclick: () => show(id) })) : []));
  await guard(async () => {
    const content = await views[name]();
    if (current !== name) return;
    const scroll = view.dataset.view === name ? window.scrollY : 0;
    view.dataset.view = name;
    view.replaceChildren(...content.flat().filter(Boolean));
    window.scrollTo(0, scroll);
  });
}

guard(async () => {
  state = await api.state();
  document.getElementById('hello').textContent = `Hola, ${state.user}`;
  const admin = document.getElementById('admin');
  admin.hidden = state.isAdmin;
  admin.onclick = () => guard(() => api.elevate());
  for (const b of document.querySelectorAll('nav button')) b.onclick = () => show(GROUPS[b.dataset.group][0][0]);
  await show('home');
});
