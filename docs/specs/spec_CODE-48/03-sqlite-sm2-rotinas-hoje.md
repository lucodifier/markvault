# Sub-spec 03 — Índice SQLite Local, Algoritmo SM-2, Tela "Hoje" e Heatmap de Consistência

- **Spec Principal:** [spec_CODE-48.md](../spec_CODE-48.md)
- **Card Jira:** https://codeholistic.atlassian.net/browse/CODE-48
- **Status da Spec:** `IMPLEMENTADA`
- **Prioridade no Jira:** Medium
- **Topologia de Repositórios:** `SINGLE-REPO (senecal)`
- **Repositórios Impactados:** `main`
- **Complexidade Avaliada:** `ALTA`
- **Motivo da Classificação:** Introduz persistência SQLite embarcada em Rust (`.studyapp/index.db`) sincronizada com os arquivos `.md` (100% reconstruível), algoritmo SM-2 com atualização bidirecional (YAML + log SQLite), fila diária de revisões e heatmap de consistência.
- **Última Atualização:** 2026-12-10 16:22:39

---

## 1. Objetivo e Escopo

Implementar a **Fase 2 (MVP 2 — Rotinas e Retenção estilo Anki)**:
- Banco SQLite local em `.studyapp/index.db` atuando como índice de busca rápida, histórico de revisões e estatísticas de consistência, 100% reconstruível a partir dos arquivos `.md` e capaz de indexar até 1.000 notas sem travar a UI.
- Algoritmo de repetição espaçada **SM-2** aplicado às notas com avaliação em 4 níveis (*Errei / Difícil / Bom / Fácil*), recalculando `intervalo_dias`, `fator_facilidade`, `repeticoes` e `proxima_revisao` tanto no Frontmatter do `.md` quanto nos logs do SQLite (`RF10`).
- Tela **"Hoje" (Dashboard Diário)** exibindo fila de revisões vencidas/do dia, tópicos `em_andamento` para continuar estudando e meta/rotina diária configurável (`RF09`).
- Heatmap de consistência estilo GitHub/Anki mostrando a atividade diária de estudos e revisões (`RF11`).

---

## 2. Arquivos e Pastas a Tocar (sem número de linha)

- **Core Rust / SQLite (`src-tauri/src/`):**
  - `src-tauri/src/frontmatter.rs` — parser leve de Frontmatter YAML em Rust (`serde_yaml`) para extração rápida de metadados e texto plano durante a indexação em lote (até 1.000 `.md`).
  - `src-tauri/src/db.rs` — inicialização do SQLite (`rusqlite` bundled) em `.studyapp/index.db`, pragma `journal_mode = WAL`, `PRAGMA user_version = 1`, criação de tabelas (`topics`, `review_logs`, `daily_activity`, `study_sessions`) e consultas parametrizadas (busca FTS/LIKE, fila do dia, heatmap dos últimos 365 dias).
  - `src-tauri/src/indexer.rs` — `rebuild_index(root, db)` (varredura em transação única de todos os `.md`) e `upsert_topic_index(root, db, relative_path)` (atualização incremental disparada ao salvar ou pelo File Watcher), rodando fora da thread principal da UI (`tauri::async_runtime::spawn_blocking`).
  - `src-tauri/src/lib.rs` — exposição dos novos comandos Tauri (`rebuild_index`, `list_indexed_topics`, `search_topics`, `get_today_dashboard`, `record_review`, `get_consistency_heatmap`).
- **Domínio Puro Frontend (`src/domain/`):**
  - `src/domain/sm2.ts` & `src/domain/sm2.test.ts` — função pura `calculateNextReview(current: ReviewMetadata, rating: ReviewRating, todayIso: string): ReviewMetadata` e helper `getRetentionHealth(topic, todayIso): RetentionHealth`.
