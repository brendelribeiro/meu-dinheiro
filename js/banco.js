// Guarda os dados no IndexedDB, o banco que já vem no navegador. Se você entrar com sua conta
// em Configurações, o js/nuvem.js copia as mudanças para a nuvem e traz as do outro aparelho.
//
// Excluir não apaga o registro: marca "excluidoEm". Isso permite desfazer e, no backup,
// evita que um item excluído no computador volte ao importar o arquivo do celular.

const NOME = 'meu-dinheiro';
const VERSAO = 6; // aumente ao criar uma nova tabela em "onupgradeneeded"

export const TABELAS = ['lancamentos', 'config', 'dias', 'metas', 'desejos', 'contas', 'dividas', 'faturas'];

let conexao;

function abrir() {
  conexao ??= new Promise((resolver, falhar) => {
    const pedido = indexedDB.open(NOME, VERSAO);
    pedido.onupgradeneeded = () => {
      const banco = pedido.result;
      // config: um registro só ("geral"). faturas: pagamentos do cartão (id = mês da fatura).
      // dias: dias marcados como "não gastei" (id = data).
      for (const tabela of TABELAS) {
        if (!banco.objectStoreNames.contains(tabela)) banco.createObjectStore(tabela, { keyPath: 'id' });
      }
    };
    pedido.onsuccess = () => {
      // Se outra aba abrir uma versão mais nova do app, esta libera o banco para ela.
      pedido.result.onversionchange = () => { pedido.result.close(); conexao = undefined; };
      resolver(pedido.result);
    };
    pedido.onerror = () => falhar(pedido.error);
  });
  return conexao;
}

/** Executa uma operação e só termina quando o navegador confirma a gravação. */
async function executar(tabelas, modo, operacao) {
  const banco = await abrir();
  return new Promise((resolver, falhar) => {
    const transacao = banco.transaction(tabelas, modo);
    const pedido = operacao(transacao);
    transacao.oncomplete = () => {
      resolver(pedido?.result);
      // Avisa a sincronização que há algo novo para enviar.
      if (modo === 'readwrite') dispatchEvent(new Event('dados-mudaram'));
    };
    transacao.onerror = transacao.onabort = () => falhar(transacao.error);
  });
}

/** Todos os registros não excluídos. */
export async function listar(tabela) {
  const registros = await executar(tabela, 'readonly', (t) => t.objectStore(tabela).getAll());
  return registros.filter((r) => !r.excluidoEm);
}

/** Cria (sem id) ou atualiza (com id). Devolve o registro salvo. */
export async function salvar(tabela, registro) {
  const [salvo] = await salvarVarios(tabela, [registro]);
  return salvo;
}

/** Salva vários registros de uma tabela juntos: ou grava todos, ou nenhum. */
export async function salvarVarios(tabela, registros) {
  return (await salvarJuntos({ [tabela]: registros }))[tabela];
}

/** Igual a salvarVarios, em mais de uma tabela: { desejos: [...], lancamentos: [...] }. */
export async function salvarJuntos(grupos) {
  const agora = new Date().toISOString();
  const completos = {};
  for (const [tabela, registros] of Object.entries(grupos)) {
    completos[tabela] = registros.map((r) => ({
      ...r,
      id: r.id ?? crypto.randomUUID(),
      criadoEm: r.criadoEm ?? agora,
      atualizadoEm: agora,
    }));
  }
  await executar(Object.keys(completos), 'readwrite', (t) => {
    for (const [tabela, registros] of Object.entries(completos)) {
      for (const r of registros) t.objectStore(tabela).put(r);
    }
  });
  return completos;
}

export function excluir(tabela, registro) {
  return salvar(tabela, { ...registro, excluidoEm: new Date().toISOString() });
}

// ---------- Backup ----------

/** Todas as tabelas inteiras, com os registros excluídos. */
export async function listarTudo() {
  const tudo = {};
  for (const tabela of TABELAS) tudo[tabela] = await executar(tabela, 'readonly', (t) => t.objectStore(tabela).getAll());
  return tudo;
}

/** Grava sem mudar as datas, que decidem qual versão é a mais recente ao importar. */
export function gravarComoEsta(grupos) {
  return executar(TABELAS, 'readwrite', (t) => {
    for (const [tabela, registros] of Object.entries(grupos)) {
      for (const r of registros) t.objectStore(tabela).put(r);
    }
  });
}

/** Volta o banco a um estado anterior. Usado pelo "Desfazer" da importação. */
export function substituirTudo(tabelas) {
  return executar(TABELAS, 'readwrite', (t) => {
    for (const tabela of TABELAS) {
      t.objectStore(tabela).clear();
      for (const r of tabelas[tabela]) t.objectStore(tabela).put(r);
    }
  });
}
