# Changelog

Todas as alterações relevantes neste projeto serão documentadas neste arquivo.

O formato segue a recomendação de [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [0.4.4] - 2026-12-18

### Adicionado
- **Detector de Colisões F2B / Risco TIT (`2601` / `CLCT10_UNQ`)**:
  - `WebExTaxMatchAuditor:LoadF2ETribMap()` resolve `F2B_TRIB -> F2E_IDTRIB` (`CLC_IMP`) via tabela `F2E` (com fallback para `F2B_TRIB`), enriquecendo cada linha do **Raio-X F2B** com `idTrib`.
  - `WebExTaxMatchAuditor:DetectConflicts(aRows)` agrupa regras por `Item + Produto + F2E_IDTRIB` e classifica automaticamente:
    - **`CONFLICT_TIT_2601` (Crítica):** 2+ regras `F2B` disparadas em `IT_TRIBGEN` para o mesmo item e `F2E_IDTRIB/CLC_IMP` (risco direto de erro `2601` / `CLCT10_UNQ` no `FwBulk` do TIT).
    - **`CONFLICT_OVERLAP_F2B` (Atenção):** 2+ regras `F2B` ativas/vigentes elegíveis nos perfis (`F20`–`F25`) para o mesmo item e `F2E_IDTRIB`.
  - **UI, Evidências e Exportação**: banner de colisões no topo do **Raio-X F2B** com botão **Filtrar Item**, badge `bg-danger` na aba `Raio-X F2B` quando há colisão crítica, badge `Colisao TIT 2601` na aba **Cálculos**, alerta no **Modal de Memória** + bloco pronto no **Copiar Evidência (Markdown)**, seção dedicada no **Relatório Consolidado** (`WebExReport`) e arquivo `conflitos_f2b_tit.csv` no **Pacote `.ZIP`**.
  - Novo teste automatizado `[AUDITOR][TIT-2601]` (**29/29** testes Node.js passando).

## [0.4.3] - 2026-12-18

### Adicionado
- **Diagnóstico do Motor Fiscal com data e fonte do RPO (`GetFuncArray`)**:
  - `WebExTaxStudioHealth:GetFunctionMeta(cFunc)` consulta `GetFuncArray(cFunc, @aType, @aFile, @aLine, @aDate, @aTime)` com proteção `FindFunction("GetFuncArray")`, `try/catch` e `FWFreeArray(...)`, retornando `source` (`.PRX`/`.PRW`), `date` (`DD/MM/YYYY` via `DToS`, independente de `SET CENTURY`) e `time` (`HH:MM:SS`) para cada rotina fiscal.
  - Inclusão de `FISA170` como verificação opcional (`optional := .T.`) no card **Motor Fiscal (MATXFIS)** sem degradar o status do ambiente caso ausente.
  - Exibição compacta e responsiva no frontend (`renderFunctionsHtml()` + `.taxstudio-fn-meta` / `.taxstudio-fn-info`) e novo teste automatizado `[HEALTH][GETFUNCARRAY]` (`28/28` testes Node.js).

### Corrigido
- **Expansão, arraste e rolagem do Modal de Memória de Cálculo (`fw.webex.tax.studio.js` + `.css`)**:
  - Corrigido `toggleMemoryExpand()` que delegava para `fw.Modal.toggleExpand(dialogEl)` (incompatível com estrutura direta `.taxstudio-modal-dialog`), passando a alternar `.fwwebex-modal-maximized` diretamente com `syncMemoryExpandButton()`, suporte a duplo clique na barra de título, arraste consciente de maximização (`isMaximized`, `getPos`, `setPos`), reset automático ao fechar e cabeçalho/rodapé fixos com rolagem dedicada em `#taxstudio-memory-body`.

## [0.4.2] - 2026-12-17

### Alterado
- **Revisão geral de limites operacionais (escala de produção ERP/NF-e)**:
  - **Lote SB1 / CSV (`tax-dyn-sb1-limit` + `BuildFromSB1Batch`)**: opções ampliadas para `10` / `25` / `50` / `100` / `250` / `500` itens (padrão `10`) e varredura `SB1` elevada de `2.000` para `20.000` registros.
  - **Por Regra F2B (`tax-dyn-rule-limit` + `BuildFromRule`)**: opções ampliadas para `4` / `6` / `10` / `20` / `50` / `100` itens (padrão `6`).
  - **Clonar NF Real SD1/SD2 (`CloneRealInvoice`)**: teto elevado de `50` para `990` itens (limite oficial do layout NF-e da SEFAZ), evitando truncar o total de notas reais.
  - **Auditoria & Catálogo F2B (`tax-dyn-audit-limit`, `scenario.tlpp`, `auditor.tlpp`)**: escala ampliada para `10` / `20` / `50` / `100` / `200` / `Todas (até 500)` com leitura sincronizada de até `500` regras ativas.
  - **Consultas F3 (`lookups.tlpp`)**: teto de retorno elevado de `500` para `2.000` registros.
  - **Timeouts adaptativos (`fw.webex.tax.studio.js`)**: `resolveTimeoutMs()` ajustado até `600s` (alinhado a `WebExFormView:SetSubmitTimeout`) com escala proporcional para `sb1`, `simulate` e `audit_rules`.

### Corrigido
- **Numeração de itens acima de 99 (`StrZero` overflow)**:
  - Substituído `StrZero(n, 2)` por `StrZero(n, iif(n > 99, 4, 2))` em `scenario.tlpp`, `dryrun.tlpp`, `formula.tlpp` e `model.tlpp`, preservando `"01"`..`"99"` e evitando `"**"` em lotes ou NFs clonadas com `100`..`990` itens.

## [0.4.1] - 2026-12-17

### Adicionado
- **Animação de Carregamento Oficial `FWWebEx.Loading` (padrão WebExDBStudio)**:
  - Overlay centralizado usando `fwwebex_loading_lockup.svg` do RPO do `FWWebEx` em **todas** as operações que aguardam o Protheus ou montagem de cenário (`health`, `simulate`, `seed`, `batch` SB1/CSV, Clone NF, Auditoria F2B e submit manual do `WebExFormView`), com contador de profundidade e mensagens contextuais via `resolveLoadingMeta()`.
- **Identidade Visual FWWebEx no Cabeçalho**:
  - Ícone hexagonal vetorial **FW** com brilho ciano (padrão `WebExDBStudio`) renderizado via DSL `WITH WEBEXOBJECT` em `WebExTaxStudioView:BuildLayout()`.
- **Auditoria F2B com Tipo Doc (`N`/`D`/`B`) e Limite de Produção**:
  - Novo seletor **Tipo Doc.** (`N - Normal`, `D - Devolução`, `B - Beneficiamento`) na Aba 4 (`Auditoria F2B`), propagado para `BuildRulesAuditBatch()` (`scenario.tlpp` com inversão automática `SA1` ↔ `SA2`) e sincronizado no drill-down **Simular** para a Aba 1.
  - Limite ampliado para **`10`**, **`20`**, **`50`**, **`100`** e **`Todas (até 200)`** (teto de segurança no backend elevado de `30` para `200`).
- **Novo teste automatizado (`tests/tax-studio-runtime.test.mjs`, 27/27 passando)**:
  - `[V0.4.1][UX][LOADING][BRAND]` validando `resolveLoadingMeta()`, lockup SVG, marca hexagonal no cabeçalho, paridade `FWWebEx.Modal` nos modais F3, `docType` e limite `200` na Auditoria F2B.

### Corrigido
- **Modais F3 (`WebExLookup`) movíveis, redimensionáveis e expansíveis**:
  - `WebExTaxStudioView` passou a declarar e injetar `fw.webex.modal.css` e `fw.webex.modal.js`; o CSS habilita `cursor: move` e `resize: both` em `.fwwebex-lkp-modal` e o `boot()` injeta o botão padrão **Expandir (`⛶`)** em todos os modais F3.

## [0.4.0] - 2026-12-17

### Adicionado
- **Drill-Down da Auditoria F2B → Simulação (1 clique)**:
  - Nova coluna **Ação** com botão **Simular** (`data-taxstudio-audit-sim`) em cada linha da tabela **4. Auditoria F2B (Filial)** (`renderAuditBatchHtml`).
  - Clique delegado em `bindDynamicScenarioGenerator` alterna automaticamente para o Modo Dinâmico e a aba **1. Por Regra F2B**, preenche o código da regra (`#tax-dyn-rule`), sincroniza a operação (`E`/`S`) da auditoria e dispara **Montar & Simular Regra**.
- **Visão de Transição Tributária (Legado × Reforma IBS / CBS / IS)**:
  - Classificador puro `computeTaxTransitionSummary(simData)` e renderizador `renderTaxTransitionHtml(summary)` segregando **Legado Atual (TES)**, **Reforma Tributária (`IBS`, `CBS` e `IS` / Imposto Seletivo)** sem falsos positivos em `ISS`/`PIS`/`INSS`, e **Outros Configurador (F2B)** para regras não-reforma.
  - Novo card **Transição Tributária (Legado × Reforma IBS / CBS / IS)** (`#tax-sim-transition`) na aba **Cálculos** (`BuildResultsPanel()` em `fw.webex.tax.studio.view.tlpp`) com KPIs por regime, pills IBS/CBS/IS, **Delta (Reforma − Legado)** em R$ e p.p., e barra proporcional multi-tema (`fw.webex.tax.studio.css`).
  - Nova seção **Transição Tributária (Legado × Reforma IBS/CBS/IS)** integrada automaticamente em `buildSimulationReportConfig()` (Relatório Consolidado, Carrossel e Pacote `.ZIP`).
- **Suíte de Testes (`tests/tax-studio-runtime.test.mjs`, 26/26 passando)**:
  - Novo teste `[V0.4.0][DRILLDOWN][TRANSITION]` cobrindo botão **Simular** com proteção XSS, classificação Legado × IBS/CBS/IS × Outros F2B, renderização do card, seção no Relatório Consolidado e contratos de View/CSS/JS.

## [0.3.0] - 2026-12-17

### Adicionado
- **Gerador Dinâmico Auto-Suficiente (`Manual` × `Gerador Dinâmico`)**:
  - Alternância explícita de modo de entrada no Playground (**Manual** vs. **Gerador Dinâmico**), mantendo o formulário manual travado em modo somente leitura como espelho do cenário gerado, com badge de status e botão **Transferir para Manual**.
  - **Aba 1 — Por Regra `F2B` (100% auto-suficiente)**: inferência automática de operação (`AUTO` via `F23`/`F22`), seletor de Tipo Doc (`N`/`D`/`B`), **Vigência** (`Dentro` / `Fora` / `Data Manual`) e seletores de escopo por dimensão (**Participante `F22`**, **Produto `F24`**, **CFOP `F23`** e **UF Destino `F21`**) nos modos `Conforme Regra (Match)`, `Fora da Regra (No-Match)` e `Manual (F3)`, desabilitando automaticamente os inputs manuais/F3 quando resolvidos pela regra.
  - **Aba 2 — Lote `SB1` / CSV (100% auto-suficiente)**: cabeçalho próprio (`Operação E/S`, `Tipo Doc`, `Data Ref.` e `Participante Automático/Manual`), eliminando a exigência de preenchimento prévio no formulário manual.
  - **Barra de Cenário Resolvido**: chips consolidados exibindo exatamente o que foi montado (Regra/Fonte, Operação/Doc, Data/Vigência, Participante + modo, UF, CFOP e total de itens).
- **Novos Guardrails Automatizados (`tests/tax-studio-runtime.test.mjs`, 25/25 passando)**:
  - `[DYNAMIC][V0.3.0]`: contrato de bloqueio contextual (`resolveDynamicFieldStates`), renderização da barra resolvida e contratos TL++.
  - `[GUARDRAIL][TLPP]`: integridade `class`/`endclass`, zero `local` fora de método e zero métodos duplicados.
  - `[GUARDRAIL][F3]`: validação de `data-fwwebex-lookup-target` em todos os botões F3 da View e filtro de bloqueados (`A1_MSBLQL`/`A2_MSBLQL`).
  - `[GUARDRAIL][DYNAMIC-SIM]`: validação de `private lMsHelpAuto := .T.` no motor Dry-Run e preservação dos controles de navegação/refresh da grade de itens no Modo Dinâmico.

### Corrigido
- **Retorno dos botões F3 no Gerador Dinâmico (`fw.webex.tax.studio.view.tlpp`)**: adicionados atributos `data-fwwebex-lookup-target` nos 5 botões F3 (`tax-dyn-rule`, `tax-dyn-part`, `tax-dyn-prod`, `tax-dyn-sb1-part` e `tax-dyn-batch-tes`).
- **Sincronização da Grade de Itens no Modo Dinâmico (`fw.webex.tax.studio.js`)**: `setManualFormLocked()` passou a preservar `[data-fwwebex-browse-refresh]`, paginação, busca e exportação, executando o refresh do grid em sequência após `client.simulate()` sem disputa concorrente na `TWebChannel`.
- **Resiliência do Motor Dry-Run e Seleção de Participante/TES (`dryrun.tlpp` / `scenario.tlpp`)**: adicionados `private lMsHelpAuto := .T.` / `lMsErroAuto := .F.` / `lAutoErrNoFile := .T.` para suprimir modais `Help()` bloqueantes no `MATXFIS`, filtro de registros bloqueados (`A1_MSBLQL`/`A2_MSBLQL`) e `"NAO USAR"` em `FindMatchingParticipant()`, fallback de `dbSeek` por código na `SA1`/`SA2`, e posicionamento de `SB1` + validação de `SF4` por item em `ResolveItemTES()`.

## [0.2.0] - 2026-12-17

### Adicionado
- **Gerador Dinamico & Analise em Lote (Padrao DBStudio, 4 sub-abas)**:
  - **Por Regra F2B**: amostra mista Match + No-Match (`BOTH`), suporte a `F21_UFDEST`, filtro `F22_TPPART`, ignorando `F2B_ALTERA == "1"` e respeitando `[F2B_VIGINI, F2B_VIGFIM]`.
  - **Lote Cadastro SB1 / CSV**: filtros fiscais diretos (`NCM`, `Grupo`, `Tipo`, `Origem`, limite 5..50) com `B1_PRV1`, `B1_TE`/`B1_TS` ou colagem CSV (`PROD;TES;CFOP;QTD;VLR`).
  - **Clonar NF Real (Read-Only)**: leitura de `SF1`/`SD1` e `SF2`/`SD2` como template de simulacao (com frete, seguro, desconto e despesas).
  - **Auditoria de Cobertura F2B da Filial**: varredura em lote das regras vigentes com placar consolidado integrado ao Relatorio Consolidado e Carrossel.
- **Relatorio Consolidado no Cabecalho Principal**: unificacao de **Relatorio Consolidado**, **Carrossel** e **Pacote .ZIP** no cabecalho (consolidando Tributos, Matriz, Raio-X F2B, Comparador Diff e Auditoria F2B).
- **Hardening Fiscal MATXFIS / FISA170**: whitelist dinamica via `MaFisRelImp`, `NF_TOTAL` real, `IT_DESPESA`, FECP (ICMS/ST/DIFAL), `II` (`IT_VALII`), `ICMS-DES`, retencoes segregadas, `F22_TPPART`, `M0_ESTENT`, `F25`, `COUNT(*)` + cache em memoria e timeout adaptativo (30s..300s).

### Corrigido
- Linhas em branco e cabecalho vazio no `WebExReport` / Carrossel (migracao para `rows` posicionais `Array<Array>` e `summary[]`).
- Carregamento efetivo de `fw.webex.file.converter.js`, `fw.webex.report.js` e `fw.webex.report.css` para o `Pacote .ZIP` e Carrossel.
- Sincronizacao da grade de Itens apos geracao por Regra, Lote SB1 ou Clone de NF.
- `openCompareReport()`, `downloadEvidenceZip()` e `pushCenterMessage()`.

## [Unreleased]

### Added
- Bootstrap da Fase 0 no padrão `fw.webex`: `fw.webex.tax.studio.th`, `WebExTaxStudioApp`, `WebExTaxStudioControl`, `WebExTaxStudioDispatcher`, `WebExTaxStudioHealth`, assets multi-tema em `src/resource/` e suíte `tests/tax-studio-runtime.test.mjs`.

### Fixed
- Alinhamento com o contrato real do `fw.webex` (`WebExControl` + `GetResourceContent()`, `BEGIN FWWEBEX ... WebExPage`, `WebExAppRunner():Run()` e eventos em maiúsculo para `WebExCustomDispatcher`), eliminando o erro `Cannot find method FWWEBEX.WEBEXPAGE:ADDSTYLE`.
- Removida repetição de tipo (`as <tipo>`) nas linhas de implementação `method ... class` / `static method ... class` em todos os fontes `.tlpp` (com `paramtype` nos métodos, seguindo o padrão estrito do `fw.webex`).
- Refatorado `WebExTaxStudioControl` para composição 100% nativa via DSL `WITH WEBEXOBJECT ... END WEBEXOBJECT` (`WebExStyle`, `WebExScript`, `WebExDiv`, `WebExH5`, `WebExSpan`, `WebExButton`, `WebExControl`), eliminando HTML manual no backend TL++.

### Added (Fase 1 — `v0.1.0-alpha.1`)
- Motor `WebExTaxDryRunEngine` (`src/fw.webex.tax.studio/engine/fw.webex.tax.studio.dryrun.tlpp`) executando `MaFisIni` / `MaFisAdd` / `MaFisRet` (`IT_TRIBGEN` + tributos clássicos) / `MaFisEnd` 100% em memória com isolamento obrigatório de `GetArea()`, `cFilAnt`, `dDataBase` e teardown garantido em `finally`.
- Ação `simulate` conectada ao `WebExTaxStudioDispatcher`.
- Aba **Playground Dry-Run (Fase 1)** ativada em `WebExTaxStudioControl` via DSL `WITH WEBEXOBJECT`, com formulário de simulação, KPIs (Mercadoria, Legado TES, Configurador F2B, Carga Efetiva %), tabela de tributos com filtro por origem e polimento visual das abas inativas no tema dark.
- Novos testes automatizados em `tests/tax-studio-runtime.test.mjs` cobrindo `simulate`, filtro por origem e escaping XSS.

### Added (Fase 1.1 — `v0.1.0-alpha.2` · Consultas F3 `WebExLookup`)
- Integrado `WebExLookup` (`src/fw.webex.tax.studio/engine/fw.webex.tax.studio.lookups.tlpp`) no padrão do Example 071 do `fw.webex`, trazendo Consultas Padrão F3 reais via `TCSQLToArr` para **Clientes (`SA1`)**, **Fornecedores (`SA2`)**, **Produtos (`SB1`)** e **TES (`SF4`)**.
- Botões **F3** e atalho de teclado `F3` adicionados nos campos Participante, Produto e TES no Playground Dry-Run, com preenchimento automático (`fillMap`) de **Loja** (`A1_LOJA`/`A2_LOJA`) e **Preço Unitário** (`B1_PRV1`), além de alternância automática entre `TAX_SA1` (Saída) e `TAX_SA2` (Entrada).
- Corrigida declaração `static method` (removido `private` inválido em TL++) em `fw.webex.tax.studio.lookups.tlpp`, adicionado guardrail em `tests/tax-studio-runtime.test.mjs`, registrada regra **FWWebEx-First** em `AGENTS.md`/`AGENTS.pt-BR.md` e ajustado binding de troca `TAX_SA1`/`TAX_SA2` no `boot()` do JS.

### Added (Fase 1.2 — `v0.1.0-alpha.3` · Conceito de Filiais SM0)
- Integrada árvore hierárquica de **Filiais (SM0)** via `WebExBranchHelper():BuildBranchTree()` (`fw.webex.totvs.feature.branch.helper.tlpp`), espelhando o padrão do Example 071 do `fw.webex` com painel lateral recolhível (**Ocultar/Mostrar Filiais**) e badge **Filial Ativa**.
- Troca segura de filial corrente (`cFilAnt` + `SM0`) ao selecionar qualquer filial autorizada na árvore, recarregando automaticamente as Consultas F3 (`WebExTaxStudioLookups():ReloadAll()`) e o Diagnóstico (`health`) para a filial selecionada.
- Restauração automática da filial original (`WebExBranchHelper():ChangeFilAnt(cOrigFil, .F.)`) ao encerrar o `WebExTaxStudioApp:Run()`.
- Corrigido erro `ERRO MATXFIS - Referencia de imposto invalida : IT_BASECMP` em `WebExTaxDryRunEngine:ExtractLegacyTaxes()`, substituindo por leitura segura de `IT_DIFAL` (padrão P12).
- Integrada a **Central de Mensagens** nativa do `FWWebEx` (`FWWebEx.MessageCenter` / `fw.webex.form.view.js`, mesmo padrão do `WebExDBStudio`) com botão de sino + contador no cabeçalho e registro automático de eventos de ambiente, troca de filial, simulações e erros.

### Changed (Fase 1.3 — `v0.1.0-alpha.4` · Padrão `WebExFormView` do Example 071)
- Refatorado o formulário do **Playground Dry-Run** para usar **`WebExFormView` + `WebExFormViewStruct`** nativo do `fw.webex` (padrão Example 071), com grupos recolhíveis, combos (`Operação S/E` e `Tipo Participante`), máscaras (`Picture` SX3 via `GetSX3Cache`), lupa **F3** nativa e checkmarks de validação.
- Adicionados gatilhos server-side via `SetFieldValid`: ao alterar **Cliente/Fornecedor (`T_PART`)**, preenche automaticamente **Loja (`T_LOJA`)**, **Tipo (`T_TIPOCLI`)** e **Razão Social (`T_PARTNOM`)**; ao alterar **Produto (`T_PROD`)**, preenche **Valor Unitário (`T_PRCVEN`)**; e **TES (`T_TES`)** valida diretamente na `SF4`.
- Botão **Confirmar** do `WebExFormView` conectado ao `OnFormCommit()` executando `WebExTaxDryRunEngine:Simulate()` e atualizando automaticamente KPIs, tabela de tributos e Central de Mensagens.

### Fixed & Changed (Fase 1.4 — `v0.1.0-alpha.5` · Correção Motor Fiscal + Abas Parâmetros/Cálculos)
- **Motor Fiscal (`WebExTaxDryRunEngine`):**
  - Habilitado explicitamente o **parâmetro 33 (`lTribGen := .T.`)** no `MaFisIni()` para ativar o cálculo do **Configurador de Tributos (`FISA170` / `IT_TRIBGEN`)**.
  - Corrigida inicialização para **Entrada (`E`)** usando `MaFisRelImp("MT100", {"SF1", "SD1"})` + `"MATA103"` (mantendo `MaFisRelImp("MTR700", {"SC5", "SC6"})` + `"MATA410"` para **Saída `S`**).
  - Leitura oficial dos tributos do Configurador via `MaFisRet(nItem, "IT_TRIBGEN", { cCode, "TG_IT_BASE" | "TG_IT_ALIQUOTA" | "TG_IT_VALOR" })` com fallback posicional.
  - Corrigido `SafeNum()` para máscaras `@E 999,999.99` (`"1.000,00"`) e `ParseDate()` para datas `DD/MM/YYYY` e `YYYY-MM-DD` vindas do `WebExFormView`.
- **Layout em abas (zero rolagem):** separados **Parâmetros (Simulação)** e **Cálculos (Resultado)** em abas dedicadas com contador de tributos e troca automática para a aba **Cálculos** ao concluir a simulação.
- Adicionada proteção `SaveInter()` ... `RestInter()` e `MaFisSave()` ... `MaFisRestore()` (quando houver contexto `MATXFIS` ativo) no `WebExTaxDryRunEngine:Simulate()`, com teardown garantido em `finally`, e checagem de `SaveInter`/`RestInter` no painel de Diagnóstico (`health`).

### Changed (Fase 1.5 — `v0.1.0-alpha.6` · Grid Multi-Itens `WebExBrowse` + UI Limpa)
- Substituído o bloco de produto único por uma **Grid Editável de Itens (`WebExBrowse` + `oFormView:AddGrid()`)** no padrão do Example 071 (`MATA410`/`MATA103`), suportando múltiplos produtos/itens por simulação com F3 inline (`TAX_SB1` e `TAX_SF4`), botão **+ Novo Item**, ação **Remover Linha** e recálculo automático de `Vlr. Total`.
- Mantido valor unitário padrão (`1000,00`) quando `SB1->B1_PRV1 == 0`, evitando zerar a mercadoria ao selecionar produtos sem preço de venda cadastrado.
- Removidos os sufixos `(Fase 0)`, `(Simulação)`, `(Fase 2)` e `(Fase 4)` das abas, deixando a navegação limpa: **Diagnóstico**, **Simulação**, **Cálculos**, **Raio-X F2B** e **Comparador**.

### Added (Memória de Cálculo — `v0.1.0-alpha.7`)
- Criado `WebExTaxFormulaInspector` (`src/fw.webex.tax.studio/engine/fw.webex.tax.studio.formula.tlpp`) lendo *Read-Only* `F2B`, `F27`, `F28`, `CIN` e `SF4` para gerar rastreabilidade, fórmula simbólica, fórmula resolvida e passo a passo de cada tributo calculado.
- Integrado o bloco `memory` no retorno de `WebExTaxDryRunEngine:Simulate()` (tanto para Configurador quanto para Legado TES) e preenchimento automático da descrição real da regra (`F2B_DESC`).
- Adicionado botão **Memória** em cada linha da tabela de **Cálculos**, abrindo modal detalhado com chaves de auditoria, fórmula simbólica vs. resolvida, tabela de etapas e botão **Copiar Evidência (Markdown)**.

### Added (Rastreabilidade Produto × Tributo — `v0.1.0-alpha.8`)
- **Matriz Produto × Origem (Resumo por Item):** novo painel no topo da aba **Cálculos** mostrando cada item simulado (`Item`, `Produto / Descrição / NCM`, `TES`, `Mercadoria`, regras do **Configurador F2B**, tributos do **Legado TES**, indicador de motor `Somente F2B` / `Somente TES` / `F2B + TES` / `Sem Tributos`, carga efetiva do item e botão **Filtrar**).
- **Tabela de Tributos detalhada:** nova coluna **Item / Produto / TES / NCM** em cada linha + seletor de filtro por item (`Todos os Itens`) combinado aos filtros de origem.
- **Memória de Cálculo enriquecida (`WebExTaxFormulaInspector`):** leitura *Read-Only* dos perfis da `F2B` (`F20` Origem/Destino, `F21` Participante, `F22` Produto, `F23` Operação e vigência), flags da `SF4` (`F4_ICM`, `F4_IPI`, `F4_ISS`, `F4_PISCOF`, `F4_SITTRIB`), `NCM` (`B1_POSIPI`) e bloco **Diagnóstico & Rastreabilidade** exibido no modal e exportado no Markdown.

### Added (CFOP na Grid + Tipo de Documento / Devolução — `v0.1.0-alpha.9`)
- **Coluna `CFOP` (`IT_CFOP`) na Grid de Itens:** preenchida automaticamente via `SF4->F4_CF` ao informar a TES, mantendo edição inline para *override* direto no motor via `MaFisAlt("IT_CF", cCFOP, nItem)` (impactando `MATXFIS` e Perfil de Operação `F23` do Configurador) e exibida na Matriz por Produto, Tabela de Tributos e Memória de Cálculo.
- **Tipo de Documento (`T_TIPONF`: `N` Normal / `D` Devolução / `B` Beneficiamento):** repassado como 4º parâmetro da `MaFisIni()`, invertendo automaticamente o participante (**Cliente `SA1` ↔ Fornecedor `SA2`**) tanto no motor (`WebExTaxDryRunEngine`), quanto na validação (`ValParticipant`) e na Consulta F3 (`TAX_SA1` ↔ `TAX_SA2`).

### Refactored (Arquitetura MVC — `v0.1.0-alpha.10`)
- Refatorado `fw.webex.tax.studio` para o paradigma **MVC leve em TL++** (mesmo padrão dos jogos do `FWWebEx`), separando claramente:
  - **`model/` (`WebExTaxStudioModel`):** estado em memória da simulação (`aItemsBuf`, histórico `aSnapshots` para o futuro Comparador Diff), regra `UseSupplier`, validações `SA1`/`SA2`/`SB1`/`SF4` e orquestração da chamada ao `WebExTaxDryRunEngine`.
  - **`view/` (`WebExTaxStudioView`):** composição 100% visual via DSL `WITH WEBEXOBJECT` (`WebExFormView`, `WebExBrowse`, árvore `SM0`, abas, KPIs, Matriz Produto × Origem e Modal de Memória), sem nenhum `dbSeek`, `dbSelectArea` ou `MaFisIni`.
  - **`controller/` (`WebExTaxStudioController`):** mediação de eventos entre View, Model e Consultas F3 (`WebExTaxStudioLookups`).
  - **`core/` (`WebExTaxStudioApp`):** bootstrap enxuto sobre `WebExAppRunner():Run()`.
- Adicionado guardrail arquitetural em `tests/tax-studio-runtime.test.mjs` garantindo o isolamento da camada `view/`.

### Added (Fase 2 · Raio-X F2B — `v0.1.0-alpha.11`)
- Criado `WebExTaxMatchAuditor` (`src/fw.webex.tax.studio/engine/fw.webex.tax.studio.auditor.tlpp`), auditor 100% *Read-Only* que percorre as regras da `F2B` na filial ativa e avalia os 5 portões de elegibilidade (**Vigência**, **UF Origem/Destino `F21`**, **Participante `F22`**, **Produto `F24`** e **Operação/CFOP `F23`**) para cada item simulado.
- Integrado o retorno `xray` automaticamente em `WebExTaxDryRunEngine:Simulate()` e conectada a ação `explain` no `WebExTaxStudioDispatcher`.
- Ativada a aba **Raio-X F2B** em `WebExTaxStudioView` com 4 KPIs (**Regras F2B**, **Match**, **No-Match**, **Parcial**), busca textual, filtro por item, filtro por semáforo (**Todas / Match / No-Match / Parcial**) e atalho **Raio-X** direto em cada linha da Matriz Produto × Origem.
- Mantida a correção de *closure* (`local oCtrl := ::oController`) em `WebExTaxStudioView` e adicionados testes automatizados em `tests/tax-studio-runtime.test.mjs`.

### Added (Fase 4 · Comparador Diff + Grade Opcional + Navegação por Célula — `v0.1.0-alpha.12`)
- **Grade opcional nas tabelas (`Grade: On/Off`):** botão no cabeçalho que ativa/desativa linhas divisórias verticais em todas as tabelas (`.taxstudio-table`) com persistência em `localStorage`.
- **Navegação por célula (padrão Example 071 / DBStudio):** clique e navegação por teclado (`↑` `↓` `←` `→`, `Home`, `End`) em todas as tabelas, `Ctrl+C` copiando a célula focada para a área de transferência e `Enter` acionando a ação contextual da linha (**Memória** ou **Raio-X**).
- **Comparador Diff (`WebExTaxComparator` + Aba `Comparador`):**
  - Criado `src/fw.webex.tax.studio/engine/fw.webex.tax.studio.comparator.tlpp` e conectada a ação `compare` no `WebExTaxStudioDispatcher`.
  - Ativada a aba **Comparador** em `WebExTaxStudioView` com 4 KPIs de variação (`Δ Mercadoria`, `Δ Legado TES`, `Δ Configurador F2B`, `Δ Carga Efetiva`), seletores **Cenário A (Base)** vs. **Cenário B (Comparado)** alimentados automaticamente pelo histórico de simulações da sessão, filtro por status (**Todos / Alterados / Novos / Removidos**) e botão **Copiar Diff (MD)**.

### Added (Overrides em Memória + Árvore CIN & Efeito Cascata — `v0.1.0-alpha.13`)
- **Override de NCM em memória (`T_NCMOVER`):** adicionado campo `Override NCM` ao lado de `Override UF` e `Tipo Doc.` (`N`/`D`/`B`), aplicando em memória (`IT_NCM` + rastreabilidade) sem gravar na `SB1`.
- **Árvore de Fórmulas (`CIN` / `F27` / `F28`) e Efeito Cascata:** `WebExTaxFormulaInspector` agora devolve `formulaTree` e `cascade`, exibidos no modal de Memória de Cálculo com alerta visual quando há variação de base / efeito cascata.

### Added (Simulação Dinâmica: Por Regra F2B & Lote Multi-Produto — `v0.1.0-alpha.16`)
- **Gerador Dinâmico na aba Simulação (`WebExTaxScenarioBuilder` + ação `seed`):**
  - **1) Simular a partir de Regra `F2B` (`TAX_F2B` F3):** ao selecionar uma regra da `F2B`, lê os perfis vinculados (`F21`–`F24`), preenche automaticamente um participante compatível (`SA1`/`SA2`) e permite escolher entre **Produto Vinculado (Match `F24`)**, **Produto Não Vinculado (No-Match)** ou um **Produto Específico (`TAX_SB1`)**, disparando o cálculo e o **Raio-X F2B** em um clique.
  - **2) Simulação em Lote Multi-Produto:** permite informar múltiplos produtos separados por vírgula com **TES (`TAX_SF4`)** e **CFOP** opcionais, simulando todos os itens contra o participante ativo e consolidando na **Matriz Produto × Origem** e no **Raio-X F2B**.
