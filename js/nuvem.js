// Sincronização entre aparelhos pelo Supabase. O app continua funcionando sem internet:
// as mudanças ficam no aparelho e sobem quando a conexão volta.
//
// Na nuvem há uma tabela "registros", com uma linha por registro do app. Uma regra no banco
// deixa cada login ler e gravar só as próprias linhas, e outra mantém sempre a versão mais recente.
// A chave abaixo é pública por natureza: sem login ela não lê nada.
import { registroValido } from './backup.js';
import { gravarComoEsta, listarTudo, TABELAS } from './banco.js';

const URL_NUVEM = 'https://trmlqvdcechpubcctkwb.supabase.co';
const CHAVE_PUBLICA = 'sb_publishable_aTtA6CK73lVV4u3Wpg9stw_L2QqMQ9w';
const INTERVALO = 60_000;   // com o app aberto, confere a nuvem a cada minuto
const ESPERA_SALVAR = 1500; // depois de salvar algo, espera um pouco e envia
const POR_VEZ = 500;

// Guardado neste aparelho (localStorage): a sessão, até onde já baixou e o que já enviou.
const CHAVES = { sessao: 'nuvem-sessao', cursor: 'nuvem-cursor', enviados: 'nuvem-enviados', ultima: 'nuvem-ultima' };
const ler = (chave, padrao = null) => JSON.parse(localStorage.getItem(chave) ?? 'null') ?? padrao;
const gravar = (chave, valor) => localStorage.setItem(chave, JSON.stringify(valor));

let erro = '';
let rodando = null;
let deNovo = false;

// ---------- Estado, para a tela de Configurações ----------

export function estadoNuvem() {
  const sessao = ler(CHAVES.sessao);
  return { conectado: Boolean(sessao), email: sessao?.email, ultima: ler(CHAVES.ultima), erro };
}

const avisarEstado = () => dispatchEvent(new Event('nuvem-estado'));

// ---------- Login ----------

const MENSAGENS = {
  invalid_credentials: 'E-mail ou senha errados.',
  email_not_confirmed: 'Confirme o cadastro pelo link enviado ao seu e-mail e tente de novo.',
  user_already_exists: 'Já existe uma conta com este e-mail. Use "Entrar".',
  weak_password: 'Use uma senha com pelo menos 8 caracteres, misturando letras e números.',
  signup_disabled: 'Cadastro fechado. Entre com a conta que você já criou.',
  over_email_send_rate_limit: 'Muitos e-mails em pouco tempo. Espere uma hora e tente de novo.',
  validation_failed: 'Confira o e-mail digitado.',
};

async function pedirAuth(caminho, corpo) {
  let resposta;
  try {
    resposta = await fetch(`${URL_NUVEM}/auth/v1/${caminho}`, {
      method: 'POST', headers: { apikey: CHAVE_PUBLICA, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
    });
  } catch {
    throw new Error('Sem internet. Tente de novo quando a conexão voltar.');
  }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    const codigo = dados.error_code ?? dados.code ?? dados.error;
    throw new Error(MENSAGENS[codigo] ?? 'Não foi possível entrar agora. Tente de novo em alguns minutos.');
  }
  return dados;
}

function guardarSessao(d) {
  gravar(CHAVES.sessao, {
    acesso: d.access_token, renovar: d.refresh_token, expira: Date.now() + (Number(d.expires_in) || 3600) * 1000,
    email: d.user?.email ?? ler(CHAVES.sessao)?.email, usuario: d.user?.id ?? ler(CHAVES.sessao)?.usuario,
  });
}

export async function entrar(email, senha) {
  guardarSessao(await pedirAuth('token?grant_type=password', { email, password: senha }));
  erro = '';
  avisarEstado();
  sincronizar();
}

/** Cria a conta. O Supabase manda um e-mail de confirmação; o link volta para o app já conectado. */
export async function criarConta(email, senha) {
  const volta = encodeURIComponent(location.origin + location.pathname);
  const dados = await pedirAuth(`signup?redirect_to=${volta}`, { email, password: senha });
  if (dados.access_token) { guardarSessao(dados); avisarEstado(); sincronizar(); return 'conectado'; }
  return 'confirmar';
}

/** O link do e-mail de confirmação volta com a sessão no endereço (#access_token=...). */
export function lerRetornoDoEmail() {
  const parametros = new URLSearchParams(location.hash.slice(1));
  if (!parametros.has('access_token') && !parametros.has('error')) return false;
  if (parametros.has('access_token')) {
    const acesso = parametros.get('access_token');
    let usuario; let email;
    try { ({ sub: usuario, email } = JSON.parse(atob(acesso.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))); } catch { /* sem dados extras */ }
    guardarSessao({ access_token: acesso, refresh_token: parametros.get('refresh_token'), expires_in: parametros.get('expires_in'), user: { id: usuario, email } });
  } else {
    erro = 'O link de confirmação expirou. Entre com seu e-mail e senha para receber outro.';
  }
  history.replaceState(null, '', `${location.pathname}#/config`);
  return true;
}

