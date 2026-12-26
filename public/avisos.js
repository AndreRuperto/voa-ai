/* Voa Aí · esperas com limite para ligar os avisos.
   O navegador pode nunca responder ao pedido de permissão ou à assinatura do push. Sem limite, a tela fica parada
   com o voo já salvo e os avisos desligados. Sem dependências, para rodar no navegador e no node --test. */

export const LIMITE_PERMISSAO_MS = 30_000;
export const LIMITE_PUSH_MS = 15_000;

/** A promessa, ou um erro se ela passar do limite. */
export function comLimite(promessa, ms) {
  let id;
  const limite = new Promise((_, rejeitar) => { id = setTimeout(() => rejeitar(new Error('demorou demais')), ms); });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(id));
}

/**
 * Pede a permissão uma vez e espera a decisão. Chamar direto no toque: o navegador exige um gesto da pessoa.
 * Além da resposta do pedido, olha a permissão de tempos em tempos, para quando ela muda e a resposta não vem.
 * @param {{pedir: () => Promise<string>, ler: () => string, limiteMs?: number, passoMs?: number}} op
 * @returns {Promise<string>} 'granted', 'denied' ou 'default' (ninguém respondeu)
 */
export async function esperarPermissao({ pedir, ler, limiteMs = LIMITE_PERMISSAO_MS, passoMs = 400 }) {
  if (ler() !== 'default') return ler();
  let id;
  const mudou = new Promise((ok) => { id = setInterval(() => { if (ler() !== 'default') ok(ler()); }, passoMs); });
  const resposta = Promise.resolve(pedir()).then((p) => p || ler());
  try { return await comLimite(Promise.race([resposta, mudou]), limiteMs); } catch { return ler(); } finally { clearInterval(id); }
}
