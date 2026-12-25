'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DAY = 86400000;

// Recorre los archivos de más de 24 h sin entrar en enlaces ni uniones.
function walk(dir, visit, options) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) walk(full, visit, options);
    else if (entry.isFile() && (!options.match || options.match.test(entry.name))) {
      try {
        const stat = fs.statSync(full);
        if (options.minAge === 0 || Date.now() - stat.mtimeMs > options.minAge) visit(full, stat.size);
      } catch { /* desapareció o está bloqueado */ }
    }
  }
}

function measure(dir, action, { minAge = DAY, match } = {}) {
  const total = { files: 0, bytes: 0 };
  walk(dir, (file, size) => {
    try {
      action(file);
      total.files += 1;
      total.bytes += size;
    } catch { /* en uso: se deja */ }
  }, { minAge, match });
  return total;
}

const scanTemp = (dir, options) => measure(dir, () => {}, options);
const cleanTemp = (dir, options) => measure(dir, (file) => fs.unlinkSync(file), options);

module.exports = { scanTemp, cleanTemp };
