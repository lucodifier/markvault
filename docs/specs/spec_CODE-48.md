# Especificação Técnica — CODE-48: [senecal] Criar app desktop Local-First de Controle de Estudos (baseado no MarkVault, tema azul escuro)

- **Card Jira:** https://codeholistic.atlassian.net/browse/CODE-48
- **Status da Spec:** `EXECUTADA`
- **Prioridade no Jira:** Medium
- **Topologia de Repositórios:** `SINGLE-REPO (senecal)`
- **Repositórios Impactados:** `main`
- **Complexidade Avaliada:** `ALTA`
- **Motivo da Classificação:** Aplicação desktop greenfield completa em Tauri v2 (Rust) + React 18/TypeScript com arquitetura de dados híbrida (arquivos `.md` com Frontmatter YAML como fonte da verdade + cache/índice SQLite local reconstruível), File Watcher com escrita atômica, motor de repetição espaçada SM-2, Mapa de Conhecimentos interativo e pipeline de release Windows — partindo de repositório sem código ou testes prévios.
- **Última Atualização:** 2026-12-11 — branch `feat/jira-CODE-48`

---

## Índice da Spec Modular (Sub-specs por Funcionalidade)

Devido à abrangência do aplicativo (3 fases de MVP, 15 requisitos funcionais `RF01`–`RF15` e múltiplos subsistemas independentes), esta especificação foi dividida em documentos modulares dentro de `docs/specs/spec_CODE-48/`:

| Ordem | Sub-spec | Fase / Escopo | Requisitos Cobertos | Status |
| :--- | :--- | :--- | :--- | :--- |
| 01 | [01-fundacao-workspace-tema.md](spec_CODE-48/01-fundacao-workspace-tema.md) | MVP 1A — Setup Tauri v2 + React/Vite, Tema Azul Escuro, Cofre Local e File Watcher | RF01, RF04, RNF Performance/Segurança | `IMPLEMENTADA` |
| 02 | [02-topicos-frontmatter-editor.md](spec_CODE-48/02-topicos-frontmatter-editor.md) | MVP 1B — Parser Frontmatter YAML, CRUD de Tópicos, Fontes, Progresso e Editor Markdown | RF02, RF03, RF05, RF06, RF07, RF08 | `IMPLEMENTADA` |
| 03 | [03-sqlite-sm2-rotinas-hoje.md](spec_CODE-48/03-sqlite-sm2-rotinas-hoje.md) | MVP 2 — Índice SQLite Local (`.studyapp/index.db`), Motor SM-2, Tela "Hoje" e Heatmap | RF09, RF10, RF11 | `IMPLEMENTADA` |
| 04 | [04-mapa-conhecimentos-distribuicao.md](spec_CODE-48/04-mapa-conhecimentos-distribuicao.md) | MVP 3 — Mapa de Conhecimentos Interativo, Saúde da Memória, Flashcards Opcionais e CI/CD Windows | RF12, RF13, RF14, RF15, Distribuição | `IMPLEMENTADA` |

---

## 1. Objetivo e Escopo

Criar do zero no repositório `senecal` o aplicativo desktop **Senecal** para Windows (100% **Local-First**, custo zero, sem backend próprio), baseado na fundação arquitetural do **MarkVault** (`C:\codes\CodeHolistic\MarkVault`) e orientado pela especificação de produto em `docs/specs/especifica_o_do_app_de_controle_de_estudos.md`.

O aplicativo unifica em um único fluxo:
1. **Gestão de Workspace e Tópicos em Markdown (`.md`)**: pasta local ("Cofre de Estudos"), metadados em Frontmatter YAML, escrita atômica e File Watcher para edições externas.
2. **Fontes de Estudo, Status e Progresso (0%–100%)**: vínculo de sites, vídeos (com timestamp opcional) e livros/PDFs locais; barra de progresso individual (manual ou via checklists) e agregada por categoria/trilha.
3. **Rotinas e Revisão Espaçada (SM-2)**: índice SQLite local (`.studyapp/index.db`) 100% reconstruível a partir dos `.md`, tela **"Hoje"** com fila de revisões vencidas e tópicos em andamento, avaliação *Errei / Difícil / Bom / Fácil* e heatmap de consistência.
4. **Mapa de Conhecimentos Interativo**: grafo visual lendo `conexoes` e wikilinks `[[...]]`, codificação por saúde da memória/progresso, filtros e navegação direta para o editor.
5. **Identidade Visual Azul Escuro (Dark Blue Theme)**: paleta própria em tons de azul marinho/ardósia escuro, diferenciando visualmente o Senecal do tema verde-oliva/grafite do MarkVault.

---

## 2. Arquivos e Pastas a Tocar (sem número de linha)

