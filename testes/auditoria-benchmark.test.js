// node --test testes/
const test = require('node:test');
const assert = require('node:assert');
const A = require('../projetos/avaliacao/auditoria-benchmark.js');

const FORMULAS = ['G6', 'G8', 'G9', 'G10', 'G11', 'G12', 'G14', 'G15', 'G16', 'G17', 'G19', 'G20', 'G21', 'G22', 'G23', 'G24', 'G25', 'G28', 'G29', 'G30', 'G31', 'G33', 'G35', 'G36', 'G37'];
const BASE = { 6: 250, 8: 42000, 9: 4500, 10: 8800, 11: 16500, 12: 4300, 14: 20, 15: 18, 16: 900, 17: 60, 19: 2100, 20: 1500, 21: 9000, 22: 0.11, 23: 0.4, 24: 120000, 25: 2400 };

// planilha falsa no formato que avaliacao.js entrega à auditoria
function aluno(o) {
    o = o || {};
    const c = {
        Ficha: { B4: 'T1', B5: o.nome || 'Maria Silva', B6: 'hoje', B7: o.host || 'PC-01', B8: 'i5', B9: 6, B10: 12, B11: 2.9, B12: '12 MB', B13: 16, B14: 2666, B15: '2 de 2', B16: 'SSD', B17: 'UHD', B18: 'Win 11', B19: 'Chrome', B20: 'Edge' },
        Medicoes: { G32: o.formato || 'Pico e queda' },
        Experimento: { B3: 'Modo de energia muda o desempenho', B4: '7-Zip (7za b)', B5: 'eficiência', B6: 'desempenho', B7: 'MIPS',
            B10: 36000, C10: 36500, D10: 35800, B11: 42000, C11: 41800, D11: 42300, B14: o.conclusao || 'Confirmada', B15: 'passou de 36000 para 42000 MIPS' }
    };
    const sal = o.sal || 0;
    Object.keys(BASE).forEach(function (l) {
        const cols = l == 17 || l == 20 ? ['D'] : ['D', 'E', 'F'];
        cols.forEach(function (col, k) { c.Medicoes[col + l] = BASE[l] * (1 + (k - 1) * 0.01) + sal; });
    });
    const log = [];
    for (let s = 0; s <= 480; s++) log.push([s, s < 60 || s >= 360 ? 1500 : (o.curva ? o.curva(s) : s < 150 ? 4200 : 3600)]);
    return {
        arquivo: o.arquivo || 'MariaSilva_registro.xlsx',
        abas: ['Leia-me', 'Ficha', 'Medicoes', 'Experimento', 'Log CPU'],
        cel: function (aba, ref) { return (c[aba] || {})[ref]; },
        formula: function (aba, ref) { return o.semFormulas ? undefined : (aba === 'Medicoes' && FORMULAS.indexOf(ref) !== -1) || (aba === 'Experimento' && ['E10', 'E11', 'B13'].indexOf(ref) !== -1) ? 'X' : undefined; },
        log: o.semLog ? [] : log
    };
}

test('auditoria: entrega completa e correta soma 10', function () {
    const r = A.auditar(aluno());
    const soma = r.criterios.reduce(function (s, c) { return s + c.max; }, 0);
    assert.strictEqual(Math.round(soma * 100) / 100, 10);
    assert.strictEqual(A.total(r.criterios), 10, r.criterios.filter(function (c) { return c.auto < c.max; }).map(function (c) { return c.id + ' ' + c.evidencia; }).join('\n'));
});

test('auditoria: curva lida sem o efeito de borda, e a sugestão da planilha também vale', function () {
    const cv = A.curva(aluno().log, 2.9);
    assert.strictEqual(cv.formato, 'Pico e queda');
    assert.strictEqual(cv.formatoPlanilha, 'Dente de serra');   // efeito de borda da regra de G33
    assert.strictEqual(A.curva(aluno({ curva: function () { return 2000; } }).log, 2.9).formato, 'Abaixo da base');
    assert.strictEqual(A.curva(aluno({ curva: function () { return 4000; } }).log, 2.9).formato, 'Estável');
    const serra = A.curva(aluno({ curva: function (s) { return Math.floor(s / 30) % 2 ? 4200 : 2950; } }).log, 2.9);
    assert.strictEqual(serra.formato, 'Dente de serra');
    const r = A.auditar(aluno({ formato: 'Dente de serra' }));
    assert.strictEqual(r.criterios.find(function (c) { return c.id === 'formato'; }).auto, 0.4);
    const errado = A.auditar(aluno({ formato: 'Estável' }));
    assert.strictEqual(errado.criterios.find(function (c) { return c.id === 'formato'; }).auto, 0.2);
});

test('auditoria: conclusão contrária à regra perde pontos e gera alerta', function () {
    const c = A.auditar(aluno({ conclusao: 'Derrubada' })).criterios.find(function (x) { return x.id === 'conclusao'; });
    assert.strictEqual(c.auto, 0.15);
    assert.ok(c.alerta);
    assert.strictEqual(A.HIPOTESES['Mais threads nem sempre rendem'].regra(0.3), 'Confirmada');
    assert.strictEqual(A.HIPOTESES['Notebook perde na bateria'].regra(-0.2), 'Confirmada');
    assert.strictEqual(A.HIPOTESES['A primeira medição engana'].regra(-0.02), 'Derrubada');
});

test('auditoria: números com vírgula e milhar são lidos; texto com unidade não', function () {
    assert.strictEqual(A.num('110,9'), 110.9);
    assert.strictEqual(A.num('40.000,5'), 40000.5);
    assert.strictEqual(A.num(' 12 '), 12);
    assert.ok(isNaN(A.num('2100 MB/s')));
});

test('auditoria: dados idênticos entre arquivos zeram "original"; só o mesmo PC pede conferência', function () {
    const t = A.cruzar([A.auditar(aluno()), A.auditar(aluno({ nome: 'Pedro', arquivo: 'Pedro_registro.xlsx' })), A.auditar(aluno({ nome: 'Ana', host: 'PC-01', sal: 7, arquivo: 'Ana_registro.xlsx' }))]);
    const orig = function (i) { return t[i].criterios.find(function (c) { return c.id === 'original'; }); };
    assert.strictEqual(orig(0).auto, 0);
    assert.strictEqual(orig(1).auto, 0);
    assert.ok(/log da CPU idêntico/.test(orig(1).evidencia));
    const ana = A.cruzar([A.auditar(aluno()), A.auditar(aluno({ nome: 'Ana', sal: 7, arquivo: 'Ana_registro.xlsx', curva: function (s) { return s < 150 ? 4210 : 3610; } }))])[1];
    assert.strictEqual(ana.criterios.find(function (c) { return c.id === 'original'; }).auto, 0.4);
});

test('auditoria: planilha em branco tira zero', function () {
    const vazia = { arquivo: 'Maria_registro.xlsx', abas: ['Ficha', 'Medicoes', 'Experimento', 'Log CPU'], cel: function () {}, formula: function () { return 'X'; }, log: [] };
    assert.strictEqual(A.total(A.auditar(vazia).criterios), 0);
});

test('auditoria: ajuste manual substitui a nota automática, limitado ao máximo do critério', function () {
    const r = A.auditar(aluno({ semLog: true, semFormulas: true }));
    const auto = A.total(r.criterios);
    assert.ok(auto < 10);
    assert.strictEqual(A.total(r.criterios, { log: 0.8 }), Math.round((auto + 0.8) * 100) / 100);
    assert.strictEqual(A.total(r.criterios, { log: 5 }), A.total(r.criterios, { log: 0.8 }));
});
