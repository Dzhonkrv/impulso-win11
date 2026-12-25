'use strict';
// Programa "de fondo" de laboratorio: gasta CPU o guarda memoria, según el argumento.
const [mode, mb = '256'] = process.argv.slice(2);
if (mode === 'cpu') {
  process.send('listo');
  let x = 1.0001;
  const spin = () => { for (let i = 0; i < 2e6; i++) x = Math.sqrt(x * 1.0000003 + 1); setImmediate(spin); };
  spin();
} else {
  const data = Buffer.alloc(Number(mb) * 1024 * 1024, 1);
  process.on('message', () => {
    const start = process.hrtime.bigint();
    let sum = 0;
    for (let i = 0; i < data.length; i += 4096) sum += data[i];
    process.send({ ms: Number(process.hrtime.bigint() - start) / 1e6, sum });
  });
  process.send('listo');
}
process.on('disconnect', () => process.exit(0));
