const { app, BrowserWindow, dialog } = require('electron');
const { spawn } = require('child_process');

const SERVER_URL = 'http://localhost:3000';
const HEALTH_URL = `${SERVER_URL}/api/transactions`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let serverProcess = null;
let mainWindow = null;
let stopping = false;

async function serverIsUp() {
  try {
    const res = await fetch(HEALTH_URL);
    return res.ok;
  } catch {
    return false;
  }
}

// Espera o servidor responder; falha se estourar o tempo ou se o processo filho morrer antes.
async function waitForServer(child, timeoutMs = 30000) {
  let failure = null;
  child.once('exit', () => {
    failure ??= 'O servidor encerrou antes de ficar pronto. Verifique o .env e o banco de dados (ou se a porta 3000 está em uso).';
  });
  child.once('error', (err) => {
    failure = `Não foi possível iniciar o Node (${err.code}). Verifique se o Node.js está instalado e no PATH.`;
  });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (failure) throw new Error(failure);
    if (await serverIsUp()) return;
    await sleep(300);
  }
  throw new Error('O servidor não respondeu a tempo.');
}

function startServer() {
  serverProcess = spawn('node', ['server.js'], { cwd: __dirname, windowsHide: true });
  serverProcess.stdout.on('data', (d) => process.stdout.write(d));
  serverProcess.stderr.on('data', (d) => process.stderr.write(d));
  serverProcess.on('error', (err) => console.error('Falha ao iniciar o servidor:', err.message));
  return serverProcess;
}

function stopServer() {
  stopping = true;
  if (serverProcess && serverProcess.exitCode === null) serverProcess.kill();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    show: false,
    backgroundColor: '#090D16',
    autoHideMenuBar: true,
    title: 'Meu Open Finance',
  });
  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
  });
  mainWindow.loadURL(SERVER_URL);
}

function fail(message) {
  dialog.showErrorBox('Meu Open Finance', message);
  stopServer();
  app.quit();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    if (await serverIsUp()) {
      return fail('A porta 3000 já está em uso por outro servidor. Feche-o e abra o app de novo.');
    }
    try {
      await waitForServer(startServer());
    } catch (err) {
      return fail(err.message);
    }
    serverProcess.once('exit', () => {
      if (!stopping) fail('O servidor parou inesperadamente. Abra o app de novo.');
    });
    createWindow();
  });

  app.on('window-all-closed', () => {
    stopServer();
    app.quit();
  });
  app.on('before-quit', stopServer);
}