- **Store & Componentes UI (`src/`):**
  - `src/storage/types.ts` & `src/storage/LocalStudyProvider.ts` — novos métodos da interface `StudyStorageProvider` para índice, dashboard "Hoje", registro de revisão e heatmap.
  - `src/stores/studyStore.ts` — actions `loadTodayDashboard`, `submitTopicReview(topicPath, rating)`, `rebuildIndex`, `updateDailyGoal`.
  - `src/components/TodayView.tsx` — dashboard diário com cards de resumo da meta diária (ex.: `3 / 5 revisões hoje`), seção "Revisões Vencidas / Hoje", seção "Em Andamento" e heatmap.
  - `src/components/ReviewSessionModal.tsx` — fluxo interativo de revisão da nota (mostra título + perguntas/resumo ocultável ou preview completo da nota + 4 botões: *Errei*, *Difícil*, *Bom*, *Fácil* com prévia do próximo intervalo em dias).
  - `src/components/ConsistencyHeatmap.tsx` — grade anual (52 semanas × 7 dias) em escala de tons de azul escuro → ciano/azul brilhante conforme intensidade diária, com tooltip de data e contagem.
  - `src/components/SettingsDialog.tsx` — modal para editar meta diária (`dailyReviewGoal`, `dailyStudyMinutesGoal`, `autoSyncChecklistProgress`) e botão "Reconstruir Índice SQLite".

---

## 3. Contratos de Integração (SQLite, SM-2 e Comandos Tauri)

### 3.1. Schema SQLite (`.studyapp/index.db`)
```sql
CREATE TABLE IF NOT EXISTS topics (
  path TEXT PRIMARY KEY,
  id TEXT NOT NULL,
  titulo TEXT NOT NULL,
  categoria TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  status TEXT NOT NULL,
  progresso INTEGER NOT NULL,
  conexoes_json TEXT NOT NULL,
  fontes_json TEXT NOT NULL,
  algoritmo TEXT NOT NULL DEFAULT 'sm2',
  intervalo_dias INTEGER NOT NULL DEFAULT 0,
  fator_facilidade REAL NOT NULL DEFAULT 2.5,
  repeticoes INTEGER NOT NULL DEFAULT 0,
  proxima_revisao TEXT,
  criado_em TEXT,
  atualizado_em TEXT,
  body_excerpt TEXT NOT NULL DEFAULT '',
  file_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS review_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id TEXT NOT NULL,
  topic_path TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,      -- ISO 8601 UTC
  review_date TEXT NOT NULL,      -- YYYY-MM-DD local
  rating TEXT NOT NULL,           -- errei | dificil | bom | facil
  previous_interval INTEGER NOT NULL,
  new_interval INTEGER NOT NULL,
  new_ease_factor REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_activity (
  activity_date TEXT PRIMARY KEY, -- YYYY-MM-DD
  reviews_count INTEGER NOT NULL DEFAULT 0,
  edits_count INTEGER NOT NULL DEFAULT 0,
  study_minutes INTEGER NOT NULL DEFAULT 0
);
```

### 3.2. Contrato do Algoritmo SM-2 (`src/domain/sm2.ts`)
- Tipo `ReviewRating = 'errei' | 'dificil' | 'bom' | 'facil'` mapeado para qualidade `q`:
  - `errei` → `q = 1` (reseta `repeticoes = 0`, `intervalo_dias = 1`, reduz `fator_facilidade` em `0.20`, mínimo `1.3`).
  - `dificil` → `q = 3` (se `repeticoes == 0` → `1` dia; se `1` → `3` dias; senão `round(intervalo * 1.2)`, ajusta `EF` pela fórmula SM-2 com piso `1.3`).
  - `bom` → `q = 4` (se `repeticoes == 0` → `1` dia; se `1` → `6` dias; senão `round(intervalo * EF)`, `repeticoes += 1`).
  - `facil` → `q = 5` (se `repeticoes == 0` → `4` dias; se `1` → `10` dias; senão `round(intervalo * EF * 1.3)`, `repeticoes += 1`, aumenta `EF`).
- Fórmula padrão do Fator de Facilidade (`EF`):
  `EF' = max(1.3, EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)))` (arredondado para 2 casas decimais).
- `proxima_revisao = addDays(todayIso, intervalo_dias)`.
- **Regra de promoção de status:** ao revisar um tópico `em_andamento` com `progresso == 100` ou `revisando`, mantém `revisando`; quando `repeticoes >= 4` e `intervalo_dias >= 21` e rating `bom`/`facil`, sugere ou promove para `dominado`.

