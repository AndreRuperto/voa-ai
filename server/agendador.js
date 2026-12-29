// Tarefas periódicas: checagens de atraso antes da partida (3 h, 1 h, 15 min), rede de segurança
// 30 min depois da chegada estimada, apagar alertas 24 h depois da chegada (R2) e limpar dados 7 dias
// depois do pouso. Ver docs/02-v1-alertas.md e docs/04-integracao-aeroapi.md.
// Sem alertas no plano (Personal, ADR-009), o agendador também consulta os voos nos momentos que importam
// e avisa decolagem, "está chegando", pouso, chegada ao portão, cancelamento e desvio.
import { apagarAlertaDoVoo } from './alertas.js';
import { lerConfig } from './limites.js';
import { lerVoo, salvarVoo, chegada, vooDaLinha } from './voos.js';
import { verificarAtraso, avisarUmaVez, marcarAvisado, chaveEvento } from './webhook.js';
import { decolagemJaAvisaChegada, minutosAtePousar } from './mensagens.js';
import { verificarGasto } from './avisosgasto.js';
import { verificarConexoes } from './conexoes.js';
import { reenviarPendentes } from './entregas.js';

const MIN = 60_000;
const MARCOS_ANTES = [{ nome: '3h', min: 180 }, { nome: '1h', min: 60 }, { nome: '15m', min: 15 }];
/** "Está chegando, hora de sair": o mesmo prazo do alerta `eta` do plano com alertas (alertas.js). */
export const CHEGANDO_MIN = 40;
/** Taxiando, pode decolar a qualquer minuto: consulta a cada 10 min por até 4 h depois da decolagem estimada. */
const TAXI_MAX_MIN = 4 * 60;
/** Quantos voos o ciclo trata ao mesmo tempo. */
const VOOS_JUNTOS = 5;
const ms = (iso) => (iso ? Date.parse(iso) : NaN);

/** Consulta o voo na AeroAPI e grava. */
async function atualizar(ctx, fa) {
  const f = await ctx.aeroapi.vooPorId(fa, { quem: 'agendador' });
  if (f) salvarVoo(ctx.db, f, ctx.agora());
  return f;
}

const primeiro = (...isos) => isos.map(ms).find(Number.isFinite) ?? NaN;

/**
 * De quanto em quanto tempo (min) consultar um voo sem alerta, ou null para não consultar agora.
 * Mais vezes perto da decolagem e do pouso, poucas no cruzeiro; antes de 20 min da saída ficam só os marcos.
 * Custo (US$ 0,005 cada): 14 consultas num voo de 2 h, 28 num de 12 h (scripts/medir-custo.js). Ver ADR-009.
 */
export function intervaloDeConsulta(d, t, { modoEconomico = false } = {}) {
  if (!d || d.cancelled || d.actual_in) return null;
  if (d.actual_on) {                                    // pousou: espera a chegada ao portão por até 90 min
    if (modoEconomico) return null;
    return t <= ms(d.actual_on) + 90 * MIN ? 10 : null;
  }
  if (d.actual_off) {                                   // voando
    const fim = primeiro(d.estimated_on, d.scheduled_on, d.estimated_in, d.scheduled_in);
    if (!Number.isFinite(fim)) return 45;
    if (t < fim - 40 * MIN) return 45;
    return t <= fim + 120 * MIN ? 10 : 30;
  }
  const saida = primeiro(d.estimated_off, d.estimated_out, d.scheduled_off, d.scheduled_out);
  if (!Number.isFinite(saida) || t < saida - 20 * MIN) return null;
  if (t <= saida + (d.actual_out && !modoEconomico ? TAXI_MAX_MIN : 60) * MIN) return 10;
  return t <= saida + 12 * 60 * MIN ? 30 : null;        // atraso longo: de meia em meia hora, por até 12 h
}

/** Ordem dos eventos do voo: avisa só o mais recente que ainda não foi avisado. */
const SEQUENCIA = [['in', 'actual_in'], ['on', 'actual_on'], ['off', 'actual_off']];

