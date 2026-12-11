# Especificação de Produto e Arquitetura — App de Controle de Estudos (Local-First)

> **Status do Documento:** Rascunho v1.0 (Pronto para evolução e início do MVP)  
> **Plataforma Alvo:** Windows (Desktop Local / Executável para Download)  
> **Modelo de Infraestrutura:** Custo Zero (100% Local-First, sem backend próprio)

---

## 1. Visão Geral do Produto

### 1.1. O Problema
Quem estuda de forma autodidata ou contínua geralmente precisa fragmentar seu fluxo em várias ferramentas desconectadas:
- Um gerenciador de tarefas (Notion, Trello) para controlar o que está estudando e o percentual concluído.
- Um editor de notas (Obsidian, VS Code) para registrar resumos em Markdown.
- Uma ferramenta de repetição espaçada (Anki) para não esquecer o conteúdo estudado.

Essa fragmentação gera atrito, perda de contexto e dificuldade para enxergar o panorama geral do próprio conhecimento.

### 1.2. A Solução
Um aplicativo desktop nativo para Windows, focado em **controle de estudos, retenção de conhecimento e mapeamento visual**. O usuário centraliza suas fontes de estudo (sites, vídeos, livros), escreve suas notas em arquivos Markdown salvos localmente, acompanha o progresso real, mantém rotinas de revisão espaçada (estilo Anki) e visualiza um **Mapa de Conhecimentos** indicando o que já domina, o que está aprendendo e o que precisa revisar.

### 1.3. Proposta de Valor
- **Propriedade dos Dados (Local-First):** Tudo é salvo em arquivos `.md` legíveis em uma pasta escolhida pelo usuário. Sem aprisionamento tecnológico (vendor lock-in).
- **Offline por Padrão:** Funciona perfeitamente sem internet.
- **Sincronização Delegada:** O usuário pode apontar a pasta do workspace para o OneDrive, Google Drive, Dropbox ou Git para sincronizar entre máquinas sem custo de servidor para o desenvolvedor.

---

## 2. Conceitos-Chave do Domínio

Para evitar complexidade excessiva e manter o app intuitivo, o sistema separa dois indicadores distintos:

1. **Progresso de Consumo (0% a 100%):** Mede o quanto do material da fonte foi percorrido (ex.: 6 de 10 aulas assistidas, ou 50% de uma documentação lida). Pode ser atualizado manualmente ou calculado automaticamente via checklists dentro da nota.
2. **Nível de Retenção / Saúde da Memória (Estilo Anki):** Mede o quão fresco o conhecimento está na memória com base em algoritmos de repetição espaçada (SM-2 ou FSRS). Um tópico pode estar **100% concluído**, mas aparecer no mapa como **"Precisando de Revisão"** se não for revisitado há meses.

---

## 3. Requisitos Funcionais (Features)

### 3.1. Gestão de Workspace e Notas em Markdown
- **RF01:** Permitir ao usuário selecionar ou criar uma pasta local no Windows como seu "Cofre de Estudos" (Workspace).
- **RF02:** Criar, editar, renomear e excluir tópicos de estudo, salvando cada tópico como um arquivo `.md` com metadados em Frontmatter (YAML).
- **RF03:** Oferecer editor Markdown com pré-visualização (lado a lado ou modo híbrido) e suporte a blocos de código, listas de tarefas (`- [ ]`) e links internos entre notas (`[[nome-da-nota]]`).
- **RF04:** Monitorar alterações externas na pasta (File Watcher) para manter o índice do app sincronizado caso o usuário edite um `.md` fora do aplicativo.

### 3.2. Fontes e Recursos de Estudo
- **RF05:** Permitir anexar múltiplas fontes a um tópico:
  - Links de sites / documentações.
  - Vídeos (YouTube, cursos) com suporte opcional a anotações de timestamp.
  - Referências a livros ou arquivos locais (PDFs).
- **RF06:** Abrir links externos diretamente no navegador padrão do Windows (ou player embutido em versões futuras).

### 3.3. Status e Acompanhamento de Progresso
- **RF07:** Cada tópico deve possuir um status claro:
  - `quero_estudar` (Backlog)
  - `em_andamento` (Estudando)
  - `revisando` (Concluído, em ciclo de retenção)
  - `dominado` (Alta retenção consolidada)
  - `pausado`
