import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  AppSettings,
  ChromeImportResult,
  VaultData,
  VaultFileInfo
} from '../shared/types';
import { parseChromePasswordsCsv } from './chromeCsvImporter';
import {
  createEmptyVaultData,
  DerivedVaultKey,
  deriveVaultKey,
  loadVaultFile,
  loadVaultFileWithKey,
  mapVaultFsError,
  saveVaultFileWithKey
} from './cryptoVault';
import { SettingsStore } from './settingsStore';

let mainWindow: BrowserWindow | null = null;
let settingsStore: SettingsStore;
let currentSettings: AppSettings;
let activeDerivedKey: DerivedVaultKey | null = null;

function clearActiveSession(): void {
  if (activeDerivedKey) {
    activeDerivedKey.key.fill(0);
    activeDerivedKey.salt.fill(0);
    activeDerivedKey = null;
  }
}
let clipboardTimer: NodeJS.Timeout | null = null;
let lastCopiedValue = '';

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function resolveExistingDialogDir(targetDir: string): Promise<string> {
  let current = path.resolve(targetDir);
  while (true) {
    if (await fileExists(current)) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return app.getPath('documents');
    }
    current = parent;
  }
}

async function getVaultInfo(): Promise<VaultFileInfo> {
  return {
    path: currentSettings.vaultPath,
    exists: await fileExists(currentSettings.vaultPath)
  };
}

function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0.65, value));
}

