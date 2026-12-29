// Processo que morre no meio do aviso (usado por entregas.test.js): grava o aviso e cai antes de o push sair.
import { abrirBanco } from '../server/db.js';
import { salvarVoo } from '../server/voos.js';
import { avisarUmaVez } from '../server/webhook.js';
import { vooAeroapi, SUB } from './ajuda.js';

// `node --test` também carrega este arquivo: sem argumentos, não faz nada.
if (process.argv[2]) {
  const db = abrirBanco(process.argv[2]);
  const agora = new Date(process.argv[3]);
  const voo = vooAeroapi({ actual_off: '2026-11-14T15:17:00Z', actual_on: '2026-11-14T23:21:00Z' });
  salvarVoo(db, voo, agora);
  db.prepare('INSERT INTO INSCRICAO (id, fa_flight_id, aparelho_id, push_endpoint, push_p256dh, push_auth, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run('i1', voo.fa_flight_id, 'ap1', SUB(1).endpoint, 'p', 'a', '2026-11-14T12:00:00Z');
  await avisarUmaVez({ db, agora: () => agora, enviarPush: () => process.exit(7) },
    { chave: '|on|2026-11-14T23:21:00Z', evento: 'on', faFlightId: voo.fa_flight_id });
}
