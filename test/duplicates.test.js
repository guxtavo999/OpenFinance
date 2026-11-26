const test = require('node:test');
const assert = require('node:assert');
const { findDuplicates } = require('../src/duplicates');

const m = (o = {}) => ({ id: 'manual-1', account_id: 'a', amount: 100, date: '2026-11-10', ...o });
const r = (o = {}) => ({ id: 'real-1', account_id: 'a', amount: 100, date: '2026-11-10', ...o });

test('pareia mesma conta, valor igual e data a 5 dias', () => {
  assert.strictEqual(findDuplicates([m()], [r({ date: '2026-11-15' })]).length, 1);
  assert.strictEqual(findDuplicates([m()], [r({ date: '2026-11-16' })]).length, 0);
  assert.strictEqual(findDuplicates([m()], [r({ date: '2026-11-05' })]).length, 1);
});

test('tolera R$ 0,05 de diferença de valor', () => {
  assert.strictEqual(findDuplicates([m()], [r({ amount: 100.05 })]).length, 1);
  assert.strictEqual(findDuplicates([m()], [r({ amount: 100.06 })]).length, 0);
});

test('não pareia contas diferentes nem sinais diferentes', () => {
  assert.strictEqual(findDuplicates([m()], [r({ account_id: 'b' })]).length, 0);
  assert.strictEqual(findDuplicates([m()], [r({ amount: -100 })]).length, 0);
});

test('cada real casa com uma única manual', () => {
  const pairs = findDuplicates([m({ id: 'manual-1' }), m({ id: 'manual-2' })], [r()]);
  assert.strictEqual(pairs.length, 1);
});

test('escolhe a real de data mais próxima', () => {
  const pairs = findDuplicates([m()], [r({ id: 'far', date: '2026-11-14' }), r({ id: 'near', date: '2026-11-11' })]);
  assert.strictEqual(pairs[0].real.id, 'near');
});
