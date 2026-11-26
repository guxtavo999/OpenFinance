# Lançamento manual de transações Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir lançar transações manuais (cartão/conta), apagá-las, e detectar com confirmação quando o banco expuser a compra real.

**Architecture:** Duas colunas novas em `transactions`; a regra de pareamento é uma função pura em `src/duplicates.js` (testável com `node:test`), exposta por `GET /api/duplicates`. O frontend ganha um `<dialog>` de lançamento, badge/`×` nas linhas manuais e uma faixa + `<dialog>` de revisão de duplicatas.

**Tech Stack:** Node.js, Express, better-sqlite3, HTML/CSS/JS puro, `node:test` (embutido, sem dependências novas).

**Spec:** `docs/superpowers/specs/2026-11-17-lancamento-manual-design.md`

## Global Constraints

- Sem dependências novas; sem overengineering (CLAUDE.md). Não ler o `.env`.
- `transactions.is_manual INTEGER DEFAULT 0` e `transactions.match_dismissed INTEGER DEFAULT 0`, via `ALTER TABLE` condicional.
- Id manual: `manual-<crypto.randomUUID()>`.
- Sinal: CREDIT positivo, BANK negativo (somente despesa). Backend rejeita sinal incoerente.
- Pareamento: mesma conta, mesmo sinal, `|abs(a) - abs(b)| <= 0.05`, datas a até 5 dias, real com `is_manual = 0`, cada real casa com no máximo uma manual, manual com `match_dismissed = 1` é ignorada.
- `DELETE /api/transactions/:id` só remove `is_manual = 1` (404 inexistente, 403 não manual).
- Nunca apagar por duplicidade sem confirmação do usuário. `POST /api/sync` não muda.
- O projeto não é repositório git: não há passos de commit.

## Review Focus

- Descrição vazia/só espaços ou valor `0`/`NaN`/negativo digitado no formulário → 400, sem gravar.
- Parcela só com um dos campos preenchido, ou `número > total` → 400.
- Data inválida (`2026-02-31`, texto) → 400.
- `DELETE` de id de transação real da Pluggy → 403 e a linha continua no banco.
- Duas manuais iguais (mesmo valor/dia) e uma só real → só uma recebe o par.

---

### Task 1: Colunas novas e função de pareamento

**Files:**
- Modify: `src/db.js` (migração + caminho do banco)
- Create: `src/duplicates.js`
- Test: `test/duplicates.test.js`

**Interfaces:**
- Produces: `findDuplicates(manuals, reals) -> Array<{ manual, real }>` exportada por `src/duplicates.js`. Entradas são linhas de `transactions` (`id, account_id, amount, date` `YYYY-MM-DD`). `manuals` já vem sem as dispensadas; `reals` só com `is_manual = 0`.
- Produces: colunas `is_manual`, `match_dismissed`; `db.js` usa `process.env.DB_PATH || <caminho atual>` (permite testar com banco temporário).

- [ ] **Step 1: Escrever os testes** em `test/duplicates.test.js` com `node:test` e `assert`, nomes e asserções:
  - `pareia mesma conta, valor igual e data a 5 dias` → 1 par; com 6 dias → 0 pares.
  - `tolera R$ 0,05 de diferença de valor` → 0,05 pareia; 0,06 não.
  - `não pareia contas diferentes nem sinais diferentes`.
  - `cada real casa com uma única manual` → duas manuais idênticas e uma real → `length === 1`.
  - `escolhe a real de data mais próxima` entre duas candidatas.
- [ ] **Step 2: Rodar e ver falhar:** `node --test test/` → FAIL (módulo inexistente).
- [ ] **Step 3: Implementar `findDuplicates`** em `src/duplicates.js`. Algoritmo guloso: ordenar manuais por data; para cada uma, entre as reais ainda livres que cumprem a regra, escolher a de menor diferença de dias. Diferença de dias por `Date.UTC` das partes da string (sem fuso).
- [ ] **Step 4: Rodar:** `node --test test/` → PASS.
- [ ] **Step 5: Migração em `src/db.js`**: adicionar `is_manual` e `match_dismissed` ao laço de colunas existente (que já usa `table_info`), com `INTEGER DEFAULT 0`. Trocar o caminho do banco por `process.env.DB_PATH || path.join(__dirname, '..', 'database.sqlite')`.
- [ ] **Step 6: Verificar a migração** sem tocar no banco real: `DB_PATH=<scratchpad>/t.sqlite node -e "const d=require('./src/db');console.log(d.pragma('table_info(transactions)').map(c=>c.name))"` → lista contém `is_manual` e `match_dismissed`. Rodar duas vezes: sem erro.

