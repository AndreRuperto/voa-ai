// O ciclo do agendador: tempo limite, /saude e a reserva de orçamento para os avisos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { createServer as createHttp } from 'node:http';
import { createECDH, randomBytes } from 'node:crypto';
import * as webpush from 'web-push';
import { prepararAmbiente, aeroapiFalsa, subir, vooAeroapi, SUB } from './ajuda.js';
import { rodarCiclo } from '../server/agendador.js';
import { registrarChamada } from '../server/aeroapi.js';
import { criarEnvioWebPush } from '../server/push.js';
import { mensagemGasto } from '../server/avisosgasto.js';

prepararAmbiente();
const FA = 'TAP103-1763000000-schedule-0001', MUDO = 'TAP104-1763000000-schedule-0002';
const RECUSA = { status: 401, json: { detail: 'Alerts and Historical data are only available on Standard and Premium tiers.' } };
const NO_AR = { actual_out: '2026-11-14T15:02:00Z', actual_off: '2026-11-14T15:17:00Z' };

/** Servidor que aceita a conexão e nunca responde. Com `pinga`, manda um byte de cada vez de um TLS que nunca acaba. */
async function servidorMudo({ pinga = false } = {}) {
  const abertos = new Set();
  const srv = createServer((c) => { abertos.add(c); c.resume(); c.on('error', () => {});
    let id;
    if (pinga) { c.write(Buffer.from([0x16, 3, 3, 0x40, 0])); id = setInterval(() => c.write(Buffer.from([2])), 30); }
    c.on('close', () => { clearInterval(id); abertos.delete(c); }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { porta: srv.address().port, abertos, fechar: () => { for (const c of abertos) c.destroy(); srv.close(); } };
}

test('fetch que nunca responde não segura o ciclo, e o outro voo é avisado', async () => {
  const mudo = await servidorMudo();
  let voo = vooAeroapi(), calado = false;
  const api = aeroapiFalsa({ 'POST /alerts': () => RECUSA,
    [`GET /flights/${FA}`]: () => ({ status: 200, json: { flights: [voo] } }),
    [`GET /flights/${MUDO}`]: () => ({ status: 200, json: { flights: [vooAeroapi({ fa_flight_id: MUDO, ident: 'TAP104', ident_iata: 'TP104' })] } }) });
  const s = await subir({ agora: new Date('2026-11-14T14:50:00Z'), limiteAeroapiMs: 300,
    fetch: (url, init) => (calado && String(url).includes(MUDO) ? fetch(`http://127.0.0.1:${mudo.porta}/`, init) : api.buscar(url, init)) });
  try {
    for (const [fa, n] of [[MUDO, 1], [FA, 2]]) {
      assert.equal((await s.cliente().pedir('/api/inscricoes', { metodo: 'POST', corpo: { fa_flight_id: fa, push: SUB(n) } })).status, 201);
    }
    calado = true; voo = vooAeroapi(NO_AR);
    s.relogio.atual = new Date('2026-11-14T15:20:00Z');
    const t0 = performance.now();
    await rodarCiclo(s.ctx);
    assert.ok(performance.now() - t0 < 1500, `o ciclo levou ${Math.round(performance.now() - t0)} ms`);
    assert.deepEqual(s.pushes.map((p) => [p.endpoint, p.evento]), [[SUB(2).endpoint, 'off']]);
    calado = false;
    await rodarCiclo(s.ctx);
    assert.ok(s.db.prepare('SELECT checagens FROM VOO WHERE fa_flight_id = ?').get(MUDO).checagens.includes('15m'), 'a checagem perdida volta no ciclo seguinte');
  } finally { await s.fechar(); mudo.fechar(); }
});

test('AeroAPI: o limite vale também para o corpo, e Retry-After longo não segura', async () => {
  const { criarAeroapi } = await import('../server/aeroapi.js');
  const { abrirBanco } = await import('../server/db.js');
  // cabeçalho chega, o corpo trava (conexão de verdade: sem ela, o Node 22 encerra antes do limite)
  const srv = createHttp((_, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"flights":['); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const a = criarAeroapi({ db: abrirBanco(), chave: () => 'k', limiteMs: 100, fetch: (_, init) => fetch(`http://127.0.0.1:${srv.address().port}/`, init) });
  try { await assert.rejects(a.vooPorId('X'), { codigo: 'aeroapi_falhou' }); } finally { srv.closeAllConnections(); srv.close(); }
  const esperas = [];
  const b = criarAeroapi({ db: abrirBanco(), chave: () => 'k', esperar: async (ms) => { esperas.push(ms); }, fetch: async () => new Response('{}', { status: 429, headers: { 'retry-after': '3600' } }) });
  await assert.rejects(b.vooPorId('X'), { codigo: 'aeroapi_falhou' });
  assert.deepEqual(esperas, []);
});

for (const pinga of [false, true]) test(`web-push: serviço ${pinga ? 'que responde a conta-gotas' : 'mudo'} vira erro no limite, e a conexão é cortada`, async () => {
  const mudo = await servidorMudo({ pinga });
  const k = webpush.generateVAPIDKeys();
  Object.assign(process.env, { VAPID_PUBLICA: k.publicKey, VAPID_PRIVADA: k.privateKey });
  const ecdh = createECDH('prime256v1'); ecdh.generateKeys();
  const sub = { endpoint: `https://127.0.0.1:${mudo.porta}/x`, keys: { p256dh: ecdh.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') } };
  try {
    const t0 = performance.now();
    await assert.rejects(criarEnvioWebPush({ limiteMs: 200 })(sub, '{}'));
    assert.ok(performance.now() - t0 < 1500);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(mudo.abertos.size, 0, 'cortado de verdade: não chega depois, por cima do reenvio');
  } finally { mudo.fechar(); Object.assign(process.env, { VAPID_PUBLICA: '', VAPID_PRIVADA: '' }); }
});

test('/saude: hora do último ciclo completo, e 503 depois de 5 min sem ciclo', async () => {
  const s = await subir({ fetch: aeroapiFalsa().buscar, agora: new Date('2026-11-14T12:00:00Z') });
  const c = s.cliente(), saude = async (iso) => { s.relogio.atual = new Date(iso); const r = await c.pedir('/saude'); return [r.status, r.json]; };
  try {
    assert.deepEqual(await saude('2026-11-14T12:00:03Z'), [200, { ok: true, ultimo_ciclo: null }], 'acabou de subir');
    await rodarCiclo(s.ctx);
    assert.deepEqual(await saude('2026-11-14T12:05:03Z'), [200, { ok: true, ultimo_ciclo: '2026-11-14T12:00:03.000Z' }]);
    assert.deepEqual(await saude('2026-11-14T12:05:04Z'), [503, { ok: false, ultimo_ciclo: '2026-11-14T12:00:03.000Z' }]);
  } finally { await s.fechar(); }
  const s2 = await subir({ fetch: aeroapiFalsa().buscar, agora: new Date('2026-11-14T12:00:00Z') });
  try {
    s2.relogio.atual = new Date('2026-11-14T12:06:00Z');
    assert.equal((await s2.cliente().pedir('/saude')).status, 503, 'subiu e nunca completou um ciclo');
  } finally { await s2.fechar(); }
});

test('teto da busca atingido: a busca para, e o agendador ainda avisa o pouso', async () => {
  let voo = vooAeroapi(NO_AR);
  const api = aeroapiFalsa({ 'POST /alerts': () => RECUSA, 'GET /flights/*': () => ({ status: 200, json: { flights: [voo] } }) });
  const s = await subir({ fetch: api.buscar, agora: new Date('2026-11-14T16:00:00Z') });
  const gastar = (usd) => registrarChamada(s.db, { tipo: 'rota', endpoint: 'GET /teste', preco: usd }, s.relogio.atual);
  const buscar = async (n) => (await s.cliente().pedir(`/api/voos/buscar?ident=TP${n}&data=2026-11-14`)).json;
  try {
    assert.equal((await s.cliente().pedir('/api/inscricoes', { metodo: 'POST', corpo: { fa_flight_id: FA, push: SUB(1) } })).status, 201);
    gastar(8); // teto duro 10, com 20% reservados para o agendador
    const r = await buscar(105);
    assert.equal(r.erro, 'teto_duro');
    assert.match(r.mensagem, /continuam/);
    voo = vooAeroapi({ ...NO_AR, actual_on: '2026-11-14T23:21:00Z' });
    s.relogio.atual = new Date('2026-11-14T23:25:00Z');
    await rodarCiclo(s.ctx);
    assert.equal(s.pushes.at(-1).evento, 'on');

    gastar(2); // acabou também a reserva
    const antes = api.chamadas.length;
    s.relogio.atual = new Date('2026-11-14T23:40:00Z');
    await rodarCiclo(s.ctx);
    assert.equal(api.chamadas.length, antes, 'o teto duro continua valendo para todos');
    assert.match((await buscar(106)).mensagem, /avisos.*podem parar/);
  } finally { await s.fechar(); }
});

test('texto do teto duro para o admin diz que os avisos param', () => {
  const m = mensagemGasto('duro', { gasto: 10, credito: 5, mes: '2026-11' });
  assert.match(m.corpo, /agendador também parou/);
  assert.doesNotMatch(m.corpo, /continuam/);
  assert.match(mensagemGasto('busca', { gasto: 8, credito: 5, mes: '2026-11' }).corpo, /reserva/);
});
