// Busca de um voo que ainda não abriu, e o voo que pousou sem hora do portão (G3 1010, 26/12/2026).
// A API é respondida aqui. CAPTURAS=<pasta> guarda as imagens.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';

const capturar = async (page, nome, info) => { if (process.env.CAPTURAS) await page.screenshot({ path: join(process.env.CAPTURAS, `${nome}-${info.project.name}.png`) }); };
const cabe = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('27/12 às 9h, voo de 29/12: diz quando buscar, no início e na confirmação', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
  let pedido;
  await page.route('**/api/voos/buscar*', (r) => { pedido = new URL(r.request().url()); return r.fulfill({ json: { voos: [], cedo: { ate: '2026-12-29T12:00:00.000Z', dia_todo_em: '2026-12-28T03:00:00.000Z' } } }); });
  await page.route('**/api/config', (r) => r.fulfill({ json: { aeroapi: true, limites: {} } }));
  await page.goto('/');
  await page.locator('#ident').fill('G3 1010');
  await page.locator('input[name="data"][value="2026-12-29"]').check({ force: true });
  await page.locator('#acompanhar').click();
  const erro = page.locator('#ident-erro');
  await expect(erro).toContainText('Ainda é cedo: o voo G31010 só aparece 48 h antes da saída');
  await expect(erro).toContainText('A partir de 28 dez, 00:00, dá para buscar o dia todo');
  await expect(erro).not.toContainText('Não achamos');
  expect(pedido.searchParams.get('fuso')).toBe('America/Sao_Paulo');
  expect(await cabe(page)).toBe(true);
  await capturar(page, 'cedo-inicio', info);
  await page.goto('/#confirmacao/G31010/2026-12-29');
  await expect(page.locator('#conf-estado')).toContainText('Ainda é cedo para esse voo');
  await capturar(page, 'cedo-confirmacao', info);
});

test('busca por rota de 29/12: diz quando buscar em vez de "Nada nesse dia"', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
  let pedido;
  await page.route('**/api/rotas/buscar*', (r) => { pedido = new URL(r.request().url()); return r.fulfill({ json: { pares: [{ de: 'LIS', para: 'GRU', cache: false, voos: [] }], cedo: { ate: '2026-12-29T12:00:00.000Z', dia_todo_em: '2026-12-28T03:00:00.000Z' } } }); });
  await page.route('**/api/config', (r) => r.fulfill({ json: { aeroapi: true, limites: {} } }));
  await page.goto('/#rota');
  for (const [nome, termo] of [['País de origem', 'portugal'], ['País de destino', 'brasil']]) {
    const campo = page.getByRole('combobox', { name: nome });
    await expect(campo).toBeEnabled();
    await campo.fill(termo);
    await campo.press('Enter');
  }
  const busca = page.getByRole('combobox', { name: 'Buscar aeroporto de destino' });
  await busca.fill('GRU');
  await busca.press('Enter');
  await page.locator('input[name="data-rota"][value="2026-12-29"]').check({ force: true });
  await page.locator('#buscar-rota').click();
  await expect(page.locator('#t-res')).toContainText('Ainda é cedo para voos');
  await expect(page.locator('#lista-rota')).toContainText('A partir de 28 dez, 00:00, dá para buscar o dia todo');
  await expect(page.locator('#lista-rota')).not.toContainText('Não achamos');
  expect(pedido.searchParams.get('fuso')).toBe('America/Sao_Paulo');
  expect(await cabe(page)).toBe(true);
  await capturar(page, 'cedo-rota', info);
});

