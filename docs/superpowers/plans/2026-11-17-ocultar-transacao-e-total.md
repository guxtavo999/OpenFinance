# Ocultar transação + rodapé de total — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir ocultar qualquer transação de forma persistente (sobrevive ao sync) e mostrar o total filtrado num `<tfoot>`.

**Architecture:** Soft-delete com coluna `is_hidden`; o `ON CONFLICT` do sync não a toca. O total do rodapé reutiliza `isIncome`/`spendAmount` de `app.js`.

**Tech Stack:** Node/Express, better-sqlite3, HTML/CSS/JS puro. Sem framework de testes no projeto: verificação por `curl` e no navegador. A pasta não é repositório git, então não há passos de commit.

**Spec:** `docs/superpowers/specs/2026-11-17-ocultar-transacao-e-total-design.md`

## Global Constraints

- Texto de confirmação exato: `Remover esta transação da visualização?`
- Rótulos do rodapé exatos: `Total filtrado (gastos)` e `Saldo líquido`.
- Dedup do sync só quando `installment_number` não é nulo, ordenando por `id` antes.
- Nunca mostrar × em linhas `isProjected`.
- Código direto, sem overengineering (CLAUDE.md). Não ler o `.env`.

## Review Focus

- Sync repetido após ocultar uma transação Pluggy: ela não reaparece e `is_hidden` segue 1.
- Ocultar transação inexistente: 404, sem exceção.
- Ocultar linha manual: apaga de fato (não deixa linha `is_hidden`).
- Lista filtrada vazia: rodapé escondido, sem "R$ 0,00" enganoso.
- Parcelas `1/6` e `2/6` idênticas em tudo menos no número: ambas permanecem no sync.

---

### Task 1: Backend — coluna, filtros, rota hide, dedup

**Files:**
- Modify: `src/db.js:48-51` (migração)
- Modify: `server.js` (sync ~103-169; GET transactions ~179-204; duplicates ~291-304; nova rota)

**Interfaces:**
- Produces: `PATCH /api/transactions/:id/hide` → `200 {hidden: 1}` ou `{deleted: 1}` (manual); `404 {error}` se não existir. Listagens nunca retornam `is_hidden = 1`.

- [ ] **Step 1: Migração em `db.js`.** Adicionar `'is_hidden'` à lista do loop existente de `is_manual`/`match_dismissed` (já usa `INTEGER DEFAULT 0` e checa `txColumns`).

- [ ] **Step 2: Filtros.** Acrescentar `COALESCE(t.is_hidden, 0) = 0` em `GET /api/transactions` (nova cláusula `WHERE`), em `GET /api/transactions/:accountId` (`AND COALESCE(is_hidden,0)=0`) e nas duas consultas de `/api/duplicates` (`withAccount`: acrescentar ao `WHERE` de ambas).

- [ ] **Step 3: Rota `app.patch('/api/transactions/:id/hide', handler)`** em `server.js`, após a rota de categoria. Usar `selectManualFlag` para obter a linha; 404 se ausente; se `is_manual` chamar `deleteManual` e responder `{deleted}`; senão `UPDATE transactions SET is_hidden = 1 WHERE id = ?` e responder `{hidden: 1}`. Declarar as statements junto das demais (seção "Lançamentos manuais" fica abaixo; mover a rota para depois dela).

- [ ] **Step 4: Dedup no sync.** Nova função `dropInstallmentDuplicates(transactions: PluggyTx[]): PluggyTx[]` em `server.js`: ordena cópia por `id`; mantém a primeira de cada chave `` `${date}|${description}|${amount}|${installmentNumber}` `` apenas para itens com `creditCardMetadata?.installmentNumber != null`; os demais passam intactos. Aplicá-la por conta, em `fetchAllPages(...)`'s resultado, antes de `transactionsByAccount.push`. Não incluir `is_hidden` no `ON CONFLICT` (já não está; não adicionar).

