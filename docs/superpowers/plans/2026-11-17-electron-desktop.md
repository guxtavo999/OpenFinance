# Meu Open Finance Desktop (Electron) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Abrir o Meu Open Finance como programa de Windows (janela Electron) com o servidor Express rodando em segundo plano e encerrando junto com a janela.

**Architecture:** `electron-main.js` sobe `node server.js` como processo filho (Node do sistema, sem recompilar `better-sqlite3`), espera o servidor responder e só então mostra a janela. Um `.vbs` oculto lança o Electron; um `.lnk` na Área de Trabalho aponta para ele.

**Tech Stack:** Electron (devDependency), Node do sistema, Express/SQLite existentes, VBScript/WScript.

**Spec:** `docs/superpowers/specs/2026-11-17-electron-desktop-design.md`

## Global Constraints

- Projeto em `<pasta do projeto>`; Windows 11; CommonJS.
- `package.json`: `"main": "electron-main.js"`, script `"desktop": "electron ."`, `electron` em devDependencies (`npm install -D electron`).
- Janela: maximizada, `backgroundColor: '#090D16'`, `autoHideMenuBar: true`, `title: 'Meu Open Finance'`, exibida só em `ready-to-show`.
- Servidor: `spawn('node', ['server.js'], { cwd: __dirname, windowsHide: true })`; polling de `http://localhost:3000/api/transactions` a cada ~300 ms, timeout ~30 s.
- Não ler nem editar `.env`; não alterar `server.js` nem `public/`. Código direto, sem overengineering (CLAUDE.md do projeto).
- Pasta não é repositório git: sem passos de commit.

## Review Focus

- Porta 3000 já ocupada por outro servidor: app avisa e sai, sem matar nem reutilizar o servidor alheio.
- Servidor filho morre sozinho (erro no `.env`/banco) antes de responder: app mostra erro e sai, sem esperar os 30 s inteiros.
- Fechar a janela durante a espera/subida: nenhum `node.exe` órfão sobra.
- Abrir o app duas vezes: a segunda instância não deve tentar subir outro servidor (`requestSingleInstanceLock`).
- Caminho com espaços/acentos no `.vbs`: launcher funciona mesmo assim.

---

### Task 1: Processo principal do Electron

**Files:**
- Modify: `package.json` (main, script `desktop`, devDependency `electron`)
- Create: `electron-main.js`

**Interfaces:**
- Produces: `npm run desktop` abre a janela; sem exports (arquivo de entrada).

- [ ] **Step 1: Instalar o Electron**

Run: `npm install -D electron` (na pasta do projeto), depois editar `package.json`: `"main": "electron-main.js"` e `"desktop": "electron ."` em `scripts`.
Expected: `electron` aparece em `devDependencies`; `npx electron --version` imprime uma versão.

- [ ] **Step 2: Implementar `electron-main.js`**

Funções internas (nomes fixos, para a verificação abaixo):
- `serverIsUp(): Promise<boolean>` — `fetch('http://localhost:3000/api/transactions')`, `true` se `res.ok`, `false` em erro de rede.
- `waitForServer(child, timeoutMs = 30000): Promise<void>` — polling a cada 300 ms usando `serverIsUp`; rejeita com `Error` se estourar o tempo **ou** se `child` emitir `exit` antes de responder.
- `startServer(): ChildProcess` — o `spawn` das Global Constraints; guarda em variável de módulo `serverProcess`; repassa `stdout`/`stderr` do filho ao console do Electron.
- `stopServer(): void` — `serverProcess?.kill()` se ainda vivo (no Windows basta, o filho é `node` direto).
- `createWindow(): void` — `BrowserWindow` com as opções das Global Constraints, `show: false`, `win.maximize()` + `win.show()` em `ready-to-show`, `loadURL('http://localhost:3000')`.

Fluxo em `app.whenReady()`:
1. `requestSingleInstanceLock()`; sem o lock → `app.quit()` imediato (e `second-instance` foca a janela existente).
2. Se `await serverIsUp()` já for `true` → `dialog.showErrorBox('Meu Open Finance', 'A porta 3000 já está em uso por outro servidor. Feche-o e abra o app de novo.')` e `app.quit()`.
3. `startServer()`, `await waitForServer(...)`, `createWindow()`; em erro → `showErrorBox` com a mensagem e `app.quit()`.

Handlers: `window-all-closed` → `stopServer(); app.quit()`; `before-quit` → `stopServer()`.

- [ ] **Step 3: Verificar o fluxo feliz**

Run: `npm run desktop`
Expected: janela maximizada, título "Meu Open Finance", sem barra de menu, fundo escuro sem flash branco, dados carregando. Fechar a janela; então `Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue` não retorna nada (servidor encerrou).

- [ ] **Step 4: Verificar os casos de Review Focus**

- Rodar `node server.js` em outro terminal, depois `npm run desktop`: aparece a caixa de erro de porta ocupada e o app sai; o servidor manual continua vivo. Encerrar o servidor manual.
- Executar `npm run desktop` duas vezes seguidas: só uma janela e um servidor.
- Temporariamente trocar `server.js` por `server-quebrado.js` no `spawn`: erro aparece em poucos segundos (não 30 s), nenhum `node.exe` fica. Reverter a troca.
- Fechar a janela logo após abrir (e, se possível, durante a espera): `Get-Process node -ErrorAction SilentlyContinue` não lista o servidor.

---

### Task 2: Launcher silencioso e atalho na Área de Trabalho

**Files:**
- Create: `Iniciar Meu Open Finance.vbs`
- Create (fora do projeto): `<Área de Trabalho>/Meu Open Finance.lnk`

**Interfaces:**
- Consumes: `npm run desktop` equivalente — o launcher chama `node_modules\electron\dist\electron.exe .` com cwd na pasta do projeto.

- [ ] **Step 1: Escrever o `.vbs`**

Calcular a pasta do projeto a partir do próprio script (`WScript.ScriptFullName` → `FileSystemObject.GetParentFolderName`), `WshShell.CurrentDirectory = pasta`, e `WshShell.Run """" & pasta & "\node_modules\electron\dist\electron.exe"" .", 0, False` (0 = janela oculta; aspas protegem espaços/acentos).

- [ ] **Step 2: Criar o atalho na Área de Trabalho**

Via PowerShell (`WScript.Shell.CreateShortcut`): `TargetPath = wscript.exe`, `Arguments = '"<caminho completo do .vbs>"'`, `WorkingDirectory` = pasta do projeto, `IconLocation` = `electron.exe,0`, nome `Meu Open Finance.lnk` em `[Environment]::GetFolderPath('Desktop')`.
Expected: o arquivo `.lnk` existe na Área de Trabalho.

- [ ] **Step 3: Verificar de ponta a ponta**

Duplo clique no atalho (ou `Start-Process` do `.lnk`).
Expected: nenhuma janela preta, nenhum Chrome; só a janela do app abre. Fechar a janela e confirmar que a porta 3000 fica livre e não há `node.exe`/`electron.exe` sobrando (`Get-Process node,electron -ErrorAction SilentlyContinue`).

---

## Self-Review

- **Spec coverage:** package.json (T1.1), servidor em segundo plano + polling + janela com as 3 opções (T1.2), encerramento limpo (T1.2/T1.3), porta ocupada (T1.2/T1.4), launcher + atalho (T2). Ícone padrão do Electron conforme spec.
- **Types/nomes:** `serverIsUp`, `waitForServer`, `startServer`, `stopServer`, `createWindow` usados de forma consistente.
- **Proporção:** plano curto, sem corpo de função além do que o fluxo determina.