test('"Tem conexão em…?": cedo demais diz quando buscar; se as 24 h já aparecem, não achou mesmo', async ({ page }) => {
  const lugar = (iata, cidade, lat, lon) => ({ iata, icao: null, nome: cidade, cidade, lat, lon, fuso: 'America/Sao_Paulo' });
  const voo = (chega) => ({ fa_flight_id: 'GLO1010-1', ident: 'GLO1010', ident_iata: 'G31010', companhia: 'Gol', aeronave: 'B738',
    origem: lugar('CGH', 'São Paulo', -23.6, -46.6), destino: lugar('SDU', 'Rio de Janeiro', -22.9, -43.1), estado: 'previsto', taxiando: false,
    atraso_min: 0, sem_novo_horario: null, progresso: 0, atualizado_em: '2026-12-27T12:00:00Z',
    horarios: { saida_prevista: '2026-12-27T13:00:00Z', pouso_previsto: chega, chegada_prevista: chega } });
  let v = voo('2026-12-28T13:00:00Z');   // 28/12, 10h: as 24 h seguintes passam das 48 h de agora (29/12, 9h)
  await page.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
  await page.route('**/api/config', (r) => r.fulfill({ json: { aeroapi: true, limites: {} } }));
  await page.route('**/api/inscricoes', (r) => r.fulfill({ json: { inscricoes: [{ id: 'i1', apelido: null, voo: v }] } }));
  await page.route('**/api/voos/GLO1010*', (r) => r.fulfill({ json: v }));
  await page.route('**/api/voos/buscar*', (r) => r.fulfill({ json: r.request().url().includes('data=2026-12-29')
    ? { voos: [], cedo: { ate: '2026-12-29T12:00:00.000Z', dia_todo_em: '2026-12-28T03:00:00.000Z' } } : { voos: [] } }));
  const procurar = async () => {
    await page.locator('#st-conexao summary').click();
    await page.locator('#conexao-num').fill('LA3054');
    await page.locator('#st-conexao button[type="submit"]').click();
  };
  await page.goto('/#status/GLO1010-1');
  await procurar();
  await expect(page.locator('#conexao-erro')).toContainText('Ainda é cedo: o voo LA3054 só aparece 48 h antes da saída');
  v = voo('2026-12-28T11:00:00Z');       // 8h: as 24 h seguintes já aparecem todas
  await page.reload();
  await procurar();
  await expect(page.locator('#conexao-erro')).toContainText('Não achei o LA3054');
});

test('pousou sem hora do portão: não fica em "Indo para o portão"', async ({ page }, info) => {
  const lugar = (iata, cidade, lat, lon) => ({ iata, icao: null, nome: cidade, cidade, lat, lon, fuso: 'America/Sao_Paulo' });
  let sem = false;
  await page.clock.setFixedTime(new Date('2026-12-26T14:57:00Z'));
  await page.route('**/api/voos/GLO1010*', (r) => r.fulfill({ json: { fa_flight_id: 'GLO1010-1', ident: 'GLO1010', ident_iata: 'G31010', companhia: 'Gol', aeronave: 'B738',
    origem: lugar('CGH', 'São Paulo', -23.6, -46.6), destino: lugar('SDU', 'Rio de Janeiro', -22.9, -43.1), estado: 'pousou', taxiando: false, sem_hora_do_portao: sem,
    atraso_min: 66, sem_novo_horario: null, progresso: 1, atualizado_em: '2026-12-26T14:54:00Z',
    horarios: { saida_prevista: '2026-12-26T12:20:00Z', saida_real: '2026-12-26T12:20:00Z', decolagem_real: '2026-12-26T13:36:28Z', pouso_previsto: '2026-12-26T13:10:00Z',
      pouso_real: '2026-12-26T14:15:36Z', chegada_prevista: '2026-12-26T13:20:00Z', chegada_estimada: '2026-12-26T14:26:28Z', chegada_real: null } } }));
  await page.goto('/#status/GLO1010-1');
  const linha = page.locator('.linha-tempo');
  await expect(linha).toContainText('Indo para o portão');
  sem = true;
  await page.reload();
  await expect(linha).toContainText('A companhia não informou a hora');
  await expect(linha).not.toContainText('Indo para o portão');
  await expect(page.locator('#st-cabeca .placa')).toContainText('Pousou');
  await linha.scrollIntoViewIfNeeded();
  await capturar(page, 'sem-hora-do-portao', info);
});
