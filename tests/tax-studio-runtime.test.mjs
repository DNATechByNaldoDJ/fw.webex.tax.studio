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

test("[CONTRACT] Constantes de eventos sincronizadas entre .th e JS", () => {
    const header = fs.readFileSync(path.join(rootDir, "include/fw.webex.tax.studio.th"), "utf8");
    assert.ok(header.includes(`"${taxStudio.EVT_REQUEST}"`), "EVT_REQUEST divergente do header .th");
    assert.ok(header.includes(`"${taxStudio.EVT_RESPONSE}"`), "EVT_RESPONSE divergente do header .th");
    assert.ok(header.includes(`"${taxStudio.ACT_HEALTH}"`), "ACT_HEALTH divergente do header .th");
});

test("[RUNTIME] Fluxo TWebChannel correlacionado por requestId (health)", async () => {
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
            listener(taxStudio.EVT_RESPONSE, JSON.stringify({
                requestId: req.requestId,
                action: req.action,
                ok: true,
                data: {
                    appId: "fw.webex.tax.studio",
                    version: "0.1.0-alpha.0",
                    status: "ready",
                    readOnlyMode: true,
                    environment: { company: "99", branch: "01", dataBase: "20261215", build: "20.3.2", rpoRelease: "12.1.2510" },
                    fiscalFunctions: [{ name: "MaFisIni", available: true }],
                    fiscalTables: [{ alias: "F2B", description: "Regras", exists: true }]
                },
                error: null
            }));
        }
    };

    const client = taxStudio.createClient(null, fakeBridge);
    const resp = await client.refreshHealth();

    assert.equal(sent.length, 1);
    assert.equal(sent[0].evt, taxStudio.EVT_REQUEST);
    assert.equal(resp.ok, true);
    assert.equal(resp.data.status, "ready");
    client.destroy();
    assert.equal(listener, null);
});

test("[SECURITY] renderTablesHtml escapa caracteres HTML maliciosos", () => {
    const html = taxStudio.renderTablesHtml([
        { alias: "F2B", description: '<img src=x onerror="alert(1)">', exists: true }
    ]);
    assert.equal(html.includes("<img"), false);
    assert.ok(html.includes("&lt;img"));
});
