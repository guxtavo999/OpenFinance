const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(process.env.DB_PATH || path.join(__dirname, '..', 'database.sqlite'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    name TEXT,
    type TEXT,
    balance REAL,
    currency_code TEXT,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    account_id TEXT,
    description TEXT,
    amount REAL,
    date TEXT,
    category TEXT,
    FOREIGN KEY (account_id) REFERENCES accounts(id)
  );

  -- Categorias escolhidas pelo usuário, por descrição base (sem sufixo de parcela).
  -- O sync consulta esta tabela para não sobrescrever as edições manuais.
  CREATE TABLE IF NOT EXISTS category_overrides (
    base_description TEXT PRIMARY KEY,
    category TEXT NOT NULL
  );
`);

// Migração: bancos já existentes não têm item_id (preenchido no próximo sync).
if (!db.pragma('table_info(accounts)').some((c) => c.name === 'item_id')) {
  db.exec('ALTER TABLE accounts ADD COLUMN item_id TEXT');
}

// Migração: metadados oficiais de parcela (creditCardMetadata da Pluggy).
const txColumns = db.pragma('table_info(transactions)').map((c) => c.name);
for (const col of ['installment_number', 'total_installments']) {
  if (!txColumns.includes(col)) db.exec(`ALTER TABLE transactions ADD COLUMN ${col} INTEGER`);
}

// Migração: lançamentos manuais, dispensa de aviso de duplicata e ocultação pelo usuário.
for (const col of ['is_manual', 'match_dismissed', 'is_hidden']) {
  if (!txColumns.includes(col)) db.exec(`ALTER TABLE transactions ADD COLUMN ${col} INTEGER DEFAULT 0`);
}

// "LOJA X 11/12" e "LOJA X 12/12" -> "loja x"
const baseDescription = (description) =>
  (description || '')
    .replace(/\s*\d{1,2}\/\d{1,2}\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

db.function('base_description', { deterministic: true }, baseDescription);

module.exports = db;
module.exports.baseDescription = baseDescription;
