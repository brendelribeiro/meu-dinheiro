// Tela Extrato: lançamentos de um mês, com filtro por pote, edição e exclusão.
import { listar, salvarVarios } from '../banco.js';
import { doMes, resumir } from '../calculos.js';
import { detalhe, linkEditar, quadroDoMes, titulo, valorComSinal } from '../componentes.js';
import { dinheiro, hoje, nomeDia, nomeMes, somarMeses } from '../formato.js';
import { avisar, html } from '../interface.js';
import { montarCSV } from '../backup.js';
import { carregarMetas, nomeDaMeta } from '../metas.js';
import { acharPote, POTES_DE_SAIDA } from '../potes.js';
import { baixar } from './backup.js';

const POTES_DO_FILTRO = [...POTES_DE_SAIDA, acharPote('dividas'), acharPote('ouro')];

// Fica fora da função para o filtro continuar valendo ao trocar de mês.
let filtro = 'todos';

const LAPIS = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></svg>`;
const LIXEIRA = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg>`;

/** Endereços: #/extrato, #/extrato/2026-12 e #/extrato/2026-12/lazer (já filtrado). */
export async function telaExtrato(area, mesPedido, potePedido) {
  const mes = /^20\d\d-(0[1-9]|1[0-2])$/.test(mesPedido) ? mesPedido : hoje().slice(0, 7);
  if (!mesPedido) filtro = 'todos';
  if (acharPote(potePedido)) filtro = potePedido;
  const metas = await carregarMetas();
  const todos = await listar('lancamentos');
  const lancamentos = doMes(todos, mes);
  const visiveis = lancamentos.filter((l) =>
    filtro === 'todos' || (filtro === 'entradas' ? l.tipo === 'entrada' : l.pote === filtro));

  area.innerHTML = html`
    <header class="topo-extrato">
      <a class="icone" href="#/extrato/${somarMeses(mes, -1)}" aria-label="Mês anterior">‹</a>
      <h1 tabindex="-1">${nomeMes(mes)}</h1>
      <a class="icone" href="#/extrato/${somarMeses(mes, 1)}" aria-label="Próximo mês">›</a>
    </header>

    ${quadroDoMes(resumir(lancamentos))}

    <div class="filtro">
      <label>Mostrar
        <select>
          <option value="todos">Tudo</option>
          <option value="entradas">Entradas</option>
          ${POTES_DO_FILTRO.map((p) => html`<option value="${p.id}">${p.nome}</option>`)}
        </select>
      </label>
      ${filtro !== 'todos' && html`<span>Total: <b>${dinheiro(visiveis.reduce((s, l) => s + (l.tipo === 'resgate' ? -l.valor : l.valor), 0))}</b></span>`}
    </div>

    ${visiveis.length === 0 && html`<p class="vazio">
      ${lancamentos.length ? 'Nenhum lançamento com esse filtro.' : 'Nenhum lançamento neste mês.'}
      <a href="#/registrar">Registrar</a></p>`}

    ${agruparPorDia(visiveis).map(([dia, itens]) => html`
      <section class="dia">
        <h2>${nomeDia(dia)}</h2>
        <ul>${itens.map((l) => html`
          <li>
            <span class="texto">${titulo(l)}<small>${detalhe(l, metas)}</small></span>
            ${valorComSinal(l)}
            <a class="icone" href="${linkEditar(l)}" aria-label="Editar ${titulo(l)}" title="Editar">${LAPIS}</a>
            <button class="icone" type="button" data-excluir="${l.id}" aria-label="Excluir ${titulo(l)}" title="Excluir">${LIXEIRA}</button>
          </li>`)}</ul>
      </section>`)}
    ${todos.length > 0 && html`<p class="planilha">Baixar planilha (CSV):
      ${lancamentos.length > 0 && html`<button class="texto" type="button" data-csv="mes">${nomeMes(mes)}</button>`}
      <button class="texto" type="button" data-csv="tudo">Tudo</button></p>`}`;

  for (const botao of area.querySelectorAll('[data-csv]')) {
    botao.addEventListener('click', () => {
      const doBotao = botao.dataset.csv === 'mes' ? [lancamentos, mes] : [todos, 'completo'];
      baixar(`extrato-${doBotao[1]}.csv`, montarCSV(doBotao[0], (id) => nomeDaMeta(metas, id)), 'text/csv;charset=utf-8');
    });
  }

  // Redesenha só se esta tela ainda estiver aberta (o "Desfazer" pode vir depois de sair dela).
  const redesenhar = async () => {
    if (!area.isConnected) return;
    await telaExtrato(area, mes);
    area.querySelector('h1').focus({ preventScroll: true });
  };

  const seletor = area.querySelector('select');
  seletor.value = filtro;
  seletor.addEventListener('change', async () => {
    filtro = seletor.value;
    await telaExtrato(area, mes);
    area.querySelector('select').focus();
  });

  for (const botao of area.querySelectorAll('[data-excluir]')) {
    botao.addEventListener('click', async () => {
      botao.disabled = true;
      const item = lancamentos.find((l) => l.id === botao.dataset.excluir);
      try {
        // Excluir uma parcela exclui a compra inteira.
        const itens = item.parcela
          ? (await listar('lancamentos')).filter((l) => l.parcela?.grupo === item.parcela.grupo) : [item];
        const excluidoEm = new Date().toISOString();
        await salvarVarios('lancamentos', itens.map((l) => ({ ...l, excluidoEm })));
        avisar(itens.length > 1 ? `${titulo(item)}: compra excluída, com as ${itens.length} parcelas.`
          : `${titulo(item)}, ${dinheiro(item.valor)}: excluído.`, {
          nome: 'Desfazer',
          fazer: async () => { await salvarVarios('lancamentos', itens); await redesenhar(); },
        });
        await redesenhar();
      } catch (erro) {
        console.error(erro);
        botao.disabled = false;
        avisar('Não foi possível excluir. Tente de novo.');
      }
    });
  }
}

/** [["2026-12-13", [...]], ["2026-12-05", [...]]], mantendo a ordem recebida. */
function agruparPorDia(lancamentos) {
  const dias = new Map();
  for (const l of lancamentos) {
    if (!dias.has(l.data)) dias.set(l.data, []);
    dias.get(l.data).push(l);
  }
  return [...dias];
}
