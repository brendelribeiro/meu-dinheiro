// Contas do Relatório: números do mês, gastos recorrentes e sugestões de economia.
import { doMes, resumir, somar } from './calculos.js';
import { dinheiro, simplificar, somarMeses } from './formato.js';
import { acharPote, POTES } from './potes.js';

// Ajuste aqui a sensibilidade das sugestões (valores em centavos).
const REGRAS = {
  maximo: 3,              // sugestões por vez
  aumento: 0.2,           // categoria que cresceu mais de 20%...
  aumentoMinimo: 3000,    // ...e pelo menos R$ 30
  pequenoGasto: 4000,     // "cafezinho": compras de até R$ 40...
  pequenasCompras: 6,     // ...6 vezes ou mais no mês
  fimDeSemana: 0.6,       // 60% do Lazer em sábados e domingos...
  comprasNoFds: 4,        // ...com 4 compras ou mais
  mesesSemPerguntar: 3,   // depois de "Ainda uso", quanto tempo sem perguntar de novo
};

export const CLASSES = [
  { id: 'essencial', nome: 'Essencial' },
  { id: 'ativo', nome: 'Ativo' },
  { id: 'consumo', nome: 'Consumo' },
];

// Classe sugerida pelo pote, até você escolher outra.
const CLASSE_DO_POTE = { essenciais: 'essencial', liberdade: 'ativo', educacao: 'ativo', lazer: 'consumo', doacoes: 'consumo' };

const ehGasto = (l) => l.tipo === 'saida' && !acharPote(l.pote)?.guardar;

/** Até 3 meses anteriores com registro completo. Se você começou no meio de um mês, ele não conta. */
export function mesesComparaveis(lancamentos, mes) {
  const primeira = lancamentos.map((l) => l.data).sort()[0];
  if (!primeira) return [];
  const comecouCedo = Number(primeira.slice(8)) <= 5;
  const primeiroCompleto = comecouCedo ? primeira.slice(0, 7) : somarMeses(primeira.slice(0, 7), 1);
  return [1, 2, 3].map((n) => somarMeses(mes, -n)).filter((m) => m >= primeiroCompleto);
}

/** Os números do topo do relatório. Taxas ficam null quando não há como calcular. */
export function numerosDoMes(lancamentos, mes) {
  const calcular = (m) => {
    const lista = doMes(lancamentos, m);
    const total = resumir(lista);
    const daOrigem = (origem) => somar(lista.filter((l) => l.origem === origem).map((l) => l.valor));
    return {
      ...total,
      extra: daOrigem('extra'),
      poupanca: total.entrou > 0 ? total.guardado / total.entrou : null,
      liberdade: total.saiu > 0 ? daOrigem('passiva') / total.saiu : null,
    };
  };
  const comparaveis = mesesComparaveis(lancamentos, mes);
  const media = (campo) => comparaveis.length
    ? Math.round(somar(comparaveis.map((m) => calcular(m)[campo])) / comparaveis.length) : null;
  return {
    atual: calcular(mes),
    anterior: calcular(somarMeses(mes, -1)),
    media: { meses: comparaveis.length, entrou: media('entrou'), saiu: media('saiu') },
  };
}

/** Gasto de cada pote neste mês e no anterior, do maior para o menor, com as 3 maiores categorias. */
export function gastosPorPote(lancamentos, mes) {
  const deste = doMes(lancamentos, mes).filter(ehGasto);
  const anterior = doMes(lancamentos, somarMeses(mes, -1)).filter(ehGasto);
  const total = (lista, pote) => somar(lista.filter((l) => l.pote === pote.id).map((l) => l.valor));
  return POTES.filter((p) => !p.guardar)
    .map((pote) => ({
      pote,
      valor: total(deste, pote),
      anterior: total(anterior, pote),
      categorias: [...somarPor(deste.filter((l) => l.pote === pote.id && l.categoria), (l) => l.categoria)]
        .sort((a, b) => b[1] - a[1]).slice(0, 3),
    }))
    .filter((g) => g.valor > 0 || g.anterior > 0)
    .sort((a, b) => b.valor - a.valor);
}

