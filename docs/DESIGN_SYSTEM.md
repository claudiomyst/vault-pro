# Design System — Vault Pro

Este documento define os tokens visuais, componentes e estados do **Vault Pro**, com estética sóbria de aplicativo desktop Windows: superfícies escuras definidas por contraste de tom (sem excesso de bordas), cantos discretos (`<= 6px`) e acento em vermelho (`#EF4444`).

---

## 1. Paleta de Cores e Temas (Tokens CSS)

O aplicativo suportará três modos de aparência configuráveis pelo usuário: **Escuro**, **Claro** e **Sistema** (segue automaticamente o tema claro/escuro do Windows via `nativeTheme` do Electron), além de **personalização livre das 4 cores principais** (`Fundo principal`, `Barra lateral`, `Cor de destaque/botões` e `Cor dos textos`) diretamente nas **Configurações**, com opção de restaurar o padrão a qualquer momento.

### Tema Escuro (`[data-theme="dark"]`, padrão)

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--bg-base` | `#070708` | Fundo principal da janela e área de conteúdo |
| `--bg-sidebar` | `#111114` | Fundo da barra lateral e barra de título |
| `--bg-surface` | `#111114` | Painéis principais (detalhes, modais, card de desbloqueio) |
| `--bg-card` | `#18181C` | Superfície de itens da lista, campos e inputs |
| `--bg-card-hover` | `#202026` | Estado hover de itens e botões secundários |
| `--bg-card-active` | `#24242B` | Item selecionado na lista |
| `--bg-input` | `#0C0C0F` | Fundo de campos de entrada editáveis |
| `--border-subtle` | `rgba(255, 255, 255, 0.06)` | Usada apenas em divisores estruturais ou inputs em foco |
| `--accent` | `#EF4444` | Cor primária de botões principais, destaques e ações-chave |
| `--accent-hover` | `#DC2626` | Estado hover do botão primário |
| `--accent-soft` | `rgba(239, 68, 68, 0.14)` | Fundo sutil para item ativo ou tag de destaque |
| `--success` | `#22C55E` | Confirmação de cópia (`Copiado!`) e status positivo |
| `--success-soft` | `rgba(34, 197, 94, 0.14)` | Fundo do estado `Copiado!` |
| `--warning` | `#FBBF24` | Ícone de favorito |
| `--danger` | `#EF4444` | Ações destrutivas e mensagens de erro |
| `--text-primary` | `#E4E4E9` | Títulos e valores principais |
| `--text-secondary` | `#B5B6BE` | Textos padrão, itens de menu, labels e observações |
| `--text-muted` | `#71717A` | Placeholders, rótulos secundários e metadados |

### Tema Claro (`[data-theme="light"]`)

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--bg-base` | `#F4F4F6` | Fundo principal da janela |
| `--bg-sidebar` | `#EAEAEF` | Fundo da barra lateral |
| `--bg-surface` | `#FFFFFF` | Painéis principais |
| `--bg-card` | `#F8F8FA` | Cards da lista e linhas de campo |
| `--bg-card-hover` | `#EFEFF4` | Hover de cards e botões secundários |
| `--bg-card-active` | `#E5E5EC` | Item selecionado |
| `--bg-input` | `#FFFFFF` | Campos de entrada |
| `--border-subtle` | `rgba(0, 0, 0, 0.08)` | Apenas divisores estruturais e foco |
| `--accent` | `#EF4444` | Cor primária de botões e destaques |
| `--accent-hover` | `#DC2626` | Hover do botão primário |
| `--accent-soft` | `rgba(239, 68, 68, 0.12)` | Fundo sutil de destaque |
| `--success` | `#16A34A` | Confirmação de cópia (`Copiado!`) |
| `--success-soft` | `rgba(22, 163, 74, 0.12)` | Fundo do estado `Copiado!` |
| `--warning` | `#D97706` | Ícone de favorito |
| `--danger` | `#DC2626` | Erros e ações destrutivas |
| `--text-primary` | `#111114` | Títulos e valores principais |
| `--text-secondary` | `#4B4C56` | Textos padrão e labels |
| `--text-muted` | `#71717A` | Placeholders e metadados |

---

## 2. Tipografia

- **Família principal (UI):** `'Inter', 'Segoe UI', system-ui, sans-serif`
- **Família monoespaçada (Senhas, Códigos, Caminhos de arquivo):** `'JetBrains Mono', 'Cascadia Code', monospace`
- **Escala:**
  - Título de página (`section-title`): `20px` / `600` / `letter-spacing: -0.015em`
  - Título do item (`detail-title`): `17px` / `600`
  - Nome da marca (`brand-title`): `15px` / `600`
  - Valor de campo (`field-value`): `13.5px` / `500`
  - Texto padrão e botões: `13px` / `500–600`
  - Subtítulos e metadados: `12px` / `400–500`
  - Rótulos de campo (`field-label`, `nav-label`): `11px` / `600` / `uppercase` / `letter-spacing: 0.05em`

---

## 3. Espaçamento, Superfícies e Raios

- **Regra de bordas:** Evitar bordas em cards, itens de lista, botões secundários e linhas de campo. A separação visual é feita por contraste entre `#070708`, `#111114` e `#18181C`. Bordas (`1px solid`) são usadas apenas quando realmente necessárias (ex.: divisor entre sidebar e conteúdo, estado `:focus-visible` de um input ou indicador lateral de seleção/destaque).
- **Raios de borda (máximo `6px`):**
  - Painéis, cards, botões e inputs: `6px`
  - Badges, tags e atalhos (`kbd`): `4px`
- **Grade de espaçamento:** múltiplos de `4px` (`4px`, `8px`, `12px`, `16px`, `20px`, `24px`).

---

## 4. Layout e Janela Windows

- **Barra de título customizada:** `36px` de altura em `#111114`, arrastável (`-webkit-app-region: drag`), com ícone + título à esquerda e controles nativos (`Minimizar`, `Maximizar/Restaurar`, `Fechar`) à direita (`-webkit-app-region: no-drag`).
- **Sidebar fixa:** `240px` de largura em `#111114`, com categorias no topo e indicador do arquivo `.vlt` + `Configurações` + `Bloquear` no rodapé.
- **Área principal:** Fundo `#070708`, topbar de busca (`Ctrl + K`) + botão `+ Novo item` (`#EF4444`), seguida por layout dividido (*master-detail*): lista de itens à esquerda (`320px`) e painel de detalhes (`#111114`) à direita.

---

## 5. Componentes e Estados Obrigatórios

- **Botões e Inputs:** Estados `default`, `hover`, `focus-visible`, `active`, `disabled` e `loading`.
- **Linha de Campo (`Label + Valor`):** Exibe o rótulo definido pelo usuário, suporta modo secreto (`••••••`) com botão de revelar/ocultar e botão `Copiar` com feedback imediato `Copiado!`.
- **Estados Vazios:** Categoria sem itens ou busca sem resultados exibe mensagem clara com ação direta `+ Novo item`.
