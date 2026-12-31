// Fila de entrega dos pushes (tabela ENTREGA). O aviso é gravado na mesma transação que marca o evento como avisado,
// e só depois é enviado: se o servidor cair ou o serviço de push falhar, o agendador reenvia até a validade.
//
// Repetição: uma linha por aviso e inscrição (UNIQUE), e quem vai enviar reserva a linha antes. Depois de um sucesso
// registrado nada é reenviado. Fica uma brecha que o Web Push não deixa fechar: cair entre o serviço aceitar o push
// e a linha virar "entregue". Nesse caso o aviso pode sair de novo.
import { transacao } from './db.js';
import { destinatarios, removerEndpoint } from './push.js';
import { montarMensagem } from './mensagens.js';
import { lerVoo, vooDaLinha } from './voos.js';
import { aparelhosDosAdmins, contarEntregaDeGasto } from './avisosgasto.js';

const MIN = 60_000;
/** Por quanto tempo cada aviso ainda serve para quem recebe (min). */
const VALIDADE_MIN = { out: 30, off: 60, minutes_out: 30, on: 120, in: 60, cancelled: 360, diverted: 360, atraso: 60, gasto: 360 };
const VALIDADE_PADRAO_MIN = 60;
/** Ordem do voo: um aviso novo aposenta os anteriores que ainda não saíram ("decolou" não chega depois de "pousou"). */
const ORDEM = { atraso: 0, out: 1, off: 2, minutes_out: 3, on: 4, in: 5, cancelled: 6, diverted: 6 };
/** Textos com "em cerca de N min": o reenvio refaz a conta. */
const COM_MINUTOS = new Set(['off', 'minutes_out']);
/** Quem reservou a linha tem este tempo para terminar (o envio leva no máximo 10 s). Depois, outra rodada tenta. */
const RESERVA_MS = 30_000;
const ESPERA_MAX_MIN = 15;

const iso = (t) => new Date(t).toISOString();

/** Espera antes da próxima tentativa: 1, 2, 4, 8 e depois 15 min, ou o Retry-After, se for maior. */
function esperaMs(tentativas, e) {
  const pedido = Number(e?.headers?.['retry-after']) * 1000;
  return Math.max(Math.min(2 ** (tentativas - 1), ESPERA_MAX_MIN) * MIN, Number.isFinite(pedido) ? pedido : 0);
}

/** 429, 5xx ou erro sem resposta (rede, tempo limite) podem dar certo depois; os outros não. */
const passageiro = (e) => !e?.statusCode || e.statusCode === 429 || e.statusCode >= 500;

/**
 * Grava um aviso para cada inscrição. Síncrono, para caber na transação de quem marca o evento como avisado.
 * @param {object} ctx {db, agora}
 * @param {{chave: string, assunto: string, evento: string, fa: string, itens: Array<{endpoint: string, payload: object}>, ate?: Date}} aviso
 *   `chave` identifica o aviso; `assunto`, o que ele atualiza (o voo, a conexão ou o gasto do mês); `fa` é '' no aviso
 *   de gasto, que não tem voo; `ate`: depois disso o aviso não vale mais, mesmo dentro da validade do evento
 * @returns {number[]} ids das entregas gravadas
 */
