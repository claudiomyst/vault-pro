import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { VaultData } from '../shared/types';

const FILE_MAGIC = Buffer.from('VLT1', 'ascii'); // 4 bytes header
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const PBKDF2_ITERATIONS = 600_000;

export interface DerivedVaultKey {
  salt: Buffer;
  key: Buffer;
}

/**
 * Derive a 256-bit encryption key from the master password and salt.
 */
function deriveKey(masterPassword: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(masterPassword, salt, PBKDF2_ITERATIONS, KEY_LENGTH, 'sha256', (err, key) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(key);
    });
  });
}

/**
 * Derive a reusable vault key + salt pair for the current unlocked session.
 */
export async function deriveVaultKey(
  masterPassword: string,
  existingSalt?: Buffer
): Promise<DerivedVaultKey> {
  if (!masterPassword) {
    throw new Error('A senha mestre não pode estar vazia.');
  }
  const salt = existingSalt ? Buffer.from(existingSalt) : crypto.randomBytes(SALT_LENGTH);
  const key = await deriveKey(masterPassword, salt);
  return { salt, key };
}

/**
 * Create a fresh default vault structure with starter categories.
 */
export function createEmptyVaultData(): VaultData {
  return {
    version: 1,
    categories: [
      { id: 'cat-sites', name: 'Sites & Logins', icon: 'globe' },
      { id: 'cat-banks', name: 'Bancos & Cartões', icon: 'card' },
      { id: 'cat-codes', name: 'Códigos & 2FA', icon: 'key' },
      { id: 'cat-api', name: 'Chaves de API', icon: 'code' }
    ],
    items: [],
    updatedAt: new Date().toISOString()
  };
}

/**
 * Encrypt VaultData using an already-derived key and a fresh random IV.
 */
export function encryptVaultDataWithKey(data: VaultData, derived: DerivedVaultKey): Buffer {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', derived.key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([FILE_MAGIC, derived.salt, iv, authTag, encrypted]);
}

/**
 * Encrypt VaultData using AES-256-GCM and return the binary buffer.
 */
export async function encryptVaultData(data: VaultData, masterPassword: string): Promise<Buffer> {
  const derived = await deriveVaultKey(masterPassword);
  return encryptVaultDataWithKey(data, derived);
}

/**
 * Decrypt a binary buffer into VaultData and return the derived session key.
 */
export async function decryptVaultDataWithKey(
  fileBuffer: Buffer,
  masterPassword: string
): Promise<{ data: VaultData; derived: DerivedVaultKey }> {
  const minLength = FILE_MAGIC.length + SALT_LENGTH + IV_LENGTH + AUTH_TAG_LENGTH + 1;
  if (fileBuffer.length < minLength) {
    throw new Error('Arquivo de cofre inválido ou corrompido.');
  }

  const magic = fileBuffer.subarray(0, FILE_MAGIC.length);
  if (!magic.equals(FILE_MAGIC)) {
    throw new Error('Formato de arquivo não reconhecido como cofre Vault Pro.');
  }

  let offset = FILE_MAGIC.length;
  const salt = Buffer.from(fileBuffer.subarray(offset, offset + SALT_LENGTH));
  offset += SALT_LENGTH;

  const iv = fileBuffer.subarray(offset, offset + IV_LENGTH);
  offset += IV_LENGTH;

  const authTag = fileBuffer.subarray(offset, offset + AUTH_TAG_LENGTH);
  offset += AUTH_TAG_LENGTH;

  const ciphertext = fileBuffer.subarray(offset);
  const key = await deriveKey(masterPassword, salt);

  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString('utf8')) as VaultData;

    if (!parsed || !Array.isArray(parsed.categories) || !Array.isArray(parsed.items)) {
      throw new Error('Estrutura interna do cofre inválida.');
    }
    return { data: parsed, derived: { salt, key } };
  } catch {
    throw new Error('Senha mestre incorreta ou arquivo de cofre adulterado.');
  }
}

/**
 * Decrypt a binary buffer into VaultData, validating magic header and authTag.
 */
export async function decryptVaultData(fileBuffer: Buffer, masterPassword: string): Promise<VaultData> {
  const { data } = await decryptVaultDataWithKey(fileBuffer, masterPassword);
  return data;
}

/**
 * Translate low-level filesystem errors into clear user-facing messages in pt-BR.
 */
