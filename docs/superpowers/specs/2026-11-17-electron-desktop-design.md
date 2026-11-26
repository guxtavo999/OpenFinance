# Meu Open Finance como app desktop (Electron) — design curto

## Intenção
Abrir o app como programa de Windows independente do navegador, só no PC do usuário. Um duplo clique abre tudo; fechar a janela encerra tudo.

## Objetivos
- Janela Electron maximizada mostrando `http://localhost:3000`.
- Servidor Express + SQLite sobe em segundo plano e morre junto com o app.
- Atalho na Área de Trabalho sem janela de terminal e sem Chrome.

## Não objetivos
- Instalador, empacotamento (.exe), auto-update, rodar em outro PC sem Node.
- Qualquer mudança na lógica do servidor ou do frontend.

## Abordagens consideradas
- **A) Node do sistema como processo filho (escolhida).** Sem recompilar `better-sqlite3`; `node server.js` continua funcionando. Exige Node instalado (já é o caso).
- B) Node embutido do Electron: exige `@electron/rebuild` e quebra o uso fora do Electron. Descartada: o app é só para este PC.

## Design
1. **package.json:** `npm install -D electron`; `"main": "electron-main.js"`; script `"desktop": "electron ."`.
2. **electron-main.js (raiz do projeto):**
   - `spawn('node', ['server.js'], { cwd: __dirname, windowsHide: true })` — cwd na pasta do projeto para o `.env` e o `database.sqlite` serem achados.
   - Polling de `http://localhost:3000/api/transactions` (a cada ~300 ms, timeout total ~30 s) até responder 200; só então cria a janela. Se estourar o tempo, mostra uma caixa de erro e fecha.
   - `BrowserWindow`: maximizada, `backgroundColor: '#090D16'`, `autoHideMenuBar: true`, `title: 'Meu Open Finance'`; a janela só é exibida quando pronta (`show: false` + `ready-to-show`) para evitar flash.
   - `window-all-closed`: mata o processo filho e chama `app.quit()`; também mata o filho em `before-quit` e se o filho morrer sozinho.
   - Porta 3000 já ocupada (servidor antigo rodando): o app detecta antes de subir o seu e avisa em vez de se pendurar num servidor que não controla.
3. **Launcher:** `Iniciar Meu Open Finance.vbs` na raiz do projeto, que roda `node_modules\electron\dist\electron.exe .` com `WshShell.Run ..., 0` (janela oculta), com a pasta do projeto como diretório de trabalho. Um atalho `.lnk` com o mesmo nome é criado na Área de Trabalho apontando para `wscript.exe` + o `.vbs`.

## Deixado para quem implementar
- Detalhes de `src/db.js` (onde fica o `database.sqlite`) — conferir que o cwd resolve certo.
- Ícone do atalho (padrão do Electron serve).
- Verificação: abrir pelo atalho, ver a tela carregar, fechar a janela e confirmar que nenhum `node.exe` do servidor sobra.
