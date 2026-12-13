// Tela Relatório: números do mês, para onde foi o dinheiro, sugestões, recorrentes e desejos.
import { listar } from '../banco.js';
import { doMes, somar } from '../calculos.js';
import { atualizarConfig, carregarConfig } from '../config.js';
import { situacaoDasContas } from '../contas.js';
import { organizarDesejos } from '../desejos.js';
import { dinheiro, hoje, nomeMes, somarMeses } from '../formato.js';
import { avisar, html } from '../interface.js';
import { avaliarMetas, carregarMetas } from '../metas.js';
import { avaliarDividas, parcelasComoContas } from '../dividas.js';
import { acharPote } from '../potes.js';
import { acharRecorrentes, CLASSES, gastosPorPote, gerarSugestoes, numerosDoMes, projetarSaldo } from '../relatorio.js';
import { cartaoDesejo, ligarDesejos } from './desejos.js';

/** Endereços: #/relatorio e #/relatorio/2026-11 */
export async function telaRelatorio(area, mesPedido) {
  const [desejos, lancamentos, config, metas, contas, dividas] = await Promise.all(
    [listar('desejos'), listar('lancamentos'), carregarConfig(), carregarMetas(), listar('contas'), listar('dividas')]);
  const dia = hoje();
  const mes = /^20\d\d-(0[1-9]|1[0-2])$/.test(mesPedido) ? mesPedido : dia.slice(0, 7);
  const mesAtual = mes === dia.slice(0, 7);
  const principal = avaliarMetas(metas, lancamentos, config, dia).find((s) => s.principal);
  const recorrentes = acharRecorrentes(lancamentos, mes, config);
  const sugestoes = gerarSugestoes({ lancamentos, mes, config, meta: principal, hoje: dia });
  // Contas pagas com potes de guardar não mexem no saldo.
  const aPagar = somar(situacaoDasContas([...contas, ...parcelasComoContas(avaliarDividas(dividas, lancamentos))], lancamentos, dia).pendentes
    .filter((p) => !acharPote(p.conta.pote).guardar).map((p) => p.conta.valor));
  const temDados = doMes(lancamentos, mes).length > 0;

  area.innerHTML = html`
    <header class="topo-extrato">
      <a class="icone" href="#/relatorio/${somarMeses(mes, -1)}" aria-label="Mês anterior">‹</a>
      <h1>${nomeMes(mes)}</h1>
      <a class="icone" href="#/relatorio/${somarMeses(mes, 1)}" aria-label="Próximo mês">›</a>
    </header>
    <div class="relatorio">
      ${temDados
        ? html`${quadroDeNumeros(numerosDoMes(lancamentos, mes), mesAtual ? projetarSaldo(lancamentos, dia, recorrentes, aPagar) : null)}
          ${grafico(gastosPorPote(lancamentos, mes), mes)}
          ${secaoSugestoes(sugestoes)}`
        : html`<p class="vazio">Nenhum lançamento neste mês. <a href="#/registrar">Registrar</a></p>`}
      ${recorrentes.length > 0 && secaoRecorrentes(recorrentes)}
      ${secaoDesejos(organizarDesejos(desejos), config)}
    </div>`;

  const redesenhar = () => area.isConnected && telaRelatorio(area, mes);
  ligarDesejos(area, desejos, principal, redesenhar);

  area.querySelector('[data-ainda-uso]')?.addEventListener('click', async (e) => {
    await atualizarConfig({ aindaUso: { ...config.aindaUso, [e.target.value]: dia.slice(0, 7) } });
    avisar('Anotado. Pergunto de novo daqui a 3 meses.');
    await redesenhar();
  });

  for (const seletor of area.querySelectorAll('[data-classe]')) {
    const chave = seletor.dataset.classe;
    seletor.value = recorrentes.find((r) => r.chave === chave).classe;
    seletor.addEventListener('change', async () => {
      const { classes } = await carregarConfig();
      await atualizarConfig({ classes: { ...classes, [chave]: seletor.value } });
      await redesenhar();
      [...area.querySelectorAll('[data-classe]')].find((s) => s.dataset.classe === chave)?.focus();
    });
  }
}

const porcento = (n) => `${Math.round(n * 100)}%`;

