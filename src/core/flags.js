'use strict';
// Cadenas "Clave=valor;Clave=valor;" que usa Windows en UserGpuPreferences.
const parse = (text) => new Map(String(text || '').split(';').filter(Boolean)
  .map((part) => { const i = part.indexOf('='); return [part.slice(0, i), part.slice(i + 1)]; }));

const getFlag = (text, key) => parse(text).get(key) ?? null;

function setFlag(text, key, value) {
  const flags = parse(text);
  if (value === null) flags.delete(key);
  else flags.set(key, value);
  return [...flags].map(([k, v]) => `${k}=${v};`).join('');
}

module.exports = { getFlag, setFlag };
