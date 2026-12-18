(function (globalScope) {
    "use strict";

    var EVT_REQUEST = "TAX.STUDIO:REQUEST";
    var EVT_RESPONSE = "TAX.STUDIO:RESPONSE";
    var ACT_HEALTH = "health";
    var ACT_SIMULATE = "simulate";
    var ACT_BATCH = "batch";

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
            var label = fn.available ? "OK" : (fn.optional ? "OPCIONAL" : "AUSENTE");
            var src = String(fn.source || "").trim();
            var dt = String(fn.date || "").trim();
            var tm = String(fn.time || "").trim();
            var metaParts = [];
            if (src) {
                metaParts.push(src);
            }
            if (dt) {
                metaParts.push(dt + (tm ? " " + tm : ""));
            }
            var metaHtml = metaParts.length
                ? '<span class="taxstudio-fn-meta" title="' + safe.escHtml(metaParts.join(" - ")) + '">' + safe.escHtml(metaParts.join(" | ")) + '</span>'
                : "";
            return '<li><span class="taxstudio-fn-info"><code>' + safe.escHtml(fn.name) + '</code>' + metaHtml + '</span><span class="' + cls + '">' + label + '</span></li>';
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

    function extractXRayConflicts(xrayObj) {
        var c = xrayObj && xrayObj.conflicts;
        if (c && Array.isArray(c.items)) {
            return {
                total: Number(c.total || c.items.length || 0),
                critical: Number(c.critical || 0),
                warning: Number(c.warning || 0),
                items: c.items
            };
        }
        return { total: 0, critical: 0, warning: 0, items: [] };
    }

    function findTaxConflicts(taxRow, xrayObj) {
        var conf = extractXRayConflicts(xrayObj);
        if (!taxRow || !conf.items.length) {
            return [];
        }
        var rowItem = String(taxRow.item || "").trim().toUpperCase();
        var rowCode = String(taxRow.code || "").trim().toUpperCase();
        var mem = taxRow.memory || {};
        var keys = mem.keys || {};
        var ruleKey = String(keys.regraF2B || keys.ruleCode || "").trim().toUpperCase();
        var tribKey = String(keys.tributo || keys.idTrib || "").trim().toUpperCase();

        return conf.items.filter(function (c) {
            var cItem = String(c.item || "").trim().toUpperCase();
            if (rowItem && cItem && rowItem !== cItem) {
                return false;
            }
            var rules = Array.isArray(c.rules) ? c.rules.map(function (r) { return String(r || "").trim().toUpperCase(); }) : [];
            if (ruleKey && rules.indexOf(ruleKey) !== -1) {
                return true;
            }
            if (rowCode && rules.indexOf(rowCode) !== -1) {
                return true;
            }
            var cId = String(c.idTrib || "").trim().toUpperCase();
            var cTr = String(c.tribCode || "").trim().toUpperCase();
            if (tribKey && (tribKey === cId || tribKey === cTr)) {
                return true;
            }
            if (rowCode && (rowCode === cId || rowCode === cTr)) {
                return true;
            }
            return false;
        });
    }

    function renderXRayConflictsHtml(xrayObj) {
        var safe = getSafe();
        var conf = extractXRayConflicts(xrayObj);
        if (!conf.items.length) {
            return "";
        }
        var bannerCls = conf.critical > 0 ? "taxstudio-conflict-banner taxstudio-conflict-critical" : "taxstudio-conflict-banner taxstudio-conflict-warning";
        var headline = conf.critical > 0
            ? "Alerta de Colisao F2B / Risco TIT (2601 / CLCT10_UNQ): " + conf.critical + " critica(s)" + (conf.warning > 0 ? " e " + conf.warning + " sobreposicao(oes)" : "")
            : "Sobreposicao de Regras F2B Detectada: " + conf.warning + " atencao(oes)";

        var itemsHtml = conf.items.map(function (c) {
            var isCrit = String(c.severity || "").toUpperCase() === "CRITICAL";
            var bCls = isCrit ? "taxstudio-conflict-badge-crit" : "taxstudio-conflict-badge-warn";
            var bLbl = isCrit ? "TIT 2601" : "Sobreposicao";
            var rulesTxt = Array.isArray(c.rules) ? c.rules.join(", ") : "";
            var idLabel = c.idTrib ? "F2E_IDTRIB/CLC_IMP " + c.idTrib : (c.tribCode || "-");
            var itCode = String(c.item || "").trim();
            return [
                '<li class="taxstudio-conflict-item">',
                '<div>',
                '<span class="badge ' + bCls + ' me-1">' + bLbl + '</span>',
                '<strong>Item ' + safe.escHtml(itCode || "-") + '</strong> ',
                '<code>' + safe.escHtml(c.productCode || "-") + '</code> &middot; ',
                '<code>' + safe.escHtml(idLabel) + '</code> &middot; ',
                'Regras: <strong>' + safe.escHtml(rulesTxt) + '</strong>',
                '<div class="taxstudio-subtitle mt-1">' + safe.escHtml(c.message || "") + '</div>',
                '</div>',
                itCode ? '<button type="button" class="btn btn-sm taxstudio-filter-btn py-0 px-2 text-nowrap" data-xray-conflict-item="' + safe.escHtml(itCode) + '">Filtrar Item</button>' : '',
                '</li>'
            ].join("");
        }).join("");

        return [
            '<div class="' + bannerCls + ' mb-3">',
            '<div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">',
            '<strong>' + safe.escHtml(headline) + '</strong>',
            '<span class="badge bg-dark">' + conf.items.length + ' ocorrencia(s)</span>',
            '</div>',
            '<ul class="taxstudio-conflict-list mb-0">' + itemsHtml + '</ul>',
            '</div>'
        ].join("");
    }

    function renderSimulationTableHtml(taxes, originFilter, itemFilter, xrayObj) {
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
                '<td><strong>' + safe.escHtml(row.code || "") + '</strong>' + (function () {
                    var rowConfs = findTaxConflicts(row, xrayObj);
                    if (!rowConfs.length) { return ""; }
                    var hasCrit = rowConfs.some(function (c) { return String(c.severity || "").toUpperCase() === "CRITICAL"; });
                    var cCls = hasCrit ? "taxstudio-conflict-badge-crit" : "taxstudio-conflict-badge-warn";
                    var cLbl = hasCrit ? "Colisao TIT 2601" : "Sobreposicao F2B";
                    var cTitle = rowConfs.map(function (c) { return c.message || c.title || ""; }).join(" | ");
                    return '<br><span class="badge ' + cCls + '" title="' + safe.escHtml(cTitle) + '">' + cLbl + '</span>';
                })() + '</td>',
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

    function renderMemoryModalHtml(taxRow, xrayObj) {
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
        var rowConfs = findTaxConflicts(taxRow, xrayObj);
        var confAlert = rowConfs.length
            ? '<div class="' + (rowConfs.some(function (c) { return String(c.severity || "").toUpperCase() === "CRITICAL"; }) ? "taxstudio-conflict-banner taxstudio-conflict-critical" : "taxstudio-conflict-banner taxstudio-conflict-warning") + ' mb-3">' +
              '<strong>Alerta de Colisao F2B / TIT:</strong>' +
              '<ul class="mb-0 mt-1 ps-3">' +
              rowConfs.map(function (c) { return '<li>' + safe.escHtml(c.message || c.title || "") + '</li>'; }).join("") +
              '</ul></div>'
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
            confAlert,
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

    function buildMemoryMarkdown(taxRow, ctx, xrayObj) {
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
        var mdConfs = findTaxConflicts(taxRow, xrayObj);
        if (mdConfs.length) {
            lines.push("", "#### Alerta de Colisao F2B / Risco TIT (2601 / CLCT10_UNQ)");
            mdConfs.forEach(function (c) {
                var rList = Array.isArray(c.rules) ? c.rules.join(", ") : "-";
                lines.push("- **[" + (c.code || c.severity || "CONFLICT") + "]** `F2E_IDTRIB/CLC_IMP=" + (c.idTrib || c.tribCode || "-") + "` | Regras: `" + rList + "` - " + (c.message || c.title || ""));
            });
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
                    (row.tribCode || row.idTrib ? ' <small class="taxstudio-subtitle">(' + safe.escHtml(row.tribCode || "") + (row.idTrib && row.idTrib !== row.tribCode ? ' &rarr; ' + safe.escHtml(row.idTrib) : '') + ')</small>' : '') +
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

    function csvEscapeSemi(val) {
        var s = String(val === undefined || val === null ? "" : val);
        if (s.indexOf(";") >= 0 || s.indexOf('"') >= 0 || s.indexOf("\n") >= 0) {
            return '"' + s.replace(/"/g, '""') + '"';
        }
        return s;
    }

    function extractXRayRows(xrayObj) {
        if (Array.isArray(xrayObj)) {
            return xrayObj;
        }
        if (xrayObj && Array.isArray(xrayObj.rows)) {
            return xrayObj.rows;
        }
        return [];
    }

    function resolveDynamicFieldStates(cfg) {
        var c = cfg || {};
        var partMode = String(c.partMode || "MATCH").toUpperCase();
        var prodMode = String(c.prodMode || "BOTH").toUpperCase();
        var cfopMode = String(c.cfopMode || "MATCH").toUpperCase();
        var ufMode = String(c.ufMode || "MATCH").toUpperCase();
        var vigMode = String(c.vigMode || "IN").toUpperCase();
        var sb1PartMode = String(c.sb1PartMode || "AUTO").toUpperCase();
        return {
            partDisabled: partMode !== "MANUAL",
            prodDisabled: prodMode !== "MANUAL",
            cfopDisabled: cfopMode !== "MANUAL",
            ufDisabled: ufMode !== "MANUAL",
            dateDisabled: vigMode !== "MANUAL",
            sb1PartDisabled: sb1PartMode !== "MANUAL"
        };
    }

    function renderResolvedScenarioBarHtml(resolved) {
        var safe = getSafe();
        var r = resolved || {};
        var chips = [];
        var srcLbl = r.source === "BATCH_SB1" ? "Lote SB1" : (r.source === "CLONE_NF" ? "Clone NF" : "Regra F2B");
        if (r.ruleCode) {
            chips.push('<span class="taxstudio-dyn-chip"><strong>' + safe.escHtml(srcLbl) + ':</strong> ' + safe.escHtml(r.ruleCode) + '</span>');
        } else {
            chips.push('<span class="taxstudio-dyn-chip"><strong>Origem:</strong> ' + safe.escHtml(srcLbl) + '</span>');
        }
        if (r.operationType) {
            var opTxt = r.operationType === "S" ? "Saida (S)" : "Entrada (E)";
            var docTxt = r.docType ? " / Doc " + r.docType : "";
            chips.push('<span class="taxstudio-dyn-chip"><strong>Op:</strong> ' + safe.escHtml(opTxt + docTxt) + '</span>');
        }
        if (r.referenceDate) {
            var vigTxt = r.vigMode ? " (" + r.vigMode + ")" : "";
            chips.push('<span class="taxstudio-dyn-chip"><strong>Ref:</strong> ' + safe.escHtml(r.referenceDate + vigTxt) + '</span>');
        }
        if (r.participant) {
            var pmTxt = r.participantMode ? " [" + r.participantMode + "]" : "";
            chips.push('<span class="taxstudio-dyn-chip"><strong>Part:</strong> ' + safe.escHtml(r.participant + pmTxt) + '</span>');
        }
        if (r.uf) {
            chips.push('<span class="taxstudio-dyn-chip"><strong>UF:</strong> ' + safe.escHtml(r.uf) + '</span>');
        }
        if (r.cfop) {
            chips.push('<span class="taxstudio-dyn-chip"><strong>CFOP:</strong> ' + safe.escHtml(r.cfop) + '</span>');
        }
        if (r.itemCount !== undefined && r.itemCount !== null) {
            chips.push('<span class="taxstudio-dyn-chip"><strong>Itens:</strong> ' + safe.escHtml(String(r.itemCount)) + '</span>');
        }
        return chips.join("");
    }

    function renderAuditBatchHtml(auditData) {
        var safe = getSafe();
        var data = auditData || {};
        var sum = data.summary || {};
        var rows = Array.isArray(data.rows) ? data.rows : [];
        var html = [];
        html.push('<div class="d-flex flex-wrap gap-2 mb-2 small">');
        html.push('<span class="badge bg-secondary">Catalogo: ' + safe.escHtml(String(sum.totalCatalog || 0)) + '</span>');
        html.push('<span class="badge bg-primary">Testadas: ' + safe.escHtml(String(sum.tested || 0)) + '</span>');
        html.push('<span class="badge bg-success">Disparadas: ' + safe.escHtml(String(sum.triggered || 0)) + '</span>');
        html.push('<span class="badge bg-warning text-dark">Nao Disparadas: ' + safe.escHtml(String(sum.notTriggered || 0)) + '</span>');
        if (Number(sum.errors || 0) > 0) {
            html.push('<span class="badge bg-danger">Erros: ' + safe.escHtml(String(sum.errors)) + '</span>');
        }
        html.push('<span class="badge bg-dark">' + safe.escHtml(String(sum.elapsedMs || 0)) + ' ms</span>');
        html.push('</div>');
        if (!rows.length) {
            html.push('<div class="text-muted small">Nenhuma regra F2B avaliada.</div>');
            return html.join("");
        }
        html.push('<div class="table-responsive"><table class="table table-sm table-hover mb-0 taxstudio-table">');
        html.push('<thead><tr><th>Regra F2B</th><th>Descricao</th><th>Status</th><th>Partic.</th><th>Produto</th><th class="text-end">Vlr. Regra</th><th class="text-end">Carga</th><th>Diagnostico</th><th class="text-center">Acao</th></tr></thead><tbody>');
        rows.forEach(function (r) {
            var st = String(r.status || "");
            var badgeCls = st === "TRIGGERED" ? "bg-success" : (st === "ERROR" ? "bg-danger" : "bg-warning text-dark");
            var stLabel = st === "TRIGGERED" ? "Disparou" : (st === "ERROR" ? "Erro" : "Nao Disparou");
            html.push("<tr>");
            html.push('<td class="fw-semibold">' + safe.escHtml(r.ruleCode || "-") + "</td>");
            html.push("<td>" + safe.escHtml(r.ruleDesc || "") + "</td>");
            html.push('<td><span class="badge ' + badgeCls + '">' + safe.escHtml(stLabel) + "</span></td>");
            html.push("<td>" + safe.escHtml(r.participant || "-") + "</td>");
            html.push("<td>" + safe.escHtml(r.product || "-") + "</td>");
            html.push('<td class="text-end">' + safe.escHtml(fmtMoney(r.ruleTaxValue || 0)) + "</td>");
            html.push('<td class="text-end">' + safe.escHtml(fmtRate(r.effectiveRate || 0)) + "</td>");
            html.push("<td>" + safe.escHtml(r.diagnostic || "") + "</td>");
            var safeRule = String(r.ruleCode || "").trim();
            var simBtn = safeRule
                ? '<button type="button" class="btn btn-sm taxstudio-filter-btn py-0 px-2" data-taxstudio-audit-sim="' + safe.escHtml(safeRule) + '" title="Montar e simular esta regra F2B">Simular</button>'
                : "-";
            html.push('<td class="text-center">' + simBtn + "</td>");
            html.push("</tr>");
        });
        html.push("</tbody></table></div>");
        return html.join("");
    }

    function classifyTransitionTax(tax) {
        var t = tax || {};
        var origin = String(t.origin || "LEGACY").toUpperCase();
        var hay = (String(t.code || "") + " " + String(t.description || "")).toUpperCase();
        var isIbs = /(^|[^A-Z])IBS([^A-Z]|$)|IMPOSTO\s+SOBRE\s+BENS/.test(hay);
        var isCbs = /(^|[^A-Z])CBS([^A-Z]|$)|CONTRIBUIC(?:AO|A|O).{0,12}BENS/.test(hay);
        var isSel = /(^|[^A-Z])IS(?:[0-9_\-]|$|\s)|IMPOSTO\s+SELETIVO/.test(hay) && !/(^|[^A-Z])ISS([^A-Z]|$)/.test(hay);
        if (isIbs) { return { group: "REFORMA", sub: "ibs" }; }
        if (isCbs) { return { group: "REFORMA", sub: "cbs" }; }
        if (isSel) { return { group: "REFORMA", sub: "is" }; }
        if (origin === "CONFIGURATOR") { return { group: "OTHER_CONF", sub: "other" }; }
        return { group: "LEGACY", sub: "legacy" };
    }

    function computeTaxTransitionSummary(simData) {
        var data = simData || {};
        var sum = data.summary || data.totals || {};
        var taxes = Array.isArray(data.taxes) ? data.taxes : [];
        var merch = Number(sum.merchandiseTotal !== undefined ? sum.merchandiseTotal : (sum.merchandise || 0));
        if (!isFinite(merch) || merch < 0) { merch = 0; }

        var legacyTotal = 0;
        var legacyCount = 0;
        var reformaTotal = 0;
        var reformaCount = 0;
        var otherConfTotal = 0;
        var otherConfCount = 0;
        var breakdown = { ibs: 0, cbs: 0, is: 0 };
        var counts = { ibs: 0, cbs: 0, is: 0 };

        taxes.forEach(function (t) {
            var val = Number(t && t.value ? t.value : 0);
            if (!isFinite(val)) { val = 0; }
            var cls = classifyTransitionTax(t);
            if (cls.group === "REFORMA") {
                reformaTotal += val;
                reformaCount += 1;
                breakdown[cls.sub] += val;
                counts[cls.sub] += 1;
            } else if (cls.group === "OTHER_CONF") {
                otherConfTotal += val;
                otherConfCount += 1;
            } else {
                legacyTotal += val;
                legacyCount += 1;
            }
        });

        var combinedTotal = legacyTotal + reformaTotal + otherConfTotal;
        var pct = function (v) { return merch > 0 ? (v / merch) * 100 : 0; };
        var share = function (v) { return combinedTotal > 0 ? (v / combinedTotal) * 100 : 0; };
        var legacyRate = pct(legacyTotal);
        var reformaRate = pct(reformaTotal);
        var otherConfRate = pct(otherConfTotal);
        var combinedRate = pct(combinedTotal);

        return {
            merchandiseTotal: merch,
            legacyTotal: legacyTotal,
            legacyCount: legacyCount,
            legacyRate: legacyRate,
            legacySharePct: share(legacyTotal),
            reformaTotal: reformaTotal,
            reformaCount: reformaCount,
            reformaRate: reformaRate,
            reformaSharePct: share(reformaTotal),
            otherConfTotal: otherConfTotal,
            otherConfCount: otherConfCount,
            otherConfRate: otherConfRate,
            otherConfSharePct: share(otherConfTotal),
            combinedTotal: combinedTotal,
            combinedRate: combinedRate,
            deltaReformaVsLegacy: reformaTotal - legacyTotal,
            deltaRatePp: reformaRate - legacyRate,
            breakdown: breakdown,
            counts: counts,
            rates: {
                ibs: pct(breakdown.ibs),
                cbs: pct(breakdown.cbs),
                is: pct(breakdown.is)
            },
            hasLegacy: legacyCount > 0 || legacyTotal > 0,
            hasReforma: reformaCount > 0 || reformaTotal > 0,
            hasOtherConf: otherConfCount > 0 || otherConfTotal > 0
        };
    }

    function renderTaxTransitionHtml(input) {
        var safe = getSafe();
        var s = (input && Array.isArray(input.taxes)) ? computeTaxTransitionSummary(input) : (input || computeTaxTransitionSummary({}));
        if (!s.hasLegacy && !s.hasReforma && !s.hasOtherConf) {
            return '<div class="text-muted small">Nenhum tributo calculado para compor a transicao tributaria.</div>';
        }
        var deltaCls = s.deltaReformaVsLegacy > 0.004 ? "taxstudio-delta-pos" : (s.deltaReformaVsLegacy < -0.004 ? "taxstudio-delta-neg" : "");
        var html = [];
        html.push('<div class="taxstudio-transition-grid">');

        html.push('<div class="taxstudio-transition-tile">');
        html.push('<div class="taxstudio-transition-label">Legado Atual (TES)</div>');
        html.push('<div class="taxstudio-transition-val">' + safe.escHtml(fmtMoney(s.legacyTotal)) + "</div>");
        html.push('<div class="taxstudio-transition-meta">' + safe.escHtml(fmtRate(s.legacyRate)) + " &middot; " + safe.escHtml(String(s.legacyCount)) + " tributo(s)</div>");
        html.push("</div>");

        html.push('<div class="taxstudio-transition-tile">');
        html.push('<div class="taxstudio-transition-label">Reforma (IBS / CBS / IS)</div>');
        html.push('<div class="taxstudio-transition-val">' + safe.escHtml(fmtMoney(s.reformaTotal)) + "</div>");
        html.push('<div class="taxstudio-transition-meta">' + safe.escHtml(fmtRate(s.reformaRate)) + " &middot; " + safe.escHtml(String(s.reformaCount)) + " regra(s)</div>");
        html.push('<div class="taxstudio-transition-pills">');
        html.push('<span class="taxstudio-transition-pill"><strong>IBS</strong> ' + safe.escHtml(fmtMoney(s.breakdown.ibs)) + "</span>");
        html.push('<span class="taxstudio-transition-pill"><strong>CBS</strong> ' + safe.escHtml(fmtMoney(s.breakdown.cbs)) + "</span>");
        html.push('<span class="taxstudio-transition-pill"><strong>IS</strong> ' + safe.escHtml(fmtMoney(s.breakdown.is)) + "</span>");
        html.push("</div>");
        html.push("</div>");

        html.push('<div class="taxstudio-transition-tile">');
        html.push('<div class="taxstudio-transition-label">Delta (Reforma - Legado)</div>');
        html.push('<div class="taxstudio-transition-val ' + deltaCls + '">' + safe.escHtml(fmtSignedMoney(s.deltaReformaVsLegacy)) + "</div>");
        html.push('<div class="taxstudio-transition-meta">' + safe.escHtml(fmtSignedRate(s.deltaRatePp)) + " p.p. sobre mercadoria</div>");
        html.push("</div>");

        html.push('<div class="taxstudio-transition-tile">');
        if (s.hasOtherConf) {
            html.push('<div class="taxstudio-transition-label">Outros Configurador (F2B)</div>');
            html.push('<div class="taxstudio-transition-val">' + safe.escHtml(fmtMoney(s.otherConfTotal)) + "</div>");
            html.push('<div class="taxstudio-transition-meta">' + safe.escHtml(fmtRate(s.otherConfRate)) + " &middot; " + safe.escHtml(String(s.otherConfCount)) + " regra(s) nao IBS/CBS/IS</div>");
        } else {
            html.push('<div class="taxstudio-transition-label">Carga Combinada (Transicao)</div>');
            html.push('<div class="taxstudio-transition-val">' + safe.escHtml(fmtMoney(s.combinedTotal)) + "</div>");
            html.push('<div class="taxstudio-transition-meta">' + safe.escHtml(fmtRate(s.combinedRate)) + " sobre mercadoria</div>");
        }
        html.push("</div>");
        html.push("</div>");

        if (s.combinedTotal > 0) {
            var legW = Math.max(0, Math.min(100, s.legacySharePct));
            var refW = Math.max(0, Math.min(100, s.reformaSharePct));
            var othW = Math.max(0, Math.min(100, s.otherConfSharePct));
            html.push('<div class="taxstudio-transition-bar" role="img" aria-label="Distribuicao da carga tributaria por regime">');
            if (legW > 0) {
                html.push('<div class="taxstudio-transition-seg-legacy" style="width:' + legW.toFixed(2) + '%" title="Legado (TES): ' + safe.escHtml(fmtRate(legW)) + '"></div>');
            }
            if (refW > 0) {
                html.push('<div class="taxstudio-transition-seg-reforma" style="width:' + refW.toFixed(2) + '%" title="Reforma (IBS/CBS/IS): ' + safe.escHtml(fmtRate(refW)) + '"></div>');
            }
            if (othW > 0) {
                html.push('<div class="taxstudio-transition-seg-other" style="width:' + othW.toFixed(2) + '%" title="Outros Configurador (F2B): ' + safe.escHtml(fmtRate(othW)) + '"></div>');
            }
            html.push("</div>");
            html.push('<div class="d-flex flex-wrap gap-3 mt-1 taxstudio-transition-meta">');
            html.push("<span>Legado: " + safe.escHtml(fmtRate(legW)) + "</span>");
            html.push("<span>Reforma (IBS/CBS/IS): " + safe.escHtml(fmtRate(refW)) + "</span>");
            if (othW > 0) {
                html.push("<span>Outros F2B: " + safe.escHtml(fmtRate(othW)) + "</span>");
            }
            html.push("</div>");
        }
        if (!s.hasReforma) {
            html.push('<div class="taxstudio-transition-meta mt-1">Nenhuma regra IBS/CBS/IS identificada nesta simulacao (classificacao automatica por codigo/descricao IBS, CBS ou IS).</div>');
        }
        return html.join("");
    }

    function buildSimulationReportConfig(simData, diffCtx, auditData) {
        var data = simData || {};
        var ctx = data.context || {};
        var sum = data.summary || data.totals || {};
        var taxes = Array.isArray(data.taxes) ? data.taxes : [];
        var items = Array.isArray(data.items) ? data.items : [];
        var xray = extractXRayRows(data.xray);
        var taxRows = taxes.map(function (t) {
            return [
                t.origin === "CONFIGURATOR" ? "Configurador (F2B)" : "Legado (TES)",
                String(t.item || ""),
                String(t.productCode || ""),
                String(t.code || ""),
                String(t.description || ""),
                fmtMoney(t.base || 0),
                fmtRate(t.rate || 0),
                fmtMoney(t.value || 0)
            ];
        });
        var itemRows = items.map(function (it) {
            var merch = it.total !== undefined ? it.total : (it.merchandise || 0);
            var leg = it.legacyTotal !== undefined ? it.legacyTotal : (it.legacyTaxTotal || 0);
            var conf = it.configuratorTotal !== undefined ? it.configuratorTotal : (it.configuratorTaxTotal || 0);
            return [
                String(it.item || ""),
                String(it.productCode || ""),
                String(it.tes || ""),
                String(it.cfop || ""),
                fmtMoney(merch),
                fmtMoney(leg),
                fmtMoney(conf),
                String(it.originMode || it.engineLabel || "")
            ];
        });
        var xrayRows = xray.map(function (xr) {
            return [
                String(xr.item || ""),
                String(xr.ruleCode || xr.rule || ""),
                String(xr.ruleDesc || xr.description || ""),
                String(xr.status || ""),
                String(xr.reason || "")
            ];
        });
        var opLabel = ctx.operationType || ctx.operation || "-";
        var refLabel = ctx.referenceDate || ctx.refDate || "-";
        var branchLabel = ctx.branch || "-";
        var partLabel = ctx.participantName || ctx.participantCode || ctx.participant || "Dry-Run";
        var merchVal = sum.merchandiseTotal !== undefined ? sum.merchandiseTotal : (sum.merchandise || 0);
        var effVal = sum.effectiveRate !== undefined ? sum.effectiveRate : (sum.effectiveTaxRate || 0);
        var taxCols = [
            { title: "Origem", align: "left" },
            { title: "Item", align: "center" },
            { title: "Produto", align: "left" },
            { title: "Tributo", align: "left" },
            { title: "Descricao", align: "left" },
            { title: "Base", align: "right" },
            { title: "Aliq (%)", align: "right" },
            { title: "Valor (R$)", align: "right", total: true }
        ];
        var itemCols = [
            { title: "Item", align: "center" },
            { title: "Produto", align: "left" },
            { title: "TES", align: "center" },
            { title: "CFOP", align: "center" },
            { title: "Mercadoria", align: "right", total: true },
            { title: "Legado TES", align: "right", total: true },
            { title: "Config. F2B", align: "right", total: true },
            { title: "Motor", align: "center" }
        ];
        var xrayCols = [
            { title: "Item", align: "center" },
            { title: "Regra F2B", align: "left" },
            { title: "Descricao", align: "left" },
            { title: "Status", align: "center" },
            { title: "Diagnostico", align: "left" }
        ];
        var summaryKpis = [
            { label: "Mercadoria", value: fmtMoney(merchVal), color: "#0d6efd" },
            { label: "Legado (TES)", value: fmtMoney(sum.legacyTaxTotal || 0), color: "#ffc107" },
            { label: "Configurador (F2B)", value: fmtMoney(sum.configuratorTaxTotal || 0), color: "#0dcaf0" },
            { label: "Carga Efetiva", value: fmtRate(effVal), color: "#198754" }
        ];
        var sections = [
            {
                title: "Tributos Calculados (Legado TES x Configurador F2B)",
                columns: taxCols,
                rows: taxRows
            },
            {
                title: "Matriz Produto x Origem",
                columns: itemCols,
                rows: itemRows
            },
            {
                title: "Raio-X F2B (Elegibilidade)",
                columns: xrayCols,
                rows: xrayRows
            }
        ];
        var xrayConf = extractXRayConflicts(data.xray);
        if (xrayConf.items.length) {
            var confCols = [
                { title: "Severidade", align: "center" },
                { title: "Codigo", align: "left" },
                { title: "Item", align: "center" },
                { title: "Produto", align: "left" },
                { title: "F2E_IDTRIB / CLC_IMP", align: "center" },
                { title: "Regras F2B", align: "left" },
                { title: "Diagnostico", align: "left" }
            ];
            var confRows = xrayConf.items.map(function (c) {
                return [
                    String(c.severity || ""),
                    String(c.code || ""),
                    String(c.item || ""),
                    String(c.productCode || ""),
                    String(c.idTrib || c.tribCode || ""),
                    Array.isArray(c.rules) ? c.rules.join(", ") : "",
                    String(c.message || "")
                ];
            });
            sections.push({
                title: "Colisoes F2B / Risco TIT (2601 / CLCT10_UNQ)",
                columns: confCols,
                rows: confRows
            });
        }
        if (diffCtx && diffCtx.diff && Array.isArray(diffCtx.diff.rows) && diffCtx.diff.rows.length) {
            var diffCols = [
                { title: "Status", align: "center" },
                { title: "Origem", align: "left" },
                { title: "Item", align: "center" },
                { title: "Tributo", align: "left" },
                { title: "Valor A (R$)", align: "right", total: true },
                { title: "Valor B (R$)", align: "right", total: true },
                { title: "Delta (R$)", align: "right", total: true }
            ];
            var diffRows = diffCtx.diff.rows.map(function (r) {
                return [
                    String(r.status || ""),
                    r.origin === "CONFIGURATOR" ? "Configurador (F2B)" : "Legado (TES)",
                    String(r.item || ""),
                    String(r.code || ""),
                    fmtMoney(r.valueA || 0),
                    fmtMoney(r.valueB || 0),
                    fmtSignedMoney(r.deltaValue || 0)
                ];
            });
            var cmpTitle = "Comparador Diff (" + (diffCtx.labelA || "Cenario A") + " vs. " + (diffCtx.labelB || "Cenario B") + ")";
            sections.push({
                title: cmpTitle,
                columns: diffCols,
                rows: diffRows
            });
        }
        if (auditData && Array.isArray(auditData.rows) && auditData.rows.length) {
            var audCols = [
                { title: "Regra F2B", align: "left" },
                { title: "Descricao", align: "left" },
                { title: "Status", align: "center" },
                { title: "Participante", align: "left" },
                { title: "Produto", align: "left" },
                { title: "Vlr. Regra (R$)", align: "right", total: true },
                { title: "Carga (%)", align: "right" },
                { title: "Diagnostico", align: "left" }
            ];
            var audRows = auditData.rows.map(function (r) {
                return [
                    String(r.ruleCode || ""),
                    String(r.ruleDesc || ""),
                    String(r.status || ""),
                    String(r.participant || ""),
                    String(r.product || ""),
                    fmtMoney(r.ruleTaxValue || 0),
                    fmtRate(r.effectiveRate || 0),
                    String(r.diagnostic || "")
                ];
            });
            sections.push({
                title: "Auditoria de Cobertura F2B (Lote da Filial)",
                columns: audCols,
                rows: audRows
            });
        }
        if (taxes.length > 0) {
            var trans = computeTaxTransitionSummary(data);
            var transCols = [
                { title: "Regime / Tributo", align: "left" },
                { title: "Qtd.", align: "center" },
                { title: "Valor (R$)", align: "right" },
                { title: "Aliq. Efetiva (%)", align: "right" },
                { title: "Participacao (%)", align: "right" }
            ];
            var transRows = [
                ["Legado Atual (TES)", String(trans.legacyCount), fmtMoney(trans.legacyTotal), fmtRate(trans.legacyRate), fmtRate(trans.legacySharePct)],
                ["Reforma - IBS", String(trans.counts.ibs), fmtMoney(trans.breakdown.ibs), fmtRate(trans.rates.ibs), "-"],
                ["Reforma - CBS", String(trans.counts.cbs), fmtMoney(trans.breakdown.cbs), fmtRate(trans.rates.cbs), "-"],
                ["Reforma - IS (Seletivo)", String(trans.counts.is), fmtMoney(trans.breakdown.is), fmtRate(trans.rates.is), "-"],
                ["Reforma Total (IBS + CBS + IS)", String(trans.reformaCount), fmtMoney(trans.reformaTotal), fmtRate(trans.reformaRate), fmtRate(trans.reformaSharePct)]
            ];
            if (trans.hasOtherConf) {
                transRows.push(["Outros Configurador (F2B)", String(trans.otherConfCount), fmtMoney(trans.otherConfTotal), fmtRate(trans.otherConfRate), fmtRate(trans.otherConfSharePct)]);
            }
            transRows.push(["Delta (Reforma - Legado)", "-", fmtSignedMoney(trans.deltaReformaVsLegacy), fmtSignedRate(trans.deltaRatePp), "-"]);
            sections.push({
                title: "Transicao Tributaria (Legado x Reforma IBS/CBS/IS)",
                columns: transCols,
                rows: transRows
            });
        }
        return {
            id: "taxstudio_evidence_report",
            company: "WebExTaxStudio",
            branch: branchLabel,
            reportCode: "TAXSTUDIO-CONS",
            user: partLabel,
            orientation: "LANDSCAPE",
            title: "WebExTaxStudio - Relatorio Tributario Consolidado",
            subtitle: "Dry-Run Read-Only | Filial " + branchLabel + " | Op " + opLabel + " | Ref " + refLabel,
            footerText: "Simulacao Read-Only MATXFIS/FISA170 - Sem gravacao em tabelas fiscais (SF1/SF2/SD1/SD2/F2D).",
            summary: summaryKpis,
            kpis: summaryKpis,
            columns: taxCols,
            rows: taxRows,
            sections: sections
        };
    }

    function buildEvidencePackageFiles(simData, diffData, labelA, labelB) {
        var data = simData || {};
        var ctx = data.context || {};
        var taxes = Array.isArray(data.taxes) ? data.taxes : [];
        var xray = extractXRayRows(data.xray);
        var files = {};

        var taxCsv = ["Origem;Item;Produto;TES;CFOP;NCM;Tributo;Descricao;Base;Aliquota;Valor"];
        taxes.forEach(function (t) {
            taxCsv.push([
                csvEscapeSemi(t.origin === "CONFIGURATOR" ? "CONFIGURADOR_F2B" : "LEGADO_TES"),
                csvEscapeSemi(t.item || ""),
                csvEscapeSemi(t.productCode || ""),
                csvEscapeSemi(t.tes || ""),
                csvEscapeSemi(t.cfop || ""),
                csvEscapeSemi(t.ncm || ""),
                csvEscapeSemi(t.code || ""),
                csvEscapeSemi(t.description || ""),
                Number(t.base || 0).toFixed(2),
                Number(t.rate || 0).toFixed(4),
                Number(t.value || 0).toFixed(2)
            ].join(";"));
        });
        files["tributos.csv"] = "\uFEFF" + taxCsv.join("\r\n");

        var xrayCsv = ["Item;Produto;Regra;Descricao;Status;Vigencia;UF_F21;Participante_F22;Produto_F24;Operacao_F23;Diagnostico"];
        xray.forEach(function (xr) {
            var gates = xr.gates || {};
            var gVig = gates.vigencia || gates.validity || {};
            var gOd  = gates.origemDest || gates.uf || {};
            var gPa  = gates.participante || gates.participant || {};
            var gPr  = gates.produto || gates.product || {};
            var gOp  = gates.operacao || gates.operation || {};
            xrayCsv.push([
                csvEscapeSemi(xr.item || ""),
                csvEscapeSemi(xr.productCode || ""),
                csvEscapeSemi(xr.ruleCode || xr.rule || ""),
                csvEscapeSemi(xr.ruleDesc || xr.description || ""),
                csvEscapeSemi(xr.status || ""),
                csvEscapeSemi(gVig.state || gVig.status || "-"),
                csvEscapeSemi(gOd.state || gOd.status || "-"),
                csvEscapeSemi(gPa.state || gPa.status || "-"),
                csvEscapeSemi(gPr.state || gPr.status || "-"),
                csvEscapeSemi(gOp.state || gOp.status || "-"),
                csvEscapeSemi(xr.reason || "")
            ].join(";"));
        });
        files["raiox_f2b.csv"] = "\uFEFF" + xrayCsv.join("\r\n");
        var zipConf = extractXRayConflicts(data.xray);
        if (zipConf.items.length) {
            var confCsv = ["Severidade;Codigo;Item;Produto;F2E_IDTRIB_CLC_IMP;Tributo_F2B;Qtd_Regras;Regras_F2B;Diagnostico"];
            zipConf.items.forEach(function (c) {
                confCsv.push([
                    csvEscapeSemi(c.severity || ""),
                    csvEscapeSemi(c.code || ""),
                    csvEscapeSemi(c.item || ""),
                    csvEscapeSemi(c.productCode || ""),
                    csvEscapeSemi(c.idTrib || ""),
                    csvEscapeSemi(c.tribCode || ""),
                    String(c.count || 0),
                    csvEscapeSemi(Array.isArray(c.rules) ? c.rules.join(", ") : ""),
                    csvEscapeSemi(c.message || "")
                ].join(";"));
            });
            files["conflitos_f2b_tit.csv"] = "\uFEFF" + confCsv.join("\r\n");
        }

        var memMd = ["# Memoria de Calculo - WebExTaxStudio", ""];
        taxes.forEach(function (t, idx) {
            memMd.push("## " + (idx + 1) + ". " + (t.code || "TRIBUTO") + " (Item " + (t.item || "-") + ")");
            memMd.push(buildMemoryMarkdown(t, ctx, data.xray));
            memMd.push("");
        });
        files["memoria_calculo.md"] = memMd.join("\n");
        files["simulacao.json"] = JSON.stringify(data, null, 2);

        if (diffData && Array.isArray(diffData.rows)) {
            files["comparativo_diff.md"] = buildCompareMarkdown(diffData, labelA || "Cenario A", labelB || "Cenario B");
        }

        var manifest = [
            "WebExTaxStudio - Pacote de Evidencia Tributaria (Offline)",
            "Gerado em: " + new Date().toISOString(),
            "Filial: " + (ctx.branch || "-"),
            "Operacao: " + (ctx.operationType || ctx.operation || "-") + " | Tipo Doc: " + (ctx.docType || "N"),
            "Participante: " + (ctx.participantCode || ctx.participant || "-") + "/" + (ctx.participantStore || ctx.unit || "-"),
            "Tributos: " + taxes.length + " | Regras F2B auditadas: " + xray.length,
            "Arquivos incluidos:",
            Object.keys(files).map(function (k) { return " - " + k; }).join("\n")
        ];
        files["MANIFEST.txt"] = manifest.join("\n");
        return files;
    }

    function ensureFwLoading() {
        var fw = globalScope.FWWebEx || (globalScope.FWWebEx = {});
        if (fw.Loading) {
            return fw.Loading;
        }
        var _asset = "";
        var _depth = 0;
        var _el = null;
        function ensureEl() {
            if (!globalScope.document || !globalScope.document.body) { return null; }
            if (_el && globalScope.document.body.contains(_el)) { return _el; }
            var existing = globalScope.document.getElementById("fwwebex_loading_overlay");
            if (existing) { _el = existing; return _el; }
            _el = globalScope.document.createElement("div");
            _el.id = "fwwebex_loading_overlay";
            _el.className = "fwwebex-loading-overlay";
            _el.setAttribute("role", "status");
            _el.setAttribute("aria-live", "polite");
            _el.style.display = "none";
            globalScope.document.body.appendChild(_el);
            return _el;
        }
        function show(title, subtitle) {
            _depth += 1;
            var el = ensureEl();
            if (!el) { return; }
            var safe = getSafe();
            var imgHtml = _asset
                ? '<img class="fwwebex-loading-svg" src="' + safe.escHtml(_asset) + '" alt="FWWebEx - Carregando" />'
                : '<div class="spinner-border text-info" role="status" aria-hidden="true"></div>';
            el.innerHTML =
                '<div class="fwwebex-loading-card">' +
                    imgHtml +
                    '<div class="fwwebex-loading-title">' + safe.escHtml(title || "Processando...") + "</div>" +
                    (subtitle ? '<div class="fwwebex-loading-sub">' + safe.escHtml(subtitle) + "</div>" : "") +
                "</div>";
            el.style.display = "flex";
        }
        function hide(force) {
            _depth = force ? 0 : Math.max(0, _depth - 1);
            if (_depth > 0) { return; }
            if (_el) { _el.style.display = "none"; }
        }
        function update(title, subtitle) {
            if (!_el || _el.style.display === "none") { return; }
            var tEl = _el.querySelector(".fwwebex-loading-title");
            if (tEl && title != null) { tEl.textContent = String(title); }
            var sEl = _el.querySelector(".fwwebex-loading-sub");
            if (sEl && subtitle != null) { sEl.textContent = String(subtitle); }
        }
        fw.Loading = {
            setAsset: function (uri) { if (uri) { _asset = String(uri); } },
            getAsset: function () { return _asset; },
            show: show,
            update: update,
            hide: hide
        };
        return fw.Loading;
    }

    function resolveLoadingMeta(action, params) {
        var act = String(action || "").toLowerCase();
        var prm = params || {};
        if (act === ACT_HEALTH) {
            return {
                title: "Verificando ambiente Protheus...",
                subtitle: "Validando MATXFIS e dicionario fiscal (F2B / CIN / SF4)"
            };
        }
        if (act === ACT_SIMULATE) {
            var nItems = Array.isArray(prm.items) ? prm.items.length : 0;
            return {
                title: "Executando simulacao tributaria...",
                subtitle: nItems > 0
                    ? ("Processando " + nItems + " item(ns) no MATXFIS / FISA170 (Read-Only Dry-Run)")
                    : "Processando MATXFIS / FISA170 em memoria (Read-Only Dry-Run)"
            };
        }
        if (act === "seed") {
            var rCode = String(prm.ruleCode || "").trim();
            return {
                title: rCode ? ("Montando cenario da regra " + rCode + "...") : "Montando cenario pela regra F2B...",
                subtitle: "Resolvendo perfis F21 / F22 / F23 / F24 e preparando simulacao"
            };
        }
        if (act === ACT_BATCH) {
            var bMode = String(prm.mode || "").toLowerCase();
            if (bMode === "audit_rules") {
                var rLim = Number(prm.limit || 20);
                var dtTag = prm.docType === "D" ? " | Devolucao" : (prm.docType === "B" ? " | Beneficiamento" : "");
                var limTxt = rLim >= 500 ? "todas ate 500 regras" : ("ate " + rLim + " regras");
                return {
                    title: "Auditando regras F2B da filial...",
                    subtitle: "Executando bateria Read-Only (" + limTxt + dtTag + ") no MATXFIS / FISA170"
                };
            }
            if (bMode === "sb1") {
                var sLim = Number(prm.limit || 10);
                return {
                    title: "Montando lote de produtos (SB1 / CSV)...",
                    subtitle: "Selecionando ate " + sLim + " item(ns), TES e participante no Protheus"
                };
            }
            if (bMode === "invoice") {
                return {
                    title: "Clonando Nota Fiscal (Read-Only)...",
                    subtitle: "Lendo cabecalho e itens reais (SF1/SD1 ou SF2/SD2)"
                };
            }
            return {
                title: "Processando lote no Protheus...",
                subtitle: "Aguardando retorno da operacao em lote"
            };
        }
        if (act === "compare") {
            return {
                title: "Comparando cenarios tributarios...",
                subtitle: "Calculando diferencas entre cenarios"
            };
        }
        return {
            title: "Aguardando resposta do Protheus...",
            subtitle: "Comunicacao via FWWebEx TWebChannel"
        };
    }

    function resolveTimeoutMs(action, params) {
        var act = String(action || "").toLowerCase();
        var prm = params || {};
        if (prm._timeoutMs !== undefined && Number(prm._timeoutMs) > 0) {
            return Math.min(600000, Math.max(50, Math.round(Number(prm._timeoutMs))));
        }
        var cfg = globalScope.FWWebExTaxStudioConfig || {};
        if (cfg.timeoutMs !== undefined && Number(cfg.timeoutMs) > 0) {
            return Math.min(600000, Math.max(5000, Math.round(Number(cfg.timeoutMs))));
        }
        if (act === ACT_BATCH) {
            var bMode = String(prm.mode || "").toLowerCase();
            if (bMode === "audit_rules") {
                var ruleLim = Math.max(1, Number(prm.limit || 15));
                return Math.min(600000, 120000 + (ruleLim * 6000));
            }
            if (bMode === "sb1") {
                var sb1Lim = Math.max(1, Number(prm.limit || 10));
                return Math.min(600000, 90000 + (sb1Lim * 600));
            }
            return 120000;
        }
        if (act === ACT_SIMULATE || act === "compare") {
            var itemCount = Array.isArray(prm.items) ? prm.items.length : 1;
            var extraItems = Math.max(0, itemCount - 1);
            return Math.min(600000, 90000 + (extraItems * 15000));
        }
        return 30000;
    }

    function createClient(doc, bridge) {
        var pending = new Map();
        var timedOutReqs = new Map();
        var inFlightCount = 0;
        var manualSubmitBusy = false;
        var manualSubmitTimer = null;
        var unsubscribe = null;

        function showLoading(title, subtitle) {
            var ldr = ensureFwLoading();
            if (ldr && typeof ldr.show === "function") {
                ldr.show(title, subtitle);
            }
        }

        function hideLoading(force) {
            var ldr = globalScope.FWWebEx && globalScope.FWWebEx.Loading;
            if (ldr && typeof ldr.hide === "function") {
                ldr.hide(!!force);
            }
        }

        function beginManualSubmitLoading() {
            if (manualSubmitBusy) { return; }
            manualSubmitBusy = true;
            showLoading("Executando simulacao manual...", "Processando MATXFIS / FISA170 em memoria (Read-Only Dry-Run)");
            if (manualSubmitTimer) { clearTimeout(manualSubmitTimer); }
            manualSubmitTimer = setTimeout(function () {
                endManualSubmitLoading();
            }, 185000);
        }

        function endManualSubmitLoading() {
            if (manualSubmitTimer) {
                clearTimeout(manualSubmitTimer);
                manualSubmitTimer = null;
            }
            if (!manualSubmitBusy) { return; }
            manualSubmitBusy = false;
            hideLoading(false);
        }
        var lastSimData = null;
        var lastAuditData = null;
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
            var txt = String(message || "");
            if (lvl === "success") {
                lastSuccessAt = Date.now();
            }
            if (lvl === "error" && txt.indexOf("FWWEBEX_FORMVIEW_SUBMIT_RESULT") !== -1 && (inFlightCount > 0 || (lastSuccessAt > 0 && (Date.now() - lastSuccessAt) < 15000))) {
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

        var memDragPos = { dx: 0, dy: 0 };

        function syncMemoryExpandButton(isFull) {
            var expBtn = doc && doc.getElementById ? doc.getElementById("taxstudio-btn-expand-memory") : null;
            if (!expBtn) { return; }
            expBtn.setAttribute("aria-pressed", isFull ? "true" : "false");
            expBtn.setAttribute("title", isFull ? "Restaurar" : "Expandir");
            expBtn.setAttribute("aria-label", isFull ? "Restaurar" : "Expandir");
            expBtn.innerHTML = isFull ? "&#x2750;" : "&#x26F6;";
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
                bodyEl.innerHTML = renderMemoryModalHtml(row, lastSimData && lastSimData.xray);
                bodyEl.scrollTop = 0;
            }
            if (modal) {
                modal.classList.remove("d-none");
                var fw = globalScope.FWWebEx || {};
                var dialogEl = modal.querySelector ? modal.querySelector(".taxstudio-modal-dialog") : null;
                var headerEl = doc.getElementById("taxstudio-memory-header");
                if (dialogEl && headerEl && !dialogEl.__taxDragBound) {
                    if (fw.Modal && typeof fw.Modal.bindDrag === "function") {
                        fw.Modal.bindDrag(headerEl, dialogEl, {
                            isMaximized: function () { return dialogEl.classList && dialogEl.classList.contains("modal-fullscreen"); },
                            getPos: function () { return memDragPos; },
                            setPos: function (dx, dy) { memDragPos = { dx: dx, dy: dy }; }
                        });
                    }
                    if (typeof headerEl.addEventListener === "function") {
                        headerEl.addEventListener("dblclick", function (ev) {
                            if (ev && ev.target && ev.target.closest && ev.target.closest("button")) { return; }
                            toggleMemoryExpand();
                        });
                    }
                    dialogEl.__taxDragBound = true;
                }
            }
        }

        function toggleMemoryExpand() {
            if (!doc) { return false; }
            var modal = doc.getElementById("taxstudio-memory-modal");
            var dialogEl = modal && modal.querySelector ? modal.querySelector(".taxstudio-modal-dialog") : null;
            if (!dialogEl || !dialogEl.classList) { return false; }
            var isFull = dialogEl.classList.toggle("modal-fullscreen");
            if (isFull) {
                memDragPos = { dx: 0, dy: 0 };
                if (dialogEl.style) {
                    dialogEl.style.transform = "";
                    dialogEl.style.width = "";
                    dialogEl.style.height = "";
                }
            }
            syncMemoryExpandButton(isFull);
            return isFull;
        }

        function buildActiveDiffContext() {
            var snapA = getSnapshot(compareIdxA);
            var snapB = getSnapshot(compareIdxB);
            if (!snapA || !snapB || !snapA.data || !snapB.data || compareIdxA === compareIdxB) {
                return null;
            }
            return {
                diff: computeScenarioDiff(snapA.data, snapB.data),
                labelA: snapA.label || "Cenario A",
                labelB: snapB.label || "Cenario B"
            };
        }

        function openSimulationReport() {
            if (!lastSimData || !Array.isArray(lastSimData.taxes) || !lastSimData.taxes.length) {
                pushCenterMessage("warning", "Execute uma simulacao antes de gerar o relatorio.", true);
                return;
            }
            var fw = globalScope.FWWebEx || {};
            if (fw.Report && typeof fw.Report.openQuickReport === "function") {
                fw.Report.openQuickReport(buildSimulationReportConfig(lastSimData, buildActiveDiffContext(), lastAuditData));
            } else {
                pushCenterMessage("info", "WebExReport indisponivel no momento; utilize Copiar Evidencia (Markdown).", true);
            }
        }

        function openSimulationCarousel() {
            if (!lastSimData || !Array.isArray(lastSimData.taxes) || !lastSimData.taxes.length) {
                pushCenterMessage("warning", "Execute uma simulacao antes de abrir o Carrossel.", true);
                return;
            }
            var fw = globalScope.FWWebEx || {};
            if (fw.Report && typeof fw.Report.openCarousel === "function") {
                fw.Report.openCarousel(buildSimulationReportConfig(lastSimData, buildActiveDiffContext(), lastAuditData));
            } else {
                openSimulationReport();
            }
        }

        function getSnapshot(idx) {
            var n = Number(idx);
            if (!Number.isInteger(n) || n < 0 || n >= snapshots.length) { return null; }
            return snapshots[n] || null;
        }

        function downloadEvidenceZip() {
            if (!lastSimData || !Array.isArray(lastSimData.taxes) || !lastSimData.taxes.length) {
                pushCenterMessage("warning", "Execute uma simulacao antes de gerar o Pacote .ZIP.", true);
                return;
            }
            var fw = globalScope.FWWebEx || {};
            var snapA = getSnapshot(compareIdxA);
            var snapB = getSnapshot(compareIdxB);
            var diffData = (snapA && snapB && snapA.data && snapB.data) ? computeScenarioDiff(snapA.data, snapB.data) : null;
            var filesMap = buildEvidencePackageFiles(lastSimData, diffData, snapA && snapA.label, snapB && snapB.label);
            if (fw.FileConverter && typeof fw.FileConverter.buildZipBytes === "function" && globalScope.Blob && globalScope.URL) {
                var zipBytes = fw.FileConverter.buildZipBytes(filesMap);
                var blob = new globalScope.Blob([zipBytes], { type: "application/zip" });
                var url = globalScope.URL.createObjectURL(blob);
                var branchTag = String((lastSimData.context && lastSimData.context.branch) || "01").replace(/[^A-Za-z0-9_-]/g, "");
                var fileName = "webex-tax-studio-evidencia-" + branchTag + ".zip";
                var a = doc.createElement("a");
                a.href = url;
                a.download = fileName;
                doc.body.appendChild(a);
                a.click();
                doc.body.removeChild(a);
                setTimeout(function () { globalScope.URL.revokeObjectURL(url); }, 1000);
                pushCenterMessage("success", "Pacote .ZIP de evidencia gerado: " + fileName, false);
            } else {
                pushCenterMessage("info", "WebExFileConverter indisponivel no momento; utilize Copiar Evidencia (Markdown).", true);
            }
        }

        function openCompareReport() {
            var snapA = getSnapshot(compareIdxA);
            var snapB = getSnapshot(compareIdxB);
            if (!snapA || !snapB || !snapA.data || !snapB.data) {
                pushCenterMessage("warning", "Selecione dois cenarios antes de gerar o relatorio Diff.", true);
                return;
            }
            var diff = computeScenarioDiff(snapA.data, snapB.data);
            var fw = globalScope.FWWebEx || {};
            if (fw.Report && typeof fw.Report.openQuickReport === "function") {
                var rows = (diff.rows || []).map(function (r) {
                    return [
                        String(r.status || ""),
                        r.origin === "CONFIGURATOR" ? "Configurador (F2B)" : "Legado (TES)",
                        String(r.item || ""),
                        String(r.code || ""),
                        fmtMoney(r.valueA || 0),
                        fmtMoney(r.valueB || 0),
                        fmtSignedMoney(r.deltaValue || 0)
                    ];
                });
                var cmpCols = [
                    { title: "Status", align: "center" },
                    { title: "Origem", align: "left" },
                    { title: "Item", align: "center" },
                    { title: "Tributo", align: "left" },
                    { title: "Valor A (R$)", align: "right", total: true },
                    { title: "Valor B (R$)", align: "right", total: true },
                    { title: "Delta (R$)", align: "right", total: true }
                ];
                var dSum = diff.summary || {};
                var brCtx = (snapB.data && snapB.data.context && snapB.data.context.branch) || (snapA.data && snapA.data.context && snapA.data.context.branch) || "-";
                var cmpSummary = [
                    { label: "Delta Mercadoria", value: fmtSignedMoney(dSum.deltaMerch || 0), color: "#0d6efd" },
                    { label: "Delta Legado (TES)", value: fmtSignedMoney(dSum.deltaLegacy || 0), color: "#ffc107" },
                    { label: "Delta Configurador (F2B)", value: fmtSignedMoney(dSum.deltaConf || 0), color: "#0dcaf0" },
                    { label: "Delta Carga Efetiva", value: fmtSignedRate(dSum.deltaRate || 0), color: "#198754" }
                ];
                fw.Report.openQuickReport({
                    id: "taxstudio_compare_report",
                    company: "WebExTaxStudio",
                    branch: brCtx,
                    reportCode: "TAXSTUDIO-DIFF",
                    user: "Comparador Diff",
                    orientation: "LANDSCAPE",
                    title: "WebExTaxStudio - Comparador Diff de Cenarios",
                    subtitle: (snapA.label || "Cenario A") + " vs. " + (snapB.label || "Cenario B"),
                    footerText: "Comparativo Read-Only Cen. A (Base) vs. Cen. B (Comparado) - WebExTaxStudio.",
                    summary: cmpSummary,
                    kpis: cmpSummary,
                    columns: cmpCols,
                    rows: rows,
                    sections: [
                        {
                            title: "Comparativo de Tributos (Cenario A vs. Cenario B)",
                            columns: cmpCols,
                            rows: rows
                        }
                    ]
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
                var dialogEl = modal.querySelector ? modal.querySelector(".taxstudio-modal-dialog") : null;
                if (dialogEl) {
                    if (dialogEl.classList) { dialogEl.classList.remove("modal-fullscreen"); }
                    if (dialogEl.style) {
                        dialogEl.style.transform = "";
                        dialogEl.style.width = "";
                        dialogEl.style.height = "";
                    }
                }
                memDragPos = { dx: 0, dy: 0 };
                syncMemoryExpandButton(false);
            }
        }

        function copyCurrentMemory() {
            if (!lastMemoryRow) { return; }
            var md = buildMemoryMarkdown(lastMemoryRow, lastSimData && lastSimData.context, lastSimData && lastSimData.xray);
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
                    endManualSubmitLoading();
                    renderSimulation({ ok: true, data: maybeEvt.taxSimulation });
                } else if (evtUp.indexOf("FORMVIEW_SUBMIT_RESULT") !== -1) {
                    endManualSubmitLoading();
                }
                updateMsgBadge();
                return;
            }
            var envelope = parseResponseEnvelope(rawContent);
            var reqId = envelope && envelope.requestId;
            if (reqId && pending.has(reqId)) {
                var entry = pending.get(reqId);
                pending.delete(reqId);
                if (entry.softTimer) { clearTimeout(entry.softTimer); }
                if (entry.hardTimer) { clearTimeout(entry.hardTimer); }
                inFlightCount = Math.max(0, inFlightCount - 1);
                hideLoading(false);
                entry.resolve(envelope);
            } else if (reqId && timedOutReqs.has(reqId)) {
                var lateAction = timedOutReqs.get(reqId);
                timedOutReqs.delete(reqId);
                if (lateAction === ACT_SIMULATE && envelope && envelope.ok && envelope.data) {
                    renderSimulation(envelope);
                    pushCenterMessage("info", "Simulacao tardia concluida pelo Protheus e aplicada na tela.", false);
                }
            }
        }

        function attachBridge() {
            if (!bridge || typeof bridge.onAdvplToJs !== "function") {
                return;
            }
            unsubscribe = bridge.onAdvplToJs(onAdvplMessage);
        }

        function send(action, params) {
            var timeoutMs = resolveTimeoutMs(action, params);
            var cleanParams = params || {};
            if (cleanParams._timeoutMs !== undefined) {
                cleanParams = Object.assign({}, cleanParams);
                delete cleanParams._timeoutMs;
            }
            var payload = buildRequestPayload(action, cleanParams);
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
                inFlightCount += 1;
                var loadMeta = resolveLoadingMeta(payload.action, cleanParams);
                showLoading(loadMeta.title, loadMeta.subtitle);
                var entry = { resolve: resolve, softTimer: null, hardTimer: null, action: payload.action };
                if (timeoutMs >= 15000 && (payload.action === ACT_SIMULATE || payload.action === "compare")) {
                    var softMs = Math.min(10000, Math.floor(timeoutMs / 3));
                    entry.softTimer = setTimeout(function () {
                        if (pending.has(payload.requestId)) {
                            pushCenterMessage("info", "Calculo fiscal em andamento no Protheus (MATXFIS/FISA170)... aguarde.", false);
                        }
                    }, softMs);
                }
                entry.hardTimer = setTimeout(function () {
                    if (!pending.has(payload.requestId)) {
                        return;
                    }
                    pending.delete(payload.requestId);
                    if (entry.softTimer) { clearTimeout(entry.softTimer); }
                    inFlightCount = Math.max(0, inFlightCount - 1);
                    hideLoading(false);
                    timedOutReqs.set(payload.requestId, payload.action);
                    if (timedOutReqs.size > 20) {
                        var firstKey = timedOutReqs.keys().next().value;
                        timedOutReqs.delete(firstKey);
                    }
                    var secs = Math.round(timeoutMs / 1000);
                    resolve({
                        requestId: payload.requestId,
                        action: payload.action,
                        ok: false,
                        error: {
                            code: "TIMEOUT",
                            timeoutMs: timeoutMs,
                            message: "Tempo limite atingido (" + secs + "s) aguardando resposta do Protheus para '" + payload.action + "'."
                        }
                    });
                }, timeoutMs);
                pending.set(payload.requestId, entry);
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
            var transEl = doc.getElementById("tax-sim-transition");
            var matrixEl = doc.getElementById("tax-sim-items-matrix");
            var resEl = doc.getElementById("tax-sim-results");
            var selEl = doc.getElementById("tax-sim-item-filter");
            if (transEl) {
                transEl.innerHTML = renderTaxTransitionHtml(computeTaxTransitionSummary(lastSimData));
            }
            if (matrixEl) {
                matrixEl.innerHTML = renderItemMatrixHtml(lastSimData.items, activeItemFilter);
            }
            if (resEl) {
                resEl.innerHTML = renderSimulationTableHtml(lastSimData.taxes, activeOriginFilter, activeItemFilter, lastSimData.xray);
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

            var xrConf = extractXRayConflicts(xr);
            var xrBadge = doc.getElementById("taxstudio-tab-xray-count");
            if (xrBadge) {
                xrBadge.textContent = xrConf.critical > 0 ? (String(sum.totalRules || 0) + " !") : String(sum.totalRules || 0);
                xrBadge.className = xrConf.critical > 0 ? "badge bg-danger ms-1" : (xrConf.warning > 0 ? "badge bg-warning text-dark ms-1" : ((sum.totalRules || 0) > 0 ? "badge bg-info ms-1" : "badge bg-secondary ms-1"));
                if (xrConf.total > 0) {
                    xrBadge.setAttribute("title", xrConf.critical + " colisao(oes) critica(s) TIT 2601 | " + xrConf.warning + " sobreposicao(oes) F2B");
                } else {
                    xrBadge.removeAttribute("title");
                }
            }
            var resEl = doc.getElementById("tax-xray-results");
            if (resEl) {
                resEl.innerHTML = renderXRayConflictsHtml(xr) + renderXRayTableHtml(xr.rows, activeXRayStatus, activeXRayItem, activeXRayQuery);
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
            pending.forEach(function (entry) {
                if (entry && entry.softTimer) { clearTimeout(entry.softTimer); }
                if (entry && entry.hardTimer) { clearTimeout(entry.hardTimer); }
            });
            pending.clear();
            timedOutReqs.clear();
            inFlightCount = 0;
            endManualSubmitLoading();
            hideLoading(true);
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
            openSimulationCarousel: openSimulationCarousel,
            downloadEvidenceZip: downloadEvidenceZip,
            openCompareReport: openCompareReport,
            setAuditBatchData: function (auditData) { lastAuditData = auditData || null; },
            closeMemoryModal: closeMemoryModal,
            copyCurrentMemory: copyCurrentMemory,
            beginManualSubmitLoading: beginManualSubmitLoading,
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

    function bindDynamicScenarioGenerator(doc, root, client) {
        var btnManual = doc.getElementById("taxstudio-mode-manual");
        var btnToggle = doc.getElementById("taxstudio-btn-toggle-dyn");
        var lockBadge = doc.getElementById("taxstudio-dyn-lock-badge");
        var drawer = doc.getElementById("taxstudio-dyn-drawer");
        var resolvedBar = doc.getElementById("taxstudio-dyn-resolved-bar");
        var resolvedSummary = doc.getElementById("taxstudio-dyn-resolved-summary");
        var btnTransfer = doc.getElementById("taxstudio-btn-transfer-manual");

        function isReadOnlyNavControl(el) {
            if (!el) { return false; }
            if (el.closest && el.closest("#taxstudio-sim-subbar")) { return true; }
            if (el.classList && (el.classList.contains("taxstudio-sim-subtab") || el.classList.contains("taxstudio-sim-mode-btn") || el.classList.contains("page-link"))) { return true; }
            if (el.hasAttribute && (
                el.hasAttribute("data-fwwebex-browse-refresh") ||
                el.hasAttribute("data-fwwebex-browse-page") ||
                el.hasAttribute("data-fwwebex-browse-export") ||
                el.hasAttribute("data-fwwebex-browse-search") ||
                el.hasAttribute("data-fwwebex-browse-pagesize") ||
                el.hasAttribute("data-fwwebex-fv-search") ||
                el.hasAttribute("data-fwwebex-collapse")
            )) {
                return true;
            }
            if (el.closest && (el.closest(".pagination") || el.closest(".dropdown"))) { return true; }
            return false;
        }

        function setManualFormLocked(locked) {
            var fvRoot = doc.getElementById("fv_taxstudio_sim");
            if (!fvRoot) { return; }
            var controls = fvRoot.querySelectorAll("input, select, textarea, button");
            controls.forEach(function (el) {
                if (isReadOnlyNavControl(el)) { return; }
                if (locked) {
                    if (!el.disabled) {
                        el.disabled = true;
                        el.setAttribute("data-taxstudio-dyn-locked", "1");
                    }
                } else {
                    if (el.getAttribute("data-taxstudio-dyn-locked") === "1") {
                        el.disabled = false;
                        el.removeAttribute("data-taxstudio-dyn-locked");
                    }
                }
            });
        }

        function applySimInputMode(mode) {
            var isDyn = String(mode || "manual").toLowerCase() === "dynamic";
            if (root) {
                root.classList.toggle("taxstudio-mode-dynamic", isDyn);
            }
            if (drawer) {
                drawer.classList.toggle("d-none", !isDyn);
            }
            if (lockBadge) {
                lockBadge.classList.toggle("d-none", !isDyn);
            }
            if (btnManual) {
                btnManual.classList.toggle("active", !isDyn);
            }
            if (btnToggle) {
                btnToggle.classList.toggle("active", isDyn);
            }
            setManualFormLocked(isDyn);
        }

        if (btnManual) {
            btnManual.addEventListener("click", function () {
                applySimInputMode("manual");
            });
        }
        if (btnToggle && drawer) {
            btnToggle.addEventListener("click", function () {
                var willBeDyn = drawer.classList.contains("d-none");
                applySimInputMode(willBeDyn ? "dynamic" : "manual");
            });
        }
        if (btnTransfer) {
            btnTransfer.addEventListener("click", function () {
                applySimInputMode("manual");
                client.pushCenterMessage("info", "Cenario transferido para o modo Manual. Edite os campos e clique em Confirmar para simular.", false);
            });
        }

        var dynTabs = doc.querySelectorAll(".taxstudio-dyn-tab");
        var paneMap = {
            rule: doc.getElementById("taxstudio-dyn-pane-rule"),
            sb1: doc.getElementById("taxstudio-dyn-pane-sb1"),
            invoice: doc.getElementById("taxstudio-dyn-pane-invoice"),
            audit: doc.getElementById("taxstudio-dyn-pane-audit")
        };
        function activateDynTab(key) {
            var target = String(key || "rule");
            dynTabs.forEach(function (b) {
                b.classList.toggle("active", (b.getAttribute("data-dyn-tab") || "rule") === target);
            });
            Object.keys(paneMap).forEach(function (k) {
                if (paneMap[k]) {
                    paneMap[k].classList.toggle("d-none", k !== target);
                }
            });
        }
        dynTabs.forEach(function (tabBtn) {
            tabBtn.addEventListener("click", function () {
                activateDynTab(tabBtn.getAttribute("data-dyn-tab") || "rule");
            });
        });

        function syncLookupPair(inpId, btnId, opVal, docTypeVal) {
            var effOp = (opVal === "S" || opVal === "E") ? opVal : "E";
            var src = resolveParticipantSource(effOp, docTypeVal || "N");
            var inp = doc.getElementById(inpId);
            var btn = doc.getElementById(btnId);
            if (inp) { inp.setAttribute("data-fwwebex-lookup", src.lookupCode); }
            if (btn) { btn.setAttribute("data-fwwebex-lookup-btn", src.lookupCode); }
        }

        function syncDynamicFieldLocks() {
            var partModeEl = doc.getElementById("tax-dyn-partmode");
            var prodModeEl = doc.getElementById("tax-dyn-prodmode");
            var cfopModeEl = doc.getElementById("tax-dyn-cfopmode");
            var ufModeEl = doc.getElementById("tax-dyn-ufmode");
            var vigModeEl = doc.getElementById("tax-dyn-vigmode");
            var sb1PartModeEl = doc.getElementById("tax-dyn-sb1-partmode");

            var states = resolveDynamicFieldStates({
                partMode: partModeEl ? partModeEl.value : "MATCH",
                prodMode: prodModeEl ? prodModeEl.value : "BOTH",
                cfopMode: cfopModeEl ? cfopModeEl.value : "MATCH",
                ufMode: ufModeEl ? ufModeEl.value : "MATCH",
                vigMode: vigModeEl ? vigModeEl.value : "IN",
                sb1PartMode: sb1PartModeEl ? sb1PartModeEl.value : "AUTO"
            });

            var partInp = doc.getElementById("tax-dyn-part");
            var partBtn = doc.getElementById("tax-dyn-part-f3");
            if (partInp) {
                partInp.disabled = states.partDisabled;
                partInp.placeholder = states.partDisabled ? "Automatico pela regra F22" : "Selecione via F3";
            }
            if (partBtn) { partBtn.disabled = states.partDisabled; }

            var prodInp = doc.getElementById("tax-dyn-prod");
            var prodBtn = doc.getElementById("tax-dyn-prod-f3");
            if (prodInp) {
                prodInp.disabled = states.prodDisabled;
                prodInp.placeholder = states.prodDisabled ? "Automatico pela regra F24" : "Selecione via F3";
            }
            if (prodBtn) { prodBtn.disabled = states.prodDisabled; }

            var cfopInp = doc.getElementById("tax-dyn-cfop");
            if (cfopInp) {
                cfopInp.disabled = states.cfopDisabled;
                cfopInp.placeholder = states.cfopDisabled ? "Automatico pela regra F23" : "Ex: 5102";
            }

            var ufInp = doc.getElementById("tax-dyn-uf");
            if (ufInp) {
                ufInp.disabled = states.ufDisabled;
                ufInp.placeholder = states.ufDisabled ? "Automatico pela regra F21" : "Ex: SP";
            }

            var dateInp = doc.getElementById("tax-dyn-rule-date");
            if (dateInp) { dateInp.disabled = states.dateDisabled; }

            var sb1PartInp = doc.getElementById("tax-dyn-sb1-part");
            var sb1PartBtn = doc.getElementById("tax-dyn-sb1-part-f3");
            if (sb1PartInp) {
                sb1PartInp.disabled = states.sb1PartDisabled;
                sb1PartInp.placeholder = states.sb1PartDisabled ? "Automatico (1o ativo)" : "Selecione via F3";
            }
            if (sb1PartBtn) { sb1PartBtn.disabled = states.sb1PartDisabled; }

            var ruleOp = doc.getElementById("tax-dyn-rule-op");
            var ruleDt = doc.getElementById("tax-dyn-rule-doctype");
            syncLookupPair("tax-dyn-part", "tax-dyn-part-f3", ruleOp ? ruleOp.value : "E", ruleDt ? ruleDt.value : "N");

            var sb1Op = doc.getElementById("tax-dyn-sb1-op");
            var sb1Dt = doc.getElementById("tax-dyn-sb1-doctype");
            syncLookupPair("tax-dyn-sb1-part", "tax-dyn-sb1-part-f3", sb1Op ? sb1Op.value : "E", sb1Dt ? sb1Dt.value : "N");
        }

        [
            "tax-dyn-partmode", "tax-dyn-prodmode", "tax-dyn-cfopmode",
            "tax-dyn-ufmode", "tax-dyn-vigmode", "tax-dyn-rule-op",
            "tax-dyn-rule-doctype", "tax-dyn-sb1-partmode",
            "tax-dyn-sb1-op", "tax-dyn-sb1-doctype"
        ].forEach(function (id) {
            var el = doc.getElementById(id);
            if (el) { el.addEventListener("change", syncDynamicFieldLocks); }
        });
        syncDynamicFieldLocks();

        function showResolvedBar(resolved) {
            if (!resolvedBar || !resolvedSummary || !resolved) { return; }
            resolvedSummary.innerHTML = renderResolvedScenarioBarHtml(resolved);
            resolvedBar.classList.remove("d-none");
        }

        function toIsoDate(yyyymmdd) {
            var s = String(yyyymmdd || "").replace(/[^0-9]/g, "");
            if (s.length === 8) {
                return s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8);
            }
            return String(yyyymmdd || "");
        }

        function setFv(field, val, fireChange) {
            var el = doc.querySelector('[data-fwwebex-fv-field="' + field + '"]');
            if (el && val !== undefined && val !== null) {
                el.value = String(val);
                if (fireChange) {
                    el.dispatchEvent(new Event("change", { bubbles: true }));
                }
            }
        }

        function mirrorHeaderToFormView(d) {
            if (!d) { return; }
            if (d.operationType) { setFv("T_OPTYPE", d.operationType, false); }
            if (d.docType) { setFv("T_TIPONF", d.docType, false); }
            if (d.referenceDate) { setFv("T_DATA", toIsoDate(d.referenceDate), false); }
            if (d.participantCode !== undefined) { setFv("T_PART", d.participantCode, false); }
            if (d.participantStore !== undefined) { setFv("T_LOJA", d.participantStore, false); }
            if (d.participantType !== undefined) { setFv("T_TIPOCLI", d.participantType, false); }
            if (d.participantName !== undefined) { setFv("T_PARTNOM", d.participantName, false); }
            if (d.suggestedState !== undefined) { setFv("T_UFOVER", d.suggestedState || "", false); }
            var partInp = doc.querySelector('[data-fwwebex-fv-field="T_PART"]');
            if (partInp && d.operationType) {
                var src = resolveParticipantSource(d.operationType, d.docType || "N");
                partInp.setAttribute("data-fwwebex-lookup", src.lookupCode);
                var grp = partInp.closest ? partInp.closest(".input-group") : null;
                var f3Btn = grp ? grp.querySelector("[data-fwwebex-lookup-btn]") : null;
                if (f3Btn) { f3Btn.setAttribute("data-fwwebex-lookup-btn", src.lookupCode); }
            }
            if (root && root.classList.contains("taxstudio-mode-dynamic")) {
                setManualFormLocked(true);
            }
        }

        function refreshItemsGridUi() {
            var refreshBtn = doc.querySelector("#taxstudio-playground-panel [data-fwwebex-browse-refresh]");
            if (refreshBtn && typeof refreshBtn.click === "function") {
                if (refreshBtn.disabled) { refreshBtn.disabled = false; }
                refreshBtn.click();
                if (root && root.classList.contains("taxstudio-mode-dynamic")) {
                    setTimeout(function () {
                        if (root && root.classList.contains("taxstudio-mode-dynamic")) {
                            setManualFormLocked(true);
                        }
                    }, 400);
                }
            }
        }

        function readHeaderContext() {
            var brInp = doc.querySelector('[data-fwwebex-fv-field="T_FILIAL"]');
            var opSel = doc.querySelector('[data-fwwebex-fv-field="T_OPTYPE"]');
            var dtSel = doc.querySelector('[data-fwwebex-fv-field="T_TIPONF"]');
            var dtInp = doc.querySelector('[data-fwwebex-fv-field="T_DATA"]');
            var partInp = doc.querySelector('[data-fwwebex-fv-field="T_PART"]');
            var lojaInp = doc.querySelector('[data-fwwebex-fv-field="T_LOJA"]');
            var ufInp = doc.querySelector('[data-fwwebex-fv-field="T_UFOVER"]');
            var ncmInp = doc.querySelector('[data-fwwebex-fv-field="T_NCMOVER"]');
            return {
                branch: brInp ? brInp.value : "",
                operationType: opSel ? opSel.value : "E",
                docType: dtSel ? dtSel.value : "N",
                referenceDate: dtInp ? dtInp.value : "",
                participantCode: partInp ? String(partInp.value || "").trim() : "",
                participantStore: lojaInp ? String(lojaInp.value || "01").trim() : "01",
                stateOverride: ufInp ? String(ufInp.value || "").toUpperCase() : "",
                ncmOverride: ncmInp ? String(ncmInp.value || "").trim() : ""
            };
        }

        // Tab 1: Por Regra F2B (100% auto-suficiente com escopo por dimensao)
        var btnSeedRule = doc.getElementById("taxstudio-btn-seed-rule");
        if (btnSeedRule) {
            btnSeedRule.addEventListener("click", function () {
                var ruleInp = doc.getElementById("tax-dyn-rule");
                var opSel = doc.getElementById("tax-dyn-rule-op");
                var dtSel = doc.getElementById("tax-dyn-rule-doctype");
                var vigSel = doc.getElementById("tax-dyn-vigmode");
                var dateInp = doc.getElementById("tax-dyn-rule-date");
                var partModeSel = doc.getElementById("tax-dyn-partmode");
                var partInp = doc.getElementById("tax-dyn-part");
                var prodModeSel = doc.getElementById("tax-dyn-prodmode");
                var prodInp = doc.getElementById("tax-dyn-prod");
                var cfopModeSel = doc.getElementById("tax-dyn-cfopmode");
                var cfopInp = doc.getElementById("tax-dyn-cfop");
                var ufModeSel = doc.getElementById("tax-dyn-ufmode");
                var ufInp = doc.getElementById("tax-dyn-uf");
                var limSel = doc.getElementById("tax-dyn-rule-limit");

                var ruleCode = ruleInp ? String(ruleInp.value || "").trim().toUpperCase() : "";
                if (!ruleCode) {
                    client.pushCenterMessage("warning", "Informe ou selecione (F3) uma Regra F2B.", false);
                    return;
                }
                var partMode = partModeSel ? partModeSel.value : "MATCH";
                var prodMode = prodModeSel ? prodModeSel.value : "BOTH";
                var customPart = partInp ? String(partInp.value || "").trim() : "";
                var customProd = prodInp ? String(prodInp.value || "").trim() : "";
                if (partMode === "MANUAL" && !customPart) {
                    client.pushCenterMessage("warning", "Selecione (F3) o Participante ou mude o escopo Participante para Conforme/Fora da Regra.", false);
                    return;
                }
                if (prodMode === "MANUAL" && !customProd) {
                    client.pushCenterMessage("warning", "Selecione (F3) o Produto ou mude o escopo Produto para Automatico pela Regra.", false);
                    return;
                }

                client.send("seed", {
                    ruleCode: ruleCode,
                    operationType: opSel ? opSel.value : "AUTO",
                    docType: dtSel ? dtSel.value : "N",
                    vigMode: vigSel ? vigSel.value : "IN",
                    referenceDate: dateInp ? String(dateInp.value || "").trim() : "",
                    participantMode: partMode,
                    customParticipant: customPart,
                    productMode: prodMode,
                    customProduct: customProd,
                    cfopMode: cfopModeSel ? cfopModeSel.value : "MATCH",
                    customCfop: cfopInp ? String(cfopInp.value || "").trim() : "",
                    ufMode: ufModeSel ? ufModeSel.value : "MATCH",
                    customUf: ufInp ? String(ufInp.value || "").trim().toUpperCase() : "",
                    maxItems: limSel ? Number(limSel.value || 6) : 6
                }).then(function (env) {
                    if (!env || !env.ok || !env.data || !env.data.ok) {
                        var msg = (env && env.data && env.data.message) || (env && env.error && env.error.message) || "Nao foi possivel montar o cenario pela regra.";
                        client.pushCenterMessage("warning", msg, false);
                        return;
                    }
                    var d = env.data;
                    mirrorHeaderToFormView(d);
                    showResolvedBar(d.resolved);
                    client.pushCenterMessage("info", d.message, false);
                    var curHdr = readHeaderContext();
                    client.simulate({
                        branch: curHdr.branch,
                        operationType: d.operationType,
                        docType: d.docType,
                        referenceDate: d.referenceDate,
                        participantCode: d.participantCode,
                        participantStore: d.participantStore,
                        overrides: {
                            state: d.suggestedState || "",
                            ncm: ""
                        },
                        items: d.items || []
                    }).then(function () {
                        refreshItemsGridUi();
                    });
                });
            });
        }

        // Tab 2: Lote Cadastro (SB1) / CSV (100% auto-suficiente, sem depender do cabecalho manual)
        var btnBatch = doc.getElementById("taxstudio-btn-load-batch");
        if (btnBatch) {
            btnBatch.addEventListener("click", function () {
                var opSel = doc.getElementById("tax-dyn-sb1-op");
                var dtSel = doc.getElementById("tax-dyn-sb1-doctype");
                var dateInp = doc.getElementById("tax-dyn-sb1-date");
                var partModeSel = doc.getElementById("tax-dyn-sb1-partmode");
                var partInp = doc.getElementById("tax-dyn-sb1-part");
                var ncmInp = doc.getElementById("tax-dyn-sb1-ncm");
                var grpInp = doc.getElementById("tax-dyn-sb1-group");
                var typInp = doc.getElementById("tax-dyn-sb1-type");
                var orgInp = doc.getElementById("tax-dyn-sb1-origin");
                var limSel = doc.getElementById("tax-dyn-sb1-limit");
                var prodsInp = doc.getElementById("tax-dyn-batch-prods");
                var tesInp = doc.getElementById("tax-dyn-batch-tes");
                var cfopInp = doc.getElementById("tax-dyn-batch-cfop");

                var partMode = partModeSel ? partModeSel.value : "AUTO";
                var partCode = partInp ? String(partInp.value || "").trim() : "";
                if (partMode === "MANUAL" && !partCode) {
                    client.pushCenterMessage("warning", "Selecione (F3) o Participante ou deixe o modo em Automatico.", false);
                    return;
                }

                client.send(ACT_BATCH, {
                    mode: "sb1",
                    operationType: opSel ? opSel.value : "E",
                    docType: dtSel ? dtSel.value : "N",
                    referenceDate: dateInp ? String(dateInp.value || "").trim() : "",
                    participantMode: partMode,
                    participantCode: partCode,
                    ncm: ncmInp ? String(ncmInp.value || "").trim() : "",
                    group: grpInp ? String(grpInp.value || "").trim().toUpperCase() : "",
                    type: typInp ? String(typInp.value || "").trim().toUpperCase() : "",
                    origin: orgInp ? String(orgInp.value || "").trim().toUpperCase() : "",
                    limit: limSel ? Number(limSel.value || 10) : 10,
                    tes: tesInp ? String(tesInp.value || "").trim().toUpperCase() : "",
                    cfop: cfopInp ? String(cfopInp.value || "").trim().toUpperCase() : "",
                    productCodes: prodsInp ? String(prodsInp.value || "").trim() : ""
                }).then(function (env) {
                    if (!env || !env.ok || !env.data || !env.data.ok) {
                        var msg = (env && env.data && env.data.message) || (env && env.error && env.error.message) || "Nao foi possivel montar o lote SB1.";
                        client.pushCenterMessage("warning", msg, false);
                        return;
                    }
                    var d = env.data;
                    mirrorHeaderToFormView(d);
                    showResolvedBar(d.resolved);
                    client.pushCenterMessage("info", d.message, false);
                    var curHdr = readHeaderContext();
                    client.simulate({
                        branch: curHdr.branch,
                        operationType: d.operationType,
                        docType: d.docType,
                        referenceDate: d.referenceDate,
                        participantCode: d.participantCode,
                        participantStore: d.participantStore,
                        overrides: {
                            state: d.suggestedState || "",
                            ncm: ""
                        },
                        items: d.items || []
                    }).then(function () {
                        refreshItemsGridUi();
                    });
                });
            });
        }

        // Tab 3: Clonar NF Real (SF1/SD1 ou SF2/SD2) - 100% Read-Only
        var btnCloneInv = doc.getElementById("taxstudio-btn-clone-inv");
        if (btnCloneInv) {
            btnCloneInv.addEventListener("click", function () {
                var opSel = doc.getElementById("tax-dyn-inv-op");
                var docInp = doc.getElementById("tax-dyn-inv-doc");
                var serInp = doc.getElementById("tax-dyn-inv-serie");
                var docNum = docInp ? String(docInp.value || "").trim() : "";
                if (!docNum) {
                    client.pushCenterMessage("warning", "Informe o numero da Nota Fiscal para clonar.", false);
                    return;
                }
                client.send(ACT_BATCH, {
                    mode: "invoice",
                    operationType: opSel ? opSel.value : "E",
                    doc: docNum,
                    serie: serInp ? String(serInp.value || "").trim() : ""
                }).then(function (env) {
                    if (!env || !env.ok || !env.data || !env.data.ok) {
                        var msg = (env && env.data && env.data.message) || (env && env.error && env.error.message) || "Nao foi possivel clonar a NF.";
                        client.pushCenterMessage("warning", msg, false);
                        return;
                    }
                    var d = env.data;
                    mirrorHeaderToFormView(d);
                    showResolvedBar(d.resolved);
                    client.pushCenterMessage("info", d.message, false);
                    var curHdr = readHeaderContext();
                    client.simulate({
                        branch: curHdr.branch,
                        operationType: d.operationType,
                        docType: d.docType,
                        referenceDate: d.referenceDate,
                        participantCode: d.participantCode,
                        participantStore: d.participantStore,
                        overrides: {
                            state: "",
                            ncm: ""
                        },
                        items: d.items || []
                    }).then(function () {
                        refreshItemsGridUi();
                    });
                });
            });
        }

        // Tab 4: Auditoria de Cobertura F2B em Lote (Filial)
        var btnAudit = doc.getElementById("taxstudio-btn-audit-rules");
        var auditBox = doc.getElementById("taxstudio-audit-results");
        if (btnAudit) {
            btnAudit.addEventListener("click", function () {
                var opSel = doc.getElementById("tax-dyn-audit-op");
                var dtSel = doc.getElementById("tax-dyn-audit-doctype");
                var limSel = doc.getElementById("tax-dyn-audit-limit");
                var fltInp = doc.getElementById("tax-dyn-audit-filter");
                if (auditBox) {
                    auditBox.classList.remove("d-none");
                    auditBox.innerHTML = '<div class="text-muted small">Auditando regras F2B vigentes na filial (Read-Only)...</div>';
                }
                client.send(ACT_BATCH, {
                    mode: "audit_rules",
                    operationType: opSel ? opSel.value : "E",
                    docType: dtSel ? dtSel.value : "N",
                    limit: limSel ? Number(limSel.value || 20) : 20,
                    filter: fltInp ? String(fltInp.value || "").trim() : ""
                }).then(function (env) {
                    if (!env || !env.ok || !env.data || !env.data.ok) {
                        var msg = (env && env.data && env.data.message) || (env && env.error && env.error.message) || "Falha na auditoria em lote F2B.";
                        client.pushCenterMessage("warning", msg, false);
                        if (auditBox) {
                            auditBox.innerHTML = '<div class="text-warning small">' + getSafe().escHtml(msg) + "</div>";
                        }
                        return;
                    }
                    client.setAuditBatchData(env.data);
                    if (auditBox) {
                        auditBox.classList.remove("d-none");
                        auditBox.innerHTML = renderAuditBatchHtml(env.data);
                    }
                    client.pushCenterMessage("success", env.data.message || "Auditoria F2B concluida.", false);
                });
            });
        }

        if (auditBox) {
            auditBox.addEventListener("click", function (ev) {
                var btn = ev.target && ev.target.closest ? ev.target.closest("[data-taxstudio-audit-sim]") : null;
                if (!btn) { return; }
                var rCode = String(btn.getAttribute("data-taxstudio-audit-sim") || "").trim();
                if (!rCode) { return; }
                applySimInputMode("dynamic");
                activateDynTab("rule");
                var ruleInp = doc.getElementById("tax-dyn-rule");
                if (ruleInp) { ruleInp.value = rCode; }
                var opAudit = doc.getElementById("tax-dyn-audit-op");
                var opRule = doc.getElementById("tax-dyn-rule-op");
                if (opAudit && opRule && (opAudit.value === "E" || opAudit.value === "S")) {
                    opRule.value = opAudit.value;
                }
                var dtAudit = doc.getElementById("tax-dyn-audit-doctype");
                var dtRule = doc.getElementById("tax-dyn-rule-doctype");
                if (dtAudit && dtRule && (dtAudit.value === "N" || dtAudit.value === "D" || dtAudit.value === "B")) {
                    dtRule.value = dtAudit.value;
                }
                syncDynamicFieldLocks();
                if (btnSeedRule && typeof btnSeedRule.click === "function") {
                    btnSeedRule.click();
                }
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
        var ldr = ensureFwLoading();
        var loadingLogoUri = root.getAttribute ? root.getAttribute("data-loading-logo") : "";
        if (loadingLogoUri && ldr && typeof ldr.setAsset === "function") {
            ldr.setAsset(loadingLogoUri);
        }
        var bridge = globalScope.FWWebEx && globalScope.FWWebEx.TWebChannel;
        var client = createClient(doc, bridge);

        var fvRootEl = doc.getElementById("fv_taxstudio_sim");
        if (fvRootEl) {
            fvRootEl.addEventListener("click", function (ev) {
                var subBtn = ev.target && ev.target.closest ? ev.target.closest("[data-fwwebex-fv-submit]") : null;
                if (subBtn && !subBtn.disabled) {
                    client.beginManualSubmitLoading();
                }
            });
        }

        bindTabs(doc);
        bindSimulationSubTabs(doc, root);
        bindDynamicScenarioGenerator(doc, root, client);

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

        var xrayResContainer = doc.getElementById("tax-xray-results");
        if (xrayResContainer) {
            xrayResContainer.addEventListener("click", function (ev) {
                var cBtn = ev.target && ev.target.closest ? ev.target.closest("[data-xray-conflict-item]") : null;
                if (cBtn) {
                    client.openXRayForItem(cBtn.getAttribute("data-xray-conflict-item"));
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
        var btnCarSim = doc.getElementById("taxstudio-btn-carousel-sim");
        if (btnCarSim) { btnCarSim.addEventListener("click", function () { client.openSimulationCarousel(); }); }
        var btnZipSim = doc.getElementById("taxstudio-btn-zip-sim");
        if (btnZipSim) { btnZipSim.addEventListener("click", function () { client.downloadEvidenceZip(); }); }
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

        // Garante botao Expandir (padrao FWWebEx.Modal) em todos os modais F3 (WebExLookup)
        var lkpModals = doc.querySelectorAll ? doc.querySelectorAll(".fwwebex-lkp-modal") : [];
        lkpModals.forEach(function (lm) {
            lm.setAttribute("data-fwwebex-draggable", "true");
            lm.setAttribute("data-fwwebex-expandable", "true");
            var hdr = lm.querySelector ? lm.querySelector(".modal-header") : null;
            if (!hdr || hdr.querySelector('[data-fwwebex-modal-expand="true"]')) { return; }
            var closeBtn = hdr.querySelector(".btn-close");
            var expBtn = doc.createElement("button");
            expBtn.type = "button";
            expBtn.className = "btn btn-sm btn-link p-1 ms-auto me-1 fwwebex-modal-expand-btn";
            expBtn.setAttribute("data-fwwebex-modal-expand", "true");
            expBtn.setAttribute("aria-label", "Expandir");
            expBtn.setAttribute("title", "Expandir");
            expBtn.innerHTML = "&#x26F6;";
            if (closeBtn) {
                closeBtn.classList.add("ms-0");
                hdr.insertBefore(expBtn, closeBtn);
            } else {
                hdr.appendChild(expBtn);
            }
        });

        client.refreshHealth();
        return client;
    }

    var api = {
        EVT_REQUEST: EVT_REQUEST,
        EVT_RESPONSE: EVT_RESPONSE,
        ACT_HEALTH: ACT_HEALTH,
        ACT_SIMULATE: ACT_SIMULATE,
        ACT_BATCH: ACT_BATCH,
        resolveParticipantSource: resolveParticipantSource,
        resolveTimeoutMs: resolveTimeoutMs,
        resolveLoadingMeta: resolveLoadingMeta,
        buildRequestPayload: buildRequestPayload,
        parseResponseEnvelope: parseResponseEnvelope,
        renderEnvHtml: renderEnvHtml,
        renderFunctionsHtml: renderFunctionsHtml,
        renderTablesHtml: renderTablesHtml,
        renderItemMatrixHtml: renderItemMatrixHtml,
        renderSimulationTableHtml: renderSimulationTableHtml,
        extractXRayConflicts: extractXRayConflicts,
        findTaxConflicts: findTaxConflicts,
        renderXRayConflictsHtml: renderXRayConflictsHtml,
        renderXRayTableHtml: renderXRayTableHtml,
        computeScenarioDiff: computeScenarioDiff,
        renderCompareTableHtml: renderCompareTableHtml,
        buildCompareMarkdown: buildCompareMarkdown,
        renderMemoryModalHtml: renderMemoryModalHtml,
        buildMemoryMarkdown: buildMemoryMarkdown,
        renderAuditBatchHtml: renderAuditBatchHtml,
        computeTaxTransitionSummary: computeTaxTransitionSummary,
        renderTaxTransitionHtml: renderTaxTransitionHtml,
        resolveDynamicFieldStates: resolveDynamicFieldStates,
        renderResolvedScenarioBarHtml: renderResolvedScenarioBarHtml,
        buildSimulationReportConfig: buildSimulationReportConfig,
        buildEvidencePackageFiles: buildEvidencePackageFiles,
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