/** Voo sem alerta, no ar: avisa uma vez, perto do pouso, que está na hora de sair. Não consulta a AeroAPI. */
async function avisarChegando(ctx, fa) {
  const l = lerVoo(ctx.db, fa);
  if (!l.dados.actual_off || l.dados.actual_on || l.dados.diverted) return false;
  const falta = minutosAtePousar(vooDaLinha(l, ctx.agora()), ctx.agora());
  if (!(falta > 0 && falta <= CHEGANDO_MIN)) return false;
  return avisarUmaVez(ctx, { chave: chaveEvento(null, 'minutes_out', l.dados), evento: 'minutes_out', faFlightId: fa });
}

/**
 * Voo sem alerta: avisa o que já está nos dados e ainda não foi avisado. Olha o estado, não a diferença,
 * porque quem abre a página do voo também atualiza os dados e "engoliria" a mudança.
 * Só conta eventos depois da primeira inscrição (quem entra com o avião no ar não recebe "decolou").
 * A chave de deduplicação é a mesma da rede de segurança (alert_id vazio), então nada se repete.
 */
export async function avisarPendentes(ctx, fa, { modoEconomico = false } = {}) {
  const l = lerVoo(ctx.db, fa);
  if (!l || l.alert_id) return null;
  const d = l.dados;
  if (d.cancelled) {
    return (await avisarUmaVez(ctx, { chave: chaveEvento(null, 'cancelled', d), evento: 'cancelled', faFlightId: fa })) ? 'cancelled' : null;
  }
  if (d.diverted) {   // avisa o desvio uma vez; depois, segue avisando o pouso no aeroporto alternativo
    const desvio = vooDaLinha(l, ctx.agora()).destino;
    if (await avisarUmaVez(ctx, { chave: chaveEvento(null, 'diverted', d), evento: 'diverted', faFlightId: fa, desvio })) return 'diverted';
  }
  const { desde } = ctx.db.prepare('SELECT MIN(criado_em) desde FROM INSCRICAO WHERE fa_flight_id = ?').get(fa);
  const inicio = ms(desde);
  for (const [evento, campo] of SEQUENCIA) {
    if (evento === 'in' && modoEconomico) continue;
    const quando = ms(d[campo]);
    if (!Number.isFinite(quando)) continue;
    if (Number.isFinite(inicio) && quando < inicio) break;   // aconteceu antes de alguém acompanhar
    const avisou = await avisarUmaVez(ctx, { chave: chaveEvento(null, evento, d), evento, faFlightId: fa });
    if (evento !== 'off') return avisou ? evento : null;      // pousou: atraso não importa mais
    if (avisou) {
      if (decolagemJaAvisaChegada(vooDaLinha(l, ctx.agora()), ctx.agora())) marcarAvisado(ctx, { chave: chaveEvento(null, 'minutes_out', d), evento: 'minutes_out', faFlightId: fa });
      return 'off';
    }
    break;
  }
  if (await avisarChegando(ctx, fa)) return 'minutes_out';
  await verificarAtraso(ctx, fa);
  return null;
}

function marcar(db, fa, feitos) {
  db.prepare('UPDATE VOO SET checagens = ? WHERE fa_flight_id = ?').run(JSON.stringify(feitos), fa);
}

/** Consulta de uma checagem única (marcos e rede). Sem resposta da AeroAPI, desmarca: ela não aconteceu nem foi cobrada. */
async function checar(ctx, fa, feitos, nomes) {
  marcar(ctx.db, fa, [...feitos, ...nomes]);
  try {
    const f = await atualizar(ctx, fa);
    feitos.push(...nomes);
    return f;
  } catch (e) {
    if (e.semResposta) marcar(ctx.db, fa, feitos);
    throw e;
  }
}

