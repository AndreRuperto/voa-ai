// Caso real de 26/12/2026: o G3 1010 (CGH → SDU) saiu do portão às 09:20, ficou mais de 1 h taxiando e a FlightAware
// continuou mandando o pouso estimado igual ao previsto (10:10). O app dizia "No portão" e não avisava atraso nenhum.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepararAmbiente, aeroapiFalsa, subir, vooAeroapi, SUB } from './ajuda.js';
import { mapearVoo, normalizarVoo } from '../server/voos.js';
import { rodarCiclo, intervaloDeConsulta } from '../server/agendador.js';

prepararAmbiente();
const FA = 'GLO1010-1798097887-airline-365p';
const G31010 = (sobre = {}) => vooAeroapi({
  fa_flight_id: FA, ident: 'GLO1010', ident_icao: 'GLO1010', ident_iata: 'G31010', operator: 'GLO', operator_icao: 'GLO', operator_iata: 'G3', aircraft_type: 'B738',
  origin: { code: 'SBSP', code_icao: 'SBSP', code_iata: 'CGH', timezone: 'America/Sao_Paulo' },
  destination: { code: 'SBRJ', code_icao: 'SBRJ', code_iata: 'SDU', timezone: 'America/Sao_Paulo' },
  scheduled_out: '2026-12-26T12:20:00Z', estimated_out: '2026-12-26T12:20:00Z', actual_out: '2026-12-26T12:20:00Z',
  scheduled_off: '2026-12-26T12:30:00Z', estimated_off: '2026-12-26T12:30:00Z', actual_off: null,
  scheduled_on: '2026-12-26T13:10:00Z', estimated_on: '2026-12-26T13:10:00Z', actual_on: null,
  scheduled_in: '2026-12-26T13:20:00Z', estimated_in: '2026-12-26T13:20:00Z', actual_in: null,
  status: 'Taxiing / Left Gate', ...sobre,
});
const mapear = (sobre, agora, atualizado_em = agora) => mapearVoo(normalizarVoo(G31010(sobre)), { agora: new Date(agora), atualizado_em });
const RECUSA = { status: 401, json: { title: 'x', reason: 'INVALID_API_KEY', detail: 'Alerts and Historical data are only available on Standard and Premium tiers.', status: 401 } };

/** Servidor com um voo só, já acompanhado; `ir` avança o relógio e roda o agendador. */
async function comVoo(voo, quando, fn) {
  let atual = voo;
  const api = aeroapiFalsa({ 'POST /alerts': () => RECUSA, [`GET /flights/${voo.fa_flight_id}`]: () => ({ status: 200, json: { flights: [atual] } }) });
  const s = await subir({ fetch: api.buscar, agora: new Date(quando) });
  try {
    const r = await s.cliente().pedir('/api/inscricoes', { metodo: 'POST', corpo: { fa_flight_id: voo.fa_flight_id, push: SUB(1) } });
    assert.equal(r.status, 201);
    await fn({ s, corpos: () => s.pushes.map((p) => p.corpo),
      ir: async (iso, novo) => { s.relogio.atual = new Date(iso); if (novo) atual = novo; await rodarCiclo(s.ctx); } });
  } finally { await s.fechar(); }
}

test('G3 1010 às 10:31, com dados das 10:22: taxiando, atrasado e sem novo horário', () => {
  const v = mapear({}, '2026-12-26T13:31:00Z', '2026-12-26T13:22:00Z');
  assert.equal(v.taxiando, true);
  assert.equal(v.atraso_min, 52, 'conta até o último dado (10:22), não até agora: depois disso ninguém sabe se decolou');
  assert.deepEqual(v.sem_novo_horario, { saida_minima: null, pouso_minimo: '2026-12-26T14:02:00.000Z', chegada_minima: '2026-12-26T14:12:00.000Z' });
});

test('no horário, com estimativa nova, no portão, decolado ou cancelado', () => {
  assert.equal(mapear({}, '2026-12-26T12:44:00Z').sem_novo_horario, null, '14 min depois da decolagem prevista ainda não é atraso');
  const nova = mapear({ estimated_off: '2026-12-26T13:40:00Z', estimated_on: '2026-12-26T14:20:00Z', estimated_in: '2026-12-26T14:30:00Z' }, '2026-12-26T13:31:00Z');
  assert.equal(nova.sem_novo_horario, null);
  assert.equal(nova.atraso_min, 70, 'com horário novo da companhia, vale o dela');
  const portao = mapear({ actual_out: null }, '2026-12-26T13:00:00Z');
  assert.equal(portao.taxiando, false);
  assert.equal(portao.atraso_min, 30, 'parado no portão também conta');
  assert.equal(mapear({ actual_off: '2026-12-26T12:32:00Z' }, '2026-12-26T13:00:00Z').sem_novo_horario, null);
  assert.equal(mapear({ actual_off: '2026-12-26T12:32:00Z' }, '2026-12-26T13:30:00Z').atraso_min, 20, 'no ar depois da hora do pouso');
  assert.equal(mapear({ cancelled: true }, '2026-12-26T13:31:00Z').sem_novo_horario, null);
  assert.equal(mapear({ actual_off: '2026-12-26T12:32:00Z', actual_on: '2026-12-26T13:12:00Z' }, '2026-12-26T14:31:00Z').sem_novo_horario, null);
});

