// Ponto de partida: lê o endereço (#/tela/parametros) e desenha a tela certa.
import { telaInicio } from './telas/inicio.js';
import { telaRegistrar } from './telas/registrar.js';
import { telaExtrato } from './telas/extrato.js';
import { telaMetas } from './telas/metas.js';
import { telaRelatorio } from './telas/relatorio.js';
import { telaConfig } from './telas/config.js';
import { telaContas } from './telas/contas.js';
import { telaCartao } from './telas/cartao.js';
import { telaDividas } from './telas/dividas.js';
import { prepararOffline } from './instalar.js';
import { iniciarNuvem, lerRetornoDoEmail } from './nuvem.js';
import { html } from './interface.js';

const TELAS = {
  inicio: telaInicio, registrar: telaRegistrar, extrato: telaExtrato,
  metas: telaMetas, relatorio: telaRelatorio, config: telaConfig, contas: telaContas,
  cartao: telaCartao, dividas: telaDividas,
};
const INICIAL = 'inicio';

const area = document.getElementById('tela');

async function navegar() {
  const [, pedida, ...parametros] = location.hash.split('/');
  const nome = Object.hasOwn(TELAS, pedida) ? pedida : INICIAL;

  for (const link of document.querySelectorAll('[data-tela]')) {
    if (link.dataset.tela === nome) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  // Cada tela recebe uma área nova. Se você trocar de tela enquanto a anterior
  // ainda carrega, ela termina fora da página e não atrapalha.
  const conteudo = document.createElement('div');
  area.replaceChildren(conteudo);
  window.scrollTo(0, 0);
  try {
    await TELAS[nome](conteudo, ...parametros);
  } catch (erro) {
    console.error(erro);
    conteudo.innerHTML = html`<h1>Não foi possível abrir os dados</h1>
      <p>Recarregue a página. Se continuar, confira se o navegador não está em modo anônimo.</p>`;
  }
}

// Atalho: N abre um novo registro (quando você não está digitando).
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches('input:not([type=radio]), select, textarea')) return;
  e.preventDefault();
  if (location.hash === '#/registrar') document.querySelector('[name="valor"]')?.focus();
  else location.hash = '#/registrar';
});

// Ao voltar para o app depois de um tempo, atualiza o dia e a contagem das 48 horas.
// Só nas telas de consulta, para não apagar o que você estiver digitando.
let saiuEm = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saiuEm = Date.now();
  else if (Date.now() - saiuEm > 10 * 60_000 && /^(#\/(inicio|relatorio.*))?$/.test(location.hash)) navegar();
});

// Dados novos vindos do outro aparelho: redesenha, a não ser que você esteja preenchendo algo.
window.addEventListener('dados-chegaram', () => {
  const editando = document.activeElement?.matches('input, select, textarea')
    || /^#\/(registrar|contas\/|dividas\/|metas\/|cartao\/)/.test(location.hash);
  if (!editando) navegar();
});

lerRetornoDoEmail();
window.addEventListener('hashchange', navegar);
navegar();
prepararOffline();
iniciarNuvem();
