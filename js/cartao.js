// Cartão de crédito: em qual fatura cai cada compra, parcelas e o que falta pagar.
// A compra conta no pote no dia em que é feita. Pagar a fatura não conta como gasto de novo.
import { somar } from './calculos.js';
import { diaNoMes, somarMeses } from './formato.js';

/** Mês da fatura de uma compra. No dia do fechamento, a compra já vai para a próxima. */
export function faturaDe(data, cartao) {
  const mes = data.slice(0, 7);
  return data < diaNoMes(mes, cartao.fecha) ? mes : somarMeses(mes, 1);
}

/** Cada parcela cai uma fatura depois da anterior. */
function faturaDoLancamento(l, cartao) {
  return l.parcela ? somarMeses(faturaDe(l.parcela.compra, cartao), l.parcela.n - 1) : faturaDe(l.data, cartao);
}

/**
 * Lançamentos de uma compra. "parcelas" divide o valor em meses seguidos; os centavos que
 * sobram ficam na primeira. Todas levam o mesmo "grupo", para excluir a compra inteira.
 */
export function lancamentosDaCompra({ parcelas = 1, ...compra }) {
  if (!compra.cartao || parcelas < 2) return [compra];
  const base = Math.floor(compra.valor / parcelas);
  const grupo = crypto.randomUUID();
  const [mes, dia] = [compra.data.slice(0, 7), Number(compra.data.slice(8))];
  return Array.from({ length: parcelas }, (_, i) => ({
    ...compra,
    valor: i === 0 ? compra.valor - base * (parcelas - 1) : base,
    data: diaNoMes(somarMeses(mes, i), dia),
    parcela: { n: i + 1, de: parcelas, grupo, compra: compra.data },
  }));
}

/**
 * Faturas com compras, da mais antiga para a mais nova.
 * "pagamentos" vem da tabela faturas: { id: mês, total, valor, data }. O "total" é quanto a
 * fatura somava ao ser paga; uma compra lançada depois volta a aparecer como falta.
 */
export function listarFaturas(lancamentos, pagamentos, cartao, hoje) {
  if (!cartao) return [];
  const grupos = Map.groupBy(lancamentos.filter((l) => l.cartao && l.tipo === 'saida'), (l) => faturaDoLancamento(l, cartao));
  return [...grupos].sort(([a], [b]) => a.localeCompare(b)).map(([mes, itens]) => {
    const total = somar(itens.map((l) => l.valor));
    const pagamento = pagamentos.find((p) => p.id === mes);
    const fecha = diaNoMes(mes, cartao.fecha);
    return {
      mes, itens, total, pagamento, fecha,
      vence: diaNoMes(cartao.vence > cartao.fecha ? mes : somarMeses(mes, 1), cartao.vence),
      falta: Math.max(0, total - (pagamento?.total ?? 0)),
      estado: fecha <= hoje ? 'fechada' : mes === faturaDe(hoje, cartao) ? 'aberta' : 'futura',
    };
  });
}
