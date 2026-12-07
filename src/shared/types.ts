export type ThemeMode = 'dark' | 'light' | 'system';

export interface CustomColors {
  bgBase: string;
  bgSidebar: string;
  accent: string;
  textSecondary: string;
}

export interface AppSettings {
  vaultPath: string;
  themeMode: ThemeMode;
  customColors: Partial<CustomColors>;
  windowOpacity: number;
  autoLockMinutes: number;
  clearClipboardSeconds: number;
  chromeImportPrompted: boolean;
}

export interface VaultField {
  id: string;
  label: string;
  value: string;
  isSecret: boolean;
}

export interface VaultItem {
  id: string;
  title: string;
  categoryId: string;
  notes: string;
  fields: VaultField[];
  favorite: boolean;
  highlighted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VaultCategory {
  id: string;
  name: string;
  icon: string;
}

export interface VaultData {
  version: number;
  categories: VaultCategory[];
  items: VaultItem[];
  updatedAt: string;
}

export interface VaultFileInfo {
  path: string;
  exists: boolean;
}

export interface ChromeImportResult {
  fileName: string;
  items: VaultItem[];
  skippedCount: number;
}