function createWindow(): void {
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 760,
    minWidth: 880,
    minHeight: 600,
    frame: false,
    icon: iconPath,
    backgroundColor: '#070708',
    opacity: clampOpacity(currentSettings.windowOpacity),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const htmlPath = path.join(__dirname, '..', '..', 'renderer', 'index.html');
  mainWindow.loadFile(htmlPath);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:toggle-maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });

  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle('window:is-maximized', () => {
    return mainWindow?.isMaximized() ?? false;
  });

  ipcMain.handle('window:set-opacity', (_event, opacity: number) => {
    const clamped = clampOpacity(opacity);
    mainWindow?.setOpacity(clamped);
  });

  ipcMain.handle('window:toggle-always-on-top', () => {
    if (!mainWindow) return false;
    const next = !mainWindow.isAlwaysOnTop();
    mainWindow.setAlwaysOnTop(next, next ? 'screen-saver' : 'normal');
    return next;
  });

  ipcMain.handle('theme:get-system-dark', () => {
    return nativeTheme.shouldUseDarkColors;
  });

  nativeTheme.on('updated', () => {
    mainWindow?.webContents.send('theme:system-changed', nativeTheme.shouldUseDarkColors);
  });

  ipcMain.handle('settings:get', () => {
    return currentSettings;
  });

  ipcMain.handle('settings:update', async (_event, partial: Partial<AppSettings>) => {
    currentSettings = {
      ...currentSettings,
      ...partial,
      windowOpacity:
        partial.windowOpacity !== undefined
          ? clampOpacity(partial.windowOpacity)
          : currentSettings.windowOpacity,
      customColors: partial.customColors !== undefined
        ? partial.customColors
        : currentSettings.customColors
    };
    mainWindow?.setOpacity(clampOpacity(currentSettings.windowOpacity));
    await settingsStore.save(currentSettings);
    return currentSettings;
  });

  ipcMain.handle('vault:get-info', async () => {
    return getVaultInfo();
  });

  ipcMain.handle('vault:choose-existing', async (_event, preferredPath?: string) => {
    if (!mainWindow) return null;
    const basePath = preferredPath?.trim() || currentSettings.vaultPath;
    const defaultDir = await resolveExistingDialogDir(path.dirname(basePath));
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecionar arquivo do cofre (.vlt)',
      defaultPath: defaultDir,
      filters: [{ name: 'Cofre Vault Pro', extensions: ['vlt'] }],
      properties: ['openFile']
    });
    if (result.canceled || result.filePaths.length === 0) return null;

    currentSettings.vaultPath = result.filePaths[0];
    await settingsStore.save(currentSettings);
    clearActiveSession();
    return getVaultInfo();
  });

  ipcMain.handle('vault:choose-new', async (_event, preferredPath?: string) => {
    if (!mainWindow) return null;
    const basePath = preferredPath?.trim() || currentSettings.vaultPath;
    const existingDir = await resolveExistingDialogDir(path.dirname(basePath));
    const fileName = path.basename(basePath) || 'meu-cofre.vlt';
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Escolher onde salvar o novo cofre',
      defaultPath: path.join(existingDir, fileName),
      filters: [{ name: 'Cofre Vault Pro', extensions: ['vlt'] }]
    });
    if (result.canceled || !result.filePath) return null;

    currentSettings.vaultPath = result.filePath;
    await settingsStore.save(currentSettings);
    return getVaultInfo();
  });

  ipcMain.handle('vault:move-file', async () => {
    if (!mainWindow || !activeDerivedKey) {
      throw new Error('Desbloqueie o cofre antes de mover o arquivo.');
    }
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Mover arquivo do cofre para outro local',
      defaultPath: currentSettings.vaultPath,
      filters: [{ name: 'Cofre Vault Pro', extensions: ['vlt'] }]
    });
    if (result.canceled || !result.filePath) return null;

    const oldPath = currentSettings.vaultPath;
    const newPath = result.filePath;
    if (oldPath === newPath) return getVaultInfo();

    try {
      const targetDir = path.dirname(newPath);
      const resolvedDir = path.resolve(targetDir);
      if (resolvedDir !== path.parse(resolvedDir).root) {
        await fs.mkdir(targetDir, { recursive: true });
      }
      await fs.copyFile(oldPath, newPath);
      if (await fileExists(oldPath)) {
        await fs.unlink(oldPath);
      }
    } catch (err) {
      throw mapVaultFsError(err, newPath, 'save');
    }

    currentSettings.vaultPath = newPath;
    await settingsStore.save(currentSettings);
    return getVaultInfo();
  });

  ipcMain.handle('vault:create', async (_event, masterPassword: string, targetPath?: string) => {
    if (!masterPassword || masterPassword.length < 4) {
      throw new Error('A senha mestre deve ter pelo menos 4 caracteres.');
    }
    const destination = targetPath?.trim() || currentSettings.vaultPath;
    const emptyVault = createEmptyVaultData();
    const derived = await deriveVaultKey(masterPassword);
    await saveVaultFileWithKey(destination, emptyVault, derived);

    currentSettings.vaultPath = destination;
    await settingsStore.save(currentSettings);
    clearActiveSession();
    activeDerivedKey = derived;
    return emptyVault;
  });

  ipcMain.handle('vault:unlock', async (_event, masterPassword: string) => {
    const exists = await fileExists(currentSettings.vaultPath);
    if (!exists) {
      throw new Error('Arquivo do cofre não encontrado no caminho configurado.');
    }
    const { data, derived } = await loadVaultFileWithKey(currentSettings.vaultPath, masterPassword);
    clearActiveSession();
    activeDerivedKey = derived;
    return data;
  });

  ipcMain.handle('vault:save', async (_event, data: VaultData) => {
    if (!activeDerivedKey) {
      throw new Error('Cofre bloqueado. Desbloqueie novamente para salvar.');
    }
    data.updatedAt = new Date().toISOString();
    await saveVaultFileWithKey(currentSettings.vaultPath, data, activeDerivedKey);
  });

  ipcMain.handle('vault:change-password', async (_event, currentPassword: string, newPassword: string) => {
    if (!newPassword || newPassword.length < 4) {
      throw new Error('A nova senha mestre deve ter pelo menos 4 caracteres.');
    }
    const data = await loadVaultFile(currentSettings.vaultPath, currentPassword);
    const derived = await deriveVaultKey(newPassword);
    await saveVaultFileWithKey(currentSettings.vaultPath, data, derived);
    clearActiveSession();
    activeDerivedKey = derived;
  });

  ipcMain.handle('vault:lock', () => {
    clearActiveSession();
  });

  ipcMain.handle('vault:export-backup', async () => {
    if (!mainWindow || !activeDerivedKey) {
      throw new Error('Desbloqueie o cofre para exportar um backup.');
    }
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Exportar cópia criptografada do cofre',
      defaultPath: path.join(path.dirname(currentSettings.vaultPath), 'backup-cofre.vlt'),
      filters: [{ name: 'Cofre Vault Pro', extensions: ['vlt'] }]
    });
    if (result.canceled || !result.filePath) return null;

    try {
      await fs.copyFile(currentSettings.vaultPath, result.filePath);
      return result.filePath;
    } catch (err) {
      console.error('[Vault Pro] Erro ao exportar backup do cofre:', err);
      throw mapVaultFsError(err, result.filePath, 'save');
    }
  });

  ipcMain.handle('vault:import-chrome-csv', async (): Promise<ChromeImportResult | null> => {
    if (!mainWindow || !activeDerivedKey) {
      throw new Error('Desbloqueie o cofre antes de importar senhas.');
    }

    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecionar arquivo CSV exportado do Google Chrome',
      properties: ['openFile'],
      filters: [
        { name: 'Arquivo CSV', extensions: ['csv'] },
        { name: 'Todos os arquivos', extensions: ['*'] }
      ]
    });

    if (result.canceled || result.filePaths.length === 0) return null;

    const filePath = result.filePaths[0];
    const stat = await fs.stat(filePath);
    if (stat.size > 20 * 1024 * 1024) {
      throw new Error('O arquivo CSV selecionado é muito grande (máximo 20 MB).');
    }

    const content = await fs.readFile(filePath, 'utf8');
    const parsed = parseChromePasswordsCsv(content);
    return {
      fileName: path.basename(filePath),
      items: parsed.items,
      skippedCount: parsed.skippedCount
    };
  });

  ipcMain.handle('clipboard:copy', (_event, text: string, clearAfterSeconds: number) => {
    clipboard.writeText(text);
    lastCopiedValue = text;

    if (clipboardTimer) {
      clearTimeout(clipboardTimer);
      clipboardTimer = null;
    }

    if (clearAfterSeconds > 0) {
      clipboardTimer = setTimeout(() => {
        if (clipboard.readText() === lastCopiedValue) {
          clipboard.clear();
        }
        clipboardTimer = null;
      }, clearAfterSeconds * 1000);
    }
  });
}

app.whenReady().then(async () => {
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
  const portableDataDir = portableDir ? path.join(portableDir, 'vault-pro') : null;
  const configDir = portableDataDir || app.getPath('userData');
  const defaultVaultDir = portableDataDir || path.join(app.getPath('documents'), 'VaultPro');

  settingsStore = new SettingsStore(configDir, defaultVaultDir);
  currentSettings = await settingsStore.load();

  // Em modo portátil (ex: pendrive), se a letra do drive mudou em outro PC,
  // tenta localizar o mesmo arquivo .vlt na subpasta vault-pro ou junto ao executável.
  if (portableDir && !(await fileExists(currentSettings.vaultPath))) {
    const vaultFileName = path.basename(currentSettings.vaultPath);
    const candidates = [
      ...(portableDataDir ? [path.join(portableDataDir, vaultFileName)] : []),
      path.join(portableDir, vaultFileName)
    ];

    for (const candidate of candidates) {
      if (await fileExists(candidate)) {
        currentSettings.vaultPath = candidate;
        await settingsStore.save(currentSettings);
        break;
      }
    }
  }

  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  clearActiveSession();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
