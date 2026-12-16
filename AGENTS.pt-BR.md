# Convenções do WebExTaxStudio (`fw.webex.tax.studio`)

[English](AGENTS.md)

Este documento define as regras de engenharia, arquitetura e qualidade do repositório standalone **`fw.webex.tax.studio`**, herdando as convenções consolidadas do framework **[FWWebEx](https://github.com/DNATechByNaldoDJ/fw.webex)** e adicionando as salvaguardas específicas do motor fiscal do TOTVS Protheus (`MATXFIS` / Configurador de Tributos).

## 1. Fluxo de Trabalho, Compilação no RPO e Fronteira com FWWebEx
- Trabalhe em branches temporárias (`feat/<modulo>-<assunto>`) e integre em `main` apenas após compilação limpa no RPO e `node --test tests/tax-studio-runtime.test.mjs` verde.
- Consuma `fw.webex` exclusivamente como dependência compilada no **mesmo RPO** (ou visível na cadeia `RpoCustom`) via `FWWebEx.WebExAppRunner():Run()`, `WebExCustomDispatcher`, `WebExBrowseDispatcher`, `WebExControl`, `WebExDBEngine`, `WebExStateStore`, `WebExEscape`, `WebExReport` e `WebExFileConverter`.
- **Ordem de compilação e pré-requisito de RPO:** compile o **[FWWebEx](https://github.com/DNATechByNaldoDJ/fw.webex) `>= v21.3.1`** (incluindo `src/fw.webex/contrib/fw.webex.totvs.features/fw.webex.totvs.feature.app.runner.tlpp`) no RPO **antes** de compilar o `fw.webex.tax.studio`, configurando tanto `fw.webex/include` quanto `fw.webex.tax.studio/include` no path de includes. Confirme que `FindClass("FWWebEx.WebExAppRunner")` retorna `.T.` para evitar `invalid class WEBEXAPPRUNNER`.
- Consulte sempre os exemplos, apps e componentes de `fw.webex` (`src/fw.webex/apps/` e `src/fw.webex/core/component/`) para manter o mesmo padrão de codificação, sem inventar convenções divergentes.
- Política 100% Offline-First (zero CDN externa).

## 2. Regras de Ouro do Motor Fiscal (`MATXFIS` / Dry-Run)
- **Read-Only absoluto:** zero gravações em `SC5`, `SC6`, `SF1`, `SD1`, `SF2`, `SD2`, `SF3`, `SFT`, `F2D`, `CJ3`.
- **Isolamento e teardown:** proteger toda simulação fiscal com `SaveInter()` ... `RestInter()` e `MaFisSave()` ... `MaFisRestore()` (quando houver `MaFisFound()`), salvar/restaurar `GetArea()`, `cFilAnt`, `dDataBase` e `Set(_SET_DELETED, ...)` (se alterado), garantindo `MaFisEnd()` em `finally`.
- **Higiene de exceções obrigatória:** envolva operações de engine/runtime em `try ... catch oErr ... finally` e sempre execute `FreeObj(@oErr)` em todo bloco `catch`.
- **Separação explícita:** distinguir tributos **Legado (TES)** vs. **Configurador (`F2B`)**.

## 3. TL++, Frontend e Guardrails
- **ASCII 7-bit estrito** em `.tlpp`, `.th`, `src/resource/js/` e `src/resource/css/` (evita corrupção CP1252 no RPO do Protheus); limite de **4096 bytes/linha** em todos os fontes e resources.
- **Ordem de `namespace` e `#include`:** declare `namespace` e `using namespace` no topo dos arquivos `.tlpp` (antes dos `#include`) e qualifique chamadas cross-repo críticas quando apropriado (ex.: `FWWebEx.WebExAppRunner():Run(...)`).
- **Sintaxe TL++ estrita (`fw.webex`):** nunca repita `as <tipo>` na implementação (`method Foo() class Bar` / `static method Run() class Bar`); declare os tipos na definição `class ... endclass` e use `paramtype` nos métodos. Nunca use `private/protected/public` antes de `static method`.
- **Composição de UI via DSL FWWebEx:** nunca construa HTML manual em TL++ (nem por concatenação nem por `beginContent`); componha toda a árvore DOM via `BEGIN FWWEBEX` / `WITH WEBEXOBJECT ... CLASS WebExDiv / WebExH5 / WebExSpan / WebExButton / WebExControl ... END WEBEXOBJECT`. Reserve `beginContent` apenas para blocos literais estáticos (ex.: JSON/fixtures).
- **Resources RPO 100% externalizados (`GetRequiredResources()`):** proibido injetar CSS/JS inline via `SetCSS(...)`, `SetJS(...)` ou `GetResourceContent()` manual dentro de `BuildBody()`. Todo asset fica em `src/resource/css/` e `src/resource/js/`, declarado via `GetRequiredResources()`.
- **Zero `W0003`/`W0004`**, ordenação alfabética de `local` por prefixo (`a..x`), `(cAlias)->(!Eof())`, zero `:RemoveClass(` e uso de `TCSQLToArr` em consultas/lookups Read-Only.
- **Bridge `FWWebEx.TWebChannel` e Dispatcher:** eventos em MAIÚSCULO (`TAX.STUDIO:REQUEST` / `TAX.STUDIO:RESPONSE`), serialização obrigatória de respostas JSON via `WebExBrowseDispatcher():EncodeResponse(jResp)` (nunca `:ToJson()` cru direto no canal), sem sobrescrever `window.twebchannel.advplToJs` e sem `forceReconnect: true`.
- **Escaping e Multi-tema (Dark, Light, SUNSET):** delegue o escaping HTML no JS para `FWWebEx.Safe.escapeHtml` (sem duplicar helper `escapeHtml` local), use `WebExEscape` no TL++ e estilize exclusivamente com CSS custom properties (`--bs-*`, `--fwwebex-*`).
- **Regra FWWebEx-First:** reutilize sempre os componentes e runtimes nativos do `fw.webex` (`WebExLookup`, `WebExTabs`, `WebExModal`, `WebExFormView`, `WebExBrowse`, `WebExReport`, `WebExFileConverter`, `FWWebEx.MessageCenter`, `FWWebEx.Lifecycle`, `FWWebEx.FocusMode`). Se faltar uma funcionalidade genérica, evolua primeiro no `fw.webex` e consuma aqui.

## 4. Arquitetura MVC (`model/` · `view/` · `controller/` · `engine/`) e Testes Automatizados
- **`model/` (`WebExTaxStudioModel`):** estado em memória, snapshots de cenários e validações *Read-Only* (`SA1`/`SA2`/`SB1`/`SF4`).
- **`view/` (`WebExTaxStudioView`):** composição visual pura via DSL `WITH WEBEXOBJECT` (proibido `dbSeek`, `dbSelectArea`, `MaFisIni`, `SetCSS` e `SetJS`).
- **`controller/` (`WebExTaxStudioController`):** mediação de eventos entre View, Model e Lookups.
- **`engine/`:** serviços fiscais puros (`DryRun`, `FormulaInspector`, `MatchAuditor`, `Comparator`, `ScenarioBuilder`, `Health`, `Lookups`).
- **Guardrails automatizados (`tests/tax-studio-runtime.test.mjs`):** toda alteração deve passar em `node --test tests/tax-studio-runtime.test.mjs`, validando isolamento MVC da View, ASCII 7-bit, `<= 4096 bytes/linha`, `GetRequiredResources()`, `WebExBrowseDispatcher():EncodeResponse()`, `FreeObj(@oErr)`, `FWWebEx.Safe.escapeHtml` e contratos de payload.