- **Arquivos/pastas a criar (visão consolidada — detalhes completos em cada sub-spec):**
  - Raiz do projeto: `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `index.html`, `.gitignore`
  - Core Rust / Tauri (`src-tauri/`): `Cargo.toml`, `build.rs`, `tauri.conf.json`, `capabilities/default.json`, `icons/`, `nsis/hooks.nsh`, `src/main.rs`, `src/lib.rs`, `src/storage.rs`, `src/frontmatter.rs`, `src/db.rs`, `src/indexer.rs`
  - Frontend React/TS (`src/`):
    - `src/main.tsx`, `src/styles/app.css`
    - `src/domain/`: `types.ts`, `frontmatter.ts`, `sm2.ts`, `progress.ts`, `flashcards.ts`, `graph.ts` (e respectivos `*.test.ts`)
    - `src/storage/`: `types.ts`, `LocalStudyProvider.ts` (ponte IPC Tauri + fallback/mock testável)
    - `src/stores/`: `studyStore.ts`, `recovery.ts` (e `studyStore.test.ts`)
    - `src/hooks/`: `useWorkspaceLifecycle.ts`, `useGlobalShortcuts.ts`
    - `src/components/`: `App.tsx`, `Sidebar.tsx`, `TopicList.tsx`, `TopicHeader.tsx`, `SourcesPanel.tsx`, `MarkdownEditor.tsx`, `MarkdownPreview.tsx`, `TodayView.tsx`, `ReviewSessionModal.tsx`, `ConsistencyHeatmap.tsx`, `KnowledgeMapView.tsx`, `QuickSearchDialog.tsx`, `ActionDialog.tsx`, `SettingsDialog.tsx`
  - CI/CD: `.github/workflows/release.yml`
- **Stack / Comandos de Build e Teste definidos (padrão MarkVault):**
  - Instalação: `npm ci` (ou `npm install` na criação do lockfile)
  - Typecheck + Build Frontend: `npm run build` (`tsc --noEmit && vite build`)
  - Lint: `npm run lint` (`eslint . --max-warnings 0`)
  - Testes Unitários Frontend: `npm test` (`vitest run`)
  - Testes Unitários Rust: `npm run test:rust` (`cargo test --manifest-path src-tauri/Cargo.toml`)
  - Build Desktop Windows: `npm run desktop:build` (`tauri build`)

---

## 3. Contratos de Integração (Core Rust ↔ Frontend React) e Padrões do Repositório

### 3.1. Arquitetura de Dados Híbrida (Fonte da Verdade vs. Cache)
- **Fonte da Verdade (`.md`):** cada tópico é um arquivo `.md` com Frontmatter YAML padronizado (`id`, `titulo`, `categoria`, `tags`, `status`, `progresso`, `conexoes`, `fontes`, `revisao`, `criado_em`, `atualizado_em`). Escritas no disco ocorrem exclusivamente via arquivo temporário no mesmo diretório + `persist`/rename atômico.
- **Índice/Cache (`.studyapp/index.db` + `.studyapp/config.json`):** banco SQLite embarcado via `rusqlite` (`features = ["bundled"]`) na pasta oculta `.studyapp/` dentro do workspace selecionado. Guarda projeção indexada dos tópicos, `review_logs` e `daily_activity`. Se apagado, o comando `rebuild_index` reconstrói integralmente a tabela de tópicos a partir dos arquivos `.md`.

### 3.2. Paleta Oficial do Tema Azul Escuro (`src/styles/app.css`)
Substituir os tokens verde-musgo/grafite do MarkVault por uma paleta azul escuro confortável para leitura prolongada:
- `--bg: #0b1120` (fundo principal / janela Tauri `backgroundColor`)
- `--panel: #0f172a` (painel principal e editor)
- `--panel-elevated: #162033` (cards, modais, barras)
- `--border: #1e2d45` (bordas sutis)
- `--text: #e2e8f0` (texto principal)
- `--muted: #8ea3c2` (textos secundários)
- `--accent: #38bdf8` / `--accent-strong: #0284c7` (ação primária, foco, links ativos)
- **Estados semânticos do Mapa / Retenção (RF14):**
  - `--state-backlog: #64748b` (Cinza — `quero_estudar`)
  - `--state-progress: #3b82f6` (Azul — `em_andamento`)
  - `--state-mastered: #22c55e` (Verde — `dominado` / retenção saudável)
  - `--state-due: #f59e0b` (Amarelo/Laranja — `revisando` ou revisão vencida)
  - `--state-paused: #475569` (Ardósia — `pausado`)

### 3.3. Padrões do Repositório de Referência (MarkVault)
- `C:\codes\CodeHolistic\MarkVault\src-tauri\src\storage.rs` — copiar validação estrita de caminhos (bloqueio de symlinks/junctions, traversal `..`, nomes reservados Windows `CON/PRN/NUL/COM1-9`) e escrita atômica com `tempfile` + controle otimista de revisão por SHA-256.
- `C:\codes\CodeHolistic\MarkVault\src-tauri\src\lib.rs` — copiar estrutura de estado Tauri (`AppState(Mutex<InnerState>)`), `notify::RecommendedWatcher` emitindo evento de mudança e comandos `#[tauri::command]`.
- `C:\codes\CodeHolistic\MarkVault\src\stores\workspaceStore.ts` — copiar padrão de fábrica testável `makeStudyStore(provider: StudyStorageProvider)` permitindo testar toda a lógica de estado no Vitest com provider em memória, sem depender do runtime Tauri.
- `C:\codes\CodeHolistic\MarkVault\.github\workflows\release.yml` — copiar estrutura de pipeline Windows (`windows-latest`, `npm run lint`, `npm test`, `npm run test:rust`, `tauri-apps/tauri-action@v0`).

