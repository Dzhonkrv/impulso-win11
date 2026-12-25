'use strict';
// Explicaciones, perfiles totales, curvas de ventilador y guía de BIOS.
const IMPACT = { bajo: 'Se nota poco', medio: 'Se puede notar', alto: 'Cambio fuerte' };

const badge = (level, text) => h('span', { className: `badge ${level}`, textContent: text });

const impactLegend = () => h('div', { className: 'card' },
  h('h3', { textContent: 'Cómo leer cada ajuste' }),
  h('p', { className: 'muted', textContent: 'Pulsa "¿Qué hace?" para ver qué cambia, qué ganas y qué pierdes.' }),
  Object.entries(IMPACT).map(([level, text]) => badge(level, text)));

function explainBox(info) {
  return h('details', {},
    h('summary', {}, '¿Qué hace? ', badge(info.impact, IMPACT[info.impact])),
    h('p', { textContent: info.what }),
    h('p', { className: 'pro', textContent: `✔ Ganas: ${info.gain}` }),
    h('p', { className: 'con', textContent: `✖ Pierdes: ${info.cost}` }));
}

const helpRow = (title, what, gain, cost) => h('div', {},
  h('h3', { textContent: title }), h('p', { className: 'muted', textContent: what }),
  h('p', { className: 'muted pro', textContent: `✔ ${gain}` }), h('p', { className: 'muted con', textContent: `✖ ${cost}` }));

const sliderHelp = () => h('details', {},
  h('summary', { textContent: '¿Qué significa cada control?' }),
  helpRow('Límite de potencia', 'Cuánta electricidad puede usar la gráfica.', 'Más alto: sostiene mejor los FPS.', 'Más calor y consumo.'),
  helpRow('Offset de núcleo', 'Sube o baja la velocidad del chip gráfico.', 'Más FPS.', 'Demasiado provoca cuelgues.'),
  helpRow('Offset de memoria', 'Sube o baja la velocidad de la memoria de vídeo.', 'Ayuda en resoluciones altas.', 'Demasiado causa puntos o rayas en pantalla.'),
  helpRow('Tope de frecuencia', 'Velocidad máxima que puede alcanzar el chip.', 'Menos calor y ruido.', 'Algo menos de FPS.'),
  helpRow('Ventilador', 'Velocidad de giro en porcentaje.', 'Más alto: gráfica más fría.', 'Más ruido.'));

const ultraMessage = (s) => (s.stable
  ? `Ultra aplicado: superó la prueba (${s.maxTemp} °C de máxima).`
  : `No superó la prueba (${s.errors} fallos, ${s.resets} reinicios${s.stopped ? `, ${s.stopped}` : ''}). Se restauraron tus valores.`);

function totalProfiles(profiles, titles) {
  return h('div', { className: 'grid' }, profiles.map((p) => {
    const ultra = p.id === 'ultra';
    const apply = button(ultra ? 'Activar Ultra' : 'Activar Full', async () => {
      const warning = ultra
        ? 'ULTRA EXTREMA\n\nMás calor, ruido y consumo. La gráfica hará overclock fuerte y una prueba de 5 minutos; si falla, vuelve atrás. Puede colgarse el PC: al reiniciar, la gráfica vuelve a la normalidad.\n\nCierra tus programas y no uses el PC. ¿Continuar?'
        : `Se aplicarán ${p.tweaks.length} ajustes de Windows, el perfil de gráfica para juegos y su curva de ventilador. ¿Continuar?`;
      if (!confirm(warning)) return;
      apply.disabled = true;
      const result = await api.applyProfile(p.id);
      let message = `${result.total - result.failed.length} de ${result.total} ajustes aplicados.`;
      if (result.failed.length) message += ` Sin aplicar: ${result.failed.map((f) => titles[f.id]).join(', ')}.`;
      if (ultra) toast(`${message} Probando la gráfica 5 minutos, no uses el PC.`);
      try {
        const { stability } = await api.profileGpu(p.id);
        toast(`${message} ${stability ? ultraMessage(stability) : 'Gráfica y ventilador configurados.'} Reinicia para completar.`);
      } finally {
        apply.disabled = false;
      }
    });
    apply.disabled = !state.isAdmin;
    return h('div', { className: `card ${ultra ? 'ultra' : ''}` },
      h('h3', { textContent: `${p.icon} ${p.name}` }),
      h('p', { className: 'muted', textContent: p.desc }),
      h('p', { className: 'muted', textContent: state.isAdmin ? `Incluye ${p.tweaks.length} ajustes de Windows, gráfica y ventilador.` : 'Requiere abrir Impulso como administrador.' }),
      h('details', {}, h('summary', { textContent: 'Ver todo lo que cambia' }),
        h('ul', { className: 'muted' }, p.tweaks.map((id) => h('li', { textContent: titles[id] })))),
      apply,
      button('Deshacer', async () => {
        const { done, failed } = await api.undoProfile(p.id);
        toast(`${done.length} ajustes deshechos.${failed.length ? ` ${failed.length} no se pudieron deshacer.` : ''}${state.isAdmin ? ' Gráfica en fábrica.' : ''}`);
      }, 'ghost'),
      button('Guía de BIOS', () => show('bios'), 'ghost'));
  }));
}

