import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepararAmbiente, aeroapiFalsa, subir, vooAeroapi } from './ajuda.js';

prepararAmbiente();
const api = aeroapiFalsa({
  'GET /airports/*': (u) => {
    const [, , de, , , para] = u.pathname.replace(/^\/aeroapi/, '').split('/');
    const seg = vooAeroapi({
      fa_flight_id: `X${de}${para}-1-schedule-0001`,
      origin: { code: de, code_icao: de, timezone: 'Europe/Lisbon' },
      destination: { code: para, code_icao: para, timezone: 'America/Sao_Paulo' },
    });
    const comEscala = { segments: [seg, { ...seg, fa_flight_id: 'ESCALA' }] };
    return { status: 200, json: { flights: [{ segments: [seg] }, comEscala], num_pages: 1 } };
  },
});
let s;
before(async () => { s = await subir({ fetch: api.buscar }); });
after(() => s.fechar());
const rotaCalls = () => api.chamadas.filter((c) => c.caminho.startsWith('/airports/'));

test('busca por rota: só voos sem escala, cache de 30 min por par+dia', async () => {
  const c = s.cliente();
  const r = await c.pedir('/api/rotas/buscar?de=LIS&para=GRU&data=2026-11-14');
  assert.equal(r.status, 200);
  assert.equal(r.json.pares.length, 1);
  const p = r.json.pares[0];
  assert.deepEqual([p.de, p.para, p.cache], ['LIS', 'GRU', false]);
  assert.equal(p.voos.length, 1);
  assert.equal(rotaCalls()[0].caminho, '/airports/LPPT/flights/to/SBGR');
  assert.equal(rotaCalls()[0].query.connection, 'nonstop');

  const r2 = await s.cliente().pedir('/api/rotas/buscar?de=LIS&para=GRU&data=2026-11-14');
  assert.equal(r2.json.pares[0].cache, true);
  assert.equal(rotaCalls().length, 1, 'cache compartilhado entre aparelhos');

  s.relogio.atual = new Date('2026-11-14T12:31:00Z');
  const r3 = await s.cliente().pedir('/api/rotas/buscar?de=LIS&para=GRU&data=2026-11-14');
  assert.equal(r3.json.pares[0].cache, false, 'cache expira em 30 min');
  assert.equal(rotaCalls().length, 2);
  s.relogio.atual = new Date('2026-11-14T12:00:00Z');
});

test('no máximo 3 pares por busca', async () => {
  const r = await s.cliente().pedir('/api/rotas/buscar?de=LIS,OPO&para=GRU,GIG&data=2026-11-14');
  assert.equal(r.status, 400);
  assert.equal(r.json.erro, 'invalido');
  const ok3 = await s.cliente().pedir('/api/rotas/buscar?de=LIS,OPO&para=GRU&data=2026-11-14');
  assert.equal(ok3.status, 200);
  assert.equal(ok3.json.pares.length, 2);
});

test('limite de buscas por dia (3 sem conta) → 429 limite', async () => {
  const c = s.cliente();
  for (let i = 0; i < 3; i++) assert.equal((await c.pedir('/api/rotas/buscar?de=LIS&para=GRU&data=2026-11-14')).status, 200);
  const r = await c.pedir('/api/rotas/buscar?de=LIS&para=GRU&data=2026-11-14');
  assert.equal(r.status, 429);
  assert.equal(r.json.erro, 'limite');
  assert.equal((await c.pedir('/api/eu')).json.uso.buscas_rota_hoje, 3);
});

test('aeroporto desconhecido → 400; rota pausada → 503 pausado', async () => {
  assert.equal((await s.cliente().pedir('/api/rotas/buscar?de=XXX&para=GRU&data=2026-11-14')).status, 400);
  s.db.prepare("INSERT INTO CONFIG (chave, valor) VALUES ('rota_pausada', 'true')").run();
  const r = await s.cliente().pedir('/api/rotas/buscar?de=LIS&para=GRU&data=2026-11-14');
  assert.equal(r.status, 503);
  assert.equal(r.json.erro, 'pausado');
  s.db.prepare("DELETE FROM CONFIG WHERE chave = 'rota_pausada'").run();
});

