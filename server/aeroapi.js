// Cliente da FlightAware AeroAPI v4. Ver docs/04-integracao-aeroapi.md.
// Toda chamada é registrada em CHAMADA_API com o preço da tabela, para o painel de admin.
import { tetoAtingido } from './limites.js';

export const BASE_AEROAPI = 'https://aeroapi.flightaware.com/aeroapi';

/** Preço por página (US$), da tabela da doc 04. */
export const PRECOS = {
  canonical: 0.001,
  flights: 0.005,
  rota: 0.05,
  // Partidas de um aeroporto (/airports/{id}/flights/scheduled_departures): a FlightAware não publica o preço
  // de forma clara (vimos US$ 0,005 e 0,02 por página). Fica o maior, para o painel não subestimar.
  aeroporto: 0.02,
  alerts: 0,
  alerta_entregue: 0.02,
};

/** Erro com código do contrato (docs/13-api.md). */
export class ErroAeroapi extends Error {
  /**
   * @param {'aeroapi_sem_chave'|'aeroapi_falhou'|'aeroapi_plano'|'teto_duro'|'so_convidados'} codigo
   * @param {string} mensagem
   * @param {{status?: number, corpo?: string}} [extra]
   */
  constructor(codigo, mensagem, extra = {}) {
    super(mensagem);
    this.name = 'ErroAeroapi';
    this.codigo = codigo;
    this.http = codigo === 'so_convidados' ? 403 : codigo === 'aeroapi_falhou' || codigo === 'aeroapi_plano' ? 502 : 503;
    this.statusAeroapi = extra.status ?? null;
    this.corpo = extra.corpo ?? null;
  }
}

/** A busca parou, mas o agendador ainda tem a reserva dele. */
export const MENSAGEM_TETO_BUSCA = 'A busca de voos está pausada até o mês que vem: o limite de gasto do serviço foi atingido. Os avisos dos voos que você já acompanha continuam, enquanto durar a reserva guardada para eles.';
/** Acabou tudo, inclusive a reserva. */
export const MENSAGEM_TETO_DURO = 'O serviço de voos está pausado até o mês que vem: o limite de gasto foi atingido. Os avisos dos voos que você já acompanha também podem parar; confira direto com a companhia.';

/** Tempo máximo de cada consulta. Depois dele também não começa nova tentativa: o agendador volta no minuto seguinte. */
const LIMITE_MS = 10_000;

/**
 * Resposta da AeroAPI quando o plano não inclui o recurso. O Personal não tem alertas nem `/canonical`
 * ("Alerts and Historical data are only available on Standard and Premium tiers"). Ver ADR-009.
 */
export const eRecusaDoPlano = (status, texto) => (status === 401 || status === 403) && /Standard and Premium/i.test(String(texto || ''));

export const MENSAGEM_SO_CONVIDADOS = 'A busca ao vivo está aberta só para convidados por enquanto. Os voos que já aparecem aqui continuam disponíveis.';

/**
 * Quem pode gerar consulta paga. Com AEROAPI_CONVIDADOS definida (lista de e-mails, pode ser vazia), só as contas
 * dessa lista e os admins: o plano Personal da AeroAPI é de uso pessoal, e visitante anônimo não pode gastar o
 * orçamento do mês (docs/revisao: itens 1 e 2). O agendador e as ações de admin continuam. Sem a variável, todos
 * podem (desenvolvimento e testes antigos).
 * @param {import('node:sqlite').DatabaseSync} db
 * @returns {(quem?: string) => boolean}
 */