---

## 4. Plano de Implementação por Contrato

A execução deve seguir a ordem estrita das sub-specs, mantendo o build e os testes verdes ao final de cada etapa:
1. **Etapa 01 (`01-fundacao-workspace-tema.md`):** inicializar estrutura Tauri v2 + Vite/React/TS, tema azul escuro, provedor seguro de filesystem com escrita atômica, abertura/criação de workspace `.studyapp/` e File Watcher.
2. **Etapa 02 (`02-topicos-frontmatter-editor.md`):** implementar parser/serializer YAML Frontmatter, CRUD de tópicos, sidebar com filtros e progresso agregado por categoria, gestão de fontes (site/vídeo/livro/PDF) e editor CodeMirror 6 + Preview com checklists, wikilinks e atalhos `Ctrl+K` / `Ctrl+N`.
3. **Etapa 03 (`03-sqlite-sm2-rotinas-hoje.md`):** implementar banco SQLite `.studyapp/index.db` + indexador incremental/rebuild em Rust, algoritmo SM-2 testado, tela **"Hoje"** (fila de revisões + em andamento + meta diária), modal de revisão e heatmap de consistência.
4. **Etapa 04 (`04-mapa-conhecimentos-distribuicao.md`):** implementar tela **Mapa de Conhecimentos** com `@xyflow/react`, nós com anel de progresso e saúde da memória, filtros/busca no grafo, extração opcional de flashcards (`> **P:**` / `> **R:**`) e workflow `.github/workflows/release.yml` com NSIS/portátil/updater.

---

## 5. Critérios de Aceite Verificáveis

- [x] Todas as 4 sub-specs implementadas com seus respectivos critérios funcionais (`RF01`–`RF15`) atendidos.
- [x] Identidade visual em tema azul escuro aplicada globalmente (CSS + `backgroundColor` da janela Tauri `#0b1120`), sem resquícios de marca ou paleta do MarkVault.
- [x] Escrita atômica validada por testes Rust (nenhuma corrupção ou perda de conteúdo; bloqueio de path traversal e symlinks).
- [x] Banco `.studyapp/index.db` reconstruível do zero a partir dos `.md` e indexação testada para 1.000 notas sem travar a UI.
- [x] Algoritmo SM-2, parser de Frontmatter, cálculo de progresso por checklists, extrator de flashcards e construtor de grafo cobertos por testes unitários no Vitest e `cargo test`.
- [x] Comandos de validação passando sem erros nem warnings:
  - `npm run lint`
  - `npm run build`
  - `npm test`
  - `npm run test:rust`

---

## 6. O que NÃO Mexer

- `docs/specs/especifica_o_do_app_de_controle_de_estudos.md` — manter intacto como documento original de referência do produto.
- `C:\codes\CodeHolistic\MarkVault` — repositório externo apenas de **leitura/referência**; nunca modificar arquivos no MarkVault.
- Não criar backend remoto, autenticação em nuvem ou serviços pagos (requisito estrito: 100% Local-First, custo zero).

---

## 7. Riscos, Impactos e Questões em Aberto

- **Alteração de schema de banco / migração?** Sim — criação inicial do schema SQLite local (`.studyapp/index.db`) versionado via `PRAGMA user_version` para suportar evoluções futuras com rebuild seguro.
- **Múltiplos repositórios / microsserviços afetados?** Não (`single-repo: senecal`).
- **Regra de negócio crítica (ex: billing/auth/segurança)?** Segurança local de filesystem (prevenção de path traversal/symlinks e escrita atômica para evitar corrupção das notas do usuário).
- **Questões em aberto (não bloqueantes — defaults adotados na spec):**
  1. **Escopo dos Flashcards (da spec de produto):** adotado como default o roadmap oficial — MVP 2 implementa revisão SM-2 no nível da nota inteira e MVP 3 adiciona extração opcional de flashcards `> **P:** ... / > **R:** ...` dentro do fluxo de revisão. Caso o usuário deseje flashcards independentes com estado SM-2 próprio por pergunta, evoluir em card futuro.
  2. **Timer de Estudo (Pomodoro):** mantido fora do escopo obrigatório de RF01–RF15 (default: não incluir Pomodoro neste card; a coluna `duration_minutes` na tabela `study_sessions` já fica prevista para extensão futura sem quebra).
  3. **Assinatura de código Windows / Winget:** o workflow `.github/workflows/release.yml` gera instalador NSIS, artefato portátil `.zip` e manifesto de update; credenciais de assinatura (`TAURI_SIGNING_PRIVATE_KEY`) e submissão ao repositório `microsoft/winget-pkgs` dependem de segredos/ação manual do mantenedor no GitHub.
