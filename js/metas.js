// Metas: quanto já tem, quanto falta, em que ritmo anda e quando termina.
// O dinheiro de uma meta é a soma dos lançamentos do pote Meu Ouro ligados a ela.
import { listar } from './banco.js';
import { rendaMensal, somar } from './calculos.js';
import { percentuaisDo } from './config.js';
import { diasEntre, somarDias, somarMeses } from './formato.js';

const DIAS_POR_MES = 365.25 / 12;
const MESES_DE_RESERVA = 6;

// A reserva de emergência existe desde o começo e não pode ser excluída.
// Sem valor definido, ela usa a sugestão calculada em sugestaoDeReserva().
const RESERVA = { id: 'reserva', nome: 'Reserva de emergência', valor: 0, prazo: '', porque: '', inicial: 0, criadoEm: '' };

/** Todas as metas, com a reserva em primeiro lugar. */
export async function carregarMetas() {
  const salvas = await listar('metas');
  const reserva = salvas.find((m) => m.id === 'reserva') ?? RESERVA;
  const outras = salvas.filter((m) => m.id !== 'reserva').sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  return [reserva, ...outras];
}

/** Situação de cada meta ainda não realizada. */
export function avaliarMetas(metas, lancamentos, config, hoje) {
  const ativas = metas.filter((m) => !m.realizadaEm);
  const principal = ativas.some((m) => m.id === config.metaPrincipal) ? config.metaPrincipal : 'reserva';
  return ativas.map((meta) => {
    const alvo = meta.valor || (meta.id === 'reserva' ? sugestaoDeReserva(lancamentos, config, hoje.slice(0, 7)) : 0);
    const movimentos = movimentosDaMeta(meta, metas, lancamentos);
    const guardado = meta.inicial + somar(movimentos.map(valorNaMeta));
    const falta = Math.max(0, alvo - guardado);
    const ritmo = ritmoMensal(movimentos, hoje.slice(0, 7));
    const diasAtePrazo = meta.prazo ? diasEntre(hoje, meta.prazo) : null;
    return {
      meta, alvo, guardado, falta, ritmo, diasAtePrazo,
      principal: meta.id === principal,
      progresso: alvo > 0 ? Math.max(0, Math.min(1, guardado / alvo)) : 0,
      completa: alvo > 0 && falta === 0,
      porMes: diasAtePrazo > 0 ? Math.ceil(falta / Math.max(1, diasAtePrazo / DIAS_POR_MES)) : null,
      porSemana: diasAtePrazo > 0 ? Math.ceil(falta / Math.max(1, diasAtePrazo / 7)) : null,
      previsao: alvo > 0 && falta > 0 && ritmo > 0 ? somarDias(hoje, diasDeMeta(falta, ritmo)) : null,
    };
  });
}

/** Quantos dias de depósito um valor representa, no ritmo atual. */
export function diasDeMeta(valor, ritmo) {
  return ritmo > 0 ? Math.round((valor / ritmo) * DIAS_POR_MES) : 0;
}

/** Para onde vão os 10%: primeiro a reserva; quando ela completa, a meta principal. */
export function destinoDoOuro(situacoes) {
  const [reserva] = situacoes;
  if (!reserva.completa) return reserva;
  return situacoes.find((s) => s.principal && !s.completa) ?? situacoes.find((s) => !s.completa) ?? reserva;
}

/** Maior marco (25, 50, 75 ou 100) ultrapassado entre dois progressos de 0 a 1, ou null. */
export function marcoAlcancado(antes, depois) {
  return [100, 75, 50, 25].find((m) => antes * 100 < m && depois * 100 >= m) ?? null;
}

/** Lançamento que guarda dinheiro em uma meta. */
export function deposito(valor, data, meta) {
  return { tipo: 'saida', pote: 'ouro', meta, valor, data, descricao: '', categoria: '', origem: '' };
}

/** Nome da meta de um lançamento. Depósitos de uma meta excluída passam para a reserva. */
export function nomeDaMeta(metas, id) {
  return (metas.find((m) => m.id === id) ?? metas[0]).nome;
}

/** Seis meses de gastos essenciais, arredondados para cima em R$ 100. Zero se não há como saber. */
export function sugestaoDeReserva(lancamentos, config, mes) {
  const primeiroMes = lancamentos.map((l) => l.data.slice(0, 7)).sort()[0] ?? mes;
  const ultimos = [1, 2, 3].map((n) => somarMeses(mes, -n));
  let essenciais = 0;
  // Gastos reais só depois de 3 meses completos. O primeiro mês pode estar pela metade, então não conta.
  if (ultimos.every((m) => m > primeiroMes)) {
    essenciais = somar(lancamentos
      .filter((l) => l.pote === 'essenciais' && ultimos.includes(l.data.slice(0, 7)))
      .map((l) => l.valor)) / 3;
  }
  essenciais ||= (rendaMensal(lancamentos, config, mes) * percentuaisDo(config, mes).essenciais) / 100;
  return Math.ceil((essenciais * MESES_DE_RESERVA) / 10000) * 10000;
}

function movimentosDaMeta(meta, metas, lancamentos) {
  const conhecidas = new Set(metas.map((m) => m.id));
  return lancamentos.filter((l) => l.pote === 'ouro' && !l.divida
    && (l.meta === meta.id || (meta.id === 'reserva' && !conhecidas.has(l.meta))));
}

function valorNaMeta(l) {
  return l.tipo === 'resgate' ? -l.valor : l.valor;
}

/** Média guardada por mês: até 3 meses anteriores ou, no começo, o que entrou neste mês. */
function ritmoMensal(movimentos, mes) {
  const primeiro = movimentos.map((l) => l.data.slice(0, 7)).sort()[0];
  if (!primeiro) return 0;
  const anteriores = [1, 2, 3].map((n) => somarMeses(mes, -n)).filter((m) => m >= primeiro);
  const meses = anteriores.length ? anteriores : [mes];
  const total = somar(movimentos.filter((l) => meses.includes(l.data.slice(0, 7))).map(valorNaMeta));
  return Math.max(0, total / meses.length);
}
