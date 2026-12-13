// Regra das 48 horas: compras por impulso esperam na Lista de Desejos antes de virar gasto.
import { somar } from './calculos.js';
import { acharPote } from './potes.js';

const ESPERA = 48 * 60 * 60 * 1000;

/**
 * A regra vale para compras de hoje acima do valor que você definiu.
 * Essenciais e investimentos ficam de fora; data passada é compra que já aconteceu.
 */
export function pedeEspera(registro, config, hoje) {
  return registro.tipo === 'saida'
    && config.minimo48h > 0
    && registro.valor > config.minimo48h
    && registro.pote !== 'essenciais'
    && !acharPote(registro.pote).guardar
    && registro.data >= hoje;
}

/** Um desejo novo. "decisao" fica vazia até você escolher: "comprei" ou "desisti". */
export function novoDesejo({ valor, pote, categoria, cartao, parcelas }, nome, agora = new Date()) {
  return {
    nome, valor, pote, categoria, liberaEm: new Date(agora.getTime() + ESPERA).toISOString(), decisao: '',
    ...(cartao && { cartao, parcelas }),
  };
}

/** Separa os desejos: prontos para decidir, ainda esperando, e quanto você já salvou. */
export function organizarDesejos(desejos, agora = new Date()) {
  const abertos = desejos.filter((d) => !d.decisao).sort((a, b) => a.liberaEm.localeCompare(b.liberaEm));
  const desistencias = desejos.filter((d) => d.decisao === 'desisti');
  return {
    prontos: abertos.filter((d) => new Date(d.liberaEm) <= agora),
    esperando: abertos.filter((d) => new Date(d.liberaEm) > agora),
    desistencias: desistencias.length,
    salvo: somar(desistencias.map((d) => d.valor)),
  };
}

/** "faltam 31 horas", "falta 1 hora" ou "faltam 40 minutos" */
export function tempoRestante(liberaEm, agora = new Date()) {
  const minutos = Math.max(1, Math.ceil((new Date(liberaEm) - agora) / 60_000));
  const [numero, unidade] = minutos >= 60 ? [Math.ceil(minutos / 60), 'hora'] : [minutos, 'minuto'];
  return numero === 1 ? `falta 1 ${unidade}` : `faltam ${numero} ${unidade}s`;
}