export async function sair() {
  const sessao = ler(CHAVES.sessao);
  for (const chave of Object.values(CHAVES)) localStorage.removeItem(chave);
  erro = '';
  avisarEstado();
  if (sessao) fetch(`${URL_NUVEM}/auth/v1/logout`, { method: 'POST', headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${sessao.acesso}` } }).catch(() => {});
}

async function tokenValido() {
  const sessao = ler(CHAVES.sessao);
  if (!sessao) return null;
  if (Date.now() < sessao.expira - 60_000) return sessao.acesso;
  try {
    guardarSessao(await pedirAuth('token?grant_type=refresh_token', { refresh_token: sessao.renovar }));
  } catch (e) {
    if (/Sem internet/.test(e.message)) throw e;
    await sair();
    erro = 'Sua sessão terminou. Entre de novo para continuar sincronizando.';
    avisarEstado();
    return null;
  }
  return ler(CHAVES.sessao).acesso;
}

async function pedirDados(caminho, opcoes = {}) {
  const token = await tokenValido();
  if (!token) throw new Error('desconectado');
  const resposta = await fetch(`${URL_NUVEM}/rest/v1/${caminho}`, {
    ...opcoes,
    headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...opcoes.headers },
  });
  if (!resposta.ok) throw new Error(`nuvem respondeu ${resposta.status}`);
  return resposta.status === 204 || opcoes.method === 'POST' ? null : resposta.json();
}

// ---------- Sincronizar ----------

/** Baixa o que mudou na nuvem, junta com o aparelho e envia o que mudou aqui. */
export function sincronizar() {
  if (!ler(CHAVES.sessao)) return Promise.resolve();
  if (rodando) { deNovo = true; return rodando; }
  rodando = (async () => {
    try {
      const chegaram = await baixar();
      await enviar();
      gravar(CHAVES.ultima, new Date().toISOString());
      erro = '';
      if (chegaram > 0) dispatchEvent(new CustomEvent('dados-chegaram', { detail: chegaram }));
    } catch (e) {
      if (e.message !== 'desconectado') {
        console.warn('Sincronização adiada:', e);
        erro = navigator.onLine ? 'Não foi possível falar com a nuvem. O app tenta de novo sozinho.' : 'Sem internet. Suas mudanças sobem quando a conexão voltar.';
      }
    } finally {
      rodando = null;
      avisarEstado();
      if (deNovo) { deNovo = false; sincronizar(); }
    }
  })();
  return rodando;
}

const chaveDe = (tabela, id) => `${tabela}/${id}`;

async function baixar() {
  const enviados = ler(CHAVES.enviados, {});
  let chegaram = 0;
  // Na primeira busca, volta 10 segundos: uma gravação que terminou um pouco atrasada no servidor
  // não fica para trás. Rever um registro não faz mal, porque só a versão mais nova é gravada.
  let folga = 10_000;
  for (;;) {
    const cursor = new Date(Date.parse(ler(CHAVES.cursor, '1970-01-01T00:00:10Z')) - folga).toISOString();
    folga = 0;
    const linhas = await pedirDados(`registros?select=tabela,dados,recebido_em&recebido_em=gt.${encodeURIComponent(cursor)}&order=recebido_em.asc&limit=${POR_VEZ}`);
    if (linhas.length === 0) break;
    const recebidos = Object.fromEntries(TABELAS.map((t) => [t, []]));
    for (const { tabela, dados } of linhas) {
      if (!recebidos[tabela] || !registroValido(tabela, dados)) continue;
      recebidos[tabela].push(dados);
    }
    const locais = await listarTudo();
    const novos = {};
    for (const [tabela, registros] of Object.entries(recebidos)) {
      const porId = new Map(locais[tabela].map((r) => [r.id, r]));
      novos[tabela] = registros.filter((r) => !porId.has(r.id) || Date.parse(r.atualizadoEm) > Date.parse(porId.get(r.id).atualizadoEm));
      // O que veio da nuvem não precisa voltar para ela.
      for (const r of registros) enviados[chaveDe(tabela, r.id)] = r.atualizadoEm;
    }
    gravar(CHAVES.enviados, enviados);
    const total = Object.values(novos).reduce((soma, r) => soma + r.length, 0);
    if (total > 0) await gravarComoEsta(novos);
    chegaram += total;
    gravar(CHAVES.cursor, linhas.at(-1).recebido_em);
    if (linhas.length < POR_VEZ) break;
  }
  return chegaram;
}

async function enviar() {
  const enviados = ler(CHAVES.enviados, {});
  const tudo = await listarTudo();
  const usuario = ler(CHAVES.sessao)?.usuario;
  const linhas = [];
  for (const tabela of TABELAS) {
    for (const r of tudo[tabela]) {
      if (enviados[chaveDe(tabela, r.id)] === r.atualizadoEm || !r.atualizadoEm) continue;
      linhas.push({ ...(usuario && { usuario }), tabela, id: r.id, dados: r, atualizado_em: r.atualizadoEm });
    }
  }
  for (let i = 0; i < linhas.length; i += POR_VEZ) {
    const parte = linhas.slice(i, i + POR_VEZ);
    await pedirDados('registros?on_conflict=usuario,tabela,id', {
      method: 'POST', body: JSON.stringify(parte), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    });
    for (const l of parte) enviados[chaveDe(l.tabela, l.id)] = l.atualizado_em;
    gravar(CHAVES.enviados, enviados);
  }
}

// ---------- Quando sincronizar ----------

let espera;
export function iniciarNuvem() {
  addEventListener('dados-mudaram', () => { clearTimeout(espera); espera = setTimeout(sincronizar, ESPERA_SALVAR); });
  addEventListener('online', sincronizar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
  setInterval(() => { if (!document.hidden) sincronizar(); }, INTERVALO);
  sincronizar();
}
