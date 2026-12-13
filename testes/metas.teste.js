// Metas. Rode com: npm run testar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumir, situacaoDosPotes } from '../js/calculos.js';
import { PERCENTUAIS_PADRAO } from '../js/config.js';
import { diasEntre, mesPorExtenso } from '../js/formato.js';
import { avaliarMetas, deposito, destinoDoOuro, diasDeMeta, marcoAlcancado, nomeDaMeta, sugestaoDeReserva } from '../js/metas.js';

const HOJE = '2026-12-13';
const config = { horasMes: 160, rendaEstimada: 0, historicoPotes: [], metaPrincipal: 'viagem', ouroAplicado: 0 };
const reserva = { id: 'reserva', nome: 'Reserva', valor: 100000, prazo: '', porque: '', inicial: 0, criadoEm: '' };
const viagem = { id: 'viagem', nome: 'Viagem', valor: 600000, prazo: '2027-12-13', porque: 'x', inicial: 150000, criadoEm: '2' };
const dep = (valor, data, meta = 'viagem', tipo = 'saida') => ({ ...deposito(valor, data, meta), tipo, criadoEm: data });
const achar = (lancs, id = 'viagem', metas = [reserva, viagem]) => avaliarMetas(metas, lancs, config, HOJE).find((s) => s.meta.id === id);

test('soma o que já tinha, os depósitos e desconta resgates', () => {
  const s = achar([dep(30000, '2026-10-05'), dep(60000, '2026-11-05'), dep(10000, '2026-12-01', 'viagem', 'resgate')]);
  assert.equal(s.guardado, 230000);
  assert.equal(s.falta, 370000);
});

test('calcula o valor por mês e por semana até o prazo', () => {
  const s = achar([dep(90000, '2026-12-01')]); // faltam 3.600 em 365 dias
  assert.equal(s.diasAtePrazo, 365);
  assert.ok(Math.abs(s.porMes - 30000) < 30);
  assert.ok(Math.abs(s.porSemana - 6904) < 10);
});

test('ritmo é a média dos meses anteriores, e a previsão sai dele', () => {
  const s = achar([dep(20000, '2026-10-05'), dep(40000, '2026-11-05'), dep(30000, '2026-12-05')]);
  assert.equal(s.ritmo, 30000); // dezembro ainda não terminou: fica fora da média
  assert.equal(mesPorExtenso(s.previsao), 'dezembro de 2027'); // faltam 3.600 a 300 por mês
  assert.equal(diasDeMeta(8000, s.ritmo), 8); // o exemplo do esboço
});

test('no primeiro mês usa o próprio mês; sem depósito não inventa previsão', () => {
  assert.equal(achar([dep(30000, '2026-12-05')]).ritmo, 30000);
  assert.equal(achar([]).previsao, null);
  assert.equal(achar([dep(30000, '2026-11-05', 'viagem', 'resgate')]).previsao, null);
});

test('depósito de meta excluída conta na reserva', () => {
  const s = achar([dep(5000, '2026-12-01', 'apagada')], 'reserva');
  assert.equal(s.guardado, 5000);
  assert.equal(nomeDaMeta([reserva, viagem], 'apagada'), 'Reserva');
});

test('meta realizada sai da conta, sem passar dinheiro para a reserva', () => {
  const metas = [reserva, { ...viagem, realizadaEm: HOJE }];
  const todas = avaliarMetas(metas, [dep(5000, '2026-12-01')], config, HOJE);
  assert.deepEqual(todas.map((s) => [s.meta.id, s.guardado, s.principal]), [['reserva', 0, true]]);
});

test('os 10% vão para a reserva até ela completar, depois para a principal', () => {
  const destino = (lancs) => destinoDoOuro(avaliarMetas([reserva, viagem], lancs, config, HOJE)).meta.id;
  assert.equal(destino([]), 'reserva');
  assert.equal(destino([dep(100000, '2026-12-01', 'reserva')]), 'viagem');
  assert.equal(destino([dep(100000, '2026-12-01', 'reserva'), dep(450000, '2026-12-01')]), 'reserva');
});

test('marcos de 25, 50, 75 e 100%', () => {
  assert.equal(marcoAlcancado(0.2, 0.25), 25);
  assert.equal(marcoAlcancado(0.25, 0.4), null);
  assert.equal(marcoAlcancado(0.1, 0.8), 75);
  assert.equal(marcoAlcancado(0.9, 1), 100);
  assert.equal(marcoAlcancado(1, 1), null);
});

test('sugestão de reserva: renda no começo, gastos reais depois de 3 meses completos', () => {
  assert.equal(sugestaoDeReserva([], config, '2026-12'), 0);
  assert.equal(sugestaoDeReserva([], { ...config, rendaEstimada: 500000 }, '2026-12'), 1650000); // 6 × 55% de 5.000
  const gasto = (data, valor) => ({ tipo: 'saida', pote: 'essenciais', valor, data });
  const reais = [gasto('2026-08-20', 1), gasto('2026-09-05', 200000), gasto('2026-10-05', 220000), gasto('2026-11-05', 210001)];
  assert.equal(sugestaoDeReserva(reais, { ...config, rendaEstimada: 500000 }, '2026-12'), 1270000);
});

test('resgate diminui o guardado do mês e não vira entrada nem gasto', () => {
  const lancs = [dep(30000, '2026-12-01'), dep(10000, '2026-12-05', 'viagem', 'resgate')];
  assert.deepEqual(resumir(lancs), { entrou: 0, saiu: 0, guardado: 20000, saldo: 0 });
  assert.equal(situacaoDosPotes(lancs, PERCENTUAIS_PADRAO)[0].usado, 30000);
});

test('dias entre datas', () => {
  assert.equal(diasEntre('2026-12-13', '2027-01-01'), 19);
  assert.equal(diasEntre('2026-12-13', '2026-12-12'), -1);
});
