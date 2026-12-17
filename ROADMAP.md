# Roadmap — WebExTaxStudio

> **Fonte única de verdade** para o planejamento evolutivo do `fw.webex.tax.studio`.

---

## Fase 0 — Fundação & Bootstrap
- [x] Definição da visão arquitetural (`VISION.md`) e convenções (`AGENTS.md` / `AGENTS.pt-BR.md`)
- [x] Estrutura de diretórios no padrão `fw.webex` (`include/`, `src/fw.webex.tax.studio/`, `src/resource/`, `tests/`)
- [x] Integração oficial com `WebExAppRunner():Run()` + `WebExCustomDispatcher` + `WebExControl` (DSL `WITH WEBEXOBJECT`)
- [x] Ação `health` (*Read-Only*) + painel inicial de diagnóstico (multi-tema) + suíte `node --test`

## Fase 1 — MVP Core Dry-Run
- [x] Criar `WebExTaxDryRunEngine` (`fw.webex.tax.studio.dryrun.tlpp`) encapsulando `MaFisIni` / `MaFisAdd` / `MaFisRet` / `MaFisEnd`
- [x] Conectar ação `simulate` no `WebExTaxStudioDispatcher`
- [x] Construir aba **Playground Dry-Run** com cards de resumo e tabela separando **Legado (TES)** e **Configurador**

## Fase 2 — Raio-X de Regras (`F2B`) & Perfis (`F20`–`F26`)
- [x] Criar `WebExTaxMatchAuditor` (`fw.webex.tax.studio.auditor.tlpp`) auditando `F2B` e perfis `F21`–`F24`
- [x] Conectar ação `explain` e construir matriz visual de **Semáforo Match / No-Match**
- [x] Suporte a *overrides* temporários em memória (UF, NCM, Tipo de Operação / Devolução)

## Fase 3 — Árvore de Fórmulas (`CIN`) & Efeito Cascata
- [x] Criar `WebExTaxFormulaInspector` (`fw.webex.tax.studio.formula.tlpp`) lendo `F27`, `F28` e `CIN`
- [x] Renderizar árvore de fórmulas (`CIN` / `F27` / `F28`) + valores resolvidos e detecção de efeito cascata

## Fase 4 — Comparador (Diff Tributário) & Evidências
- [x] Conectar ação `compare` (`WebExTaxComparator`) e aba **Comparador Diff** (Cenário A vs. Cenário B)
- [x] Exportação de **Pacote de Evidência** via `WebExReport` (PDF vetorial, `.xlsx`, Carrossel) e `WebExFileConverter` (`.ZIP` offline)

## Fase 5 — Maturidade & Abertura Pública
- [ ] Testes automatizados de regressão de payloads e cenários fiscais
- [ ] Documentação completa de instalação, compilação e uso com prints/GIFs
- [ ] Publicação da primeira release pública (`v0.1.0`)
