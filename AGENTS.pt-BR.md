# Convenções do WebExTaxStudio (`fw.webex.taxstudio`)

[English](AGENTS.md)

Este documento define as regras de engenharia, arquitetura e qualidade do repositório standalone **`fw.webex.taxstudio`**, herdando as convenções consolidadas do framework **[FWWebEx](https://github.com/DNATechByNaldoDJ/fw.webex)** e adicionando as salvaguardas específicas do motor fiscal do TOTVS Protheus (`MATXFIS` / Configurador de Tributos).

---

## 1. Fluxo de Trabalho, Branches e Documentação

- Utilize uma branch dedicada de funcionalidade ou WIP (ex.: `feat/<modulo>-<assunto>` ou `codex/wip-<pacote>-<assunto>`) para trabalho incremental. Atualize `main` somente após aprovação na compilação RPO e validação. Após integrar em `main`, exclua as branches temporárias local e remota.
- Preserve os nomes convencionais do repositório (`README.md`, `VISION.md`, `ROADMAP.md`, `CHANGELOG.md`, `LICENSE`, `AGENTS.md`, `AGENTS.pt-BR.md`). Pareie documentação em inglês com `.pt-BR.md` quando aplicável.
- Redija documentação em estilo impessoal, com foco em decisões, resultados e evidências, distinguindo claramente verificações automatizadas locais (`node --test`) de compilação manual no RPO e execução no AppServer/TWebEngine.
- Trate `tmp/` como área inteiramente descartável. Compile `.tlpp` sempre a partir de `src/`; nunca deixe cópias duplicadas de `.tlpp` em `tmp/`.
- Faça alterações cirúrgicas em fontes já validados, revisando `git diff` antes de commitar para garantir zero regressão.

---

## 2. Fronteira Arquitetural com o FWWebEx

- **Dependência externa limpa:** o `fw.webex.taxstudio` consome o `fw.webex` como dependência compilada no RPO. Nunca modifique fontes internos do `fw.webex` a partir deste repositório; qualquer evolução necessária no framework deve ser tratada como issue/PR no repositório `fw.webex`.
- **Execução oficial:** inicialize o aplicativo exclusivamente via `WebExAppRunner` (`fw.webex.totvs.feature.app.runner.tlpp`) e `WebExCustomDispatcher`, sem nenhuma dependência de `FWExampleTools` ou `tests/`.
- **Comunicação via `TWebChannel`:** prefira 100% comunicação via `TWebEngine` + `TWebChannel` (`JSToAdvPL` / `AdvPLToJS`) com payloads JSON correlacionados por UUID, evitando exigir infraestrutura REST para a interface.
- **Política 100% Offline-First:** consuma apenas `totvs.features`, componentes Enterprise do `fw.webex` (`WebExReport`, `WebExDBEngine`, `WebExStateStore`, `WebExEscape`, `WebExFileConverter`) e assets locais empacotados em `src/resource/` (zero dependência de CDN externa).

---

## 3. Convenções de Diretórios e Nomenclatura

- Estrutura do repositório:
  - `include/` — headers `.th` do projeto (ex.: `fw.webex.taxstudio.th`)
  - `src/backend/` — fontes TL++ (`fw.webex.taxstudio.*.tlpp`)
  - `src/resource/js/` e `src/resource/css/` — assets client-side externalizados para compilação no RPO (respeitando o teto de 4096 bytes/linha)
  - `tests/` — suítes automatizadas Node.js (`node --test`) e fixtures de payloads fiscais
  - `docs/` — documentação técnica, diagramas e exemplos de payloads
- Arquivos usam minúsculas separadas por pontos (ex.: `fw.webex.taxstudio.app.tlpp`, `fw.webex.taxstudio.dryrun.tlpp`, `fw.webex.taxstudio.auditor.tlpp`, `fw.webex.taxstudio.formula.tlpp`).
- Namespaces (`FWWebEx.TaxStudio`), classes (`TaxDryRunEngine`, `TaxMatchAuditor`, `TaxFormulaInspector`), métodos e funções usam `PascalCase`.
- Use `#include "fw.webex.th"` (e `#include "fw.webex.taxstudio.th"`) como headers padrão; inclua `totvs.ch` ou `tlpp-core.th` apenas quando efetivamente necessários.
- Use **4 espaços** por nível de indentação nos fontes próprios.

---

## 4. Regras de Ouro do Motor Fiscal (`MATXFIS` / Dry-Run)

- **Zero efeitos colaterais (Read-Only absoluto):** nenhuma rotina do `WebExTaxStudio` pode gravar, alterar ou excluir registros em tabelas transacionais ou fiscais (`SC5`, `SC6`, `SF1`, `SD1`, `SF2`, `SD2`, `SF3`, `SFT`, `F2D`, `CJ3`, `F2B`, `F20`–`F28`, `CIN`, `SF4`, `SB1`, `SA1`, `SA2`).
- **Isolamento obrigatório de sessão e contexto:** antes de qualquer simulação `MATXFIS`, salve obrigatoriamente:
  - `aArea := GetArea()` (e áreas de tabelas posicionadas como `SB1`, `SA1`, `SA2`, `SF4`)
  - `cFilBack := cFilAnt`
  - `dDataBack := dDataBase`
- **Teardown garantido em `try ... catch`:** mesmo que uma fórmula da `CIN`, regra da `F2B` ou ponto de entrada fiscal dispare erro em runtime, o bloco de saída deve **sempre** executar `MaFisEnd()` (quando inicializado), restaurar `cFilAnt`, `dDataBase` e `RestArea(aArea)`, e liberar objetos/arrays temporários.
- **Separação explícita de origem:** todo retorno de simulação deve distinguir claramente tributos calculados pelo **Legado (TES / `SF4`)** daqueles calculados pelo **Configurador de Tributos (`F2B` / `MATXFIS` genéricos)**.
- **Overrides somente em memória:** simulações com alteração temporária de UF, NCM ou Tipo de Operação nunca podem fazer `RecLock` em cadastros reais; devem ser injetadas apenas via parâmetros do `MaFisIni()` / `MaFisAdd()` / `MaFisAlt()`.

---

## 5. Tipagem Estrita, Runtime e Memória em TL++

- **ASCII 7-bit estrito em `.tlpp` e `.th`:** sem travessões UTF-8, aspas tipográficas ou acentos literais no código-fonte (evita corrupção CP1252/ANSI no AppServer). Use entidades HTML quando precisar de acentuação na UI.
- **Zero warning `W0004`:** declare explicitamente toda variável de controle de loop `for` e toda variável temporária como `local` tipada no topo do método/função (`local nI as numeric`).
- **Ordenação de declarações:** agrupe `local` por tipo e ordene alfabeticamente pelo prefixo (`a`, `b`, `c`, `d`, `j`, `l`, `n`, `o`, `x`). Atribuições dependentes ficam após o bloco de declarações.
- **Tipo de retorno exato:** declare sempre o tipo de retorno real em todos os métodos (`as character`, `as json`, `as logical`, `as object`, etc.).
- **Salvaguardas de runtime TL++:**
  - Mantenha a negação dentro da expressão do alias: `(cAlias)->(!Eof())`.
  - Nunca chame `tlpp.ToStr()` diretamente sobre propriedades de `JsonObject` em filtros/comparações; valide com `if(ValType(xVal) == "C", xVal, cValToChar(xVal))`.
  - Evite atribuições com efeito colateral inline dentro de `if(...)` em codeblocks; extraia para `static function`.
  - Nunca utilize chamadas multinível `_Super:_Super:Metodo()`.
- **Gestão de memória e diagnóstico de erros:**
  - Libere arrays temporários próprios com `FWFreeArray(@aArr)` e objetos com `FreeObj(@oObj)`. Nunca use `FWFreeArray()` sobre arrays de índice que apontem para sub-arrays de propriedades da classe (use `aSize(aTemp, 0)`).
  - Em todo `try ... catch oError`, retorne ao usuário apenas `oError:Description` limpo (JSON `error`), registre o diagnóstico completo (`Description`, `ErrorStack`, `ErrorEnv`) via `ConOut()` no AppServer e libere `oError` com `if (ValType(oError) == "O"); FreeObj(@oError); endif`.

---

## 6. Frontend, Bridge JS, Escaping e Temas

- **Bridge `FWWebEx.TWebChannel`:** roteie todos os eventos pelo bridge compartilhado (`onAdvplToJs` com `unsubscribe()` + `send()`). Nunca sobrescreva `window.twebchannel.advplToJs` diretamente e nunca passe `forceReconnect: true` por padrão.
- **Escaping centralizado:** use sempre `WebExEscape` (TL++) e `FWWebEx.Safe` (`escHtml`, `escAttr`, `escJs`, `safeUrl`) no JS — especialmente ao renderizar descrições de produtos, fórmulas da `CIN` e mensagens fiscais. Nunca duplique `escHtml` localmente.
- **Multi-tema (Dark, Light e SUNSET):** nunca fixe cores de texto ou destaque em CSS. Derive de custom properties (`var(--totvs-text, var(--bs-body-color, inherit))`, `var(--totvs-red, var(--bs-primary, #0d6efd))` e `color-mix()`).
- **Aproveitamento de tela no `TWebEngine`:** use containers fluidos (`WebExContainer ARGS .T.`), padding compacto (`px-2 py-2`), `FWWebEx.Lifecycle` e `FWWebEx.FocusMode` para o Playground + Raio-X.
- **Relatórios e Evidências:** reutilize `WebExReport` (PDF vetorial, OOXML `.xlsx`, Markdown, Carrossel Executivo) e `WebExFileConverter` (PDF 1.4 / `.ZIP` offline) em vez de criar geradores paralelos.

---

## 7. Qualidade e Checklist Pré-Commit

Antes de cada commit ou PR:
1. Confirme **ASCII 7-bit** em todos os `.tlpp` e `.th` e limite de **4096 bytes/linha** nos assets de `src/resource/`.
2. Execute a suíte de testes Node.js (`node --test`) cobrindo runtimes JS e contratos de payload JSON (`simulate`, `explain`, `compare`).
3. Valide a compilação limpa no RPO com **zero warnings `W0004`** e zero chamadas a `:RemoveClass(`.
4. Revise `git diff` para garantir que nenhum arquivo temporário (`tmp/`, `.log`, `.rpo`, `.ini`) entrou no commit.
