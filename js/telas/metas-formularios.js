// Formulários da tela Metas: criar ou editar uma meta, depositar ou resgatar.
import { excluir, listar, salvar, salvarVarios } from '../banco.js';
import { arrumarAoSair, campoValor, opcao } from '../componentes.js';
import { atualizarConfig, carregarConfig } from '../config.js';
import { dataBR, dinheiro, hoje, lerData, lerValor, numero } from '../formato.js';
import { avisar, html } from '../interface.js';
import { avaliarMetas, carregarMetas, deposito, marcoAlcancado, sugestaoDeReserva } from '../metas.js';

const VOLTAR = '#/metas';

/** Usado pelo "Desfazer": atualiza a lista de metas, se ela ainda estiver aberta. */
function redesenharLista() {
  if (location.hash === VOLTAR) window.dispatchEvent(new Event('hashchange'));
}

/** Mostra os erros e põe o cursor no primeiro. Devolve true se não há nenhum. */
export function semErros(form, erros) {
  for (const [nome, texto] of Object.entries(erros)) form.querySelector(`#erro-${nome}`).textContent = texto || '';
  const primeiro = Object.keys(erros).find((nome) => erros[nome]);
  if (primeiro) form.elements[primeiro].focus();
  return !primeiro;
}

function naoEncontrado(area, texto) {
  area.innerHTML = html`<h1>${texto}</h1><p><a href="${VOLTAR}">Voltar às metas</a></p>`;
}

