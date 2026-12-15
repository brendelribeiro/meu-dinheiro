// Configurações: renda, horas de trabalho, regra das 48 horas, percentuais dos potes e backup.
import { carregarConfig, percentuaisDo, PERCENTUAIS_PADRAO, salvarConfig } from '../config.js';
import { somar } from '../calculos.js';
import { arrumarAoSair } from '../componentes.js';
import { hoje, lerValor, numero } from '../formato.js';
import { avisar, html } from '../interface.js';
import { POTES } from '../potes.js';
import { ligarBackup, secaoBackup } from './backup.js';
import { ligarNuvem, secaoNuvem } from './nuvem.js';

export async function telaConfig(area) {
  const config = await carregarConfig();
  const mes = hoje().slice(0, 7);
  const atuais = percentuaisDo(config, mes);

  area.innerHTML = html`
    <h1>Configurações</h1>
    ${secaoNuvem()}
    <form class="config" novalidate autocomplete="off">
      <section>
        <h2>Valor da sua hora</h2>
        <p>Serve para mostrar cada gasto em horas de trabalho.</p>
        <div class="linha-final">
          <label>
            <span class="rotulo">Renda mensal estimada</span>
            <input name="renda" inputmode="decimal" placeholder="0,00" aria-describedby="erro-renda ajuda-renda"
              value="${config.rendaEstimada ? numero(config.rendaEstimada) : ''}">
          </label>
          <label>
            <span class="rotulo">Horas trabalhadas por mês</span>
            <input name="horas" inputmode="numeric" aria-describedby="erro-horas" value="${config.horasMes}">
          </label>
        </div>
        <p class="erro" id="erro-renda" role="alert"></p>
        <p class="erro" id="erro-horas" role="alert"></p>
        <p id="ajuda-renda"><small>A estimativa só vale no começo. Depois, o app usa a média do que você recebeu nos 3 meses anteriores.</small></p>
      </section>

      <section>
        <h2>Regra das 48 horas</h2>
        <p>Compras acima deste valor podem esperar na Lista de Desejos antes de virar gasto. Não vale para Essenciais.</p>
        <label><span class="rotulo">Valor mínimo</span>
          <input name="minimo" inputmode="decimal" placeholder="0,00" aria-describedby="erro-minimo ajuda-minimo"
            value="${config.minimo48h ? numero(config.minimo48h) : ''}"></label>
        <p class="erro" id="erro-minimo" role="alert"></p>
        <p id="ajuda-minimo"><small>Em branco, a regra fica desligada.</small></p>
      </section>

      <section>
        <h2>Divisão das entradas</h2>
        <p>Vale para este mês e os próximos. Os meses passados não mudam.</p>
        <div class="percentuais">${POTES.map((p) => html`
          <label><span>${p.nome}</span>
            <span class="caixa-percentual"><input name="${p.id}" inputmode="numeric" maxlength="3" value="${atuais[p.id]}"> %</span>
          </label>`)}</div>
        <p class="soma" role="status"></p>
        <button class="texto" type="button" data-padrao>Voltar para a divisão recomendada</button>
      </section>

      <div class="acoes">
        <button class="principal" type="submit">Salvar</button>
        <a class="secundario" href="#/inicio">Cancelar</a>
      </div>
    </form>
    ${secaoBackup()}`;

  ligarBackup(area, () => area.isConnected && telaConfig(area));
  ligarNuvem(area, () => area.isConnected && telaConfig(area));
  const form = area.querySelector('form.config');
  const campo = form.elements;
  const soma = area.querySelector('.soma');

  /** Percentuais digitados, ou NaN onde não for um inteiro de 0 a 100. */
  const lerPercentuais = () => Object.fromEntries(POTES.map((p) => {
    const texto = campo[p.id].value.trim();
    return [p.id, /^\d{1,3}$/.test(texto) && Number(texto) <= 100 ? Number(texto) : NaN];
  }));

  /** Mostra a soma e diz se ela fecha em 100%. */
  function conferirSoma() {
    const total = somar(Object.values(lerPercentuais()));
    const certo = total === 100;
    soma.classList.toggle('erro', !certo);
    if (certo) soma.textContent = 'Soma: 100%';
    else if (Number.isNaN(total)) soma.textContent = 'Use só números inteiros, de 0 a 100.';
    else soma.textContent = `Soma: ${total}%. ${total < 100 ? `Faltam ${100 - total}%` : `Sobram ${total - 100}%`} para fechar em 100%.`;
    return certo;
  }

  area.querySelector('.percentuais').addEventListener('input', conferirSoma);
  area.querySelector('[data-padrao]').addEventListener('click', () => {
    for (const p of POTES) campo[p.id].value = PERCENTUAIS_PADRAO[p.id];
    conferirSoma();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const lerOpcional = (texto) => (/^0*(,0*)?$/.test(texto.trim()) ? 0 : lerValor(texto));
    const renda = lerOpcional(campo.renda.value);
    const minimo = lerOpcional(campo.minimo.value);
    const horas = /^\d{1,3}$/.test(campo.horas.value.trim()) ? Number(campo.horas.value) : 0;
    const horasCertas = horas >= 1 && horas <= 744;

    form.querySelector('#erro-renda').textContent = renda === null ? 'Digite um valor, como 5.000, ou deixe em branco.' : '';
    form.querySelector('#erro-horas').textContent = horasCertas ? '' : 'Digite as horas do mês, de 1 a 744.';
    form.querySelector('#erro-minimo').textContent = minimo === null ? 'Digite um valor, como 200, ou deixe em branco.' : '';
    if (renda === null) return campo.renda.focus();
    if (!horasCertas) return campo.horas.focus();
    if (minimo === null) return campo.minimo.focus();
    if (!conferirSoma()) return campo.ouro.focus();

    try {
      await salvarConfig(config, { rendaEstimada: renda, horasMes: horas, minimo48h: minimo, percentuais: lerPercentuais(), mes });
      avisar('Configurações salvas.');
      location.hash = '#/inicio';
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível salvar. Tente de novo.');
    }
  });

  arrumarAoSair(campo.renda, lerValor, numero);
  arrumarAoSair(campo.minimo, lerValor, numero);
  conferirSoma();
}
