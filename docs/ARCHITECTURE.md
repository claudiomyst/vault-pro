# Arquitetura e Estrutura do Projeto

Este documento descreve a organização interna do código-fonte do **Vault Pro** para desenvolvedores e contribuidores.

## Estrutura de Pastas

```text
vault-pro/
├── build/
│   ├── icon.ico                   # Ícone multi-resolução para executável Windows
│   └── icon.png                   # Ícone PNG usado na janela principal
├── docs/
│   ├── ARCHITECTURE.md            # Este documento
│   ├── DESIGN_SYSTEM.md           # Tokens visuais, temas e regras de interface
│   ├── screenshots/               # Capturas de tela usadas no README
│   └── testes/                    # Roteiros de teste manual
├── scripts/
│   └── copy-assets.js             # Copia assets da interface e ícone para dist/
├── src/
│   ├── main/
│   │   ├── main.ts                # Janela Electron, IPC, diálogos nativos e modo portátil
│   │   ├── preload.ts             # Ponte segura (contextIsolation)
│   │   ├── cryptoVault.ts         # Criptografia AES-256-GCM + PBKDF2-SHA256
│   │   ├── chromeCsvImporter.ts   # Parser RFC-4180 para CSV de senhas do Chrome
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
│   ├── chromeCsvImporter.test.ts  # Testes unitários do importador CSV
│   └── cryptoVault.test.ts        # Testes unitários de criptografia e arquivo .vlt
├── package.json
├── tsconfig.json
└── tsconfig.renderer.json
```

## Modelo de Segurança

- **Isolamento de contexto:** A interface roda com `contextIsolation: true`, `nodeIntegration: false` e `sandbox: true`, comunicando-se com o processo principal apenas via canais IPC declarados em `src/main/preload.ts`.
- **Criptografia local:** Os dados são serializados e criptografados em `src/main/cryptoVault.ts` usando **AES-256-GCM** com chave derivada via **PBKDF2-SHA256** (`600.000` iterações, padrão OWASP) e IV aleatório a cada gravação. A chave derivada é zerada da memória ao bloquear ou encerrar o app.
- **Sem rede ou telemetria:** O aplicativo não realiza conexões externas.