export async function formularioMeta(area, id) {
  const [metas, lancamentos, config] = await Promise.all([carregarMetas(), listar('lancamentos'), carregarConfig()]);
  const meta = id && metas.find((m) => m.id === id);
  if (id && !meta) return naoEncontrado(area, 'Meta não encontrada');
  const reserva = id === 'reserva';
  const sugestao = reserva ? sugestaoDeReserva(lancamentos, config, hoje().slice(0, 7)) : 0;

  area.innerHTML = html`
    <h1>${meta ? `Editar: ${meta.nome}` : 'Nova meta'}</h1>
    <form class="form-meta" novalidate autocomplete="off">
      ${!reserva && html`<div><label><span class="rotulo">O que você quer?</span>
        <input name="nome" maxlength="40" placeholder="Viagem" aria-describedby="erro-nome" value="${meta?.nome}"></label>
        <p class="erro" id="erro-nome" role="alert"></p></div>`}

      <div><label><span class="rotulo">Por que isso importa para você? ${reserva && html`<small>opcional</small>`}</span>
        <input name="porque" maxlength="100" placeholder="Uma frase curta, com as suas palavras" aria-describedby="erro-porque" value="${meta?.porque}"></label>
        <p class="erro" id="erro-porque" role="alert"></p></div>

      <div class="dupla">
        <div><label><span class="rotulo">Valor da meta</span>
          <input name="valor" inputmode="decimal" placeholder="${sugestao ? numero(sugestao) : '0,00'}" aria-describedby="erro-valor ajuda-valor"
            value="${meta?.valor ? numero(meta.valor) : ''}"></label>
          <p class="erro" id="erro-valor" role="alert"></p>
          ${sugestao > 0 && html`<small id="ajuda-valor">Em branco, usa a sugestão: ${dinheiro(sugestao)}, ou 6 meses de gastos essenciais.</small>`}</div>
        <div><label><span class="rotulo">Até quando? ${reserva && html`<small>opcional</small>`}</span>
          <input name="prazo" placeholder="dd/mm/aaaa" aria-describedby="erro-prazo" value="${meta?.prazo ? dataBR(meta.prazo) : ''}"></label>
          <p class="erro" id="erro-prazo" role="alert"></p></div>
      </div>

      <div><label><span class="rotulo">Quanto você já tinha guardado? <small>opcional</small></span>
        <input name="inicial" inputmode="decimal" placeholder="0,00" aria-describedby="erro-inicial ajuda-inicial"
          value="${meta?.inicial ? numero(meta.inicial) : ''}"></label>
        <p class="erro" id="erro-inicial" role="alert"></p>
        <small id="ajuda-inicial">Só o que você guardou antes de usar o app. O resto entra como depósito.</small></div>

      ${!reserva && html`<label class="marcar">
        <input type="checkbox" name="principal" ${meta && config.metaPrincipal === meta.id && 'checked'}>
        <span>Esta é a minha meta principal</span></label>`}

      <div class="acoes">
        <button class="principal" type="submit">Salvar</button>
        <a class="secundario" href="${VOLTAR}">Cancelar</a>
        ${meta && !reserva && html`<button class="texto" type="button" data-excluir>Excluir meta</button>`}
      </div>
    </form>`;

  const form = area.querySelector('form');
  const campo = form.elements;
  arrumarAoSair(campo.valor, lerValor, numero);
  arrumarAoSair(campo.inicial, lerValor, numero);
  arrumarAoSair(campo.prazo, lerData, dataBR);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const texto = (nome) => campo[nome].value.trim();
    const valor = texto('valor') ? lerValor(texto('valor')) : 0;
    const inicial = /^0*(,0*)?$/.test(texto('inicial')) ? 0 : lerValor(texto('inicial'));
    const prazo = texto('prazo') ? lerData(texto('prazo')) : '';
    const prazoPassou = prazo && prazo <= hoje() && prazo !== meta?.prazo;

    const certo = semErros(form, {
      ...(!reserva && { nome: !texto('nome') && 'Dê um nome para a meta.' }),
      porque: !reserva && !texto('porque') && 'Escreva o seu porquê. Ele aparece quando você abre o app.',
      valor: (valor === null || (!reserva && !valor)) && 'Digite um valor, como 6.000.',
      prazo: prazo === null || (!reserva && !prazo) ? 'Digite uma data, como 31/12/2027.' : prazoPassou && 'Escolha uma data no futuro.',
      inicial: inicial === null && 'Digite um valor, como 500, ou deixe em branco.',
    });
    if (!certo) return;

    try {
      const salva = await salvar('metas', {
        ...meta, nome: reserva ? meta.nome : texto('nome'), porque: texto('porque'), valor, prazo, inicial,
      });
      if (!reserva) {
        if (campo.principal.checked) await atualizarConfig({ metaPrincipal: salva.id });
        else if (config.metaPrincipal === salva.id) await atualizarConfig({ metaPrincipal: 'reserva' });
      }
      avisar(`${salva.nome}: meta salva.`);
      location.hash = VOLTAR;
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível salvar. Tente de novo.');
    }
  });

  // Ao excluir uma meta, o dinheiro dela passa para a reserva de emergência.
  area.querySelector('[data-excluir]')?.addEventListener('click', async () => {
    const guardada = metas[0];
    try {
      await salvarVarios('metas', [
        { ...meta, excluidoEm: new Date().toISOString() },
        { ...guardada, inicial: guardada.inicial + meta.inicial },
      ]);
      avisar(`${meta.nome}: excluída. O dinheiro dela passou para a reserva.`, {
        nome: 'Desfazer',
        fazer: async () => {
          await salvarVarios('metas', [meta, guardada]);
          redesenharLista();
        },
      });
      location.hash = VOLTAR;
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível excluir. Tente de novo.');
    }
  });

  (reserva ? campo.porque : campo.nome).focus();
}

