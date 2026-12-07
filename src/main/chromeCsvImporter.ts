import crypto from 'node:crypto';
import { VaultField, VaultItem } from '../shared/types';

export const IMPORTED_CATEGORY_ID = 'cat-imported';
export const IMPORTED_CATEGORY_NAME = 'Importados';

export interface ParsedChromeCsv {
  items: VaultItem[];
  skippedCount: number;
}

/**
 * Parse RFC-4180 style CSV content into rows of string cells.
 * Handles UTF-8 BOM, CRLF/LF, quoted values, escaped quotes (""), and embedded newlines.
 */
export function parseCsvRows(rawContent: string): string[][] {
  const content = rawContent.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];

    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }

    if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && content[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      continue;
    }

    currentCell += ch;
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0));
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase();
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  return headers.findIndex((h) => candidates.includes(h));
}

function deriveTitle(name: string, url: string, username: string): string {
  if (name) return name;
  if (url) {
    try {
      const parsed = new URL(url.includes('://') ? url : `https://${url}`);
      const host = parsed.hostname.replace(/^www\./i, '');
      if (host) return host;
    } catch {
      return url;
    }
  }
  if (username) return username;
  return 'Login importado';
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/**
 * Parse a Google Chrome (or Chromium-based browser) exported passwords CSV into VaultItem entries.
 */
export function parseChromePasswordsCsv(
  rawContent: string,
  categoryId: string = IMPORTED_CATEGORY_ID
): ParsedChromeCsv {
  const rows = parseCsvRows(rawContent);
  if (rows.length === 0) {
    throw new Error('O arquivo CSV está vazio.');
  }

  const headers = rows[0].map(normalizeHeader);
  const nameIdx = findColumnIndex(headers, ['name', 'nome', 'title', 'título']);
  const urlIdx = findColumnIndex(headers, ['url', 'origin', 'site', 'website']);
  const userIdx = findColumnIndex(headers, ['username', 'user', 'nome de usuário', 'usuário', 'usuario', 'login']);
  const passIdx = findColumnIndex(headers, ['password', 'pass', 'senha']);
  const noteIdx = findColumnIndex(headers, ['note', 'notes', 'nota', 'notas', 'observação', 'observações']);

  if (passIdx === -1 || (urlIdx === -1 && userIdx === -1)) {
    throw new Error(
      'Formato CSV não reconhecido. Exporte as senhas diretamente pelo Google Chrome (colunas name, url, username, password).'
    );
  }

  const now = new Date().toISOString();
  const items: VaultItem[] = [];
  let skippedCount = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const name = nameIdx >= 0 ? (row[nameIdx] ?? '').trim() : '';
    const url = urlIdx >= 0 ? (row[urlIdx] ?? '').trim() : '';
    const username = userIdx >= 0 ? (row[userIdx] ?? '').trim() : '';
    const password = passIdx >= 0 ? (row[passIdx] ?? '') : '';
    const note = noteIdx >= 0 ? (row[noteIdx] ?? '').trim() : '';

    if (!password && !username) {
      skippedCount += 1;
      continue;
    }

    const fields: VaultField[] = [];
    if (url) {
      fields.push({ id: makeId('fld'), label: 'Site', value: url, isSecret: false });
    }
    if (username) {
      fields.push({ id: makeId('fld'), label: 'Usuário', value: username, isSecret: false });
    }
    if (password) {
      fields.push({ id: makeId('fld'), label: 'Senha', value: password, isSecret: true });
    }

    items.push({
      id: makeId('itm'),
      title: deriveTitle(name, url, username),
      categoryId,
      notes: note,
      fields,
      favorite: false,
      highlighted: false,
      createdAt: now,
      updatedAt: now
    });
  }

  if (items.length === 0) {
    throw new Error('Nenhuma senha válida encontrada no arquivo CSV selecionado.');
  }

  return { items, skippedCount };
}
