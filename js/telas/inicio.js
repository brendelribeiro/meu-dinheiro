// Tela Início: como está o mês, a meta principal, os potes e a sequência de semanas.
import { excluir, listar, salvar } from '../banco.js';
import { calcularSequencia, doMes, resumir, situacaoDosPotes } from '../calculos.js';
import { barraMeta, quadroDoMes } from '../componentes.js';
import { atualizarConfig, carregarConfig, percentuaisDo } from '../config.js';
import { listarFaturas } from '../cartao.js';
import { situacaoDasContas } from '../contas.js';
import { organizarDesejos } from '../desejos.js';
import { avaliarDividas, dividaParaOuro, pagarComOuro, parcelasComoContas } from '../dividas.js';
import { dataBR, dinheiro, hoje, nomeMes, somarMeses } from '../formato.js';
import { avisar, html } from '../interface.js';
import { avaliarMetas, carregarMetas, deposito, destinoDoOuro, diasDeMeta } from '../metas.js';
import { lembreteBackup, ligarLembrete } from './backup.js';
import { ligarPagamentos, secaoContas } from './contas.js';
import { cartaoQuitou, lembreteDivida, ligarQuitou, planoDeQuitacao } from './dividas.js';
import { cartaoDesejo, ligarDesejos } from './desejos.js';
import { textoPrevisao } from './metas.js';
import { textoDeposito } from './metas-formularios.js';

const DIAS_DE_REVISAO = 10; // a revisão do mês anterior aparece até este dia
const LETRAS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']; // segunda a domingo

