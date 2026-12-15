// Sincronizar aparelhos: parte da tela de Configurações.
import { criarConta, entrar, estadoNuvem, sair, sincronizar } from '../nuvem.js';
import { avisar, html } from '../interface.js';

let ouvinte; // um só por vez, mesmo que a tela seja redesenhada
const hora = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function secaoNuvem() {
  const { conectado, email, ultima, erro } = estadoNuvem();
  return html`<section class="config nuvem">
    <div>
      <h2>Sincronizar aparelhos</h2>
      ${conectado ? html`
        <p>Conectado como <b>${email ?? 'sua conta'}</b>. O que você registrar aqui aparece no outro aparelho ao abrir o app.</p>
        <p data-status>${erro || (ultima ? `Última sincronização: ${hora(ultima)}.` : 'Sincronizando...')}</p>
        <div class="meta-acoes">
          <button class="secundario" type="button" data-sincronizar>Sincronizar agora</button>
          <button class="secundario" type="button" data-sair>Sair</button>
        </div>`
      : html`
        <p>Entre com a mesma conta no celular e no computador para os registros aparecerem nos dois.
          Sem login, os dados continuam só neste aparelho.</p>
        <form class="entrar" novalidate>
          <label>E-mail <input name="email" type="email" autocomplete="email" required></label>
          <label>Senha <input name="senha" type="password" autocomplete="current-password" minlength="8" required></label>
          <p class="erro" role="alert">${erro}</p>
          <div class="meta-acoes">
            <button class="principal" type="submit">Entrar</button>
            <button class="secundario" type="button" data-criar>Criar conta</button>
          </div>
        </form>`}
    </div>
  </section>`;
}

export function ligarNuvem(area, redesenhar) {
  const secao = area.querySelector('.nuvem');
  const status = secao.querySelector('[data-status]');
  removeEventListener('nuvem-estado', ouvinte);
  const atualizar = () => {
    if (!area.isConnected || !area.querySelector('.nuvem')) { removeEventListener('nuvem-estado', atualizar); return; }
    const { conectado, ultima, erro } = estadoNuvem();
    if (!conectado || !status) { redesenhar(); return; }
    status.textContent = erro || (ultima ? `Última sincronização: ${hora(ultima)}.` : 'Sincronizando...');
  };
  ouvinte = atualizar;
  addEventListener('nuvem-estado', atualizar);

  secao.querySelector('[data-sincronizar]')?.addEventListener('click', () => { status.textContent = 'Sincronizando...'; sincronizar(); });
  secao.querySelector('[data-sair]')?.addEventListener('click', async () => {
    await sair();
    avisar('Você saiu. Os dados continuam neste aparelho.');
  });

  const form = secao.querySelector('form.entrar');
  if (!form) return;
  const erro = form.querySelector('.erro');
  const conferir = () => {
    const email = form.email.value.trim();
    const senha = form.senha.value;
    if (!/^\S+@\S+\.\S+$/.test(email)) { erro.textContent = 'Digite seu e-mail.'; form.email.focus(); return null; }
    if (senha.length < 8) { erro.textContent = 'A senha precisa ter pelo menos 8 caracteres.'; form.senha.focus(); return null; }
    erro.textContent = '';
    return { email, senha };
  };
  const ocupado = (sim) => { for (const b of form.querySelectorAll('button')) b.disabled = sim; };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const dados = conferir();
    if (!dados) return;
    ocupado(true);
    try {
      await entrar(dados.email, dados.senha);
      avisar('Conectado. Juntando os registros deste aparelho com a nuvem.');
    } catch (falha) {
      erro.textContent = falha.message;
      ocupado(false);
    }
  });
  form.querySelector('[data-criar]').addEventListener('click', async () => {
    form.senha.autocomplete = 'new-password';
    const dados = conferir();
    if (!dados) return;
    ocupado(true);
    try {
      const resultado = await criarConta(dados.email, dados.senha);
      if (resultado === 'confirmar') {
        erro.textContent = '';
        form.replaceChildren(Object.assign(document.createElement('p'), {
          textContent: `Enviamos um link para ${dados.email}. Abra o e-mail neste aparelho e toque no link para confirmar. Depois, nos outros aparelhos, é só usar "Entrar".`,
        }));
      }
    } catch (falha) {
      erro.textContent = falha.message;
      ocupado(false);
    }
  });
}