- **Merge preservado:** mantidos 100% dos recursos anteriores (**Raio-X F2B**, **Comparador Diff**, **Grade: On/Off**, **Navegação por célula**, **Overrides UF/NCM/Tipo Doc.**, **Árvore CIN / Efeito Cascata** e sub-abas **Cabecalho / Itens**).

### Fixed & Docs (Aderência 100% FWWebEx-First & Guardrails — `v0.1.0-alpha.16+`)
- **Aderência total ao contrato do `FWWebEx`:**
  - `WebExTaxStudioView`: assets CSS/JS migrados para carregamento nativo via `GetRequiredResources()` (removidos `SetCSS`/`SetJS` inline e `GetResourceContent()` manual).
  - `WebExTaxStudioDispatcher`: respostas JSON padronizadas via `WebExBrowseDispatcher():EncodeResponse(jResp)` e limpeza explícita `FreeObj(@oErr)` nos blocos `catch`.
  - `WebExTaxDryRunEngine` e `WebExTaxStudioLookups`: adição de `FreeObj(@oErr)` em todos os `catch` e conformidade estrita com 7-bit ASCII.
  - `fw.webex.tax.studio.js` / `fw.webex.tax.studio.css`: delegação do escaping HTML para `FWWebEx.Safe.escapeHtml`, conformidade 100% ASCII 7-bit e reforço da suíte `tests/tax-studio-runtime.test.mjs` (**15/15 PASSED**).
