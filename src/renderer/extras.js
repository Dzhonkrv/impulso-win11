'use strict';
// Secciones de juegos, limpieza, apps de inicio, salud y extras de gráfica.
const mb = (bytes) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${(bytes / 1024 ** 2).toFixed(0)} MB`);

function toggle(label, checked, locked, onchange) {
  const box = h('input', { type: 'checkbox', checked, disabled: locked, ariaLabel: label });
  box.onchange = async () => { box.disabled = true; await onchange(box.checked); };
  return box;
}

const line = (title, detail, control) => h('div', { className: 'row' },
  h('div', {}, h('h3', { textContent: title }), h('p', { className: 'muted', textContent: detail })), control);

function healthCards({ ram, whea, resets }) {
  let advice = 'Funciona a su velocidad declarada.';
  if (ram.belowRated) advice = `Admite ${ram.rated} MT/s: activa el perfil XMP/EXPO en la BIOS.`;
  else if (ram.running <= 2400) advice = 'Es la velocidad base de DDR4. Si la etiqueta de tu kit dice 3000 o más, activa XMP/DOCP en la BIOS.';
  else if (ram.singleChannel) advice = 'Un solo módulo: con dos ganarías rendimiento, sobre todo en la gráfica integrada.';
  return [
    h('div', { className: 'card' }, h('h3', { textContent: 'Velocidad de la RAM' }),
      h('div', { className: 'big', textContent: `${ram.running} MT/s` }),
      h('p', { className: 'muted', textContent: `${ram.gb} GB en ${ram.modules} módulo(s). ${advice}` }),
      button('Guía de RAM', () => api.open('ramGuide'), 'link')),
    h('div', { className: 'card' }, h('h3', { textContent: 'Errores en los últimos 7 días' }),
      h('div', { className: `big ${whea || resets ? 'peor' : 'mejor'}`, textContent: String(whea + resets) }),
      h('p', { className: 'muted', textContent: `${whea} de hardware (WHEA) y ${resets} reinicios del driver gráfico. ${whea || resets ? 'Si tienes overclock, redúcelo.' : 'Nada que revisar.'}` })),
  ];
}

async function gamesSection() {
  const games = await api.gamesList();
  return [
    h('h2', { textContent: 'Tus juegos y la gráfica dedicada' }),
    h('div', { className: 'card' },
      h('p', { className: 'muted', textContent: 'Obliga a un juego a usar la RTX en lugar de la gráfica integrada.' }),
      games.map((g) => line(g.name, `${g.dedicated ? 'Usa la gráfica dedicada' : 'Usa la integrada'} · ${g.path}`,
        button('Quitar', async () => { await api.gamesRemove(g.path); await show('optimize'); }, 'ghost'))),
      button('Añadir juego', async () => { if (await api.gamesAdd()) await show('optimize'); })),
  ];
}

async function cleanView() {
  const [targets, apps] = await Promise.all([api.cleanList(), api.startupList()]);
  const chosen = new Set(['temp']);
  const boxes = targets.map((t) => {
    const box = h('input', { type: 'checkbox', checked: chosen.has(t.id), ariaLabel: t.name });
    box.onchange = () => (box.checked ? chosen.add(t.id) : chosen.delete(t.id));
    return line(`${t.name} · ${mb(t.bytes)}`, `${t.desc} ${t.files} elemento(s).`, box);
  });
  return [
    h('h2', { textContent: 'Liberar espacio' }),
    h('div', { className: 'card' }, boxes, button('Borrar lo marcado', async () => {
      const list = targets.filter((t) => chosen.has(t.id));
      if (!list.length) return toast('No has marcado nada.');
      if (!confirm(`Se borrará: ${list.map((t) => `${t.name} (${mb(t.bytes)})`).join(', ')}. No se puede recuperar. ¿Continuar?`)) return;
      const done = await api.cleanRun(list.map((t) => t.id));
      toast(`Borrados ${done.files} elementos (${mb(done.bytes)}). Lo que estaba en uso se conserva.`);
      await show('clean');
    })),
    h('h2', { textContent: 'Apps de inicio' }),
    h('div', { className: 'card' }, apps.length ? apps.map((a) => {
      const locked = a.admin && !state.isAdmin;
      return line(a.name, a.command + (locked ? ' · Requiere administrador.' : ''),
        toggle(a.name, a.enabled, locked, async (on) => {
          await guard(async () => {
            await api.startupSet(a.id, on);
            toast(`${a.name}: ${on ? 'se abrirá' : 'ya no se abrirá'} al iniciar Windows.`);
          });
          await show('clean');
        }));
    }) : h('p', { className: 'muted', textContent: 'No hay apps de inicio.' })),
  ];
}

const SVG = 'http://www.w3.org/2000/svg';
const history = [];

function chart(label, unit, key, max) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'chart');
  svg.setAttribute('viewBox', '0 0 118 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  const poly = document.createElementNS(SVG, 'polyline');
  poly.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(poly);
  const value = h('h3');
  const draw = () => {
    poly.setAttribute('points', history.map((s, i) => `${i * 2},${100 - Math.min(100, ((s[key] || 0) / max) * 100)}`).join(' '));
    value.textContent = `${label}: ${history.at(-1)?.[key] ?? '–'} ${unit}`;
  };
  return { el: h('div', { className: 'card' }, value, svg), draw };
}

async function gpuExtras(info, inputs, manual, locked) {
  const [mine, curve] = await Promise.all([api.myList(), api.curveGet()]);
  const charts = [
    chart('Temperatura', '°C', 'temp', 100),
    chart('Núcleo', 'MHz', 'coreClock', info.maxCoreClock || 2500),
    chart('Ventilador', '%', 'fan', 100),
  ];
  const sample = (data) => {
    history.push({ temp: data.temp, coreClock: data.coreClock, fan: data.fan });
    if (history.length > 60) history.shift();
    charts.forEach((c) => c.draw());
  };
  sample(info);
  timer = setInterval(() => guard(async () => sample(await api.gpuInfo())), 2000);

  const select = h('select', { ariaLabel: 'Curva de ventilador', disabled: locked },
    [['off', 'Automática del fabricante'], ['quiet', 'Silenciosa'], ['normal', 'Normal'], ['cool', 'Fresca']]
      .map(([value, textContent]) => h('option', { value, textContent })));
  select.value = curve || 'off';
  select.onchange = () => guard(async () => {
    await api.curveSet(select.value);
    toast(select.value === 'off' ? 'Ventilador en automático.' : 'Curva activada mientras Impulso esté abierto.');
    await show('gpu');
  });

  const name = h('input', { type: 'text', placeholder: 'Nombre del perfil', maxLength: 30, ariaLabel: 'Nombre del perfil' });
  const save = button('Guardar lo que ves', async () => {
    const settings = Object.fromEntries(['powerW', 'coreOffset', 'memOffset', 'clockCap']
      .filter((k) => inputs[k]).map((k) => [k, Number(inputs[k].value)]));
    if (settings.clockCap >= info.maxCoreClock) settings.clockCap = 'none';
    settings.fanPct = manual.checked ? Number(inputs.fanPct.value) : 'auto';
    await api.mySave(name.value, settings);
    await show('gpu');
  });

  return [
    h('h2', { textContent: 'Monitor en vivo' }),
    h('div', { className: 'grid' }, charts.map((c) => c.el)),
    info.fans > 0 && h('h2', { textContent: 'Curva de ventilador' }),
    info.fans > 0 && h('div', { className: 'card' },
      h('p', { className: 'muted', textContent: 'Ajusta la velocidad según la temperatura y llega al 100 % a 80 °C. Funciona solo con Impulso abierto.' }), select),
    h('h2', { textContent: 'Mis perfiles' }),
    h('div', { className: 'card' },
      mine.map((p) => line(p.name, Object.entries(p.settings).map(([k, v]) => `${({ powerW: 'potencia', coreOffset: 'núcleo', memOffset: 'memoria', clockCap: 'tope', fanPct: 'ventilador' })[k]} ${v === 'none' ? 'sin tope' : v === 'auto' ? 'automático' : v}`).join(' · '),
        h('div', {},
          Object.assign(button('Usar', async () => { await api.myApply(p.name); toast(`Perfil "${p.name}" aplicado.`); await show('gpu'); }), { disabled: locked }),
          button('Borrar', async () => { if (confirm(`¿Borrar el perfil "${p.name}"?`)) { await api.myRemove(p.name); await show('gpu'); } }, 'ghost')))),
      name, save),
  ];
}
