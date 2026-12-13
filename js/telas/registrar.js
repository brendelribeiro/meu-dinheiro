// Tela Registrar: cria um lançamento novo ou edita um existente (#/registrar/<id>).
import { excluir, listar, salvar, salvarVarios } from '../banco.js';
import { dividir, doMes, rendaPorHora, situacaoDosPotes, ultimoParecido } from '../calculos.js';
import { arrumarAoSair, campoValor, detalhe, linkEditar, opcao, titulo, valorComSinal } from '../componentes.js';
import { carregarConfig, percentuaisDo } from '../config.js';
import { lancamentosDaCompra } from '../cartao.js';
import { situacaoDasContas } from '../contas.js';
import { novoDesejo, pedeEspera } from '../desejos.js';
import { avaliarDividas, dividaParaOuro, pagarComOuro, reservaInicial } from '../dividas.js';
import { dataBR, dinheiro, hoje, lerData, lerValor, numero, tempoDeTrabalho } from '../formato.js';
import { avisar, html } from '../interface.js';
import { avaliarMetas, carregarMetas, deposito, destinoDoOuro, diasDeMeta } from '../metas.js';
import { acharPote, ORIGENS, POTES, POTES_DE_SAIDA } from '../potes.js';
import { textoDeposito } from './metas-formularios.js';

