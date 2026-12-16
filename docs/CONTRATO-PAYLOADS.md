# Contrato de Payloads JSON (`TWebChannel`)

Todas as mensagens entre o frontend (`fw.webex.tax.studio.js`) e o backend TL++ (`WebExTaxStudioDispatcher`) trafegam sobre **`FWWebEx.TWebChannel`** via `WebExCustomDispatcher`:

- **Evento de requisição (JS -> AdvPL):** `TAX.STUDIO:REQUEST`
- **Evento de resposta (AdvPL -> JS):** `TAX.STUDIO:RESPONSE`
- **Serialização obrigatória no backend:** toda resposta JSON deve ser serializada com `WebExBrowseDispatcher():EncodeResponse(jResp)` (nunca `jResp:ToJson()` cru diretamente no canal), garantindo integridade UTF-8 / entidades HTML.

## Envelope Padrão

### Requisição
```json
{
  "requestId": "uuid-v4-ou-id-correlacao",
  "action": "health | simulate | explain | compare | seed",
  "params": {}
}
```

### Resposta
```json
{
  "requestId": "uuid-v4-ou-id-correlacao",
  "action": "health",
  "ok": true,
  "data": {},
  "error": null
}
```

## Ações Suportadas (`include/fw.webex.tax.studio.th`)
- `health` (`FWWEBEX_TAX_STUDIO_ACT_HEALTH`): diagnóstico *Read-Only* do ambiente Protheus, `MATXFIS` e tabelas fiscais.
- `simulate` (`FWWEBEX_TAX_STUDIO_ACT_SIMULATE`): execução *Dry-Run* em memória (`MaFisIni`/`MaFisAdd`/`MaFisRet`/`MaFisEnd`) retornando tributos Legado TES, Configurador `F2B`, memória de cálculo (`CIN`/`F27`/`F28`) e `xray`.
- `explain` (`FWWEBEX_TAX_STUDIO_ACT_EXPLAIN`): auditoria de elegibilidade *Match / No-Match* das regras `F2B` (`WebExTaxMatchAuditor`).
- `compare` (`FWWEBEX_TAX_STUDIO_ACT_COMPARE`): diff estruturado entre dois snapshots da sessão (`WebExTaxComparator`).
- `seed` (`FWWEBEX_TAX_STUDIO_ACT_SEED`): geração dinâmica de cenários a partir de regra `F2B` (Match/No-Match/Produto) ou lote multi-produto (`WebExTaxScenarioBuilder`).
