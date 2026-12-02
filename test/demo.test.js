const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawnSync } = require('node:child_process');

const DEMO = path.join(__dirname, '..', 'scripts', 'demo.js');

function run(env) {
  return spawnSync(process.execPath, [DEMO], { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 15000 });
}

test('porta ocupada: falha com erro claro e não apaga o banco existente', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-test-'));
  const dbFile = path.join(dir, 'demo.sqlite');
  fs.writeFileSync(dbFile, 'conteudo-existente');

  const blocker = net.createServer();
  await new Promise((resolve) => blocker.listen(0, resolve));
  const { port } = blocker.address();

  const res = run({ PORT: String(port), DEMO_DB_PATH: dbFile });
  blocker.close();

  assert.notStrictEqual(res.status, 0);
  assert.match(res.stderr, /porta .* em uso/i);
  assert.strictEqual(fs.readFileSync(dbFile, 'utf8'), 'conteudo-existente');
});

test('DB_PATH do ambiente nunca é apagado pelo demo', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-test-'));
  const realDb = path.join(dir, 'database.sqlite');
  fs.writeFileSync(realDb, 'dados-reais');

  const blocker = net.createServer();
  await new Promise((resolve) => blocker.listen(0, resolve));
  const { port } = blocker.address();

  run({ PORT: String(port), DB_PATH: realDb, DEMO_DB_PATH: path.join(dir, 'demo.sqlite') });
  blocker.close();

  assert.strictEqual(fs.readFileSync(realDb, 'utf8'), 'dados-reais');
});
