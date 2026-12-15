# Visão Arquitetural — WebExTaxStudio

Este documento consolida a visão, os limites de escopo e os contratos técnicos do **WebExTaxStudio** (`fw.webex.taxstudio`).

---

## 1. Propósito

Criar um **emulador e inspetor visual** para o Configurador de Tributos do TOTVS Protheus que atue como:

1. **Ferramenta de produtividade** para consultores fiscais e analistas de negócios validarem regras antes de liberar em produção.
2. **Acelerador de QA e Sustentação (N3)** para reproduzir cenários fiscais rapidamente, isolar falhas de parametrização e gerar evidências objetivas.
3. **Vitrine de ecossistema (dogfooding)** demonstrando como construir aplicativos standalone complexos consumindo o **FWWebEx** como dependência externa.

---

## 2. Por que um Repositório Separado?

- **Core do `fw.webex` limpo:** O framework não deve conhecer tabelas fiscais (`F2B`, `CIN`, `SF4`) nem depender de regras do `MATXFIS`.
- **Ciclo de vida independente:** Alterações na legislação (ex.: transição IBS/CBS) ou mudanças de comportamento do motor fiscal entre releases da TOTVS exigem ajustes rápidos sem travar o versionamento do framework.
- **Contrato de API explícito:** Consumir `WebExCustomDispatcher`, `WebExAppRunner` e `WebExDBEngine` de fora obriga a manter essas interfaces estáveis e bem documentadas.

---

## 3. Princípios e Não-Objetivos (Non-Goals)

### Princípios
- **Zero efeitos colaterais (Read-Only / Dry-Run):** Nenhuma simulação pode gravar dados em tabelas transacionais (`SC5`, `SC6`, `SF1`, `SD1`, `SF2`, `SD2`, `SF3`, `SFT`, `F2D`, `CJ3`).
- **Transparência de cálculo:** Sempre exibir *o que* foi calculado, *de onde* veio (Legado TES vs. Configurador) e *por que* uma regra foi aplicada ou descartada.
- **Segurança de contexto:** Todo ponto de entrada em TLPP deve preservar áreas (`GetArea`/`RestArea`) e encerrar o motor fiscal (`MaFisEnd()`) mesmo em cenários de erro (`TRY`/`CATCH` ou `ErrorBlock`).

### Não-Objetivos
- **Não substitui o `FISA170`:** O WebExTaxStudio não cria nem altera regras tributárias no Protheus; ele apenas lê, simula, explica e compara.
- **Não substitui a escrituração oficial:** Os resultados servem para análise, depuração e conferência; a apuração oficial permanece sob responsabilidade das rotinas padrão do ERP.

---

## 4. Componentes Técnicos Principais

### 4.1. Motor Dry-Run (`TaxDryRunEngine`)
- Recebe um payload JSON padronizado com contexto da operação, cabeçalho e itens.
- Inicializa `MaFisIni()`, carrega itens via `MaFisAdd()`, aplica eventuais *overrides* em memória e extrai:
  - Tributos clássicos (`MaFisRet` padrão).
  - Tributos do Configurador (arrays de tributos genéricos retornados pelo `MATXFIS`).
- Finaliza com `MaFisEnd()` e devolve um JSON estruturado com totais, carga tributária efetiva e detalhamento por item.

### 4.2. Auditor de Perfis (`TaxMatchAuditor`)
- Consulta via `WebExDBEngine` as regras ativas na `F2B` para a filial e data de referência informadas.
- Avalia individualmente cada dimensão de perfil:
  - Origem / Destino (`F20`)
  - Participante (`F21`)
  - Produto (`F22`)
  - Operação (`F23`)
  - Vigência (`F2B_VIGINI` / `F2B_VIGFIM`)
- Retorna uma matriz **Match / No-Match** apontando o motivo exato de descarte de cada regra não aplicada.

### 4.3. Inspetor de Fórmulas (`TaxFormulaInspector`)
- Lê as definições de Base (`F27`), Alíquota (`F28`) e Fórmulas (`CIN`).
- Traduz a expressão simbólica junto com os valores numéricos apurados na simulação para montar a árvore visual de composição e cascata.

### 4.4. Endpoints REST (`WebExCustomDispatcher`)
- `GET  /api/tax/health` — Verifica versão do app, versão do `fw.webex` e conectividade fiscal.
- `POST /api/tax/simulate` — Executa o *dry-run* de um cenário completo.
- `POST /api/tax/explain` — Retorna o Raio-X de Match/No-Match e árvore de fórmulas para o cenário simulado.
- `POST /api/tax/compare` — Compara dois cenários (ex.: TES Legado vs. Configurador, ou Cenário A vs. Cenário B).
