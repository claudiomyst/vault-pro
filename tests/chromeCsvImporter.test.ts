import assert from 'node:assert/strict';
import test from 'node:test';
import {
  IMPORTED_CATEGORY_ID,
  parseChromePasswordsCsv,
  parseCsvRows
} from '../src/main/chromeCsvImporter';

test('parseCsvRows trata BOM, aspas escapadas, vírgulas e quebras de linha internas', () => {
  const csv = '\uFEFFname,url,username,password,note\r\n"Meu, Site",https://site.com,user@mail.com,"s3nh@""com,aspas","linha 1\nlinha 2"\r\n';
  const rows = parseCsvRows(csv);

  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1], [
    'Meu, Site',
    'https://site.com',
    'user@mail.com',
    's3nh@"com,aspas',
    'linha 1\nlinha 2'
  ]);
});

test('parseChromePasswordsCsv converte senhas do Chrome para VaultItem na categoria Importados', () => {
  const csv = [
    'name,url,username,password,note',
    'GitHub,https://github.com/login,claudio,gh_pass_123,Conta principal',
    ',https://www.exemplo.com.br/auth,admin,segredo!,',
    'SemCredencial,https://vazio.com,,,'
  ].join('\n');

  const result = parseChromePasswordsCsv(csv);

  assert.equal(result.items.length, 2);
  assert.equal(result.skippedCount, 1);

  const first = result.items[0];
  assert.equal(first.title, 'GitHub');
  assert.equal(first.categoryId, IMPORTED_CATEGORY_ID);
  assert.equal(first.notes, 'Conta principal');
  assert.equal(first.fields.length, 3);
  assert.equal(first.fields[0].label, 'Site');
  assert.equal(first.fields[1].label, 'Usuário');
  assert.equal(first.fields[2].label, 'Senha');
  assert.equal(first.fields[2].isSecret, true);
  assert.equal(first.fields[2].value, 'gh_pass_123');

  const second = result.items[1];
  assert.equal(second.title, 'exemplo.com.br');
});

test('parseChromePasswordsCsv rejeita arquivo vazio ou formato inválido', () => {
  assert.throws(() => parseChromePasswordsCsv('   \n  '), /vazio/);
  assert.throws(() => parseChromePasswordsCsv('foo,bar,baz\n1,2,3'), /não reconhecido/);
});
