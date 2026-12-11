# Sub-spec 04 — Mapa de Conhecimentos Interativo, Flashcards Opcionais e Distribuição Windows

- **Spec Principal:** [spec_CODE-48.md](../spec_CODE-48.md)
- **Card Jira:** https://codeholistic.atlassian.net/browse/CODE-48
- **Status da Spec:** `IMPLEMENTADA`
- **Prioridade no Jira:** Medium
- **Topologia de Repositórios:** `SINGLE-REPO (senecal)`
- **Repositórios Impactados:** `main`
- **Complexidade Avaliada:** `ALTA`
- **Motivo da Classificação:** Integra visualização de grafo interativo com layout automático e codificação visual de retenção/progresso, extração opcional de flashcards do Markdown e pipeline completo de empacotamento/release Windows (NSIS + portátil + auto-update).
- **Última Atualização:** 2026-12-10 16:22:39

---

## 1. Objetivo e Escopo

Implementar a **Fase 3 (MVP 3 — Mapa de Conhecimentos e Polimento)**:
- Tela **Mapa de Conhecimentos** em grafo interativo (`@xyflow/react`) representando todos os tópicos do workspace (`RF12`) e suas conexões (`conexoes` do Frontmatter + wikilinks `[[...]]`, `RF13`).
- Codificação visual clara por estado e "saúde da memória" (`RF14`):
  - **Cinza (`#64748b`):** `quero_estudar` (Backlog)
  - **Azul (`#3b82f6`) com anel de progresso SVG:** `em_andamento`
  - **Verde (`#22c55e`):** `dominado` / retenção consolidada
  - **Amarelo/Laranja (`#f59e0b`):** `revisando` ou tópico concluído com revisão vencida (`proxima_revisao <= hoje`)
- Filtros por categoria, tag, status e busca rápida com destaque/centralização no nó (`RF15`).
- Extração opcional de flashcards a partir das notas Markdown (`> **P:** ...` / `> **R:** ...`) integrável ao modal de revisão.
- Pipeline CI/CD no GitHub Actions (`.github/workflows/release.yml`) para build Windows (instalador NSIS + versão portátil `.zip` + publicação no GitHub Releases com suporte a auto-update).

---

## 2. Arquivos e Pastas a Tocar (sem número de linha)

- **Domínio Puro & Testes (`src/domain/`):**
  - `src/domain/graph.ts` & `src/domain/graph.test.ts` — `buildKnowledgeGraph(topics, filters, todayIso)` gerando nós (`KnowledgeNodeData`), arestas deduplicadas (`conexoes` + wikilinks resolvidos), cálculo de cor/estado semântico (`getNodeVisualState`) e layout determinístico agrupado por categoria (sem sobreposição).
  - `src/domain/flashcards.ts` & `src/domain/flashcards.test.ts` — `extractFlashcards(markdownBody): Flashcard[]` reconhecendo blocos no padrão da spec:
    ```markdown
    > **P:** Pergunta...
    > **R:** Resposta...
    ```
- **Componentes UI (`src/components/`):**
  - `src/components/KnowledgeMapView.tsx` — canvas `@xyflow/react` em tema azul escuro com `Background`, `Controls`, `MiniMap`, barra superior de filtros (`categoria`, `tag`, `status`, busca rápida) e legenda visual dos 4 estados.
  - `src/components/KnowledgeNode.tsx` — nó customizado React Flow exibindo título, badge de categoria, anel circular SVG de progresso (0–100%) quando `em_andamento`, indicador de atraso de revisão quando vencido e clique para abrir o tópico no editor.
  - `src/components/ReviewSessionModal.tsx` — extensão para exibir aba/modo opcional **"Flashcards da Nota (N)"** quando `extractFlashcards(body).length > 0`, permitindo virar pergunta → resposta antes de escolher *Errei / Difícil / Bom / Fácil*.
- **Empacotamento & CI/CD:**
  - `src-tauri/tauri.conf.json` — configuração de bundle Windows (`nsis` + metadados de release/updater opcional).
  - `src-tauri/nsis/hooks.nsh` — hooks NSIS adaptados do MarkVault para o Senecal.
  - `.github/workflows/release.yml` — workflow Windows (`windows-latest`) executando `npm run lint`, `npm test`, `npm run test:rust`, build Tauri NSIS, empacotamento da versão portátil `.zip` do binário release e publicação no GitHub Releases.

---

## 3. Contratos de Integração e Padrões do Repositório

