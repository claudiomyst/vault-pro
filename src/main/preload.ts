import { contextBridge, ipcRenderer } from 'electron';
import { AppSettings, ChromeImportResult, VaultData, VaultFileInfo } from '../shared/types';

export interface VaultApi {
  windowControls: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
    setOpacity: (opacity: number) => Promise<void>;
    toggleAlwaysOnTop: () => Promise<boolean>;
    onMaximizeChange: (cb: (maximized: boolean) => void) => void;
  };
  theme: {
    getSystemDark: () => Promise<boolean>;
    onSystemThemeChange: (cb: (isDark: boolean) => void) => void;
  };
  settings: {
    get: () => Promise<AppSettings>;
    update: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  };
  vault: {
    getInfo: () => Promise<VaultFileInfo>;
    chooseExistingFile: (preferredPath?: string) => Promise<VaultFileInfo | null>;
    chooseNewFileLocation: (preferredPath?: string) => Promise<VaultFileInfo | null>;
    moveVaultFile: () => Promise<VaultFileInfo | null>;
    createVault: (masterPassword: string, targetPath?: string) => Promise<VaultData>;
    unlockVault: (masterPassword: string) => Promise<VaultData>;
    saveVault: (data: VaultData) => Promise<void>;
    changeMasterPassword: (currentPassword: string, newPassword: string) => Promise<void>;
    lockVault: () => Promise<void>;
    exportBackup: () => Promise<string | null>;
    importChromeCsv: () => Promise<ChromeImportResult | null>;
  };
  clipboard: {
    copyText: (text: string, clearAfterSeconds: number) => Promise<void>;
  };
}

const api: VaultApi = {
  windowControls: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    setOpacity: (opacity) => ipcRenderer.invoke('window:set-opacity', opacity),
    toggleAlwaysOnTop: () => ipcRenderer.invoke('window:toggle-always-on-top'),
    onMaximizeChange: (cb) => {
      ipcRenderer.on('window:maximized-changed', (_event, maximized: boolean) => cb(maximized));
    }
  },
  theme: {
    getSystemDark: () => ipcRenderer.invoke('theme:get-system-dark'),
    onSystemThemeChange: (cb) => {
      ipcRenderer.on('theme:system-changed', (_event, isDark: boolean) => cb(isDark));
    }
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (partial) => ipcRenderer.invoke('settings:update', partial)
  },
  vault: {
    getInfo: () => ipcRenderer.invoke('vault:get-info'),
    chooseExistingFile: (preferredPath) => ipcRenderer.invoke('vault:choose-existing', preferredPath),
    chooseNewFileLocation: (preferredPath) => ipcRenderer.invoke('vault:choose-new', preferredPath),
    moveVaultFile: () => ipcRenderer.invoke('vault:move-file'),
    createVault: (masterPassword, targetPath) =>
      ipcRenderer.invoke('vault:create', masterPassword, targetPath),
    unlockVault: (masterPassword) => ipcRenderer.invoke('vault:unlock', masterPassword),
    saveVault: (data) => ipcRenderer.invoke('vault:save', data),
    changeMasterPassword: (currentPassword, newPassword) =>
      ipcRenderer.invoke('vault:change-password', currentPassword, newPassword),
    lockVault: () => ipcRenderer.invoke('vault:lock'),
    exportBackup: () => ipcRenderer.invoke('vault:export-backup'),
    importChromeCsv: () => ipcRenderer.invoke('vault:import-chrome-csv')
  },
  clipboard: {
    copyText: (text, clearAfterSeconds) =>
      ipcRenderer.invoke('clipboard:copy', text, clearAfterSeconds)
  }
};

contextBridge.exposeInMainWorld('vaultApi', api);