function quadroDeNumeros({ atual, anterior, media }, projecao) {
  const medias = media.meses === 1 ? 'mês anterior' : `média de ${media.meses} meses`;
  const item = (nome, valor, nota) => html`<div><dt>${nome}</dt><dd>${valor}${nota && html`<small>${nota}</small>`}</dd></div>`;
  return html`<dl class="numeros">
    ${item('Taxa de poupança', atual.poupanca === null ? 'sem entradas' : porcento(atual.poupanca),
      anterior.poupanca !== null && `mês anterior: ${porcento(anterior.poupanca)}`)}
    ${item('Liberdade financeira', atual.liberdade === null ? 'sem gastos' : porcento(atual.liberdade), 'dos gastos pagos por renda passiva')}
    ${item('Entrou', dinheiro(atual.entrou), media.meses > 0 && `${medias}: ${dinheiro(media.entrou)}`)}
    ${item('Saiu', dinheiro(atual.saiu), media.meses > 0 && `${medias}: ${dinheiro(media.saiu)}`)}
    ${(atual.extra > 0 || anterior.extra > 0) && item('Renda extra', dinheiro(atual.extra), `mês anterior: ${dinheiro(anterior.extra)}`)}
    ${projecao !== null && item('Saldo no fim do mês', dinheiro(projecao), 'no ritmo atual, com o que já entrou e as contas a pagar')}
  </dl>`;
}

/** Barras horizontais: este mês em cor, o anterior em cinza. Todos os valores aparecem por escrito. */
function grafico(gastos, mes) {
  if (gastos.length === 0) return html`<section><h2>Para onde foi</h2><p class="vazio">Nenhum gasto neste mês.</p></section>`;
  const maior = Math.max(...gastos.flatMap((g) => [g.valor, g.anterior]));
  const largura = (valor) => `width:${(valor / maior) * 100}%`;
  const [nomeDeste, nomeAnterior] = [mes, somarMeses(mes, -1)].map((m) => nomeMes(m).split(' ')[0]);
  return html`<section class="grafico">
    <h2>Para onde foi</h2>
    <p class="legenda"><span class="este">${nomeDeste}</span><span class="antes">${nomeAnterior}</span></p>
    ${gastos.map(({ pote, valor, anterior, categorias }) => html`
      <a class="coluna" href="#/extrato/${mes}/${pote.id}">
        <span class="pote-nome">${pote.nome}</span>
        <span class="valores"><b>${dinheiro(valor)}</b><small><span class="so-leitor">${nomeAnterior}: </span>${dinheiro(anterior)}</small></span>
        <span class="barras" aria-hidden="true"><i class="este" style="${largura(valor)}"></i><i class="antes" style="${largura(anterior)}"></i></span>
        ${categorias.length > 0 && html`<small class="partes">${categorias.map(([nome, v]) => `${nome} ${dinheiro(v)}`).join(' · ')}</small>`}
      </a>`)}
  </section>`;
}

function secaoSugestoes(sugestoes) {
  return html`<section class="sugestoes">
    <h2>O que chama atenção</h2>
    ${sugestoes.length
      ? html`<ul>${sugestoes.map((s) => html`<li><p>${s.texto}</p>
          ${s.chave && html`<button class="secundario" type="button" data-ainda-uso value="${s.chave}">Ainda uso</button>`}</li>`)}</ul>`
      : html`<p class="vazio">Nada fora do comum. As comparações ficam melhores depois de 2 ou 3 meses de registros.</p>`}
  </section>`;
}

function secaoRecorrentes(recorrentes) {
  const totais = CLASSES
    .map((c) => ({ ...c, total: somar(recorrentes.filter((r) => r.classe === c.id).map((r) => r.valor)) }))
    .filter((c) => c.total > 0);
  return html`<section class="recorrentes">
    <h2>Gastos recorrentes</h2>
    <p>Por mês: ${totais.map((c) => `${c.nome.toLowerCase()} ${dinheiro(c.total)}`).join(', ')}.</p>
    <ul>${recorrentes.map((r) => html`<li>
      <span>${r.nome}<small>${dinheiro(r.valor)} há ${r.meses} meses</small></span>
      <select data-classe="${r.chave}" aria-label="Classificação de ${r.nome}">
        ${CLASSES.map((c) => html`<option value="${c.id}">${c.nome}</option>`)}</select>
    </li>`)}</ul>
    <small>Ativo gera renda ou valor futuro. Consumo só tira dinheiro do bolso.</small>
  </section>`;
}

function secaoDesejos({ prontos, esperando, salvo, desistencias }, config) {
  return html`<section class="desejos">
    <h2>Lista de Desejos</h2>
    ${salvo > 0 && html`<p>Dinheiro salvo: <b>${dinheiro(salvo)}</b> em ${desistencias}
      ${desistencias === 1 ? 'compra' : 'compras'} que você deixou passar.</p>`}
    ${prontos.length + esperando.length > 0
      ? html`<ul>${prontos.map((d) => cartaoDesejo(d, true))}${esperando.map((d) => cartaoDesejo(d, false))}</ul>`
      : html`<p class="vazio">${config.minimo48h > 0
        ? `Nenhuma compra em espera. Ao registrar um gasto acima de ${dinheiro(config.minimo48h)} fora de Essenciais, você pode deixá-lo aqui por 48 horas.`
        : html`A regra das 48 horas está desligada. <a href="#/config">Ligar em Configurações</a>`}</p>`}
  </section>`;
}
