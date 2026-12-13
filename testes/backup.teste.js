// Backup, planilha e uso offline. Rode com: npm run testar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { juntar, lerBackup, montarBackup, montarCSV, precisaDeBackup } from '../js/backup.js';
import { TABELAS } from '../js/banco.js';

const item = (id, atualizadoEm, extra = {}) => ({
  id, tipo: 'saida', pote: 'lazer', valor: 100, data: '2026-12-01', descricao: '', categoria: '', origem: '',
  criadoEm: '2026-12-01T00:00:00Z', atualizadoEm: `2026-12-${atualizadoEm}T00:00:00Z`, ...extra,
});
const ler = (lancamentos) => lerBackup(montarBackup({ lancamentos }), TABELAS);

test('o backup volta igual ao que saiu', () => {
  const lancamentos = [item('a', '01'), item('b', '02', { excluidoEm: '2026-12-02T00:00:00Z' })];
  const lido = ler(lancamentos);
  assert.deepEqual(lido.tabelas.lancamentos, lancamentos);
  assert.deepEqual(lido.tabelas.dividas, []); // tabela que o arquivo não tem
});

test('arquivo errado, danificado ou mais novo é recusado', () => {
  for (const texto of ['oi', '[]', 'null', '{"app":"outro","tabelas":{}}']) assert.match(lerBackup(texto, TABELAS).erro, /não é um backup/);
  assert.match(lerBackup('{"app":"meu-dinheiro","formato":99,"tabelas":{}}', TABELAS).erro, /versão mais nova/);
  for (const ruim of [{ valor: 'x' }, { valor: -5 }, { valor: 1.5 }, { data: '01/12/2026' }, { pote: 'inexistente' }, { id: 3 }, { atualizadoEm: '' }]) {
    assert.match(ler([item('a', '01', ruim)]).erro, /danificado/, JSON.stringify(ruim));
  }
});

test('ao juntar, vale a versão mais recente e nada do aparelho se perde', () => {
  const locais = { lancamentos: [item('so-aqui', '05'), item('novo-aqui', '09'), item('novo-la', '02'), item('excluido-la', '02')] };
  const { gravar, novos, atualizados } = juntar(locais, {
    lancamentos: [item('novo-aqui', '03'), item('novo-la', '08'), item('excluido-la', '08', { excluidoEm: 'x' }), item('so-la', '01')],
  });
  assert.deepEqual(gravar.lancamentos.map((r) => r.id), ['novo-la', 'excluido-la', 'so-la']);
  assert.deepEqual([novos, atualizados], [1, 2]);
});

test('excluído aqui não volta com um arquivo antigo', () => {
  const locais = { lancamentos: [item('a', '09', { excluidoEm: 'x' })] };
  assert.equal(juntar(locais, { lancamentos: [item('a', '01')] }).gravar.lancamentos.length, 0);
});

test('lembrete: 7 dias depois do primeiro registro, depois a cada 30', () => {
  const l = [item('a', '01')]; // criado em 01/12
  const em = (dia, ultimo) => precisaDeBackup(l, ultimo, new Date(`2026-12-${dia}T12:00:00Z`));
  assert.equal(precisaDeBackup([], null), false);
  assert.deepEqual([em('05', null), em('09', null)], [false, true]);
  assert.deepEqual([em('20', '2026-12-01T00:00:00Z'), em('31', '2026-12-01T00:00:00Z')], [false, true]);
});

test('planilha: formato do Excel em português e sem fórmulas', () => {
  const csv = montarCSV([
    item('a', '01', { valor: 123456, descricao: 'Pão; "bom"', categoria: 'Delivery', parcela: { n: 1, de: 3 }, cartao: true }),
    item('b', '01', { descricao: '=1+1', data: '2026-11-01' }),
    item('c', '01', { pote: 'ouro', meta: 'v' }),
  ], () => 'Viagem');
  const linhas = csv.slice(1).split('\r\n');
  assert.equal(csv[0], '\ufeff');
  assert.equal(linhas[1], "01/11/2026;Saída;'=1+1;Lazer;;;;-1,00");
  assert.equal(linhas[2], '01/12/2026;Saída;"Pão; ""bom""";Lazer;Delivery;;Parcela 1 de 3;-1234,56');
  assert.match(linhas[3], /;Meu Ouro;Viagem;/);
});

test('offline: a lista do sw.js tem todos os arquivos do app', () => {
  const lista = [...readFileSync('sw.js', 'utf8').matchAll(/'((?:js|css|icones)\/[^']+)'/g)].map((m) => m[1]).sort();
  const reais = ['js', 'js/telas', 'css', 'icones'].flatMap((pasta) => readdirSync(pasta)
    .filter((f) => /\.(js|css|png)$/.test(f)).map((f) => `${pasta}/${f}`)).sort();
  assert.deepEqual(lista, reais);
});
