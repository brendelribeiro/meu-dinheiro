// Contas fixas: cadastro (#/contas, #/contas/nova, #/contas/<id>) e a lista do mês no Início.
import { excluir, listar, salvar } from '../banco.js';
import { somar } from '../calculos.js';
import { carregarConfig } from '../config.js';
import { arrumarAoSair, campoValor } from '../componentes.js';
import { pagarConta } from '../contas.js';
import { dataBR, dinheiro, hoje, lerData, lerValor, nomeMes, numero } from '../formato.js';
import { avisar, html } from '../interface.js';
import { acharPote, POTES_DE_SAIDA } from '../potes.js';
import { semErros } from './metas-formularios.js';

// ---------- No Início ----------

/** Contas fixas, parcelas de dívidas e faturas do cartão a pagar, em ordem de vencimento. */
export function secaoContas(pendentes, { mesAtual, cadastradas, aberta, cartao }) {
  if (cadastradas === 0 && pendentes.length === 0 && !aberta) {
    return html`<section class="contas"><h2>Contas do mês</h2>
      <p>Cadastre aluguel, luz e outras contas fixas para ver o que ainda falta pagar.</p>
      <a class="secundario" href="#/contas/nova">Cadastrar conta fixa</a></section>`;
  }
  return html`<section class="contas">
    <div class="contas-topo"><h2>Contas do mês</h2><a href="#/contas">Editar contas</a></div>
    ${pendentes.length === 0
      ? html`<p>Todas pagas.</p>`
      : html`<p>Faltam <b>${dinheiro(somar(pendentes.map((p) => p.conta.valor)))}</b></p>
        <ul>${pendentes.map((p, i) => html`<li>
          <span>${p.conta.nome}<small class="${p.vence < hoje() && 'atrasada'}">${textoVencimento(p, mesAtual)}</small></span>
          <b>${numero(p.conta.valor)}</b>
          <button class="secundario" type="button" data-pagar="${i}" aria-label="Paguei ${p.conta.nome}">Paguei</button>
        </li>`)}</ul>`}
    ${aberta && html`<p class="fatura-aberta"><a href="#/cartao">Fatura aberta do cartão</a>: ${dinheiro(aberta.falta)}, fecha dia ${aberta.fecha.slice(8)}</p>`}
    ${janelaDePagamento(cartao)}
  </section>`;
}

/** A janela que os botões [data-pagar] abrem. */
export function janelaDePagamento(cartao) {
  return html`<dialog class="espera pagar" aria-labelledby="pagar-titulo">
      <form novalidate autocomplete="off">
        <h2 id="pagar-titulo"></h2>
        ${campoValor()}
        <p class="erro" id="erro-valor" role="alert"></p>
        <label><span class="rotulo">Data do pagamento</span><input name="data" placeholder="dd/mm/aaaa" aria-describedby="erro-data"></label>
        <p class="erro" id="erro-data" role="alert"></p>
        ${cartao && html`<label class="marcar"><input type="checkbox" name="cartao"><span>Pago no cartão</span></label>`}
        <p data-resto hidden></p>
        <button class="principal" type="submit">Registrar pagamento</button>
        <button class="texto" type="button" data-pular>Não houve esta conta no mês</button>
      </form>
    </dialog>`;
}

function textoVencimento({ vence, mes }, mesAtual) {
  const dia = hoje();
  if (vence === dia) return 'vence hoje';
  if (mes !== mesAtual) return `venceu em ${dataBR(vence)}`;
  return `${vence < dia ? 'venceu' : 'vence'} dia ${vence.slice(8)}`;
}

