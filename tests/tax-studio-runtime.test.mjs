import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const taxStudio = require(path.join(rootDir, "src/resource/js/fw.webex.tax.studio.js"));

function listFiles(dir, exts) {
    const out = [];
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...listFiles(full, exts));
        } else if (exts.some((ext) => entry.name.endsWith(ext))) {
            out.push(full);
        }
    }
    return out;
}

test("[GUARDRAIL] Todos os fontes .tlpp e .th sao estritamente ASCII 7-bit", () => {
    const sources = [
        ...listFiles(path.join(rootDir, "include"), [".th"]),
        ...listFiles(path.join(rootDir, "src/fw.webex.tax.studio"), [".tlpp"])
    ];
    assert.ok(sources.length > 0, "Nenhum fonte .tlpp/.th encontrado");
    for (const file of sources) {
        const content = fs.readFileSync(file, "utf8");
        for (let i = 0; i < content.length; i++) {
            const code = content.charCodeAt(i);
            assert.ok(code < 128, `Caractere nao-ASCII (code=${code}) em ${path.relative(rootDir, file)} pos ${i}`);
        }
    }
});

test("[GUARDRAIL] Assets em src/resource respeitam o teto de 4096 bytes/linha", () => {
    const assets = listFiles(path.join(rootDir, "src/resource"), [".js", ".css"]);
    assert.ok(assets.length > 0, "Nenhum asset encontrado");
    for (const file of assets) {
        const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
        lines.forEach((line, idx) => {
            assert.ok(
                Buffer.byteLength(line, "utf8") <= 4096,
                `Linha ${idx + 1} excede 4096 bytes em ${path.relative(rootDir, file)}`
            );
        });
    }
});

test("[GUARDRAIL] Zero :RemoveClass( e zero forceReconnect: true", () => {
    const tlppFiles = listFiles(path.join(rootDir, "src/fw.webex.tax.studio"), [".tlpp"]);
    for (const file of tlppFiles) {
        const content = fs.readFileSync(file, "utf8");
        assert.equal(content.includes(":RemoveClass("), false, `Uso proibido de :RemoveClass( em ${file}`);
    }
    const jsFiles = listFiles(path.join(rootDir, "src/resource/js"), [".js"]);
    for (const file of jsFiles) {
        const content = fs.readFileSync(file, "utf8");
        assert.equal(content.includes("forceReconnect: true"), false, `Uso proibido de forceReconnect: true em ${file}`);
    }
});

test("[GUARDRAIL] Implementacoes de method/static method TL++ nao repetem tipo 'as <tipo>' antes de class", () => {
    const tlppFiles = listFiles(path.join(rootDir, "src/fw.webex.tax.studio"), [".tlpp"]);
    const badRe = /^\s*(?:static\s+)?method\s+\w+\s*\([^)]*\)\s+as\s+\w+\s+class\s+/i;
    for (const file of tlppFiles) {
        const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
        lines.forEach((line, idx) => {
            assert.equal(
                badRe.test(line),
                false,
                `Tipo de retorno repetido na implementacao de method em ${path.relative(rootDir, file)}:${idx + 1}`
            );
        });
    }
});

test("[CONTRACT] Constantes de eventos e acoes sincronizadas entre .th e JS", () => {
    const header = fs.readFileSync(path.join(rootDir, "include/fw.webex.tax.studio.th"), "utf8");
    assert.equal(taxStudio.EVT_REQUEST, taxStudio.EVT_REQUEST.toUpperCase());
    assert.equal(taxStudio.EVT_RESPONSE, taxStudio.EVT_RESPONSE.toUpperCase());
    assert.ok(header.includes(`"${taxStudio.EVT_REQUEST}"`), "EVT_REQUEST divergente do header .th");
    assert.ok(header.includes(`"${taxStudio.EVT_RESPONSE}"`), "EVT_RESPONSE divergente do header .th");
    assert.ok(header.includes(`"${taxStudio.ACT_HEALTH}"`), "ACT_HEALTH divergente do header .th");
    assert.ok(header.includes(`"${taxStudio.ACT_SIMULATE}"`), "ACT_SIMULATE divergente do header .th");
});

