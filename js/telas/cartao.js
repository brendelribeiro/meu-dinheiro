// Tela do cartão (#/cartao): dias de fechamento e vencimento, e as faturas.
import { listar } from '../banco.js';
import { listarFaturas } from '../cartao.js';
import { detalhe, linkEditar, titulo } from '../componentes.js';
import { atualizarConfig, carregarConfig } from '../config.js';
import { dataBR, dinheiro, hoje, nomeMes, numero } from '../formato.js';
import { avisar, html } from '../interface.js';
import { semErros } from './metas-formularios.js';

export async function telaCartao(area) {
  const [config, lancamentos, pagamentos] = await Promise.all([carregarConfig(), listar('lancamentos'), listar('faturas')]);
  const { cartao } = config;
  const faturas = listarFaturas(lancamentos, pagamentos, cartao, hoje());
  const campoDia = (nome, rotulo, valor) => html`<div><label><span class="rotulo">${rotulo}</span>
    <input name="${nome}" inputmode="numeric" maxlength="2" placeholder="dia" aria-describedby="erro-${nome}" value="${valor}"></label>
    <p class="erro" id="erro-${nome}" role="alert"></p></div>`;

  area.innerHTML = html`
    <h1>Cartão de crédito</h1>
    <form class="form-meta" novalidate autocomplete="off">
      <div class="dupla">${campoDia('fecha', 'Dia em que a fatura fecha', cartao?.fecha)}
        ${campoDia('vence', 'Dia em que a fatura vence', cartao?.vence)}</div>
      <small>Os dois dias aparecem na sua fatura. Não precisa do número do cartão.</small>
      <div class="acoes"><button class="${cartao ? 'secundario' : 'principal'}" type="submit">Salvar</button></div>
    </form>
    ${cartao && html`<section class="faturas">
      <h2>Faturas</h2>
      ${faturas.length === 0
        ? html`<p class="vazio">Ao registrar uma saída, marque "No cartão" e ela aparece aqui.</p>`
        : [...faturas].sort(ordem).map(cartaoFatura)}
    </section>`}
    <p><a href="#/contas">Voltar às contas</a></p>`;

  const form = area.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ler = (texto) => (/^\d{1,2}$/.test(texto.trim()) && texto >= 1 && texto <= 31 ? Number(texto) : 0);
    const [fecha, vence] = [ler(form.fecha.value), ler(form.vence.value)];
    const erro = 'Digite um dia, de 1 a 31.';
    if (!semErros(form, { fecha: !fecha && erro, vence: !vence && erro })) return;
    await atualizarConfig({ cartao: { fecha, vence } });
    avisar('Cartão salvo. Agora a opção "No cartão" aparece em Registrar.');
    if (area.isConnected) await telaCartao(area);
  });
}

/** A fatura aberta primeiro, depois as fechadas a pagar, as próximas e as pagas. */
function ordem(a, b) {
  const peso = (f) => (f.estado === 'aberta' ? 0 : f.estado === 'futura' ? 2 : f.falta > 0 ? 1 : 3);
  return peso(a) - peso(b) || (peso(a) === 3 ? b.mes.localeCompare(a.mes) : a.mes.localeCompare(b.mes));
}

function cartaoFatura(f) {
  const situacao = {
    aberta: `aberta, fecha em ${dataBR(f.fecha)}`,
    futura: `só parcelas por enquanto, vence em ${dataBR(f.vence)}`,
    fechada: f.falta > 0 ? `a pagar, vence em ${dataBR(f.vence)}`
      : `paga em ${dataBR(f.pagamento.data)}${f.pagamento.valor < f.pagamento.total ? `, faltaram ${dinheiro(f.pagamento.total - f.pagamento.valor)}` : ''}`,
  }[f.estado];
  return html`<details ${f.estado === 'aberta' && 'open'}>
    <summary><span>${nomeMes(f.mes)}<small>${situacao}</small></span><b>${dinheiro(f.total)}</b></summary>
    <ul class="ultimos">${f.itens.map((l) => html`<li><a href="${linkEditar(l)}">
      <span>${titulo(l)}<small>${dataBR(l.parcela?.compra ?? l.data)} · ${detalhe(l, [])}</small></span><b>${numero(l.valor)}</b></a></li>`)}</ul>
  </details>`;
}
