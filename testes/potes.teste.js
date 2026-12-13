// Potes, horas de trabalho e sequência. Rode com: npm run testar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularSequencia, dividir, rendaPorHora, situacaoDosPotes, somar } from '../js/calculos.js';
import { percentuaisDo, PERCENTUAIS_PADRAO } from '../js/config.js';
import { inicioDaSemana, somarDias, tempoDeTrabalho } from '../js/formato.js';

const config = { horasMes: 160, rendaEstimada: 0, historicoPotes: [] };
const gasto = (data, valor, pote = 'lazer') => ({ tipo: 'saida', pote, valor, data, criadoEm: data, descricao: '' });
const entrada = (data, valor, origem = 'trabalho') => ({ tipo: 'entrada', origem, pote: '', valor, data, criadoEm: data, descricao: '' });
const pote = (lista, id) => situacaoDosPotes(lista, PERCENTUAIS_PADRAO).find((s) => s.pote.id === id);

test('a divisão sempre soma o valor exato', () => {
  for (const v of [1, 7, 99, 101, 12345, 200000, 333333]) {
    assert.equal(somar(Object.values(dividir(v, PERCENTUAIS_PADRAO))), v);
  }
  assert.deepEqual(dividir(200000, PERCENTUAIS_PADRAO),
    { ouro: 20000, essenciais: 110000, dividas: 0, liberdade: 20000, educacao: 20000, lazer: 20000, doacoes: 10000 });
});

test('cores: verde até 70%, amarelo até 90%, vermelho acima', () => {
  const renda = entrada('2026-12-01', 100000); // Lazer = 10.000 centavos
  const nivel = (v) => pote([renda, gasto('2026-12-02', v)], 'lazer').nivel;
  assert.deepEqual([7000, 7001, 9000, 9001, 12000].map(nivel), ['verde', 'amarelo', 'amarelo', 'vermelho', 'vermelho']);
});

test('o limite cresce a cada entrada e espera a primeira', () => {
  assert.equal(pote([gasto('2026-12-02', 500)], 'lazer').nivel, 'aguardando');
  assert.equal(pote([entrada('2026-12-01', 100000), entrada('2026-12-15', 50000)], 'lazer').limite, 15000);
});

test('encher um pote de guardar nunca fica vermelho', () => {
  assert.equal(pote([entrada('2026-12-01', 100000), gasto('2026-12-01', 10000, 'ouro')], 'ouro').nivel, 'guardar');
});

test('percentuais novos não mudam meses passados', () => {
  const novos = { ...PERCENTUAIS_PADRAO, ouro: 20, essenciais: 45 };
  const c = { ...config, historicoPotes: [{ desde: '2026-12', percentuais: novos }] };
  assert.equal(percentuaisDo(c, '2026-11').ouro, 10);
  assert.equal(percentuaisDo(c, '2026-12').ouro, 20);
  assert.equal(percentuaisDo(c, '2027-03').ouro, 20);
});

test('valor da hora usa a média dos 3 meses anteriores, sem renda passiva', () => {
  assert.equal(rendaPorHora([], config, '2026-12'), null);
  assert.equal(rendaPorHora([], { ...config, rendaEstimada: 480000 }, '2026-12'), 3000);
  const lista = [entrada('2026-10-05', 320000), entrada('2026-11-05', 640000), entrada('2026-11-09', 99900, 'passiva'), entrada('2026-12-01', 1)];
  assert.equal(rendaPorHora(lista, { ...config, rendaEstimada: 1 }, '2026-12'), 3000);
  assert.equal(tempoDeTrabalho(8000 / 3125), '2h34');
  assert.equal(tempoDeTrabalho(0.4), '24 min');
  assert.equal(tempoDeTrabalho(1.999), '2h00');
});

test('semana começa na segunda', () => {
  assert.equal(inicioDaSemana('2026-12-13'), '2026-12-07'); // domingo
  assert.equal(inicioDaSemana('2026-12-07'), '2026-12-07');
  assert.equal(somarDias('2026-12-31', 1), '2027-01-01');
});

test('sequência conta semanas seguidas com 3 dias de registro', () => {
  const dias = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-30', '2026-12-01', '2026-12-02'];
  const lista = dias.map((d) => gasto(d, 100));
  // Semana atual (07 a 13/12) ainda incompleta: não quebra as duas anteriores.
  assert.equal(calcularSequencia(lista, [{ id: '2026-12-08' }], config, '2026-12-13').semanas, 2);
  assert.equal(calcularSequencia(lista, [{ id: '2026-12-08' }], config, '2026-12-13').faltam, 2);
  // Com 3 dias, ela entra na conta.
  const completos = ['2026-12-08', '2026-12-09', '2026-12-10'].map((id) => ({ id }));
  assert.equal(calcularSequencia(lista, completos, config, '2026-12-13').semanas, 3);
  // Uma semana pulada zera.
  assert.equal(calcularSequencia(lista, [], config, '2026-12-20').semanas, 0);
});

test('só a semana em que o pote estoura quebra a sequência', () => {
  const lista = [
    entrada('2026-12-01', 100000), gasto('2026-12-02', 9000), gasto('2026-12-03', 100),
    gasto('2026-12-08', 5000), gasto('2026-12-09', 10), gasto('2026-12-10', 10),  // estoura Lazer aqui
    gasto('2026-12-14', 10), gasto('2026-12-15', 10), gasto('2026-12-16', 10),    // já estourado: não conta de novo
  ];
  const naSemana = calcularSequencia(lista.slice(0, 6), [], config, '2026-12-10');
  assert.deepEqual([naSemana.semanas, naSemana.atual.estourados], [0, ['Lazer']]);
  assert.equal(calcularSequencia(lista, [], config, '2026-12-16').semanas, 1);
});
