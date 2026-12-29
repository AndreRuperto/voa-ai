// Demonstração (#demo): o voo inventado tem que se comportar como um voo do servidor, e os avisos têm que ser os do push.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APELIDO, ETAPAS, DURACAO_TOTAL, avisosAte, inicioDaEtapa, momento } from '../public/demo.js';
import { montarMensagem } from '../server/mensagens.js';
import { mapearVoo } from '../server/voos.js';

/** O mesmo voo como a AeroAPI mandaria. */
const cru = ({ horarios: h }) => ({
  fa_flight_id: 'x', ident: 'x', origin: { code_iata: 'GRU' }, destination: { code_iata: 'LIS' },
  scheduled_out: h.saida_prevista, estimated_out: h.saida_estimada, actual_out: h.saida_real, actual_off: h.decolagem_real,
  scheduled_on: h.pouso_previsto, estimated_on: h.pouso_estimado, actual_on: h.pouso_real,
  scheduled_in: h.chegada_prevista, estimated_in: h.chegada_estimada, actual_in: h.chegada_real,
});

test('as etapas vão do portão ao portão, em cerca de 1 min', () => {
  assert.deepEqual(ETAPAS.map((e) => e.nome), ['No portão', 'Atraso de 25 min', 'Taxiando', 'Decolou', 'Está chegando', 'Pousou', 'Chegou ao portão']);
  assert.ok(DURACAO_TOTAL >= 50_000 && DURACAO_TOTAL <= 70_000, `${DURACAO_TOTAL} ms`);
});

test('em cada etapa, o voo é o que o servidor calcularia com os mesmos horários', () => {
  ETAPAS.forEach((e, i) => {
    for (const ms of [inicioDaEtapa(i), inicioDaEtapa(i) + e.duracao - 1]) {
      const m = momento(ms), real = mapearVoo(cru(m.voo), { agora: m.agora });
      assert.equal(m.indice, i);
      for (const campo of ['estado', 'taxiando', 'atraso_min', 'sem_novo_horario', 'sem_hora_do_portao']) assert.deepEqual(m.voo[campo], real[campo], `${e.nome}: ${campo}`);
    }
  });
});

test('os avisos são os textos do push de verdade, na ordem', () => {
  assert.deepEqual(avisosAte(ETAPAS.length - 1).map((a) => a.corpo), [
    '🕒 O voo da Ana está atrasado 25 min. Nova chegada: 07:25',
    '🛫 O voo da Ana decolou de São Paulo. Chegada prevista às 07:24',
    '⏳ O voo da Ana pousa em cerca de 40 min em Lisboa. Hora de sair!',
    '🛬 O voo da Ana pousou em Lisboa às 07:22',
    '✅ A Ana chegou ao portão. Desembarque em breve',
  ]);
  const comAviso = ETAPAS.map((e, i) => [e, i]).filter(([e]) => e.evento);
  comAviso.forEach(([e, i], n) => {
    const m = momento(inicioDaEtapa(i));
    assert.deepEqual(m.aviso.corpo, montarMensagem(e.evento, m.voo, { apelido: APELIDO, agora: m.agora }).corpo);
    assert.equal(avisosAte(i).length, n + 1);
  });
  assert.equal(momento(0).aviso, null);
});

test('o relógio só anda para a frente e para no fim', () => {
  let antes = -Infinity;
  for (let ms = 0; ms <= DURACAO_TOTAL + 5000; ms += 250) {
    const t = momento(ms).agora.getTime();
    assert.ok(t >= antes, `voltou em ${ms} ms`);
    antes = t;
  }
  assert.equal(momento(DURACAO_TOTAL - 1).fim, false);
  assert.equal(momento(DURACAO_TOTAL).fim, true);
  assert.equal(momento(DURACAO_TOTAL + 9999).indice, ETAPAS.length - 1);
});

test('a demonstração não tem como falar com o servidor nem gravar', () => {
  const fonte = readFileSync(new URL('../public/demo.js', import.meta.url), 'utf8');
  assert.doesNotMatch(fonte, /fetch|XMLHttpRequest|sendBeacon|\/api\/|localStorage|indexedDB|document\.cookie/);
});

test('os módulos novos estão na casca do service worker', () => {
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  for (const m of ['/demo.js', '/mensagens.js']) assert.ok(sw.includes(`'${m}'`), m);
});
