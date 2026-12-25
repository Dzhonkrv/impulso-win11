'use strict';
// Frecuencia actual y máxima de cada pantalla (misma resolución). Solo lectura.
const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const EnumDevices = user32.func('bool __stdcall EnumDisplayDevicesW(const char16_t* device, uint32_t index, _Inout_ uint8_t* info, uint32_t flags)');
const EnumSettings = user32.func('bool __stdcall EnumDisplaySettingsW(const char16_t* device, uint32_t mode, _Inout_ uint8_t* devmode)');

const CURRENT = 0xffffffff;
const DEVMODE_SIZE = 220;
const text = (buf, from, chars) => buf.toString('utf16le', from, from + chars * 2).replace(/\0.*$/s, '');

function mode(device, index) {
  const buf = Buffer.alloc(DEVMODE_SIZE);
  buf.writeUInt16LE(DEVMODE_SIZE, 68);
  if (!EnumSettings(device, index, buf)) return null;
  return { width: buf.readUInt32LE(172), height: buf.readUInt32LE(176), hz: buf.readUInt32LE(184) };
}

function readDisplays() {
  const result = [];
  for (let i = 0; i < 8; i++) {
    const info = Buffer.alloc(840);
    info.writeUInt32LE(840, 0);
    if (!EnumDevices(null, i, info, 0)) break;
    if (!(info.readUInt32LE(324) & 1)) continue; // no está en el escritorio
    const device = text(info, 4, 32);
    const now = mode(device, CURRENT);
    if (!now) continue;
    let max = now.hz;
    for (let m = 0; m < 2000; m++) {
      const other = mode(device, m);
      if (!other) break;
      if (other.width === now.width && other.height === now.height) max = Math.max(max, other.hz);
    }
    result.push({ name: `Pantalla ${result.length + 1}`, current: now.hz, max });
  }
  return result;
}

module.exports = { readDisplays };
