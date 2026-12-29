// Monta o contexto (banco, AeroAPI, push) e o tratador HTTP. Separado do index.js para os testes.
import { join, dirname } from 'node:path';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from './db.js';
import { criarAeroapi } from './aeroapi.js';
import { criarEnvioWebPush } from './push.js';
import { criarVerificadorGoogle, garantirAparelho, usuarioDaSessao, ehAdmin, APARELHO_DIAS } from './contas.js';
import { criarRoteador, enviarJson, enviarErro, tratarErro, lerCookies, cookie, adicionarCookie, caminhoSeguro, servirArquivo } from './http.js';
import { registrarApi } from './rotas/api.js';
import { registrarAdmin } from './rotas/admin.js';
import { registrarWebhook } from './rotas/webhook.js';
import { criarLimitePorIp, grupoDoPedido, ipDoPedido, mensagemLimiteIp } from './limiteip.js';
import { lerConfig } from './limites.js';
import { simulacaoLigada, criarFetchSimulado } from './simulador.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {object} [op]
 * @param {import('node:sqlite').DatabaseSync} [op.db]
 * @param {typeof fetch} [op.fetch] fetch usado pela AeroAPI (injetável nos testes)
 * @param {(ms:number)=>Promise<void>} [op.esperar]
 * @param {number} [op.limiteAeroapiMs] tempo máximo de cada consulta à AeroAPI (testes)
 * @param {Function} [op.enviarPush]
 * @param {Function} [op.verificarGoogle]
 * @param {() => Date} [op.agora]
 * @param {string} [op.pastaPublica]
 */
export function criarContexto(op = {}) {
  const agora = op.agora || (() => new Date());
  const db = op.db || abrirBanco(process.env.DB_CAMINHO || join(RAIZ, 'dados', 'voa-ai.sqlite'));
  const tarefas = new Set();
  // Desenvolvimento sem chave: AeroAPI simulada (server/simulador.js). Nunca liga em produção.
  const simulada = !op.aeroapi && !op.fetch && simulacaoLigada();
  const aeroapi = op.aeroapi || (simulada
    ? criarAeroapi({ db, agora, fetch: criarFetchSimulado({ agora: () => agora().getTime() }), chave: () => 'simulada', esperar: async () => {}, teto: () => null })
    : criarAeroapi({ db, fetch: op.fetch, esperar: op.esperar, agora, limiteMs: op.limiteAeroapiMs }));
  const ctx = {
    db,
    agora,
    aeroapi,
    simulada,
    /** Para o /saude: quando o servidor subiu e quando o agendador completou a última rodada. */
    iniciadoEm: agora(),
    ultimoCiclo: null,
    /** Voo em andamento é reconsultado depois deste tempo (simulado: rápido, para ver pousar). */
    atualizarAposMs: simulada ? 30_000 : undefined,
    enviarPush: op.enviarPush || criarEnvioWebPush(),
    verificarGoogle: op.verificarGoogle || criarVerificadorGoogle(),
    pastaPublica: op.pastaPublica || join(RAIZ, 'public'),
    limiteIp: op.limiteIp || criarLimitePorIp({ agora: () => agora().getTime() }),
    /** Roda trabalho depois da resposta (ex.: webhook). */
    emSegundoPlano(fn) {
      const p = Promise.resolve().then(fn).catch((e) => console.error('[segundo plano]', e));
      tarefas.add(p);
      p.finally(() => tarefas.delete(p));
      return p;
    },
    /** Espera o trabalho em segundo plano terminar (testes e desligamento). */
    async aguardarTarefas() {
      while (tarefas.size) await Promise.all([...tarefas]);
    },
  };
  return ctx;
}

const PRECISA_CSRF = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);

/** Sem ciclo completo do agendador por este tempo, o /saude acusa: sem ele não sai aviso nenhum. */
const CICLO_PARADO_MS = 5 * 60_000;

/** GET /saude */
function saude({ ctx, res }) {
  const ok = ctx.agora() - (ctx.ultimoCiclo || ctx.iniciadoEm) <= CICLO_PARADO_MS;
  enviarJson(res, ok ? 200 : 503, { ok, ultimo_ciclo: ctx.ultimoCiclo?.toISOString() ?? null });
}

