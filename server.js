require('dotenv').config();

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const client = require('./src/pluggyService');
const db = require('./src/db');
const { findDuplicates } = require('./src/duplicates');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const upsertAccount = db.prepare(`
  INSERT INTO accounts (id, name, type, balance, currency_code, item_id)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    item_id = excluded.item_id,
    name = excluded.name,
    type = excluded.type,
    balance = excluded.balance,
    currency_code = excluded.currency_code,
    updated_at = CURRENT_TIMESTAMP
`);

const upsertTransaction = db.prepare(`
  INSERT INTO transactions (id, account_id, description, amount, date, category, installment_number, total_installments)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    account_id = excluded.account_id,
    description = excluded.description,
    amount = excluded.amount,
    date = excluded.date,
    category = excluded.category,
    installment_number = excluded.installment_number,
    total_installments = excluded.total_installments
`);

const { baseDescription } = db;

const selectOverrides = db.prepare('SELECT base_description, category FROM category_overrides');
const upsertOverride = db.prepare(`
  INSERT INTO category_overrides (base_description, category) VALUES (?, ?)
  ON CONFLICT(base_description) DO UPDATE SET category = excluded.category
`);
const selectTransaction = db.prepare('SELECT description FROM transactions WHERE id = ?');
const updateCategoryById = db.prepare('UPDATE transactions SET category = ? WHERE id = ?');
const updateCategoryByBase = db.prepare('UPDATE transactions SET category = ? WHERE base_description(description) = ?');

const toSqlDate =(value) => (value ? new Date(value).toISOString().slice(0, 10) : null);

const PLUGGY_API = 'https://api.pluggy.ai';

