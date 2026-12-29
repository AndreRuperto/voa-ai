// Entrega dos avisos: o que falha é reenviado até valer a pena, e o que chegou nunca é repetido (server/entregas.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepararAmbiente, aeroapiFalsa, subir, vooAeroapi, SUB } from './ajuda.js';
import { abrirBanco } from '../server/db.js';
import { salvarVoo } from '../server/voos.js';
import { rodarCiclo } from '../server/agendador.js';
import { avisarUmaVez } from '../server/webhook.js';
import { verificarConexoes } from '../server/conexoes.js';

prepararAmbiente();
const FA = 'TAP103-1763000000-schedule-0001';
const RECUSA = { status: 401, json: { detail: 'Alerts and Historical data are only available on Standard and Premium tiers.' } };
const NO_AR = { actual_out: '2026-11-14T15:02:00Z', actual_off: '2026-11-14T15:17:00Z' };
const erro = (statusCode, headers) => Object.assign(new Error('falhou'), statusCode ? { statusCode, headers } : {});

/** Um voo com `n` aparelhos inscritos. `resposta(endpoint, tentativa)` devolve um erro ou nada (sucesso). */
async function comVoo({ n = 1, resposta = () => null }, fn) {
  let voo = vooAeroapi();
  const tentativas = [], entregues = [];
  const api = aeroapiFalsa({ 'POST /alerts': () => RECUSA, [`GET /flights/${FA}`]: () => ({ status: 200, json: { flights: [voo] } }) });
  const s = await subir({ fetch: api.buscar, agora: new Date('2026-11-14T14:50:00Z'), enviarPush: async (sub, p) => {
    tentativas.push({ endpoint: sub.endpoint, em: s.relogio.atual.toISOString() });
    const e = resposta(sub.endpoint, tentativas.filter((t) => t.endpoint === sub.endpoint).length);
    if (e) throw e;
    entregues.push({ endpoint: sub.endpoint, ...JSON.parse(p) });
  } });
  const clientes = [];
  try {
    for (let i = 1; i <= n; i++) {
      const c = s.cliente();
      const r = await c.pedir('/api/inscricoes', { metodo: 'POST', corpo: { fa_flight_id: FA, push: SUB(i) } });
      assert.equal(r.status, 201);
      clientes.push({ c, id: r.json.id });
    }
    await fn({ s, tentativas, entregues, clientes,
      ir: async (iso, novo) => { s.relogio.atual = new Date(iso); if (novo) voo = vooAeroapi(novo); await rodarCiclo(s.ctx); },
      estados: () => s.db.prepare('SELECT estado, tentativas FROM ENTREGA ORDER BY id').all().map((l) => `${l.estado}:${l.tentativas}`) });
  } finally { await s.fechar(); }
}

test('push que falha com 500 e depois funciona é entregue uma vez só', () => comVoo({ resposta: (_, t) => (t === 1 ? erro(500) : null) }, async ({ ir, tentativas, entregues }) => {
  await ir('2026-11-14T15:20:00Z', NO_AR);
  assert.equal(entregues.length, 0);
  for (let m = 21; m < 40; m++) await ir(`2026-11-14T15:${m}:00Z`);
  assert.equal(entregues.length, 1);
  assert.match(entregues[0].corpo, /^🛫 O voo TP103 decolou de Lisboa/);
  assert.equal(tentativas.length, 2);
}));

test('dois aparelhos: só o que falhou recebe de novo', () => comVoo({ n: 2, resposta: (e, t) => (e === SUB(2).endpoint && t === 1 ? erro(503) : null) }, async ({ ir, entregues }) => {
  await ir('2026-11-14T15:20:00Z', NO_AR);
  await ir('2026-11-14T15:22:00Z');
  await ir('2026-11-14T15:30:00Z');
  assert.deepEqual(entregues.map((e) => e.endpoint), [SUB(1).endpoint, SUB(2).endpoint]);
}));

test('429 e erro de rede: espera crescente, até a validade', () => comVoo({ resposta: (_, t) => (t % 2 ? erro(429) : erro()) }, async ({ ir, tentativas, entregues, estados }) => {
  await ir('2026-11-14T15:20:00Z', NO_AR);
  const t0 = Date.parse('2026-11-14T15:20:00Z');
  for (let m = 1; m <= 120; m++) await ir(new Date(t0 + m * 60_000).toISOString());
  const esperas = tentativas.slice(1).map((t, i) => (Date.parse(t.em) - Date.parse(tentativas[i].em)) / 60_000);
  assert.deepEqual(esperas, [1, 2, 4, 8, 15, 15], 'dobra até 15 min');
  assert.deepEqual(estados(), ['expirada:7'], '"decolou" vale 1 h');
  assert.equal(entregues.length, 0);
}));

test('429 com Retry-After: respeita o tempo pedido', () => comVoo({ resposta: (_, t) => (t === 1 ? erro(429, { 'retry-after': '600' }) : null) }, async ({ ir, tentativas }) => {
  await ir('2026-11-14T15:20:00Z', NO_AR);
  await ir('2026-11-14T15:29:00Z');
  assert.equal(tentativas.length, 1);
  await ir('2026-11-14T15:30:00Z');
  assert.equal(tentativas.length, 2);
}));

test('410 apaga a inscrição e 400 desiste: nenhum dos dois é reenviado', () => comVoo({ n: 2, resposta: (e) => erro(e === SUB(1).endpoint ? 410 : 400) }, async ({ s, ir, tentativas, estados }) => {
  await ir('2026-11-14T15:20:00Z', NO_AR);
  await ir('2026-11-14T15:30:00Z');
  assert.equal(tentativas.length, 2);
  assert.deepEqual(estados(), ['falhou:1', 'falhou:1']);
  assert.deepEqual(s.db.prepare('SELECT push_endpoint FROM INSCRICAO WHERE push_endpoint IS NOT NULL').all().map((l) => l.push_endpoint), [SUB(2).endpoint]);
}));

