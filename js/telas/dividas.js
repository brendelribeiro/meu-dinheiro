// Dívidas: cadastro (#/dividas/nova, #/dividas/<id>), a lista na tela Metas e o resumo no Início.
import { excluir, listar, salvar } from '../banco.js';
import { somar } from '../calculos.js';
import { arrumarAoSair, barraMeta } from '../componentes.js';
import { carregarConfig, percentuaisDo, PERCENTUAIS_PADRAO, salvarConfig } from '../config.js';
import {
  avaliarDividas, DIVISAO_COM_DIVIDAS, jurosDoMes, reservaInicial, simularQuitacao, valorPorMes,
} from '../dividas.js';
import { diaNoMes, dinheiro, hoje, lerValor, mesPorExtenso, numero, somarMeses } from '../formato.js';
import { avisar, html } from '../interface.js';
import { semErros } from './metas-formularios.js';

const porcento = (n) => `${String(n).replace('.', ',')}%`;

/** Tudo o que as telas mostram sobre o plano de quitar as dívidas. */
export function planoDeQuitacao(situacoes, lancamentos, config, reserva, dia) {
  const pendentes = situacoes.filter((s) => !s.quitada);
  const mes = dia.slice(0, 7);
  const porMes = valorPorMes(pendentes, lancamentos, config, mes);
  const simulacao = simularQuitacao(pendentes, porMes);
  // O pagamento deste mês é o primeiro da simulação.
  const quando = (n) => n && mesPorExtenso(diaNoMes(somarMeses(mes, n - 1), 1));
  const minimo = reservaInicial(lancamentos, config, mes);
  return {
    pendentes, porMes, simulacao, quando, minimo, reserva,
    total: somar(pendentes.map((s) => s.falta)),
    juros: jurosDoMes(pendentes),
    reservaPronta: minimo > 0 && reserva.guardado >= minimo,
  };
}

/** Uma frase com a previsão, ou um alerta se o dinheiro não cobre os juros. */
function textoPlano({ porMes, simulacao, quando, juros }) {
  if (porMes === 0) return html`<p><a href="#/config">Informe sua renda</a> para ver quando você quita tudo.</p>`;
  if (!simulacao.meses) {
    return html`<p class="alerta">${dinheiro(porMes)} por mês não bastam: só os juros somam cerca de ${dinheiro(juros)}.
      Negociar a taxa ou o valor com o credor vem antes de pagar mais.</p>`;
  }
  return html`<p>Com <b>${dinheiro(porMes)} por mês</b>, você quita tudo em <b>${quando(simulacao.meses)}</b>${
    simulacao.juros > 0 && ` e paga cerca de ${dinheiro(simulacao.juros)} de juros`}.</p>`;
}

function textoReserva({ reservaPronta, reserva, minimo, pendentes }) {
  if (minimo === 0) return null;
  return reservaPronta
    ? html`<p>Sua reserva já cobre 1 mês de essenciais. Agora Meu Ouro também ajuda a quitar ${pendentes[0].divida.nome}.</p>`
    : html`<p>Meu Ouro vai primeiro para a reserva de 1 mês de essenciais (${dinheiro(reserva.guardado)} de ${dinheiro(minimo)}), para um imprevisto não virar dívida nova.</p>`;
}

/** No Início, enquanto houver dívidas, ocupa o lugar da meta principal. */
export function lembreteDivida(plano) {
  const [primeira] = plano.pendentes;
  return html`<a class="lembrete" href="#/metas">
    <h2>Quitar ${primeira.divida.nome}</h2>
    ${barraMeta(primeira.progresso)}
    <p class="meta-numeros"><b>${Math.floor(primeira.progresso * 100)}% quitada</b> faltam ${dinheiro(primeira.falta)}</p>
    <p>${plano.simulacao.meses
      ? `Todas as dívidas: ${dinheiro(plano.total)}. No ritmo planejado, acabam em ${plano.quando(plano.simulacao.meses)}.`
      : `Todas as dívidas: ${dinheiro(plano.total)}. Veja o plano em Metas.`}</p>
  </a>`;
}