- **Documentação atualizada (`AGENTS.md`, `AGENTS.pt-BR.md`, `README.md`, `docs/CONTRATO-PAYLOADS.md`):**
  - Formalizadas as regras obrigatórias de compilação no mesmo RPO (`FWWebEx >= v21.3.1` + `fw.webex.totvs.feature.app.runner.tlpp` antes do satélite), ordem de `namespace`/`using namespace` antes de `#include`, `GetRequiredResources()`, `WebExBrowseDispatcher():EncodeResponse()`, `FreeObj(@oErr)`, `FWWebEx.Safe.escapeHtml`, ASCII 7-bit em `src/resource/` e ação `seed` no contrato de payloads.

### Added (Fase 4 Concluída · Pacote de Evidência — `v0.1.0-alpha.17`)
- **Evidência Multi-Seção (`WebExReport`):** botão **Evidência (Report)** na aba **Cálculos** exportando KPIs, Tributos (`TES` + `F2B`), Matriz Produto × Origem e **Raio-X F2B** em **PDF vetorial**, **`.xlsx`**, **CSV** e **Markdown**.
- **Carrossel Executivo:** botão **Carrossel** conectado a `FWWebEx.Report.openCarousel()`.
- **Pacote `.ZIP` Offline (`WebExFileConverter`):** botão **Pacote `.ZIP`** gerando `webex-tax-studio-evidencia-<filial>.zip` via `FWWebEx.FileConverter.buildZipBytes()` com `MANIFEST.txt`, `simulacao.json`, `tributos.csv`, `raiox_f2b.csv`, `memoria_calculo.md` e `comparativo_diff.md`.
