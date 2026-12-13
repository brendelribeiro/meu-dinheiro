// Relatório e sugestões. Rode com: npm run testar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acharRecorrentes, gastosPorPote, gerarSugestoes, mesesComparaveis, numerosDoMes, projetarSaldo } from '../js/relatorio.js';

const HOJE = '2026-12-13';
const MES = '2026-12';
const config = { classes: {}, aindaUso: {} };
const gasto = (data, valor, categoria = 'Delivery', extra = {}) =>
  ({ tipo: 'saida', pote: 'lazer', valor, data, criadoEm: data, descricao: '', categoria, origem: '', ...extra });
const entrada = (data, valor, origem = 'trabalho') =>
  ({ tipo: 'entrada', pote: '', valor, data, criadoEm: data, descricao: '', categoria: '', origem });
const netflix = (data, valor = 5590) => gasto(data, valor, 'Assinaturas', { descricao: `Netflix ${data.slice(5, 7)}/26` });
const sugerir = (lancamentos, extra = {}) => gerarSugestoes({ lancamentos, mes: MES, config, meta: null, hoje: HOJE, ...extra });
const tipos = (...args) => sugerir(...args).map((s) => s.tipo);
const limpo = (texto) => texto.replace(/\s/g, ' ');

test('mês que começou pela metade não entra na comparação', () => {
  assert.deepEqual(mesesComparaveis([gasto('2026-10-20', 1)], MES), ['2026-11']);
  assert.deepEqual(mesesComparaveis([gasto('2026-10-03', 1)], MES), ['2026-11', '2026-10']);
  assert.deepEqual(mesesComparaveis([gasto('2026-12-03', 1)], MES), []);
});

test('taxa de poupança, liberdade financeira e médias', () => {
  const n = numerosDoMes([
    entrada('2026-11-01', 400000), gasto('2026-11-02', 100000),
    entrada('2026-12-01', 490000), entrada('2026-12-02', 10000, 'passiva'),
    gasto('2026-12-03', 200000), gasto('2026-12-03', 75000, '', { pote: 'ouro' }),
  ], MES);
  assert.equal(n.atual.poupanca, 0.15);
  assert.equal(n.atual.liberdade, 0.05);
  assert.equal(n.anterior.poupanca, 0);
  assert.deepEqual(n.media, { meses: 1, entrou: 400000, saiu: 100000 });
  assert.equal(numerosDoMes([gasto('2026-12-01', 1)], MES).atual.poupanca, null); // sem dividir por zero
});

test('gastos por pote: do maior para o menor, sem o que foi guardado', () => {
  const g = gastosPorPote([gasto('2026-12-01', 100), gasto('2026-12-02', 900, 'Mercado', { pote: 'essenciais' }),
    gasto('2026-11-02', 50), gasto('2026-12-01', 999, '', { pote: 'ouro' })], MES);
  assert.deepEqual(g.map((x) => [x.pote.id, x.valor, x.anterior]), [['essenciais', 900, 0], ['lazer', 100, 50]]);
});

test('categoria que cresceu mais de 20%', () => {
  const antes = [gasto('2026-09-01', 30000), gasto('2026-10-01', 30000), gasto('2026-11-01', 30000)];
  const [s] = sugerir([...antes, gasto('2026-12-01', 39600)]);
  assert.equal(limpo(s.texto), 'Você gastou 32% a mais com Delivery do que na média dos 3 meses anteriores: R$ 396,00 contra R$ 300,00.');
  assert.deepEqual(tipos([...antes, gasto('2026-12-01', 36000)]), []); // exatos 20%
  assert.deepEqual(tipos([gasto('2026-11-01', 1000), gasto('2026-12-01', 2000)]), []); // só R$ 10 de diferença
});