/** Na tela Metas, antes das outras metas. Os botões Pagar usam a janela de contas. */
export function secaoDividas(plano, situacoes) {
  const quitadas = situacoes.filter((s) => s.quitada);
  return html`<section class="dividas">
    <div class="contas-topo"><h2>Dívidas</h2><a class="secundario" href="#/dividas/nova">+ Nova dívida</a></div>
    ${plano.pendentes.length === 0
      ? html`<p>${quitadas.length ? 'Nenhuma dívida em aberto.' : 'Tem cheque especial, empréstimo ou fatura atrasada? Registre para ver qual pagar primeiro e quando acaba.'}</p>`
      : html`<p class="total-dividas">Faltam <b>${dinheiro(plano.total)}</b></p>
        ${textoPlano(plano)}${textoReserva(plano)}
        ${simulador(plano)}
        <div class="metas">${plano.pendentes.map((s, i) => cartaoDivida(s, i, plano))}</div>`}
    ${quitadas.length > 0 && html`<p>Quitadas: ${quitadas.map((s) => s.divida.nome).join(', ')}.</p>`}
  </section>`;
}

// ---------- Simulador: "e se eu pagar R$ X por mês?" ----------

function simulador(plano) {
  return html`<form class="simular" novalidate>
    <h3>Quanto separar por mês?</h3>
    <label>Se eu pagar por mês
      <input name="valor" inputmode="decimal" placeholder="${numero(plano.porMes || 0)}"></label>
    <p aria-live="polite" data-resultado>${textoMinimo(plano)}</p>
  </form>`;
}

/** Abaixo disto a dívida cresce: os juros do mês mais as parcelas mínimas. */
function minimoPorMes({ pendentes, juros }) {
  return Math.max(juros, somar(pendentes.map((s) => Math.min(s.divida.parcela, s.falta))));
}

function textoMinimo(plano) {
  return `Digite um valor para ver quando acaba. Com menos de ${dinheiro(minimoPorMes(plano) + 1)} por mês, a dívida não diminui.`;
}

/** Liga o simulador da tela Metas. Só calcula; não muda nada guardado. */
export function ligarSimulador(area, plano) {
  const form = area.querySelector('.simular');
  if (!form) return;
  const resultado = form.querySelector('[data-resultado]');
  form.addEventListener('submit', (e) => e.preventDefault());
  form.valor.addEventListener('input', () => {
    const valor = lerValor(form.valor.value);
    if (!form.valor.value.trim()) { resultado.textContent = textoMinimo(plano); return; }
    if (!valor) { resultado.textContent = 'Digite um valor como 500 ou 1.250,00.'; return; }
    const sim = simularQuitacao(plano.pendentes, valor);
    if (!sim.meses) {
      resultado.textContent = `${dinheiro(valor)} por mês não bastam: os juros crescem mais rápido. Tente pelo menos ${dinheiro(minimoPorMes(plano) + 1)}.`;
      return;
    }
    const diferenca = plano.simulacao.meses && plano.simulacao.juros - sim.juros;
    resultado.textContent = `Com ${dinheiro(valor)} por mês, você quita tudo em ${plano.quando(sim.meses)} (${sim.meses} ${sim.meses === 1 ? 'mês' : 'meses'})`
      + `${sim.juros > 0 ? ` e paga cerca de ${dinheiro(sim.juros)} de juros` : ''}.`
      + `${diferenca > 0 ? ` São ${dinheiro(diferenca)} a menos de juros que no plano atual.` : ''}`
      + ` Pague primeiro ${plano.pendentes[0].divida.nome}.`;
  });
}

