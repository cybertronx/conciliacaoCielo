/**
 * sankhya-core.js — Base universal de comunicação com Sankhya ERP
 *
 * Template reutilizável entre projetos. Importe como <script src="..."> e
 * use a variável global `sankhya` (ex.: sankhya.loadRecords(...)).
 *
 * Inclui as armadilhas que pegamos no Sankhya 4.x ao longo de vários projetos:
 *   - Retry de status 3 (pendingEvents) com 5 tentativas
 *   - Retry de status 3 SEM pendingEvents quando há clientEventList preenchido
 *   - mgefin/fintech: clientEventList DENTRO do requestBody
 *   - BaixaFinanceiroSP: remove ".master" do JNID, adiciona counter e preventTransform
 *   - application/resourceID por contexto de tela (sem isso = "Não autorizado.")
 *   - Paginação file-based com pagerID (escapa do cap default do servidor)
 *   - ensureSession(): tenta renovar JNID via snk.core.session.refresh()
 *     ou AutenticacaoSP.keepAlive antes de cada chamada
 *   - Anexos: uploadAnexo() + listarAnexos() reutilizáveis por entidade
 *
 * Veja README.md ao lado para detalhes de cada armadilha.
 *
 * Convenção de namespace: o objeto exposto é `sankhya` (não `api`) para
 * evitar conflito com `fetch`/`window.api`/etc. Se seu projeto preferir
 * `api`, faça `const api = sankhya;` no seu próprio arquivo.
 */