test('o aviso velho não chega depois do novo: "pousou" aposenta o "decolou" que não saiu', () => {
  let fora = true;
  return comVoo({ resposta: () => (fora ? erro(500) : null) }, async ({ ir, entregues }) => {
    await ir('2026-11-14T15:20:00Z', NO_AR);
    await ir('2026-11-14T16:06:00Z', { ...NO_AR, actual_on: '2026-11-14T16:00:00Z' });   // no cruzeiro consulta a cada 45 min
    fora = false;
    await ir('2026-11-14T16:08:00Z');
    await ir('2026-11-14T16:19:00Z');
    assert.deepEqual(entregues.map((e) => e.evento), ['on']);
  });
});

test('"está chegando" reenviado refaz a conta dos minutos', () => comVoo({ resposta: (_, t) => (t === 2 ? erro(500) : null) }, async ({ ir, entregues }) => {
  await ir('2026-11-14T15:20:00Z', NO_AR);
  await ir('2026-11-14T22:51:00Z');
  await ir('2026-11-14T22:56:00Z');
  assert.match(entregues.at(-1).corpo, /pousa em cerca de 34 min/);
}));

test('quem parou de acompanhar não recebe o reenvio', () => comVoo({ resposta: () => erro(500) }, async ({ ir, tentativas, clientes: [{ c, id }], estados }) => {
  await ir('2026-11-14T15:20:00Z', NO_AR);
  assert.equal((await c.pedir(`/api/inscricoes/${id}`, { metodo: 'DELETE' })).status, 204);
  await ir('2026-11-14T15:30:00Z');
  assert.equal(tentativas.length, 1);
  assert.deepEqual(estados(), ['cancelada:1']);
}));

test('reinício entre gravar e enviar: o aviso sai quando o servidor volta, uma vez', async () => {
  const caminho = join(mkdtempSync(join(tmpdir(), 'voa-ai-queda-')), 'b.sqlite');
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./morre-ao-enviar.js', import.meta.url)), caminho, '2026-11-14T23:25:00Z'], { encoding: 'utf8' });
  assert.equal(r.status, 7, r.stderr);
  const db = abrirBanco(caminho);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM EVENTO WHERE notificado = 1').get().n, 1, 'o aviso já estava marcado como feito');
  const s = await subir({ db, fetch: aeroapiFalsa().buscar, agora: new Date('2026-11-14T23:26:00Z') });
  try {
    for (let i = 0; i < 3; i++) { await rodarCiclo(s.ctx); s.relogio.atual = new Date(s.relogio.atual.getTime() + 60_000); }
    assert.deepEqual(s.pushes.map((p) => p.evento), ['on']);
  } finally { await s.fechar(); db.close(); }
});

test('com um envio lento no ar, o ciclo do agendador não manda o mesmo aviso outra vez', () => comVoo({}, async ({ s, entregues }) => {
  salvarVoo(s.db, vooAeroapi(NO_AR), s.relogio.atual);
  const original = s.ctx.enviarPush;
  let chamadas = 0;
  s.ctx.enviarPush = async (...a) => { chamadas++; await new Promise((r) => setTimeout(r, 50)); return original(...a); };
  const aviso = avisarUmaVez(s.ctx, { chave: '|off|2026-11-14T15:17:00Z', evento: 'off', faFlightId: FA });
  await rodarCiclo(s.ctx);
  await aviso;
  assert.equal(chamadas, 1);
  assert.equal(entregues.length, 1);
}));

test('conexão: push que falha com 500 é reenviado uma vez', async () => {
  const db = abrirBanco(':memory:'), ok = []; let falhar = true, agora = new Date('2026-11-14T16:00:00Z');
  const ctx = { db, agora: () => agora, aeroapi: { temChave: () => false, temAlertas: () => false },
    enviarPush: async (_, p) => { if (falhar) { falhar = false; throw erro(500); } ok.push(JSON.parse(p)); } };
  salvarVoo(db, vooAeroapi({ ...NO_AR, estimated_on: '2026-11-15T01:00:00Z', estimated_in: '2026-11-15T01:10:00Z' }), agora);
  salvarVoo(db, vooAeroapi({ fa_flight_id: 'B', ident: 'GLO1', ident_iata: 'G31', origin: vooAeroapi().destination, destination: { code: 'SBRJ', code_icao: 'SBRJ', code_iata: 'SDU' },
    scheduled_out: '2026-11-15T01:30:00Z', estimated_out: '2026-11-15T01:30:00Z', scheduled_off: '2026-11-15T01:40:00Z', estimated_off: '2026-11-15T01:40:00Z',
    scheduled_on: '2026-11-15T02:30:00Z', estimated_on: '2026-11-15T02:30:00Z', scheduled_in: '2026-11-15T02:40:00Z', estimated_in: '2026-11-15T02:40:00Z' }), agora);
  const ins = db.prepare("INSERT INTO INSCRICAO (id, fa_flight_id, aparelho_id, push_endpoint, push_p256dh, push_auth, criado_em) VALUES (?, ?, 'ap', ?, 'p', 'a', '2026-11-14T12:00:00Z')");
  ins.run('i1', FA, SUB(1).endpoint); ins.run('i2', 'B', SUB(1).endpoint);
  assert.equal(await verificarConexoes(ctx), 1);
  assert.equal(ok.length, 0);
  for (let i = 0; i < 4; i++) { agora = new Date(agora.getTime() + 60_000); await rodarCiclo(ctx); }
  assert.deepEqual(ok.map((p) => p.evento), ['conexao_apertada']);
});
