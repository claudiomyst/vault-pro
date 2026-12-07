# Vault Pro

Aplicativo desktop para Windows focado em privacidade e segurança local para armazenar senhas, códigos de recuperação, chaves de API e quaisquer dados estruturados em pares dinâmicos (**Label + Valor**), protegidos por senha mestre com criptografia **AES-256-GCM**.

> [!NOTE]
> **Leve seu cofre com você (Versão Portátil / Pendrive):** além do instalador tradicional, o Vault Pro conta com uma versão 100% portátil. Basta colocá-la em um pendrive junto com seu arquivo `.vlt` para carregar suas senhas e dados mais importantes no bolso e abrir em qualquer computador Windows, sem precisar instalar nada.

---

## Capturas de Tela

*(Clique em qualquer imagem para ampliar em tamanho original)*

| Tela Principal | Tela de Desbloqueio / Cadastro |
| :---: | :---: |
| [<img src="docs/screenshots/main-screen.png" width="420" alt="Tela Principal do Vault Pro" />](docs/screenshots/main-screen.png) | [<img src="docs/screenshots/unlock-screen.png" width="420" alt="Tela de Desbloqueio do Vault Pro" />](docs/screenshots/unlock-screen.png) |
| **Configurar Categorias** | **Configurações e Cores HEX** |
| [<img src="docs/screenshots/categories-modal.png" width="420" alt="Configurar Categorias" />](docs/screenshots/categories-modal.png) | [<img src="docs/screenshots/settings-modal.png" width="420" alt="Configurações e Cores HEX" />](docs/screenshots/settings-modal.png) |
| **Edição em Lote (Tema Escuro)** | **Edição em Lote (Tema Claro)** |
| [<img src="docs/screenshots/bulk-edit-dark.jpg" width="420" alt="Edição em Lote - Tema Escuro" />](docs/screenshots/bulk-edit-dark.jpg) | [<img src="docs/screenshots/bulk-edit-light.jpg" width="420" alt="Edição em Lote - Tema Claro" />](docs/screenshots/bulk-edit-light.jpg) |
| **Desbloqueio (Tema Claro)** | **Transparência da Janela** |
| [<img src="docs/screenshots/unlock-light.png" width="420" alt="Desbloqueio - Tema Claro" />](docs/screenshots/unlock-light.png) | [<img src="docs/screenshots/window-transparency.jpg" width="420" alt="Transparência da Janela" />](docs/screenshots/window-transparency.jpg) |

---

## Principais Funcionalidades

- **Campos dinâmicos (`Label + Valor`):** Cadastre qualquer tipo de informação (ex.: `Site: ...`, `Usuário: ...`, `Senha: ...`, `PIN de Suporte: ...`) e marque individualmente quais campos devem ficar ocultos por padrão (`Secreto`).
- **Importação guiada do Google Chrome (CSV):** No primeiro acesso (ou pelas Configurações), importe suas senhas salvas do Chrome diretamente para a categoria **Importados** para organizar depois.
- **Cópia rápida com 1 clique:** Copie qualquer campo diretamente para a área de transferência com confirmação visual (`✓ Copiado!`) e limpeza automática configurável.
- **Criptografia local real (AES-256-GCM):** Todos os dados ficam salvos em um único arquivo `.vlt` criptografado com chave derivada da senha mestre via **PBKDF2-SHA256** (600.000 iterações, padrão OWASP). A senha mestre não fica guardada após a abertura, a chave de sessão é apagada da memória ao bloquear e o aplicativo opera com isolamento interno de segurança e bloqueio de navegações externas. Nada é enviado para a nuvem ou gravado em texto puro.
- **Medidor de força da senha:** Ao criar um novo cofre (mínimo de 6 caracteres), barras visuais e alertas orientam em tempo real o nível de segurança da senha mestre escolhida.
- **Escolha onde salvar e múltiplos cofres:** Você define (digitando ou pelo seletor de pastas) onde o arquivo `.vlt` fica guardado, podendo manter vários cofres independentes com senhas diferentes.
- **Modo 100% Portátil (Pendrive):** Ao gerar o executável portátil (`npm run dist:win`), o programa salva `settings.json` na mesma pasta do executável e reencontra o arquivo `.vlt` automaticamente mesmo que a letra da unidade mude em outro computador.
- **Organização e produtividade:**
  - Gerenciador de categorias (**Configurar categorias**) para adicionar, reordenar e excluir categorias.
  - Seleção múltipla de itens (**Editar**) para exclusão em lote.
  - Busca instantânea (`Ctrl + K`) por título, label, valor público ou observações.
  - Filtros rápidos: **Todos**, **Destaques**, **Favoritos** e **Recentes**.
  - Templates rápidos (*Login de Site*, *Chave de API*, *Código / PIN*) e gerador de senhas fortes integrado.