// --- Curvas de ventilador ---
function curveChart(curves, selected) {
  const el = (tag, attrs, text) => {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text) node.textContent = text;
    return node;
  };
  const x = (t) => 40 + ((t - 30) / 60) * 540;
  const y = (p) => 260 - (p / 100) * 240;
  const svg = el('svg', { class: 'curves', viewBox: '0 0 600 295', role: 'img', 'aria-label': 'Gráfica de curvas de ventilador' });
  for (let p = 0; p <= 100; p += 25) {
    svg.append(el('line', { x1: 40, x2: 580, y1: y(p), y2: y(p), stroke: '#e5e1ee' }), el('text', { x: 6, y: y(p) + 4 }, `${p}%`));
  }
  for (let t = 30; t <= 90; t += 10) svg.append(el('text', { x: x(t) - 10, y: 278 }, `${t}°`));
  svg.append(el('text', { x: 250, y: 293 }, 'Temperatura de la gráfica'));
  // La curva elegida se dibuja la última y más gruesa.
  Object.entries(curves).sort(([a]) => (a === selected ? 1 : -1)).forEach(([id, c]) => {
    const points = [[30, c.points[0][1]], ...c.points, [90, 100]];
    svg.append(el('polyline', { points: points.map(([t, p]) => `${x(t)},${y(p)}`).join(' '), fill: 'none',
      stroke: c.color, 'stroke-width': id === selected ? 6 : 2, 'stroke-linejoin': 'round',
      opacity: !selected || id === selected ? 1 : 0.45 }));
  });
  return svg;
}

const meter = (label, value, level) => h('p', { className: 'muted' }, `${label}: `, badge(level, '●'.repeat(value) + '○'.repeat(5 - value)));
const goodBad = (v) => (v <= 2 ? 'bajo' : v <= 3 ? 'medio' : 'alto');

function curveSection(curves, current, info, locked) {
  const use = async (id, speeds) => {
    await api.curveSet(id, speeds);
    toast(id === 'off' ? 'Ventilador en automático.' : 'Curva activada mientras Impulso esté abierto.');
    await show('gpu');
  };
  const lockable = (b) => Object.assign(b, { disabled: locked });
  const cards = Object.entries(curves).map(([id, c]) => {
    const card = h('div', { className: `card curve-card ${current === id ? 'active' : ''}` },
      h('h3', { textContent: `${c.name}${current === id ? ' · activa' : ''}` }),
      meter('Ruido', c.noise, goodBad(c.noise)),
      meter('Refrigeración', c.cooling, c.cooling >= 4 ? 'bajo' : c.cooling >= 3 ? 'medio' : 'alto'),
      h('p', { className: 'muted pro', textContent: `✔ ${c.pro}` }),
      h('p', { className: 'muted con', textContent: `✖ ${c.con}` }),
      h('p', { className: 'muted', textContent: `Ideal para: ${c.use}` }),
      lockable(button('Activar', () => use(id))));
    card.style.setProperty('--line', c.color);
    return card;
  });

  const inputs = [[40, 35], [55, 55], [70, 80]].map(([temp, value]) => {
    const out = h('span', { textContent: `${value} %` });
    const input = h('input', { type: 'range', min: 30, max: 100, value, disabled: locked, ariaLabel: `Velocidad a ${temp} grados` });
    input.oninput = () => { out.textContent = `${input.value} %`; };
    return { input, el: h('div', { className: 'slider' }, h('label', {}, h('span', { textContent: `A ${temp} °C` }), out), input) };
  });

  return [
    h('h2', { textContent: 'Curvas de ventilador' }),
    h('div', { className: 'card' },
      h('p', { className: 'muted', textContent: `Cada línea dice a qué velocidad gira el ventilador según la temperatura (ahora ${info.temp} °C). Más arriba = más frío y más ruido. Todas llegan al 100 % a 80 °C y solo funcionan con Impulso abierto.` }),
      curveChart(curves, current),
      Object.entries(curves).map(([, c]) => {
        const tag = h('span', { className: 'badge', textContent: c.name });
        tag.style.background = c.color;
        tag.style.color = '#fff';
        return tag;
      }),
      lockable(button('Volver a automática del fabricante', () => use('off'), 'ghost'))),
    h('div', { className: 'grid' }, cards),
    h('div', { className: 'card' }, h('h3', { textContent: `Curva personalizada${current === 'custom' ? ' · activa' : ''}` }),
      h('p', { className: 'muted', textContent: 'Elige la velocidad a tres temperaturas. Nunca bajará al subir el calor.' }),
      inputs.map((i) => i.el),
      lockable(button('Activar la mía', () => use('custom', inputs.map((i) => Number(i.input.value)))))),
  ];
}

