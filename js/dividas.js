// Dívidas: quanto já foi pago, qual vem primeiro e quando tudo termina.
// Uma dívida recebe os lançamentos que têm "divida: <id>".
import { doMes, rendaMensal, resumir, somar } from './calculos.js';
import { percentuaisDo } from './config.js';
import { sugestaoDeReserva } from './metas.js';

const LIMITE_DE_MESES = 360; // depois de 30 anos, a simulação desiste

// Divisão sugerida enquanto houver dívidas: mantém os 10% de Meu Ouro e separa 20% para quitar.
export const DIVISAO_COM_DIVIDAS = { ouro: 10, essenciais: 55, dividas: 20, liberdade: 0, educacao: 5, lazer: 5, doacoes: 5 };

/** Situação das dívidas, na ordem de pagar: maior juro primeiro; no empate, a menor. Quitadas no fim. */
export function avaliarDividas(dividas, lancamentos) {
  return dividas.map((divida) => {
    const pago = somar(lancamentos.filter((l) => l.divida === divida.id).map((l) => l.valor));
    const falta = Math.max(0, divida.valor - pago);
    return { divida, pago, falta, progresso: Math.min(1, pago / divida.valor), quitada: falta === 0 };
  }).sort((a, b) => a.quitada - b.quitada || b.divida.juros - a.divida.juros || a.falta - b.falta);
}

/**
 * Quanto há por mês para dívidas: a fatia do pote ou, se for maior, a soma das parcelas.
 * Sem meses anteriores nem estimativa de renda, vale o que já entrou neste mês.
 */
export function valorPorMes(pendentes, lancamentos, config, mes) {
  const renda = rendaMensal(lancamentos, config, mes) || resumir(doMes(lancamentos, mes)).entrou;
  const fatia = (renda * percentuaisDo(config, mes).dividas) / 100;
  return Math.round(Math.max(fatia, somar(pendentes.map((s) => Math.min(s.divida.parcela, s.falta)))));
}

/**
 * Simula mês a mês: somam os juros, pagam-se as parcelas, e o que sobra vai para a primeira da
 * fila. Devolve { meses, juros, fim: { id: mês em que acaba } }. "meses" é null se não acaba.
 */
export function simularQuitacao(pendentes, porMes) {
  const saldos = pendentes.map((s) => ({ id: s.divida.id, saldo: s.falta, taxa: s.divida.juros / 100, parcela: s.divida.parcela }));
  const fim = {};
  let juros = 0;
  for (let mes = 1; mes <= LIMITE_DE_MESES; mes += 1) {
    let resta = porMes;
    for (const d of saldos) {
      juros += d.saldo * d.taxa;
      d.saldo *= 1 + d.taxa;
    }
    const pagar = (d, valor) => {
      const pago = Math.min(d.saldo, resta, valor);
      d.saldo -= pago;
      resta -= pago;
      if (d.saldo < 1) { d.saldo = 0; fim[d.id] ??= mes; }
    };
    for (const d of saldos) pagar(d, d.parcela);
    for (const d of saldos) pagar(d, Infinity);
    if (saldos.every((d) => d.saldo === 0)) return { meses: mes, juros: Math.round(juros), fim };
  }
  return { meses: null, juros: null, fim };
}

/** Juros que as dívidas somam em um mês. */
export function jurosDoMes(pendentes) {
  return Math.round(somar(pendentes.map((s) => (s.falta * s.divida.juros) / 100)));
}

/** Parcelas com dia de vencimento entram na lista "Contas do mês", como se fossem contas fixas. */
export function parcelasComoContas(situacoes) {
  return situacoes.filter((s) => !s.quitada && s.divida.parcela > 0 && s.divida.dia > 0).map(contaDaDivida);
}

/** A dívida no formato de uma conta, para usar a mesma janela de pagamento. */
export function contaDaDivida({ divida, falta }) {
  return {
    id: divida.id, nome: divida.nome, valor: Math.min(divida.parcela || falta, falta), dia: divida.dia || 1,
    pote: 'dividas', categoria: '', desde: divida.desde, pulados: divida.pulados, divida,
  };
}

/** Um mês de gastos essenciais: o que juntar na reserva antes de acelerar as dívidas. */
export function reservaInicial(lancamentos, config, mes) {
  return Math.round(sugestaoDeReserva(lancamentos, config, mes) / 6);
}

/**
 * Para onde vão os 10% de Meu Ouro: reserva de 1 mês, depois a dívida de maior juro e,
 * sem dívidas, as metas. Devolve a dívida da vez, ou null quando o destino é uma meta.
 */
export function dividaParaOuro(situacoes, reserva, minimo) {
  const [primeira] = situacoes.filter((s) => !s.quitada);
  return primeira && minimo > 0 && reserva.guardado >= minimo ? primeira : null;
}

/** Pagamento de dívida feito com Meu Ouro. */
export function pagarComOuro(valor, data, { divida }) {
  return { tipo: 'saida', pote: 'ouro', divida: divida.id, valor, data, descricao: divida.nome, categoria: '', origem: '' };
}