/** Liga os botões [data-pagar="<posição em itens>"]. Cada item: { conta, mes } ou { conta, mes, fatura }. */
export function ligarPagamentos(area, itens, redesenhar) {
  const dialogo = area.querySelector('dialog.pagar');
  if (!dialogo) return;
  const form = dialogo.querySelector('form');
  arrumarAoSair(form.valor, lerValor, numero);
  arrumarAoSair(form.data, lerData, dataBR);
  const resto = dialogo.querySelector('[data-resto]');
  let atual; // o item que está sendo pago

  /** Fatura paga em parte: o que sobra vira uma dívida. */
  const quantoSobra = () => (atual.fatura ? Math.max(0, atual.fatura.falta - (lerValor(form.valor.value) ?? 0)) : 0);
  const mostrarResto = () => {
    resto.hidden = quantoSobra() === 0;
    resto.textContent = `Ficam ${dinheiro(quantoSobra())} sem pagar. Em seguida, o app ajuda a registrar esse valor como dívida.`;
  };
  form.valor.addEventListener('input', mostrarResto);

  for (const botao of area.querySelectorAll('[data-pagar]')) {
    botao.addEventListener('click', () => {
      atual = itens[botao.dataset.pagar];
      dialogo.querySelector('h2').textContent = `${atual.conta.nome}, ${nomeMes(atual.mes).toLowerCase()}`;
      form.valor.value = numero(atual.conta.valor);
      form.data.value = dataBR(hoje());
      const contaFixa = !atual.fatura && !atual.conta.divida;
      if (form.cartao) {
        form.cartao.checked = contaFixa && Boolean(atual.conta.cartao);
        form.cartao.closest('label').hidden = !contaFixa;
      }
      dialogo.querySelector('[data-pular]').hidden = Boolean(atual.fatura || atual.extra);
      mostrarResto();
      dialogo.showModal();
      form.valor.focus();
    });
  }

  /** Grava, fecha a janela e oferece desfazer. */
  const concluir = async (gravar, texto, desfazer) => {
    try {
      const salvo = await gravar();
      dialogo.close();
      avisar(texto, { nome: 'Desfazer', fazer: async () => { await desfazer(salvo); await redesenhar(); } });
      await redesenhar();
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível salvar. Tente de novo.');
    }
  };

  let enviando = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (enviando) return;
    const valor = lerValor(form.valor.value);
    const data = lerData(form.data.value);
    const certo = semErros(form, {
      valor: !valor && 'Digite o valor pago, como 150,00.',
      data: !data && 'Digite uma data válida, como 13/12/2026.',
    });
    if (!certo) return;
    enviando = true;
    const { conta, mes, fatura } = atual;
    if (fatura) {
      const sobra = quantoSobra();
      const pagamento = { ...fatura.pagamento, id: mes, total: fatura.total, valor: (fatura.pagamento?.valor ?? 0) + valor, data };
      await concluir(() => salvar('faturas', pagamento), `Fatura: ${dinheiro(valor)} pagos. As compras já estavam nos potes.`,
        (salvo) => (fatura.pagamento ? salvar('faturas', fatura.pagamento) : excluir('faturas', salvo)));
      if (sobra > 0) location.hash = `#/dividas/nova/${sobra}`;
    } else {
      const quitou = conta.divida && valor >= atual.falta;
      await concluir(() => salvar('lancamentos', pagarConta(atual, valor, data, form.cartao?.checked)),
        quitou ? `${conta.nome}: dívida quitada. Parabéns!` : `${conta.nome}: ${dinheiro(valor)} registrados em ${acharPote(conta.pote).nome}.`,
        (salvo) => excluir('lancamentos', salvo));
    }
    enviando = false;
  });

  dialogo.querySelector('[data-pular]').addEventListener('click', () => {
    const { conta, mes } = atual;
    const [tabela, registro] = conta.divida ? ['dividas', conta.divida] : ['contas', conta];
    concluir(() => salvar(tabela, { ...registro, pulados: [...registro.pulados, mes] }),
      `${conta.nome}: sem cobrança em ${nomeMes(mes).toLowerCase()}.`,
      () => salvar(tabela, registro));
  });
}

// ---------- Cadastro ----------

export async function telaContas(area, id) {
  if (id) return formularioConta(area, id === 'nova' ? null : id);
  const [config, contas] = await Promise.all([carregarConfig(), listar('contas')]);
  contas.sort((a, b) => a.dia - b.dia);
  area.innerHTML = html`
    <header class="topo-inicio"><h1>Contas fixas</h1><a class="secundario" href="#/contas/nova">+ Nova conta</a></header>
    ${contas.length === 0
      ? html`<p class="vazio">Nenhuma conta cadastrada.</p>`
      : html`<section class="contas lista-contas">
        <p>Por mês: <b>${dinheiro(somar(contas.map((c) => c.valor)))}</b></p>
        <ul>${contas.map((c) => html`<li>
          <span>${c.nome}<small>todo dia ${c.dia} · ${acharPote(c.pote).nome}</small></span>
          <b>${numero(c.valor)}</b>
          <a class="secundario" href="#/contas/${c.id}" aria-label="Editar ${c.nome}">Editar</a></li>`)}</ul></section>`}
    <section class="contas lista-contas">
      <h2>Cartão de crédito</h2>
      <p>${config.cartao ? `Fecha dia ${config.cartao.fecha} e vence dia ${config.cartao.vence}.` : 'Cadastre para registrar compras no cartão, parcelas e faturas.'}</p>
      <a class="secundario" href="#/cartao">${config.cartao ? 'Ver faturas' : 'Cadastrar cartão'}</a>
    </section>
    <p><a href="#/inicio">Voltar ao Início</a></p>`;
}

