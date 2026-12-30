// Demonstração (#demo): voo de exemplo do começo ao fim, só no navegador. CAPTURAS=<pasta> guarda as imagens.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';

const capturar = async (page, nome, info) => { if (process.env.CAPTURAS) await page.screenshot({ path: join(process.env.CAPTURAS, `demo-${nome}-${info.project.name}.png`) }); };
/** Tudo o que a página pede ao servidor do app fora dos arquivos estáticos. */
function espiar(page) {
  const pedidos = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (/^\/(api|webhook)\//.test(u.pathname)) pedidos.push(`${r.method()} ${u.pathname}`); });
  return pedidos;
}
/** Com o relógio acelerado, desenhar o globo quadro a quadro trava a página: aqui o painel roda sem ele. */
const semGlobo = (page) => page.route('**/globo.js', (r) => r.abort());
const etapa = (page) => page.locator('#demo-etapa');
/** Os botões cabem na barra, e ela não muda de altura entre as etapas. */
const medirBarra = (page) => page.locator('.demo-barra').evaluate((b) => {
  const limite = b.getBoundingClientRect().right - parseFloat(getComputedStyle(b).paddingRight) + 0.5;
  const sobra = [...b.querySelectorAll('.botao, #demo-etapa')].filter((x) => x.getBoundingClientRect().right > limite || x.scrollWidth > x.clientWidth + 1);
  return { passam: sobra.map((x) => `${x.id} ${x.getBoundingClientRect().right} > ${limite}, ${x.scrollWidth}/${x.clientWidth}`), altura: Math.round(b.offsetHeight) };
});
const proxima = (page) => page.getByRole('button', { name: 'Próxima etapa' });

test('link direto: roda sozinha do começo ao fim, sem nenhuma chamada à API nem cookie', async ({ page, context }) => {
  const pedidos = espiar(page);
  await semGlobo(page);
  await page.clock.install();
  await page.goto('/#demo');
  await expect(page.getByText('Exemplo: este voo não existe')).toBeVisible();
  await expect(etapa(page)).toHaveText('1 de 7 · No portão');
  await expect(page.locator('#st-cabeca .placa')).toContainText('No portão');
  await page.clock.runFor(70_000);
  await expect(etapa(page)).toHaveText('7 de 7 · Chegou ao portão');
  await expect(page.locator('#st-cabeca .placa')).toContainText('Chegou');
  await expect(page.locator('#st-avisos li')).toHaveCount(5);
  await expect(page.getByText('Exemplo: este voo não existe')).toBeVisible();
  expect(pedidos).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test('etapa por etapa: placa e aviso na tela, sem pedir permissão', async ({ page }, info) => {
  await page.addInitScript(() => { window.pedidos = 0; Notification.requestPermission = () => { window.pedidos++; return Promise.resolve('denied'); }; });
  await page.goto('/');
  await page.getByRole('link', { name: 'Ver um voo de exemplo' }).click();
  await expect(page).toHaveURL(/#demo$/);
  await page.getByRole('button', { name: 'Pausar' }).click();
  await expect(page.getByRole('heading', { name: 'Ana' })).toBeVisible();
  await page.waitForTimeout(1500);
  await capturar(page, '1', info);
  const push = page.locator('#demo-push');
  await expect(push).toBeHidden();
  const passos = [
    ['Atrasado', 'está atrasado 25 min. Nova chegada: 07:25'], ['Taxiando', null], ['Em voo', 'decolou de São Paulo'],
    ['Em voo', 'pousa em cerca de 40 min em Lisboa. Hora de sair!'], ['Pousou', 'pousou em Lisboa às 07:22'], ['Chegou', 'A Ana chegou ao portão'],
  ];
  const { altura } = await medirBarra(page);
  for (const [i, [placa, aviso]] of passos.entries()) {
    await proxima(page).click();
    await expect(etapa(page)).toContainText(`${i + 2} de 7`);
    await expect(page.locator('#st-cabeca .placa')).toContainText(placa);
    if (aviso) await expect(push).toContainText(aviso); else await expect(push).toBeHidden();
    await expect(page.getByText('Exemplo: este voo não existe')).toBeVisible();
    expect(await medirBarra(page)).toEqual({ passam: [], altura });
    await page.waitForTimeout(process.env.CAPTURAS ? 1500 : 0);
    await capturar(page, String(i + 2), info);
  }
  expect(await page.evaluate(() => window.pedidos)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('pausar segura a etapa, continuar segue e recomeçar volta ao portão', async ({ page }) => {
  await semGlobo(page);
  await page.clock.install();
  await page.goto('/#demo');
  await page.getByRole('button', { name: 'Pausar' }).click();
  await page.clock.runFor(30_000);
  await expect(etapa(page)).toContainText('1 de 7');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.clock.runFor(10_000);
  await expect(etapa(page)).toContainText('2 de 7');
  await page.getByRole('button', { name: 'Recomeçar' }).click();
  await expect(etapa(page)).toContainText('1 de 7');
  await expect(page.locator('#st-avisos li')).toHaveCount(0);
});

test('com "reduzir movimento", recomeçar não faz a demonstração andar sozinha', async ({ page }) => {
  await semGlobo(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.goto('/#demo');
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeVisible();
  await proxima(page).click();
  await page.getByRole('button', { name: 'Recomeçar' }).click();
  await page.clock.runFor(30_000);
  await expect(etapa(page)).toContainText('1 de 7');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.clock.runFor(10_000);
  await expect(etapa(page)).toContainText('2 de 7');
  // quem escolheu "Continuar" segue andando depois de recomeçar
  await page.getByRole('button', { name: 'Recomeçar' }).click();
  await page.clock.runFor(10_000);
  await expect(etapa(page)).toContainText('2 de 7');
});

test('foco em "Pausar" vai para o link do fim quando a última etapa chega sozinha', async ({ page }) => {
  await semGlobo(page);
  await page.clock.install();
  await page.goto('/#demo');
  await page.getByRole('button', { name: 'Pausar' }).focus();
  await page.clock.runFor(70_000);
  await expect(etapa(page)).toContainText('7 de 7');
  await expect(page.locator('#demo-real')).toBeFocused();
});

test('capturas do início e do meio do voo', async ({ page }, info) => {
  test.skip(!process.env.CAPTURAS);
  await page.goto('/');
  await page.waitForTimeout(1500);
  await capturar(page, 'inicio', info);
  await page.goto('/#demo');
  await page.waitForTimeout(1500);
  for (let i = 0; i < 3; i++) await proxima(page).click();
  await page.waitForTimeout(9000);
  await capturar(page, 'meio', info);
  await page.evaluate(() => { scrollTo(0, document.body.scrollHeight); const p = document.querySelector('#painel'); p.scrollTop = p.scrollHeight; });
  await page.waitForTimeout(300);
  await capturar(page, 'avisos', info);
});

test('no fim, leva para um voo de verdade e o app carrega normalmente', async ({ page }) => {
  const pedidos = espiar(page);
  await page.goto('/#demo');
  for (let i = 0; i < 6; i++) await proxima(page).click();
  await page.locator('.demo-barra').getByRole('link', { name: 'Acompanhar um voo de verdade' }).click({ timeout: 15_000 });
  await expect(page.getByLabel('Número do voo')).toBeVisible();
  await expect(page.locator('.demo-barra')).toBeHidden();
  await expect(page.locator('#demo-push')).toBeHidden();
  await expect.poll(() => pedidos).toContain('GET /api/config');
});

test('a barra da demonstração não cobre o fim do conteúdo', async ({ page }) => {
  await page.goto('/#demo');
  await page.getByRole('button', { name: 'Pausar' }).click();
  const link = page.locator('#st-acoes a');
  await link.scrollIntoViewIfNeeded();
  await page.evaluate(() => { scrollTo(0, document.body.scrollHeight); const p = document.querySelector('#painel'); p.scrollTop = p.scrollHeight; });
  const a = await link.boundingBox(), b = await page.locator('.demo-barra').boundingBox();
  expect(a.y + a.height).toBeLessThanOrEqual(b.y);
});
