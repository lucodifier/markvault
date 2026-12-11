# Sub-spec 01 — Fundação Tauri v2 + React, Tema Azul Escuro, Workspace Local e File Watcher

- **Spec Principal:** [spec_CODE-48.md](../spec_CODE-48.md)
- **Card Jira:** https://codeholistic.atlassian.net/browse/CODE-48
- **Status da Spec:** `IMPLEMENTADA`
- **Prioridade no Jira:** Medium
- **Topologia de Repositórios:** `SINGLE-REPO (senecal)`
- **Repositórios Impactados:** `main`
- **Complexidade Avaliada:** `ALTA`
- **Motivo da Classificação:** Bootstrap completo de app desktop Tauri v2 + React 18/TypeScript com camada segura de filesystem em Rust (escrita atômica + proteção contra symlinks/traversal) e File Watcher em tempo real.
- **Última Atualização:** 2026-12-10 16:22:39

---

## 1. Objetivo e Escopo

Estabelecer a fundação executável do aplicativo desktop **Senecal** para Windows, reaproveitando a arquitetura leve do MarkVault com identidade visual em **tons de azul escuro**, permitindo ao usuário selecionar ou criar uma pasta local ("Cofre de Estudos" — `RF01`), inicializar automaticamente a estrutura `.studyapp/` e monitorar alterações externas nos arquivos `.md` via File Watcher (`RF04`).

---

## 2. Arquivos e Pastas a Tocar (sem número de linha)

- **Configuração e Bootstrap (raiz):**
  - `package.json` — scripts (`dev`, `build`, `lint`, `test`, `test:rust`, `app`, `desktop:build`) e dependências React 18, TypeScript, Vite 6, Zustand 5, Lucide, CodeMirror 6, `react-markdown`, `remark-gfm`, `remark-breaks`, `@radix-ui/react-dialog`, `@xyflow/react`, `js-yaml`, `@tauri-apps/api`, Vitest, ESLint 9.
  - `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `index.html`, `.gitignore` — configuração de build, lint estrito (`--max-warnings 0`) e chunks manuais (`editor`, `markdown`, `graph`).
- **Core Tauri / Rust (`src-tauri/`):**
  - `src-tauri/Cargo.toml` — pacote `senecal` (`senecal_lib`), dependências `tauri = "2"`, `tauri-plugin-dialog = "2"`, `tauri-plugin-opener = "2"`, `tauri-plugin-single-instance = "2"`, `serde`, `serde_json`, `notify = "6"`, `sha2 = "0.10"`, `tempfile = "3"`, `rusqlite = { version = "0.32", features = ["bundled"] }`, `serde_yaml = "0.9"`, `chrono = { version = "0.4", features = ["serde"] }`.
  - `src-tauri/build.rs` — `tauri_build::build()`.
  - `src-tauri/tauri.conf.json` — `productName: "Senecal"`, `identifier: "com.codeholistic.senecal"`, janela `main` com `backgroundColor: "#0b1120"`, CSP restritiva, `targets: ["nsis"]`.
  - `src-tauri/capabilities/default.json` — permissões mínimas (`core:event:default`, `core:window:allow-destroy`, `dialog:default`, `opener:default`, `opener:allow-open-path`).
  - `src-tauri/icons/` — ícones placeholder/identidade Senecal em azul escuro (`icon.png`, `icon.ico`).
  - `src-tauri/src/main.rs` — entrypoint desktop chamando `senecal_lib::run()`.
  - `src-tauri/src/storage.rs` — `LocalFilesystemProvider` com validação de path seguro, bloqueio de symlinks/junctions, escrita atômica (`tempfile::NamedTempFile::new_in` + `persist`), cálculo de revisão SHA-256, listagem recursiva ignorando `.studyapp/` e pastas ocultas `.git/`.
  - `src-tauri/src/lib.rs` — estado `AppState`, gestão do workspace ativo, persistência da última pasta aberta no `app_data_dir`, inicialização de `.studyapp/config.json`, File Watcher (`notify::RecommendedWatcher`) com debounce/filtro para `.md` emitindo evento `senecal:workspace-changed`.
- **Frontend Base (`src/`):**
  - `src/main.tsx` — montagem React + importação de `src/styles/app.css`.
  - `src/styles/app.css` — design system completo em **tema azul escuro** (`--bg: #0b1120`, `--panel: #0f172a`, `--panel-elevated: #162033`, `--border: #1e2d45`, `--accent: #38bdf8`, estados semânticos).
  - `src/storage/types.ts` — interfaces `StudyWorkspace`, `WorkspaceConfig`, `FileEntry`, `DocumentSnapshot`, `StudyStorageProvider`.
  - `src/storage/LocalStudyProvider.ts` — implementação Tauri (`invoke` / `listen`) da interface `StudyStorageProvider`.
  - `src/hooks/useWorkspaceLifecycle.ts` — restauração automática do último cofre ao abrir e assinatura do evento `senecal:workspace-changed`.

---

## 3. Contratos de Integração (Core Rust ↔ Frontend) e Padrões do Repositório

