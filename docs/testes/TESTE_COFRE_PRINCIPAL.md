# Roteiro de Teste Manual — Vault Pro

Este roteiro cobre os principais fluxos do **Vault Pro** no Windows após a compilação.

## Como iniciar o aplicativo
No terminal, dentro de `C:\vault-pro`:
```powershell
npm start
```
*(Ou, caso queira gerar o `.exe` instalável e portátil em `C:\vault-pro\release`, execute `npm run dist:win`.)*

---

## Casos de Teste

1. **Criação do cofre e escolha do local de armazenamento**
   - Na tela inicial, clique em **Alterar...** ao lado do caminho do cofre e escolha uma pasta de sua preferência (ex.: `D:\Cofre\meu-cofre.vlt`).
   - Digite uma senha mestre, confirme-a e clique em **Criar e Abrir Cofre**.
   - **Esperado:** O arquivo `.vlt` é criado no caminho escolhido e a tela principal abre exibindo as 4 categorias iniciais.

2. **Validação de senha mestre incorreta**
   - Clique em **Bloquear** no rodapé da barra lateral.
   - Digite uma senha errada e clique em **Desbloquear**.
   - **Esperado:** Mensagem de erro inline `"Senha mestre incorreta ou arquivo de cofre adulterado."`, mantendo o cofre fechado.

3. **Cadastro de item com campos dinâmicos (Label + Valor)**
   - Clique em **+ Novo item**.
   - Informe o nome (ex.: `Site Exemplo`), escolha a categoria e teste adicionar/remover campos (ex.: `Site: https://exemplo.com.br` e `Senha` marcado como **Secreto**).
   - Teste o botão **Gerar** para preencher uma senha forte automaticamente.
   - Marque **Destaque** ou **Favorito** e clique em **Salvar item**.
   - **Esperado:** O item aparece na lista e exibe o selo **Destaque** quando marcado.

4. **Cópia rápida com 1 clique e revelar/ocultar**
   - No painel de detalhes, clique no ícone de olho para revelar e ocultar um campo secreto.
   - Clique em **Copiar** em qualquer campo.
   - **Esperado:** O botão muda para `✓ Copiado!` e o texto é copiado para a área de transferência (sendo limpo automaticamente após o tempo configurado).

5. **Personalização de tema e cores**
   - Clique em **Configurações** no rodapé da barra lateral.
   - Alterne entre **Escuro**, **Claro** e **Sistema**.
   - Altere uma das 4 cores personalizadas (Fundo principal, Barra lateral, Botões/Destaque, Textos) e clique em **Restaurar padrão**.
   - **Esperado:** As cores mudam em tempo real e persistem ao reabrir o programa.

6. **Mover cofre e exportar backup**
   - Em **Configurações**, teste **Mover cofre para outra pasta...** e **Exportar backup (.vlt)**.
   - **Esperado:** O arquivo é movido/copiado mantendo a criptografia AES-256-GCM e o novo caminho aparece no rodapé da sidebar.
