# Vault Pro

Aplicativo desktop para Windows desenvolvido com **Electron + TypeScript** para armazenar senhas, códigos de recuperação, chaves de API e quaisquer dados estruturados em pares dinâmicos (**Label + Valor**), protegidos localmente por senha mestre.

---

## Capturas de Tela

### Tela Principal
![Tela Principal do Vault Pro](docs/screenshots/main-screen.png)

### Tela de Desbloqueio
![Tela de Desbloqueio do Vault Pro](docs/screenshots/unlock-screen.png)

---

## Principais Funcionalidades

- **Campos dinâmicos (`Label + Valor`):** Cadastre qualquer tipo de informação (ex.: `Site: ...`, `Usuário: ...`, `Senha: ...`, `PIN de Suporte: ...`) e marque individualmente quais campos devem ficar ocultos por padrão (`Secreto`).
- **Cópia rápida com 1 clique:** Copie qualquer campo diretamente para a área de transferência com confirmação visual (`✓ Copiado!`) e limpeza automática configurável.
- **Criptografia local real (AES-256-GCM):** Todos os dados ficam salvos em um único arquivo `.vlt` criptografado com chave derivada da senha mestre via **PBKDF2-SHA256** (120.000 iterações). Nada é enviado para a nuvem ou gravado em texto puro.
- **Escolha onde salvar e múltiplos cofres:** Você define em qual pasta/unidade o arquivo `.vlt` fica guardado. É possível manter vários cofres independentes (pessoal, trabalho, etc.) com senhas diferentes.
- **Modo 100% Portátil (Pendrive):** Ao gerar o executável portátil (`npm run dist:win`), o programa salva `settings.json` na mesma pasta do executável e reencontra o arquivo `.vlt` automaticamente mesmo que a letra da unidade mude em outro computador.
- **Organização e produtividade:**
  - Categorias personalizáveis na barra lateral.
  - Busca instantânea (`Ctrl + K`) por título, label, valor público ou observações.
  - Filtros rápidos: **Todos**, **Destaques**, **Favoritos** e **Recentes**.
  - Templates rápidos (*Login de Site*, *Chave de API*, *Código / PIN*) e gerador de senhas fortes integrado.
- **Aparência e janela Windows:**
  - Barra de título customizada (minimizar, maximizar/restaurar, fechar).
  - Botão de **fixar sempre no topo** (`Always on Top` em nível `screen-saver`) para manter o cofre visível sobre outros programas.
  - **Transparência da janela** configurável (padrão `98%`, ajustável entre `65%` e `100%`).
  - Seletor de tema (**Escuro**, **Claro**, **Sistema**) e personalização das 4 cores principais com opção de restaurar o padrão.
- **Bloqueio automático:** Tranca o cofre após tempo configurável de inatividade.

---

## Estrutura do Projeto

```text
vault-pro/
├── docs/
│   ├── DESIGN_SYSTEM.md           # Tokens visuais, temas e regras de interface
│   └── testes/
│       └── TESTE_COFRE_PRINCIPAL.md
├── scripts/
│   └── copy-assets.js             # Copia HTML/CSS do renderer para dist/
├── src/
│   ├── main/
│   │   ├── main.ts                # Janela Electron, IPC, diálogos nativos e modo portátil
│   │   ├── preload.ts             # Ponte segura (contextIsolation)
│   │   ├── cryptoVault.ts         # Criptografia AES-256-GCM + PBKDF2-SHA256
│   │   └── settingsStore.ts       # Persistência de configurações locais
│   ├── renderer/
│   │   ├── index.html
│   │   ├── styles/
│   │   │   ├── tokens.css
│   │   │   └── app.css
│   │   └── scripts/
│   │       └── app.ts
│   └── shared/
│       └── types.ts
├── tests/
│   └── cryptoVault.test.ts        # Testes unitários de criptografia e arquivo .vlt
├── package.json
├── tsconfig.json
└── tsconfig.renderer.json
```

---

## Como Baixar o Código e Compilar sua Própria Versão

Por ser um programa que lida com dados sensíveis, qualquer pessoa pode auditar o código-fonte (em `src/main/cryptoVault.ts` e `src/main/main.ts`) e gerar o seu próprio `.exe` no Windows em poucos minutos, sem precisar confiar em executáveis pré-compilados.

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

# 3. (Opcional) Rodar os testes de criptografia
npm test

# 4. Abrir em modo de desenvolvimento
npm start
```

### 3. Gerar o seu próprio `.exe` para Windows

```powershell
npm run dist:win
```

Ao final do comando, os executáveis serão criados na pasta `release/`:
- **`Vault Pro 1.0.0.exe`**: versão portátil (basta copiar para qualquer pasta ou pendrive junto com seu arquivo `.vlt`, sem instalação).
- **`Vault Pro Setup 1.0.0.exe`**: instalador padrão para Windows (NSIS).

*(Pastas intermediárias como `release/win-unpacked/` e arquivos `.yml`/`.blockmap` são auxiliares de build e podem ser removidos após gerar os executáveis.)*

### 4. Ou peça para uma IA fazer tudo por você

Se preferir usar um assistente de IA com acesso ao terminal (como Antigravity, Cursor, Claude Code ou similar), basta copiar e enviar o prompt abaixo:

```text
Clone o repositório https://github.com/claudiomyst/vault-pro.git para uma pasta local (ex: C:\vault-pro).
Antes de executar qualquer coisa, faça uma auditoria rápida nos arquivos em src/main/ (especialmente cryptoVault.ts, main.ts e preload.ts) para confirmar que os dados ficam apenas locais e criptografados, sem envio para rede externa.
Em seguida, instale as dependências (npm install), execute os testes automatizados (npm test) e gere o executável para Windows (npm run dist:win), me mostrando onde ficou o arquivo .exe portátil ao final.
```

---

## Testes Automatizados

```powershell
npm test
```

Os testes em [tests/cryptoVault.test.ts](tests/cryptoVault.test.ts) validam criptografia/descriptografia, rejeição de senha mestre incorreta, detecção de arquivo adulterado/inválido e salvamento em caminhos customizados.