/**
 * Gastos recorrentes: mesmo valor e descrição parecida em 2 meses ou mais.
 * Números e pontuação são ignorados: "Netflix 11/26" e "netflix 12/26" são o mesmo gasto.
 * Conta fixa paga pelo botão "Paguei" conta mesmo que o valor mude, como a luz.
 */
export function acharRecorrentes(lancamentos, mes, config) {
  const grupos = new Map();
  for (const l of lancamentos) {
    if (l.tipo !== 'saida' || !l.descricao || l.parcela || l.divida || l.data.slice(0, 7) > mes) continue;
    const chave = simplificar(l.descricao.replace(/[^\p{L}\s]/gu, ' '));
    if (!chave) continue;
    const id = l.conta ?? `${chave}|${l.valor}`;
    const grupo = grupos.get(id) ?? { chave, meses: new Set(), ultimo: l };
    grupo.meses.add(l.data.slice(0, 7));
    if (l.data >= grupo.ultimo.data) grupo.ultimo = l;
    grupos.set(id, grupo);
  }
  const porChave = new Map(); // se o preço mudou, vale o mais recente
  for (const g of grupos.values()) {
    const ativo = g.meses.size >= 2 && g.ultimo.data.slice(0, 7) >= somarMeses(mes, -1);
    if (ativo && !(porChave.get(g.chave)?.ultimo.data > g.ultimo.data)) porChave.set(g.chave, g);
  }
  return [...porChave.values()]
    .map(({ chave, meses, ultimo }) => ({
      chave, meses: meses.size, nome: ultimo.descricao, valor: ultimo.valor,
      classe: config.classes[chave] ?? CLASSE_DO_POTE[ultimo.pote],
    }))
    .sort((a, b) => b.valor - a.valor);
}

/**
 * Saldo previsto para o fim do mês atual, só com o dinheiro que já entrou.
 * Contas fixas (moradia, contas e recorrentes) não são multiplicadas pelos dias que faltam.
 * "aPagar" é a soma das contas fixas ainda não pagas.
 */
export function projetarSaldo(lancamentos, hoje, recorrentes, aPagar = 0) {
  const [ano, m, dia] = hoje.split('-').map(Number);
  const deste = doMes(lancamentos, hoje.slice(0, 7));
  const total = resumir(deste);
  if (dia < 5 || total.entrou === 0 || total.saiu === 0) return null;
  const fixos = new Set(recorrentes.map((r) => r.nome));
  const variaveis = deste.filter((l) => ehGasto(l) && l.data <= hoje && !l.conta && !l.parcela && !l.divida
    && !['Moradia', 'Contas'].includes(l.categoria) && !fixos.has(l.descricao));
  const diasQueFaltam = new Date(ano, m, 0).getDate() - dia;
  return Math.round(total.saldo - aPagar - (somar(variaveis.map((l) => l.valor)) / dia) * diasQueFaltam);
}

/**
 * Até 3 sugestões, no máximo uma de cada tipo, da mais útil para a menos.
 * "meta" é a situação da meta principal. Cada sugestão: { tipo, texto, chave? }.
 */
