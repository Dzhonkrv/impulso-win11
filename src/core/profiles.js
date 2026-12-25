'use strict';

const SOURCES = {
  microsoft: { title: 'Microsoft: optimizar el rendimiento en juegos en Windows 11',
    url: 'https://support.microsoft.com/article/a255f612-2949-4373-a566-ff6f3f474613' },
  windowsGuide: { title: '1GB RAM: Modo de juego, HAGS y apps de inicio',
    url: 'https://1gbram.com/best-windows-11-settings-for-gaming/' },
  gearRank: { title: 'Gear-Rank: guía de optimización de Windows 11',
    url: 'https://gear-rank.com/guides/windows-11-gaming-optimization-guide' },
  ocGuide: { title: 'Xilly: overclock y undervolt de GPU NVIDIA',
    url: 'https://www.xilly.net/blog/nvidia-gpu-overclock-undervolt-guide' },
  ocGuide2: { title: 'FPSHeaven: overclock y undervolt de GPU NVIDIA',
    url: 'https://fpsheaven.com/blogs/news/nvidia-gpu-overclocking-and-undervolting-guide' },
  ocStability: { title: 'Overclockers.com: cómo comprobar la estabilidad',
    url: 'https://www.overclockers.com/forums/threads/guidelines-for-thorough-stability-testing.335813/' },
  ocNet: { title: 'Overclock.net: ¿es estable mi overclock de GPU?',
    url: 'https://www.overclock.net/threads/how-do-i-know-if-my-gpu-overclock-is-stable.1183515/' },
  hwbot: { title: 'HWBot: récords y frecuencias de la RTX 3050',
    url: 'https://hwbot.org/hardware/videocard/geforce_rtx_3050_ga106/' },
  ocinside: { title: 'OCinside.de: portal de overclocking', url: 'https://www.ocinside.de/' },
  ramGuide: { title: 'Overclockers.com: guía de RAM DDR4',
    url: 'https://www.overclockers.com/forums/threads/ddr4-ram-overclocking-101-guide.785102/' },
  nvml: { title: 'NVIDIA: referencia oficial de NVML',
    url: 'https://docs.nvidia.com/deploy/nvml-api/latest/api/group__nvmlDeviceCommands.html' },
};

const FULL = ['game-mode', 'game-dvr', 'windowed-games', 'hags', 'power-high', 'mouse-accel', 'transparency',
  'animations', 'ads-id', 'suggestions', 'tailored', 'web-search', 'background-apps', 'p2p-updates',
  'startup-delay', 'menu-delay', 'sticky-keys', 'edge-background', 'widgets', 'telemetry'];

const WINDOWS_PROFILES = [
  { id: 'balanced', name: 'Equilibrado', icon: '⚖️', gpu: 'stock',
    desc: 'Para el día a día: menos anuncios y juegos sin grabación de fondo.',
    tweaks: ['game-mode', 'game-dvr', 'ads-id', 'suggestions', 'power-balanced'],
    sources: ['windowsGuide', 'gearRank'] },
  { id: 'gaming', name: 'Gaming', icon: '🎮', gpu: 'gaming',
    desc: 'Prioriza el rendimiento en juegos. Consume más.',
    tweaks: ['game-mode', 'game-dvr', 'windowed-games', 'hags', 'power-high', 'mouse-accel'],
    sources: ['microsoft', 'windowsGuide', 'gearRank'] },
  { id: 'quiet', name: 'Ligero y silencioso', icon: '🌙', gpu: 'quiet',
    desc: 'Menos efectos y menos calor.',
    tweaks: ['transparency', 'animations', 'ads-id', 'suggestions', 'tailored', 'power-balanced'],
    sources: ['gearRank'] },
  { id: 'full', name: 'Full optimización', icon: '🚀', gpu: 'gaming', curve: 'gaming', total: true,
    desc: 'Todo lo recomendable de Windows más gráfica y ventilador para jugar.',
    tweaks: FULL, sources: ['microsoft', 'windowsGuide', 'gearRank'] },
  { id: 'ultra', name: 'Ultra extrema', icon: '🔥', gpu: 'ultra', curve: 'cool', total: true,
    desc: 'El máximo posible: más calor, ruido y consumo. La gráfica se prueba 5 minutos y vuelve atrás si falla.',
    tweaks: [...FULL, 'power-throttling', 'usb-power', 'pcie-power', 'core-parking', 'cpu-min'],
    sources: ['ocStability', 'ocNet', 'hwbot'] },
];

// powerPct es relativo al límite de fábrica; 'max' usa el máximo del driver.
// Son puntos de partida conservadores elegidos por Impulso, no medidos en tu tarjeta.
const GPU_PROFILES = [
  { id: 'stock', name: 'Fábrica', icon: '🏭', desc: 'Valores originales.',
    powerPct: 1, coreOffset: 0, memOffset: 0 },
  { id: 'quiet', name: 'Silencio', icon: '🌙', desc: 'Menos consumo y ruido, algo menos de FPS.',
    powerPct: 0.75, coreOffset: 0, memOffset: 0 },
  { id: 'efficient', name: 'Eficiencia', icon: '🍃', desc: 'Menos potencia compensada con offsets suaves.',
    powerPct: 0.85, coreOffset: 75, memOffset: 200 },
  { id: 'gaming', name: 'Gaming', icon: '🚀', desc: 'Potencia máxima y overclock moderado.',
    powerPct: 'max', coreOffset: 100, memOffset: 400 },
  { id: 'ultra', name: 'Ultra', icon: '🔥', desc: 'Overclock fuerte. Se prueba 5 minutos y se deshace si falla.',
    powerPct: 'max', coreOffset: 150, memOffset: 800, verify: true },
];

function gpuSettings(profileId, info) {
  const p = GPU_PROFILES.find((g) => g.id === profileId);
  if (!p) throw new Error('Perfil desconocido');
  let powerW = null;
  if (info.power) powerW = p.powerPct === 'max' ? info.power.max : Math.round(info.power.def * p.powerPct);
  return { powerW, coreOffset: p.coreOffset, memOffset: p.memOffset, clockCap: 'none', fanPct: 'auto' };
}

module.exports = { SOURCES, WINDOWS_PROFILES, GPU_PROFILES, gpuSettings };
