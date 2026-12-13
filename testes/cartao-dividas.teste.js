// Cartão de crédito e dívidas. Rode com: npm run testar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumir, situacaoDosPotes } from '../js/calculos.js';
import { faturaDe, lancamentosDaCompra, listarFaturas } from '../js/cartao.js';
import { pagarConta, situacaoDasContas } from '../js/contas.js';
import { avaliarDividas, dividaParaOuro, DIVISAO_COM_DIVIDAS, pagarComOuro, parcelasComoContas, simularQuitacao, valorPorMes } from '../js/dividas.js';

const HOJE = '2026-12-13';
const cartao = { fecha: 25, vence: 5 };
const compra = (data, valor, parcelas = 1) => lancamentosDaCompra({ tipo: 'saida', pote: 'lazer', valor, data, cartao: true, parcelas });
const divida = (id, valor, juros, parcela = 0, dia = 0) =>
  ({ id, nome: id, valor, juros, parcela, dia, desde: '2026-12', pulados: [] });

test('compra antes do fechamento cai na fatura do mês; no dia, na próxima', () => {
  assert.equal(faturaDe('2026-12-24', cartao), '2026-12');
  assert.equal(faturaDe('2026-12-25', cartao), '2027-01');
});

test('parcelas: uma por mês, soma exata, uma por fatura', () => {
  const p = compra('2026-10-31', 10000, 3);
  assert.deepEqual(p.map((l) => l.valor), [3334, 3333, 3333]);
  assert.deepEqual(p.map((l) => l.data), ['2026-10-31', '2026-11-30', '2026-12-31']);
  assert.deepEqual(listarFaturas(p, [], cartao, HOJE).map((f) => f.mes), ['2026-11', '2026-12', '2027-01']);
  assert.equal('parcelas' in p[0], false);
});

test('fatura: estado, vencimento e o que falta, inclusive compra lançada depois de pagar', () => {
  const lista = [...compra('2026-11-10', 5000), ...compra('2026-12-10', 7000)];
  const [nov, dez] = listarFaturas(lista, [], cartao, HOJE);
  assert.deepEqual([nov.estado, nov.vence, nov.falta], ['fechada', '2026-12-05', 5000]);
  assert.deepEqual([dez.estado, dez.vence], ['aberta', '2027-01-05']);
  const paga = [{ id: '2026-11', total: 5000, valor: 5000 }];
  assert.equal(listarFaturas(lista, paga, cartao, HOJE)[0].falta, 0);
  assert.equal(listarFaturas([...lista, ...compra('2026-11-12', 900)], paga, cartao, HOJE)[0].falta, 900);
});

test('dívidas: maior juro primeiro, quitadas no fim', () => {
  const lista = [divida('carro', 900000, 1.5), divida('cheque', 100000, 8), divida('velha', 5000, 20)];
  const s = avaliarDividas(lista, [{ divida: 'velha', valor: 5000 }, { divida: 'cheque', valor: 25000 }]);
  assert.deepEqual(s.map((x) => [x.divida.id, x.falta, x.quitada]), [['cheque', 75000, false], ['carro', 900000, false], ['velha', 0, true]]);
  assert.equal(s[0].progresso, 0.25);
});

test('simulação: sem juros, com juros e quando o pagamento não cobre os juros', () => {
  const pendentes = (...d) => avaliarDividas(d, []);
  assert.deepEqual(simularQuitacao(pendentes(divida('a', 100000, 0)), 25000), { meses: 4, juros: 0, fim: { a: 4 } });
  // 1.000 a 10%: 1.100 − 600 = 500 → 550 − 550 = 0. Juros: 100 + 50.
  assert.deepEqual(simularQuitacao(pendentes(divida('a', 100000, 10)), 60000), { meses: 2, juros: 15000, fim: { a: 2 } });
  assert.equal(simularQuitacao(pendentes(divida('a', 100000, 20)), 20000).meses, null);
  // A sobra vai para a de maior juro, sem deixar de pagar a parcela da outra.
  const r = simularQuitacao(pendentes(divida('cara', 60000, 10), divida('barata', 60000, 0, 10000)), 40000);
  assert.ok(r.fim.cara < r.fim.barata);
});

test('valor por mês: fatia do pote no primeiro mês, ou as parcelas quando somam mais', () => {
  const config = { rendaEstimada: 0, historicoPotes: [{ desde: '2026-12', percentuais: DIVISAO_COM_DIVIDAS }] };
  const salario = [{ tipo: 'entrada', origem: 'trabalho', data: '2026-12-01', criadoEm: '', valor: 520000 }];
  const pendentes = avaliarDividas([divida('a', 900000, 8, 65000)], []);
  assert.equal(valorPorMes(pendentes, salario, config, '2026-12'), 104000);
  assert.equal(valorPorMes(pendentes, [], config, '2026-12'), 65000);
});

test('parcela da dívida entra nas contas do mês e sai quando paga', () => {
  const d = divida('cheque', 100000, 8, 20000, 20);
  const ver = (lancamentos) => situacaoDasContas(parcelasComoContas(avaliarDividas([d], lancamentos)), lancamentos, HOJE);
  const antes = ver([]);
  assert.deepEqual(antes.comprometido, { dividas: 20000 });
  const pago = pagarConta(antes.pendentes[0], 20000, HOJE);
  assert.deepEqual([pago.divida, pago.pote], ['cheque', 'dividas']);
  assert.equal(ver([pago]).pendentes.length, 0);
});

test('Meu Ouro vai para a dívida só depois da reserva de 1 mês', () => {
  const s = avaliarDividas([divida('a', 100000, 8)], []);
  assert.equal(dividaParaOuro(s, { guardado: 100 }, 200000), null);
  const foco = dividaParaOuro(s, { guardado: 200000 }, 200000);
  assert.equal(foco.divida.id, 'a');
  const [depois] = avaliarDividas([foco.divida], [pagarComOuro(40000, HOJE, foco)]);
  assert.equal(depois.falta, 60000);
});

test('pote Quitar dívidas: a divisão fecha em 100%, e pagar é saída sem ficar vermelho', () => {
  assert.equal(Object.values(DIVISAO_COM_DIVIDAS).reduce((a, b) => a + b), 100);
  const mes = [{ tipo: 'entrada', valor: 500000 }, { tipo: 'saida', pote: 'dividas', valor: 120000 }];
  const pote = situacaoDosPotes(mes, DIVISAO_COM_DIVIDAS).find((p) => p.pote.id === 'dividas');
  assert.deepEqual([pote.limite, pote.nivel], [100000, 'guardar']);
  assert.equal(resumir(mes).saldo, 380000);
});
