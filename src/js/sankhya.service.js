/**
 * sankhya.service.js
 * ---------------------------------------------------------------------------
 * Camada de integracao com o Sankhya usando SOMENTE as APIs de entidade:
 *
 *      CRUDServiceProvider.loadRecords   -> busca de titulos (entidade Financeiro)
 *      DatasetSP.save                    -> gravacao/baixa (datasave)
 *
 * NAO usa DbExplorerSP.executeQuery (decisao do projeto).
 *
 * As chamadas usam o gateway JSON padrao do Sankhya:
 *      POST /mge/service.sbr?serviceName=<svc>&outputType=json
 * A sessao e autenticada pelo cookie JSESSIONID (mesma origem da tela JSP),
 * portanto nao e necessario enviar credenciais manualmente.
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var CONFIG = {
    // Base do gateway. Em alguns ambientes e '/mgecom/service.sbr'.
    gateway: '/mge/service.sbr',

    // Entidade do financeiro no dicionario Sankhya.
    entidade: 'Financeiro',

    // ----- Mapeamento de campos (AJUSTE conforme seu dicionario) --------------
    campos: {
      pk:            'NUFIN',        // chave primaria do titulo
      nsu:           'AD_NSU',       // campo customizado com o NSU da Cielo
      dtVenc:        'DTVENC',       // vencimento (usado na chave de conciliacao)
      desdobramento: 'DSDBLES',      // numero do desdobramento/parcela
      valor:         'VLRDESDOB',    // valor do desdobramento
      recDesp:       'RECDESP',      // 1 = receita / -1 = despesa
      dhBaixa:       'DHBAIXA',      // data/hora da baixa (null = em aberto)
      provisao:      'PROVISAO'      // 'S' = provisao (nao baixado)
    },

    // Campos que a baixa/conciliacao ira gravar via datasave.
    // >>> CONFIRMAR com o padrao de baixa da sua expertise (.claude/templates).
    baixa: {
      // Campo(s) marcados na conciliacao. Exemplo mais comum: gravar a data de
      // baixa e um flag de conciliado. Ajuste os nomes conforme seu dicionario.
      campoDhBaixa:      'DHBAIXA',        // recebe a data de pagamento (dd/MM/aaaa HH:mm:ss)
      campoConciliado:   'AD_CONCILIADO',  // flag customizado 'S'
      campoObs:          'OBSERVACAO'      // observacao opcional
    }
  };

  // -------------------------------------------------------------------------
  // Nucleo: chamada ao gateway JSON
  // -------------------------------------------------------------------------
  function invoke(serviceName, requestBody) {
    var url = CONFIG.gateway + '?serviceName=' + encodeURIComponent(serviceName) +
              '&outputType=json&mgeSession=' + (global.MGESESSION || '');
    var payload = { serviceName: serviceName, requestBody: requestBody };

    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.withCredentials = true; // envia o cookie de sessao
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        if (xhr.status < 200 || xhr.status >= 300) {
          return reject(new Error('HTTP ' + xhr.status + ' em ' + serviceName));
        }
        var resp;
        try { resp = JSON.parse(xhr.responseText); }
        catch (e) { return reject(new Error('Resposta nao-JSON de ' + serviceName)); }
        // status "1" = sucesso; "0"/outro = erro.
        if (resp.status && String(resp.status) !== '1') {
          return reject(new Error(decodeMsg(resp.statusMessage) || ('Erro em ' + serviceName)));
        }
        resolve(resp.responseBody || {});
      };
      xhr.onerror = function () { reject(new Error('Falha de rede em ' + serviceName)); };
      xhr.send(JSON.stringify(payload));
    });
  }

  function decodeMsg(m) {
    if (!m) return null;
    try { return decodeURIComponent(escape(atob(m))); } catch (e) { return m; }
  }

  // -------------------------------------------------------------------------
  // loadRecords: busca de titulos do Financeiro
  // -------------------------------------------------------------------------
  /**
   * Busca titulos em aberto para um conjunto de NSUs.
   * @param {Array<String>} nsus  lista de NSU (AD_NSU) a procurar
   * @param {Object} [opts] { somenteAbertos:true }
   * @returns {Promise<Array>} titulos normalizados p/ o matching
   */
  function buscarTitulos(nsus, opts) {
    opts = opts || {};
    var C = CONFIG.campos;
    var listaCampos = [C.pk, C.nsu, C.dtVenc, C.desdobramento, C.valor, C.recDesp, C.dhBaixa, C.provisao];

    // Monta expressao: AD_NSU IN (?,?,...) [AND DHBAIXA IS NULL]
    var uniq = dedup((nsus || []).map(String));
    var placeholders = uniq.map(function () { return '?'; }).join(',');
    var expr = 'this.' + C.nsu + ' IN (' + placeholders + ')';
    if (opts.somenteAbertos !== false) {
      expr += ' AND this.' + C.dhBaixa + ' IS NULL';
    }
    var params = uniq.map(function (v) { return { '$': v, type: 'S' }; });

    var requestBody = {
      dataSet: {
        rootEntity: CONFIG.entidade,
        includePresentationFields: 'N',
        offsetPage: '0',
        criteria: { expression: { '$': expr }, parameter: params },
        entity: { fieldset: { list: listaCampos.join(',') } }
      }
    };

    return invoke('CRUDServiceProvider.loadRecords', requestBody)
      .then(function (rb) { return normalizarTitulos(rb, listaCampos); });
  }

  /** Converte a resposta do loadRecords em objetos usados pelo matching. */
  function normalizarTitulos(responseBody, listaCampos) {
    var ent = responseBody && responseBody.entities;
    if (!ent) return [];
    // ordem dos campos vem do metadata; se ausente, usa a lista solicitada.
    var nomes = extrairNomesCampos(ent) || listaCampos;
    var registros = ent.entity;
    if (!registros) return [];
    if (!Array.isArray(registros)) registros = [registros];

    var C = CONFIG.campos;
    return registros.map(function (rec) {
      var val = {};
      nomes.forEach(function (nome, i) {
        var cell = rec['f' + i];
        val[nome] = cell && typeof cell === 'object' ? cell['$'] : cell;
      });
      return {
        nufin:         val[C.pk],
        adNsu:         val[C.nsu] != null ? String(val[C.nsu]).trim() : null,
        dtVenc:        brToISO(val[C.dtVenc]),
        desdobramento: val[C.desdobramento] != null ? parseInt(val[C.desdobramento], 10) : null,
        vlrDesdob:     num(val[C.valor]),
        recDesp:       val[C.recDesp],
        dhBaixa:       val[C.dhBaixa] || null,
        _raw:          val
      };
    });
  }

  function extrairNomesCampos(ent) {
    try {
      var f = ent.metadata.fields.field;
      if (!Array.isArray(f)) f = [f];
      return f.map(function (x) { return x.name; });
    } catch (e) { return null; }
  }

  // -------------------------------------------------------------------------
  // DatasetSP.save (datasave): baixa / conciliacao
  // -------------------------------------------------------------------------
  /**
   * Grava a baixa/conciliacao de um titulo via datasave.
   * @param {Object} item  item conciliado { titulo:{nufin}, transacao:{pagamento} }
   * @returns {Promise}
   */
  function baixarTitulo(item) {
    var B = CONFIG.baixa;
    var C = CONFIG.campos;
    var nufin = item.titulo.nufin;

    // Campos a atualizar (index 0 = pk).
    var fields = [C.pk];
    var values = {};
    var i = 1;

    if (B.campoDhBaixa) {
      fields.push(B.campoDhBaixa);
      values[i++] = isoToBRDateTime(item.transacao.pagamento);
    }
    if (B.campoConciliado) {
      fields.push(B.campoConciliado);
      values[i++] = 'S';
    }
    if (B.campoObs && item.obs) {
      fields.push(B.campoObs);
      values[i++] = item.obs;
    }

    var requestBody = {
      entityName: CONFIG.entidade,
      standAlone: false,
      fields: fields,
      records: [ { pk: buildPk(C.pk, nufin), values: values } ]
    };

    return invoke('DatasetSP.save', requestBody);
  }

  /** Executa a baixa de varios itens em sequencia, agregando erros. */
  function baixarLote(itens, onProgress) {
    var ok = [], erros = [];
    var seq = Promise.resolve();
    (itens || []).forEach(function (item, i) {
      seq = seq.then(function () {
        return baixarTitulo(item)
          .then(function () { ok.push(item); })
          .catch(function (e) { erros.push({ item: item, erro: e.message }); })
          .then(function () { if (onProgress) onProgress(i + 1, itens.length, item); });
      });
    });
    return seq.then(function () { return { ok: ok, erros: erros }; });
  }

  function buildPk(campoPk, valor) { var o = {}; o[campoPk] = String(valor); return o; }

  // -------------------------------------------------------------------------
  // Helpers de data/numero
  // -------------------------------------------------------------------------
  function num(v) {
    if (v == null || v === '') return null;
    var s = String(v).replace(/\./g, '').replace(',', '.');
    // se ja vier com ponto decimal simples, o replace acima quebra; trata ambos:
    var n = parseFloat(String(v).indexOf(',') > -1 ? s : v);
    return isNaN(n) ? null : Math.round(n * 100) / 100;
  }
  function brToISO(v) {
    if (!v) return null;
    var m = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    return m ? m[3] + '-' + m[2] + '-' + m[1] : String(v).substr(0, 10);
  }
  function isoToBRDateTime(iso) {
    if (!iso) return null;
    var p = iso.split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] + ' 00:00:00' : iso;
  }
  function dedup(arr) {
    var seen = {}, out = [];
    (arr || []).forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }

  var API = {
    CONFIG: CONFIG,
    invoke: invoke,
    buscarTitulos: buscarTitulos,
    baixarTitulo: baixarTitulo,
    baixarLote: baixarLote,
    _normalizarTitulos: normalizarTitulos
  };
  global.SankhyaService = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

})(typeof window !== 'undefined' ? window : this);
