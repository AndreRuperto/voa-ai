import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarData } from '../server/consultas.js';

const recusa = (data, iso) => assert.throws(() => validarData(data, new Date(iso)), { codigo: 'invalido' });

test('R4: hoje, amanhã e +2 pela data local valem a leste de UTC', () => {
  // Tóquio às 08:00 do dia 15 = 23:00 UTC do dia 14: o app oferece 15, 16 e 17
  for (const d of ['2026-11-15', '2026-11-16', '2026-11-17']) assert.equal(validarData(d, new Date('2026-11-14T23:00:00Z')), d);
  // Dubai às 02:00 do dia 15 = 22:00 UTC do dia 14
  assert.equal(validarData('2026-11-17', new Date('2026-11-14T22:00:00Z')), '2026-11-17');
});

test('R4: a oeste de UTC à noite, "hoje" ainda vale', () => {
  // São Paulo às 22:00 do dia 14 = 01:00 UTC do dia 15
  assert.equal(validarData('2026-11-14', new Date('2026-11-15T01:00:00Z')), '2026-11-14');
});

test('R4: fora de hoje..+2 em qualquer fuso continua recusado', () => {
  recusa('2026-11-18', '2026-11-14T23:00:00Z');
  recusa('2026-11-17', '2026-11-14T11:00:00Z');
  recusa('2026-11-13', '2026-11-14T13:00:00Z');
});