export async function telaInicio(area) {
  const [lancamentos, dias, config, metas, desejos, contasFixas, dividas, faturasPagas] = await Promise.all(
    [listar('lancamentos'), listar('dias'), carregarConfig(), carregarMetas(), listar('desejos'),
      listar('contas'), listar('dividas'), listar('faturas')]);
  const dia = hoje();
  const mes = dia.slice(0, 7);
  const deste = doMes(lancamentos, mes);
  const potes = situacaoDosPotes(deste, percentuaisDo(config, mes));
  const situacoes = avaliarMetas(metas, lancamentos, config, dia);
  const principal = situacoes.find((s) => s.principal);
  const destino = destinoDoOuro(situacoes);
  const { prontos, esperando, salvo } = organizarDesejos(desejos);
  const ouro = potes.find((p) => p.pote.id === 'ouro');
  const percentuais = percentuaisDo(config, mes);
  const visiveis = potes.filter((p) => percentuais[p.pote.id] > 0 || p.usado > 0); // pote com 0% some

  // A pagar: contas fixas e parcelas de dívidas (que comprometem os potes) e faturas fechadas.
  const situacaoDividas = avaliarDividas(dividas, lancamentos);
  const contas = situacaoDasContas([...contasFixas, ...parcelasComoContas(situacaoDividas)], lancamentos, dia);
  const faturas = listarFaturas(lancamentos, faturasPagas, config.cartao, dia);
  const aPagar = [
    ...contas.pendentes.map((p) => ({ ...p, falta: situacaoDividas.find((s) => s.divida.id === p.conta.id)?.falta })),
    ...faturas.filter((f) => f.estado === 'fechada' && f.falta > 0)
      .map((f) => ({ fatura: f, mes: f.mes, vence: f.vence, conta: { nome: 'Fatura do cartão', valor: f.falta } })),
  ].sort((a, b) => a.vence.localeCompare(b.vence));

  const reserva = situacoes.find((s) => s.meta.id === 'reserva');
  const plano = planoDeQuitacao(situacaoDividas, lancamentos, config, reserva, dia);
  const dividaDoOuro = dividaParaOuro(situacaoDividas, reserva, plano.minimo);
  const sequencia = calcularSequencia(lancamentos, dias, config, dia);
  const registrouHoje = sequencia.atual.registrados.includes(dia);

  // Novo começo: no início do mês, um resumo do mês anterior até você ver.
  const mesPassado = somarMeses(mes, -1);
  const doPassado = doMes(lancamentos, mesPassado);
  const revisao = doPassado.length > 0 && config.revisaoVista !== mes && Number(dia.slice(8)) <= DIAS_DE_REVISAO
    && resumir(doPassado);

  area.innerHTML = html`
    <header class="topo-inicio">
      <h1>${nomeMes(mes)}</h1>
      <a class="icone" href="#/config" aria-label="Configurações" title="Configurações">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>
      </a>
    </header>
    ${cartaoQuitou(config, mes, plano, situacaoDividas)}
    ${lembreteBackup(lancamentos)}
    ${revisao && cartaoRevisao(revisao, mesPassado, mes)}
    ${prontos.length > 0 && html`<section class="decidir">
      <h2>As 48 horas passaram</h2>
      <ul>${prontos.map((d) => cartaoDesejo(d, true))}</ul>
    </section>`}
    <div class="inicio">
      ${quadroDoMes(resumir(deste))}
      ${plano.pendentes.length > 0 ? lembreteDivida(plano) : metaPrincipal(principal)}
      <a class="principal botao-registrar" href="#/registrar">+ Registrar</a>

      ${secaoContas(aPagar, {
        mesAtual: mes, cadastradas: contas.doMes, cartao: config.cartao,
        aberta: faturas.find((f) => f.estado === 'aberta'),
      })}

      ${dividas.length === 0 && html`<section class="convite-dividas">
        <h2>Dívidas</h2>
        <p>Tem cheque especial, empréstimo, fatura atrasada ou dinheiro emprestado? Cadastre para ver qual quitar primeiro e quanto separar por mês.</p>
        <a class="secundario" href="#/dividas/nova">Cadastrar dívida</a>
      </section>`}

      <section class="lista-potes">
        <h2>Para gastar</h2>
        ${visiveis.filter((p) => !p.pote.guardar && p.pote.id !== 'dividas').map((p) => linhaPote(p, mes, contas.comprometido, principal))}
        ${visiveis.some((p) => p.pote.id === 'dividas') && html`<h2>Para quitar</h2>
          ${linhaPote(potes.find((p) => p.pote.id === 'dividas'), mes, contas.comprometido)}`}
        <h2>Para guardar</h2>
        ${visiveis.filter((p) => p.pote.guardar).map((p) => linhaPote(p, mes, contas.comprometido))}
        ${ouro.resta > 0 && html`<button class="secundario" type="button" data-separar>
          ${dividaDoOuro ? `Usar ${dinheiro(ouro.resta)} para quitar ${dividaDoOuro.divida.nome}`
            : `Separar ${dinheiro(ouro.resta)} para ${destino.meta.nome}`}</button>`}
      </section>

      <section class="sequencia">
        <h2>${tituloSequencia(sequencia.semanas)}</h2>
        <ol class="semana">${sequencia.atual.dias.map((d, i) => html`
          <li class="${sequencia.atual.registrados.includes(d) && 'feito'} ${d === dia && 'hoje'}">
            <span aria-hidden="true">${LETRAS[i]}</span>
            <span class="so-leitor">${dataBR(d)}: ${sequencia.atual.registrados.includes(d) ? 'registrado' : 'sem registro'}</span>
          </li>`)}</ol>
        <p>${textoSemana(sequencia)}</p>
        ${!registrouHoje && html`<button class="secundario" type="button" data-sem-gasto>Hoje não gastei</button>`}
        ${(salvo > 0 || esperando.length > 0) && html`<a class="salvo" href="#/relatorio">
          <h2>Dinheiro salvo</h2>
          <b>${dinheiro(salvo)}</b>
          ${esperando.length > 0 && html`<small>${esperando.length} ${esperando.length === 1 ? 'compra' : 'compras'} em espera</small>`}
        </a>`}
      </section>
    </div>`;

  // Ações com "Desfazer". Redesenha só se a tela ainda estiver aberta.
  const redesenhar = () => area.isConnected && telaInicio(area);
  for (const botao of area.querySelectorAll('[data-revisao]')) {
    botao.addEventListener('click', async () => {
      await atualizarConfig({ revisaoVista: mes });
      if (botao.dataset.revisao) location.hash = botao.dataset.revisao;
      else await redesenhar();
    });
  }

  const agir = (seletor, gravar, texto) => {
    const botao = area.querySelector(seletor);
    botao?.addEventListener('click', async () => {
      botao.disabled = true;
      try {
        const [tabela, registro] = await gravar();
        avisar(texto, { nome: 'Desfazer', fazer: async () => { await excluir(tabela, registro); await redesenhar(); } });
        await redesenhar();
      } catch (erro) {
        console.error(erro);
        botao.disabled = false;
        avisar('Não foi possível salvar. Tente de novo.');
      }
    });
  };

  ligarPagamentos(area, aPagar, redesenhar);
  ligarQuitou(area, config, mes, redesenhar);
  ligarLembrete(area, redesenhar);
  ligarDesejos(area, desejos, principal, redesenhar);
  const separacao = dividaDoOuro ? pagarComOuro(Math.min(ouro.resta, dividaDoOuro.falta), dia, dividaDoOuro)
    : deposito(ouro.resta, dia, destino.meta.id);
  const depois = avaliarMetas(metas, [...lancamentos, separacao], config, dia).find((s) => s.meta.id === destino.meta.id);
  agir('[data-separar]',
    async () => ['lancamentos', await salvar('lancamentos', separacao)],
    dividaDoOuro ? `${dinheiro(separacao.valor)} para quitar ${dividaDoOuro.divida.nome}. Faça o pagamento no banco.`
      : `${textoDeposito(destino, depois, ouro.resta)} Faça a transferência no banco.`);
  agir('[data-sem-gasto]',
    async () => ['dias', await salvar('dias', { id: dia })],
    'Dia sem gastos registrado.');
}

