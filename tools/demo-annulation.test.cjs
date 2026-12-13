const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { run } = require('./demo-annulation.cjs');

test('la démo affiche une ligne toutes les 5 secondes pendant 60 secondes', async () => {
  let elapsed = 0;
  const lines = [];
  await run({ wait: async ms => { elapsed += ms; }, print: line => lines.push([elapsed, line]) });
  assert.deepEqual(lines.map(([time]) => time / 1000), [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]);
  assert.match(lines[0][1], /5 s \/ 60 s/);
  assert.match(lines.at(-1)[1], /60 s \/ 60 s/);
});

test('SIGINT arrête la démo en cours', { skip: process.platform === 'win32', timeout: 20000 }, async () => {
  const child = spawn(process.execPath, [path.join(__dirname, 'demo-annulation.cjs')], { stdio: ['ignore', 'pipe', 'inherit'] });
  const closed = new Promise(resolve => child.once('close', (code, signal) => resolve(signal)));
  await new Promise(resolve => child.stdout.once('data', resolve));
  child.kill('SIGINT');
  assert.equal(await closed, 'SIGINT');
});
