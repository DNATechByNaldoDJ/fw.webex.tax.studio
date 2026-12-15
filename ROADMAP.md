# Roadmap — WebExTaxStudio

> **Fonte única de verdade** para o planejamento evolutivo do `fw.webex.taxstudio`.

---

## Fase 0 — Fundação & Bootstrap
- [x] Definição da visão arquitetural (`VISION.md`) e escopo do repositório standalone
- [ ] Estruturar esqueleto de diretórios (`src/backend`, `src/frontend`, `docs`)
- [ ] Definir contrato de integração com o `fw.webex` (`WebExAppRunner` + `WebExCustomDispatcher`)
- [ ] Implementar endpoint `/api/tax/health` e página inicial mínima (tema dark)

## Fase 1 — MVP Core Dry-Run
- [ ] Criar classe `TaxDryRunEngine` encapsulando `MaFisIni` / `MaFisAdd` / `MaFisRet` / `MaFisEnd` com proteção contra vazamento de área/memória
- [ ] Implementar endpoint `POST /api/tax/simulate`
- [ ] Construir **Playground de Simulação** (Filial, E/S, Data, Participante, Produto, TES, Qtd, Valor, Frete, Seguro, Desconto)
- [ ] Exibir cards de resumo (Mercadoria, Total Tributos, Carga Efetiva %, Líquido) e tabela detalhada separando **Legado (TES)** e **Configurador**

## Fase 2 — Raio-X de Regras (`F2B`) & Perfis (`F20`–`F26`)
- [ ] Criar `TaxMatchAuditor` consumindo `WebExDBEngine`
- [ ] Implementar endpoint `POST /api/tax/explain`
- [ ] Construir matriz visual de **Semáforo Match / No-Match** (Origem/Destino, Participante, Produto, Operação, Vigência)
- [ ] Exibir painel de diagnóstico detalhado ao clicar em qualquer critério bloqueado
- [ ] Adicionar suporte a *overrides* temporários na simulação (UF, NCM, Tipo de Operação) sem alterar cadastros

## Fase 3 — Árvore de Fórmulas (`CIN`) & Efeito Cascata
- [ ] Criar `TaxFormulaInspector` lendo `F27`, `F28` e `CIN`
- [ ] Renderizar cards expansíveis com fórmula simbólica + valores substituídos passo a passo
- [ ] Destacar visualmente dependências em cascata (tributos compondo base de outros tributos)

## Fase 4 — Comparador (Diff Tributário) & Evidências
- [ ] Implementar endpoint `POST /api/tax/compare`
- [ ] Modo **Legado (TES) vs. Configurador** com destaque de divergências de base, alíquota, valor e CST
- [ ] Modo **Matriz Multi-UF / Multi-Produto** para análise rápida de carga tributária efetiva
- [ ] Exportação de **Pacote de Evidência** (JSON / HTML / PDF) para QA e documentação

## Fase 5 — Maturidade & Abertura Pública
- [ ] Testes automatizados de regressão de payloads e cenários fiscais
- [ ] Documentação completa de instalação, compilação e uso com prints/GIFs
- [ ] Revisão de segurança, permissões e performance em bases volumosas
- [ ] Publicação da primeira release pública (`v0.1.0`)
