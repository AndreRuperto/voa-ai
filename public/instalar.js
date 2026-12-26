// "Instalar no celular". Quando o navegador oferece a instalação (beforeinstallprompt: Chrome, Edge, Samsung Internet),
// o botão abre o pedido dele. Sem isso, num celular, explica o caminho pelo menu. Já instalado, o botão some.

const CHAVE = 'voaai-instalado';
const guardar = (sim) => { try { sim ? localStorage.setItem(CHAVE, '1') : localStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ } };
const guardado = () => { try { return localStorage.getItem(CHAVE) === '1'; } catch { return false; } };

/** Passo a passo para quando o navegador não oferece o pedido de instalação. */
export function comoInstalar(ua, ehIOS) {
  if (ehIOS) return 'Toque em Compartilhar e escolha Adicionar à Tela de Início.';
  if (/SamsungBrowser/.test(ua)) return 'Toque no ícone de instalar, na barra de endereço. Se ele não aparecer, abra o menu do navegador, toque em Adicionar página a e escolha Tela inicial.';
  if (/Firefox/.test(ua)) return 'Abra o menu do navegador (os três pontos) e toque em Instalar ou em Adicionar à tela inicial.';
  return 'Abra o menu do navegador (os três pontos) e toque em Instalar app ou em Adicionar à tela inicial.';
}

export function prepararInstalacao({ botoes, instalado, ehIOS, explicar, aoInstalar }) {
  let pedido = null;
  const celular = ehIOS || /Android/.test(navigator.userAgent);
  const pintar = () => { const mostrar = !instalado && (!!pedido || (celular && !guardado())); botoes.forEach(b => b.hidden = !mostrar); };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); pedido = e; guardar(false); pintar(); });
  addEventListener('appinstalled', () => { pedido = null; guardar(true); pintar(); aoInstalar(); });
  botoes.forEach(b => b.addEventListener('click', async () => {
    if (!pedido) { explicar(comoInstalar(navigator.userAgent, ehIOS)); return; }
    const p = pedido; pedido = null;      // o navegador só deixa usar cada pedido uma vez
    try { await p.prompt(); await p.userChoice; } catch { /* a pessoa fechou */ }
    pintar();
  }));
  pintar();
}