test('lugares: países em PT-BR e aeroportos de mais movimento primeiro', async () => {
  const c = s.cliente();
  const p = await c.pedir('/api/lugares/paises');
  const pt = p.json.paises.find((x) => x.codigo === 'PT');
  assert.equal(pt.nome, 'Portugal');
  assert.ok(pt.aeroportos >= 3);
  assert.equal(p.json.paises.find((x) => x.codigo === 'DE').nome, 'Alemanha');
  const a = await c.pedir('/api/lugares/aeroportos?pais=PT');
  assert.ok(a.json.aeroportos.some((x) => x.iata === 'LIS'));
  // o primeiro é o que vem pré-marcado na origem: tem de ser o principal do país, não o primeiro em ordem alfabética
  assert.equal(a.json.aeroportos[0].iata, 'LIS');
  for (const [pais, principal] of [['BR', 'GRU'], ['JP', 'NRT'], ['AE', 'DXB'], ['FR', 'CDG']]) {
    assert.equal((await c.pedir(`/api/lugares/aeroportos?pais=${pais}`)).json.aeroportos[0].iata, principal, pais);
  }
  assert.deepEqual(Object.keys(a.json.aeroportos[0]), ['iata', 'icao', 'nome', 'cidade', 'uf', 'lat', 'lon', 'grande']);
  assert.equal((await c.pedir('/api/lugares/aeroportos')).status, 400);
});

test('busca com escala: mais uma consulta (onestop, sem data), viagens do dia, com cache', async () => {
  const antes = rotaCalls().length;
  const r = await s.cliente().pedir('/api/rotas/buscar?de=OPO&para=GIG&data=2026-11-14&escala=1');
  assert.equal(r.status, 200);
  const novas = rotaCalls().slice(antes);
  assert.deepEqual(novas.map((c) => c.query.connection), ['nonstop', 'onestop']);
  assert.equal(novas[1].query.start, undefined, 'onestop não aceita data');
  const p = r.json.pares[0];
  assert.equal(p.viagens.length, 1);
  assert.deepEqual(p.viagens[0].pernas.map((v) => v.fa_flight_id), ['XLPPRSBGL-1-schedule-0001', 'ESCALA']);

  const r2 = await s.cliente().pedir('/api/rotas/buscar?de=OPO&para=GIG&data=2026-11-14&escala=1');
  assert.equal(r2.json.pares[0].cache, true);
  assert.equal(rotaCalls().length, antes + 2, 'as duas consultas vêm do cache');

  const r3 = await s.cliente().pedir('/api/rotas/buscar?de=OPO&para=GIG&data=2026-11-15&escala=1');
  assert.equal(r3.json.pares[0].viagens.length, 0, 'viagens de outro dia ficam de fora');
});

test('sem escala=1, a resposta não traz viagens nem faz a consulta extra', async () => {
  const antes = rotaCalls().length;
  const r = await s.cliente().pedir('/api/rotas/buscar?de=LIS&para=GIG&data=2026-11-14');
  assert.equal(r.json.pares[0].viagens, undefined);
  assert.equal(rotaCalls().length, antes + 1);
});

test('gerador: contarRotas conta rotas diretas e próprias por aeroporto', async () => {
  const { contarRotas } = await import('../scripts/gerar-aeroportos.js');
  const dat = [
    'TP,1,LIS,1,GRU,2,,0,332',
    'TP,1,GRU,2,LIS,1,,0,332',
    'LA,2,GRU,2,GIG,3,Y,0,320',      // codeshare: não conta
    'G3,3,GRU,2,CGH,4,,1,738',       // com parada: não conta
    'AD,4,\N,5,GRU,2,,0,E95',       // origem sem IATA: conta só o destino
    'linha quebrada',
  ].join('\n');
  const c = contarRotas(dat);
  assert.equal(c.get('GRU'), 3);
  assert.equal(c.get('LIS'), 2);
  assert.equal(c.get('GIG'), undefined);
  assert.equal(c.get('CGH'), undefined);
});
