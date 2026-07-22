/**
 * conciliacao-cartoes.js — App da tela de Conciliacao de Cartoes (CIELO x Sankhya)
 * ---------------------------------------------------------------------------
 * Padrao Alur: Bootstrap 5 + api-V5.js (global `sankhya`) + ui.js (global `UI`).
 * Fluxo: upload .xlsx -> CieloParser -> mostra transacoes lidas
 *        -> sankhya.loadRecords (Financeiro) -> CieloMatching -> dashboard/grid
 *        -> sankhya.saveWithDatasetSP (baixa/conciliacao).
 *
 * Depende de: XLSX (SheetJS), CieloParser, CieloMatching, sankhya (api-V5), UI (ui.js), jQuery.
 * ---------------------------------------------------------------------------
 */
(function () {
    'use strict';

    const api = sankhya; // alias do padrao Alur

    // ─────────────────────────────────────────────────────────────
    // CONFIG — nomes conforme o dicionario Sankhya (TGFFIN / Financeiro)
    // ─────────────────────────────────────────────────────────────
    const CFG = {
        entidade: 'Financeiro',
        campos: {
            pk:            'NUFIN',
            nsu:           'AD_NSU',        // >>> campo customizado com o NSU da CIELO <<<
            numNota:       'NUMNOTA',       // numero da nota (para o usuario conferir)
            nuNota:        'NUNOTA',        // nro unico da nota/pedido vinculada
            dtVenc:        'DTVENC',
            desdobramento: 'DESDOBRAMENTO', // corrigido (antes 'DSDBLES', inexistente)
            valor:         'VLRDESDOB',
            vlrBaixa:      'VLRBAIXA',      // valor baixado (confere = valor líquido da planilha)
            cartaoDesc:    'CARTAODESC',   // desconto/taxa de antecipação gravado na baixa
            recDesp:       'RECDESP',
            dhBaixa:       'DHBAIXA'
        },
        // Conciliacao ANCORADA no NSU: se existe título com o NSU, localiza.
        // DTVENC e desdobramento são só PREFERÊNCIA de ranking (escolhem qual
        // parcela) — não excluem mais. Valor bruto valida (divergência).
        match: {
            compararDtVenc: true,
            compararDesd:   true
        },
        // Baixa financeira REAL (BaixaFinanceiroSP). Enquanto nao estiver
        // configurada (conta bancaria + tratamento da tarifa + payload da base),
        // o botao de baixa fica desabilitado. Ver docs/INSTALACAO.md secao 3.
        baixaHabilitada: false,
        baixa: {
            contaBancaria: null,  // CODCTABCOINT da conta de recebimento CIELO (por CODEMP)
            dtBaixa:       null   // null = data de pagamento da CIELO; ou 'DD/MM/YYYY' fixa
        },
        // false = também carrega os títulos já baixados (p/ marcar "Já baixado"
        // e conferir VLRBAIXA = valor líquido). true = só títulos em aberto.
        somenteAbertos: false,
        tolValorBaixa: 0.02   // tolerância p/ conferir VLRBAIXA x líquido da planilha
    };

    const STATUS = {
        LIDA:           { cls: 'lida', badge: 'lida', label: 'Lida' },
        CONCILIADO:     { cls: 'ok',   badge: 'ok',   label: 'Conciliado' },
        DIVERGENCIA:    { cls: 'warn', badge: 'warn', label: 'Divergência' },
        JA_BAIXADO:     { cls: 'baixado', badge: 'baixado', label: 'Já baixado' },
        NAO_ENCONTRADO: { cls: 'erro', badge: 'erro', label: 'Não encontrado' }
    };

    const estado = {
        transacoes: [],
        resultado: null,
        mapItem: null,        // Map(transacao -> {cat, titulo, dif, motivo})
        arquivoNome: null,
        filtro: 'TODAS'
    };

    const $ = (sel) => document.querySelector(sel);
    const money = (n) => (n == null ? '-' : Number(n).toLocaleString('pt-BR',
        { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    const brDate = (iso) => { if (!iso) return '-'; const p = String(iso).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; };
    const safe = (v) => v == null ? '-' : String(v).replace(/[<>&]/g, '');

    function loading(on, msg) {
        const ov = $('#loadingOverlay');
        if (!ov) return;
        if (msg) $('#loadingMsg').textContent = msg;
        ov.classList.toggle('d-none', !on);
    }

    // ─────────────────────────────────────────────────────────────
    // 1) Ler planilha  →  mostra as transacoes imediatamente
    // ─────────────────────────────────────────────────────────────
    function onArquivo(input) {
        const file = input.files && input.files[0];
        if (!file) return;
        estado.arquivoNome = file.name;
        loading(true, 'Lendo planilha...');
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const res = CieloParser.parseWorkbook(e.target.result, {});
                estado.transacoes = res.transacoes;
                estado.resultado = null;
                estado.mapItem = null;
                estado.filtro = 'TODAS';
                $('#lblArquivo').textContent = file.name + ' - ' + res.transacoes.length +
                    ' transações (' + res.descartadas + ' ignoradas), aba "' + res.aba + '"';
                $('#btnConciliar').disabled = res.transacoes.length === 0;
                $('#btnLimpar').disabled = false;
                renderTudo();
                UI.toast('Planilha lida: ' + res.transacoes.length + ' transações.', 'success');
            } catch (err) {
                UI.toast('Erro ao ler planilha: ' + err.message, 'error');
            } finally { loading(false); }
        };
        reader.onerror = () => { loading(false); UI.toast('Falha ao ler o arquivo.', 'error'); };
        reader.readAsArrayBuffer(file);
    }

    function limpar() {
        estado.transacoes = [];
        estado.resultado = null;
        estado.mapItem = null;
        estado.arquivoNome = null;
        estado.filtro = 'TODAS';
        const inp = $('#inpArquivo'); if (inp) inp.value = '';
        $('#lblArquivo').textContent = '';
        $('#btnConciliar').disabled = true;
        $('#btnLimpar').disabled = true;
        $('#kpiRow').style.display = 'none';
        $('#cardFechamento').style.display = 'none';
        $('#cardResultado').style.display = 'none';
        $('#tabelaBody').innerHTML = '';
        $('#fechamentoBody').innerHTML = '';
    }

    // ─────────────────────────────────────────────────────────────
    // 2) Conciliar (loadRecords + matching)
    // ─────────────────────────────────────────────────────────────
    async function conciliar() {
        if (!estado.transacoes.length) { UI.toast('Selecione uma planilha primeiro.', 'warning'); return; }
        loading(true, 'Buscando títulos no financeiro...');
        try {
            const nsus = dedup(estado.transacoes.map(t => t.nsu).filter(Boolean));
            const titulos = await buscarTitulos(nsus);
            loading(true, 'Conciliando ' + estado.transacoes.length + ' transações...');
            const tol = parseFloat(String($('#inpTolerancia').value).replace(',', '.')) || 0.02;
            const resultado = CieloMatching.conciliar(estado.transacoes, titulos, {
                toleranciaValor: tol,
                compararDtVenc: CFG.match.compararDtVenc,
                compararDesd:   CFG.match.compararDesd
            });
            estado.resultado = resultado;
            estado.mapItem = montarMapa(resultado);
            renderTudo();
            const f = resultado.resumo.naoEncontrados;
            UI.toast('Conciliação concluída' + (f ? ' - ' + f + ' não encontrado(s).' : '.'),
                f ? 'warning' : 'success');
        } catch (err) {
            console.error(err);
            UI.toast('Erro ao conciliar: ' + err.message, 'error');
        } finally { loading(false); }
    }

    function montarMapa(r) {
        const m = new Map();
        const tol = CFG.tolValorBaixa || 0.02;
        const setItem = (tx, titulo, dif, motivo, catBase) => {
            let cat = catBase, difBaixa = null, baixaConfere = null;
            // Título já baixado (DHBAIXA preenchida): confere VLRBAIXA x líquido da planilha
            if (titulo && titulo.dhBaixa) {
                cat = 'JA_BAIXADO';
                if (titulo.vlrBaixa != null && tx.vlrLiquido != null) {
                    difBaixa = r2(Math.abs(titulo.vlrBaixa - tx.vlrLiquido));
                    baixaConfere = difBaixa <= tol;
                }
            }
            m.set(tx, { cat: cat, titulo: titulo, dif: dif, motivo: motivo, difBaixa: difBaixa, baixaConfere: baixaConfere });
        };
        r.conciliados.forEach(i => setItem(i.transacao, i.titulo, i.difValor, null, 'CONCILIADO'));
        r.divergentes.forEach(i => setItem(i.transacao, i.titulo, i.difValor, i.motivo, 'DIVERGENCIA'));
        r.naoEncontrados.forEach(n => m.set(n.transacao, { cat: 'NAO_ENCONTRADO', titulo: null, dif: null, motivo: n.motivo }));
        return m;
    }

    // loadRecords em lotes de NSU (evita expressao IN gigante)
    async function buscarTitulos(nsus) {
        const C = CFG.campos;
        const campos = [C.pk, C.nsu, C.numNota, C.nuNota, C.dtVenc, C.desdobramento, C.valor, C.vlrBaixa, C.recDesp, C.dhBaixa];
        const LOTE = 250;
        let todos = [];
        for (let i = 0; i < nsus.length; i += LOTE) {
            const bloco = nsus.slice(i, i + LOTE);
            const inList = bloco.map(v => "'" + String(v).replace(/'/g, "''") + "'").join(',');
            let expr = 'this.' + C.nsu + ' IN (' + inList + ')';
            if (CFG.somenteAbertos) expr += ' AND this.' + C.dhBaixa + ' IS NULL';
            const resp = await api.loadRecordsWithPagination(CFG.entidade, campos, { expression: expr }, null, 5000);
            const lista = remap(api.normalizeEntities(resp.responseBody.entities), campos);
            todos = todos.concat(lista.map(rec => ({
                nufin:         getVal(rec, C.pk),
                adNsu:         (getVal(rec, C.nsu) || '').trim() || null,
                numNota:       getVal(rec, C.numNota) || null,
                nuNota:        getVal(rec, C.nuNota) || null,
                dtVenc:        brToISO(getVal(rec, C.dtVenc)),
                desdobramento: normDesd(getVal(rec, C.desdobramento)),
                vlrDesdob:     numVal(getVal(rec, C.valor)),
                vlrBaixa:      numVal(getVal(rec, C.vlrBaixa)),
                recDesp:       getVal(rec, C.recDesp),
                dhBaixa:       getVal(rec, C.dhBaixa) || null
            })));
        }
        return todos;
    }

    // ─────────────────────────────────────────────────────────────
    // 3) Render (dashboard + tabela unica: lidas -> enriquecida)
    // ─────────────────────────────────────────────────────────────
    function renderTudo() {
        const total = estado.transacoes.length;
        const r = estado.resultado ? estado.resultado.resumo : null;

        // Contagens a partir do mapItem (reflete o override "Já baixado")
        const c = { CONCILIADO: 0, DIVERGENCIA: 0, JA_BAIXADO: 0, NAO_ENCONTRADO: 0 };
        let liquidoAConciliar = 0;
        if (estado.mapItem) estado.mapItem.forEach((v, tx) => {
            c[v.cat] = (c[v.cat] || 0) + 1;
            if (v.cat === 'CONCILIADO' || v.cat === 'DIVERGENCIA') liquidoAConciliar += (tx.vlrLiquido || 0);
        });
        const aBaixar = c.CONCILIADO + c.DIVERGENCIA;

        // Dashboard
        $('#kpiRow').style.display = total ? '' : 'none';
        $('#kpiLidas').textContent = total;
        $('#kpiConciliados').textContent = aBaixar;
        $('#kpiJaBaixados').textContent = c.JA_BAIXADO;
        $('#kpiNaoEnc').textContent = c.NAO_ENCONTRADO;
        $('#kpiValor').textContent = 'R$ ' + money(r ? liquidoAConciliar : 0);

        // Contadores dos filtros
        $('#cntTodas').textContent = total;
        $('#cntConciliado').textContent = c.CONCILIADO;
        $('#cntDivergencia').textContent = c.DIVERGENCIA;
        $('#cntJaBaixado').textContent = c.JA_BAIXADO;
        $('#cntNaoEnc').textContent = c.NAO_ENCONTRADO;

        // Fechamento CIELO (por dia + bandeira) + totais
        renderFechamento();

        // Tabela
        const linhas = estado.transacoes.map((tx, idx) => linha(tx, idx));
        $('#tabelaBody').innerHTML = linhas.join('') ||
            '<tr><td colspan="14" class="text-center text-muted py-4">Nada a exibir.</td></tr>';

        aplicarFiltro(estado.filtro);
        atualizarBotaoFiltro();

        // Rodape + botoes de acao
        $('#cardResultado').style.display = total ? '' : 'none';
        if (r) {
            $('#rodapeResultado').textContent =
                total + ' transações | ' + aBaixar + ' a baixar | ' + c.JA_BAIXADO + ' já baixadas | ' +
                c.DIVERGENCIA + ' com divergência de valor | ' + c.NAO_ENCONTRADO + ' não encontradas.';
        } else {
            $('#rodapeResultado').textContent =
                total + ' transações lidas. Clique em "Conciliar com o financeiro" para buscar os títulos.';
        }
        // Botão de baixa abre o modal (mesmo sem baixa "real" habilitada, para
        // informar NUFIN/pesquisar). Habilita após conciliar.
        $('#btnBaixar').disabled = !r;
        $('#btnExportar').disabled = total === 0;
        const chk = $('#chkTodos'); if (chk) { chk.checked = aBaixar > 0; chk.disabled = !r; }
    }

    function renderFechamento() {
        const has = estado.transacoes.length > 0;
        $('#cardFechamento').style.display = has ? '' : 'none';
        if (!has) { $('#fechamentoBody').innerHTML = ''; return; }
        const t = totaisPlanilha(estado.transacoes);
        const grupos = agruparFechamento(estado.transacoes); // ordenado por dia, bandeira

        const linhaBandeira = (g) =>
            '<tr>' +
            '<td>' + brDate(g.data) + '</td><td>' + safe(g.bandeira) + '</td>' +
            '<td class="text-center">' + g.qtde + '</td>' +
            '<td class="text-end">' + money(g.bruto) + '</td>' +
            '<td class="text-end">' + money(g.liquido) + '</td>' +
            '<td class="text-end cc-desc">' + money(g.desconto) + '</td>' +
            '<td class="text-end cc-desc">' + money(g.pct) + '%</td>' +
            '</tr>';
        const linhaSubtotal = (s) => {
            const desc = r2(s.bruto - s.liquido), pct = s.bruto ? r2(desc / s.bruto * 100) : 0;
            return '<tr class="cc-subdia">' +
                '<td colspan="2">Total do dia ' + brDate(s.data) + '</td>' +
                '<td class="text-center">' + s.qtde + '</td>' +
                '<td class="text-end">' + money(s.bruto) + '</td>' +
                '<td class="text-end">' + money(s.liquido) + '</td>' +
                '<td class="text-end cc-desc">' + money(desc) + '</td>' +
                '<td class="text-end cc-desc">' + money(pct) + '%</td>' +
                '</tr>';
        };

        const html = [];
        let sub = null;
        const flush = () => { if (sub) html.push(linhaSubtotal(sub)); sub = null; };
        grupos.forEach(g => {
            if (!sub || sub.data !== g.data) { flush(); sub = { data: g.data, qtde: 0, bruto: 0, liquido: 0 }; }
            html.push(linhaBandeira(g));
            sub.qtde += g.qtde; sub.bruto = r2(sub.bruto + g.bruto); sub.liquido = r2(sub.liquido + g.liquido);
        });
        flush();
        $('#fechamentoBody').innerHTML = html.join('');
        $('#fecTotQtde').textContent = t.qtde;
        $('#fecTotBruto').textContent = money(t.bruto);
        $('#fecTotLiquido').textContent = money(t.liquido);
        $('#fecTotDesc').textContent = money(t.desconto);
        $('#fecTotPct').textContent = money(t.pct) + '%';
    }

    function linha(tx, idx) {
        const info = estado.mapItem ? estado.mapItem.get(tx) : null;
        const cat = info ? info.cat : 'LIDA';
        const st = STATUS[cat] || STATUS.LIDA;
        const ti = info && info.titulo ? info.titulo : null;

        let statusTxt = st.label, badge = st.badge;
        if (cat === 'DIVERGENCIA' && info && info.dif != null) {
            statusTxt = 'Conciliado (título difere R$ ' + money(info.dif) + ')';
        } else if (cat === 'JA_BAIXADO') {
            if (info.baixaConfere === true) statusTxt = 'Já baixado (confere)';
            else if (info.baixaConfere === false) { statusTxt = 'Já baixado (baixa R$ ' + money(ti.vlrBaixa) + ' x líq R$ ' + money(tx.vlrLiquido) + ')'; badge = 'warn'; }
            else statusTxt = 'Já baixado';
        }

        // Selecionável para baixa só o que está em aberto e identificado.
        // Já baixado não entra (já foi); não encontrado fica p/ informar NUFIN manual.
        const marcado = (cat === 'CONCILIADO' || cat === 'DIVERGENCIA');
        const chk = (estado.resultado && cat !== 'JA_BAIXADO')
            ? '<input type="checkbox" class="cc-sel form-check-input" data-idx="' + idx + '"' + (marcado ? ' checked' : '') + '>'
            : '';
        const desc = descontoTx(tx), pct = pctTx(tx);

        return '<tr class="cc-' + st.cls + '" data-idx="' + idx + '" data-cat="' + cat + '">' +
            '<td class="text-center">' + chk + '</td>' +
            '<td class="cc-ref">' + safe(tx.nsu) + '</td>' +
            '<td>' + safe(tx.bandeira) + '</td>' +
            '<td>' + safe(tx.pedidoNf) + '</td>' +
            '<td class="text-center">' + safe(tx.desdobramento) + (tx.qtParcelas ? '/' + safe(tx.qtParcelas) : '') + '</td>' +
            '<td class="text-center">' + brDate(tx.pagamento) + '</td>' +
            '<td class="text-end">' + money(tx.vlrBruto) + '</td>' +
            '<td class="text-end">' + money(tx.vlrLiquido) + '</td>' +
            '<td class="text-end cc-desc">' + (desc == null ? '-' : money(desc)) + '</td>' +
            '<td class="text-end cc-desc">' + (pct == null ? '-' : money(pct) + '%') + '</td>' +
            '<td class="text-center cc-ref">' + (ti ? safe(ti.nufin) : '-') + '</td>' +
            '<td class="text-center cc-ref">' + (ti ? safe(ti.numNota) : '-') + '</td>' +
            '<td class="text-end' + (cat === 'DIVERGENCIA' ? ' cc-dif' : '') + '">' + (ti ? money(ti.vlrDesdob) : '-') + '</td>' +
            '<td><span class="badge cc-badge-' + badge + '">' + safe(statusTxt) + '</span></td>' +
            '</tr>';
    }

    // ─────────────────────────────────────────────────────────────
    // Filtro por status
    // ─────────────────────────────────────────────────────────────
    function aplicarFiltro(f) {
        estado.filtro = f;
        document.querySelectorAll('#tabelaBody tr[data-cat]').forEach(tr => {
            const cat = tr.getAttribute('data-cat');
            const mostra = (f === 'TODAS') || (cat === f);
            tr.classList.toggle('cc-hidden', !mostra);
        });
    }
    function corFiltro(alvo) {
        return alvo === 'CONCILIADO' ? 'success' : alvo === 'DIVERGENCIA' ? 'warning'
            : alvo === 'JA_BAIXADO' ? 'info' : alvo === 'NAO_ENCONTRADO' ? 'danger' : 'primary';
    }
    function atualizarBotaoFiltro() {
        document.querySelectorAll('#filtroStatus [data-filtro]').forEach(b => {
            const alvo = b.getAttribute('data-filtro');
            const on = alvo === estado.filtro;
            const cor = corFiltro(alvo);
            b.classList.toggle('btn-' + cor, on);
            b.classList.toggle('btn-outline-' + cor, !on);
        });
    }

    // ─────────────────────────────────────────────────────────────
    // 4) Baixa dos recebíveis — abre o modal (NUFIN editável + lupa)
    // ─────────────────────────────────────────────────────────────
    function bsModal(id) { return window.bootstrap && bootstrap.Modal.getOrCreateInstance($('#' + id)); }

    function coletarSelecionados() {
        const out = [];
        document.querySelectorAll('#tabelaBody .cc-sel:checked').forEach(c => {
            const idx = parseInt(c.getAttribute('data-idx'), 10);
            const tx = estado.transacoes[idx];
            if (!tx) return;
            const info = estado.mapItem ? estado.mapItem.get(tx) : null;
            out.push({ idx: idx, transacao: tx, titulo: (info && info.titulo) ? info.titulo : null });
        });
        return out;
    }

    function abrirBaixa() {
        if (!estado.resultado) { UI.toast('Concilie primeiro.', 'warning'); return; }
        const sel = coletarSelecionados();
        if (!sel.length) { UI.toast('Selecione ao menos um recebível.', 'warning'); return; }
        renderBaixaModal(sel);
        const m = bsModal('modalBaixa'); if (m) m.show();
    }

    function renderBaixaModal(sel) {
        $('#baixaBody').innerHTML = sel.map(s => {
            const tx = s.transacao, desc = descontoTx(tx);
            const nufin = s.titulo ? safe(s.titulo.nufin) : '';
            return '<tr data-idx="' + s.idx + '">' +
                '<td class="cc-ref">' + safe(tx.nsu) + '</td>' +
                '<td class="text-center">' + brDate(tx.pagamento) + '</td>' +
                '<td>' + safe(tx.bandeira) + '</td>' +
                '<td class="text-end">' + money(tx.vlrBruto) + '</td>' +
                '<td class="text-end">' + money(tx.vlrLiquido) + '</td>' +
                '<td class="text-end cc-desc" title="Vai para CARTAODESC">' + (desc == null ? '-' : money(desc)) + '</td>' +
                '<td style="min-width:150px"><div class="input-group input-group-sm">' +
                    '<input type="text" class="form-control baixa-nufin" data-idx="' + s.idx + '" value="' + nufin + '" placeholder="NUFIN">' +
                    '<button class="btn btn-outline-secondary baixa-lupa" type="button" data-idx="' + s.idx + '" title="Pesquisar no financeiro"><i class="bi bi-search"></i></button>' +
                '</div></td>' +
                '</tr>';
        }).join('') || '<tr><td colspan="7" class="text-center text-muted py-3">Nada selecionado.</td></tr>';
        $('#baixaResumo').textContent = sel.length + ' recebível(is) selecionado(s). O desconto (taxa de antecipação) será gravado em CARTAODESC.';
    }

    // ── Pesquisa no financeiro (lupa) ────────────────────────────
    function abrirPesquisaFin(idx) {
        estado.pesqAlvoIdx = idx;
        const tx = estado.transacoes[idx] || {};
        $('#pesqNsu').value     = tx.nsu || '';
        $('#pesqDtPag').value   = tx.pagamento ? brDate(tx.pagamento) : '';
        $('#pesqValor').value   = tx.vlrBruto != null ? String(tx.vlrBruto) : '';
        $('#pesqNumNota').value = tx.pedidoNf || '';
        $('#pesqFinResultado').innerHTML = '';
        const m = bsModal('modalPesquisaFin'); if (m) m.show();
    }

    async function pesquisarFinanceiro() {
        const C = CFG.campos;
        const f = {
            nsu:     ($('#pesqNsu').value || '').trim(),
            dtPag:   ($('#pesqDtPag').value || '').trim(),
            valor:   parseFloat(String($('#pesqValor').value).replace(',', '.')),
            numNota: ($('#pesqNumNota').value || '').trim()
        };
        const conds = [];
        if (f.nsu)                   conds.push('this.' + C.nsu + " = '" + escSql(f.nsu) + "'");
        if (f.numNota)               conds.push('this.' + C.numNota + " = '" + escSql(f.numNota) + "'");
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(f.dtPag)) {
            conds.push('this.' + C.dtVenc + " >= TO_DATE('" + f.dtPag + "','DD/MM/YYYY') AND this." + C.dtVenc + " < TO_DATE('" + f.dtPag + "','DD/MM/YYYY') + 1");
        }
        if (!isNaN(f.valor))         conds.push('this.' + C.valor + ' BETWEEN ' + (f.valor - 0.05) + ' AND ' + (f.valor + 0.05));
        if (!conds.length) { UI.toast('Informe ao menos um filtro para pesquisar.', 'warning'); return; }

        let expr = conds.join(' AND ');
        if (CFG.somenteAbertos) expr += ' AND this.' + C.dhBaixa + ' IS NULL';

        loading(true, 'Pesquisando no financeiro...');
        try {
            const campos = [C.pk, C.nsu, C.numNota, C.dtVenc, C.valor, C.recDesp, C.dhBaixa];
            const resp = await api.loadRecords(CFG.entidade, campos, { expression: expr }, null, 200);
            const lista = remap(api.normalizeEntities(resp.responseBody.entities), campos).map(rec => ({
                nufin:     getVal(rec, C.pk),
                nsu:       getVal(rec, C.nsu),
                numNota:   getVal(rec, C.numNota),
                dtVenc:    brToISO(getVal(rec, C.dtVenc)),
                vlrDesdob: numVal(getVal(rec, C.valor))
            }));
            renderResultadoPesquisa(lista);
        } catch (e) {
            console.error(e);
            UI.toast('Erro na pesquisa: ' + e.message, 'error');
        } finally { loading(false); }
    }

    function renderResultadoPesquisa(lista) {
        $('#pesqFinResultado').innerHTML = (lista && lista.length) ? lista.map(t =>
            '<tr>' +
            '<td class="cc-ref">' + safe(t.nufin) + '</td>' +
            '<td class="cc-ref">' + safe(t.nsu) + '</td>' +
            '<td class="text-center">' + safe(t.numNota) + '</td>' +
            '<td class="text-center">' + brDate(t.dtVenc) + '</td>' +
            '<td class="text-end">' + money(t.vlrDesdob) + '</td>' +
            '<td class="text-center"><button class="btn btn-sm btn-primary pesq-sel" data-nufin="' + safe(t.nufin) + '">Selecionar</button></td>' +
            '</tr>').join('') :
            '<tr><td colspan="6" class="text-center text-muted py-3">Nenhum título encontrado com esses filtros.</td></tr>';
    }

    function selecionarNufinPesquisa(nufin) {
        const idx = estado.pesqAlvoIdx;
        const inp = document.querySelector('#baixaBody .baixa-nufin[data-idx="' + idx + '"]');
        if (inp) inp.value = nufin;
        const m = bsModal('modalPesquisaFin'); if (m) m.hide();
    }

    // ── Confirmar baixa ──────────────────────────────────────────
    async function confirmarBaixa() {
        const rows = Array.from(document.querySelectorAll('#baixaBody tr[data-idx]'));
        const itens = rows.map(tr => {
            const idx = parseInt(tr.getAttribute('data-idx'), 10);
            const nufin = (tr.querySelector('.baixa-nufin').value || '').trim();
            const tx = estado.transacoes[idx];
            return { idx: idx, tx: tx, nufin: nufin, cartaoDesc: descontoTx(tx) };
        });
        const semNufin = itens.filter(i => !/^\d+$/.test(i.nufin));
        if (semNufin.length) { UI.toast(semNufin.length + ' recebível(is) sem NUFIN válido. Informe ou use a lupa.', 'warning'); return; }

        if (!CFG.baixaHabilitada) {
            UI.toast('NUFINs definidos. Falta liberar a baixa real (conta + payload do baixarTitulo). Ver docs/INSTALACAO.md.', 'info');
            return;
        }
        // Baixa real (habilitar em CFG.baixaHabilitada quando o payload estiver validado):
        //   Para cada item:
        //     1) api.recalculaValores(item.nufin, dtBaixa)  -> valores
        //     2) api.genericService('BaixaFinanceiroSP.baixarTitulo', <payload c/ conta CFG.baixa.contaBancaria>,
        //          'mge', { application:'MovimentacaoFinanceira', resourceID:'br.com.sankhya.fin.cad.movimentacaoFinanceira' })
        //     3) grava a taxa: api.saveWithDatasetSP('Financeiro', ['NUFIN', CFG.campos.cartaoDesc],
        //          [{ values:{ '0': String(item.nufin), '1': String(item.cartaoDesc) } }])
        //     4) marcarBaixado(item.idx)
        UI.toast('Baixa real ainda não implementada (aguardando payload do baixarTitulo).', 'warning');
    }

    function marcarBaixado(idx) {
        const c = document.querySelector('#tabelaBody .cc-sel[data-idx="' + idx + '"]');
        if (!c) return;
        c.checked = false; c.disabled = true;
        const badge = c.closest('tr').querySelector('.badge');
        if (badge) { badge.textContent = 'Baixado'; badge.className = 'badge cc-badge-ok'; }
    }

    function escSql(v) { return String(v == null ? '' : v).replace(/'/g, "''"); }

    // ─────────────────────────────────────────────────────────────
    // 5) Exportar CSV
    // ─────────────────────────────────────────────────────────────
    function exportar() {
        if (!estado.transacoes.length) return;
        const head = ['NSU', 'BANDEIRA', 'PEDIDO_NF', 'DESD', 'QTPAR', 'DTPAGAMENTO',
            'VLRBRUTO', 'VLRLIQUIDO', 'DESCONTO', 'DESCONTO_PCT', 'NUFIN', 'NUMNOTA', 'VLRTITULO',
            'DHBAIXA', 'VLRBAIXA', 'STATUS'];
        const linhas = [head.join(';')];
        estado.transacoes.forEach(tx => {
            const info = estado.mapItem ? estado.mapItem.get(tx) : null;
            const cat = info ? info.cat : 'LIDA';
            const ti = info && info.titulo ? info.titulo : {};
            linhas.push([
                tx.nsu, tx.bandeira, tx.pedidoNf, tx.desdobramento, tx.qtParcelas, brDate(tx.pagamento),
                csvN(tx.vlrBruto), csvN(tx.vlrLiquido), csvN(descontoTx(tx)), csvN(pctTx(tx)),
                ti.nufin || '', ti.numNota || '', csvN(ti.vlrDesdob),
                ti.dhBaixa || '', csvN(ti.vlrBaixa), (STATUS[cat] || STATUS.LIDA).label
            ].join(';'));
        });

        const blob = new Blob(['﻿' + linhas.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'conciliacao_cielo_' + (estado.arquivoNome || 'resultado').replace(/\.[^.]+$/, '') + '.csv';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
    }

    // ─────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────
    function remap(lista, campos) {
        if (!lista || !lista.length) return lista;
        if (campos[0] in lista[0]) return lista;
        if (!Object.keys(lista[0]).some(k => /^f\d+$/.test(k))) return lista;
        return lista.map(item => {
            const n = {};
            campos.forEach((c, i) => { n[c] = item['f' + i] !== undefined ? item['f' + i] : item[c]; });
            return n;
        });
    }
    function getVal(obj, campo) {
        if (!obj) return '';
        const v = obj[campo];
        if (v === null || v === undefined) return '';
        if (typeof v === 'object') return v['$'] !== undefined ? v['$'] : (v['@value'] !== undefined ? v['@value'] : '');
        return String(v);
    }
    function numVal(v) {
        if (v == null || v === '') return null;
        const n = parseFloat(String(v).indexOf(',') > -1 ? String(v).replace(/\./g, '').replace(',', '.') : v);
        return isNaN(n) ? null : Math.round(n * 100) / 100;
    }
    function brToISO(v) {
        if (!v) return null;
        const m = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        return m ? m[3] + '-' + m[2] + '-' + m[1] : String(v).substr(0, 10);
    }
    function normDesd(v) {
        // Normaliza o desdobramento p/ casar com a parcela da planilha (numero).
        // "001" -> "1", "1" -> "1"; nao-numerico ("1A", "1/3") mantem trim.
        const s = String(v == null ? '' : v).trim();
        if (!s) return null;
        return /^\d+$/.test(s) ? String(parseInt(s, 10)) : s;
    }
    function r2(n) { return Math.round((n || 0) * 100) / 100; }
    // Desconto/tarifa CIELO da transacao = bruto - liquido
    function descontoTx(tx) {
        if (tx.vlrBruto == null || tx.vlrLiquido == null) return null;
        return r2(tx.vlrBruto - tx.vlrLiquido);
    }
    function pctTx(tx) {
        const d = descontoTx(tx);
        return (d == null || !tx.vlrBruto) ? null : r2(d / tx.vlrBruto * 100);
    }
    // Agrupa por dia (data de pagamento) + bandeira — a CIELO fecha assim
    function agruparFechamento(transacoes) {
        const map = new Map();
        (transacoes || []).forEach(tx => {
            const key = (tx.pagamento || '?') + '|' + (tx.bandeira || '?');
            let g = map.get(key);
            if (!g) { g = { data: tx.pagamento, bandeira: tx.bandeira, qtde: 0, bruto: 0, liquido: 0 }; map.set(key, g); }
            g.qtde++; g.bruto += tx.vlrBruto || 0; g.liquido += tx.vlrLiquido || 0;
        });
        return Array.from(map.values()).map(g => {
            g.bruto = r2(g.bruto); g.liquido = r2(g.liquido);
            g.desconto = r2(g.bruto - g.liquido);
            g.pct = g.bruto ? r2(g.desconto / g.bruto * 100) : 0;
            return g;
        }).sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')) ||
                          String(a.bandeira || '').localeCompare(String(b.bandeira || '')));
    }
    function totaisPlanilha(transacoes) {
        let bruto = 0, liquido = 0;
        (transacoes || []).forEach(tx => { bruto += tx.vlrBruto || 0; liquido += tx.vlrLiquido || 0; });
        bruto = r2(bruto); liquido = r2(liquido);
        const desconto = r2(bruto - liquido);
        return { qtde: (transacoes || []).length, bruto, liquido, desconto, pct: bruto ? r2(desconto / bruto * 100) : 0 };
    }
    function dedup(arr) { const s = {}, o = []; (arr || []).forEach(x => { if (!s[x]) { s[x] = 1; o.push(x); } }); return o; }
    function csvN(v) { return v == null ? '' : String(v).replace('.', ','); }

    function toggleTodos(chk) {
        document.querySelectorAll('#tabelaBody tr:not(.cc-hidden) .cc-sel:not(:disabled)').forEach(c => { c.checked = chk.checked; });
    }

    // ─────────────────────────────────────────────────────────────
    // Bind
    // ─────────────────────────────────────────────────────────────
    document.addEventListener('DOMContentLoaded', function () {
        $('#inpArquivo').addEventListener('change', function () { onArquivo(this); });
        $('#btnConciliar').addEventListener('click', conciliar);
        $('#btnLimpar').addEventListener('click', limpar);
        $('#btnBaixar').addEventListener('click', abrirBaixa);
        $('#btnExportar').addEventListener('click', exportar);
        $('#chkTodos').addEventListener('change', function () { toggleTodos(this); });
        document.querySelectorAll('#filtroStatus [data-filtro]').forEach(b => {
            b.addEventListener('click', function () { aplicarFiltro(this.getAttribute('data-filtro')); atualizarBotaoFiltro(); });
        });
        // Modal de baixa: lupa por linha + confirmar
        $('#baixaBody').addEventListener('click', function (e) {
            const lupa = e.target.closest('.baixa-lupa');
            if (lupa) abrirPesquisaFin(parseInt(lupa.getAttribute('data-idx'), 10));
        });
        $('#btnConfirmarBaixa').addEventListener('click', confirmarBaixa);
        // Modal de pesquisa: pesquisar + selecionar NUFIN
        $('#btnPesquisarFin').addEventListener('click', pesquisarFinanceiro);
        $('#pesqFinResultado').addEventListener('click', function (e) {
            const b = e.target.closest('.pesq-sel');
            if (b) selecionarNufinPesquisa(b.getAttribute('data-nufin'));
        });
        ['pesqNsu', 'pesqDtPag', 'pesqValor', 'pesqNumNota'].forEach(id => {
            $('#' + id).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pesquisarFinanceiro(); } });
        });
    });

    window.ConciliacaoCartoes = { onArquivo, conciliar, abrirBaixa, exportar, limpar, pesquisarFinanceiro, _estado: estado, CFG };
})();
