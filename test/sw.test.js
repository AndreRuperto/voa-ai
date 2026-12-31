// Service worker: a tag da notificação vem do servidor; sem ela, vale a url.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function notificar(payload) {
  const ouvintes = {};
  let opcoes;
  const self = {
    addEventListener: (tipo, f) => { ouvintes[tipo] = f; },
    registration: { showNotification: async (_, o) => { opcoes = o; } },
  };
  vm.runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self });
  ouvintes.push({ data: { json: () => payload }, waitUntil() {} });
  return opcoes;
}

test('push: usa a tag do servidor e, sem ela, a url', () => {
  const casos = [
    [{ url: '/v/X', tag: 'X:pouso' }, 'X:pouso', true],
    [{ url: '/v/X' }, '/v/X', true],
    [{ tag: 'teste' }, 'teste', true],
    [{}, undefined, false], // renotify sem tag faz o navegador recusar a notificação
  ];
  for (const [payload, tag, renotify] of casos) {
    const o = notificar(payload);
    assert.equal(o.tag, tag);
    assert.equal(o.renotify, renotify);
  }
});
