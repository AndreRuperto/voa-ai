/* Voa Aí · demonstração (#demo): um voo inventado, do portão ao portão, em cerca de 1 min.
   Só dados e conta de tempo: nada aqui fala com o servidor nem guarda coisa alguma. Quem desenha é o app.js, na mesma
   tela do voo de verdade. test/demo.test.js confere cada etapa com o cálculo do servidor (mapearVoo). */
import { montarMensagem } from './mensagens.js';

export const APELIDO = 'Ana';

const ORIGEM = { iata: 'GRU', icao: 'SBGR', nome: 'Guarulhos', cidade: 'São Paulo', uf: 'SP', lat: -23.4313, lon: -46.47, fuso: 'America/Sao_Paulo' };
const DESTINO = { iata: 'LIS', icao: 'LPPT', nome: 'Lisboa', cidade: 'Lisboa', uf: null, lat: 38.7813, lon: -9.1359, fuso: 'Europe/Lisbon' };

// Uma noite qualquer: a tela só mostra horas. Tudo em UTC (em junho, Lisboa está 1 h à frente).
const dia = (hm) => `2026-06-15T${hm}:00Z`, seguinte = (hm) => `2026-06-16T${hm}:00Z`;
const PREVISTO = { saida_prevista: dia('20:00'), saida_estimada: dia('20:00'), saida_real: null, decolagem_real: null,
  pouso_previsto: seguinte('06:00'), pouso_estimado: seguinte('06:00'), pouso_real: null,
  chegada_prevista: seguinte('06:10'), chegada_estimada: seguinte('06:10'), chegada_real: null };
const ADIADO = { ...PREVISTO, saida_estimada: dia('20:25'), pouso_estimado: seguinte('06:25'), chegada_estimada: seguinte('06:35') };
const FORA_DO_PORTAO = { ...ADIADO, saida_real: dia('20:26') };
const NO_AR = { ...FORA_DO_PORTAO, decolagem_real: dia('20:41'), pouso_estimado: seguinte('06:24'), chegada_estimada: seguinte('06:34') };
const NO_CHAO = { ...NO_AR, pouso_estimado: seguinte('06:22'), pouso_real: seguinte('06:22'), chegada_estimada: seguinte('06:33') };
const NO_PORTAO = { ...NO_CHAO, chegada_real: seguinte('06:33') };

/** `de` e `ate`: a hora do voo no começo e no fim da etapa. `evento`: o aviso que chega no começo dela, se houver. */
export const ETAPAS = [
  { nome: 'No portão', duracao: 6000, de: dia('19:45'), ate: dia('19:50'), estado: 'no_portao', horarios: PREVISTO },
  { nome: 'Atraso de 25 min', duracao: 9000, de: dia('19:52'), ate: dia('20:15'), estado: 'atrasado', horarios: ADIADO, evento: 'atraso' },
  { nome: 'Taxiando', duracao: 6000, de: dia('20:27'), ate: dia('20:36'), estado: 'atrasado', taxiando: true, horarios: FORA_DO_PORTAO },
  { nome: 'Decolou', duracao: 16000, de: dia('20:42'), ate: seguinte('05:20'), estado: 'em_voo', horarios: NO_AR, evento: 'off' },
  { nome: 'Está chegando', duracao: 9000, de: seguinte('05:44'), ate: seguinte('06:15'), estado: 'em_voo', horarios: NO_AR, evento: 'minutes_out' },
  { nome: 'Pousou', duracao: 7000, de: seguinte('06:23'), ate: seguinte('06:30'), estado: 'pousou', horarios: NO_CHAO, evento: 'on' },
  { nome: 'Chegou ao portão', duracao: 7000, de: seguinte('06:34'), ate: seguinte('06:35'), estado: 'no_portao_destino', horarios: NO_PORTAO, evento: 'in' },
];
export const DURACAO_TOTAL = ETAPAS.reduce((s, e) => s + e.duracao, 0);
/** Em que instante (ms) da demonstração a etapa `i` começa. */
export const inicioDaEtapa = (i) => ETAPAS.slice(0, i).reduce((s, e) => s + e.duracao, 0);

/** O voo da etapa, no formato que a API devolve (docs/13-api.md). */
function vooDa(e) {
  return {
    fa_flight_id: 'exemplo', ident: 'DEMO1', ident_iata: 'DEMO1', companhia: 'Companhia de exemplo', aeronave: 'A339',
    origem: ORIGEM, destino: DESTINO, horarios: e.horarios, estado: e.estado, taxiando: !!e.taxiando,
    sem_novo_horario: null, sem_hora_do_portao: false,
    atraso_min: (Date.parse(e.horarios.chegada_estimada) - Date.parse(e.horarios.chegada_prevista)) / 60_000,
  };
}
const avisoDa = (e) => (e.evento ? { quando: e.de, corpo: montarMensagem(e.evento, vooDa(e), { apelido: APELIDO, agora: new Date(e.de) }).corpo } : null);

/** Os avisos que já chegaram até a etapa `i`, do mais antigo ao mais novo. */
export const avisosAte = (i) => ETAPAS.slice(0, i + 1).map(avisoDa).filter(Boolean);

/** O que mostrar depois de `ms` de demonstração. */
export function momento(ms) {
  const t = Math.min(Math.max(0, ms), DURACAO_TOTAL);
  let indice = 0, naEtapa = t;
  while (indice < ETAPAS.length - 1 && naEtapa >= ETAPAS[indice].duracao) naEtapa -= ETAPAS[indice++].duracao;
  const e = ETAPAS[indice], de = Date.parse(e.de);
  const agora = new Date(de + (Date.parse(e.ate) - de) * naEtapa / e.duracao);
  return { indice, nome: e.nome, naEtapa, fim: t >= DURACAO_TOTAL, agora, voo: vooDa(e), aviso: avisoDa(e) };
}
