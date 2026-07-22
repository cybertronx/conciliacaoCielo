/**
 * ui.js — utilitários de interface compartilhados (toasts).
 * Expõe window.UI. Usa Bootstrap 5 (carregado no fim do body).
 */
(function () {
    'use strict';
    function container(){
        let c = document.getElementById('uiToastWrap');
        if(!c){
            c = document.createElement('div');
            c.id = 'uiToastWrap';
            c.className = 'toast-container position-fixed top-0 end-0 p-3';
            c.style.zIndex = '11000';
            document.body.appendChild(c);
        }
        return c;
    }
    const ICON = { success:'bi-check-circle-fill', error:'bi-x-circle-fill',
                   warning:'bi-exclamation-triangle-fill', info:'bi-info-circle-fill' };
    const BG   = { success:'text-bg-success', error:'text-bg-danger',
                   warning:'text-bg-warning', info:'text-bg-primary' };

    function toast(msg, type, opts){
        type = type || 'info'; opts = opts || {};
        if(!window.bootstrap){ // fallback se o bootstrap ainda não carregou
            (type==='error'?console.error:console.log)(msg); if(type==='error') alert(msg); return;
        }
        const el = document.createElement('div');
        el.className = 'toast align-items-center border-0 shadow ' + (BG[type] || BG.info);
        el.setAttribute('role','alert');
        el.innerHTML =
            '<div class="d-flex"><div class="toast-body fw-medium">'+
              '<i class="bi '+(ICON[type]||ICON.info)+' me-2"></i>'+
              String(msg==null?'':msg).replace(/</g,'&lt;')+
            '</div><button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button></div>';
        container().appendChild(el);
        const t = new bootstrap.Toast(el, { delay: opts.delay || (type==='error'?6000:3000),
                                            autohide: opts.autohide!==false });
        el.addEventListener('hidden.bs.toast', ()=> el.remove());
        t.show();
        return t;
    }
    // Confirmação estilizada (modal centralizado). Retorna Promise<boolean>.
    function confirm(opts){
        opts = opts || {};
        return new Promise(res=>{
            if(!window.bootstrap){ res(window.confirm(opts.message || 'Confirmar?')); return; }
            const variant = opts.variant || 'primary';
            const icon = opts.icon || 'bi-question-circle';
            const el = document.createElement('div');
            el.className = 'modal fade'; el.tabIndex = -1;
            el.innerHTML =
              '<div class="modal-dialog modal-dialog-centered modal-sm"><div class="modal-content">'+
                '<div class="modal-body text-center p-4">'+
                  '<div class="ui-confirm-icon '+variant+'"><i class="bi '+icon+'"></i></div>'+
                  '<h6 class="mt-3 mb-1">'+(opts.title||'Confirmar')+'</h6>'+
                  '<div class="text-muted small mb-3">'+(opts.message||'')+'</div>'+
                  '<div class="d-flex gap-2 justify-content-center">'+
                    '<button class="btn btn-light btn-sm px-3" data-x="0">'+(opts.cancelText||'Cancelar')+'</button>'+
                    '<button class="btn btn-'+variant+' btn-sm px-3" data-x="1">'+(opts.okText||'Confirmar')+'</button>'+
                  '</div>'+
                '</div></div></div>';
            document.body.appendChild(el);
            const modal = new bootstrap.Modal(el, { backdrop:'static' });
            let resolved = false;
            el.addEventListener('click', e=>{ const b=e.target.closest('[data-x]'); if(!b) return;
                resolved = true; res(b.dataset.x==='1'); modal.hide(); });
            el.addEventListener('hidden.bs.modal', ()=>{ el.remove(); if(!resolved) res(false); });
            modal.show();
        });
    }

    // Alerta estilizado (modal centralizado, 1 botão). Retorna Promise (resolve ao fechar).
    function alert(opts){
        if(typeof opts === 'string') opts = { message: opts };
        opts = opts || {};
        return new Promise(res=>{
            if(!window.bootstrap){ window.alert(opts.message || ''); res(); return; }
            const variant = opts.variant || 'primary';
            const icon = opts.icon || (variant==='danger'?'bi-x-circle-fill'
                : variant==='success'?'bi-check-circle-fill'
                : variant==='warning'?'bi-exclamation-triangle-fill':'bi-info-circle-fill');
            const el = document.createElement('div');
            el.className = 'modal fade'; el.tabIndex = -1;
            el.innerHTML =
              '<div class="modal-dialog modal-dialog-centered modal-sm"><div class="modal-content">'+
                '<div class="modal-body text-center p-4">'+
                  '<div class="ui-confirm-icon '+variant+'"><i class="bi '+icon+'"></i></div>'+
                  (opts.title?'<h6 class="mt-3 mb-1">'+opts.title+'</h6>':'')+
                  '<div class="text-muted small mb-3 mt-2">'+(opts.message||'')+'</div>'+
                  '<button class="btn btn-'+variant+' btn-sm px-4" data-x="1">'+(opts.okText||'OK')+'</button>'+
                '</div></div></div>';
            document.body.appendChild(el);
            const modal = new bootstrap.Modal(el);
            el.addEventListener('click', e=>{ if(e.target.closest('[data-x]')) modal.hide(); });
            el.addEventListener('hidden.bs.modal', ()=>{ el.remove(); res(); });
            modal.show();
        });
    }

    window.UI = { toast, confirm, alert };
})();
