'use strict';
// Programa de laboratorio con un patrón de memoria conocido, para poner a prueba el detector de fugas.
const [kind, rate = '0'] = process.argv.slice(2);
const MB = 1048576;
const keep = [Buffer.alloc(100 * MB, 1)];
let seconds = 0;
setInterval(() => {
  seconds++;
  if (kind === 'fuga') keep.push(Buffer.alloc(Math.round((Number(rate) / 60) * MB), 1));
  if (kind === 'escalon' && seconds === Number(rate)) keep.push(Buffer.alloc(300 * MB, 1));
  if (kind === 'sierra') {
    keep.push(Buffer.alloc(20 * MB, 1));
    if (seconds % 15 === 0) { keep.length = 1; global.gc(); }
  }
}, 1000);
process.send('listo');
process.on('disconnect', () => process.exit(0));
