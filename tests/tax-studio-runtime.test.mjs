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
    assert.ok(view.includes("taxstudio-btn-report-sim"), "View deve oferecer botao WebExReport Consolidado no cabecalho principal");
    assert.ok(!view.includes("taxstudio-btn-report-diff"), "View nao deve duplicar botao WebExReport na aba Comparador");
    assert.ok(view.includes("EnableReportPrint(.F.)"), "Grid de Itens deve ocultar botao Relatorio isolado");
    assert.ok(view.includes('GetResourceContent("fw.webex.file.converter.js")'), "View deve injetar fw.webex.file.converter.js para Pacote .ZIP");
    assert.ok(view.includes('GetResourceContent("fw.webex.report.js")'), "View deve injetar fw.webex.report.js para WebExReport");

    const js = fs.readFileSync(path.join(rootDir, "src/resource/js/fw.webex.tax.studio.js"), "utf8");
    assert.ok(js.includes("fw.Modal.bindDrag"), "JS deve integrar FWWebEx.Modal.bindDrag");
    assert.ok(js.includes("toggleMemoryExpand") && js.includes("syncMemoryExpandButton"), "JS deve alternar expansao do modal de Memoria com syncMemoryExpandButton");
    assert.ok(js.includes("fw.Report.openQuickReport"), "JS deve integrar FWWebEx.Report.openQuickReport");
    assert.ok(js.includes("fwwebex:tab-change"), "JS deve disparar evento fwwebex:tab-change");
});

test("[FASE 4][EVIDENCIA] buildSimulationReportConfig e buildEvidencePackageFiles geram pacote completo offline", () => {
    const simData = {
        context: { branch: "01", operation: "S", docType: "N", participant: "000001", unit: "01", refDate: "2026-12-16" },
        totals: { merchandise: 1000, legacyTaxTotal: 180, configuratorTaxTotal: 92.5, effectiveTaxRate: 27.25 },
        items: [{ item: "01", productCode: "PA0001", tes: "501", cfop: "5102", merchandise: 1000, legacyTaxTotal: 180, configuratorTaxTotal: 92.5, engineLabel: "F2B + TES" }],
        taxes: [
            { origin: "CONFIGURATOR", item: "01", productCode: "PA0001", tes: "501", cfop: "5102", ncm: "84713012", code: "CBS_FED", description: "CBS Federal", base: 1000, rate: 0.9, value: 9.0, memory: { formulaSymbolic: "BASE * 0.9%" } },
            { origin: "LEGACY", item: "01", productCode: "PA0001", tes: "501", cfop: "5102", ncm: "84713012", code: "ICMS", description: "ICMS Padrao", base: 1000, rate: 18, value: 180, memory: { formulaSymbolic: "BASE * 18%" } }
        ],
        xray: [
            { item: "01", productCode: "PA0001", rule: "000143", description: "CBS", status: "MATCH", reason: "Elegivel", gates: { validity: { status: "MATCH" }, uf: { status: "MATCH" }, participant: { status: "MATCH" }, product: { status: "MATCH" }, operation: { status: "MATCH" } } }
        ]
    };
    const cfg = taxStudio.buildSimulationReportConfig(simData);
    assert.equal(cfg.summary.length, 4);
    assert.equal(cfg.sections.length, 4); // Tributos, Matriz, Raio-X e Transicao Tributaria
    assert.equal(cfg.sections[0].rows.length, 2);
    assert.ok(Array.isArray(cfg.sections[2].rows[0]), "Linhas do WebExReport devem ser arrays posicionais");
    assert.equal(cfg.sections[2].rows[0][1], "000143");

    const diffData = {
        totals: { deltaMerchandise: 0, deltaLegacy: -50, deltaConfigurator: 25, deltaEffectiveRate: -2.5 },
        rows: [{ status: "CHANGED", origin: "CONFIGURATOR", item: "01", code: "CBS_FED", valueA: 9, valueB: 34, deltaValue: 25 }]
    };
    const files = taxStudio.buildEvidencePackageFiles(simData, diffData, "Cenario A", "Cenario B");
    assert.ok(files["MANIFEST.txt"].includes("Filial: 01"));
    assert.ok(files["tributos.csv"].includes("CONFIGURADOR_F2B;01;PA0001;501;5102;84713012;CBS_FED"));
    assert.ok(files["raiox_f2b.csv"].includes("01;PA0001;000143;CBS;MATCH"));
    assert.ok(files["memoria_calculo.md"].includes("CBS_FED"));
    assert.ok(files["comparativo_diff.md"].includes("Cenario A"));
    assert.ok(JSON.parse(files["simulacao.json"]).context.branch === "01");
});

test("[FASE 4][VIEW] GetRequiredResources inclui fw.webex.report.css e fw.webex.file.converter.js e botoes de Carrossel/.ZIP", () => {
    const viewSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/mvc/view/fw.webex.tax.studio.view.tlpp"), "utf8");
    const jsSrc = fs.readFileSync(path.join(rootDir, "src/resource/js/fw.webex.tax.studio.js"), "utf8");
    assert.ok(viewSrc.includes('"fw.webex.report.css"') && viewSrc.includes('"fw.webex.file.converter.js"'));
    assert.ok(viewSrc.includes("taxstudio-btn-carousel-sim") && viewSrc.includes("taxstudio-btn-zip-sim"));
    assert.ok(jsSrc.includes("fw.Report.openQuickReport") && jsSrc.includes("fw.Report.openCarousel") && jsSrc.includes("fw.FileConverter.buildZipBytes"));
});

