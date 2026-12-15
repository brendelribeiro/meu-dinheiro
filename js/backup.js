// Backup: um arquivo com todos os dados, a junção ao importar e a planilha do extrato.
import { acharOrigem, acharPote } from './potes.js';

const FORMATO = 1; // aumente se a estrutura do arquivo mudar
const DIAS_ENTRE_BACKUPS = 30;
const DIAS_PARA_O_PRIMEIRO = 7;

/** "tabelas": { lancamentos: [...], metas: [...] }, incluindo os excluídos. */
export function montarBackup(tabelas, agora = new Date()) {
  return JSON.stringify({ app: 'meu-dinheiro', formato: FORMATO, criadoEm: agora.toISOString(), tabelas }, null, 1);
}

/** Lê o arquivo. Devolve { criadoEm, tabelas } ou { erro } com uma frase para a tela. */
export function lerBackup(texto, nomesDasTabelas) {
  let dados;
  try { dados = JSON.parse(texto); } catch { return { erro: 'Este arquivo não é um backup do Meu Dinheiro.' }; }
  if (dados?.app !== 'meu-dinheiro' || typeof dados.tabelas !== 'object' || dados.tabelas === null) {
    return { erro: 'Este arquivo não é um backup do Meu Dinheiro.' };
  }
  if (dados.formato > FORMATO) return { erro: 'Este backup veio de uma versão mais nova do app. Atualize o app e tente de novo.' };
  const tabelas = {};
  for (const nome of nomesDasTabelas) {
    const registros = dados.tabelas[nome] ?? [];
    if (!Array.isArray(registros) || !registros.every((r) => registroValido(nome, r))) {
      return { erro: 'O arquivo está danificado. Nada foi importado.' };
    }
    tabelas[nome] = registros;
  }
  return { criadoEm: dados.criadoEm, tabelas };
}

/** Um registro quebrado impediria o app de abrir, então a conferência vem antes de gravar. */
export function registroValido(tabela, r) {
  if (typeof r?.id !== 'string' || Number.isNaN(Date.parse(r.atualizadoEm))) return false;
  const inteiro = (n) => Number.isSafeInteger(n) && n >= 0;
  const dia = (d) => /^\d{4}-\d\d-\d\d$/.test(d);
  switch (tabela) {
    case 'lancamentos':
      return ['entrada', 'saida', 'resgate'].includes(r.tipo) && inteiro(r.valor) && dia(r.data)
        && typeof r.descricao === 'string' && typeof r.criadoEm === 'string'
        && (r.tipo === 'entrada' || Boolean(acharPote(r.pote)));
    case 'metas': return typeof r.nome === 'string' && inteiro(r.valor) && inteiro(r.inicial);
    case 'desejos': return typeof r.nome === 'string' && inteiro(r.valor) && Boolean(acharPote(r.pote));
    case 'contas': return typeof r.nome === 'string' && inteiro(r.valor) && Array.isArray(r.pulados) && Boolean(acharPote(r.pote));
    case 'dividas': return typeof r.nome === 'string' && r.valor > 0 && inteiro(r.valor) && r.juros >= 0 && Array.isArray(r.pulados);
    case 'faturas': return inteiro(r.total) && inteiro(r.valor) && dia(r.data);
    case 'config': return Array.isArray(r.historicoPotes);
    default: return true;
  }
}

/**
 * Junta o arquivo com os dados do aparelho. Para cada registro vale a versão mais recente,
 * inclusive se ela for uma exclusão. Nada do aparelho se perde por faltar no arquivo.
 * Devolve só o que precisa ser gravado.
 */
export function juntar(locais, importadas) {
  const gravar = {};
  let novos = 0;
  let atualizados = 0;
  for (const [tabela, registros] of Object.entries(importadas)) {
    const porId = new Map((locais[tabela] ?? []).map((r) => [r.id, r]));
    gravar[tabela] = registros.filter((r) => {
      const local = porId.get(r.id);
      if (!local) { if (!r.excluidoEm) novos += 1; return true; }
      if (Date.parse(r.atualizadoEm) <= Date.parse(local.atualizadoEm)) return false;
      atualizados += 1;
      return true;
    });
  }
  return { gravar, novos, atualizados };
}

/** Hora de lembrar: 7 dias depois do primeiro registro, e depois a cada 30 dias. */
export function precisaDeBackup(lancamentos, ultimoBackup, agora = new Date()) {
  if (lancamentos.length === 0) return false;
  const dias = (iso) => (agora - new Date(iso)) / 86_400_000;
  if (ultimoBackup) return dias(ultimoBackup) >= DIAS_ENTRE_BACKUPS;
  return dias(lancamentos.map((l) => l.criadoEm).sort()[0]) >= DIAS_PARA_O_PRIMEIRO;
}

/** Planilha (CSV) que o Excel em português abre direto: ponto e vírgula e vírgula decimal. */
export function montarCSV(lancamentos, nomeDaMeta) {
  const celula = (texto) => {
    // Um texto que começa com = + - @ seria lido como fórmula.
    const seguro = /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
    return /[;"\r\n]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro;
  };
  const TIPOS = { entrada: 'Entrada', saida: 'Saída', resgate: 'Resgate' };
  const linhas = [...lancamentos]
    .sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm))
    .map((l) => [
      l.data.split('-').reverse().join('/'),
      TIPOS[l.tipo],
      celula(l.descricao),
      l.tipo === 'entrada' ? '' : acharPote(l.pote)?.nome ?? '',
      celula(l.categoria || (l.pote === 'ouro' && !l.divida ? nomeDaMeta(l.meta) : '')),
      l.tipo === 'entrada' ? acharOrigem(l.origem)?.nome ?? '' : '',
      l.parcela ? `Parcela ${l.parcela.n} de ${l.parcela.de}` : l.cartao ? 'Sim' : '',
      `${l.tipo === 'saida' ? '-' : ''}${(l.valor / 100).toFixed(2).replace('.', ',')}`,
    ].join(';'));
  return `\ufeff${['Data;Tipo;Descrição;Pote;Categoria ou meta;Origem;Cartão;Valor', ...linhas].join('\r\n')}\r\n`;
}
