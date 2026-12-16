(function (globalScope) {
    "use strict";

    var EVT_REQUEST = "TAX.STUDIO:REQUEST";
    var EVT_RESPONSE = "TAX.STUDIO:RESPONSE";
    var ACT_HEALTH = "health";
    var ACT_SIMULATE = "simulate";

    function getSafe() {
        if (globalScope.FWWebEx && globalScope.FWWebEx.Safe) {
            return globalScope.FWWebEx.Safe;
        }
        return {
            escHtml: function (val) {
                return String(val == null ? "" : val)
                    .replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;")
                    .replace(/"/g, "&quot;")
                    .replace(/'/g, "&#39;");
            }
        };
    }

    function resolveParticipantSource(opType, docType) {
        var op = String(opType || "S").trim().toUpperCase();
        var dt = String(docType || "N").trim().toUpperCase();
        var inverted = (dt === "D" || dt === "B");
        var useSupplier = (op === "E") ? !inverted : inverted;
        return {
            useSupplier: useSupplier,
            lookupCode: useSupplier ? "TAX_SA2" : "TAX_SA1",
            table: useSupplier ? "SA2" : "SA1",
            label: useSupplier ? "Fornecedor (SA2)" : "Cliente (SA1)"
        };
    }

    function fmtMoney(val) {
        var num = Number(val || 0);
        if (isNaN(num)) {
            num = 0;
        }
        return "R$ " + num.toFixed(2).replace(".", ",");
    }

    function fmtRate(val) {
        var num = Number(val || 0);
        if (isNaN(num)) {
            num = 0;
        }
        return num.toFixed(2).replace(".", ",") + "%";
    }

    function createRequestId() {
        if (globalScope.crypto && typeof globalScope.crypto.randomUUID === "function") {
            return globalScope.crypto.randomUUID();
        }
        return "tax-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    }

    function buildRequestPayload(action, params, requestId) {
        return {
            requestId: requestId || createRequestId(),
            action: String(action || "").trim().toLowerCase(),
            params: params && typeof params === "object" ? params : {}
        };
    }

    function parseResponseEnvelope(raw) {
        if (!raw) {
            return { ok: false, error: { code: "EMPTY_RESPONSE", message: "Resposta vazia do servidor." } };
        }
        if (typeof raw === "string") {
            try {
                return JSON.parse(raw);
            } catch (err) {
                return { ok: false, error: { code: "PARSE_ERROR", message: err.message || "Falha ao ler JSON." } };
            }
        }
        return raw;
    }

    function renderEnvHtml(data) {
        var safe = getSafe();
        var env = (data && data.environment) || {};
        return [
            '<ul class="taxstudio-list">',
            '<li><span>App</span><strong>' + safe.escHtml(data.appId || "") + ' v' + safe.escHtml(data.version || "") + '</strong></li>',
            '<li><span>Empresa / Filial</span><strong>' + safe.escHtml(env.company || "-") + ' / ' + safe.escHtml(env.branch || "-") + '</strong></li>',
            '<li><span>DataBase</span><strong>' + safe.escHtml(env.dataBase || "-") + '</strong></li>',
            '<li><span>Build</span><strong>' + safe.escHtml(env.build || "-") + '</strong></li>',
            '<li><span>RPO Release</span><strong>' + safe.escHtml(env.rpoRelease || "-") + '</strong></li>',
            '<li><span>Modo</span><strong class="taxstudio-pill-ok">' + (data.readOnlyMode ? "Read-Only Dry-Run" : "Desconhecido") + '</strong></li>',
            '</ul>'
        ].join("");
    }

    function renderFunctionsHtml(list) {
        var safe = getSafe();
        var items = Array.isArray(list) ? list : [];
        if (!items.length) {
            return '<span class="taxstudio-subtitle">Nenhuma fun&ccedil;&atilde;o verificada.</span>';
        }
        return '<ul class="taxstudio-list">' + items.map(function (fn) {
            var cls = fn.available ? "taxstudio-pill-ok" : "taxstudio-pill-miss";
            var label = fn.available ? "OK" : "AUSENTE";
            return '<li><span><code>' + safe.escHtml(fn.name) + '</code></span><span class="' + cls + '">' + label + '</span></li>';
        }).join("") + '</ul>';
    }

    function renderTablesHtml(list) {
        var safe = getSafe();
        var items = Array.isArray(list) ? list : [];
        if (!items.length) {
            return '<span class="taxstudio-subtitle">Nenhuma tabela verificada.</span>';
        }
        return '<ul class="taxstudio-list">' + items.map(function (tb) {
            var cls = tb.exists ? "taxstudio-pill-ok" : "taxstudio-pill-miss";
            var label = tb.exists ? "OK" : "AUSENTE";
            return '<li><span><code>' + safe.escHtml(tb.alias) + '</code> &middot; ' + safe.escHtml(tb.description) + '</span><span class="' + cls + '">' + label + '</span></li>';
        }).join("") + '</ul>';
    }

    function renderItemMatrixHtml(items, selectedItem) {
        var safe = getSafe();
        var list = Array.isArray(items) ? items : [];
        var sel = String(selectedItem || "ALL").trim().toUpperCase();
        if (!list.length) {
            return '<div class="taxstudio-subtitle">Nenhum item simulado ainda.</div>';
        }

        var rowsHtml = list.map(function (it) {
            var itKey = String(it.item || "").trim();
            var isSel = sel !== "ALL" && itKey.toUpperCase() === sel;
            var confList = Array.isArray(it.configuratorRules) ? it.configuratorRules : [];
            var legList = Array.isArray(it.legacyTaxes) ? it.legacyTaxes : [];
            var mode = String(it.originMode || "NONE").toUpperCase();
            var modeBadge = '<span class="badge taxstudio-badge">Sem Tributos</span>';
            if (mode === "BOTH") {
                modeBadge = '<span class="badge taxstudio-origin-both">F2B + TES</span>';
            } else if (mode === "CONFIGURATOR") {
                modeBadge = '<span class="badge taxstudio-origin-conf">Somente F2B</span>';
            } else if (mode === "LEGACY") {
                modeBadge = '<span class="badge taxstudio-origin-leg">Somente TES</span>';
            }

            var confBadges = confList.length
                ? confList.map(function (c) { return '<span class="badge taxstudio-origin-conf me-1">' + safe.escHtml(c) + '</span>'; }).join("") +
                  '<small class="taxstudio-subtitle">(' + safe.escHtml(fmtMoney(it.configuratorTotal)) + ')</small>'
                : '<span class="taxstudio-subtitle">&mdash;</span>';

            var legBadges = legList.length
                ? legList.map(function (c) { return '<span class="badge taxstudio-origin-leg me-1">' + safe.escHtml(c) + '</span>'; }).join("") +
                  '<small class="taxstudio-subtitle">(' + safe.escHtml(fmtMoney(it.legacyTotal)) + ')</small>'
                : '<span class="taxstudio-subtitle">&mdash;</span>';

            var prodInfo = '<strong>' + safe.escHtml(it.productCode || "-") + '</strong>';
            if (it.productDesc) {
                prodInfo += '<br><small class="taxstudio-subtitle">' + safe.escHtml(it.productDesc) + '</small>';
            }
            if (it.ncm) {
                prodInfo += ' <small class="taxstudio-subtitle">NCM ' + safe.escHtml(it.ncm) + '</small>';
            }

            var btnLbl = isSel ? "Limpar" : "Filtrar";
            var btnTarget = isSel ? "ALL" : itKey;

            return [
                '<tr class="' + (isSel ? "taxstudio-row-selected" : "") + '">',
                '<td class="text-center"><code>' + safe.escHtml(itKey) + '</code></td>',
                '<td>' + prodInfo + '</td>',
                '<td class="text-center"><code>' + safe.escHtml(it.tes || "-") + '</code>' + (it.cfop ? '<br><small class="taxstudio-subtitle">' + safe.escHtml(it.cfop) + '</small>' : '') + '</td>',
                '<td class="text-end">' + safe.escHtml(fmtMoney(it.total)) + '</td>',
                '<td>' + confBadges + '</td>',
                '<td>' + legBadges + '</td>',
                '<td class="text-center">' + modeBadge + '</td>',
                '<td class="text-end"><strong>' + safe.escHtml(fmtRate(it.effectiveRate)) + '</strong></td>',
                '<td class="text-end text-nowrap"><button type="button" class="btn btn-sm taxstudio-filter-btn py-0 px-2 me-1' + (isSel ? " active" : "") + '" data-item-matrix-filter="' + safe.escHtml(btnTarget) + '">' + btnLbl + '</button><button type="button" class="btn btn-sm taxstudio-filter-btn py-0 px-2" data-item-matrix-xray="' + safe.escHtml(itKey) + '">Raio-X</button></td>',
                '</tr>'
            ].join("");
        }).join("");

        return [
            '<div class="table-responsive">',
            '<table class="table table-sm table-hover mb-0 taxstudio-table align-middle">',
            '<thead><tr>',
            '<th class="text-center">Item</th><th>Produto / NCM</th><th class="text-center">TES / CFOP</th>',
            '<th class="text-end">Mercadoria</th><th>Configurador (F2B)</th><th>Legado (TES)</th>',
            '<th class="text-center">Motor</th><th class="text-end">Carga</th><th></th>',
            '</tr></thead>',
            '<tbody>' + rowsHtml + '</tbody>',
            '</table></div>'
        ].join("");
    }

    function renderSimulationTableHtml(taxes, originFilter, itemFilter) {
        var safe = getSafe();
        var oFilter = String(originFilter || "ALL").toUpperCase();
        var iFilter = String(itemFilter || "ALL").trim().toUpperCase();
        var list = Array.isArray(taxes) ? taxes : [];
        var matchCount = 0;

        var rowsHtml = list.map(function (row, idx) {
            if (oFilter !== "ALL" && String(row.origin || "").toUpperCase() !== oFilter) {
                return "";
            }
            var rowItem = String(row.item || "").trim().toUpperCase();
            if (iFilter !== "ALL" && rowItem !== iFilter) {
                return "";
            }
            matchCount += 1;
            var isConf = String(row.origin || "").toUpperCase() === "CONFIGURATOR";
            var badgeCls = isConf ? "taxstudio-origin-conf" : "taxstudio-origin-leg";
            var badgeTxt = isConf ? "Configurador" : "Legado TES";

            var itemCell = '<code>' + safe.escHtml(row.item || "-") + '</code>';
            if (row.productCode) {
                itemCell += ' <strong>' + safe.escHtml(row.productCode) + '</strong>';
            }
            var subParts = [];
            if (row.tes) { subParts.push("TES " + row.tes); }
            if (row.cfop) { subParts.push("CFOP " + row.cfop); }
            if (row.ncm) { subParts.push("NCM " + row.ncm); }
            if (subParts.length) {
                itemCell += '<br><small class="taxstudio-subtitle">' + safe.escHtml(subParts.join(" | ")) + '</small>';
            }

            return [
                '<tr>',
                '<td><span class="badge ' + badgeCls + '">' + badgeTxt + '</span></td>',
                '<td>' + itemCell + '</td>',
                '<td><strong>' + safe.escHtml(row.code || "") + '</strong></td>',
                '<td>' + safe.escHtml(row.description || "") + '</td>',
                '<td class="text-end">' + safe.escHtml(fmtMoney(row.base)) + '</td>',
                '<td class="text-end">' + safe.escHtml(fmtRate(row.rate)) + '</td>',
                '<td class="text-end"><strong>' + safe.escHtml(fmtMoney(row.value)) + '</strong></td>',
                '<td class="text-nowrap text-end">',
                '<button type="button" class="btn btn-sm taxstudio-filter-btn py-0 px-2" data-tax-mem-idx="' + idx + '">Mem&oacute;ria</button>',
                '</td>',
                '</tr>'
            ].join("");
        }).join("");

        if (!matchCount) {
            return '<div class="taxstudio-subtitle">Nenhum tributo calculado para o filtro selecionado.</div>';
        }

        return [
            '<div class="table-responsive">',
            '<table class="table table-sm table-hover mb-0 taxstudio-table align-middle">',
            '<thead><tr>',
            '<th>Origem</th><th>Item / Produto / TES / CFOP</th><th>Tributo / Regra</th><th>Descri&ccedil;&atilde;o</th>',
            '<th class="text-end">Base</th><th class="text-end">Al&iacute;quota</th>',
            '<th class="text-end">Valor</th><th class="text-end">Auditoria</th>',
            '</tr></thead>',
            '<tbody>' + rowsHtml + '</tbody>',
            '</table></div>'
        ].join("");
    }

    function renderMemoryModalHtml(taxRow) {
        var safe = getSafe();
        var mem = (taxRow && taxRow.memory) || {};
        var keys = mem.keys || {};
        var steps = Array.isArray(mem.steps) ? mem.steps : [];
        var diags = Array.isArray(mem.diagnostics) ? mem.diagnostics : [];
        var isConf = String((taxRow && taxRow.origin) || "").toUpperCase() === "CONFIGURATOR";
        var badgeCls = isConf ? "taxstudio-origin-conf" : "taxstudio-origin-leg";
        var badgeTxt = isConf ? "Configurador (F2B)" : "Legado (TES / SF4)";

        var keyBadges = Object.keys(keys).filter(function (k) { return keys[k]; }).map(function (k) {
            return '<span class="badge taxstudio-badge me-1 mb-1">' + safe.escHtml(k) + ': <strong>' + safe.escHtml(keys[k]) + '</strong></span>';
        }).join("");

        var tree = Array.isArray(mem.formulaTree) ? mem.formulaTree : [];
        var casc = mem.cascade || {};
        var treeHtml = tree.length
            ? '<div class="mb-3"><div class="taxstudio-subtitle mb-1">&Aacute;rvore de F&oacute;rmulas (CIN / F27 / F28)</div><ul class="taxstudio-list">' +
              tree.map(function (nd) {
                  return '<li><span><strong>' + safe.escHtml(nd.role || "") + '</strong> <code>' + safe.escHtml(nd.code || "") + '</code> &middot; <code>' + safe.escHtml(nd.formula || "") + '</code></span><strong>' + safe.escHtml(nd.resolved || "") + '</strong></li>';
              }).join("") +
              '</ul></div>'
            : '';
        var cascBadge = casc.hasCascade
            ? '<div class="alert alert-warning py-1 px-2 mb-3"><strong>Efeito Cascata / Base:</strong> ' + safe.escHtml(casc.summary || "") + '</div>'
            : '';
        var diagHtml = diags.length
            ? '<div class="mb-3"><div class="taxstudio-subtitle mb-1">Diagn&oacute;stico &amp; Rastreabilidade</div><ul class="taxstudio-diag-list">' +
              diags.map(function (d) { return '<li>' + safe.escHtml(d) + '</li>'; }).join("") +
              '</ul></div>'
            : '';

        var stepsHtml = steps.map(function (st) {
            return [
                '<tr>',
                '<td class="text-center">' + safe.escHtml(st.step) + '</td>',
                '<td>' + safe.escHtml(st.label || "") + '</td>',
                '<td><code>' + safe.escHtml(st.ref || "") + '</code></td>',
                '<td class="text-end"><strong>' + safe.escHtml(st.value || "") + '</strong></td>',
                '</tr>'
            ].join("");
        }).join("");

        return [
            '<div class="mb-2 d-flex flex-wrap align-items-center gap-2">',
            '<span class="badge ' + badgeCls + '">' + badgeTxt + '</span>',
            '<strong>' + safe.escHtml((taxRow && taxRow.code) || "") + '</strong>',
            '<span class="taxstudio-subtitle">' + safe.escHtml(mem.ruleDescription || (taxRow && taxRow.description) || "") + '</span>',
            '</div>',
            keyBadges ? '<div class="mb-3">' + keyBadges + '</div>' : '',
            cascBadge,
            treeHtml,
            diagHtml,
            '<div class="row g-2 mb-3">',
            '<div class="col-12 col-md-6"><div class="taxstudio-subtitle mb-1">F&oacute;rmula Simb&oacute;lica</div><div class="taxstudio-formula-box">' + safe.escHtml(mem.symbolicFormula || "-") + '</div></div>',
            '<div class="col-12 col-md-6"><div class="taxstudio-subtitle mb-1">F&oacute;rmula Resolvida</div><div class="taxstudio-formula-box">' + safe.escHtml(mem.resolvedFormula || "-") + '</div></div>',
            '</div>',
            '<div class="table-responsive">',
            '<table class="table table-sm mb-0 taxstudio-table">',
            '<thead><tr><th class="text-center">#</th><th>Componente</th><th>Origem / Ref.</th><th class="text-end">Valor</th></tr></thead>',
            '<tbody>' + (stepsHtml || '<tr><td colspan="4" class="taxstudio-subtitle">Sem etapas detalhadas.</td></tr>') + '</tbody>',
            '</table></div>'
        ].join("");
    }

    function buildMemoryMarkdown(taxRow, ctx) {
        var mem = (taxRow && taxRow.memory) || {};
        var keys = mem.keys || {};
        var steps = Array.isArray(mem.steps) ? mem.steps : [];
        var diags = Array.isArray(mem.diagnostics) ? mem.diagnostics : [];
        var lines = [
            "### Memoria de Calculo - " + (taxRow.code || "") + " (" + (taxRow.origin || "") + ")",
            "- **Filial / Rotina:** " + ((ctx && ctx.branch) || "-") + " / " + ((ctx && ctx.routine) || "MATXFIS"),
            "- **Item / Produto:** " + (taxRow.item || "-") + " / " + (taxRow.productCode || "-") + (taxRow.tes ? " (TES " + taxRow.tes + ")" : "") + (taxRow.cfop ? " (CFOP " + taxRow.cfop + ")" : ""),
            "- **Regra / Descricao:** " + (mem.ruleDescription || taxRow.description || "-"),
            "- **Formula Simbolica:** `" + (mem.symbolicFormula || "-") + "`",
            "- **Formula Resolvida:** `" + (mem.resolvedFormula || "-") + "`"
        ];
        var keyList = Object.keys(keys).filter(function (k) { return keys[k]; }).map(function (k) { return k + "=" + keys[k]; });
        if (keyList.length) {
            lines.push("- **Chaves:** " + keyList.join(" | "));
        }
        if (diags.length) {
            lines.push("", "#### Diagnostico");
            diags.forEach(function (d) { lines.push("- " + d); });
        }
        lines.push("", "| # | Componente | Origem / Ref. | Valor |", "| :-: | :--- | :--- | ---: |");
        steps.forEach(function (st) {
            lines.push("| " + st.step + " | " + (st.label || "") + " | `" + (st.ref || "") + "` | **" + (st.value || "") + "** |");
        });
        return lines.join("\n");
    }


    function renderGateBadge(gate) {
        var safe = getSafe();
        if (!gate) { return '<span class="taxstudio-gate-any">&mdash;</span>'; }
        var st = String(gate.state || "ANY").toUpperCase();
        var code = gate.code ? String(gate.code) : "-";
        var title = gate.detail ? ' title="' + safe.escHtml(gate.detail) + '"' : '';
        if (st === "OK") {
            return '<span class="taxstudio-gate-ok"' + title + '>&#10003; ' + safe.escHtml(code) + '</span>';
        }
        if (st === "FAIL") {
            return '<span class="taxstudio-gate-fail"' + title + '>&#10007; ' + safe.escHtml(code) + '</span>';
        }
        return '<span class="taxstudio-gate-any"' + title + '>' + safe.escHtml(code) + '</span>';
    }

    function renderXRayTableHtml(rows, statusFilter, itemFilter, queryText) {
        var safe = getSafe();
        var sFilter = String(statusFilter || "ALL").toUpperCase();
        var iFilter = String(itemFilter || "ALL").trim().toUpperCase();
        var q = String(queryText || "").trim().toLowerCase();
        var list = Array.isArray(rows) ? rows : [];
        var matchCount = 0;

        var rowsHtml = list.map(function (row) {
            var st = String(row.status || "NO_MATCH").toUpperCase();
            if (sFilter !== "ALL" && st !== sFilter) { return ""; }
            var rItem = String(row.item || "").trim().toUpperCase();
            if (iFilter !== "ALL" && rItem !== iFilter) { return ""; }
            if (q) {
                var hay = [row.ruleCode, row.ruleDesc, row.tribCode, row.productCode, row.reason].join(" ").toLowerCase();
                if (hay.indexOf(q) === -1) { return ""; }
            }
            matchCount += 1;
            var badgeCls = st === "MATCH" ? "taxstudio-xray-match" : (st === "PARTIAL" ? "taxstudio-xray-partial" : "taxstudio-xray-nomatch");
            var badgeTxt = st === "MATCH" ? "Match" : (st === "PARTIAL" ? "Parcial" : "No-Match");
            var g = row.gates || {};

            return [
                '<tr>',
                '<td><span class="badge ' + badgeCls + '">' + badgeTxt + '</span></td>',
                '<td><code>' + safe.escHtml(row.item || "-") + '</code> <strong>' + safe.escHtml(row.productCode || "") + '</strong></td>',
                '<td><strong>' + safe.escHtml(row.ruleCode || "") + '</strong>' +
                    (row.tribCode ? ' <small class="taxstudio-subtitle">(' + safe.escHtml(row.tribCode) + ')</small>' : '') +
                    (row.ruleDesc ? '<br><small class="taxstudio-subtitle">' + safe.escHtml(row.ruleDesc) + '</small>' : '') + '</td>',
                '<td class="text-nowrap">' + renderGateBadge(g.vigencia) + '</td>',
                '<td class="text-nowrap">' + renderGateBadge(g.origemDest) + '</td>',
                '<td class="text-nowrap">' + renderGateBadge(g.participante) + '</td>',
                '<td class="text-nowrap">' + renderGateBadge(g.produto) + '</td>',
                '<td class="text-nowrap">' + renderGateBadge(g.operacao) + '</td>',
                '<td><small>' + safe.escHtml(row.reason || "") + '</small></td>',
                '</tr>'
            ].join("");
        }).join("");

        if (!matchCount) {
            return '<div class="taxstudio-subtitle">Nenhuma regra F2B encontrada para o filtro selecionado.</div>';
        }

        return [
            '<div class="table-responsive">',
            '<table class="table table-sm table-hover mb-0 taxstudio-table align-middle">',
            '<thead><tr>',
            '<th>Sem&aacute;foro</th><th>Item / Produto</th><th>Regra F2B</th>',
            '<th>Vig&ecirc;ncia</th><th>UF (F21)</th><th>Part. (F22)</th>',
            '<th>Prod. (F24)</th><th>Oper. (F23)</th><th>Motivo / Diagn&oacute;stico</th>',
            '</tr></thead>',
            '<tbody>' + rowsHtml + '</tbody>',
            '</table></div>'
        ].join("");
    }


    function fmtSignedMoney(val) {
        var num = Number(val || 0);
        if (isNaN(num)) { num = 0; }
        var sign = num > 0 ? "+" : (num < 0 ? "-" : "");
        return sign + "R$ " + Math.abs(num).toFixed(2).replace(".", ",");
    }

    function fmtSignedRate(val) {
        var num = Number(val || 0);
        if (isNaN(num)) { num = 0; }
        var sign = num > 0 ? "+" : (num < 0 ? "-" : "");
        return sign + Math.abs(num).toFixed(2).replace(".", ",") + " p.p.";
    }

    function computeScenarioDiff(scenA, scenB) {
        var sumA = (scenA && scenA.summary) || {};
        var sumB = (scenB && scenB.summary) || {};
        var taxesA = (scenA && Array.isArray(scenA.taxes)) ? scenA.taxes : [];
        var taxesB = (scenB && Array.isArray(scenB.taxes)) ? scenB.taxes : [];
        var mapA = {};
        var mapB = {};
        var keys = [];

        function makeKey(r) {
            return [String(r.origin || "").toUpperCase(), String(r.item || "").toUpperCase(), String(r.code || "").toUpperCase()].join("|");
        }

        taxesA.forEach(function (r) {
            var k = makeKey(r);
            if (!mapA[k]) { mapA[k] = r; keys.push(k); }
        });
        taxesB.forEach(function (r) {
            var k = makeKey(r);
            if (!mapB[k]) {
                mapB[k] = r;
                if (!mapA[k]) { keys.push(k); }
            }
        });

        var added = 0, removed = 0, changed = 0, unchanged = 0;
        var rows = keys.map(function (k) {
            var a = mapA[k] || null;
            var b = mapB[k] || null;
            var baseA = a ? Number(a.base || 0) : 0;
            var rateA = a ? Number(a.rate || 0) : 0;
            var valA = a ? Number(a.value || 0) : 0;
            var baseB = b ? Number(b.base || 0) : 0;
            var rateB = b ? Number(b.rate || 0) : 0;
            var valB = b ? Number(b.value || 0) : 0;
            var delta = Math.round((valB - valA) * 100) / 100;
            var st = "UNCHANGED";
            if (!a) { st = "ADDED"; added += 1; }
            else if (!b) { st = "REMOVED"; removed += 1; }
            else if (baseA !== baseB || rateA !== rateB || valA !== valB) { st = "CHANGED"; changed += 1; }
            else { unchanged += 1; }
            var ref = b || a || {};
            return {
                status: st,
                origin: ref.origin || "",
                item: ref.item || "",
                productCode: ref.productCode || "",
                code: ref.code || "",
                description: ref.description || "",
                baseA: baseA, rateA: rateA, valueA: valA,
                baseB: baseB, rateB: rateB, valueB: valB,
                deltaValue: delta
            };
        });

        return {
            summary: {
                deltaMerchandise: Math.round((Number(sumB.merchandiseTotal || 0) - Number(sumA.merchandiseTotal || 0)) * 100) / 100,
                deltaLegacy: Math.round((Number(sumB.legacyTaxTotal || 0) - Number(sumA.legacyTaxTotal || 0)) * 100) / 100,
                deltaConfigurator: Math.round((Number(sumB.configuratorTaxTotal || 0) - Number(sumA.configuratorTaxTotal || 0)) * 100) / 100,
                deltaTotalTaxes: Math.round((Number(sumB.totalTaxes || 0) - Number(sumA.totalTaxes || 0)) * 100) / 100,
                deltaEffectiveRate: Math.round((Number(sumB.effectiveRate || 0) - Number(sumA.effectiveRate || 0)) * 100) / 100,
                added: added, removed: removed, changed: changed, unchanged: unchanged
            },
            rows: rows
        };
    }

    function renderCompareTableHtml(diffData, statusFilter) {
        var safe = getSafe();
        var sFilter = String(statusFilter || "ALL").toUpperCase();
        var list = (diffData && Array.isArray(diffData.rows)) ? diffData.rows : [];
        var filtered = list.filter(function (r) {
            return sFilter === "ALL" || String(r.status || "").toUpperCase() === sFilter;
        });

        if (!filtered.length) {
            return '<div class="taxstudio-subtitle">Nenhuma diferen&ccedil;a encontrada para o filtro selecionado.</div>';
        }

        var rowsHtml = filtered.map(function (r) {
            var st = String(r.status || "UNCHANGED").toUpperCase();
            var stBadge = '<span class="badge taxstudio-badge">Igual</span>';
            if (st === "ADDED") { stBadge = '<span class="badge taxstudio-diff-added">Novo</span>'; }
            else if (st === "REMOVED") { stBadge = '<span class="badge taxstudio-diff-removed">Removido</span>'; }
            else if (st === "CHANGED") { stBadge = '<span class="badge taxstudio-diff-changed">Alterado</span>'; }

            var isConf = String(r.origin || "").toUpperCase() === "CONFIGURATOR";
            var origBadge = '<span class="badge ' + (isConf ? "taxstudio-origin-conf" : "taxstudio-origin-leg") + '">' + (isConf ? "Configurador" : "Legado TES") + '</span>';
            var deltaCls = r.deltaValue > 0 ? "taxstudio-delta-pos" : (r.deltaValue < 0 ? "taxstudio-delta-neg" : "taxstudio-subtitle");

            return [
                '<tr>',
                '<td>' + stBadge + '</td>',
                '<td>' + origBadge + '</td>',
                '<td><code>' + safe.escHtml(r.item || "-") + '</code> <strong>' + safe.escHtml(r.productCode || "") + '</strong></td>',
                '<td><strong>' + safe.escHtml(r.code || "") + '</strong><br><small class="taxstudio-subtitle">' + safe.escHtml(r.description || "") + '</small></td>',
                '<td class="text-end">' + safe.escHtml(fmtMoney(r.baseA)) + ' &rarr; ' + safe.escHtml(fmtMoney(r.baseB)) + '</td>',
                '<td class="text-end">' + safe.escHtml(fmtRate(r.rateA)) + ' &rarr; ' + safe.escHtml(fmtRate(r.rateB)) + '</td>',
                '<td class="text-end">' + safe.escHtml(fmtMoney(r.valueA)) + '</td>',
                '<td class="text-end">' + safe.escHtml(fmtMoney(r.valueB)) + '</td>',
                '<td class="text-end"><span class="' + deltaCls + '">' + safe.escHtml(fmtSignedMoney(r.deltaValue)) + '</span></td>',
                '</tr>'
            ].join("");
        }).join("");

        return [
            '<div class="table-responsive">',
            '<table class="table table-sm table-hover mb-0 taxstudio-table align-middle">',
            '<thead><tr>',
            '<th>Status</th><th>Origem</th><th>Item / Produto</th><th>Tributo / Regra</th>',
            '<th class="text-end">Base (A &rarr; B)</th><th class="text-end">Al&iacute;q. (A &rarr; B)</th>',
            '<th class="text-end">Valor A</th><th class="text-end">Valor B</th><th class="text-end">&Delta; Valor</th>',
            '</tr></thead>',
            '<tbody>' + rowsHtml + '</tbody>',
            '</table></div>'
        ].join("");
    }

    function buildCompareMarkdown(diffData, labelA, labelB) {
        var sum = (diffData && diffData.summary) || {};
        var rows = (diffData && Array.isArray(diffData.rows)) ? diffData.rows : [];
        var lines = [
            "### Comparador Diff Tributario",
            "- **Cenario A (Base):** " + (labelA || "-"),
            "- **Cenario B (Comparado):** " + (labelB || "-"),
            "- **Delta Mercadoria:** " + fmtSignedMoney(sum.deltaMerchandise) + " | **Delta Legado TES:** " + fmtSignedMoney(sum.deltaLegacy) + " | **Delta Configurador F2B:** " + fmtSignedMoney(sum.deltaConfigurator) + " | **Delta Carga:** " + fmtSignedRate(sum.deltaEffectiveRate),
            "",
            "| Status | Origem | Item / Produto | Tributo | Valor A | Valor B | Delta |",
            "| :--- | :--- | :--- | :--- | ---: | ---: | ---: |"
        ];
        rows.forEach(function (r) {
            lines.push("| " + r.status + " | " + r.origin + " | " + (r.item || "-") + " " + (r.productCode || "") + " | " + (r.code || "") + " | " + fmtMoney(r.valueA) + " | " + fmtMoney(r.valueB) + " | **" + fmtSignedMoney(r.deltaValue) + "** |");
        });
        return lines.join("\n");
    }

    function createClient(doc, bridge) {
        var pending = new Map();
        var unsubscribe = null;
        var lastSimData = null;
        var lastMemoryRow = null;
        var activeOriginFilter = "ALL";
        var activeItemFilter = "ALL";
        var activeXRayStatus = "ALL";
        var activeXRayItem = "ALL";
        var activeXRayQuery = "";
        var snapshots = [];
        var compareIdxA = -1;
        var compareIdxB = -1;
        var activeCompareFilter = "ALL";
        var lastDiffData = null;

        function updateMsgBadge() {
            if (!doc) { return; }
            var cntEl = doc.getElementById("taxstudio-msgcenter-count");
            if (!cntEl) { return; }
            var mc = globalScope.FWWebEx && globalScope.FWWebEx.MessageCenter;
            if (mc && typeof mc.getMessages === "function") {
                var msgs = mc.getMessages() || [];
                cntEl.textContent = String(msgs.length);
            }
        }

        var lastSuccessAt = 0;

        function pushCenterMessage(level, message, openDrawer) {
            var fw = globalScope.FWWebEx || {};
            var lvl = String(level || "info").toLowerCase();
            var txt = txt;
            if (lvl === "success") {
                lastSuccessAt = Date.now();
            }
            if (lvl === "error" && txt.indexOf("FWWEBEX_FORMVIEW_SUBMIT_RESULT") !== -1 && lastSuccessAt > 0 && (Date.now() - lastSuccessAt) < 8000) {
                return;
            }
            if (fw.FormView && typeof fw.FormView.showFeedback === "function") {
                fw.FormView.showFeedback("taxstudio-root", txt, lvl, {
                    source: "WebExTaxStudio",
                    openMessageCenter: !!openDrawer
                });
            } else if (fw.MessageCenter && typeof fw.MessageCenter.push === "function") {
                var rec = fw.MessageCenter.push({
                    type: lvl,
                    message: txt,
                    source: "WebExTaxStudio"
                });
                if (openDrawer && rec && typeof fw.MessageCenter.open === "function") {
                    fw.MessageCenter.open(rec.id);
                }
            }
            updateMsgBadge();
        }

        function openMemoryModal(idx) {
            if (!doc || !lastSimData || !Array.isArray(lastSimData.taxes)) { return; }
            var row = lastSimData.taxes[Number(idx)];
            if (!row) { return; }
            lastMemoryRow = row;
            var modal = doc.getElementById("taxstudio-memory-modal");
            var titleEl = doc.getElementById("taxstudio-memory-title");
            var bodyEl = doc.getElementById("taxstudio-memory-body");
            if (titleEl) {
                titleEl.textContent = "Mem\u00f3ria de C\u00e1lculo - " + (row.code || "") + (row.item ? " (Item " + row.item + ")" : "");
            }
            if (bodyEl) {
                bodyEl.innerHTML = renderMemoryModalHtml(row);
            }
            if (modal) {
                modal.classList.remove("d-none");
                var fw = globalScope.FWWebEx || {};
                var dialogEl = modal.querySelector ? modal.querySelector(".taxstudio-modal-dialog") : null;
                var headerEl = doc.getElementById("taxstudio-memory-header");
                if (dialogEl && headerEl && !dialogEl.__taxDragBound && fw.Modal && typeof fw.Modal.bindDrag === "function") {
                    fw.Modal.bindDrag(headerEl, dialogEl);
                    dialogEl.__taxDragBound = true;
                }
            }
        }

        function toggleMemoryExpand() {
            if (!doc) { return; }
            var modal = doc.getElementById("taxstudio-memory-modal");
            var dialogEl = modal && modal.querySelector ? modal.querySelector(".taxstudio-modal-dialog") : null;
            if (!dialogEl) { return; }
            var fw = globalScope.FWWebEx || {};
            if (fw.Modal && typeof fw.Modal.toggleExpand === "function") {
                fw.Modal.toggleExpand(dialogEl);
            } else {
                dialogEl.classList.toggle("modal-fullscreen");
            }
        }

        function openSimulationReport() {
            if (!lastSimData || !Array.isArray(lastSimData.taxes) || !lastSimData.taxes.length) {
                pushCenterMessage("warning", "Execute uma simulacao antes de gerar o relatorio.", true);
                return;
            }
            var fw = globalScope.FWWebEx || {};
            if (fw.Report && typeof fw.Report.openQuickReport === "function") {
                var rows = lastSimData.taxes.map(function (t) {
                    return {
                        origem: t.origin === "CONFIGURATOR" ? "Configurador (F2B)" : "Legado (TES)",
                        item: t.item || "",
                        produto: t.productCode || "",
                        codigo: t.code || "",
                        descricao: t.description || "",
                        base: Number(t.base || 0),
                        aliquota: Number(t.rate || 0),
                        valor: Number(t.value || 0)
                    };
                });
                fw.Report.openQuickReport({
                    title: "WebExTaxStudio - Simulacao Tributaria",
                    subtitle: "Dry-Run Read-Only | Filial " + ((lastSimData.context && lastSimData.context.branch) || "-"),
                    columns: [
                        { field: "origem", title: "Origem" },
                        { field: "item", title: "Item" },
                        { field: "produto", title: "Produto" },
                        { field: "codigo", title: "Tributo" },
                        { field: "descricao", title: "Descricao" },
                        { field: "base", title: "Base", type: "N" },
                        { field: "aliquota", title: "Aliq (%)", type: "N" },
                        { field: "valor", title: "Valor (R$)", type: "N" }
                    ],
                    rows: rows
                });
            } else {
                pushCenterMessage("info", "WebExReport indisponivel no momento; utilize Copiar Evidencia (Markdown).", true);
            }
        }

        function openCompareReport() {
            var snapA = findSnapshot(compareIdA);
            var snapB = findSnapshot(compareIdB);
            if (!snapA || !snapB) {
                pushCenterMessage("warning", "Selecione dois cenarios antes de gerar o relatorio Diff.", true);
                return;
            }
            var diff = computeScenarioDiff(snapA, snapB);
            var fw = globalScope.FWWebEx || {};
            if (fw.Report && typeof fw.Report.openQuickReport === "function") {
                var rows = (diff.rows || []).map(function (r) {
                    return {
                        status: r.status || "",
                        origem: r.origin || "",
                        item: r.item || "",
                        codigo: r.code || "",
                        valorA: Number(r.valueA || 0),
                        valorB: Number(r.valueB || 0),
                        delta: Number(r.deltaValue || 0)
                    };
                });
                fw.Report.openQuickReport({
                    title: "WebExTaxStudio - Comparador Diff de Cenarios",
                    subtitle: (snapA.label || "Cenario A") + " vs. " + (snapB.label || "Cenario B"),
                    columns: [
                        { field: "status", title: "Status" },
                        { field: "origem", title: "Origem" },
                        { field: "item", title: "Item" },
                        { field: "codigo", title: "Tributo" },
                        { field: "valorA", title: "Valor A (R$)", type: "N" },
                        { field: "valorB", title: "Valor B (R$)", type: "N" },
                        { field: "delta", title: "Delta (R$)", type: "N" }
                    ],
                    rows: rows
                });
            } else {
                copyCurrentDiff();
            }
        }

        function closeMemoryModal() {
            if (!doc) { return; }
            var modal = doc.getElementById("taxstudio-memory-modal");
            if (modal) {
                modal.classList.add("d-none");
            }
        }

        function copyCurrentMemory() {
            if (!lastMemoryRow) { return; }
            var md = buildMemoryMarkdown(lastMemoryRow, lastSimData && lastSimData.context);
            if (globalScope.navigator && globalScope.navigator.clipboard && typeof globalScope.navigator.clipboard.writeText === "function") {
                globalScope.navigator.clipboard.writeText(md);
            }
            pushCenterMessage("success", "Memoria de calculo (" + (lastMemoryRow.code || "") + ") copiada em Markdown.", false);
        }

        function openMessageCenter() {
            var fw = globalScope.FWWebEx || {};
            if (fw.MessageCenter && typeof fw.MessageCenter.open === "function") {
                fw.MessageCenter.open(null);
            } else {
                pushCenterMessage("info", "Central de Mensagens ativa no WebExTaxStudio.", true);
            }
            updateMsgBadge();
        }

        function syncActiveBranchUI(branchCode) {
            if (!doc || !branchCode || branchCode === "*") {
                return;
            }
            var br = String(branchCode).trim();
            var inp = doc.getElementById("tax-inp-branch") || doc.querySelector('[data-fwwebex-fv-field="T_FILIAL"]');
            if (inp) { inp.value = br; }
            var badgeBr = doc.getElementById("taxstudio-badge-branch");
            if (badgeBr) { badgeBr.textContent = "Filial Ativa: " + br; }
            var simSt = doc.getElementById("tax-sim-status");
            if (simSt) { simSt.textContent = "Filial alterada para " + br + " (F3 atualizado)."; }
            pushCenterMessage("info", "Filial ativa alterada para " + br + " (consultas F3 atualizadas).", false);
        }

        function onAdvplMessage(eventType, rawContent) {
            var evtUp = String(eventType || "").toUpperCase();
            if (evtUp !== EVT_RESPONSE) {
                var maybeEvt = parseResponseEnvelope(rawContent);
                if (maybeEvt && maybeEvt.ok && maybeEvt.activeBranch && maybeEvt.activeBranch !== "*") {
                    syncActiveBranchUI(maybeEvt.activeBranch);
                    refreshHealth();
                }
                if (maybeEvt && maybeEvt.ok && maybeEvt.taxSimulation) {
                    renderSimulation({ ok: true, data: maybeEvt.taxSimulation });
                }
                updateMsgBadge();
                return;
            }
            var envelope = parseResponseEnvelope(rawContent);
            var reqId = envelope && envelope.requestId;
            if (reqId && pending.has(reqId)) {
                var resolver = pending.get(reqId);
                pending.delete(reqId);
                resolver(envelope);
            }
        }

        function attachBridge() {
            if (!bridge || typeof bridge.onAdvplToJs !== "function") {
                return;
            }
            unsubscribe = bridge.onAdvplToJs(onAdvplMessage);
        }

        function send(action, params) {
            var payload = buildRequestPayload(action, params);
            return new Promise(function (resolve) {
                if (!bridge || typeof bridge.send !== "function") {
                    resolve({
                        requestId: payload.requestId,
                        action: payload.action,
                        ok: false,
                        error: { code: "NO_BRIDGE", message: "FWWebEx.TWebChannel indisponivel." }
                    });
                    return;
                }
                pending.set(payload.requestId, resolve);
                bridge.send(EVT_REQUEST, JSON.stringify(payload));
            });
        }

        function setInputDefault(id, val) {
            if (!doc || !val) {
                return;
            }
            var el = doc.getElementById(id);
            if (el && !el.value) {
                el.value = val;
            }
        }

        function renderHealth(envelope) {
            if (!doc) {
                return;
            }
            var safe = getSafe();
            var badge = doc.getElementById("taxstudio-badge-status");
            var envBody = doc.getElementById("taxstudio-env-body");
            var funcBody = doc.getElementById("taxstudio-func-body");
            var tabBody = doc.getElementById("taxstudio-tables-body");

            if (!envelope || !envelope.ok || !envelope.data) {
                var msg = (envelope && envelope.error && envelope.error.message) || "Erro ao consultar ambiente.";
                if (badge) {
                    badge.dataset.state = "error";
                    badge.textContent = "Erro no Diagn\u00f3stico";
                }
                if (envBody) {
                    envBody.innerHTML = '<div class="text-danger">' + safe.escHtml(msg) + '</div>';
                }
                pushCenterMessage("error", msg, false);
                return;
            }

            var data = envelope.data;
            if (badge) {
                badge.dataset.state = data.status === "ready" ? "ready" : "degraded";
                badge.textContent = data.status === "ready" ? "Ambiente Pronto (Read-Only)" : "Ambiente Parcial";
            }
            if (envBody) {
                envBody.innerHTML = renderEnvHtml(data);
            }
            if (funcBody) {
                funcBody.innerHTML = renderFunctionsHtml(data.fiscalFunctions);
            }
            if (tabBody) {
                tabBody.innerHTML = renderTablesHtml(data.fiscalTables);
            }
            if (data.environment) {
                if (data.environment.branch) {
                    var brInp = doc.getElementById("tax-inp-branch");
                    if (brInp) { brInp.value = data.environment.branch; }
                    var badgeBr = doc.getElementById("taxstudio-badge-branch");
                    if (badgeBr) { badgeBr.textContent = "Filial Ativa: " + data.environment.branch; }
                }
                setInputDefault("tax-inp-date", data.environment.dataBase);
                pushCenterMessage("info", "WebExTaxStudio pronto (Filial " + (data.environment.branch || "-") + " | Release " + (data.environment.rpoRelease || "-") + ").", false);
            }
        }

        function refreshResultsView() {
            if (!doc || !lastSimData) { return; }
            var matrixEl = doc.getElementById("tax-sim-items-matrix");
            var resEl = doc.getElementById("tax-sim-results");
            var selEl = doc.getElementById("tax-sim-item-filter");
            if (matrixEl) {
                matrixEl.innerHTML = renderItemMatrixHtml(lastSimData.items, activeItemFilter);
            }
            if (resEl) {
                resEl.innerHTML = renderSimulationTableHtml(lastSimData.taxes, activeOriginFilter, activeItemFilter);
            }
            if (selEl && selEl.value !== activeItemFilter) {
                selEl.value = activeItemFilter;
            }
        }

        function refreshXRayView() {
            if (!doc || !lastSimData || !lastSimData.xray) { return; }
            var xr = lastSimData.xray;
            var sum = xr.summary || {};
            var elR = doc.getElementById("tax-xray-kpi-rules");
            var elM = doc.getElementById("tax-xray-kpi-match");
            var elN = doc.getElementById("tax-xray-kpi-nomatch");
            var elP = doc.getElementById("tax-xray-kpi-partial");
            if (elR) { elR.textContent = String(sum.totalRules || 0); }
            if (elM) { elM.textContent = String(sum.matched || 0); }
            if (elN) { elN.textContent = String(sum.noMatch || 0); }
            if (elP) { elP.textContent = String(sum.partial || 0); }

            var xrBadge = doc.getElementById("taxstudio-tab-xray-count");
            if (xrBadge) {
                xrBadge.textContent = String(sum.totalRules || 0);
                xrBadge.className = (sum.totalRules || 0) > 0 ? "badge bg-info ms-1" : "badge bg-secondary ms-1";
            }
            var resEl = doc.getElementById("tax-xray-results");
            if (resEl) {
                resEl.innerHTML = renderXRayTableHtml(xr.rows, activeXRayStatus, activeXRayItem, activeXRayQuery);
            }
            var selEl = doc.getElementById("tax-xray-item-filter");
            if (selEl && selEl.value !== activeXRayItem) {
                selEl.value = activeXRayItem;
            }
        }

        function formatSnapshotLabel(idx, sim) {
            var c = (sim && sim.context) || {};
            var s = (sim && sim.summary) || {};
            var dt = c.docType === "D" ? "Dev" : (c.docType === "B" ? "Ben" : "Norm");
            return "#" + (idx + 1) + " " + (c.routine || "MATXFIS") + " [" + dt + "] " + (c.branch || "-") + " (" + fmtMoney(s.totalTaxes) + ")";
        }

        function populateCompareSelectors() {
            if (!doc) { return; }
            var selA = doc.getElementById("tax-cmp-sel-a");
            var selB = doc.getElementById("tax-cmp-sel-b");
            var cmpBadge = doc.getElementById("taxstudio-tab-compare-count");
            if (cmpBadge) {
                cmpBadge.textContent = String(snapshots.length);
                cmpBadge.className = snapshots.length >= 2 ? "badge bg-success ms-1" : "badge bg-secondary ms-1";
            }
            if (!selA || !selB) { return; }
            var safe = getSafe();
            if (!snapshots.length) {
                selA.innerHTML = '<option value="">Cenario A (Base)</option>';
                selB.innerHTML = '<option value="">Cenario B (Comparado)</option>';
                return;
            }
            var opts = snapshots.map(function (sn, idx) {
                return '<option value="' + idx + '">' + safe.escHtml(sn.label) + '</option>';
            }).join("");
            selA.innerHTML = opts;
            selB.innerHTML = opts;
            if (compareIdxA >= 0) { selA.value = String(compareIdxA); }
            if (compareIdxB >= 0) { selB.value = String(compareIdxB); }
        }

        function refreshCompareView() {
            if (!doc) { return; }
            var resEl = doc.getElementById("tax-cmp-results");
            var elM = doc.getElementById("tax-cmp-kpi-merch");
            var elL = doc.getElementById("tax-cmp-kpi-legacy");
            var elC = doc.getElementById("tax-cmp-kpi-conf");
            var elR = doc.getElementById("tax-cmp-kpi-rate");

            if (snapshots.length < 2 || compareIdxA < 0 || compareIdxB < 0 || !snapshots[compareIdxA] || !snapshots[compareIdxB]) {
                lastDiffData = null;
                if (elM) { elM.textContent = "-"; }
                if (elL) { elL.textContent = "-"; }
                if (elC) { elC.textContent = "-"; }
                if (elR) { elR.textContent = "-"; }
                return;
            }
            lastDiffData = computeScenarioDiff(snapshots[compareIdxA].data, snapshots[compareIdxB].data);
            var sum = lastDiffData.summary || {};
            if (elM) { elM.textContent = fmtSignedMoney(sum.deltaMerchandise); }
            if (elL) { elL.textContent = fmtSignedMoney(sum.deltaLegacy); }
            if (elC) { elC.textContent = fmtSignedMoney(sum.deltaConfigurator); }
            if (elR) { elR.textContent = fmtSignedRate(sum.deltaEffectiveRate); }
            if (resEl) {
                resEl.innerHTML = renderCompareTableHtml(lastDiffData, activeCompareFilter);
            }
        }

        function copyCurrentDiff() {
            if (!lastDiffData || !snapshots[compareIdxA] || !snapshots[compareIdxB]) {
                pushCenterMessage("warning", "Execute ao menos duas simulacoes para copiar o Diff.", false);
                return;
            }
            var md = buildCompareMarkdown(lastDiffData, snapshots[compareIdxA].label, snapshots[compareIdxB].label);
            if (globalScope.navigator && globalScope.navigator.clipboard && typeof globalScope.navigator.clipboard.writeText === "function") {
                globalScope.navigator.clipboard.writeText(md);
            }
            pushCenterMessage("success", "Comparativo Diff copiado em Markdown.", false);
        }

        function setCompareScenarios(idxA, idxB) {
            if (idxA !== null && idxA !== undefined) { compareIdxA = Number(idxA); }
            if (idxB !== null && idxB !== undefined) { compareIdxB = Number(idxB); }
            refreshCompareView();
        }

        function setCompareFilter(st) {
            activeCompareFilter = String(st || "ALL").toUpperCase();
            refreshCompareView();
        }

        function populateItemFilterOptions(items) {
            if (!doc) { return; }
            var selEl = doc.getElementById("tax-sim-item-filter");
            if (!selEl) { return; }
            var safe = getSafe();
            var list = Array.isArray(items) ? items : [];
            var opts = ['<option value="ALL">Todos os Itens (' + list.length + ')</option>'];
            list.forEach(function (it) {
                var code = String(it.item || "");
                var lbl = "Item " + code + " - " + (it.productCode || "-") + (it.tes ? " (TES " + it.tes + ")" : "");
                opts.push('<option value="' + safe.escHtml(code) + '">' + safe.escHtml(lbl) + '</option>');
            });
            selEl.innerHTML = opts.join("");
            selEl.value = activeItemFilter;
            var xrSel = doc.getElementById("tax-xray-item-filter");
            if (xrSel) {
                xrSel.innerHTML = opts.join("");
                xrSel.value = activeXRayItem;
            }
        }

        function renderSimulation(envelope) {
            if (!doc) {
                return;
            }
            var safe = getSafe();
            var statusEl = doc.getElementById("tax-sim-status");
            var resEl = doc.getElementById("tax-sim-results");
            var kpiMerch = doc.getElementById("tax-kpi-merch");
            var kpiLeg = doc.getElementById("tax-kpi-legacy");
            var kpiConf = doc.getElementById("tax-kpi-conf");
            var kpiRate = doc.getElementById("tax-kpi-rate");

            if (!envelope || !envelope.ok || !envelope.data) {
                var errMsg = (envelope && envelope.error && envelope.error.message) || "Falha ao executar simulacao.";
                if (statusEl) {
                    statusEl.textContent = "Erro na simulacao.";
                }
                if (resEl) {
                    resEl.innerHTML = '<div class="alert alert-danger py-2 mb-0">' + safe.escHtml(errMsg) + '</div>';
                }
                pushCenterMessage("error", errMsg, true);
                return;
            }

            lastSimData = envelope.data;
            activeItemFilter = "ALL";
            activeXRayItem = "ALL";
            var sum = lastSimData.summary || {};
            if (kpiMerch) { kpiMerch.textContent = fmtMoney(sum.merchandiseTotal); }
            if (kpiLeg) { kpiLeg.textContent = fmtMoney(sum.legacyTaxTotal); }
            if (kpiConf) { kpiConf.textContent = fmtMoney(sum.configuratorTaxTotal); }
            if (kpiRate) { kpiRate.textContent = fmtRate(sum.effectiveRate); }
            if (statusEl) {
                var ctx = lastSimData.context || {};
                statusEl.textContent = "Simulado (" + (ctx.participantName || ctx.participantCode || "OK") + " | UF: " + (ctx.stateDest || "-") + ")";
            }
            populateItemFilterOptions(lastSimData.items);
            refreshResultsView();
            refreshXRayView();
            snapshots.push({ label: formatSnapshotLabel(snapshots.length, lastSimData), data: lastSimData });
            if (snapshots.length > 10) { snapshots.shift(); }
            compareIdxB = snapshots.length - 1;
            compareIdxA = snapshots.length >= 2 ? snapshots.length - 2 : 0;
            populateCompareSelectors();
            refreshCompareView();

            var taxCount = lastSimData.taxes ? lastSimData.taxes.length : 0;
            var calcBadge = doc.getElementById("taxstudio-tab-calc-count");
            if (calcBadge) {
                calcBadge.textContent = String(taxCount);
                calcBadge.className = taxCount > 0 ? "badge bg-primary ms-1" : "badge bg-secondary ms-1";
            }
            var hdrInfo = doc.getElementById("tax-sim-header-info");
            if (hdrInfo) {
                var c = lastSimData.context || {};
                var dtLbl = c.docType === "D" ? "Devolucao" : (c.docType === "B" ? "Beneficiamento" : "Normal");
                hdrInfo.textContent = "Tributos Calculados (" + (c.routine || "MATXFIS") + " [" + dtLbl + "] | Filial " + (c.branch || "-") + " | " + (c.participantName || c.participantCode || "-") + ")";
            }
            activateTab(doc, "results");
            pushCenterMessage("success", "Simulacao concluida: " + taxCount + " tributo(s) calculado(s) | Total: " + fmtMoney(sum.totalTaxes) + ".", false);
        }

        function setOriginFilter(filter) {
            activeOriginFilter = String(filter || "ALL").toUpperCase();
            refreshResultsView();
        }

        function setItemFilter(itemCode) {
            activeItemFilter = String(itemCode || "ALL").trim().toUpperCase();
            refreshResultsView();
        }

        function setXRayStatusFilter(st) {
            activeXRayStatus = String(st || "ALL").toUpperCase();
            refreshXRayView();
        }

        function setXRayItemFilter(itemCode) {
            activeXRayItem = String(itemCode || "ALL").trim().toUpperCase();
            refreshXRayView();
        }

        function setXRayQuery(q) {
            activeXRayQuery = String(q || "");
            refreshXRayView();
        }

        function openXRayForItem(itemCode) {
            activeXRayItem = String(itemCode || "ALL").trim().toUpperCase();
            refreshXRayView();
            activateTab(doc, "xray");
        }

        function refreshHealth() {
            return send(ACT_HEALTH, {}).then(function (envelope) {
                renderHealth(envelope);
                return envelope;
            });
        }

        function simulate(params) {
            return send(ACT_SIMULATE, params).then(function (envelope) {
                renderSimulation(envelope);
                return envelope;
            });
        }

        function destroy() {
            if (typeof unsubscribe === "function") {
                unsubscribe();
                unsubscribe = null;
            }
            pending.clear();
        }

        attachBridge();

        return {
            send: send,
            refreshHealth: refreshHealth,
            simulate: simulate,
            setOriginFilter: setOriginFilter,
            setItemFilter: setItemFilter,
            setXRayStatusFilter: setXRayStatusFilter,
            setXRayItemFilter: setXRayItemFilter,
            setXRayQuery: setXRayQuery,
            openXRayForItem: openXRayForItem,
            setCompareScenarios: setCompareScenarios,
            setCompareFilter: setCompareFilter,
            copyCurrentDiff: copyCurrentDiff,
            pushCenterMessage: pushCenterMessage,
            openMessageCenter: openMessageCenter,
            openMemoryModal: openMemoryModal,
            toggleMemoryExpand: toggleMemoryExpand,
            openSimulationReport: openSimulationReport,
            openCompareReport: openCompareReport,
            closeMemoryModal: closeMemoryModal,
            copyCurrentMemory: copyCurrentMemory,
            destroy: destroy
        };
    }

    function readFormParams(doc) {
        function val(id, def) {
            var el = doc.getElementById(id);
            return el ? String(el.value || "").trim() : (def || "");
        }
        return {
            branch: val("tax-inp-branch", ""),
            operationType: val("tax-inp-optype", "S").toUpperCase(),
            referenceDate: val("tax-inp-date", ""),
            participantCode: val("tax-inp-part", ""),
            participantStore: val("tax-inp-store", "01"),
            overrides: {
                state: val("tax-inp-uf", "").toUpperCase()
            },
            items: [
                {
                    productCode: val("tax-inp-prod", ""),
                    tes: val("tax-inp-tes", ""),
                    quantity: Number(val("tax-inp-qty", "1")) || 1,
                    unitPrice: Number(val("tax-inp-price", "0")) || 0,
                    freight: Number(val("tax-inp-freight", "0")) || 0,
                    insurance: Number(val("tax-inp-insurance", "0")) || 0,
                    discount: Number(val("tax-inp-discount", "0")) || 0
                }
            ]
        };
    }

    function activateTab(doc, target) {
        if (!doc) { return; }
        var tabBtns = doc.querySelectorAll(".taxstudio-tab-btn[data-tab]");
        var healthPanel = doc.getElementById("taxstudio-health-panel");
        var playPanel = doc.getElementById("taxstudio-playground-panel");
        var resPanel = doc.getElementById("taxstudio-results-panel");
        var xrayPanel = doc.getElementById("taxstudio-xray-panel");

        tabBtns.forEach(function (b) {
            b.classList.toggle("active", b.getAttribute("data-tab") === target);
        });
        if (healthPanel) { healthPanel.classList.toggle("d-none", target !== "health"); }
        if (playPanel) { playPanel.classList.toggle("d-none", target !== "playground"); }
        if (resPanel) { resPanel.classList.toggle("d-none", target !== "results"); }
        var cmpPanel = doc.getElementById("taxstudio-compare-panel");
        if (xrayPanel) { xrayPanel.classList.toggle("d-none", target !== "xray"); }
        if (cmpPanel) { cmpPanel.classList.toggle("d-none", target !== "compare"); }
        if (typeof doc.dispatchEvent === "function" && typeof globalScope.CustomEvent === "function") {
            doc.dispatchEvent(new globalScope.CustomEvent("fwwebex:tab-change", { detail: { tab: target, source: "WebExTaxStudio" } }));
        }
    }

    function bindTabs(doc) {
        var tabBtns = doc.querySelectorAll(".taxstudio-tab-btn[data-tab]");
        tabBtns.forEach(function (btn) {
            btn.addEventListener("click", function () {
                if (btn.disabled) {
                    return;
                }
                activateTab(doc, btn.getAttribute("data-tab"));
            });
        });
    }


    function bindCellNavigation(doc, root, client) {
        var activeCell = null;

        function setActiveCell(td) {
            if (!td || td.tagName !== "TD") { return; }
            if (activeCell && activeCell !== td) {
                activeCell.classList.remove("taxstudio-cell-active");
            }
            activeCell = td;
            activeCell.classList.add("taxstudio-cell-active");
            if (typeof activeCell.scrollIntoView === "function") {
                activeCell.scrollIntoView({ block: "nearest", inline: "nearest" });
            }
        }

        root.addEventListener("click", function (ev) {
            var td = ev.target && ev.target.closest ? ev.target.closest(".taxstudio-table tbody td") : null;
            if (td) {
                setActiveCell(td);
            }
        });

        doc.addEventListener("keydown", function (ev) {
            if (!activeCell || !doc.body.contains(activeCell)) { return; }
            var tag = ev.target && ev.target.tagName ? ev.target.tagName.toUpperCase() : "";
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") { return; }

            var tr = activeCell.parentElement;
            var tbody = tr && tr.parentElement;
            if (!tr || !tbody) { return; }
            var colIdx = Array.prototype.indexOf.call(tr.children, activeCell);
            var rowIdx = Array.prototype.indexOf.call(tbody.children, tr);

            if (ev.key === "ArrowRight" && colIdx + 1 < tr.children.length) {
                ev.preventDefault();
                setActiveCell(tr.children[colIdx + 1]);
            } else if (ev.key === "ArrowLeft" && colIdx > 0) {
                ev.preventDefault();
                setActiveCell(tr.children[colIdx - 1]);
            } else if (ev.key === "ArrowDown" && rowIdx + 1 < tbody.children.length) {
                ev.preventDefault();
                var nextRow = tbody.children[rowIdx + 1];
                setActiveCell(nextRow.children[Math.min(colIdx, nextRow.children.length - 1)]);
            } else if (ev.key === "ArrowUp" && rowIdx > 0) {
                ev.preventDefault();
                var prevRow = tbody.children[rowIdx - 1];
                setActiveCell(prevRow.children[Math.min(colIdx, prevRow.children.length - 1)]);
            } else if (ev.key === "Home") {
                ev.preventDefault();
                setActiveCell(tr.children[0]);
            } else if (ev.key === "End") {
                ev.preventDefault();
                setActiveCell(tr.children[tr.children.length - 1]);
            } else if ((ev.ctrlKey || ev.metaKey) && String(ev.key || "").toLowerCase() === "c") {
                var txt = String(activeCell.textContent || "").replace(/\s+/g, " ").trim();
                if (txt && globalScope.navigator && globalScope.navigator.clipboard && typeof globalScope.navigator.clipboard.writeText === "function") {
                    globalScope.navigator.clipboard.writeText(txt);
                    if (client && typeof client.pushCenterMessage === "function") {
                        client.pushCenterMessage("info", "Celula copiada: " + txt, false);
                    }
                }
            } else if (ev.key === "Enter") {
                var actionBtn = tr.querySelector("[data-tax-mem-idx], [data-item-matrix-xray]");
                if (actionBtn) {
                    ev.preventDefault();
                    actionBtn.click();
                }
            }
        });
    }

    function bindSimulationSubTabs(doc, root) {
        var subBtns = doc.querySelectorAll(".taxstudio-sim-subtab[data-sim-subtab]");
        if (!subBtns.length) { return; }

        function dockSubbarAndHeaderActions() {
            var playPanel = doc.getElementById("taxstudio-playground-panel");
            var subbar = doc.getElementById("taxstudio-sim-subbar");
            if (!playPanel) { return; }

            var fvRoot = doc.getElementById("fv_taxstudio_sim") || playPanel.querySelector(".card");
            if (!fvRoot) { return; }

            var fvHeader = fvRoot.querySelector(":scope > .card-header") || fvRoot.querySelector(".card-header");
            var fvBody = fvRoot.querySelector(":scope > .card-body") || fvRoot.querySelector(".card-body");

            // 1) Move Cancelar & Confirmar into the FormView top header row ("Simulacao de Documento Fiscal (Dry-Run)")
            if (fvHeader) {
                var headerBtnWrap = fvHeader.querySelector(".taxstudio-sim-header-btns");
                if (!headerBtnWrap) {
                    headerBtnWrap = doc.createElement("div");
                    headerBtnWrap.className = "taxstudio-sim-header-btns";
                    // Insert right inside the right-side controls container of fvHeader if present, else append to fvHeader
                    var rightBox = fvHeader.querySelector(".d-flex:last-child") || fvHeader;
                    rightBox.insertBefore(headerBtnWrap, rightBox.firstChild);
                }
                var btns = Array.prototype.slice.call(fvRoot.querySelectorAll("button"));
                btns.forEach(function (btn) {
                    if (btn.classList.contains("taxstudio-sim-subtab")) { return; }
                    var lbl = String(btn.textContent || "").trim().toLowerCase();
                    if (lbl === "cancelar" || lbl === "confirmar") {
                        btn.classList.add("btn-sm");
                        if (btn.parentElement !== headerBtnWrap) {
                            headerBtnWrap.appendChild(btn);
                        }
                    }
                });
            }

            // 2) Dock subbar ("Cabecalho" / "Itens") at the top of fvBody (just below the title row)
            if (subbar && fvBody && subbar.parentElement !== fvBody) {
                fvBody.insertBefore(subbar, fvBody.firstChild);
            }
        }

        function classifySections() {
            var playPanel = doc.getElementById("taxstudio-playground-panel");
            if (!playPanel) { return; }
            var foundItems = false;

            var blocks = playPanel.querySelectorAll(".card, fieldset, section, [class*='group'], [class*='grid']");
            blocks.forEach(function (blk) {
                if (blk.id === "fv_taxstudio_sim" || blk.id === "taxstudio-sim-subbar") { return; }
                var hdr = blk.querySelector(":scope > .card-header, :scope > legend, .card-header");
                var titleTxt = String((hdr ? hdr.textContent : "") || "").toLowerCase();

                if (titleTxt.indexOf("cabe") !== -1 && titleTxt.indexOf("fiscal") !== -1) {
                    blk.classList.add("taxstudio-header-group");
                } else if (titleTxt.indexOf("itens do documento") !== -1) {
                    blk.classList.add("taxstudio-items-section");
                    foundItems = true;
                }
            });

            if (!foundItems) {
                var tables = playPanel.querySelectorAll("table");
                tables.forEach(function (tbl) {
                    var wrap = tbl.closest(".card, [class*='grid']") || tbl.parentElement;
                    if (wrap && wrap.id !== "fv_taxstudio_sim" && wrap.id !== "taxstudio-sim-subbar") {
                        wrap.classList.add("taxstudio-items-section");
                    }
                });
            }
        }

        function applySimSubTab(mode) {
            var target = mode === "items" ? "items" : "header";
            dockSubbarAndHeaderActions();
            classifySections();
            root.classList.toggle("taxstudio-sim-mode-header", target === "header");
            root.classList.toggle("taxstudio-sim-mode-items", target === "items");
            subBtns.forEach(function (b) {
                b.classList.toggle("active", b.getAttribute("data-sim-subtab") === target);
            });
        }

        subBtns.forEach(function (btn) {
            btn.addEventListener("click", function () {
                applySimSubTab(btn.getAttribute("data-sim-subtab"));
            });
        });

        applySimSubTab("header");
        setTimeout(function () {
            applySimSubTab(root.classList.contains("taxstudio-sim-mode-items") ? "items" : "header");
        }, 120);
    }

    function bindDynamicScenarioGenerator(doc, client) {
        var btnToggle = doc.getElementById("taxstudio-btn-toggle-dyn");
        var drawer = doc.getElementById("taxstudio-dyn-drawer");
        if (btnToggle && drawer) {
            btnToggle.addEventListener("click", function () {
                var hidden = drawer.classList.toggle("d-none");
                btnToggle.classList.toggle("active", !hidden);
            });
        }

        var btnSeedRule = doc.getElementById("taxstudio-btn-seed-rule");
        if (btnSeedRule) {
            btnSeedRule.addEventListener("click", function () {
                var ruleInp = doc.getElementById("tax-dyn-rule");
                var modeSel = doc.getElementById("tax-dyn-prodmode");
                var prodInp = doc.getElementById("tax-dyn-prod");
                var opSel = doc.querySelector('[data-fwwebex-fv-field="T_OPTYPE"]');
                var dtSel = doc.querySelector('[data-fwwebex-fv-field="T_TIPONF"]');
                var ruleCode = ruleInp ? String(ruleInp.value || "").trim().toUpperCase() : "";
                if (!ruleCode) {
                    client.pushCenterMessage("warning", "Informe ou selecione (F3) uma Regra F2B.", false);
                    return;
                }
                client.send("seed", {
                    ruleCode: ruleCode,
                    productMode: modeSel ? modeSel.value : "LINKED",
                    customProduct: prodInp ? String(prodInp.value || "").trim() : "",
                    operationType: opSel ? opSel.value : "E",
                    docType: dtSel ? dtSel.value : "N"
                }).then(function (env) {
                    if (!env || !env.ok || !env.data || !env.data.ok) {
                        var msg = (env && env.data && env.data.message) || (env && env.error && env.error.message) || "Nao foi possivel montar o cenario pela regra.";
                        client.pushCenterMessage("warning", msg, false);
                        return;
                    }
                    var d = env.data;
                    function setFv(field, val) {
                        var el = doc.querySelector('[data-fwwebex-fv-field="' + field + '"]');
                        if (el && val !== undefined && val !== null) {
                            el.value = String(val);
                            el.dispatchEvent(new Event("change", { bubbles: true }));
                        }
                    }
                    setFv("T_OPTYPE", d.operationType);
                    setFv("T_TIPONF", d.docType);
                    setFv("T_PART", d.participantCode);
                    setFv("T_LOJA", d.participantStore);
                    setFv("T_TIPOCLI", d.participantType);
                    setFv("T_PARTNOM", d.participantName);

                    var brInp = doc.querySelector('[data-fwwebex-fv-field="T_FILIAL"]');
                    var ufInp = doc.querySelector('[data-fwwebex-fv-field="T_UFOVER"]');
                    var ncmInp = doc.querySelector('[data-fwwebex-fv-field="T_NCMOVER"]');
                    client.pushCenterMessage("info", d.message, false);
                    client.simulate({
                        branch: brInp ? brInp.value : "",
                        operationType: d.operationType,
                        docType: d.docType,
                        referenceDate: d.referenceDate,
                        participantCode: d.participantCode,
                        participantStore: d.participantStore,
                        overrides: {
                            state: ufInp ? String(ufInp.value || "").toUpperCase() : "",
                            ncm: ncmInp ? String(ncmInp.value || "").trim() : ""
                        },
                        items: d.items || []
                    });
                });
            });
        }

        var btnBatch = doc.getElementById("taxstudio-btn-load-batch");
        if (btnBatch) {
            btnBatch.addEventListener("click", function () {
                var prodsInp = doc.getElementById("tax-dyn-batch-prods");
                var tesInp = doc.getElementById("tax-dyn-batch-tes");
                var cfopInp = doc.getElementById("tax-dyn-batch-cfop");
                var raw = prodsInp ? String(prodsInp.value || "").trim() : "";
                var codes = raw ? raw.split(/[,;\s]+/).filter(Boolean) : [];
                var tes = tesInp ? String(tesInp.value || "").trim().toUpperCase() : "";
                var cfop = cfopInp ? String(cfopInp.value || "").trim().toUpperCase() : "";
                if (!codes.length) {
                    client.pushCenterMessage("warning", "Informe ao menos um codigo de produto separado por virgula (ex: PROD01, PROD02).", false);
                    return;
                }
                var brInp = doc.querySelector('[data-fwwebex-fv-field="T_FILIAL"]');
                var opSel = doc.querySelector('[data-fwwebex-fv-field="T_OPTYPE"]');
                var dtSel = doc.querySelector('[data-fwwebex-fv-field="T_TIPONF"]');
                var dtInp = doc.querySelector('[data-fwwebex-fv-field="T_DATA"]');
                var partInp = doc.querySelector('[data-fwwebex-fv-field="T_PART"]');
                var lojaInp = doc.querySelector('[data-fwwebex-fv-field="T_LOJA"]');
                var ufInp = doc.querySelector('[data-fwwebex-fv-field="T_UFOVER"]');
                var ncmInp = doc.querySelector('[data-fwwebex-fv-field="T_NCMOVER"]');
                if (!partInp || !String(partInp.value || "").trim()) {
                    client.pushCenterMessage("warning", "Informe o Cliente / Fornecedor no Cabecalho antes de simular o lote.", false);
                    return;
                }
                var items = codes.map(function (c) {
                    return { productCode: c, tes: tes, cfop: cfop, quantity: 1, unitPrice: 1000 };
                });
                client.simulate({
                    branch: brInp ? brInp.value : "",
                    operationType: opSel ? opSel.value : "E",
                    docType: dtSel ? dtSel.value : "N",
                    referenceDate: dtInp ? dtInp.value : "",
                    participantCode: String(partInp.value || "").trim(),
                    participantStore: lojaInp ? String(lojaInp.value || "01").trim() : "01",
                    overrides: {
                        state: ufInp ? String(ufInp.value || "").toUpperCase() : "",
                        ncm: ncmInp ? String(ncmInp.value || "").trim() : ""
                    },
                    items: items
                });
            });
        }
    }

    function boot() {
        if (!globalScope.document) {
            return null;
        }
        var doc = globalScope.document;
        var root = doc.getElementById("taxstudio-root");
        if (!root) {
            return null;
        }
        var bridge = globalScope.FWWebEx && globalScope.FWWebEx.TWebChannel;
        var client = createClient(doc, bridge);

        bindTabs(doc);
        bindSimulationSubTabs(doc, root);
        bindDynamicScenarioGenerator(doc, client);

        var btnToggleBr = doc.getElementById("taxstudio-btn-toggle-branches");
        if (btnToggleBr) {
            btnToggleBr.addEventListener("click", function () {
                var brCol = doc.getElementById("taxstudio-branch-col");
                var mainCol = doc.getElementById("taxstudio-main-col");
                if (!brCol || !mainCol) { return; }
                var hidden = brCol.classList.toggle("d-none");
                mainCol.classList.toggle("col-lg-9", !hidden);
                mainCol.classList.toggle("col-lg-12", hidden);
                btnToggleBr.textContent = hidden ? "Mostrar Filiais" : "Ocultar Filiais";
            });
        }

        var btnMsgCenter = doc.getElementById("taxstudio-btn-msgcenter");
        if (btnMsgCenter) {
            btnMsgCenter.addEventListener("click", function () {
                client.openMessageCenter();
            });
        }

        var btnRefresh = doc.getElementById("taxstudio-btn-refresh");
        if (btnRefresh) {
            btnRefresh.addEventListener("click", function () {
                client.refreshHealth();
            });
        }

        var opInput = doc.getElementById("tax-inp-optype") || doc.querySelector('[data-fwwebex-fv-field="T_OPTYPE"]');
        var docTypeInput = doc.querySelector('[data-fwwebex-fv-field="T_TIPONF"]');
        function syncParticipantLookup() {
            var opVal = opInput ? opInput.value : "S";
            var dtVal = docTypeInput ? docTypeInput.value : "N";
            var src = resolveParticipantSource(opVal, dtVal);
            var partInp = doc.getElementById("tax-inp-part") || doc.querySelector('[data-fwwebex-fv-field="T_PART"]');
            if (partInp) {
                partInp.setAttribute("data-fwwebex-lookup", src.lookupCode);
                var grp = partInp.closest(".input-group");
                var btn = grp ? grp.querySelector("[data-fwwebex-lookup-btn]") : doc.getElementById("tax-inp-part-f3-btn");
                if (btn) { btn.setAttribute("data-fwwebex-lookup-btn", src.lookupCode); }
            }
        }
        if (opInput) { opInput.addEventListener("change", syncParticipantLookup); }
        if (docTypeInput) { docTypeInput.addEventListener("change", syncParticipantLookup); }
        syncParticipantLookup();

        var btnSim = doc.getElementById("taxstudio-btn-simulate");
        if (btnSim) {
            btnSim.addEventListener("click", function () {
                var statusEl = doc.getElementById("tax-sim-status");
                if (statusEl) {
                    statusEl.textContent = "Executando MATXFIS em memoria...";
                }
                client.simulate(readFormParams(doc));
            });
        }

        var filterBtns = doc.querySelectorAll(".taxstudio-filter-btn[data-tax-filter]");
        filterBtns.forEach(function (fb) {
            fb.addEventListener("click", function () {
                filterBtns.forEach(function (b) { b.classList.remove("active"); });
                fb.classList.add("active");
                client.setOriginFilter(fb.getAttribute("data-tax-filter"));
            });
        });

        var itemFilterSel = doc.getElementById("tax-sim-item-filter");
        if (itemFilterSel) {
            itemFilterSel.addEventListener("change", function () {
                client.setItemFilter(itemFilterSel.value);
            });
        }

        var matrixContainer = doc.getElementById("tax-sim-items-matrix");
        if (matrixContainer) {
            matrixContainer.addEventListener("click", function (ev) {
                var btn = ev.target && ev.target.closest ? ev.target.closest("[data-item-matrix-filter]") : null;
                if (btn) {
                    client.setItemFilter(btn.getAttribute("data-item-matrix-filter"));
                    return;
                }
                var xBtn = ev.target && ev.target.closest ? ev.target.closest("[data-item-matrix-xray]") : null;
                if (xBtn) {
                    client.openXRayForItem(xBtn.getAttribute("data-item-matrix-xray"));
                }
            });
        }

        var xrayFilterBtns = doc.querySelectorAll(".taxstudio-filter-btn[data-xray-filter]");
        xrayFilterBtns.forEach(function (xb) {
            xb.addEventListener("click", function () {
                xrayFilterBtns.forEach(function (b) { b.classList.remove("active"); });
                xb.classList.add("active");
                client.setXRayStatusFilter(xb.getAttribute("data-xray-filter"));
            });
        });
        var xrayItemSel = doc.getElementById("tax-xray-item-filter");
        if (xrayItemSel) {
            xrayItemSel.addEventListener("change", function () {
                client.setXRayItemFilter(xrayItemSel.value);
            });
        }
        var xraySearch = doc.getElementById("tax-xray-search");
        if (xraySearch) {
            xraySearch.addEventListener("input", function () {
                client.setXRayQuery(xraySearch.value);
            });
        }

        var resContainer = doc.getElementById("tax-sim-results");
        if (resContainer) {
            resContainer.addEventListener("click", function (ev) {
                var btn = ev.target && ev.target.closest ? ev.target.closest("[data-tax-mem-idx]") : null;
                if (btn) {
                    client.openMemoryModal(btn.getAttribute("data-tax-mem-idx"));
                }
            });
        }
        var btnExpandMem = doc.getElementById("taxstudio-btn-expand-memory");
        if (btnExpandMem) { btnExpandMem.addEventListener("click", function () { client.toggleMemoryExpand(); }); }
        var btnRepSim = doc.getElementById("taxstudio-btn-report-sim");
        if (btnRepSim) { btnRepSim.addEventListener("click", function () { client.openSimulationReport(); }); }
        var btnRepDiff = doc.getElementById("taxstudio-btn-report-diff");
        if (btnRepDiff) { btnRepDiff.addEventListener("click", function () { client.openCompareReport(); }); }
        var btnCloseMem = doc.getElementById("taxstudio-btn-close-memory");
        var btnCloseMemFoot = doc.getElementById("taxstudio-btn-close-memory-foot");
        var btnCopyMem = doc.getElementById("taxstudio-btn-copy-memory");
        if (btnCloseMem) { btnCloseMem.addEventListener("click", function () { client.closeMemoryModal(); }); }
        if (btnCloseMemFoot) { btnCloseMemFoot.addEventListener("click", function () { client.closeMemoryModal(); }); }
        if (btnCopyMem) { btnCopyMem.addEventListener("click", function () { client.copyCurrentMemory(); }); }

        var btnGridLines = doc.getElementById("taxstudio-btn-toggle-gridlines");
        function applyGridLines(enabled) {
            root.classList.toggle("taxstudio-gridlines-on", !!enabled);
            if (btnGridLines) {
                btnGridLines.classList.toggle("active", !!enabled);
                btnGridLines.textContent = enabled ? "Grade: On" : "Grade: Off";
            }
            try {
                if (globalScope.localStorage) {
                    globalScope.localStorage.setItem("taxstudio.gridLines", enabled ? "1" : "0");
                }
            } catch (e) {}
        }
        var savedGrid = false;
        try {
            savedGrid = !!(globalScope.localStorage && globalScope.localStorage.getItem("taxstudio.gridLines") === "1");
        } catch (e) {}
        applyGridLines(savedGrid);
        if (btnGridLines) {
            btnGridLines.addEventListener("click", function () {
                applyGridLines(!root.classList.contains("taxstudio-gridlines-on"));
            });
        }

        var cmpSelA = doc.getElementById("tax-cmp-sel-a");
        var cmpSelB = doc.getElementById("tax-cmp-sel-b");
        if (cmpSelA) { cmpSelA.addEventListener("change", function () { client.setCompareScenarios(cmpSelA.value, null); }); }
        if (cmpSelB) { cmpSelB.addEventListener("change", function () { client.setCompareScenarios(null, cmpSelB.value); }); }
        var cmpFilterBtns = doc.querySelectorAll(".taxstudio-filter-btn[data-cmp-filter]");
        cmpFilterBtns.forEach(function (cb) {
            cb.addEventListener("click", function () {
                cmpFilterBtns.forEach(function (b) { b.classList.remove("active"); });
                cb.classList.add("active");
                client.setCompareFilter(cb.getAttribute("data-cmp-filter"));
            });
        });
        var btnCopyDiff = doc.getElementById("taxstudio-btn-copy-diff");
        if (btnCopyDiff) { btnCopyDiff.addEventListener("click", function () { client.copyCurrentDiff(); }); }

        bindCellNavigation(doc, root, client);

        client.refreshHealth();
        return client;
    }

    var api = {
        EVT_REQUEST: EVT_REQUEST,
        EVT_RESPONSE: EVT_RESPONSE,
        ACT_HEALTH: ACT_HEALTH,
        ACT_SIMULATE: ACT_SIMULATE,
        resolveParticipantSource: resolveParticipantSource,
        buildRequestPayload: buildRequestPayload,
        parseResponseEnvelope: parseResponseEnvelope,
        renderEnvHtml: renderEnvHtml,
        renderFunctionsHtml: renderFunctionsHtml,
        renderTablesHtml: renderTablesHtml,
        renderItemMatrixHtml: renderItemMatrixHtml,
        renderSimulationTableHtml: renderSimulationTableHtml,
        renderXRayTableHtml: renderXRayTableHtml,
        computeScenarioDiff: computeScenarioDiff,
        renderCompareTableHtml: renderCompareTableHtml,
        buildCompareMarkdown: buildCompareMarkdown,
        renderMemoryModalHtml: renderMemoryModalHtml,
        buildMemoryMarkdown: buildMemoryMarkdown,
        createClient: createClient,
        boot: boot
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    } else {
        globalScope.FWWebEx = globalScope.FWWebEx || {};
        globalScope.FWWebEx.TaxStudio = api;
        if (globalScope.document && globalScope.document.readyState === "loading") {
            globalScope.document.addEventListener("DOMContentLoaded", boot);
        } else {
            boot();
        }
    }
})(typeof window !== "undefined" ? window : globalThis);
