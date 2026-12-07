# Roteiro de Teste — Importação de Senhas do Chrome (CSV)

## Pré-requisitos
- Build atualizado (`npm run build`).
- Para testar o fluxo de **primeiro acesso**, garanta que não exista cofre configurado (ou use um caminho de novo cofre) e que `chromeImportPrompted` esteja `false` (ou ausente) no `settings.json`.

## Passo a passo

1. **Abertura na primeira vez:**
   - Inicie o aplicativo (`npm start`).
   - Crie um novo cofre definindo uma senha mestre e confirmando.
   - **Esperado:** Ao entrar na tela principal do cofre pela primeira vez, o modal **"Importar senhas do Google Chrome"** abre automaticamente.

2. **Link para o gerenciador de senhas do Chrome:**
   - No modal, clique no link `chrome://password-manager/settings`.
   - **Esperado:** Se o Google Chrome estiver instalado nos caminhos padrão do Windows, o Chrome abre diretamente na tela de configurações de senhas e uma mensagem orientativa aparece no modal. Caso não encontre o Chrome, o link é copiado para a área de transferência e a mensagem informa isso.

3. **Exportação e pré-visualização do CSV:**
   - No Chrome, exporte as senhas em `.csv` (ou utilize um `.csv` de teste no formato `name,url,username,password,note`).
   - Clique em **Selecionar arquivo CSV...** no modal e escolha o arquivo.
   - **Esperado:** O modal exibe a caixa verde com a quantidade exata de senhas encontradas e o botão **Importar X senha(s)**.
   - Teste também selecionar um arquivo inválido/vazio para confirmar que a mensagem de erro aparece no modal sem fechar ou travar.

4. **Confirmação e criação da categoria `Importados`:**
   - Clique em **Importar X senha(s)**.
   - **Esperado:**
     - A categoria **Importados** é criada automaticamente na barra lateral (caso ainda não exista).
     - Todos os itens importados ficam atribuídos à categoria **Importados** com os campos `Site`, `Usuário` e `Senha` (oculto por padrão).
     - A barra lateral seleciona a categoria **Importados** e exibe os itens.

5. **Não repetir no próximo acesso + acesso pelas Configurações:**
   - Feche e abra o aplicativo novamente (ou bloqueie e desbloqueie o cofre).
   - **Esperado:** O modal de importação **não** abre automaticamente de novo.
   - Abra **Configurações** → seção **Armazenamento do Cofre** → clique em **Importar do Chrome (CSV)...**.
   - **Esperado:** O modal abre normalmente para novas importações e reutiliza a categoria **Importados** existente sem duplicá-la.