export function criarPermissaoPaga(db, env = process.env) {
  if (env.AEROAPI_CONVIDADOS === undefined) return () => true;
  const lista = (s) => String(s || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  const permitidos = new Set([...lista(env.AEROAPI_CONVIDADOS), ...lista(env.ADMIN_EMAILS)]);
  return (quem) => {
    if (!quem || quem === 'agendador' || quem.startsWith('admin:')) return true;
    if (!quem.startsWith('u:')) return false;
    const u = db.prepare('SELECT email, bloqueado FROM USUARIO WHERE id = ?').get(quem.slice(2));
    return Boolean(u && !u.bloqueado && permitidos.has(String(u.email).toLowerCase()));
  };
}

export const MENSAGEM_SEM_CHAVE = 'A busca de voos ainda não está ligada neste servidor. Falta configurar a chave da AeroAPI.';

/** Registra uma linha de custo em CHAMADA_API. */
export function registrarChamada(db, { tipo, endpoint, paginas = 1, status = null, fa_flight_id = null, ref = null, quem = null, preco }, agora = new Date()) {
  const p = preco ?? PRECOS[tipo] ?? 0;
  db.prepare(`INSERT INTO CHAMADA_API (tipo, endpoint, preco, paginas, custo, status, fa_flight_id, ref, quem, em)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(tipo, endpoint, p, paginas, Math.round(p * paginas * 1e6) / 1e6, status, fa_flight_id, ref, quem, agora.toISOString());
}

/**
 * @param {object} op
 * @param {import('node:sqlite').DatabaseSync} op.db
 * @param {typeof fetch} [op.fetch]
 * @param {() => string} [op.chave] lê a chave a cada chamada (padrão: process.env.AEROAPI_KEY)
 * @param {(ms:number)=>Promise<void>} [op.esperar]
 * @param {number} [op.tentativas] novas tentativas em 429/5xx/rede
 * @param {() => Date} [op.agora]
 * @param {(quem?: string) => null|'busca'|'duro'} [op.teto] teto de gasto atingido para quem pede (padrão: lê CONFIG e CHAMADA_API)
 * @param {number} [op.limiteMs] tempo máximo de cada consulta
 */
export function criarAeroapi({
  db,
  fetch: buscar = globalThis.fetch,
  chave = () => process.env.AEROAPI_KEY || '',
  base = BASE_AEROAPI,
  esperar = (ms) => new Promise((r) => setTimeout(r, ms)),
  tentativas = 3,
  agora = () => new Date(),
  teto = (quem) => tetoAtingido(db, agora(), quem),
  limiteMs = LIMITE_MS,
  permitido = criarPermissaoPaga(db),
} = {}) {
  const temChave = () => Boolean(chave());
  // Plano sem alertas (Personal): descoberto na primeira recusa, vale até o servidor reiniciar.
  // AEROAPI_ALERTAS=0 força o modo sem alertas desde o início; =1 ignora a descoberta.
  let planoSemAlertas = false;
  const temAlertas = () => {
    const forcado = process.env.AEROAPI_ALERTAS;
    if (forcado === '0') return false;
    if (forcado === '1') return true;
    return !planoSemAlertas;
  };

  /**
   * @param {string} metodo
   * @param {string} caminho
   * @param {{endpoint:string, tipo:string, query?:object, corpo?:object, fa_flight_id?:string, ref?:string, quem?:string, aceitar404?:boolean}} op
   */
  async function chamar(metodo, caminho, op) {
    const k = chave();
    if (!k) throw new ErroAeroapi('aeroapi_sem_chave', MENSAGEM_SEM_CHAVE);
    // Teto de gasto: nada pago sai daqui; a busca para antes do agendador. Apagar alerta continua (é de graça e evita
    // novas entregas cobradas).
    const atingido = metodo === 'DELETE' && op.tipo === 'alerts' ? null : teto(op.quem);
    if (atingido) throw new ErroAeroapi('teto_duro', atingido === 'busca' ? MENSAGEM_TETO_BUSCA : MENSAGEM_TETO_DURO);
    // Só convidados geram consulta paga (apagar alerta continua liberado: é de graça).
    if (metodo !== 'DELETE' && !permitido(op.quem)) throw new ErroAeroapi('so_convidados', MENSAGEM_SO_CONVIDADOS);
    const url = new URL(base + caminho);
    for (const [n, v] of Object.entries(op.query || {})) if (v != null) url.searchParams.set(n, String(v));
    const endpoint = `${metodo} ${op.endpoint}`;

    const inicio = performance.now();
    const daTempo = (espera) => performance.now() - inicio + espera < limiteMs;
    let ultimoErro = null;
    for (let t = 0; t <= tentativas; t++) {
      let r, texto;
      try {
        r = await buscar(url, {
          method: metodo,
          headers: { 'x-apikey': k, accept: 'application/json', ...(op.corpo ? { 'content-type': 'application/json' } : {}) },
          body: op.corpo ? JSON.stringify(op.corpo) : undefined,
          signal: AbortSignal.timeout(limiteMs),
        });
        texto = await r.text();   // dentro do limite também: o corpo pode travar depois do cabeçalho
      } catch (e) {
        ultimoErro = new ErroAeroapi('aeroapi_falhou', e.name === 'TimeoutError' ? `A AeroAPI não respondeu em ${limiteMs / 1000} s.` : `Falha de rede na AeroAPI: ${e.message}`);
        ultimoErro.semResposta = true;
        const espera = 1000 * 2 ** t;
        if (t < tentativas && daTempo(espera)) { await esperar(espera); continue; }
        throw ultimoErro;
      }
      let json = null;
      try { json = texto ? JSON.parse(texto) : null; } catch { /* corpo não JSON */ }
      const repetir = r.status === 429 || r.status >= 500;
      const ra = Number(r.headers.get('retry-after'));
      const espera = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 1000 * 2 ** t;
      if (repetir && t < tentativas && daTempo(espera)) {
        await esperar(espera);
        continue;
      }
      const paginas = Math.max(1, Number(json?.num_pages) || 1);
      const recusa = eRecusaDoPlano(r.status, texto);
      // A AeroAPI cobra as consultas que respondem; registramos todas para o painel bater com a fatura.
      // Recusa por chave ou plano (401/403) não é cobrada: fica no painel com custo zero.
      registrarChamada(db, { tipo: op.tipo, endpoint, paginas, status: r.status, fa_flight_id: op.fa_flight_id, ref: op.ref, quem: op.quem,
        preco: r.status === 401 || r.status === 403 ? 0 : undefined }, agora());
      if (recusa) {
        if (!planoSemAlertas) console.warn('[aeroapi] o plano não inclui alertas nem /canonical: o agendador vai consultar os voos sozinho (ADR-009).');
        planoSemAlertas = true;
        throw new ErroAeroapi('aeroapi_plano', 'O plano da AeroAPI não inclui este recurso.', { status: r.status, corpo: texto.slice(0, 1000) });
      }
      if (r.status === 404 && op.aceitar404) return { status: 404, json: null, headers: r.headers };
      if (!r.ok) {
        console.warn(`[aeroapi] ${metodo} ${url.pathname} → ${r.status} ${texto.slice(0, 300)}`);
        throw new ErroAeroapi('aeroapi_falhou', `A AeroAPI respondeu ${r.status}.`, { status: r.status, corpo: texto.slice(0, 1000) });
      }
      return { status: r.status, json, headers: r.headers };
    }
    throw ultimoErro;
  }

  return {
    temChave,
    /** Se o plano tem alertas (webhook). Sem eles, o agendador consulta os voos (ADR-009). */
    temAlertas,

    /** IATA → ICAO (R6). Devolve a lista de idents canônicos. */
    async canonical(ident, { quem } = {}) {
      if (!temAlertas()) return [];   // o mesmo plano que recusa alertas recusa o /canonical
      const { json } = await chamar('GET', `/flights/${encodeURIComponent(ident)}/canonical`, {
        endpoint: '/flights/{ident}/canonical', tipo: 'canonical', query: { ident_type: 'designator' }, quem, aceitar404: true,
      });
      return (json?.idents || []).filter((i) => i.ident_type === 'designator').map((i) => i.ident);
    },

    /** Voos de um ident num intervalo (`start` inclusivo, `end` exclusivo). */
    async voosPorIdent(ident, { start, end, quem } = {}) {
      const { json } = await chamar('GET', `/flights/${encodeURIComponent(ident)}`, {
        endpoint: '/flights/{ident}', tipo: 'flights', query: { ident_type: 'designator', start, end }, quem, aceitar404: true,
      });
      return json?.flights || [];
    },

    /** Um voo pelo fa_flight_id (em desvio, a API pode devolver duas pernas; fica a mais recente). */
    async vooPorId(faFlightId, { quem } = {}) {
      const { json } = await chamar('GET', `/flights/${encodeURIComponent(faFlightId)}`, {
        endpoint: '/flights/{id}', tipo: 'flights', query: { ident_type: 'fa_flight_id' }, fa_flight_id: faFlightId, quem, aceitar404: true,
      });
      const voos = json?.flights || [];
      return voos.find((v) => v.diverted) || voos[0] || null;
    },

    /** Voos sem escala entre dois aeroportos. Devolve só os de um trecho. */
    async voosEntre(de, para, { start, end, quem, ref } = {}) {
      const { json } = await chamar('GET', `/airports/${encodeURIComponent(de)}/flights/to/${encodeURIComponent(para)}`, {
        endpoint: '/airports/{id}/flights/to/{dest_id}', tipo: 'rota', query: { start, end, connection: 'nonstop', type: 'Airline' }, quem, ref, aceitar404: true,
      });
      return (json?.flights || []).filter((f) => f.segments?.length === 1).map((f) => f.segments[0]);
    },

    /**
     * Viagens com uma escala entre dois aeroportos: [[perna1, perna2], …]. A AeroAPI não aceita data com
     * `onestop` (devolve as próximas saídas) e avisa que a lista vem de uma heurística e pode ser incompleta.
     */
    async viagensComEscala(de, para, { quem, ref } = {}) {
      const { json } = await chamar('GET', `/airports/${encodeURIComponent(de)}/flights/to/${encodeURIComponent(para)}`, {
        endpoint: '/airports/{id}/flights/to/{dest_id}', tipo: 'rota', query: { connection: 'onestop', type: 'Airline' }, quem, ref, aceitar404: true,
      });
      return (json?.flights || []).filter((f) => f.segments?.length === 2).map((f) => f.segments);
    },

    /** Próximas partidas de um aeroporto (só companhias aéreas). Cada página traz até 15 voos e é cobrada. */
    async partidas(icao, { start, end, paginas = 1, quem } = {}) {
      const { json } = await chamar('GET', `/airports/${encodeURIComponent(icao)}/flights/scheduled_departures`, {
        endpoint: '/airports/{id}/flights/scheduled_departures', tipo: 'aeroporto', query: { type: 'Airline', start, end, max_pages: paginas }, quem, ref: icao, aceitar404: true,
      });
      return json?.scheduled_departures || [];
    },

    /** Voos que já saíram de um aeroporto (só companhias aéreas). Cada página traz até 15 voos e é cobrada. */
    async saidas(icao, { start, end, paginas = 1, quem } = {}) {
      const { json } = await chamar('GET', `/airports/${encodeURIComponent(icao)}/flights/departures`, {
        endpoint: '/airports/{id}/flights/departures', tipo: 'aeroporto', query: { type: 'Airline', start, end, max_pages: paginas }, quem, ref: icao, aceitar404: true,
      });
      return json?.departures || [];
    },

    /** Cria um alerta e devolve o id (vem no cabeçalho Location: /alerts/{id}). */
    async criarAlerta(corpo, { fa_flight_id, quem } = {}) {
      const { json, headers } = await chamar('POST', '/alerts', { endpoint: '/alerts', tipo: 'alerts', corpo, fa_flight_id, quem });
      const loc = headers.get('location') || '';
      const id = Number(loc.match(/(\d+)\/?$/)?.[1] ?? json?.id);
      if (!Number.isFinite(id)) throw new ErroAeroapi('aeroapi_falhou', 'A AeroAPI criou o alerta mas não devolveu o id.');
      return id;
    },

    async apagarAlerta(id, { fa_flight_id, quem } = {}) {
      await chamar('DELETE', `/alerts/${encodeURIComponent(id)}`, { endpoint: '/alerts/{id}', tipo: 'alerts', fa_flight_id, quem, aceitar404: true });
    },
  };
}