test('taxiando, o agendador segue consultando a cada 10 min depois da 1ª hora', () => {
  const t = (iso) => Date.parse(iso);
  assert.equal(intervaloDeConsulta(G31010(), t('2026-12-26T13:31:00Z')), 10);
  assert.equal(intervaloDeConsulta(G31010({ actual_out: null }), t('2026-12-26T13:31:00Z')), 30, 'no portão continua em 30');
  assert.equal(intervaloDeConsulta(G31010(), t('2026-12-26T13:31:00Z'), { modoEconomico: true }), 30);
  assert.equal(intervaloDeConsulta(G31010(), t('2026-12-26T17:00:00Z')), 30, 'mais de 4 h: volta para 30');
});

test('avisa o atraso sem novo horário, sem repetir a cada consulta', () => comVoo(G31010({ actual_out: null, status: 'Scheduled' }), '2026-12-26T12:00:00Z', async ({ ir, corpos }) => {
  await ir('2026-12-26T12:25:00Z', G31010());
  await ir('2026-12-26T12:40:00Z');
  assert.deepEqual(corpos(), []);
  await ir('2026-12-26T12:50:00Z');
  assert.deepEqual(corpos(), ['🕒 O voo G31010 está atrasado 20 min: ainda não decolou e está sem novo horário. Pouso só depois das 10:30']);
  await ir('2026-12-26T13:00:00Z');
  await ir('2026-12-26T13:10:00Z');
  assert.equal(corpos().length, 1);
  await ir('2026-12-26T13:20:00Z');
  assert.equal(corpos().length, 2, 'de novo só quando o atraso cresce mais 30 min');
}));

test('sem dado novo da FlightAware, não inventa atraso', () => comVoo(G31010(), '2026-12-26T12:40:00Z', async ({ ir, corpos }) => {
  await ir('2026-12-26T12:41:00Z');   // gasta os marcos de 3 h, 1 h e 15 min
  await ir('2026-12-26T12:46:00Z');
  assert.deepEqual(corpos(), [], 'o último dado é de 12:41, antes do limite');
}));

test('voo curto: o "decolou" já diz em quanto tempo pousa, e o "chegando" não repete', () => comVoo(G31010(), '2026-12-26T12:25:00Z', async ({ ir, corpos }) => {
  const noAr = G31010({ actual_off: '2026-12-26T12:33:00Z', estimated_on: '2026-12-26T13:12:00Z' });
  await ir('2026-12-26T12:36:00Z', noAr);
  assert.deepEqual(corpos(), ['🛫 O voo G31010 decolou de São Paulo e pousa em cerca de 36 min, às 10:12']);
  await ir('2026-12-26T12:47:00Z');
  await ir('2026-12-26T13:00:00Z');
  assert.equal(corpos().length, 1);
}));

test('voo longo: avisa "chegando" uma vez, 40 min antes do pouso, sem alerta no plano', () => {
  const voo = vooAeroapi({ actual_out: '2026-11-14T15:02:00Z', actual_off: '2026-11-14T15:17:00Z' });
  return comVoo(voo, '2026-11-14T18:00:00Z', async ({ ir, corpos }) => {   // começou a acompanhar com o avião no ar
    await ir('2026-11-14T22:45:00Z');
    assert.deepEqual(corpos(), []);
    await ir('2026-11-14T22:51:00Z');
    assert.deepEqual(corpos(), ['⏳ O voo TP103 pousa em cerca de 39 min em São Paulo. Hora de sair!']);
    await ir('2026-11-14T23:02:00Z');
    assert.equal(corpos().length, 1);
  });
});

// O mesmo voo, depois: pousou às 11:15 e a FlightAware marcou "Arrived" sem nunca mandar a hora do portão (actual_in),
// nas 7 consultas dos 90 min seguintes. A tela ficou em "Indo para o portão" para sempre.
test('pousou e a hora do portão não vem: depois de 30 min, para de dizer que está indo para o portão', () => {
  const pousou = { actual_off: '2026-12-26T13:36:28Z', estimated_on: '2026-12-26T14:15:36Z', actual_on: '2026-12-26T14:15:36Z', estimated_in: '2026-12-26T14:26:28Z', status: 'Arrived / Delayed' };
  assert.equal(mapear(pousou, '2026-12-26T14:50:00Z').sem_hora_do_portao, false, 'ainda pode estar taxiando');
  const v = mapear(pousou, '2026-12-26T14:57:00Z');
  assert.equal(v.sem_hora_do_portao, true);
  assert.equal(v.estado, 'pousou', 'não inventa a chegada');
  assert.equal(mapear({ ...pousou, actual_in: '2026-12-26T14:27:00Z' }, '2026-12-26T18:00:00Z').sem_hora_do_portao, false);
  assert.equal(mapear({ ...pousou, estimated_in: '2026-12-26T13:20:00Z' }, '2026-12-26T14:40:00Z').sem_hora_do_portao, false, 'estimativa velha: conta do pouso');
  assert.equal(mapear({}, '2026-12-26T18:00:00Z').sem_hora_do_portao, false);
});
