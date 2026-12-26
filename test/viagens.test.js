import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agruparViagens, conexao, momentoDaViagem } from '../public/viagens.js';

const t = (h) => new Date(Date.UTC(2026, 10, 15, 0, 0) + h * 3600_000).toISOString();
const voo = (id, de, para, sai, chega, estado = 'previsto', extra = {}) => ({
  fa_flight_id: id, estado, origem: { iata: de }, destino: { iata: para },
  horarios: { saida_prevista: t(sai), chegada_prevista: t(chega), ...extra },
});
const insc = (v, apelido = '') => ({ id: v.fa_flight_id, apelido, voo: v });

test('junta as pernas encadeadas e deixa voo solto sozinho', () => {
  const g = agruparViagens([
    insc(voo('B', 'DXB', 'NRT', 18, 28), 'Ana'),
    insc(voo('A', 'GRU', 'DXB', 1, 15), 'Ana'),
    insc(voo('X', 'GIG', 'CNF', 2, 3), 'Vô Zé'),
  ]);
  assert.deepEqual(g.map((x) => x.pernas.map((p) => p.id)), [['A', 'B'], ['X']]);
});

test('não junta pessoas diferentes, nem escala de mais de 24 h, nem aeroporto diferente', () => {
  const ids = (l) => agruparViagens(l).map((x) => x.pernas.map((p) => p.id));
  assert.deepEqual(ids([insc(voo('A', 'GRU', 'DXB', 1, 15), 'Ana'), insc(voo('B', 'DXB', 'NRT', 18, 28), 'Bia')]), [['A'], ['B']]);
  assert.deepEqual(ids([insc(voo('A', 'GRU', 'DXB', 1, 15)), insc(voo('B', 'DXB', 'NRT', 40, 50))]), [['A'], ['B']]);
  assert.deepEqual(ids([insc(voo('A', 'GRU', 'DXB', 1, 15)), insc(voo('B', 'DOH', 'NRT', 18, 28))]), [['A'], ['B']]);
});

test('três pernas viram uma viagem', () => {
  const g = agruparViagens([insc(voo('C', 'FRA', 'NRT', 20, 30)), insc(voo('A', 'GRU', 'LIS', 0, 10)), insc(voo('B', 'LIS', 'FRA', 12, 15))]);
  assert.deepEqual(g[0].pernas.map((p) => p.id), ['A', 'B', 'C']);
});

test('risco da conexão', () => {
  const a = voo('A', 'GRU', 'DXB', 1, 15), b = voo('B', 'DXB', 'NRT', 18, 28);
  assert.deepEqual([conexao(a, b).minutos, conexao(a, b).risco], [180, 'ok']);
  const atrasado = voo('A', 'GRU', 'DXB', 1, 15, 'em_voo', { chegada_estimada: t(17.5) });
  assert.equal(conexao(atrasado, b).risco, 'apertada');
  const muito = voo('A', 'GRU', 'DXB', 1, 15, 'em_voo', { chegada_estimada: t(18.5) });
  assert.equal(conexao(muito, b).risco, 'perdida');
  assert.equal(conexao(a, voo('B', 'DXB', 'NRT', 18, 28, 'cancelado')).risco, 'perdida');
});

test('voo atrasado sem novo horário: a escala conta do mais cedo que ele pode chegar', () => {
  const b = voo('B', 'DXB', 'NRT', 18, 28);
  const sem = (h) => ({ ...voo('A', 'GRU', 'DXB', 1, 15, 'no_portao', { chegada_estimada: t(15) }), sem_novo_horario: { pouso_minimo: t(h - .2), chegada_minima: t(h) } });
  const r = (h) => { const c = conexao(sem(h), b); return [c.minutos, c.risco, c.minima]; };
  assert.deepEqual(r(16), [120, 'ok', true]);
  assert.deepEqual(r(17.5), [30, 'apertada', true]);
  assert.deepEqual(r(18), [0, 'perdida', true]);              // "no máximo 0 min" já é perdida
  assert.deepEqual(r(18.5), [-30, 'perdida', true]);
  assert.equal(conexao(voo('A', 'GRU', 'DXB', 1, 15), b).minima, false);
  // o atraso cresce, mas os dois trechos continuam na mesma viagem
  assert.equal(agruparViagens([insc(sem(22)), insc(b)]).length, 1);
});

test('segundo voo no chão sem novo horário: não acusa perda, diz que não dá para saber', () => {
  const a = (chega, extra = {}) => ({ ...voo('A', 'GRU', 'DXB', 1, 15, 'em_voo', { chegada_estimada: t(chega) }), ...extra });
  const b = { ...voo('B', 'DXB', 'NRT', 18, 28, 'no_portao'), sem_novo_horario: { saida_minima: t(18.5), pouso_minimo: t(28.3), chegada_minima: t(28.5) } };
  assert.equal(conexao(a(18.6), b).risco, 'indefinida');      // chega depois da hora antiga, mas o próximo ainda não saiu
  assert.equal(conexao(a(18), b).risco, 'indefinida');        // pelo menos 30 min: pode ser mais
  assert.equal(conexao(a(17.5), b).risco, 'ok');              // pelo menos 1 h, com certeza
  assert.equal(conexao(a(15, { estado: 'no_portao', sem_novo_horario: { pouso_minimo: t(16.8), chegada_minima: t(17) } }), b).risco, 'indefinida');   // os dois sem horário
  assert.equal(conexao(a(18.6, { estado: 'no_portao_destino' }), b).risco, 'ok');   // já chegou e o próximo não saiu
  assert.equal(conexao(a(18.6), { ...b, estado: 'em_voo', horarios: { ...b.horarios, saida_real: t(18.7) } }).risco, 'ok');   // já partiu: nada a acusar
  assert.equal(conexao(a(18.6), { ...b, estado: 'cancelado' }).risco, 'perdida');
});

test('momento da viagem', () => {
  const a = voo('A', 'GRU', 'DXB', 1, 15), b = voo('B', 'DXB', 'NRT', 18, 28);
  assert.equal(momentoDaViagem([a, b]).fase, 'antes');
  assert.deepEqual(momentoDaViagem([{ ...a, estado: 'em_voo' }, b]).fase, 'voando');
  const m = momentoDaViagem([{ ...a, estado: 'no_portao_destino' }, b]);
  assert.deepEqual([m.fase, m.indice], ['conexao', 1]);
  assert.equal(momentoDaViagem([{ ...a, estado: 'pousou' }, { ...b, estado: 'pousou' }]).fase, 'chegou');
});
