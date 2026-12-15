// Backup e instalação: partes da tela de Configurações, e o lembrete mensal do Início.
import { juntar, lerBackup, montarBackup, precisaDeBackup } from '../backup.js';
import { gravarComoEsta, listarTudo, substituirTudo, TABELAS } from '../banco.js';
import { dataBR, hoje } from '../formato.js';
import { instalar, podeInstalar, rodandoInstalado } from '../instalar.js';
import { avisar, html } from '../interface.js';
import { estadoNuvem } from '../nuvem.js';

// Cada aparelho lembra do próprio backup, por isso a data não fica junto dos dados.
const CHAVE = 'ultimo-backup';
const ultimoBackup = () => localStorage.getItem(CHAVE);

/** Entrega um arquivo para o navegador salvar. */
export function baixar(nome, conteudo, tipo) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

async function baixarBackup() {
  baixar(`meu-dinheiro-${hoje()}.json`, montarBackup(await listarTudo()), 'application/json');
  localStorage.setItem(CHAVE, new Date().toISOString());
  avisar('Backup baixado. Guarde o arquivo fora deste aparelho, como no seu e-mail ou na nuvem.');
}

export function secaoBackup() {
  const ultimo = ultimoBackup();
  return html`<section class="config backup">
    <div>
      <h2>Backup</h2>
      <p>${estadoNuvem().conectado
        ? 'Seus dados também estão na sua conta. O backup é uma cópia extra, guardada por você.'
        : 'Seus dados ficam só neste navegador. Se você limpar os dados dele ou perder o aparelho, só o backup recupera.'}
        ${ultimo ? `Último backup: ${dataBR(hoje(new Date(ultimo)))}.` : 'Você ainda não fez backup neste aparelho.'}</p>
      <div class="meta-acoes">
        <button class="principal" type="button" data-baixar>Baixar backup</button>
        <button class="secundario" type="button" data-escolher>Importar backup</button>
        <input type="file" accept=".json,application/json" hidden>
      </div>
      <p class="erro" role="alert"></p>
      <div data-conferir></div>
      <p><small>O arquivo não tem senha: quem abrir consegue ler seus valores.</small></p>
    </div>
    ${!rodandoInstalado() && html`<div>
      <h2>Instalar no aparelho</h2>
      <p>${podeInstalar() ? 'O app ganha um ícone e abre sem internet.'
        : 'No menu do navegador, escolha "Instalar" ou "Adicionar à tela inicial". O app ganha um ícone e abre sem internet.'}</p>
      ${podeInstalar() && html`<button class="secundario" type="button" data-instalar>Instalar</button>`}
    </div>`}
  </section>`;
}

export function ligarBackup(area, redesenhar) {
  const secao = area.querySelector('.backup');
  const arquivo = secao.querySelector('[type=file]');
  const erro = secao.querySelector('.erro');
  const conferir = secao.querySelector('[data-conferir]');

  secao.querySelector('[data-baixar]').addEventListener('click', async () => { await baixarBackup(); await redesenhar(); });
  secao.querySelector('[data-escolher]').addEventListener('click', () => arquivo.click());
  secao.querySelector('[data-instalar]')?.addEventListener('click', async () => { await instalar(); await redesenhar(); });

  arquivo.addEventListener('change', async () => {
    if (!arquivo.files[0]) return;
    const lido = lerBackup(await arquivo.files[0].text(), TABELAS);
    arquivo.value = ''; // permite escolher o mesmo arquivo de novo
    conferir.innerHTML = '';
    erro.textContent = lido.erro ?? '';
    if (lido.erro) return;

    const antes = await listarTudo();
    const { gravar, novos, atualizados } = juntar(antes, lido.tabelas);
    if (Object.values(gravar).every((r) => r.length === 0)) {
      conferir.innerHTML = html`<p>Este aparelho já tem tudo o que está no arquivo.</p>`;
      return;
    }
    const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    conferir.innerHTML = html`<p>Backup de ${dataBR(hoje(new Date(lido.criadoEm)))}: ${plural(novos, 'registro novo', 'registros novos')}
        e ${plural(atualizados, 'atualizado', 'atualizados')}. O que existe só neste aparelho continua.</p>
      <button class="principal" type="button">Juntar aos meus dados</button>`;
    const botao = conferir.querySelector('button');
    botao.focus();
    botao.addEventListener('click', async () => {
      botao.disabled = true;
      try {
        await gravarComoEsta(gravar);
        avisar('Backup importado.', {
          nome: 'Desfazer',
          fazer: async () => { await substituirTudo(antes); await redesenhar(); },
        });
        await redesenhar();
      } catch (e) {
        console.error(e);
        botao.disabled = false;
        avisar('Não foi possível importar. Nada foi mudado.');
      }
    });
  });
}

// ---------- Lembrete no Início ----------

export function lembreteBackup(lancamentos) {
  const ultimo = ultimoBackup();
  if (!precisaDeBackup(lancamentos, ultimo)) return null;
  return html`<section class="decidir">
    <h2>Hora do backup</h2>
    <p>${ultimo ? `O último foi em ${dataBR(hoje(new Date(ultimo)))}.` : 'Seus registros ainda não têm uma cópia.'}
      Leva um clique.</p>
    <button class="principal" type="button" data-backup>Baixar backup</button>
  </section>`;
}

export function ligarLembrete(area, redesenhar) {
  area.querySelector('[data-backup]')?.addEventListener('click', async () => { await baixarBackup(); await redesenhar(); });
}
