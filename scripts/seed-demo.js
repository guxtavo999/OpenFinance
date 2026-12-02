// Dados 100% fictícios para o modo demo (npm run demo) e para os prints do README.

const ACCOUNTS = [
  ['demo-aurora-cc', 'Banco Aurora', 'BANK', 8420.35, 'demo-item-aurora'],
  ['demo-aurora-card', 'Cartão Aurora Platinum', 'CREDIT', 2315.9, 'demo-item-aurora'],
  ['demo-horizonte-cc', 'Banco Horizonte', 'BANK', 3180.12, 'demo-item-horizonte'],
  ['demo-horizonte-card', 'Cartão Horizonte Gold', 'CREDIT', 1204.45, 'demo-item-horizonte'],
];

const A = 'demo-aurora-cc';
const AC = 'demo-aurora-card';
const H = 'demo-horizonte-cc';
const HC = 'demo-horizonte-card';

// [mês relativo (0 = atual), dia, conta, descrição, valor, categoria, parcela, total]
// Banco: entrada > 0, gasto < 0. Cartão: compra > 0, estorno/pagamento < 0.
const TRANSACTIONS = [
  [0, 5, A, 'Salário Empresa Exemplo', 6500, 'Renda'],
  [0, 8, A, 'Aluguel Apto 21', -1800, 'Moradia'],
  [0, 10, A, 'Supermercado Bom Preço', -312.47, 'Mercado'],
  [0, 12, A, 'Pix Maria Silva', -150, 'Transferências'],
  [0, 14, A, 'Conta de Luz', -187.3, 'Moradia'],
  [0, 18, A, 'Posto Rodovia', -210, 'Transporte'],
  [0, 6, H, 'Freela Design Estúdio Pixel', 1200, 'Renda'],
  [0, 9, H, 'Farmácia Saúde+', -89.9, 'Saúde'],
  [0, 11, H, 'Academia FitMais', -119.9, 'Saúde'],
  [0, 16, H, 'Pagamento de fatura cartão', -1500, 'Pagamento de cartão'],
  [0, 4, AC, 'Restaurante Sabor & Arte', 142.8, 'Restaurantes'],
  [0, 7, AC, 'Streaming Filmes+', 39.9, 'Assinaturas'],
  [0, 9, AC, 'Mercado Central', 268.15, 'Mercado'],
  [0, 13, AC, 'App de Transporte', 34.5, 'Transporte'],
  [0, 15, AC, 'Loja Eletro Mais 3/10', 289.9, 'Compras', 3, 10],
  [0, 17, AC, 'Estorno Loja Moda Livre', -79.9, 'Compras'],
  [0, 20, AC, 'Cinema Cine Estrela', 58, 'Lazer'],
  [0, 3, HC, 'Livraria Letras', 96.5, 'Educação'],
  [0, 6, HC, 'Música Stream', 21.9, 'Assinaturas'],
  [0, 10, HC, 'Hotel Praia Azul 1/6', 420, 'Viagem', 1, 6],
  [0, 12, HC, 'Restaurante Casa Verde', 187.4, 'Restaurantes'],
  [0, 14, HC, 'Pet Shop Amigo Fiel', 134.9, 'Pets'],

  [-1, 5, A, 'Salário Empresa Exemplo', 6500, 'Renda'],
  [-1, 8, A, 'Aluguel Apto 21', -1800, 'Moradia'],
  [-1, 11, A, 'Supermercado Bom Preço', -401.2, 'Mercado'],
  [-1, 19, A, 'Posto Rodovia', -195, 'Transporte'],
  [-1, 7, H, 'Academia FitMais', -119.9, 'Saúde'],
  [-1, 15, H, 'Freela Design Estúdio Pixel', 800, 'Renda'],
  [-1, 6, AC, 'Streaming Filmes+', 39.9, 'Assinaturas'],
  [-1, 15, AC, 'Loja Eletro Mais 2/10', 289.9, 'Compras', 2, 10],
  [-1, 22, AC, 'Restaurante Sabor & Arte', 168.5, 'Restaurantes'],
  [-1, 9, HC, 'Pet Shop Amigo Fiel', 134.9, 'Pets'],
  [-1, 18, HC, 'Show Arena Musical', 240, 'Lazer'],

  [-2, 5, A, 'Salário Empresa Exemplo', 6500, 'Renda'],
  [-2, 8, A, 'Aluguel Apto 21', -1800, 'Moradia'],
  [-2, 12, A, 'Supermercado Bom Preço', -355.8, 'Mercado'],
  [-2, 15, AC, 'Loja Eletro Mais 1/10', 289.9, 'Compras', 1, 10],
  [-2, 20, HC, 'Restaurante Casa Verde', 154.3, 'Restaurantes'],
];

// Lançamentos manuais: o 1º é quase igual a uma compra real do cartão (aparece na revisão de duplicatas).
const MANUALS = [
  [0, 5, AC, 'Jantar Sabor e Arte', 142.8, 'Restaurantes'],
  [0, 19, A, 'Café com amigos', -32, 'Restaurantes'],
];

const pad = (n) => String(n).padStart(2, '0');

// Data ISO do dia `day` do mês `offset` em relação a today. No mês atual nunca passa de hoje.
function dateOf(today, offset, day) {
  const first = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const limit = offset === 0 ? today.getDate() : lastDay;
  return `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(Math.min(day, limit))}`;
}

function seedDemo(db, today = new Date()) {
  const insertAccount = db.prepare(
    "INSERT INTO accounts (id, name, type, balance, currency_code, item_id) VALUES (?, ?, ?, ?, 'BRL', ?)"
  );
  const insertTx = db.prepare(
    `INSERT INTO transactions (id, account_id, description, amount, date, category, installment_number, total_installments, is_manual)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  return db.transaction(() => {
    db.exec('DELETE FROM transactions; DELETE FROM category_overrides; DELETE FROM accounts;');
    for (const a of ACCOUNTS) insertAccount.run(...a);

    const rows = [
      ...TRANSACTIONS.map((t) => ({ t, manual: 0 })),
      ...MANUALS.map((t) => ({ t, manual: 1 })),
    ];
    rows.forEach(({ t: [offset, day, account, description, amount, category, num = null, total = null], manual }, i) => {
      const id = `demo-${manual ? 'manual-' : ''}${i + 1}`;
      insertTx.run(id, account, description, amount, dateOf(today, offset, day), category, num, total, manual);
    });
    return { accounts: ACCOUNTS.length, transactions: rows.length };
  })();
}

module.exports = { seedDemo };