export function mapVaultFsError(
  err: unknown,
  filePath: string,
  operation: 'save' | 'load' = 'save'
): Error {
  const fsErr = err as NodeJS.ErrnoException | null | undefined;
  const code = fsErr?.code;
  const dir = path.dirname(filePath);
  const resolvedDir = path.resolve(dir);
  const isRootDir = resolvedDir === path.parse(resolvedDir).root;

  switch (code) {
    case 'EPERM':
    case 'EACCES':
      if (operation === 'save' && isRootDir) {
        const examplePath = path.join(resolvedDir, 'VaultPro', path.basename(filePath) || 'meu-cofre.vlt');
        return new Error(
          `Não foi possível salvar diretamente na raiz da unidade (${resolvedDir}). Escolha uma subpasta, como ${examplePath}, ou verifique se o dispositivo está protegido contra gravação.`
        );
      }
      return new Error(
        operation === 'save'
          ? 'Sem permissão para gravar neste local. Escolha outra pasta ou verifique se o dispositivo não está protegido contra gravação.'
          : 'Sem permissão para acessar o arquivo do cofre neste local. Verifique as permissões da pasta ou do dispositivo.'
      );
    case 'EROFS':
      return new Error(
        'O dispositivo ou pasta selecionada está em modo somente leitura. Escolha outro local para salvar o cofre.'
      );
    case 'ENOENT':
      return new Error(
        operation === 'save'
          ? 'O local ou unidade de destino não foi encontrado. Verifique se o pendrive ou pasta está conectado e acessível.'
          : 'Arquivo do cofre não encontrado neste local. Verifique se o pendrive está conectado ou selecione outro arquivo.'
      );
    case 'ENOSPC':
      return new Error('Espaço insuficiente no dispositivo selecionado para salvar o cofre.');
    case 'EBUSY':
      return new Error(
        'O arquivo ou pasta está em uso por outro programa. Feche outros aplicativos e tente novamente.'
      );
    case 'ENOTDIR':
    case 'EISDIR':
      return new Error('O caminho informado é inválido para um arquivo de cofre (.vlt).');
    default:
      if (err instanceof Error && !code) {
        return err;
      }
      return new Error(
        operation === 'save'
          ? 'Não foi possível salvar o arquivo do cofre neste local. Tente escolher uma subpasta ou outro dispositivo.'
          : 'Não foi possível abrir o arquivo do cofre neste local. Verifique se a unidade está conectada e acessível.'
      );
  }
}

async function writeEncryptedPayload(filePath: string, payload: Buffer): Promise<void> {
  const dir = path.dirname(filePath);
  const resolvedDir = path.resolve(dir);
  const isRootDir = resolvedDir === path.parse(resolvedDir).root;
  const tempPath = `${filePath}.tmp`;

  try {
    // Avoid calling mkdir on drive roots (e.g. F:\), which throws EPERM on Windows.
    if (!isRootDir) {
      await fs.mkdir(dir, { recursive: true });
    }
    await fs.writeFile(tempPath, payload);
    await fs.rename(tempPath, filePath);
  } catch (err) {
    await fs.unlink(tempPath).catch(() => undefined);
    console.error('[Vault Pro] Erro ao salvar arquivo do cofre:', err);
    throw mapVaultFsError(err, filePath, 'save');
  }
}

/**
 * Save encrypted vault atomically using an already-derived session key.
 */
export async function saveVaultFileWithKey(
  filePath: string,
  data: VaultData,
  derived: DerivedVaultKey
): Promise<void> {
  const payload = encryptVaultDataWithKey(data, derived);
  await writeEncryptedPayload(filePath, payload);
}

/**
 * Save encrypted vault atomically to the user-configured path.
 */
export async function saveVaultFile(filePath: string, data: VaultData, masterPassword: string): Promise<void> {
  const payload = await encryptVaultData(data, masterPassword);
  await writeEncryptedPayload(filePath, payload);
}

/**
 * Read and decrypt an existing vault file from disk, returning data and derived key.
 */
export async function loadVaultFileWithKey(
  filePath: string,
  masterPassword: string
): Promise<{ data: VaultData; derived: DerivedVaultKey }> {
  let buffer: Buffer;
  try {
    buffer = await fs.readFile(filePath);
  } catch (err) {
    console.error('[Vault Pro] Erro ao ler arquivo do cofre:', err);
    throw mapVaultFsError(err, filePath, 'load');
  }
  return decryptVaultDataWithKey(buffer, masterPassword);
}

/**
 * Read and decrypt an existing vault file from disk.
 */
export async function loadVaultFile(filePath: string, masterPassword: string): Promise<VaultData> {
  const { data } = await loadVaultFileWithKey(filePath, masterPassword);
  return data;
}