export function gravarEntregas(ctx, { chave, assunto, evento, fa, itens, ate = null }) {
  const agora = ctx.agora().getTime();
  const ordem = ORDEM[evento] ?? 0;
  const validade = Math.min(agora + (VALIDADE_MIN[evento] ?? VALIDADE_PADRAO_MIN) * MIN, ate?.getTime() ?? Infinity);
  const aposentar = ctx.db.prepare("UPDATE ENTREGA SET estado = 'substituida', payload = NULL WHERE assunto = ? AND endpoint = ? AND ordem <= ? AND estado = 'pendente'");
  const inserir = ctx.db.prepare(`INSERT OR IGNORE INTO ENTREGA (chave, assunto, ordem, evento, fa_flight_id, endpoint, payload, proxima_em, validade, criado_em)
                                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const ids = [];
  for (const { endpoint, payload } of itens) {
    aposentar.run(assunto, endpoint, ordem);
    const r = inserir.run(chave, assunto, ordem, evento, fa, endpoint, JSON.stringify(payload), iso(agora), iso(validade), iso(agora));
    if (r.changes) ids.push(Number(r.lastInsertRowid));
  }
  return ids;
}

function payloadDoReenvio(ctx, l, apelido) {
  if (!l.tentativas || !COM_MINUTOS.has(l.evento)) return l.payload;
  const voo = lerVoo(ctx.db, l.fa_flight_id);
  const m = voo && montarMensagem(l.evento, vooDaLinha(voo, ctx.agora()), { apelido, agora: ctx.agora() });
  return m ? JSON.stringify({ ...JSON.parse(l.payload), titulo: m.titulo, corpo: m.corpo }) : l.payload;
}

/** Quem ainda pode receber a entrega: os admins, no aviso de gasto; nos outros, quem acompanha o voo. */
const quemRecebe = (db, l) => (l.evento === 'gasto' ? aparelhosDosAdmins(db).map((sub) => ({ apelido: null, sub })) : destinatarios(db, l.fa_flight_id));

/** Tenta uma entrega. Devolve true se o serviço de push aceitou. */
async function enviarUma(ctx, id) {
  const { db } = ctx;
  const agora = ctx.agora().getTime();
  // Reserva: só um envio por vez para a mesma linha, mesmo com o webhook e o agendador juntos.
  const reservou = db.prepare("UPDATE ENTREGA SET proxima_em = ? WHERE id = ? AND estado = 'pendente' AND proxima_em <= ? AND validade > ?")
    .run(iso(agora + RESERVA_MS), id, iso(agora), iso(agora)).changes;
  if (!reservou) return false;
  const l = db.prepare('SELECT * FROM ENTREGA WHERE id = ?').get(id);
  const encerrar = (estado, tentativas, erro = null) => db.prepare('UPDATE ENTREGA SET estado = ?, tentativas = ?, erro = ?, payload = NULL WHERE id = ?').run(estado, tentativas, erro, id);

  const d = quemRecebe(db, l).find((x) => x.sub.endpoint === l.endpoint);
  if (!d) { encerrar('cancelada', l.tentativas); return false; }   // parou de acompanhar, deixou de ser admin ou a inscrição morreu

  const n = l.tentativas + 1;
  try {
    const r = await ctx.enviarPush(d.sub, payloadDoReenvio(ctx, l, d.apelido));
    if (r === false) { encerrar('falhou', n, 'push desligado'); return false; }
    transacao(db, () => {
      encerrar('entregue', n);
      if (l.evento === 'gasto') contarEntregaDeGasto(db, l.chave);
    });
    return true;
  } catch (e) {
    const erro = String(e?.statusCode || e?.message || e).slice(0, 200);
    if (e?.statusCode === 404 || e?.statusCode === 410) removerEndpoint(db, l.endpoint);
    else console.warn(`[push] falhou (${erro}), tentativa ${n}`);
    if (!passageiro(e)) { encerrar('falhou', n, erro); return false; }
    db.prepare("UPDATE ENTREGA SET tentativas = ?, erro = ?, proxima_em = ? WHERE id = ? AND estado = 'pendente'")
      .run(n, erro, iso(ctx.agora().getTime() + esperaMs(n, e)), id);
    return false;
  }
}

/** Envia as entregas pedidas, dez por vez, sem que uma lenta segure as outras. @returns {Promise<number>} quantas foram aceitas */
export async function enviarEntregas(ctx, ids) {
  let aceitas = 0;
  for (let i = 0; i < ids.length; i += 10) {
    aceitas += (await Promise.all(ids.slice(i, i + 10).map((id) => enviarUma(ctx, id)))).filter(Boolean).length;
  }
  return aceitas;
}

/** Marca o evento como avisado (`marcar`) e grava as entregas numa transação só; depois envia. */
export async function gravarEEnviar(ctx, marcar, aviso) {
  const ids = transacao(ctx.db, () => { marcar(); return gravarEntregas(ctx, aviso); });
  return enviarEntregas(ctx, ids);
}

/** Reenvia o que ficou pendente e já pode tentar de novo. Roda no começo de cada ciclo do agendador. */
export async function reenviarPendentes(ctx) {
  const agora = ctx.agora().toISOString();
  ctx.db.prepare("UPDATE ENTREGA SET estado = 'expirada', payload = NULL WHERE estado = 'pendente' AND validade <= ?").run(agora);
  const ids = ctx.db.prepare("SELECT id FROM ENTREGA WHERE estado = 'pendente' AND proxima_em <= ? ORDER BY id").all(agora).map((l) => l.id);
  return enviarEntregas(ctx, ids);
}
