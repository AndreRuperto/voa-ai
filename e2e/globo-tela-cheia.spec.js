// Celular: painel do voo que desce e deixa o globo em tela cheia, e o botão "Instalar no celular".
// CAPTURAS=<pasta> guarda as imagens.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';

const FA = 'GLO1010-1798097887-airline-365p';
const lugar = (iata, nome, cidade, uf, lat, lon) => ({ iata, uf, icao: 'SB' + iata, nome, cidade, lat, lon, fuso: 'America/Sao_Paulo' });
const VOO = {
  fa_flight_id: FA, ident: 'GLO1010', ident_iata: 'G31010', companhia: 'Gol Transportes Aéreos', aeronave: 'B738',
  origem: lugar('CGH', 'Congonhas', 'São Paulo', 'SP', -23.6277, -46.6546), destino: lugar('SDU', 'Santos Dumont', 'Rio de Janeiro', 'RJ', -22.9104, -43.1628),
  horarios: { saida_prevista: '2026-12-26T12:20:00Z', saida_estimada: '2026-12-26T12:20:00Z', saida_real: '2026-12-26T12:20:00Z', decolagem_real: '2026-12-26T13:36:28Z',
    pouso_previsto: '2026-12-26T13:10:00Z', pouso_estimado: '2026-12-26T14:16:28Z', pouso_real: null,
    chegada_prevista: '2026-12-26T13:20:00Z', chegada_estimada: '2026-12-26T14:26:28Z', chegada_real: null },
  estado: 'em_voo', taxiando: false, atraso_min: 66, progresso: .6, sem_novo_horario: null, atualizado_em: '2026-12-26T14:01:00Z',
};
const capturar = async (page, nome) => { if (process.env.CAPTURAS) await page.screenshot({ path: join(process.env.CAPTURAS, `${nome}.png`) }); };
const topoDoPainel = (page) => page.locator('#painel').evaluate((p) => p.getBoundingClientRect().top);
const alturaDoGlobo = (page) => page.locator('#globo').evaluate((c) => c.clientHeight);
const altura = 740;

async function abrirVoo(page) {
  await page.clock.setFixedTime(new Date('2026-12-26T14:02:00Z'));
  await page.route('**/api/voos/GLO1010*', (r) => r.fulfill({ json: VOO }));
  await page.goto(`/#status/${FA}`);
  await page.waitForSelector('body[data-globo-celular]', { timeout: 15_000 });
}
async function arrastar(page, dy) {
  const b = await page.locator('.puxador__barra').boundingBox(), x = b.x + b.width / 2, y = b.y + 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x, y + dy / 2, { steps: 4 }); await page.mouse.move(x, y + dy, { steps: 4 });
  await page.mouse.up();
}
const esperarRecolhido = async (page) => {
  await expect.poll(() => topoDoPainel(page)).toBeCloseTo(altura - 92, 0);
  expect(await alturaDoGlobo(page)).toBe(altura);
};
const esperarAberto = async (page) => {
  await expect.poll(() => alturaDoGlobo(page)).toBeLessThan(altura / 2);
  await expect.poll(() => topoDoPainel(page)).toBeLessThan(altura / 2);
};

