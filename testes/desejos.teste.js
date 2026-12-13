// Regra das 48 horas. Rode com: npm run testar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novoDesejo, organizarDesejos, pedeEspera, tempoRestante } from '../js/desejos.js';

const HOJE = '2026-12-13';
const gasto = (extra) => ({ tipo: 'saida', pote: 'lazer', valor: 30000, data: HOJE, categoria: '', ...extra });

test('só compras de hoje, acima do valor e fora de Essenciais pedem espera', () => {
  const pede = (extra, minimo48h = 20000) => pedeEspera(gasto(extra), { minimo48h }, HOJE);
  assert.equal(pede({}), true);
  assert.equal(pede({ valor: 20000 }), false); // igual ao limite não passa dele
  assert.equal(pede({ pote: 'essenciais' }), false);
  assert.equal(pede({ pote: 'liberdade' }), false);
  assert.equal(pede({ data: '2026-12-12' }), false);
  assert.equal(pede({ tipo: 'entrada', pote: '' }), false);
  assert.equal(pede({}, 0), false); // regra desligada
});

test('o desejo fica pronto exatamente 48 horas depois', () => {
  const d = novoDesejo(gasto(), 'Fone', new Date('2026-12-13T10:00:00Z'));
  assert.equal(d.liberaEm, '2026-12-15T10:00:00.000Z');
  assert.equal(organizarDesejos([d], new Date('2026-12-15T09:59:00Z')).esperando.length, 1);
  assert.equal(organizarDesejos([d], new Date('2026-12-15T10:00:00Z')).prontos.length, 1);
});

test('só desistência conta como dinheiro salvo', () => {
  const d = (decisao, valor) => ({ ...novoDesejo(gasto({ valor }), 'x'), decisao });
  const { salvo, desistencias, prontos, esperando } = organizarDesejos([d('desisti', 30000), d('desisti', 4000), d('comprei', 90000), d('', 500)]);
  assert.deepEqual([salvo, desistencias, prontos.length, esperando.length], [34000, 2, 0, 1]);
});

test('contagem regressiva', () => {
  const agora = new Date('2026-12-13T10:00:00Z');
  assert.equal(tempoRestante('2026-12-15T10:00:00Z', agora), 'faltam 48 horas');
  assert.equal(tempoRestante('2026-12-13T11:00:00Z', agora), 'falta 1 hora');
  assert.equal(tempoRestante('2026-12-13T10:40:00Z', agora), 'faltam 40 minutos');
  assert.equal(tempoRestante('2026-12-13T10:00:20Z', agora), 'falta 1 minuto');
});