- **RF08:** Exibir barra de progresso (0% a 100%) por tópico e progresso agregado por categoria/trilha.

### 3.4. Rotinas e Revisão Espaçada (Estilo Anki)
- **RF09:** Tela **"Hoje" (Dashboard Diário)** contendo:
  - Fila de revisões vencidas para o dia.
  - Tópicos atualmente "Em Andamento" para continuar estudando.
  - Meta diária / rotina configurável (ex.: revisar 5 tópicos ou estudar 45 minutos).
- **RF10:** Fluxo de revisão no nível da nota (e opcionalmente flashcards extraídos da nota) com avaliação de dificuldade (*Errei / Difícil / Bom / Fácil*), recalculando automaticamente a data da `proxima_revisao`.
- **RF11:** Histórico de consistência (heatmap estilo GitHub/Anki) mostrando os dias em que o usuário estudou ou revisou.

### 3.5. Mapa de Conhecimentos
- **RF12:** Visualização gráfica interativa (grafo ou árvore de habilidades) representando todos os tópicos do workspace.
- **RF13:** Conexões visuais entre tópicos baseadas em pré-requisitos ou links internos (`conexoes`).
- **RF14:** Codificação visual por cores/estados nos nós do mapa:
  - **Cinza:** Quero estudar.
  - **Azul:** Em andamento (com anel de progresso).
  - **Verde:** Dominado / Retenção alta.
  - **Amarelo/Laranja:** Concluído, mas precisando de revisão (retenção caindo).
- **RF15:** Filtros por categoria, tag, status e busca rápida no mapa.

---

## 4. Especificações Técnicas (Tech Specs)

### 4.1. Stack Recomendada (Desktop Windows)
*(Nota: Adaptável para reaproveitar a mesma base utilizada no projeto MarkVault)*

- **Opção A — Tauri (Recomendada para leveza):**
  - **Backend/Core:** Rust (acesso rápido ao sistema de arquivos, watcher, SQLite).
  - **Frontend:** React + TypeScript + Tailwind CSS.
  - **Vantagem:** Instalador muito leve (~5 a 15 MB) e baixo consumo de RAM usando o WebView2 nativo do Windows.
- **Opção B — Electron:**
  - **Core + UI:** TypeScript + React + Node.js.
  - **Vantagem:** Ecossistema maduro e maior velocidade de prototipação usando apenas uma linguagem.

**Bibliotecas úteis para a UI (WebView):**
- **Editor Markdown:** CodeMirror 6 ou TipTap / Milkdown.
- **Mapa de Conhecimentos:** React Flow ou Cytoscape.js.
- **Ícones:** Lucide Icons.

### 4.2. Arquitetura de Dados Híbrida (Markdown + SQLite)
Para garantir que os arquivos `.md` sejam a **fonte da verdade** sem perder performance em buscas, gráficos e estatísticas:

1. **Arquivos `.md` (Fonte da Verdade):** Guardam o conteúdo das notas, fontes, status, progresso e conexões.
2. **Banco SQLite Local (Índice/Cache):** Fica oculto na pasta do workspace (ex.: `.studyapp/index.db`). Armazena o índice de busca, o histórico de sessões de estudo, logs de revisão espaçada e estatísticas para o heatmap. Se o banco for apagado, ele pode ser reconstruído lendo os arquivos `.md`.

### 4.3. Estrutura de Pastas do Workspace
```text
MeuCofreDeEstudos/
├── .studyapp/
│   ├── index.db          # Cache SQLite, histórico de revisões e estatísticas
│   └── config.json       # Preferências do workspace e rotinas
├── Programacao/
│   ├── rust-basico.md
│   └── docker-networking.md
├── Idiomas/
│   └── ingles-phrasal-verbs.md
└── anexos/               # Imagens ou PDFs locais referenciados nas notas
```

