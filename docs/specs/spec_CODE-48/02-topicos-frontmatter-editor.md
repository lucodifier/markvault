# Sub-spec 02 — Frontmatter YAML, CRUD de Tópicos, Fontes, Progresso e Editor Markdown

- **Spec Principal:** [spec_CODE-48.md](../spec_CODE-48.md)
- **Card Jira:** https://codeholistic.atlassian.net/browse/CODE-48
- **Status da Spec:** `IMPLEMENTADA`
- **Prioridade no Jira:** Medium
- **Topologia de Repositórios:** `SINGLE-REPO (senecal)`
- **Repositórios Impactados:** `main`
- **Complexidade Avaliada:** `ALTA`
- **Motivo da Classificação:** Envolve parser/serializer bidirecional seguro de Frontmatter YAML + corpo Markdown, sincronização automática de progresso via checklists, resolução de wikilinks `[[...]]`, gerenciamento de fontes externas/locais e editor CodeMirror 6 com autosave e detecção de conflitos.
- **Última Atualização:** 2026-12-10 16:22:39

---

## 1. Objetivo e Escopo

Implementar toda a experiência principal de estudo e gestão de tópicos do MVP 1:
- CRUD completo de tópicos `.md` com Frontmatter YAML padronizado (`RF02`).
- Editor Markdown CodeMirror 6 com pré-visualização (`split`, `markdown`, `preview`, `reading`), blocos de código, checklists interativos (`- [ ]` / `- [x]`) e wikilinks internos `[[nome-da-nota]]` (`RF03`).
- Cadastro e abertura de fontes de estudo — sites/docs, vídeos com timestamp opcional e livros/PDFs locais (`RF05`, `RF06`).
- Controle de status (`quero_estudar`, `em_andamento`, `revisando`, `dominado`, `pausado`), barra de progresso individual (0–100%, manual ou sincronizada com checklists) e progresso agregado por categoria/trilha (`RF07`, `RF08`).
- Atalhos globais de produtividade: `Ctrl+K` (busca rápida de tópicos) e `Ctrl+N` (novo tópico).

---

## 2. Arquivos e Pastas a Tocar (sem número de linha)

- **Domínio Puro & Testes (`src/domain/`):**
  - `src/domain/types.ts` — tipos `TopicStatus`, `SourceType`, `TopicSource`, `ReviewMetadata`, `TopicFrontmatter`, `TopicDocument`, `TopicSummary`, `CategoryProgress`.
  - `src/domain/frontmatter.ts` & `src/domain/frontmatter.test.ts` — `parseTopicMarkdown(raw, fallbackPath)` e `serializeTopicMarkdown(frontmatter, body)` usando `js-yaml`, com preservação de campos extras desconhecidos e geração segura de defaults quando um `.md` externo não tiver frontmatter completo.
  - `src/domain/progress.ts` & `src/domain/progress.test.ts` — `computeChecklistProgress(markdownBody)` (calcula `%` de `- [x]` vs total de `- [ ]`/`- [x]` fora de blocos de código fenced), `aggregateCategoryProgress(topics)` e `extractWikilinks(markdownBody)`.
- **Store & Estado (`src/stores/`):**
  - `src/stores/studyStore.ts` & `src/stores/studyStore.test.ts` — fábrica `makeStudyStore(provider)` gerenciando lista de tópicos, filtros (`status`, `categoria`, `tag`, `searchQuery`), documento aberto, autosave com debounce (800ms), atualização de frontmatter (status, progresso, fontes, conexões) e resolução de conflitos externos.
  - `src/stores/recovery.ts` — rascunho de recuperação local em `localStorage` caso o app feche com alterações não salvas (padrão MarkVault).
- **Hooks (`src/hooks/`):**
  - `src/hooks/useGlobalShortcuts.ts` — handlers globais para `Ctrl+K` (busca rápida), `Ctrl+N` (novo tópico), `Ctrl+S` (salvar imediato), `Ctrl+1/2/3` (alternar visões Hoje / Tópicos / Mapa).
- **Componentes UI (`src/components/`):**
  - `src/components/App.tsx` — shell principal com navegação por abas/seções (`Hoje`, `Tópicos`, `Mapa`), sidebar redimensionável, área de conteúdo e statusbar.
  - `src/components/TopicList.tsx` — lista de tópicos com filtros por `status`, `categoria` e `tag`, além de cabeçalhos de categoria exibindo barra de progresso agregada (`RF08`).
  - `src/components/TopicHeader.tsx` — barra de metadados do tópico aberto: título editável, seletor de `status`, controle de `progresso` (slider/input 0–100% + toggle "Sincronizar com checklists"), tags, categoria e conexões.
  - `src/components/SourcesPanel.tsx` — painel recolhível/lateral de fontes (`site`, `video` com campo `timestamp` opcional ex.: `12:34`, `livro`/`pdf`), formulário para adicionar/remover e botão para abrir no navegador (`openExternal`) ou visualizador local (`openAttachment`).
  - `src/components/MarkdownEditor.tsx` — editor CodeMirror 6 com tema azul escuro customizado (estendendo `@codemirror/view` + `@codemirror/lang-markdown`), suporte a checklists e autosave.
  - `src/components/MarkdownPreview.tsx` — preview `react-markdown` (`remark-gfm`, `remark-breaks`) renderizando checklists clicáveis (alternando `- [ ]` ↔ `- [x]` no markdown) e links `[[nome-da-nota]]` clicáveis que navegam para o tópico alvo (ou oferecem criá-lo).
  - `src/components/QuickSearchDialog.tsx` — modal `Ctrl+K` com busca instantânea por título, categoria, tags e caminho.
  - `src/components/ActionDialog.tsx` — modal acessível (`@radix-ui/react-dialog`) para criar tópico (`Ctrl+N`), renomear e confirmar exclusão.

