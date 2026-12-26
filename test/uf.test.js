// Estado (UF) dos aeroportos do Brasil, mostrado ao lado do nome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aeroporto, aeroportosDoPais } from '../server/lugares.js';
import { mapearVoo } from '../server/voos.js';

test('todo aeroporto brasileiro da lista tem UF, sem repetir na tabela', () => {
  assert.deepEqual(aeroportosDoPais('BR').filter((a) => !/^[A-Z]{2}$/.test(a.uf || '')).map((a) => a.iata), [],
    'acrescente o aeroporto em server/dados/uf-br.json');
  const { ufs } = JSON.parse(readFileSync(new URL('../server/dados/uf-br.json', import.meta.url), 'utf8'));
  const todos = Object.values(ufs).flat();
  assert.equal(new Set(todos).size, todos.length);
  assert.equal(Object.keys(ufs).length, 27);
});

test('o voo leva a UF da origem e do destino; fora do Brasil, null', () => {
  const v = mapearVoo({ fa_flight_id: 'X-1', ident: 'GLO1010', origin: { code_iata: 'CGH' }, destination: { code_iata: 'SDU' } });
  assert.equal(v.origem.uf, 'SP');
  assert.equal(v.destino.uf, 'RJ');
  assert.equal(aeroporto('LIS').uf, null);
});
