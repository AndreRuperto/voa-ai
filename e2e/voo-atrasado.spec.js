// Tela do voo com o caso real do G3 1010 (26/12/2026) e o "Me avisar" num navegador que não responde ao pedido de
// permissão. A API é respondida aqui, para o voo ficar parado no mesmo instante.
// CAPTURAS=<pasta> guarda as imagens.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';

const FA = 'GLO1010-1798097887-airline-365p';
const lugar = (iata, icao, nome, cidade, lat, lon) => ({ iata, icao, nome, cidade, lat, lon, fuso: 'America/Sao_Paulo' });
const voo = (sobre = {}, horarios = {}) => ({
  fa_flight_id: FA, ident: 'GLO1010', ident_iata: 'G31010', companhia: 'Gol Transportes Aéreos', aeronave: 'B738',
  origem: lugar('CGH', 'SBSP', 'Congonhas', 'São Paulo', -23.6277, -46.6546),
  destino: lugar('SDU', 'SBRJ', 'Santos Dumont', 'Rio de Janeiro', -22.9104, -43.1628),
  horarios: { saida_prevista: '2026-12-26T12:20:00Z', saida_estimada: '2026-12-26T12:20:00Z', saida_real: '2026-12-26T12:20:00Z', decolagem_real: null,
    pouso_previsto: '2026-12-26T13:10:00Z', pouso_estimado: '2026-12-26T13:10:00Z', pouso_real: null,
    chegada_prevista: '2026-12-26T13:20:00Z', chegada_estimada: '2026-12-26T13:20:00Z', chegada_real: null, ...horarios },
  estado: 'no_portao', taxiando: true, atraso_min: 52, progresso: 0,
  sem_novo_horario: { pouso_minimo: '2026-12-26T14:02:00Z', chegada_minima: '2026-12-26T14:12:00Z' },
  atualizado_em: '2026-12-26T13:22:16Z', ...sobre,
});
async function abrir(page, v) {
  await page.clock.setFixedTime(new Date('2026-12-26T13:31:00Z'));
  await page.route('**/api/voos/GLO1010*', (r) => r.fulfill({ json: v }));
  await page.goto(`/#status/${FA}`);
  await expect(page.locator('#st-cabeca .placa')).toBeVisible();
}
/** Nenhum pedaço da placa passa da borda dela (o excesso fica escondido, então scrollWidth da página não acusa). */
const cabe = (placa) => placa.evaluate((el) => { const d = el.getBoundingClientRect().right + 0.5; return [...el.querySelectorAll('.placa__estado, .placa__detalhe, .placa__local')]
  .every((x) => { const r = document.createRange(); r.selectNodeContents(x); return r.getBoundingClientRect().right <= d; }); });
const capturar = async (page, nome, info) => { if (process.env.CAPTURAS) await page.screenshot({ path: join(process.env.CAPTURAS, `${nome}-${info.project.name}.png`) }); };

test('taxiando há mais de 1 h: placa, horários e avião na origem', async ({ page }, info) => {
  await abrir(page, voo());
  const placa = page.locator('#st-cabeca .placa');
  await expect(placa).toContainText('Taxiando');
  await expect(placa).toContainText('saiu do portão às 09:20');
  await expect(placa).toContainText('+52');
  await expect(placa).not.toContainText('No portão');
  const linha = page.locator('.linha-tempo');
  await expect(linha).toContainText('depois das 11:02');
  await expect(linha).toContainText('depois das 11:12');
  await expect(linha).toContainText('Atrasado, sem novo horário');
  const barra = await page.locator('.trajeto__barra').boundingBox(), aviao = await page.locator('.trajeto__barra svg').boundingBox();
  expect(aviao.x + aviao.width / 2).toBeLessThan(barra.x + barra.width * 0.2);
  expect(await cabe(placa)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await capturar(page, 'taxiando', info);
});

test('atraso de 3 dígitos cabe na placa', async ({ page }) => {
  await abrir(page, voo({ estado: 'atrasado', taxiando: false, atraso_min: 125, sem_novo_horario: null }, { saida_real: null, saida_estimada: '2026-12-26T14:25:00Z' }));
  await expect(page.locator('#st-cabeca .placa')).toContainText('+125');
  expect(await cabe(page.locator('#st-cabeca .placa'))).toBe(true);
});

const EM_VOO = voo({ estado: 'em_voo', taxiando: false, sem_novo_horario: null, atraso_min: 0 },
  { decolagem_real: '2026-12-26T13:10:00Z', pouso_estimado: '2026-12-26T13:50:00Z', chegada_estimada: '2026-12-26T14:00:00Z' });
for (const [nome, v, globo] of [['taxiando', voo(), false], ['em-voo', EM_VOO, true]]) {
  test(`no celular, o conteúdo não aparece por baixo do cabeçalho (${nome})`, async ({ page }, info) => {
    test.skip(info.project.name !== 'celular');
    await abrir(page, v);
    const fundo = () => page.locator('.topo').evaluate((t) => { const s = getComputedStyle(t); return `${s.backgroundColor} ${s.backgroundImage}`; });
    if (globo) {
      await page.waitForSelector('body[data-globo-celular]', { timeout: 15_000 });
      expect(await fundo()).toContain('linear-gradient');   // em cima do globo, continua transparente
      await capturar(page, 'em-voo-topo', info);
    }
    await page.evaluate(() => scrollTo(0, 150));
    await expect.poll(fundo).toBe('rgb(11, 20, 38) none');
    await capturar(page, `rolado-${nome}`, info);
  });
}

test('"Me avisar" com o navegador mudo: salva, avisa e oferece ligar depois', async ({ page }) => {
  await page.addInitScript(() => {
    window.pedidos = 0;
    Object.defineProperty(Notification, 'permission', { get: () => 'default' });
    Notification.requestPermission = () => { window.pedidos++; return new Promise(() => {}); };
  });
  const v = voo(); let salvo = false;
  await page.route('**/api/config', (r) => r.fulfill({ json: { aeroapi: true, vapid_publica: 'BOMR2N8k', limites: {} } }));
  await page.route('**/api/inscricoes', (r) => {
    if (r.request().method() === 'POST') { salvo = true; return r.fulfill({ status: 201, json: { id: 'i1', voo: v } }); }
    return r.fulfill({ json: { inscricoes: salvo ? [{ id: 'i1', apelido: null, voo: v }] : [] } });
  });
  await page.clock.install({ time: new Date('2026-12-26T13:31:00Z') });
  await page.route('**/api/voos/GLO1010*', (r) => r.fulfill({ json: v }));
  await page.goto(`/#status/${FA}`);
  await page.locator('#st-avisar').click();
  await expect.poll(() => salvo).toBe(true);
  await page.clock.fastForward(31_000);
  await expect(page.locator('#toast')).toContainText('Voo salvo. Ligue as notificações');
  await expect(page.getByRole('button', { name: 'Ligar avisos' })).toBeVisible();
  expect(await page.evaluate(() => window.pedidos)).toBe(1);
});