test('recorrentes: mesmo valor e descrição parecida em 2 meses', () => {
  const achar = (lista) => acharRecorrentes(lista, MES, config);
  const [r] = achar([netflix('2026-10-05'), netflix('2026-11-05'), netflix('2026-12-05')]);
  assert.deepEqual([r.chave, r.valor, r.meses, r.classe], ['netflix', 5590, 3, 'consumo']);
  assert.equal(achar([netflix('2026-12-05'), netflix('2026-12-20')]).length, 0); // mesmo mês
  assert.equal(achar([netflix('2026-08-05'), netflix('2026-09-05')]).length, 0); // já cancelada
  const reajuste = [netflix('2026-09-05'), netflix('2026-10-05'), netflix('2026-11-05', 6590), netflix('2026-12-05', 6590)];
  assert.deepEqual(achar(reajuste).map((x) => x.valor), [6590]);
});

test('"Ainda uso" silencia a pergunta por 3 meses; aluguel nunca é perguntado', () => {
  const lista = [netflix('2026-11-05'), netflix('2026-12-05')];
  assert.deepEqual(tipos(lista), ['assinatura']);
  assert.deepEqual(tipos(lista, { config: { ...config, aindaUso: { netflix: '2026-12' } } }), []);
  assert.deepEqual(tipos(lista, { config: { ...config, aindaUso: { netflix: '2026-09' } } }), ['assinatura']);
  const aluguel = ['2026-11-05', '2026-12-05'].map((d) => gasto(d, 150000, 'Moradia', { descricao: 'Aluguel', pote: 'essenciais' }));
  assert.deepEqual(tipos(aluguel), []);
});

test('pequenos gastos frequentes: soma do mês e do ano', () => {
  const cafes = [1, 2, 3, 4, 7, 8].map((d) => gasto(`2026-12-0${d}`, 1500, 'Restaurantes'));
  assert.match(limpo(sugerir(cafes)[0].texto), /^6 compras .* Restaurantes somaram R\$ 90,00 no mês\. Em um ano, seriam R\$ 1\.080,00\.$/);
  assert.deepEqual(tipos(cafes.slice(1)), []);
});

test('fim de semana só aparece com padrão claro', () => {
  const datas = ['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13']; // sábados e domingos
  assert.deepEqual(tipos(datas.map((d) => gasto(d, 10000))), ['fimDeSemana']);
  assert.deepEqual(tipos([...datas.map((d) => gasto(d, 10000)), gasto('2026-12-08', 50000)]), []);
});

test('simulação: cortar metade adianta a meta', () => {
  const meta = { completa: false, ritmo: 30000, falta: 360000, meta: { nome: 'Viagem' } }; // 12 meses
  const [s] = sugerir([gasto('2026-12-02', 20000)], { meta }); // +100 por mês → 9 meses
  assert.equal(s.texto, 'Se cortar metade de Delivery e guardar a diferença, Viagem chega 3 meses antes.');
  assert.deepEqual(tipos([gasto('2026-12-02', 100)], { meta }), []);
});

test('no máximo 3 sugestões', () => {
  const lista = [
    ...['2026-11-02', '2026-11-03'].map((d) => gasto(d, 3000)),
    ...['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13', '2026-12-01', '2026-12-02'].map((d) => gasto(d, 4000)),
    netflix('2026-11-05'), netflix('2026-12-05'),
  ];
  const meta = { completa: false, ritmo: 1000, falta: 360000, meta: { nome: 'Viagem' } };
  assert.deepEqual(tipos(lista, { meta }), ['categoriaQueCresceu', 'assinatura', 'simulacao']);
});

test('projeção não multiplica contas fixas', () => {
  const lista = [entrada('2026-12-01', 500000), gasto('2026-12-05', 150000, 'Moradia', { pote: 'essenciais' }), gasto('2026-12-06', 13000)];
  // Variável: 130 em 13 dias = 10 por dia × 18 dias que faltam = 180
  assert.equal(projetarSaldo(lista, HOJE, []), 500000 - 163000 - 18000);
  assert.equal(projetarSaldo(lista, '2026-12-04', []), null); // cedo demais
  assert.equal(projetarSaldo([gasto('2026-12-06', 1)], HOJE, []), null); // nada entrou
});
