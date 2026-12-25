'use strict';
// Descarga PresentMon 2.6.1 de su repositorio oficial y comprueba la huella.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const NAME = 'PresentMon-2.6.1-x64.exe';
const URL = `https://github.com/GameTechDev/PresentMon/releases/download/v2.6.1/${NAME}`;
const SHA256 = '809c339627136cb618b1c702a330045614d90bed42a9a4c74f0d817d8142845a';
const file = path.join(__dirname, '..', 'vendor', 'presentmon', NAME);
const hash = (data) => crypto.createHash('sha256').update(data).digest('hex');

(async () => {
  if (fs.existsSync(file) && hash(fs.readFileSync(file)) === SHA256) return;
  const response = await fetch(URL);
  if (!response.ok) throw new Error(`Descarga fallida: ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (hash(data) !== SHA256) throw new Error('La huella de PresentMon no coincide');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  console.log(`Descargado ${NAME}`);
})().catch((error) => { console.error(error.message); process.exit(1); });