// Obtém o apiKey (X-API-KEY) da Pluggy
async function getApiKey() {
  const res = await fetch(`${PLUGGY_API}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clientId: process.env.PLUGGY_CLIENT_ID,
      clientSecret: process.env.PLUGGY_CLIENT_SECRET,
    }),
  });
  if (!res.ok) throw new Error(`Pluggy auth falhou (${res.status}): ${await res.text()}`);
  return (await res.json()).apiKey;
}

// Percorre todas as páginas de /v2/transactions de uma conta.
// Segundo a API, o `next` da resposta deve ser anexado ao caminho: GET /v2/transactions{next}
// (ex.: "?accountId=...&after=..."). Nunca deve ser enviado como parâmetro isolado.
async function fetchAllPages(accountId, apiKey) {
  const all = [];
  const endpoint = `${PLUGGY_API}/v2/transactions`;
  const headers = { 'X-API-KEY': apiKey };
  let url = `${endpoint}?accountId=${encodeURIComponent(accountId)}`;
  const seen = new Set();

  while (url) {
    if (seen.has(url)) throw new Error(`Pluggy: paginação em loop em ${url}`);
    seen.add(url);

    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`Pluggy /v2/transactions falhou (${res.status}): ${await res.text()}`);
    const data = await res.json();
    all.push(...(data.results ?? []));

    const next = data.next;
    if (!next) break;
    if (/^https?:\/\//.test(next)) url = next;
    else if (next.startsWith('?') || next.startsWith('/')) url = `${endpoint}${next}`;
    else throw new Error(`Pluggy: formato inesperado de "next": ${next}`);

    // Garante o filtro por conta caso o `next` não o inclua
    if (!new URL(url).searchParams.has('accountId')) {
      url += `${url.includes('?') ? '&' : '?'}accountId=${encodeURIComponent(accountId)}`;
    }
  }
  return all;
}

// Descarta repetição idêntica (mesmo dia, descrição, valor e nº da parcela) devolvida pela Pluggy.
// Só vale para compras parceladas; ordena por id para manter sempre a mesma linha.
function dropInstallmentDuplicates(transactions) {
  const seen = new Set();
  return [...transactions]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .filter((t) => {
      const n = t.creditCardMetadata?.installmentNumber;
      if (n == null) return true;
      const key = `${toSqlDate(t.date)}|${t.description}|${t.amount}|${n}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

app.post('/api/sync', async (req, res) => {
  try {
    // 1. Busca tudo na Pluggy antes de abrir a transação SQL
    const itemIds = (process.env.PLUGGY_ITEM_IDS || process.env.PLUGGY_ITEM_ID || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!itemIds.length) {
      return res.status(400).json({ error: 'Nenhum Item ID configurado (PLUGGY_ITEM_IDS ou PLUGGY_ITEM_ID).' });
    }

    const apiKey = await getApiKey();
    const transactionsByAccount = [];
    for (const itemId of itemIds) {
      const { results: accounts } = await client.fetchAccounts(itemId);
      let itemTransactions = 0;
      for (const account of accounts) {
        const transactions = dropInstallmentDuplicates(await fetchAllPages(account.id, apiKey));
        itemTransactions += transactions.length;
        transactionsByAccount.push({ account, transactions, itemId });
      }
      console.log(`[sync] item ${itemId}: ${accounts.length} contas, ${itemTransactions} transações`);
    }

    // 2. Grava contas e depois transações, tudo ou nada
    // (db.transaction faz BEGIN/COMMIT e ROLLBACK automático se lançar erro)
    const saveAll = db.transaction(() => {
      let accountCount = 0;
      let transactionCount = 0;
      const overrides = new Map(selectOverrides.all().map((o) => [o.base_description, o.category]));

      for (const { account, itemId } of transactionsByAccount) {
        upsertAccount.run(
          account.id,
          account.name ?? null,
          account.type ?? null,
          account.balance ?? null,
          account.currencyCode ?? null,
          account.itemId ?? itemId
        );
        accountCount++;
      }

      for (const { account, transactions } of transactionsByAccount) {
        for (const t of transactions) {
          upsertTransaction.run(
            t.id,
            account.id,
            t.description ?? null,
            t.amount ?? null,
            toSqlDate(t.date),
            overrides.get(baseDescription(t.description)) ?? t.category ?? null,
            t.creditCardMetadata?.installmentNumber ?? null,
            t.creditCardMetadata?.totalInstallments ?? null
          );
          transactionCount++;
        }
      }

      return { accounts: accountCount, transactions: transactionCount };
    });

    res.json(saveAll());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/accounts', async (req, res) => {
  try {
    res.json(db.prepare('SELECT * FROM accounts ORDER BY name').all());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/transactions', async (req, res) => {
  try {
    const rows = db
      .prepare(
        `SELECT t.*, a.name AS account_name, a.type AS account_type, a.currency_code AS currency_code, a.item_id AS item_id
         FROM transactions t
         JOIN accounts a ON a.id = t.account_id
         WHERE COALESCE(t.is_hidden, 0) = 0
         ORDER BY t.date DESC, t.id`
      )
      .all();
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/transactions/:accountId', async (req, res) => {
  try {
    const rows = db
      .prepare('SELECT * FROM transactions WHERE account_id = ? AND COALESCE(is_hidden, 0) = 0 ORDER BY date DESC, id')
      .all(req.params.accountId);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Altera a categoria da transação e de todas com a mesma descrição base (parcelas, meses futuros).
app.patch('/api/transactions/:id/category', (req, res) => {
  try {
    const category = typeof req.body.category === 'string' ? req.body.category.trim() : '';
    if (!category || category.length > 60) {
      return res.status(400).json({ error: 'Categoria inválida (1 a 60 caracteres).' });
    }
    const tx = selectTransaction.get(req.params.id);
    if (!tx) return res.status(404).json({ error: 'Transação não encontrada.' });

    const base = baseDescription(tx.description);
    const save = db.transaction(() => {
      if (!base) return updateCategoryById.run(category, req.params.id).changes;
      upsertOverride.run(base, category);
      return updateCategoryByBase.run(category, base).changes;
    });
    res.json({ category, base_description: base, updated: save() });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// --- Lançamentos manuais ---

const selectAccount = db.prepare('SELECT id, type FROM accounts WHERE id = ?');
const insertManual = db.prepare(`
  INSERT INTO transactions (id, account_id, description, amount, date, category, installment_number, total_installments, is_manual)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
`);
const selectManualFlag = db.prepare('SELECT is_manual FROM transactions WHERE id = ?');
const deleteManual = db.prepare('DELETE FROM transactions WHERE id = ? AND is_manual = 1');

const isRealDate = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

app.post('/api/transactions', (req, res) => {
  try {
    const b = req.body || {};
    const description = typeof b.description === 'string' ? b.description.trim() : '';
    const category = typeof b.category === 'string' ? b.category.trim() : '';
    const amount = typeof b.amount === 'number' ? b.amount : NaN;
    const account = typeof b.account_id === 'string' ? selectAccount.get(b.account_id) : null;

    if (!account) return res.status(400).json({ error: 'Conta não encontrada.' });
    if (account.type !== 'CREDIT' && account.type !== 'BANK') {
      return res.status(400).json({ error: 'Só é possível lançar em conta bancária ou cartão de crédito.' });
    }
    if (!isRealDate(b.date)) return res.status(400).json({ error: 'Data inválida (use AAAA-MM-DD).' });
    if (!description || description.length > 120) return res.status(400).json({ error: 'Descrição inválida (1 a 120 caracteres).' });
    if (!category || category.length > 60) return res.status(400).json({ error: 'Categoria inválida (1 a 60 caracteres).' });
    if (!Number.isFinite(amount) || amount === 0) return res.status(400).json({ error: 'Valor inválido.' });
    if ((account.type === 'CREDIT') !== (amount > 0)) {
      return res.status(400).json({ error: 'Sinal do valor incoerente com o tipo da conta.' });
    }

    let num = b.installment_number ?? null;
    let total = b.total_installments ?? null;
    if (num !== null || total !== null) {
      if (!Number.isInteger(num) || !Number.isInteger(total) || total < 2 || num < 1 || num > total) {
        return res.status(400).json({ error: 'Parcelas inválidas (informe N e M, com 1 ≤ N ≤ M e M ≥ 2).' });
      }
    }

    const id = `manual-${crypto.randomUUID()}`;
    insertManual.run(id, account.id, description, amount, b.date, category, num, total);
    res.status(201).json(db.prepare('SELECT * FROM transactions WHERE id = ?').get(id));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/transactions/:id', (req, res) => {
  try {
    const row = selectManualFlag.get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Transação não encontrada.' });
    if (!row.is_manual) return res.status(403).json({ error: 'Só é possível apagar lançamentos manuais.' });
    res.json({ deleted: deleteManual.run(req.params.id).changes });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Oculta qualquer transação (some das listagens e não volta no sync); lançamento manual é apagado.
const hideById = db.prepare('UPDATE transactions SET is_hidden = 1 WHERE id = ?');
app.patch('/api/transactions/:id/hide', (req, res) => {
  try {
    const row = selectManualFlag.get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Transação não encontrada.' });
    if (row.is_manual) return res.json({ deleted: deleteManual.run(req.params.id).changes });
    res.json({ hidden: hideById.run(req.params.id).changes });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/duplicates', (req, res) => {
  try {
    const withAccount = (where) =>
      db
        .prepare(
          `SELECT t.*, a.name AS account_name, a.currency_code AS currency_code
           FROM transactions t JOIN accounts a ON a.id = t.account_id
           WHERE COALESCE(t.is_hidden, 0) = 0 AND ${where}`
        )
        .all();
    res.json(findDuplicates(withAccount('t.is_manual = 1 AND t.match_dismissed = 0'), withAccount('t.is_manual = 0')));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/duplicates/:id/dismiss', (req, res) => {
  try {
    const changes = db
      .prepare('UPDATE transactions SET match_dismissed = 1 WHERE id = ? AND is_manual = 1')
      .run(req.params.id).changes;
    if (!changes) return res.status(404).json({ error: 'Lançamento manual não encontrado.' });
    res.json({ dismissed: changes });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

const PORT =process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Servidor rodando em http://localhost:${PORT}`));