test("[REGRESSION][REPORT] openCompareReport, openSimulationReport, openSimulationCarousel e downloadEvidenceZip executam sem ReferenceError", async () => {
    let listener = null;
    const bridge = {
        onAdvplToJs: (fn) => { listener = fn; return () => { listener = null; }; },
        send: (evt, raw) => {
            const req = JSON.parse(raw);
            const val = req.params && req.params.price ? Number(req.params.price) : 1000;
            const resp = {
                requestId: req.requestId,
                action: req.action,
                ok: true,
                data: {
                    context: { branch: "01", operationType: "S", docType: "N", referenceDate: "20261217", participantCode: "000001", participantStore: "01" },
                    summary: { merchandiseTotal: val, legacyTaxTotal: val * 0.18, configuratorTaxTotal: val * 0.01, totalTaxes: val * 0.19, effectiveRate: 19 },
                    items: [{ item: "01", productCode: "PA0001", tes: "501", cfop: "5102", total: val, legacyTotal: val * 0.18, configuratorTotal: val * 0.01, originMode: "HYBRID" }],
                    taxes: [{ origin: "CONFIGURATOR", item: "01", productCode: "PA0001", code: "CBS_FED", description: "CBS", base: val, rate: 1, value: val * 0.01 }],
                    xray: {
                        summary: { totalRules: 1, totalEvaluated: 1, matched: 1, noMatch: 0, partial: 0 },
                        rows: [{
                            item: "01",
                            productCode: "PA0001",
                            ruleCode: "CBS001",
                            ruleDesc: "CBS Padrao",
                            status: "MATCHED",
                            reason: "Todos os gates atendidos",
                            gates: {
                                vigencia: { state: "PASS" },
                                origemDest: { state: "PASS" },
                                participante: { state: "PASS" },
                                produto: { state: "PASS" },
                                operacao: { state: "PASS" }
                            }
                        }]
                    }
                }
            };
            if (listener) listener(taxStudio.EVT_RESPONSE, JSON.stringify(resp));
        }
    };
    const prevFW = globalThis.FWWebEx;
    const prevURL = globalThis.URL;
    const calls = { quick: [], carousel: [], zipFiles: null };
    globalThis.FWWebEx = {
        Report: {
            openQuickReport: (cfg) => calls.quick.push(cfg),
            openCarousel: (cfg) => calls.carousel.push(cfg)
        },
        FileConverter: {
            buildZipBytes: (filesMap) => { calls.zipFiles = filesMap; return new Uint8Array([80, 75, 5, 6]); }
        }
    };
    const fakeDoc = {
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => ({ click: () => {}, setAttribute: () => {} }),
        body: { appendChild: () => {}, removeChild: () => {} }
    };
    globalThis.URL = { createObjectURL: () => "blob:mock", revokeObjectURL: () => {} };
    try {
        const client = taxStudio.createClient(fakeDoc, bridge);
        await client.simulate({ price: 1000 });
        await client.simulate({ price: 2000 });
        client.pushCenterMessage("error", "Teste regressao pushCenterMessage", false);
        client.openSimulationReport();
        client.openSimulationCarousel();
        client.openCompareReport();
        client.downloadEvidenceZip();

        assert.equal(calls.quick.length, 2, "Deve abrir QuickReport para Simulacao e para Diff");
        assert.ok(calls.quick[0].id && calls.quick[1].id, "Ambos os QuickReports devem informar cfg.id (obrigatorio em FWWebEx.Report.openQuickReport)");
        assert.ok(Array.isArray(calls.quick[1].sections) && calls.quick[1].sections.length === 1, "Relatorio Diff deve conter sections para renderizacao no WebExReport");
        assert.equal(calls.quick[1].rows.length, 1, "Relatorio Diff deve conter linha comparada");
        assert.ok(Array.isArray(calls.quick[1].rows[0]), "Linhas do WebExReport devem ser arrays posicionais (Array<Array>)");
        assert.ok(String(calls.quick[1].rows[0][6]).includes("10,00"), "Delta CBS entre 1000 e 2000 deve ser +R$ 10,00");
        assert.ok(Array.isArray(calls.quick[0].summary) && calls.quick[0].summary.length === 4, "WebExReport deve receber summary[] com 4 KPIs");
        assert.ok(calls.quick[0].subtitle.includes("Op S") && calls.quick[0].subtitle.includes("Ref 20261217"), "Subtitulo deve usar operationType e referenceDate");
        assert.ok(calls.quick[0].summary[0].value.includes("2.000") || calls.quick[0].summary[0].value.includes("2000"), "KPI Mercadoria deve ler summary.merchandiseTotal");
        assert.ok(Array.isArray(calls.quick[0].sections[1].rows[0]) && String(calls.quick[0].sections[1].rows[0][4]).includes("2000"), "Matriz deve ler items[].total em formato posicional");
        assert.equal(calls.quick[0].sections[1].rows[0][7], "HYBRID", "Matriz deve ler items[].originMode");
        assert.equal(calls.quick[0].sections.length, 5, "Relatorio consolidado com 2+ cenarios e tributos deve incluir Comparador Diff e Transicao Tributaria");
        assert.equal(calls.quick[0].sections[2].rows.length, 1, "Raio-X do relatorio deve ler data.xray.rows");
        assert.equal(calls.quick[0].sections[2].rows[0][1], "CBS001", "Raio-X deve ler ruleCode");
        assert.ok(calls.quick[0].sections[3].title.includes("Comparador Diff"), "4a secao consolidada deve ser o Comparador Diff");
        assert.ok(String(calls.quick[0].sections[3].rows[0][6]).includes("10,00"), "4a secao consolidada deve trazer Delta CBS +R$ 10,00");
        assert.equal(calls.carousel.length, 1, "Deve abrir Carrossel Executivo");
        assert.ok(calls.zipFiles && calls.zipFiles["comparativo_diff.md"], "Pacote ZIP deve incluir comparativo_diff.md");
        assert.ok(calls.zipFiles["raiox_f2b.csv"].includes("CBS001;CBS Padrao;MATCHED;PASS;PASS;PASS;PASS;PASS"), "raiox_f2b.csv deve exportar gates reais do auditor.tlpp");
        assert.ok(calls.zipFiles["MANIFEST.txt"].includes("Participante: 000001/01") && calls.zipFiles["MANIFEST.txt"].includes("Regras F2B auditadas: 1"), "MANIFEST.txt deve refletir contexto e contagem reais");
        client.destroy();
    } finally {
        globalThis.FWWebEx = prevFW;
        globalThis.URL = prevURL;
    }
});