export function gerarSugestoes({ lancamentos, mes, config, meta, hoje }) {
  const gastos = doMes(lancamentos, mes).filter((l) => ehGasto(l) && !l.divida); // pagar dívida não é exagero
  const anteriores = mesesComparaveis(lancamentos, mes);
  const porCategoria = somarPor(gastos, nomeDaCategoria);
  const mediaDe = (nome) => somar(lancamentos
    .filter((l) => ehGasto(l) && anteriores.includes(l.data.slice(0, 7)) && nomeDaCategoria(l) === nome)
    .map((l) => l.valor)) / (anteriores.length || 1);

  const regras = [
    function categoriaQueCresceu() {
      const [maior] = [...porCategoria]
        .map(([nome, valor]) => ({ nome, valor, media: mediaDe(nome) }))
        .filter((c) => c.media > 0 && c.valor > c.media * (1 + REGRAS.aumento) && c.valor - c.media >= REGRAS.aumentoMinimo)
        .sort((a, b) => (b.valor - b.media) - (a.valor - a.media));
      if (!maior) return null;
      const base = anteriores.length === 1 ? 'no mês anterior' : `na média dos ${anteriores.length} meses anteriores`;
      return { texto: `Você gastou ${Math.round((maior.valor / maior.media - 1) * 100)}% a mais com ${maior.nome} do que ${base}: ${dinheiro(maior.valor)} contra ${dinheiro(Math.round(maior.media))}.` };
    },

    function assinatura() {
      const r = acharRecorrentes(lancamentos, mes, config).find((x) => x.classe === 'consumo'
        && !(config.aindaUso[x.chave] && mes < somarMeses(config.aindaUso[x.chave], REGRAS.mesesSemPerguntar)));
      return r && { chave: r.chave, texto: `${r.nome}: ${dinheiro(r.valor)} por mês, já são ${r.meses} meses. Você ainda usa?` };
    },

    function simulacao() {
      if (mes !== hoje.slice(0, 7) || !meta || meta.completa || !meta.ritmo || !meta.falta) return null;
      const [maior] = [...new Set(lancamentos.filter((l) => l.pote === 'lazer').map(nomeDaCategoria))]
        .map((nome) => ({ nome, mensal: mediaDe(nome) || porCategoria.get(nome) || 0 }))
        .sort((a, b) => b.mensal - a.mensal);
      if (!maior) return null;
      const meses = Math.round(meta.falta / meta.ritmo - meta.falta / (meta.ritmo + maior.mensal / 2));
      return meses >= 1 && { texto: `Se cortar metade de ${maior.nome} e guardar a diferença, ${meta.meta.nome} chega ${meses} ${meses === 1 ? 'mês' : 'meses'} antes.` };
    },

    function cafezinho() {
      const pequenos = gastos.filter((l) => l.pote !== 'essenciais' && l.valor <= REGRAS.pequenoGasto);
      const [maior] = [...Map.groupBy(pequenos, nomeDaCategoria)]
        .map(([nome, lista]) => ({ nome, vezes: lista.length, total: somar(lista.map((l) => l.valor)) }))
        .filter((g) => g.vezes >= REGRAS.pequenasCompras)
        .sort((a, b) => b.total - a.total);
      return maior && { texto: `${maior.vezes} compras de até ${dinheiro(REGRAS.pequenoGasto)} em ${maior.nome} somaram ${dinheiro(maior.total)} no mês. Em um ano, seriam ${dinheiro(maior.total * 12)}.` };
    },

    function fimDeSemana() {
      const lazer = gastos.filter((l) => l.pote === 'lazer');
      const noFds = lazer.filter((l) => [0, 6].includes(new Date(`${l.data}T12:00`).getDay()));
      const parte = somar(noFds.map((l) => l.valor)) / somar(lazer.map((l) => l.valor));
      return noFds.length >= REGRAS.comprasNoFds && parte >= REGRAS.fimDeSemana
        && { texto: `${Math.round(parte * 100)}% do seu gasto com Lazer foi em sábados e domingos. Definir um valor antes do fim de semana pode ajudar.` };
    },
  ];

  return regras
    .map((regra) => { const s = regra(); return s && { tipo: regra.name, ...s }; })
    .filter(Boolean)
    .slice(0, REGRAS.maximo);
}

function nomeDaCategoria(l) {
  return l.categoria || `${acharPote(l.pote).nome} (sem categoria)`;
}

/** Map de nome → soma dos valores. */
function somarPor(lancamentos, nomear) {
  const somas = new Map();
  for (const l of lancamentos) somas.set(nomear(l), (somas.get(nomear(l)) ?? 0) + l.valor);
  return somas;
}
