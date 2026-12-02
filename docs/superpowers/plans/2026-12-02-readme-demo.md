# README público + modo demo — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar um README público rico, com prints reais do app rodando com dados fictícios, e um `npm run demo` que sobe o app sem credenciais da Pluggy.

**Architecture:** `scripts/seed-demo.js` exporta `seedDemo(db, today)`, que grava dados fictícios (datas relativas a `today`) num banco já com schema. `scripts/demo.js` define `DB_PATH=demo.sqlite`, recria o arquivo, carrega `src/db.js`, semeia e então carrega `server.js`. Prints são capturados com Playwright contra essa instância; o README referencia as imagens.

**Tech Stack:** Node.js, Express, better-sqlite3, `node:test`, Playwright (só para capturar, não vira dependência do projeto).

**Spec:** `docs/superpowers/specs/2026-12-02-readme-design.md`

## Global Constraints

- README em português; stack e estilo do CLAUDE.md, sem overengineering.
- Nunca ler o `.env`; nunca tocar em `database.sqlite`.
- Nenhum dado real (nomes, saldos, IDs de Item, credenciais) em seed, prints ou texto.
- Sem mudanças em `server.js`, `public/` ou `src/`.
- Só desktop; sem PWA ou instruções de celular.
- Variáveis documentadas: `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ITEM_IDS`, `PORT`, `DB_PATH`.
- Licença ISC; badges estáticos de Node, Electron e SQLite.

## Review Focus

- Mês com poucos dias decorridos (ex.: dia 1): seed ainda gera gastos no mês atual, sem datas futuras fora do esperado.
- Rodar `npm run demo` duas vezes seguidas: recria o banco, sem erro de duplicata nem lock do WAL.
- Porta 3000 ocupada: demo respeita `PORT` e a mensagem de erro do Node fica clara.
- Servidor sobe sem credenciais Pluggy (o SDK recebe `undefined`): demo define valores dummy para não quebrar.
- Clicar em "Sincronizar Agora" no modo demo falha com erro visível, sem apagar dados.

---

### Task 1: Seed de demonstração e `npm run demo`

**Files:**
- Create: `scripts/seed-demo.js`, `scripts/demo.js`, `test/seed-demo.test.js`
- Modify: `package.json` (scripts), `.gitignore`

**Interfaces:**
- Produces: `seedDemo(db, today = new Date()) -> { accounts: number, transactions: number }` em `scripts/seed-demo.js`. `db` é a instância exportada por `src/db.js`.

Convenções do app a respeitar: conta `BANK` tem entrada positiva e gasto negativo; conta `CREDIT` tem compra positiva e pagamento de fatura negativo (descrição contendo "Pagamento de fatura"). Banco = `item_id`: usar dois itens fictícios (`demo-item-1`, `demo-item-2`), cada um com conta corrente e cartão. Saldo do `CREDIT` = fatura atual (alimenta "Total das faturas"). IDs de transação com prefixo `demo-`.

- [ ] **Step 1: Escrever `test/seed-demo.test.js`.** Definir `process.env.DB_PATH = ':memory:'` antes de `require('../src/db')`. Testes, com `today = new Date(2026, 11, 15)`:
  - `cria contas BANK e CREDIT em dois itens`: `count(distinct item_id) = 2`, ambos os tipos presentes.
  - `gera parcelas futuras`: existe transação `CREDIT` com `total_installments > installment_number`.
  - `gera ao menos uma duplicata provável`: `findDuplicates(manuais, reais).length >= 1`, usando `is_manual = 1` e `is_manual = 0`.
  - `tem gastos, entradas e várias categorias no mês de today`: `>= 6` categorias distintas; soma positiva de entradas BANK e gastos no mês `2026-12`.
  - `funciona no dia 1`: com `today = new Date(2026, 11, 1)`, nenhuma exceção e há transações no mês.
  - `chamar duas vezes não duplica`: contagem igual após segunda chamada (o seed limpa as tabelas antes de inserir).