- **Aparência e janela Windows:**
  - Barra de título customizada (minimizar, maximizar/restaurar, fechar).
  - Botão de **fixar sempre no topo** (`Always on Top` em nível `screen-saver`) para manter o cofre visível sobre outros programas.
  - **Transparência da janela** configurável (padrão `100%`, ajustável entre `65%` e `100%`).
  - Seletor de tema (**Escuro**, **Claro**, **Sistema**) e personalização das 4 cores principais com suporte a código HEX (`#1D1B1C`).
- **Bloqueio automático:** Tranca o cofre após tempo configurável de inatividade.

---

## Como Baixar o Código e Compilar sua Própria Versão

Por ser um programa que lida com dados sensíveis, qualquer pessoa pode auditar o código-fonte e gerar o seu próprio `.exe` no Windows em poucos minutos, sem precisar confiar em executáveis pré-compilados.

### 1. Pré-requisitos
- **Node.js 20 ou superior** ([nodejs.org](https://nodejs.org/))
- **Git** ([git-scm.com](https://git-scm.com/))

### 2. Passo a passo no PowerShell

```powershell
# 1. Clonar o repositório
git clone https://github.com/claudiomyst/vault-pro.git
cd vault-pro

# 2. Instalar as dependências
npm install

# 3. (Opcional) Rodar os testes automatizados
npm test

# 4. Abrir em modo de desenvolvimento
npm start
```

### 3. Gerar o seu próprio `.exe` para Windows

```powershell
npm run dist:win
```

Ao final do comando, os executáveis serão criados na pasta `release/`:
- **`Vault Pro 1.1.0.exe`**: versão portátil (basta copiar para qualquer pasta ou pendrive junto com seu arquivo `.vlt`, sem instalação).
- **`Vault Pro Setup 1.1.0.exe`**: instalador padrão para Windows (NSIS).

*(Pastas intermediárias como `release/win-unpacked/` e arquivos `.yml`/`.blockmap` são auxiliares de build e podem ser removidos após gerar os executáveis.)*

### 4. Ou peça para uma IA fazer tudo por você

Se preferir usar um assistente de IA com acesso ao terminal (como Antigravity, Cursor, Claude Code ou similar), basta copiar e enviar o prompt abaixo:

```text
Clone o repositório https://github.com/claudiomyst/vault-pro.git para uma pasta local (ex: C:\vault-pro).
Antes de executar qualquer coisa, faça uma auditoria rápida nos arquivos em src/main/ (especialmente cryptoVault.ts, main.ts e preload.ts) para confirmar que os dados ficam apenas locais e criptografados, sem envio para rede externa.
Em seguida, instale as dependências (npm install), execute os testes automatizados (npm test) e gere o executável para Windows (npm run dist:win), me mostrando onde ficou o arquivo .exe portátil ao final.
```

---

## Documentação Técnica e Testes

- **Arquitetura e estrutura de pastas:** consulte [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Testes automatizados (`npm test`):** os testes em [tests/cryptoVault.test.ts](tests/cryptoVault.test.ts) e [tests/chromeCsvImporter.test.ts](tests/chromeCsvImporter.test.ts) validam criptografia/descriptografia, rejeição de senha mestre incorreta, detecção de arquivo adulterado e importação CSV do Chrome.

---

## Pague um Café ao Criador

> [!TIP]
> Depois de muitos e muitos pedidos — para ser mais exato, dois pedidos — aqui está meu Pix, caso alguém queira agradecer com um café:

```text
d32ff8c2-7021-436b-b71a-f1655fb58c8f
```

*(Chave Pix aleatória — qualquer valor é totalmente opcional. Obrigado por usar o Vault Pro!)*
