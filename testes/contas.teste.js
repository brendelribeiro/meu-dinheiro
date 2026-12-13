// Contas fixas. Rode com: npm run testar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pagarConta, situacaoDasContas } from '../js/contas.js';
import { diaNoMes } from '../js/formato.js';
import { acharRecorrentes, projetarSaldo } from '../js/relatorio.js';

const HOJE = '2026-12-13';
const aluguel = { id: 'a', nome: 'Aluguel', valor: 150000, dia: 5, pote: 'essenciais', categoria: 'Moradia', desde: '2026-12', pulados: [] };
const luz = { id: 'l', nome: 'Luz', valor: 12000, dia: 20, pote: 'essenciais', categoria: 'Contas', desde: '2026-11', pulados: [] };
const pagar = (conta, mes, valor, data) => ({ ...pagarConta({ conta, mes }, valor, data), criadoEm: data });
const nomes = (contas, lancamentos, hoje = HOJE) =>
  situacaoDasContas(contas, lancamentos, hoje).pendentes.map((p) => `${p.conta.nome} ${p.vence}`);

test('vencimento no dia 31 cai no último dia do mês', () => {
  assert.equal(diaNoMes('2027-02', 31), '2027-02-28');
  assert.equal(diaNoMes('2028-02', 31), '2028-02-29');
  assert.equal(diaNoMes('2026-12', 5), '2026-12-05');
});

test('mostra as pendentes por vencimento, com a atrasada do mês anterior', () => {
  const s = situacaoDasContas([luz, aluguel], [], HOJE);
  assert.deepEqual(s.pendentes.map((p) => p.vence), ['2026-11-20', '2026-12-05', '2026-12-20']);
  assert.equal(s.total, 174000);
  assert.deepEqual(s.comprometido, { essenciais: 174000 });
});

test('pagar em dezembro a conta de novembro quita só a de novembro', () => {
  assert.deepEqual(nomes([luz], [pagar(luz, '2026-11', 13000, HOJE)]), ['Luz 2026-12-20']);
});

test('gasto registrado à mão com o mesmo nome também conta como pago', () => {
  const manual = { tipo: 'saida', data: '2026-12-04', descricao: 'ALUGUEL ', valor: 150000, pote: 'essenciais' };
  assert.deepEqual(nomes([aluguel], [manual]), []);
  assert.deepEqual(nomes([aluguel], [{ ...manual, data: '2026-11-04' }]), ['Aluguel 2026-12-05']);
});

test('mês pulado não é cobrado e conta nova não cobra o passado', () => {
  assert.deepEqual(nomes([{ ...aluguel, pulados: ['2026-12'] }], []), []);
  assert.deepEqual(nomes([aluguel], [], '2026-11-30'), []);
});

test('no relatório: conta de valor variável é recorrente e o que falta pagar entra na previsão', () => {
  const lista = [pagar(luz, '2026-11', 11000, '2026-11-20'), pagar(luz, '2026-12', 13000, '2026-12-10'),
    { tipo: 'entrada', origem: 'trabalho', valor: 500000, data: '2026-12-01', criadoEm: '2026-12-01' }];
  const [r] = acharRecorrentes(lista, '2026-12', { classes: {} });
  assert.deepEqual([r.nome, r.valor, r.meses, r.classe], ['Luz', 13000, 2, 'essencial']);
  assert.equal(projetarSaldo(lista, HOJE, [r], 150000), 500000 - 13000 - 150000);
});