test.describe('globo em tela cheia', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'celular'));

  test('o botão desce o painel, sobra a ponta e o toque traz de volta', async ({ page }) => {
    await abrirVoo(page);
    const trajeto = page.locator('.trajeto');
    await expect(trajeto).toContainText('São Paulo, SP');
    await expect(trajeto).toContainText('Rio de Janeiro, RJ');
    expect(await trajeto.evaluate((t) => t.scrollWidth <= t.clientWidth)).toBe(true);
    expect((await page.locator('.trajeto__barra').boundingBox()).width).toBeGreaterThan(60);
    await capturar(page, 'aberto');
    await page.getByRole('button', { name: 'Esconder detalhes e ver só o globo' }).click();
    await esperarRecolhido(page);
    await expect(page.locator('#puxador-resumo')).toContainText('Em voo, chega 11:16');
    await expect(page.locator('#puxador')).toBeFocused();
    // a barra da câmera fica inteira acima da ponta, e o conteúdo escondido sai do teclado
    const cam = await page.locator('.camera').boundingBox();
    expect(cam.y + cam.height).toBeLessThan(altura - 92);
    expect(await page.locator('.tela.ativa').evaluate((t) => t.inert)).toBe(true);
    const r = await page.locator('#puxador-resumo').boundingBox();
    expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(360);
    // na ponta aparece só o resumo, sem um pedaço da linha de baixo
    expect(await page.locator('.tela.ativa').evaluate((t) => t.getBoundingClientRect().top)).toBeGreaterThanOrEqual(altura);
    if (process.env.CAPTURAS) { await page.waitForTimeout(1500); await capturar(page, 'recolhido'); }
    await page.locator('#puxador').click();
    await esperarAberto(page);
    expect(await page.locator('.tela.ativa').evaluate((t) => t.inert)).toBe(false);
  });

  test('arrastar para baixo recolhe, para cima abre, e arrasto curto volta ao lugar', async ({ page }) => {
    await abrirVoo(page);
    await arrastar(page, 30);
    await esperarAberto(page);
    await expect(page.locator('body')).not.toHaveAttribute('data-recolhido', '');
    await arrastar(page, 200);
    await esperarRecolhido(page);
    await arrastar(page, -30);
    await esperarRecolhido(page);
    await arrastar(page, -200);
    await esperarAberto(page);
  });

  test('trocar de tela com o globo cheio não deixa o painel preso', async ({ page }) => {
    await abrirVoo(page);
    await page.locator('#puxador').click();
    await esperarRecolhido(page);
    await page.locator('.topo a[href="#meus-voos"]').click();
    await expect(page.locator('#t-meus')).toBeVisible();
    await expect(page.locator('body')).not.toHaveAttribute('data-recolhido', '');
    await expect(page.locator('#puxador')).toBeHidden();
    expect(await page.locator('.tela.ativa').evaluate((t) => t.inert)).toBe(false);
  });
});

test('desktop: esconder e mostrar o painel continua igual', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop');
  await page.route('**/api/voos/GLO1010*', (r) => r.fulfill({ json: VOO }));
  await page.goto(`/#status/${FA}`);
  await page.getByRole('button', { name: 'Esconder detalhes e ver só o globo' }).click({ timeout: 15_000 });
  await expect(page.locator('#painel')).toBeHidden();
  await page.getByRole('button', { name: 'Mostrar detalhes do voo' }).click();
  await expect(page.locator('#st-cabeca .placa')).toBeVisible();
});

test('instalar: abre o pedido do navegador e some depois de instalado', async ({ page }) => {
  await page.goto('/');
  const botao = page.locator('.tela.ativa [data-instalar]');
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = async () => { window.pediu = (window.pediu || 0) + 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted' });
    dispatchEvent(e);
  });
  await expect(botao).toBeVisible();
  await capturar(page, `instalar-${test.info().project.name}`);
  await botao.click();
  expect(await page.evaluate(() => window.pediu)).toBe(1);
  await page.evaluate(() => dispatchEvent(new Event('appinstalled')));
  await expect(botao).toBeHidden();
  await page.reload();
  await expect(botao).toBeHidden();
});

test('instalar: sem o pedido do navegador, o celular explica o caminho e o desktop não mostra o botão', async ({ page }, info) => {
  await page.addInitScript(() => addEventListener('beforeinstallprompt', (e) => e.stopImmediatePropagation()));
  await page.goto('/');
  const botao = page.locator('.tela.ativa [data-instalar]');
  if (info.project.name === 'desktop') { await expect(botao).toBeHidden(); return; }
  await botao.click();
  await expect(page.locator('#folha')).toContainText('Instalar app');
  await expect(page.locator('#folha-sim')).toBeHidden();
  await page.getByRole('button', { name: 'Entendi' }).click();
  await expect(page.locator('#folha')).toBeHidden();
});