test("[RUNTIME] Fluxo TWebChannel correlacionado por requestId (health e simulate)", async () => {
    let listener = null;
    const sent = [];
    const fakeBridge = {
        onAdvplToJs(cb) {
            listener = cb;
            return () => { listener = null; };
        },
        send(evt, raw) {
            sent.push({ evt, raw });
            const req = JSON.parse(raw);
            if (req.action === "health") {
                listener(taxStudio.EVT_RESPONSE, JSON.stringify({
                    requestId: req.requestId,
                    action: req.action,
                    ok: true,
                    data: {
                        appId: "fw.webex.tax.studio",
                        version: "0.1.0-alpha.1",
                        status: "ready",
                        readOnlyMode: true,
                        environment: { company: "99", branch: "01", dataBase: "20261215", build: "20.3.2", rpoRelease: "12.1.2510" },
                        fiscalFunctions: [{ name: "MaFisIni", available: true }],
                        fiscalTables: [{ alias: "F2B", description: "Regras", exists: true }]
                    },
                    error: null
                }));
            } else if (req.action === "simulate") {
                listener(taxStudio.EVT_RESPONSE, JSON.stringify({
                    requestId: req.requestId,
                    action: req.action,
                    ok: true,
                    data: {
                        readOnlyMode: true,
                        summary: { merchandiseTotal: 1000, legacyTaxTotal: 180, configuratorTaxTotal: 50, totalTaxes: 230, effectiveRate: 23, netTotal: 1230 },
                        taxes: [
                            { origin: "LEGACY", code: "ICMS", description: "ICMS (Legado TES)", base: 1000, rate: 18, value: 180, info: "Item 1" },
                            { origin: "CONFIGURATOR", code: "TR0001", description: "Regra Configurador (F2B)", base: 1000, rate: 5, value: 50, info: "IBS" }
                        ]
                    },
                    error: null
                }));
            }
        }
    };

    const client = taxStudio.createClient(null, fakeBridge);
    const respHealth = await client.refreshHealth();
    assert.equal(respHealth.ok, true);
    assert.equal(respHealth.data.status, "ready");

    const respSim = await client.simulate({ branch: "01", operationType: "S", participantCode: "000001", items: [{ productCode: "P1", quantity: 1, unitPrice: 1000 }] });
    assert.equal(respSim.ok, true);
    assert.equal(respSim.data.summary.totalTaxes, 230);
    assert.equal(sent.length, 2);

    client.destroy();
    assert.equal(listener, null);
});

test("[SECURITY] renderSimulationTableHtml filtra por origem e escapa HTML malicioso", () => {
    const taxes = [
        { origin: "LEGACY", code: "ICMS", description: "ICMS", base: 100, rate: 18, value: 18, info: "ok" },
        { origin: "CONFIGURATOR", code: "<script>alert(1)</script>", description: "IBS", base: 100, rate: 1, value: 1, info: "F2B" }
    ];
    const htmlConf = taxStudio.renderSimulationTableHtml(taxes, "CONFIGURATOR");
    assert.equal(htmlConf.includes("<script>"), false);
    assert.ok(htmlConf.includes("&lt;script&gt;"));
    assert.equal(htmlConf.includes("ICMS"), false);
});

test("[GUARDRAIL] TL++ nao usa modificador de visibilidade antes de static method", () => {
    const tlppFiles = listFiles(path.join(rootDir, "src/fw.webex.tax.studio"), [".tlpp"]);
    const badStaticRe = /^\s*(?:private|protected|public)\s+static\s+method\b/i;
    for (const file of tlppFiles) {
        const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
        lines.forEach((line, idx) => {
            assert.equal(
                badStaticRe.test(line),
                false,
                `Modificador invalido antes de static method em ${path.relative(rootDir, file)}:${idx + 1}`
            );
        });
    }
});

test("[UI] renderItemMatrixHtml e filtro por item em renderSimulationTableHtml", () => {
    const items = [
        { item: "01", productCode: "PROD_A", productDesc: "Produto A", ncm: "84713012", tes: "115", total: 1000, configuratorRules: ["TR0001"], legacyTaxes: [], configuratorTotal: 50, legacyTotal: 0, effectiveRate: 5, originMode: "CONFIGURATOR" },
        { item: "02", productCode: "PROD_B", productDesc: "Produto B", ncm: "85171231", tes: "115", total: 1000, configuratorRules: [], legacyTaxes: ["ISS"], configuratorTotal: 0, legacyTotal: 50, effectiveRate: 5, originMode: "LEGACY" }
    ];
    const matrixHtml = taxStudio.renderItemMatrixHtml(items, "01");
    assert.ok(matrixHtml.includes("PROD_A"));
    assert.ok(matrixHtml.includes("TR0001"));
    assert.ok(matrixHtml.includes("Somente F2B"));
    assert.ok(matrixHtml.includes("Somente TES"));

    const taxes = [
        { origin: "CONFIGURATOR", item: "01", productCode: "PROD_A", tes: "115", ncm: "84713012", code: "TR0001", description: "Regra 1", base: 1000, rate: 5, value: 50 },
        { origin: "LEGACY", item: "02", productCode: "PROD_B", tes: "115", ncm: "85171231", code: "ISS", description: "ISS", base: 1000, rate: 5, value: 50 }
    ];
    const filteredHtml = taxStudio.renderSimulationTableHtml(taxes, "ALL", "02");
    assert.ok(filteredHtml.includes("PROD_B"));
    assert.equal(filteredHtml.includes("PROD_A"), false);
});

