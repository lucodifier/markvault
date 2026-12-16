# Spec: Sistema de Temas (Fase 1 — Escuro, Azul e Claro)

- **ID:** `spec-themes-phase-1`
- **Status:** `executada`
- **Data:** `2026-12-16`
- **Branch:** `feature/themes-phase-1`

---

## Resumo

Introduzir suporte a três temas visuais selecionáveis no MarkVault — **Escuro (`dark`)**, **Azul (`blue`)** e **Claro (`light`)** — com seleção via modal de **Configurações** acessível por um botão com ícone de engrenagem no rodapé inferior esquerdo da barra lateral (e atalho global `Ctrl+,`). A escolha é aplicada imediatamente em toda a aplicação (layout, sidebar, preview Markdown, diálogos, editor CodeMirror 6 e diagramas Mermaid) e persistida em `localStorage` para restaurar automaticamente na próxima abertura.

---

## Motivação e Situação Atual vs Desejada

### Situação Atual
- O aplicativo possui apenas o tema escuro (`#15171b` / `#191c22` com acento sálvia `#a6b8a1`), com dezenas de cores hardcoded em `src/styles/app.css`.
- O `MarkdownEditor` usa `oneDark` e cores fixas no `EditorView.theme`.
- O `MermaidDiagram` inicializa o Mermaid uma única vez com `theme: 'dark'`.
- A barra lateral exibe o selo `LOCAL` no topo (`.brand`) e o texto `Arquivos locais · UTF-8` no rodapé (`.sidebar-footer`), sem ponto de entrada para configurações.

### Situação Desejada
- Três temas completos com tokens semânticos CSS em `:root[data-theme="..."]`:
  - **Escuro (`dark`)**: preserva a paleta atual do MarkVault.
  - **Azul (`blue`)**: paleta azul-marinho profundo (`#0b1220` / `#0f1829`) com acento azul-celeste (`#38bdf8`), brilho radial sutil na tela inicial e superfícies navy elevadas.
  - **Claro (`light`)**: paleta clara de alto contraste (`#f3f5f8` / `#ffffff`) com texto escuro confortável e acento verde-sálvia escuro (`#2f6f52`).
- Botão de engrenagem (`Settings`) no rodapé inferior esquerdo (`.sidebar-footer`), substituindo o texto `Arquivos locais · UTF-8`, além do atalho global `Ctrl+,`.
- Remoção do label `LOCAL` no topo da barra lateral.
- Modal `SettingsDialog` (Radix Dialog) com cartões visuais de seleção de tema e aplicação instantânea.
- Persistência em `localStorage` (`markvault:theme`) aplicada antes do primeiro render em `main.tsx`.

---

## Arquitetura Proposta e Contratos

### Store de Tema (`src/stores/theme.ts`)
- `export type ThemeId = 'dark' | 'blue' | 'light'`
- `THEMES`: lista ordenada de metadados (`id`, `label`, `description`, `themeColor`, `isDark`, `preview: { bg, panel, accent, border }`).
- `THEME_STORAGE_KEY = 'markvault:theme'`
- `readStoredTheme(): ThemeId` — lê do `localStorage`, validando contra `'dark' | 'blue' | 'light'` com fallback `'dark'`.
- `applyTheme(theme: ThemeId): void` — aplica `document.documentElement.dataset.theme = theme`, `document.documentElement.style.colorScheme = theme === 'light' ? 'light' : 'dark'` e atualiza `<meta name="theme-color">`.
- `initTheme(): ThemeId` — lê e aplica o tema salvo antes da montagem do React.
- `useTheme`: store Zustand com `{ theme: ThemeId; setTheme(theme: ThemeId): void }`.