### Task 2: Endpoints

**Files:**
- Modify: `server.js` (novas rotas antes do `app.listen`; prepared statements junto dos demais)

**Interfaces:**
- Consumes: `findDuplicates` (Task 1), colunas novas.
- Produces:
  - `POST /api/transactions` body `{account_id, date, description, category, amount, installment_number, total_installments}` → 201 com a linha criada; 400 `{error}` em validação.
  - `DELETE /api/transactions/:id` → 200 `{deleted: 1}`; 404; 403.
  - `GET /api/duplicates` → `[{manual, real}]` (linhas completas de `transactions` mais `account_name` na manual e na real).
  - `POST /api/duplicates/:id/dismiss` → 200 `{dismissed: 1}`; 404 se não for manual.

- [ ] **Step 1: Implementar `POST /api/transactions`** com as validações da spec (conta existe; data `YYYY-MM-DD` real, conferida reconstruindo a data; descrição 1–120 após `trim`; categoria 1–60; `amount` número finito, não zero, sinal coerente com `accounts.type`; parcelas ambas nulas ou ambas inteiras com `total >= 2` e `1 <= número <= total`). Id `manual-${crypto.randomUUID()}`. Mensagens de erro em português no padrão das rotas existentes.
- [ ] **Step 2: Implementar `DELETE /api/transactions/:id`** com o 404/403 da spec. Registrar sem conflitar com `GET /api/transactions/:accountId`.
- [ ] **Step 3: Implementar `GET /api/duplicates` e `POST /api/duplicates/:id/dismiss`.** A rota GET seleciona manuais com `match_dismissed = 0` e reais com `is_manual = 0`, chama `findDuplicates` e anexa `account_name`.
- [ ] **Step 4: Verificar com curl** em `DB_PATH=<scratchpad>/t.sqlite PORT=3999 node server.js` (o banco temporário precisa de uma conta de cada tipo e uma transação real inseridas via `node -e` usando `./src/db`): 
  - POST válido CREDIT (amount positivo) → 201; GET `/api/transactions` o lista com `is_manual: 1`.
  - Itens do Review Focus: descrição `"  "`, amount `0`, amount negativo em CREDIT, parcela `{2, null}`, parcela `{6, 5}`, data `2026-02-31` → todos 400 e nenhuma linha nova.
  - DELETE da transação real → 403 e ela segue no banco; DELETE da manual → 200.
  - Criar manual igual à real (mesmo valor, data +2 dias) → `GET /api/duplicates` devolve 1 par; `dismiss` → volta `[]`.
  - Duas manuais idênticas e uma real → 1 par só.
  Se `server.js` não subir sem credenciais Pluggy, definir `PLUGGY_CLIENT_ID=x PLUGGY_CLIENT_SECRET=x` na linha de comando (o sync não é chamado).

### Task 3: HTML e CSS

**Files:**
- Modify: `public/index.html`, `public/style.css`

**Interfaces:**
- Produces (ids usados pelo `app.js`): `#add-btn` (botão "+ Lançar Transação", `.btn`, ao lado de `#sync-btn` dentro de um wrapper `.topbar-actions`); `#tx-dialog` com `<form id="tx-form" method="dialog">` e campos `#f-account`, `#f-date`, `#f-desc`, `#f-category`, `#f-amount`, `#f-inst-num`, `#f-inst-total`, `#f-error` (texto de erro), botões `#f-cancel` e submit; `#dup-banner` (`hidden`, com `<button id="dup-open">` e texto em `<span id="dup-count">`); `#dup-dialog` com `<ul id="dup-list">` e `<button id="dup-close">`.
- Produces (classes): `.badge-manual`, `.tx-delete` (botão `×`), `.dup-pair`, `.dup-side`.

- [ ] **Step 1: Adicionar o markup** acima. Rótulos em português; `required` em conta, data, descrição, categoria, valor; valor `type="number" step="0.01" min="0.01"`; parcelas `type="number" min="1"`.
- [ ] **Step 2: Estilos** nos tokens existentes (`--brass`, `--surface`, `--line`, `--neg`): `.topbar-actions` flex com gap; `dialog` com fundo `--surface`, borda `--line`, `::backdrop` escuro; campos do formulário no mesmo estilo dos `select`/`input` atuais; `.badge-manual` discreto (como `.badge`, cor `--muted`); `.tx-delete` sem borda, `--muted`, hover `--neg`; faixa `#dup-banner` com borda esquerda `--brass`; `.dup-pair` em duas colunas (uma no mobile ≤ 40rem). Respeitar `prefers-reduced-motion` já existente.
- [ ] **Step 3: Verificar** abrindo `http://localhost:3999` (servidor da Task 2): botões lado a lado no topo; layout sem quebra a 375px.