async function formularioConta(area, id) {
  const [{ cartao }, contas] = await Promise.all([carregarConfig(), listar('contas')]);
  const conta = id && contas.find((c) => c.id === id);
  if (id && !conta) {
    area.innerHTML = html`<h1>Conta não encontrada</h1><p><a href="#/contas">Voltar às contas</a></p>`;
    return;
  }
  area.innerHTML = html`
    <h1>${conta ? `Editar: ${conta.nome}` : 'Nova conta fixa'}</h1>
    <form class="form-meta" novalidate autocomplete="off">
      <div><label><span class="rotulo">Nome</span>
        <input name="nome" maxlength="40" placeholder="Aluguel" aria-describedby="erro-nome" value="${conta?.nome}"></label>
        <p class="erro" id="erro-nome" role="alert"></p></div>
      <div class="dupla">
        <div><label><span class="rotulo">Valor</span>
          <input name="valor" inputmode="decimal" placeholder="0,00" aria-describedby="erro-valor ajuda-valor" value="${conta ? numero(conta.valor) : ''}"></label>
          <p class="erro" id="erro-valor" role="alert"></p>
          <small id="ajuda-valor">Se muda todo mês, use uma média. Você corrige ao pagar.</small></div>
        <div><label><span class="rotulo">Dia do vencimento</span>
          <input name="dia" inputmode="numeric" maxlength="2" placeholder="10" aria-describedby="erro-dia" value="${conta?.dia}"></label>
          <p class="erro" id="erro-dia" role="alert"></p></div>
        <label><span class="rotulo">Pote</span>
          <select name="pote">${POTES_DE_SAIDA.map((p) => html`<option value="${p.id}">${p.nome}</option>`)}</select></label>
        <label><span class="rotulo">Categoria <small>opcional</small></span><select name="categoria"></select></label>
      </div>
      ${cartao && html`<label class="marcar"><input type="checkbox" name="cartao" ${conta?.cartao && 'checked'}><span>Cobrada no cartão de crédito</span></label>`}
      <div class="acoes">
        <button class="principal" type="submit">Salvar</button>
        <a class="secundario" href="#/contas">Cancelar</a>
        ${conta && html`<button class="texto" type="button" data-excluir>Excluir conta</button>`}
      </div>
    </form>`;

  const form = area.querySelector('form');
  const campo = form.elements;
  arrumarAoSair(campo.valor, lerValor, numero);
  const listarCategorias = (escolhida = '') => {
    campo.categoria.innerHTML = html`<option value="">Nenhuma</option>${acharPote(campo.pote.value).categorias.map((c) => html`<option>${c}</option>`)}`;
    campo.categoria.value = escolhida;
  };
  campo.pote.value = conta?.pote ?? 'essenciais';
  listarCategorias(conta?.categoria ?? 'Contas');
  campo.pote.addEventListener('change', () => listarCategorias());

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nome = campo.nome.value.trim();
    const valor = lerValor(campo.valor.value);
    const dia = /^\d{1,2}$/.test(campo.dia.value.trim()) ? Number(campo.dia.value) : 0;
    const certo = semErros(form, {
      nome: !nome && 'Dê um nome para a conta.',
      valor: !valor && 'Digite um valor, como 1.500.',
      dia: (dia < 1 || dia > 31) && 'Digite um dia, de 1 a 31.',
    });
    if (!certo) return;
    try {
      await salvar('contas', {
        desde: hoje().slice(0, 7), pulados: [], ...conta,
        nome, valor, dia, pote: campo.pote.value, categoria: campo.categoria.value,
        cartao: campo.cartao?.checked ?? false,
      });
      avisar(`${nome}: conta salva.`);
      location.hash = '#/contas';
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível salvar. Tente de novo.');
    }
  });

  // Os pagamentos já registrados continuam no extrato.
  area.querySelector('[data-excluir]')?.addEventListener('click', async () => {
    await excluir('contas', conta);
    avisar(`${conta.nome}: conta excluída. Os pagamentos feitos continuam no extrato.`, {
      nome: 'Desfazer',
      fazer: async () => {
        await salvar('contas', conta);
        if (location.hash === '#/contas') window.dispatchEvent(new Event('hashchange'));
      },
    });
    location.hash = '#/contas';
  });

  campo.nome.focus();
}
