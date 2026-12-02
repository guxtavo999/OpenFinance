// Sobe o app com um banco fictício (demo.sqlite), sem precisar de credenciais da Pluggy.
const fs = require('fs');
const net = require('net');
const path = require('path');

// O demo nunca usa o DB_PATH do ambiente, para não apagar um banco real por engano.
const dbPath = process.env.DEMO_DB_PATH || path.join(__dirname, '..', 'demo.sqlite');
process.env.DB_PATH = dbPath;
process.env.PLUGGY_CLIENT_ID ||= 'demo';
process.env.PLUGGY_CLIENT_SECRET ||= 'demo';
require('dotenv').config(); // não sobrescreve as variáveis acima; só traz PORT, se houver

const port = Number(process.env.PORT) || 3000;

// Antes de recriar o banco, garante que não há outro servidor usando a porta (e o arquivo).
const probe = net.createServer();
probe.once('error', (err) => {
  console.error(
    err.code === 'EADDRINUSE'
      ? `Porta ${port} em uso. Feche o outro servidor ou rode com outra porta (PORT=3001).`
      : `Não foi possível verificar a porta ${port}: ${err.message}`
  );
  process.exit(1);
});
probe.listen(port, () => probe.close(start));

function start() {
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbPath + suffix, { force: true });

  const db = require('../src/db');
  const { seedDemo } = require('./seed-demo');

  // DEMO_TODAY=AAAA-MM-DD espalha os lançamentos do mês até essa data (útil no começo do mês).
  const today = process.env.DEMO_TODAY ? new Date(`${process.env.DEMO_TODAY}T12:00:00`) : new Date();
  const { accounts, transactions } = seedDemo(db, today);
  console.log(`Modo demo: dados fictícios (${accounts} contas, ${transactions} transações). "Sincronizar" não funciona aqui.`);

  require('../server');
}
