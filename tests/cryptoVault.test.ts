import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createEmptyVaultData,
  decryptVaultData,
  decryptVaultDataWithKey,
  deriveVaultKey,
  encryptVaultData,
  encryptVaultDataWithKey,
  loadVaultFile,
  mapVaultFsError,
  saveVaultFile
} from '../src/main/cryptoVault';

test('encryptVaultData e decryptVaultData preservam os dados com senha correta', async () => {
  const vault = createEmptyVaultData();
  vault.items.push({
    id: 'item-1',
    title: 'Site Exemplo',
    categoryId: 'cat-sites',
    notes: 'Nota de teste',
    favorite: true,
    highlighted: true,
    fields: [
      { id: 'f1', label: 'Site', value: 'https://exemplo.com.br', isSecret: false },
      { id: 'f2', label: 'Senha', value: 'S3nh@Forte!', isSecret: true }
    ],
    createdAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z'
  });

  const encrypted = await encryptVaultData(vault, 'mestre-123');
  const decrypted = await decryptVaultData(encrypted, 'mestre-123');

  assert.equal(decrypted.items.length, 1);
  assert.equal(decrypted.items[0].title, 'Site Exemplo');
  assert.equal(decrypted.items[0].fields[1].value, 'S3nh@Forte!');
  assert.equal(decrypted.items[0].highlighted, true);
});

test('decryptVaultData rejeita senha mestre incorreta', async () => {
  const vault = createEmptyVaultData();
  const encrypted = await encryptVaultData(vault, 'senha-correta');

  await assert.rejects(
    () => decryptVaultData(encrypted, 'senha-errada'),
    /Senha mestre incorreta/
  );
});

test('decryptVaultData rejeita buffer adulterado ou formato inválido', async () => {
  const vault = createEmptyVaultData();
  const encrypted = await encryptVaultData(vault, 'senha-correta');
  encrypted[encrypted.length - 1] ^= 0xff;

  await assert.rejects(
    () => decryptVaultData(encrypted, 'senha-correta'),
    /Senha mestre incorreta ou arquivo de cofre adulterado/
  );

  await assert.rejects(
    () => decryptVaultData(Buffer.from('arquivo qualquer'), 'senha-correta'),
    /inválido/
  );
});

test('saveVaultFile e loadVaultFile funcionam em caminho customizado', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vault-pro-test-'));
  const customFile = path.join(tempDir, 'subpasta', 'meu-cofre.vlt');

  try {
    const vault = createEmptyVaultData();
    await saveVaultFile(customFile, vault, 'chave-mestre');

    const loaded = await loadVaultFile(customFile, 'chave-mestre');
    assert.equal(loaded.categories.length, 4);
    assert.equal(loaded.items.length, 0);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test('mapVaultFsError traduz EPERM/EACCES na raiz para mensagem amigável sugerindo subpasta', () => {
  const rootFile = path.join(path.parse(process.cwd()).root, 'meu-cofre.vlt');
  const err = Object.assign(new Error("EPERM: operation not permitted, mkdir 'F:\\'"), {
    code: 'EPERM'
  });

  const mapped = mapVaultFsError(err, rootFile, 'save');
  assert.match(mapped.message, /raiz da unidade/i);
  assert.match(mapped.message, /subpasta/i);
  assert.doesNotMatch(mapped.message, /EPERM|mkdir/);
});

test('mapVaultFsError traduz erros de leitura, espaço e dispositivo somente leitura', () => {
  const target = path.join(os.tmpdir(), 'cofre', 'meu-cofre.vlt');

  const roErr = Object.assign(new Error('EROFS'), { code: 'EROFS' });
  assert.match(mapVaultFsError(roErr, target, 'save').message, /somente leitura/i);

  const noSpaceErr = Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
  assert.match(mapVaultFsError(noSpaceErr, target, 'save').message, /Espaço insuficiente/i);

  const missingLoadErr = Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  assert.match(mapVaultFsError(missingLoadErr, target, 'load').message, /não encontrado/i);
});

test('deriveVaultKey e encryptVaultDataWithKey geram IV único de 12 bytes e permitem reabertura com senha mestre', async () => {
  const vault = createEmptyVaultData();
  const derived = await deriveVaultKey('senha-owasp-600k');

  const firstBuf = encryptVaultDataWithKey(vault, derived);
  const secondBuf = encryptVaultDataWithKey(vault, derived);

  // Header layout: VLT1 (4 bytes) + salt (16 bytes) + IV (12 bytes)
  const iv1 = firstBuf.subarray(20, 32);
  const iv2 = secondBuf.subarray(20, 32);

  assert.equal(iv1.length, 12);
  assert.equal(iv2.length, 12);
  assert.notEqual(Buffer.compare(iv1, iv2), 0);

  const reopened = await decryptVaultDataWithKey(secondBuf, 'senha-owasp-600k');
  assert.equal(reopened.data.categories.length, 4);
  assert.equal(Buffer.compare(reopened.derived.key, derived.key), 0);
});