// --- BIOS ---
function biosSteps(cpu) {
  const amd = /amd/i.test(cpu);
  return [
    { name: amd ? 'XMP / DOCP (velocidad de la RAM)' : 'XMP (velocidad de la RAM)', level: 'alto',
      what: 'Hace que la RAM funcione a la velocidad que anuncia la caja, no a la básica.', where: 'Menú Ai Tweaker, OC o M.I.T. → XMP/DOCP → Profile 1.',
      gain: 'Más FPS y respuesta, sobre todo si el procesador limita.', risk: 'Si el PC no arranca, la placa vuelve sola o se borra la BIOS (Clear CMOS).' },
    { name: 'Resizable BAR', level: 'medio', what: 'El procesador accede a toda la memoria de la gráfica a la vez.',
      where: 'Activa "Above 4G Decoding" y luego "Re-Size BAR". Puede requerir desactivar CSM.',
      gain: 'Más FPS en algunos juegos.', risk: 'Con CSM desactivado, un disco antiguo en modo MBR no arrancará.' },
    amd ? { name: 'PBO (Precision Boost Overdrive)', level: 'medio', what: 'Permite al Ryzen mantener más tiempo sus frecuencias altas.',
      where: 'Advanced → AMD Overclocking → PBO → Enabled.', gain: 'Más rendimiento en tareas pesadas.', risk: 'Más calor: revisa que el disipador aguante.' }
      : { name: 'Límites de potencia (PL1/PL2)', level: 'medio', what: 'Cuánta energía puede usar el procesador.',
        where: 'Menú de CPU o OC.', gain: 'Sostiene el turbo más tiempo.', risk: 'Más calor.' },
    amd && { name: 'Curve Optimizer (avanzado)', level: 'alto', what: 'Baja un poco el voltaje de cada núcleo para que caliente menos y suba más.',
      where: 'PBO → Curve Optimizer → All cores → Negative 10 y prueba. Avanza de 5 en 5.',
      gain: 'Menos temperatura y algo más de frecuencia.', risk: 'Inestabilidad que puede aparecer días después.' },
    { name: 'Curva del ventilador del procesador', level: 'bajo', what: 'Controla el ruido y la temperatura del disipador.',
      where: 'Monitor o Q-Fan / Smart Fan.', gain: 'Menos ruido o menos calor.', risk: 'Demasiado baja sobrecalienta.' },
    { name: 'Actualizar la BIOS', level: 'alto', what: 'Instala el firmware nuevo del fabricante de la placa.',
      where: 'Descárgalo solo de la web del fabricante, para tu modelo exacto.', gain: 'Mejor compatibilidad de RAM y correcciones.',
      risk: 'Un corte de luz durante la actualización puede dejar la placa inservible.' },
  ].filter(Boolean);
}

async function biosView() {
  const health = await api.health().catch(() => null);
  const reboot = button('Reiniciar directo a la BIOS', async () => {
    if (!confirm('El PC se reiniciará en 10 segundos y entrará en la BIOS. Guarda tu trabajo. ¿Continuar?')) return;
    await api.rebootBios();
    toast('Reiniciando a la BIOS…');
  });
  reboot.disabled = !state.isAdmin;
  return [
    h('h2', { textContent: 'Guía de BIOS' }),
    h('div', { className: 'warn', textContent: 'Impulso no cambia la BIOS: esto lo haces tú, de un ajuste en un ajuste, probando entre cada uno. Los nombres de los menús varían según la placa. Haz una foto antes de cambiar nada.' }),
    health && h('p', { className: 'muted', textContent: `Tu RAM está ahora a ${health.ram.running} MT/s.` }),
    h('div', { className: 'card' }, h('p', { className: 'muted', textContent: state.isAdmin ? 'Entra sin tener que pulsar teclas al arrancar.' : 'Para reiniciar a la BIOS abre Impulso como administrador.' }), reboot),
    h('div', { className: 'grid' }, biosSteps(state.cpu).map((s) => h('div', { className: 'card' },
      h('h3', { textContent: s.name }), badge(s.level, IMPACT[s.level]),
      h('p', { className: 'muted', textContent: s.what }),
      h('p', { className: 'muted', textContent: `Dónde: ${s.where}` }),
      h('p', { className: 'muted pro', textContent: `✔ Ganas: ${s.gain}` }),
      h('p', { className: 'muted con', textContent: `✖ Riesgo: ${s.risk}` })))),
  ];
}
