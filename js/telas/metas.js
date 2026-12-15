// Tela Metas: lista das metas, quanto falta e quando chegam.
import { listar, salvar } from '../banco.js';
import { somar } from '../calculos.js';
import { arrumarAoSair, barraMeta } from '../componentes.js';
import { atualizarConfig, carregarConfig } from '../config.js';
import { dataBR, diasEntre, dinheiro, hoje, lerValor, mesPorExtenso, numero } from '../formato.js';
import { avisar, html } from '../interface.js';
import { avaliarDividas, contaDaDivida } from '../dividas.js';
import { avaliarMetas, carregarMetas } from '../metas.js';
import { janelaDePagamento, ligarPagamentos } from './contas.js';
import { cartaoQuitou, ligarQuitou, ligarSimulador, planoDeQuitacao, secaoDividas } from './dividas.js';
import { formularioDeposito, formularioMeta } from './metas-formularios.js';

/**
 * #/metas                      lista
 * #/metas/nova                 nova meta
 * #/metas/<meta>               editar meta
 * #/metas/<meta>/deposito      novo depósito ou resgate
 * #/metas/deposito/<item>      editar um depósito ou resgate
 */
export async function telaMetas(area, parte1, parte2) {
  if (parte1 === 'deposito') return formularioDeposito(area, { idLancamento: parte2 });
  if (parte2 === 'deposito') return formularioDeposito(area, { idMeta: parte1 });
  if (parte1) return formularioMeta(area, parte1 === 'nova' ? null : parte1);

  const [metas, lancamentos, config, dividas] = await Promise.all(
    [carregarMetas(), listar('lancamentos'), carregarConfig(), listar('dividas')]);
  const mes = hoje().slice(0, 7);
  const situacaoDividas = avaliarDividas(dividas, lancamentos);
  const situacoes = avaliarMetas(metas, lancamentos, config, hoje());
  const realizadas = metas.filter((m) => m.realizadaEm);
  const total = Math.max(0, somar(situacoes.map((s) => s.guardado)));
  const aplicado = Math.min(config.ouroAplicado, total);

  const plano = planoDeQuitacao(situacaoDividas, lancamentos, config, situacoes.find((s) => s.meta.id === 'reserva'), hoje());

  area.innerHTML = html`
    <header class="topo-inicio">
      <h1>Metas</h1>
      <a class="secundario" href="#/metas/nova">+ Nova meta</a>
    </header>
    ${cartaoQuitou(config, mes, plano, situacaoDividas)}
    ${secaoDividas(plano, situacaoDividas)}
    ${janelaDePagamento()}
    <div class="metas">
      ${[...situacoes].sort((a, b) => b.principal - a.principal).map(cartaoMeta)}
    </div>

    <section class="ouro">
      <h2>Meu Ouro: ${dinheiro(total)}</h2>
      <p>${dinheiro(total - aplicado)} parado e ${dinheiro(aplicado)} aplicado, rendendo.</p>
      <form class="linha-ouro" novalidate autocomplete="off">
        <label><span class="rotulo">Quanto está aplicado?</span>
          <input name="aplicado" inputmode="decimal" placeholder="0,00" aria-describedby="erro-aplicado"
            value="${aplicado ? numero(aplicado) : ''}"></label>
        <button class="secundario" type="submit">Atualizar</button>
      </form>
      <p class="erro" id="erro-aplicado" role="alert"></p>
    </section>

    ${realizadas.length > 0 && html`<section class="realizadas">
      <h2>Realizadas</h2>
      <ul>${realizadas.map((m) => html`<li><span>${m.nome}<small>${dataBR(m.realizadaEm)}</small></span><b>${dinheiro(m.valor)}</b></li>`)}</ul>
    </section>`}`;

  const redesenhar = () => area.isConnected && telaMetas(area);
  ligarPagamentos(area, plano.pendentes.map((s) => ({ conta: contaDaDivida(s), mes, falta: s.falta, extra: true })), redesenhar);
  ligarQuitou(area, config, mes, redesenhar);
  ligarSimulador(area, plano);
  const aoClicar = (seletor, acao) => area.querySelectorAll(seletor).forEach((botao) =>
    botao.addEventListener('click', async () => {
      botao.disabled = true;
      try {
        await acao(situacoes.find((s) => s.meta.id === botao.value));
        await redesenhar();
      } catch (erro) {
        console.error(erro);
        botao.disabled = false;
        avisar('Não foi possível salvar. Tente de novo.');
      }
    }));

  aoClicar('[data-principal]', async ({ meta }) => {
    await atualizarConfig({ metaPrincipal: meta.id });
    avisar(`${meta.nome} agora é a sua meta principal.`);
  });

  aoClicar('[data-realizar]', async ({ meta }) => {
    await salvar('metas', { ...meta, realizadaEm: hoje() });
    avisar(`${meta.nome}: realizada. Parabéns!`, {
      nome: 'Desfazer',
      fazer: async () => { await salvar('metas', meta); await redesenhar(); },
    });
  });

  const form = area.querySelector('.linha-ouro');
  arrumarAoSair(form.aplicado, lerValor, numero);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const texto = form.aplicado.value.trim();
    const valor = /^0*(,0*)?$/.test(texto) ? 0 : lerValor(texto);
    const erro = valor === null ? 'Digite um valor, como 1.000.'
      : valor > total ? `Meu Ouro tem ${dinheiro(total)}. Se o investimento rendeu, registre o rendimento como depósito.` : '';
    area.querySelector('#erro-aplicado').textContent = erro;
    if (erro) return form.aplicado.focus();
    await atualizarConfig({ ouroAplicado: valor });
    avisar('Atualizado.');
    await redesenhar();
  });
}

