# README público + modo demo — design curto

## Intenção
Repositório público no GitHub. O README precisa convencer dois públicos em poucos segundos: usuários interessados num app de finanças pessoais local, e recrutadores avaliando o projeto. Deve mostrar o app funcionando (prints), explicar cada área da tela e ensinar a instalar.

## Objetivos
- README em português, rico e escaneável, com prints reais do app rodando com dados fictícios.
- Quem visitar consegue ver o app funcionando em ~1 minuto, sem credenciais da Pluggy (`npm run demo`).
- Seção técnica curta para recrutadores (arquitetura, decisões, endpoints).

## Não-objetivos
- Sem suporte/instalação para celular (decisão do autor: app só para desktop).
- Sem novas features no app, sem PWA, sem mudança em `server.js`/`public/`.
- Sem empacotar instalador (.exe); instalação é via Node + `npm install`.

## Anti-objetivos
- Qualquer dado real (nomes, saldos, IDs de Item, credenciais) em prints, seed ou texto.
- Tocar no `database.sqlite` real ou no `.env`.

## Restrições
- Stack e estilo do CLAUDE.md: Node/Express, better-sqlite3, frontend puro; sem overengineering.
- `.env` não é lido; o README só documenta o formato das variáveis (a partir do `.env.example` e do código: `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ITEM_IDS`, `PORT`, `DB_PATH`).

## Abordagens consideradas
1. **Seed versionado + prints automáticos (escolhida):** reprodutível, vira gancho do README. Custo: um script e um comando npm no repo.
2. Seed descartável: repo mais limpo, mas sem demo reproduzível.
3. Prints manuais pelo autor: mais controle visual, mais trabalho.

## Design
- `scripts/seed-demo.js`: cria `demo.sqlite` (recriado a cada execução) usando `DB_PATH`, com contas, cartão, parcelas futuras, categorias variadas, lançamentos manuais e ao menos uma duplicata provável. Datas relativas ao mês atual para os gráficos e o radar sempre aparecerem preenchidos.
- `package.json`: `"demo"` = gera o seed e sobe o servidor com `DB_PATH=demo.sqlite` (em Node, sem sintaxe de shell específica, para funcionar no Windows). `demo.sqlite*` entra no `.gitignore`.
- Prints: Playwright contra a instância demo, salvos em `docs/screenshots/*.png` (visão geral + um por área: resumo/filtros, categorias, radar de parcelas, transações, lançamento manual, duplicatas).
- `README.md` na raiz, estrutura: título e frase de impacto, badges, print principal, por que existe, funcionalidades (um print por área), testar em 1 minuto, instalação no Windows (Node, `npm install`, `.env`, `npm run desktop` / atalho `.vbs`), como funciona (arquitetura, decisões, endpoints), stack, estrutura de pastas, roadmap, licença.

## Decisões minhas (a confirmar)
- Licença: ISC, já declarada no `package.json`; adiciono arquivo `LICENSE` só se você quiser.
- Badges estáticos (shields.io) de Node, Electron, SQLite; nada que dependa de CI.
- Roadmap com itens plausíveis, marcados como ideias, não promessas.

## Fica para quem constrói
Escolha dos valores/descrições fictícios, ordem e legenda dos prints, redação final dos textos.
