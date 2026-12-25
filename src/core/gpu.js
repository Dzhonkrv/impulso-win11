'use strict';
// Límites propios, más estrechos que los del driver.
const APP_LIMITS = { core: [-200, 200], mem: [-500, 1000], fan: [30, 100], cap: 1200 };
const HOT = 80;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const range = (driver, [min, max]) => ({ min: Math.max(driver.min, min), max: Math.min(driver.max, max) });

function createGpu(driver, reason) {
  let manualFan = false;
  let clockCap = null; // NVML no permite leerlo: se recuerda el que puso la app
  let curveActive = false;
  const read = () => {
    const s = driver.read();
    return {
      ...s,
      core: s.core && { value: s.core.value, ...range(s.core, APP_LIMITS.core) },
      mem: s.mem && { value: s.mem.value, ...range(s.mem, APP_LIMITS.mem) },
    };
  };
  const autoFan = () => { driver.autoFan(); manualFan = false; curveActive = false; };
  const setCap = (mhz) => {
    if (mhz === null) driver.resetClockCap();
    else driver.setClockCap(mhz);
    clockCap = mhz;
  };

  return {
    info() {
      if (!driver) return { available: false, reason };
      const s = read();
      if (manualFan && !curveActive && s.temp >= HOT) autoFan();
      return { available: true, manualFan, clockCap, capMin: APP_LIMITS.cap, fanRange: APP_LIMITS.fan, ...s };
    },

    // Ausente o null = no tocar. fanPct 'auto' = control del driver.
    apply(settings) {
      if (!driver) throw new Error(reason);
      const s = read();
      const plan = [];
      const add = (value, limits, setter) => {
        if (value === undefined || value === null || !limits) return;
        if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Valor no válido');
        plan.push(() => setter(Math.round(clamp(value, limits.min, limits.max))));
      };
      add(settings.powerW, s.power, (v) => driver.setPower(v));
      add(settings.coreOffset, s.core, (v) => driver.setCoreOffset(v));
      add(settings.memOffset, s.mem, (v) => driver.setMemOffset(v));
      if (settings.clockCap === 'none') {
        if (clockCap !== null) plan.push(() => setCap(null));
      } else {
        add(settings.clockCap, s.maxCoreClock && { min: APP_LIMITS.cap, max: s.maxCoreClock }, setCap);
      }
      if (s.fans > 0) {
        if (settings.fanPct === 'auto') plan.push(autoFan);
        else {
          add(settings.fanPct, { min: APP_LIMITS.fan[0], max: APP_LIMITS.fan[1] },
            (v) => { driver.setFan(v); manualFan = true; curveActive = false; });
        }
      }
      plan.forEach((step) => step());
    },

    reset() {
      if (!driver) throw new Error(reason);
      const s = driver.read();
      if (s.power) driver.setPower(s.power.def);
      if (s.core) driver.setCoreOffset(0);
      if (s.mem) driver.setMemOffset(0);
      if (s.maxCoreClock) setCap(null);
      if (s.fans > 0) autoFan();
    },

    // La curva sube sola al 100 % con calor, así que no le afecta el corte de 80 °C.
    followCurve(speed) {
      driver.setFan(speed);
      manualFan = true;
      curveActive = true;
    },

    snapshot() {
      const s = driver.read();
      return { power: s.power?.value, core: s.core?.value, mem: s.mem?.value, fan: manualFan ? s.fan : null, clockCap };
    },

    // Escribe los valores leídos tal cual, aunque estén fuera de los límites de la app.
    restore({ power, core, mem, fan, clockCap: cap }) {
      if (cap !== undefined && cap !== clockCap) setCap(cap);
      if (power != null) driver.setPower(power);
      if (core != null) driver.setCoreOffset(core);
      if (mem != null) driver.setMemOffset(mem);
      if (fan != null) { driver.setFan(fan); manualFan = true; } else if (driver.read().fans > 0) autoFan();
    },

    releaseFan() {
      if (driver && manualFan) autoFan();
    },
  };
}

module.exports = { createGpu };
