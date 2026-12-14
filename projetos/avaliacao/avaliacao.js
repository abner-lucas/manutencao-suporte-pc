/*
 * avaliacao.js · página de avaliação dos projetos (uso do docente)
 * Lê as planilhas com SheetJS, roda AuditoriaBenchmark e guarda os ajustes manuais no navegador.
 */
(function () {
    'use strict';
    var A = window.AuditoriaBenchmark, el = window.Comum.el;
    var $ = function (s) { return document.querySelector(s); };
    var CHAVE = 'msc:avaliacao:benchmark';
    var turma = [], atual = -1;
    var ajustes = ler();

    function ler() { try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (e) { return {}; } }
    function gravar() { try { localStorage.setItem(CHAVE, JSON.stringify(ajustes)); } catch (e) {} }
    function aj(arq) { return ajustes[arq] || (ajustes[arq] = { notas: {}, obs: '', revisado: false }); }
    function br(x, c) { return Number(x).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }); }
    function nota(a) { return A.total(a.criterios, (ajustes[a.arquivo] || {}).notas); }
    function alertas(a) { return a.criterios.filter(function (c) { return c.alerta; }).length; }

    /* ---------- rubrica ---------- */
    (function () {
        var vazia = A.auditar({ arquivo: '', abas: [], cel: function () {}, formula: function () {}, log: [] });
        var partes = {};
        vazia.criterios.forEach(function (c) { (partes[c.parte] = partes[c.parte] || []).push(c); });
        Object.keys(partes).forEach(function (p) {
            var soma = partes[p].reduce(function (s, c) { return s + c.max; }, 0);
            $('#av-rubrica').appendChild(el('div', { classe: 'av-rub' }, [
                el('h4', {}, [p + ' ', el('span', { texto: br(soma, 1) })]),
                el('ul', {}, partes[p].map(function (c) { return el('li', {}, [c.titulo, el('b', { texto: br(c.max, 1) })]); }))
            ]));
        });
    })();

    /* ---------- leitura dos arquivos ---------- */
    function planilha(wb, nome) {
        function cel(aba, ref) { var s = wb.Sheets[aba], c = s && s[ref]; return c ? c.v : undefined; }
        function formula(aba, ref) { var s = wb.Sheets[aba], c = s && s[ref]; return c && c.f; }
        var log = [], umaColuna = false;
        for (var r = 2; r <= 2000; r++) {
            var a = cel('Log CPU', 'A' + r);
            if (a === undefined || a === '') continue;
            if (typeof a === 'string' && a.indexOf(';') !== -1) {   // colou sem separar colunas
                umaColuna = true;
                var p = a.replace(/"/g, '').split(';');
                log.push([A.num(p[0]), A.num(p[1])]);
            } else log.push([A.num(a), A.num(cel('Log CPU', 'B' + r))]);
        }
        return { arquivo: nome, abas: wb.SheetNames, cel: cel, formula: formula, log: log, logUmaColuna: umaColuna };
    }

    function carregar(arquivos) {
        var lista = Array.prototype.filter.call(arquivos, function (f) { return /\.xlsx$/i.test(f.name); });
        if (!lista.length) { $('#av-status').textContent = 'Nenhum .xlsx entre os arquivos soltos.'; return; }
        if (!window.XLSX) { $('#av-status').textContent = 'O leitor de planilhas não carregou. Confira a internet e recarregue a página.'; return; }
        $('#av-status').textContent = 'Lendo ' + lista.length + ' arquivo(s)...';
        Promise.all(lista.map(function (f) {
            return f.arrayBuffer().then(function (buf) {
                try { return A.auditar(planilha(XLSX.read(buf, { type: 'array', cellFormula: true }), f.name)); }
                catch (e) { return { erro: f.name + ': ' + e.message }; }
            });
        })).then(function (res) {
            var erros = res.filter(function (r) { return r.erro; });
            res.filter(function (r) { return !r.erro; }).forEach(function (r) {
                turma = turma.filter(function (t) { return t.arquivo !== r.arquivo; });   // reenvio substitui
                turma.push(r);
            });
            turma.sort(function (a, b) { return a.aluno.localeCompare(b.aluno, 'pt-BR'); });
            A.cruzar(turma);
            $('#av-status').textContent = turma.length + ' planilha(s) auditada(s)' + (erros.length ? ' · não consegui ler: ' + erros.map(function (e) { return e.erro; }).join('; ') : '');
            desenhar();
            document.getElementById('turma').scrollIntoView({ behavior: 'smooth' });
        });
    }

    var solta = $('#av-solta');
    $('#av-arquivos').addEventListener('change', function (e) { carregar(e.target.files); e.target.value = ''; });
    ['dragenter', 'dragover'].forEach(function (t) { solta.addEventListener(t, function (e) { e.preventDefault(); solta.classList.add('sobre'); }); });
    ['dragleave', 'drop'].forEach(function (t) { solta.addEventListener(t, function () { solta.classList.remove('sobre'); }); });
    solta.addEventListener('drop', function (e) { e.preventDefault(); carregar(e.dataTransfer.files); });

    /* ---------- tabela da turma ---------- */
    function desenhar() {
        var tb = $('#av-linhas');
        tb.textContent = '';
        if (!turma.length) { tb.appendChild(el('tr', { classe: 'av-vazio' }, [el('td', { colspan: '6', texto: 'Nenhuma planilha carregada.' })])); }
        turma.forEach(function (a, i) {
            var f = nota(a), auto = A.total(a.criterios), info = ajustes[a.arquivo] || {}, n = alertas(a);
            var tr = el('tr', { tabindex: '0', 'data-i': String(i) }, [
                el('th', { scope: 'row' }, [a.aluno, a.turma ? el('small', { texto: a.turma }) : null]),
                el('td', { classe: 'av-arq', texto: a.arquivo }),
                el('td', { classe: 'n', texto: br(auto, 2) }),
                el('td', { classe: 'n av-final' + (f !== auto ? ' mudou' : ''), texto: br(f, 1) }),
                el('td', {}, [n ? el('span', { classe: 'av-alerta', texto: n + (n > 1 ? ' alertas' : ' alerta') }) : el('span', { classe: 'av-ok', texto: 'nenhum' })]),
                el('td', {}, [el('span', { classe: 'av-sit' + (info.revisado ? ' rev' : ''), texto: info.revisado ? 'revisado' : 'a revisar' })])
            ]);
            tr.addEventListener('click', function () { abrir(i); });
            tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') abrir(i); });
            tb.appendChild(tr);
        });
        var finais = turma.map(nota), rev = turma.filter(function (a) { return (ajustes[a.arquivo] || {}).revisado; }).length;
        var res = $('#av-resumo');
        res.hidden = !turma.length;
        res.textContent = '';
        if (turma.length) [
            ['planilhas', turma.length],
            ['média final', br(finais.reduce(function (s, x) { return s + x; }, 0) / finais.length, 1)],
            ['revisadas', rev + ' de ' + turma.length],
            ['com alerta de cópia', turma.filter(function (a) { return a.criterios.some(function (c) { return c.id === 'original' && c.alerta; }); }).length]
        ].forEach(function (k) { res.appendChild(el('div', {}, [el('b', { texto: String(k[1]) }), el('span', { texto: k[0] })])); });
        ['#av-csv', '#av-backup'].forEach(function (s) { $(s).disabled = !turma.length; });
    }

    /* ---------- detalhe de um aluno ---------- */
    var dlg = $('#av-detalhe');
    function abrir(i) {
        atual = i;
        var a = turma[i], info = aj(a.arquivo);
        $('#av-det-arq').textContent = a.arquivo;
        $('#av-det-nome').textContent = a.aluno;
        $('#av-det-aviso').hidden = !a.avisoAbas;
        $('#av-det-aviso').textContent = a.avisoAbas;
        $('#av-det-obs').value = info.obs || '';
        $('#av-det-rev').checked = !!info.revisado;
        var corpo = $('#av-det-corpo'), parte = '';
        corpo.textContent = '';
        a.criterios.forEach(function (c) {
            if (c.parte !== parte) { parte = c.parte; corpo.appendChild(el('h4', { classe: 'av-det-parte', texto: parte })); }
            var campo = el('input', { type: 'number', min: '0', max: String(c.max), step: '0.05', inputmode: 'decimal', 'aria-label': 'Nota ajustada: ' + c.titulo });
            campo.value = info.notas[c.id] !== undefined ? info.notas[c.id] : '';
            campo.placeholder = br(c.auto, 2);
            campo.addEventListener('input', function () {
                var v = campo.value === '' ? undefined : Math.max(0, Math.min(c.max, parseFloat(campo.value)));
                if (v === undefined || isNaN(v)) delete info.notas[c.id]; else info.notas[c.id] = v;
                linha.classList.toggle('ajustado', info.notas[c.id] !== undefined);
                gravar(); placar();
            });
            var linha = el('div', { classe: 'av-crit' + (c.alerta ? ' tem-alerta' : '') + (info.notas[c.id] !== undefined ? ' ajustado' : '') }, [
                el('div', { classe: 'av-crit-txt' }, [
                    el('b', { texto: c.titulo }),
                    el('span', { classe: 'av-evid', texto: c.evidencia }),
                    c.alerta ? el('span', { classe: 'av-crit-alerta', texto: c.alerta }) : null
                ]),
                el('div', { classe: 'av-crit-nota' }, [
                    el('span', { classe: 'av-auto', title: 'nota automática', texto: br(c.auto, 2) }),
                    campo,
                    el('span', { classe: 'av-max', texto: '/ ' + br(c.max, 1) })
                ])
            ]);
            corpo.appendChild(linha);
        });
        placar();
        if (!dlg.open) dlg.showModal();
    }
    function placar() {
        var a = turma[atual];
        $('#av-det-final').textContent = br(nota(a), 1);
        $('#av-det-auto').textContent = 'automática ' + br(A.total(a.criterios), 2);
        desenhar();
    }
    $('#av-det-obs').addEventListener('input', function (e) { aj(turma[atual].arquivo).obs = e.target.value; gravar(); });
    $('#av-det-rev').addEventListener('change', function (e) { aj(turma[atual].arquivo).revisado = e.target.checked; gravar(); desenhar(); });
    $('#av-det-zerar').addEventListener('click', function () { aj(turma[atual].arquivo).notas = {}; gravar(); abrir(atual); });
    $('#av-det-ant').addEventListener('click', function () { if (atual > 0) abrir(atual - 1); });
    $('#av-det-prox').addEventListener('click', function () {
        aj(turma[atual].arquivo).revisado = true; gravar();
        if (atual < turma.length - 1) abrir(atual + 1); else { dlg.close(); desenhar(); }
    });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });

    /* ---------- exportar e guardar ---------- */
    function baixar(nome, tipo, conteudo) {
        var a = el('a', { href: URL.createObjectURL(new Blob([conteudo], { type: tipo })), download: nome });
        document.body.appendChild(a); a.click(); a.remove();
    }
    function csvCampo(s) {
        s = String(s == null ? '' : s);
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // texto do aluno não vira fórmula no Excel
        return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    $('#av-csv').addEventListener('click', function () {
        var ids = turma.length ? turma[0].criterios.map(function (c) { return c.id; }) : [];
        var linhas = [['Aluno', 'Turma', 'Arquivo', 'Nota automática', 'Nota final', 'Revisado', 'Observação'].concat(ids).join(';')];
        turma.forEach(function (a) {
            var info = ajustes[a.arquivo] || { notas: {} };
            linhas.push([a.aluno, a.turma, a.arquivo, br(A.total(a.criterios), 2), br(nota(a), 1), info.revisado ? 'sim' : 'não', info.obs || '']
                .concat(a.criterios.map(function (c) { return br(info.notas && info.notas[c.id] !== undefined ? info.notas[c.id] : c.auto, 2); }))
                .map(csvCampo).join(';'));
        });
        baixar('notas_laboratorio_benchmark.csv', 'text/csv;charset=utf-8', '﻿' + linhas.join('\r\n'));
    });
    $('#av-backup').addEventListener('click', function () {
        baixar('ajustes_laboratorio_benchmark.json', 'application/json', JSON.stringify(ajustes, null, 1));
    });
    $('#av-restaurar').addEventListener('change', function (e) {
        var f = e.target.files[0]; if (!f) return;
        f.text().then(function (t) {
            try { var dados = JSON.parse(t); Object.keys(dados).forEach(function (k) { ajustes[k] = dados[k]; }); gravar(); desenhar(); $('#av-status').textContent = 'Ajustes restaurados.'; }
            catch (err) { $('#av-status').textContent = 'Arquivo de ajustes inválido.'; }
        });
        e.target.value = '';
    });
    $('#av-limpar').addEventListener('click', function () {
        if (!confirm('Apagar todos os ajustes manuais deste navegador?')) return;
        ajustes = {}; gravar(); desenhar();
    });
})();