export async function telaRegistrar(area, id) {
  const [config, metas, contas, dividas] = await Promise.all(
    [carregarConfig(), carregarMetas(), listar('contas'), listar('dividas')]);
  let lancamentos = await listar('lancamentos');
  // Depósitos em Meu Ouro são editados na tela Metas.
  const original = id && lancamentos.find((l) => l.id === id && (l.pote !== 'ouro' || l.divida));
  // Pagamento de dívida fica no pote em que foi feito.
  const opcoesDePote = original?.divida ? [acharPote(original.pote)] : POTES_DE_SAIDA;
  if (id && !original) {
    area.innerHTML = html`<h1>Lançamento não encontrado</h1><p><a href="#/extrato">Voltar ao extrato</a></p>`;
    return;
  }

  area.innerHTML = html`
    <h1>${original ? 'Editar lançamento' : 'Registrar'}</h1>
    <div class="registrar">
      <form novalidate autocomplete="off">
        <div class="linha-valor">
          ${campoValor()}
          <fieldset class="tipo">
            <legend class="rotulo">Tipo</legend>
            ${opcao('tipo', 'saida', 'Saída')}${opcao('tipo', 'entrada', 'Entrada')}
          </fieldset>
        </div>
        <p class="erro" id="erro-valor" role="alert"></p>

        <div data-parte="saida">
          <fieldset aria-describedby="erro-pote">
            <legend class="rotulo">Pote</legend>
            <div class="opcoes potes">${opcoesDePote.map((p) => opcao('pote', p.id, p.nome))}</div>
          </fieldset>
          <p class="erro" id="erro-pote" role="alert"></p>
          <fieldset data-parte="categorias" hidden>
            <legend class="rotulo">Categoria <small>opcional</small></legend>
            <div class="opcoes"></div>
          </fieldset>
        </div>

        <fieldset data-parte="entrada" hidden>
          <legend class="rotulo">Origem</legend>
          <div class="opcoes">${ORIGENS.map((o) => opcao('origem', o.id, o.nome))}</div>
        </fieldset>

        <div class="linha-final">
          <label>
            <span class="rotulo">Descrição <small>opcional</small></span>
            <input name="descricao" maxlength="80" list="descricoes">
          </label>
          <datalist id="descricoes"></datalist>
          <label class="campo-data">
            <span class="rotulo">Data</span>
            <input name="data" placeholder="dd/mm/aaaa" aria-describedby="erro-data">
          </label>
        </div>
        <p class="erro" id="erro-data" role="alert"></p>

        ${config.cartao && !original?.divida && html`<div class="no-cartao" data-parte="cartao">
          <label class="marcar"><input type="checkbox" name="cartao"><span>No cartão</span></label>
          ${!original && html`<label data-parte="parcelas" hidden>Parcelas
            <select name="parcelas">${Array.from({ length: 24 }, (_, i) => html`<option value="${i + 1}">${i === 0 ? 'à vista' : `${i + 1}x`}</option>`)}</select></label>`}
        </div>`}

        <div data-parte="divisao"></div>

        <div class="acoes">
          <div class="impacto" data-parte="impacto"></div>
          <button class="principal" type="submit">Salvar</button>
          ${original && html`<a class="secundario" href="#/extrato/${original.data.slice(0, 7)}">Cancelar</a>`}
          <span class="dica">Enter salva</span>
        </div>
      </form>
      ${!original && html`<aside><h2>Últimos registros</h2><div data-parte="ultimos"></div></aside>`}
    </div>

    <dialog class="espera" aria-labelledby="espera-titulo">
      <form novalidate autocomplete="off">
        <h2 id="espera-titulo">Esperar 48 horas?</h2>
        <div data-parte="espera-resumo"></div>
        <label><span class="rotulo">O que é?</span><input name="nome" maxlength="80" aria-describedby="erro-nome"></label>
        <p class="erro" id="erro-nome" role="alert"></p>
        <button class="principal" type="submit">Esperar 48 horas</button>
        <button class="secundario" type="button" data-registrar>Registrar mesmo assim</button>
      </form>
    </dialog>`;

  const form = area.querySelector('form');
  const campo = form.elements;
  const parte = (nome) => area.querySelector(`[data-parte="${nome}"]`);
  const marcar = (nome, valor) => {
    for (const r of form.querySelectorAll(`[name="${nome}"]`)) r.checked = r.value === valor;
  };
  const marcado = (nome) => form.querySelector(`[name="${nome}"]:checked`)?.value ?? '';
  const mostrarErro = (nome, texto) => { form.querySelector(`#erro-${nome}`).textContent = texto; };

  let categoriaAtual = '';
  let separarOuro = true; // pague-se primeiro: já vem marcado

  // --- Partes da tela que mudam enquanto você preenche ---

  function atualizarTipo() {
    const entrada = marcado('tipo') === 'entrada';
    parte('saida').hidden = entrada;
    parte('entrada').hidden = !entrada;
    if (campo.cartao) parte('cartao').hidden = entrada;
    // Sugere só descrições já usadas neste tipo.
    const usadas = lancamentos.filter((l) => l.tipo === marcado('tipo') && l.descricao).map((l) => l.descricao);
    area.querySelector('datalist').innerHTML = html`${[...new Set(usadas)].map((d) => html`<option value="${d}">`)}`;
  }

  function atualizarCategorias(escolhida = '') {
    const nomes = [...(acharPote(marcado('pote'))?.categorias ?? [])];
    // Mantém a categoria de um lançamento antigo mesmo que ela tenha saído da lista.
    if (escolhida && !nomes.includes(escolhida)) nomes.push(escolhida);
    parte('categorias').hidden = nomes.length === 0;
    parte('categorias').querySelector('.opcoes').innerHTML = html`${nomes.map((n) => opcao('categoria', n, n))}`;
    marcar('categoria', escolhida);
    categoriaAtual = escolhida;
  }

  const noCartao = () => Boolean(campo.cartao?.checked) && marcado('tipo') === 'saida';
  const quantasParcelas = () => (noCartao() && campo.parcelas ? Number(campo.parcelas.value) : 1);

  function atualizarBotao() {
    const valor = lerValor(campo.valor.value);
    form.querySelector('.principal').textContent = valor ? `Salvar ${dinheiro(valor)}` : 'Salvar';
  }

  const situacaoDasMetas = () => avaliarMetas(metas, lancamentos, config, hoje());

  /** A dívida que recebe os 10% de Meu Ouro, depois que a reserva cobre 1 mês; ou null. */
  const dividaDoOuro = () => dividaParaOuro(avaliarDividas(dividas, lancamentos),
    situacaoDasMetas().find((s) => s.meta.id === 'reserva'), reservaInicial(lancamentos, config, hoje().slice(0, 7)));

  /** Antes de salvar: o que este lançamento muda nos potes, na meta, e quanto custa em trabalho. */
  function atualizarImpacto() {
    const caixa = parte('impacto');
    const valor = lerValor(campo.valor.value);
    const mes = (lerData(campo.data.value) ?? hoje()).slice(0, 7);
    const percentuais = percentuaisDo(config, mes);
    const pote = marcado('pote');
    caixa.innerHTML = '';
    parte('divisao').innerHTML = '';
    if (!valor) return;

    if (marcado('tipo') === 'entrada') {
      const partes = dividir(valor, percentuais);
      caixa.innerHTML = html`
        ${!original && partes.ouro > 0 && html`<label class="marcar">
          <input type="checkbox" name="separar" ${separarOuro && 'checked'}>
          <span>Separar <b>${dinheiro(partes.ouro)}</b> para ${dividaDoOuro()?.divida.nome ?? destinoDoOuro(situacaoDasMetas()).meta.nome} agora</span></label>`}`;
      parte('divisao').innerHTML = html`
        <p>Quanto esta entrada coloca em cada pote:</p>
        <ul class="divisao">${POTES.filter((p) => partes[p.id] > 0).map((p) => html`<li><span>${p.nome}</span><b>${dinheiro(partes[p.id])}</b></li>`)}</ul>`;
      return;
    }

    if (acharPote(pote)?.guardar) return; // guardar não é gasto
    const frases = [];
    const hora = rendaPorHora(lancamentos, config, hoje().slice(0, 7));
    if (hora) frases.push(html`<p><b>${tempoDeTrabalho(valor / hora)}</b> de trabalho</p>`);
    else frases.push(html`<p><a href="#/config">Informe sua renda</a> para ver o gasto em horas de trabalho.</p>`);

    const parcelas = quantasParcelas();
    const nesteMes = parcelas > 1 ? valor - Math.floor(valor / parcelas) * (parcelas - 1) : valor;
    if (parcelas > 1) frases.push(html`<p>${parcelas} parcelas de <b>${dinheiro(Math.floor(valor / parcelas))}</b>, uma por mês no pote</p>`);
    const outros = doMes(lancamentos, mes).filter((l) => l.id !== original?.id);
    const situacao = pote && situacaoDosPotes(outros, percentuais).find((s) => s.pote.id === pote);
    if (situacao && situacao.nivel !== 'aguardando' && situacao.nivel !== 'guardar') {
      const resta = situacao.resta - nesteMes;
      const aPagar = contasAPagar(pote, mes);
      frases.push(resta >= 0
        ? html`<p>${situacao.pote.nome} fica com <b>${dinheiro(resta)}</b>${aPagar > 0
          ? html`, com ${dinheiro(aPagar)} em contas a pagar` : ' para o resto do mês'}</p>`
        : html`<p class="alerta">${situacao.pote.nome} passa do limite em <b>${dinheiro(-resta)}</b></p>`);
      if (resta < 0) frases.push(fraseAtraso('Esse excesso atrasa', -resta));
      else if (pote === 'lazer') frases.push(fraseAtraso('Atrasa', valor));
    }
    caixa.innerHTML = html`${frases}`;
  }

  /** Contas do pote que ainda faltam pagar. Se este lançamento já é a conta, ela não entra. */
  function contasAPagar(pote, mes) {
    if (mes !== hoje().slice(0, 7)) return 0;
    const este = { ...original, tipo: 'saida', data: lerData(campo.data.value) ?? hoje(), descricao: campo.descricao.value };
    const outros = lancamentos.filter((l) => l.id !== original?.id);
    return situacaoDasContas(contas, [...outros, este], hoje()).comprometido[pote] ?? 0;
  }

  /** Traduz um valor em dias da meta principal. Só aparece se a meta já tem um ritmo. */
  function fraseAtraso(comeco, valor) {
    const { meta, ritmo, completa } = situacaoDasMetas().find((s) => s.principal);
    const dias = completa ? 0 : diasDeMeta(valor, ritmo);
    return dias > 0 && html`<p>${comeco} <b>${meta.nome}</b> em ${dias} ${dias === 1 ? 'dia' : 'dias'}</p>`;
  }

  function atualizarUltimos() {
    if (original) return;
    const ultimos = lancamentos.filter((l) => !(l.parcela?.n > 1)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).slice(0, 4);
    parte('ultimos').innerHTML = ultimos.length
      ? html`<ul class="ultimos">${ultimos.map((l) => html`
          <li><a href="${linkEditar(l)}">
            <span>${titulo(l)}<small>${detalhe(l, metas)}</small></span>${valorComSinal(l)}
          </a></li>`)}</ul>`
      : html`<p class="vazio">O que você salvar aparece aqui.</p>`;
  }

  function preencher(l) {
    campo.valor.value = l ? numero(l.valor) : '';
    marcar('tipo', l?.tipo ?? 'saida');
    marcar('pote', l?.pote ?? '');
    marcar('origem', l?.origem || 'trabalho');
    if (campo.cartao) campo.cartao.checked = Boolean(l?.cartao);
    if (campo.parcelas) { campo.parcelas.value = '1'; parte('parcelas').hidden = true; }
    campo.descricao.value = l?.descricao ?? '';
    campo.data.value = dataBR(l?.data ?? hoje());
    atualizarTipo();
    separarOuro = true;
    atualizarCategorias(l?.categoria);
    atualizarBotao();
    atualizarImpacto();
  }

  // --- Reações ---

  campo.valor.addEventListener('input', () => { mostrarErro('valor', ''); atualizarBotao(); atualizarImpacto(); });
  campo.data.addEventListener('input', () => mostrarErro('data', ''));
  arrumarAoSair(campo.valor, lerValor, numero);
  arrumarAoSair(campo.data, lerData, dataBR);

  form.addEventListener('change', (e) => {
    if (e.target.name === 'tipo') atualizarTipo();
    if (e.target.name === 'pote') { mostrarErro('pote', ''); atualizarCategorias(); }
    if (e.target.name === 'categoria') categoriaAtual = marcado('categoria');
    if (e.target.name === 'descricao') sugerirPelaDescricao();
    if (e.target.name === 'cartao' && campo.parcelas) {
      parte('parcelas').hidden = !e.target.checked;
      if (!e.target.checked) campo.parcelas.value = '1';
    }
    if (e.target.name === 'separar') separarOuro = e.target.checked;
    else atualizarImpacto();
  });

  // Clicar de novo na categoria marcada desmarca, porque ela é opcional.
  form.addEventListener('click', (e) => {
    if (e.target.name === 'categoria' && e.target.value === categoriaAtual) {
      e.target.checked = false;
      categoriaAtual = '';
    }
  });

  form.addEventListener('keydown', (e) => {
    // Enter num pote em foco já escolhe esse pote antes de salvar.
    if (e.key === 'Enter' && e.target.name === 'pote' && !e.target.checked) {
      marcar('pote', e.target.value);
      mostrarErro('pote', '');
      atualizarCategorias();
      atualizarImpacto();
    }
    if (e.key === 'Escape' && original) location.hash = `#/extrato/${original.data.slice(0, 7)}`;
  });

  /** Se você já usou esta descrição, completa o pote e a categoria que ainda estão vazios. */
  function sugerirPelaDescricao() {
    if (marcado('tipo') !== 'saida') return;
    const parecido = ultimoParecido(lancamentos, 'saida', campo.descricao.value);
    if (!parecido) return;
    if (!marcado('pote')) {
      marcar('pote', parecido.pote);
      mostrarErro('pote', '');
      atualizarCategorias(parecido.categoria);
    } else if (marcado('pote') === parecido.pote && !categoriaAtual) {
      atualizarCategorias(parecido.categoria);
    }
  }

  let salvando = false;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (salvando) return;

    const tipo = marcado('tipo');
    const valor = lerValor(campo.valor.value);
    const pote = marcado('pote');
    const data = lerData(campo.data.value);

    mostrarErro('valor', valor ? '' : 'Digite um valor, como 80 ou 1.234,56.');
    mostrarErro('pote', tipo === 'entrada' || pote ? '' : 'Escolha de qual pote sai esse dinheiro.');
    mostrarErro('data', data ? '' : 'Digite uma data válida, como 13/12/2026.');
    if (!valor) return campo.valor.focus();
    if (tipo === 'saida' && !pote) return form.querySelector('[name="pote"]').focus();
    if (!data) return campo.data.focus();

    const registro = {
      ...original,
      tipo, valor, data,
      descricao: campo.descricao.value.trim(),
      pote: tipo === 'saida' ? pote : '',
      categoria: tipo === 'saida' ? categoriaAtual : '',
      origem: tipo === 'entrada' ? marcado('origem') : '',
      cartao: noCartao(),
      ...(quantasParcelas() > 1 && { parcelas: quantasParcelas() }),
    };
    if (!original && pedeEspera(registro, config, hoje())) perguntarEspera(registro);
    else await gravar(registro);
  });

  async function gravar(registro) {
    if (salvando) return;
    salvando = true;
    const { tipo, valor, data, pote } = registro;
    try {
      const ouro = tipo === 'entrada' ? dividir(valor, percentuaisDo(config, data.slice(0, 7))).ouro : 0;
      const separar = !original && separarOuro && ouro > 0;
      const destino = destinoDoOuro(situacaoDasMetas());
      const divida = separar ? dividaDoOuro() : null;
      const paraOuro = divida ? pagarComOuro(Math.min(ouro, divida.falta), data, divida) : deposito(ouro, data, destino.meta.id);
      const salvos = await salvarVarios('lancamentos', [...lancamentosDaCompra(registro), ...(separar ? [paraOuro] : [])]);
      if (original) {
        avisar('Alteração salva.');
        location.hash = `#/extrato/${data.slice(0, 7)}`;
        return;
      }
      lancamentos = [...lancamentos, ...salvos];
      const depois = situacaoDasMetas().find((s) => s.meta.id === destino.meta.id);
      avisar(divida ? `Entrada registrada. ${dinheiro(paraOuro.valor)} para quitar ${divida.divida.nome}. Faça o pagamento no banco.` : separar
        ? `Entrada registrada. ${textoDeposito(destino, depois, ouro)} Faça a transferência no banco.`
        : `${dinheiro(valor)} em ${tipo === 'saida' ? acharPote(pote).nome : 'Entradas'}. Registrado.`);
      preencher();
      atualizarUltimos();
      campo.valor.focus();
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível salvar. Tente de novo.');
    } finally {
      salvando = false;
    }
  }

  // --- Regra das 48 horas ---

  const dialogo = area.querySelector('dialog');
  const formEspera = dialogo.querySelector('form');
  let emEspera; // o gasto que está na pergunta

  function perguntarEspera(registro) {
    emEspera = registro;
    parte('espera-resumo').innerHTML = html`<p>${dinheiro(registro.valor)} está acima dos ${dinheiro(config.minimo48h)} que você definiu para compras por impulso.</p>`;
    formEspera.nome.value = registro.descricao || registro.categoria;
    formEspera.querySelector('#erro-nome').textContent = '';
    dialogo.showModal();
    formEspera.querySelector('.principal').focus();
  }

  formEspera.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nome = formEspera.nome.value.trim();
    formEspera.querySelector('#erro-nome').textContent = nome ? '' : 'Escreva o que é, para o app perguntar depois.';
    if (!nome) return formEspera.nome.focus();
    if (salvando) return;
    salvando = true;
    try {
      const desejo = await salvar('desejos', novoDesejo(emEspera, nome));
      dialogo.close();
      preencher();
      campo.valor.focus();
      avisar(`${nome} está na Lista de Desejos. Daqui a 48 horas o app pergunta se você ainda quer.`, {
        nome: 'Desfazer', fazer: () => excluir('desejos', desejo),
      });
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível salvar. Tente de novo.');
    } finally {
      salvando = false;
    }
  });

  dialogo.querySelector('[data-registrar]').addEventListener('click', async () => {
    dialogo.close();
    await gravar(emEspera);
  });

  preencher(original);
  atualizarUltimos();
  campo.valor.focus();
}
