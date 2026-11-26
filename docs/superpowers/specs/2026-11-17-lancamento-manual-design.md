# Lançamento manual de transações (+ detecção de duplicatas)

## Intenção e porquê
Alguns bancos demoram a expor compras do cartão virtual no Open Finance. O usuário quer lançar essas compras à mão, vê-las já nos totais, no radar de parcelas e nos gráficos, e que elas não atrapalhem quando o banco finalmente expuser a compra real.

## Objetivos
- Lançar transação manual (cartão `CREDIT` ou conta `BANK`, só despesa) por um modal.
- O sync da Pluggy nunca apaga nem altera transações manuais.
- Apagar transação manual (`×`), e somente manual.
- Detectar quando a compra real chegou e pedir confirmação, mostrando as duas, antes de remover a manual.

## Não-objetivos / anti-objetivos
- Sem entrada de dinheiro (receita) manual.
- Sem edição de lançamento manual (apaga e refaz).
- Nunca apagar automaticamente: toda remoção por duplicidade exige confirmação do usuário.
- Sem mudança no filtro de período (hoje só lista mês atual e futuros; manual com data passada só aparece em "Todos os meses").

## Abordagens consideradas
- **A.** Duplicatas devolvidas pelo `POST /api/sync` e modal depois do sync: só detecta no momento do sync, pendência se perde ao fechar.
- **B. (escolhida)** `GET /api/duplicates` calculado a cada carregamento, faixa permanente no painel e modal com o par lado a lado. Não depende do sync e pega pares antigos. Custo: uma coluna `match_dismissed`.
- **C.** Badge "Possível duplicata" na linha e confirm no `×`: mais simples, mas o par só aparece ao clicar.

## Design

### Banco (`src/db.js`)
Migrações seguras no mesmo estilo das existentes (`table_info` + `ALTER TABLE ADD COLUMN`):
- `transactions.is_manual INTEGER DEFAULT 0`
- `transactions.match_dismissed INTEGER DEFAULT 0`

### Backend (`server.js`)
- **Sync:** nenhuma mudança de lógica. Ele só faz upsert por `id` e nunca deleta. O `id` manual é `manual-<uuid>` (`crypto.randomUUID()`), sem colisão com ids da Pluggy.
- **`POST /api/transactions`**: recebe `account_id, date, description, category, amount, installment_number, total_installments`; grava com `is_manual = 1`. Valida: conta existe; data `YYYY-MM-DD`; descrição 1–120; categoria 1–60; `amount` numérico não nulo com sinal coerente com a conta (CREDIT > 0, BANK < 0); parcelas ambas vazias ou ambas inteiras com `total >= 2` e `1 <= número <= total`. Devolve a transação criada.
- **`DELETE /api/transactions/:id`**: `DELETE ... WHERE id = ? AND is_manual = 1`. Se nada foi removido: 404 (inexistente) ou 403 (existe mas não é manual).
- **`GET /api/duplicates`**: para cada manual com `match_dismissed = 0`, procura transação real (`is_manual = 0`) na mesma conta, mesmo sinal, `|abs(valor) diferença| <= 0,05` e data a até 5 dias. Escolhe a de data mais próxima; cada real casa com no máximo uma manual (guloso, manuais por data). Devolve `[{ manual, real }]`.
- **`POST /api/duplicates/:id/dismiss`** ("Manter as duas"): `match_dismissed = 1` na manual `:id`. Remover a manual reutiliza o `DELETE` acima.

### Frontend
- **`index.html`:** botão "+ Lançar Transação" ao lado de "Sincronizar Agora"; `<dialog>` com o formulário; faixa `#dup-banner` (oculta por padrão); `<dialog>` de revisão de duplicatas.
- **Formulário:** Conta/Cartão (todas as contas, rótulo "Nome — Cartão/Conta"), Data (padrão hoje), Descrição, Categoria (select com `CATEGORIES` + categorias já usadas), Valor R$ (positivo digitado), Parcela "N de M" (opcional). Sinal aplicado no `app.js`: CREDIT positivo, BANK negativo. Ao salvar: fecha, `loadData()` e status de sucesso.
- **Tabela:** linhas manuais ganham, na célula de descrição, badge discreto "Manual" e botão `×` (confirm nativo antes de excluir). Sem coluna nova, então CSV e layout mobile não mudam.
- **Duplicatas:** após `loadData()`, `GET /api/duplicates`; se houver pares, faixa "N possíveis duplicatas — revisar". O modal lista cada par lado a lado (data, descrição, valor, conta) com "Remover a manual" (DELETE) e "Manter as duas" (dismiss). Recarrega depois de cada ação.
- **`style.css`:** estilos de `.badge-manual`, botão `×`, `dialog`/formulário e faixa, nos tokens existentes (`--brass`, `--surface`, etc.).
- Parcelas manuais reaproveitam `projectInstallments`: "2 de 5" no cartão já gera 3, 4 e 5 como "Prevista".

## Restrições
Node/Express, better-sqlite3 síncrono, frontend em HTML/CSS/JS puro, sem dependências novas, sem overengineering (CLAUDE.md).

## Decisões minhas (confirme na leitura)
- Formato do id `manual-<uuid>`.
- Validações listadas acima, incluindo coerência de sinal no backend.
- Tolerância de valor R$ 0,05 (alinhada à já usada em `projectInstallments`); janela de 5 dias foi aprovada.
- `×` fica na célula de descrição e usa `confirm()` nativo.
- Formulário e revisão usam `<dialog>` nativo.

## Fica para o implementador
Texto exato das mensagens, ajustes finos de CSS e organização interna do `app.js`.
