// A AeroAPI só mostra voos que saem em até 48 h: antes disso, "não achamos" seria mentira.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepararAmbiente, aeroapiFalsa, subir, vooAeroapi } from './ajuda.js';
import { textoCedo } from '../public/formato.js';

prepararAmbiente();
const SP = 'America/Sao_Paulo';
let voos = [];
const api = aeroapiFalsa({ 'GET /flights/*': () => ({ status: 200, json: { flights: voos } }) });
let s;
before(async () => { s = await subir({ fetch: api.buscar, agora: new Date('2026-12-27T12:00:00Z') }); });   // 27/12, 9h em São Paulo
after(() => s.fechar());
const buscar = async (data, { ident = 'GLO1010', fuso = SP } = {}) => (await s.cliente().pedir(`/api/voos/buscar?ident=${ident}&data=${data}${fuso ? `&fuso=${encodeURIComponent(fuso)}` : ''}`)).json;

test('27/12 às 9h, voo de 29/12 às 15h: diz a partir de quando dá para buscar', async () => {
  const r = await buscar('2026-12-29');
  assert.deepEqual(r, { voos: [], cedo: { ate: '2026-12-29T12:00:00.000Z', dia_todo_em: '2026-12-28T03:00:00.000Z' } });
  assert.deepEqual(await buscar('2026-12-29'), r, 'vindo do cache, a mesma resposta');
  const t = textoCedo('G31010', r.cedo, SP);
  assert.equal(t, 'Ainda é cedo: o voo G31010 só aparece 48 h antes da saída. Agora dá para buscar saídas até 29 dez, 09:00. A partir de 28 dez, 00:00, dá para buscar o dia todo.');
});

test('o dia cabe inteiro nas 48 h: continua sendo "não achamos"', async () => {
  assert.deepEqual(await buscar('2026-12-28'), { voos: [] });
});

test('voo achado não leva o aviso; fuso ausente ou inválido não quebra', async () => {
  voos = [vooAeroapi({ scheduled_out: '2026-12-29T11:00:00Z' })];
  const r = await buscar('2026-12-29', { ident: 'TAP103' });
  assert.equal(r.voos.length, 1);
  assert.equal(r.cedo, undefined);
  voos = [];
  for (const [ident, fuso] of [['TAP1', ''], ['TAP2', 'Marte/Cratera']]) assert.ok((await buscar('2026-12-29', { ident, fuso })).cedo.dia_todo_em);
});

test('o "não achei" guardado vence quando o dia todo abre', async () => {
  s.relogio.atual = new Date('2026-12-28T02:55:00Z');
  assert.ok((await buscar('2026-12-29', { ident: 'GLO7' })).cedo);
  const n = api.chamadas.length;
  s.relogio.atual = new Date('2026-12-28T03:00:01Z');
  assert.equal((await buscar('2026-12-29', { ident: 'GLO7' })).cedo, undefined);
  assert.equal(api.chamadas.length, n + 1, 'consulta de novo em vez de usar o cache de 10 min');
});
