'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DAY = 86400000;

// Recorre los archivos de más de 24 h sin entrar en enlaces ni uniones.
function walk(dir, visit) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) walk(full, visit);
    else if (entry.isFile()) {
      try {
        const stat = fs.statSync(full);
        if (Date.now() - stat.mtimeMs > DAY) visit(full, stat.size);
      } catch { /* desapareció o está bloqueado */ }
    }
  }
}

function measure(dir, action) {
  const total = { files: 0, bytes: 0 };
  walk(dir, (file, size) => {
    try {
      action(file);
      total.files += 1;
      total.bytes += size;
    } catch { /* en uso: se deja */ }
  });
  return total;
}

const scanTemp = (dir) => measure(dir, () => {});
const cleanTemp = (dir) => measure(dir, (file) => fs.unlinkSync(file));

module.exports = { scanTemp, cleanTemp };
