import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createEmptyVaultData,
  decryptVaultData,
  encryptVaultData,
  loadVaultFile,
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