export async function formularioDeposito(area, { idMeta, idLancamento }) {
  const [metas, lancamentos, config] = await Promise.all([carregarMetas(), listar('lancamentos'), carregarConfig()]);
  const original = idLancamento && lancamentos.find((l) => l.id === idLancamento && l.pote === 'ouro');
  if (idLancamento && !original) return naoEncontrado(area, 'Depósito não encontrado');

  // A conta de "antes" ignora o item que está sendo editado.
  const outros = lancamentos.filter((l) => l !== original);
  const antes = avaliarMetas(metas, outros, config, hoje());
  const pedida = original ? original.meta : idMeta;
  if (!original && !antes.some((s) => s.meta.id === pedida)) return naoEncontrado(area, 'Meta não encontrada');
  if (original && metas.find((m) => m.id === pedida)?.realizadaEm) {
    return naoEncontrado(area, 'Esta meta já foi realizada, e os depósitos dela não mudam mais');
  }

  area.innerHTML = html`
    <h1>${original ? 'Editar depósito' : 'Depositar'}</h1>
    <form class="form-meta" novalidate autocomplete="off">
      <div class="linha-valor">${campoValor()}
        <fieldset class="tipo"><legend class="rotulo">Tipo</legend>
          ${opcao('tipo', 'saida', 'Depósito')}${opcao('tipo', 'resgate', 'Resgate')}</fieldset>
      </div>
      <p class="erro" id="erro-valor" role="alert"></p>
      <p class="ajuda-resgate" hidden>Resgate é usar o dinheiro guardado. Não registre esse mesmo gasto em outro pote.</p>
      <div class="dupla">
        <label><span class="rotulo">Meta</span>
          <select name="meta">${antes.map((s) => html`<option value="${s.meta.id}">${s.meta.nome}</option>`)}</select></label>
        <div><label><span class="rotulo">Data</span>
          <input name="data" placeholder="dd/mm/aaaa" aria-describedby="erro-data"></label>
          <p class="erro" id="erro-data" role="alert"></p></div>
      </div>
      <div class="acoes">
        <button class="principal" type="submit">Salvar</button>
        <a class="secundario" href="${VOLTAR}">Cancelar</a>
        ${original && html`<button class="texto" type="button" data-excluir>Excluir</button>`}
      </div>
    </form>`;

  const form = area.querySelector('form');
  const campo = form.elements;
  arrumarAoSair(campo.valor, lerValor, numero);
  arrumarAoSair(campo.data, lerData, dataBR);

  campo.valor.value = original ? numero(original.valor) : '';
  campo.tipo.value = original?.tipo ?? 'saida';
  campo.meta.value = antes.some((s) => s.meta.id === pedida) ? pedida : 'reserva';
  campo.data.value = dataBR(original?.data ?? hoje());
  const mostrarAjuda = () => { area.querySelector('.ajuda-resgate').hidden = campo.tipo.value !== 'resgate'; };
  form.addEventListener('change', mostrarAjuda);
  mostrarAjuda();

  let salvando = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (salvando) return;
    const valor = lerValor(campo.valor.value);
    const data = lerData(campo.data.value);
    const tipo = campo.tipo.value;
    const situacao = antes.find((s) => s.meta.id === campo.meta.value);
    const certo = semErros(form, {
      valor: !valor ? 'Digite um valor, como 300.'
        : tipo === 'resgate' && valor > situacao.guardado && `Esta meta tem ${dinheiro(Math.max(0, situacao.guardado))} guardados.`,
      data: !data && 'Digite uma data válida, como 13/12/2026.',
    });
    if (!certo) return;

    salvando = true;
    try {
      const registro = { ...original, ...deposito(valor, data, situacao.meta.id), tipo };
      await salvar('lancamentos', registro);
      const depois = avaliarMetas(metas, [...outros, registro], config, hoje()).find((s) => s.meta.id === situacao.meta.id);
      avisar(tipo === 'resgate' ? `${dinheiro(valor)} resgatados de ${situacao.meta.nome}.`
        : textoDeposito(situacao, depois, valor));
      location.hash = VOLTAR;
    } catch (erro) {
      console.error(erro);
      salvando = false;
      avisar('Não foi possível salvar. Tente de novo.');
    }
  });

  area.querySelector('[data-excluir]')?.addEventListener('click', async () => {
    await excluir('lancamentos', original);
    avisar('Depósito excluído.', {
      nome: 'Desfazer',
      fazer: async () => { await salvar('lancamentos', original); redesenharLista(); },
    });
    location.hash = VOLTAR;
  });

  campo.valor.focus();
}

/** Aviso depois de guardar: celebra o marco, se houver, ou mostra o progresso. */
export function textoDeposito(antes, depois, valor) {
  const marco = marcoAlcancado(antes.progresso, depois.progresso);
  const { nome } = depois.meta;
  if (marco === 100) return `${nome}: meta alcançada! Você guardou ${dinheiro(depois.guardado)}.`;
  if (marco) return `${nome} passou de ${marco}%. Faltam ${dinheiro(depois.falta)}.`;
  return `${dinheiro(valor)} guardados em ${nome}.`;
}