function cartaoDivida({ divida, pago, falta, progresso }, i, { simulacao, quando, pendentes }) {
  const fim = simulacao.meses && quando(simulacao.fim[divida.id]);
  return html`<article class="meta">
    <div class="meta-topo"><h3>${divida.nome}</h3>
      ${i === 0 && pendentes.length > 1 && html`<span class="selo">Pague esta primeiro</span>`}</div>
    ${barraMeta(progresso)}
    <p class="meta-numeros"><b>${Math.floor(progresso * 100)}%</b> ${dinheiro(pago)} de ${dinheiro(divida.valor)}</p>
    <p>Faltam ${dinheiro(falta)}${divida.juros > 0 && `, com juros de ${porcento(divida.juros)} ao mês`}.
      ${divida.parcela > 0 && `Parcela de ${dinheiro(divida.parcela)}${divida.dia ? ` no dia ${divida.dia}` : ''}.`}
      ${fim && `Acaba em ${fim}.`}</p>
    <div class="meta-acoes">
      <button class="${i === 0 ? 'principal' : 'secundario'}" type="button" data-pagar="${i}" aria-label="Pagar ${divida.nome}">Pagar</button>
      <a class="secundario" href="#/dividas/${divida.id}">Atualizar</a>
    </div>
  </article>`;
}

// ---------- Fim das dívidas: voltar os potes ao normal ----------

export function cartaoQuitou(config, mes, plano, situacoes) {
  if (plano.pendentes.length > 0 || !percentuaisDo(config, mes).dividas) return null;
  return html`<section class="decidir">
    <h2>${situacoes.length ? 'Você quitou todas as dívidas!' : 'Nenhuma dívida registrada'}</h2>
    <p>O pote Quitar dívidas ainda recebe ${percentuaisDo(config, mes).dividas}% das entradas. Quer voltar à divisão anterior?</p>
    <div class="meta-acoes">
      <button class="principal" type="button" data-voltar-potes>Voltar à divisão anterior</button>
      <a class="secundario" href="#/config">Escolher outra</a>
    </div>
  </section>`;
}

export function ligarQuitou(area, config, mes, redesenhar) {
  area.querySelector('[data-voltar-potes]')?.addEventListener('click', async () => {
    await salvarConfig(config, { percentuais: config.percentuaisAntes ?? PERCENTUAIS_PADRAO, mes, percentuaisAntes: null });
    avisar('Potes de volta à divisão anterior.');
    await redesenhar();
  });
}

// ---------- Cadastro ----------

