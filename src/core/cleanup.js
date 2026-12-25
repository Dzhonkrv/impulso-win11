'use strict';
const path = require('node:path');
const os = require('node:os');
const { scanTemp, cleanTemp } = require('./temp');
const { powershell } = require('./health');

function createCleanup(env = process.env) {
  const local = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const folders = (dirs, options) => ({
    scan: async () => sum(dirs.map((d) => scanTemp(d, options))),
    clean: async () => sum(dirs.map((d) => cleanTemp(d, options))),
  });
  const sum = (list) => list.reduce((a, b) => ({ files: a.files + b.files, bytes: a.bytes + b.bytes }), { files: 0, bytes: 0 });
  const bin = async () => JSON.parse(await powershell(
    "$i = @((New-Object -ComObject Shell.Application).NameSpace(10).Items()); [pscustomobject]@{ files = $i.Count; bytes = [long](($i | Measure-Object -Property Size -Sum).Sum) } | ConvertTo-Json -Compress"));

  const targets = [
    { id: 'temp', name: 'Archivos temporales', desc: 'De hace más de 24 horas.', ...folders([os.tmpdir()]) },
    { id: 'shaders', name: 'Caché de sombreadores', desc: 'Se vuelve a crear sola; el primer arranque de cada juego puede tardar más.',
      ...folders(['NVIDIA\\DXCache', 'NVIDIA\\GLCache', 'D3DSCache'].map((d) => path.join(local, d)), { minAge: 0 }) },
    { id: 'thumbs', name: 'Miniaturas', desc: 'Windows las regenera al abrir carpetas.',
      ...folders([path.join(local, 'Microsoft\\Windows\\Explorer')], { minAge: 0, match: /^thumbcache_.*\.db$/i }) },
    { id: 'bin', name: 'Papelera de reciclaje', desc: 'Se vacía por completo y no se puede recuperar.',
      scan: bin,
      async clean() {
        const before = await bin();
        if (before.files) await powershell('Clear-RecycleBin -Force -ErrorAction Stop');
        return before;
      } },
  ];

  return {
    async list() {
      return Promise.all(targets.map(async ({ id, name, desc, scan }) => ({ id, name, desc, ...(await scan()) })));
    },
    async run(ids) {
      let total = { files: 0, bytes: 0 };
      for (const target of targets.filter((t) => ids.includes(t.id))) total = sum([total, await target.clean()]);
      return total;
    },
  };
}

module.exports = { createCleanup };
