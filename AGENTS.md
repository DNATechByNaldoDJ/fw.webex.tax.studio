# WebExTaxStudio (`fw.webex.taxstudio`) Conventions

[Português (BR)](AGENTS.pt-BR.md)

This document defines the engineering, architectural, and quality rules for the standalone **`fw.webex.taxstudio`** repository, inheriting the battle-tested conventions of **[FWWebEx](https://github.com/DNATechByNaldoDJ/fw.webex)** and adding strict guardrails for the TOTVS Protheus tax engine (`MATXFIS` / Tax Configurator).

---

## 1. Workflow, Branches, and Documentation

- Use a dedicated feature or WIP branch (e.g., `feat/<module>-<topic>` or `codex/wip-<package>-<topic>`) for incremental work. Merge into `main` only after RPO compilation and validation pass. Delete temporary local and remote branches after merging.
- Preserve standard repository filenames (`README.md`, `VISION.md`, `ROADMAP.md`, `CHANGELOG.md`, `LICENSE`, `AGENTS.md`, `AGENTS.pt-BR.md`). Pair English docs with `.pt-BR.md` counterparts where applicable.
- Write documentation in an impersonal, evidence-driven style, clearly distinguishing automated local checks (`node --test`) from manual RPO compilation and AppServer/TWebEngine execution.
- Treat `tmp/` as completely disposable. Always compile `.tlpp` files from `src/`; never leave duplicate `.tlpp` copies in `tmp/`.
- Make surgical edits to validated sources and inspect `git diff` before committing to prevent regressions.

---

## 2. Architectural Boundary with FWWebEx

- **Clean external dependency:** `fw.webex.taxstudio` consumes `fw.webex` as a compiled RPO dependency. Never modify `fw.webex` core sources from this repository; framework enhancements belong in the `fw.webex` repository.
- **Official runtime:** bootstrap the application exclusively via `WebExAppRunner` (`fw.webex.totvs.feature.app.runner.tlpp`) and `WebExCustomDispatcher`, with zero references to `FWExampleTools` or `tests/`.
- **`TWebChannel` communication:** prefer 100% `TWebEngine` + `TWebChannel` (`JSToAdvPL` / `AdvPLToJS`) with UUID-correlated JSON payloads rather than requiring REST infrastructure for UI operations.
- **100% Offline-First:** consume only `totvs.features`, Enterprise `fw.webex` components (`WebExReport`, `WebExDBEngine`, `WebExStateStore`, `WebExEscape`, `WebExFileConverter`), and local assets in `src/resource/` (zero external CDN dependencies).

---

## 3. Directory Structure and Naming

- Repository layout:
  - `include/` — project `.th` headers (e.g., `fw.webex.taxstudio.th`)
  - `src/backend/` — TL++ sources (`fw.webex.taxstudio.*.tlpp`)
  - `src/resource/js/` and `src/resource/css/` — externalized client assets for RPO compilation (respecting the 4096 bytes/line RPO limit)
  - `tests/` — automated Node.js contract tests (`node --test`) and fiscal payload fixtures
  - `docs/` — technical documentation, diagrams, and payload examples
- Filenames use dot-separated lowercase words (e.g., `fw.webex.taxstudio.app.tlpp`, `fw.webex.taxstudio.dryrun.tlpp`, `fw.webex.taxstudio.auditor.tlpp`, `fw.webex.taxstudio.formula.tlpp`).
- Namespaces (`FWWebEx.TaxStudio`), classes (`TaxDryRunEngine`, `TaxMatchAuditor`, `TaxFormulaInspector`), methods, and functions use `PascalCase`.
- Use `#include "fw.webex.th"` (and `#include "fw.webex.taxstudio.th"`) by default; add `totvs.ch` or `tlpp-core.th` only when actually needed.
- Use **4 spaces** per indentation level in project sources.

---

## 4. Tax Engine Golden Rules (`MATXFIS` / Dry-Run)

- **Zero side effects (strictly Read-Only):** no routine in `WebExTaxStudio` may insert, update, or delete records in transactional or fiscal tables (`SC5`, `SC6`, `SF1`, `SD1`, `SF2`, `SD2`, `SF3`, `SFT`, `F2D`, `CJ3`, `F2B`, `F20`–`F28`, `CIN`, `SF4`, `SB1`, `SA1`, `SA2`).
- **Mandatory session & context isolation:** before any `MATXFIS` simulation, always save:
  - `aArea := GetArea()` (plus positioned table areas such as `SB1`, `SA1`, `SA2`, `SF4`)
  - `cFilBack := cFilAnt`
  - `dDataBack := dDataBase`
- **Guaranteed teardown in `try ... catch`:** even if a `CIN` formula, `F2B` rule, or fiscal entry point throws a runtime error, the exit path must **always** call `MaFisEnd()` (when initialized), restore `cFilAnt`, `dDataBase`, and `RestArea(aArea)`, and free temporary objects/arrays.
- **Explicit source attribution:** every simulation payload must clearly distinguish taxes calculated by **Legacy (TES / `SF4`)** from those calculated by the **Tax Configurator (`F2B` / generic `MATXFIS` taxes)**.
- **In-memory overrides only:** temporary overrides (State/UF, NCM, Operation Type) must never `RecLock` real master tables; inject them strictly through `MaFisIni()` / `MaFisAdd()` / `MaFisAlt()` parameters.

---

## 5. Strict Typing, Runtime, and Memory Safety in TL++

- **Strict 7-bit ASCII in `.tlpp` and `.th`:** no UTF-8 em-dashes, smart quotes, or literal accented characters in source code (prevents CP1252/ANSI corruption in Protheus AppServer). Use HTML entities for accented UI labels.
- **Zero `W0004` warnings:** explicitly declare every `for` loop counter and temporary variable as a typed `local` at the top of the method/function (`local nI as numeric`).
- **Declaration ordering:** group `local` declarations by type and sort groups alphabetically by prefix (`a`, `b`, `c`, `d`, `j`, `l`, `n`, `o`, `x`). Place dependent assignments after the declaration block.
- **Exact return types:** always declare the exact return type on every method (`as character`, `as json`, `as logical`, `as object`, etc.).
- **TL++ runtime guardrails:**
  - Keep negation inside the alias expression: `(cAlias)->(!Eof())`.
  - Never call `tlpp.ToStr()` directly on `JsonObject` properties in filters/comparisons; guard with `if(ValType(xVal) == "C", xVal, cValToChar(xVal))`.
  - Avoid inline side-effect assignments inside `if(...)` within codeblocks; extract to dedicated `static function`s.
  - Never use multi-level `_Super:_Super:Method()` calls.
- **Memory & error diagnostics:**
  - Release owned temporary arrays with `FWFreeArray(@aArr)` and objects with `FreeObj(@oObj)`. Never call `FWFreeArray()` on index/grouping arrays holding references to class property sub-arrays (use shallow `aSize(aTemp, 0)`).
  - In every `try ... catch oError`, return only the clean `oError:Description` to the user (JSON `error`), log full diagnostics (`Description`, `ErrorStack`, `ErrorEnv`) via `ConOut()` to AppServer, and release `oError` via `if (ValType(oError) == "O"); FreeObj(@oError); endif`.

---

## 6. Frontend, JS Bridge, Escaping, and Themes

- **`FWWebEx.TWebChannel` bridge:** route all client events through the shared bridge (`onAdvplToJs` with `unsubscribe()` + `send()`). Never overwrite `window.twebchannel.advplToJs` directly and never pass `forceReconnect: true` by default.
- **Centralized escaping:** always use `WebExEscape` (TL++) and `FWWebEx.Safe` (`escHtml`, `escAttr`, `escJs`, `safeUrl`) in JS — especially when rendering product descriptions, `CIN` formulas, and fiscal diagnostics. Never duplicate `escHtml` locally.
- **Multi-theme (Dark, Light, SUNSET):** never hardcode text or accent colors in CSS. Derive from custom properties (`var(--totvs-text, var(--bs-body-color, inherit))`, `var(--totvs-red, var(--bs-primary, #0d6efd))`, and `color-mix()`).
- **`TWebEngine` screen utilization:** use fluid containers (`WebExContainer ARGS .T.`), compact padding (`px-2 py-2`), `FWWebEx.Lifecycle`, and `FWWebEx.FocusMode` for the Playground + X-Ray views.
- **Reports & Evidence:** reuse `WebExReport` (vector PDF, OOXML `.xlsx`, Markdown, Executive Carousel) and `WebExFileConverter` (pure PDF 1.4 / offline `.ZIP`) instead of building parallel exporters.

---

## 7. Pre-Commit Quality Checklist

Before every commit or PR:
1. Verify **7-bit ASCII** across all `.tlpp` and `.th` files and the **4096 bytes/line** limit in `src/resource/`.
2. Run the Node.js test suite (`node --test`) covering JS runtimes and JSON payload contracts (`simulate`, `explain`, `compare`).
3. Confirm clean RPO compilation with **zero `W0004` warnings** and zero `:RemoveClass(` calls.
4. Review `git diff` to ensure no temporary artifacts (`tmp/`, `.log`, `.rpo`, `.ini`) are staged.
