# Design

## Product
Ver `PRODUCT.md`. Canvas do redesign: doop, "Merer".

## System (fonte da verdade: `src/index.css`, `src/ui.tsx`)
- Fonte: Spline Sans.
- Superfícies: canvas `#0e0e10`, surface `#111111`, raised `#161618`, line `#2a2a2f`; texto `#fff`, ink-2 `#9d9d9f`, ink-3 `#78787b`, ink-4 `#58585b`.
- Prisma: iris `#ffb12e` (primária, âmbar "horizonte"; no tema claro Nuvem, `#9a5800`), lagoon `#3dd6c3`, azure `#5cb8ff`, coral `#ff7b8a`, saffron `#f7c04a`, orchid `#e58ad6`.
- Ícones: lucide. O glifo de status da tarefa tem forma própria por tipo (círculo, anel, segmentos, relógio tracejado).
- 9 temas trocam os mesmos tokens.

## Decisions log
- 2026-12-23: redesign evolui a identidade atual (paleta, fonte, temas). Motivo: escolha do dono.
- 2026-12-23: foco em navegação confusa e cara genérica; escopo é o app inteiro; 3 direções da tela Hoje antes do resto.
- 2026-12-23: A (Espaços) e B (Agenda) seguem em paralelo, desktop e celular, uma página cada no doop; C descartada. Motivo: o dono gostou das duas e quer compará-las no app inteiro.
- 2026-12-23: escolhida a direção A, implementada no código; a grade da semana da B entra como a opção "Agenda" do Em breve. Motivo: escolha do dono.
- 2026-12-23: páginas sem cartão de vidro sobre os fundos desenhados (arte atenuada); o cartão fica só sobre fotos, pela legibilidade.
- 2026-12-23: recolher a barra lateral esconde a barra inteira; o trilho de espaços fica.
- 2026-12-23: Biblioteca (livros) desenhada no canvas "Merer — Redesign", página "Biblioteca", em "Meu espaço › Ferramentas", com 3 direções (A Estante, B Mesa de leitura, C Ano de leitura); direção ainda a escolher. Motivo: o dono pediu o canvas do Merer com o visual novo.
- 2026-12-23: tarefas redesenhadas no doop em duas direções, C (tempo na margem) e B (um sinal por linha), uma página cada, todas as visualizações e estados. Motivo: o dono quer comparar as duas.
- 2026-12-23: Biblioteca v2 (página "Biblioteca v2 · igual ao app" no doop) substitui as direções A, B e C: feita sobre o app real, com os componentes dele (cartões, capas, coluna de progresso, painel de detalhe). Motivo: o dono achou o visual anterior muito distante do site.
- 2026-12-23: Biblioteca v2 aprovada e implementada (`src/library.tsx`, `src/books.ts`); capas e busca pelo Open Library. Motivo: escolha do dono.
- 2026-12-23: tarefas seguem a direção B com o contexto à vista (componente `LinhaB` no doop): uma linha com título, situação, até duas etiquetas, data, responsáveis e projeto; descrição, duração e criador só ao abrir. Motivo: o dono gostou mais da B, mas quer as informações relevantes de cara. C descartada.
- 2026-12-23: tomos viram uma lista nomeada com capítulos opcionais, marcados capítulo por capítulo; a porcentagem conta capítulos. Modelo pronto "Bíblia Sagrada" (66 livros protestantes) com capa própria. Desenhado no doop, página "Biblioteca · Tomos e Bíblia", aprovado e implementado (`src/tomes.tsx`, `src/bible.ts`). Marcar um capítulo num livro da fila passa ele para "Lendo". Motivo: pedido e escolhas do dono.
- 2026-12-23: Agenda do Em breve reagenda arrastando entre dias e horários (encaixe de 15 min; soltar na linha "dia" tira o horário; duração não muda; no toque, segurar para arrastar). A linha "dia" fica sempre visível para a grade não pular no meio do arrasto. Motivo: pedido do dono.
- 2026-12-23: direção B das tarefas implementada no código (`TaskRow`, célula da tabela, agenda, painel de detalhe, adicionar rápido); os estados marcados como proposta ficaram de fora. Motivo: o dono pediu para implementar.
- 2026-12-23: o detalhe da tarefa segue a direção C (quadro "C · 11" do doop) sem a coluna de datas à esquerda: painel de 800px, propriedades como "rótulo, valor em texto", datas como linhas. As listas continuam na B. Motivo: o dono não gostou do detalhe feito junto com a B.
- 2026-12-23: Início refeito fiel ao frame "A · Início" do doop (duas colunas nas pontas da página; sem Produtividade, Sem data e blocos de Atrasadas), sem cartão, sobre o fundo universal do app, sem escurecer a foto. Motivo: pedido do dono.
- 2026-12-23: a Biblioteca não usa o cartão de vidro nem sobre foto. Motivo: o dono quer a tela como no doop.
- 2026-12-23: visualizações ganham filtros de exclusão (projeto, etiqueta, responsável, prioridade); exclusão ganha de inclusão e leva as subtarefas. Configuração em painel lateral que mostra só o escolhido, com menu "Adicionar" (Incluir/Excluir por item). Desenhado no doop, página "Visualizações · incluir e excluir", aprovado e implementado (`src/viewPanel.tsx`). Motivo: pedido e escolha do dono.

## Open questions
- Tarefas: desfazer exclusão, falha ao salvar, sem conexão, mudança por outra pessoa e movimento recusado estão desenhados como proposta; o app não tem.
- A página "Meus times" ficou sem entrada na navegação (o trilho a substituiu).
- Tabela e calendário por projeto e anotações por tarefa aparecem no doop, mas não existem no app.

## Padrões das páginas (2026-12-23)
- Título sem ícone; quadrado colorido só quando a cor significa algo (projeto, etiqueta, visualização).
- Seções planas: título 13px semibold com linha embaixo, sem cartão. Cartão só para itens (quadro, visualizações, anotações, projetos do time).
- Alternância de layout: `Segmented` (Em breve, projeto).
- Rótulos em caixa normal.
- "Quem está com o quê" (Visão geral do time) implementado a pedido do dono.