---

## 3. Contratos de Integração e Padrões do Repositório

- **Contrato de Dados `TopicFrontmatter` (alinhado à seção 4.4 da spec de produto):**
  ```ts
  export type TopicStatus = 'quero_estudar' | 'em_andamento' | 'revisando' | 'dominado' | 'pausado'
  export type SourceType = 'site' | 'video' | 'livro' | 'pdf'

  export interface TopicSource {
    tipo: SourceType
    titulo: string
    url?: string
    caminhoLocal?: string
    timestamp?: string // opcional para vídeos, ex: "14:30"
  }

  export interface ReviewMetadata {
    algoritmo: 'sm2'
    intervalo_dias: number
    fator_facilidade: number
    repeticoes: number
    proxima_revisao: string | null // ISO YYYY-MM-DD
  }

  export interface TopicFrontmatter {
    id: string
    titulo: string
    categoria: string
    tags: string[]
    status: TopicStatus
    progresso: number // inteiro 0..100
    conexoes: string[] // ids de outros tópicos
    fontes: TopicSource[]
    revisao: ReviewMetadata
    criado_em: string // YYYY-MM-DD
    atualizado_em: string // YYYY-MM-DD
  }
  ```
- **Regra de Wikilinks (`[[slug-ou-titulo]]`):**
  - Ao renderizar `[[alvo]]` no preview, resolve por `id` exato, slug do arquivo ou `titulo` (case-insensitive).
  - Ao salvar a nota, wikilinks válidos encontrados no corpo podem ser sincronizados como conexões implícitas (ou mantidos junto ao array `conexoes` para o Mapa de Conhecimentos).
- **Regra de Progresso via Checklist:**
  - Se `autoSyncChecklistProgress` estiver ativo e o corpo possuir ao menos 1 checkbox Markdown (`- [ ]` ou `- [x]`), `progresso = Math.round((marcados / total) * 100)`.
  - Se não houver checkboxes ou o usuário ajustar o slider manualmente, o valor manual é preservado.
- **Padrões do repo de referência:**
  - `C:\codes\CodeHolistic\MarkVault\src\components\MarkdownEditor.tsx` e `MarkdownPreview.tsx` — copiar integração de CodeMirror 6 e `react-markdown`.
  - `C:\codes\CodeHolistic\MarkVault\src\stores\workspaceStore.test.ts` — copiar estilo de testes unitários da store com provider mockado.

---

## 4. Plano de Implementação por Contrato

1. **Domínio `src/domain/frontmatter.ts` e `src/domain/progress.ts`:** implementar parse/serialize YAML resiliente, extração de wikilinks, cálculo de progresso por checklists e agregação por categoria, com cobertura completa no Vitest.
2. **Store `src/stores/studyStore.ts`:** implementar CRUD de tópicos (gerando slug/id único e template inicial de Frontmatter), edição com debounce/autosave, atualização de metadados (status, progresso, fontes, conexões) e filtros reativos.
3. **Editor & Preview (`MarkdownEditor.tsx`, `MarkdownPreview.tsx`):** configurar tema dark blue do CodeMirror 6, renderização GFM, toggle de checkboxes no preview atualizando o markdown e clique em `[[wikilinks]]`.
4. **Interface de Tópicos e Fontes (`TopicList.tsx`, `TopicHeader.tsx`, `SourcesPanel.tsx`, `QuickSearchDialog.tsx`, `ActionDialog.tsx`):** montar sidebar com filtros + barras de progresso por categoria, painel de fontes com abertura externa/local e atalhos `Ctrl+K` / `Ctrl+N`.

---

## 5. Critérios de Aceite Verificáveis

- [ ] `RF02`: Criar, editar, renomear e excluir tópicos `.md` atualiza o disco atomicamente com Frontmatter YAML válido.
- [ ] `RF03`: Editor CodeMirror 6 com modos `split`/`markdown`/`preview`/`reading`, checklists interativos, blocos de código e navegação por `[[wikilink]]`.
- [ ] `RF05` e `RF06`: Adicionar/remover fontes (site, vídeo com timestamp, livro/PDF) persiste no YAML e abre links no navegador padrão ou PDF no app do sistema.
- [ ] `RF07` e `RF08`: Todos os 5 status funcionam nos filtros; progresso individual (manual e via checklist) e progresso agregado por categoria refletem os dados reais.
- [ ] Atalhos `Ctrl+K` e `Ctrl+N` funcionam globalmente no app.
- [ ] Testes Vitest passando (`frontmatter.test.ts`, `progress.test.ts`, `studyStore.test.ts`) + `npm run lint` + `npm run build`.

---

## 6. O que NÃO Mexer

- Não quebrar a compatibilidade com arquivos `.md` criados manualmente fora do Senecal (se um `.md` não tiver Frontmatter, o parser deve preenchê-lo com defaults seguros em memória sem corromper o texto original).
- Não acoplar `src/domain/*` ao runtime `@tauri-apps/api`.

---

## 7. Riscos, Impactos e Questões em Aberto

- **Alteração de schema de banco / migração?** Não diretamente (o indexador SQLite da Sub-spec 03 consome este schema de Frontmatter).
- **Múltiplos repositórios / microsserviços afetados?** Não.
- **Regra de negócio crítica?** Integridade de serialização YAML (evitar perda de dados ou alteração destrutiva de conteúdo do usuário).
- **Questões em aberto:** Nenhuma bloqueante.
