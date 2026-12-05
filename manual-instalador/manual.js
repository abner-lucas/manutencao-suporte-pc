/*
 * manual.js · Manual do Instalador Técnico
 * Ficha da equipe (logica.js › fichaVM), conferência antes da entrega,
 * botões copiar, divisores de setores e siglas com balão.
 */
(function () {
    'use strict';
    var L = window.Logica, C = window.Comum, el = C.el;
    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
    function ler(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function gravar(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

    /* ---------- ficha da equipe ---------- */
    var form = $('#ficha-form'), campo = $('#ficha-mats'), erro = $('#ficha-erro'), cartao = $('#ficha-cartao');
    function aplicar(f) {
        var vals = { codigo: f.codigo, vm: f.vm, pc: f.pc, disco: String(f.discoGB) };
        $$('[data-ficha]').forEach(function (n) { n.textContent = vals[n.dataset.ficha]; });
        $('#ficha-mats-txt').textContent = 'matrículas: ' + f.matriculas.join(' · ');
    }
    form.addEventListener('submit', function (e) {
        e.preventDefault();
        var f = L.fichaVM(campo.value);
        if (!f) { erro.textContent = 'Digite pelo menos uma matrícula (só números, 4 dígitos ou mais).'; return; }
        erro.textContent = '';
        aplicar(f);
        gravar('msc:manual-mats', campo.value);
        cartao.classList.remove('gerada'); void cartao.offsetWidth; cartao.classList.add('gerada');
    });
    var salvas = ler('msc:manual-mats');
    if (salvas && L.fichaVM(salvas)) { campo.value = salvas; aplicar(L.fichaVM(salvas)); }

    /* ---------- conferência antes de exportar ---------- */
    var caixas = $$('#confere input'), placar = $('#confere-placar');
    var marcadas = (ler('msc:manual-confere') || '').split(',');
    function contar() {
        var ok = caixas.filter(function (c) { return c.checked; });
        placar.textContent = ok.length + ' de ' + caixas.length + ' conferidos' + (ok.length === caixas.length ? ' · pode exportar' : '');
        gravar('msc:manual-confere', ok.map(function (c) { return c.dataset.id; }).join(','));
    }
    caixas.forEach(function (c) { c.checked = marcadas.indexOf(c.dataset.id) !== -1; c.addEventListener('change', contar); });
    contar();

    /* ---------- copiar comando ---------- */
    $$('.copiar').forEach(function (b) {
        b.addEventListener('click', function () {
            var txt = $('code', b.closest('.term')).textContent;
            var feito = function () { b.textContent = 'copiado'; b.classList.add('ok'); setTimeout(function () { b.textContent = 'copiar'; b.classList.remove('ok'); }, 1600); };
            if (navigator.clipboard) navigator.clipboard.writeText(txt).then(feito, function () {});
        });
    });

    /* ---------- divisores: setores gravados ao aparecer ---------- */
    $$('.mi-div').forEach(function (d) { $$('i', d).forEach(function (i, k) { i.style.setProperty('--k', k); }); });
    C.aoVer($$('.mi-div'), function (d) { d.classList.add('gravado'); });

    /* ---------- siglas: glossário + balão em todas as ocorrências ---------- */
    var gl = $('#glossario');
    [['sigla', 'Siglas'], ['termo', 'Termos']].forEach(function (t) {
        gl.appendChild(el('h3', { texto: t[1] }));
        L.SIGLAS_MANUAL.filter(function (s) { return s.tipo === t[0]; }).forEach(function (s) {
            gl.appendChild(el('div', {}, [el('dt', { texto: s.sigla }), el('dd', { texto: s.def })]));
        });
    });
    // shortcut: cópia do balão de siglas do lab.js; se surgir uma terceira página, mover para comum.js
    var dica = el('div', { classe: 'dica', role: 'tooltip', id: 'dica-sigla' });
    document.body.appendChild(dica);
    var PULAR = 'pre, script, style, abbr, button, summary .cap-n, .glossario, .cabeca-n, .fase-n, kbd, code, .alvo, .tela-txt, [data-ficha], .camadas, .ficha-cartao, .term, .saida, .tela, .arquivo-iso, h1, h2, label';
    $$('main > section').forEach(function (sec) {
        var walker = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT, {
            acceptNode: function (n) {
                if (!n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
                return n.parentElement.closest(PULAR) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
            }
        });
        var nos = [];
        while (walker.nextNode()) nos.push(walker.currentNode);
        nos.forEach(function (no) {
            while (no) {
                var s = L.encontrarSiglas(no.nodeValue, null, L.SIGLAS_MANUAL)[0];
                if (!s) return;
                var m = new RegExp(s.fonte, 'u').exec(no.nodeValue);
                var depois = no.splitText(m.index);
                var resto = depois.splitText(m[0].length);
                var ab = el('abbr', { classe: 'sigla', tabindex: '0', 'data-sigla': s.sigla, 'aria-describedby': 'dica-sigla' });
                ab.textContent = depois.nodeValue;
                depois.parentNode.replaceChild(ab, depois);
                no = resto;
            }
        });
    });
    var aberta = null;
    function mostrar(ab) {
        var s = L.SIGLAS_MANUAL.filter(function (x) { return x.sigla === ab.dataset.sigla; })[0];
        if (!s) return;
        dica.textContent = '';
        dica.appendChild(el('b', { texto: s.sigla }));
        dica.appendChild(document.createTextNode(s.def));
        dica.classList.add('on');
        var r = ab.getBoundingClientRect(), d = dica.getBoundingClientRect();
        var x = Math.min(Math.max(12, r.left + r.width / 2 - d.width / 2), innerWidth - d.width - 12);
        var y = r.top - d.height - 8;
        if (y < 8) y = r.bottom + 8;
        dica.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
        aberta = ab;
    }
    function esconder() { dica.classList.remove('on'); aberta = null; }
    document.addEventListener('mouseover', function (e) { var ab = e.target.closest && e.target.closest('abbr.sigla'); if (ab) mostrar(ab); });
    document.addEventListener('mouseout', function (e) { if (e.target.closest && e.target.closest('abbr.sigla')) esconder(); });
    document.addEventListener('focusin', function (e) { if (e.target.matches && e.target.matches('abbr.sigla')) mostrar(e.target); });
    document.addEventListener('focusout', function (e) { if (e.target.matches && e.target.matches('abbr.sigla')) esconder(); });
    document.addEventListener('click', function (e) {
        var ab = e.target.closest && e.target.closest('abbr.sigla');
        if (ab) { if (aberta === ab) esconder(); else mostrar(ab); } else if (aberta) esconder();
    });
    addEventListener('scroll', function () { if (aberta) esconder(); }, { passive: true });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') esconder(); });
})();
