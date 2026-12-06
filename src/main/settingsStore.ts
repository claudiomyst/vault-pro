import fs from 'node:fs/promises';
import path from 'node:path';
import { AppSettings } from '../shared/types';

export function getDefaultSettings(defaultVaultDir: string): AppSettings {
  return {
    vaultPath: path.join(defaultVaultDir, 'meu-cofre.vlt'),
    themeMode: 'dark',
    customColors: {},
    windowOpacity: 0.98,
    autoLockMinutes: 10,
    clearClipboardSeconds: 30
  };
}

export class SettingsStore {
  private readonly filePath: string;
  private readonly defaultVaultDir: string;

  constructor(userDataDir: string, defaultVaultDir: string) {
    this.filePath = path.join(userDataDir, 'settings.json');
    this.defaultVaultDir = defaultVaultDir;
  }

  async load(): Promise<AppSettings> {
    const defaults = getDefaultSettings(this.defaultVaultDir);
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return {
        ...defaults,
        ...parsed,
        customColors: {
          ...defaults.customColors,
          ...(parsed.customColors ?? {})
        }
      };
    } catch {
      return defaults;
    }
  }

  async save(settings: AppSettings): Promise<AppSettings> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(settings, null, 2), 'utf8');
    return settings;
  }
}