/** "valorInicial" vem do que sobrou de uma fatura, em centavos. */
export async function telaDividas(area, id, valorInicial) {
  if (!id) { location.replace('#/metas'); return; }
  const [dividas, lancamentos, config] = await Promise.all([listar('dividas'), listar('lancamentos'), carregarConfig()]);
  const situacao = avaliarDividas(dividas, lancamentos).find((s) => s.divida.id === id);
  if (id !== 'nova' && !situacao) {
    area.innerHTML = html`<h1>Dívida não encontrada</h1><p><a href="#/metas">Voltar às metas</a></p>`;
    return;
  }
  const divida = situacao?.divida;
  const mes = hoje().slice(0, 7);
  const sobra = !divida && /^\d{1,11}$/.test(valorInicial ?? '') ? Number(valorInicial) : 0;
  const devido = situacao?.falta || sobra;
  const semPote = !divida && !percentuaisDo(config, mes).dividas;

  area.innerHTML = html`
    <h1>${divida ? `Atualizar: ${divida.nome}` : 'Nova dívida'}</h1>
    <form class="form-meta" novalidate autocomplete="off">
      <div><label><span class="rotulo">Para quem ou o quê?</span>
        <input name="nome" maxlength="40" placeholder="Cheque especial" aria-describedby="erro-nome" value="${divida?.nome ?? (sobra ? 'Fatura do cartão' : '')}"></label>
        <p class="erro" id="erro-nome" role="alert"></p></div>
      <div class="dupla">
        <div><label><span class="rotulo">Quanto você deve hoje?</span>
          <input name="valor" inputmode="decimal" placeholder="0,00" aria-describedby="erro-valor ajuda-valor" value="${devido ? numero(devido) : ''}"></label>
          <p class="erro" id="erro-valor" role="alert"></p>
          ${divida && html`<small id="ajuda-valor">Se os juros aumentaram a dívida, corrija aqui.</small>`}</div>
        <div><label><span class="rotulo">Juros por mês, em % <small>opcional</small></span>
          <input name="juros" inputmode="decimal" placeholder="0" aria-describedby="erro-juros" value="${divida?.juros ? String(divida.juros).replace('.', ',') : ''}"></label>
          <p class="erro" id="erro-juros" role="alert"></p></div>
        <div><label><span class="rotulo">Parcela mínima <small>opcional</small></span>
          <input name="parcela" inputmode="decimal" placeholder="0,00" aria-describedby="erro-parcela" value="${divida?.parcela ? numero(divida.parcela) : ''}"></label>
          <p class="erro" id="erro-parcela" role="alert"></p></div>
        <div><label><span class="rotulo">Dia do vencimento <small>opcional</small></span>
          <input name="dia" inputmode="numeric" maxlength="2" placeholder="10" aria-describedby="erro-dia" value="${divida?.dia || ''}"></label>
          <p class="erro" id="erro-dia" role="alert"></p></div>
      </div>
      <small>Com parcela e dia, ela aparece nas contas do mês.</small>
      ${semPote && html`<label class="marcar"><input type="checkbox" name="potes" checked>
        <span>Separar ${DIVISAO_COM_DIVIDAS.dividas}% das entradas para quitar dívidas. Liberdade fica em 0%, Educação e Lazer em 5%, até você quitar tudo.</span></label>`}
      <div class="acoes">
        <button class="principal" type="submit">Salvar</button>
        <a class="secundario" href="#/metas">Cancelar</a>
        ${divida && html`<button class="texto" type="button" data-excluir>Excluir dívida</button>`}
      </div>
    </form>`;

  const form = area.querySelector('form');
  arrumarAoSair(form.valor, lerValor, numero);
  arrumarAoSair(form.parcela, lerValor, numero);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const texto = (nome) => form.elements[nome].value.trim();
    const valor = lerValor(texto('valor'));
    const juros = texto('juros') === '' ? 0 : /^\d{1,3}([.,]\d{1,2})?$/.test(texto('juros')) ? Number(texto('juros').replace(',', '.')) : null;
    const parcela = texto('parcela') === '' ? 0 : lerValor(texto('parcela'));
    const dia = texto('dia') === '' ? 0 : /^\d{1,2}$/.test(texto('dia')) ? Number(texto('dia')) : 99;
    const certo = semErros(form, {
      nome: !texto('nome') && 'Escreva um nome, como Cheque especial.',
      valor: !valor && 'Digite quanto você deve, como 2.500.',
      juros: juros === null && 'Digite só o número, como 8 ou 12,5.',
      parcela: parcela === null && 'Digite um valor, como 300, ou deixe em branco.',
      dia: dia > 31 && 'Digite um dia, de 1 a 31, ou deixe em branco.',
    });
    if (!certo) return;
    try {
      // "valor" guarda o total: o que você deve hoje mais o que já pagou.
      await salvar('dividas', {
        desde: mes, pulados: [], ...divida,
        nome: texto('nome'), valor: valor + (situacao?.pago ?? 0), juros, parcela, dia,
      });
      const mudarPotes = form.potes?.checked;
      if (mudarPotes) {
        await salvarConfig(config, { percentuais: DIVISAO_COM_DIVIDAS, mes, percentuaisAntes: percentuaisDo(config, mes) });
      }
      avisar(`${texto('nome')}: dívida salva.${mudarPotes ? ' Os potes já separam 20% para quitar.' : ''}`);
      location.hash = '#/metas';
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível salvar. Tente de novo.');
    }
  });

  area.querySelector('[data-excluir]')?.addEventListener('click', async () => {
    await excluir('dividas', divida);
    avisar(`${divida.nome}: dívida excluída. Os pagamentos continuam no extrato.`, {
      nome: 'Desfazer',
      fazer: async () => {
        await salvar('dividas', divida);
        if (location.hash === '#/metas') window.dispatchEvent(new Event('hashchange'));
      },
    });
    location.hash = '#/metas';
  });

  (sobra ? form.juros : form.nome).focus();
}