test("[SECURITY] renderMemoryModalHtml e buildMemoryMarkdown incluem diagnostico e escapam XSS", () => {
    const row = {
        origin: "CONFIGURATOR",
        item: "01",
        productCode: "PROD_A",
        tes: "115",
        code: "TR0001",
        description: "Regra F2B",
        memory: {
            ruleDescription: "Regra <img src=x onerror=alert(1)>",
            symbolicFormula: "O:VAL_MERCADORIA",
            resolvedFormula: "R$ 1000,00 * 5% = R$ 50,00",
            keys: { regraF2B: "TR0001", perfilPrd_F22: "P001" },
            diagnostics: ["Match via Perfil F22"],
            steps: [{ step: 1, label: "Mercadoria", ref: "IT_VALMERC", value: "R$ 1000,00" }]
        }
    };
    const html = taxStudio.renderMemoryModalHtml(row);
    assert.equal(html.includes("<img"), false);
    assert.ok(html.includes("Match via Perfil F22"));
    assert.ok(html.includes("perfilPrd_F22"));

    const md = taxStudio.buildMemoryMarkdown(row, { branch: "XIFIS26", routine: "MATA103" });
    assert.ok(md.includes("XIFIS26"));
    assert.ok(md.includes("Match via Perfil F22"));
});

test("[FISCAL] resolveParticipantSource inverte SA1/SA2 em Devolucao (D) e Beneficiamento (B)", () => {
    assert.equal(taxStudio.resolveParticipantSource("S", "N").table, "SA1");
    assert.equal(taxStudio.resolveParticipantSource("S", "D").table, "SA2");
    assert.equal(taxStudio.resolveParticipantSource("S", "B").table, "SA2");
    assert.equal(taxStudio.resolveParticipantSource("E", "N").table, "SA2");
    assert.equal(taxStudio.resolveParticipantSource("E", "D").table, "SA1");
    assert.equal(taxStudio.resolveParticipantSource("E", "B").table, "SA1");
});

