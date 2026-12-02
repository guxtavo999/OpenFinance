process.env.DB_PATH = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const db = require('../src/db');
const { seedDemo } = require('../scripts/seed-demo');
const { findDuplicates: realFindDuplicates } = require('../src/duplicates');

const count = (sql, ...args) => db.prepare(sql).get(...args).n;
const TODAY = new Date(2026, 11, 15);

test('cria contas BANK e CREDIT em dois itens', () => {
  seedDemo(db, TODAY);
  assert.strictEqual(count('SELECT COUNT(DISTINCT item_id) n FROM accounts'), 2);
  assert.ok(count("SELECT COUNT(*) n FROM accounts WHERE type = 'BANK'") >= 2);
  assert.ok(count("SELECT COUNT(*) n FROM accounts WHERE type = 'CREDIT'") >= 2);
});

test('gera parcelas futuras', () => {
  seedDemo(db, TODAY);
  assert.ok(
    count(
      `SELECT COUNT(*) n FROM transactions t JOIN accounts a ON a.id = t.account_id
       WHERE a.type = 'CREDIT' AND t.total_installments > t.installment_number`
    ) >= 2
  );
});

test('gera ao menos uma duplicata provável', () => {
  seedDemo(db, TODAY);
  const rows = (where) =>
    db.prepare(`SELECT * FROM transactions WHERE ${where}`).all();
  assert.ok(realFindDuplicates(rows('is_manual = 1'), rows('is_manual = 0')).length >= 1);
});

test('tem entradas, gastos e várias categorias no mês de today', () => {
  seedDemo(db, TODAY);
  const month = "substr(t.date, 1, 7) = '2026-12'";
  assert.ok(count(`SELECT COUNT(*) n FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE a.type = 'BANK' AND t.amount > 0 AND ${month}`) >= 1);
  assert.ok(count(`SELECT COUNT(*) n FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE a.type = 'CREDIT' AND t.amount > 0 AND ${month}`) >= 1);
  assert.ok(count(`SELECT COUNT(DISTINCT category) n FROM transactions t WHERE ${month}`) >= 6);
});

test('funciona no dia 1 do mês', () => {
  const first = new Date(2026, 11, 1);
  seedDemo(db, first);
  assert.ok(count("SELECT COUNT(*) n FROM transactions WHERE substr(date, 1, 7) = '2026-12'") > 0);
  assert.strictEqual(count("SELECT COUNT(*) n FROM transactions WHERE date > '2026-12-01' AND is_manual = 0 AND installment_number IS NULL"), 0);
});

test('chamar duas vezes não duplica', () => {
  const a = seedDemo(db, TODAY);
  const b = seedDemo(db, TODAY);
  assert.deepStrictEqual(b, a);
  assert.strictEqual(count('SELECT COUNT(*) n FROM transactions'), b.transactions);
});
