# WebExTaxStudio (`fw.webex.tax.studio`)

> **Emulador, Raio-X e Laboratório Visual para o Configurador de Tributos do TOTVS Protheus**, construído como aplicativo standalone sobre o framework **[FWWebEx](https://github.com/DNATechByNaldoDJ/fw.webex)**.

![Status](https://img.shields.io/badge/status-v0.4.4%20%2F%20Fases%200--6-blue)
![Platform](https://img.shields.io/badge/platform-TOTVS%20Protheus%20(TLPP%20%2F%20AdvPL)-blue)
![Dependency](https://img.shields.io/badge/dependency-FWWebEx%20%3E%3D%2022.1.1.8.1-informational)
![License](https://img.shields.io/badge/license-MIT-green)

---

## Por que este projeto existe?

O **Configurador de Tributos (`FISA170`)** trouxe flexibilidade real para o motor fiscal do TOTVS Protheus, mas transformou a validação e a depuração em um processo lento: para saber se uma regra dispara (ou por que não disparou), normalmente é preciso simular um Pedido de Venda (`MATA410`) ou Documento de Entrada (`MATA103`) e investigar manualmente tabelas como `F2B`, `F2D`, `CJ3` e `CIN`.

O **WebExTaxStudio** resolve essa dor oferecendo uma interface web interativa (servida diretamente pelo Protheus via **FWWebEx** sobre `TWebChannel`, 100% offline-first) que executa o `MATXFIS` em memória (*dry-run*, sem gravar nenhum registro em `SC5`/`SC6`/`SF1`/`SD1`) e explica visualmente o comportamento de cada tributo.

---

## Principais Recursos

- **Diagnóstico de Ambiente (Fase 0):** Verificação *Read-Only* do ambiente Protheus, funções `MATXFIS` (`SaveInter`/`RestInter`/`MaFis*`) e dicionário fiscal (`F2B`, `F20`–`F28`, `CIN`, `SF4`, `SB1`, `SA1`, `SA2`, `F2D`, `CJ3`).
- **Playground Dry-Run & Gerador Dinâmico Auto-Suficiente (Fase 1 / v0.3.0):** Alternância explícita **Manual × Gerador Dinâmico** (com formulário manual travado como espelho somente leitura + ação *Transferir para Manual*), escopo por dimensão (`MATCH` / `NOMATCH` / `MANUAL` com bloqueio contextual) para **Vigência (`F2B`)**, **Participante (`F22`)**, **Produto (`F24`)**, **CFOP (`F23`)** e **UF Destino (`F21`)**, **Lote SB1 / CSV** auto-suficiente, **Clone de NF (`SD1`/`SD2`)** e **Auditoria F2B da Filial**.
- **Raio-X de Match / No-Match (`F2B`) (Fase 2):** Semáforo visual avaliando os 5 portões de elegibilidade (Vigência, UF `F21`, Participante `F22`, Produto `F24`, Operação/CFOP `F23`) para cada item simulado.
- **Árvore de Composição e Fórmulas (`CIN` / `F27` / `F28`) (Fase 3):** Decomposição passo a passo de base, alíquota, reduções e efeito cascata entre tributos (convivência Legado TES × Configurador `F2B` / IBS / CBS).
- **Comparador de Cenários Diff & Evidências (Fase 4):** Comparação lado a lado (**Cenário A** vs. **Cenário B**) a partir do histórico de simulações da sessão, com **Relatório Consolidado**, **Carrossel Executivo** e **Pacote `.ZIP` Offline** (`WebExReport` / `WebExFileConverter`).
- **Drill-Down da Auditoria F2B & Visão de Transição Tributária (`v0.4.0`):** Simulação em 1 clique direto de qualquer regra da **Auditoria F2B (Filial)** e painel **Transição Tributária (Legado × Reforma IBS / CBS / IS)** na aba **Cálculos** e no Relatório Consolidado, com Delta em R$ e p.p. e barra proporcional por regime.

---

## Como Compilar e Executar

Embora `fw.webex` e `fw.webex.tax.studio` fiquem em **repositórios Git separados**, ambos são compilados no **mesmo RPO** (ou com o RPO do `FWWebEx` visível na cadeia `RpoCustom`):

1. **Pré-requisito obrigatório (`FWWebEx >= v22.1.1.8.1`):** compile primeiro todos os fontes e resources do **[FWWebEx](https://github.com/DNATechByNaldoDJ/fw.webex)** no RPO — em especial `src/fw.webex/contrib/fw.webex.totvs.features/fw.webex.totvs.feature.app.runner.tlpp` (`FWWebEx.WebExAppRunner`) e `src/fw.webex/contrib/fw.webex.totvs.features/fw.webex.totvs.feature.custom.dispatcher.tlpp` (`WebExCustomDispatcher`).
2. **Includes:** adicione **ambas** as pastas de headers no path de includes do compilador:
   - `<caminho>/fw.webex/include`
   - `<caminho>/fw.webex.tax.studio/include`
3. **Compilação do Tax Studio:** compile todos os `.tlpp` em `src/fw.webex.tax.studio/` e inclua os assets em `src/resource/js/fw.webex.tax.studio.js` e `src/resource/css/fw.webex.tax.studio.css` como **resources no RPO** (carregados automaticamente via `GetRequiredResources()`).
4. **Execução:** execute `U_WebExTaxStudio()` no SmartClient ou Protheus WebApp.

> **Dica rápida de diagnóstico:** caso ocorra `invalid class WEBEXAPPRUNNER` ao abrir `U_WebExTaxStudio()`, confirme no ambiente que `FindClass("FWWebEx.WebExAppRunner")` retorna `.T.` e que `fw.webex.totvs.feature.app.runner.tlpp` está compilado no RPO antes de recompilar `fw.webex.tax.studio.app.tlpp`.

---

## Arquitetura MVC, Padrões FWWebEx e Testes

O projeto segue estritamente a arquitetura **MVC** (`model/`, `view/`, `controller/`, `engine/`, `core/`) e as diretrizes **FWWebEx-First** descritas em [AGENTS.pt-BR.md](AGENTS.pt-BR.md) ([English](AGENTS.md)) e [docs/CONTRATO-PAYLOADS.md](docs/CONTRATO-PAYLOADS.md):

- **UI 100% DSL `WITH WEBEXOBJECT`** com assets externalizados via `GetRequiredResources()` (zero `SetCSS`/`SetJS` inline e zero acesso a banco na `View`).
- **Comunicação `FWWebEx.TWebChannel`** via `WebExCustomDispatcher` com respostas serializadas por `WebExBrowseDispatcher():EncodeResponse()`.
- **Higiene e segurança:** ASCII 7-bit em todos os `.tlpp`, `.th`, `.js` e `.css`, `<= 4096 bytes/linha`, `FreeObj(@oErr)` em todo `catch` e escaping HTML delegado para `FWWebEx.Safe.escapeHtml`.

Para rodar a suíte de testes e guardrails arquiteturais localmente (Node.js 18+):

```bash
node --test tests/tax-studio-runtime.test.mjs
```

---

## Licença

Distribuído sob a licença **MIT**. Veja [LICENSE](LICENSE) para mais informações.

Mantido por **Marinaldo de Jesus (Naldo DJ)** — **DNA Tech**.
