// Desejos na tela: usados no Início (só os prontos para decidir) e no Relatório (todos).
import { excluir, salvar, salvarJuntos } from '../banco.js';
import { lancamentosDaCompra } from '../cartao.js';
import { dinheiro, hoje } from '../formato.js';
import { avisar, html } from '../interface.js';
import { tempoRestante } from '../desejos.js';
import { diasDeMeta } from '../metas.js';

/** Um desejo com seus botões. "pronto" = as 48 horas já passaram. */
export function cartaoDesejo(d, pronto) {
  return html`<li class="desejo ${pronto && 'pronto'}">
    <p><b>${d.nome}</b>, ${dinheiro(d.valor)}${pronto ? '. Ainda quer?' : html`<small>${tempoRestante(d.liberaEm)}</small>`}</p>
    <div class="meta-acoes">
      <button class="${pronto ? 'principal' : 'secundario'}" type="button" data-desejo="desistir" value="${d.id}">Não quero mais</button>
      <button class="secundario" type="button" data-desejo="comprar" value="${d.id}">${pronto ? 'Sim, comprei' : 'Já comprei'}</button>
      ${!pronto && html`<button class="texto" type="button" data-desejo="excluir" value="${d.id}">Excluir</button>`}
    </div>
  </li>`;
}

/** Liga os botões dos desejos. "principal" é a situação da meta principal. */
export function ligarDesejos(area, desejos, principal, redesenhar) {
  const acoes = {
    async desistir(d) {
      await salvar('desejos', { ...d, decisao: 'desisti', decididoEm: hoje() });
      const dias = principal.completa ? 0 : diasDeMeta(d.valor, principal.ritmo);
      avisarComDesfazer(`${dinheiro(d.valor)} salvos${dias > 0 ? `, ou ${dias} ${dias === 1 ? 'dia' : 'dias'} de ${principal.meta.nome}` : ''}.`,
        () => salvar('desejos', d));
    },
    async comprar(d) {
      const gasto = { tipo: 'saida', valor: d.valor, data: hoje(), descricao: d.nome, pote: d.pote, categoria: d.categoria, origem: '',
        ...(d.cartao && { cartao: true, parcelas: d.parcelas }) };
      const salvos = await salvarJuntos({
        desejos: [{ ...d, decisao: 'comprei', decididoEm: hoje() }],
        lancamentos: lancamentosDaCompra(gasto),
      });
      avisarComDesfazer(`${d.nome}: gasto registrado hoje.`, () => salvarJuntos({
        desejos: [d],
        lancamentos: salvos.lancamentos.map((l) => ({ ...l, excluidoEm: new Date().toISOString() })),
      }));
    },
    async excluir(d) {
      await excluir('desejos', d);
      avisarComDesfazer(`${d.nome}: excluído da lista.`, () => salvar('desejos', d));
    },
  };

  const avisarComDesfazer = (texto, desfazer) =>
    avisar(texto, { nome: 'Desfazer', fazer: async () => { await desfazer(); await redesenhar(); } });

  for (const botao of area.querySelectorAll('[data-desejo]')) {
    botao.addEventListener('click', async () => {
      botao.disabled = true;
      try {
        await acoes[botao.dataset.desejo](desejos.find((d) => d.id === botao.value));
        await redesenhar();
      } catch (erro) {
        console.error(erro);
        botao.disabled = false;
        avisar('Não foi possível salvar. Tente de novo.');
      }
    });
  }
}
