'use strict';
// Acceso a la primera GPU NVIDIA mediante nvml.dll (incluida con el driver).

const OK = 0;
const CLOCK_GRAPHICS = 0;
const CLOCK_MEM = 2;
const ERRORS = {
  3: 'tu tarjeta o driver no admite esta función',
  4: 'hacen falta permisos de administrador',
};

function createNvmlDriver() {
  const koffi = require('koffi');
  const lib = koffi.load('nvml.dll');

  koffi.struct('nvmlClockOffset_t', {
    version: 'uint', type: 'int', pstate: 'int',
    clockOffsetMHz: 'int', minClockOffsetMHz: 'int', maxClockOffsetMHz: 'int',
  });

  const fn = (sig) => {
    try { return lib.func(sig); } catch { return null; } // driver antiguo
  };
  const api = {
    init: fn('int nvmlInit_v2()'),
    handle: fn('int nvmlDeviceGetHandleByIndex_v2(uint i, _Out_ void **device)'),
    name: fn('int nvmlDeviceGetName(void *d, _Out_ uint8_t *name, uint len)'),
    temp: fn('int nvmlDeviceGetTemperature(void *d, int sensor, _Out_ uint *t)'),
    clock: fn('int nvmlDeviceGetClockInfo(void *d, int type, _Out_ uint *mhz)'),
    usage: fn('int nvmlDeviceGetPowerUsage(void *d, _Out_ uint *mw)'),
    limit: fn('int nvmlDeviceGetPowerManagementLimit(void *d, _Out_ uint *mw)'),
    defLimit: fn('int nvmlDeviceGetPowerManagementDefaultLimit(void *d, _Out_ uint *mw)'),
    constraints: fn('int nvmlDeviceGetPowerManagementLimitConstraints(void *d, _Out_ uint *min, _Out_ uint *max)'),
    setLimit: fn('int nvmlDeviceSetPowerManagementLimit(void *d, uint mw)'),
    getOffset: fn('int nvmlDeviceGetClockOffsets(void *d, _Inout_ nvmlClockOffset_t *info)'),
    setOffset: fn('int nvmlDeviceSetClockOffsets(void *d, _Inout_ nvmlClockOffset_t *info)'),
    numFans: fn('int nvmlDeviceGetNumFans(void *d, _Out_ uint *n)'),
    fanSpeed: fn('int nvmlDeviceGetFanSpeed(void *d, _Out_ uint *pct)'),
    setFan: fn('int nvmlDeviceSetFanSpeed_v2(void *d, uint fan, uint pct)'),
    maxClock: fn('int nvmlDeviceGetMaxClockInfo(void *d, int type, _Out_ uint *mhz)'),
    lockClocks: fn('int nvmlDeviceSetGpuLockedClocks(void *d, uint min, uint max)'),
    unlockClocks: fn('int nvmlDeviceResetGpuLockedClocks(void *d)'),
    autoFan: fn('int nvmlDeviceSetDefaultFanSpeed_v2(void *d, uint fan)'),
  };

  if (!api.init || api.init() !== OK) throw new Error('NVML no pudo iniciarse');
  const out = [null];
  if (api.handle(0, out) !== OK) throw new Error('No se encontró una GPU NVIDIA');
  const device = out[0];

  const read = (f, ...args) => {
    if (!f) return null;
    const v = [0];
    return f(device, ...args, v) === OK ? v[0] : null;
  };
  const write = (f, what, ...args) => {
    const code = f ? f(device, ...args) : 3;
    if (code !== OK) throw new Error(`No se pudo cambiar ${what}: ${ERRORS[code] || `error NVML ${code}`}`);
  };

  const offsetInfo = (type, value = 0) => ({
    version: koffi.sizeof('nvmlClockOffset_t') | (1 << 24),
    type, pstate: 0, clockOffsetMHz: value, minClockOffsetMHz: 0, maxClockOffsetMHz: 0,
  });
  const offset = (type) => {
    if (!api.getOffset) return null;
    const info = offsetInfo(type);
    if (api.getOffset(device, info) !== OK) return null;
    return { value: info.clockOffsetMHz, min: info.minClockOffsetMHz, max: info.maxClockOffsetMHz };
  };
  const watts = (mw) => (mw === null ? null : Math.round(mw / 1000));

  return {
    read() {
      const nameBuf = Buffer.alloc(96);
      api.name(device, nameBuf, nameBuf.length);
      const min = [0];
      const max = [0];
      const hasRange = api.constraints && api.constraints(device, min, max) === OK;
      return {
        name: nameBuf.toString('utf8').replace(/\0.*$/, ''),
        temp: read(api.temp, 0),
        fan: read(api.fanSpeed),
        fans: read(api.numFans) || 0,
        maxCoreClock: read(api.maxClock, CLOCK_GRAPHICS),
        coreClock: read(api.clock, CLOCK_GRAPHICS),
        memClock: read(api.clock, CLOCK_MEM),
        powerUsage: watts(read(api.usage)),
        power: hasRange ? {
          value: watts(read(api.limit)), def: watts(read(api.defLimit)),
          min: Math.ceil(min[0] / 1000), max: Math.floor(max[0] / 1000),
        } : null,
        core: offset(CLOCK_GRAPHICS),
        mem: offset(CLOCK_MEM),
      };
    },
    setPower(w) { write(api.setLimit, 'el límite de potencia', w * 1000); },
    setCoreOffset(mhz) { write(api.setOffset, 'el offset de núcleo', offsetInfo(CLOCK_GRAPHICS, mhz)); },
    setMemOffset(mhz) { write(api.setOffset, 'el offset de memoria', offsetInfo(CLOCK_MEM, mhz)); },
    setClockCap(mhz) { write(api.lockClocks, 'el tope de frecuencia', 210, mhz); },
    resetClockCap() { write(api.unlockClocks, 'el tope de frecuencia'); },
    setFan(pct) {
      const n = read(api.numFans) || 0;
      for (let i = 0; i < n; i++) write(api.setFan, 'el ventilador', i, pct);
    },
    autoFan() {
      const n = read(api.numFans) || 0;
      for (let i = 0; i < n; i++) write(api.autoFan, 'el ventilador', i);
    },
  };
}

module.exports = { createNvmlDriver };