const sankhya = (function () {

    // ─────────────────────────────────────────────────────────────
    // CONTADOR GLOBAL DE CHAMADAS API
    // O Sankhya exige &counter=N nas URLs de baixa (MovimentacaoFinanceira).
    // O servidor de licença usa esse valor para validar o contexto de edição.
    // ─────────────────────────────────────────────────────────────
    let _apiCounter = 0;

    // ─────────────────────────────────────────────────────────────
    // SESSÃO — recupera JNID/JSESSIONID de várias fontes possíveis
    // ─────────────────────────────────────────────────────────────

    function getJnid() {
        try { const v = parent?.snk?.core?.session?.getJNID?.(); if (v) return v; } catch (_) {}
        try { if (parent && parent.JNID) return parent.JNID; } catch (_) {}
        try { if (window.JNID) return window.JNID; } catch (_) {}

        for (const c of document.cookie.split(';')) {
            const [k, v] = c.trim().split('=');
            if (k === 'JNID') return decodeURIComponent(v || '');
        }
        for (const c of document.cookie.split(';')) {
            const [k, v] = c.trim().split('=');
            if (k === 'JSESSIONID') return decodeURIComponent(v || '');
        }
        console.warn('[Sankhya] JNID não encontrado em nenhuma fonte!');
        return '';
    }

    // globalID — algumas rotinas (AdiantamentoEmprestimoSP, RecebimentoComCartaoSP)
    // exigem &globalID=. Tenta extrair do gadget pai; senão gera um (32 hex
    // uppercase) e reaproveita o MESMO durante toda a sessão da página.
    let _globalID = '';
    function getGlobalId() {
        if (_globalID) return _globalID;
        try { const v = parent?.snk?.core?.session?.getGlobalId?.();    if (v) return (_globalID = v); } catch (_) {}
        try { const v = parent?.snk?.core?.snkSession?.getGlobalId?.(); if (v) return (_globalID = v); } catch (_) {}
        try { const v = parent?.snk?.core?.context?.getGlobalId?.();    if (v) return (_globalID = v); } catch (_) {}
        let hex = '';
        for (let i = 0; i < 32; i++) hex += Math.floor(Math.random() * 16).toString(16);
        _globalID = hex.toUpperCase();
        return _globalID;
    }

    // ─────────────────────────────────────────────────────────────
    // VALIDAÇÃO/RENOVAÇÃO DE SESSÃO
    //
    // Quando o JNID está vazio (sessão expirada, gadget carregou antes do
    // pai resolver o snk, etc.) tentamos:
    //   1. parent.snk.core.session.refresh() — quando rodando dentro de gadget
    //   2. AutenticacaoSP.keepAlive            — reativa o cookie de sessão
    //
    // Promise é "deduplicada": se duas chamadas concorrerem, ambas aguardam
    // a mesma renovação.
    // ─────────────────────────────────────────────────────────────

    let _sessionCheckPromise = null;

    async function ensureSession() {
        if (_sessionCheckPromise) return _sessionCheckPromise;
        if (getJnid()) return;

        console.warn('[Sankhya] Sessão vazia — tentando renovar...');
        _sessionCheckPromise = (async () => {
            try {
                if (parent?.snk?.core?.session?.refresh) {
                    await parent.snk.core.session.refresh();
                    if (getJnid()) { console.log('[Sankhya] Sessão renovada via snk.'); return; }
                }
            } catch (_) {}

            try {
                await new Promise((res, rej) => {
                    const x = new XMLHttpRequest();
                    x.withCredentials = true;
                    x.open('GET', '/mge/service.sbr?serviceName=AutenticacaoSP.keepAlive&outputType=json', true);
                    x.timeout   = 8000;
                    x.onload    = res;
                    x.onerror   = () => rej(new Error('keepAlive erro de rede'));
                    x.ontimeout = () => rej(new Error('keepAlive timeout'));
                    x.send();
                });
                if (getJnid()) { console.log('[Sankhya] Sessão renovada via keepAlive.'); return; }
            } catch (e) {
                console.warn('[Sankhya] keepAlive falhou:', e.message);
            }

            console.error('[Sankhya] ⚠️ Sessão expirada e não foi possível renovar. ' +
                'O usuário pode precisar relogar no Sankhya.');
        })().finally(() => { _sessionCheckPromise = null; });

        return _sessionCheckPromise;
    }

    // ─────────────────────────────────────────────────────────────
    // UTILITÁRIOS INTERNOS
    // ─────────────────────────────────────────────────────────────

    function normalizeEntities(entities) {
        if (!entities) return [];
        const entity = entities.entity;
        if (!entity) return [];
        return Array.isArray(entity) ? entity : [entity];
    }

    function normalizeCriteria(criteria) {
        if (!criteria) return null;
        const expr     = criteria.expression;
        const exprNorm = (expr && typeof expr === 'object') ? expr : { '$': String(expr) };
        const params   = criteria.parameter || criteria.parameters || [];
        return {
            expression: exprNorm,
            parameter:  Array.isArray(params) ? params : [params]
        };
    }

    /**
     * Converte um campo do retorno do Sankhya em valor JavaScript "normal".
     * O servidor retorna { '$': valor } ou às vezes valor direto.
     */
    function fieldValue(field) {
        if (field === null || field === undefined) return null;
        if (typeof field === 'object') {
            if ('$' in field) return field.$;
            if ('@value' in field) return field['@value'];
            return null;
        }
        return field;
    }

    // ─────────────────────────────────────────────────────────────
    // URL BUILDER
    //
    // Detecta rotinas sensíveis (BaixaFinanceiroSP.*) e aplica:
    //   - strip ".master" do JNID
    //   - &counter=N
    //   - &preventTransform=false
    // Aceita extra = { application, resourceID } para qualquer rotina que
    // precise de contexto de tela (ParcelamentoSP, RenegociacaoSP, etc.).
    // ─────────────────────────────────────────────────────────────

    function buildUrl(serviceName, basePath = 'mge', extra = {}) {
        let jnid = getJnid();
        const { protocol, hostname, port } = window.location;
        const portPart = port ? `:${port}` : '';

        // Rotinas que exigem tratamento especial de contexto de edição:
        //   - mgefin / fintech (Renegociacao, Parcelamento, CobrancaPix, GerenciaCobranca)
        //   - BaixaFinanceiroSP.* (mesmo sendo mge)
        // Para todas elas precisamos:
        //   - Remover ".master" do mgeSession
        //   - &counter=N incremental
        //   - &preventTransform=false
        const isMgefin   = basePath === 'mgefin';
        const isFintech  = basePath === 'fintech';
        const isBaixaSP  = basePath === 'mge' && (
            serviceName === 'BaixaFinanceiroSP.baixarTitulo' ||
            serviceName === 'BaixaFinanceiroSP.recalculaValores' ||
            serviceName === 'BaixaFinanceiroSP.getParameterImpressao'
        );
        // AnexoSistemaSP.* (upload) usa counter+preventTransform. O
        // `Attach.view` (download) **não** precisa — projeto de referência
        // mostra que adicionar esses params causa NPE no PreparedStatement.
        const isAnexoSP  = basePath === 'mge' && serviceName.startsWith('AnexoSistemaSP.');
        // Todo serviço mgecom (CACSP.incluirAlterarCabecalhoNota/ItemNota,
        // ConsultaProdutosSP.*, etc.) NÃO aceita o sufixo ".master" no
        // mgeSession — com ele o servidor devolve HTTP 500 com HTML cru.
        // Precisa de strip ".master" + counter + preventTransform=false +
        // application/resourceID da Central de Notas (default mais abaixo).
        const isMgecom = basePath === 'mgecom';
        // RecebimentoComCartaoSP.* (fluxo TEF) + XConversation.* (waitSignal/
        // sendSignal usados na confirmação do TEF) — precisam de strip ".master"
        // + counter + preventTransform + application/resourceID Movimentação Fin.
        const isRecebCartao  = basePath === 'mge' && (
            serviceName.startsWith('RecebimentoComCartaoSP.') ||
            serviceName.startsWith('XConversation.')
        );
        const precisaContextoEdicao = isMgefin || isFintech || isBaixaSP || isAnexoSP ||
                                       isMgecom || isRecebCartao;

        if (precisaContextoEdicao) {
            jnid = String(jnid).replace(/\.master$/i, '');
        }

        let url = `${protocol}//${hostname}${portPart}/${basePath}/service.sbr` +
                  `?serviceName=${serviceName}&outputType=json&mgeSession=${jnid}`;

        if (precisaContextoEdicao) {
            url += `&counter=${_apiCounter}&preventTransform=false`;
        }

        // mgecom exige contexto da Central de Notas. Usa o que vier em `extra`
        // ou o default CentralNotasStack. Sem isso o CACSP também estoura.
        const application = extra.application || (isMgecom ? 'CentralNotasStack' : null);
        const resourceID  = extra.resourceID  || (isMgecom ? 'br.com.sankhya.com.mov.CentralNotas' : null);
        if (application) url += `&application=${encodeURIComponent(application)}`;
        if (resourceID)  url += `&resourceID=${encodeURIComponent(resourceID)}`;
        // globalID — exigido por AdiantamentoEmprestimoSP.* e RecebimentoComCartaoSP.*
        if (extra.globalID)    url += `&globalID=${encodeURIComponent(extra.globalID)}`;
        // conversation-id correlaciona chamadas dentro de um mesmo wizard
        // (ex: TEF — gerarRecebimento cria listener de signal que sendSignal
        // depois precisa achar). Sem o mesmo id nos dois lados, sendSignal
        // não entrega.
        if (extra.conversationId) url += `&conversation-id=${encodeURIComponent(extra.conversationId)}`;
        // globalID: identificador do contexto de edição. No Sankhya nativo é
        // criado quando o módulo abre. Para gadgets/telas externas, gere um
        // UUID hex 32 uppercase (mesmo formato) e reutilize durante todo o
        // wizard. Sem globalID, RecebimentoComCartaoSP.gerarRecebimento devolve
        // status='4' (async) ao invés de status='1' com NUACERTO.
        if (extra.globalID) url += `&globalID=${encodeURIComponent(extra.globalID)}`;
        if (extra.allowConcurrentCalls) url += `&allowConcurrentCalls=true`;
        if (extra.vss) url += `&vss=${encodeURIComponent(extra.vss)}`;
        return url;
    }

    // ─────────────────────────────────────────────────────────────
    // XHR BASE
    // ─────────────────────────────────────────────────────────────

    function sendXHR(url, body, timeout = 120000) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.withCredentials = true;
            xhr.open('POST', url, true);
            xhr.setRequestHeader('Content-Type', 'application/json;charset=UTF-8');
            xhr.timeout = timeout;
            xhr.onload = function () {
                if (xhr.status >= 200 && xhr.status < 300) {
                    try { resolve(JSON.parse(xhr.responseText)); }
                    catch (e) { reject(new Error('Erro ao decodificar JSON: ' + e.message)); }
                } else {
                    // Sankhya devolve o motivo real do erro no corpo (statusMessage)
                    // mesmo em HTTP 500. Tenta extrair antes de cair no genérico.
                    // Corpo em HTML cru = exceção não tratada (ex.: conversão de
                    // campo AD_* inexistente), NÃO erro de regra de negócio.
                    let msg = 'Erro HTTP: ' + xhr.status + ' ' + xhr.statusText;
                    try {
                        const corpo = JSON.parse(xhr.responseText);
                        const sm = corpo.statusMessage || corpo.message ||
                                   corpo.error?.message || corpo.responseBody?.statusMessage;
                        if (sm) {
                            let texto = sm;
                            try { texto = decodeURIComponent(sm); } catch (_) {}
                            msg = texto.replace(/\r?\n/g, ' ').trim();
                            console.error('[Sankhya ✖] statusMessage:', msg, corpo);
                        } else if (xhr.responseText) {
                            console.error('[Sankhya ✖] corpo do erro:', xhr.responseText);
                        }
                    } catch (_) {
                        if (xhr.responseText) {
                            console.error('[Sankhya ✖] corpo do erro (não-JSON):', xhr.responseText);
                            msg += ' — ' + xhr.responseText.slice(0, 500);
                        }
                    }
                    reject(new Error(msg));
                }
            };
            xhr.onerror   = () => reject(new Error('Erro de rede. Verifique sua conexão.'));
            xhr.ontimeout = () => reject(new Error('Timeout na requisição. Tente novamente.'));
            xhr.send(JSON.stringify(body));
        });
    }

    // ─────────────────────────────────────────────────────────────
    // CALL SERVICE com retentativa em status 3 (pendingEvents)
    //
    // Status 3 do Sankhya = aguardando confirmação de eventos. Pode vir:
    //   COM  pendingEvents → reenviamos acumulando os eventos no clientEventList
    //   SEM  pendingEvents:
    //     - Se o body JÁ tem clientEventList preenchido → reenvia (alguns
    //       serviços tipo RenegociacaoSP exigem essa 2ª tentativa).
    //     - Se NÃO tem nada → "Não autorizado." (normalmente falta
    //       application/resourceID).
    // ─────────────────────────────────────────────────────────────

    async function callService(serviceName, body, basePath = 'mge', extra = {}) {
        await ensureSession();

        const jnid = getJnid();
        if (!jnid) {
            throw new Error('Sessão de usuário (JNID) não encontrada. Recarregue a página.');
        }

        _apiCounter++;
        const url = buildUrl(serviceName, basePath, extra);

        console.log(`%c[Sankhya ▶] ${serviceName}`, 'color:#0d6efd;font-weight:bold;', body);

        let response = await sendXHR(url, body);

        console.log(`%c[Sankhya ◀] ${serviceName}`, 'color:#198754;font-weight:bold;', response);

        for (let tentativa = 0; tentativa < 5 && response.status === '3'; tentativa++) {
            const pendentes = response.pendingEvents?.event;
            const eventos   = pendentes
                ? (Array.isArray(pendentes) ? pendentes : [pendentes])
                : [];

            const bodyConfirma = JSON.parse(JSON.stringify(body));
            const usaBodyInterno = !!(bodyConfirma.requestBody?.clientEventList);

            if (eventos.length === 0) {
                // Sem pendingEvents — só faz sentido reenviar se o body já
                // tem clientEventList preenchido (caso de RenegociacaoSP que
                // pede 2 tentativas com o evento pré-enviado).
                const evExistentesRaiz = bodyConfirma.clientEventList?.clientEvent || [];
                const evExistentesBody = bodyConfirma.requestBody?.clientEventList?.clientEvent || [];
                const evArr = evExistentesRaiz.length > 0 ? evExistentesRaiz
                            : evExistentesBody.length > 0 ? evExistentesBody : [];

                if (evArr.length === 0) {
                    console.warn(
                        `[Sankhya] Status 3 sem pendingEvents e sem clientEventList em "${serviceName}". ` +
                        `Provável falta de application/resourceID. Abortando.`
                    );
                    break;
                }

                console.log(
                    `%c[Sankhya] Status 3 sem pendingEvents em "${serviceName}" (tentativa ${tentativa + 1}) ` +
                    `— reenviando com clientEventList existente.`,
                    'color:#fd7e14;font-weight:bold;'
                );

                if (response.transactionId && response.transactionId !== 'unknown') {
                    if (usaBodyInterno) bodyConfirma.requestBody.transactionId = response.transactionId;
                    else                bodyConfirma.transactionId = response.transactionId;
                }

                response = await sendXHR(url, bodyConfirma);
                console.log(`%c[Sankhya ◀ retry#${tentativa+1}] ${serviceName}`,
                    'color:#198754;font-weight:bold;', response);
                continue;
            }

            // COM pendingEvents — acumula no clientEventList e reenvia
            console.log(
                `%c[Sankhya] Status 3 → confirmando ${eventos.length} evento(s)`,
                'color:#fd7e14;font-weight:bold;'
            );

            const evExistentes = usaBodyInterno
                ? (bodyConfirma.requestBody.clientEventList?.clientEvent || [])
                : (bodyConfirma.clientEventList?.clientEvent || []);
            const evArr   = Array.isArray(evExistentes) ? evExistentes : [evExistentes];
            const evNovos = eventos.filter(e => !evArr.some(ex => ex.$ === e.$));
            const evFinal = { clientEvent: [...evArr, ...evNovos] };

            if (usaBodyInterno) {
                bodyConfirma.requestBody.clientEventList = evFinal;
            } else {
                bodyConfirma.clientEventList = evFinal;
                if (bodyConfirma.requestBody?.clientEventList)
                    delete bodyConfirma.requestBody.clientEventList;
            }

            if (response.transactionId && response.transactionId !== 'unknown') {
                if (usaBodyInterno) bodyConfirma.requestBody.transactionId = response.transactionId;
                else                bodyConfirma.transactionId = response.transactionId;
            }

            response = await sendXHR(url, bodyConfirma);
            console.log(`%c[Sankhya ◀ confirm#${tentativa+1}] ${serviceName}`,
                'color:#198754;font-weight:bold;', response);
        }

        if (response.status === '0')
            throw new Error(response.statusMessage || 'Erro desconhecido na API.');
        if (response.status === '3')
            throw new Error(response.statusMessage ||
                `Serviço "${serviceName}" retornou status 3 persistente.`);

        return response;
    }

    // ─────────────────────────────────────────────────────────────
    // PAGINAÇÃO file-based
    //
    // Cursor file-based escapa do cap default do servidor (que recorta em
    // ~500 mesmo com pageSize=50000). Cada página devolve um pagerID que
    // mandamos de volta na próxima requisição.
    //
    // O servidor às vezes retorna hasMoreResult='false' enquanto ainda há
    // páginas — por isso usamos o tamanho da página como fallback.
    // ─────────────────────────────────────────────────────────────

    async function loadAllRecordsWithPagination(serviceName, requestBody, maxPages = 1000) {
        let allEntities = [];
        let pageNum     = 0;
        let hasMore     = true;
        let pagerID     = null;

        const pageSize = parseInt(requestBody.requestBody.dataSet.pageSize) || 1000;

        while (hasMore && pageNum < maxPages) {
            requestBody.requestBody.dataSet.offsetPage = String(pageNum);
            if (pagerID) requestBody.requestBody.dataSet.pagerID = pagerID;

            try {
                const response    = await callService(serviceName, requestBody);
                const entities    = response.responseBody?.entities;
                const pageRecords = normalizeEntities(entities);

                allEntities = allEntities.concat(pageRecords);
                pagerID = entities?.pagerID || entities?.['$']?.pagerID || pagerID;

                const hasMoreRaw = entities?.hasMoreResult ?? entities?.['$']?.hasMoreResult
                                 ?? entities?.['$']?.hasMore;
                const serverSaysMore = hasMoreRaw === 'true' || hasMoreRaw === true;

                const hasMoreByFallback = pagerID !== null
                    ? pageRecords.length > 0
                    : pageRecords.length >= pageSize;

                // totalPages do servidor é o critério mais confiável (evita chamada extra com NPE)
                const totalPagesNum = entities?.totalPages ? parseInt(entities.totalPages) : null;
                if (totalPagesNum !== null) {
                    hasMore = (pageNum + 1) < totalPagesNum;
                } else {
                    hasMore = serverSaysMore || hasMoreByFallback;
                }

                console.log(
                    `%c[Sankhya Paginação] pág ${pageNum}: +${pageRecords.length} ` +
                    `(total=${allEntities.length}) totalPages=${totalPagesNum ?? '?'} hasMore=${hasMore}`,
                    'color:#fd7e14;'
                );

                if (hasMore) {
                    pageNum++;
                    await new Promise(r => setTimeout(r, 50));
                }
            } catch (err) {
                if (pageNum > 0 && allEntities.length > 0) {
                    console.warn(`[Sankhya Paginação] cursor encerrou na pág ${pageNum}: ${err.message}`);
                    hasMore = false;
                    await new Promise(r => setTimeout(r, 800));
                } else {
                    throw err;
                }
            }
        }

        return {
            responseBody: {
                entities: {
                    entity: allEntities,
                    $: { hasMore: 'false' }
                }
            }
        };
    }

    // ═════════════════════════════════════════════════════════════
    // API PÚBLICA
    // ═════════════════════════════════════════════════════════════

    return {

        getJnid,
        getGlobalId,
        ensureSession,
        normalizeEntities,
        normalizeCriteria,
        fieldValue,

        /**
         * loadRecords sem paginação (lookups, dropdowns, buscas pequenas).
         *
         * @param {string}   entityName    Nome da entidade Sankhya (case-sensitive!)
         * @param {string[]} fields        Campos a retornar
         * @param {Object}   criteria      { expression: 'X = ?', parameters: [{'$': '1', type: 'I'}] }
         * @param {Array}    [joinEntities] [{ path: 'Parceiro', fieldset: { list: 'NOMEPARC,CGC_CPF' } }]
         * @param {number}   [pageSize=10000]
         */
        loadRecords: function (entityName, fields, criteria, joinEntities = null, pageSize = 10000) {
            const serviceName = 'CRUDServiceProvider.loadRecords';
            let entityArray = [{ path: '', fieldset: { list: fields.join(',') } }];
            if (joinEntities) entityArray = entityArray.concat(joinEntities);

            const requestBody = {
                serviceName,
                requestBody: {
                    dataSet: {
                        rootEntity:                entityName,
                        includePresentationFields: 'S',
                        pageSize:                  String(pageSize),
                        criteria:                  normalizeCriteria(criteria),
                        entity:                    entityArray
                    }
                }
            };
            return callService(serviceName, requestBody);
        },

        /**
         * loadRecords com paginação automática via cursor file-based.
         * Use para grandes volumes (histórico, relatórios, etc.).
         */
        loadRecordsWithPagination: async function (entityName, fields, criteria, joinEntities = null, pageSize = 10000) {
            const serviceName = 'CRUDServiceProvider.loadRecords';
            let entityArray = [{ path: '', fieldset: { list: fields.join(',') } }];
            if (joinEntities) entityArray = entityArray.concat(joinEntities);

            // Com joins precisamos de includePresentationFields='S' para os
            // campos das entidades joinadas virem (ex.: Parceiro.NOMEPARC = f12+).
            const incPres = joinEntities ? 'S' : 'N';

            const requestBody = {
                serviceName,
                requestBody: {
                    dataSet: {
                        rootEntity:                entityName,
                        ignoreCalculatedFields:    'true',
                        useFileBasedPagination:    'true',
                        useDefaultRowsLimit:       'false',
                        includePresentationFields: incPres,
                        tryJoinedFields:           'true',
                        offsetPage:                '0',
                        parallelLoader:            'true',
                        pageSize:                  String(pageSize),
                        criteria:                  normalizeCriteria(criteria),
                        entity:                    entityArray
                    }
                }
            };
            return loadAllRecordsWithPagination(serviceName, requestBody);
        },

        /**
         * Consulta uma VIEW Sankhya via CRUDServiceProvider.loadView.
         *
         * @param {string}   viewName  Nome da view (ex: 'VW_PIXCB')
         * @param {string[]} fields    Campos a retornar (array ou string)
         * @param {string}   [where]   Cláusula WHERE (sem a palavra WHERE)
         * @param {string}   [orderBy] ORDER BY opcional
         */
        loadView: function (viewName, fields, where = '', orderBy = '') {
            const serviceName = 'CRUDServiceProvider.loadView';
            const fieldList   = Array.isArray(fields) ? fields.join(', ') : fields;
            const query = {
                viewName,
                fields: { field: { '$': fieldList } }
            };
            if (where)   query.where   = { '$': where };
            if (orderBy) query.orderBy = { '$': orderBy };
            return callService(serviceName, { serviceName, requestBody: { query } });
        },

        /**
         * Salva (insert ou update) registros via DatasetSP.save.
         * Aceita registros no formato { pk: {...}, values: { '0': v0, '1': v1, ... } }
         * ou { values: [v0, v1, ...] }.
         */
        saveWithDatasetSP: function (entityName, fields, records, standAlone = false) {
            const serviceName = 'DatasetSP.save';
            // Valores null/undefined são OMITIDOS do objeto `values`. Isso permite
            // o padrão Sankhya de listar a PK em fields[0] (ex.: CODPARC) sem
            // mandar valor — o Sankhya gera a PK automaticamente. Sem CODPARC
            // em fields, o save retorna "Elemento de um EntityPrimaryKey não pode
            // ser nulo".
            const recordsNorm = records.map(rec => {
                if (Array.isArray(rec)) {
                    const values = {};
                    rec.forEach((v, i) => {
                        if (v !== null && v !== undefined) values[String(i)] = v;
                    });
                    return { values };
                }
                if (rec.values && Array.isArray(rec.values)) {
                    const values = {};
                    rec.values.forEach((v, i) => {
                        if (v !== null && v !== undefined) values[String(i)] = v;
                    });
                    return { ...rec, values };
                }
                return rec;
            });
            return callService(serviceName, {
                serviceName,
                requestBody: { entityName, standAlone, fields, records: recordsNorm }
            });
        },

        /**
         * Remove registros via DatasetSP.removeRecord.
         */
        deleteRecords: function (entityName, pks, dataSetID = '00E') {
            const serviceName = 'DatasetSP.removeRecord';
            return callService(serviceName, {
                serviceName,
                requestBody: {
                    dataSetID,
                    entityName,
                    standAlone: false,
                    pks,
                    ignoreListenerMethods: ''
                }
            });
        },

        /**
         * Chamada genérica — para MailSP, RenegociacaoSP, ParcelamentoSP,
         * CobrancaPixSP, GerenciaCobrancaSP, BaixaFinanceiroSP, etc.
         *
         * @param {string} serviceName     Ex.: 'ParcelamentoSP.parcelar'
         * @param {Object} requestBodyData Payload (pode incluir clientEventList)
         * @param {string} [basePath]      'mge' (default) | 'mgefin' | 'fintech'
         * @param {Object} [extra]         { application, resourceID } — contexto
         *                                  da tela. Sem isso muitas rotinas
         *                                  devolvem "Não autorizado." mesmo
         *                                  com o usuário tendo permissão.
         *
         * Mapeamento conhecido de application/resourceID:
         *   ParcelamentoSP / RenegociacaoSP →
         *     application: 'Renegociacao'
         *     resourceID:  'br.com.sankhya.fin.mov.renegociacaoTitulos'
         *
         *   BaixaFinanceiroSP.* →
         *     application: 'MovimentacaoFinanceira'
         *     resourceID:  'br.com.sankhya.fin.cad.movimentacaoFinanceira'
         *
         *   GerenciaCobrancaSP.* →
         *     application: 'GerenciaCobranca'
         *     resourceID:  'br.com.sankhya.fin.con.gerenciaCobranca'
         *
         *   AnexoSistemaSP.salvar (entidades AD_*) →
         *     application: 'DynaformLauncher'
         *     resourceID:  'br.com.sankhya.menu.adicional.<NOME_ENTIDADE>'
         */
        genericService: function (serviceName, requestBodyData, basePath = 'mge', extra = {}) {
            const { clientEventList, ...rest } = requestBodyData || {};
            const body = { serviceName, requestBody: rest };
            if (clientEventList) {
                // mgefin/fintech esperam clientEventList DENTRO do requestBody.
                // BaixaFinanceiroSP (baixarTitulo/getParameterImpressao) também.
                const eventsInBody =
                    basePath === 'mgefin' ||
                    basePath === 'fintech' ||
                    serviceName === 'BaixaFinanceiroSP.baixarTitulo' ||
                    serviceName === 'BaixaFinanceiroSP.getParameterImpressao';
                if (eventsInBody) body.requestBody.clientEventList = clientEventList;
                else              body.clientEventList = clientEventList;
            }
            return callService(serviceName, body, basePath, extra);
        },

        /**
         * Chamada totalmente "crua": passa o body inteiro como está.
         * Útil para serviços com payload exigente (RecebimentoComCartaoSP etc.).
         */
        callServiceRaw: function (serviceName, fullBody, basePath = 'mge', extra = {}) {
            return callService(serviceName, fullBody, basePath, extra);
        },

        /**
         * Pré-cálculo obrigatório ANTES de BaixaFinanceiroSP.baixarTitulo.
         * O Sankhya lê o título no banco (VLRDESDOB, VLRJURO, VLRMULTA, VLRJUROLIB)
         * e devolve os valores corretos a passar no baixarTitulo.
         *
         * @param {number|string} nufin   NUFIN do título
         * @param {string}        dtbaixa Data da baixa "DD/MM/YYYY"
         */
        recalculaValores: function (nufin, dtbaixa) {
            const serviceName = 'BaixaFinanceiroSP.recalculaValores';
            const requestBodyData = {
                params: {
                    novaDataBaixa: dtbaixa + ' 00:00',
                    nuFin:         parseInt(nufin),
                    baixaAgrupada: null
                }
            };
            return this.genericService(serviceName, requestBodyData, 'mge', {
                application: 'MovimentacaoFinanceira',
                resourceID:  'br.com.sankhya.fin.cad.movimentacaoFinanceira'
            });
        },

        // ─────────────────────────────────────────────────────
        // ANEXOS — upload via sessionUpload + AnexoSistemaSP
        //
        // Fluxo:
        //  1. POST multipart para /mge/sessionUpload.mge → arquivo fica
        //     amarrado a uma sessionkey
        //  2. AnexoSistemaSP.salvar com keySession = sessionkey grava o
        //     metadado e fecha o ciclo
        //
        // Para listar, usa DatasetSP.loadRecords sobre a entidade
        // AnexoSistema com PKREGISTRO = '<pkValue>_<entityName>' e
        // TIPOAPRES = 'GLO' (apresentação geral).
        // ─────────────────────────────────────────────────────

        /**
         * Faz upload de um arquivo anexo associado a um registro.
         *
         * @param {string}   entityName  Nome da entidade (ex.: 'AD_TGFCAB', 'Parceiro')
         * @param {string}   pkValue     PK do registro (ex.: NUREQ, CODPARC)
         * @param {File}     arquivo     File do <input type="file">
         * @param {string}   [descricao] Descrição livre
         * @param {Object}   [opts]
         * @param {string}   [opts.application]      Default 'DynaformLauncher'
         * @param {string}   [opts.resourceID]       Default 'br.com.sankhya.menu.adicional.<entityName>'
         * @param {string}   [opts.sessionKeyPrefix] Default 'ANEXO_SISTEMA'
         */
        uploadAnexo: async function (entityName, pkValue, arquivo, descricao = '', opts = {}) {
            await ensureSession();

            const jnid = getJnid();
            const { protocol, hostname, port } = window.location;
            const base = `${protocol}//${hostname}${port ? ':' + port : ''}`;

            const prefix      = opts.sessionKeyPrefix || 'ANEXO_SISTEMA';
            const sessionKey  = `${prefix}_${entityName}_${pkValue}`;
            const application = opts.application || 'DynaformLauncher';
            const resourceID  = opts.resourceID  || `br.com.sankhya.menu.adicional.${entityName}`;

            // 1. Upload do binário para a sessão Sankhya
            const uploadUrl = `${base}/mge/sessionUpload.mge` +
                `?sessionkey=${encodeURIComponent(sessionKey)}` +
                `&fitem=S&salvar=S&useCache=N&mgeSession=${jnid}`;
            const formData = new FormData();
            formData.append('arquivo', arquivo, arquivo.name);

            await new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.withCredentials = true;
                xhr.open('POST', uploadUrl, true);
                xhr.timeout   = 120000;
                xhr.onload    = () => resolve();
                xhr.onerror   = () => reject(new Error('Erro de rede no upload do arquivo.'));
                xhr.ontimeout = () => reject(new Error('Timeout no upload. Tente novamente.'));
                xhr.send(formData);
            });

            // 2. Salvar metadados via AnexoSistemaSP.salvar
            const saveUrl = `${base}/mge/service.sbr` +
                `?outputType=json&preventTransform=false&mgeSession=${jnid}` +
                `&serviceName=AnexoSistemaSP.salvar` +
                `&application=${encodeURIComponent(application)}` +
                `&resourceID=${encodeURIComponent(resourceID)}`;

            const body = {
                serviceName: 'AnexoSistemaSP.salvar',
                requestBody: {
                    params: {
                        pkEntity:    String(pkValue),
                        keySession:  sessionKey,
                        nameEntity:  entityName,
                        description: String(descricao || ''),
                        keyAttach:   '',
                        typeAcess:   'ALL',
                        typeApres:   'GLO',
                        nuAttach:    '',
                        nameAttach:  arquivo.name,
                        fileSelect:  1,
                        oldFile:     ''
                    },
                    clientEventList: {
                        clientEvent: [{ $: 'br.com.sankhya.actionbutton.clientconfirm' }]
                    }
                }
            };

            return sendXHR(saveUrl, body);
        },

        /**
         * Lista os anexos de um registro.
         *
         * @param {string} entityName Nome da entidade (ex.: 'AD_TGFCAB')
         * @param {string} pkValue    PK do registro
         * @returns Resposta com `responseBody.entities` contendo NUATTACH,
         *          NOMEINSTANCIA, CHAVEARQUIVO, NOMEARQUIVO, DESCRICAO, DHCAD.
         */
        listarAnexos: async function (entityName, pkValue) {
            await ensureSession();
            const pkRegistro = `${pkValue}_${entityName}`;

            const body = {
                serviceName: 'DatasetSP.loadRecords',
                requestBody: {
                    dataSetID:        '01Y',
                    entityName:       'AnexoSistema',
                    standAlone:       false,
                    fields:           ['NUATTACH', 'NOMEINSTANCIA', 'CHAVEARQUIVO', 'NOMEARQUIVO', 'DESCRICAO', 'DHCAD'],
                    tryJoinedFields:  false,
                    parallelLoader:   true,
                    crudListener:     'br.com.sankhya.modelcore.crudlisteners.AnexoSistemaCrudListener',
                    criteria: {
                        expression: "((this.PKREGISTRO = ? AND this.NOMEINSTANCIA = ?) AND (this.TIPOAPRES = 'GLO'))",
                        parameters: [
                            { type: 'S', value: pkRegistro },
                            { type: 'S', value: entityName }
                        ]
                    },
                    ignoreListenerMethods: '',
                    useDefaultRowsLimit:   true,
                    clientEventList: {
                        clientEvent: [{ $: 'br.com.sankhya.actionbutton.clientconfirm' }]
                    }
                }
            };

            return callService('DatasetSP.loadRecords', body);
        },

        /**
         * Obtém a URL pronta para download/visualização de um anexo.
         *
         * Fluxo Orbis (2 etapas, descoberto após testes):
         *   1. POST `AnexoSistemaSP.baixar` → cria SessionFile server-side e
         *      devolve uma **chave temporária** (`ARQUIVOANEXO<hex>`) em
         *      `responseBody.chave.valor`. (Não usa Attach.view — esse serviço
         *      cai numa entidade legada "Anexo" vazia no Orbis.)
         *   2. GET `/mge/visualizadorArquivos.mge?chaveArquivo=<chave-temp>` →
         *      o servidor encontra o SessionFile e devolve o binário.
         *      (`sessionDownload.mge` rejeita com 404 nesse ambiente —
         *      `visualizadorArquivos.mge` é o que funciona.)
         *
         * @param {string} entityName Nome da entidade dona do anexo (ex.: 'AD_TGFCAB')
         * @param {string|number} pkValue PK do registro pai
         * @param {Object} anexo     { NUATTACH, NOMEARQUIVO, CHAVEARQUIVO }
         * @param {Object} [opts]    { application, resourceID, forcarDownload? }
         * @returns {Promise<string>} URL pronta pra <a href> ou window.open()
         */
        baixarAnexo: async function (entityName, pkValue, anexo, opts = {}) {
            await ensureSession();

            const application = opts.application || 'DynaformLauncher';
            const resourceID  = opts.resourceID
                || `br.com.sankhya.menu.adicional.${entityName}`;

            // 1. AnexoSistemaSP.baixar — cria SessionFile e devolve chave temp
            const body = {
                serviceName: 'AnexoSistemaSP.baixar',
                requestBody: {
                    paramsDown: {
                        nuAttach:   String(anexo.NUATTACH || ''),
                        pkEntity:   String(pkValue),
                        nameEntity: String(entityName),
                        nameAttach: String(anexo.NOMEARQUIVO || ''),
                        keyAttach:  String(anexo.CHAVEARQUIVO || '')
                    },
                    clientEventList: {
                        clientEvent: [{ $: 'br.com.sankhya.actionbutton.clientconfirm' }]
                    }
                }
            };
            const resp = await callService('AnexoSistemaSP.baixar', body, 'mge', {
                application, resourceID
            });
            const chaveTmp = resp?.responseBody?.chave?.valor;
            if (!chaveTmp) {
                throw new Error('Sankhya não devolveu a chave temporária do anexo.');
            }

            // 2. URL de download usando a chave temp + visualizadorArquivos.mge
            const forcar = opts.forcarDownload || 'N';
            return this.urlDownloadAnexo(chaveTmp, forcar);
        },

        /**
         * Monta a URL final de download/visualização via
         * `visualizadorArquivos.mge?chaveArquivo=<CHAVEARQUIVO>` —
         * a `CHAVEARQUIVO` é o hash do `AnexoSistema` direto, sem
         * passos intermediários. O cookie de sessão do navegador basta.
         *
         * @param {string} chaveArquivo `AnexoSistema.CHAVEARQUIVO`
         * @param {string} [forcarDownload='N'] 'S' força download direto;
         *                                     'N' deixa o navegador decidir
         *                                     (PDF/imagem → viewer; resto → download)
         */
        urlDownloadAnexo: function (chaveArquivo, forcarDownload = 'N') {
            const { protocol, hostname, port } = window.location;
            const base = `${protocol}//${hostname}${port ? ':' + port : ''}`;
            return `${base}/mge/visualizadorArquivos.mge` +
                   `?chaveArquivo=${encodeURIComponent(chaveArquivo)}` +
                   `&ignoraPodeExportarpdf=N&forcarDownload=${forcarDownload}`;
        },

        /**
         * Baixa um anexo direto pro disco do usuário (força download).
         *
         * Mesma assinatura do `baixarAnexo()`, mas em vez de devolver URL pra
         * `window.open` (que abre em nova aba e às vezes não renderiza —
         * principalmente em gadget embed), pega o binário via fetch + Blob e
         * dispara `<a download>` com o nome original do arquivo. O navegador
         * salva direto na pasta de Downloads.
         *
         * @param {string} entityName  Entidade dona do anexo (ex.: 'AD_TGFCAB')
         * @param {string|number} pkValue PK do registro pai
         * @param {Object} anexo       { NUATTACH, NOMEARQUIVO, CHAVEARQUIVO }
         * @param {Object} [opts]      { application, resourceID } — default DynaformLauncher
         */
        downloadAnexo: async function (entityName, pkValue, anexo, opts = {}) {
            // Força download pelo server-side: visualizadorArquivos.mge
            // entende `forcarDownload=S` e devolve com Content-Disposition.
            const url = await this.baixarAnexo(entityName, pkValue, anexo,
                { ...opts, forcarDownload: 'S' });
            const a = document.createElement('a');
            a.href = url;
            a.download = String(anexo.NOMEARQUIVO || 'anexo');
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            setTimeout(() => { try { document.body.removeChild(a); } catch (_) {} }, 200);
        }
    };

})();

// Alias opcional: muitos projetos usam `api.X(...)` por costume.
// Descomente a linha abaixo no seu projeto se quiser:
// const api = sankhya;
