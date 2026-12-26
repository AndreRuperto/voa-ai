// Painel do voo sobre o globo. No desktop, só esconde e mostra. No celular, desce até sobrar uma ponta e deixa o
// globo em tela cheia: pelo botão, tocando no puxador ou arrastando (para baixo recolhe, para cima abre).
// Marcas no <body>: data-recolhido (painel embaixo) e data-globo-cheio (globo na tela toda; dura até a animação acabar).

const DURACAO = 320, CURVA = 'cubic-bezier(.2, .7, .2, 1)';
const ARRASTO_MIN = 6;      // menos que isso é toque
const ARRASTO_TROCA = 60;   // a partir daqui, soltar troca de lado

export function criarPainelCelular({ painel, puxador, barraCamera, desktop, reduzir, aoMudar = () => {} }) {
  const corpo = document.body;
  const recolhido = () => corpo.hasAttribute('data-recolhido');
  let vez = 0;

  function marcar(sim) {
    corpo.toggleAttribute('data-recolhido', sim);
    puxador.setAttribute('aria-expanded', String(!sim));
    puxador.setAttribute('aria-label', sim ? 'Mostrar detalhes do voo' : 'Ver o globo em tela cheia');
    // recolhido no celular, o conteúdo está fora da tela: sai também do teclado e do leitor de tela
    for (const tela of painel.querySelectorAll('.tela')) tela.inert = sim && !desktop.matches;
  }

  function trocar(sim) {
    if (desktop.matches) { marcar(sim); aoMudar(); return; }
    const minha = ++vez, partes = [painel, barraCamera], antes = partes.map(el => el.getBoundingClientRect().top);
    painel.style.transform = '';
    corpo.setAttribute('data-globo-cheio', '');
    marcar(sim);
    if (sim) scrollTo(0, 0);
    aoMudar();
    const fim = () => { if (minha === vez && !recolhido()) { corpo.removeAttribute('data-globo-cheio'); aoMudar(); } };
    if (reduzir) { fim(); return; }
    const andando = partes.map((el, i) => el.animate(
      [{ translate: `0 ${antes[i] - el.getBoundingClientRect().top}px` }, { translate: '0 0' }], { duration: DURACAO, easing: CURVA }));
    andando[0].onfinish = fim;
  }

  /** Volta ao painel aberto, sem animação (troca de tela, ou voo que não mostra mais o globo). */
  function abrirDireto() {
    vez++;
    painel.style.transform = '';
    marcar(false);
    corpo.removeAttribute('data-globo-cheio');
    aoMudar();
  }

  let gesto = null, ignorarClique = false;
  puxador.addEventListener('pointerdown', e => {
    if (desktop.matches || !e.isPrimary || e.button) return;
    ignorarClique = false;
    gesto = { y: e.clientY, rolagem: scrollY, moveu: false, dy: 0 };
    puxador.setPointerCapture(e.pointerId);
  });
  puxador.addEventListener('pointermove', e => {
    if (!gesto) return;
    gesto.dy = e.clientY - gesto.y;
    if (!gesto.moveu && Math.abs(gesto.dy) < ARRASTO_MIN) return;
    gesto.moveu = true;
    if (recolhido()) { painel.style.transform = `translateY(${Math.min(0, gesto.dy)}px)`; return; }
    if (gesto.dy <= 0) { painel.style.transform = ''; scrollTo(0, gesto.rolagem - gesto.dy); return; }   // para cima, rola a página
    if (!corpo.hasAttribute('data-globo-cheio')) { corpo.setAttribute('data-globo-cheio', ''); aoMudar(); }
    painel.style.transform = `translateY(${gesto.dy}px)`;
  });
  function soltar(cancelado) {
    if (!gesto) return;
    const { moveu, dy } = gesto; gesto = null;
    if (!moveu) return;
    ignorarClique = true;
    const estava = recolhido(), passou = !cancelado && (estava ? dy < -ARRASTO_TROCA : dy > ARRASTO_TROCA);
    if (passou) trocar(!estava);
    else if (estava || dy > 0) trocar(estava);
  }
  puxador.addEventListener('pointerup', () => soltar(false));
  puxador.addEventListener('pointercancel', () => soltar(true));
  puxador.addEventListener('click', () => {
    if (ignorarClique) { ignorarClique = false; return; }
    trocar(!recolhido());
  });

  return { trocar, abrirDireto, recolhido };
}