### 4.4. Schema do Frontmatter (Arquivo `.md`)
```yaml
---
id: docker-networking
titulo: "Redes no Docker"
categoria: "Infraestrutura"
tags: [docker, redes, devops]
status: em_andamento          # quero_estudar | em_andamento | revisando | dominado | pausado
progresso: 60                 # 0 a 100
conexoes: [docker-basico, linux-redes]
fontes:
  - tipo: site
    titulo: "Documentação Oficial Docker Network"
    url: "https://docs.docker.com/network/"
  - tipo: video
    titulo: "Docker Networking Explicado"
    url: "https://youtube.com/watch?v=exemplo"
revisao:
  algoritmo: sm2
  intervalo_dias: 4
  fator_facilidade: 2.5
  repeticoes: 2
  proxima_revisao: "2026-12-18"
criado_em: "2026-12-01"
atualizado_em: "2026-12-10"
---

# Notas de Estudo

- [x] Entender rede Bridge padrão
- [x] Diferença entre Bridge e Host
- [ ] Praticar Overlay network

## Resumo
A rede `bridge` cria um isolamento padrão para containers rodando no mesmo host...

## Perguntas de Revisão (Opcional para Flashcards)
> **P:** Qual a diferença entre rede `bridge` e `host`?
> **R:** Na `host`, o container compartilha a pilha de rede direta do hospedeiro sem isolamento de portas.
```

### 4.5. Distribuição e Atualizações (Custo Zero)
- **Empacotamento Windows:** Instalador `.exe` (NSIS) ou `.msi` + versão portátil `.zip`.
- **Hospedagem:** GitHub Releases (gratuito para repositórios públicos).
- **Auto-Update:** Plugin nativo de update (Tauri Updater ou Electron Updater) lendo o manifesto JSON publicado no próprio GitHub Releases.
- **Descoberta e Confiança:** Submissão gratuita do manifesto do app no **Winget** (gerenciador de pacotes oficial do Windows) para facilitar instalação via terminal e reduzir atrito com o SmartScreen.

---

## 5. Requisitos Não-Funcionais
- **Performance:** Abertura do app em menos de 2 segundos; leitura e indexação de até 1.000 arquivos `.md` sem travar a interface.
- **Segurança de Dados:** Escrita atômica nos arquivos `.md` (escrever em arquivo temporário e renomear) para evitar corrupção de notas em caso de queda de energia.
- **Usabilidade:** Suporte a atalhos de teclado globais dentro do app (ex.: `Ctrl+K` para busca rápida de tópicos, `Ctrl+N` para novo tópico).

---

## 6. Roadmap de Desenvolvimento

### Fase 1 — MVP 1: Fundação e Controle Básico
- [ ] Setup do projeto desktop Windows e seleção da pasta de workspace.
- [ ] Parser de Markdown + Frontmatter (leitura e escrita segura).
- [ ] Lista de tópicos com filtros por status e categoria.
- [ ] Cadastro de fontes (links de sites e vídeos) e controle de status/porcentagem.
- [ ] Editor Markdown integrado com salvamento automático.

### Fase 2 — MVP 2: Rotinas e Retenção (Estilo Anki)
- [ ] Implementação do banco SQLite local para histórico e indexação rápida.
- [ ] Algoritmo de repetição espaçada (SM-2) aplicado às notas.
- [ ] Tela "Hoje" com fila de revisões pendentes e tópicos em andamento.
- [ ] Definição de metas/rotinas diárias e heatmap de consistência.

### Fase 3 — MVP 3: Mapa de Conhecimentos e Polimento
- [ ] Tela do Mapa de Conhecimentos (grafo interativo lendo o campo `conexoes`).
- [ ] Indicação visual de "saúde da memória" (cores por retenção e progresso).
- [ ] Extração opcional de flashcards de dentro das notas Markdown.
- [ ] Pipeline de build no GitHub Actions + publicação no GitHub Releases.

---

## 7. Decisões em Aberto (Para Evoluir)
- **Nome do Projeto:** *(Definir nome provisório ou definitivo)*
- **Stack Escolhida:** *(Confirmar se seguirá a mesma base do MarkVault)*
- **Escopo dos Flashcards:** Começar com revisão da nota inteira (mais simples) ou já extrair perguntas/respostas individuais no MVP 2?
- **Timer de Estudo:** Incluir um Pomodoro integrado na tela do tópico para registrar tempo real estudado?