// Contas fixas: o que vence no mês, o que já foi pago e quanto de cada pote está comprometido.
import { somar } from './calculos.js';
import { diaNoMes, simplificar, somarMeses } from './formato.js';

/**
 * O pagamento de uma conta em um mês. Vale o lançamento feito pelo botão "Paguei"
 * ou um gasto que você registrou por conta própria com o mesmo nome.
 */
function pagamento(conta, mes, lancamentos) {
  const nome = simplificar(conta.nome);
  return lancamentos.find((l) => (l.conta
    ? l.conta === conta.id && l.contaMes === mes
    : l.tipo === 'saida' && l.data.startsWith(mes) && simplificar(l.descricao) === nome));
}

/** Situação das contas: pendentes do mês (e as atrasadas do anterior), em ordem de vencimento. */
export function situacaoDasContas(contas, lancamentos, hoje) {
  const mesAtual = hoje.slice(0, 7);
  const valeNoMes = (conta, mes) => conta.desde <= mes && !conta.pulados.includes(mes);
  const pendentes = [somarMeses(mesAtual, -1), mesAtual]
    .flatMap((mes) => contas
      .filter((conta) => valeNoMes(conta, mes) && !pagamento(conta, mes, lancamentos))
      .map((conta) => ({ conta, mes, vence: diaNoMes(mes, conta.dia) })))
    .sort((a, b) => a.vence.localeCompare(b.vence));
  const comprometido = {};
  for (const { conta } of pendentes) comprometido[conta.pote] = (comprometido[conta.pote] ?? 0) + conta.valor;
  return {
    pendentes,
    comprometido, // por pote: { essenciais: 40000 }
    total: somar(pendentes.map((p) => p.conta.valor)),
    doMes: contas.filter((conta) => valeNoMes(conta, mesAtual)).length,
  };
}

/**
 * O gasto criado ao pagar uma conta ou a parcela de uma dívida.
 * "contaMes" é o mês da conta, mesmo se pago depois.
 */
export function pagarConta({ conta, mes }, valor, data, cartao = false) {
  return {
    tipo: 'saida', valor, data, descricao: conta.nome, pote: conta.pote, categoria: conta.categoria,
    origem: '', conta: conta.id, contaMes: mes,
    ...(conta.divida && { divida: conta.id }),
    ...(cartao && { cartao: true }),
  };
}
