<div align="center">

# 💸 Meu Open Finance

**Todas as suas contas e cartões num só painel, rodando 100% no seu computador.**

Um app desktop de finanças pessoais que puxa suas transações via **Open Finance (Pluggy)**, guarda tudo num SQLite local e transforma os dados em visão clara do mês: quanto entrou, quanto saiu, para onde foi e **quanto das próximas faturas já está comprometido**.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57?logo=sqlite&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-desktop-47848F?logo=electron&logoColor=white)
![JavaScript](https://img.shields.io/badge/Frontend-JS%20puro-F7DF1E?logo=javascript&logoColor=black)
![Licença](https://img.shields.io/badge/licen%C3%A7a-ISC-blue)

<img src="docs/screenshots/visao-geral.png" alt="Visão geral do Meu Open Finance" width="900">

<sub>Todos os prints deste README usam **dados fictícios** gerados pelo modo demo.</sub>

</div>

---

## ✨ Por que este projeto existe

Apps de finanças costumam pedir que você entregue seus dados a um serviço de terceiros. Aqui é o contrário:

- 🔒 **Seus dados ficam com você.** Transações vão para um arquivo SQLite local. A única integração de dados é a consulta à Pluggy; não existe servidor próprio nem conta no app.
- 🏦 **Vários bancos, uma visão só.** Conta corrente e cartão de cada banco aparecem agrupados.
- 📆 **Olha para frente, não só para trás.** O *Radar de parcelas futuras* projeta o que você já deve nos próximos meses.
- ⚙️ **Simples de rodar.** Sem build, sem framework de frontend: Node.js, Express e HTML/CSS/JS puro.

## 🚀 Testar em 1 minuto (sem conta em banco nenhum)

O modo demo sobe o app com dados fictícios, sem precisar de credenciais da Pluggy.

```bash
git clone https://github.com/SEU-USUARIO/meu-open-finance.git
cd meu-open-finance
npm install
npm run demo
```

Abra **http://localhost:3000** no navegador. A cada execução o banco de demonstração (`demo.sqlite`) é recriado do zero. No modo demo o botão *Sincronizar Agora* não funciona, já que não há banco real conectado.

> **Requisitos:** [Node.js](https://nodejs.org/) 18 ou superior e conexão com a internet (gráficos e fontes são carregados de CDN). Desenvolvido e testado no Windows 11.

---

## 🧭 Conheça cada área do app

### 1. Filtros, busca e resumo do período

<img src="docs/screenshots/resumo-filtros.png" alt="Filtros e cards de resumo" width="900">

No topo ficam os filtros: **período** (mês), **conta**, **tipo de movimentação** (entradas, saídas em débito/Pix, cartão de crédito ou compras parceladas), **ordenação** (mais recentes, maior ou menor valor) e **busca** por descrição ou categoria. O botão **Exportar CSV** gera um arquivo compatível com Excel pt-BR (separador `;`, decimal `,`, UTF-8) com as mesmas linhas da tabela.

Quatro cards resumem o que está filtrado:

| Card | O que mostra |
|---|---|
| **Saldo atual em conta** | Soma das contas selecionadas |
| **Entradas no mês** | Dinheiro recebido |
| **Total de gastos no mês** | Débito, Pix e cartão (estornos abatem do total; pagamento de fatura não conta como gasto, para não duplicar) |
| **Balanço líquido** | Entradas menos gastos |

### 2. Gastos por categoria

<img src="docs/screenshots/categorias.png" alt="Gastos por categoria" width="520">

Gráfico de rosca e ranking das categorias, com valor e percentual. Clique numa categoria da lista para mostrá-la ou ocultá-la do gráfico.

### 3. Radar de parcelas futuras

<img src="docs/screenshots/radar-parcelas.png" alt="Radar de parcelas futuras" width="420">

Mostra, mês a mês, **quanto do seu orçamento futuro já está comprometido** com compras parceladas no cartão, além do total das faturas. Quando o banco só informa a parcela atual, o app **projeta as parcelas restantes** a partir da mais recente da série, sem duplicar meses que o banco já lançou.

### 4. Transações

<img src="docs/screenshots/transacoes.png" alt="Tabela de transações" width="900">

Tabela completa com data, descrição, conta, categoria e valor (verde para entradas, vermelho para saídas), mais um rodapé com o saldo líquido da seleção. Badges indicam **Parcela 3/10** e **Manual**.

- **Recategorizar:** clique na categoria para editá-la. A mudança vale para **todas as transações com a mesma descrição** (outras parcelas, meses futuros) e é **preservada nas próximas sincronizações**.
- **Remover da visualização:** o `×` oculta uma transação e ela **não volta** na próxima sincronização. Lançamentos manuais são apagados de vez.

### 5. Lançamento manual

<img src="docs/screenshots/lancamento-manual.png" alt="Diálogo de lançamento manual" width="700">

Nem tudo aparece de imediato no Open Finance. Em **+ Lançar Transação** você registra uma compra ou gasto na hora, escolhendo conta ou cartão, data, descrição, categoria, valor e, se for o caso, parcela (ex.: 2 de 6). O app valida os dados (valor coerente com o tipo da conta, data real, parcelas válidas).

### 6. Revisão de duplicatas

<img src="docs/screenshots/duplicatas.png" alt="Revisão de possíveis duplicatas" width="700">

Quando o banco finalmente expõe uma compra que você já lançou à mão, o app avisa. Ele compara **mesma conta, mesmo sinal, valor com diferença de até R$ 0,05 e data com até 5 dias de distância**, e mostra os dois lados lado a lado para você decidir: **manter as duas** ou **remover a manual**. A transação que veio do banco nunca é apagada por essa tela.

### 7. Sincronização

O botão **Sincronizar Agora** busca contas e todas as páginas de transações de cada banco (*Item*) na Pluggy e grava tudo de uma vez, em uma única transação SQL: ou salva tudo, ou nada.

---

## 🖥️ Instalação com os seus dados reais (Windows)

### Pré-requisitos

1. **Node.js 18+** — [nodejs.org](https://nodejs.org/)
2. Uma conta na **[Pluggy](https://pluggy.ai)** e pelo menos um banco conectado, para obter o `Client ID`, o `Client Secret` e o `Item ID`.

### Passo a passo

```bash
git clone https://github.com/SEU-USUARIO/meu-open-finance.git
cd meu-open-finance
npm install
```

Crie um arquivo `.env` na raiz (ele já está no `.gitignore`, **nunca o publique**):

```env
PLUGGY_CLIENT_ID=seu-client-id
PLUGGY_CLIENT_SECRET=seu-client-secret
# Um ou mais Items (um por banco), separados por vírgula
PLUGGY_ITEM_IDS=item-id-do-banco-1,item-id-do-banco-2
# Opcional (padrão 3000). Para usar o Electron, mantenha 3000
PORT=3000
```

### Abrir o app

| Jeito | Como |
|---|---|
| **App de desktop (Electron)** | `npm run desktop` |
| **Atalho sem terminal (Windows)** | Dê dois cliques em `Iniciar Meu Open Finance.vbs` (abre o Electron sem janela de console) |
| **No navegador** | `node server.js` e acesse `http://localhost:3000` |

Na primeira abertura, clique em **Sincronizar Agora** para trazer suas transações. O Electron inicia o servidor sozinho e o encerra ao fechar a janela. Ele espera a **porta 3000**; se ela estiver ocupada, o app avisa e não abre.

> 💡 Dica: crie um atalho do `.vbs` na Área de Trabalho e fixe na barra de tarefas.

---

## 🔧 Como funciona

```
 Janela Electron / Navegador
            │  HTML + CSS + JS puro (public/)
            ▼
   Express 5  (server.js)  ───────►  API da Pluggy (Open Finance)
            │
            ▼
   SQLite local (better-sqlite3, database.sqlite)
```

**Decisões técnicas que valem destaque**

- **Sincronização atômica:** a busca na Pluggy acontece *antes* de abrir a transação SQL; a gravação é tudo-ou-nada com rollback automático.
- **Idempotência:** `UPSERT` por id; sincronizar várias vezes não duplica nada.
- **Edições do usuário sobrevivem ao sync:** categorias escolhidas ficam numa tabela de *overrides* por descrição-base (`"LOJA X 11/12"` e `"LOJA X 12/12"` → `loja x`), e transações ocultas permanecem ocultas.
- **Paginação robusta** da API: segue o `next` oficial, detecta laços e valida o formato.
- **Parcelas repetidas descartadas:** a Pluggy às vezes devolve a mesma parcela duas vezes no mesmo dia; o app filtra isso.
- **Projeção de parcelas no frontend:** calculada em memória, sem gravar dados inventados no banco.
- **Detecção de duplicatas** como função pura e testada (`src/duplicates.js`).
- **Sem build e sem framework:** a interface é HTML/CSS/JS puro com Chart.js; fácil de ler e de modificar.

<details>
<summary><b>Endpoints da API local</b></summary>

| Método | Rota | Descrição |
|---|---|---|
| `POST` | `/api/sync` | Sincroniza contas e transações com a Pluggy |
| `GET` | `/api/accounts` | Lista as contas |
| `GET` | `/api/transactions` | Lista as transações visíveis, com dados da conta |
| `GET` | `/api/transactions/:accountId` | Transações de uma conta |
| `POST` | `/api/transactions` | Cria um lançamento manual |
| `PATCH` | `/api/transactions/:id/category` | Altera a categoria (e de todas com a mesma descrição) |
| `PATCH` | `/api/transactions/:id/hide` | Oculta a transação (apaga se for manual) |
| `DELETE` | `/api/transactions/:id` | Apaga um lançamento manual |
| `GET` | `/api/duplicates` | Lista possíveis duplicatas |
| `POST` | `/api/duplicates/:id/dismiss` | Dispensa o aviso de uma duplicata |

</details>

## 🧱 Stack

- **Backend:** Node.js, Express 5, `better-sqlite3`, `pluggy-sdk`, `dotenv`
- **Frontend:** HTML, CSS e JavaScript puro, Chart.js
- **Desktop:** Electron
- **Testes:** `node:test` (nativo do Node)

## 📁 Estrutura

```
├── server.js              # API Express e sincronização
├── electron-main.js       # Janela desktop: sobe e encerra o servidor
├── src/
│   ├── db.js              # Schema SQLite e migrações leves
│   ├── duplicates.js      # Detecção de duplicatas (função pura)
│   └── pluggyService.js   # Cliente da Pluggy
├── public/                # Interface (index.html, style.css, app.js)
├── scripts/               # Modo demo (seed de dados fictícios)
├── test/                  # Testes automatizados
└── docs/                  # Prints, specs e planos de implementação
```

## ✅ Testes

```bash
npm test
```

## 🛡️ Segurança e privacidade

- `.env` e arquivos `*.sqlite` estão no `.gitignore`: credenciais e dados financeiros não vão para o repositório.
- O servidor **não tem autenticação**, porque foi pensado para uso pessoal em `localhost`. **Não o exponha na internet nem na sua rede.**

## 🗺️ Ideias para o futuro

Estas são ideias, não promessas:

- Metas e orçamento por categoria
- Comparativo entre meses
- Importação de extratos em CSV/OFX
- Empacotamento em instalador (`.exe`)

## 📄 Licença

Distribuído sob a licença **ISC**.

---

<div align="center">

Feito com ☕ e Node.js. Se o projeto te ajudou ou te interessou, deixe uma ⭐ no repositório!

</div>