### 3.3. Comandos Tauri (Fase 2)
- `rebuild_index() -> Result<IndexStats, String>` — retorna `{ indexedCount, durationMs }`.
- `list_indexed_topics() -> Result<Vec<TopicSummary>, String>` — leitura rápida do SQLite para popular sidebar, "Hoje" e Mapa.
- `search_topics(query: String) -> Result<Vec<TopicSummary>, String>` — busca rápida por título, categoria, tags e `body_excerpt`.
- `get_today_dashboard(today_iso: String) -> Result<TodayDashboard, String>` — retorna `{ dueReviews, inProgressTopics, completedTodayCount, dailyReviewGoal }`.
- `record_review(input: RecordReviewInput) -> Result<ReviewResult, String>` — grava novo Frontmatter atomicamente no `.md`, atualiza linha em `topics`, insere em `review_logs` e incrementa `daily_activity`.
- `get_consistency_heatmap(days: u32) -> Result<Vec<DailyActivityPoint>, String>` — retorna série diária dos últimos `days` (padrão `365`).

---

## 4. Plano de Implementação por Contrato

1. **SQLite e Indexador Rust (`src-tauri/src/frontmatter.rs`, `db.rs`, `indexer.rs`):** criar schema, CRUD de índice, `rebuild_index` em transação única (testado com 1.000 `.md` sintéticos em `cargo test` garantindo tempo < 2s) e sincronização incremental no File Watcher.
2. **Motor SM-2 (`src/domain/sm2.ts`):** implementar cálculo puro de SM-2 e função de saúde da memória, com testes unitários cobrindo todos os 4 ratings, piso de `fator_facilidade = 1.3`, transições de repetição e virada de datas.
3. **Fluxo de Revisão e Tela "Hoje" (`TodayView.tsx`, `ReviewSessionModal.tsx`, `ConsistencyHeatmap.tsx`, `SettingsDialog.tsx`):** conectar à store, exibir progresso da meta diária, fila priorizada por atraso (`proxima_revisao <= hoje`), revisão interativa atualizando `.md` + SQLite e heatmap visual.

---

## 5. Critérios de Aceite Verificáveis

- [ ] `RF09`: Tela "Hoje" exibe revisões vencidas/do dia, tópicos `em_andamento` e progresso da meta diária configurável.
- [ ] `RF10`: Avaliar um tópico (*Errei / Difícil / Bom / Fácil*) atualiza atomicamente o Frontmatter do `.md` (`revisao.*`), registra em `review_logs` e remove o item da fila vencida.
- [ ] `RF11`: Heatmap renderiza corretamente os dias com estudo/revisão em escala visual azul escuro.
- [ ] Reconstrução total: apagar `.studyapp/index.db` e chamar `rebuild_index` reconstrói 100% dos tópicos a partir dos `.md` sem perda de conteúdo.
- [ ] Teste Rust de performance: `rebuild_index` com 1.000 arquivos `.md` sintéticos executa sem erro e abaixo de 2 segundos.
- [ ] Testes Vitest (`sm2.test.ts`) e `cargo test` (`db.rs`, `indexer.rs`) passando + `npm run lint` + `npm run build`.

---

## 6. O que NÃO Mexer

- Não armazenar conteúdo integral exclusivo no SQLite: os `.md` permanecem a única fonte da verdade para notas, fontes, progresso, conexões e estado atual de `revisao`.
- Não bloquear a thread da UI durante indexação (usar `spawn_blocking` no Rust).

---

## 7. Riscos, Impactos e Questões em Aberto

- **Alteração de schema de banco / migração?** Sim — introdução do schema v1 em `.studyapp/index.db` com `PRAGMA user_version = 1`.
- **Múltiplos repositórios / microsserviços afetados?** Não.
- **Regra de negócio crítica?** Cálculo correto do SM-2 e consistência entre Frontmatter `.md` e cache SQLite.
- **Questões em aberto:** Nenhuma bloqueante (revisão inicia no nível da nota inteira; extração opcional de flashcards é adicionada na Sub-spec 04).
