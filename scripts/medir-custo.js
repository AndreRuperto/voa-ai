// Mede quantas consultas pagas o agendador faz por voo no plano sem alertas (ADR 009) e grava o JSON bruto em
// docs/measurements/. Os números de custo dos docs saem daqui, não de contas à mão.
//
//   node scripts/medir-custo.js
//
// Simula, minuto a minuto, o laço do agendador (server/agendador.js) sobre a linha do tempo de um voo: os marcos de
// 3 h, 1 h e 15 min antes da saída, a consulta por fase (`intervaloDeConsulta`, importada do código real) e a rede
// de segurança 30 min depois da chegada estimada. Cada consulta traz o estado do voo naquele minuto. Ninguém abre a
// página do voo durante a simulação (abrir a página só reduz o número de consultas do agendador).
// Não chama a AeroAPI e não lê o banco.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { intervaloDeConsulta } from '../server/agendador.js';
import { PRECOS } from '../server/aeroapi.js';

const MIN = 60_000;
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const MARCOS_ANTES = [180, 60, 15]; // minutos antes da saída (MARCOS_ANTES do agendador)

/** Cenários: minutos relativos à saída prevista (0). `inscricao` é quando a pessoa começa a acompanhar. */
const CENARIOS = [
  { nome: 'voo de 2 h no horário', inscricao: -240, duracao: 120, atraso: 0, taxi: 15, portao: 10 },
  { nome: 'voo de 12 h no horário', inscricao: -240, duracao: 720, atraso: 0, taxi: 15, portao: 10 },
  { nome: 'voo de 2 h com 3 h de atraso', inscricao: -240, duracao: 120, atraso: 180, taxi: 15, portao: 10 },
  { nome: 'voo de 40 min com 2 h de taxi sem novo horário', inscricao: -240, duracao: 40, atraso: 0, taxi: 10, taxiReal: 120, portao: 10 },
  { nome: 'voo de 2 h, inscrição com o avião no ar', inscricao: 60, duracao: 120, atraso: 0, taxi: 15, portao: 10 },
  { nome: 'voo de 2 h no horário, modo econômico', inscricao: -240, duracao: 120, atraso: 0, taxi: 15, portao: 10, modoEconomico: true },
  { nome: 'voo de 2 h cancelado 2 h antes', inscricao: -240, duracao: 120, atraso: 0, taxi: 15, portao: 10, cancelaEm: -120 },
];

const iso = (t) => new Date(t).toISOString();

/** O que a AeroAPI responderia no instante t para o cenário. */
function estadoReal(c, base, t) {
  const prevSaida = base, prevChegada = base + c.duracao * MIN;
  const saida = base + c.atraso * MIN, decolou = saida + c.taxi * MIN;
  const pousou = decolou + c.duracao * MIN, portao = pousou + c.portao * MIN;
  const d = {
    scheduled_out: iso(prevSaida), scheduled_off: iso(prevSaida + c.taxi * MIN),
    scheduled_on: iso(prevChegada + c.taxi * MIN), scheduled_in: iso(prevChegada + (c.taxi + c.portao) * MIN),
    estimated_out: iso(saida), estimated_off: iso(decolou), estimated_on: iso(pousou), estimated_in: iso(portao),
  };
  if (c.cancelaEm != null && t >= base + c.cancelaEm * MIN) return { ...d, cancelled: true };
  if (c.taxiReal) {                       // saiu do portão, mas a estimativa não muda até decolar (G3 1010, 26/12/2026)
    const off = saida + c.taxiReal * MIN, on = off + c.duracao * MIN;
    if (t >= saida) d.actual_out = iso(saida);
    if (t >= off) Object.assign(d, { actual_off: iso(off), estimated_on: iso(on), estimated_in: iso(on + c.portao * MIN) });
    if (t >= on) d.actual_on = iso(on);
    if (t >= on + c.portao * MIN) d.actual_in = iso(on + c.portao * MIN);
    return d;
  }
  if (t >= decolou) d.actual_off = iso(decolou);
  if (t >= pousou) d.actual_on = iso(pousou);
  if (t >= portao) d.actual_in = iso(portao);
  return d;
}

function simular(c) {
  const base = Date.UTC(2026, 11, 1, 12, 0);
  const inicio = base + c.inscricao * MIN;
  let d = estadoReal(c, base, inicio); // a inscrição consulta o voo uma vez
  let atualizado = inicio;
  const consultas = [{ minuto: c.inscricao, motivo: 'inscrição' }];
  const feitos = new Set();
  const consultar = (t, motivo) => {
    d = estadoReal(c, base, t);
    atualizado = t;
    consultas.push({ minuto: Math.round((t - base) / MIN), motivo });
  };
  for (let t = inicio + MIN; t <= base + 48 * 60 * MIN; t += MIN) {
    if (d.cancelled || d.actual_in) break; // o agendador só olha voos não cancelados e sem chegada ao portão
    const saida = Date.parse(d.scheduled_out);
    if (!d.actual_off && t < saida + 30 * MIN) {
      const vencidos = MARCOS_ANTES.filter((m) => t >= saida - m * MIN && !feitos.has(m));
      if (vencidos.length) { vencidos.forEach((m) => feitos.add(m)); consultar(t, `marco ${vencidos.at(-1)} min`); }
    }
    const iv = intervaloDeConsulta(d, t, { modoEconomico: Boolean(c.modoEconomico) });
    if (iv != null && t - atualizado >= iv * MIN) consultar(t, `fase (${iv} min)`);
    const fim = Date.parse(d.estimated_in || d.scheduled_in);
    if (!d.actual_on && !feitos.has('rede') && t >= fim + 30 * MIN) { feitos.add('rede'); consultar(t, 'rede de segurança'); }
  }
  return {
    cenario: c.nome,
    parametros: c,
    consultas: consultas.length,
    custo_usd: Number((consultas.length * PRECOS.flights).toFixed(3)),
    linha_do_tempo: consultas,
  };
}

function commit() {
  try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: RAIZ, encoding: 'utf8' }).trim(); } catch { return null; }
}

const resultados = CENARIOS.map(simular);
const dados = {
  medido_em: new Date().toISOString().slice(0, 19) + 'Z',
  commit_local: commit(),
  metodo: 'simulação minuto a minuto do laço do agendador com intervaloDeConsulta do código; sem AeroAPI, sem banco; ninguém abre a página do voo',
  preco_por_consulta_usd: PRECOS.flights,
  credito_mensal_usd: 5,
  resultados,
};
const pasta = join(RAIZ, 'docs', 'measurements');
mkdirSync(pasta, { recursive: true });
const arquivo = join(pasta, `${dados.medido_em.slice(0, 10)}-custo-por-voo.json`);
writeFileSync(arquivo, JSON.stringify(dados, null, 2) + '\n');

console.log(arquivo.slice(RAIZ.length + 1));
console.log('| Cenário | Consultas | Custo (US$) | Voos no crédito de US$ 5 |');
console.log('|---|---|---|---|');
for (const r of resultados) {
  console.log(`| ${r.cenario} | ${r.consultas} | ${r.custo_usd.toFixed(3).replace('.', ',')} | ${Math.floor(5 / r.custo_usd)} |`);
}
