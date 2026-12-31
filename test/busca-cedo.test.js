// A AeroAPI só mostra voos que saem em até 48 h: antes disso, "não achamos" seria mentira.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepararAmbiente, aeroapiFalsa, subir, vooAeroapi } from './ajuda.js';
import { textoCedo } from '../public/formato.js';

prepararAmbiente();
const SP = 'America/Sao_Paulo';
let voos = [], rotas = () => [];
const api = aeroapiFalsa({ 'GET /airports/*': (u) => ({ status: 200, json: { flights: rotas(u) } }), 'GET /flights/*': () => ({ status: 200, json: { flights: voos } }) });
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

const rota = async (data, { para = 'GIG', extra = '' } = {}) => (await s.cliente().pedir(`/api/rotas/buscar?de=GRU&para=${para}&data=${data}&fuso=${encodeURIComponent(SP)}${extra}`)).json;

test('rota vazia num dia que passa das 48 h traz `cedo`; num dia que cabe, não', async () => {
  s.relogio.atual = new Date('2026-12-27T12:00:00Z');
  const r = await rota('2026-12-29');
  assert.deepEqual(r, { pares: [{ de: 'GRU', para: 'GIG', cache: false, voos: [] }], cedo: { ate: '2026-12-29T12:00:00.000Z', dia_todo_em: '2026-12-28T03:00:00.000Z' } });
  assert.deepEqual((await rota('2026-12-29')).cedo, r.cedo, 'vindo do cache também');
  assert.match(textoCedo(null, r.cedo, SP), /^Ainda é cedo: um voo só aparece 48 h antes da saída\./);
  assert.equal('cedo' in await rota('2026-12-28'), false);
});

test('rota: basta um par com voo, ou uma viagem com escala, para não levar o aviso', async () => {
  const seg = vooAeroapi({ fa_flight_id: 'ROTA-1', scheduled_out: '2026-12-29T11:00:00Z' });
  rotas = (u) => (u.pathname.endsWith('SBBR') ? [{ segments: [seg] }] : []);
  const dois = await rota('2026-12-29', { para: 'SSA,BSB' });
  assert.deepEqual(dois.pares.map((p) => p.voos.length), [0, 1]);
  assert.equal('cedo' in dois, false);
  rotas = (u) => (u.searchParams.get('connection') === 'onestop' ? [{ segments: [seg, { ...seg, fa_flight_id: 'ROTA-2' }] }] : []);
  const r = await rota('2026-12-29', { para: 'REC', extra: '&escala=1' });
  assert.equal(r.pares[0].viagens.length, 1);
  assert.equal('cedo' in r, false);
  rotas = () => [];
});

test('rota: o vazio guardado (direto e com escala) vence quando o dia todo abre', async () => {
  const pedir = () => rota('2026-12-29', { para: 'FOR', extra: '&escala=1' });
  s.relogio.atual = new Date('2026-12-28T02:55:00Z');
  assert.ok((await pedir()).cedo);
  const n = api.chamadas.length;
  s.relogio.atual = new Date('2026-12-28T03:00:01Z');
  assert.equal((await pedir()).cedo, undefined);
  assert.equal(api.chamadas.length, n + 2, 'consulta de novo em vez de usar o cache de 30 min');
});