- [ ] **Step 5: Verificar.** Reiniciar o servidor e rodar:
  - `curl -X PATCH localhost:3000/api/transactions/inexistente/hide` → 404.
  - Pegar um `id` real de `GET /api/transactions`, `PATCH .../hide` → `{"hidden":1}`; repetir `GET` → id ausente; `POST /api/sync` pela UI e conferir que continua ausente.

---

### Task 2: Frontend — botão × em linhas reais

**Files:**
- Modify: `public/app.js` (`renderTransactions` ~451-489; `deleteManual` ~628-637)
- Modify: `public/style.css` (reaproveitar `.tx-delete`, ~337-349)

**Interfaces:**
- Consumes: `PATCH /api/transactions/:id/hide` (Task 1).
- Produces: `async function hideTransaction(t): Promise<void>` em `app.js`.

- [ ] **Step 1: Implementar `hideTransaction(t)`:** `confirm('Remover esta transação da visualização?')`; se confirmado, `getJson(`/api/transactions/${encodeURIComponent(t.id)}/hide`, {method:'PATCH'})`, depois `await loadData()` e `showStatus('Transação removida da visualização.')`; em erro, `showStatus(..., true)`.

- [ ] **Step 2: Em `renderTransactions`**, substituir o botão × exclusivo de manuais por um × em toda linha com `!t.isProjected` (mantendo o badge "Manual"), com `title`/`aria-label` "Remover transação", chamando `hideTransaction(t)`. Remover `deleteManual`, que fica sem uso (o `/api/duplicates` continua usando o DELETE direto).

- [ ] **Step 3: Verificar no navegador:** × aparece em linhas reais e manuais, não em "Prevista"; cancelar o `confirm` não faz nada; confirmar remove a linha na hora.

---

### Task 3: Rodapé de total

**Files:**
- Modify: `public/index.html:160-171` (acrescentar `<tfoot id="tx-foot" hidden>` com `<tr><td colspan="4" id="tx-foot-label"></td><td class="num" id="tx-foot-value"></td></tr>`)
- Modify: `public/style.css` (regras `tfoot`)
- Modify: `public/app.js` (`els`, `renderTransactions`)

**Interfaces:**
- Produces: `function renderFooter(rows: Tx[]): void` em `app.js`, chamada ao final de `renderTransactions`, inclusive no caminho de lista vazia.

- [ ] **Step 1: Adicionar `foot`, `footLabel`, `footValue` a `els`.**

- [ ] **Step 2: Implementar `renderFooter(rows)`:** `income = soma de t.amount para isIncome`, `spent = soma de spendAmount(t)`. Lista vazia → `foot.hidden = true`. Se não há entradas: rótulo `Total filtrado (gastos)`, valor `money(spent)` com classe `neg`. Senão: rótulo `Saldo líquido`, valor `money(income - spent)` com `pos`/`neg` conforme o sinal. Moeda: `defaultCurrency()`.

- [ ] **Step 3: CSS:** `tfoot td` com `border-top: 1px solid var(--brass)`, `font-weight: 600`, `background: var(--surface-2)`; manter `tbody tr:last-child td { border-bottom: 0 }` sem conflito. No mobile, `colspan` continua válido (coluna 4 escondida só por CSS `display:none`; ajustar o `colspan` para não quebrar o alinhamento: usar `colspan="3"` + célula vazia de Categoria, ou testar a 375px).

- [ ] **Step 4: Verificar no navegador:** tipo "Somente Cartão" → "Total filtrado (gastos)" igual ao total visível; "Todas as movimentações" com entradas → "Saldo líquido" = Entradas − Gastos dos KPIs (com mesmo período/conta, sem busca); busca sem resultados → rodapé some; alterar filtros atualiza na hora.

---

## Self-review

- Cobertura: coluna/migração, filtros nas 4 consultas, PATCH com manual→DELETE, `is_hidden` fora do upsert, dedup só com parcela, × só em linhas reais, `confirm` exato, `<tfoot>` com as duas regras — todos mapeados.
- Consistência: `hideTransaction`, `renderFooter` e a resposta do PATCH usam os mesmos nomes entre tarefas.
- Risco anotado: Task 3 Step 3 (alinhamento do rodapé com a coluna Categoria oculta no mobile) precisa de checagem visual.
