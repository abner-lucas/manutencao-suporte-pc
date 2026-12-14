/*
 * auditoria-benchmark.js · auditoria automática do registro_benchmark.xlsx
 * Lógica pura (sem DOM): recebe uma planilha já lida e devolve critérios com nota.
 * Navegador: window.AuditoriaBenchmark · Node: require('./auditoria-benchmark.js')
 *
 * Planilha esperada (adaptador em avaliacao.js):
 *   { arquivo, abas: [...], cel(aba, ref) -> valor, formula(aba, ref) -> texto|undefined,
 *     log: [[segundo, mhz], ...], logUmaColuna: bool }
 */
(function (raiz, fabrica) {
    if (typeof module === 'object' && module.exports) module.exports = fabrica();
    else raiz.AuditoriaBenchmark = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /* ---------- utilidades ---------- */
    function num(x) {
        if (typeof x === 'number') return isFinite(x) ? x : NaN;
        if (typeof x !== 'string') return NaN;
        var t = x.trim().replace(/\s/g, '');
        if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '');   // 40.000,5
        t = t.replace(',', '.');
        return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN;
    }
    function vazio(x) { return x === undefined || x === null || String(x).trim() === ''; }
    function mediana(v) {
        var s = v.filter(function (x) { return !isNaN(x); }).sort(function (a, b) { return a - b; });
        if (!s.length) return NaN;
        var m = s.length >> 1;
        return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
    }
    function media(v) { return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : NaN; }
    function arred(x) { return Math.round(x * 100) / 100; }
    function fmt(x, casas) { return isNaN(x) ? '—' : x.toLocaleString('pt-BR', { maximumFractionDigits: casas === undefined ? 2 : casas }); }
    function pct(x) { return isNaN(x) ? '—' : (x > 0 ? '+' : '') + fmt(x * 100, 1) + '%'; }
    function semAcento(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

    /* ---------- o que cada linha da aba Medicoes pede ---------- */
    var LINHAS = [
        { l: 6, nome: 'JetStream 3', rodadas: 3, min: 5, max: 1000 },
        { l: 8, nome: '7-Zip todos os threads', rodadas: 3, min: 500, max: 500000 },
        { l: 9, nome: '7-Zip 1 thread', rodadas: 3, min: 200, max: 40000 },
        { l: 10, nome: '7-Zip 2 threads', rodadas: 3, min: 300, max: 80000 },
        { l: 11, nome: '7-Zip 4 threads', rodadas: 3, min: 500, max: 160000 },
        { l: 12, nome: '7-Zip R/U', rodadas: 3, min: 200, max: 40000 },
        { l: 14, nome: 'Speedometer navegador 1', rodadas: 3, min: 0.5, max: 100 },
        { l: 15, nome: 'Speedometer navegador 2', rodadas: 3, min: 0.5, max: 100 },
        { l: 16, nome: 'MotionMark', rodadas: 3, min: 5, max: 20000 },
        { l: 17, nome: 'Taxa de atualização (Hz)', rodadas: 1, min: 24, max: 500 },
        { l: 19, nome: 'd1 leitura sequencial', rodadas: 3, min: 5, max: 30000 },
        { l: 20, nome: 'd2 escrita sequencial', rodadas: 1, min: 5, max: 30000 },
        { l: 21, nome: 'd3 IOPS', rodadas: 3, min: 50, max: 3000000 },
        { l: 22, nome: 'd3 latência média', rodadas: 3, min: 0.001, max: 500 },
        { l: 23, nome: 'd3 latência 99%', rodadas: 3, min: 0.001, max: 5000 },
        { l: 24, nome: 'd4 IOPS fila 32', rodadas: 3, min: 50, max: 10000000 },
        { l: 25, nome: 'd5 leitura sem -Sh', rodadas: 3, min: 5, max: 30000 }
    ];
    var FICHA = ['B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10', 'B11', 'B12', 'B13', 'B14', 'B15', 'B16', 'B17', 'B18', 'B19', 'B20'];
    var FORMULAS = [['Medicoes', 'G6'], ['Medicoes', 'G8'], ['Medicoes', 'G9'], ['Medicoes', 'G10'], ['Medicoes', 'G11'], ['Medicoes', 'G12'],
        ['Medicoes', 'G14'], ['Medicoes', 'G15'], ['Medicoes', 'G16'], ['Medicoes', 'G17'], ['Medicoes', 'G19'], ['Medicoes', 'G20'],
        ['Medicoes', 'G21'], ['Medicoes', 'G22'], ['Medicoes', 'G23'], ['Medicoes', 'G24'], ['Medicoes', 'G25'],
        ['Medicoes', 'G28'], ['Medicoes', 'G29'], ['Medicoes', 'G30'], ['Medicoes', 'G31'], ['Medicoes', 'G33'],
        ['Medicoes', 'G35'], ['Medicoes', 'G36'], ['Medicoes', 'G37'],
        ['Experimento', 'E10'], ['Experimento', 'E11'], ['Experimento', 'B13']];
    var FORMATOS = ['Estável', 'Pico e queda', 'Dente de serra', 'Abaixo da base'];
    var CONCLUSOES = ['Confirmada', 'Derrubada', 'Inconclusiva'];

    /* hipóteses: o que vai em B4..B7 e a regra da conclusão (d = mediana B ÷ mediana A − 1) */
    function faixa(sobe) {   // ±5%: "sobe" = Confirmada quando B é maior
        return function (d) { return d >= 0.05 ? (sobe ? 'Confirmada' : 'Derrubada') : d <= -0.05 ? (sobe ? 'Derrubada' : 'Confirmada') : 'Inconclusiva'; };
    }
    var HIPOTESES = {
        'Modo de energia muda o desempenho': { ferramenta: '7-zip', regra: faixa(true), texto: '+5% ou mais confirma; −5% ou menos derruba' },
        'Notebook perde na bateria': { ferramenta: '7-zip', regra: faixa(false), texto: '−5% ou menos confirma; +5% ou mais derruba' },
        'Segundo plano rouba desempenho': { ferramenta: '7-zip', regra: faixa(false), texto: '−5% ou menos confirma; +5% ou mais derruba' },
        'Mais threads nem sempre rendem': { ferramenta: '7-zip', regra: function (d) { return d < 0.5 ? 'Confirmada' : 'Derrubada'; }, texto: 'menos de +50% confirma; +50% ou mais derruba' },
        'O pendrive é o gargalo': { ferramenta: 'diskspd', regra: faixa(false), texto: '−5% ou menos confirma; +5% ou mais derruba' },
        'A primeira medição engana': { ferramenta: '7-zip', regra: function (d) { return Math.abs(d) >= 0.05 ? 'Confirmada' : 'Derrubada'; }, texto: 'diferença de 5% ou mais confirma; menor derruba' }
    };

    /* ---------- curva da CPU ----------
     * "planilha": a mesma regra de Medicoes!G33 (média móvel de ±7 linhas, que no fim da carga mistura o resfriamento).
     * "real": a média móvel só com segundos de dentro da janela, sem esse efeito de borda.
     * O aluno escolhe olhando a sugestão de G33, então as duas leituras valem ponto. */
    function movel(v, i, ini, fim) { return media(v.slice(Math.max(ini, i - 7), Math.min(fim, i + 8))); }
    function curva(log, baseGHz) {
        var mhz = log.map(function (r) { return r[1]; }), n = mhz.length;
        var idx = function (a, b) { return log.map(function (r, i) { return r[0] >= a && r[0] < b ? i : -1; }).filter(function (i) { return i >= 0; }); };
        var iCarga = idx(60, 360), iLonga = idx(180, 360), iRep = idx(0, 60);
        var sob = media(iLonga.map(function (i) { return mhz[i]; }));
        function leitura(dentro) {
            var ini = dentro && iCarga.length ? iCarga[0] : 0, fim = dentro && iCarga.length ? iCarga[iCarga.length - 1] + 1 : n;
            var carga = iCarga.map(function (i) { return movel(mhz, i, ini, fim); });
            var longa = iLonga.map(function (i) { return movel(mhz, i, ini, fim); });
            var pico = carga.length ? Math.max.apply(null, carga) : NaN, queda = 1 - sob / pico;
            var serra = longa.length ? (Math.max.apply(null, longa) - Math.min.apply(null, longa)) / Math.max.apply(null, longa) : 0;
            var formato = isNaN(sob) || isNaN(baseGHz) ? '' :
                sob < baseGHz * 1000 * 0.97 ? 'Abaixo da base' : serra > 0.15 ? 'Dente de serra' : queda >= 0.1 ? 'Pico e queda' : 'Estável';
            return { pico: pico, queda: queda, formato: formato };
        }
        var real = leitura(true), planilha = leitura(false);
        return { repouso: media(iRep.map(function (i) { return mhz[i]; })), sob: sob, pico: real.pico, queda: real.queda,
            formato: real.formato, formatoPlanilha: planilha.formato,
            ultimo: n ? Math.max.apply(null, log.map(function (r) { return r[0]; })) : 0 };
    }

    /* impressões digitais para achar cópias entre arquivos da turma */
    function digital(lista) {
        var s = lista.join('|'), h = 2166136261;
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (h >>> 0).toString(36);
    }

    /* ---------- auditoria de um arquivo ---------- */
    function auditar(p) {
        var C = [];   // critérios
        function crit(id, parte, titulo, max, nota, evid, alerta) {
            C.push({ id: id, parte: parte, titulo: titulo, max: max, auto: arred(Math.max(0, Math.min(max, nota))), evidencia: evid, alerta: alerta || '' });
        }
        var cel = p.cel, M = function (r) { return cel('Medicoes', r); };
        var faltaAba = ['Ficha', 'Medicoes', 'Experimento', 'Log CPU'].filter(function (a) { return p.abas.indexOf(a) === -1; });

        /* Abertura · Ficha (1,0) */
        var preenchidos = FICHA.filter(function (r) { return !vazio(cel('Ficha', r)); });
        crit('ficha', 'Abertura', 'Ficha técnica preenchida', 0.6, 0.6 * preenchidos.length / FICHA.length,
            preenchidos.length + ' de ' + FICHA.length + ' campos (B4 a B20)',
            preenchidos.length < FICHA.length ? 'faltam: ' + FICHA.filter(function (r) { return preenchidos.indexOf(r) === -1; }).join(', ') : '');

        var nucleos = num(cel('Ficha', 'B9')), threads = num(cel('Ficha', 'B10')), base = num(cel('Ficha', 'B11'));
        var ram = num(cel('Ficha', 'B13')), vram = num(cel('Ficha', 'B14'));
        var testes = [
            ['threads ≥ núcleos', threads >= nucleos],
            ['velocidade base entre 0,4 e 6 GHz', base >= 0.4 && base <= 6],
            ['RAM entre 1 e 256 GB', ram >= 1 && ram <= 256],
            ['velocidade da RAM entre 600 e 12000 MT/s', vram >= 600 && vram <= 12000],
            ['slots no formato "1 de 2"', /\d+\s*de\s*\d+/i.test(String(cel('Ficha', 'B15') || ''))]
        ];
        var okF = testes.filter(function (t) { return t[1]; });
        crit('coerencia', 'Abertura', 'Ficha coerente', 0.4, 0.4 * okF.length / testes.length,
            okF.length + ' de ' + testes.length + ' conferências',
            testes.filter(function (t) { return !t[1]; }).map(function (t) { return t[0]; }).join(' · '));

        /* Parte A · Medições (4,0) */
        var exigidas = 0, feitas = 0, comTexto = [], meds = {}, faltando = [];
        LINHAS.forEach(function (L) {
            var vals = ['D', 'E', 'F'].map(function (c) { return num(M(c + L.l)); });
            ['D', 'E', 'F'].forEach(function (c) { var v = M(c + L.l); if (!vazio(v) && isNaN(num(v))) comTexto.push(c + L.l); });
            var n = vals.filter(function (v) { return !isNaN(v); }).length;
            exigidas += L.rodadas; feitas += Math.min(n, L.rodadas);
            if (n < L.rodadas) faltando.push(L.nome);
            meds[L.l] = { vals: vals, med: mediana(vals), n: n };
        });
        crit('medicoes', 'Parte A', 'Medições registradas (estações 1 a 4)', 2, 2 * feitas / exigidas,
            feitas + ' de ' + exigidas + ' células numéricas',
            [faltando.length ? 'incompletas: ' + faltando.join(', ') : '', comTexto.length ? 'texto em vez de número em ' + comTexto.join(', ') : ''].filter(Boolean).join(' · '));

        var md = function (l) { return meds[l].med; };
        var plaus = [];
        LINHAS.forEach(function (L) { if (!isNaN(md(L.l))) plaus.push([L.nome + ' fora da faixa esperada (' + fmt(md(L.l)) + ')', md(L.l) >= L.min && md(L.l) <= L.max]); });
        if (!isNaN(md(9)) && !isNaN(md(11))) plaus.push(['7-Zip: 4 threads menor que 1 thread', md(11) >= md(9) * 0.9]);
        if (!isNaN(md(9)) && !isNaN(md(8))) plaus.push(['7-Zip: todos os threads menor que 1 thread', md(8) >= md(9) * 0.9]);
        if (!isNaN(md(22)) && !isNaN(md(23))) plaus.push(['latência 99% menor que a média', md(23) >= md(22)]);
        if (!isNaN(md(21)) && !isNaN(md(24))) plaus.push(['d4 (fila 32) com menos IOPS que d3', md(24) >= md(21) * 0.8]);
        var okP = plaus.filter(function (t) { return t[1]; });
        crit('plausivel', 'Parte A', 'Valores plausíveis e relações entre testes', 1, plaus.length ? okP.length / plaus.length : 0,
            plaus.length ? okP.length + ' de ' + plaus.length + ' conferências' : 'sem medições',
            plaus.filter(function (t) { return !t[1]; }).map(function (t) { return t[0]; }).join(' · '));

        var triplas = LINHAS.filter(function (L) { return L.rodadas === 3 && meds[L.l].n === 3; });
        var dispersas = triplas.filter(function (L) { var v = meds[L.l].vals; return (Math.max.apply(null, v) - Math.min.apply(null, v)) / Math.abs(meds[L.l].med) > 0.2; });
        crit('rodadas', 'Parte A', 'Três rodadas consistentes (variação ≤ 20%)', 1,
            triplas.length ? (triplas.length - dispersas.length) / triplas.length : 0,
            (triplas.length - dispersas.length) + ' de ' + triplas.length + ' testes com 3 rodadas',
            dispersas.length ? 'variação alta: ' + dispersas.map(function (L) { return L.nome; }).join(', ') : '');

        /* Parte B · Estação 5 e experimento (3,0) */
        var log = p.log.filter(function (r) { return !isNaN(r[0]) && !isNaN(r[1]); });
        var cv = curva(log, base);
        var notaLog = p.logUmaColuna ? 0.3 : cv.ultimo >= 470 && log.length >= 400 ? 0.8 : cv.ultimo >= 360 ? 0.5 : log.length ? 0.3 : 0;
        crit('log', 'Parte B', 'Log da CPU colado (0 a 480 s)', 0.8, notaLog,
            log.length + ' linhas · até ' + fmt(cv.ultimo, 0) + ' s' + (isNaN(cv.sob) ? '' : ' · repouso ' + fmt(cv.repouso, 0) + ' MHz · carga ' + fmt(cv.sob, 0) + ' MHz'),
            p.logUmaColuna ? 'log colado numa coluna só (não separou por ponto e vírgula)' : log.length && cv.ultimo < 470 ? 'log curto: o teste não foi até o fim' : !log.length ? 'aba Log CPU vazia' : '');

        var escolhido = String(M('G32') || '').trim();
        var aceitos = [cv.formato, cv.formatoPlanilha].filter(Boolean);
        var notaForm = FORMATOS.indexOf(escolhido) === -1 ? 0 : !aceitos.length || aceitos.indexOf(escolhido) !== -1 ? 0.4 : 0.2;
        crit('formato', 'Parte B', 'Formato da curva identificado', 0.4, notaForm,
            'escolhido: ' + (escolhido || '—') + ' · pelo log: ' + (cv.formato || '—') + (cv.formatoPlanilha && cv.formatoPlanilha !== cv.formato ? ' · sugestão da planilha (G33): ' + cv.formatoPlanilha : ''),
            !escolhido ? 'G32 sem escolha' : aceitos.length && aceitos.indexOf(escolhido) === -1 ? 'diferente do log e da sugestão: confira o gráfico' : '');

        var hip = String(cel('Experimento', 'B3') || '').trim(), H = HIPOTESES[hip];
        var cfg = ['B4', 'B5', 'B6', 'B7'].filter(function (r) { return !vazio(cel('Experimento', r)); }).length;
        var ferramentaOk = H && new RegExp(H.ferramenta.replace('-', '.?'), 'i').test(String(cel('Experimento', 'B4') || ''));
        crit('hipotese', 'Parte B', 'Hipótese escolhida e condições descritas', 0.5, (H ? 0.2 : 0) + 0.3 * cfg / 4 - (H && cfg && !ferramentaOk ? 0.1 : 0),
            (hip || 'sem hipótese') + ' · ' + cfg + ' de 4 campos (B4 a B7)',
            !H ? 'B3 sem hipótese da lista' : !ferramentaOk ? 'ferramenta em B4 não bate com a hipótese' : '');

        var A = ['B10', 'C10', 'D10'].map(function (r) { return num(cel('Experimento', r)); });
        var B = ['B11', 'C11', 'D11'].map(function (r) { return num(cel('Experimento', r)); });
        var nExp = A.concat(B).filter(function (v) { return !isNaN(v); }).length;
        crit('exp-rodadas', 'Parte B', 'Seis rodadas do experimento', 0.4, 0.4 * nExp / 6, nExp + ' de 6 valores', nExp < 6 ? 'faltam rodadas' : '');

        var d = mediana(B) / mediana(A) - 1, conc = String(cel('Experimento', 'B14') || '').trim();
        var esperada = H && !isNaN(d) ? H.regra(d) : '';
        crit('conclusao', 'Parte B', 'Conclusão segue a regra da hipótese', 0.6,
            !conc || CONCLUSOES.indexOf(conc) === -1 ? 0 : !esperada ? 0.3 : conc === esperada ? 0.6 : 0.15,
            'diferença ' + pct(d) + ' · escreveu: ' + (conc || '—') + ' · regra: ' + (esperada || '—') + (H ? ' (' + H.texto + ')' : ''),
            conc && esperada && conc !== esperada ? 'conclusão diferente da regra' : !conc ? 'B14 sem conclusão' : '');

        var just = String(cel('Experimento', 'B15') || '').trim(), numeros = (just.match(/\d+([.,]\d+)?/g) || []).length;
        crit('justificativa', 'Parte B', 'Justificativa com os números', 0.3, !just ? 0 : numeros >= 2 ? 0.3 : 0.15,
            just ? '“' + just.slice(0, 160) + (just.length > 160 ? '…' : '') + '”' : 'vazia',
            just ? 'ler e conferir o texto' : 'B15 vazia');

        /* Parte C · Entrega (2,0) */
        var nomeArq = p.arquivo || '';
        var padrao = /^[A-Za-z]+_registro\.xlsx$/.test(nomeArq);
        var nomeFicha = semAcento(cel('Ficha', 'B5'));
        var bateNome = nomeFicha && semAcento(nomeArq.split('_')[0]).indexOf(nomeFicha.slice(0, 5)) !== -1;
        crit('arquivo', 'Parte C', 'Arquivo entregue no padrão SeuNome_registro.xlsx', 0.3, (padrao ? 0.2 : 0) + (bateNome ? 0.1 : 0),
            nomeArq, [padrao ? '' : 'nome fora do padrão', bateNome ? '' : 'nome do arquivo não bate com Ficha B5'].filter(Boolean).join(' · '));

        var comFormula = FORMULAS.filter(function (f) { return !!p.formula(f[0], f[1]); });
        crit('formulas', 'Parte C', 'Fórmulas da planilha preservadas', 0.4, 0.4 * comFormula.length / FORMULAS.length,
            comFormula.length + ' de ' + FORMULAS.length + ' fórmulas',
            comFormula.length < FORMULAS.length ? 'apagadas: ' + FORMULAS.filter(function (f) { return comFormula.indexOf(f) === -1; }).map(function (f) { return f[0] + '!' + f[1]; }).join(', ') : '');

        var razao = md(8) / md(9), ipc = md(12) / cv.sob;
        var ind = [
            ['razão 7-Zip (todos ÷ 1 thread) entre 1 e threads da Ficha', razao >= 1 && razao <= (isNaN(threads) ? 64 : threads) * 1.2],
            ['IPC do 7-Zip entre 0,3 e 10', ipc >= 0.3 && ipc <= 10]
        ];
        crit('indicadores', 'Parte C', 'Indicadores coerentes', 0.5, 0.25 * ind.filter(function (t) { return t[1]; }).length,
            'razão ' + fmt(razao) + ' · IPC ' + fmt(ipc),
            ind.filter(function (t) { return !t[1]; }).map(function (t) { return t[0]; }).join(' · '));

        crit('original', 'Parte C', 'Trabalho original (sem dados iguais aos de outro arquivo)', 0.8, 0.8, 'sem coincidências', '');

        // planilha sem medições nem log: os critérios de entrega não podem render pontos sozinhos
        if (!feitas && !log.length) C.forEach(function (c) {
            if (['arquivo', 'formulas', 'original'].indexOf(c.id) !== -1) { c.auto = 0; c.alerta = 'planilha sem dados'; }
        });

        return {
            arquivo: nomeArq,
            aluno: String(cel('Ficha', 'B5') || '').trim() || nomeArq.replace(/_?registro.*$/i, ''),
            turma: String(cel('Ficha', 'B4') || '').trim(),
            avisoAbas: faltaAba.length ? 'abas ausentes: ' + faltaAba.join(', ') : '',
            criterios: C,
            digitais: {
                computador: semAcento(cel('Ficha', 'B7')),
                log: log.length >= 30 ? digital(log.map(function (r) { return r[1]; })) : '',
                medicoes: feitas >= 10 ? digital(LINHAS.map(function (L) { return meds[L.l].vals.join(','); })) : ''
            }
        };
    }

    /* cruza a turma: dados idênticos entre arquivos zeram "original" e pedem conferência */
    function cruzar(lista) {
        lista.forEach(function (a) {
            var iguais = [];
            lista.forEach(function (b) {
                if (a === b) return;
                var motivos = [];
                if (a.digitais.log && a.digitais.log === b.digitais.log) motivos.push('log da CPU idêntico');
                if (a.digitais.medicoes && a.digitais.medicoes === b.digitais.medicoes) motivos.push('medições idênticas');
                if (a.digitais.computador && a.digitais.computador === b.digitais.computador) motivos.push('mesmo nome de computador');
                if (motivos.length) iguais.push(b.aluno + ' (' + motivos.join(', ') + ')');
            });
            var c = a.criterios.filter(function (x) { return x.id === 'original'; })[0];
            if (iguais.length) {
                var soPc = iguais.every(function (t) { return /\(mesmo nome de computador\)$/.test(t); });
                c.auto = soPc ? 0.4 : 0;
                c.evidencia = 'coincide com ' + iguais.join('; ');
                c.alerta = soPc ? 'mesmo computador: pode ser dupla ou máquina do laboratório, confirme' : 'possível cópia: confirme';
            }
        });
        return lista;
    }

    function total(criterios, ajustes) {
        return arred(criterios.reduce(function (s, c) {
            var a = ajustes && ajustes[c.id];
            return s + (a === undefined || a === '' || isNaN(a) ? c.auto : Math.max(0, Math.min(c.max, +a)));
        }, 0));
    }

    return { auditar: auditar, cruzar: cruzar, total: total, curva: curva, num: num, mediana: mediana, HIPOTESES: HIPOTESES, LINHAS: LINHAS };
});
