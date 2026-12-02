// Sobe o app com um banco fictício (demo.sqlite), sem precisar de credenciais da Pluggy.
const fs = require('fs');
const path = require('path');

process.env.DB_PATH ||= path.join(__dirname, '..', 'demo.sqlite');
process.env.PLUGGY_CLIENT_ID ||= 'demo';
process.env.PLUGGY_CLIENT_SECRET ||= 'demo';

for (const suffix of ['', '-wal', '-shm']) fs.rmSync(process.env.DB_PATH + suffix, { force: true });

const db = require('../src/db');
const { seedDemo } = require('./seed-demo');

// DEMO_TODAY=AAAA-MM-DD espalha os lançamentos do mês até essa data (útil no começo do mês).
const today = process.env.DEMO_TODAY ? new Date(`${process.env.DEMO_TODAY}T12:00:00`) : new Date();
const { accounts, transactions } = seedDemo(db, today);
console.log(`Modo demo: dados fictícios (${accounts} contas, ${transactions} transações). "Sincronizar" não funciona aqui.`);

require('../server');
