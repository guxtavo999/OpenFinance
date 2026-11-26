# Ocultar transação + rodapé de total — design (aprovado)

## Intenção
Remover da tela qualquer transação duplicada (inclusive Pluggy) sem que volte no sync, e mostrar o total do que está filtrado na tabela.

## Metas / não-metas
- Meta: ocultar persistente; rodapé de total em tempo real.
- Não-meta: desfazer ocultação (sem UI de "restaurar"); deduplicar compras sem parcela no sync.
- Anti-meta: esconder a compra real ao clicar em linha "Prevista"; descartar compras reais idênticas.

## Abordagem (única sensata, escolhida)
Soft-delete via coluna `is_hidden`; o upsert do sync não a inclui no `DO UPDATE`, então nunca é revertida.

## Design
- `src/db.js`: migração `ALTER TABLE transactions ADD COLUMN is_hidden INTEGER DEFAULT 0` (padrão das migrações existentes).
- `server.js`:
  - Filtro `COALESCE(is_hidden,0)=0` em `GET /api/transactions`, `GET /api/transactions/:accountId` e `/api/duplicates` (as duas consultas).
  - `PATCH /api/transactions/:id/hide`: 404 se não existir; `is_manual=1` → DELETE; senão `is_hidden=1`.
  - Sync: antes de gravar, ordenar por `id` e descartar duplicata idêntica (mesma conta, data, descrição, valor, `installment_number`) **somente quando `installment_number` não é nulo**. `is_hidden` fora do `ON CONFLICT`.
- `public/app.js`: botão × (com `confirm('Remover esta transação da visualização?')`) em todas as linhas reais, nunca em `isProjected`; chama o PATCH e recarrega. Linhas manuais passam a usar esse mesmo botão (substitui o × de excluir manual existente).
- `public/index.html` + `style.css`: `<tfoot>` alinhado à coluna Valor.
  - Só saídas na lista: "Total filtrado (gastos)", valor positivo.
  - Entradas e saídas: "Saldo líquido" = entradas − gastos, verde/vermelho.
  - Usa `isIncome`/`spendAmount` (pagamentos de fatura da conta corrente ficam fora, como nos KPIs). Oculto quando a lista é vazia.

## Fica para o construtor
Detalhes de estilo do botão/rodapé e do texto de status após ocultar.
