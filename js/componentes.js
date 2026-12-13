// Pedaços de tela usados em mais de um lugar.
import { dinheiro, numero } from './formato.js';
import { html } from './interface.js';
import { nomeDaMeta } from './metas.js';
import { acharOrigem, acharPote } from './potes.js';

/** Botão de escolha única (um "radio" com aparência de botão). */
export function opcao(nome, valor, texto) {
  return html`<label class="opcao"><input type="radio" name="${nome}" value="${valor}"><span>${texto}</span></label>`;
}

/** Saldo, entradas, gastos e guardado do mês. Recebe o resultado de resumir(). */
export function quadroDoMes(total) {
  return html`<dl class="resumo">
    <div class="resumo-saldo"><dt>Saldo do mês</dt><dd>${dinheiro(total.saldo)}</dd></div>
    <div><dt>Entrou</dt><dd>${dinheiro(total.entrou)}</dd></div>
    <div><dt>Saiu</dt><dd>${dinheiro(total.saiu)}</dd></div>
    <div><dt>Guardado</dt><dd>${dinheiro(total.guardado)}</dd></div>
  </dl>`;
}

/** Nome principal de um lançamento. */
export function titulo(l) {
  return l.descricao || l.categoria || (l.tipo === 'entrada' ? acharOrigem(l.origem) : acharPote(l.pote))?.nome;
}

/** Pote e categoria, origem ou meta, sem repetir o que já está no título. */
export function detalhe(l, metas) {
  if (l.pote === 'ouro' && !l.divida) return `${l.tipo === 'resgate' ? 'Resgate · ' : ''}${nomeDaMeta(metas, l.meta)}`;
  const partes = l.tipo === 'entrada'
    ? ['Entrada', acharOrigem(l.origem)?.nome]
    : [acharPote(l.pote)?.nome, l.categoria];
  if (l.cartao) partes.push(l.parcela ? `Cartão ${l.parcela.n}/${l.parcela.de}` : 'Cartão');
  return partes.filter((p) => p && p !== titulo(l)).join(' · ');
}

/** Valor com sinal: entra dinheiro disponível (+) ou sai (−). */
export function valorComSinal(l) {
  return html`<b class="${l.tipo}">${l.tipo === 'saida' ? '−' : '+'} ${numero(l.valor)}</b>`;
}

/** Endereço para editar um lançamento. Os de Meu Ouro são editados dentro da meta. */
export function linkEditar(l) {
  return l.pote === 'ouro' && !l.divida ? `#/metas/deposito/${l.id}` : `#/registrar/${l.id}`;
}

/** Barra de uma meta, com marcas em 25%, 50% e 75%. */
export function barraMeta(progresso) {
  return html`<span class="barra barra-meta" aria-hidden="true">
    <i style="width:${Math.floor(progresso * 100)}%"></i><s></s><s></s><s></s></span>`;
}

/** Campo grande de valor, usado em Registrar e nos depósitos. */
export function campoValor() {
  return html`<label class="campo-valor">
    <span class="rotulo">Valor</span>
    <span class="caixa-valor"><span aria-hidden="true">R$</span>
      <input name="valor" inputmode="decimal" placeholder="0,00" aria-describedby="erro-valor"></span>
  </label>`;
}

/** Ao sair do campo, arruma o que foi digitado: "80" vira "80,00" e "1/5" vira "01/05/2026". */
export function arrumarAoSair(campo, ler, mostrar) {
  campo.addEventListener('focus', () => campo.select());
  campo.addEventListener('blur', () => {
    const lido = ler(campo.value);
    if (lido) campo.value = mostrar(lido);
  });
}