- **Contrato do Grafo (`src/domain/graph.ts`):**
  ```ts
  export type NodeVisualState = 'backlog' | 'in_progress' | 'mastered' | 'needs_review' | 'paused'

  export interface KnowledgeNodeData {
    topicId: string
    path: string
    titulo: string
    categoria: string
    status: TopicStatus
    progresso: number
    visualState: NodeVisualState
    isOverdue: boolean
    tags: string[]
  }

  export interface GraphFilter {
    categoria?: string
    tag?: string
    status?: TopicStatus | 'todos'
    query?: string
  }
  ```
- **Regras de Estado Visual (`getNodeVisualState`):**
  1. Se `status === 'pausado'` → `'paused'`.
  2. Se `proxima_revisao` existe e `proxima_revisao <= todayIso` e `status` ∈ `{ 'revisando', 'dominado' }` → `'needs_review'` (Amarelo/Laranja).
  3. Se `status === 'dominado'` → `'mastered'` (Verde).
  4. Se `status === 'revisando'` → `'needs_review'` (Amarelo/Laranja).
  5. Se `status === 'em_andamento'` → `'in_progress'` (Azul + anel de progresso).
  6. Caso contrário (`quero_estudar`) → `'backlog'` (Cinza).
- **Contrato de Flashcards (`src/domain/flashcards.ts`):**
  ```ts
  export interface Flashcard {
    index: number
    question: string
    answer: string
  }
  ```
- **Padrão do repo de referência:**
  - `C:\codes\CodeHolistic\MarkVault\.github\workflows\release.yml` — copiar pipeline Windows com Node 22, Rust stable, `swatinem/rust-cache@v2` e `tauri-apps/tauri-action@v0`, adicionando passo de geração do `.zip` portátil.

---

## 4. Plano de Implementação por Contrato

1. **Construtor de Grafo (`src/domain/graph.ts`):** implementar `getNodeVisualState`, geração de nós/arestas a partir de `conexoes` + wikilinks, filtragem por categoria/tag/status/busca e posicionamento determinístico por cluster de categoria.
2. **Extrator de Flashcards (`src/domain/flashcards.ts`):** implementar parser para pares `> **P:**` / `> **R:**` (incluindo múltiplas linhas) com testes unitários.
3. **UI do Mapa (`KnowledgeMapView.tsx`, `KnowledgeNode.tsx`):** renderizar grafo interativo com zoom/pan, minimapa em tema azul escuro, anel SVG de progresso, filtros e abertura do tópico ao clicar no nó.
4. **Integração no Modal de Revisão (`ReviewSessionModal.tsx`):** ativar modo flashcards quando a nota contiver perguntas extraídas, mantendo revisão da nota inteira como fluxo padrão.
5. **CI/CD Windows (`.github/workflows/release.yml`, `src-tauri/nsis/hooks.nsh`):** configurar pipeline completo de validação (`lint`, `test`, `test:rust`) + build NSIS + zip portátil no GitHub Releases.

---

## 5. Critérios de Aceite Verificáveis

- [ ] `RF12` e `RF13`: Mapa renderiza todos os tópicos do cofre e desenha conexões a partir de `conexoes` e `[[wikilinks]]`.
- [ ] `RF14`: Nós refletem fielmente as 4 cores semânticas (Cinza, Azul com anel de progresso, Verde, Amarelo/Laranja para revisão pendente/vencida).
- [ ] `RF15`: Filtros por categoria, tag, status e busca rápida filtram/destacam nós sem travar a UI; clicar em um nó abre o tópico no editor.
- [ ] Flashcards opcionais (`> **P:**` / `> **R:**`) são extraídos corretamente e podem ser revisados no `ReviewSessionModal`.
- [ ] Workflow `.github/workflows/release.yml` válido sintaticamente, executando todos os checks antes do release Windows.
- [ ] Testes Vitest (`graph.test.ts`, `flashcards.test.ts`) + `npm run lint` + `npm run build` + `npm run test:rust` passando sem erros.

---

## 6. O que NÃO Mexer

- Não alterar o formato de `conexoes` no Frontmatter YAML definido na Sub-spec 02.
- Não exigir assinatura paga de certificado EV no CI (deixar assinatura condicional à presença de secrets no repositório).

---

## 7. Riscos, Impactos e Questões em Aberto

- **Alteração de schema de banco / migração?** Não.
- **Múltiplos repositórios / microsserviços afetados?** Não.
- **Regra de negócio crítica?** Não (visualização derivada dos dados indexados).
- **Questões em aberto:**
  - Publicação no Winget (`microsoft/winget-pkgs`) será feita manualmente após a primeira release pública no GitHub Releases.