- [ ] **Step 2:** Rodar `node --test test/seed-demo.test.js`. Esperado: FALHA (módulo inexistente).
- [ ] **Step 3: Implementar `seedDemo` em `scripts/seed-demo.js`.** Uma `db.transaction` que apaga `transactions`, `accounts`, `category_overrides` e insere os dados; datas via helper `daysAgo(today, n)` limitado ao mês atual (usar `Math.min(dia, today.getDate())`) para que o dia 1 funcione. Conteúdo: salário e freela como entradas; mercado, restaurante, transporte, assinaturas, saúde, lazer como gastos; 2 compras parceladas em cada cartão (uma já na parcela 3/10, outra 1/6); um estorno; um pagamento de fatura; 2 lançamentos manuais (`is_manual = 1`, id `demo-manual-N`), sendo um com valor igual (±0,05) e data até 5 dias de uma transação real da mesma conta. Nomes de bancos e estabelecimentos genéricos/fictícios.
- [ ] **Step 4: Implementar `scripts/demo.js`:** define `DB_PATH` para `<raiz>/demo.sqlite` (respeita `DB_PATH` se já existir), `PLUGGY_CLIENT_ID`/`PLUGGY_CLIENT_SECRET` dummy se ausentes, remove `demo.sqlite`, `-wal`, `-shm`, carrega `src/db.js`, chama `seedDemo(db)` e então `require('../server')`. Registrar no console "Modo demo: dados fictícios".
- [ ] **Step 5:** `package.json`: adicionar `"demo": "node scripts/demo.js"` e trocar o script `test` por `"node --test"`. `.gitignore`: adicionar `demo.sqlite*`.
- [ ] **Step 6: Verificar.** `npm test` — todos passam (incluindo `duplicates.test.js`). Rodar `npm run demo` em background, `GET http://localhost:3000/api/transactions` retorna JSON não vazio e `/api/duplicates` retorna ao menos 1 par; parar o servidor. Rodar `npm run demo` de novo para confirmar a recriação sem erro. `git status` não deve mostrar `database.sqlite` nem `demo.sqlite`.
- [ ] **Step 7: Commit.** `git add scripts test package.json .gitignore` e `git commit -m "feat: modo demo com dados fictícios (npm run demo)"`.

---

### Task 2: Prints do app

**Files:**
- Create: `docs/screenshots/*.png` (via script em scratchpad, não versionado)

**Interfaces:**
- Consumes: `npm run demo` servindo em `http://localhost:3000`.
- Produces: arquivos `docs/screenshots/visao-geral.png`, `resumo-filtros.png`, `categorias.png`, `radar-parcelas.png`, `transacoes.png`, `lancamento-manual.png`, `duplicatas.png`.

- [ ] **Step 1:** Subir `npm run demo` em background. Instalar Playwright fora do projeto (diretório do scratchpad, não no `package.json`) e escrever lá o script de captura. Viewport 1440×900, `deviceScaleFactor` 1 (ou 2 se o tamanho final ficar < 400 KB cada).
- [ ] **Step 2:** Capturar: página inteira (`visao-geral`); topo com filtros e 4 cards; painel de categorias; radar de parcelas; tabela de transações; diálogo `#tx-dialog` aberto via `#add-btn`; diálogo `#dup-dialog` aberto via `#dup-open` (usar recorte do elemento ou da janela).
- [ ] **Step 3: Verificar visualmente** cada PNG com `Read`: dados preenchidos, gráfico renderizado (Chart.js vem de CDN, precisa de internet), nenhum dado real, nenhum texto cortado. Refazer o que estiver ruim.
- [ ] **Step 4:** Parar o servidor demo. `git add docs/screenshots` e `git commit -m "docs: prints do app com dados fictícios"`.

---

### Task 3: README.md

**Files:**
- Create: `README.md`

**Interfaces:**
- Consumes: prints da Task 2 e o comando `npm run demo` da Task 1.

Seções, nesta ordem: título + frase de impacto + badges; print `visao-geral.png`; **Por que existe** (dados locais, privacidade, Open Finance via Pluggy); **Funcionalidades** (um subtítulo por área da tela, cada um com print e 2–4 linhas: filtros e busca, cards de resumo, contas por banco, gastos por categoria com recategorização em lote, radar de parcelas futuras com projeção, transações com badges de parcela/manual, lançamento manual, revisão de duplicatas, ocultar transação, exportar CSV, sincronização); **Testar em 1 minuto** (`git clone`, `npm install`, `npm run demo`, abrir `http://localhost:3000`); **Instalação com seus dados reais** (Node 18+, `npm install`, conta Pluggy, `.env` com as variáveis documentadas e valores de exemplo claramente falsos, `npm start` não existe: usar `node server.js` ou `npm run desktop`, atalho `Iniciar Meu Open Finance.vbs`); **Como funciona** (diagrama ASCII navegador/Electron → Express → SQLite ← Pluggy; tabela de endpoints de `server.js`; decisões técnicas: sync tudo-ou-nada em transação, upsert idempotente, overrides de categoria preservados no sync, remoção de duplicatas de parcela, projeção de parcelas no frontend, ocultar sobrevive ao sync); **Stack**; **Estrutura de pastas**; **Testes** (`npm test`); **Segurança e privacidade** (`.env` e `*.sqlite` ignorados, servidor sem autenticação: usar só em localhost); **Roadmap** (ideias, não promessas); **Licença** (ISC).

- [ ] **Step 1:** Confirmar a Node mínima e o comando de start lendo `package.json` e `server.js` (sem abrir `.env`); ajustar o texto ao que existe de fato.
- [ ] **Step 2:** Escrever `README.md` com os caminhos de imagem relativos `docs/screenshots/...`.
- [ ] **Step 3: Verificar.** Todo link de imagem aponta para arquivo existente (`Glob`); `Grep` por padrões de segredo no README (`secret`, `sk-`, UUIDs) — só os valores de exemplo falsos aparecem; todos os comandos citados existem no `package.json`.
- [ ] **Step 4: Commit.** `git add README.md` e `git commit -m "docs: README com prints, instalação e arquitetura"`.
