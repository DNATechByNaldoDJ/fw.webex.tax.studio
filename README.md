# WebExTaxStudio (`fw.webex.taxstudio`)

> **Emulador, Raio-X e Laboratório Visual para o Configurador de Tributos do TOTVS Protheus**, construído como aplicativo standalone sobre o framework **[FWWebEx](https://github.com/DNATechByNaldoDJ/fw.webex)**.

![Status](https://img.shields.io/badge/status-planning%20%2F%20private-orange)
![Platform](https://img.shields.io/badge/platform-TOTVS%20Protheus%20(TLPP%20%2F%20AdvPL)-blue)
![Dependency](https://img.shields.io/badge/dependency-FWWebEx-informational)
![License](https://img.shields.io/badge/license-MIT-green)

---

## Por que este projeto existe?

O **Configurador de Tributos (`FISA170`)** trouxe flexibilidade real para o motor fiscal do TOTVS Protheus, mas transformou a validação e a depuração em um processo lento: para saber se uma regra dispara (ou por que não disparou), normalmente é preciso simular um Pedido de Venda (`MATA410`) ou Documento de Entrada (`MATA103`) e investigar manualmente tabelas como `F2B`, `F2D`, `CJ3` e `CIN`.

O **WebExTaxStudio** resolve essa dor oferecendo uma interface web interativa (servida diretamente pelo Protheus via **FWWebEx**) que executa o `MATXFIS` em memória (*dry-run*, sem gravar nenhum registro em `SC5`/`SC6`/`SF1`/`SD1`) e explica visualmente o comportamento de cada tributo.

---

## Principais Recursos Planejados

- **Playground de Simulação (Dry-Run):** Simulação rápida por Filial, Entrada/Saída, Data de Referência, Participante (`SA1`/`SA2`), Produto (`SB1`), TES (`SF4`) e valores (mercadoria, frete, seguro, desconto), com suporte a *overrides* temporários (UF, NCM, Tipo de Operação) sem alterar cadastros reais.
- **Raio-X de Match / No-Match (`F2B`):** Semáforo visual mostrando quais regras ativas foram aplicadas e, principalmente, **qual perfil (`F20`–`F26`) ou vigência impediu** o disparo das demais.
- **Árvore de Composição e Fórmulas (`CIN` / `F27` / `F28`):** Decomposição passo a passo de base de cálculo, alíquota, reduções e efeito cascata entre tributos (incluindo convivência Legado x IBS/CBS).
- **Comparador de Cenários (Diff Tributário):** Comparação lado a lado entre **Legado (TES)** vs. **Configurador**, ou matriz comparativa de 1 produto em múltiplas UFs.
- **Exportação de Evidências:** Geração de relatório estruturado (JSON / HTML / PDF) com os parâmetros, resultados e diagnóstico das regras — ideal para chamados de QA, auditorias e documentação técnica.

---

## Arquitetura (Visão Geral)

O **WebExTaxStudio** é desacoplado do núcleo do `fw.webex`, consumindo-o como dependência:

```text
+---------------------------------------------------------------+
|                  Frontend Web (FWWebEx UI)                    |
|  Playground | Raio-X Match | Árvore CIN | Comparador | Export |
+-------------------------------+-------------------------------+
                                | REST / JSON
                                v
+---------------------------------------------------------------+
|            WebExCustomDispatcher / WebExAppRunner             |
|   /api/tax/simulate  |  /api/tax/explain  |  /api/tax/compare |
+---------------+-------------------------------+---------------+
                |                               |
                v                               v
+-------------------------------+ +-----------------------------+
|   Motor Dry-Run (TLPP)        | | Motor Auditoria (SQL)       |
|   MaFisIni -> MaFisAdd        | | WebExDBEngine               |
|   MaFisRet -> MaFisEnd        | | F2B, F20..F28, CIN, SF4     |
|   (100% em memória)           | |                             |
+-------------------------------+ +-----------------------------+
```

Consulte [VISION.md](VISION.md) para detalhes arquiteturais e [ROADMAP.md](ROADMAP.md) para o plano de entregas.

---

## Pré-requisitos (Alvo)

- **TOTVS Protheus** P12.1.2410+ (com suporte ao Configurador de Tributos e TLPP)
- **[FWWebEx](https://github.com/DNATechByNaldoDJ/fw.webex)** instalado e compilado no ambiente
- Acesso de leitura às tabelas fiscais (`SB1`, `SA1`, `SA2`, `SF4`, `F20`–`F28`, `F2B`, `CIN`, `F2D`, `CJ3`)

---

## Estrutura Prevista do Repositório

```text
fw.webex.taxstudio/
├── docs/                # Documentação técnica, diagramas e exemplos de payload
├── src/
│   ├── backend/         # Fontes TLPP (dispatcher, motor dry-run, auditor de perfis)
│   └── frontend/        # Assets, views e componentes web (tema dark padrão)
├── CHANGELOG.md
├── LICENSE
├── README.md
├── ROADMAP.md
└── VISION.md
```

---

## Licença

Distribuído sob a licença **MIT**. Veja [LICENSE](LICENSE) para mais informações.

---

Mantido por **Marinaldo de Jesus (Naldo DJ)** — **DNA Tech**.