- **Comandos Tauri (Fase 1A):**
  - `pick_and_open_workspace() -> Result<Option<StudyWorkspace>, String>` — abre diálogo nativo de pasta (permite selecionar ou criar pasta), inicializa `.studyapp/config.json` se ausente, inicia File Watcher e salva referência do workspace.
  - `restore_workspace() -> Result<Option<StudyWorkspace>, String>` — restaura o último workspace salvo em `app_data_dir/workspace.json` se ainda existir.
  - `get_workspace_config() -> Result<WorkspaceConfig, String>` / `save_workspace_config(config: WorkspaceConfig) -> Result<WorkspaceConfig, String>` — lê e grava `.studyapp/config.json` atomicamente.
  - `list_workspace_files() -> Result<Vec<FileEntry>, String>` — retorna árvore de pastas e arquivos `.md` (e anexos em `anexos/`), ignorando `.studyapp` e `.git`.
  - `read_document(path: String) -> Result<DocumentSnapshot, String>` — retorna `{ content, revision }` (SHA-256 hex).
  - `write_document(path: String, content: String, expected_revision: Option<String>) -> Result<DocumentSnapshot, String>` — grava atomicamente; falha com erro prefixado `"CONFLICT:"` se `expected_revision` divergir do disco.
  - `open_external_url(url: String) -> Result<(), String>` — valida protocolo `http://` ou `https://` e abre no navegador padrão via `tauri-plugin-opener`.
  - `open_local_attachment(path: String) -> Result<(), String>` — resolve caminho seguro dentro do workspace e abre PDF/arquivo no visualizador padrão do Windows.
- **Evento Tauri:**
  - `senecal:workspace-changed` — payload `{ changedPaths: string[] }` emitido quando o `notify` detecta criação, modificação, renomeação ou remoção de `.md` fora de `.studyapp/`.
- **Estrutura `.studyapp/config.json`:**
  ```json
  {
    "version": 1,
    "dailyReviewGoal": 5,
    "dailyStudyMinutesGoal": 45,
    "defaultCategory": "Geral",
    "autoSyncChecklistProgress": true
  }
  ```
- **Padrões do repo de referência:**
  - `C:\codes\CodeHolistic\MarkVault\src-tauri\src\storage.rs` — copiar `check_not_link`, `validate_component_name`, `resolve` e escrita atômica.
  - `C:\codes\CodeHolistic\MarkVault\src-tauri\src\lib.rs` — copiar padrão de `display_path` para remover prefixo `\\?\` no Windows.

---

## 4. Plano de Implementação por Contrato

1. **Configuração Node/Vite/TS/ESLint:** criar `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `index.html`, `.gitignore`.
2. **Core Rust `src-tauri/src/storage.rs`:** implementar `LocalFilesystemProvider` com validação estrita de caminhos, escrita atômica, leitura com SHA-256, criação/renomeação/exclusão de `.md` e pastas, além de testes unitários Rust cobrindo traversal, symlinks, nomes reservados e conflito de revisão.
3. **Core Rust `src-tauri/src/lib.rs`:** registrar plugins Tauri (`dialog`, `opener`, `single-instance`), comandos de workspace/config/documentos e `notify::RecommendedWatcher` ignorando eventos internos de `.studyapp/`.
4. **Tema Azul Escuro `src/styles/app.css`:** criar tokens CSS dark blue, layout de 3 áreas (barra lateral de navegação + painel principal + statusbar), tela de boas-vindas ("Abrir ou Criar Cofre de Estudos") e componentes base acessíveis.
5. **Ponte Frontend `src/storage/LocalStudyProvider.ts` e `src/hooks/useWorkspaceLifecycle.ts`:** encapsular todas as chamadas `invoke`/`listen` atrás da interface `StudyStorageProvider`.

---

## 5. Critérios de Aceite Verificáveis

- [ ] `RF01`: Usuário consegue selecionar uma pasta existente ou criar uma nova pasta como Cofre de Estudos; `.studyapp/config.json` é criado automaticamente.
- [ ] `RF04`: Edição externa de um arquivo `.md` no Cofre dispara `senecal:workspace-changed` e atualiza a lista/estado no app sem reiniciar.
- [ ] Escrita atômica garantida: nenhum arquivo é truncado diretamente; testes Rust validam escrita, detecção de conflito por revisão e bloqueio de `../` e symlinks.
- [ ] Tema azul escuro aplicado em toda a UI e janela Tauri (`#0b1120`), sem referências residuais a `MarkVault`.
- [ ] Comandos de validação: `npm run lint`, `npm run build`, `npm test`, `npm run test:rust`.

---

## 6. O que NÃO Mexer

- Não alterar `docs/specs/especifica_o_do_app_de_controle_de_estudos.md`.
- Não expor acesso genérico irrestrito ao filesystem via plugin JS; todo I/O passa pelos comandos Rust validados.

---

## 7. Riscos, Impactos e Questões em Aberto

- **Alteração de schema de banco / migração?** Não (SQLite entra na Sub-spec 03).
- **Múltiplos repositórios / microsserviços afetados?** Não.
- **Regra de negócio crítica?** Segurança de filesystem (confinamento ao workspace e escrita atômica).
- **Questões em aberto:** Nenhuma para esta etapa.