test("[ARCHITECTURE][MVC] Camada view/ nao acessa tabelas (dbSeek/dbSelectArea) nem MATXFIS diretamente", () => {
    const viewFiles = listFiles(path.join(rootDir, "src/fw.webex.tax.studio/mvc/view"), [".tlpp"]);
    assert.ok(viewFiles.length > 0, "Nenhum arquivo encontrado em view/");
    for (const file of viewFiles) {
        const content = fs.readFileSync(file, "utf8");
        assert.equal(/\bdbSeek\s*\(/i.test(content), false, `View nao deve chamar dbSeek em ${file}`);
        assert.equal(/\bdbSelectArea\s*\(/i.test(content), false, `View nao deve chamar dbSelectArea em ${file}`);
        assert.equal(/\bMaFisIni\s*\(/i.test(content), false, `View nao deve chamar MaFisIni em ${file}`);
    }
    const modelFiles = listFiles(path.join(rootDir, "src/fw.webex.tax.studio/mvc/model"), [".tlpp"]);
    const ctrlFiles = listFiles(path.join(rootDir, "src/fw.webex.tax.studio/mvc/controller"), [".tlpp"]);
    assert.ok(modelFiles.length > 0, "Nenhum arquivo encontrado em model/");
    assert.ok(ctrlFiles.length > 0, "Nenhum arquivo encontrado em controller/");
});

test("[XRAY] renderXRayTableHtml filtra por status, item e texto e escapa XSS", () => {
    const rows = [
        {
            status: "MATCH", item: "01", productCode: "PROD_A", ruleCode: "TR0001", ruleDesc: "CBS", tribCode: "000060",
            gates: { vigencia: { state: "OK", code: "01/01/2026" }, origemDest: { state: "ANY", code: "-" }, participante: { state: "OK", code: "TRTEST" }, produto: { state: "OK", code: "SV0001" }, operacao: { state: "OK", code: "000051" } },
            reason: "Regra aplicada pelo MATXFIS"
        },
        {
            status: "NO_MATCH", item: "02", productCode: "PROD_B", ruleCode: "TR0002", ruleDesc: "<script>x</script>", tribCode: "000061",
            gates: { vigencia: { state: "OK", code: "01/01/2026" }, origemDest: { state: "ANY", code: "-" }, participante: { state: "OK", code: "TRTEST" }, produto: { state: "FAIL", code: "SV0001" }, operacao: { state: "OK", code: "000051" } },
            reason: "Perfil Produto (SV0001) nao contem PROD_B"
        }
    ];
    const onlyNoMatch = taxStudio.renderXRayTableHtml(rows, "NO_MATCH", "ALL", "");
    assert.ok(onlyNoMatch.includes("TR0002"));
    assert.equal(onlyNoMatch.includes("TR0001"), false);
    assert.equal(onlyNoMatch.includes("<script>"), false);
    assert.ok(onlyNoMatch.includes("&lt;script&gt;"));

    const byItem = taxStudio.renderXRayTableHtml(rows, "ALL", "01", "CBS");
    assert.ok(byItem.includes("TR0001"));
    assert.equal(byItem.includes("TR0002"), false);
});

test("[COMPARE] computeScenarioDiff, renderCompareTableHtml e buildCompareMarkdown calculam variacoes corretamente", () => {
    const scenA = {
        summary: { merchandiseTotal: 1000, legacyTaxTotal: 50, configuratorTaxTotal: 125, totalTaxes: 175, effectiveRate: 17.5 },
        taxes: [
            { origin: "CONFIGURATOR", item: "01", productCode: "PROD_A", code: "TR0001", description: "CBS", base: 1000, rate: 5, value: 50 },
            { origin: "LEGACY", item: "01", productCode: "PROD_A", code: "ISS", description: "ISS", base: 1000, rate: 5, value: 50 }
        ]
    };
    const scenB = {
        summary: { merchandiseTotal: 1000, legacyTaxTotal: 0, configuratorTaxTotal: 150, totalTaxes: 150, effectiveRate: 15.0 },
        taxes: [
            { origin: "CONFIGURATOR", item: "01", productCode: "PROD_A", code: "TR0001", description: "CBS", base: 1000, rate: 7.5, value: 75 },
            { origin: "CONFIGURATOR", item: "01", productCode: "PROD_A", code: "TR0002", description: "IBS", base: 1000, rate: 7.5, value: 75 }
        ]
    };
    const diff = taxStudio.computeScenarioDiff(scenA, scenB);
    assert.equal(diff.summary.deltaTotalTaxes, -25);
    assert.equal(diff.summary.changed, 1);
    assert.equal(diff.summary.added, 1);
    assert.equal(diff.summary.removed, 1);

    const htmlChanged = taxStudio.renderCompareTableHtml(diff, "CHANGED");
    assert.ok(htmlChanged.includes("TR0001"));
    assert.equal(htmlChanged.includes("TR0002"), false);

    const md = taxStudio.buildCompareMarkdown(diff, "Cenario A", "Cenario B");
    assert.ok(md.includes("TR0001"));
    assert.ok(md.includes("TR0002"));
    assert.ok(md.includes("ISS"));
});

test("[GUARDRAIL][FWWEBEX-FIRST] Zero W0004 (oSeeder), FreeObj(@oError), ReloadAll F2B, FWWebEx.Modal/Report e fwwebex:tab-change", () => {
    const disp = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/core/fw.webex.tax.studio.dispatcher.tlpp"), "utf8");
    assert.ok(/local\s+oSeeder\s+as\s+object/i.test(disp), "oSeeder deve ser declarado como local as object no Dispatch()");
    assert.ok(disp.includes("WebExBrowseDispatcher():LogError"), "LogError deve delegar para WebExBrowseDispatcher():LogError");

    const dry = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.dryrun.tlpp"), "utf8");
    assert.ok(dry.includes("FreeObj(@oError)"), "dryrun.tlpp deve liberar FreeObj(@oError) no catch");

    const lkp = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.lookups.tlpp"), "utf8");
    assert.ok(lkp.includes('case cId == "lkp_taxstudio_f2b"'), "ReloadAll deve recarregar lkp_taxstudio_f2b na troca de filial");

    const view = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/mvc/view/fw.webex.tax.studio.view.tlpp"), "utf8");
    assert.ok(view.includes("fw.webex.modal.js"), "View deve declarar fw.webex.modal.js em GetRequiredResources()");
    assert.ok(view.includes("fw.webex.report.js"), "View deve declarar fw.webex.report.js em GetRequiredResources()");
    assert.ok(view.includes("taxstudio-btn-report-sim"), "View deve oferecer botao WebExReport na aba Resultados");
    assert.ok(view.includes("taxstudio-btn-report-diff"), "View deve oferecer botao WebExReport na aba Comparador");

    const js = fs.readFileSync(path.join(rootDir, "src/resource/js/fw.webex.tax.studio.js"), "utf8");
    assert.ok(js.includes("fw.Modal.bindDrag"), "JS deve integrar FWWebEx.Modal.bindDrag");
    assert.ok(js.includes("fw.Modal.toggleExpand"), "JS deve integrar FWWebEx.Modal.toggleExpand");
    assert.ok(js.includes("fw.Report.openQuickReport"), "JS deve integrar FWWebEx.Report.openQuickReport");
    assert.ok(js.includes("fwwebex:tab-change"), "JS deve disparar evento fwwebex:tab-change");
});
