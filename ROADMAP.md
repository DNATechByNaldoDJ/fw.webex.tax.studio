# Roadmap — WebExTaxStudio (`fw.webex.tax.studio`)

> **Fonte única de verdade** para o planejamento evolutivo do `fw.webex.tax.studio`.
>
> **Última conciliação:** `2026-12-18` (`v0.4.3` pronta para publicação · Dependência mínima: `FWWebEx >= fw.webex-v2026.12.17-22.1.1.8.1` · `28/28` testes Node.js aprovados).

---

## Fase 0 — Fundação & Bootstrap (`v0.1.0`)
- [x] Definição da visão arquitetural (`VISION.md`) e convenções (`AGENTS.md` / `AGENTS.pt-BR.md`)
- [x] Estrutura de diretórios no padrão `fw.webex` (`include/`, `src/fw.webex.tax.studio/`, `src/resource/`, `tests/`)
- [x] Integração oficial com `WebExAppRunner():Run()` + `WebExCustomDispatcher` + `WebExControl` (DSL `WITH WEBEXOBJECT`)
- [x] Ação `health` (*Read-Only*) + painel inicial de diagnóstico (multi-tema) + suíte `node --test`

## Fase 1 — MVP Core Dry-Run & Arquitetura MVC (`v0.1.0`)
- [x] `WebExTaxDryRunEngine` (`fw.webex.tax.studio.dryrun.tlpp`) encapsulando `MaFisIni` / `MaFisAdd` / `MaFisRet` / `MaFisEnd` 100% Read-Only em memória (`SaveInter`/`RestInter`, `MaFisSave`/`MaFisRestore`)
- [x] Arquitetura MVC limpa (`model/`, `view/`, `controller/`, `engine/`, `core/`) com Consultas F3 (`WebExLookup`: `SA1`, `SA2`, `SB1`, `SF4`, `F2B`), Árvore de Filiais `SM0` (`WebExBranchHelper`) e Central de Mensagens (`FWWebEx.MessageCenter`)
- [x] Playground Dry-Run multi-item (`WebExFormView` + `WebExBrowse` inline), Tipo de Documento (`N`/`D`/`B`) com inversão `SA1`↔`SA2` e override de UF/NCM/CFOP

## Fase 2 — Raio-X de Regras (`F2B`) & Perfis (`F20`–`F25`) (`v0.1.0` → `v0.2.0`)
- [x] `WebExTaxMatchAuditor` (`fw.webex.tax.studio.auditor.tlpp`) auditando `F2B` e perfis `F21`–`F25` (`COUNT(*)` + cache em memória)
- [x] Matriz visual de **Semáforo Match / No-Match / Parcial** com filtros por item, status e busca textual
- [x] Suporte a regras Aprovadas (`"2"`) e Em Teste (`"1"`), ignorando histórico (`F2B_ALTERA == "1"`), filtro `F22_TPPART` e UF da filial via `FWSM0Util` (`M0_ESTENT`)

## Fase 3 — Árvore de Fórmulas (`CIN`) & Memória de Cálculo (`v0.1.0`)
- [x] `WebExTaxFormulaInspector` (`fw.webex.tax.studio.formula.tlpp`) lendo `F27`, `F28`, `CIN` e `SF4`
- [x] Modal de Memória de Cálculo com fórmula simbólica × resolvida, rastreabilidade de perfis e exportação em Markdown

## Fase 4 — Comparador Diff, Hardening Fiscal & Evidências (`v0.2.0`)
- [x] `WebExTaxComparator` e aba **Comparador Diff** (Cenário A × Cenário B) com histórico da sessão
- [x] Hardening `MATXFIS` / `FISA170`: whitelist dinâmica via `MaFisRelImp`, `NF_TOTAL` real, `IT_DESPESA`, FECP, `II`, `ICMS-DES`, retenções segregadas e timeout adaptativo (`30s`–`300s`)
- [x] **Relatório Consolidado**, **Carrossel Executivo** e **Pacote `.ZIP` Offline** centralizados no cabeçalho principal (`WebExReport` + `WebExFileConverter`)

## Fase 5 — Gerador Dinâmico Auto-Suficiente & Qualidade (`v0.3.0`)
- [x] Alternância explícita **Manual × Gerador Dinâmico** (formulário manual travado em somente leitura como espelho + botão **Transferir para Manual**)
- [x] **Aba 1 (`Por Regra F2B`)** 100% auto-suficiente: operação `AUTO` (`F23`/`F22`), Tipo Doc, Vigência (`IN`/`OUT`/`MANUAL`) e escopos por dimensão (`MATCH`/`NOMATCH`/`MANUAL` com bloqueio contextual) para `F22`, `F24`, `F23` e `F21`
- [x] **Aba 2 (`Lote SB1 / CSV`)** 100% auto-suficiente (cabeçalho próprio + resolução automática de participante ativo), **Aba 3 (`Clonar NF SD1/SD2`)** e **Aba 4 (`Auditoria F2B da Filial`)**
- [x] Barra de **Cenário Resolvido** com chips consolidados e guardrails automatizados (`25/25` testes: `[DYNAMIC][V0.3.0]`, `[GUARDRAIL][TLPP]`, `[GUARDRAIL][F3]`, `[GUARDRAIL][DYNAMIC-SIM]`)
- [x] Supressão de `Help()` modal no `MATXFIS` (`lMsHelpAuto := .T.`), filtro de bloqueados (`A1_MSBLQL`/`A2_MSBLQL`) e validação de `SF4` por item

---

## Fase 6 — Próxima Evolução (`v0.4.0` — Regressão Fiscal, Multi-Filial & Reforma Tributária)
- [ ] **Suíte de Cenários Salvos & Regressão Fiscal (`WebExStateStore`):** salvar e recarregar cenários favoritos por usuário/empresa (`PROFILE`), permitindo disparar bateria de regressão em lote (Antes × Depois de alterar regras `F2B` ou atualizar pacotes TOTVS) com Diff automático
- [ ] **Comparativo Multi-Filial (`SM0`):** selecionar 2+ filiais na árvore `SM0` e executar o mesmo cenário em sequência, exibindo matriz comparativa de carga efetiva, regras `F2B` disparadas e diferenças entre UFs
- [x] **Drill-Down Auditoria F2B → Simulação (`v0.4.0`):** ao clicar em qualquer regra na aba **4. Auditoria F2B (Filial)**, preencher automaticamente a aba **1. Por Regra F2B** e simular em 1 clique
- [x] **Visão de Transição Tributária (Legado × IBS/CBS/IS) (`v0.4.0`):** painel comparativo segregando tributos legados (ICMS/IPI/PIS/COFINS) dos novos tributos da Reforma cadastrados no Configurador (`FISA170`), com análise de impacto na carga efetiva
- [ ] **Documentação Visual & Regressão de Payloads:** guia completo de instalação, compilação e uso com prints/GIFs reais e bateria adicional de testes de regressão de payloads fiscais
