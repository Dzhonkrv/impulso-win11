'use strict';
// Apps de inicio. Se activan o desactivan con la misma marca que usa el Administrador de tareas.
const fs = require('node:fs');

const CV = '\\Software\\Microsoft\\Windows\\CurrentVersion';
const WOW = '\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion';
const REGISTRY = [
  { hive: 'HKCU', run: `HKCU${CV}\\Run`, approved: 'Run' },
  { hive: 'HKLM', run: `HKLM${CV}\\Run`, approved: 'Run' },
  { hive: 'HKLM', run: `HKLM${WOW}\\Run`, approved: 'Run32' },
];
const approvedKey = (hive, kind) => `${hive}${CV}\\Explorer\\StartupApproved\\${kind}`;

// folders: [{ hive: 'HKCU' | 'HKLM', dir }]
function createStartup({ system, isAdmin, folders }) {
  async function entries() {
    const found = [];
    for (const source of REGISTRY) {
      for (const v of await system.list(source.run)) {
        found.push({ name: v.name, command: String(v.value), hive: source.hive, key: approvedKey(source.hive, source.approved), source: source.run });
      }
    }
    for (const { hive, dir } of folders) {
      let files = [];
      try { files = fs.readdirSync(dir); } catch { /* no existe */ }
      for (const name of files.filter((f) => f.toLowerCase() !== 'desktop.ini')) {
        found.push({ name, command: `Carpeta de inicio: ${name}`, hive, key: approvedKey(hive, 'StartupFolder'), source: dir });
      }
    }
    return found.map((e) => ({ ...e, id: `${e.source}|${e.name}`, admin: e.hive === 'HKLM' }));
  }

  return {
    async list() {
      return Promise.all((await entries()).map(async (e) => {
        const mark = await system.get(e.key, e.name);
        // Primer byte impar = desactivada. Sin marca = activada.
        const enabled = !mark || (parseInt(String(mark.value).slice(0, 2), 16) & 1) === 0;
        return { id: e.id, name: e.name, command: e.command, admin: e.admin, enabled };
      }));
    },
    async set(id, enabled) {
      const entry = (await entries()).find((e) => e.id === id);
      if (!entry) throw new Error('App de inicio desconocida');
      if (entry.admin && !isAdmin) throw new Error('Abre Impulso como administrador para cambiar esta app');
      await system.set(entry.key, entry.name, 'REG_BINARY', `${enabled ? '02' : '03'}${'0'.repeat(22)}`);
    },
  };
}

module.exports = { createStartup };