function cartaoMeta(s) {
  const { meta } = s;
  return html`<article class="meta ${s.principal && 'principal-meta'}">
    <div class="meta-topo">
      <h2>${meta.nome}</h2>
      ${s.principal && html`<span class="selo">Meta principal</span>`}
    </div>
    ${meta.porque && html`<p class="porque">“${meta.porque}”</p>`}
    ${s.alvo > 0
      ? html`${barraMeta(s.progresso)}
        <p class="meta-numeros"><b>${Math.floor(s.progresso * 100)}%</b> ${dinheiro(s.guardado)} de ${dinheiro(s.alvo)}${
          meta.id === 'reserva' && !meta.valor && ' (sugestão: 6 meses de gastos essenciais)'}</p>
        ${textosDaMeta(s).map((t) => html`<p>${t}</p>`)}`
      : html`<p>Guardado: ${dinheiro(s.guardado)}. <a href="#/metas/${meta.id}">Defina o valor da reserva</a> ou
          <a href="#/config">informe sua renda</a> para receber uma sugestão.</p>`}
    <div class="meta-acoes">
      ${s.completa && meta.id !== 'reserva' && html`<button class="principal" type="button" data-realizar value="${meta.id}">Marcar como realizada</button>`}
      <a class="${s.completa ? 'secundario' : 'principal'}" href="#/metas/${meta.id}/deposito">Depositar</a>
      <a class="secundario" href="#/metas/${meta.id}">Editar</a>
      ${!s.principal && html`<button class="texto" type="button" data-principal value="${meta.id}">Tornar principal</button>`}
    </div>
  </article>`;
}

/** Frases sobre quanto falta, quanto guardar e quando a meta chega. */
export function textosDaMeta(s) {
  if (s.completa) return ['Meta alcançada.'];
  const prazo = s.meta.prazo && dataBR(s.meta.prazo);
  const textos = [];
  if (!prazo) textos.push(`Faltam ${dinheiro(s.falta)}.`);
  else if (s.diasAtePrazo <= 0) textos.push(`Faltam ${dinheiro(s.falta)}. O prazo era ${prazo}: vale escolher uma nova data.`);
  else if (s.diasAtePrazo <= 31) textos.push(`Faltam ${dinheiro(s.falta)} até ${prazo}.`);
  else textos.push(`Faltam ${dinheiro(s.falta)}. Para chegar em ${prazo}, guarde ${dinheiro(s.porMes)} por mês (${dinheiro(s.porSemana)} por semana).`);
  textos.push(textoPrevisao(s));
  return textos;
}

/** O "eu do futuro": valor e data concretos, no ritmo atual. */
export function textoPrevisao({ meta, alvo, previsao }) {
  if (!previsao) return 'Faça um depósito para ver quando você chega lá.';
  if (diasEntre(hoje(), previsao) > 365 * 30) return 'No ritmo atual, levaria mais de 30 anos.';
  const atraso = meta.prazo ? diasEntre(meta.prazo, previsao) : 0;
  const meses = Math.round(atraso / 30.44);
  const comparacao = !meta.prazo ? '' : meses < 1 ? ', dentro do prazo' : `, ${meses} ${meses === 1 ? 'mês' : 'meses'} depois do prazo`;
  return `No ritmo atual, você terá ${dinheiro(alvo)} em ${mesPorExtenso(previsao)}${comparacao}.`;
}
