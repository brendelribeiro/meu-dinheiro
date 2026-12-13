// Contas do app. Só recebem dados e devolvem resultados: não mexem na tela nem no banco.
import { percentuaisDo } from './config.js';
import { acharPote, POTES } from './potes.js';
import { inicioDaSemana, simplificar, somarDias, somarMeses } from './formato.js';

const DIAS_PARA_CONTAR = 3; // dias com registro para a semana entrar na sequência

/** Lançamentos de um mês ("aaaa-mm"), do mais recente para o mais antigo. */
export function doMes(lancamentos, mes) {
  return lancamentos
    .filter((l) => l.data.startsWith(mes))
    .sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm));
}

/**
 * Soma entradas, gastos e dinheiro guardado.
 * O que vai para um pote de guardar (Meu Ouro, Liberdade) não conta como gasto.
 * Um resgate tira dinheiro de uma meta: diminui o guardado, sem virar entrada.
 */
export function resumir(lancamentos) {
  const total = { entrou: 0, saiu: 0, guardado: 0 };
  for (const l of lancamentos) {
    if (l.tipo === 'entrada') total.entrou += l.valor;
    else if (l.tipo === 'resgate') total.guardado -= l.valor;
    else if (acharPote(l.pote)?.guardar) total.guardado += l.valor;
    else total.saiu += l.valor;
  }
  return { ...total, saldo: total.entrou - total.saiu };
}

/** O lançamento mais recente com a mesma descrição, para sugerir pote e categoria. */
export function ultimoParecido(lancamentos, tipo, descricao) {
  const procurada = simplificar(descricao);
  if (!procurada) return undefined;
  return lancamentos
    .filter((l) => l.tipo === tipo && simplificar(l.descricao) === procurada)
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))[0];
}

// ---------- Potes ----------

/** Divide um valor entre os potes. Os centavos que sobram vão para Essenciais, e a soma fecha. */
export function dividir(valor, percentuais) {
  const partes = {};
  for (const p of POTES) partes[p.id] = Math.floor((valor * (percentuais[p.id] ?? 0)) / 100);
  partes.essenciais += valor - somar(Object.values(partes));
  return partes;
}

/**
 * Como está cada pote no mês. O limite vem só do dinheiro que já entrou.
 * "nivel": aguardando (nada entrou), guardar, verde (até 70%), amarelo (até 90%) ou vermelho.
 */
export function situacaoDosPotes(lancamentosDoMes, percentuais) {
  const divisoes = lancamentosDoMes.filter((l) => l.tipo === 'entrada').map((l) => dividir(l.valor, percentuais));
  return POTES.map((pote) => {
    const limite = somar(divisoes.map((d) => d[pote.id]));
    const usado = somar(lancamentosDoMes.filter((l) => l.tipo === 'saida' && l.pote === pote.id).map((l) => l.valor));
    const uso = limite > 0 ? usado / limite : usado > 0 ? 1 : 0;
    let nivel = uso <= 0.7 ? 'verde' : uso <= 0.9 ? 'amarelo' : 'vermelho';
    if (pote.guardar || pote.id === 'dividas') nivel = 'guardar'; // encher é bom
    else if (divisoes.length === 0) nivel = 'aguardando';
    return { pote, limite, usado, resta: limite - usado, uso, nivel };
  });
}

// ---------- Renda e horas de trabalho ----------

/** Quanto vale uma hora do seu trabalho, em centavos, ou null se não há como saber. */
export function rendaPorHora(lancamentos, config, mesAtual) {
  const mensal = rendaMensal(lancamentos, config, mesAtual);
  return mensal > 0 && config.horasMes ? mensal / config.horasMes : null;
}

/**
 * Renda mensal do seu trabalho: média dos 3 meses anteriores (sem renda passiva, que não
 * custa horas). Sem histórico, usa a estimativa das configurações.
 */
export function rendaMensal(lancamentos, config, mesAtual) {
  const primeiroMes = lancamentos.map((l) => l.data.slice(0, 7)).sort()[0] ?? mesAtual;
  const meses = [1, 2, 3].map((n) => somarMeses(mesAtual, -n)).filter((m) => m >= primeiroMes);
  const recebido = somar(lancamentos
    .filter((l) => l.tipo === 'entrada' && l.origem !== 'passiva' && meses.includes(l.data.slice(0, 7)))
    .map((l) => l.valor));
  return recebido > 0 ? recebido / meses.length : config.rendaEstimada;
}

// ---------- Sequência de semanas ----------

/**
 * Uma semana (segunda a domingo) conta quando tem 3 dias com registro, ou marcados como
 * "não gastei", e nenhum pote passou do limite nela. A semana atual só soma, até cumprir a regra.
 */
export function calcularSequencia(lancamentos, diasSemGasto, config, hoje) {
  const comRegistro = new Set([...lancamentos.filter((l) => !(l.parcela?.n > 1)).map((l) => l.data), ...diasSemGasto.map((d) => d.id)]);
  const porMes = Map.groupBy(lancamentos, (l) => l.data.slice(0, 7));

  const avaliar = (segunda) => {
    const dias = [0, 1, 2, 3, 4, 5, 6].map((n) => somarDias(segunda, n));
    const registrados = dias.filter((d) => comRegistro.has(d));
    const estourados = new Set();
    // Uma semana pode pegar o fim de um mês e o começo de outro.
    for (const mes of new Set(dias.map((d) => d.slice(0, 7)))) {
      const doPeriodo = porMes.get(mes) ?? [];
      const primeiroDia = dias.find((d) => d.startsWith(mes));
      for (const { pote, limite, nivel } of situacaoDosPotes(doPeriodo, percentuaisDo(config, mes))) {
        if (nivel === 'guardar' || nivel === 'aguardando') continue;
        const gastos = doPeriodo.filter((l) => l.pote === pote.id);
        const antes = somar(gastos.filter((l) => l.data < primeiroDia).map((l) => l.valor));
        const depois = somar(gastos.filter((l) => l.data <= dias[6]).map((l) => l.valor));
        if (antes <= limite && depois > limite) estourados.add(pote.nome);
      }
    }
    return { dias, registrados, estourados: [...estourados], cumpriu: registrados.length >= DIAS_PARA_CONTAR && !estourados.size };
  };

  const segunda = inicioDaSemana(hoje);
  const atual = avaliar(segunda);
  let semanas = atual.cumpriu ? 1 : 0;
  if (atual.estourados.length === 0) {
    for (let s = somarDias(segunda, -7); avaliar(s).cumpriu; s = somarDias(s, -7)) semanas += 1;
  }
  return { semanas, atual, faltam: Math.max(0, DIAS_PARA_CONTAR - atual.registrados.length) };
}

export function somar(numeros) {
  return numeros.reduce((total, n) => total + n, 0);
}
