// Permissão de notificação (public/avisos.js). Em 26/12/2026 o "Me avisar" no Samsung Internet salvou o voo e ficou
// parado sem erro: a tela esperava uma resposta que não veio. Aqui, toda espera tem limite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { comLimite, esperarPermissao } from '../public/avisos.js';

const nunca = () => new Promise(() => {});

test('a resposta do navegador vale assim que chega', async () => {
  assert.equal(await esperarPermissao({ pedir: async () => 'granted', ler: () => 'default', limiteMs: 200, passoMs: 5 }), 'granted');
});
test('o navegador não responde, mas a permissão mudou: segue em frente', async () => {
  let p = 'default';
  setTimeout(() => { p = 'granted'; }, 20);
  assert.equal(await esperarPermissao({ pedir: nunca, ler: () => p, limiteMs: 500, passoMs: 5 }), 'granted');
});
test('ninguém responde: desiste no limite', async () => {
  assert.equal(await esperarPermissao({ pedir: nunca, ler: () => 'default', limiteMs: 30, passoMs: 5 }), 'default');
});
test('já decidida: não pergunta', async () => {
  assert.equal(await esperarPermissao({ pedir: () => assert.fail('não devia pedir'), ler: () => 'denied' }), 'denied');
});
test('comLimite: devolve o valor ou rejeita no limite', async () => {
  assert.equal(await comLimite(Promise.resolve(1), 50), 1);
  await assert.rejects(comLimite(nunca(), 20), /demorou/);
});
test('a permissão é pedida num lugar só', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.equal(app.match(/requestPermission/g)?.length, 1, 'use pedirPermissao(); dois pedidos seguidos travaram o "Me avisar"');
});