/** Uma rodada do agendador. Exportada para testes e para rodar à mão. */
export async function rodarCiclo(ctx) {
  const db = ctx.db;
  const agora = ctx.agora();
  const t = agora.getTime();
  const temChave = ctx.aeroapi.temChave();
  const cfg = lerConfig(db);

  // Primeiro o que já devia ter chegado: avisos que falharam ou ficaram para trás num reinício.
  try { await reenviarPendentes(ctx); } catch (e) { console.warn(`[agendador] entregas: ${e.message}`); }

  // 0. Gasto do mês: avisa os admins a 50% e 80% do crédito, no teto mensal, no da busca e no teto duro.
  try { await verificarGasto(ctx); } catch (e) { console.warn(`[agendador] avisos de gasto: ${e.message}`); }

  // Voos com alguém inscrito e ainda não terminados.
  const voos = db.prepare(`SELECT DISTINCT v.fa_flight_id FROM VOO v JOIN INSCRICAO i ON i.fa_flight_id = v.fa_flight_id
                           WHERE v.cancelado = 0 AND v.actual_in IS NULL`).all();
  const umVoo = async (fa) => {
    try {
      const l = lerVoo(db, fa);
      const d = l.dados;
      const feitos = JSON.parse(l.checagens || '[]');

      // 1. Antes da decolagem: 3 h, 1 h e 15 min antes da partida prevista. Só o marco mais recente que venceu.
      const saida = ms(d.scheduled_out || d.scheduled_off);
      if (temChave && !d.actual_off && Number.isFinite(saida) && t < saida + 30 * MIN) {
        const vencidos = MARCOS_ANTES.filter((m) => t >= saida - m.min * MIN && !feitos.includes(m.nome));
        if (vencidos.length) {
          await checar(ctx, fa, feitos, vencidos.map((m) => m.nome));
          if (l.alert_id) await verificarAtraso(ctx, fa);
          else await avisarPendentes(ctx, fa, { modoEconomico: cfg.modo_economico });
        }
      }

      // 1b. Sem alerta (plano Personal): consulta nos momentos que importam e avisa o que mudou.
      if (temChave && !l.alert_id) {
        const atual = lerVoo(db, fa);
        const iv = intervaloDeConsulta(atual.dados, t, { modoEconomico: cfg.modo_economico });
        const idade = t - ms(atual.atualizado_em);
        if (iv != null && !(idade < iv * MIN)) await atualizar(ctx, fa);
        // Mesmo sem consultar agora: a página do voo pode ter trazido um evento novo.
        await avisarPendentes(ctx, fa, { modoEconomico: cfg.modo_economico });
      }

      // 2. Rede de segurança: 30 min depois da chegada estimada, se o pouso não chegou pelo webhook.
      const fim = ms(chegada(d).estimada);
      if (temChave && !d.actual_on && !feitos.includes('rede') && Number.isFinite(fim) && t >= fim + 30 * MIN) {
        const f = await checar(ctx, fa, feitos, ['rede']);
        const nova = lerVoo(db, fa);
        if (f && nova.dados.actual_on) {
          await avisarUmaVez(ctx, { chave: chaveEvento(nova.alert_id, 'on', nova.dados), evento: 'on', faFlightId: fa });
        } else if (f && nova.dados.cancelled) {
          await avisarUmaVez(ctx, { chave: chaveEvento(nova.alert_id, 'cancelled', nova.dados), evento: 'cancelled', faFlightId: fa });
        }
      }
    } catch (e) {
      console.warn(`[agendador] ${fa}: ${e.message}`);
    }
  };
  // Em grupos: um voo que não responde custa um limite de tempo ao grupo, não um por voo.
  for (let i = 0; i < voos.length; i += VOOS_JUNTOS) await Promise.all(voos.slice(i, i + VOOS_JUNTOS).map((v) => umVoo(v.fa_flight_id)));

  // 1c. Sem alerta: a página do voo (ou outra busca) pode gravar o cancelamento ou a chegada ao portão antes do
  // agendador, e o voo sai da lista acima. Avisa o que ficou pendente (sem custo na AeroAPI; a deduplicação evita
  // repetir). Só voos atualizados nas últimas 6 h, para não mandar aviso velho depois de o servidor ficar parado.
  const terminados = db.prepare(`SELECT DISTINCT v.fa_flight_id FROM VOO v JOIN INSCRICAO i ON i.fa_flight_id = v.fa_flight_id
                                 WHERE v.alert_id IS NULL AND (v.cancelado = 1 OR v.actual_in IS NOT NULL) AND v.atualizado_em >= ?`)
    .all(new Date(t - 6 * 60 * MIN).toISOString());
  for (const { fa_flight_id: fa } of terminados) {
    try { await avisarPendentes(ctx, fa, { modoEconomico: cfg.modo_economico }); } catch (e) { console.warn(`[agendador] ${fa}: ${e.message}`); }
  }

  // 2b. Viagens com conexão: avisa se a troca de avião ficou apertada ou deve ser perdida (sem custo na AeroAPI).
  try { await verificarConexoes(ctx); } catch (e) { console.warn(`[agendador] conexões: ${e.message}`); }

  // 3. R2: apagar alertas 24 h depois da chegada prevista (ou já terminados).
  for (const l of db.prepare('SELECT fa_flight_id, scheduled_in, estimated_in, cancelado, actual_in FROM VOO WHERE alert_id IS NOT NULL').all()) {
    const fimPrev = ms(l.estimated_in || l.scheduled_in);
    const venceu = Number.isFinite(fimPrev) && t >= fimPrev + 24 * 60 * MIN;
    if (!(venceu || l.cancelado || l.actual_in)) continue;
    if (!temChave) continue;
    try {
      await apagarAlertaDoVoo(ctx, l.fa_flight_id, { quem: 'agendador' });
    } catch (e) {
      console.warn(`[agendador] alerta de ${l.fa_flight_id}: ${e.message}`);
    }
  }

  // 4. Privacidade: apagar voos, inscrições e eventos 7 dias depois do pouso (ou da chegada prevista).
  const corte = new Date(t - 7 * 24 * 60 * MIN).toISOString();
  const velhos = db.prepare(`SELECT fa_flight_id FROM VOO WHERE alert_id IS NULL
                             AND COALESCE(actual_in, actual_on, estimated_in, scheduled_in, scheduled_out) < ?`).all(corte);
  for (const { fa_flight_id: fa } of velhos) {
    db.prepare('DELETE FROM EVENTO WHERE fa_flight_id = ?').run(fa);
    db.prepare('DELETE FROM ENTREGA WHERE fa_flight_id = ?').run(fa);
    db.prepare('DELETE FROM INSCRICAO WHERE fa_flight_id = ?').run(fa);
    db.prepare('DELETE FROM VOO WHERE fa_flight_id = ?').run(fa);
  }
  db.prepare('DELETE FROM EVENTO WHERE fa_flight_id IS NULL AND recebido_em < ?').run(corte);

  // 5. Arrumação: sessões e cache vencidos.
  db.prepare('DELETE FROM SESSAO WHERE expira_em < ?').run(agora.toISOString());
  db.prepare('DELETE FROM CACHE WHERE expira_em < ?').run(agora.toISOString());
  db.prepare('DELETE FROM AVISO_CONEXAO WHERE em < ?').run(corte);
  db.prepare('DELETE FROM ENTREGA WHERE criado_em < ?').run(corte);
  ctx.ultimoCiclo = ctx.agora();
  return { voos: voos.length, apagados: velhos.length };
}

/** Liga o agendador. Devolve uma função para parar. */
export function iniciarAgendador(ctx, { intervaloMs = 60_000 } = {}) {
  let rodando = false;
  const passo = async () => {
    if (rodando) return;
    rodando = true;
    try { await rodarCiclo(ctx); } catch (e) { console.warn(`[agendador] ${e.message}`); } finally { rodando = false; }
  };
  const id = setInterval(passo, intervaloMs);
  id.unref?.();
  setTimeout(passo, 5_000).unref?.();
  return () => clearInterval(id);
}
