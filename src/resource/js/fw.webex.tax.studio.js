(function (globalScope) {
    "use strict";

    var EVT_REQUEST = "tax.studio:request";
    var EVT_RESPONSE = "tax.studio:response";
    var ACT_HEALTH = "health";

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

    function createClient(doc, bridge) {
        var pending = new Map();
        var unsubscribe = null;

        function onAdvplMessage(eventType, rawContent) {
            if (eventType !== EVT_RESPONSE) {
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
                    badge.textContent = "Erro no Diagnóstico";
                }
                if (envBody) {
                    envBody.innerHTML = '<div class="text-danger">' + safe.escHtml(msg) + '</div>';
                }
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
        }

        function refreshHealth() {
            return send(ACT_HEALTH, {}).then(function (envelope) {
                renderHealth(envelope);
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
            destroy: destroy
        };
    }

    function boot() {
        if (!globalScope.document) {
            return null;
        }
        var root = globalScope.document.getElementById("taxstudio-root");
        if (!root) {
            return null;
        }
        var bridge = globalScope.FWWebEx && globalScope.FWWebEx.TWebChannel;
        var client = createClient(globalScope.document, bridge);
        var btn = globalScope.document.getElementById("taxstudio-btn-refresh");
        if (btn) {
            btn.addEventListener("click", function () {
                client.refreshHealth();
            });
        }
        client.refreshHealth();
        return client;
    }

    var api = {
        EVT_REQUEST: EVT_REQUEST,
        EVT_RESPONSE: EVT_RESPONSE,
        ACT_HEALTH: ACT_HEALTH,
        buildRequestPayload: buildRequestPayload,
        parseResponseEnvelope: parseResponseEnvelope,
        renderEnvHtml: renderEnvHtml,
        renderFunctionsHtml: renderFunctionsHtml,
        renderTablesHtml: renderTablesHtml,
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
