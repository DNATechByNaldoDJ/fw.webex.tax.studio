# WebExTaxStudio (`fw.webex.tax.studio`) Conventions

[Português (BR)](AGENTS.pt-BR.md)

Engineering, architectural, and quality rules for the standalone **`fw.webex.tax.studio`** repository, inheriting **[FWWebEx](https://github.com/DNATechByNaldoDJ/fw.webex)** conventions plus strict guardrails for the TOTVS Protheus tax engine (`MATXFIS` / Tax Configurator).

## 1. Workflow, RPO Compilation & FWWebEx Boundary
- Use dedicated feature branches (`feat/<module>-<topic>`) and merge into `main` only after clean RPO compilation and green `node --test tests/tax-studio-runtime.test.mjs`.
- Consume `fw.webex` strictly as an external dependency compiled in the **same RPO** (or visible in the active `RpoCustom` chain) via `FWWebEx.WebExAppRunner():Run()`, `WebExCustomDispatcher`, `WebExBrowseDispatcher`, `WebExControl`, `WebExDBEngine`, `WebExStateStore`, `WebExEscape`, `WebExReport`, and `WebExFileConverter`.
- **Compilation order & RPO prerequisite:** compile **[FWWebEx](https://github.com/DNATechByNaldoDJ/fw.webex) `>= v21.3.1`** (including `src/fw.webex/contrib/fw.webex.totvs.features/fw.webex.totvs.feature.app.runner.tlpp`) into the RPO **before** compiling `fw.webex.tax.studio`, and include both `fw.webex/include` and `fw.webex.tax.studio/include` in the compiler include path. Verify `FindClass("FWWebEx.WebExAppRunner")` returns `.T.` to prevent `invalid class WEBEXAPPRUNNER`.
- Always mirror the coding patterns used in `fw.webex` apps and components (`src/fw.webex/apps/` and `src/fw.webex/core/component/`).
- 100% Offline-First (zero external CDNs).

## 2. Tax Engine Golden Rules (`MATXFIS` / Dry-Run)
- **Strictly Read-Only:** zero writes to `SC5`, `SC6`, `SF1`, `SD1`, `SF2`, `SD2`, `SF3`, `SFT`, `F2D`, `CJ3`.
- **Isolation & teardown:** guard every tax simulation with `SaveInter()` ... `RestInter()` and `MaFisSave()` ... `MaFisRestore()` (when `MaFisFound()` is active), save/restore `GetArea()`, `cFilAnt`, `dDataBase`, and `Set(_SET_DELETED, ...)` (if toggled), and guarantee `MaFisEnd()` in `finally`.
- **Mandatory error hygiene:** wrap runtime/engine boundaries in `try ... catch oErr ... finally` and always call `FreeObj(@oErr)` in every `catch` block.
- **Explicit attribution:** separate **Legacy (TES)** vs. **Tax Configurator (`F2B`)** taxes.

## 3. TL++, Frontend & Guardrails
- **Strict 7-bit ASCII** in `.tlpp`, `.th`, `src/resource/js/`, and `src/resource/css/` (prevents CP1252 corruption in Protheus RPO); **4096 bytes/line** cap in all source and resource files.
- **Namespace & include ordering:** place `namespace` and `using namespace` declarations at the top of `.tlpp` files (before `#include`), and qualify cross-repo entrypoints explicitly when helpful (e.g., `FWWebEx.WebExAppRunner():Run(...)`).
- **Strict TL++ syntax (`fw.webex` pattern):** never repeat `as <type>` on method implementations (`method Foo() class Bar` / `static method Run() class Bar`); declare return types inside `class ... endclass` and use `paramtype` in method bodies. Never place `private/protected/public` before `static method`.
- **UI composition via FWWebEx DSL:** never hand-write HTML in TL++ (neither via concatenation nor `beginContent`); compose the entire DOM tree using `BEGIN FWWEBEX` / `WITH WEBEXOBJECT ... CLASS WebExDiv / WebExH5 / WebExSpan / WebExButton / WebExControl ... END WEBEXOBJECT`. Reserve `beginContent` strictly for static literal blocks (e.g., JSON/fixtures).
- **Externalized RPO resources only (`GetRequiredResources()`):** never inject inline CSS/JS via `SetCSS(...)`, `SetJS(...)`, or manual `GetResourceContent()` inside `BuildBody()`. Keep all assets in `src/resource/css/` and `src/resource/js/` and declare them via `GetRequiredResources()`.
- **Zero `W0003`/`W0004`**, alphabetically grouped `local` declarations (`a..x`), `(cAlias)->(!Eof())`, zero `:RemoveClass(`, and `TCSQLToArr` for read-only catalog/lookup queries.
- **`FWWebEx.TWebChannel` & Dispatcher contract:** UPPERCASE event names (`TAX.STUDIO:REQUEST` / `TAX.STUDIO:RESPONSE`), serialize every JSON response via `WebExBrowseDispatcher():EncodeResponse(jResp)` (never raw `:ToJson()` directly to the channel), never overwrite `window.twebchannel.advplToJs`, and never pass `forceReconnect: true`.
- **Escaping & Multi-Theme (Dark, Light, SUNSET):** delegate JS HTML escaping to `FWWebEx.Safe.escapeHtml` (never duplicate standalone `escapeHtml` helpers), use `WebExEscape` in TL++, and style exclusively through FWWebEx/Bootstrap CSS custom properties (`--bs-*`, `--fwwebex-*`).
- **FWWebEx-First Rule:** always reuse existing `fw.webex` components and runtimes (`WebExLookup`, `WebExTabs`, `WebExModal`, `WebExFormView`, `WebExBrowse`, `WebExReport`, `WebExFileConverter`, `FWWebEx.MessageCenter`, `FWWebEx.Lifecycle`, `FWWebEx.FocusMode`). If a generic feature is missing, implement it in `fw.webex` first and consume it here.

## 4. MVC Architecture (`model/` · `view/` · `controller/` · `engine/`) & Automated Tests
- **`model/` (`WebExTaxStudioModel`):** in-memory state, scenario snapshots, and *Read-Only* validations (`SA1`/`SA2`/`SB1`/`SF4`).
- **`view/` (`WebExTaxStudioView`):** pure UI composition via `WITH WEBEXOBJECT` DSL (`dbSeek`, `dbSelectArea`, `MaFisIni`, `SetCSS`, and `SetJS` are forbidden).
- **`controller/` (`WebExTaxStudioController`):** event mediation between View, Model, and Lookups.
- **`engine/`:** pure fiscal domain services (`DryRun`, `FormulaInspector`, `MatchAuditor`, `Comparator`, `ScenarioBuilder`, `Health`, `Lookups`).
- **Automated guardrails (`tests/tax-studio-runtime.test.mjs`):** every change must pass `node --test tests/tax-studio-runtime.test.mjs`, enforcing MVC view isolation, 7-bit ASCII, `<= 4096 bytes/line`, `GetRequiredResources()`, `WebExBrowseDispatcher():EncodeResponse()`, `FreeObj(@oErr)`, `FWWebEx.Safe.escapeHtml`, and payload contracts.