test("[FISCAL][HARDENING] NF_TOTAL real, FECP/Retencoes/II, IT_DESPESA, F2B_STATUS/F2B_ALTERA, F22_TPPART e SM0 M0_ESTENT", () => {
    const drySrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.dryrun.tlpp"), "utf8");
    const audSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.auditor.tlpp"), "utf8");

    assert.ok(drySrc.includes('"NF_TOTAL"') && drySrc.includes('jSummary["nfTotal"]'), "dryrun.tlpp deve usar NF_TOTAL real do MATXFIS");
    assert.ok(drySrc.includes('jSummary["retentionTotal"]') && drySrc.includes('["isRetention"]'), "dryrun.tlpp deve segregar retencoes na fonte");
    assert.ok(drySrc.includes('"IT_VALFECP"') && drySrc.includes('"IT_VFECPST"') && drySrc.includes('"IT_VFCPDIF"'), "dryrun.tlpp deve extrair FECP (ICMS, ST e DIFAL)");
    assert.ok(drySrc.includes('"IT_VALIRR"') && drySrc.includes('"IT_VALCSL"') && drySrc.includes('"IT_VALINS"') && drySrc.includes('"IT_VALII"'), "dryrun.tlpp deve extrair IRRF, CSLL, INSS e II");
    assert.ok(!drySrc.includes('"IT_BASEII"') && !drySrc.includes('"IT_ALIQII"'), "dryrun.tlpp nao pode usar referencias inexistentes IT_BASEII/IT_ALIQII");
    assert.ok(drySrc.includes("LoadValidFisRefs") && drySrc.includes("HasFisRef") && drySrc.includes('MaFisRelImp("", {"SF1", "SD1", "SF2", "SD2", "SC5", "SC6"})'), "dryrun.tlpp deve validar referencias opcionais via MaFisRelImp antes de chamar MaFisRet");
    assert.ok(drySrc.includes('nExpenses') && drySrc.includes('jItemCtx["expenses"]'), "dryrun.tlpp deve repassar despesas acessorias ao MaFisAdd");
    assert.ok(audSrc.includes('"F2B_STATUS"') && audSrc.includes('"F2B_ALTERA"') && !audSrc.includes('cStat != "1"'), "auditor.tlpp deve manter F2B_STATUS=2 (Aprovada) e 1 (Teste), ignorando apenas F2B_ALTERA=1");
    assert.ok(audSrc.includes('"F22_TPPART"'), "auditor.tlpp deve filtrar F22_TPPART (Cliente x Fornecedor)");
    assert.ok(audSrc.includes('"M0_ESTENT"') && audSrc.includes('ResolveBranchUf'), "auditor.tlpp deve priorizar M0_ESTENT da filial simulada");
    assert.ok(audSrc.includes('"F25_CODIGO"'), "auditor.tlpp deve tratar perfil de produto por origem/atributo (F25) sem falso FAIL");
    const healthSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.health.tlpp"), "utf8");
    assert.ok(healthSrc.includes('"MaFisRelImp"') && healthSrc.includes('"MaFisFound"') && healthSrc.includes('"MaFisSave"') && healthSrc.includes('"MaFisRestore"'), "health.tlpp deve validar todas as funcoes MATXFIS usadas");
    assert.ok(healthSrc.includes('"F24"') && healthSrc.includes('"F25"'), "health.tlpp deve validar tabelas F24 e F25 com descricoes corretas");
});