/** Tratador HTTP do Voa Aí. */
export function criarApp(ctx) {
  const r = criarRoteador();
  r.rota('GET', '/saude', saude);
  registrarWebhook(r);
  registrarApi(r);
  registrarAdmin(r);

  const seguranca = cabecalhosDeSeguranca(ctx);
  return async function tratar(req, res) {
    for (const [n, v] of seguranca) res.setHeader(n, v);
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return enviarErro(res, 400, 'invalido');
    }
    const caminho = url.pathname;
    const metodo = req.method || 'GET';
    try {
      const cookies = lerCookies(req);
      const sessaoId = cookies.sessao || null;
      const ehApi = caminho.startsWith('/api/');
      const ehAdminCaminho = caminho === '/admin' || caminho.startsWith('/admin/') || caminho.startsWith('/api/admin/');

      const usuario = usuarioDaSessao(ctx.db, sessaoId, ctx.agora());
      if (ehAdminCaminho && !ehAdmin(usuario)) return enviarErro(res, 404, 'nao_encontrado');

      if (ehApi && PRECISA_CSRF.has(metodo) && req.headers['x-requested-with'] !== 'voa-ai') {
        return enviarErro(res, 403, 'proibido', 'Falta o cabeçalho X-Requested-With: voa-ai.');
      }

      // Limite por IP antes de qualquer trabalho (admin fica de fora: já é só para ADMIN_EMAILS).
      const grupo = grupoDoPedido(metodo, caminho);
      if (grupo) {
        const max = grupo === 'consulta' ? lerConfig(ctx.db).limite_ip_consultas : undefined;
        const v = ctx.limiteIp.contar(grupo, ipDoPedido(req), max);
        if (!v.ok) {
          res.setHeader('retry-after', String(v.esperarS));
          return enviarErro(res, 429, 'muitos_pedidos', mensagemLimiteIp(v.esperarS));
        }
      }

      let quem = { aparelhoId: null, usuario };
      if (ehApi) {
        const ap = garantirAparelho(ctx.db, cookies.aparelho, ctx.agora());
        if (ap.novo) adicionarCookie(res, cookie('aparelho', ap.id, { maxAgeDias: APARELHO_DIAS, seguro: /^https:/i.test(process.env.URL_PUBLICA || '') }));
        quem = { aparelhoId: ap.id, usuario };
      }

      const achado = r.achar(metodo, caminho);
      if (achado?.fn) return await achado.fn({ ctx, req, res, url, params: achado.params, quem, sessaoId });
      if (achado?.metodos) {
        res.setHeader('allow', achado.metodos.join(', '));
        return enviarErro(res, 405, 'invalido', 'Método não permitido.');
      }
      if (ehApi || caminho.startsWith('/webhook/')) return enviarErro(res, 404, 'nao_encontrado');
      if (metodo !== 'GET' && metodo !== 'HEAD') return enviarErro(res, 405, 'invalido', 'Método não permitido.');

      // Estáticos (public/) e o painel (public/admin/, já liberado acima só para admin).
      const raiz = ctx.pastaPublica;
      if (caminho === '/admin') { res.writeHead(301, { location: '/admin/' }); return res.end(); }
      if (/^\/v\/[^/]+\/?$/.test(caminho)) {
        if (servirArquivo(req, res, join(raiz, 'index.html'))) return;
        return enviarErro(res, 404, 'nao_encontrado');
      }
      const arquivo = caminhoSeguro(raiz, caminho);
      if (arquivo && servirArquivo(req, res, arquivo)) return;
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Não encontrado');
    } catch (e) {
      tratarErro(res, e);
    }
  };
}

/** Hashes dos <script> inline (só o importmap) do index.html, para a CSP sem 'unsafe-inline'. O navegador troca CRLF por LF antes do hash. */
function hashesInline(pastaPublica) {
  try {
    const html = readFileSync(join(pastaPublica, 'index.html'), 'utf8');
    return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
      .map((m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')}'`);
  } catch {
    return [];
  }
}

/**
 * Cabeçalhos de segurança (docs/revisao: item 5), como no Truco: CSP estrita (scripts só do site, do jsdelivr,
 * do login do Google e o importmap pelo hash), sem embutir em outro site, HSTS quando o site é https.
 * Estilos inline continuam permitidos (o HTML usa style=, e isso não executa código).
 */
export function cabecalhosDeSeguranca(ctx) {
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${hashesInline(ctx.pastaPublica).join(' ')} https://cdn.jsdelivr.net https://accounts.google.com/gsi/client`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://*.googleusercontent.com",
    "connect-src 'self' https://cdn.jsdelivr.net https://accounts.google.com/gsi/",
    'frame-src https://accounts.google.com/gsi/',
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  const lista = [
    ['content-security-policy', csp],
    ['x-content-type-options', 'nosniff'],
    ['referrer-policy', 'strict-origin-when-cross-origin'],
    ['x-frame-options', 'DENY'],
    ['permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()'],
    // O popup do login com Google precisa falar com a janela que o abriu.
    ['cross-origin-opener-policy', 'same-origin-allow-popups'],
  ];
  if (/^https:/i.test(process.env.URL_PUBLICA || '')) lista.push(['strict-transport-security', 'max-age=31536000; includeSubDomains']);
  return lista;
}
