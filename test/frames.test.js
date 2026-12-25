'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseCsv, gameStats, captureArgs, safeLabel } = require('../src/core/frames');

const HEADER = 'Application,ProcessID,SwapChainAddress,PresentMode,MsBetweenPresents';
const row = (chain, ms) => `juego.exe,10,${chain},Hardware,${ms}`;

test('usa la cadena principal y descarta valores que no son números', () => {
  const csv = [HEADER, row('0xA', 10), row('0xB', 500), row('0xA', 'NA'), row('0xA', 20), ''].join('\r\n');
  assert.deepStrictEqual(parseCsv(csv), [10, 20]);
});

test('un CSV sin la columna o vacío se explica', () => {
  assert.throws(() => parseCsv('a,b\n1,2'), /fotogramas/);
  assert.throws(() => parseCsv(''), /fotogramas/);
});

test('FPS medio, 1 %, 0,1 % y tirones', () => {
  const s = gameStats([...Array(999).fill(10), 100]);
  assert.strictEqual(Math.round(s.fps), 99);
  assert.strictEqual(s.low01, 10);
  assert.ok(s.low1 > s.low01 && s.low1 < s.fps);
  assert.strictEqual(s.stutters, 1);
  assert.strictEqual(s.frames, 1000);
});

test('muy pocos fotogramas no dan un resultado engañoso', () => {
  assert.throws(() => gameStats([16, 16]), /pocos/);
});

test('argumentos de captura y nombres', () => {
  const args = captureArgs({ pid: 42, seconds: 60, output: 'C:\\t\\x.csv' });
  assert.deepStrictEqual(args.slice(0, 6), ['--process_id', '42', '--timed', '60', '--output_file', 'C:\\t\\x.csv']);
  assert.ok(args.includes('--terminate_after_timed'));
  assert.ok(args.includes('--v1_metrics'));
  assert.throws(() => captureArgs({ pid: '1; calc', seconds: 60, output: 'x' }), /Proceso/);
  assert.strictEqual(safeLabel('  antes  '), 'antes');
  assert.strictEqual(safeLabel(''), 'Sin nombre');
});