test("[TIMEOUT][PERF] Timeout adaptativo por acao/volume, resposta tardia, COUNT(*) + cache F21-F25 e scan limitado SB1/SF4", async () => {
    assert.equal(taxStudio.resolveTimeoutMs("health", {}), 30000, "health deve ter timeout de 30s");
    assert.equal(taxStudio.resolveTimeoutMs("simulate", { items: [{}] }), 90000, "simulate com 1 item deve ter timeout base de 90s");
    assert.equal(taxStudio.resolveTimeoutMs("simulate", { items: new Array(10).fill({}) }), 225000, "simulate com 10 itens deve escalar para 225s");
    assert.equal(taxStudio.resolveTimeoutMs("simulate", { items: new Array(50).fill({}) }), 600000, "simulate deve respeitar teto de 600s para lotes/NFs grandes");

    let listener = null;
    let lastReqId = null;
    const bridge = {
        onAdvplToJs: (fn) => { listener = fn; return () => { listener = null; }; },
        send: (_evt, raw) => { lastReqId = JSON.parse(raw).requestId; }
    };
    const fakeDoc = {
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const client = taxStudio.createClient(fakeDoc, bridge);
    const env = await client.send("simulate", { items: [{}], _timeoutMs: 60 });
    assert.equal(env.ok, false, "Timeout deve resolver com ok=false");
    assert.equal(env.error.code, "TIMEOUT", "Codigo de erro deve ser TIMEOUT");
    assert.equal(env.error.timeoutMs, 60, "timeoutMs deve refletir valor aplicado");

    // Late response after timeout should not throw
    if (listener && lastReqId) {
        listener(taxStudio.EVT_RESPONSE, JSON.stringify({
            requestId: lastReqId,
            action: "simulate",
            ok: true,
            data: { context: { branch: "01" }, summary: { merchandiseTotal: 100 }, items: [], taxes: [] }
        }));
    }
    client.destroy();

    const audSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.auditor.tlpp"), "utf8");
    const drySrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.dryrun.tlpp"), "utf8");
    const scnSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.scenario.tlpp"), "utf8");

    assert.ok(audSrc.includes("SELECT COUNT(*) AS QTD FROM") && audSrc.includes("jCacheOD"), "auditor.tlpp deve usar COUNT(*) e cache em memoria por perfil");
    assert.ok(drySrc.includes('jResp["metrics"]["elapsedMs"]'), "dryrun.tlpp deve emitir metrics.elapsedMs");
    assert.ok(scnSrc.includes("jLinked:HasProperty") && scnSrc.includes("nScan < 500") && scnSrc.includes("F4_MSBLQL"), "scenario.tlpp deve usar lookup O(1), teto de scan e ignorar registros bloqueados");
});

test("[BATCH][DBSTUDIO] Gerador em lote profissional (SB1/CSV, Clone NF SD1/SD2, Auditoria F2B, sync grade e 5a secao no Report)", () => {
    const thSrc = fs.readFileSync(path.join(rootDir, "include/fw.webex.tax.studio.th"), "utf8");
    const scnSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.scenario.tlpp"), "utf8");
    const dispSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/core/fw.webex.tax.studio.dispatcher.tlpp"), "utf8");
    const appSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/core/fw.webex.tax.studio.app.tlpp"), "utf8");
    const modSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/mvc/model/fw.webex.tax.studio.model.tlpp"), "utf8");
    const viewSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/mvc/view/fw.webex.tax.studio.view.tlpp"), "utf8");

    assert.ok(thSrc.includes('FWWEBEX_TAX_STUDIO_ACT_BATCH') && taxStudio.ACT_BATCH === "batch", "Contrato ACT_BATCH sincronizado");
    assert.ok(scnSrc.includes("SeekActiveRule") && scnSrc.includes("F2B_ALTERA") && scnSrc.includes("F2B_VIGFIM"), "scenario.tlpp deve ignorar F2B_ALTERA=1 e respeitar F2B_VIGFIM");
    assert.ok(scnSrc.includes("FindRuleDestUF") && scnSrc.includes("F21_UFDEST"), "scenario.tlpp deve considerar perfil F21 (UF destino)");
    assert.ok(scnSrc.includes("F22_TPPART"), "scenario.tlpp deve filtrar F22_TPPART (Cliente vs Fornecedor)");
    assert.ok(scnSrc.includes("BuildBatchFromSB1") && scnSrc.includes("BuildBatchFromInvoice") && scnSrc.includes("BuildRulesAuditBatch"), "scenario.tlpp deve expor os 3 motores de lote");
    assert.ok(!scnSrc.includes("FreeObj(@jLinked)\n                FreeObj(@jLinked)"), "Sem FreeObj duplicado em scenario.tlpp");
    assert.ok(dispSrc.includes("FWWEBEX_TAX_STUDIO_ACT_BATCH"), "dispatcher.tlpp deve rotear acao batch");
    assert.ok(modSrc.includes("SyncItemsFromPayload") && appSrc.includes("SyncGridFromPayload"), "Model e App devem sincronizar grade apos seed/batch");
    assert.ok(viewSrc.includes("taxstudio-dyn-pane-sb1") && viewSrc.includes("taxstudio-dyn-pane-invoice") && viewSrc.includes("taxstudio-dyn-pane-audit"), "View deve exibir as 4 sub-abas do Gerador Dinamico");

    assert.equal(taxStudio.resolveTimeoutMs("batch", { mode: "sb1", limit: 10 }), 96000, "Lote SB1 (10 itens) deve escalar timeout adaptativo");
    assert.equal(taxStudio.resolveTimeoutMs("batch", { mode: "sb1", limit: 500 }), 390000, "Lote SB1 (500 itens) deve escalar timeout adaptativo");
    assert.equal(taxStudio.resolveTimeoutMs("batch", { mode: "audit_rules", limit: 20 }), 240000, "Auditoria F2B (20 regras) deve escalar timeout para 240s");

    const auditData = {
        summary: { totalCatalog: 10, tested: 2, triggered: 1, notTriggered: 1, errors: 0, elapsedMs: 120 },
        rows: [
            { ruleCode: "TR0001", ruleDesc: "CBS <script>x</script>", status: "TRIGGERED", participant: "DF0001/01", product: "PA01", ruleTaxValue: 50, effectiveRate: 5, diagnostic: "OK" },
            { ruleCode: "TR0002", ruleDesc: "IBS", status: "NOT_TRIGGERED", participant: "DF0001/01", product: "PA01", ruleTaxValue: 0, effectiveRate: 0, diagnostic: "Perfil F22" }
        ]
    };
    const audHtml = taxStudio.renderAuditBatchHtml(auditData);
    assert.ok(audHtml.includes("TR0001") && !audHtml.includes("<script>"), "renderAuditBatchHtml deve escapar XSS");

    const cfg = taxStudio.buildSimulationReportConfig(
        { context: { branch: "01" }, summary: { merchandiseTotal: 1000 }, items: [], taxes: [], xray: { rows: [] } },
        null,
        auditData
    );
    assert.equal(cfg.sections.length, 4, "Relatorio consolidado deve incluir secao Auditoria de Cobertura F2B quando houver auditData");
    assert.ok(cfg.sections[3].title.includes("Auditoria de Cobertura F2B"), "Titulo da secao de auditoria no relatorio");
    assert.ok(Array.isArray(cfg.sections[3].rows[0]) && cfg.sections[3].rows[0][0] === "TR0001", "Linhas da auditoria devem ser arrays posicionais");
});

test("[DYNAMIC][V0.3.0] Gerador Dinamico auto-suficiente: bloqueio contextual, modo Manual x Dinamico, barra resolvida e contratos TL++", () => {
    const defStates = taxStudio.resolveDynamicFieldStates({});
    assert.equal(defStates.partDisabled, true, "Participante manual deve iniciar desabilitado no modo MATCH");
    assert.equal(defStates.prodDisabled, true, "Produto manual deve iniciar desabilitado no modo BOTH");
    assert.equal(defStates.cfopDisabled, true, "CFOP manual deve iniciar desabilitado no modo MATCH");
    assert.equal(defStates.ufDisabled, true, "UF manual deve iniciar desabilitado no modo MATCH");
    assert.equal(defStates.dateDisabled, true, "Data manual deve iniciar desabilitada no modo IN");
    assert.equal(defStates.sb1PartDisabled, true, "Participante SB1 deve iniciar desabilitado no modo AUTO");

    const noMatchStates = taxStudio.resolveDynamicFieldStates({
        partMode: "NOMATCH", prodMode: "UNLINKED", cfopMode: "NOMATCH", ufMode: "NOMATCH", vigMode: "OUT", sb1PartMode: "AUTO"
    });
    assert.equal(noMatchStates.partDisabled, true, "NOMATCH mantem input manual de Participante bloqueado");
    assert.equal(noMatchStates.prodDisabled, true, "UNLINKED mantem input manual de Produto bloqueado");
    assert.equal(noMatchStates.cfopDisabled, true, "NOMATCH mantem input manual de CFOP bloqueado");
    assert.equal(noMatchStates.ufDisabled, true, "NOMATCH mantem input manual de UF bloqueado");
    assert.equal(noMatchStates.dateDisabled, true, "OUT mantem input manual de Data bloqueado");

    const manualStates = taxStudio.resolveDynamicFieldStates({
        partMode: "MANUAL", prodMode: "MANUAL", cfopMode: "MANUAL", ufMode: "MANUAL", vigMode: "MANUAL", sb1PartMode: "MANUAL"
    });
    assert.equal(manualStates.partDisabled, false);
    assert.equal(manualStates.prodDisabled, false);
    assert.equal(manualStates.cfopDisabled, false);
    assert.equal(manualStates.ufDisabled, false);
    assert.equal(manualStates.dateDisabled, false);
    assert.equal(manualStates.sb1PartDisabled, false);

    const barHtml = taxStudio.renderResolvedScenarioBarHtml({
        source: "RULE_F2B",
        ruleCode: "TR0001<script>x</script>",
        operationType: "E",
        docType: "N",
        referenceDate: "20261217",
        vigMode: "IN",
        participant: "DF0001/01",
        participantMode: "MATCH",
        uf: "DF",
        cfop: "1102",
        itemCount: 6
    });
    assert.ok(barHtml.includes("TR0001") && !barHtml.includes("<script>"), "Barra resolvida deve escapar XSS");
    assert.ok(barHtml.includes("Entrada (E) / Doc N") && barHtml.includes("DF0001/01 [MATCH]") && barHtml.includes("1102"), "Barra resolvida deve exibir contexto completo");

    const scnSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.scenario.tlpp"), "utf8");
    const dispSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/core/fw.webex.tax.studio.dispatcher.tlpp"), "utf8");
    const viewSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/mvc/view/fw.webex.tax.studio.view.tlpp"), "utf8");
    const jsSrc = fs.readFileSync(path.join(rootDir, "src/resource/js/fw.webex.tax.studio.js"), "utf8");

    assert.ok(scnSrc.includes("InferRuleOperation") && scnSrc.includes("FindNonRuleUF") && scnSrc.includes("FindParticipantByMode") && scnSrc.includes("FindNonRuleCFOP"), "scenario.tlpp deve suportar inferencia AUTO e modos MATCH/NOMATCH/MANUAL por dimensao");
    assert.ok(scnSrc.includes('jRes["resolved"]') && scnSrc.includes('"BATCH_SB1"') && scnSrc.includes('"CLONE_NF"'), "scenario.tlpp deve retornar resumo resolvido em todos os fluxos");
    assert.ok(dispSrc.includes('BuildFromRule(jParams["ruleCode"], jParams["productMode"], jParams["customProduct"], jParams["operationType"], jParams["docType"], nMaxItm, jParams)'), "dispatcher.tlpp deve repassar jParams como jOptions");
    assert.ok(viewSrc.includes("taxstudio-mode-manual") && viewSrc.includes("taxstudio-dyn-lock-badge") && viewSrc.includes("taxstudio-btn-transfer-manual"), "View deve incluir seletor Manual x Dinamico e Transferir para Manual");
    assert.ok(viewSrc.includes("tax-dyn-partmode") && viewSrc.includes("tax-dyn-cfopmode") && viewSrc.includes("tax-dyn-ufmode") && viewSrc.includes("tax-dyn-vigmode"), "View deve oferecer escopo por dimensao na aba Regra F2B");
    assert.ok(viewSrc.includes("tax-dyn-sb1-op") && viewSrc.includes("tax-dyn-sb1-partmode") && viewSrc.includes("tax-dyn-sb1-part"), "View deve tornar Lote SB1 100% auto-suficiente");
    assert.equal(jsSrc.includes("Informe o Cliente / Fornecedor no Cabecalho antes de simular o lote."), false, "Lote SB1 nao pode mais depender do cabecalho manual");
    assert.ok(jsSrc.includes("setManualFormLocked") && jsSrc.includes("applySimInputMode") && jsSrc.includes("syncDynamicFieldLocks"), "JS deve travar formulario manual no modo dinamico e aplicar bloqueio contextual");
});

test("[GUARDRAIL][TLPP] Integridade class/endclass, zero local fora de metodo e zero metodos duplicados", () => {
    const tlppFiles = listFiles(path.join(rootDir, "src/fw.webex.tax.studio"), [".tlpp"]);
    for (const file of tlppFiles) {
        const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
        let inClass = false;
        let classCount = 0;
        let endClassCount = 0;
        const implMethods = new Set();
        lines.forEach((line, idx) => {
            const trimmed = line.trim();
            if (/^class\s+\w+/i.test(trimmed)) {
                inClass = true;
                classCount += 1;
            } else if (/^endclass\b/i.test(trimmed)) {
                inClass = false;
                endClassCount += 1;
            } else if (inClass) {
                assert.equal(/^local\s+/i.test(trimmed), false, `Declaracao local indevida dentro de class..endclass em ${path.relative(rootDir, file)}:${idx + 1}`);
            } else {
                const m = trimmed.match(/^(?:static\s+)?method\s+(\w+)\s*\(/i);
                if (m) {
                    const key = m[1].toLowerCase();
                    assert.equal(implMethods.has(key), false, `Metodo duplicado '${m[1]}' em ${path.relative(rootDir, file)}:${idx + 1}`);
                    implMethods.add(key);
                }
            }
        });
        assert.equal(classCount, endClassCount, `Desbalanceamento class/endclass em ${path.relative(rootDir, file)}`);
    }
});

test("[GUARDRAIL][F3] Todos os botoes data-fwwebex-lookup-btn na View possuem data-fwwebex-lookup-target valido", () => {
    const viewSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/mvc/view/fw.webex.tax.studio.view.tlpp"), "utf8");
    const fixedIds = new Set([...viewSrc.matchAll(/SetFixedID\("([^"]+)"\)/g)].map((m) => m[1]));
    const btnBlocks = viewSrc.split("WITH WEBEXOBJECT CLASS WebExButton");
    let checked = 0;
    for (let i = 1; i < btnBlocks.length; i++) {
        const block = btnBlocks[i].split("END WEBEXOBJECT")[0];
        if (block.includes("data-fwwebex-lookup-btn")) {
            checked += 1;
            const mTarget = block.match(/SetAttr\("data-fwwebex-lookup-target",\s*"([^"]+)"\)/);
            assert.ok(mTarget && mTarget[1], `Botao F3 #${checked} sem data-fwwebex-lookup-target na View.`);
            assert.equal(fixedIds.has(mTarget[1]), true, `Target F3 '${mTarget[1]}' nao corresponde a nenhum SetFixedID na View.`);
        }
    }
    assert.ok(checked >= 5, `Esperado ao menos 5 botoes F3 no Gerador Dinamico, encontrado ${checked}.`);

    const scenSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.scenario.tlpp"), "utf8");
    const findMatchBlock = scenSrc.split("\nmethod FindMatchingParticipant(")[1].split("\nmethod FindRuleProducts(")[0];
    assert.ok(findMatchBlock.includes("A2_MSBLQL") && findMatchBlock.includes("A1_MSBLQL"), "FindMatchingParticipant deve ignorar registros bloqueados (A2_MSBLQL/A1_MSBLQL).");
});

test("[GUARDRAIL][DYNAMIC-SIM] dryrun suprime Help() modal (lMsHelpAuto) e JS preserva browse-refresh no modo dinamico", () => {
    const drySrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.dryrun.tlpp"), "utf8");
    assert.ok(drySrc.includes("private lMsHelpAuto"), "dryrun.tlpp deve declarar private lMsHelpAuto := .T. para nao travar TWebChannel com Help() modal.");

    const jsSrc = fs.readFileSync(path.join(rootDir, "src/resource/js/fw.webex.tax.studio.js"), "utf8");
    assert.ok(jsSrc.includes("isReadOnlyNavControl"), "setManualFormLocked deve preservar controles de navegacao/refresh do grid.");
    assert.ok(jsSrc.includes("data-fwwebex-browse-refresh"), "setManualFormLocked nao pode desabilitar data-fwwebex-browse-refresh.");
});

test("[V0.4.0][DRILLDOWN][TRANSITION] Drill-down Auditoria F2B -> Simulacao e Visao de Transicao Tributaria (Legado x IBS/CBS/IS)", () => {
    // 1. Audit F2B Drill-Down button + XSS protection
    const audHtml = taxStudio.renderAuditBatchHtml({
        summary: { totalCatalog: 3, tested: 2, triggered: 1, notTriggered: 1, errors: 0, elapsedMs: 55 },
        rows: [
            { ruleCode: "TR0001", ruleDesc: "IBS Estadual", status: "TRIGGERED", participant: "000001/01", product: "PA01", ruleTaxValue: 90, effectiveRate: 9, diagnostic: "OK" },
            { ruleCode: 'TR"<>2', ruleDesc: "Teste", status: "NOT_TRIGGERED", participant: "-", product: "-", ruleTaxValue: 0, effectiveRate: 0, diagnostic: "F22" }
        ]
    });
    assert.ok(audHtml.includes('data-taxstudio-audit-sim="TR0001"'), "Auditoria F2B deve renderizar botao Simular com data-taxstudio-audit-sim");
    assert.ok(audHtml.includes(">Simular</button>"), "Botao de drill-down deve ter rotulo Simular");
    assert.ok(!audHtml.includes('TR"<>2'), "Atributo data-taxstudio-audit-sim deve escapar caracteres perigosos");

    // 2. Tax Transition classification (Legacy vs Reforma IBS/CBS/IS vs Other Configurator; no false positive on ISS/PIS/INSS)
    const simSample = {
        context: { branch: "01", operationType: "S", referenceDate: "20261217", participantCode: "000001" },
        summary: { merchandiseTotal: 1000, legacyTaxTotal: 272.5, configuratorTaxTotal: 235, totalTaxes: 507.5, effectiveRate: 50.75 },
        items: [],
        taxes: [
            { origin: "LEGACY", code: "ICMS", description: "ICMS Proprio", value: 180 },
            { origin: "LEGACY", code: "PIS", description: "PIS Faturamento", value: 16.5 },
            { origin: "LEGACY", code: "COFINS", description: "COFINS Faturamento", value: 76 },
            { origin: "LEGACY", code: "ISS", description: "ISS Servico", value: 0 },
            { origin: "LEGACY", code: "INSS", description: "INSS Retido", value: 0 },
            { origin: "CONFIGURATOR", code: "TR0001", description: "IBS Estadual Padrao", value: 100 },
            { origin: "CONFIGURATOR", code: "TR0002", description: "CBS Federal", value: 85 },
            { origin: "CONFIGURATOR", code: "IS0001", description: "Imposto Seletivo", value: 20 },
            { origin: "CONFIGURATOR", code: "FCP001", description: "Fundo Combate Pobreza", value: 30 }
        ],
        xray: { rows: [] }
    };

    const summary = taxStudio.computeTaxTransitionSummary(simSample);
    assert.equal(summary.legacyTotal, 272.5, "Legado deve somar apenas tributos legados (sem falso positivo de ISS/PIS/INSS em IS)");
    assert.equal(summary.legacyCount, 5);
    assert.equal(summary.breakdown.ibs, 100, "IBS deve ser isolado");
    assert.equal(summary.breakdown.cbs, 85, "CBS deve ser isolado");
    assert.equal(summary.breakdown.is, 20, "IS (Imposto Seletivo) deve ser isolado");
    assert.equal(summary.reformaTotal, 205, "Reforma total deve somar IBS + CBS + IS");
    assert.equal(summary.reformaCount, 3);
    assert.equal(summary.otherConfTotal, 30, "Regras F2B fora de IBS/CBS/IS devem ficar em Outros Configurador");
    assert.equal(summary.otherConfCount, 1);
    assert.equal(summary.deltaReformaVsLegacy, -67.5, "Delta Reforma - Legado deve ser -67.50");
    assert.ok(Math.abs(summary.legacyRate - 27.25) < 0.001);
    assert.ok(Math.abs(summary.reformaRate - 20.5) < 0.001);

    // 3. Render HTML for Transition card
    const transHtml = taxStudio.renderTaxTransitionHtml(summary);
    assert.ok(transHtml.includes("Legado Atual (TES)") && transHtml.includes("Reforma (IBS / CBS / IS)"), "Card de transicao deve exibir blocos Legado e Reforma");
    assert.ok(transHtml.includes("<strong>IBS</strong>") && transHtml.includes("<strong>CBS</strong>") && transHtml.includes("<strong>IS</strong>"), "Card deve exibir pills IBS/CBS/IS");
    assert.ok(transHtml.includes("Outros Configurador (F2B)"), "Card deve exibir Outros Configurador quando houver regras F2B nao-reforma");
    assert.ok(transHtml.includes("taxstudio-transition-bar"), "Card deve renderizar barra proporcional");
    assert.ok(transHtml.includes("taxstudio-delta-neg"), "Delta negativo deve aplicar classe visual positiva de reducao");

    // 4. Report integration
    const repCfg = taxStudio.buildSimulationReportConfig(simSample, null, null);
    const transSec = repCfg.sections.find((s) => s.title.includes("Transicao Tributaria"));
    assert.ok(transSec, "Relatorio consolidado deve conter secao Transicao Tributaria");
    assert.ok(Array.isArray(transSec.rows[0]) && transSec.rows[0][0] === "Legado Atual (TES)", "Secao Transicao Tributaria deve usar arrays posicionais");
    assert.ok(transSec.rows.some((r) => r[0] === "Reforma Total (IBS + CBS + IS)"), "Secao deve totalizar Reforma IBS+CBS+IS");

    // 5. Contracts in view.tlpp, CSS and JS
    const viewSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/mvc/view/fw.webex.tax.studio.view.tlpp"), "utf8");
    const cssSrc = fs.readFileSync(path.join(rootDir, "src/resource/css/fw.webex.tax.studio.css"), "utf8");
    const jsSrc = fs.readFileSync(path.join(rootDir, "src/resource/js/fw.webex.tax.studio.js"), "utf8");
    assert.ok(viewSrc.includes('SetFixedID("tax-sim-transition")'), "View deve declarar container #tax-sim-transition em BuildResultsPanel");
    assert.ok(cssSrc.includes(".taxstudio-transition-grid") && cssSrc.includes(".taxstudio-transition-bar"), "CSS deve estilizar grid e barra de transicao");
    assert.ok(jsSrc.includes("data-taxstudio-audit-sim") && jsSrc.includes("activateDynTab"), "JS deve conectar drill-down da Auditoria F2B para Tab 1");
});

test("[V0.4.1][UX][LOADING][BRAND] Overlay FWWebEx.Loading (padrao DBStudio) em toda espera Protheus e logo FWWebEx no cabecalho", () => {
    const mAudit = taxStudio.resolveLoadingMeta("batch", { mode: "audit_rules", limit: 20 });
    assert.ok(mAudit.title.includes("Auditando regras F2B") && mAudit.subtitle.includes("20"), "Auditoria F2B deve exibir mensagem dedicada");
    const mSeed = taxStudio.resolveLoadingMeta("seed", { ruleCode: "CBS002" });
    assert.ok(mSeed.title.includes("CBS002"), "Montagem por regra deve citar o codigo da regra");
    const mSb1 = taxStudio.resolveLoadingMeta("batch", { mode: "sb1" });
    assert.ok(mSb1.title.includes("SB1"), "Montagem lote SB1 deve exibir mensagem dedicada");
    const mInv = taxStudio.resolveLoadingMeta("batch", { mode: "invoice" });
    assert.ok(mInv.title.includes("Nota Fiscal"), "Clone NF deve exibir mensagem dedicada");
    const mSim = taxStudio.resolveLoadingMeta("simulate", { items: [{}, {}] });
    assert.ok(mSim.subtitle.includes("2 item(ns)"), "Simulacao deve informar quantidade de itens");

    const viewSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/mvc/view/fw.webex.tax.studio.view.tlpp"), "utf8");
    const cssSrc = fs.readFileSync(path.join(rootDir, "src/resource/css/fw.webex.tax.studio.css"), "utf8");
    const jsSrc = fs.readFileSync(path.join(rootDir, "src/resource/js/fw.webex.tax.studio.js"), "utf8");
    assert.ok(viewSrc.includes('"fwwebex_loading_lockup.svg"'), "View deve declarar lockup SVG FWWebEx em GetRequiredResources()");
    assert.ok(viewSrc.includes('data-loading-logo') && viewSrc.includes("taxstudio-brand-mark"), "View deve expor data-loading-logo e renderizar o hexagono FWWebEx no cabecalho");
    assert.ok(cssSrc.includes(".fwwebex-loading-overlay") && cssSrc.includes(".taxstudio-brand-mark"), "CSS deve estilizar overlay FWWebEx.Loading e brand mark hexagonal");
    assert.ok(jsSrc.includes("ensureFwLoading") && jsSrc.includes("beginManualSubmitLoading"), "JS deve ativar FWWebEx.Loading em send() e submit manual");
    assert.ok(viewSrc.includes('"fw.webex.modal.css"') && viewSrc.includes("cModalJS"), "View deve injetar fw.webex.modal.css e fw.webex.modal.js para drag/expand dos modais F3");
    assert.ok(cssSrc.includes(".fwwebex-lkp-modal .modal-content") && jsSrc.includes("data-fwwebex-modal-expand"), "Modais F3 devem suportar drag, resize e expand no padrao FWWebEx.Modal");
    const scnSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.scenario.tlpp"), "utf8");
    assert.ok(viewSrc.includes('SetFixedID("tax-dyn-audit-doctype")') && viewSrc.includes('SetAttr("value", "500")'), "Auditoria F2B deve oferecer Tipo Doc (N/D/B) e limite ate 500 regras");
    assert.ok(scnSrc.includes("Min(500, Max(1") && scnSrc.includes("self:BuildFromRule(cRule, \"LINKED\", \"\", cOp, cDocType, 1)"), "BuildRulesAuditBatch deve respeitar docType e teto de 500 regras");
    const mAuditAll = taxStudio.resolveLoadingMeta("batch", { mode: "audit_rules", limit: 500, docType: "D" });
    assert.ok(mAuditAll.subtitle.includes("500") && mAuditAll.subtitle.includes("Devolucao"), "Loading da auditoria deve refletir limite 500 e Devolucao");

    // Escalas coerentes de todos os limites (Por Regra F2B, Lote SB1, Clonar NF, Auditoria F2B, Lookups F3) e StrZero >= 100
    assert.ok(viewSrc.includes('SetFixedID("tax-dyn-rule-limit")') && scnSrc.includes("Min(100, Max(1, Int(nMaxItems)))"), "Por Regra F2B deve suportar ate 100 itens");
    assert.ok(viewSrc.includes('SetFixedID("tax-dyn-sb1-limit")') && scnSrc.includes("Min(500, Max(1, Int(self:SafeNum(jParams[\"limit\"], 10))))") && scnSrc.includes("nScan < 20000"), "Lote SB1/CSV deve suportar ate 500 itens e scan ate 20000");
    assert.ok(scnSrc.includes("Len(aItems) < 990)"), "CloneRealInvoice deve suportar ate 990 itens (limite NF-e SEFAZ)");
    const audSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.auditor.tlpp"), "utf8");
    const lkpSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.lookups.tlpp"), "utf8");
    const mdlSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/mvc/model/fw.webex.tax.studio.model.tlpp"), "utf8");
    assert.ok(audSrc.includes("nCount < 500"), "Raio-X F2B deve ler ate 500 regras ativas");
    assert.ok(lkpSrc.includes("Min(Len(aRaw), 2000)"), "Lookups F3 devem retornar ate 2000 registros");
    assert.ok(!scnSrc.includes("StrZero(Len(aItems) + 1, 2)") && !mdlSrc.includes("StrZero(nMax + 1, 2)"), "Numeracao de itens nao deve truncar em 2 digitos acima de 99 itens");

    // Modal de Memoria de Calculo: toggleMemoryExpand deve alternar modal-fullscreen diretamente (sem delegar para fw.Modal.toggleExpand(.modal-dialog))
    assert.ok(jsSrc.includes('var isFull = dialogEl.classList.toggle("modal-fullscreen")') && !jsSrc.includes("fw.Modal.toggleExpand(dialogEl)"), "toggleMemoryExpand deve alternar modal-fullscreen diretamente no .taxstudio-modal-dialog");
    assert.ok(cssSrc.includes("#taxstudio-memory-body") && cssSrc.includes("overflow-y: auto") && cssSrc.includes("resize: none !important"), "Modal de Memoria deve manter header/footer fixos e scroll apenas no body");
});

test("[HEALTH][GETFUNCARRAY] Diagnostico do Motor Fiscal exibe fonte, data e hora de compilacao via GetFuncArray", () => {
    const healthSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.health.tlpp"), "utf8");
        assert.equal(/method\s+\w+\s*\([^)]*\bas\s+\w+[^)]*\)\s+class\s+/i.test(healthSrc), false, "Implementacao de method TL++ nao deve repetir tipo de parametro (as <tipo>) ja definido na classe");
    assert.ok(healthSrc.includes("GetFuncArray(cFunc, @aType, @aFile, @aLine, @aDate, @aTime)"), "health.tlpp deve consultar GetFuncArray para metadados dos fontes");
    assert.ok(healthSrc.includes('jItem["source"]') && healthSrc.includes('jItem["date"]') && healthSrc.includes('jItem["time"]'), "health.tlpp deve retornar source, date e time em fiscalFunctions");
    assert.ok(healthSrc.includes('"FISA170"') && healthSrc.includes('jItem["optional"]'), "health.tlpp deve incluir FISA170 como opcional sem degradar status");

    const html = taxStudio.renderFunctionsHtml([
        { name: "MaFisIni", available: true, source: "MATXFIS.PRX", date: "12/11/2026", time: "14:22:10" },
        { name: "FISA170", available: false, optional: true, source: "", date: "", time: "" },
        { name: "MaFisAlt", available: true, source: "MATX<script>.PRX", date: "01/12/2026", time: "" }
    ]);
    assert.ok(html.includes("MATXFIS.PRX | 12/11/2026 14:22:10"), "renderFunctionsHtml deve exibir fonte, data e hora");
    assert.ok(html.includes("taxstudio-fn-meta"), "renderFunctionsHtml deve aplicar classe taxstudio-fn-meta");
    assert.ok(html.includes("OPCIONAL"), "Funcao opcional ausente deve exibir rotulo OPCIONAL");
    assert.ok(!html.includes("<script>"), "Metadados de fonte devem ser escapados contra XSS");
});

test("[AUDITOR][TIT-2601] Detector de colisoes F2B (F2E_IDTRIB / CLC_IMP) sinaliza risco 2601 no Raio-X, Calculos, Memoria, Relatorio e ZIP", () => {
    const audSrc = fs.readFileSync(path.join(rootDir, "src/fw.webex.tax.studio/engine/fw.webex.tax.studio.auditor.tlpp"), "utf8");
    assert.equal(/method\s+\w+\s*\([^)]*\bas\s+\w+[^)]*\)\s+class\s+/i.test(audSrc), false, "Implementacao de method TL++ em auditor.tlpp nao deve repetir as <tipo>");
    assert.ok(audSrc.includes("method LoadF2ETribMap() class WebExTaxMatchAuditor"), "auditor.tlpp deve implementar LoadF2ETribMap()");
    assert.ok(audSrc.includes("method DetectConflicts(aRows) class WebExTaxMatchAuditor"), "auditor.tlpp deve implementar DetectConflicts(aRows)");
    assert.ok(audSrc.includes('"F2E_IDTRIB"') && audSrc.includes('"CONFLICT_TIT_2601"') && audSrc.includes('"CONFLICT_OVERLAP_F2B"'), "auditor.tlpp deve resolver F2E_IDTRIB e classificar CONFLICT_TIT_2601 / CONFLICT_OVERLAP_F2B");

    const mockXRay = {
        summary: { totalRules: 3, matched: 2, noMatch: 0, partial: 1, conflicts: 1, criticalConflicts: 1, warningConflicts: 0 },
        rows: [
            { status: "MATCH", fired: true, item: "01", productCode: "FIS011", ruleCode: "000101", ruleDesc: "IBS Geral", tribCode: "IBS", idTrib: "000060", gates: {} },
            { status: "MATCH", fired: true, item: "01", productCode: "FIS011", ruleCode: "000102", ruleDesc: "IBS Excecao", tribCode: "IBS", idTrib: "000060", gates: {} }
        ],
        conflicts: {
            total: 1,
            critical: 1,
            warning: 0,
            items: [
                {
                    severity: "CRITICAL",
                    code: "CONFLICT_TIT_2601",
                    title: "Colisao de regras F2B no mesmo tributo (Risco 2601 / CLCT10_UNQ no TIT)",
                    item: "01",
                    productCode: "FIS011",
                    idTrib: "000060",
                    tribCode: "IBS",
                    count: 2,
                    rules: ["000101", "000102"],
                    message: "Item 01 (FIS011) disparou 2 regras F2B (000101, 000102) para o mesmo F2E_IDTRIB/CLC_IMP (000060)."
                }
            ]
        }
    };

    const conf = taxStudio.extractXRayConflicts(mockXRay);
    assert.equal(conf.total, 1);
    assert.equal(conf.critical, 1);

    const bannerHtml = taxStudio.renderXRayConflictsHtml(mockXRay);
    assert.ok(bannerHtml.includes("taxstudio-conflict-critical") && bannerHtml.includes("000060") && bannerHtml.includes("000101, 000102") && bannerHtml.includes('data-xray-conflict-item="01"'), "Banner do Raio-X deve exibir alerta critico TIT 2601 com botao Filtrar Item");

    const taxRow = {
        origin: "CONFIGURATOR",
        item: "01",
        productCode: "FIS011",
        code: "000101",
        description: "IBS Geral",
        base: 1000,
        rate: 10,
        value: 100,
        memory: { keys: { regraF2B: "000101", tributo: "000060" }, steps: [], diagnostics: [] }
    };
    const matchedConfs = taxStudio.findTaxConflicts(taxRow, mockXRay);
    assert.equal(matchedConfs.length, 1, "findTaxConflicts deve vincular conflito ao tributo do item");

    const calcHtml = taxStudio.renderSimulationTableHtml([taxRow], "ALL", "ALL", mockXRay);
    assert.ok(calcHtml.includes("Colisao TIT 2601") && calcHtml.includes("taxstudio-conflict-badge-crit"), "Tabela de Calculos deve exibir badge Colisao TIT 2601");

    const memHtml = taxStudio.renderMemoryModalHtml(taxRow, mockXRay);
    assert.ok(memHtml.includes("Alerta de Colisao F2B / TIT") && memHtml.includes("000060"), "Modal de Memoria deve exibir alerta de colisao F2B/TIT");

    const memMd = taxStudio.buildMemoryMarkdown(taxRow, { branch: "01", routine: "MATXFIS" }, mockXRay);
    assert.ok(memMd.includes("Alerta de Colisao F2B / Risco TIT (2601 / CLCT10_UNQ)") && memMd.includes("CONFLICT_TIT_2601"), "Markdown de evidencia deve incluir bloco de colisao F2B/TIT");

    const simPayload = { context: { branch: "01", operationType: "S" }, summary: { totalTaxes: 100, totalMerchandise: 1000 }, items: [], taxes: [taxRow], xray: mockXRay };
    const repCfg = taxStudio.buildSimulationReportConfig(simPayload);
    assert.ok(repCfg.sections.some((s) => s.title.includes("Colisoes F2B / Risco TIT")), "Relatorio Consolidado deve incluir secao de Colisoes F2B / Risco TIT");

    const zipFiles = taxStudio.buildEvidencePackageFiles(simPayload);
    assert.ok(zipFiles["conflitos_f2b_tit.csv"] && zipFiles["conflitos_f2b_tit.csv"].includes("CONFLICT_TIT_2601"), "Pacote .ZIP deve incluir conflitos_f2b_tit.csv");
});
