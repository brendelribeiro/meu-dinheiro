// Rode com: npm run testar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dinheiro, hoje, lerData, lerValor, nomeDia, nomeMes, simplificar, somarMeses } from '../js/formato.js';
import { doMes, resumir, ultimoParecido } from '../js/calculos.js';
import { POTES } from '../js/potes.js';
import { html } from '../js/interface.js';

test('lê valores digitados de várias formas', () => {
  const casos = {
    '80': 8000, '80,5': 8050, '80,50': 8050, '80.50': 8050, '1.234,56': 123456, '1234,56': 123456,
    '1.234': 123400, 'R$ 1.234.567,89': 123456789, ',50': 50, '80,': 8000, '0,29': 29, '1001,10': 100110,
  };
  for (const [texto, centavos] of Object.entries(casos)) assert.equal(lerValor(texto), centavos, texto);
});

test('recusa valores que não dá para entender', () => {
  for (const t of ['', '0', '0,00', 'abc', '-5', '1,234', '1.23.4', '12.3456', ',', '9999999999999']) {
    assert.equal(lerValor(t), null, t);
  }
});

test('mostra dinheiro no formato brasileiro', () => {
  assert.equal(dinheiro(123456).replace(/\s/g, ' '), 'R$ 1.234,56');
});

test('lê datas e recusa as que não existem', () => {
  assert.equal(lerData('13/12/2026'), '2026-12-13');
  assert.equal(lerData('5/1', '2026-12-13'), '2026-01-05');
  assert.equal(lerData('05/01/27'), '2027-01-05');
  assert.equal(lerData('13122026'), '2026-12-13');
  assert.equal(lerData('29/02/2028'), '2028-02-29');
  for (const t of ['31/02/2026', '29/02/2026', '13/13/2026', '0/1/2026', '', '2026-12-13']) {
    assert.equal(lerData(t), null, t);
  }
});

test('usa o dia local, mesmo tarde da noite', () => {
  assert.equal(hoje(new Date(2026, 11, 31, 23, 50)), '2026-12-31');
});

test('meses e dias', () => {
  assert.equal(somarMeses('2026-12', 1), '2027-01');
  assert.equal(somarMeses('2026-01', -1), '2025-12');
  assert.equal(nomeMes('2026-03'), 'Março 2026');
  assert.equal(nomeDia('2026-12-13'), 'Domingo, 13/12/2026');
  assert.equal(simplificar('  Pão de  Açúcar '), 'pao de acucar');
});

const item = (extra) => ({ tipo: 'saida', valor: 1000, data: '2026-12-10', criadoEm: '1', descricao: '', pote: 'lazer', ...extra });

test('dinheiro guardado não conta como gasto', () => {
  const total = resumir([
    item({ tipo: 'entrada', pote: '', valor: 500000 }), item({ valor: 8000 }), item({ pote: 'liberdade', valor: 25000 }),
  ]);
  assert.deepEqual(total, { entrou: 500000, saiu: 8000, guardado: 25000, saldo: 492000 });
});

test('separa o mês e ordena do mais recente', () => {
  const lista = [item({ data: '2026-12-01' }), item({ data: '2026-11-30' }), item({ data: '2026-12-31' })];
  assert.deepEqual(doMes(lista, '2026-12').map((l) => l.data), ['2026-12-31', '2026-12-01']);
});

test('acha o último lançamento com a mesma descrição', () => {
  const lista = [item({ descricao: 'iFood', criadoEm: '1', pote: 'essenciais' }), item({ descricao: 'IFOOD', criadoEm: '2' })];
  assert.equal(ultimoParecido(lista, 'saida', 'ifood ').pote, 'lazer');
  assert.equal(ultimoParecido(lista, 'saida', ''), undefined);
});

test('percentuais dos potes somam 100', () => {
  assert.equal(POTES.reduce((s, p) => s + p.percentual, 0), 100);
});

test('texto digitado não vira código na página', () => {
  assert.equal(String(html`<p>${'<img src=x>'}</p>`), '<p>&#60;img src=x&#62;</p>');
});