### Task 4: Lançar e apagar no frontend

**Files:**
- Modify: `public/app.js`

**Interfaces:**
- Consumes: ids da Task 3; `POST /api/transactions`, `DELETE /api/transactions/:id`.
- Produces: `openTxDialog()`, `submitTx(event)`, `deleteManual(t)` dentro da IIFE; `renderTransactions` passa a mostrar badge e `×`.

- [ ] **Step 1: `openTxDialog()`** preenche `#f-account` com todas as `accounts` (rótulo `"<name> — Cartão de crédito|Conta bancária"` usando `TYPES`), `#f-category` com `CATEGORIES` + categorias já usadas, data padrão hoje (data local, não `toISOString`), limpa erro e chama `showModal()`.
- [ ] **Step 2: `submitTx`**: `preventDefault`, lê o valor digitado (aceitar vírgula decimal), define `amount = tipo CREDIT ? +v : -v` pelo `type` da conta escolhida, envia `POST` via `getJson`; em sucesso fecha o dialog, `await loadData()` e `showStatus('Transação lançada.')`; em erro mostra `err.message` em `#f-error` e mantém o dialog aberto. Parcelas vazias → `null`.
- [ ] **Step 3: Linhas manuais**: em `renderTransactions`, se `t.is_manual`, anexar na célula de descrição `el('span','badge badge-manual','Manual')` e um botão `.tx-delete` (`×`, `aria-label="Excluir lançamento manual"`) que chama `deleteManual(t)`: `confirm(...)` com descrição e valor, `DELETE`, `loadData()`, status. Linhas projetadas (`isProjected`) copiam `is_manual` de `...t`: não mostrar `×` nelas (só na linha real).
- [ ] **Step 4: Ligar eventos** de `#add-btn`, `#tx-form` (submit), `#f-cancel`.
- [ ] **Step 5: Verificar no navegador** (banco temporário): lançar compra no cartão 1/1 → aparece com badge e KPI "Total de Gastos" sobe; lançar 2 de 5 → parcelas 3–5 aparecem como "Prevista" e no radar; lançar despesa em conta BANK → valor negativo, conta da lista correta; `×` com confirm remove; erro do backend (valor 0 digitado via DevTools) aparece no dialog; manual com data passada aparece em "Todos os meses".

### Task 5: Revisão de duplicatas no frontend

**Files:**
- Modify: `public/app.js`

**Interfaces:**
- Consumes: `GET /api/duplicates`, `POST /api/duplicates/:id/dismiss`, `deleteManual` não reutilizado (aqui a confirmação é o próprio modal; chamar `DELETE` direto).
- Produces: `loadDuplicates()`, `renderDuplicates()` dentro da IIFE; estado `duplicates = []`.

- [ ] **Step 1: `loadDuplicates()`** chamado no fim de `loadData()` (erro ao buscar não deve impedir o painel: capturar e deixar `duplicates = []`). Mostra/oculta `#dup-banner` e atualiza `#dup-count` ("N possível duplicata(s)").
- [ ] **Step 2: `renderDuplicates()`** monta `#dup-list`: cada item `.dup-pair` com dois `.dup-side` (data, descrição, conta, valor — "Lançamento manual" à esquerda, "Banco" à direita) e os botões "Remover a manual" (`DELETE /api/transactions/<manual.id>`) e "Manter as duas" (`POST /api/duplicates/<manual.id>/dismiss`). Após cada ação: `await loadData()` e re-render; fechar o dialog se não restarem pares.
- [ ] **Step 3: Ligar** `#dup-open` (abre o dialog) e `#dup-close`.
- [ ] **Step 4: Verificar no navegador** com o banco temporário: criar manual e real equivalentes (via `node -e` na Task 2) → faixa aparece; modal mostra o par; "Manter as duas" some a faixa e não volta após recarregar a página; "Remover a manual" apaga a manual e mantém a real; sem pares, faixa oculta. Conferir também no banco real que nenhuma linha manual foi criada durante os testes.
