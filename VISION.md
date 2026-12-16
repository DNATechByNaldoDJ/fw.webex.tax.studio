# Visão Arquitetural — WebExTaxStudio

Este documento consolida a visão, os limites de escopo e os contratos técnicos do **WebExTaxStudio** (`fw.webex.tax.studio`).

---

## 1. Propósito

1. **Produtividade fiscal:** validar regras do `FISA170` antes de liberar em produção.
2. **Acelerador de QA e Sustentação (N3):** reproduzir cenários fiscais rapidamente, isolar falhas de parametrização e gerar evidências objetivas.
3. **Vitrine de ecossistema (dogfooding):** demonstrar um aplicativo standalone complexo consumindo o **FWWebEx** como dependência externa de RPO.

---

## 2. Princípios e Não-Objetivos

- **Zero efeitos colaterais (Read-Only / Dry-Run):** nenhuma simulação pode gravar em `SC5`, `SC6`, `SF1`, `SD1`, `SF2`, `SD2`, `SF3`, `SFT`, `F2D`, `CJ3`.
- **Segurança de contexto:** proteger o cálculo fiscal com `SaveInter()` / `RestInter()` e `MaFisSave()` / `MaFisRestore()` (quando houver contexto ativo), preservar `GetArea()`, `cFilAnt`, `dDataBase` e garantir `MaFisEnd()` em `finally` mesmo em caso de erro.
- **Não substitui o `FISA170` nem a escrituração oficial:** apenas lê, simula, explica e compara.