### Tokens CSS (`src/styles/app.css`)
- Substituição de todas as cores hardcoded por variáveis semânticas (`--bg`, `--panel`, `--surface`, `--surface-elevated`, `--surface-sunken`, `--topbar-bg`, `--statusbar-bg`, `--reading-bg`, `--border`, `--border-subtle`, `--border-strong`, `--text`, `--text-strong`, `--text-prose`, `--muted`, `--muted-subtle`, `--accent`, `--accent-strong`, `--accent-hover`, `--accent-contrast`, `--accent-soft`, `--accent-soft-strong`, `--accent-text`, `--accent-border`, `--hover-bg`, `--hover-row`, `--code-bg`, `--code-text`, `--pre-bg`, `--pre-text`, `--table-head-bg`, `--table-stripe`, `--unsaved`, `--error-*`, `--conflict-*`, `--notice-*`, `--danger-*`, `--overlay-bg`, `--scrollbar-thumb`, `--shadow`, `--welcome-glow`).
- Estilos de `.sidebar-settings`, `.settings-modal`, `.theme-grid` e `.theme-card`.

### Editor CodeMirror 6 (`src/components/MarkdownEditor.tsx`)
- Uso de `Compartment` dedicado (`themeCompartment`) para reconfigurar o tema sem destruir a instância do `EditorView` (preservando cursor e histórico).
- `dark`: `oneDark` + `EditorView.theme` usando variáveis CSS.
- `blue`: `syntaxHighlighting(oneDarkHighlightStyle)` + `EditorView.theme(..., { dark: true })` usando variáveis CSS.
- `light`: `syntaxHighlighting(defaultHighlightStyle)` + `EditorView.theme(..., { dark: false })` usando variáveis CSS.

### Diagramas Mermaid (`src/components/MermaidDiagram.tsx`)
- Reconfiguração do Mermaid conforme `useTheme(s => s.theme)` antes da renderização:
  - `dark`: `theme: 'dark'`
  - `blue`: `theme: 'base'` com `themeVariables` em azul-marinho e sky-blue (`#38bdf8`)
  - `light`: `theme: 'default'`
- Inclusão de `theme` nas dependências do `useEffect` para re-renderizar automaticamente ao mudar o tema.

---

## Requisitos Funcionais e Não-Funcionais

### Requisitos Funcionais (RF)
- **RF-01**: Permitir alternar entre os temas **Escuro**, **Azul** e **Claro** a partir do modal de Configurações.
- **RF-02**: Exibir ícone de engrenagem de Configurações no rodapé inferior esquerdo da barra lateral (`.sidebar-footer`) e suportar atalho `Ctrl+,`.
- **RF-03**: Remover o texto `Arquivos locais · UTF-8` do rodapé da barra lateral e remover o label `LOCAL` do topo da barra lateral.
- **RF-04**: Aplicar o tema escolhido imediatamente em toda a aplicação (interface, preview, editor CodeMirror e diagramas Mermaid).
- **RF-05**: Persistir o tema selecionado em `localStorage` e restaurá-lo automaticamente ao reabrir o aplicativo.

### Requisitos Não-Funcionais (RNF)
- **RNF-01**: Zero novas dependências npm; utilizar apenas pacotes já instalados.
- **RNF-02**: Respeitar a CSP do Tauri (`script-src 'self'`, sem scripts inline em `index.html`).
- **RNF-03**: Contraste legível em todos os 3 temas (incluindo alertas de erro, conflitos, modais, tabelas, código e seleção).
- **RNF-04**: Trocar de tema não pode perder cursor, seleção ou histórico de desfazer no editor.

---

## Plano de Implementação

1. Criar `src/stores/theme.ts` e inicializar em `src/main.tsx`.
2. Refatorar `src/styles/app.css` com tokens semânticos e as 3 paletas (`dark`, `blue`, `light`) + estilos do modal de Configurações.
3. Criar `src/components/SettingsDialog.tsx` e atualizar `src/components/App.tsx` (remover `LOCAL` e `Arquivos locais · UTF-8`, adicionar engrenagem no rodapé e atalho `Ctrl+,`).
4. Adaptar `src/components/MarkdownEditor.tsx` (via `Compartment`) e `src/components/MermaidDiagram.tsx` (re-render por tema).
5. Adicionar testes unitários em `src/stores/theme.test.ts` e validar com `npm run lint`, `npm test` e `npm run build`.