function cartaoRevisao(total, mesPassado, mes) {
  const [nomePassado, nomeAtual] = [mesPassado, mes].map((m) => nomeMes(m).split(' ')[0]);
  const taxa = total.entrou > 0 ? ` (${Math.round((total.guardado / total.entrou) * 100)}% do que entrou)` : '';
  return html`<section class="decidir">
    <h2>${nomeAtual} começou</h2>
    <p>Em ${nomePassado.toLowerCase()} entraram ${dinheiro(total.entrou)}, saíram ${dinheiro(total.saiu)}
      e você guardou ${dinheiro(total.guardado)}${taxa}. Quer ajustar algo para este mês?</p>
    <div class="meta-acoes">
      <button class="principal" type="button" data-revisao="#/relatorio/${mesPassado}">Ver ${nomePassado.toLowerCase()}</button>
      <button class="secundario" type="button" data-revisao="#/config">Ajustar potes</button>
      <button class="texto" type="button" data-revisao="">Seguir assim</button>
    </div>
  </section>`;
}

/** O lembrete diário: a meta, o seu porquê e quando ela chega. */
function metaPrincipal(s) {
  const { meta } = s;
  return html`<a class="lembrete" href="#/metas">
    <h2>${meta.nome}</h2>
    ${meta.porque ? html`<p class="porque">“${meta.porque}”</p>` : html`<p>Escreva em Metas por que isso importa para você.</p>`}
    ${s.alvo > 0
      ? html`${barraMeta(s.progresso)}
        <p class="meta-numeros"><b>${Math.floor(s.progresso * 100)}%</b> ${dinheiro(s.guardado)} de ${dinheiro(s.alvo)}</p>
        <p>${s.completa ? 'Meta alcançada.' : textoPrevisao(s)}</p>`
      : html`<p>Defina o valor da meta para acompanhar o progresso.</p>`}
  </a>`;
}

function linhaPote({ pote, limite, usado, resta, uso, nivel }, mes, comprometido, meta) {
  // Estourar um pote custa dias da meta principal.
  const dias = meta && !meta.completa && resta < 0 && nivel !== 'aguardando' ? diasDeMeta(-resta, meta.ritmo) : 0;
  const largura = Math.min(100, Math.round(uso * 100));
  return html`<a class="pote ${nivel}" href="#/extrato/${mes}/${pote.id}">
    <span class="pote-nome">${pote.nome}</span>
    <span class="pote-valor">${textoPote({ limite, usado, resta, nivel })}</span>
    <span class="barra" aria-hidden="true"><i style="width:${largura}%"></i></span>
    <small>${limite > 0 ? `${dinheiro(usado)} de ${dinheiro(limite)}` : `${dinheiro(usado)} até agora`}${
      comprometido[pote.id] > 0 && ` · ${dinheiro(comprometido[pote.id])} em contas a pagar`}${
      dias > 0 && ` · o excesso custa ${dias} ${dias === 1 ? 'dia' : 'dias'} de ${meta.meta.nome}`}</small>
  </a>`;
}

function textoPote({ limite, usado, resta, nivel }) {
  if (nivel === 'aguardando' || (nivel === 'guardar' && limite === 0)) return 'aguardando entrada';
  if (nivel === 'guardar') return resta > 0 ? html`faltam <b>${dinheiro(resta)}</b>` : html`<b>completo ✓</b>`;
  if (resta < 0) return html`passou <b>${dinheiro(-resta)}</b>`;
  return html`ainda tem <b>${dinheiro(resta)}</b>`;
}

function tituloSequencia(semanas) {
  if (semanas === 0) return 'Sua sequência';
  return `Sequência de ${semanas} ${semanas === 1 ? 'semana' : 'semanas'}`;
}

function textoSemana({ atual, faltam }) {
  if (atual.estourados.length) {
    return `${atual.estourados.join(' e ')} passou do limite. A sequência recomeça na próxima semana.`;
  }
  if (faltam === 0) return 'Esta semana já conta.';
  return `Registre em mais ${faltam} ${faltam === 1 ? 'dia' : 'dias'} para esta semana contar.`;
}
